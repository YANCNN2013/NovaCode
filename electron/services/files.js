'use strict';

const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const { shell } = require('electron');

const DEFAULT_IGNORED = new Set(['node_modules', '.git', '.DS_Store', 'Thumbs.db']);

function isProbablyBinary(buffer) {
  const len = Math.min(buffer.length, 8192);
  for (let i = 0; i < len; i++) {
    if (buffer[i] === 0) return true;
  }
  return false;
}

function normalizeExcludes(excludes) {
  if (!Array.isArray(excludes) || excludes.length === 0) return DEFAULT_IGNORED;
  return new Set([...DEFAULT_IGNORED, ...excludes.map((x) => String(x).trim()).filter(Boolean)]);
}

function toDisplayError(err, fallback) {
  if (!err) return fallback || '未知错误';
  const map = {
    ENOENT: '文件或目录不存在',
    EACCES: '没有访问权限',
    EPERM: '操作不被允许',
    EEXIST: '目标已存在',
    ENOTEMPTY: '目录不是空的',
    EISDIR: '目标是一个目录',
    ENOTDIR: '目标不是目录',
    EBUSY: '文件正在被其他程序占用'
  };
  const base = map[err.code] || err.message || fallback || '操作失败';
  return err.path ? `${base}：${err.path}` : base;
}

async function readDir(dir, excludes) {
  if (typeof dir !== 'string' || !dir) throw new Error('无效的目录路径');
  const ignored = normalizeExcludes(excludes);
  let entries;
  try {
    entries = await fsp.readdir(dir, { withFileTypes: true });
  } catch (err) {
    if (err.code === 'ENOENT') return [];
    throw new Error(toDisplayError(err, '无法读取目录'));
  }
  const items = [];
  for (const ent of entries) {
    if (ignored.has(ent.name)) continue;
    if (ent.name.endsWith('.tmp') && ent.name.startsWith('.')) continue;
    const full = path.join(dir, ent.name);
    let isDirectory = ent.isDirectory();
    if (ent.isSymbolicLink()) {
      try {
        const st = await fsp.stat(full);
        isDirectory = st.isDirectory();
      } catch (_) {
        isDirectory = false;
      }
    }
    const ext = isDirectory ? '' : path.extname(ent.name).slice(1).toLowerCase();
    items.push({ name: ent.name, path: full, isDirectory, ext });
  }
  items.sort((a, b) => {
    if (a.isDirectory !== b.isDirectory) return a.isDirectory ? -1 : 1;
    return a.name.localeCompare(b.name, 'zh-CN', { numeric: true, sensitivity: 'base' });
  });
  return items;
}

async function readFileText(file) {
  if (typeof file !== 'string' || !file) throw new Error('无效的文件路径');
  let st;
  try {
    st = await fsp.stat(file);
  } catch (err) {
    throw new Error(toDisplayError(err, '无法访问文件'));
  }
  if (st.isDirectory()) throw new Error('无法作为文本打开：目标是目录');
  if (st.size > 10 * 1024 * 1024) throw new Error(`文件过大（${(st.size / 1024 / 1024).toFixed(1)} MB），为避免卡顿已取消打开`);
  const buf = await fsp.readFile(file);
  if (isProbablyBinary(buf)) {
    const err = new Error('这是一个二进制文件，无法在文本编辑器中显示');
    err.code = 'BINARY_FILE';
    throw err;
  }
  let text = buf.toString('utf8');
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  return text;
}

async function writeFileText(file, content) {
  if (typeof file !== 'string' || !file) throw new Error('无效的文件路径');
  try {
    await fsp.mkdir(path.dirname(file), { recursive: true });
    await fsp.writeFile(file, String(content ?? ''), 'utf8');
  } catch (err) {
    throw new Error(toDisplayError(err, '保存文件失败'));
  }
}

async function exists(target) {
  try {
    await fsp.access(target);
    return true;
  } catch (_) {
    return false;
  }
}

async function createFile(file, content = '') {
  if (await exists(file)) throw new Error(`文件已存在：${path.basename(file)}`);
  try {
    await fsp.mkdir(path.dirname(file), { recursive: true });
    await fsp.writeFile(file, String(content ?? ''), 'utf8');
  } catch (err) {
    throw new Error(toDisplayError(err, '新建文件失败'));
  }
  return true;
}

