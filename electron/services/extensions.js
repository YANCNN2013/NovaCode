'use strict';

const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const zlib = require('zlib');
const { execFile } = require('child_process');

/* ----------------------------- Minimal ZIP reader (stored + deflate) ----------------------------- */
function readZipEntries(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 22) throw new Error('不是有效的 ZIP / VSIX 文件');
  let eocd = -1;
  const min = Math.max(0, buf.length - 65557);
  for (let i = buf.length - 22; i >= min; i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('ZIP 结构损坏：找不到中央目录');
  const total = buf.readUInt16LE(eocd + 10);
  let off = buf.readUInt32LE(eocd + 16);
  const entries = [];
  for (let n = 0; n < total; n++) {
    if (off + 46 > buf.length || buf.readUInt32LE(off) !== 0x02014b50) throw new Error('ZIP 中央目录损坏');
    const method = buf.readUInt16LE(off + 10);
    const compSize = buf.readUInt32LE(off + 20);
    const nameLen = buf.readUInt16LE(off + 28);
    const extraLen = buf.readUInt16LE(off + 30);
    const commentLen = buf.readUInt16LE(off + 32);
    const localOff = buf.readUInt32LE(off + 42);
    const name = buf.slice(off + 46, off + 46 + nameLen).toString('utf8').replace(/\\/g, '/');
    off += 46 + nameLen + extraLen + commentLen;
    if (name.endsWith('/')) continue;
    if (localOff + 30 > buf.length || buf.readUInt32LE(localOff) !== 0x04034b50) throw new Error(`ZIP 条目损坏：${name}`);
    const lNameLen = buf.readUInt16LE(localOff + 26);
    const lExtraLen = buf.readUInt16LE(localOff + 28);
    const dataStart = localOff + 30 + lNameLen + lExtraLen;
    const compressed = buf.slice(dataStart, dataStart + compSize);
    let data;
    if (method === 0) data = compressed;
    else if (method === 8) {
      try { data = zlib.inflateRawSync(compressed); } catch (err) { throw new Error(`无法解压 ${name}：${err.message}`); }
    } else throw new Error(`不支持的 ZIP 压缩方式（${method}）：${name}`);
    entries.push({ name, data });
  }
  return entries;
}

function safeRel(rel) {
  const parts = String(rel || '').replace(/\\/g, '/').split('/').filter((p) => p && p !== '.');
  if (parts.some((p) => p === '..')) throw new Error('压缩包包含非法路径');
  return parts.join('/');
}

function asArray(v) {
  if (!v) return [];
  return Array.isArray(v) ? v : [v];
}

function normalizeSnippetArray(raw) {
  const out = [];
  const pushOne = (prefix, def) => {
    if (!def) return;
    const prefixes = Array.isArray(prefix) ? prefix : [prefix];
    for (const p of prefixes) {
      if (typeof p !== 'string' || !p) continue;
      const bodyRaw = def.body != null ? def.body : def.insertText;
      const body = Array.isArray(bodyRaw) ? bodyRaw.join('\n') : String(bodyRaw ?? '');
      if (!body) continue;
      out.push({ prefix: p, body, description: def.description || def.detail || def.label || p, scope: def.scope || '' });
    }
  };
  if (Array.isArray(raw)) {
    for (const def of raw) if (def && typeof def === 'object') pushOne(def.prefix ?? def.label, def);
  } else if (raw && typeof raw === 'object') {
    // VS Code object form: { "Snippet name": { prefix: "log", body: [...] } } — the key is the name, not the prefix.
    for (const [name, def] of Object.entries(raw)) {
      if (def && typeof def === 'object') pushOne(def.prefix ?? def.label ?? name, def);
    }
  }
  return out;
}

const EXT_META_FILE = 'nova-extension.json';
const STATE_FILE = 'state.json';

class ExtensionManager {
  constructor(config, userDataDir) {
    this.config = config;
    this.userDataDir = userDataDir;
    this.extDir = path.join(userDataDir, 'extensions');
    fs.mkdirSync(this.extDir, { recursive: true });
    this._toolCache = null;
    this._toolCacheAt = 0;
  }

  _state() {
    try { return JSON.parse(fs.readFileSync(path.join(this.extDir, STATE_FILE), 'utf8')) || {}; } catch (_) { return {}; }
  }

  _saveState(state) {
    try {
      fs.mkdirSync(this.extDir, { recursive: true });
      fs.writeFileSync(path.join(this.extDir, STATE_FILE), JSON.stringify(state, null, 2), 'utf8');
    } catch (err) { console.error('[extensions] state save failed:', err.message); }
  }

