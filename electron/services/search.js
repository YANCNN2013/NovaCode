'use strict';

const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const { isProbablyBinary } = require('./files');

const SKIP_DIRS = new Set(['node_modules', '.git', 'dist', 'build', 'out', '.next', '.nuxt', 'coverage', '.cache', '.turbo', 'vendor', 'target', '__pycache__', '.venv', 'venv']);
const MAX_FILE_BYTES = 2 * 1024 * 1024;
const MAX_FILES = 6000;
const MAX_MATCHES = 800;
const MAX_REPLACE_FILES = 300;

function globToRegExp(glob, basenameAllowed = false) {
  let g = String(glob).trim().replace(/\\/g, '/');
  if (!g) return null;
  if (g.endsWith('/')) g += '**';
  let re = '';
  let i = 0;
  while (i < g.length) {
    const c = g[i];
    if (c === '*') {
      if (g[i + 1] === '*') {
        if (g[i + 2] === '/') {
          re += '(?:.*/)?';
          i += 3;
          continue;
        }
        re += '.*';
        i += 2;
        continue;
      }
      re += '[^/]*';
      i += 1;
    } else if (c === '?') {
      re += '[^/]';
      i += 1;
    } else if (c === '{') {
      const end = g.indexOf('}', i);
      if (end > i) {
        const alts = g.slice(i + 1, end).split(',').map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
        re += `(?:${alts.join('|')})`;
        i = end + 1;
      } else {
        re += '\\{';
        i += 1;
      }
    } else {
      re += c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      i += 1;
    }
  }
  if (basenameAllowed && !g.includes('/')) re = `(?:.*/)?${re}`;
  return new RegExp(`^${re}$`, 'i');
}

function compileFilters(include, exclude) {
  const parse = (v) => String(v || '').split(',').map((s) => s.trim()).filter(Boolean);
  const inc = parse(include).map((p) => {
    if (p.startsWith('!')) return { exclude: true, re: globToRegExp(p.slice(1), true) };
    return { exclude: false, re: globToRegExp(p, true) };
  }).filter((x) => x.re);
  const exc = parse(exclude).map((p) => globToRegExp(p.replace(/^!/, ''), true)).filter(Boolean);
  for (const rule of inc) if (rule.exclude) exc.push(rule.re);
  const onlyInc = inc.filter((r) => !r.exclude).map((r) => r.re);
  return (relPath) => {
    if (exc.some((re) => re.test(relPath))) return false;
    if (onlyInc.length && !onlyInc.some((re) => re.test(relPath))) return false;
    return true;
  };
}

function buildRegex(query, opts = {}) {
  if (!query) throw new Error('搜索内容不能为空');
  if (query.length > 500) throw new Error('搜索内容过长（上限 500 个字符）');
  let src = opts.isRegex ? query : query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  if (opts.wholeWord) src = `\\b(?:${src})\\b`;
  try {
    return new RegExp(src, opts.caseSensitive ? 'gu' : 'giu');
  } catch (err) {
    throw new Error(`无效的正则表达式：${err.message}`);
  }
}

async function collectFiles(root, opts = {}) {
  const filter = compileFilters(opts.include, opts.exclude);
  const files = [];
  let visited = 0;
  let truncated = false;
  const stack = [root];
  while (stack.length) {
    const dir = stack.pop();
    let entries;
    try {
      entries = await fsp.readdir(dir, { withFileTypes: true });
    } catch (_) {
      continue;
    }
    for (const ent of entries) {
      if (ent.isSymbolicLink()) continue;
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) {
        if (SKIP_DIRS.has(ent.name) || ent.name.startsWith('.')) continue;
        stack.push(full);
      } else if (ent.isFile()) {
        visited++;
        if (visited > MAX_FILES) {
          truncated = true;
          break;
        }
        const rel = path.relative(root, full).split(path.sep).join('/');
        if (filter(rel)) files.push({ full, rel });
      }
    }
    if (truncated) break;
    if (files.length > 20000) {
      truncated = true;
      break;
    }
  }
  return { files, truncated, visited };
}

async function readSearchable(file) {
  let st;
  try {
    st = await fsp.stat(file);
  } catch (_) {
    return null;
  }
  if (!st.isFile() || st.size > MAX_FILE_BYTES) return null;
  let buf;
  try {
    buf = await fsp.readFile(file);
  } catch (_) {
    return null;
  }
  if (isProbablyBinary(buf)) return null;
  let text = buf.toString('utf8');
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  return text;
}

async function searchInWorkspace(root, query, opts = {}) {
  if (!root) return { matches: [], total: 0, files: 0, truncated: false, scanned: 0 };
  const regex = buildRegex(query, opts);
  const { files, truncated: scanTruncated } = await collectFiles(root, opts);
  const matches = [];
  let total = 0;
  let fileCount = 0;
  let truncated = scanTruncated;

  for (const { full, rel } of files) {
    if (matches.length >= MAX_MATCHES) {
      truncated = true;
      break;
    }
    const text = await readSearchable(full);
    if (text == null) continue;
    if (!text.includes('\n') && text.length === 0) continue;
    const lines = text.split(/\r?\n/);
    let fileMatched = false;
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (line.length > 20000) continue;
      regex.lastIndex = 0;
      const lineMatches = [];
      let m;
      let guard = 0;
      while ((m = regex.exec(line)) !== null) {
        if (guard++ > 500) break;
        lineMatches.push({ column: m.index + 1, endColumn: m.index + m[0].length + 1, match: m[0] });
        if (m[0].length === 0) {
          regex.lastIndex++;
        }
        if (lineMatches.length > 40) break;
      }
      if (lineMatches.length) {
        fileMatched = true;
        total += lineMatches.length;
        matches.push({
          path: full,
          relPath: rel,
          line: i + 1,
          lineText: line.length > 260 ? `${line.slice(0, 260)}…` : line,
          matches: lineMatches
        });
        if (matches.length >= MAX_MATCHES) {
          truncated = true;
          break;
        }
      }
    }
    if (fileMatched) fileCount++;
  }
  return { matches, total, files: fileCount, truncated, scanned: files.length };
}

async function replaceInWorkspace(root, query, replacement, opts = {}) {
  if (!root) return { replaced: 0, files: 0, skipped: 0 };
  const regex = buildRegex(query, opts);
  const { files } = await collectFiles(root, opts);
  let replaced = 0;
  let fileCount = 0;
  let skipped = 0;
  const repl = replacement == null ? '' : String(replacement);

  for (const { full, rel } of files) {
    if (fileCount >= MAX_REPLACE_FILES) {
      skipped++;
      continue;
    }
    const text = await readSearchable(full);
    if (text == null) continue;
    regex.lastIndex = 0;
    if (!regex.test(text)) continue;
    regex.lastIndex = 0;
    let count = 0;
    const next = text.replace(regex, (...args) => {
      count++;
      if (opts.isRegex) {
        // Support $1 / $& style captures in regex mode.
        const groups = args.slice(0, -2);
        let out = repl;
        out = out.replace(/\$(\$|&|\d{1,2})/g, (_, token) => {
          if (token === '$') return '$';
          if (token === '&') return groups[0];
          const idx = Number(token);
          return groups[idx] !== undefined ? String(groups[idx]) : '';
        });
        return out;
      }
      return repl;
    });
    if (count > 0 && next !== text) {
      try {
        await fsp.writeFile(full, next, 'utf8');
        replaced += count;
        fileCount++;
      } catch (_) {
        skipped++;
      }
    }
  }
  return { replaced, files: fileCount, skipped };
}

module.exports = { searchInWorkspace, replaceInWorkspace, globToRegExp, buildRegex };