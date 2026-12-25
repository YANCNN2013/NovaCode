'use strict';

const { spawn } = require('child_process');
const fs = require('fs');
const fsp = fs.promises;
const os = require('os');
const path = require('path');
const crypto = require('crypto');

function quoteCmd(arg) {
  if (process.platform === 'win32') {
    return `"${String(arg).replace(/"/g, '\\"')}"`;
  }
  return `'${String(arg).replace(/'/g, "'\\''")}'`;
}

function nodeLike() {
  // Use Electron's bundled Node runtime so JS/TS execution works even without a system Node install.
  return {
    cmd: process.execPath,
    env: { ...process.env, ELECTRON_RUN_AS_NODE: '1', ELECTRON_NO_ATTACH_CONSOLE: '1' }
  };
}

function getRunPlan(file) {
  const ext = path.extname(file).toLowerCase();
  const base = path.basename(file);
  const node = nodeLike();
  const nodeEnv = node.env;

  switch (ext) {
    case '.js':
    case '.mjs':
    case '.cjs':
      return { label: `node ${base}`, language: 'JavaScript', steps: [{ cmd: node.cmd, args: [file], env: nodeEnv, display: `node ${base}` }] };
    case '.ts':
    case '.mts':
    case '.cts':
      return { label: `node ${base}（TypeScript 类型剥离）`, language: 'TypeScript', steps: [{ cmd: node.cmd, args: [file], env: nodeEnv, display: `node ${base}` }] };
    case '.py': {
      const py = process.platform === 'win32' ? 'python' : 'python3';
      return { label: `${py} ${base}`, language: 'Python', steps: [{ cmd: py, args: [file], display: `${py} ${base}` }] };
    }
    case '.c':
    case '.cpp':
    case '.cc':
    case '.cxx': {
      const compiler = ext === '.c' ? 'gcc' : 'g++';
      const out = path.join(os.tmpdir(), `novacode-${crypto.randomBytes(4).toString('hex')}${process.platform === 'win32' ? '.exe' : ''}`);
      const tmp = out;
      return {
        label: `${compiler} ${base} && 运行`,
        language: ext === '.c' ? 'C' : 'C++',
        tmpFiles: [tmp],
        steps: [
          { cmd: compiler, args: [file, '-o', tmp, ...(ext === '.c' ? ['-lm'] : [])], display: `${compiler} ${base} -o <临时程序>`, stopOnError: true },
          { cmd: tmp, args: [], display: `<运行 ${base}>` }
        ]
      };
    }
    case '.go':
      return { label: `go run ${base}`, language: 'Go', steps: [{ cmd: 'go', args: ['run', file], display: `go run ${base}` }] };
    case '.java':
      return { label: `java ${base}`, language: 'Java', steps: [{ cmd: 'java', args: [file], display: `java ${base}` }] };
    case '.rs': {
      const out = path.join(os.tmpdir(), `novacode-${crypto.randomBytes(4).toString('hex')}${process.platform === 'win32' ? '.exe' : ''}`);
      return {
        label: `rustc ${base} && 运行`,
        language: 'Rust',
        tmpFiles: [out],
        steps: [
          { cmd: 'rustc', args: [file, '-o', out], display: `rustc ${base} -o <临时程序>`, stopOnError: true },
          { cmd: out, args: [], display: `<运行 ${base}>` }
        ]
      };
    }
    case '.sh':
    case '.bash':
      return { label: `bash ${base}`, language: 'Shell', steps: [{ cmd: process.platform === 'win32' ? 'bash' : '/bin/bash', args: [file], display: `bash ${base}` }] };
    case '.p':
      return { label: `pcc ${base}`, language: 'P', steps: [{ cmd: 'pcc', args: [file], display: `pcc ${base}` }] };
    default:
      return null;
  }
}

class RunnerManager {
  constructor() {
    this.runs = new Map();
  }

  listRunners() {
    return [
      { ext: '.js', name: 'JavaScript', runtime: 'Node.js（内置）' },
      { ext: '.ts', name: 'TypeScript', runtime: 'Node.js 类型剥离' },
      { ext: '.py', name: 'Python', runtime: process.platform === 'win32' ? 'python' : 'python3' },
      { ext: '.c', name: 'C', runtime: 'gcc' },
      { ext: '.cpp', name: 'C++', runtime: 'g++' },
      { ext: '.go', name: 'Go', runtime: 'go run' },
      { ext: '.java', name: 'Java', runtime: 'java' },
      { ext: '.rs', name: 'Rust', runtime: 'rustc' },
      { ext: '.sh', name: 'Shell', runtime: 'bash' },
      { ext: '.p', name: 'P', runtime: 'pcc' }
    ];
  }