  listInstalled() {
    const state = this._state();
    const out = [];
    let dirs = [];
    try { dirs = fs.readdirSync(this.extDir, { withFileTypes: true }); } catch (_) { dirs = []; }
    for (const d of dirs) {
      if (!d.isDirectory()) continue;
      const metaFile = path.join(this.extDir, d.name, EXT_META_FILE);
      try {
        const meta = JSON.parse(fs.readFileSync(metaFile, 'utf8'));
        meta.enabled = state[meta.id] !== false;
        meta.dir = path.join(this.extDir, d.name);
        out.push(meta);
      } catch (_) { /* not a NovaCode extension folder */ }
    }
    out.sort((a, b) => String(a.displayName || a.name).localeCompare(String(b.displayName || b.name)));
    return out;
  }

  installVsix(vsixPath) {
    if (!vsixPath || !fs.existsSync(vsixPath)) throw new Error('找不到 VSIX 文件');
    const zip = readZipEntries(fs.readFileSync(vsixPath));
    const pkgEntry = zip.find((e) => e.name === 'extension/package.json') || zip.find((e) => e.name === 'package.json');
    if (!pkgEntry) throw new Error('不是有效的 VS Code 扩展包（缺少 package.json）');
    let manifest;
    try { manifest = JSON.parse(pkgEntry.data.toString('utf8')); } catch (err) { throw new Error(`扩展清单 package.json 无法解析：${err.message}`); }
    const publisher = String(manifest.publisher || 'local').replace(/[^a-zA-Z0-9_-]/g, '');
    const name = String(manifest.name || 'extension').replace(/[^a-zA-Z0-9_.-]/g, '');
    const version = String(manifest.version || '0.0.1').replace(/[^a-zA-Z0-9_.+-]/g, '');
    const id = `${publisher}.${name}`;
    const folderName = `${publisher}.${name}-${version}`;
    const stripPrefix = zip.some((e) => e.name.startsWith('extension/')) ? 'extension/' : '';
    const targetDir = path.join(this.extDir, folderName);
    fs.rmSync(targetDir, { recursive: true, force: true });
    fs.mkdirSync(targetDir, { recursive: true });
    for (const e of zip) {
      let rel = e.name;
      if (stripPrefix) {
        if (!rel.startsWith(stripPrefix)) continue;
        rel = rel.slice(stripPrefix.length);
      }
      if (!rel) continue;
      const safe = safeRel(rel);
      if (!safe) continue;
      const dest = path.join(targetDir, safe);
      if (dest !== targetDir && !dest.startsWith(targetDir + path.sep)) continue;
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.writeFileSync(dest, e.data);
    }
    const contributes = manifest.contributes && typeof manifest.contributes === 'object' ? manifest.contributes : {};
    const languages = asArray(contributes.languages).filter((l) => l && l.id).map((l) => ({
      id: String(l.id),
      aliases: asArray(l.aliases).map(String),
      extensions: asArray(l.extensions).map((x) => String(x).startsWith('.') ? String(x) : `.${x}`),
      filenames: asArray(l.filenames).map(String),
      firstLine: l.firstLine ? String(l.firstLine) : '',
      configuration: l.configuration ? String(l.configuration) : ''
    }));
    const readJsonEntry = (relPath) => {
      try {
        const safe = safeRel(relPath);
        const full = path.join(targetDir, safe);
        return JSON.parse(fs.readFileSync(full, 'utf8'));
      } catch (_) { return null; }
    };
    const grammars = [];
    for (const g of asArray(contributes.grammars)) {
      if (!g || !g.language || !g.path) continue;
      const raw = readJsonEntry(g.path);
      if (raw) grammars.push({ language: String(g.language), scopeName: String(g.scopeName || ''), grammar: raw });
    }
    const snippets = [];
    for (const s of asArray(contributes.snippets)) {
      if (!s || !s.path) continue;
      const raw = readJsonEntry(s.path);
      if (!raw) continue;
      snippets.push({ language: String(s.language || 'plaintext'), snippets: normalizeSnippetArray(raw) });
    }
    const themes = [];
    for (const t of asArray(contributes.themes)) {
      if (!t || !t.path) continue;
      const raw = readJsonEntry(t.path);
      if (!raw) continue;
      themes.push({
        id: `vsix-${id}-${String(t.label || t.id || themes.length).toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
        name: String(t.label || t.id || manifest.displayName || manifest.name),
        uiTheme: String(t.uiTheme || 'vs-dark'),
        colors: raw.colors || {},
        tokenColors: Array.isArray(raw.tokenColors) ? raw.tokenColors : []
      });
    }
    const keybindings = asArray(contributes.keybindings).filter((k) => k && k.key && k.command).map((k) => ({
      key: String(k.key), command: String(k.command), when: String(k.when || '')
    }));
    const commands = asArray(contributes.commands).filter((c) => c && c.command).map((c) => ({
      command: String(c.command), title: typeof c.title === 'string' ? c.title : String(c.command), category: c.category ? String(c.category) : ''
    }));
    const configuration = contributes.configuration && typeof contributes.configuration === 'object' ? contributes.configuration : null;
    const meta = {
      id,
      name,
      displayName: String(manifest.displayName || manifest.name || name),
      version,
      publisher,
      description: String(manifest.description || ''),
      categories: asArray(manifest.categories).map(String),
      main: manifest.main ? String(manifest.main) : '',
      installedAt: Date.now(),
      source: path.basename(vsixPath),
      languages,
      grammars,
      snippets,
      themes,
      keybindings,
      commands,
      configuration
    };
    fs.writeFileSync(path.join(targetDir, EXT_META_FILE), JSON.stringify(meta, null, 2), 'utf8');
    const state = this._state();
    state[id] = true;
    this._saveState(state);
    return { ...meta, enabled: true, dir: targetDir };
  }

  setEnabled(id, enabled) {
    const state = this._state();
    if (enabled) state[id] = true; else state[id] = false;
    this._saveState(state);
    return this.listInstalled();
  }

  remove(id) {
    const list = this.listInstalled();
    const ext = list.find((e) => e.id === id);
    if (ext && ext.dir && ext.dir.startsWith(this.extDir + path.sep)) {
      fs.rmSync(ext.dir, { recursive: true, force: true });
    }
    const state = this._state();
    delete state[id];
    this._saveState(state);
    return this.listInstalled();
  }

  /* ----------------------------- Toolchain discovery ----------------------------- */
  async _which(cmd) {
    return new Promise((resolve) => {
      const finder = process.platform === 'win32' ? 'where' : 'which';
      execFile(finder, [cmd], { windowsHide: true, timeout: 2500 }, (err, stdout) => {
        if (err) return resolve('');
        const line = String(stdout || '').split(/\r?\n/).map((s) => s.trim()).find(Boolean);
        resolve(line || '');
      });
    });
  }

  async _probe(cmd, args) {
    return new Promise((resolve) => {
      execFile(cmd, args, { windowsHide: true, timeout: 3500, maxBuffer: 1024 * 1024 }, (err, stdout, stderr) => {
        const text = String(stdout || stderr || '').split(/\r?\n/).map((s) => s.trim()).find(Boolean) || '';
        resolve({ ok: !err, version: text.slice(0, 120) });
      });
    });
  }

  async scanToolchains(force = false) {
    const now = Date.now();
    if (!force && this._toolCache && now - this._toolCacheAt < 60000) return this._toolCache;
    const defs = [
      { id: 'node', name: 'Node.js', language: 'javascript', commands: ['node'], args: ['--version'] },
      { id: 'npm', name: 'npm', language: 'javascript', commands: ['npm'], args: ['--version'] },
      { id: 'pnpm', name: 'pnpm', language: 'javascript', commands: ['pnpm'], args: ['--version'] },
      { id: 'yarn', name: 'Yarn', language: 'javascript', commands: ['yarn'], args: ['--version'] },
      { id: 'bun', name: 'Bun', language: 'javascript', commands: ['bun'], args: ['--version'] },
      { id: 'deno', name: 'Deno', language: 'typescript', commands: ['deno'], args: ['--version'] },
      { id: 'tsc', name: 'TypeScript 编译器', language: 'typescript', commands: ['tsc'], args: ['--version'] },
      { id: 'python', name: 'Python 3', language: 'python', commands: ['python3', 'python'], args: ['--version'] },
      { id: 'pip', name: 'pip', language: 'python', commands: ['pip3', 'pip'], args: ['--version'] },
      { id: 'gcc', name: 'GCC (C)', language: 'c', commands: ['gcc'], args: ['--version'] },
      { id: 'g++', name: 'G++ (C++)', language: 'cpp', commands: ['g++'], args: ['--version'] },
      { id: 'clang', name: 'Clang', language: 'cpp', commands: ['clang'], args: ['--version'] },
      { id: 'make', name: 'Make', language: 'c', commands: ['make'], args: ['--version'] },
      { id: 'cmake', name: 'CMake', language: 'cpp', commands: ['cmake'], args: ['--version'] },
      { id: 'gdb', name: 'GDB', language: 'cpp', commands: ['gdb'], args: ['--version'] },
      { id: 'rustc', name: 'Rust 编译器', language: 'rust', commands: ['rustc'], args: ['--version'] },
      { id: 'cargo', name: 'Cargo', language: 'rust', commands: ['cargo'], args: ['--version'] },
      { id: 'go', name: 'Go 工具链', language: 'go', commands: ['go'], args: ['version'] },
      { id: 'java', name: 'Java 运行时', language: 'java', commands: ['java'], args: ['-version'] },
      { id: 'javac', name: 'javac', language: 'java', commands: ['javac'], args: ['-version'] },
      { id: 'mvn', name: 'Maven', language: 'java', commands: ['mvn'], args: ['-version'] },
      { id: 'gradle', name: 'Gradle', language: 'java', commands: ['gradle'], args: ['--version'] },
      { id: 'kotlinc', name: 'Kotlin 编译器', language: 'kotlin', commands: ['kotlinc'], args: ['-version'] },
      { id: 'scala', name: 'Scala', language: 'scala', commands: ['scala'], args: ['-version'] },
      { id: 'dotnet', name: '.NET SDK', language: 'csharp', commands: ['dotnet'], args: ['--version'] },
      { id: 'php', name: 'PHP', language: 'php', commands: ['php'], args: ['--version'] },
      { id: 'ruby', name: 'Ruby', language: 'ruby', commands: ['ruby'], args: ['--version'] },
      { id: 'lua', name: 'Lua', language: 'lua', commands: ['lua', 'lua5.4', 'lua5.3'], args: ['-v'] },
      { id: 'perl', name: 'Perl', language: 'perl', commands: ['perl'], args: ['--version'] },
      { id: 'r', name: 'R', language: 'r', commands: ['Rscript'], args: ['--version'] },
      { id: 'swift', name: 'Swift', language: 'swift', commands: ['swift'], args: ['--version'] },
      { id: 'dart', name: 'Dart', language: 'dart', commands: ['dart'], args: ['--version'] },
      { id: 'flutter', name: 'Flutter', language: 'dart', commands: ['flutter'], args: ['--version'] },
      { id: 'zig', name: 'Zig', language: 'zig', commands: ['zig'], args: ['version'] },
      { id: 'julia', name: 'Julia', language: 'julia', commands: ['julia'], args: ['--version'] },
      { id: 'elixir', name: 'Elixir', language: 'elixir', commands: ['elixir'], args: ['--version'] },
      { id: 'ghc', name: 'GHC (Haskell)', language: 'haskell', commands: ['ghc'], args: ['--version'] },
      { id: 'pcc', name: 'pcc (P-Lang)', language: 'plang', commands: ['pcc'], args: ['--version'] },
      { id: 'git', name: 'Git', language: '', commands: ['git'], args: ['--version'] },
      { id: 'bash', name: 'Bash', language: 'shell', commands: ['bash'], args: ['--version'] },
      { id: 'pwsh', name: 'PowerShell', language: 'powershell', commands: ['pwsh'], args: ['--version'] },
      { id: 'docker', name: 'Docker', language: '', commands: ['docker'], args: ['--version'] },
      { id: 'kubectl', name: 'Kubernetes kubectl', language: '', commands: ['kubectl'], args: ['version', '--client'] },
      { id: 'terraform', name: 'Terraform', language: 'hcl', commands: ['terraform'], args: ['version'] },
      { id: 'ssh', name: 'OpenSSH 客户端', language: '', commands: ['ssh'], args: ['-V'] }
    ];
    const results = await Promise.all(defs.map(async (def) => {
      let found = '';
      let usedCmd = '';
      for (const cmd of def.commands) {
        const p = await this._which(cmd);
        if (p) { found = p; usedCmd = cmd; break; }
      }
      if (!found) return { id: def.id, name: def.name, language: def.language, installed: false, command: def.commands[0], path: '', version: '' };
      const probe = await this._probe(usedCmd, def.args);
      return { id: def.id, name: def.name, language: def.language, installed: true, command: usedCmd, path: found, version: probe.version || '' };
    }));
    this._toolCache = results;
    this._toolCacheAt = now;
    return results;
  }
}

module.exports = { ExtensionManager, readZipEntries };