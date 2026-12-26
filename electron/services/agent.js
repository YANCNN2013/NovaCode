'use strict';

/**
 * Nova ADE — Agentic Development Environment core.
 *
 * Runs an autonomous, tool-using coding agent inside the Electron main process:
 * plans a mission, reads/searches files, proposes and applies workspace edits
 * (with snapshots for rollback), runs verification commands and reports back.
 * All LLM calls go through LLMService (local lightweight models or online APIs).
 */

const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');

const IGNORED_DIRS = new Set(['node_modules', '.git', 'dist', 'release', 'out', 'coverage', '.cache', '.next', '.nuxt', '.turbo', 'vendor', 'target', '__pycache__', '.venv', 'venv']);
const MAX_TOOL_OUTPUT = 6000;
const MAX_LIST_FILES = 400;
const DANGEROUS_COMMAND = /(^|[;&|]\s*)(rm\s+-rf\s+[\/~]|format\s+[a-z]:|shutdown|reboot|poweroff|halt|mkfs(\.|\s)|dd\s+if=.*of=\/dev\/|:\(\)\s*\{\s*:\|:&\s*\};:|del\s+\/s\s+\/q\s+[a-z]:\\|rmdir\s+\/s\s+\/q\s+[a-z]:\\)/i;

function nowIso() { return new Date().toISOString(); }

function trimText(s, max = 200) {
  const t = String(s ?? '');
  return t.length > max ? `${t.slice(0, max)}…` : t;
}

function safeRel(input) {
  const s = String(input || '').replace(/\\/g, '/').replace(/^\.\//, '').trim();
  if (!s) return '';
  return s;
}

function resolveInside(root, input) {
  if (!root) throw new Error('尚未打开工作区');
  const raw = String(input || '').trim();
  if (!raw) throw new Error('缺少文件路径');
  const abs = path.isAbsolute(raw) ? path.resolve(raw) : path.resolve(root, raw);
  const rel = path.relative(root, abs);
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) {
    if (rel === '') return { abs: root, rel: '' };
    throw new Error(`路径必须位于工作区内：${input}`);
  }
  return { abs, rel: rel.split(path.sep).join('/') };
}

function looksBinary(buf) {
  const n = Math.min(buf.length, 4000);
  for (let i = 0; i < n; i++) if (buf[i] === 0) return true;
  return false;
}

function lineCount(text) {
  if (!text) return 0;
  return String(text).replace(/\r\n/g, '\n').split('\n').length;
}

function parseJsonObject(text) {
  let s = String(text || '').trim();
  if (!s) return null;
  // 1) Direct parse first — model output strings often contain Markdown code fences
  //    (```), so stripping fences eagerly would truncate valid JSON payloads.
  try {
    const obj = JSON.parse(s);
    if (obj && typeof obj === 'object' && !Array.isArray(obj)) return obj;
  } catch (_) { /* try wrapped forms */ }
  // 2) Strip a code fence only when it wraps the entire reply.
  if (s.startsWith('```')) {
    const inner = s.replace(/^```(?:json)?[ \t]*\r?\n?/i, '').replace(/\r?\n?```[ \t]*$/, '').trim();
    try {
      const obj = JSON.parse(inner);
      if (obj && typeof obj === 'object' && !Array.isArray(obj)) return obj;
    } catch (_) { /* try extraction */ }
  }
  // 3) Extract the outermost JSON object from surrounding prose.
  const first = s.indexOf('{');
  const last = s.lastIndexOf('}');
  if (first >= 0 && last > first) {
    try {
      const obj = JSON.parse(s.slice(first, last + 1));
      if (obj && typeof obj === 'object' && !Array.isArray(obj)) return obj;
    } catch (_) { /* invalid */ }
  }
  return null;
}

function summaryForTool(tool, args = {}) {
  switch (tool) {
    case 'list_files': return `列出文件${args.path ? ` · ${args.path}` : '（工作区根）'}`;
    case 'read_file': return `读取 ${args.path || ''}${args.start_line ? `（第 ${args.start_line}-${args.end_line || ''} 行）` : ''}`;
    case 'search_files': return `搜索 “${trimText(args.query, 60)}”`;
    case 'write_file': return `写入 ${args.path || ''}（${String(args.content ?? '').length} 字符）`;
    case 'replace_in_file': return `修改 ${args.path || ''}`;
    case 'run_command': return `运行命令：${trimText(args.command, 120)}`;
    case 'git_status': return '查看 Git 状态';
    default: return tool;
  }
}

