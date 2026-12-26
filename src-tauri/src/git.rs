use serde::Serialize;
use std::path::Path;
use std::process::{Command, Output};

#[cfg(windows)]
use std::os::windows::process::CommandExt;
#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

fn git_command(cwd: &Path, args: &[String]) -> Command {
    let mut cmd = Command::new("git");
    cmd.current_dir(cwd)
        .args(args)
        .env("GIT_TERMINAL_PROMPT", "0");
    #[cfg(windows)]
    cmd.creation_flags(CREATE_NO_WINDOW);
    cmd
}

pub fn run_git_raw(cwd: &Path, args: &[&str]) -> Result<Output, String> {
    let owned: Vec<String> = args.iter().map(|s| s.to_string()).collect();
    git_command(cwd, &owned)
        .output()
        .map_err(|e| format!("无法启动 git：{e}"))
}

pub fn run_git(cwd: &Path, args: &[&str]) -> Result<Vec<u8>, String> {
    let out = run_git_raw(cwd, args)?;
    if out.status.success() {
        Ok(out.stdout)
    } else {
        let stderr = String::from_utf8_lossy(&out.stderr).trim().to_string();
        let stdout = String::from_utf8_lossy(&out.stdout).trim().to_string();
        let detail = if !stderr.is_empty() { stderr } else { stdout };
        Err(if detail.is_empty() {
            format!("git {} 执行失败（退出码 {}）", args.join(" "), out.status.code().unwrap_or(-1))
        } else {
            detail
        })
    }
}