  run(webContents, { file, cwd, command }) {
    const id = `run-${crypto.randomBytes(5).toString('hex')}`;
    let plan;
    if (command) {
      const shell = process.platform === 'win32' ? (process.env.ComSpec || 'cmd.exe') : '/bin/bash';
      const args = process.platform === 'win32' ? ['/d', '/s', '/c', command] : ['-lc', command];
      plan = { label: command, language: 'Shell', steps: [{ cmd: shell, args, display: command }], custom: true };
    } else {
      plan = getRunPlan(file);
      if (!plan) throw new Error(`暂不支持直接运行 ${path.extname(file) || '该类型'} 文件，可以在终端中手动执行`);
    }

    const state = { id, webContents, file, cwd: cwd || path.dirname(file), child: null, killed: false, plan, display: plan.label };
    this.runs.set(id, state);

    const send = (type, data = {}) => {
      if (!webContents.isDestroyed()) webContents.send('runner:event', { id, type, ...data });
    };
    send('start', { label: plan.label, language: plan.language || '', file, command: plan.label });

    this._execute(state, send).catch((err) => {
      send('stderr', { text: `运行失败：${err.message}\n` });
      send('exit', { code: 1, signal: null });
    }).finally(async () => {
      this.runs.delete(id);
      if (plan.tmpFiles) {
        for (const f of plan.tmpFiles) {
          try { await fsp.rm(f, { force: true }); } catch (_) { /* noop */ }
        }
      }
    });

    return { id, label: plan.label };
  }

  _spawnStep(step, state, send) {
    return new Promise((resolve) => {
      if (state.killed) return resolve({ code: 130, signal: 'SIGTERM', skipped: true });
      let child;
      try {
        child = spawn(step.cmd, step.args, {
          cwd: state.cwd,
          env: { ...process.env, ...(step.env || {}), FORCE_COLOR: '1' },
          windowsHide: true,
          detached: process.platform !== 'win32',
          shell: Boolean(step.shell)
        });
      } catch (err) {
        send('stderr', { text: `无法启动 ${step.cmd}：${err.message}\n` });
        return resolve({ code: 127, signal: null, spawnFailed: true });
      }
      state.child = child;
      let settled = false;
      const done = (result) => {
        if (settled) return;
        settled = true;
        resolve(result);
      };
      child.on('error', (err) => {
        const hint = err.code === 'ENOENT' ? `未找到命令 “${step.cmd}”，请确认它已安装并加入 PATH。` : err.message;
        send('stderr', { text: `无法启动 ${step.display || step.cmd}：${hint}\n` });
        done({ code: 127, signal: null, spawnFailed: true });
      });
      child.stdout.on('data', (chunk) => send('stdout', { text: chunk.toString() }));
      child.stderr.on('data', (chunk) => send('stderr', { text: chunk.toString() }));
      child.on('close', (code, signal) => {
        state.child = null;
        done({ code: code == null ? 1 : code, signal });
      });
    });
  }

  async _execute(state, send) {
    let lastCode = 0;
    for (const step of state.plan.steps) {
      if (state.killed) {
        lastCode = 130;
        break;
      }
      if (step.display) send('step', { label: step.display });
      const result = await this._spawnStep(step, state, send);
      lastCode = result.code;
      if (result.spawnFailed) break;
      if (step.stopOnError && result.code !== 0) {
        send('stderr', { text: `\n编译失败，退出码 ${result.code}。\n` });
        break;
      }
      if (result.code !== 0 && state.plan.steps.length === 1) break;
    }
    send('exit', { code: lastCode, signal: null });
  }

  kill(id) {
    const state = this.runs.get(id);
    if (!state) return;
    state.killed = true;
    const child = state.child;
    if (!child || !child.pid) return;
    try {
      if (process.platform === 'win32') {
        spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true });
      } else {
        try { process.kill(-child.pid, 'SIGTERM'); } catch (_) { child.kill('SIGTERM'); }
      }
    } catch (_) { /* noop */ }
  }

  killOwner(webContentsId) {
    for (const [id, state] of this.runs) {
      if (state.webContents.id === webContentsId) this.kill(id);
    }
  }

  killAll() {
    for (const id of [...this.runs.keys()]) this.kill(id);
  }
}

module.exports = { RunnerManager, getRunPlan };