function sanitizeArgsForUi(tool, args = {}) {
  const out = { ...args };
  if (tool === 'write_file' && typeof out.content === 'string') out.content = `…（${out.content.length} 字符）`;
  if (tool === 'replace_in_file') {
    if (typeof out.search === 'string') out.search = trimText(out.search, 120);
    if (typeof out.replace === 'string') out.replace = trimText(out.replace, 120);
  }
  return out;
}

class AgentManager {
  constructor({ userDataDir, getSettings, getLlm, emit, requestPermission, onFileChanged }) {
    this.userDataDir = userDataDir;
    this.getSettings = typeof getSettings === 'function' ? getSettings : () => ({});
    this.getLlm = typeof getLlm === 'function' ? getLlm : () => null;
    this.emit = typeof emit === 'function' ? emit : () => {};
    this.requestPermission = typeof requestPermission === 'function' ? requestPermission : async () => ({ approved: true });
    this.onFileChanged = typeof onFileChanged === 'function' ? onFileChanged : () => {};
    this.storeFile = path.join(userDataDir, 'ade-sessions.json');
    this.checkpointsRoot = path.join(userDataDir, 'ade-checkpoints');
    this.sessions = [];
    this.active = new Map(); // sessionId -> { cancelled }
    this._saveTimer = null;
    this._load();
  }

  _load() {
    try {
      const parsed = JSON.parse(fs.readFileSync(this.storeFile, 'utf8'));
      if (Array.isArray(parsed?.sessions)) {
        this.sessions = parsed.sessions.map((s) => this._normalizeLoaded(s)).filter(Boolean);
      }
    } catch (_) { this.sessions = []; }
    // Anything left "running" from a previous app session is stale.
    for (const s of this.sessions) {
      if (s.status === 'running' || s.status === 'queued') {
        s.status = 'failed';
        s.error = '应用已退出，任务被中断';
        s.updatedAt = nowIso();
      }
    }
  }

  _normalizeLoaded(s) {
    if (!s || typeof s !== 'object' || !s.id) return null;
    return {
      id: String(s.id),
      title: String(s.title || '未命名任务'),
      prompt: String(s.prompt || ''),
      workspace: String(s.workspace || ''),
      mode: ['ask', 'auto-edit', 'full-auto'].includes(s.mode) ? s.mode : 'auto-edit',
      status: ['queued', 'running', 'done', 'failed', 'cancelled', 'rolled_back'].includes(s.status) ? s.status : 'done',
      createdAt: s.createdAt || nowIso(),
      updatedAt: s.updatedAt || s.createdAt || nowIso(),
      plan: Array.isArray(s.plan) ? s.plan.map(String) : [],
      progress: Number.isFinite(Number(s.progress)) ? Number(s.progress) : 0,
      events: Array.isArray(s.events) ? s.events : [],
      final: String(s.final || ''),
      error: String(s.error || ''),
      changes: Array.isArray(s.changes) ? s.changes : [],
      checkpointDir: String(s.checkpointDir || ''),
      checkpoint: s.checkpoint && typeof s.checkpoint === 'object' ? s.checkpoint : { files: {} },
      rolledBack: Boolean(s.rolledBack),
      model: String(s.model || '')
    };
  }

  _cleanInternal(session) {
    const out = {};
    for (const [k, v] of Object.entries(session)) {
      if (k.startsWith('_')) continue;
      out[k] = v;
    }
    return out;
  }

  _publicSummary(s) {
    return {
      id: s.id, title: s.title, prompt: s.prompt, workspace: s.workspace, mode: s.mode,
      status: s.status, createdAt: s.createdAt, updatedAt: s.updatedAt,
      plan: s.plan, progress: s.progress, final: s.final, error: s.error,
      changes: s.changes, rolledBack: s.rolledBack, model: s.model
    };
  }

  _publicFull(s) {
    return this._cleanInternal(s);
  }

  _save(immediate = false) {
    if (this._saveTimer && !immediate) return;
    const write = () => {
      this._saveTimer = null;
      try {
        fs.mkdirSync(path.dirname(this.storeFile), { recursive: true });
        const data = { version: 1, sessions: this.sessions.slice(0, 50).map((s) => this._cleanInternal(s)) };
        const tmp = `${this.storeFile}.tmp`;
        fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
        fs.renameSync(tmp, this.storeFile);
      } catch (err) { console.warn('[agent] persist failed:', err.message); }
    };
    if (immediate) { if (this._saveTimer) { clearTimeout(this._saveTimer); this._saveTimer = null; } write(); return; }
    this._saveTimer = setTimeout(write, 350);
  }

  _find(id) {
    return this.sessions.find((s) => s.id === id) || null;
  }

