'use strict';

const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const posix = path.posix;
const os = require('os');
const crypto = require('crypto');
const { Client } = require('ssh2');
const { isProbablyBinary } = require('./files');

const DEFAULT_IGNORES = new Set(['node_modules', '.git', '.DS_Store', 'Thumbs.db']);

function isRemote(p) {
  return typeof p === 'string' && p.startsWith('ssh://');
}

function parseRemoteUri(uri) {
  if (!isRemote(uri)) return null;
  const rest = uri.slice('ssh://'.length);
  const slash = rest.indexOf('/');
  const profileId = decodeURIComponent(slash < 0 ? rest : rest.slice(0, slash));
  let remotePath = slash < 0 ? '/' : rest.slice(slash) || '/';
  remotePath = posix.normalize(remotePath);
  if (!remotePath.startsWith('/')) remotePath = '/' + remotePath;
  return { profileId, remotePath };
}

function makeRemoteUri(profileId, remotePath) {
  let p = posix.normalize('/' + String(remotePath || '/').replace(/^\/+/, ''));
  if (p.length > 1 && p.endsWith('/')) p = p.slice(0, -1);
  return `ssh://${encodeURIComponent(profileId)}${p === '/' ? '/' : p}`;
}

function joinRemote(uri, name) {
  const parsed = parseRemoteUri(uri);
  if (!parsed) return String(uri || '') + '/' + name;
  const base = parsed.remotePath.replace(/\/+$/, '');
  return makeRemoteUri(parsed.profileId, `${base}/${name}`);
}

