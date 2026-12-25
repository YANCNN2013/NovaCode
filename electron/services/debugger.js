'use strict';

const { spawn } = require('child_process');
const path = require('path');
const { pathToFileURL, fileURLToPath } = require('url');
const WebSocket = require('ws');

function normalizePath(p) {
  return path.resolve(String(p || ''));
}

function urlToPath(url) {
  if (!url) return '';
  if (url.startsWith('file://')) {
    try { return fileURLToPath(url); } catch (_) { return ''; }
  }
  return '';
}

class DebugSession {
  constructor(webContents, file, cwd, breakpoints) {
    this.webContents = webContents;
    this.file = normalizePath(file);
    this.cwd = cwd || path.dirname(this.file);
    this.bps = new Map();
    this.bpIds = new Map();
    for (const bp of breakpoints || []) {
      if (bp && bp.file && Array.isArray(bp.lines)) this.bps.set(normalizePath(bp.file), new Set(bp.lines.map(Number).filter(Boolean)));
    }
    this.child = null;
    this.ws = null;
    this.seq = 0;
    this.pending = new Map();
    this.callFrames = new Map();
    this.stopped = false;
    this.connected = false;
    this.finished = false;
    this.autoResumeStart = true;
    this.wsUrl = null;
    this.stderrBuffer = '';
  }

  emit(type, data = {}) {
    if (!this.webContents.isDestroyed()) {
      this.webContents.send('debug:event', { type, ...data });
    }
  }

  async start() {
    const args = ['--inspect-brk=127.0.0.1:0', '--enable-source-maps', this.file];
    const env = { ...process.env, ELECTRON_RUN_AS_NODE: '1', ELECTRON_NO_ATTACH_CONSOLE: '1' };
    delete env.NODE_OPTIONS;
    try {
      this.child = spawn(process.execPath, args, { cwd: this.cwd, env, windowsHide: true });
    } catch (err) {
      this.emit('output', { stream: 'stderr', text: `无法启动调试进程：${err.message}\n` });
      this.finish(null, null);
      return { ok: false };
    }
    this.child.stdout.on('data', (chunk) => this.emit('output', { stream: 'stdout', text: chunk.toString() }));
    this.child.stderr.on('data', (chunk) => this.handleStderr(chunk.toString()));
    this.child.on('error', (err) => {
      this.emit('output', { stream: 'stderr', text: `无法启动调试进程：${err.message}\n` });
      this.finish(null, null);
    });
    this.child.on('exit', (code, signal) => {
      if (!this.finished) this.finish(code, signal);
    });
    return { ok: true };
  }

  handleStderr(text) {
    // Strip the noisy inspector banners, keep real program output.
    const cleaned = text
      .split(/\r?\n/)
      .filter((line) => !/^Debugger listening on /.test(line) && !/^For help, see: /.test(line) && !/^Debugger attached\.?$/.test(line) && !/^Waiting for the debugger to disconnect/.test(line))
      .join('\n');
    if (cleaned.trim()) this.emit('output', { stream: 'stderr', text: cleaned.endsWith('\n') ? cleaned : `${cleaned}\n` });
    // With the inspector attached, Node keeps the process alive at exit until the debugger disconnects.
    // Closing the socket here lets the child exit naturally so we receive its real exit code.
    if (/Waiting for the debugger to disconnect/.test(text) && !this.finished) {
      try { if (this.ws) this.ws.close(); } catch (_) { /* noop */ }
      this.ws = null;
      const child = this.child;
      setTimeout(() => {
        if (this.finished) return;
        if (child) { try { child.kill(); } catch (_) { /* noop */ } }
        this.finish(0, null);
      }, 1500).unref?.();
    }
    this.stderrBuffer += text;
    if (this.stderrBuffer.length > 8000) this.stderrBuffer = this.stderrBuffer.slice(-4000);
    if (!this.connected) {
      const match = this.stderrBuffer.match(/Debugger listening on (ws:\/\/\S+)/);
      if (match) {
        this.wsUrl = match[1];
        this.connect(this.wsUrl);
      }
    }
  }