  _pushEvent(session, event) {
    const ev = { at: nowIso(), ...event };
    if (typeof ev.output === 'string' && ev.output.length > 2400) ev.output = `${ev.output.slice(0, 2400)}\n…（已截断）`;
    if (typeof ev.text === 'string' && ev.text.length > 8000) ev.text = `${ev.text.slice(0, 8000)}…（已截断）`;
    session.events.push(ev);
    if (session.events.length > 240) session.events.splice(0, session.events.length - 240);
    session.updatedAt = nowIso();
    this.emit({ type: 'ade:event', id: session.id, event: ev });
    this._save();
  }

  _emitState(session) {
    session.updatedAt = nowIso();
    this.emit({
      type: 'ade:state', id: session.id,
      state: {
        status: session.status, plan: session.plan, progress: session.progress,
        changes: session.changes, final: session.final, error: session.error,
        rolledBack: session.rolledBack, model: session.model, updatedAt: session.updatedAt
      }
    });
    this.emit({ type: 'ade:list', sessions: this.sessions.map((s) => this._publicSummary(s)) });
    this._save();
  }

  listSessions() {
    return this.sessions.map((s) => this._publicSummary(s));
  }

  getSession(id) {
    const s = this._find(id);
    return s ? this._publicFull(s) : null;
  }

  deleteSession(id) {
    const idx = this.sessions.findIndex((s) => s.id === id);
    if (idx < 0) return { ok: false, error: '任务不存在' };
    const s = this.sessions[idx];
    if (this.active.has(id)) return { ok: false, error: '任务正在运行，请先取消' };
    this.sessions.splice(idx, 1);
    if (s.checkpointDir) { try { fs.rmSync(s.checkpointDir, { recursive: true, force: true }); } catch (_) { /* noop */ } }
    this._save(true);
    this.emit({ type: 'ade:list', sessions: this.listSessions() });
    return { ok: true };
  }

