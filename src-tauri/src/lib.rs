mod fsops;
mod gate;
mod git;
mod pty;

use pty::PtyManager;
use std::collections::HashMap;
use std::path::PathBuf;
use tauri::{AppHandle, Manager, RunEvent, State};

async fn blocking<T, F>(f: F) -> Result<T, String>
where
    T: Send + 'static,
    F: FnOnce() -> Result<T, String> + Send + 'static,
{
    tauri::async_runtime::spawn_blocking(f)
        .await
        .map_err(|e| format!("后台任务失败：{e}"))?
}

#[tauri::command]
fn app_paths() -> Result<fsops::AppPaths, String> {
    fsops::app_paths()
}

#[tauri::command]
async fn load_state() -> Result<Option<String>, String> {
    blocking(fsops::load_state).await
}

#[tauri::command]
async fn save_state(content: String) -> Result<String, String> {
    blocking(move || fsops::save_state(&content)).await
}

#[tauri::command]
async fn list_dir(path: String) -> Result<Vec<fsops::FsEntry>, String> {
    blocking(move || fsops::list_dir(&path)).await
}

#[tauri::command]
async fn read_text_file(path: String) -> Result<String, String> {
    blocking(move || fsops::read_text_file(&path)).await
}

#[tauri::command]
async fn write_text_file(path: String, content: String) -> Result<(), String> {
    blocking(move || fsops::write_text_file(&path, &content)).await
}

#[tauri::command]
async fn open_in_explorer(path: String) -> Result<(), String> {
    blocking(move || fsops::open_in_explorer(&path)).await
}

#[tauri::command]
async fn detect_agents(programs: Vec<String>) -> Result<HashMap<String, String>, String> {
    blocking(move || {
        let mut found = HashMap::new();
        for program in programs {
            if let Some(path) = pty::find_executable(&program) {
                found.insert(program, path.to_string_lossy().to_string());
            }
        }
        Ok(found)
    })
    .await
}

#[tauri::command]
async fn git_check_repo(path: String) -> Result<git::RepoInfo, String> {
    blocking(move || git::check_repo(&PathBuf::from(path))).await
}

#[tauri::command]
async fn git_branches(repo_path: String) -> Result<Vec<git::BranchInfo>, String> {
    blocking(move || git::branches(&PathBuf::from(repo_path))).await
}

#[tauri::command]
async fn git_status(worktree: String) -> Result<Vec<git::GitChange>, String> {
    blocking(move || git::status(&PathBuf::from(worktree))).await
}

#[tauri::command]
async fn git_diff(worktree: String, file: Option<String>, staged: bool) -> Result<String, String> {
    blocking(move || git::diff(&PathBuf::from(worktree), file.as_deref(), staged)).await
}

#[tauri::command]
async fn git_stage(worktree: String, paths: Vec<String>) -> Result<(), String> {
    blocking(move || git::stage(&PathBuf::from(worktree), &paths)).await
}

#[tauri::command]
async fn git_unstage(worktree: String, paths: Vec<String>) -> Result<(), String> {
    blocking(move || git::unstage(&PathBuf::from(worktree), &paths)).await
}

#[tauri::command]
async fn git_discard(worktree: String, paths: Vec<String>) -> Result<(), String> {
    blocking(move || git::discard(&PathBuf::from(worktree), &paths)).await
}

#[tauri::command]
async fn git_commit(worktree: String, message: String) -> Result<String, String> {
    blocking(move || git::commit(&PathBuf::from(worktree), &message)).await
}

#[tauri::command]
async fn git_log(worktree: String, base_branch: Option<String>) -> Result<Vec<git::CommitInfo>, String> {
    blocking(move || git::log(&PathBuf::from(worktree), base_branch.as_deref())).await
}

#[tauri::command]
async fn git_divergence(worktree: String, base_branch: String) -> Result<git::Divergence, String> {
    blocking(move || git::divergence(&PathBuf::from(worktree), &base_branch)).await
}

#[tauri::command]
async fn git_create_worktree(
    repo_path: String,
    base_branch: String,
    branch: String,
    worktree_root: String,
    session_id: String,
) -> Result<git::WorktreeInfo, String> {
    blocking(move || {
        git::create_worktree(
            &PathBuf::from(repo_path),
            &base_branch,
            &branch,
            &PathBuf::from(worktree_root),
            &session_id,
        )
    })
    .await
}

