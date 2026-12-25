'use strict';
/**
 * Cross-platform postinstall:
 * - Windows: node-pty 1.x ships N-API prebuilt binaries (win32-x64) that are ABI-stable
 *   under Electron, so no native toolchain is required. Skip electron-rebuild when present.
 * - Linux / macOS: rebuild node-pty against the installed Electron headers.
 */
const { spawnSync } = require('node:child_process');
const path = require('node:path');
const fs = require('node:fs');

const root = path.resolve(__dirname, '..');
const platformDir = `${process.platform}-${process.arch}`;
const prebuilt = path.join(root, 'node_modules', 'node-pty', 'prebuilds', platformDir, 'pty.node');
const ptyDir = path.join(root, 'node_modules', 'node-pty');

if (fs.existsSync(ptyDir) && fs.existsSync(prebuilt)) {
  console.log(`[postinstall] 检测到 node-pty 预编译二进制（${platformDir}），跳过 electron-rebuild。`);
  process.exit(0);
}

const isWin = process.platform === 'win32';
const bin = path.join(root, 'node_modules', '.bin', isWin ? 'electron-rebuild.cmd' : 'electron-rebuild');
const r = spawnSync(bin, ['-f', '-w', 'node-pty'], { stdio: 'inherit', cwd: root, shell: isWin });
if (r.error) {
  console.error('[postinstall] 无法运行 electron-rebuild：', r.error.message);
  process.exit(1);
}
process.exit(r.status ?? 1);
