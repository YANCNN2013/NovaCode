import type {
  AppPaths,
  AppState,
  BranchInfo,
  CommitInfo,
  Divergence,
  FsEntry,
  GitChange,
  MergeResult,
  PtySpawnInfo,
  RepoInfo,
  WorktreeInfo,
} from './types';
import { shellAgent } from './agents';

const DEMO_ROOT = 'C:\\Users\\Administrator\\.nova-ade\\worktrees\\nova-demo';

const DEMO_SOURCE: Record<string, string> = {
  'rate-limit.ts': `/**
 * Token bucket rate limiter.
 * One bucket per API key, refilled at a fixed rate.
 */
export interface BucketOptions {
  capacity: number;
  refillPerSecond: number;
  now?: () => number;
}

export class TokenBucket {
  private tokens: number;
  private updatedAt: number;
  private readonly capacity: number;
  private readonly refillPerSecond: number;
  private readonly now: () => number;

  constructor(options: BucketOptions) {
    this.capacity = options.capacity;
    this.refillPerSecond = options.refillPerSecond;
    this.now = options.now ?? Date.now;
    this.tokens = options.capacity;
    this.updatedAt = this.now();
  }

  private refill(): void {
    const timestamp = this.now();
    const elapsed = Math.max(0, timestamp - this.updatedAt) / 1000;
    this.tokens = Math.min(this.capacity, this.tokens + elapsed * this.refillPerSecond);
    this.updatedAt = timestamp;
  }

  tryTake(cost = 1): boolean {
    this.refill();
    if (this.tokens < cost) return false;
    this.tokens -= cost;
    return true;
  }

  get available(): number {
    this.refill();
    return Math.floor(this.tokens);
  }
}
`,
  'rate-limit.test.ts': `import { describe, expect, it } from 'vitest';
import { TokenBucket } from './rate-limit';

describe('TokenBucket', () => {
  it('allows bursts up to capacity', () => {
    let now = 0;
    const bucket = new TokenBucket({ capacity: 3, refillPerSecond: 1, now: () => now });
    expect(bucket.tryTake()).toBe(true);
    expect(bucket.tryTake()).toBe(true);
    expect(bucket.tryTake()).toBe(true);
    expect(bucket.tryTake()).toBe(false);
  });

  it('refills over time', () => {
    let now = 0;
    const bucket = new TokenBucket({ capacity: 2, refillPerSecond: 2, now: () => now });
    bucket.tryTake();
    bucket.tryTake();
    now = 500;
    expect(bucket.tryTake()).toBe(true);
  });
});
`,
  'rate-limit.test.patch': `@@ middleware.ts @@
 import { TokenBucket } from './rate-limit';
 
+const buckets = new Map<string, TokenBucket>();
+
+export function rateLimit(key: string): boolean {
+  let bucket = buckets.get(key);
+  if (!bucket) {
+    bucket = new TokenBucket({ capacity: 60, refillPerSecond: 1.5 });
+    buckets.set(key, bucket);
+  }
+  return bucket.tryTake();
+}
`,
};

const DEMO_CHANGES: GitChange[] = [
  { path: 'src/middleware/rate-limit.ts', index: 'A', worktree: ' ', kind: 'added', staged: true, unstaged: false },
  { path: 'src/middleware/rate-limit.test.ts', index: 'A', worktree: ' ', kind: 'added', staged: true, unstaged: false },
  { path: 'src/middleware/index.ts', index: 'M', worktree: 'M', kind: 'modified', staged: false, unstaged: true },
  { path: 'src/server/app.ts', index: ' ', worktree: 'M', kind: 'modified', staged: false, unstaged: true },
  { path: 'src/config/schema.ts', index: 'M', worktree: ' ', kind: 'modified', staged: true, unstaged: false },
  { path: 'docs/rate-limiting.md', index: ' ', worktree: 'D', kind: 'deleted', staged: false, unstaged: true },
];

const DEMO_DIFF = `diff --git a/src/middleware/index.ts b/src/middleware/index.ts
index 7c1b1b2..e1d9a4f 100644
--- a/src/middleware/index.ts
+++ b/src/middleware/index.ts
@@ -1,10 +1,15 @@
 import { requestId } from './request-id';
 import { logger } from './logger';
+import { rateLimit } from './rate-limit';
 
 export function middleware(req: Request): Response | void {
   const id = requestId(req);
   logger.info({ id, path: req.url });
 
+  const key = req.headers.get('x-api-key') ?? 'anonymous';
+  if (!rateLimit(key)) {
+    return new Response('Too Many Requests', {
+      status: 429,
+      headers: { 'retry-after': '1' },
+    });
+  }
+
   return undefined;
 }
`;

