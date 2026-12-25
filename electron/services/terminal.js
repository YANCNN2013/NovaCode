'use strict';

const os = require('os');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

let pty = null;
try {
  pty = require('node-pty');
} catch (err) {
  console.error('[terminal] node-pty unavailable:', err.message);
}

// On some Windows sessions ConPTY cannot be launched (e.g. restricted service desktops).
// Remember that so later terminals go straight to the WinPTY backend.
let preferWinPty = false;

function resolveShell(requested) {
  if (requested && String(requested).trim()) return String(requested).trim();
  if (process.platform === 'win32') {
    const winDir = process.env.SystemRoot || 'C:\\Windows';
    const pwsh = path.join(winDir, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
    if (fs.existsSync(pwsh)) return pwsh;
    try {
      const pwsh7 = path.join(process.env.ProgramFiles || 'C:\\Program Files', 'PowerShell', '7', 'pwsh.exe');
      if (fs.existsSync(pwsh7)) return pwsh7;
    } catch (_) { /* noop */ }
    return process.env.ComSpec || 'cmd.exe';
  }
  return process.env.SHELL || (fs.existsSync('/bin/bash') ? '/bin/bash' : '/bin/sh');
}

function shellArgs(shell) {
  if (process.platform === 'win32') {
    const base = path.basename(shell).toLowerCase();
    if (base.includes('powershell') || base.includes('pwsh')) return ['-NoLogo'];
    return [];
  }
  return [];
}

class TerminalManager {
  constructor() {
    this.sessions = new Map();
    this.owners = new Map();
  }

  create(webContents, opts = {}) {
    if (!pty) throw new Error('终端组件 node-pty 未正确加载，请重新安装应用');
    const cwd = opts.cwd && fs.existsSync(opts.cwd) ? opts.cwd : os.homedir();
    const shell = resolveShell(opts.shell);
    const cols = Math.max(20, Number(opts.cols) || 80);
    const rows = Math.max(4, Number(opts.rows) || 24);
    const id = `term-${crypto.randomBytes(5).toString('hex')}`;
    const env = {
      ...process.env,
      TERM: 'xterm-256color',
      COLORTERM: 'truecolor',
      NOVA_IDE: '1',
      NOVA_TERMINAL: id
    };
    delete env.ELECTRON_RUN_AS_NODE;
    const spawnOpts = {
      name: 'xterm-256color',
      cols,
      rows,
      cwd,
      env
    };
    let proc;
    if (process.platform === 'win32') {
      if (!preferWinPty) {
        try {
          proc = pty.spawn(shell, shellArgs(shell), { ...spawnOpts, useConpty: true });
        } catch (err) {
          console.warn('[terminal] ConPTY unavailable, falling back to WinPTY:', err.message);
          preferWinPty = true;
        }
      }
      if (!proc) {
        try {
          proc = pty.spawn(shell, shellArgs(shell), { ...spawnOpts, useConpty: false });
        } catch (err) {
          throw new Error(`无法启动终端（${shell}）：${err.message}`);
        }
      }
    } else {
      try {
        proc = pty.spawn(shell, shellArgs(shell), spawnOpts);
      } catch (err) {
        throw new Error(`无法启动终端（${shell}）：${err.message}`);
      }
    }

    this.sessions.set(id, { proc, ownerId: webContents.id, shell });

    const send = (channel, payload) => {
      if (!webContents.isDestroyed()) webContents.send(channel, payload);
    };

    proc.onData((data) => send('pty:data', { id, data }));
    proc.onExit(({ exitCode, signal }) => {
      this.sessions.delete(id);
      send('pty:exit', { id, exitCode, signal });
    });

    if (!this.owners.has(webContents.id)) this.owners.set(webContents.id, new Set());
    this.owners.get(webContents.id).add(id);
    webContents.once('destroyed', () => this.killOwner(webContents.id));

    return { id, shell, cwd, pid: proc.pid };
  }

  write(id, data) {
    const session = this.sessions.get(id);
    if (session) {
      try { session.proc.write(String(data)); } catch (_) { /* process may have exited */ }
    }
  }

  resize(id, cols, rows) {
    const session = this.sessions.get(id);
    if (!session) return;
    try {
      session.proc.resize(Math.max(2, Number(cols) || 80), Math.max(1, Number(rows) || 24));
    } catch (_) { /* noop */ }
  }

  kill(id) {
    const session = this.sessions.get(id);
    if (!session) return;
    this.sessions.delete(id);
    try { session.proc.kill(); } catch (_) { /* noop */ }
  }

  killOwner(ownerId) {
    const ids = this.owners.get(ownerId);
    if (ids) {
      for (const id of [...ids]) this.kill(id);
      this.owners.delete(ownerId);
    }
  }

  killAll() {
    for (const id of [...this.sessions.keys()]) this.kill(id);
  }
}

module.exports = { TerminalManager, resolveShell };