use portable_pty::{native_pty_system, Child, CommandBuilder, MasterPty, PtySize};
use serde::Serialize;
use std::collections::HashMap;
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use tauri::{AppHandle, Emitter};

struct PtyHandle {
    master: Box<dyn MasterPty + Send>,
    writer: Box<dyn Write + Send>,
    child: Box<dyn Child + Send + Sync>,
}

#[derive(Default)]
pub struct PtyManager {
    sessions: Mutex<HashMap<String, Arc<Mutex<PtyHandle>>>>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PtySpawnInfo {
    pub id: String,
    pub program: String,
    pub resolved: String,
    pub args: Vec<String>,
}

#[derive(Debug, Clone, Serialize)]
struct PtyOutputPayload {
    id: String,
    data: String,
}

#[derive(Debug, Clone, Serialize)]
struct PtyExitPayload {
    id: String,
}

struct LaunchSpec {
    program: PathBuf,
    args: Vec<String>,
    resolved: String,
}

/// Locate an executable on PATH, honoring PATHEXT on Windows.
pub fn find_executable(program: &str) -> Option<PathBuf> {
    let trimmed = program.trim().trim_matches('"');
    if trimmed.is_empty() {
        return None;
    }
    let direct = Path::new(trimmed);
    if direct.is_absolute() || trimmed.contains('/') || trimmed.contains('\\') {
        return find_with_extensions(direct);
    }
    let path_var = std::env::var_os("PATH")?;
    let has_ext = direct.extension().is_some();
    for dir in std::env::split_paths(&path_var) {
        if dir.as_os_str().is_empty() {
            continue;
        }
        if has_ext {
            let cand = dir.join(trimmed);
            if cand.is_file() {
                return Some(cand);
            }
        }
        #[cfg(windows)]
        {
            let pathext = std::env::var("PATHEXT").unwrap_or_else(|_| ".COM;.EXE;.BAT;.CMD".into());
            for ext in pathext.split(';').filter(|s| !s.is_empty()) {
                let cand = dir.join(format!("{}{}", trimmed, ext.to_lowercase()));
                if cand.is_file() {
                    return Some(cand);
                }
            }
        }
        #[cfg(not(windows))]
        {
            let cand = dir.join(trimmed);
            if cand.is_file() {
                return Some(cand);
            }
        }
    }
    None
}

fn find_with_extensions(path: &Path) -> Option<PathBuf> {
    if path.is_file() {
        return Some(path.to_path_buf());
    }
    #[cfg(windows)]
    {
        let pathext = std::env::var("PATHEXT").unwrap_or_else(|_| ".COM;.EXE;.BAT;.CMD".into());
        for ext in pathext.split(';').filter(|s| !s.is_empty()) {
            let mut p = path.as_os_str().to_os_string();
            p.push(ext.to_lowercase());
            let cand = PathBuf::from(p);
            if cand.is_file() {
                return Some(cand);
            }
        }
    }
    None
}

fn build_launch_spec(program: &str, args: &[String]) -> Result<LaunchSpec, String> {
    let exe = find_executable(program)
        .ok_or_else(|| format!("未找到可执行文件：{program}（请确认已安装并在 PATH 中）"))?;
    let resolved = exe.to_string_lossy().to_string();

    #[cfg(windows)]
    {
        let ext = exe
            .extension()
            .map(|e| e.to_string_lossy().to_lowercase())
            .unwrap_or_default();
        if ext == "cmd" || ext == "bat" {
            let cmd_exe = find_executable("cmd.exe").unwrap_or_else(|| PathBuf::from("cmd.exe"));
            let mut full_args = vec!["/C".to_string(), resolved.clone()];
            full_args.extend(args.iter().cloned());
            return Ok(LaunchSpec {
                program: cmd_exe,
                args: full_args,
                resolved,
            });
        }
        if ext == "ps1" {
            let ps = find_executable("powershell.exe")
                .unwrap_or_else(|| PathBuf::from("powershell.exe"));
            let mut full_args = vec![
                "-NoLogo".to_string(),
                "-NoProfile".to_string(),
                "-ExecutionPolicy".to_string(),
                "Bypass".to_string(),
                "-File".to_string(),
                resolved.clone(),
            ];
            full_args.extend(args.iter().cloned());
            return Ok(LaunchSpec {
                program: ps,
                args: full_args,
                resolved,
            });
        }
    }

    Ok(LaunchSpec {
        program: exe,
        args: args.to_vec(),
        resolved,
    })
}

impl PtyManager {
    pub fn spawn(
        &self,
        app: AppHandle,
        id: String,
        program: String,
        args: Vec<String>,
        cwd: String,
        cols: u16,
        rows: u16,
    ) -> Result<PtySpawnInfo, String> {
        let cwd_path = Path::new(&cwd);
        if !cwd_path.is_dir() {
            return Err(format!("工作目录不存在：{cwd}"));
        }
        self.kill(&id);

        let spec = build_launch_spec(&program, &args)?;
        let mut builder = CommandBuilder::new(&spec.program);
        builder.cwd(cwd_path);
        builder.env("TERM", "xterm-256color");
        builder.env("COLORTERM", "truecolor");
        for a in &spec.args {
            builder.arg(a);
        }

        let pty_system = native_pty_system();
        let pair = pty_system
            .openpty(PtySize {
                rows: rows.max(4),
                cols: cols.max(20),
                pixel_width: 0,
                pixel_height: 0,
            })
            .map_err(|e| format!("无法创建 PTY：{e}"))?;

        let child = pair
            .slave
            .spawn_command(builder)
            .map_err(|e| format!("无法启动 {program}：{e}"))?;
        drop(pair.slave);

        let mut reader = pair
            .master
            .try_clone_reader()
            .map_err(|e| format!("无法读取终端输出：{e}"))?;
        let writer = pair
            .master
            .take_writer()
            .map_err(|e| format!("无法写入终端：{e}"))?;

        let handle = Arc::new(Mutex::new(PtyHandle {
            master: pair.master,
            writer,
            child,
        }));
        self.sessions.lock().unwrap().insert(id.clone(), handle);

        let emit_id = id.clone();
        std::thread::spawn(move || {
            let mut buf = [0u8; 8192];
            loop {
                match reader.read(&mut buf) {
                    Ok(0) => break,
                    Ok(n) => {
                        let data = String::from_utf8_lossy(&buf[..n]).to_string();
                        let _ = app.emit(
                            "pty-output",
                            PtyOutputPayload {
                                id: emit_id.clone(),
                                data,
                            },
                        );
                    }
                    Err(_) => break,
                }
            }
            let _ = app.emit("pty-exit", PtyExitPayload { id: emit_id });
        });

        Ok(PtySpawnInfo {
            id,
            program,
            resolved: spec.resolved,
            args,
        })
    }