fn git_text(cwd: &Path, args: &[&str]) -> Result<String, String> {
    run_git(cwd, args).map(|b| String::from_utf8_lossy(&b).trim().to_string())
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RepoInfo {
    pub root: String,
    pub name: String,
    pub branch: String,
    pub branches: Vec<String>,
    pub dirty: usize,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BranchInfo {
    pub name: String,
    pub short: String,
    pub time: String,
    pub subject: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GitChange {
    pub path: String,
    pub orig: Option<String>,
    pub index: String,
    pub worktree: String,
    pub kind: String,
    pub staged: bool,
    pub unstaged: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CommitInfo {
    pub hash: String,
    pub short: String,
    pub subject: String,
    pub author: String,
    pub time: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WorktreeInfo {
    pub path: String,
    pub branch: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MergeResult {
    pub commit: String,
    pub cleaned: bool,
    pub base_branch: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Divergence {
    pub ahead: usize,
    pub behind: usize,
}

fn normalize_path(p: &Path) -> String {
    let s = p.to_string_lossy().to_string();
    #[cfg(windows)]
    {
        s.replace('/', "\\")
    }
    #[cfg(not(windows))]
    {
        s
    }
}

pub fn check_repo(path: &Path) -> Result<RepoInfo, String> {
    if !path.is_dir() {
        return Err(format!("目录不存在：{}", path.display()));
    }
    let root_raw = git_text(path, &["rev-parse", "--show-toplevel"])?;
    if root_raw.is_empty() {
        return Err("该目录不是 Git 仓库".into());
    }
    let root = Path::new(&root_raw).to_path_buf();
    let name = root
        .file_name()
        .map(|n| n.to_string_lossy().to_string())
        .unwrap_or_else(|| "repository".into());
    let branch = current_branch(&root)?;
    let branches = list_branch_names(&root)?;
    let dirty = status(&root)?.len();
    Ok(RepoInfo {
        root: normalize_path(&root),
        name,
        branch,
        branches,
        dirty,
    })
}

fn current_branch(repo: &Path) -> Result<String, String> {
    let out = run_git_raw(repo, &["symbolic-ref", "--short", "-q", "HEAD"])?;
    if out.status.success() {
        let s = String::from_utf8_lossy(&out.stdout).trim().to_string();
        if !s.is_empty() {
            return Ok(s);
        }
    }
    let out = run_git_raw(repo, &["rev-parse", "--short", "HEAD"])?;
    if out.status.success() {
        Ok(String::from_utf8_lossy(&out.stdout).trim().to_string())
    } else {
        Ok("HEAD".into())
    }
}

fn list_branch_names(repo: &Path) -> Result<Vec<String>, String> {
    let text = git_text(
        repo,
        &["for-each-ref", "--format=%(refname:short)", "refs/heads"],
    )?;
    Ok(text
        .lines()
        .map(|l| l.trim().to_string())
        .filter(|l| !l.is_empty())
        .collect())
}

pub fn branches(repo: &Path) -> Result<Vec<BranchInfo>, String> {
    let text = git_text(
        repo,
        &[
            "for-each-ref",
            "--sort=-committerdate",
            "--format=%(refname:short)%09%(objectname:short)%09%(committerdate:relative)%09%(subject)",
            "refs/heads",
        ],
    )?;
    let mut result = Vec::new();
    for line in text.lines() {
        let parts: Vec<&str> = line.split('\t').collect();
        if parts.len() >= 4 {
            result.push(BranchInfo {
                name: parts[0].to_string(),
                short: parts[1].to_string(),
                time: parts[2].to_string(),
                subject: parts[3].to_string(),
            });
        }
    }
    Ok(result)
}

/// Parse `git status --porcelain=v1 -z` output, including rename entries.
pub fn parse_porcelain(out: &[u8]) -> Vec<GitChange> {
    let parts: Vec<&[u8]> = out.split(|b| *b == 0).filter(|p| !p.is_empty()).collect();
    let mut changes = Vec::new();
    let mut i = 0;
    while i < parts.len() {
        let entry = parts[i];
        if entry.len() < 4 {
            i += 1;
            continue;
        }
        let x = entry[0] as char;
        let y = entry[1] as char;
        let path = String::from_utf8_lossy(&entry[3..]).to_string();
        let mut orig = None;
        if x == 'R' || x == 'C' || y == 'R' || y == 'C' {
            if i + 1 < parts.len() {
                orig = Some(String::from_utf8_lossy(parts[i + 1]).to_string());
                i += 1;
            }
        }
        let kind = if x == '?' && y == '?' {
            "untracked"
        } else if x == 'U' || y == 'U' || (x == 'A' && y == 'A') || (x == 'D' && y == 'D') {
            "conflicted"
        } else if x == 'R' || y == 'R' || x == 'C' {
            "renamed"
        } else if x == 'A' || y == 'A' {
            "added"
        } else if x == 'D' || y == 'D' {
            "deleted"
        } else {
            "modified"
        };
        let staged = !matches!(x, ' ' | '?' | '!');
        let mut unstaged = !matches!(y, ' ' | '?' | '!');
        if kind == "untracked" {
            unstaged = true;
        }
        changes.push(GitChange {
            path,
            orig,
            index: x.to_string(),
            worktree: y.to_string(),
            kind: kind.to_string(),
            staged,
            unstaged,
        });
        i += 1;
    }
    changes.sort_by(|a, b| a.path.compare_digest_natural(&b.path));
    changes
}

trait NaturalCmp {
    fn compare_digest_natural(&self, other: &str) -> std::cmp::Ordering;
}

impl NaturalCmp for str {
    fn compare_digest_natural(&self, other: &str) -> std::cmp::Ordering {
        self.to_lowercase().cmp(&other.to_lowercase())
    }
}

pub fn status(worktree: &Path) -> Result<Vec<GitChange>, String> {
    let out = run_git(
        worktree,
        &["status", "--porcelain=v1", "-z", "--untracked-files=all"],
    )?;
    Ok(parse_porcelain(&out))
}

fn is_untracked(worktree: &Path, file: &str) -> bool {
    status(worktree)
        .map(|list| list.iter().any(|c| c.path == file && c.kind == "untracked"))
        .unwrap_or(false)
}

fn synthetic_untracked_diff(worktree: &Path, file: &str) -> String {
    let full = worktree.join(file);
    match std::fs::read(&full) {
        Ok(bytes) => {
            if bytes.iter().take(4096).any(|b| *b == 0) {
                return format!("diff --git a/{0} b/{0}\nnew file mode 100644\nBinary file {0} is untracked and cannot be shown as text.\n", file);
            }
            let text = String::from_utf8_lossy(&bytes);
            let lines: Vec<&str> = text.lines().collect();
            let mut out = format!(
                "diff --git a/{0} b/{0}\nnew file mode 100644\n--- /dev/null\n+++ b/{0}\n@@ -0,0 +1,{1} @@\n",
                file,
                lines.len().max(1)
            );
            if lines.is_empty() {
                out.push_str("+\n");
            } else {
                for line in &lines {
                    out.push('+');
                    out.push_str(line);
                    out.push('\n');
                }
            }
            if text.ends_with('\n') {
                // trailing newline is already represented by final line split
            } else if !lines.is_empty() {
                out.push_str("\\ No newline at end of file\n");
            }
            out
        }
        Err(_) => format!("Binary or unreadable file: {file}\n"),
    }
}

pub fn diff(worktree: &Path, file: Option<&str>, staged: bool) -> Result<String, String> {
    if let Some(f) = file {
        if !staged && is_untracked(worktree, f) {
            return Ok(synthetic_untracked_diff(worktree, f));
        }
        let mut args: Vec<&str> = vec!["diff", "--no-color", "--no-ext-diff"];
        if staged {
            args.push("--cached");
        }
        args.push("HEAD");
        args.push("--");
        args.push(f);
        return Ok(String::from_utf8_lossy(&run_git(worktree, &args)?).to_string());
    }

    let mut args: Vec<&str> = vec!["diff", "--no-color", "--no-ext-diff"];
    if staged {
        args.push("--cached");
    }
    args.push("HEAD");
    let mut out = String::from_utf8_lossy(&run_git(worktree, &args)?).to_string();
    if !staged {
        for change in status(worktree)? {
            if change.kind == "untracked" {
                out.push_str(&synthetic_untracked_diff(worktree, &change.path));
            }
        }
    }
    Ok(out)
}

pub fn stage(worktree: &Path, paths: &[String]) -> Result<(), String> {
    if paths.is_empty() {
        return Ok(());
    }
    let mut args: Vec<&str> = vec!["add", "-A", "--"];
    args.extend(paths.iter().map(|s| s.as_str()));
    run_git(worktree, &args)?;
    Ok(())
}

pub fn unstage(worktree: &Path, paths: &[String]) -> Result<(), String> {
    if paths.is_empty() {
        return Ok(());
    }
    let mut args: Vec<&str> = vec!["reset", "-q", "HEAD", "--"];
    args.extend(paths.iter().map(|s| s.as_str()));
    if run_git(worktree, &args).is_err() {
        // Unborn HEAD: fall back to removing entries from the index.
        let mut args2: Vec<&str> = vec!["rm", "--cached", "-r", "-q", "--"];
        args2.extend(paths.iter().map(|s| s.as_str()));
        run_git(worktree, &args2)?;
    }
    Ok(())
}

pub fn discard(worktree: &Path, paths: &[String]) -> Result<(), String> {
    let current = status(worktree)?;
    for p in paths {
        let change = current.iter().find(|c| &c.path == p);
        if let Some(c) = change {
            if c.kind == "untracked" {
                let full = worktree.join(p);
                if full.is_dir() {
                    std::fs::remove_dir_all(&full).map_err(|e| e.to_string())?;
                } else if full.exists() {
                    std::fs::remove_file(&full).map_err(|e| e.to_string())?;
                }
                continue;
            }
            if c.index == "A" {
                let _ = run_git(worktree, &["rm", "-f", "-q", "--", p]);
                let full = worktree.join(p);
                if full.exists() {
                    let _ = std::fs::remove_file(&full);
                }
                continue;
            }
        }
        run_git(worktree, &["checkout", "HEAD", "--", p])?;
    }
    Ok(())
}

pub fn commit(worktree: &Path, message: &str) -> Result<String, String> {
    let msg = message.trim();
    if msg.is_empty() {
        return Err("提交信息不能为空".into());
    }
    run_git(worktree, &["commit", "-m", msg])?;
    git_text(worktree, &["rev-parse", "--short", "HEAD"])
}

pub fn log(worktree: &Path, base: Option<&str>) -> Result<Vec<CommitInfo>, String> {
    let range = match base {
        Some(b) if !b.is_empty() => format!("{b}..HEAD"),
        _ => "HEAD".to_string(),
    };
    let text = git_text(
        worktree,
        &[
            "log",
            "--max-count=60",
            "--format=%h%x1f%s%x1f%an%x1f%ar",
            &range,
        ],
    )?;
    let mut list = Vec::new();
    for line in text.lines() {
        let parts: Vec<&str> = line.split('\x1f').collect();
        if parts.len() >= 4 {
            list.push(CommitInfo {
                short: parts[0].to_string(),
                hash: parts[0].to_string(),
                subject: parts[1].to_string(),
                author: parts[2].to_string(),
                time: parts[3].to_string(),
            });
        }
    }
    Ok(list)
}

pub fn divergence(worktree: &Path, base: &str) -> Result<Divergence, String> {
    let spec = format!("{base}...HEAD");
    let text = git_text(worktree, &["rev-list", "--left-right", "--count", &spec])?;
    let nums: Vec<usize> = text
        .split_whitespace()
        .filter_map(|n| n.parse::<usize>().ok())
        .collect();
    if nums.len() >= 2 {
        Ok(Divergence {
            behind: nums[0],
            ahead: nums[1],
        })
    } else {
        Ok(Divergence { ahead: 0, behind: 0 })
    }
}

pub fn create_worktree(
    repo_path: &Path,
    base_branch: &str,
    branch: &str,
    worktree_root: &Path,
    session_id: &str,
) -> Result<WorktreeInfo, String> {
    let info = check_repo(repo_path)?;
    let repo_root = Path::new(&info.root);
    run_git(repo_root, &["check-ref-format", "--branch", branch])
        .map_err(|_| format!("分支名不合法：{branch}"))?;
    let base_spec = format!("refs/heads/{base_branch}");
    if run_git_raw(repo_root, &["rev-parse", "--verify", &base_spec])?.status.success() == false {
        return Err(format!("基分支不存在：{base_branch}"));
    }
    let branch_spec = format!("refs/heads/{branch}");
    if run_git_raw(repo_root, &["rev-parse", "--verify", &branch_spec])?.status.success() {
        return Err(format!("分支已存在：{branch}，请换一个分支名"));
    }
    let repo_dir = repo_root
        .file_name()
        .map(|n| n.to_string_lossy().to_string())
        .unwrap_or_else(|| "repo".into());
    let target = worktree_root.join(repo_dir).join(session_id);
    if target.exists() {
        return Err(format!("工作区目录已存在：{}", target.display()));
    }
    std::fs::create_dir_all(target.parent().unwrap_or(worktree_root))
        .map_err(|e| format!("无法创建工作区父目录：{e}"))?;
    let target_str = target.to_string_lossy().to_string();
    let args = vec![
        "worktree".to_string(),
        "add".to_string(),
        "-b".to_string(),
        branch.to_string(),
        target_str.clone(),
        base_branch.to_string(),
    ];
    let out = git_command(repo_root, &args)
        .output()
        .map_err(|e| format!("无法启动 git：{e}"))?;
    if !out.status.success() {
        return Err(format!(
            "创建 worktree 失败：{}",
            String::from_utf8_lossy(&out.stderr).trim()
        ));
    }
    Ok(WorktreeInfo {
        path: normalize_path(&target),
        branch: branch.to_string(),
    })
}

pub fn remove_worktree(
    repo_path: &Path,
    worktree_path: &Path,
    branch: Option<&str>,
    delete_branch: bool,
) -> Result<(), String> {
    if worktree_path.exists() {
        let wt = worktree_path.to_string_lossy().to_string();
        let _ = run_git(repo_path, &["worktree", "remove", "--force", &wt]);
        if worktree_path.exists() {
            let _ = std::fs::remove_dir_all(worktree_path);
        }
    }
    let _ = run_git(repo_path, &["worktree", "prune"]);
    if delete_branch {
        if let Some(b) = branch {
            let _ = run_git(repo_path, &["branch", "-D", b]);
        }
    }
    Ok(())
}

pub fn merge_back(
    repo_path: &Path,
    base_branch: &str,
    branch: &str,
    title: &str,
    worktree_path: Option<&Path>,
    cleanup: bool,
) -> Result<MergeResult, String> {
    let dirty = status(repo_path)?;
    if !dirty.is_empty() {
        return Err(format!(
            "主仓库有 {} 个未提交修改，请先提交或清理后再合并。",
            dirty.len()
        ));
    }
    let current = current_branch(repo_path)?;
    if current != base_branch {
        run_git(repo_path, &["checkout", base_branch])
            .map_err(|e| format!("无法切回基分支 {base_branch}：{e}"))?;
    }
    let merge_message = format!("Merge Nova session: {title}");
    let merge_res = run_git_raw(
        repo_path,
        &["merge", "--no-ff", "--no-edit", "-m", &merge_message, branch],
    )?;
    if !merge_res.status.success() {
        let conflicts_text = run_git_raw(repo_path, &["diff", "--name-only", "--diff-filter=U"])
            .map(|o| String::from_utf8_lossy(&o.stdout).trim().to_string())
            .unwrap_or_default();
        let _ = run_git_raw(repo_path, &["merge", "--abort"]);
        if !conflicts_text.is_empty() {
            return Err(format!(
                "合并冲突：{}。已自动中止合并，请在会话终端中把 {base_branch} 合并进当前分支并解决冲突后重试。",
                conflicts_text.replace('\n', "、")
            ));
        }
        let detail = String::from_utf8_lossy(&merge_res.stderr).trim().to_string();
        return Err(format!("合并失败：{detail}"));
    }
    let merge_commit = git_text(repo_path, &["rev-parse", "--short", "HEAD"])?;
    let mut cleaned = false;
    if cleanup {
        if let Some(wt) = worktree_path {
            let _ = remove_worktree(repo_path, wt, Some(branch), true);
            cleaned = !wt.exists();
        }
    }
    Ok(MergeResult {
        commit: merge_commit,
        cleaned,
        base_branch: base_branch.to_string(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    use std::process::Command;

    fn tmp_repo(name: &str) -> std::path::PathBuf {
        let dir = std::env::temp_dir().join(format!("nova-ade-git-test-{}-{}", name, std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        Command::new("git").args(["init", "-q", "-b", "main"]).current_dir(&dir).status().unwrap();
        Command::new("git").args(["config", "user.email", "test@nova.local"]).current_dir(&dir).status().unwrap();
        Command::new("git").args(["config", "user.name", "Nova Test"]).current_dir(&dir).status().unwrap();
        fs::write(dir.join("README.md"), "# demo\n").unwrap();
        Command::new("git").args(["add", "."]).current_dir(&dir).status().unwrap();
        Command::new("git").args(["commit", "-q", "-m", "init"]).current_dir(&dir).status().unwrap();
        dir
    }

    #[test]
    fn parses_porcelain_with_renames_and_untracked() {
        let raw = b" M src/a.rs\0?? notes.md\0R  new name.txt\0old name.txt\0A  staged.txt\0";
        let changes = parse_porcelain(raw);
        assert_eq!(changes.len(), 4);
        let untracked = changes.iter().find(|c| c.path == "notes.md").unwrap();
        assert_eq!(untracked.kind, "untracked");
        assert!(!untracked.staged && untracked.unstaged);
        let renamed = changes.iter().find(|c| c.path == "new name.txt").unwrap();
        assert_eq!(renamed.kind, "renamed");
        assert_eq!(renamed.orig.as_deref(), Some("old name.txt"));
        assert!(renamed.staged && !renamed.unstaged);
    }

    #[test]
    fn worktree_lifecycle_and_merge() {
        let repo = tmp_repo("lifecycle");
        let wt_root = repo.join(".wt-root");
        let wt = create_worktree(&repo, "main", "nova/demo", &wt_root, "sess1").unwrap();
        let wt_path = std::path::PathBuf::from(&wt.path);
        assert!(wt_path.exists());
        assert!(wt_path.join("README.md").exists());
        fs::write(wt_path.join("feature.txt"), "hello from agent\n").unwrap();
        let changes = status(&wt_path).unwrap();
        assert!(changes.iter().any(|c| c.path == "feature.txt" && c.kind == "untracked"));
        let synthetic = diff(&wt_path, Some("feature.txt"), false).unwrap();
        assert!(synthetic.contains("+hello from agent"));
        stage(&wt_path, &["feature.txt".into()]).unwrap();
        let staged = status(&wt_path).unwrap();
        assert!(staged.iter().any(|c| c.staged && c.kind == "added"));
        let hash = commit(&wt_path, "add feature").unwrap();
        assert_eq!(hash.len() >= 4, true);
        let div = divergence(&wt_path, "main").unwrap();
        assert_eq!(div.ahead, 1);
        let logs = log(&wt_path, Some("main")).unwrap();
        assert_eq!(logs[0].subject, "add feature");
        let merged = merge_back(&repo, "main", "nova/demo", "Demo task", Some(&wt_path), true).unwrap();
        assert!(merged.cleaned);
        assert!(!wt_path.exists());
        assert!(repo.join("feature.txt").exists());
        let branches = branches(&repo).unwrap();
        assert!(!branches.iter().any(|b| b.name == "nova/demo"));
        let _ = fs::remove_dir_all(&repo);
    }

    #[test]
    fn discard_handles_tracked_and_untracked() {
        let repo = tmp_repo("discard");
        fs::write(repo.join("README.md"), "changed\n").unwrap();
        fs::write(repo.join("scratch.txt"), "temp\n").unwrap();
        discard(&repo, &["README.md".into(), "scratch.txt".into()]).unwrap();
        assert_eq!(fs::read_to_string(repo.join("README.md")).unwrap(), "# demo\n");
        assert!(!repo.join("scratch.txt").exists());
        let _ = fs::remove_dir_all(&repo);
    }
}