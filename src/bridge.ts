import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { open } from '@tauri-apps/plugin-dialog';
import type {
  AppPaths,
  BranchInfo,
  CandidateReport,
  CommitInfo,
  Divergence,
  FsEntry,
  GatePolicy,
  GateReport,
  GitChange,
  MergeResult,
  PtySpawnInfo,
  RebaseResult,
  RepoInfo,
  ShipResult,
  WorktreeInfo,
} from './types';
import { MockBackend } from './mock';

export const isTauri = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

const mock = new MockBackend();

export interface Backend {
  appPaths(): Promise<AppPaths>;
  loadState(): Promise<string | null>;
  saveState(content: string): Promise<string>;
  checkRepo(path: string): Promise<RepoInfo>;
  branches(repoPath: string): Promise<BranchInfo[]>;
  status(worktree: string): Promise<GitChange[]>;
  diff(worktree: string, file: string | null, staged: boolean): Promise<string>;
  stage(worktree: string, paths: string[]): Promise<void>;
  unstage(worktree: string, paths: string[]): Promise<void>;
  discard(worktree: string, paths: string[]): Promise<void>;
  commit(worktree: string, message: string): Promise<string>;
  log(worktree: string, baseBranch: string | null): Promise<CommitInfo[]>;
  divergence(worktree: string, baseBranch: string): Promise<Divergence>;
  createWorktree(repoPath: string, baseBranch: string, branch: string, worktreeRoot: string, sessionId: string): Promise<WorktreeInfo>;
  removeWorktree(repoPath: string, worktreePath: string, branch: string | null, deleteBranch: boolean): Promise<void>;
  mergeBack(repoPath: string, baseBranch: string, branch: string, title: string, worktreePath: string | null, cleanup: boolean): Promise<MergeResult>;
  candidateReport(worktree: string, baseBranch: string): Promise<CandidateReport>;
  gateCheck(worktree: string, baseBranch: string, policy: GatePolicy, runVerification: boolean): Promise<GateReport>;
  shipCandidate(repoPath: string, baseBranch: string, branch: string, title: string, worktreePath: string, cleanup: boolean, policy: GatePolicy, allowFailedGate: boolean): Promise<ShipResult>;
  rebaseOnto(worktree: string, baseBranch: string): Promise<RebaseResult>;
  listDir(path: string): Promise<FsEntry[]>;
  readFile(path: string): Promise<string>;
  writeFile(path: string, content: string): Promise<void>;
  openExplorer(path: string): Promise<void>;
  detectAgents(programs: string[]): Promise<Record<string, string>>;
  onPtyOutput(cb: (p: { id: string; data: string }) => void): () => void;
  onPtyExit(cb: (p: { id: string }) => void): () => void;
  ptySpawn(id: string, program: string, args: string[], cwd: string, cols: number, rows: number): Promise<PtySpawnInfo>;
  ptyWrite(id: string, data: string): Promise<void>;
  ptyResize(id: string, cols: number, rows: number): Promise<void>;
  ptyKill(id: string): Promise<void>;
  ptyRunning(id: string): Promise<boolean>;
}