const DEMO_DIFF_NEW = `diff --git a/src/middleware/rate-limit.ts b/src/middleware/rate-limit.ts
new file mode 100644
--- /dev/null
+++ b/src/middleware/rate-limit.ts
@@ -0,0 +1,40 @@
+/**
+ * Token bucket rate limiter.
+ * One bucket per API key, refilled at a fixed rate.
+ */
+export interface BucketOptions {
+  capacity: number;
+  refillPerSecond: number;
+  now?: () => number;
+}
+
+export class TokenBucket {
+  private tokens: number;
+  private updatedAt: number;
+  private readonly capacity: number;
+  private readonly refillPerSecond: number;
+  private readonly now: () => number;
+
+  constructor(options: BucketOptions) {
+    this.capacity = options.capacity;
+    this.refillPerSecond = options.refillPerSecond;
+    this.now = options.now ?? Date.now;
+    this.tokens = options.capacity;
+    this.updatedAt = this.now();
+  }
+
+  private refill(): void {
+    const timestamp = this.now();
+    const elapsed = Math.max(0, timestamp - this.updatedAt) / 1000;
+    this.tokens = Math.min(this.capacity, this.tokens + elapsed * this.refillPerSecond);
+    this.updatedAt = timestamp;
+  }
+
+  tryTake(cost = 1): boolean {
+    this.refill();
+    if (this.tokens < cost) return false;
+    this.tokens -= cost;
+    return true;
+  }
+}
`;

const DEMO_TREE: Record<string, FsEntry[]> = {
  [DEMO_ROOT]: [
    { name: 'docs', path: `${DEMO_ROOT}\\docs`, isDir: true, isSymlink: false },
    { name: 'src', path: `${DEMO_ROOT}\\src`, isDir: true, isSymlink: false },
    { name: 'package.json', path: `${DEMO_ROOT}\\package.json`, isDir: false, isSymlink: false },
    { name: 'README.md', path: `${DEMO_ROOT}\\README.md`, isDir: false, isSymlink: false },
    { name: 'tsconfig.json', path: `${DEMO_ROOT}\\tsconfig.json`, isDir: false, isSymlink: false },
  ],
  [`${DEMO_ROOT}\\src`]: [
    { name: 'config', path: `${DEMO_ROOT}\\src\\config`, isDir: true, isSymlink: false },
    { name: 'middleware', path: `${DEMO_ROOT}\\src\\middleware`, isDir: true, isSymlink: false },
    { name: 'server', path: `${DEMO_ROOT}\\src\\server`, isDir: true, isSymlink: false },
    { name: 'index.ts', path: `${DEMO_ROOT}\\src\\index.ts`, isDir: false, isSymlink: false },
  ],
  [`${DEMO_ROOT}\\src\\middleware`]: [
    { name: 'rate-limit.test.ts', path: `${DEMO_ROOT}\\src\\middleware\\rate-limit.test.ts`, isDir: false, isSymlink: false },
    { name: 'rate-limit.ts', path: `${DEMO_ROOT}\\src\\middleware\\rate-limit.ts`, isDir: false, isSymlink: false },
    { name: 'index.ts', path: `${DEMO_ROOT}\\src\\middleware\\index.ts`, isDir: false, isSymlink: false },
  ],
  [`${DEMO_ROOT}\\src\\config`]: [
    { name: 'schema.ts', path: `${DEMO_ROOT}\\src\\config\\schema.ts`, isDir: false, isSymlink: false },
  ],
  [`${DEMO_ROOT}\\src\\server`]: [
    { name: 'app.ts', path: `${DEMO_ROOT}\\src\\server\\app.ts`, isDir: false, isSymlink: false },
  ],
  [`${DEMO_ROOT}\\docs`]: [
    { name: 'rate-limiting.md', path: `${DEMO_ROOT}\\docs\\rate-limiting.md`, isDir: false, isSymlink: false },
  ],
};

