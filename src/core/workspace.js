import { basename, joinPath, escapeHtml } from './utils.js';

export function createWorkspace(ctx) {
  const api = window.nova;

  async function openFolder(root, opts = {}) {
    if (!root) return false;
    const st = await api.fs.stat(root);
    if (!st.exists || !st.isDirectory) {
      if (!opts.silent) ctx.overlays.toast(`文件夹不存在：${root}`, 'error');
      return false;
    }
    ctx.state.workspace = { path: root, name: basename(root) || root };
    try { localStorage.setItem('nova.lastWorkspace', root); } catch (_) { /* noop */ }
    try {
      ctx.state.recent = await api.workspace.addRecent(root);
    } catch (_) { /* noop */ }
    try { await api.fs.watch(root); } catch (_) { /* noop */ }
    ctx.files.invalidate();
    ctx.explorer?.setRoot?.(root);
    ctx.bus.emit('workspace:changed');
    ctx.search?.onWorkspaceChanged?.();
    ctx.scm?.onWorkspaceChanged?.();
    ctx.runView?.onWorkspaceChanged?.();
    ctx.panel?.onWorkspaceOpened?.(root);
    ctx.editor?.updateWindowTitle?.();
    if (!opts.silent) ctx.overlays.toast(`已打开文件夹：${ctx.state.workspace.name}`, 'success', { timeout: 1800, record: false });
    return true;
  }

  async function openFolderDialog() {
    const dir = await api.dialog.openFolder();
    if (dir) await openFolder(dir);
  }

  async function openFolderFromRecent(dir) {
    const ok = await openFolder(dir);
    if (!ok) {
      ctx.state.recent = await api.workspace.getRecent().catch(() => []);
      ctx.bus.emit('recent:changed');
    }
    return ok;
  }

  async function openDemo() {
    let dir;
    try {
      dir = await api.workspace.openDemo(false);
    } catch (err) {
      ctx.overlays.toast(err.message || '无法准备示例项目', 'error');
      return false;
    }
    const ok = await openFolder(dir, { silent: true });
    if (!ok) return false;
    // Open the flagship sample file so the user lands directly in a real editing session.
    const sample = joinPath(dir, 'src', 'app.js');
    const st = await api.fs.stat(sample);
    if (st.exists) {
      try { await ctx.editor.openFile(sample, { preview: false }); } catch (_) { /* noop */ }
    }
    ctx.overlays.toast('示例项目已就绪：试试在 Nova ADE 控制台派发任务，或手动运行、调试与 Git 提交', 'success', { timeout: 4200 });
    return true;
  }

  async function initDemo() {
    const dir = await api.workspace.openDemo(true);
    await openFolder(dir);
    return dir;
  }

  async function restoreLast() {
    let last = null;
    try { last = localStorage.getItem('nova.lastWorkspace'); } catch (_) { /* noop */ }
    if (!last) return false;
    const st = await api.fs.stat(last).catch(() => ({ exists: false }));
    if (!st.exists || !st.isDirectory) {
      try { localStorage.removeItem('nova.lastWorkspace'); } catch (_) { /* noop */ }
      return false;
    }
    return openFolder(last, { silent: true });
  }

  async function closeFolder() {
    for (const g of [...ctx.state.groups]) {
      const gid = g.id;
      for (const tab of [...g.tabs]) {
        if (!ctx.state.groups.some((x) => x.id === gid)) break;
        const ok = await ctx.editor.closeTab(gid, tab.key);
        if (!ok) return false;
      }
    }
    if (ctx.state.groups.some((g) => g.tabs.length > 0)) return false;
    ctx.state.workspace = null;
    try { localStorage.removeItem('nova.lastWorkspace'); } catch (_) { /* noop */ }
    try { await api.fs.watch(null); } catch (_) { /* noop */ }
    ctx.files.invalidate();
    ctx.explorer?.setRoot?.(null);
    ctx.search?.onWorkspaceChanged?.();
    ctx.scm?.onWorkspaceChanged?.();
    ctx.runView?.onWorkspaceChanged?.();
    ctx.bus.emit('workspace:changed');
    ctx.editor?.updateWindowTitle?.();
    return true;
  }

  async function refreshRecent() {
    try {
      ctx.state.recent = await api.workspace.getRecent();
    } catch (_) {
      ctx.state.recent = [];
    }
    ctx.bus.emit('recent:changed');
    return ctx.state.recent;
  }

  async function removeRecent(dir) {
    try {
      ctx.state.recent = await api.workspace.removeRecent(dir);
    } catch (_) { /* noop */ }
    ctx.bus.emit('recent:changed');
  }

  return { openFolder, openFolderDialog, openFolderFromRecent, openDemo, initDemo, restoreLast, closeFolder, refreshRecent, removeRecent };
}