    pub fn write(&self, id: &str, data: &str) -> Result<(), String> {
        let handle = {
            let map = self.sessions.lock().unwrap();
            map.get(id).cloned()
        };
        let handle = handle.ok_or_else(|| "终端会话未运行".to_string())?;
        let mut guard = handle.lock().unwrap();
        guard
            .writer
            .write_all(data.as_bytes())
            .map_err(|e| format!("写入终端失败：{e}"))?;
        guard.writer.flush().map_err(|e| e.to_string())
    }

    pub fn resize(&self, id: &str, cols: u16, rows: u16) -> Result<(), String> {
        let handle = {
            let map = self.sessions.lock().unwrap();
            map.get(id).cloned()
        };
        if let Some(handle) = handle {
            let guard = handle.lock().unwrap();
            guard
                .master
                .resize(PtySize {
                    rows: rows.max(4),
                    cols: cols.max(20),
                    pixel_width: 0,
                    pixel_height: 0,
                })
                .map_err(|e| e.to_string())?;
        }
        Ok(())
    }

    pub fn kill(&self, id: &str) {
        let handle = {
            let mut map = self.sessions.lock().unwrap();
            map.remove(id)
        };
        if let Some(handle) = handle {
            let mut guard = handle.lock().unwrap();
            let _ = guard.child.kill();
        }
    }

    pub fn is_running(&self, id: &str) -> bool {
        let map = self.sessions.lock().unwrap();
        map.contains_key(id)
    }

    pub fn kill_all(&self) {
        let handles: Vec<_> = {
            let mut map = self.sessions.lock().unwrap();
            map.drain().map(|(_, h)| h).collect()
        };
        for h in handles {
            if let Ok(mut g) = h.lock() {
                let _ = g.child.kill();
            }
        }
    }
}