const DEMO_FILES: Record<string, string> = {
  [`${DEMO_ROOT}\\src\\middleware\\rate-limit.ts`]: DEMO_SOURCE['rate-limit.ts'],
  [`${DEMO_ROOT}\\src\\middleware\\rate-limit.test.ts`]: DEMO_SOURCE['rate-limit.test.ts'],
  [`${DEMO_ROOT}\\src\\middleware\\index.ts`]: DEMO_DIFF.replace(/^diff --git[\s\S]*?@@[^\n]*\n/, '')
    .split('\n')
    .filter((l) => l.startsWith(' ') || l.startsWith('+'))
    .map((l) => l.slice(1))
    .join('\n'),
  [`${DEMO_ROOT}\\package.json`]: `{
  "name": "nova-demo-api",
  "private": true,
  "type": "module",
  "scripts": {
    "dev": "tsx watch src/index.ts",
    "test": "vitest run"
  },
  "dependencies": {
    "zod": "^3.24.1"
  },
  "devDependencies": {
    "tsx": "^4.19.2",
    "typescript": "^5.7.2",
    "vitest": "^2.1.8"
  }
}
`,
  [`${DEMO_ROOT}\\README.md`]: `# nova-demo-api

A small HTTP service used to demonstrate Nova ADE session isolation.

## Development

\`\`\`bash
npm install
npm run dev
npm test
\`\`\`
`,
  [`${DEMO_ROOT}\\tsconfig.json`]: `{
  "compilerOptions": {
    "target": "ES2022",
    "module": "NodeNext",
    "strict": true,
    "noEmit": true
  },
  "include": ["src"]
}
`,
  [`${DEMO_ROOT}\\src\\index.ts`]: `import { createServer } from './server/app';

const port = Number(process.env.PORT ?? 3000);
createServer().listen(port, () => {
  console.log(\`nova-demo-api listening on :\${port}\`);
});
`,
  [`${DEMO_ROOT}\\src\\config\\schema.ts`]: `import { z } from 'zod';

export const ConfigSchema = z.object({
  port: z.number().int().min(1).max(65535).default(3000),
  logLevel: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
  rateLimit: z
    .object({
      capacity: z.number().int().positive().default(60),
      refillPerSecond: z.number().positive().default(1.5),
    })
    .default({ capacity: 60, refillPerSecond: 1.5 }),
});
`,
  [`${DEMO_ROOT}\\src\\server\\app.ts`]: `import { middleware } from '../middleware';

export function createServer() {
  return {
    listen(port: number, cb?: () => void) {
      cb?.();
      return { port };
    },
  };
}
`,
  [`${DEMO_ROOT}\\docs\\rate-limiting.md`]: `# Rate limiting

Each API key gets a token bucket...
`,
};

const DEMO_COMMITS: CommitInfo[] = [
  { hash: 'c418be1', short: 'c418be1', subject: 'test: cover burst and refill behaviour', author: 'Claude Code', time: '12 minutes ago' },
  { hash: '9d2e0a7', short: '9d2e0a7', subject: 'feat: add token bucket limiter middleware', author: 'Claude Code', time: '26 minutes ago' },
];

const DEMO_BRANCHES: BranchInfo[] = [
  { name: 'main', short: '4a92c1d', time: '2 hours ago', subject: 'chore: bootstrap demo api' },
  { name: 'feat/structured-errors', short: 'e11c42a', time: '1 day ago', subject: 'feat: typed error responses' },
  { name: 'chore/deps-jan', short: '81a2b7e', time: '4 days ago', subject: 'chore: bump dev dependencies' },
];

export class MockBackend {
  private stateRaw: string | null = null;
  private ptyOutputHandlers = new Set<(p: { id: string; data: string }) => void>();
  private ptyExitHandlers = new Set<(p: { id: string }) => void>();
  private files: Record<string, string> = { ...DEMO_FILES };