#[tauri::command]
async fn git_remove_worktree(
    repo_path: String,
    worktree_path: String,
    branch: Option<String>,
    delete_branch: bool,
) -> Result<(), String> {
    blocking(move || {
        git::remove_worktree(
            &PathBuf::from(repo_path),
            &PathBuf::from(worktree_path),
            branch.as_deref(),
            delete_branch,
        )
    })
    .await
}

#[tauri::command]
async fn git_merge_back(
    repo_path: String,
    base_branch: String,
    branch: String,
    title: String,
    worktree_path: Option<String>,
    cleanup: bool,
) -> Result<git::MergeResult, String> {
    blocking(move || {
        git::merge_back(
            &PathBuf::from(repo_path),
            &base_branch,
            &branch,
            &title,
            worktree_path.as_deref().map(std::path::Path::new),
            cleanup,
        )
    })
    .await
}

#[tauri::command]
async fn git_candidate_report(
    worktree: String,
    base_branch: String,
) -> Result<gate::CandidateReport, String> {
    blocking(move || gate::candidate_report(&PathBuf::from(worktree), &base_branch)).await
}

#[tauri::command]
async fn git_gate_check(
    worktree: String,
    base_branch: String,
    policy: gate::GatePolicy,
    run_verification: bool,
) -> Result<gate::GateReport, String> {
    blocking(move || {
        gate::gate_check(
            &PathBuf::from(worktree),
            &base_branch,
            &policy,
            run_verification,
        )
    })
    .await
}

#[tauri::command]
async fn git_ship_candidate(
    repo_path: String,
    base_branch: String,
    branch: String,
    title: String,
    worktree_path: String,
    cleanup: bool,
    policy: gate::GatePolicy,
    allow_failed_gate: bool,
) -> Result<gate::ShipResult, String> {
    blocking(move || {
        gate::ship_candidate(
            &PathBuf::from(repo_path),
            &base_branch,
            &branch,
            &title,
            &PathBuf::from(worktree_path),
            cleanup,
            &policy,
            allow_failed_gate,
        )
    })
    .await
}

#[tauri::command]
async fn git_rebase_onto(worktree: String, base_branch: String) -> Result<gate::RebaseResult, String> {
    blocking(move || gate::rebase_onto(&PathBuf::from(worktree), &base_branch)).await
}

#[tauri::command]
fn pty_spawn(
    app: AppHandle,
    manager: State<'_, PtyManager>,
    id: String,
    program: String,
    args: Vec<String>,
    cwd: String,
    cols: u16,
    rows: u16,
) -> Result<pty::PtySpawnInfo, String> {
    manager.spawn(app, id, program, args, cwd, cols, rows)
}

#[tauri::command]
fn pty_write(manager: State<'_, PtyManager>, id: String, data: String) -> Result<(), String> {
    manager.write(&id, &data)
}

#[tauri::command]
fn pty_resize(manager: State<'_, PtyManager>, id: String, cols: u16, rows: u16) -> Result<(), String> {
    manager.resize(&id, cols, rows)
}

#[tauri::command]
fn pty_kill(manager: State<'_, PtyManager>, id: String) -> Result<(), String> {
    manager.kill(&id);
    Ok(())
}

#[tauri::command]
fn pty_is_running(manager: State<'_, PtyManager>, id: String) -> bool {
    manager.is_running(&id)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let _ = fsops::ensure_dirs();
    let app = tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(PtyManager::default())
        .invoke_handler(tauri::generate_handler![
            app_paths,
            load_state,
            save_state,
            list_dir,
            read_text_file,
            write_text_file,
            open_in_explorer,
            detect_agents,
            git_check_repo,
            git_branches,
            git_status,
            git_diff,
            git_stage,
            git_unstage,
            git_discard,
            git_commit,
            git_log,
            git_divergence,
            git_create_worktree,
            git_remove_worktree,
            git_merge_back,
            git_candidate_report,
            git_gate_check,
            git_ship_candidate,
            git_rebase_onto,
            pty_spawn,
            pty_write,
            pty_resize,
            pty_kill,
            pty_is_running,
        ])
        .build(tauri::generate_context!())
        .expect("failed to build Nova ADE");

    app.run(|app_handle, event| {
        if let RunEvent::Exit = event {
            let manager = app_handle.state::<PtyManager>();
            manager.kill_all();
        }
    });
}