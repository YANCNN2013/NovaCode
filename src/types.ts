export type ThemeName = 'carbon' | 'porcelain';
export type PromptMode = 'arg' | 'stdin' | 'none';
export type SessionStatus = 'idle' | 'running' | 'review' | 'merged' | 'archived';
export type TabId = 'terminal' | 'changes' | 'files' | 'brief';

export interface AgentPreset {
  id: string;
  name: string;
  program: string;
  args: string[];
  promptMode: PromptMode;
  color: string;
  tagline: string;
  custom?: boolean;
}

export interface Repo {
  id: string;
  name: string;
  path: string;
  addedAt: number;
}

export interface Session {
  id: string;
  title: string;
  brief: string;
  repoId: string;
  repoPath: string;
  baseBranch: string;
  branch: string;
  worktreePath: string;
  agentId: string;
  agentName: string;
  program: string;
  args: string[];
  promptMode: PromptMode;
  status: SessionStatus;
  createdAt: number;
  updatedAt: number;
  mergedAt?: number | null;
  lastActiveAt?: number;
  archived?: boolean;
}

export interface Settings {
  theme: ThemeName;
  terminalFontSize: number;
  editorFontSize: number;
  worktreeRoot: string;
  autoSendBrief: boolean;
  customAgents: AgentPreset[];
}

export interface AppState {
  version: number;
  settings: Settings;
  repos: Repo[];
  sessions: Session[];
}

export interface AppPaths {
  home: string;
  configDir: string;
  configFile: string;
  worktreeRoot: string;
  shell: string;
  platform: 'windows' | 'macos' | 'linux';
  version: string;
}

export interface RepoInfo {
  root: string;
  name: string;
  branch: string;
  branches: string[];
  dirty: number;
}

export interface BranchInfo {
  name: string;
  short: string;
  time: string;
  subject: string;
}

export interface GitChange {
  path: string;
  orig?: string | null;
  index: string;
  worktree: string;
  kind: 'modified' | 'added' | 'deleted' | 'renamed' | 'untracked' | 'conflicted' | string;
  staged: boolean;
  unstaged: boolean;
}

export interface CommitInfo {
  hash: string;
  short: string;
  subject: string;
  author: string;
  time: string;
}

export interface Divergence {
  ahead: number;
  behind: number;
}

export interface WorktreeInfo {
  path: string;
  branch: string;
}

export interface MergeResult {
  commit: string;
  cleaned: boolean;
  baseBranch: string;
}

export interface FsEntry {
  name: string;
  path: string;
  isDir: boolean;
  isSymlink: boolean;
}

export interface PtySpawnInfo {
  id: string;
  program: string;
  resolved: string;
  args: string[];
}

export interface Route {
  view: 'home' | 'session' | 'settings';
  sessionId?: string;
  tab?: TabId;
}

export interface Toast {
  id: number;
  kind: 'info' | 'success' | 'error' | 'warn';
  title: string;
  detail?: string;
}