  startTask({ prompt, workspace, mode = 'auto-edit', context = {}, model = '' } = {}) {
    const text = String(prompt || '').trim();
    if (!text) return { ok: false, error: '请输入任务描述' };
    if (!workspace) return { ok: false, error: '请先打开一个文件夹作为工作区' };
    let root;
    try {
      root = path.resolve(workspace);
      if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) return { ok: false, error: `工作区不存在：${workspace}` };
    } catch (err) { return { ok: false, error: `无效的工作区：${err.message}` }; }
    const id = `task_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`;
    const checkpointDir = path.join(this.checkpointsRoot, id);
    const session = {
      id, title: trimText(text.replace(/\s+/g, ' '), 56), prompt: text,
      workspace: root, mode: ['ask', 'auto-edit', 'full-auto'].includes(mode) ? mode : 'auto-edit',
      status: 'queued', createdAt: nowIso(), updatedAt: nowIso(),
      plan: [], progress: 0, events: [], final: '', error: '', changes: [],
      checkpointDir, checkpoint: { files: {} }, rolledBack: false, model,
      _context: context && typeof context === 'object' ? context : {},
      _cancelled: false
    };
    this.sessions.unshift(session);
    if (this.sessions.length > 50) this.sessions.length = 50;
    this._save(true);
    this.emit({ type: 'ade:task-created', session: this._publicFull(session) });
    this.emit({ type: 'ade:list', sessions: this.listSessions() });
    this.active.set(id, { cancelled: false });
    setImmediate(() => { this.run(id).catch((err) => console.error('[agent] run failed:', err)); });
    return { ok: true, session: this._publicFull(session) };
  }

  cancelTask(id) {
    const s = this._find(id);
    if (!s) return { ok: false, error: '任务不存在' };
    const active = this.active.get(id);
    if (active) active.cancelled = true;
    s._cancelled = true;
    if (s.status === 'queued' || s.status === 'running') {
      s.status = 'cancelled';
      s.error = '任务已由用户取消';
      s.updatedAt = nowIso();
      this._pushEvent(s, { kind: 'info', text: '任务已取消' });
      this._emitState(s);
    }
    this.active.delete(id);
    return { ok: true };
  }

  rollbackTask(id) {
    const s = this._find(id);
    if (!s) return { ok: false, error: '任务不存在' };
    if (s.status === 'running' || s.status === 'queued') return { ok: false, error: '任务运行中，请先取消再回滚' };
    const files = s.checkpoint?.files || {};
    const keys = Object.keys(files);
    if (!keys.length) return { ok: false, error: '该任务没有可回滚的文件修改' };
    let restored = 0;
    for (const rel of keys) {
      const item = files[rel];
      const abs = path.resolve(s.workspace, rel);
      const r = path.relative(s.workspace, abs);
      if (!r || r.startsWith('..') || path.isAbsolute(r)) continue;
      try {
        if (!item.existed) {
          try { fs.unlinkSync(abs); } catch (_) { /* already gone */ }
        } else if (item.backupFile) {
          const backup = path.join(s.checkpointDir, item.backupFile);
          if (fs.existsSync(backup)) {
            fs.mkdirSync(path.dirname(abs), { recursive: true });
            fs.copyFileSync(backup, abs);
          }
        }
        restored++;
        this.onFileChanged(abs, 'change');
      } catch (err) { console.warn('[agent] rollback file failed:', rel, err.message); }
    }
    s.rolledBack = true;
    for (const c of s.changes) c.reverted = true;
    this._pushEvent(s, { kind: 'info', text: `已回滚 ${restored} 个文件到任务开始前的状态` });
    this._emitState(s);
    return { ok: true, restored };
  }

  getChangeDiff(id, relPath) {
    const s = this._find(id);
    if (!s) return { ok: false, error: '任务不存在' };
    const rel = safeRel(relPath);
    const abs = path.resolve(s.workspace, rel);
    let original = '';
    const item = s.checkpoint?.files?.[rel];
    if (item?.existed && item.backupFile) {
      try { original = fs.readFileSync(path.join(s.checkpointDir, item.backupFile), 'utf8'); } catch (_) { original = ''; }
    }
    let modified = '';
    try { modified = fs.readFileSync(abs, 'utf8'); } catch (_) { modified = ''; }
    return { ok: true, relPath: rel, original, modified };
  }

  /* ------------------------------ Checkpoints ------------------------------ */
  _checkpointFile(session, rel, abs) {
    const files = session.checkpoint.files;
    if (files[rel]) return;
    try {
      fs.mkdirSync(session.checkpointDir, { recursive: true });
      const existed = fs.existsSync(abs);
      let backupFile = '';
      if (existed) {
        backupFile = `${Object.keys(files).length}_${crypto.createHash('sha1').update(rel).digest('hex').slice(0, 10)}.bak`;
        fs.copyFileSync(abs, path.join(session.checkpointDir, backupFile));
      }
      files[rel] = { existed, backupFile };
      fs.writeFileSync(path.join(session.checkpointDir, 'manifest.json'), JSON.stringify({ workspace: session.workspace, files }, null, 2), 'utf8');
    } catch (err) { console.warn('[agent] checkpoint failed:', err.message); }
  }

  _recordChange(session, rel, before, after, existed) {
    let c = session.changes.find((x) => x.relPath === rel);
    if (!c) {
      c = { relPath: rel, status: existed ? 'modified' : 'added', added: 0, removed: 0, reverted: false };
      session.changes.push(c);
    }
    const bl = lineCount(before), al = lineCount(after);
    c.added = Math.max(0, al - bl);
    c.removed = Math.max(0, bl - al);
    if (al === bl && before !== after) { c.added = 1; c.removed = 1; }
  }

  /* ------------------------------ Tools ------------------------------ */
  async _walkFiles(root, dirAbs, depth, maxDepth, out) {
    if (out.length >= MAX_LIST_FILES || depth > maxDepth) return;
    let entries = [];
    try { entries = await fsp.readdir(dirAbs, { withFileTypes: true }); } catch (_) { return; }
    entries.sort((a, b) => Number(b.isDirectory()) - Number(a.isDirectory()) || a.name.localeCompare(b.name));
    for (const ent of entries) {
      if (out.length >= MAX_LIST_FILES) break;
      if (ent.name.startsWith('.') && ent.name !== '.env.example' && ent.name !== '.gitignore') continue;
      if (ent.isDirectory()) {
        if (IGNORED_DIRS.has(ent.name)) continue;
        await this._walkFiles(root, path.join(dirAbs, ent.name), depth + 1, maxDepth, out);
      } else if (ent.isFile()) {
        const abs = path.join(dirAbs, ent.name);
        out.push(path.relative(root, abs).split(path.sep).join('/'));
      }
    }
  }

  async _toolListFiles(session, args = {}) {
    const target = args.path ? resolveInside(session.workspace, args.path) : { abs: session.workspace, rel: '' };
    let st;
    try { st = await fsp.stat(target.abs); } catch (_) { return { ok: false, error: `路径不存在：${args.path}` }; }
    if (!st.isDirectory()) return { ok: false, error: `不是目录：${args.path}` };
    const depth = Math.min(6, Math.max(1, Number(args.depth) || 4));
    const files = [];
    await this._walkFiles(session.workspace, target.abs, 0, depth, files);
    return { ok: true, files, truncated: files.length >= MAX_LIST_FILES };
  }

  async _toolReadFile(session, args = {}) {
    const target = resolveInside(session.workspace, args.path);
    const buf = await fsp.readFile(target.abs);
    if (looksBinary(buf)) return { ok: false, error: '这是二进制文件，无法以文本读取' };
    const text = buf.toString('utf8').replace(/\r\n/g, '\n');
    const lines = text.split('\n');
    const start = Math.max(1, Number(args.start_line) || 1);
    const end = Math.min(lines.length, Number(args.end_line) || lines.length, start + 400);
    let content = lines.slice(start - 1, end).join('\n');
    let truncated = end < lines.length;
    if (content.length > 12000) { content = content.slice(0, 12000); truncated = true; }
    return { ok: true, path: target.rel, content, total_lines: lines.length, range: [start, end], truncated };
  }

  async _toolSearchFiles(session, args = {}) {
    const query = String(args.query || '');
    if (!query) return { ok: false, error: '缺少搜索关键词 query' };
    const maxResults = Math.min(80, Math.max(5, Number(args.max_results) || 30));
    const caseSensitive = Boolean(args.case_sensitive);
    const needle = caseSensitive ? query : query.toLowerCase();
    const files = [];
    await this._walkFiles(session.workspace, session.workspace, 0, 6, files);
    const hits = [];
    let scanned = 0;
    for (const rel of files) {
      if (hits.length >= maxResults || scanned >= 260) break;
      const abs = path.resolve(session.workspace, rel);
      let buf;
      try { buf = await fsp.readFile(abs); } catch (_) { continue; }
      if (buf.length > 600 * 1024 || looksBinary(buf)) continue;
      scanned++;
      const lines = buf.toString('utf8').split(/\r?\n/);
      for (let i = 0; i < lines.length; i++) {
        const hay = caseSensitive ? lines[i] : lines[i].toLowerCase();
        if (hay.includes(needle)) {
          hits.push(`${rel}:${i + 1}: ${trimText(lines[i].trim(), 220)}`);
          if (hits.length >= maxResults) break;
        }
      }
    }
    return { ok: true, query, hits, scanned_files: scanned, truncated: hits.length >= maxResults };
  }

  async _toolWriteFile(session, args = {}) {
    const target = resolveInside(session.workspace, args.path);
    if (args.content === undefined || args.content === null) return { ok: false, error: '缺少 content' };
    const content = String(args.content);
    if (content.length > 800 * 1024) return { ok: false, error: '内容过大（超过 800KB），请分块写入' };
    let before = '';
    let existed = false;
    try { before = await fsp.readFile(target.abs, 'utf8'); existed = true; } catch (_) { existed = false; }
    if (session.mode === 'ask') {
      const perm = await this.requestPermission({
        sessionId: session.id, kind: 'write',
        title: existed ? 'ADE 请求覆盖文件' : 'ADE 请求创建文件',
        detail: `${target.rel}  ·  ${Buffer.byteLength(content, 'utf8')} 字节`,
        message: `是否允许智能体在「${path.basename(session.workspace)}」中${existed ? '覆盖' : '创建'}文件「${target.rel}」？`
      });
      if (!perm?.approved) return { ok: false, error: '用户拒绝了写入该文件的请求；请调整方案或直接向用户说明。' };
    }
    this._checkpointFile(session, target.rel, target.abs);
    await fsp.mkdir(path.dirname(target.abs), { recursive: true });
    await fsp.writeFile(target.abs, content, 'utf8');
    this._recordChange(session, target.rel, before, content, existed);
    this.onFileChanged(target.abs, 'change');
    return { ok: true, path: target.rel, bytes: Buffer.byteLength(content), created: !existed };
  }

  async _toolReplaceInFile(session, args = {}) {
    const target = resolveInside(session.workspace, args.path);
    const search = String(args.search ?? '');
    const replace = String(args.replace ?? '');
    if (!search) return { ok: false, error: '缺少 search 原文片段；如需重写整个文件请使用 write_file' };
    let before;
    try { before = await fsp.readFile(target.abs, 'utf8'); } catch (_) { return { ok: false, error: `文件不存在：${args.path}` }; }
    const normBefore = before.replace(/\r\n/g, '\n');
    const normSearch = search.replace(/\r\n/g, '\n');
    const idx = normBefore.indexOf(normSearch);
    if (idx < 0) return { ok: false, error: '未在文件中找到 search 原文片段，请先 read_file 确认精确内容（包含缩进与换行）' };
    const after = args.replace_all
      ? normBefore.split(normSearch).join(replace.replace(/\r\n/g, '\n'))
      : normBefore.slice(0, idx) + replace.replace(/\r\n/g, '\n') + normBefore.slice(idx + normSearch.length);
    if (after === normBefore) return { ok: false, error: '替换后内容没有变化' };
    const count = args.replace_all ? normBefore.split(normSearch).length - 1 : 1;
    if (session.mode === 'ask') {
      const perm = await this.requestPermission({
        sessionId: session.id, kind: 'write',
        title: 'ADE 请求修改文件',
        detail: `${target.rel}  ·  替换 ${count} 处  ·  ${trimText(normSearch, 60)} → ${trimText(replace, 60)}`,
        message: `是否允许智能体修改「${path.basename(session.workspace)}」中的文件「${target.rel}」？`
      });
      if (!perm?.approved) return { ok: false, error: '用户拒绝了修改该文件的请求；请调整方案或直接向用户说明。' };
    }
    this._checkpointFile(session, target.rel, target.abs);
    await fsp.writeFile(target.abs, after, 'utf8');
    this._recordChange(session, target.rel, normBefore, after, true);
    this.onFileChanged(target.abs, 'change');
    return { ok: true, path: target.rel, replacements: count, bytes: Buffer.byteLength(after) };
  }

  _runShell(session, command, timeoutMs) {
    return new Promise((resolve) => {
      const child = spawn(command, {
        cwd: session.workspace, shell: true, windowsHide: true,
        env: { ...process.env, NO_COLOR: '1', FORCE_COLOR: '0' }
      });
      let stdout = '', stderr = '', killed = false, done = false;
      const append = (cur, chunk) => (cur.length > 24000 ? cur : cur + chunk.toString());
      child.stdout?.on('data', (b) => { stdout = append(stdout, b); });
      child.stderr?.on('data', (b) => { stderr = append(stderr, b); });
      const timer = setTimeout(() => {
        killed = true;
        try {
          if (process.platform === 'win32' && child.pid) spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true });
          else child.kill('SIGKILL');
        } catch (_) { /* noop */ }
      }, timeoutMs);
      const finish = (code, signal, error) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        const cap = (s) => (s.length > MAX_TOOL_OUTPUT ? `${s.slice(0, MAX_TOOL_OUTPUT)}\n…（输出已截断）` : s);
        resolve({
          ok: code === 0 && !killed && !error,
          exit_code: code, signal: signal || null, timed_out: killed,
          stdout: cap(stdout), stderr: cap(stderr), error: error ? String(error.message || error) : undefined
        });
      };
      child.on('error', (err) => finish(-1, null, err));
      child.on('close', (code, signal) => finish(code, signal, null));
    });
  }

  async _toolRunCommand(session, args = {}) {
    const command = String(args.command || '').trim();
    if (!command) return { ok: false, error: '缺少 command' };
    if (DANGEROUS_COMMAND.test(command)) return { ok: false, error: '命令被安全策略拦截：禁止执行破坏性系统命令' };
    const timeout = Math.min(120000, Math.max(1000, Number(args.timeout_ms) || 30000));
    if (session.mode !== 'full-auto') {
      const perm = await this.requestPermission({
        sessionId: session.id, kind: 'command',
        title: 'ADE 请求执行命令',
        detail: command,
        message: `是否允许智能体在工作区「${path.basename(session.workspace)}」执行以下命令？`
      });
      if (!perm?.approved) return { ok: false, error: '用户拒绝了执行该命令的请求；请改用其他方式或直接总结说明。' };
    }
    const result = await this._runShell(session, command, timeout);
    this._pushEvent(session, { kind: 'command', command, exit_code: result.exit_code, timed_out: result.timed_out, output: [result.stdout, result.stderr].filter(Boolean).join('\n').slice(0, 1800) });
    return result;
  }

  async _toolGitStatus(session) {
    const r = await this._runShell(session, 'git status --short --branch', 12000);
    if (!r.ok && /not a git repository/i.test(`${r.stderr} ${r.stdout}`)) return { ok: true, is_repo: false, output: '当前工作区不是 Git 仓库' };
    return { ok: r.ok, is_repo: true, output: (r.stdout || r.stderr || '').trim().slice(0, 4000) };
  }

  async _executeTool(session, tool, args) {
    switch (tool) {
      case 'list_files': return this._toolListFiles(session, args);
      case 'read_file': return this._toolReadFile(session, args);
      case 'search_files': return this._toolSearchFiles(session, args);
      case 'write_file': return this._toolWriteFile(session, args);
      case 'replace_in_file': return this._toolReplaceInFile(session, args);
      case 'run_command': return this._toolRunCommand(session, args);
      case 'git_status': return this._toolGitStatus(session);
      default: return { ok: false, error: `未知工具：${tool}` };
    }
  }

  /* ------------------------------ Prompt & loop ------------------------------ */
  _systemPrompt(session) {
    return [
      '你是 Nova ADE（Agentic Development Environment，智能体开发环境）中的自主编程智能体。你负责理解任务、规划步骤、调用工具读写工作区文件、执行命令验证，并给出清晰的最终结果。',
      `当前工作区根目录：${session.workspace}（名称：${path.basename(session.workspace)}）`,
      `当前权限模式：${session.mode}（ask=修改与命令都需用户允许；auto-edit=自动修改文件、命令需允许；full-auto=全部自动执行）`,
      '',
      '可用工具（每轮只能选择一个工具，返回一个 JSON 对象）：',
      '1. list_files {"path":"可选相对目录","depth":4} — 浏览工作区文件结构',
      '2. read_file {"path":"相对路径","start_line":1,"end_line":200} — 读取文本文件；修改前必须先读取',
      '3. search_files {"query":"关键词或片段","case_sensitive":false} — 在工作区文本文件中搜索',
      '4. write_file {"path":"相对路径","content":"完整文件内容"} — 创建或整体重写文件（谨慎使用，大文件优先用 replace_in_file）',
      '5. replace_in_file {"path":"相对路径","search":"要替换的精确原文","replace":"新文本","replace_all":false} — 精确局部修改，search 必须与文件内容完全一致（含缩进换行）',
      '6. run_command {"command":"命令","timeout_ms":30000} — 在工作区执行命令，用于安装依赖、构建、运行测试或验证结果',
      '7. git_status {} — 查看工作区 Git 变更状态',
      '',
      '严格输出协议：',
      '- 每次回复只输出一个合法 JSON 对象，禁止 Markdown 代码块、禁止 JSON 之外的任何解释文字。',
      '- 调用工具：{"thought":"一句简短思考","progress":已完成步骤数,"tool":"工具名","arguments":{...}}',
      '- 完成任务：{"thought":"一句简短总结","progress":总步骤数,"final":"Markdown 格式的最终汇报：完成了什么、修改了哪些文件、运行了什么验证以及结果"}',
      '- 可随时附带或更新计划：{"plan":["步骤1","步骤2","步骤3"]}。第一次回复请先给出 3–6 步简短计划。',
      '- 不要编造文件内容或命令结果；不确定时先 read_file / search_files。',
      '- 只能修改工作区内的文件；禁止执行 rm -rf /、format、shutdown、mkfs 等破坏性命令。',
      '- 完成后必须使用 final 字段汇报，不要一直调用工具。'
    ].join('\n');
  }

  _taskMessage(session) {
    const ctx = session._context || {};
    const parts = [`用户任务：\n${session.prompt}`];
    if (ctx.activeFile) {
      parts.push(`\n当前活动文件（仅供参考）：${ctx.activeFile}${ctx.language ? `（${ctx.language}）` : ''}`);
      if (ctx.selectionPreview) parts.push(`当前选中文本片段（前 1200 字符）：\n${trimText(ctx.selectionPreview, 1200)}`);
    }
    if (Array.isArray(ctx.problems) && ctx.problems.length) {
      parts.push(`\n当前诊断问题：\n${ctx.problems.slice(0, 8).map((p) => `- [${p.severity}] 第 ${p.line}:${p.column} ${p.message}`).join('\n')}`);
    }
    parts.push('\n请开始执行任务：先给出计划并调用合适的工具。');
    return parts.join('\n');
  }

  async run(id) {
    const session = this._find(id);
    if (!session) return;
    const active = this.active.get(id) || { cancelled: false };
    active.cancelled = false;
    this.active.set(id, active);
    session._cancelled = false;
    session.status = 'running';
    this._emitState(session);
    const llm = this.getLlm();
    if (!llm) { this._fail(session, 'LLM 服务不可用'); return; }
    try {
      const settings = this.getSettings();
      const messages = [
        { role: 'system', content: this._systemPrompt(session) },
        { role: 'user', content: this._taskMessage(session) }
      ];
      const maxSteps = Math.min(24, Math.max(4, Number(settings.adeMaxSteps) || 12));
      let parseFailures = 0;
      let finished = false;
      for (let step = 0; step < maxSteps; step++) {
        if (active.cancelled || session._cancelled) { finished = true; break; }
        const res = await llm.chat(settings, { messages });
        if (active.cancelled || session._cancelled) { finished = true; break; }
        if (!res || !res.ok) {
          this._fail(session, res?.error || '模型请求失败');
          return;
        }
        if (res.model) session.model = res.model;
        const raw = String(res.content || '').trim();
        const parsed = parseJsonObject(raw);
        if (!parsed) {
          parseFailures++;
          if (parseFailures <= 2) {
            messages.push({ role: 'assistant', content: raw.slice(0, 2000) });
            messages.push({ role: 'user', content: '你的上一条回复不是合法 JSON。请严格只输出一个 JSON 对象，格式为 {"thought":"...","tool":"工具名","arguments":{...}} 或 {"thought":"...","final":"..."}，不要使用 Markdown 代码块。' });
            continue;
          }
          // Small models sometimes ignore the protocol; fall back to treating the text as the final answer.
          this._finish(session, raw || '模型未能返回可解析的结构化回复。');
          finished = true;
          break;
        }
        parseFailures = 0;
        if (Array.isArray(parsed.plan) && parsed.plan.length) {
          session.plan = parsed.plan.slice(0, 10).map((p) => String(p).slice(0, 180));
        }
        if (Number.isFinite(Number(parsed.progress))) {
          session.progress = Math.min(session.plan.length || 99, Math.max(0, Math.round(Number(parsed.progress))));
        }
        if (parsed.thought) {
          this._pushEvent(session, { kind: 'thought', text: String(parsed.thought).slice(0, 1600) });
        }
        this._emitState(session);
        if (typeof parsed.final === 'string' && parsed.final.trim()) {
          this._finish(session, parsed.final.trim());
          finished = true;
          break;
        }
        const tool = String(parsed.tool || '');
        const args = parsed.arguments && typeof parsed.arguments === 'object' ? parsed.arguments : {};
        if (!['list_files', 'read_file', 'search_files', 'write_file', 'replace_in_file', 'run_command', 'git_status'].includes(tool)) {
          messages.push({ role: 'assistant', content: raw.slice(0, 3000) });
          messages.push({ role: 'user', content: `未知工具 “${tool}”。请从 list_files、read_file、search_files、write_file、replace_in_file、run_command、git_status 中选择。` });
          continue;
        }
        const startEvent = { kind: 'tool-start', tool, summary: summaryForTool(tool, args), args: sanitizeArgsForUi(tool, args) };
        this._pushEvent(session, startEvent);
        let result;
        try {
          result = await this._executeTool(session, tool, args);
        } catch (err) {
          result = { ok: false, error: String(err?.message || err) };
        }
        this._emitState(session);
        const outputPreview = result.ok
          ? trimText(result.content || result.stdout || (Array.isArray(result.hits) ? result.hits.join('\n') : Array.isArray(result.files) ? result.files.join('\n') : result.output || ''), 1200)
          : trimText(result.error || '工具执行失败', 600);
        this._pushEvent(session, {
          kind: 'tool-end', tool, summary: summaryForTool(tool, args), ok: Boolean(result.ok),
          output: outputPreview,
          meta: {
            exit_code: result.exit_code, timed_out: result.timed_out,
            files: Array.isArray(result.files) ? result.files.length : undefined,
            hits: Array.isArray(result.hits) ? result.hits.length : undefined,
            replacements: result.replacements, path: result.path, created: result.created
          }
        });
        this._emitState(session);
        if (active.cancelled || session._cancelled) { finished = true; break; }
        const resultForModel = { ...result };
        if (typeof resultForModel.content === 'string' && resultForModel.content.length > 6000) resultForModel.content = `${resultForModel.content.slice(0, 6000)}\n…（已截断）`;
        let serialized = JSON.stringify(resultForModel);
        if (serialized.length > 6200) serialized = `${serialized.slice(0, 6200)}…`;
        messages.push({ role: 'assistant', content: raw.slice(0, 3500) });
        messages.push({ role: 'user', content: `工具 ${tool} 的执行结果：\n${serialized}\n\n请根据结果继续：调用下一个工具或输出 final。` });
        // Keep context bounded for small local models.
        if (messages.length > 16) {
          const head = messages.slice(0, 2);
          const tail = messages.slice(-12);
          messages.length = 0;
          messages.push(...head, ...tail);
        }
      }
      if (finished) return;
      const partial = session.final || `已达到最大步数（${maxSteps}），任务尚未完全结束。`;
      session.error = '已达到最大步数限制';
      this._pushEvent(session, { kind: 'info', text: `已达到最大步数（${maxSteps}），已停止继续调用工具。` });
      this._finish(session, partial, 'failed');
    } catch (err) {
      this._fail(session, `智能体执行异常：${err?.message || err}`);
    } finally {
      this.active.delete(id);
      session._cancelled = false;
    }
  }

  _finish(session, message, status = 'done') {
    session.status = status;
    session.final = String(message || '').trim() || '任务已完成。';
    session.error = status === 'failed' ? (session.error || '任务未完全完成') : '';
    session.progress = session.plan.length || session.progress;
    this._pushEvent(session, { kind: 'final', text: session.final });
    this._emitState(session);
    this._save(true);
  }

  _fail(session, message) {
    session.status = 'failed';
    session.error = String(message || '任务失败');
    this._pushEvent(session, { kind: 'error', text: session.error });
    this._emitState(session);
    this._save(true);
  }
}

module.exports = { AgentManager };