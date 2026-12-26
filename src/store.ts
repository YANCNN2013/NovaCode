import { api, errorText, isTauri } from './bridge';
import { allAgents, sanitizeAgent } from './agents';
import type { AppPaths, AppState, BranchInfo, GatePolicy, Race, Route, Session, Settings, ThemeName, Toast } from './types';

export interface SessionStat {
  changes: number;
  ahead: number;
}

export const DEFAULT_GATE_POLICY: GatePolicy = {
  verifyCommand: '',
  maxChangedFiles: 20,
  maxChangedLines: 1200,
  forbiddenPaths: ['.github/workflows/**', '.env', '.env.*', '*.pem', '*.key'],
  timeoutSecs: 120,
};

const DEFAULT_SETTINGS: Settings = {
  theme: 'carbon',
  terminalFontSize: 13,
  editorFontSize: 13,
  worktreeRoot: '',
  autoSendBrief: true,
  customAgents: [],
  mergeGate: { ...DEFAULT_GATE_POLICY, forbiddenPaths: [...DEFAULT_GATE_POLICY.forbiddenPaths] },
};

type Listener = (reason: string) => void;

export class Store {
  state: AppState = {
    version: 4,
    settings: { ...DEFAULT_SETTINGS, mergeGate: sanitizeGatePolicy(undefined) },
    repos: [],
    sessions: [],
    races: [],
  };
  paths!: AppPaths;
  route: Route = { view: 'home' };
  detected: Record<string, string> = {};
  repoBranches: Record<string, BranchInfo[]> = {};
  stats: Record<string, SessionStat> = {};
  toasts: Toast[] = [];
  ready = false;
  preview = !isTauri;

  private listeners = new Set<Listener>();
  private saveTimer: number | null = null;
  private toastSeq = 1;
  private saving = false;

