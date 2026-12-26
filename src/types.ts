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
  raceId?: string | null;
}

export interface GatePolicy {
  verifyCommand: string;
  maxChangedFiles: number;
  maxChangedLines: number;
  forbiddenPaths: string[];
  timeoutSecs: number;
}

export interface Race {
  id: string;
  title: string;
  brief: string;
  repoId: string;
  repoPath: string;
  baseBranch: string;
  candidateIds: string[];
  verifyCommand?: string;
  createdAt: number;
  updatedAt: number;
  winnerId?: string | null;
}

export interface Settings {
  theme: ThemeName;
  terminalFontSize: number;
  editorFontSize: number;
  worktreeRoot: string;
  autoSendBrief: boolean;
  customAgents: AgentPreset[];
  mergeGate: GatePolicy;
}

export interface AppState {
  version: number;
  settings: Settings;
  repos: Repo[];
  sessions: Session[];
  races: Race[];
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

export interface CandidateFile {
  path: string;
  status: string;
  insertions: number;
  deletions: number;
  binary: boolean;
}

export interface CandidateReport {
  baseBranch: string;
  branch: string;
  head: string;
  files: CandidateFile[];
  filesChanged: number;
  insertions: number;
  deletions: number;
  changedLines: number;
  ahead: number;
  behind: number;
  uncommitted: number;
  commits: CommitInfo[];
}

export interface VerificationResult {
  command: string;
  passed: boolean;
  exitCode: number | null;
  timedOut: boolean;
  durationMs: number;
  output: string;
}

export type GateVerdict = 'pass' | 'warn' | 'fail';
export type GateCheckStatus = 'pass' | 'fail' | 'warn' | 'skip';

export interface GateCheck {
  id: string;
  label: string;
  status: GateCheckStatus;
  detail: string;
}

export interface GateReport {
  report: CandidateReport;
  checks: GateCheck[];
  verdict: GateVerdict;
  verification: VerificationResult | null;
  checkedAt: number;
}

export interface ShipResult {
  merged: boolean;
  gate: GateReport;
  merge: MergeResult | null;
  reason: string | null;
}

export interface RebaseResult {
  ok: boolean;
  conflictedFiles: string[];
  message: string;
  ahead: number;
  behind: number;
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
  view: 'home' | 'session' | 'settings' | 'race';
  sessionId?: string;
  tab?: TabId;
  raceId?: string;
}

export interface Toast {
  id: number;
  kind: 'info' | 'success' | 'error' | 'warn';
  title: string;
  detail?: string;
}