  connect(url) {
    this.connected = true;
    try {
      this.ws = new WebSocket(url, { perMessageDeflate: false, handshakeTimeout: 8000 });
    } catch (err) {
      this.emit('output', { stream: 'stderr', text: `调试器连接失败：${err.message}\n` });
      return;
    }
    this.ws.on('open', async () => {
      try {
        await this.cmd('Runtime.enable');
        await this.cmd('Debugger.enable');
        await this.cmd('Debugger.setPauseOnExceptions', { state: 'none' });
        // Register pending breakpoints while the runtime is still paused on entry so early lines are not missed.
        for (const file of this.bps.keys()) await this.applyBreakpoints(file);
        this.emit('started', { file: this.file });
        await this.cmd('Runtime.runIfWaitingForDebugger');
      } catch (err) {
        this.emit('output', { stream: 'stderr', text: `调试器初始化失败：${err.message}\n` });
      }
    });
    this.ws.on('message', (raw) => this.onMessage(raw));
    this.ws.on('error', (err) => {
      if (!this.finished) this.emit('output', { stream: 'stderr', text: `调试连接错误：${err.message}\n` });
    });
    this.ws.on('close', () => {
      this.ws = null;
      for (const { reject } of this.pending.values()) reject(new Error('调试连接已关闭'));
      this.pending.clear();
    });
  }

