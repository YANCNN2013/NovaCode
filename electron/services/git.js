'use strict';

const { execFile } = require('child_process');
const fsp = require('fs').promises;
const path = require('path');

let remoteAdapter = null;

function setRemoteAdapter(adapter) {
  remoteAdapter = adapter;
}

function isRemoteRoot(root) {
  return Boolean(remoteAdapter && remoteAdapter.isRemote(root));
}

function joinAbs(root, rel) {
  if (isRemoteRoot(root)) return `${String(root).replace(/\/+$/, '')}/${String(rel).replace(/^\/+/, '')}`;
  return path.join(root, rel);
}

async function readWorkingFile(root, rel) {
  if (isRemoteRoot(root)) return remoteAdapter.readText(root, rel);
  return fsp.readFile(path.join(root, rel), 'utf8');
}

async function removeWorkingPath(root, rel) {
  if (isRemoteRoot(root)) return remoteAdapter.remove(root, rel);
  return fsp.rm(path.join(root, rel), { recursive: true, force: true });
}

function cleanGitMessage(raw) {
  const text = String(raw || '').trim();
  if (!text) return 'Git 命令执行失败';
  if (/not a git repository/i.test(text)) return '当前文件夹不是 Git 仓库';
  if (/please tell me who you are/i.test(text)) return '请先在终端配置 Git 用户信息：git config --global user.name / user.email';
  if (/no upstream branch|has no upstream branch/i.test(text)) return '当前分支还没有设置上游分支，请先执行 git push -u origin <branch>';
  if (/couldn't find remote ref|no such remote|does not appear to be a git repository/i.test(text)) return '远程仓库不可用或不存在，请检查 remote 配置';
  if (/authentication failed|permission denied|could not read username/i.test(text)) return 'Git 身份验证失败，请在终端完成凭据配置后重试';
  if (/CONFLICT|Automatic merge failed/i.test(text)) return '合并产生冲突，请在“更改”中解决冲突文件后提交，或中止合并';
  if (/local changes.*would be overwritten|Please commit your changes or stash them|untracked working tree files would be overwritten/i.test(text)) return '当前有未提交的更改会被覆盖，请先提交或暂存后再切换分支 / 合并';
  if (/not fully merged/i.test(text)) return '该分支尚未完全合并，请先合并，或选择强制删除';
  if (/cannot delete branch.*checked out/i.test(text)) return '不能删除当前正在使用的分支';
  if (/already exists/i.test(text)) return '分支或文件已存在';
  if (/did not match any file\(s\) known to git|pathspec .* did not match/i.test(text)) return '路径不存在或尚未被 Git 跟踪';
  return text.split('\n').filter(Boolean).slice(0, 4).join(' ');
}

function runGit(cwd, args, { allowFail = false } = {}) {
  if (isRemoteRoot(cwd)) {
    return remoteAdapter.execGit(cwd, args).then(
      (stdout) => stdout,
      (err) => {
        if (allowFail) return null;
        throw new Error(cleanGitMessage(err && err.message));
      }
    );
  }
  return new Promise((resolve, reject) => {
    execFile(
      'git',
      ['-c', 'core.quotepath=false', ...args],
      {
        cwd,
        encoding: 'utf8',
        maxBuffer: 48 * 1024 * 1024,
        windowsHide: true,
        timeout: 120000,
        env: { ...process.env, GIT_TERMINAL_PROMPT: '0', LC_ALL: 'C', LANGUAGE: 'C' }
      },
      (err, stdout, stderr) => {
        if (err) {
          const message = cleanGitMessage(stderr || stdout || err.message);
          if (allowFail) return resolve(null);
          return reject(new Error(message));
        }
        resolve(stdout);
      }
    );
  });
}

function parseBranchHeader(header) {
  const info = { branch: '', upstream: '', ahead: 0, behind: 0, unborn: false, detached: false };
  const text = header.replace(/^##\s*/, '').trim();
  if (!text) return info;
  let main = text;
  const trackMatch = main.match(/\s+\[(.+)\]$/);
  if (trackMatch) {
    const flags = trackMatch[1];
    const ahead = flags.match(/ahead (\d+)/);
    const behind = flags.match(/behind (\d+)/);
    if (ahead) info.ahead = Number(ahead[1]);
    if (behind) info.behind = Number(behind[1]);
    main = main.slice(0, trackMatch.index).trim();
  }
  if (/^No commits yet on /i.test(main)) {
    info.unborn = true;
    info.branch = main.replace(/^No commits yet on /i, '').trim();
    return info;
  }
  if (/^Initial commit on /i.test(main)) {
    info.unborn = true;
    info.branch = main.replace(/^Initial commit on /i, '').trim();
    return info;
  }
  if (/^HEAD \(no branch\)/i.test(main)) {
    info.detached = true;
    info.branch = 'HEAD（分离）';
    return info;
  }
  const dots = main.indexOf('...');
  if (dots >= 0) {
    info.branch = main.slice(0, dots);
    info.upstream = main.slice(dots + 3);
  } else {
    info.branch = main;
  }
  return info;
}

function statusLabel(x, y) {
  if (x === '?' && y === '?') return '未跟踪';
  if (x === 'U' || y === 'U' || (x === 'A' && y === 'A') || (x === 'D' && y === 'D')) return '冲突';
  if (x === 'R' || y === 'R') return '重命名';
  if (x === 'C' || y === 'C') return '复制';
  if (x === 'A') return '新增';
  if (x === 'D' || y === 'D') return '删除';
  if (x === 'M' || y === 'M') return '修改';
  return '变更';
}

function statusLabelFromCode(code) {
  const c = String(code || '').trim();
  if (c.startsWith('A')) return '新增';
  if (c.startsWith('D')) return '删除';
  if (c.startsWith('R')) return '重命名';
  if (c.startsWith('C')) return '复制';
  if (c.startsWith('M')) return '修改';
  if (c.startsWith('T')) return '类型变更';
  return '变更';
}

async function isGitRepo(root) {
  if (!root) return false;
  const out = await runGit(root, ['rev-parse', '--is-inside-work-tree'], { allowFail: true });
  return String(out || '').trim() === 'true';
}

async function getStatus(root) {
  if (!root) return { isRepo: false };
  const repo = await isGitRepo(root);
  if (!repo) return { isRepo: false };
  const raw = await runGit(root, ['status', '--porcelain=v1', '-z', '--branch', '--untracked-files=all'], { allowFail: true });
  if (raw == null) return { isRepo: true, error: '无法读取 Git 状态' };
  const tokens = raw.split('\0');
  const files = [];
  let header = null;
  let i = 0;
  while (i < tokens.length) {
    const token = tokens[i++];
    if (!token) continue;
    if (token.startsWith('## ')) {
      header = token;
      continue;
    }
    const x = token[0] || ' ';
    const y = token[1] || ' ';
    const filePath = token.slice(3);
    let oldPath = null;
    if (x === 'R' || x === 'C' || y === 'R' || y === 'C') {
      oldPath = tokens[i++] || null;
    }
    const untracked = x === '?' && y === '?';
    const conflict = !untracked && (x === 'U' || y === 'U' || (x === 'A' && y === 'A') || (x === 'D' && y === 'D'));
    files.push({
      path: filePath,
      absPath: joinAbs(root, filePath),
      oldPath,
      x,
      y,
      status: `${x}${y}`,
      label: statusLabel(x, y),
      staged: !untracked && x !== ' ' && x !== '?' && !(x === ' ' && y !== ' '),
      unstaged: untracked ? false : y !== ' ',
      untracked,
      conflict
    });
  }
  const info = parseBranchHeader(header || '');
  const hasCommits = (await runGit(root, ['rev-parse', '--verify', 'HEAD'], { allowFail: true })) != null;
  const merging = (await runGit(root, ['rev-parse', '-q', '--verify', 'MERGE_HEAD'], { allowFail: true })) != null;
  return {
    isRepo: true,
    ...info,
    hasCommits,
    merging,
    files,
    staged: files.filter((f) => f.staged),
    changed: files.filter((f) => f.unstaged || f.untracked),
    conflicts: files.filter((f) => f.conflict),
    clean: files.length === 0
  };
}

async function stage(root, paths) {
  const list = (Array.isArray(paths) ? paths : [paths]).filter(Boolean);
  if (!list.length) return false;
  await runGit(root, ['add', '-A', '--', ...list]);
  return true;
}

async function unstage(root, paths) {
  const list = (Array.isArray(paths) ? paths : [paths]).filter(Boolean);
  if (!list.length) return false;
  const hasHead = (await runGit(root, ['rev-parse', '--verify', 'HEAD'], { allowFail: true })) != null;
  if (hasHead) {
    await runGit(root, ['reset', '-q', 'HEAD', '--', ...list]);
  } else {
    await runGit(root, ['rm', '--cached', '-q', '-r', '--ignore-unmatch', '--', ...list], { allowFail: true });
  }
  return true;
}

async function commit(root, message) {
  const msg = String(message || '').trim();
  if (!msg) throw new Error('请输入提交说明');
  const out = await runGit(root, ['commit', '-m', msg]);
  return out.trim();
}

async function getLog(root, limit = 30) {
  const out = await runGit(
    root,
    ['log', '-n', String(limit), '--date=iso-strict', '--pretty=format:%H%x1f%h%x1f%an%x1f%aI%x1f%s%x1f%D%x1e'],
    { allowFail: true }
  );
  if (!out) return [];
  return out.split('\x1e').map((rec) => rec.replace(/^\n/, '')).filter(Boolean).map((rec) => {
    const [hash, shortHash, author, date, subject, refs] = rec.split('\x1f');
    return { hash, shortHash, author, date, subject, refs: refs || '' };
  });
}

async function getCommit(root, hash) {
  const spec = String(hash || '').trim();
  if (!spec) throw new Error('未指定提交');
  const raw = await runGit(root, ['show', '-s', '--date=iso-strict', '--pretty=format:%H%x1f%h%x1f%an%x1f%ae%x1f%aI%x1f%s%x1f%b%x1f%P%x1f%D', spec]);
  const [full, shortHash, author, email, date, subject, body, parents, refs] = raw.split('\x1f');
  const parentList = String(parents || '').split(/\s+/).filter(Boolean);
  // Merge commits have no diff in plain diff-tree output; compare against the first parent instead.
  const filesRaw = parentList.length > 1
    ? await runGit(root, ['diff', '--name-status', '-M', parentList[0], full.trim()], { allowFail: true })
    : await runGit(root, ['diff-tree', '--no-commit-id', '--name-status', '-r', '-M', '--root', full.trim()], { allowFail: true });
  const files = [];
  for (const line of String(filesRaw || '').split('\n')) {
    if (!line.trim()) continue;
    const parts = line.split('\t');
    const code = parts[0] || '';
    let filePath = parts[1] || '';
    let oldPath = null;
    if ((code.startsWith('R') || code.startsWith('C')) && parts.length >= 3) {
      oldPath = parts[1];
      filePath = parts[2];
    }
    files.push({ status: code, path: filePath, oldPath, label: statusLabelFromCode(code) });
  }
  return {
    hash: (full || spec).trim(),
    shortHash: shortHash || (full || spec).trim().slice(0, 7),
    author: author || '',
    email: email || '',
    date: date || '',
    subject: subject || '',
    body: body || '',
    parents: parentList,
    refs: refs || '',
    files
  };
}

async function getCommitFileDiff(root, hash, relPath, oldPath) {
  const spec = String(hash || '').trim();
  if (!spec) throw new Error('未指定提交');
  const clean = (s) => (s && s.charCodeAt(0) === 0xfeff ? s.slice(1) : s || '');
  const modified = (await runGit(root, ['show', `${spec}:${relPath}`], { allowFail: true })) ?? '';
  let original = null;
  const parent = `${spec}^`;
  original = await runGit(root, ['show', `${parent}:${oldPath || relPath}`], { allowFail: true });
  if (original == null && oldPath && oldPath !== relPath) {
    original = await runGit(root, ['show', `${parent}:${relPath}`], { allowFail: true });
  }
  if (original == null) original = '';
  return { original: clean(original), modified: clean(modified) };
}

async function branches(root) {
  const out = await runGit(root, ['branch', '--all', '--format=%(HEAD)%09%(refname:short)%09%(refname)%09%(upstream:short)'], { allowFail: true });
  const list = [];
  if (out) {
    for (const line of out.split('\n')) {
      if (!line.trim()) continue;
      const [head, name, ref, upstream] = line.split('\t');
      if (/\/HEAD$/.test(ref || '')) continue;
      const isRemote = (ref || '').startsWith('refs/remotes/');
      list.push({ name, isCurrent: head === '*', isRemote, remote: isRemote ? name.split('/')[0] : null, upstream: upstream || '' });
    }
  }
  return list;
}

async function checkout(root, name) {
  if (!name) throw new Error('未指定分支');
  const all = await branches(root);
  const local = all.find((b) => !b.isRemote && b.name === name);
  if (local) {
    await runGit(root, ['checkout', name]);
    return name;
  }
  const remote = all.find((b) => b.isRemote && b.name === name);
  if (remote) {
    const slash = remote.name.indexOf('/');
    const short = remote.name.slice(slash + 1);
    const localExists = all.some((b) => !b.isRemote && b.name === short);
    if (localExists) {
      await runGit(root, ['checkout', short]);
      return short;
    }
    await runGit(root, ['checkout', '-b', short, '--track', remote.name]);
    return short;
  }
  await runGit(root, ['checkout', name]);
  return name;
}

function validateBranchName(name) {
  const branch = String(name || '').trim();
  if (!branch) throw new Error('分支名称不能为空');
  if (/[\s~^:?*\[\\]/.test(branch) || branch.startsWith('-') || branch.startsWith('/') || branch.endsWith('/') || branch.includes('..') || branch.endsWith('.lock')) {
    throw new Error('分支名称包含无效字符');
  }
  return branch;
}

async function createBranch(root, name, startPoint) {
  const branch = validateBranchName(name);
  const args = ['checkout', '-b', branch];
  if (startPoint) args.push(String(startPoint));
  await runGit(root, args);
  return branch;
}

async function deleteBranch(root, name, force = false) {
  const branch = String(name || '').trim();
  if (!branch) throw new Error('未指定分支');
  await runGit(root, ['branch', force ? '-D' : '-d', branch]);
  return branch;
}

async function merge(root, name) {
  const branch = String(name || '').trim();
  if (!branch) throw new Error('未指定要合并的分支');
  try {
    const out = await runGit(root, ['merge', '--no-edit', branch]);
    return out.trim() || `已合并分支 ${branch}`;
  } catch (err) {
    if (/冲突|CONFLICT/i.test(err.message || '')) {
      throw new Error(`合并 ${branch} 时产生冲突，请在“更改”中解决冲突文件后提交，或中止合并`);
    }
    throw err;
  }
}

async function abortMerge(root) {
  await runGit(root, ['merge', '--abort']);
  return true;
}

async function initRepo(root) {
  const out = await runGit(root, ['init', '-b', 'main'], { allowFail: true });
  if (out == null) await runGit(root, ['init']);
  return true;
}

async function discard(root, relPaths) {
  const list = Array.isArray(relPaths) ? relPaths : [relPaths];
  for (const rel of list.filter(Boolean)) {
    const status = await getStatus(root);
    const entry = status.files && status.files.find((f) => f.path === rel);
    if (!entry) continue;
    if (entry.untracked) {
      await removeWorkingPath(root, rel);
    } else {
      await runGit(root, ['checkout', '--', rel], { allowFail: true });
    }
  }
  return true;
}

async function gitShow(root, spec) {
  return await runGit(root, ['show', spec], { allowFail: true });
}

async function getDiff(root, relPath, staged = false) {
  const status = await getStatus(root);
  const entry = status.files ? status.files.find((f) => f.path === relPath) : null;
  let original = '';
  let modified = '';
  let untracked = false;
  const stripBom = (s) => (s && s.charCodeAt(0) === 0xfeff ? s.slice(1) : s || '');

  if (entry && entry.untracked) {
    untracked = true;
    original = '';
    try { modified = await readWorkingFile(root, relPath); } catch (_) { modified = ''; }
  } else if (staged) {
    original = (await gitShow(root, `HEAD:${relPath}`)) ?? '';
    const indexContent = await gitShow(root, `:${relPath}`);
    modified = indexContent ?? (await readWorkingFile(root, relPath).catch(() => ''));
  } else {
    const indexContent = await gitShow(root, `:${relPath}`);
    original = indexContent ?? (await gitShow(root, `HEAD:${relPath}`)) ?? '';
    try {
      modified = await readWorkingFile(root, relPath);
    } catch (_) {
      modified = '';
    }
  }
  return { original: stripBom(original), modified: stripBom(modified), untracked };
}

async function sync(root, action) {
  if (action === 'fetch') return (await runGit(root, ['fetch', '--all', '--prune'])).trim() || '获取完成';
  if (action === 'pull') return (await runGit(root, ['pull', '--ff-only'])).trim() || '拉取完成';
  if (action === 'push') return (await runGit(root, ['push'])).trim() || '推送完成';
  if (action === 'sync') {
    const pulled = await runGit(root, ['pull', '--ff-only']).catch((e) => e.message);
    const pushed = await runGit(root, ['push']).catch((e) => e.message);
    return `${pulled}\n${pushed}`.trim();
  }
  throw new Error('未知的同步操作');
}

module.exports = {
  setRemoteAdapter,
  isGitRepo,
  getStatus,
  stage,
  unstage,
  commit,
  getLog,
  getCommit,
  getCommitFileDiff,
  branches,
  checkout,
  createBranch,
  deleteBranch,
  merge,
  abortMerge,
  initRepo,
  discard,
  getDiff,
  sync,
  cleanGitMessage
};