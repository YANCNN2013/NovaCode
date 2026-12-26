use crate::git::{self, CommitInfo, MergeResult};
use serde::{Deserialize, Serialize};
use std::io::Read;
use std::path::Path;
use std::process::{Command, Stdio};
use std::thread;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

#[cfg(windows)]
use std::os::windows::process::CommandExt;
#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

fn default_max_files() -> usize {
    20
}
fn default_max_lines() -> usize {
    1200
}
fn default_timeout_secs() -> u64 {
    120
}
fn default_forbidden_paths() -> Vec<String> {
    vec![
        ".github/workflows/**".to_string(),
        ".env".to_string(),
        ".env.*".to_string(),
        "*.pem".to_string(),
        "*.key".to_string(),
    ]
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GatePolicy {
    #[serde(default)]
    pub verify_command: String,
    #[serde(default = "default_max_files")]
    pub max_changed_files: usize,
    #[serde(default = "default_max_lines")]
    pub max_changed_lines: usize,
    #[serde(default = "default_forbidden_paths")]
    pub forbidden_paths: Vec<String>,
    #[serde(default = "default_timeout_secs")]
    pub timeout_secs: u64,
}

impl Default for GatePolicy {
    fn default() -> Self {
        Self {
            verify_command: String::new(),
            max_changed_files: default_max_files(),
            max_changed_lines: default_max_lines(),
            forbidden_paths: default_forbidden_paths(),
            timeout_secs: default_timeout_secs(),
        }
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CandidateFile {
    pub path: String,
    pub status: String,
    pub insertions: usize,
    pub deletions: usize,
    pub binary: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CandidateReport {
    pub base_branch: String,
    pub branch: String,
    pub head: String,
    pub files: Vec<CandidateFile>,
    pub files_changed: usize,
    pub insertions: usize,
    pub deletions: usize,
    pub changed_lines: usize,
    pub ahead: usize,
    pub behind: usize,
    pub uncommitted: usize,
    pub commits: Vec<CommitInfo>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VerificationResult {
    pub command: String,
    pub passed: bool,
    pub exit_code: Option<i32>,
    pub timed_out: bool,
    pub duration_ms: u64,
    pub output: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GateCheck {
    pub id: String,
    pub label: String,
    pub status: String,
    pub detail: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GateReport {
    pub report: CandidateReport,
    pub checks: Vec<GateCheck>,
    pub verdict: String,
    pub verification: Option<VerificationResult>,
    pub checked_at: u64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ShipResult {
    pub merged: bool,
    pub gate: GateReport,
    pub merge: Option<MergeResult>,
    pub reason: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RebaseResult {
    pub ok: bool,
    pub conflicted_files: Vec<String>,
    pub message: String,
    pub ahead: usize,
    pub behind: usize,
}

fn now_millis() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

/// Parse `git diff --numstat -z --no-renames` output into per-file stats.
fn parse_numstat(out: &[u8]) -> Vec<(String, usize, usize, bool)> {
    let mut files = Vec::new();
    for record in out.split(|b| *b == 0).filter(|r| !r.is_empty()) {
        let text = String::from_utf8_lossy(record);
        let mut parts = text.splitn(3, '\t');
        let ins_raw = parts.next().unwrap_or("");
        let del_raw = parts.next().unwrap_or("");
        let path = parts.next().unwrap_or("").to_string();
        if path.is_empty() {
            continue;
        }
        let binary = ins_raw == "-" || del_raw == "-";
        let insertions = if binary { 0 } else { ins_raw.parse::<usize>().unwrap_or(0) };
        let deletions = if binary { 0 } else { del_raw.parse::<usize>().unwrap_or(0) };
        files.push((path, insertions, deletions, binary));
    }
    files
}

fn parse_name_status(out: &[u8]) -> std::collections::HashMap<String, String> {
    let tokens: Vec<String> = out
        .split(|b| *b == 0)
        .filter(|t| !t.is_empty())
        .map(|t| String::from_utf8_lossy(t).to_string())
        .collect();
    let mut map = std::collections::HashMap::new();
    let mut i = 0;
    while i + 1 < tokens.len() {
        let status = tokens[i].chars().next().unwrap_or('M').to_string();
        let path = tokens[i + 1].clone();
        map.insert(path, status);
        i += 2;
    }
    map
}

pub fn candidate_report(worktree: &Path, base_branch: &str) -> Result<CandidateReport, String> {
    if !worktree.is_dir() {
        return Err(format!("工作区不存在：{}", worktree.display()));
    }
    let branch = String::from_utf8_lossy(
        &git::run_git_raw(worktree, &["symbolic-ref", "--short", "-q", "HEAD"])?
            .stdout,
    )
    .trim()
    .to_string();
    let head = String::from_utf8_lossy(
        &git::run_git_raw(worktree, &["rev-parse", "--short", "HEAD"])?.stdout,
    )
    .trim()
    .to_string();
    let div = git::divergence(worktree, base_branch)?;
    let base_spec = format!("{base_branch}...HEAD");

    let numstat = git::run_git(worktree, &["diff", "--numstat", "-z", "--no-renames", &base_spec])?;
    let stats = parse_numstat(&numstat);
    let status_out = git::run_git(worktree, &["diff", "--name-status", "-z", "--no-renames", &base_spec])?;
    let status_map = parse_name_status(&status_out);

    let mut files: Vec<CandidateFile> = stats
        .into_iter()
        .map(|(path, insertions, deletions, binary)| {
            let status = status_map.get(&path).cloned().unwrap_or_else(|| "M".into());
            CandidateFile {
                path,
                status,
                insertions,
                deletions,
                binary,
            }
        })
        .collect();
    files.sort_by(|a, b| a.path.to_lowercase().cmp(&b.path.to_lowercase()));

    let insertions: usize = files.iter().map(|f| f.insertions).sum();
    let deletions: usize = files.iter().map(|f| f.deletions).sum();
    let uncommitted = git::status(worktree)?.len();
    let commits = git::log(worktree, Some(base_branch)).unwrap_or_default();

    Ok(CandidateReport {
        base_branch: base_branch.to_string(),
        branch: if branch.is_empty() { "HEAD".into() } else { branch },
        head,
        files_changed: files.len(),
        files,
        insertions,
        deletions,
        changed_lines: insertions + deletions,
        ahead: div.ahead,
        behind: div.behind,
        uncommitted,
        commits,
    })
}

/// Segment-aware glob matching: `*` and `?` stay inside one path segment, `**` crosses `/`.
pub fn glob_match(pattern: &str, path: &str) -> bool {
    let pat = pattern.replace('\\', "/");
    let text = path.replace('\\', "/");
    // A pattern without `/` matches the basename at any depth (gitignore-style).
    let text = if !pat.contains('/') {
        text.rsplit('/').next().unwrap_or(&text).to_string()
    } else {
        text
    };
    let p: Vec<char> = pat.chars().collect();
    let t: Vec<char> = text.chars().collect();
    glob_match_from(&p, 0, &t, 0)
}

fn glob_match_from(p: &[char], pi: usize, t: &[char], ti: usize) -> bool {
    if pi >= p.len() {
        return ti >= t.len();
    }
    if p[pi] == '*' {
        if pi + 1 < p.len() && p[pi + 1] == '*' {
            // `**` optionally consumes a following slash, then matches across segments.
            let mut next = pi + 2;
            while next < p.len() && p[next] == '*' {
                next += 1;
            }
            let skip_slash = next < p.len() && p[next] == '/';
            for end in ti..=t.len() {
                if glob_match_from(p, next, t, end) {
                    return true;
                }
                if skip_slash && glob_match_from(p, next + 1, t, end) {
                    return true;
                }
            }
            return false;
        }
        // Single `*`: match zero or more non-slash characters.
        let mut end = ti;
        loop {
            if glob_match_from(p, pi + 1, t, end) {
                return true;
            }
            if end >= t.len() || t[end] == '/' {
                return false;
            }
            end += 1;
        }
    }
    if ti >= t.len() {
        return false;
    }
    if p[pi] == '?' {
        return t[ti] != '/' && glob_match_from(p, pi + 1, t, ti + 1);
    }
    if p[pi] == t[ti] {
        return glob_match_from(p, pi + 1, t, ti + 1);
    }
    false
}

fn matched_forbidden<'a>(report: &'a CandidateReport, patterns: &[String]) -> Vec<&'a str> {
    let pats: Vec<&str> = patterns
        .iter()
        .map(|s| s.trim())
        .filter(|s| !s.is_empty())
        .collect();
    report
        .files
        .iter()
        .filter(|f| pats.iter().any(|p| glob_match(p, &f.path)))
        .map(|f| f.path.as_str())
        .collect()
}

pub fn evaluate(
    report: &CandidateReport,
    policy: &GatePolicy,
    verification: Option<&VerificationResult>,
    verification_ran: bool,
) -> Vec<GateCheck> {
    let mut checks = Vec::new();
    let push = |checks: &mut Vec<GateCheck>, id: &str, label: &str, status: &str, detail: String| {
        checks.push(GateCheck {
            id: id.to_string(),
            label: label.to_string(),
            status: status.to_string(),
            detail,
        });
    };

    if report.ahead > 0 {
        push(
            &mut checks,
            "commits",
            "已提交产出",
            "pass",
            format!("{} 个提交领先 {}", report.ahead, report.base_branch),
        );
    } else {
        push(
            &mut checks,
            "commits",
            "已提交产出",
            "fail",
            format!("没有提交领先 {}；请先在会话中提交改动", report.base_branch),
        );
    }

    if report.uncommitted == 0 {
        push(&mut checks, "workspace", "工作区干净", "pass", "没有未提交文件".into());
    } else {
        push(
            &mut checks,
            "workspace",
            "工作区干净",
            "fail",
            format!(
                "还有 {} 个未提交文件；合并只会带走已提交内容，请先提交或丢弃",
                report.uncommitted
            ),
        );
    }

    if report.files_changed <= policy.max_changed_files {
        push(
            &mut checks,
            "files",
            "改动范围",
            "pass",
            format!("{} / {} 个文件", report.files_changed, policy.max_changed_files),
        );
    } else {
        push(
            &mut checks,
            "files",
            "改动范围",
            "fail",
            format!(
                "改了 {} 个文件，超过上限 {}",
                report.files_changed, policy.max_changed_files
            ),
        );
    }

    if report.changed_lines <= policy.max_changed_lines {
        push(
            &mut checks,
            "lines",
            "改动体量",
            "pass",
            format!(
                "+{} / -{}（共 {} 行，上限 {}）",
                report.insertions, report.deletions, report.changed_lines, policy.max_changed_lines
            ),
        );
    } else {
        push(
            &mut checks,
            "lines",
            "改动体量",
            "fail",
            format!(
                "共改动 {} 行，超过上限 {}",
                report.changed_lines, policy.max_changed_lines
            ),
        );
    }

    let forbidden = matched_forbidden(report, &policy.forbidden_paths);
    if forbidden.is_empty() {
        if policy.forbidden_paths.iter().all(|p| p.trim().is_empty()) {
            push(&mut checks, "forbidden", "敏感路径", "pass", "未设置禁止路径".into());
        } else {
            push(&mut checks, "forbidden", "敏感路径", "pass", "未触碰禁止路径".into());
        }
    } else {
        let shown = forbidden.iter().take(4).cloned().collect::<Vec<_>>().join("、");
        let suffix = if forbidden.len() > 4 { " 等" } else { "" };
        push(
            &mut checks,
            "forbidden",
            "敏感路径",
            "fail",
            format!("触碰了禁止路径：{shown}{suffix}"),
        );
    }

    if report.behind == 0 {
        push(&mut checks, "sync", "主干同步", "pass", "分支基于最新主干".into());
    } else {
        push(
            &mut checks,
            "sync",
            "主干同步",
            "warn",
            format!(
                "主干已前进 {} 个提交；合并前建议先「同步主干」rebase",
                report.behind
            ),
        );
    }

    if policy.verify_command.trim().is_empty() {
        push(
            &mut checks,
            "verification",
            "验证命令",
            "skip",
            "未配置验证命令（可在设置 → 合并闸门中填写）".into(),
        );
    } else if !verification_ran {
        push(
            &mut checks,
            "verification",
            "验证命令",
            "skip",
            "仅做了静态检查；合并时会自动运行验证命令".into(),
        );
    } else if let Some(v) = verification {
        if v.passed {
            push(
                &mut checks,
                "verification",
                "验证命令",
                "pass",
                format!("通过 · {} ms · {}", v.duration_ms, v.command),
            );
        } else if v.timed_out {
            push(
                &mut checks,
                "verification",
                "验证命令",
                "fail",
                format!("超时（{} 秒）：{}", policy.timeout_secs, v.command),
            );
        } else {
            push(
                &mut checks,
                "verification",
                "验证命令",
                "fail",
                format!(
                    "失败（退出码 {}）：{}",
                    v.exit_code.unwrap_or(-1),
                    v.command
                ),
            );
        }
    } else {
        push(
            &mut checks,
            "verification",
            "验证命令",
            "skip",
            "验证命令未执行".into(),
        );
    }

    checks
}

pub fn verdict_for(checks: &[GateCheck]) -> String {
    if checks.iter().any(|c| c.status == "fail") {
        "fail".into()
    } else if checks.iter().any(|c| c.status == "warn" || c.status == "skip") {
        "warn".into()
    } else {
        "pass".into()
    }
}

fn spawn_reader<R: Read + Send + 'static>(mut reader: R) -> thread::JoinHandle<Vec<u8>> {
    thread::spawn(move || {
        let mut buf = Vec::new();
        let mut chunk = [0u8; 8192];
        loop {
            match reader.read(&mut chunk) {
                Ok(0) | Err(_) => break,
                Ok(n) => {
                    buf.extend_from_slice(&chunk[..n]);
                    if buf.len() > 256 * 1024 {
                        let cut = buf.len() - 256 * 1024;
                        buf.drain(..cut);
                    }
                }
            }
        }
        buf
    })
}

fn tail_text(text: &str, max_chars: usize) -> String {
    let count = text.chars().count();
    if count <= max_chars {
        return text.trim().to_string();
    }
    let tail: String = text.chars().skip(count - max_chars).collect();
    format!("…{}", tail.trim())
}

fn kill_process_tree(child: &mut std::process::Child) {
    #[cfg(windows)]
    {
        let pid = child.id().to_string();
        let _ = Command::new("taskkill")
            .args(["/PID", &pid, "/T", "/F"])
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .creation_flags(CREATE_NO_WINDOW)
            .status();
        let _ = child.kill();
    }
    #[cfg(not(windows))]
    {
        let pid = child.id();
        let _ = Command::new("kill")
            .args(["-TERM", &format!("-{pid}")])
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .status();
        let _ = child.kill();
    }
}

pub fn run_verification(worktree: &Path, command: &str, timeout_secs: u64) -> VerificationResult {
    let started = Instant::now();
    let command = command.trim().to_string();
    let mut cmd;
    #[cfg(windows)]
    {
        cmd = Command::new("cmd");
        cmd.args(["/C", &command]);
    }
    #[cfg(not(windows))]
    {
        cmd = Command::new("sh");
        cmd.args(["-c", &command]);
        use std::os::unix::process::CommandExt as _;
        cmd.process_group(0);
    }
    cmd.current_dir(worktree)
        .env("NOVA_ADE_GATE", "1")
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    #[cfg(windows)]
    cmd.creation_flags(CREATE_NO_WINDOW);

    let mut child = match cmd.spawn() {
        Ok(c) => c,
        Err(err) => {
            return VerificationResult {
                command,
                passed: false,
                exit_code: None,
                timed_out: false,
                duration_ms: started.elapsed().as_millis() as u64,
                output: format!("无法启动验证命令：{err}"),
            }
        }
    };
    let stdout_handle = child.stdout.take().map(spawn_reader);
    let stderr_handle = child.stderr.take().map(spawn_reader);
    let deadline = Instant::now() + Duration::from_secs(timeout_secs.max(1));
    let mut timed_out = false;
    let mut exit_code = None;
    let mut status_ok = false;
    loop {
        match child.try_wait() {
            Ok(Some(status)) => {
                status_ok = status.success();
                exit_code = status.code();
                break;
            }
            Ok(None) => {
                if Instant::now() >= deadline {
                    timed_out = true;
                    kill_process_tree(&mut child);
                    let _ = child.wait();
                    break;
                }
                thread::sleep(Duration::from_millis(60));
            }
            Err(err) => {
                kill_process_tree(&mut child);
                let _ = child.wait();
                return VerificationResult {
                    command,
                    passed: false,
                    exit_code: None,
                    timed_out: false,
                    duration_ms: started.elapsed().as_millis() as u64,
                    output: format!("等待验证命令失败：{err}"),
                };
            }
        }
    }
    let stdout = stdout_handle
        .and_then(|h| h.join().ok())
        .map(|b| String::from_utf8_lossy(&b).to_string())
        .unwrap_or_default();
    let stderr = stderr_handle
        .and_then(|h| h.join().ok())
        .map(|b| String::from_utf8_lossy(&b).to_string())
        .unwrap_or_default();
    let mut combined = String::new();
    if !stdout.trim().is_empty() {
        combined.push_str(stdout.trim_end());
    }
    if !stderr.trim().is_empty() {
        if !combined.is_empty() {
            combined.push('\n');
        }
        combined.push_str(stderr.trim_end());
    }
    let output = if timed_out {
        let base = tail_text(&combined, 3600);
        if base.is_empty() {
            format!("验证命令超过 {} 秒未结束，已终止。", timeout_secs.max(1))
        } else {
            format!("{}\n[超时终止]", base)
        }
    } else {
        tail_text(&combined, 4000)
    };
    VerificationResult {
        command,
        passed: status_ok && !timed_out,
        exit_code,
        timed_out,
        duration_ms: started.elapsed().as_millis() as u64,
        output,
    }
}

pub fn gate_check(
    worktree: &Path,
    base_branch: &str,
    policy: &GatePolicy,
    run_verify: bool,
) -> Result<GateReport, String> {
    let report = candidate_report(worktree, base_branch)?;
    let should_run = run_verify && !policy.verify_command.trim().is_empty();
    let verification = if should_run {
        Some(run_verification(worktree, &policy.verify_command, policy.timeout_secs))
    } else {
        None
    };
    let checks = evaluate(&report, policy, verification.as_ref(), should_run);
    let verdict = verdict_for(&checks);
    Ok(GateReport {
        report,
        checks,
        verdict,
        verification,
        checked_at: now_millis(),
    })
}

pub fn ship_candidate(
    repo_path: &Path,
    base_branch: &str,
    branch: &str,
    title: &str,
    worktree_path: &Path,
    cleanup: bool,
    policy: &GatePolicy,
    allow_failed_gate: bool,
) -> Result<ShipResult, String> {
    let gate = gate_check(worktree_path, base_branch, policy, true)?;
    if gate.verdict == "fail" && !allow_failed_gate {
        let failed: Vec<String> = gate
            .checks
            .iter()
            .filter(|c| c.status == "fail")
            .map(|c| format!("{}：{}", c.label, c.detail))
            .collect();
        return Ok(ShipResult {
            merged: false,
            reason: Some(format!("合并闸门未通过 — {}", failed.join("；"))),
            gate,
            merge: None,
        });
    }
    let merged = git::merge_back(
        repo_path,
        base_branch,
        branch,
        title,
        Some(worktree_path),
        cleanup,
    )?;
    Ok(ShipResult {
        merged: true,
        gate,
        merge: Some(merged),
        reason: None,
    })
}

pub fn rebase_onto(worktree: &Path, base_branch: &str) -> Result<RebaseResult, String> {
    let dirty = git::status(worktree)?;
    if !dirty.is_empty() {
        let div = git::divergence(worktree, base_branch)?;
        return Ok(RebaseResult {
            ok: false,
            conflicted_files: Vec::new(),
            message: format!(
                "工作区还有 {} 个未提交文件，请先提交或丢弃后再同步主干",
                dirty.len()
            ),
            ahead: div.ahead,
            behind: div.behind,
        });
    }
    let out = git::run_git_raw(worktree, &["rebase", base_branch])?;
    if out.status.success() {
        let div = git::divergence(worktree, base_branch)?;
        return Ok(RebaseResult {
            ok: true,
            conflicted_files: Vec::new(),
            message: format!("已变基到最新 {base_branch}"),
            ahead: div.ahead,
            behind: div.behind,
        });
    }
    let conflicts_text = git::run_git_raw(worktree, &["diff", "--name-only", "--diff-filter=U"])
        .map(|o| String::from_utf8_lossy(&o.stdout).trim().to_string())
        .unwrap_or_default();
    let _ = git::run_git_raw(worktree, &["rebase", "--abort"]);
    let conflicted_files: Vec<String> = conflicts_text
        .lines()
        .map(|l| l.trim().to_string())
        .filter(|l| !l.is_empty())
        .collect();
    let div = git::divergence(worktree, base_branch).unwrap_or(git::Divergence { ahead: 0, behind: 0 });
    let detail = if conflicted_files.is_empty() {
        String::from_utf8_lossy(&out.stderr).trim().to_string()
    } else {
        format!("与 {} 发生冲突：{}。已中止变基，分支保持原样。", base_branch, conflicted_files.join("、"))
    };
    Ok(RebaseResult {
        ok: false,
        conflicted_files,
        message: if detail.is_empty() { "变基失败，已中止".into() } else { detail },
        ahead: div.ahead,
        behind: div.behind,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    use std::process::Command as StdCommand;

    fn tmp_repo(name: &str) -> std::path::PathBuf {
        let dir = std::env::temp_dir().join(format!(
            "nova-ade-gate-test-{}-{}",
            name,
            std::process::id()
        ));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        StdCommand::new("git").args(["init", "-q", "-b", "main"]).current_dir(&dir).status().unwrap();
        StdCommand::new("git").args(["config", "user.email", "test@nova.local"]).current_dir(&dir).status().unwrap();
        StdCommand::new("git").args(["config", "user.name", "Nova Test"]).current_dir(&dir).status().unwrap();
        fs::write(dir.join("README.md"), "# demo\n").unwrap();
        StdCommand::new("git").args(["add", "."]).current_dir(&dir).status().unwrap();
        StdCommand::new("git").args(["commit", "-q", "-m", "init"]).current_dir(&dir).status().unwrap();
        dir
    }

    fn commit_file(dir: &Path, file: &str, content: &str, msg: &str) {
        if let Some(parent) = dir.join(file).parent() {
            fs::create_dir_all(parent).unwrap();
        }
        fs::write(dir.join(file), content).unwrap();
        StdCommand::new("git").args(["add", "."]).current_dir(dir).status().unwrap();
        StdCommand::new("git").args(["commit", "-q", "-m", msg]).current_dir(dir).status().unwrap();
    }

    #[test]
    fn glob_matches_segments_and_double_star() {
        assert!(glob_match(".github/workflows/**", ".github/workflows/ci.yml"));
        assert!(glob_match(".github/workflows/**", ".github/workflows/release/build.yml"));
        assert!(!glob_match(".github/workflows/**", "src/workflows/ci.yml"));
        assert!(glob_match("*.pem", "certs/server.pem"));
        assert!(!glob_match("*.pem", "certs/server.pem.bak"));
        assert!(glob_match("**/*.key", "a/b/private.key"));
        assert!(glob_match(".env.*", ".env.local"));
        assert!(!glob_match(".env.*", ".env"));
    }

    #[test]
    fn report_and_gate_counts_files_lines_and_uncommitted() {
        let repo = tmp_repo("report");
        let wt_root = repo.join(".wt-root");
        let wt = git::create_worktree(&repo, "main", "nova/demo", &wt_root, "s1").unwrap();
        let wt_path = std::path::PathBuf::from(&wt.path);
        commit_file(&wt_path, "src/a.txt", "one\ntwo\n", "add a");
        commit_file(&wt_path, "src/b.txt", "three\n", "add b");
        fs::write(wt_path.join("scratch.tmp"), "dirty\n").unwrap();

        let report = candidate_report(&wt_path, "main").unwrap();
        assert_eq!(report.ahead, 2);
        assert_eq!(report.files_changed, 2);
        assert_eq!(report.uncommitted, 1);
        assert!(report.insertions >= 3);
        let policy = GatePolicy {
            max_changed_files: 2,
            max_changed_lines: 100,
            forbidden_paths: vec!["*.key".into()],
            ..GatePolicy::default()
        };
        let checks = evaluate(&report, &policy, None, false);
        assert_eq!(checks.iter().find(|c| c.id == "workspace").unwrap().status, "fail");
        assert_eq!(checks.iter().find(|c| c.id == "forbidden").unwrap().status, "pass");
        assert_eq!(verdict_for(&checks), "fail");

        fs::remove_file(wt_path.join("scratch.tmp")).unwrap();
        let policy2 = GatePolicy {
            forbidden_paths: vec!["src/**".into()],
            ..policy
        };
        let report2 = candidate_report(&wt_path, "main").unwrap();
        let checks2 = evaluate(&report2, &policy2, None, false);
        assert_eq!(checks2.iter().find(|c| c.id == "forbidden").unwrap().status, "fail");
        let _ = fs::remove_dir_all(&repo);
    }

    #[test]
    fn verification_command_exit_code_and_output() {
        let repo = tmp_repo("verify");
        #[cfg(windows)]
        let ok = run_verification(&repo, "echo nova-gate-ok", 10);
        #[cfg(not(windows))]
        let ok = run_verification(&repo, "echo nova-gate-ok", 10);
        assert!(ok.passed);
        assert!(ok.exit_code == Some(0));
        assert!(ok.output.contains("nova-gate-ok"));

        #[cfg(windows)]
        let bad = run_verification(&repo, "echo nope 1>&2 & exit /b 7", 10);
        #[cfg(not(windows))]
        let bad = run_verification(&repo, "echo nope 1>&2; exit 7", 10);
        assert!(!bad.passed);
        assert_eq!(bad.exit_code, Some(7));
        assert!(bad.output.contains("nope"));

        #[cfg(windows)]
        let slow = run_verification(&repo, "ping -n 6 127.0.0.1 >nul", 1);
        #[cfg(not(windows))]
        let slow = run_verification(&repo, "sleep 5", 1);
        assert!(!slow.passed && slow.timed_out);
        let _ = fs::remove_dir_all(&repo);
    }

    #[test]
    fn ship_blocks_failed_gate_and_merges_when_passed() {
        let repo = tmp_repo("ship");
        let wt_root = repo.join(".wt-root");
        let wt = git::create_worktree(&repo, "main", "nova/ship", &wt_root, "s-ship").unwrap();
        let wt_path = std::path::PathBuf::from(&wt.path);
        commit_file(&wt_path, "feature.txt", "hello\n", "add feature");

        #[cfg(windows)]
        let fail_cmd = "echo failing 1>&2 & exit /b 1";
        #[cfg(not(windows))]
        let fail_cmd = "echo failing 1>&2; exit 1";
        let strict = GatePolicy {
            verify_command: fail_cmd.into(),
            forbidden_paths: vec![],
            ..GatePolicy::default()
        };
        let blocked = ship_candidate(
            &repo, "main", "nova/ship", "Demo", &wt_path, true, &strict, false,
        )
        .unwrap();
        assert!(!blocked.merged);
        assert!(blocked.reason.unwrap().contains("合并闸门"));
        assert!(!repo.join("feature.txt").exists() || fs::read_to_string(repo.join("feature.txt")).unwrap() != "hello\n");
        assert!(wt_path.exists());

        let lenient = GatePolicy {
            verify_command: "echo all green".into(),
            forbidden_paths: vec![],
            ..GatePolicy::default()
        };
        let shipped = ship_candidate(
            &repo, "main", "nova/ship", "Demo", &wt_path, true, &lenient, false,
        )
        .unwrap();
        assert!(shipped.merged);
        assert!(repo.join("feature.txt").exists());
        assert!(!wt_path.exists());
        let _ = fs::remove_dir_all(&repo);
    }

    #[test]
    fn rebase_onto_moves_candidate_over_new_main_commits() {
        let repo = tmp_repo("rebase");
        let wt_root = repo.join(".wt-root");
        let wt = git::create_worktree(&repo, "main", "nova/rebase", &wt_root, "s-rebase").unwrap();
        let wt_path = std::path::PathBuf::from(&wt.path);
        commit_file(&wt_path, "feature.txt", "feature\n", "feature commit");
        commit_file(&repo, "main-only.txt", "main\n", "main moves");

        let before = candidate_report(&wt_path, "main").unwrap();
        assert_eq!(before.behind, 1);
        let res = rebase_onto(&wt_path, "main").unwrap();
        assert!(res.ok, "{}", res.message);
        assert_eq!(res.behind, 0);
        assert_eq!(res.ahead, 1);
        assert!(wt_path.join("main-only.txt").exists());
        assert!(wt_path.join("feature.txt").exists());
        let _ = fs::remove_dir_all(&repo);
    }
}