  cmd(method, params = {}) {
    return new Promise((resolve, reject) => {
      if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
        return reject(new Error('调试器尚未连接'));
      }
      const id = ++this.seq;
      this.pending.set(id, { resolve, reject });
      try {
        this.ws.send(JSON.stringify({ id, method, params }));
      } catch (err) {
        this.pending.delete(id);
        reject(err);
      }
    });
  }

  onMessage(raw) {
    let msg;
    try { msg = JSON.parse(raw.toString()); } catch (_) { return; }
    if (msg.id) {
      const entry = this.pending.get(msg.id);
      if (!entry) return;
      this.pending.delete(msg.id);
      if (msg.error) entry.reject(new Error(msg.error.message || '调试命令失败'));
      else entry.resolve(msg.result || {});
      return;
    }
    const params = msg.params || {};
    switch (msg.method) {
      case 'Debugger.paused': {
        this.callFrames.clear();
        if (params.reason === 'Break on start' && this.autoResumeStart) {
          this.autoResumeStart = false;
          this.cmd('Debugger.resume').catch(() => {});
          break;
        }
        const frames = (params.callFrames || []).map((f, i) => {
          const id = f.callFrameId || `frame-${i}`;
          this.callFrames.set(id, f);
          return {
            id,
            index: i,
            functionName: f.functionName || '(匿名函数)',
            url: f.url || '',
            filePath: urlToPath(f.url),
            line: f.location.lineNumber + 1,
            column: f.location.columnNumber + 1
          };
        });
        const hitBreakpoints = params.hitBreakpoints || [];
        this.emit('paused', {
          reason: (params.reason === 'other' && hitBreakpoints.length) ? 'breakpoint' : (params.reason || 'other'),
          description: params.data && params.data.description ? params.data.description : '',
          callFrames: frames,
          hitBreakpoints
        });
        break;
      }
      case 'Debugger.resumed':
        this.callFrames.clear();
        this.emit('resumed');
        break;
      case 'Runtime.consoleAPICalled': {
        const text = (params.args || []).map((a) => this.formatInline(a)).join(' ');
        this.emit('output', { stream: params.type === 'error' ? 'stderr' : 'console', text: `${text}\n` });
        break;
      }
      case 'Runtime.exceptionThrown': {
        const d = params.exceptionDetails || {};
        const text = (d.exception && (d.exception.description || d.exception.value)) || d.text || '未捕获的异常';
        this.emit('output', { stream: 'stderr', text: `${text}\n` });
        break;
      }
      default:
        break;
    }
  }

  formatInline(remote) {
    if (!remote) return '';
    if (remote.type === 'string') return remote.value;
    if (remote.type === 'undefined') return 'undefined';
    if (remote.subtype === 'null') return 'null';
    if (remote.value !== undefined) {
      try { return typeof remote.value === 'object' ? JSON.stringify(remote.value) : String(remote.value); } catch (_) { return String(remote.value); }
    }
    return remote.description || remote.className || remote.type || '';
  }

  async stringifyObject(objectId) {
    if (!objectId) return null;
    try {
      const res = await this.cmd('Runtime.callFunctionOn', {
        objectId,
        functionDeclaration: 'function(){try{const s=JSON.stringify(this);return s===undefined?String(this):(s.length>220?s.slice(0,217)+"...":s)}catch(e){return String(this)}}',
        returnByValue: true,
        silent: true
      });
      const val = res.result && res.result.value;
      return typeof val === 'string' ? val : null;
    } catch (_) {
      return null;
    }
  }

  async formatRemote(remote) {
    if (!remote) return 'undefined';
    if (remote.type === 'undefined') return 'undefined';
    if (remote.type === 'string') return JSON.stringify(remote.value);
    if (remote.subtype === 'null') return 'null';
    if (remote.type === 'object' || remote.type === 'function') {
      const str = await this.stringifyObject(remote.objectId);
      if (str != null) return str;
      return remote.description || remote.className || 'Object';
    }
    if (remote.type === 'number' || remote.type === 'boolean' || remote.type === 'symbol' || remote.type === 'bigint') {
      return remote.description !== undefined ? remote.description : String(remote.value);
    }
    return remote.description || String(remote.value ?? remote.type);
  }

  async inspectFrame(frameId) {
    const frame = this.callFrames.get(frameId);
    if (!frame) return { scopes: [] };
    const scopes = [];
    const chain = frame.scopeChain || [];
    for (const scope of chain) {
      if (!scope.object || !scope.object.objectId) continue;
      if (scope.type === 'global') continue;
      const label = { local: '局部', closure: '闭包', block: '块级', catch: '异常捕获', with: 'with', script: '模块', module: '模块' }[scope.type] || scope.type;
      let vars = [];
      try {
        const res = await this.cmd('Runtime.getProperties', { objectId: scope.object.objectId, ownProperties: true, accessorPropertiesOnly: false, generatePreview: false });
        const props = (res.result || []).filter((p) => p.value && !p.value.objectId?.startsWith('scope:') && p.name !== 'this').slice(0, 40);
        const formatted = await Promise.all(props.map(async (p) => ({
          name: p.name,
          type: p.value.type,
          value: await this.formatRemote(p.value)
        })));
        const thisProp = (res.result || []).find((p) => p.name === 'this');
        vars = formatted;
        if (scope.type === 'local' && thisProp && thisProp.value) {
          vars.unshift({ name: 'this', type: thisProp.value.type, value: await this.formatRemote(thisProp.value) });
        }
      } catch (_) { /* scope may be transient */ }
      scopes.push({ type: scope.type, label, variables: vars });
    }
    // Include `this` of the frame if local scope did not carry it.
    if (!scopes.some((s) => s.variables.some((v) => v.name === 'this')) && frame.this && frame.this.objectId) {
      const val = await this.formatRemote(frame.this);
      if (scopes[0]) scopes[0].variables.unshift({ name: 'this', type: frame.this.type, value: val });
      else scopes.push({ type: 'local', label: '局部', variables: [{ name: 'this', type: frame.this.type, value: val }] });
    }
    return { scopes };
  }

  async evaluate(expression, frameId) {
    const expr = String(expression ?? '').trim();
    if (!expr) return { ok: false, value: '请输入表达式' };
    try {
      const res = this.callFrames.has(frameId)
        ? await this.cmd('Debugger.evaluateOnCallFrame', {
            callFrameId: frameId,
            expression: expr,
            returnByValue: true,
            generatePreview: true,
            silent: true
          })
        : await this.cmd('Runtime.evaluate', {
            expression: expr,
            returnByValue: true,
            generatePreview: true,
            silent: true,
            awaitPromise: false
          });
      if (res.exceptionDetails) {
        const d = res.exceptionDetails;
        return { ok: false, value: (d.exception && (d.exception.description || d.exception.value)) || d.text || '求值失败' };
      }
      return { ok: true, value: await this.formatRemote(res.result) };
    } catch (err) {
      return { ok: false, value: err.message };
    }
  }

  async applyBreakpoints(file) {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    const norm = normalizePath(file);
    const lines = [...(this.bps.get(norm) || [])].sort((a, b) => a - b);
    const url = pathToFileURL(norm).href;
    try {
      const existing = this.bpIds.get(norm) || [];
      for (const id of existing) {
        try { await this.cmd('Debugger.removeBreakpoint', { breakpointId: id }); } catch (_) { /* noop */ }
      }
      const ids = [];
      for (const line of lines) {
        const res = await this.cmd('Debugger.setBreakpointByUrl', {
          url,
          lineNumber: Math.max(0, line - 1),
          columnNumber: 0
        });
        if (res && res.breakpointId) ids.push(res.breakpointId);
      }
      this.bpIds.set(norm, ids);
    } catch (err) {
      this.emit('output', { stream: 'stderr', text: `设置断点失败（${path.basename(norm)}）：${err.message}\n` });
    }
  }

  async setBreakpoints(file, lines) {
    const norm = normalizePath(file);
    const clean = [...new Set((lines || []).map(Number).filter((n) => Number.isFinite(n) && n > 0))].sort((a, b) => a - b);
    if (clean.length) this.bps.set(norm, new Set(clean));
    else this.bps.delete(norm);
    await this.applyBreakpoints(norm);
    return { ok: true, lines: clean };
  }

  async control(action) {
    try {
      if (action === 'resume') await this.cmd('Debugger.resume');
      else if (action === 'pause') await this.cmd('Debugger.pause');
      else if (action === 'stepOver') await this.cmd('Debugger.stepOver');
      else if (action === 'stepInto') await this.cmd('Debugger.stepInto');
      else if (action === 'stepOut') await this.cmd('Debugger.stepOut');
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  }

  killChild() {
    if (!this.child) return;
    const child = this.child;
    this.child = null;
    try {
      if (process.platform === 'win32') {
        spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true });
      } else {
        child.kill('SIGKILL');
      }
    } catch (_) { /* noop */ }
  }

  stop() {
    if (this.finished) return;
    this.finished = true;
    try { if (this.ws) this.ws.close(); } catch (_) { /* noop */ }
    this.ws = null;
    this.killChild();
    this.emit('exited', { code: null, signal: 'SIGTERM', forced: true });
  }

  finish(code, signal) {
    if (this.finished) return;
    this.finished = true;
    this.child = null;
    try { if (this.ws) this.ws.close(); } catch (_) { /* noop */ }
    this.ws = null;
    this.emit('exited', { code, signal, forced: false });
  }
}

class DebugManager {
  constructor() {
    this.session = null;
  }

  start(webContents, payload = {}) {
    if (!payload.file) throw new Error('请先打开一个 JavaScript / TypeScript 文件再进行调试');
    this.stop();
    this.session = new DebugSession(webContents, payload.file, payload.cwd, payload.breakpoints);
    return this.session.start();
  }

  _require() {
    if (!this.session) throw new Error('当前没有活动的调试会话');
    return this.session;
  }

  setBreakpoints(file, lines) {
    if (!this.session) return { ok: false };
    return this.session.setBreakpoints(file, lines);
  }

  control(action) {
    if (!this.session) return { ok: false, error: '当前没有活动的调试会话' };
    return this.session.control(action);
  }

  inspectFrame(frameId) {
    return this._require().inspectFrame(frameId);
  }

  evaluate(expression, frameId) {
    return this._require().evaluate(expression, frameId);
  }

  stop() {
    if (this.session) {
      const s = this.session;
      this.session = null;
      s.stop();
    }
    return { ok: true };
  }

  isActive() {
    return Boolean(this.session && !this.session.finished);
  }
}

module.exports = { DebugManager };