async function createDir(dir) {
  if (await exists(dir)) throw new Error(`目录已存在：${path.basename(dir)}`);
  try {
    await fsp.mkdir(dir, { recursive: true });
  } catch (err) {
    throw new Error(toDisplayError(err, '新建目录失败'));
  }
  return true;
}

async function renamePath(oldPath, newPath) {
  if (oldPath === newPath) return true;
  if (await exists(newPath)) throw new Error(`目标名称已存在：${path.basename(newPath)}`);
  try {
    await fsp.mkdir(path.dirname(newPath), { recursive: true });
    await fsp.rename(oldPath, newPath);
  } catch (err) {
    throw new Error(toDisplayError(err, '重命名失败'));
  }
  return true;
}

async function deletePath(target) {
  try {
    await shell.trashItem(target);
    return { method: 'trash' };
  } catch (_) {
    try {
      await fsp.rm(target, { recursive: true, force: true });
      return { method: 'rm' };
    } catch (err) {
      throw new Error(toDisplayError(err, '删除失败'));
    }
  }
}

async function statPath(target) {
  try {
    const st = await fsp.stat(target);
    return {
      exists: true,
      isDirectory: st.isDirectory(),
      isFile: st.isFile(),
      size: st.size,
      mtimeMs: st.mtimeMs
    };
  } catch (_) {
    return { exists: false };
  }
}

async function copyRecursive(src, dest) {
  const st = await fsp.stat(src);
  if (st.isDirectory()) {
    await fsp.mkdir(dest, { recursive: true });
    const entries = await fsp.readdir(src);
    for (const name of entries) {
      await copyRecursive(path.join(src, name), path.join(dest, name));
    }
  } else {
    await fsp.mkdir(path.dirname(dest), { recursive: true });
    await fsp.copyFile(src, dest);
  }
}


async function listFiles(root, excludes) {
  if (!root) return [];
  const ignored = normalizeExcludes(excludes);
  const extraSkip = new Set(['dist', 'build', 'out', '.next', '.nuxt', 'coverage', '.cache', '.turbo', 'target', 'vendor', '__pycache__']);
  const results = [];
  const stack = [root];
  let count = 0;
  let truncated = false;
  while (stack.length) {
    const dir = stack.pop();
    let entries;
    try { entries = await fsp.readdir(dir, { withFileTypes: true }); } catch (_) { continue; }
    for (const ent of entries) {
      if (ent.isSymbolicLink()) continue;
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) {
        if (ignored.has(ent.name) || extraSkip.has(ent.name)) continue;
        stack.push(full);
      } else if (ent.isFile()) {
        count++;
        if (count > 6000) { truncated = true; break; }
        results.push({ path: full, relPath: path.relative(root, full).split(path.sep).join('/') });
      }
    }
    if (truncated) break;
  }
  results.sort((a, b) => a.relPath.localeCompare(b.relPath, 'zh-CN', { numeric: true, sensitivity: 'base' }));
  return results;
}

class WorkspaceWatcher {
  constructor(onChange) {
    this.onChange = onChange;
    this.watcher = null;
    this.root = null;
  }

  async setRoot(root) {
    this.stop();
    this.root = root;
    if (!root) return;
    let chokidar;
    try {
      chokidar = require('chokidar');
    } catch (err) {
      console.error('[watcher] chokidar unavailable:', err.message);
      return;
    }
    try {
      this.watcher = chokidar.watch(root, {
        ignoreInitial: true,
        persistent: true,
        ignored: (p) => {
          const base = path.basename(p);
          return base === 'node_modules' || base === '.git' || base === '.DS_Store' || /[\\/]node_modules[\\/]/.test(p);
        }
      });
      const emit = (type) => (p) => this.onChange({ type, path: p, root });
      this.watcher
        .on('add', emit('add'))
        .on('change', emit('change'))
        .on('unlink', emit('unlink'))
        .on('addDir', emit('addDir'))
        .on('unlinkDir', emit('unlinkDir'))
        .on('error', (err) => console.error('[watcher]', err.message));
    } catch (err) {
      console.error('[watcher] failed:', err.message);
    }
  }

  stop() {
    if (this.watcher) {
      try { this.watcher.close(); } catch (_) { /* noop */ }
      this.watcher = null;
    }
  }
}

module.exports = {
  readDir,
  readFileText,
  writeFileText,
  exists,
  createFile,
  createDir,
  renamePath,
  deletePath,
  statPath,
  listFiles,
  copyRecursive,
  isProbablyBinary,
  toDisplayError,
  WorkspaceWatcher
};