const tauriBackend: Backend = {
  appPaths: () => invoke<AppPaths>('app_paths'),
  loadState: () => invoke<string | null>('load_state'),
  saveState: (content) => invoke<string>('save_state', { content }),
  checkRepo: (path) => invoke<RepoInfo>('git_check_repo', { path }),
  branches: (repoPath) => invoke<BranchInfo[]>('git_branches', { repoPath }),
  status: (worktree) => invoke<GitChange[]>('git_status', { worktree }),
  diff: (worktree, file, staged) => invoke<string>('git_diff', { worktree, file, staged }),
  stage: (worktree, paths) => invoke<void>('git_stage', { worktree, paths }),
  unstage: (worktree, paths) => invoke<void>('git_unstage', { worktree, paths }),
  discard: (worktree, paths) => invoke<void>('git_discard', { worktree, paths }),
  commit: (worktree, message) => invoke<string>('git_commit', { worktree, message }),
  log: (worktree, baseBranch) => invoke<CommitInfo[]>('git_log', { worktree, baseBranch }),
  divergence: (worktree, baseBranch) => invoke<Divergence>('git_divergence', { worktree, baseBranch }),
  createWorktree: (repoPath, baseBranch, branch, worktreeRoot, sessionId) =>
    invoke<WorktreeInfo>('git_create_worktree', { repoPath, baseBranch, branch, worktreeRoot, sessionId }),
  removeWorktree: (repoPath, worktreePath, branch, deleteBranch) =>
    invoke<void>('git_remove_worktree', { repoPath, worktreePath, branch, deleteBranch }),
  mergeBack: (repoPath, baseBranch, branch, title, worktreePath, cleanup) =>
    invoke<MergeResult>('git_merge_back', { repoPath, baseBranch, branch, title, worktreePath, cleanup }),
  candidateReport: (worktree, baseBranch) => invoke<CandidateReport>('git_candidate_report', { worktree, baseBranch }),
  gateCheck: (worktree, baseBranch, policy, runVerification) =>
    invoke<GateReport>('git_gate_check', { worktree, baseBranch, policy, runVerification }),
  shipCandidate: (repoPath, baseBranch, branch, title, worktreePath, cleanup, policy, allowFailedGate) =>
    invoke<ShipResult>('git_ship_candidate', { repoPath, baseBranch, branch, title, worktreePath, cleanup, policy, allowFailedGate }),
  rebaseOnto: (worktree, baseBranch) => invoke<RebaseResult>('git_rebase_onto', { worktree, baseBranch }),
  listDir: (path) => invoke<FsEntry[]>('list_dir', { path }),
  readFile: (path) => invoke<string>('read_text_file', { path }),
  writeFile: (path, content) => invoke<void>('write_text_file', { path, content }),
  openExplorer: (path) => invoke<void>('open_in_explorer', { path }),
  detectAgents: (programs) => invoke<Record<string, string>>('detect_agents', { programs }),
  onPtyOutput: (cb) => {
    let unlisten: (() => void) | null = null;
    let disposed = false;
    void listen<{ id: string; data: string }>('pty-output', (e) => cb(e.payload)).then((fn) => {
      if (disposed) fn();
      else unlisten = fn;
    });
    return () => {
      disposed = true;
      unlisten?.();
    };
  },
  onPtyExit: (cb) => {
    let unlisten: (() => void) | null = null;
    let disposed = false;
    void listen<{ id: string }>('pty-exit', (e) => cb(e.payload)).then((fn) => {
      if (disposed) fn();
      else unlisten = fn;
    });
    return () => {
      disposed = true;
      unlisten?.();
    };
  },
  ptySpawn: (id, program, args, cwd, cols, rows) =>
    invoke<PtySpawnInfo>('pty_spawn', { id, program, args, cwd, cols, rows }),
  ptyWrite: (id, data) => invoke<void>('pty_write', { id, data }),
  ptyResize: (id, cols, rows) => invoke<void>('pty_resize', { id, cols, rows }),
  ptyKill: (id) => invoke<void>('pty_kill', { id }),
  ptyRunning: (id) => invoke<boolean>('pty_is_running', { id }),
};

export const api: Backend = isTauri
  ? tauriBackend
  : {
      appPaths: () => mock.appPaths(),
      loadState: () => mock.loadState(),
      saveState: (content) => mock.saveState(content),
      checkRepo: (path) => mock.checkRepo(path),
      branches: () => mock.branches(),
      status: (worktree) => mock.status(worktree),
      diff: (worktree, file, staged) => mock.diff(worktree, file, staged),
      stage: () => mock.stage(),
      unstage: () => mock.unstage(),
      discard: () => mock.discard(),
      commit: (worktree, message) => mock.commit(worktree, message),
      log: () => mock.log(),
      divergence: () => mock.divergence(),
      createWorktree: (repoPath, _base, branch, _root, sessionId) => mock.createWorktree(repoPath, branch, sessionId),
      removeWorktree: () => mock.removeWorktree(),
      mergeBack: (repoPath, baseBranch, branch, title, worktreePath, cleanup) =>
        mock.mergeBack(repoPath, baseBranch, branch, title, worktreePath, cleanup),
      candidateReport: (worktree, baseBranch) => mock.candidateReport(worktree, baseBranch),
      gateCheck: (worktree, baseBranch, policy, runVerification) => mock.gateCheck(worktree, baseBranch, policy, runVerification),
      shipCandidate: (repoPath, baseBranch, branch, title, worktreePath, cleanup, policy, allowFailedGate) =>
        mock.shipCandidate(repoPath, baseBranch, branch, title, worktreePath, cleanup, policy, allowFailedGate),
      rebaseOnto: (worktree, baseBranch) => mock.rebaseOnto(worktree, baseBranch),
      listDir: (path) => mock.listDir(path),
      readFile: (path) => mock.readFile(path),
      writeFile: (path, content) => mock.writeFile(path, content),
      openExplorer: () => mock.openExplorer(),
      detectAgents: (programs) => mock.detectAgents(programs),
      onPtyOutput: (cb) => mock.onPtyOutput(cb),
      onPtyExit: (cb) => mock.onPtyExit(cb),
      ptySpawn: (id, program, args) => mock.ptySpawn(id, program, args),
      ptyWrite: (id, data) => mock.ptyWrite(id, data),
      ptyResize: () => mock.ptyResize(),
      ptyKill: (id) => mock.ptyKill(id),
      ptyRunning: () => mock.ptyRunning(),
    };

export async function pickFolder(): Promise<string | null> {
  if (!isTauri) return 'E:\\Projects\\NovaCode\\demo-workspace\\nova-demo';
  const picked = await open({ directory: true, multiple: false, title: '选择 Git 仓库目录' });
  if (Array.isArray(picked)) return picked[0] ?? null;
  return picked ?? null;
}

export function errorText(err: unknown): string {
  if (typeof err === 'string') return err;
  if (err instanceof Error) return err.message;
  try {
    return JSON.stringify(err);
  } catch {
    return String(err);
  }
}