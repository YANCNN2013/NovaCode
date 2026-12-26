// UI smoke test: serves the production build and captures every primary view with headless Edge.
// Usage: npm run build && npm run test:ui
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = resolve(root, 'docs', 'shots');
mkdirSync(outDir, { recursive: true });

const edgeCandidates = [
  process.env.EDGE_PATH,
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
].filter(Boolean);
const browser = edgeCandidates.find((p) => existsSync(p));
if (!browser) {
  console.error('No Chromium-based browser found. Set EDGE_PATH to run the UI smoke test.');
  process.exit(1);
}

const PORT = 4179;
const views = [
  ['home', '#demo=home'],
  ['race', '#demo=race&id=race-ratelimit&run=1'],
  ['race-hub', '#demo=race&hub=1'],
  ['session-terminal', '#demo=session&tab=terminal'],
  ['session-changes', '#demo=session&tab=changes'],
  ['session-files', '#demo=session&tab=files'],
  ['session-brief', '#demo=session&tab=brief'],
  ['settings', '#demo=settings'],
];

const npx = process.platform === 'win32' ? 'npx.cmd' : 'npx';
const server = spawn(npx, ['vite', 'preview', '--port', String(PORT), '--strictPort'], {
  cwd: root,
  stdio: 'ignore',
  shell: process.platform === 'win32',
});

async function waitForServer() {
  for (let i = 0; i < 60; i++) {
    try {
      const res = await fetch(`http://localhost:${PORT}/`);
      if (res.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error('vite preview did not start');
}

function shoot(name, hash) {
  const file = resolve(outDir, `${name}.png`);
  rmSync(file, { force: true });
  const profile = resolve(tmpdir(), `nova-ade-ui-${name}-${Date.now()}`);
  return new Promise((resolveShot, reject) => {
    const child = spawn(
      browser,
      [
        '--headless=new',
        '--disable-gpu',
        '--hide-scrollbars',
        '--no-first-run',
        '--no-default-browser-check',
        '--window-size=1440,900',
        `--user-data-dir=${profile}`,
        '--virtual-time-budget=6000',
        `--screenshot=${file}`,
        `http://localhost:${PORT}/${hash}`,
      ],
      { stdio: 'ignore' },
    );
    const started = Date.now();
    const timer = setInterval(() => {
      if (existsSync(file) && readFileSync(file).length > 20_000) {
        clearInterval(timer);
        child.kill();
        setTimeout(() => {
          try {
            rmSync(profile, { recursive: true, force: true, maxRetries: 2 });
          } catch {
            // Edge may still hold a cache handle; the profile lives in the OS temp dir.
          }
          resolveShot(file);
        }, 400);
      } else if (Date.now() - started > 30_000) {
        clearInterval(timer);
        child.kill();
        reject(new Error(`timed out capturing ${name}`));
      }
    }, 200);
  });
}

let failed = false;
try {
  await waitForServer();
  for (const [name, hash] of views) {
    const file = await shoot(name, hash);
    const buf = readFileSync(file);
    const isPng = buf.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
    console.log(`${isPng ? 'ok ' : 'BAD'} ${name}.png ${(buf.length / 1024).toFixed(0)} KB`);
    if (!isPng) failed = true;
  }
} catch (err) {
  console.error(err.message);
  failed = true;
} finally {
  server.kill();
}
process.exit(failed ? 1 : 0);