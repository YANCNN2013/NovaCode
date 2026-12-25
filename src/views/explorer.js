import { icon, fileIconHtml } from '../core/icons.js';
import { escapeHtml, basename, dirname, joinPath, relativePath, isSubPath } from '../core/utils.js';

export function createExplorer(ctx) {
  const api = window.nova;
  const sidebar = document.getElementById('sidebar');
  const rootEl = document.createElement('div');
  rootEl.className = 'sidebar-view';
  rootEl.dataset.view = 'explorer';
  rootEl.innerHTML = `
    <div class="view-header">
      <span class="view-title" data-i18n="view.explorer">资源管理器</span>
      <div class="view-actions">
        <button class="icon-btn sm" data-act="new-file" title="新建文件">${icon('FilePlus2', 15)}</button>
        <button class="icon-btn sm" data-act="new-folder" title="新建文件夹">${icon('FolderPlus', 15)}</button>
        <button class="icon-btn sm" data-act="refresh" title="刷新资源管理器">${icon('RefreshCw', 14)}</button>
        <button class="icon-btn sm" data-act="collapse" title="折叠所有文件夹">${icon('ListCollapse', 15)}</button>
      </div>
    </div>
    <div class="view-body">
      <div class="view-scroll" data-role="scroll"></div>
    </div>`;
  sidebar.appendChild(rootEl);
  const scrollEl = rootEl.querySelector('[data-role="scroll"]');
  const actionsEl = rootEl.querySelector('.view-actions');

  let root = null;
  let rootExpanded = true;
  let cache = new Map();
  let loading = new Set();
  let expanded = new Set();
  let selectedPath = null;
  let selectedIsDir = false;
  let activeFile = null;
  let lastActiveRendered = null;
  let pendingDirs = new Set();
  let fsTimer = null;

  function el() {
    return scrollEl;
  }

  function getBadge(ent) {
    if (ent.isDirectory) return '';
    try {
      return ctx.scm?.getFileBadge?.(ent.path) || '';
    } catch (_) { return ''; }
  }

  function renderEmpty() {
    scrollEl.innerHTML = `
      <div class="empty-state" style="padding-top:34px">
        ${icon('FolderSearch', 30, 'empty-icon')}
        <strong>尚未打开文件夹</strong>
        <span>打开一个项目文件夹，或先运行内置示例项目<br/>体验编辑、终端、调试、Git 与 AI 的全部能力。</span>
        <div class="empty-actions">
          <button class="btn btn-primary btn-sm" data-empty-act="open">${icon('FolderOpen', 14)} 打开文件夹</button>
          <button class="btn btn-secondary btn-sm" data-empty-act="demo">${icon('Rocket', 14)} 打开示例</button>
        </div>
      </div>`;
  }

  function renderTree() {
    if (!root) { renderEmpty(); return; }
    const prevScroll = scrollEl.scrollTop;
    const rows = [];
    if (rootExpanded) {
      if (!cache.has(root)) {
        loadDir(root);
        rows.push(`<div class="tree-loading" style="padding-left:28px"><span class="spin">${icon('RefreshCw', 12)}</span> 正在读取目录…</div>`);
      } else {
        collectRows(root, 0, rows);
        if (cache.get(root).length === 0) rows.push(`<div class="tree-loading" style="padding-left:30px;height:26px">空文件夹</div>`);
      }
    }
    const name = basename(root);
    const treeHtml = rows.join('');
    scrollEl.innerHTML = `
      <div class="explorer-root-row ${rootExpanded ? '' : 'collapsed'}" data-role="root-row" title="${escapeHtml(root)}">
        ${icon('ChevronDown', 13, 'chev')}
        <span class="root-name">${escapeHtml(name.toUpperCase())}</span>
        <span class="root-actions">
          <button class="icon-btn xs" data-root-act="new-file" title="在根目录新建文件">${icon('FilePlus2', 13)}</button>
          <button class="icon-btn xs" data-root-act="new-folder" title="在根目录新建文件夹">${icon('FolderPlus', 13)}</button>
          <button class="icon-btn xs" data-root-act="refresh" title="刷新">${icon('RefreshCw', 12)}</button>
        </span>
      </div>
      <div class="tree" data-role="tree">${treeHtml}</div>`;
    scrollEl.scrollTop = prevScroll;
    const activeRow = scrollEl.querySelector('.tree-row.active-file');
    if (activeRow && lastActiveRendered !== activeFile) {
      lastActiveRendered = activeFile;
      activeRow.scrollIntoView({ block: 'nearest' });
    }
  }

  function collectRows(dir, depth, out) {
    const entries = cache.get(dir);
    if (!entries) return;
    for (const ent of entries) {
      const isDir = ent.isDirectory;
      const isExp = isDir && expanded.has(ent.path);
      const badge = getBadge(ent);
      const pad = 8 + depth * 14;
      const title = isDir ? ent.path : `${ent.path}`;
      out.push(`<div class="tree-row ${isDir ? 'dir' : ''} ${ent.path === selectedPath ? 'selected' : ''} ${ent.path === activeFile ? 'active-file' : ''}" data-path="${escapeHtml(ent.path)}" data-dir="${isDir ? '1' : '0'}" data-name="${escapeHtml(ent.name)}" style="padding-left:${pad}px" title="${escapeHtml(title)}">
        <span class="tree-twisty ${isDir ? (isExp ? 'open' : '') : 'empty'}">${icon('ChevronRight', 13)}</span>
        ${fileIconHtml(ent.name, isDir, isExp, 15)}
        <span class="tree-name">${escapeHtml(ent.name)}</span>
        ${badge ? `<span class="tree-badge ${badge === '??' ? 'U' : escapeHtml(badge[0])}">${badge === '??' ? 'U' : escapeHtml(badge[0])}</span>` : ''}
      </div>`);
      if (isDir && isExp) {
        if (cache.has(ent.path)) {
          collectRows(ent.path, depth + 1, out);
          if (cache.get(ent.path).length === 0) {
            out.push(`<div class="tree-loading" style="padding-left:${28 + (depth + 1) * 14}px;height:24px">空文件夹</div>`);
          }
        } else {
          if (!loading.has(ent.path)) loadDir(ent.path);
          out.push(`<div class="tree-loading" style="padding-left:${28 + (depth + 1) * 14}px"><span class="spin">${icon('RefreshCw', 12)}</span> 加载中…</div>`);
        }
      }
    }
  }

  async function loadDir(dir, force = false) {
    if (!force && cache.has(dir)) return cache.get(dir);
    if (loading.has(dir)) return cache.get(dir) || [];
    loading.add(dir);
    try {
      const entries = await api.fs.readDir(dir, ctx.state.settings.explorerExclude);
      cache.set(dir, entries);
    } catch (err) {
      cache.set(dir, []);
      if (!loadDir.warned) {
        loadDir.warned = true;
        ctx.overlays.recordNotification(`读取目录失败：${err.message || dir}`, 'error');
        setTimeout(() => { loadDir.warned = false; }, 4000);
      }
    } finally {
      loading.delete(dir);
      if (root && isSubPath(root, dir)) renderTree();
    }
    return cache.get(dir) || [];
  }

  function setRoot(newRoot) {
    root = newRoot || null;
    cache = new Map();
    loading = new Set();
    expanded = new Set();
    selectedPath = null;
    selectedIsDir = false;
    activeFile = ctx.editor?.getActiveFileEntry?.()?.path || null;
    lastActiveRendered = null;
    rootExpanded = true;
    if (!root) { renderEmpty(); return; }
    expanded.add(root);
    renderTree();
    loadDir(root);
  }

  function getTargetDir() {
    if (!root) return null;
    if (selectedPath) {
      if (selectedPath === root) return root;
      if (selectedIsDir && cache.has(selectedPath) || selectedIsDir) return selectedPath;
      const d = dirname(selectedPath);
      if (d && isSubPath(root, d)) return d;
    }
    return root;
  }

  async function ensureDirLoaded(dir) {
    if (!root || !isSubPath(root, dir)) return;
    const target = dir.replace(/[\\/]+$/, '');
    const norm = (s) => String(s).replace(/\\/g, '/');
    const rel = relativePath(root, target);
    if (!rel || rel === '.') { expanded.add(root); if (!cache.has(root)) await loadDir(root); return; }
    if (rel.startsWith('..')) return;
    expanded.add(root);
    let cur = root;
    for (const part of rel.split(/[\\/]/)) {
      cur = joinPath(cur, part);
      expanded.add(cur);
      if (!cache.has(cur)) await loadDir(cur);
    }
    // Ensure the final directory itself is loaded too.
    if (!cache.has(target)) await loadDir(target);
    void norm;
  }

  async function expandToPath(target) {
    const dirs = [];
    let cur = target;
    while (cur && isSubPath(root, cur) && cur !== root) {
      dirs.unshift(cur);
      const parent = dirname(cur);
      if (parent === cur) break;
      cur = parent;
    }
    // Also collect intermediate ancestors of the file path.
    let parent = dirname(target);
    while (parent && isSubPath(root, parent) && parent !== root) {
      if (!dirs.includes(parent)) dirs.unshift(parent);
      const next = dirname(parent);
      if (next === parent) break;
      parent = next;
    }
    expanded.add(root);
    for (const d of dirs) {
      expanded.add(d);
      if (!cache.has(d)) await loadDir(d);
    }
    renderTree();
  }

  async function createFileIn(parentDir, prefill = '') {
    if (!root) { ctx.workspace.openFolderDialog(); return; }
    const targetDir = parentDir || getTargetDir();
    const relLabel = relativePath(root, targetDir) || '.';
    const name = await ctx.overlays.prompt({
      title: '新建文件',
      message: `在 ${relLabel} 中创建文件`,
      placeholder: '例如 index.js，或输入 sub/util.js',
      value: prefill,
      confirmLabel: '创建'
    });
    if (!name) return;
    if (/[<>:"|?*]/.test(name) && window.nova.platform === 'win32') { ctx.overlays.toast('文件名包含非法字符', 'error'); return; }
    if (name.split(/[\\/]/).some((p) => p === '..')) { ctx.overlays.toast('文件名不能包含 ..', 'error'); return; }
    const full = joinPath(targetDir, ...name.replace(/\\/g, '/').split('/').filter(Boolean));
    if (full === targetDir) return;
    try {
      await api.fs.createFile(full);
    } catch (err) {
      ctx.overlays.toast(err.message || '新建文件失败', 'error');
      return;
    }
    await expandToPath(full);
    await loadDir(targetDir, true);
    selectedPath = full;
    selectedIsDir = false;
    renderTree();
    await ctx.editor.openFile(full, { preview: false });
    ctx.overlays.toast(`已创建 ${basename(full)}`, 'success', { timeout: 1600, record: false });
  }

  async function createFolderIn(parentDir) {
    if (!root) { ctx.workspace.openFolderDialog(); return; }
    const targetDir = parentDir || getTargetDir();
    const relLabel = relativePath(root, targetDir) || '.';
    const name = await ctx.overlays.prompt({
      title: '新建文件夹',
      message: `在 ${relLabel} 中创建文件夹`,
      placeholder: '输入文件夹名称',
      confirmLabel: '创建'
    });
    if (!name) return;
    if (name.split(/[\\/]/).some((p) => p === '..')) { ctx.overlays.toast('文件夹名称不能包含 ..', 'error'); return; }
    const full = joinPath(targetDir, ...name.replace(/\\/g, '/').split('/').filter(Boolean));
    try {
      await api.fs.createDir(full);
    } catch (err) {
      ctx.overlays.toast(err.message || '新建文件夹失败', 'error');
      return;
    }
    await expandToPath(full);
    await loadDir(targetDir, true);
    selectedPath = full;
    selectedIsDir = true;
    renderTree();
    ctx.overlays.toast(`已创建文件夹 ${basename(full)}`, 'success', { timeout: 1600, record: false });
  }

  async function renameEntry(path) {
    if (!root) return;
    if (ctx.editor.pathsEqual(root, path)) { ctx.overlays.toast('不能重命名工作区根目录', 'warning'); return; }
    const oldName = basename(path);
    const newName = await ctx.overlays.prompt({
      title: '重命名',
      message: `将 “${oldName}” 重命名为`,
      value: oldName,
      confirmLabel: '重命名'
    });
    if (!newName || newName === oldName) return;
    if (/[\\/]/.test(newName)) { ctx.overlays.toast('重命名时不能包含路径分隔符', 'error'); return; }
    const newPath = joinPath(dirname(path), newName);
    try {
      await api.fs.rename(path, newPath);
    } catch (err) {
      ctx.overlays.toast(err.message || '重命名失败', 'error');
      return;
    }
    const parent = dirname(path);
    await ctx.editor.handleRenamed(path, newPath);
    if (selectedPath === path) { selectedPath = newPath; selectedIsDir = selectedIsDir; }
    if (root && ctx.editor.pathsEqual(root, path)) {
      root = newPath;
    }
    cache.delete(parent);
    cache.delete(path);
    await loadDir(parent, true);
    renderTree();
    ctx.overlays.toast(`已重命名为 ${newName}`, 'success', { timeout: 1800, record: false });
  }

  async function deleteEntry(path) {
    if (!root) return;
    if (ctx.editor.pathsEqual(root, path)) {
      const ok = await ctx.overlays.confirm({ title: '关闭工作区', message: '要关闭当前工作区吗？', confirmLabel: '关闭工作区' });
      if (ok) ctx.workspace.closeFolder();
      return;
    }
    const name = basename(path);
    const isDir = selectedPath === path ? selectedIsDir : cache.get(dirname(path))?.find((e) => e.path === path)?.isDirectory;
    const ok = await ctx.overlays.confirm({
      title: `删除${isDir ? '文件夹' : '文件'}`,
      message: `确定要删除 “${name}” 吗？`,
      detail: isDir ? '该文件夹及其中的所有内容将被移到系统回收站。' : '该文件将被移到系统回收站（回收站不可用时会直接删除）。',
      confirmLabel: '删除',
      danger: true
    });
    if (!ok) return;
    try {
      await api.fs.delete(path);
    } catch (err) {
      ctx.overlays.toast(err.message || '删除失败', 'error');
      return;
    }
    await ctx.editor.handleDeleted(path);
    if (selectedPath && (selectedPath === path || isSubPath(path, selectedPath))) { selectedPath = null; selectedIsDir = false; }
    if (expanded.has(path)) expanded.delete(path);
    for (const key of [...cache.keys()]) if (isSubPath(path, key) && key !== path) cache.delete(key);
    const parent = dirname(path);
    if (parent && isSubPath(root, parent) && expanded.has(parent)) await loadDir(parent, true);
    else { cache.delete(parent); renderTree(); }
    ctx.overlays.toast(`已删除 ${name}`, 'success', { timeout: 1800 });
  }

  async function copyPath(path) {
    try {
      await api.clipboard.writeText(path);
      ctx.overlays.toast('已复制路径', 'info', { timeout: 1400, record: false });
    } catch (_) { /* noop */ }
  }

  function showContextMenu(path, isDir, x, y) {
    const dirForNew = isDir ? path : dirname(path);
    const isRoot = ctx.editor.pathsEqual(root, path);
    const items = [];
    if (!isDir) {
      items.push(
        { label: '打开', icon: 'FileText', action: () => ctx.editor.openFile(path, { preview: false }) },
        { label: '在右侧拆分打开', icon: 'SplitSquareHorizontal', action: () => ctx.editor.openFile(path, { preview: false, groupId: 'side' }) }
      );
    }
    items.push(
      { label: isDir ? '新建文件' : '在此目录新建文件', icon: 'FilePlus2', action: () => createFileIn(dirForNew) },
      { label: '新建文件夹', icon: 'FolderPlus', action: () => createFolderIn(dirForNew) },
      { separator: true },
      { label: '复制路径', icon: 'Copy', action: () => copyPath(path) },
      { label: '在文件管理器中显示', icon: 'FolderOpen', action: () => api.fs.showInFolder(path) }
    );
    if (!isRoot) {
      items.push(
        { separator: true },
        { label: '重命名', icon: 'Pencil', shortcut: 'F2', action: () => renameEntry(path) },
        { label: '删除', icon: 'Trash2', danger: true, shortcut: 'Delete', action: () => deleteEntry(path) }
      );
    } else {
      items.push({ separator: true }, { label: '刷新资源管理器', icon: 'RefreshCw', action: () => { cache.clear(); loadDir(root, true); } }, { label: '全部折叠', icon: 'ListCollapse', action: collapseAll });
    }
    ctx.overlays.contextMenu(x, y, items);
  }

  function collapseAll() {
    if (!root) return;
    expanded = new Set([root]);
    renderTree();
  }

  function scheduleFsRefresh(dir) {
    if (!dir) return;
    pendingDirs.add(dir);
    clearTimeout(fsTimer);
    fsTimer = setTimeout(async () => {
      const dirs = [...pendingDirs];
      pendingDirs = new Set();
      if (!root) return;
      for (const d of dirs) {
        if (!isSubPath(root, d)) continue;
        // Remove cached subtree for deleted/renamed entries; reload visible parent directories.
        try {
          const st = await api.fs.stat(d);
          if (!st.exists) {
            cache.delete(d);
            expanded.delete(d);
            for (const key of [...cache.keys()]) if (isSubPath(d, key) && key !== d) cache.delete(key);
            const parent = dirname(d);
            if (expanded.has(parent)) await loadDir(parent, true);
          } else if (st.isDirectory && expanded.has(d)) {
            await loadDir(d, true);
          } else if (!st.isDirectory && expanded.has(dirname(d))) {
            await loadDir(dirname(d), true);
          }
        } catch (_) { /* noop */ }
      }
      renderTree();
    }, 160);
  }

  function handleFsChange(change) {
    if (!root || !change || !change.path || !isSubPath(root, change.path)) return;
    if (change.path === root) return;
    const parent = dirname(change.path);
    if (change.type === 'unlinkDir') {
      expanded.delete(change.path);
      for (const key of [...cache.keys()]) if (isSubPath(change.path, key) && key !== change.path) cache.delete(key);
    }
    if (cache.has(parent)) cache.delete(parent);
    scheduleFsRefresh(parent);
    if (change.type === 'add' || change.type === 'unlink' || change.type === 'addDir') {
      if (expanded.has(parent) || !cache.has(parent)) scheduleFsRefresh(expanded.has(parent) ? parent : dirname(parent));
    }
  }

  async function refreshDir(dir) {
    if (!root || !dir || !isSubPath(root, dir)) return;
    if (!expanded.has(dir) && dir !== root) { cache.delete(dir); return; }
    await loadDir(dir, true);
  }

  async function refresh() {
    if (!root) { renderEmpty(); return; }
    cache = new Map();
    loading = new Set();
    const keep = new Set([root]);
    for (const d of expanded) {
      if (!isSubPath(root, d)) continue;
      const st = await api.fs.stat(d).catch(() => ({ exists: false }));
      if (st.exists && st.isDirectory) keep.add(d);
    }
    expanded = keep;
    await loadDir(root, true);
    renderTree();
  }

  async function syncActive() {
    const entry = ctx.editor?.getActiveFileEntry?.();
    activeFile = entry?.path || null;
    if (!root || !activeFile || !isSubPath(root, activeFile)) { renderTree(); return; }
    // Expand ancestors when the active file lives inside the workspace.
    const rel = relativePath(root, activeFile);
    if (!rel.startsWith('..')) {
      let cur = dirname(activeFile);
      const dirs = [];
      while (cur && isSubPath(root, cur) && cur !== root) { dirs.unshift(cur); cur = dirname(cur); }
      expanded.add(root);
      for (const d of dirs) {
        expanded.add(d);
        if (!cache.has(d)) await loadDir(d);
      }
    }
    renderTree();
  }

  async function revealPath(target, onlyReveal) {
    if (!root || !target) return;
    if (target === root) { rootExpanded = true; renderTree(); return; }
    if (!isSubPath(root, target)) return;
    const st = await api.fs.stat(target);
    selectedPath = target;
    selectedIsDir = Boolean(st.isDirectory);
    if (st.isDirectory) await expandToPath(target);
    else await expandToPath(dirname(target));
    if (!cache.has(dirname(target)) || !cache.get(dirname(target)).some((e) => e.path === target)) {
      if (st.isDirectory) await loadDir(target, true);
    }
    renderTree();
    const row = scrollEl.querySelector('.tree-row.active-file') || scrollEl.querySelector('.tree-row.selected');
    if (row) row.scrollIntoView({ block: 'nearest' });
    void onlyReveal;
  }

  /* ----------------------------- Events ----------------------------- */
  actionsEl.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-act]');
    if (!btn) return;
    const act = btn.dataset.act;
    if (act === 'new-file') await createFileIn();
    else if (act === 'new-folder') await createFolderIn();
    else if (act === 'refresh') await refresh();
    else if (act === 'collapse') collapseAll();
  });

  scrollEl.addEventListener('click', async (e) => {
    const emptyBtn = e.target.closest('[data-empty-act]');
    if (emptyBtn) {
      if (emptyBtn.dataset.emptyAct === 'open') ctx.workspace.openFolderDialog();
      else ctx.workspace.openDemo();
      return;
    }
    const rootAct = e.target.closest('[data-root-act]');
    if (rootAct) {
      e.stopPropagation();
      const act = rootAct.dataset.rootAct;
      if (act === 'new-file') await createFileIn(root);
      else if (act === 'new-folder') await createFolderIn(root);
      else if (act === 'refresh') { cache.delete(root); await loadDir(root, true); }
      return;
    }
    const rootRow = e.target.closest('[data-role="root-row"]');
    if (rootRow) {
      rootExpanded = !rootExpanded;
      renderTree();
      return;
    }
    const row = e.target.closest('.tree-row');
    if (!row) return;
    const path = row.dataset.path;
    const isDir = row.dataset.dir === '1';
    selectedPath = path;
    selectedIsDir = isDir;
    if (isDir) {
      if (expanded.has(path)) {
        expanded.delete(path);
        renderTree();
      } else {
        expanded.add(path);
        if (cache.has(path)) renderTree();
        else { renderTree(); loadDir(path); }
      }
    } else {
      renderTree();
      await ctx.editor.openFile(path, { preview: true });
    }
  });

  scrollEl.addEventListener('dblclick', async (e) => {
    const row = e.target.closest('.tree-row');
    if (!row) return;
    if (row.dataset.dir === '1') return;
    await ctx.editor.openFile(row.dataset.path, { preview: false });
  });

  scrollEl.addEventListener('contextmenu', (e) => {
    const row = e.target.closest('.tree-row');
    if (!row) {
      if (root && e.target.closest('[data-role="root-row"]')) {
        e.preventDefault();
        showContextMenu(root, true, e.clientX, e.clientY);
      }
      return;
    }
    e.preventDefault();
    const path = row.dataset.path;
    const isDir = row.dataset.dir === '1';
    selectedPath = path;
    selectedIsDir = isDir;
    renderTree();
    showContextMenu(path, isDir, e.clientX, e.clientY);
  });

  ctx.bus.on('editor:active', () => syncActive());
  ctx.bus.on('scm:status', () => renderTree());
  ctx.bus.on('settings:changed', () => { if (root) refresh(); });

  renderEmpty();

  return {
    rootEl,
    setRoot,
    refresh,
    refreshDir,
    handleFsChange,
    syncActive,
    revealPath,
    createFileIn,
    createFolderIn,
    getSelectedPath: () => selectedPath,
    getRoot: () => root
  };
}