  private demoState(): string {
    const now = Date.now();
    const s: AppState = {
      version: 3,
      settings: {
        theme: 'carbon',
        terminalFontSize: 13,
        editorFontSize: 13,
        worktreeRoot: 'C:\\Users\\Administrator\\.nova-ade\\worktrees',
        autoSendBrief: true,
        customAgents: [],
      },
      repos: [
        { id: 'repo-demo', name: 'nova-demo-api', path: 'E:\\Projects\\NovaCode\\demo-workspace\\nova-demo', addedAt: now - 86400000 },
        { id: 'repo-pcc', name: 'pcc', path: 'E:\\Projects\\pcc', addedAt: now - 172800000 },
      ],
      sessions: [
        {
          id: 's-rate-limit',
          title: 'Add token bucket rate limiter',
          brief:
            'Implement a per-API-key token bucket limiter in src/middleware/rate-limit.ts and wire it into the middleware pipeline.\n\nAcceptance criteria:\n- 429 responses include a retry-after header\n- Unit tests cover burst and refill behaviour\n- Add a short note in docs/rate-limiting.md',
          repoId: 'repo-demo',
          repoPath: 'E:\\Projects\\NovaCode\\demo-workspace\\nova-demo',
          baseBranch: 'main',
          branch: 'nova/token-bucket',
          worktreePath: DEMO_ROOT,
          agentId: 'claude',
          agentName: 'Claude Code',
          program: 'claude',
          args: [],
          promptMode: 'arg',
          status: 'running',
          createdAt: now - 1800000,
          updatedAt: now - 60000,
          lastActiveAt: now - 60000,
        },
        {
          id: 's-config-schema',
          title: 'Validate config with Zod schema',
          brief:
            'Replace the hand-written config parser with a Zod schema and surface friendly errors on startup.',
          repoId: 'repo-demo',
          repoPath: 'E:\\Projects\\NovaCode\\demo-workspace\\nova-demo',
          baseBranch: 'main',
          branch: 'nova/config-schema',
          worktreePath: 'C:\\Users\\Administrator\\.nova-ade\\worktrees\\nova-demo\\s-config-schema',
          agentId: 'codex',
          agentName: 'Codex',
          program: 'codex',
          args: [],
          promptMode: 'arg',
          status: 'review',
          createdAt: now - 7200000,
          updatedAt: now - 3600000,
          lastActiveAt: now - 3600000,
        },
        {
          id: 's-flaky-test',
          title: 'Fix flaky reconnect test',
          brief: 'Investigate why session reconnect test fails intermittently under CI load.',
          repoId: 'repo-demo',
          repoPath: 'E:\\Projects\\NovaCode\\demo-workspace\\nova-demo',
          baseBranch: 'main',
          branch: 'nova/reconnect-test',
          worktreePath: 'C:\\Users\\Administrator\\.nova-ade\\worktrees\\nova-demo\\s-flaky-test',
          agentId: 'shell',
          agentName: 'Shell',
          program: 'pwsh',
          args: ['-NoLogo'],
          promptMode: 'none',
          status: 'idle',
          createdAt: now - 9000000,
          updatedAt: now - 8000000,
          lastActiveAt: now - 8000000,
        },
      ],
    };
    return JSON.stringify(s);
  }

  async appPaths(): Promise<AppPaths> {
    const shell = shellAgent({ shell: 'pwsh', platform: 'windows' } as AppPaths).program;
    return {
      home: 'C:\\Users\\Administrator\\.nova-ade',
      configDir: 'C:\\Users\\Administrator\\.nova-ade',
      configFile: 'C:\\Users\\Administrator\\.nova-ade\\config.json',
      worktreeRoot: 'C:\\Users\\Administrator\\.nova-ade\\worktrees',
      shell,
      platform: 'windows',
      version: '3.0.0',
    };
  }

  async loadState(): Promise<string | null> {
    if (!this.stateRaw) this.stateRaw = this.demoState();
    return this.stateRaw;
  }

  async saveState(content: string): Promise<string> {
    this.stateRaw = content;
    try {
      localStorage.setItem('nova-ade-demo-state', content);
    } catch {
      /* ignore */
    }
    return 'C:\\Users\\Administrator\\.nova-ade\\config.json';
  }

  async checkRepo(path: string): Promise<RepoInfo> {
    if (/not|invalid/i.test(path)) throw new Error('该目录不是 Git 仓库');
    const name = path.split(/[\\/]/).filter(Boolean).pop() || 'repo';
    return {
      root: path,
      name,
      branch: 'main',
      branches: DEMO_BRANCHES.map((b) => b.name),
      dirty: 0,
    };
  }

  async branches(): Promise<BranchInfo[]> {
    return DEMO_BRANCHES;
  }

  async status(_worktree: string): Promise<GitChange[]> {
    return DEMO_CHANGES;
  }

  async diff(_worktree: string, file: string | null, staged: boolean): Promise<string> {
    if (file === 'src/middleware/rate-limit.ts' || file === 'src/middleware/rate-limit.test.ts') return DEMO_DIFF_NEW;
    if (file) return DEMO_DIFF.replace('src/middleware/index.ts', file);
    return DEMO_DIFF_NEW + '\n' + DEMO_DIFF;
  }

  async stage(): Promise<void> {}
  async unstage(): Promise<void> {}
  async discard(): Promise<void> {}

  async commit(_worktree: string, message: string): Promise<string> {
    return 'b7a3c92';
  }

  async log(): Promise<CommitInfo[]> {
    return DEMO_COMMITS;
  }

  async divergence(): Promise<Divergence> {
    return { ahead: 2, behind: 0 };
  }

