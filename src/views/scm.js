import { icon, fileIconHtml } from '../core/icons.js';
import { escapeHtml, basename, dirname, debounce, timeAgo, fmtDateTime } from '../core/utils.js';
import { t } from '../core/i18n.js';

export function createScm(ctx) {
  const api = window.nova;
  const sidebar = document.getElementById('sidebar');
  const rootEl = document.createElement('div');
  rootEl.className = 'sidebar-view';
  rootEl.dataset.view = 'scm';
  rootEl.innerHTML = `
    <div class="view-header">
      <span class="view-title" data-i18n="view.scm">源代码管理</span>
      <div class="view-actions">
        <button class="icon-btn sm" data-scm-act="refresh" title="刷新 Git 状态">${icon('RefreshCw', 14)}</button>
        <button class="icon-btn sm" data-scm-act="more" title="更多 Git 操作">${icon('Ellipsis', 15)}</button>
      </div>
    </div>
    <div class="view-body">
      <div class="view-scroll" data-role="content"></div>
    </div>`;
  sidebar.appendChild(rootEl);
  const contentEl = rootEl.querySelector('[data-role="content"]');

  let status = null;
  let log = [];
  let branches = [];
  let loading = false;
  let seq = 0;
  let commitMsg = '';
  let txFocused = false;
  let txSelection = null;
  let busy = false;
  const badgeMap = new Map();
  const collapsed = { staged: false, changes: false, history: false };
  let selectedCommit = null;
  let commitDetail = null;
  let commitLoading = false;
  let commitSeq = 0;

  function normRel(p) {
    return String(p || '').replace(/\\/g, '/');
  }

  function buildBadgeMap(st) {
    badgeMap.clear();
    if (!st || !st.isRepo) return;
    for (const f of st.files || []) {
      let code = f.untracked ? '??' : (f.y !== ' ' ? f.y : f.x);
      if (code === '?') code = '??';
      badgeMap.set(normRel(f.absPath), code);
    }
  }

  function getFileBadge(absPath) {
    return badgeMap.get(normRel(absPath)) || '';
  }

  function appendGitOutput(text, type = 'meta') {
    ctx.panel?.appendOutput?.('git', text, type);
  }

  function render() {
    const ws = ctx.state.workspace;
    if (!ws) {
      contentEl.innerHTML = `<div class="empty-state" style="padding-top:34px">${icon('GitBranch', 28, 'empty-icon')}<strong>源代码管理</strong><span>打开一个项目文件夹后，可在此查看更改、<br/>暂存文件、提交并管理 Git 分支。</span><div class="empty-actions"><button class="btn btn-primary btn-sm" data-scm-act="open-folder">${icon('FolderOpen', 14)} 打开文件夹</button></div></div>`;
      return;
    }
    if (!status) {
      contentEl.innerHTML = `<div class="empty-state" style="padding-top:36px"><span class="spin">${icon('RefreshCw', 20)}</span><span>正在读取 Git 状态…</span></div>`;
      return;
    }
    if (!status.isRepo) {
      contentEl.innerHTML = `<div class="empty-state" style="padding-top:34px">${icon('GitBranch', 28, 'empty-icon')}<strong>尚未初始化 Git 仓库</strong><span>初始化后即可暂存更改、提交代码、查看提交历史，<br/>并在分支之间切换。</span><div class="empty-actions"><button class="btn btn-primary btn-sm" data-scm-act="init">${icon('GitCommitHorizontal', 14)} 初始化 Git 仓库</button></div>${status.error ? `<span class="faint" style="font-size:11px">${escapeHtml(status.error)}</span>` : ''}</div>`;
      return;
    }

    const staged = status.staged || [];
    const changed = status.changed || [];
    const repoClean = staged.length === 0 && changed.length === 0;
    const ab = [];
    if (status.ahead) ab.push(`↑${status.ahead}`);
    if (status.behind) ab.push(`↓${status.behind}`);
    if (status.unborn) ab.push('尚无提交');

    const renderChange = (f, isStaged) => {
      const rel = normRel(f.path);
      const letter = f.untracked ? 'U' : (isStaged ? f.x : f.y);
      const cls = ['M', 'A', 'D', 'R', 'C', 'U'].includes(letter) ? letter : 'M';
      const dir = dirname(rel);
      const conflictCls = f.conflict ? ' conflict' : '';
      return `<div class="change-row${conflictCls}" data-scm-open="${escapeHtml(f.path)}" data-staged="${isStaged ? '1' : '0'}" data-untracked="${f.untracked ? '1' : '0'}" data-conflict="${f.conflict ? '1' : '0'}" title="${escapeHtml(f.path)} · ${escapeHtml(f.conflict ? '存在合并冲突：编辑后暂存以标记为已解决' : f.label)}">
        <span class="change-status ${f.conflict ? 'C' : cls}">${f.conflict ? '!' : (f.untracked ? 'U' : escapeHtml(cls))}</span>
        <span class="change-name">${escapeHtml(basename(rel))}</span>
        <span class="change-dir">${escapeHtml(dir === '.' ? '' : dir)}${f.conflict ? ' · 冲突' : ''}</span>
        <span class="change-actions">
          ${isStaged
            ? `<button class="icon-btn xs" data-change-act="unstage" title="取消暂存">${icon('Minus', 13)}</button>`
            : `<button class="icon-btn xs" data-change-act="stage" title="暂存更改">${icon('Plus', 13)}</button>${f.untracked ? '' : `<button class="icon-btn xs danger" data-change-act="discard" title="放弃更改">${icon('Undo2', 13)}</button>`}`}
        </span>
      </div>`;
    };

    const section = (id, title, count, rowsHtml, headActions = '') => `
      <div class="scm-section">
        <div class="section-head ${collapsed[id] ? 'collapsed' : ''}" data-scm-group="${id}">
          <span class="chev">${icon('ChevronDown', 13)}</span>
          <span class="sh-title">${title}</span>
          <span class="sh-meta">${count}</span>
          <span class="sh-actions">${headActions}</span>
        </div>
        <div class="${collapsed[id] ? 'hidden' : ''}">${rowsHtml}</div>
      </div>`;

    const conflictCount = (status.conflicts || []).length;
    const commitBlock = selectedCommit ? (() => {
      if (commitLoading || !commitDetail) {
        return `<div class="commit-detail"><div class="commit-detail-head"><span class="spin">${icon('RefreshCw', 14)}</span><strong>提交 ${escapeHtml(String(selectedCommit).slice(0, 8))}</strong><button class="icon-btn xs" data-scm-act="close-commit" title="关闭提交详情">${icon('X', 12)}</button></div><div class="commit-detail-loading">正在读取提交详情…</div></div>`;
      }
      const c = commitDetail;
      const files = Array.isArray(c.files) ? c.files : [];
      const parentList = Array.isArray(c.parents) ? c.parents : String(c.parents || '').split(/\s+/).filter(Boolean);
      return `<div class="commit-detail">
        <div class="commit-detail-head">
          <span class="commit-detail-ico">${icon('GitCommitHorizontal', 14)}</span>
          <strong title="${escapeHtml(c.subject || '')}">${escapeHtml(c.subject || '(无提交说明)')}</strong>
          <button class="icon-btn xs" data-scm-act="close-commit" title="关闭提交详情">${icon('X', 12)}</button>
        </div>
        <div class="commit-detail-meta">
          <span class="history-hash">${escapeHtml(c.shortHash || String(c.hash || '').slice(0, 7))}</span>
          <button class="icon-btn xs" data-copy-hash="${escapeHtml(c.hash || selectedCommit)}" title="复制完整哈希">${icon('Copy', 11)}</button>
          <span>${escapeHtml(c.author || '')}${c.email ? ` &lt;${escapeHtml(c.email)}&gt;` : ''}</span>
        </div>
        <div class="commit-detail-date">${icon('Clock', 11)} ${escapeHtml(fmtDateTime(c.date))}${parentList.length ? ` · 父提交 ${escapeHtml(parentList.map((x) => String(x).slice(0, 7)).join(', '))}` : ' · 根提交'}</div>
        ${c.refs ? `<div class="commit-detail-refs">${String(c.refs).split(',').map((r) => `<span class="git-ref">${escapeHtml(r.trim())}</span>`).join('')}</div>` : ''}
        ${c.body ? `<div class="commit-detail-body selectable">${escapeHtml(c.body)}</div>` : ''}
        <div class="commit-detail-files-head">${icon('FileCode2', 12)} 变更文件 <span>${files.length}</span></div>
        <div class="commit-file-list">
          ${files.length ? files.map((f) => `<button class="commit-file-row" data-commit-file="${escapeHtml(f.path)}" data-old-path="${escapeHtml(f.oldPath || '')}" data-status="${escapeHtml(String(f.status || 'M')[0])}" data-label="${escapeHtml(f.label || '')}" title="${escapeHtml(f.label || '')} · 点击查看此提交中的文件对比">
            <span class="change-status ${['M', 'A', 'D', 'R', 'C'].includes(String(f.status || 'M')[0]) ? String(f.status || 'M')[0] : 'M'}">${escapeHtml(String(f.status || 'M')[0])}</span>
            <span class="commit-file-path">${escapeHtml(f.path)}</span>
            <span class="commit-file-label">${escapeHtml(f.label || '')}</span>
          </button>`).join('') : `<div class="commit-detail-loading">此提交没有文件变更（可能是合并提交或空提交）</div>`}
        </div>
      </div>`;
    })() : '';

    let html = `
      <div class="scm-wrap">
        <div class="scm-top">
          <div class="branch-row">
            <button class="branch-btn" data-scm-act="branches" title="切换分支">
              ${icon('GitBranch', 14)}
              <span class="branch-name">${escapeHtml(status.branch || 'HEAD')}</span>
              ${ab.length ? `<span class="ahead-behind">${escapeHtml(ab.join(' '))}</span>` : ''}
              ${icon('ChevronDown', 13)}
            </button>
            <button class="icon-btn sm" data-scm-act="pull" title="拉取（Pull）">${icon('ArrowDown', 15)}</button>
            <button class="icon-btn sm" data-scm-act="push" title="推送（Push）">${icon('ArrowUp', 15)}</button>
          </div>
          <div class="commit-box">
            <textarea class="commit-textarea selectable" data-role="commit-msg" placeholder="提交说明（Ctrl+Enter 提交）" spellcheck="false">${escapeHtml(commitMsg)}</textarea>
            <button class="btn btn-primary btn-sm commit-btn" data-scm-act="commit" ${(!commitMsg.trim() || !staged.length || busy) ? 'disabled' : ''}>${icon('GitCommitHorizontal', 14)} ${busy ? '正在提交…' : `提交${staged.length ? ` (${staged.length})` : ''}`}</button>
            <div class="scm-hint">
              <span>${repoClean ? '工作区干净' : `已暂存 ${staged.length} · 更改 ${changed.length}`}</span>
              <button class="btn btn-ghost btn-xs" data-scm-act="stage-all" ${changed.length ? '' : 'disabled'}>全部暂存</button>
            </div>
          </div>
        </div>
        ${status.merging ? `<div class="merge-banner">
          ${icon('GitMerge', 15)}
          <div class="merge-banner-text">
            <strong>${t('git.merging')}</strong>
            <span>${conflictCount ? `有 ${conflictCount} 个冲突文件，编辑后暂存以解决冲突，然后提交完成合并。` : '没有未解决的冲突，可以直接提交完成合并。'}</span>
          </div>
          <button class="btn btn-danger btn-xs" data-scm-act="abort-merge">${t('git.abortMerge')}</button>
        </div>` : ''}
        <div class="scm-group-list">
        ${commitBlock}`;

    if (staged.length) {
      html += section('staged', status.merging ? '已暂存的更改（含冲突解决）' : '暂存的更改', staged.length,
        staged.map((f) => renderChange(f, true)).join(''),
        `<button class="icon-btn xs" data-scm-act="unstage-all" title="全部取消暂存">${icon('Minus', 13)}</button>`);
    }
    if (changed.length) {
      html += section('changes', '更改', changed.length,
        changed.map((f) => renderChange(f, false)).join(''),
        `<button class="icon-btn xs" data-scm-act="stage-all" title="全部暂存">${icon('Plus', 13)}</button>`);
    }
    if (repoClean) {
      html += `<div class="empty-state" style="padding:18px 12px 6px">${icon('CircleCheck', 22, 'empty-icon')}<span>没有未提交的更改<br/>修改文件后，更改会显示在这里</span></div>`;
    }
    if (log.length) {
      const historyRows = log.map((c) => {
        const refs = (c.refs || '').split(',').map((s) => s.trim()).filter((s) => s && !s.startsWith('HEAD ->') || s.startsWith('HEAD ->'));
        const refLabels = (c.refs || '').split(',').map((s) => s.trim().replace(/^HEAD ->\s*/, '')).filter(Boolean).slice(0, 2);
        void refs;
        return `<div class="history-item ${selectedCommit === c.hash ? 'active' : ''}" data-hash="${escapeHtml(c.hash)}" title="${escapeHtml(fmtDateTime(c.date))} · ${escapeHtml(c.author)}\n点击查看提交详情、变更文件并打开文件对比">
          <span class="history-dot"></span>
          <div class="history-main">
            <div class="history-subject">${escapeHtml(c.subject)}</div>
            <div class="history-meta">
              <span class="history-hash">${escapeHtml(c.shortHash)}</span>
              ${refLabels.map((r) => `<span class="git-ref">${escapeHtml(r)}</span>`).join('')}
              <span>${escapeHtml(c.author)}</span>
              <span>·</span>
              <span>${escapeHtml(timeAgo(c.date))}</span>
            </div>
          </div>
          <span class="history-chevron">${icon('ChevronRight', 12)}</span>
        </div>`;
      }).join('');
      html += section('history', '提交历史', log.length, historyRows, `<span class="sh-hint">点击查看详情与对比</span>`);
    }
    html += `</div></div>`;
    contentEl.innerHTML = html;

    const tx = contentEl.querySelector('[data-role="commit-msg"]');
    if (tx) {
      if (txFocused) {
        tx.focus();
        if (txSelection) { try { tx.setSelectionRange(txSelection[0], txSelection[1]); } catch (_) { /* noop */ } }
      }
    }
  }

  async function refresh(full = true) {
    const ws = ctx.state.workspace;
    if (!ws) { status = null; log = []; branches = []; buildBadgeMap(null); render(); return; }
    const my = ++seq;
    if (!status || statusRoot !== ws.path) { status = null; log = []; branches = []; statusRoot = ws.path; render(); }
    try {
      const st = await api.git.status(ws.path);
      if (my !== seq) return;
      let lg = log;
      let br = branches;
      if (st.isRepo && (full || !logFetchedFor || logFetchedFor !== ws.path)) {
        [lg, br] = await Promise.all([
          api.git.log(ws.path, 24).catch(() => []),
          api.git.branches(ws.path).catch(() => [])
        ]);
        logFetchedFor = ws.path;
      }
      if (my !== seq) return;
      status = st;
      log = lg || [];
      branches = br || [];
      buildBadgeMap(status);
      loading = false;
      render();
      ctx.bus.emit('scm:status', status);
    } catch (err) {
      if (my !== seq) return;
      loading = false;
      status = { isRepo: false, error: err.message || '读取 Git 状态失败' };
      log = []; branches = []; buildBadgeMap(status);
      render();
      ctx.bus.emit('scm:status', status);
    }
  }
  let statusRoot = null;
  let logFetchedFor = null;

  const scheduleRefresh = debounce(() => { if (!busy) refresh(false); }, 480);

  function onWorkspaceChanged() {
    status = null; log = []; branches = []; logFetchedFor = null; commitMsg = ''; txFocused = false;
    selectedCommit = null; commitDetail = null; commitLoading = false; commitSeq++;
    buildBadgeMap(null);
    render();
    if (ctx.state.workspace) refresh(true);
  }

  async function withGitOp(label, fn) {
    try {
      const result = await fn();
      return result;
    } catch (err) {
      const msg = err.message || `${label}失败`;
      ctx.overlays.toast(msg, 'error');
      appendGitOutput(`[${label}] ${msg}\n`, 'stderr');
      return null;
    }
  }

  async function stage(paths) {
    const ws = ctx.state.workspace;
    if (!ws) return;
    const list = Array.isArray(paths) ? paths : [paths];
    const ok = await withGitOp('暂存', async () => { await api.git.stage(ws.path, list); appendGitOutput(`git add ${list.map((p) => `"${p}"`).join(' ')}\n`, 'step'); return true; });
    if (ok) await refresh(false);
  }

  async function unstage(paths) {
    const ws = ctx.state.workspace;
    if (!ws) return;
    const list = Array.isArray(paths) ? paths : [paths];
    const ok = await withGitOp('取消暂存', async () => { await api.git.unstage(ws.path, list); appendGitOutput(`git reset HEAD -- ${list.map((p) => `"${p}"`).join(' ')}\n`, 'step'); return true; });
    if (ok) await refresh(false);
  }

  async function discard(paths) {
    const ws = ctx.state.workspace;
    if (!ws) return;
    const list = Array.isArray(paths) ? paths : [paths];
    const ok = await ctx.overlays.confirm({
      title: '放弃更改',
      message: `确定要放弃 ${list.length} 个文件中的更改吗？`,
      detail: list.slice(0, 5).join('\n') + (list.length > 5 ? `\n…以及另外 ${list.length - 5} 个文件` : ''),
      confirmLabel: '放弃更改',
      danger: true
    });
    if (!ok) return;
    const done = await withGitOp('放弃更改', async () => { await api.git.discard(ws.path, list); appendGitOutput(`git discard ${list.join(', ')}\n`, 'step'); return true; });
    if (done) {
      await ctx.editor.reloadCleanFiles?.();
      await refresh(true);
      ctx.overlays.toast('已放弃所选更改', 'success', { timeout: 1800 });
    }
  }

  async function commit() {
    const ws = ctx.state.workspace;
    if (!ws || busy) return;
    const msg = commitMsg.trim();
    if (!msg) { ctx.overlays.toast('请输入提交说明', 'warning', { timeout: 1800, record: false }); contentEl.querySelector('[data-role="commit-msg"]')?.focus(); return; }
    if (!status?.staged?.length) { ctx.overlays.toast('请先暂存要提交的更改', 'warning', { timeout: 1800, record: false }); return; }
    busy = true;
    render();
    try {
      const out = await api.git.commit(ws.path, msg);
      appendGitOutput(`git commit -m "${msg}"\n${out}\n`, 'ok');
      commitMsg = '';
      txFocused = false;
      ctx.overlays.toast('提交成功', 'success', { timeout: 2200 });
      busy = false;
      await refresh(true);
    } catch (err) {
      busy = false;
      ctx.overlays.toast(err.message || '提交失败', 'error');
      appendGitOutput(`[提交] ${err.message || ''}\n`, 'stderr');
      render();
    }
  }

  async function initRepo() {
    const ws = ctx.state.workspace;
    if (!ws) return;
    const ok = await ctx.overlays.confirm({
      title: '初始化 Git 仓库',
      message: `将在 “${ws.name}” 中初始化一个新的 Git 仓库。`,
      detail: '会在项目根目录创建 .git 目录，默认分支为 main。',
      confirmLabel: '初始化'
    });
    if (!ok) return;
    const done = await withGitOp('初始化仓库', async () => { await api.git.init(ws.path); appendGitOutput(`git init -b main (${ws.path})\n`, 'step'); return true; });
    if (done) {
      logFetchedFor = null;
      ctx.overlays.toast('Git 仓库已初始化', 'success');
      await refresh(true);
    }
  }

  async function pickBranch() {
    const ws = ctx.state.workspace;
    if (!ws) return;
    branches = await api.git.branches(ws.path).catch(() => branches);
    const items = [];
    for (const b of branches.filter((x) => !x.isRemote)) {
      items.push({
        label: b.name, current: b.isCurrent, icon: b.isCurrent ? 'Check' : 'GitBranch',
        description: '本地分支', value: { name: b.name, current: b.isCurrent }
      });
    }
    for (const b of branches.filter((x) => x.isRemote)) {
      items.push({ label: b.name, icon: 'Globe', description: '远程分支', value: { name: b.name, current: false } });
    }
    if (!items.length) {
      items.push({ label: '+ 新建并切换到分支…', icon: 'Plus', value: { create: true } });
    } else {
      items.push({ label: '+ 新建并切换到分支…', icon: 'Plus', description: 'git checkout -b', value: { create: true } });
    }
    items.push({ label: '合并其他分支到当前分支…', icon: 'GitMerge', description: 'git merge', value: { action: 'merge' } });
    items.push({ label: '删除本地分支…', icon: 'Trash2', description: 'git branch -d', value: { action: 'delete' } });
    if (status?.merging) items.push({ label: '中止当前合并…', icon: 'CircleX', description: 'git merge --abort', value: { action: 'abort' } });
    const picked = await ctx.palette.quickPick({ title: '分支管理', placeholder: '切换分支，或合并 / 删除 / 中止合并', items });
    if (!picked) return;
    if (picked.action === 'merge') { await mergeBranch(); return; }
    if (picked.action === 'delete') { await deleteBranchFlow(); return; }
    if (picked.action === 'abort') { await abortMergeFlow(); return; }
    if (picked.create) {
      const name = await ctx.overlays.prompt({ title: '新建分支', message: '输入新分支名称（将基于当前 HEAD 创建并切换）', placeholder: '例如 feature/new-ui', confirmLabel: '创建并切换' });
      if (!name) return;
      const ok = await withGitOp('新建分支', async () => { const b = await api.git.createBranch(ws.path, name); appendGitOutput(`git checkout -b ${b}\n`, 'step'); return b; });
      if (ok) {
        ctx.overlays.toast(`已创建并切换到分支 ${ok}`, 'success');
        await ctx.editor.reloadCleanFiles?.();
        await refresh(true);
      }
      return;
    }
    if (picked.current) return;
    const ok = await withGitOp('切换分支', async () => { const b = await api.git.checkout(ws.path, picked.name); appendGitOutput(`git checkout ${b}\n`, 'step'); return b; });
    if (ok) {
      ctx.overlays.toast(`已切换到分支 ${ok}`, 'success');
      await ctx.editor.reloadCleanFiles?.();
      await refresh(true);
    }
  }

  async function sync(action) {
    const ws = ctx.state.workspace;
    if (!ws) return;
    const labels = { pull: '拉取', push: '推送', fetch: '获取', sync: '同步' };
    const ok = await withGitOp(labels[action] || action, async () => {
      appendGitOutput(`git ${action}\n`, 'step');
      const out = await api.git.sync(ws.path, action);
      appendGitOutput(`${out || '完成'}\n`, 'ok');
      return out;
    });
    if (ok != null) {
      ctx.overlays.toast(`${labels[action] || '同步'}完成`, 'success', { timeout: 2200 });
      await ctx.editor.reloadCleanFiles?.();
      await refresh(true);
    }
  }

  async function newBranch() {
    const ws = ctx.state.workspace;
    if (!ws) return;
    const name = await ctx.overlays.prompt({ title: '新建分支', message: '输入新分支名称（将基于当前 HEAD 创建并切换）', placeholder: '例如 feature/new-ui', confirmLabel: '创建并切换' });
    if (!name) return;
    const ok = await withGitOp('新建分支', async () => { const b = await api.git.createBranch(ws.path, name); appendGitOutput(`git checkout -b ${b}\n`, 'step'); return b; });
    if (ok) {
      ctx.overlays.toast(`已创建并切换到分支 ${ok}`, 'success');
      await refresh(true);
    }
  }

  async function showCommit(hash) {
    const ws = ctx.state.workspace;
    if (!ws) return;
    if (selectedCommit === hash && commitDetail) {
      selectedCommit = null; commitDetail = null; render();
      return;
    }
    selectedCommit = hash;
    commitDetail = null;
    commitLoading = true;
    const my = ++commitSeq;
    collapsed.history = false;
    render();
    try {
      const detail = await api.git.commitDetail(ws.path, hash);
      if (my !== commitSeq) return;
      commitDetail = detail || {};
    } catch (err) {
      if (my !== commitSeq) return;
      selectedCommit = null;
      ctx.overlays.toast(err.message || '读取提交详情失败', 'error');
    }
    commitLoading = false;
    render();
  }

  async function mergeBranch() {
    const ws = ctx.state.workspace;
    if (!ws || busy) return;
    branches = await api.git.branches(ws.path).catch(() => branches);
    const locals = branches.filter((b) => !b.isRemote && !b.isCurrent);
    if (!locals.length) {
      ctx.overlays.toast('没有其他本地分支可以合并', 'info', { timeout: 2000, record: false });
      return;
    }
    const picked = await ctx.palette.quickPick({
      title: `合并分支到 ${status?.branch || '当前分支'}`,
      placeholder: '选择要合并进来的本地分支（git merge）',
      items: locals.map((b) => ({ label: b.name, icon: 'GitBranch', description: b.upstream ? `跟踪 ${b.upstream}` : '本地分支', value: b.name }))
    });
    const name = typeof picked === 'string' ? picked : picked?.name;
    if (!name) return;
    busy = true;
    try {
      appendGitOutput(`git merge ${name}\n`, 'step');
      const out = await api.git.merge(ws.path, name);
      appendGitOutput(`${out || '合并完成'}\n`, 'ok');
      ctx.overlays.toast(`已合并分支 ${name} 到 ${status?.branch || '当前分支'}`, 'success', { timeout: 2400 });
      logFetchedFor = null;
    } catch (err) {
      appendGitOutput(`[合并] ${err.message || ''}\n`, 'stderr');
      if (/冲突|conflict/i.test(err.message || '')) {
        ctx.overlays.toast(err.message || '合并时产生冲突，请在源代码管理面板中解决', 'error', { timeout: 4800 });
      } else {
        ctx.overlays.toast(err.message || '合并失败', 'error', { timeout: 3600 });
      }
    }
    busy = false;
    try { await ctx.editor.reloadCleanFiles?.(); } catch (_) { /* noop */ }
    await refresh(true);
  }

  async function deleteBranchFlow() {
    const ws = ctx.state.workspace;
    if (!ws || busy) return;
    branches = await api.git.branches(ws.path).catch(() => branches);
    const locals = branches.filter((b) => !b.isRemote && !b.isCurrent);
    if (!locals.length) {
      ctx.overlays.toast('没有可删除的其他本地分支', 'info', { timeout: 2000, record: false });
      return;
    }
    const picked = await ctx.palette.quickPick({
      title: '删除本地分支',
      placeholder: '选择要删除的本地分支（不能删除当前分支）',
      items: locals.map((b) => ({
        label: b.name,
        icon: 'GitBranch',
        description: `${b.upstream ? `跟踪 ${b.upstream} · ` : ''}${b.name === status?.upstream ? '当前分支的上游' : '本地分支'}`,
        value: b.name
      }))
    });
    const name = typeof picked === 'string' ? picked : picked?.name;
    if (!name) return;
    const ok = await ctx.overlays.choice({
      title: '删除分支',
      message: `确定删除本地分支「${name}」吗？`,
      detail: '如果该分支尚未完全合并，Nova ADE 会再次询问是否强制删除（git branch -D）。',
      icon: 'Trash2',
      tone: 'warning',
      buttons: [{ id: 'ok', label: '删除分支', kind: 'danger' }, { id: 'cancel', label: '取消', kind: 'secondary' }],
      cancelId: 'cancel'
    });
    if (ok !== 'ok') return;
    let done = false;
    try {
      appendGitOutput(`git branch -d ${name}\n`, 'step');
      await api.git.deleteBranch(ws.path, name, false);
      appendGitOutput(`已删除分支 ${name}\n`, 'ok');
      done = true;
    } catch (err) {
      const msg = err.message || '删除分支失败';
      appendGitOutput(`[删除分支] ${msg}\n`, 'stderr');
      if (/未完全合并|not fully merged/i.test(msg)) {
        const force = await ctx.overlays.choice({
          title: '分支尚未完全合并',
          message: `分支「${name}」包含尚未合并到当前分支的提交。`,
          detail: '强制删除会丢失该分支上独有的提交引用（提交对象仍可能在 reflog 中保留一段时间）。',
          icon: 'AlertTriangle',
          tone: 'warning',
          buttons: [{ id: 'force', label: '强制删除 (-D)', kind: 'danger' }, { id: 'cancel', label: '取消', kind: 'secondary' }],
          cancelId: 'cancel'
        });
        if (force === 'force') {
          try {
            appendGitOutput(`git branch -D ${name}\n`, 'step');
            await api.git.deleteBranch(ws.path, name, true);
            appendGitOutput(`已强制删除分支 ${name}\n`, 'ok');
            done = true;
          } catch (err2) {
            appendGitOutput(`[强制删除分支] ${err2.message || ''}\n`, 'stderr');
            ctx.overlays.toast(err2.message || '强制删除分支失败', 'error');
          }
        }
      } else {
        ctx.overlays.toast(msg, 'error');
      }
    }
    if (done) {
      ctx.overlays.toast(`已删除分支 ${name}`, 'success', { timeout: 2000 });
      if (commitDetail) { selectedCommit = null; commitDetail = null; }
      await refresh(true);
    }
  }

  async function abortMergeFlow() {
    const ws = ctx.state.workspace;
    if (!ws || busy) return;
    const ok = await ctx.overlays.choice({
      title: '中止合并',
      message: '确定中止当前合并（git merge --abort）吗？',
      detail: '会尽量把工作区恢复到合并前的状态；未提交的其他本地修改可能受到影响。',
      icon: 'GitMerge',
      tone: 'warning',
      buttons: [{ id: 'ok', label: '中止合并', kind: 'danger' }, { id: 'cancel', label: '取消', kind: 'secondary' }],
      cancelId: 'cancel'
    });
    if (ok !== 'ok') return;
    const done = await withGitOp('中止合并', async () => {
      appendGitOutput('git merge --abort\n', 'step');
      await api.git.abortMerge(ws.path);
      appendGitOutput('合并已中止\n', 'ok');
      return true;
    });
    if (done) {
      ctx.overlays.toast('已中止合并', 'success', { timeout: 2000 });
      try { await ctx.editor.reloadCleanFiles?.(); } catch (_) { /* noop */ }
      await refresh(true);
    }
  }

  /* ----------------------------- Events ----------------------------- */
  contentEl.addEventListener('input', (e) => {
    if (e.target.matches('[data-role="commit-msg"]')) {
      commitMsg = e.target.value;
      const btn = contentEl.querySelector('[data-scm-act="commit"]');
      if (btn) btn.disabled = !commitMsg.trim() || !(status?.staged?.length) || busy;
    }
  });
  contentEl.addEventListener('focusin', (e) => {
    if (e.target.matches('[data-role="commit-msg"]')) txFocused = true;
  });
  contentEl.addEventListener('focusout', (e) => {
    if (e.target.matches('[data-role="commit-msg"]')) {
      txSelection = [e.target.selectionStart, e.target.selectionEnd];
      txFocused = false;
    }
  });
  contentEl.addEventListener('keydown', (e) => {
    if (e.target.matches('[data-role="commit-msg"]') && e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      commit();
    }
  });

  contentEl.addEventListener('click', async (e) => {
    const actBtn = e.target.closest('[data-scm-act]');
    if (actBtn) {
      e.stopPropagation();
      const act = actBtn.dataset.scmAct;
      if (act === 'open-folder') ctx.workspace.openFolderDialog();
      else if (act === 'refresh') refresh(true);
      else if (act === 'init') initRepo();
      else if (act === 'commit') commit();
      else if (act === 'branches') pickBranch();
      else if (act === 'merge') mergeBranch();
      else if (act === 'delete-branch') deleteBranchFlow();
      else if (act === 'abort-merge') abortMergeFlow();
      else if (act === 'close-commit') { selectedCommit = null; commitDetail = null; commitLoading = false; commitSeq++; render(); }
      else if (act === 'pull') sync('pull');
      else if (act === 'push') sync('push');
      else if (act === 'stage-all') stage((status?.changed || []).map((f) => f.path));
      else if (act === 'unstage-all') unstage((status?.staged || []).map((f) => f.path));
      else if (act === 'more') {
        const rect = actBtn.getBoundingClientRect();
        ctx.overlays.contextMenu(rect.right - 210, rect.bottom + 4, [
          { label: '获取远程更新（Fetch）', icon: 'Download', action: () => sync('fetch') },
          { label: '拉取（Pull）', icon: 'ArrowDown', action: () => sync('pull') },
          { label: '推送（Push）', icon: 'ArrowUp', action: () => sync('push') },
          { separator: true },
          { label: '新建分支…', icon: 'GitBranch', action: () => newBranch(), disabled: !status?.isRepo },
          { label: '合并其他分支到当前分支…', icon: 'GitMerge', action: () => mergeBranch(), disabled: !status?.isRepo || Boolean(status?.merging) },
          { label: '删除本地分支…', icon: 'Trash2', action: () => deleteBranchFlow(), disabled: !status?.isRepo },
          { label: '中止合并', icon: 'CircleX', action: () => abortMergeFlow(), disabled: !status?.merging },
          { label: '刷新状态', icon: 'RefreshCw', action: () => refresh(true) },
          { label: '初始化 Git 仓库', icon: 'GitCommitHorizontal', action: () => initRepo(), disabled: Boolean(status?.isRepo) },
          { separator: true },
          { label: '打开“Git 输出”面板', icon: 'Terminal', action: () => ctx.panel.show('output', { channel: 'git' }) }
        ]);
      }
      return;
    }
    const groupHead = e.target.closest('[data-scm-group]');
    if (groupHead) {
      const id = groupHead.dataset.scmGroup;
      collapsed[id] = !collapsed[id];
      render();
      return;
    }
    const changeBtn = e.target.closest('[data-change-act]');
    if (changeBtn) {
      e.stopPropagation();
      const row = changeBtn.closest('[data-scm-open]');
      if (!row) return;
      const path = row.dataset.scmOpen;
      const act = changeBtn.dataset.changeAct;
      if (act === 'stage') stage(path);
      else if (act === 'unstage') unstage(path);
      else if (act === 'discard') discard(path);
      return;
    }
    const row = e.target.closest('[data-scm-open]');
    if (row) {
      const path = row.dataset.scmOpen;
      const staged = row.dataset.staged === '1';
      const untracked = row.dataset.untracked === '1';
      if (untracked) await ctx.editor.openFile(path, { preview: false });
      else await ctx.editor.openDiff({ relPath: path, staged });
      return;
    }
    const copyBtn = e.target.closest('[data-copy-hash]');
    if (copyBtn) {
      const hash = copyBtn.dataset.copyHash || '';
      await api.clipboard.writeText(hash);
      ctx.overlays.toast(`已复制提交哈希 ${hash.slice(0, 8)}`, 'info', { timeout: 1600, record: false });
      return;
    }
    const commitFile = e.target.closest('[data-commit-file]');
    if (commitFile && commitDetail) {
      await ctx.editor.openDiff({
        relPath: commitFile.dataset.commitFile,
        oldPath: commitFile.dataset.oldPath || null,
        commit: commitDetail.hash || selectedCommit,
        commitSubject: commitDetail.subject || '',
        fileStatus: commitFile.dataset.label || commitFile.dataset.status || ''
      });
      return;
    }
    const hist = e.target.closest('[data-hash]');
    if (hist) {
      await showCommit(hist.dataset.hash || '');
    }
  });
  contentEl.addEventListener('contextmenu', (e) => {
    const row = e.target.closest('[data-scm-open]');
    if (!row) return;
    e.preventDefault();
    const path = row.dataset.scmOpen;
    const staged = row.dataset.staged === '1';
    const untracked = row.dataset.untracked === '1';
    const items = [
      { label: untracked ? '打开文件' : (staged ? '查看已暂存差异' : '查看更改'), icon: 'GitCompareArrows', action: () => untracked ? ctx.editor.openFile(path, { preview: false }) : ctx.editor.openDiff({ relPath: path, staged }) }
    ];
    if (staged) items.push({ label: '取消暂存', icon: 'Minus', action: () => unstage(path) });
    else {
      items.push({ label: '暂存更改', icon: 'Plus', action: () => stage(path) });
      if (!untracked) items.push({ label: '放弃更改', icon: 'Undo2', danger: true, action: () => discard(path) });
    }
    items.push({ separator: true }, { label: '复制相对路径', icon: 'Copy', action: async () => { await api.clipboard.writeText(normRel(path)); ctx.overlays.toast('已复制相对路径', 'info', { timeout: 1400, record: false }); } });
    ctx.overlays.contextMenu(e.clientX, e.clientY, items);
  });

  // History item click is handled above; make sure row clicks don't bubble into textarea etc.
  const refreshBtn = rootEl.querySelector('[data-scm-act="refresh"]');
  refreshBtn.addEventListener('click', () => refresh(true));

  ctx.bus.on('workspace:changed', () => { /* handled via onWorkspaceChanged from workspace controller */ });

  render();

  return { rootEl, refresh, scheduleRefresh, onWorkspaceChanged, getFileBadge, getStatus: () => status, pickBranch, initRepo, newBranch, mergeBranch, deleteBranch: deleteBranchFlow, abortMerge: abortMergeFlow, showCommit, getCommitDetail: () => commitDetail, selectedCommit: () => selectedCommit };
}