  subscribe(fn: Listener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  emit(reason = 'update'): void {
    for (const fn of [...this.listeners]) fn(reason);
  }

  async init(): Promise<void> {
    this.paths = await api.appPaths();
    this.state.settings.worktreeRoot = this.state.settings.worktreeRoot || this.paths.worktreeRoot;

    let raw: string | null = null;
    try {
      raw = await api.loadState();
    } catch (err) {
      this.toast('warn', '读取配置失败，已使用默认配置', errorText(err));
    }
    if (raw) {
      try {
        const parsed = JSON.parse(raw) as Partial<AppState>;
        const settings = { ...DEFAULT_SETTINGS, ...(parsed.settings ?? {}) };
        settings.theme = settings.theme === 'porcelain' ? 'porcelain' : 'carbon';
        settings.customAgents = Array.isArray(settings.customAgents)
          ? settings.customAgents.map((a) => sanitizeAgent(a))
          : [];
        settings.worktreeRoot = settings.worktreeRoot || this.paths.worktreeRoot;
        settings.terminalFontSize = clamp(settings.terminalFontSize, 10, 22);
        settings.editorFontSize = clamp(settings.editorFontSize, 10, 22);
        settings.mergeGate = sanitizeGatePolicy(parsed.settings?.mergeGate);
        this.state = {
          version: 4,
          settings,
          repos: Array.isArray(parsed.repos) ? parsed.repos : [],
          sessions: Array.isArray(parsed.sessions)
            ? parsed.sessions.map((s) => ({
                ...s,
                args: Array.isArray(s.args) ? s.args : [],
                promptMode: s.promptMode ?? 'stdin',
                status: s.status ?? 'idle',
                raceId: s.raceId ?? null,
              }))
            : [],
          races: Array.isArray(parsed.races) ? sanitizeRaces(parsed.races) : [],
        };
      } catch (err) {
        this.toast('warn', '配置文件无法解析，已使用默认配置', errorText(err));
      }
    }

    this.applyTheme(this.state.settings.theme);
    await this.detectAgents();
    this.ready = true;

    if (!isTauri) {
      this.initPreviewRoute();
    }
    this.emit();
    void this.refreshAllStats();
  }

  private initPreviewRoute(): void {
    const hash = new URLSearchParams(location.hash.replace(/^#/, ''));
    const demo = hash.get('demo');
    const tab = hash.get('tab') as Route['tab'] | null;
    if (demo === 'home') {
      this.route = { view: 'home' };
    } else if (demo === 'settings') {
      this.route = { view: 'settings' };
    } else if (demo === 'race') {
      const id = hash.get('hub') === '1' ? undefined : hash.get('id') || this.state.races[0]?.id;
      this.route = { view: 'race', raceId: id ?? undefined };
    } else if (demo === 'session' || (demo === 'changes' && this.state.sessions[0])) {
      const id = hash.get('id') || this.state.sessions[0]?.id;
      this.route = { view: 'session', sessionId: id, tab: tab ?? (demo === 'changes' ? 'changes' : 'terminal') };
    } else {
      this.route = { view: 'home' };
    }
  }

  private async detectAgents(): Promise<void> {
    try {
      const programs = new Set<string>();
      for (const a of allAgents(this.state.settings.customAgents)) {
        if (a.program) programs.add(a.program);
      }
      if (this.paths.shell) programs.add(this.paths.shell);
      this.detected = await api.detectAgents([...programs]);
    } catch {
      this.detected = {};
    }
  }

  async refreshAgents(): Promise<void> {
    await this.detectAgents();
    this.emit('agents');
  }

  async refreshBranches(repoPath: string): Promise<BranchInfo[]> {
    try {
      const list = await api.branches(repoPath);
      this.repoBranches[repoPath] = list;
      return list;
    } catch {
      return this.repoBranches[repoPath] ?? [];
    }
  }

  applyTheme(theme: ThemeName): void {
    document.documentElement.dataset.theme = theme;
    this.state.settings.theme = theme;
  }

  setRoute(route: Route): void {
    this.route = route;
    this.emit('route');
  }

  update(mutator: (s: AppState) => void, opts: { silent?: boolean; persist?: boolean } = {}): void {
    mutator(this.state);
    if (opts.persist !== false) this.persist();
    if (!opts.silent) this.emit();
  }

  persist(): void {
    if (this.saveTimer !== null) window.clearTimeout(this.saveTimer);
    this.saveTimer = window.setTimeout(() => {
      this.saveTimer = null;
      void this.flush();
    }, 260);
  }

  async flush(): Promise<void> {
    if (this.saving) {
      this.persist();
      return;
    }
    this.saving = true;
    try {
      await api.saveState(JSON.stringify(this.state, null, 2));
    } catch (err) {
      this.toast('error', '保存配置失败', errorText(err));
    } finally {
      this.saving = false;
    }
  }

  toast(kind: Toast['kind'], title: string, detail?: string): void {
    const t: Toast = { id: this.toastSeq++, kind, title, detail };
    this.toasts = [...this.toasts.slice(-3), t];
    this.emit('toast');
    window.setTimeout(() => {
      this.toasts = this.toasts.filter((x) => x.id !== t.id);
      this.emit('toast');
    }, kind === 'error' ? 7000 : 4200);
  }

  dismissToast(id: number): void {
    this.toasts = this.toasts.filter((x) => x.id !== id);
    this.emit('toast');
  }

  session(id: string | undefined): Session | undefined {
    if (!id) return undefined;
    return this.state.sessions.find((s) => s.id === id);
  }

  race(id: string | undefined): Race | undefined {
    if (!id) return undefined;
    return this.state.races.find((r) => r.id === id);
  }

  activeRaces(): Race[] {
    return this.state.races.filter((r) => !r.winnerId);
  }

  repo(id: string | undefined) {
    if (!id) return undefined;
    return this.state.repos.find((r) => r.id === id);
  }

  activeSessions(): Session[] {
    return this.state.sessions.filter((s) => !s.archived && s.status !== 'merged');
  }

  async refreshAllStats(): Promise<void> {
    await Promise.all(
      this.state.sessions
        .filter((s) => !s.archived)
        .map(async (s) => {
          try {
            const changes = await api.status(s.worktreePath);
            let ahead = 0;
            try {
              ahead = (await api.divergence(s.worktreePath, s.baseBranch)).ahead;
            } catch {
              ahead = 0;
            }
            this.stats[s.id] = { changes: changes.length, ahead };
          } catch {
            // Worktree may have been removed externally; leave stats empty.
          }
        }),
    );
    if (this.ready) this.emit('stats');
  }

  async refreshStat(session: Session): Promise<void> {
    try {
      const changes = await api.status(session.worktreePath);
      let ahead = 0;
      try {
        ahead = (await api.divergence(session.worktreePath, session.baseBranch)).ahead;
      } catch {
        ahead = 0;
      }
      this.stats[session.id] = { changes: changes.length, ahead };
    } catch {
      this.stats[session.id] = { changes: 0, ahead: 0 };
    }
  }
}

function clamp(n: number, min: number, max: number): number {
  if (!Number.isFinite(n)) return min;
  return Math.min(max, Math.max(min, Math.round(n)));
}

export function sanitizeGatePolicy(raw: Partial<GatePolicy> | undefined): GatePolicy {
  const p = raw ?? {};
  return {
    verifyCommand: typeof p.verifyCommand === 'string' ? p.verifyCommand : DEFAULT_GATE_POLICY.verifyCommand,
    maxChangedFiles: clamp(Number(p.maxChangedFiles ?? DEFAULT_GATE_POLICY.maxChangedFiles), 1, 5000),
    maxChangedLines: clamp(Number(p.maxChangedLines ?? DEFAULT_GATE_POLICY.maxChangedLines), 1, 200000),
    forbiddenPaths: Array.isArray(p.forbiddenPaths)
      ? p.forbiddenPaths.map(String).filter((x) => x.trim().length > 0)
      : [...DEFAULT_GATE_POLICY.forbiddenPaths],
    timeoutSecs: clamp(Number(p.timeoutSecs ?? DEFAULT_GATE_POLICY.timeoutSecs), 5, 1800),
  };
}

function sanitizeRaces(raw: unknown[]): Race[] {
  const races: Race[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const r = item as Partial<Race>;
    if (!r.id || typeof r.id !== 'string') continue;
    races.push({
      id: r.id,
      title: String(r.title ?? '同题多跑'),
      brief: String(r.brief ?? ''),
      repoId: String(r.repoId ?? ''),
      repoPath: String(r.repoPath ?? ''),
      baseBranch: String(r.baseBranch ?? 'main'),
      candidateIds: Array.isArray(r.candidateIds) ? r.candidateIds.map(String) : [],
      verifyCommand: typeof r.verifyCommand === 'string' ? r.verifyCommand : '',
      createdAt: Number(r.createdAt ?? Date.now()),
      updatedAt: Number(r.updatedAt ?? Date.now()),
      winnerId: typeof r.winnerId === 'string' ? r.winnerId : null,
    });
  }
  return races;
}

export const store = new Store();
export function defaultSettings(): Settings {
  return { ...DEFAULT_SETTINGS, mergeGate: sanitizeGatePolicy(undefined) };
}