function shellQuote(value) {
  return `'${String(value ?? '').replace(/'/g, `'\\''`)}'`;
}

function expandHome(p) {
  const s = String(p || '').trim();
  if (!s) return s;
  if (s === '~') return os.homedir();
  if (s.startsWith('~/') || s.startsWith('~\\')) return path.join(os.homedir(), s.slice(2));
  return s;
}

function mapSshError(err) {
  const msg = String(err && err.message || err || 'SSH 错误');
  const level = err && err.level;
  if (level === 'client-authentication' || /All configured authentication methods failed/i.test(msg)) return 'SSH 身份验证失败，请检查用户名、密码、私钥或 ssh-agent';
  if (/Cannot parse privateKey|Unsupported key format|Encrypted private key/i.test(msg)) return `无法解析私钥（请检查私钥路径或口令）：${msg}`;
  if (/Timed out while waiting for handshake|connect ETIMEDOUT|timed out/i.test(msg)) return '连接超时，请检查主机地址、端口与网络连通性';
  if (/ECONNREFUSED/i.test(msg)) return '连接被拒绝，请确认远程主机已启动 SSH 服务且端口正确';
  if (/ENOTFOUND|EAI_AGAIN|getaddrinfo/i.test(msg)) return '无法解析主机名，请检查主机地址';
  if (/ECONNRESET|No response from server|Channel open failure/i.test(msg)) return `SSH 连接已断开：${msg}`;
  if (/No such file/i.test(msg)) return `远程文件或目录不存在：${msg}`;
  return msg;
}

function toDisplayError(err, fallback) {
  const map = { ENOENT: '文件或目录不存在', EACCES: '没有访问权限', EPERM: '操作不被允许', EEXIST: '目标已存在', ENOTEMPTY: '目录不是空的', EISDIR: '目标是一个目录', ENOTDIR: '目标不是目录' };
  const base = map[err && err.code] || (err && err.message) || fallback || '远程操作失败';
  return base;
}

class RemoteManager {
  constructor(config) {
    this.config = config;
    this.sessions = new Map();
    this.ptys = new Map();
    this.runs = new Map();
  }

  /* ----------------------------- Profiles ----------------------------- */
  listProfiles() {
    const data = this.config.readJson('remote.json', { version: 1, profiles: [] });
    const list = Array.isArray(data.profiles) ? data.profiles : [];
    return list.map((p) => ({
      id: String(p.id || ''),
      name: String(p.name || p.host || '远程主机'),
      host: String(p.host || ''),
      port: Number(p.port) || 22,
      username: String(p.username || ''),
      authType: p.authType === 'privateKey' ? 'privateKey' : (p.authType === 'agent' ? 'agent' : 'password'),
      privateKeyPath: String(p.privateKeyPath || ''),
      remotePath: String(p.remotePath || ''),
      connected: this.sessions.has(String(p.id || ''))
    }));
  }

  saveProfiles(profiles) {
    const clean = (Array.isArray(profiles) ? profiles : []).map((p) => ({
      id: String(p.id || `remote-${crypto.randomBytes(4).toString('hex')}`),
      name: String(p.name || p.host || '远程主机').trim(),
      host: String(p.host || '').trim(),
      port: Number(p.port) || 22,
      username: String(p.username || '').trim(),
      authType: p.authType === 'privateKey' ? 'privateKey' : (p.authType === 'agent' ? 'agent' : 'password'),
      privateKeyPath: String(p.privateKeyPath || '').trim(),
      remotePath: String(p.remotePath || '').trim()
    }));
    // Only keep id/name/host/port/username/authType/privateKeyPath/remotePath — passwords are never written to disk.
    this.config.writeJson('remote.json', { version: 1, profiles: clean });
    return this.listProfiles();
  }

  upsertProfile(profile) {
    const list = this.listProfiles();
    const id = profile.id || `remote-${crypto.randomBytes(4).toString('hex')}`;
    const next = { ...profile, id };
    const idx = list.findIndex((p) => p.id === id);
    if (idx >= 0) list[idx] = next; else list.push(next);
    return this.saveProfiles(list);
  }

  deleteProfile(profileId) {
    this.disconnect(profileId);
    const list = this.listProfiles().filter((p) => p.id !== profileId);
    this.saveProfiles(list);
    return list;
  }

  getSession(profileId) {
    const session = this.sessions.get(profileId);
    if (!session) throw new Error('远程连接尚未建立或已断开，请先在“远程开发”面板中连接主机');
    return session;
  }

  /* ----------------------------- Connection ----------------------------- */
  connect(profileId, secret = {}) {
    const profile = this.listProfiles().find((p) => p.id === profileId);
    if (!profile) throw new Error('找不到远程主机配置');
    if (!profile.host) throw new Error('远程主机地址不能为空');
    if (!profile.username) throw new Error('远程用户名不能为空');
    if (this.sessions.has(profileId)) return Promise.resolve(this.sessionInfo(profileId));

    return new Promise((resolve, reject) => {
      const client = new Client();
      let settled = false;
      const finish = (err, info) => {
        if (settled) return;
        settled = true;
        if (err) {
          try { client.end(); } catch (_) { /* noop */ }
          reject(err);
        } else resolve(info);
      };
      client.on('ready', () => {
        client.sftp((err, sftp) => {
          if (err) return finish(new Error(mapSshError(err)));
          const session = { client, sftp, profile, connectedAt: Date.now(), home: '' };
          this.sessions.set(profileId, session);
          this._resolveHome(session).then((home) => {
            session.home = home;
            finish(null, this.sessionInfo(profileId));
          }).catch(() => finish(null, this.sessionInfo(profileId)));
        });
      });
      client.on('error', (err) => {
        this.sessions.delete(profileId);
        finish(new Error(mapSshError(err)));
      });
      client.on('close', () => {
        if (this.sessions.get(profileId)?.client === client) this.sessions.delete(profileId);
      });
      client.on('keyboard-interactive', (_name, _instructions, _lang, prompts, done) => {
        done((prompts || []).map(() => secret.password || ''));
      });

      const opts = {
        host: profile.host,
        port: profile.port || 22,
        username: profile.username,
        readyTimeout: 20000,
        keepaliveInterval: 20000,
        keepaliveCountMax: 4,
        tryKeyboard: true
      };
      if (profile.authType === 'privateKey' && profile.privateKeyPath) {
        try {
          opts.privateKey = fs.readFileSync(expandHome(profile.privateKeyPath));
          if (secret.passphrase) opts.passphrase = secret.passphrase;
          if (secret.password) opts.password = secret.password;
        } catch (err) {
          return finish(new Error(`无法读取私钥文件：${err.message}`));
        }
      } else if (profile.authType === 'agent') {
        // Let ssh2 use SSH_AUTH_SOCK automatically; pass an explicit agent only when present.
        if (process.env.SSH_AUTH_SOCK) opts.agent = process.env.SSH_AUTH_SOCK;
        if (secret.password) opts.password = secret.password;
      } else {
        opts.password = secret.password || '';
      }
      try { client.connect(opts); } catch (err) { finish(new Error(mapSshError(err))); }
    });
  }

  async _resolveHome(session) {
    try {
      const out = await this._execOn(session, 'printf %s "$HOME"', { cwd: '/' });
      const home = String(out.stdout || '').trim();
      return home.startsWith('/') ? home : '/';
    } catch (_) { return '/'; }
  }

  sessionInfo(profileId) {
    const session = this.sessions.get(profileId);
    if (!session) return { connected: false };
    return {
      connected: true,
      profileId,
      name: session.profile.name,
      host: session.profile.host,
      port: session.profile.port,
      username: session.profile.username,
      home: session.home || '/',
      connectedAt: session.connectedAt
    };
  }

  listSessions() {
    return [...this.sessions.keys()].map((id) => this.sessionInfo(id));
  }

  disconnect(profileId) {
    const session = this.sessions.get(profileId);
    if (session) {
      try { session.client.end(); } catch (_) { /* noop */ }
      this.sessions.delete(profileId);
    }
    for (const [id, pty] of this.ptys) {
      if (pty.profileId === profileId) {
        try { pty.stream.close(); } catch (_) { /* noop */ }
        this.ptys.delete(id);
      }
    }
  }

  disconnectAll() {
    for (const id of [...this.sessions.keys()]) this.disconnect(id);
    for (const [id, pty] of this.ptys) {
      try { pty.stream.close(); } catch (_) { /* noop */ }
      this.ptys.delete(id);
    }
    for (const [id] of this.runs) {
      try { this.runs.get(id).stream.close(); } catch (_) { /* noop */ }
      this.runs.delete(id);
    }
  }

  /* ----------------------------- Low-level operations ----------------------------- */
  _execOn(session, command, { cwd = '/', timeout = 60000 } = {}) {
    return new Promise((resolve, reject) => {
      const full = `cd -- ${shellQuote(cwd)} 2>/dev/null; ${command}`;
      let settled = false;
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        reject(new Error('远程命令执行超时'));
      }, timeout);
      session.client.exec(full, (err, stream) => {
        if (err) {
          clearTimeout(timer);
          if (!settled) { settled = true; reject(new Error(mapSshError(err))); }
          return;
        }
        let stdout = '';
        let stderr = '';
        stream.on('data', (chunk) => { stdout += chunk.toString('utf8'); });
        stream.stderr.on('data', (chunk) => { stderr += chunk.toString('utf8'); });
        stream.on('close', (code) => {
          clearTimeout(timer);
          if (settled) return;
          settled = true;
          resolve({ code: code == null ? 0 : code, stdout, stderr });
        });
        stream.on('error', (e) => {
          clearTimeout(timer);
          if (settled) return;
          settled = true;
          reject(new Error(mapSshError(e)));
        });
      });
    });
  }

  async exec(profileId, command, opts = {}) {
    const session = this.getSession(profileId);
    return this._execOn(session, command, opts);
  }

  async execUri(uri, command, opts = {}) {
    const parsed = parseRemoteUri(uri);
    if (!parsed) throw new Error('无效的远程路径');
    const session = this.getSession(parsed.profileId);
    const res = await this._execOn(session, command, { cwd: opts.cwd || parsed.remotePath, timeout: opts.timeout || 60000 });
    return res;
  }

  _sftp(uri) {
    const parsed = parseRemoteUri(uri);
    if (!parsed) return Promise.reject(new Error('无效的远程路径'));
    const session = this.getSession(parsed.profileId);
    return { session, profileId: parsed.profileId, remotePath: parsed.remotePath, sftp: session.sftp };
  }

  _sftpCall(uri, method, ...args) {
    const info = this._sftp(uri);
    return new Promise((resolve, reject) => {
      info.sftp[method](...args, (err, result) => {
        if (err) reject(new Error(toDisplayError(err, `远程 SFTP ${method} 失败`)));
        else resolve(result);
      });
    });
  }

  /* ----------------------------- File system facade ----------------------------- */
  async readDir(dir, excludes) {
    const info = this._sftp(dir);
    const ignored = new Set([...DEFAULT_IGNORES, ...(Array.isArray(excludes) ? excludes.map((x) => String(x).trim()).filter(Boolean) : [])]);
    let list;
    try {
      list = await this._sftpCall(dir, 'readdir', info.remotePath);
    } catch (err) {
      if (/不存在|ENOENT/.test(err.message)) return [];
      throw err;
    }
    const items = [];
    for (const ent of list || []) {
      const name = ent.filename;
      if (!name || name === '.' || name === '..' || ignored.has(name)) continue;
      if (name.startsWith('.') && name.endsWith('.tmp')) continue;
      const attrs = ent.attrs || {};
      let isDirectory = typeof attrs.isDirectory === 'function' ? attrs.isDirectory() : Boolean(attrs.mode && (attrs.mode & 0o170000) === 0o040000);
      let isSymbolicLink = typeof attrs.isSymbolicLink === 'function' ? attrs.isSymbolicLink() : false;
      const fullUri = joinRemote(dir, name);
      if (isSymbolicLink) {
        try {
          const st = await this.stat(fullUri);
          isDirectory = Boolean(st.exists && st.isDirectory);
        } catch (_) { isDirectory = false; }
      }
      const ext = isDirectory ? '' : posix.extname(name).replace(/^\./, '').toLowerCase();
      items.push({ name, path: fullUri, isDirectory, ext, remote: true });
    }
    items.sort((a, b) => {
      if (a.isDirectory !== b.isDirectory) return a.isDirectory ? -1 : 1;
      return a.name.localeCompare(b.name, 'zh-CN', { numeric: true, sensitivity: 'base' });
    });
    return items;
  }

  async stat(target) {
    const info = this._sftp(target);
    try {
      const st = await this._sftpCall(target, 'stat', info.remotePath);
      return {
        exists: true,
        isDirectory: st.isDirectory(),
        isFile: st.isFile(),
        size: Number(st.size) || 0,
        mtimeMs: (Number(st.mtime) || 0) * 1000
      };
    } catch (_) {
      return { exists: false };
    }
  }

  async readFile(file) {
    const info = this._sftp(file);
    let st;
    try { st = await this._sftpCall(file, 'stat', info.remotePath); } catch (err) { throw new Error(`无法访问远程文件：${err.message}`); }
    if (st.isDirectory()) throw new Error('无法作为文本打开：目标是目录');
    if (st.size > 10 * 1024 * 1024) throw new Error(`文件过大（${(st.size / 1024 / 1024).toFixed(1)} MB），为避免卡顿已取消打开`);
    let buf;
    try { buf = await this._sftpCall(file, 'readFile', info.remotePath); } catch (err) { throw new Error(`读取远程文件失败：${err.message}`); }
    if (isProbablyBinary(buf)) {
      const err = new Error('这是一个二进制文件，无法在文本编辑器中显示');
      err.code = 'BINARY_FILE';
      throw err;
    }
    let text = buf.toString('utf8');
    if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
    return text;
  }

  async _mkdirpRemote(profileId, remoteDir) {
    const session = this.getSession(profileId);
    const parts = remoteDir.split('/').filter(Boolean);
    let current = '';
    for (const part of parts) {
      current += '/' + part;
      await new Promise((resolve) => {
        session.sftp.mkdir(current, () => resolve());
      });
    }
  }

  async writeFile(file, content) {
    const info = this._sftp(file);
    try {
      await this._mkdirpRemote(info.profileId, posix.dirname(info.remotePath));
      await this._sftpCall(file, 'writeFile', info.remotePath, Buffer.from(String(content ?? ''), 'utf8'));
    } catch (err) {
      throw new Error(`保存远程文件失败：${err.message}`);
    }
    return true;
  }

  async createFile(file, content = '') {
    const info = this._sftp(file);
    if ((await this.stat(file)).exists) throw new Error(`文件已存在：${posix.basename(info.remotePath)}`);
    return this.writeFile(file, content);
  }

  async createDir(dir) {
    const info = this._sftp(dir);
    if ((await this.stat(dir)).exists) throw new Error(`目录已存在：${posix.basename(info.remotePath)}`);
    await this._mkdirpRemote(info.profileId, info.remotePath);
    return true;
  }

  async renamePath(oldUri, newUri) {
    const a = this._sftp(oldUri);
    const b = this._sftp(newUri);
    if (a.profileId !== b.profileId) throw new Error('不支持跨主机的远程重命名');
    if ((await this.stat(newUri)).exists) throw new Error(`目标名称已存在：${posix.basename(b.remotePath)}`);
    await this._sftpCall(oldUri, 'rename', a.remotePath, b.remotePath);
    return true;
  }

  async deletePath(target) {
    const info = this._sftp(target);
    const st = await this.stat(target);
    if (!st.exists) return { method: 'rm' };
    if (st.isDirectory) {
      const res = await this.exec(info.profileId, `rm -rf -- ${shellQuote(info.remotePath)}`, { cwd: '/' });
      if (res.code !== 0) throw new Error(`删除远程目录失败：${(res.stderr || '').trim() || '未知错误'}`);
    } else {
      await this._sftpCall(target, 'unlink', info.remotePath);
    }
    return { method: 'rm' };
  }

  async listFiles(root, excludes) {
    if (!isRemote(root)) return [];
    const parsed = parseRemoteUri(root);
    const skipped = new Set(['node_modules', '.git', 'dist', 'build', 'out', '.next', '.nuxt', 'coverage', '.cache', '.turbo', 'target', 'vendor', '__pycache__', ...(Array.isArray(excludes) ? excludes : [])]);
    const expr = ['-name', 'node_modules', '-o', '-name', '.git'];
    void expr;
    const prune = [...skipped].map((d) => `-name ${shellQuote(d)}`).join(' -o ');
    const cmd = `find . \\( ${prune} \\) -prune -o -type f -print 2>/dev/null | head -n 6001`;
    const res = await this._execOn(this.getSession(parsed.profileId), cmd, { cwd: parsed.remotePath, timeout: 45000 });
    const lines = String(res.stdout || '').split('\n').map((s) => s.trim()).filter(Boolean).slice(0, 6000);
    return lines.map((rel) => ({
      path: joinRemote(root, rel.replace(/^\.\//, '')),
      relPath: rel.replace(/^\.\//, '')
    })).sort((a, b) => a.relPath.localeCompare(b.relPath, 'zh-CN', { numeric: true, sensitivity: 'base' }));
  }

  /* ----------------------------- Search ----------------------------- */
  async searchInWorkspace(root, query, opts = {}) {
    const parsed = parseRemoteUri(root);
    if (!parsed) throw new Error('无效的远程工作区路径');
    const q = String(query || '');
    if (!q) throw new Error('搜索内容不能为空');
    if (q.length > 500) throw new Error('搜索内容过长（上限 500 个字符）');
    let source = opts.isRegex ? q : q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (opts.wholeWord) source = `\\b(?:${source})\\b`;
    let re;
    try { re = new RegExp(source, opts.caseSensitive ? 'u' : 'iu'); } catch (err) { throw new Error(`无效的正则表达式：${err.message}`); }
    const flags = ['-rIn'];
    if (!opts.caseSensitive) flags.push('-i');
    if (opts.wholeWord) flags.push('-w');
    if (opts.isRegex) flags.push('-E'); else flags.push('-F');
    for (const d of ['node_modules', '.git', 'dist', 'build', 'out', 'coverage', '.cache', 'target', 'vendor', '__pycache__']) flags.push(`--exclude-dir=${d}`);
    const cmd = `grep ${flags.map(shellQuote).join(' ')} -e ${shellQuote(q)} . 2>/dev/null | head -n 1600`;
    const res = await this._execOn(this.getSession(parsed.profileId), cmd, { cwd: parsed.remotePath, timeout: 60000 });
    const groups = new Map();
    let total = 0;
    const MAX_MATCHES = 800;
    for (const raw of String(res.stdout || '').split('\n')) {
      if (!raw) continue;
      const m = raw.match(/^(.*?):(\d+):(.*)$/);
      if (!m) continue;
      const rel = m[1].replace(/^\.\//, '');
      const lineNo = Number(m[2]);
      const lineText = m[3].replace(/\r$/, '');
      const hits = [];
      re.lastIndex = 0;
      let hit;
      while ((hit = re.exec(lineText)) !== null) {
        if (hit[0] === '') { re.lastIndex++; continue; }
        hits.push({ column: hit.index + 1, endColumn: hit.index + hit[0].length + 1, text: hit[0] });
        if (hits.length > 50) break;
      }
      if (!hits.length) continue;
      const key = rel;
      let grp = groups.get(key);
      if (!grp) {
        grp = { path: joinRemote(root, rel), relPath: rel, line: lineNo, lineText, matches: [] };
        groups.set(key, grp);
      }
      for (const h of hits) {
        if (total >= MAX_MATCHES) break;
        grp.matches.push(h);
        total++;
      }
      if (total >= MAX_MATCHES) break;
    }
    const matches = [...groups.values()].filter((g) => g.matches.length);
    return { matches, total, files: matches.length, truncated: total >= MAX_MATCHES, scanned: null };
  }

  async replaceInWorkspace() {
    throw new Error('远程工作区暂不支持批量替换，请使用集成终端或编辑器内的替换功能');
  }

  /* ----------------------------- Git adapter ----------------------------- */
  async execGit(root, args) {
    const parsed = parseRemoteUri(root);
    if (!parsed) throw new Error('无效的远程仓库路径');
    const session = this.getSession(parsed.profileId);
    const cmd = ['git', '-c', 'core.quotepath=false', ...args.map(shellQuote)].join(' ');
    const res = await this._execOn(session, `GIT_TERMINAL_PROMPT=0 LC_ALL=C LANGUAGE=C ${cmd}`, { cwd: parsed.remotePath, timeout: 120000 });
    if (res.code !== 0) {
      const err = new Error((res.stderr || res.stdout || 'git 命令执行失败').trim());
      throw err;
    }
    return res.stdout;
  }

  async readRel(root, relPath) {
    const parsed = parseRemoteUri(root);
    const info = this.getSession(parsed.profileId);
    const full = posix.normalize(posix.join(parsed.remotePath, relPath));
    return new Promise((resolve, reject) => {
      info.sftp.readFile(full, (err, buf) => {
        if (err) reject(new Error(toDisplayError(err, '读取远程文件失败')));
        else resolve(buf.toString('utf8'));
      });
    });
  }

  async removeRel(root, relPath) {
    const parsed = parseRemoteUri(root);
    const full = posix.normalize(posix.join(parsed.remotePath, relPath));
    const res = await this.exec(parsed.profileId, `rm -rf -- ${shellQuote(full)}`, { cwd: '/' });
    if (res.code !== 0) throw new Error('删除远程文件失败');
    return true;
  }

  /* ----------------------------- Remote PTY ----------------------------- */
  createPty(webContents, opts = {}) {
    const parsed = parseRemoteUri(opts.cwd);
    if (!parsed) throw new Error('无效的远程终端路径');
    const session = this.getSession(parsed.profileId);
    const cols = Math.max(20, Number(opts.cols) || 80);
    const rows = Math.max(4, Number(opts.rows) || 24);
    const id = `rterm-${crypto.randomBytes(5).toString('hex')}`;
    return new Promise((resolve, reject) => {
      session.client.shell({ term: 'xterm-256color', cols, rows }, (err, stream) => {
        if (err) return reject(new Error(`无法启动远程终端：${mapSshError(err)}`));
        this.ptys.set(id, { stream, profileId: parsed.profileId, ownerId: webContents.id });
        const send = (channel, payload) => { if (!webContents.isDestroyed()) webContents.send(channel, payload); };
        stream.on('data', (data) => send('pty:data', { id, data: data.toString('utf8') }));
        stream.stderr?.on('data', (data) => send('pty:data', { id, data: data.toString('utf8') }));
        stream.on('close', () => {
          this.ptys.delete(id);
          send('pty:exit', { id, exitCode: 0, signal: null });
        });
        setTimeout(() => {
          try { stream.write(`cd -- ${shellQuote(parsed.remotePath)} 2>/dev/null || true\n`); } catch (_) { /* noop */ }
        }, 120);
        resolve({ id, shell: `ssh://${session.profile.username}@${session.profile.host}`, cwd: opts.cwd, pid: 0, remote: true });
      });
    });
  }

  writePty(id, data) {
    const pty = this.ptys.get(id);
    if (!pty) return false;
    try { pty.stream.write(String(data)); } catch (_) { /* noop */ }
    return true;
  }

  resizePty(id, cols, rows) {
    const pty = this.ptys.get(id);
    if (!pty) return false;
    try { pty.stream.setWindow(Math.max(2, Number(rows) || 24), Math.max(2, Number(cols) || 80), 0, 0); } catch (_) { /* noop */ }
    return true;
  }

  killPty(id) {
    const pty = this.ptys.get(id);
    if (!pty) return false;
    this.ptys.delete(id);
    try { pty.stream.close(); } catch (_) { /* noop */ }
    return true;
  }

  /* ----------------------------- Remote runner ----------------------------- */
  run(webContents, payload = {}) {
    const fileUri = isRemote(payload.file) ? payload.file : null;
    const cwdUri = isRemote(payload.cwd) ? payload.cwd : null;
    if (!fileUri && !cwdUri) throw new Error('无效的远程运行目标');
    const base = fileUri || cwdUri;
    const parsed = parseRemoteUri(base);
    const session = this.getSession(parsed.profileId);
    const remoteFile = fileUri ? parseRemoteUri(fileUri).remotePath : '';
    const remoteCwd = cwdUri ? parseRemoteUri(cwdUri).remotePath : posix.dirname(remoteFile);
    const baseName = posix.basename(remoteFile || remoteCwd);
    const ext = posix.extname(remoteFile).toLowerCase();
    const tmp = `/tmp/novacode-${crypto.randomBytes(4).toString('hex')}`;
    let language = 'Shell';
    let label = payload.command || '';
    let command = payload.command || '';
    if (!command) {
      const q = shellQuote;
      switch (ext) {
        case '.js': case '.mjs': case '.cjs': case '.ts': case '.mts': case '.cts':
          language = ext === '.ts' ? 'TypeScript' : 'JavaScript';
          command = `node ${q(remoteFile)}`; label = `node ${baseName}`; break;
        case '.py':
          language = 'Python'; command = `python3 ${q(remoteFile)}`; label = `python3 ${baseName}`; break;
        case '.c':
          language = 'C'; command = `gcc ${q(remoteFile)} -o ${q(tmp)} -lm && ${q(tmp)}; rc=$?; rm -f ${q(tmp)}; exit $rc`; label = `gcc ${baseName} && 运行`; break;
        case '.cpp': case '.cc': case '.cxx':
          language = 'C++'; command = `g++ ${q(remoteFile)} -o ${q(tmp)} && ${q(tmp)}; rc=$?; rm -f ${q(tmp)}; exit $rc`; label = `g++ ${baseName} && 运行`; break;
        case '.go':
          language = 'Go'; command = `go run ${q(remoteFile)}`; label = `go run ${baseName}`; break;
        case '.java':
          language = 'Java'; command = `java ${q(remoteFile)}`; label = `java ${baseName}`; break;
        case '.rs':
          language = 'Rust'; command = `rustc ${q(remoteFile)} -o ${q(tmp)} && ${q(tmp)}; rc=$?; rm -f ${q(tmp)}; exit $rc`; label = `rustc ${baseName} && 运行`; break;
        case '.sh': case '.bash':
          language = 'Shell'; command = `bash ${q(remoteFile)}`; label = `bash ${baseName}`; break;
        case '.p':
          language = 'P'; command = `pcc ${q(remoteFile)}`; label = `pcc ${baseName}`; break;
        default:
          throw new Error(`暂不支持直接远程运行 ${ext || '该类型'} 文件，可以在远程终端中手动执行`);
      }
    }
    const id = `run-${crypto.randomBytes(5).toString('hex')}`;
    const send = (type, data = {}) => { if (!webContents.isDestroyed()) webContents.send('runner:event', { id, type, ...data }); };
    send('start', { label, language, file: fileUri || '', command: label });
    send('step', { label });
    const full = `cd -- ${shellQuote(remoteCwd)} 2>/dev/null; ${command}`;
    session.client.exec(full, (err, stream) => {
      if (err) {
        send('stderr', { text: `无法在远程主机执行：${mapSshError(err)}\n` });
        send('exit', { code: 1, signal: null });
        return;
      }
      this.runs.set(id, { stream, profileId: parsed.profileId, ownerId: webContents.id });
      stream.on('data', (chunk) => send('stdout', { text: chunk.toString('utf8') }));
      stream.stderr.on('data', (chunk) => send('stderr', { text: chunk.toString('utf8') }));
      stream.on('close', (code) => {
        this.runs.delete(id);
        send('exit', { code: code == null ? 0 : code, signal: null });
      });
    });
    return { id, label };
  }

  killRun(id) {
    const run = this.runs.get(id);
    if (!run) return false;
    this.runs.delete(id);
    try { run.stream.close(); } catch (_) { /* noop */ }
    return true;
  }
}

module.exports = { RemoteManager, isRemote, parseRemoteUri, makeRemoteUri, joinRemote };