  async createWorktree(repoPath: string, branch: string, sessionId: string): Promise<WorktreeInfo> {
    const name = repoPath.split(/[\\/]/).filter(Boolean).pop() || 'repo';
    return {
      path: `C:\\Users\\Administrator\\.nova-ade\\worktrees\\${name}\\${sessionId}`,
      branch,
    };
  }

  async removeWorktree(): Promise<void> {}

  async mergeBack(_repoPath: string, baseBranch: string, _branch: string, _title: string, _wt: string | null, cleanup: boolean): Promise<MergeResult> {
    return { commit: 'f2a91c4', cleaned: cleanup, baseBranch };
  }

  async listDir(path: string): Promise<FsEntry[]> {
    return DEMO_TREE[path] ?? [];
  }

  async readFile(path: string): Promise<string> {
    if (path in this.files) return this.files[path];
    const name = path.split('\\').pop() || '';
    if (DEMO_SOURCE[name]) return DEMO_SOURCE[name];
    throw new Error('演示模式中该文件没有内容');
  }

  async writeFile(path: string, content: string): Promise<void> {
    this.files[path] = content;
  }

  async openExplorer(): Promise<void> {}

  async detectAgents(programs: string[]): Promise<Record<string, string>> {
    const found: Record<string, string> = {};
    for (const p of programs) {
      if (['claude', 'codex', 'opencode', 'aider', 'pwsh', 'gemini'].includes(p)) {
        found[p] = `C:\\Users\\Administrator\\AppData\\Roaming\\npm\\${p}.cmd`;
      }
    }
    return found;
  }

  onPtyOutput(cb: (p: { id: string; data: string }) => void): () => void {
    this.ptyOutputHandlers.add(cb);
    return () => this.ptyOutputHandlers.delete(cb);
  }

  onPtyExit(cb: (p: { id: string }) => void): () => void {
    this.ptyExitHandlers.add(cb);
    return () => this.ptyExitHandlers.delete(cb);
  }

  private emit(id: string, data: string) {
    for (const h of this.ptyOutputHandlers) h({ id, data });
  }

  async ptySpawn(id: string, program: string, args: string[]): Promise<PtySpawnInfo> {
    const lines = [
      '\x1b[38;2;242;181;68m╭──────────────────────────────────────────────────────╮\x1b[0m',
      '\x1b[38;2;242;181;68m│\x1b[0m  \x1b[1mClaude Code\x1b[0m  \x1b[2m· nova/token-bucket · isolated worktree\x1b[0m  \x1b[38;2;242;181;68m│\x1b[0m',
      '\x1b[38;2;242;181;68m╰──────────────────────────────────────────────────────╯\x1b[0m',
      '',
      '\x1b[2m⏺ Reading task brief…\x1b[0m',
      '\x1b[2m⏺ Scanning\x1b[0m src/middleware, src/server, docs/rate-limiting.md',
      '\x1b[2m⏺ Write\x1b[0m src/middleware/rate-limit.ts  \x1b[38;2;126;231;135m+40\x1b[0m',
      '\x1b[2m⏺ Write\x1b[0m src/middleware/rate-limit.test.ts  \x1b[38;2;126;231;135m+24\x1b[0m',
      '\x1b[2m⏺ Update\x1b[0m src/middleware/index.ts  \x1b[38;2;126;231;135m+10\x1b[0m \x1b[38;2;255;107;107m-1\x1b[0m',
      '',
      '\x1b[38;2;126;231;135m✓\x1b[0m 2 commits created on \x1b[1mnova/token-bucket\x1b[0m · tests passing (6/6)',
      '',
      '\x1b[38;2;242;181;68m❯\x1b[0m ',
    ];
    const text = lines.join('\r\n');
    setTimeout(() => this.emit(id, text), 80);
    return { id, program, resolved: program, args };
  }

  async ptyWrite(id: string, data: string): Promise<void> {
    this.emit(id, data.replace(/\r/g, '\r\n'));
    if (data.includes('\r')) {
      setTimeout(() => {
        this.emit(id, `\r\n\x1b[2m[preview] Received input in demo mode. Launch the native app to run ${'claude'}.\x1b[0m\r\n\x1b[38;2;242;181;68m❯\x1b[0m `);
      }, 120);
    }
  }

  async ptyResize(): Promise<void> {}
  async ptyKill(id: string): Promise<void> {
    for (const h of this.ptyExitHandlers) h({ id });
  }
  async ptyRunning(): Promise<boolean> {
    return false;
  }
}