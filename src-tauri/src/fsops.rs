use serde::Serialize;
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;

#[cfg(windows)]
use std::os::windows::process::CommandExt;
#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AppPaths {
    pub home: String,
    pub config_dir: String,
    pub config_file: String,
    pub worktree_root: String,
    pub shell: String,
    pub platform: String,
    pub version: String,
}

fn base_dir() -> PathBuf {
    if let Some(custom) = std::env::var_os("NOVA_ADE_HOME") {
        return PathBuf::from(custom);
    }
    let home = std::env::var_os("USERPROFILE")
        .or_else(|| std::env::var_os("HOME"))
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from("."));
    home.join(".nova-ade")
}

pub fn ensure_dirs() -> Result<(), String> {
    let dir = base_dir();
    fs::create_dir_all(dir.join("worktrees")).map_err(|e| format!("无法创建 {}：{e}", dir.display()))?;
    Ok(())
}

fn default_shell() -> String {
    #[cfg(windows)]
    {
        if crate::pty::find_executable("pwsh").is_some() {
            "pwsh".into()
        } else {
            "powershell.exe".into()
        }
    }
    #[cfg(not(windows))]
    {
        std::env::var("SHELL").unwrap_or_else(|_| "bash".into())
    }
}

pub fn app_paths() -> Result<AppPaths, String> {
    ensure_dirs()?;
    let dir = base_dir();
    let config_file = dir.join("config.json");
    let worktree_root = dir.join("worktrees");
    Ok(AppPaths {
        home: normalize(&dir),
        config_dir: normalize(&dir),
        config_file: normalize(&config_file),
        worktree_root: normalize(&worktree_root),
        shell: default_shell(),
        platform: if cfg!(windows) { "windows" } else if cfg!(target_os = "macos") { "macos" } else { "linux" }.into(),
        version: env!("CARGO_PKG_VERSION").to_string(),
    })
}

fn normalize(p: &Path) -> String {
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

pub fn load_state() -> Result<Option<String>, String> {
    ensure_dirs()?;
    let dir = base_dir();
    let file = dir.join("config.json");
    if !file.exists() {
        return Ok(None);
    }
    fs::read_to_string(&file)
        .map(Some)
        .map_err(|e| format!("无法读取配置 {}：{e}", file.display()))
}

pub fn save_state(content: &str) -> Result<String, String> {
    ensure_dirs()?;
    let value: serde_json::Value =
        serde_json::from_str(content).map_err(|e| format!("配置 JSON 格式无效：{e}"))?;
    let pretty = serde_json::to_string_pretty(&value).map_err(|e| e.to_string())?;
    let dir = base_dir();
    let file = dir.join("config.json");
    let tmp = dir.join("config.json.tmp");
    fs::write(&tmp, pretty.as_bytes()).map_err(|e| format!("无法写入配置：{e}"))?;
    if file.exists() {
        let backup = dir.join("config.json.bak");
        let _ = fs::copy(&file, backup);
        let _ = fs::remove_file(&file);
    }
    fs::rename(&tmp, &file).or_else(|_| {
        fs::write(&file, pretty.as_bytes()).map_err(|e| format!("无法保存配置：{e}"))
    })?;
    Ok(normalize(&file))
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FsEntry {
    pub name: String,
    pub path: String,
    pub is_dir: bool,
    pub is_symlink: bool,
}

pub fn list_dir(path: &str) -> Result<Vec<FsEntry>, String> {
    let dir = Path::new(path);
    let rd = fs::read_dir(dir).map_err(|e| format!("无法读取目录 {}：{e}", dir.display()))?;
    let mut entries = Vec::new();
    for item in rd.flatten() {
        let name = item.file_name().to_string_lossy().to_string();
        if name == ".git" {
            continue;
        }
        let meta = match item.metadata() {
            Ok(m) => m,
            Err(_) => continue,
        };
        let symlink = item.file_type().map(|t| t.is_symlink()).unwrap_or(false);
        let is_dir = if symlink { item.path().is_dir() } else { meta.is_dir() };
        entries.push(FsEntry {
            name,
            path: normalize(&item.path()),
            is_dir,
            is_symlink: symlink,
        });
    }
    entries.sort_by(|a, b| {
        b.is_dir
            .cmp(&a.is_dir)
            .then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase()))
    });
    Ok(entries)
}

pub fn read_text_file(path: &str) -> Result<String, String> {
    let p = Path::new(path);
    let meta = fs::metadata(p).map_err(|e| format!("无法读取文件：{e}"))?;
    if meta.len() > 2 * 1024 * 1024 {
        return Err(format!(
            "文件过大（{:.1} MB），Nova ADE 编辑器仅直接打开 2 MB 以内的文本文件。",
            meta.len() as f64 / 1048576.0
        ));
    }
    let bytes = fs::read(p).map_err(|e| format!("无法读取文件：{e}"))?;
    if bytes.iter().take(8192).any(|b| *b == 0) {
        return Err("这是二进制文件，无法以文本方式编辑。".into());
    }
    String::from_utf8(bytes).map_err(|_| "文件不是有效的 UTF-8 文本。".into())
}

pub fn write_text_file(path: &str, content: &str) -> Result<(), String> {
    fs::write(path, content.as_bytes()).map_err(|e| format!("保存失败：{e}"))
}

pub fn open_in_explorer(path: &str) -> Result<(), String> {
    let p = Path::new(path);
    #[cfg(windows)]
    {
        let mut cmd = Command::new("explorer.exe");
        if p.is_file() {
            cmd.arg(format!("/select,{}", normalize(p)));
        } else {
            cmd.arg(p);
        }
        cmd.spawn().map_err(|e| format!("无法打开资源管理器：{e}"))?;
        return Ok(());
    }
    #[cfg(target_os = "macos")]
    {
        Command::new("open").arg(p).spawn().map_err(|e| e.to_string())?;
        return Ok(());
    }
    #[cfg(all(unix, not(target_os = "macos")))]
    {
        Command::new("xdg-open").arg(p).spawn().map_err(|e| e.to_string())?;
        return Ok(());
    }
    #[allow(unreachable_code)]
    Ok(())
}

/// Kill a process tree started by a command (used only in tests/cleanup helpers).
#[allow(dead_code)]
pub fn kill_tree(pid: u32) {
    #[cfg(windows)]
    {
        let mut cmd = Command::new("taskkill");
        cmd.args(["/PID", &pid.to_string(), "/T", "/F"]);
        cmd.creation_flags(CREATE_NO_WINDOW);
        let _ = cmd.output();
    }
    #[cfg(not(windows))]
    {
        let _ = pid;
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn list_and_read_write_roundtrip() {
        let dir = std::env::temp_dir().join(format!("nova-ade-fs-test-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(dir.join(".git")).unwrap();
        fs::create_dir_all(dir.join("src")).unwrap();
        fs::write(dir.join("src/main.ts"), "console.log('hi');\n").unwrap();
        fs::write(dir.join("README.md"), "# hi\n").unwrap();
        let entries = list_dir(dir.to_str().unwrap()).unwrap();
        assert_eq!(entries.len(), 2);
        assert!(entries[0].is_dir);
        assert_eq!(entries[0].name, "src");
        let file = dir.join("README.md");
        write_text_file(file.to_str().unwrap(), "updated\n").unwrap();
        assert_eq!(read_text_file(file.to_str().unwrap()).unwrap(), "updated\n");
        let _ = fs::remove_dir_all(&dir);
    }
}