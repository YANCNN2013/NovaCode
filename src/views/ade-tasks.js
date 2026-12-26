import { icon } from '../core/icons.js';
import { escapeHtml } from '../core/utils.js';

function fmtTime(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const now = new Date();
  const sameDay = d.toDateString() === now.toDateString();
  if (sameDay) return d.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' });
  return `${d.getMonth() + 1}/${d.getDate()}`;
}

function workspaceName(p) {
  return String(p || '').split(/[\\/]/).filter(Boolean).pop() || '工作区';
}

const STATUS_DOT = {
  running: { cls: 'running', label: '执行中' },
  queued: { cls: 'running', label: '排队中' },
  done: { cls: 'done', label: '已完成' },
  failed: { cls: 'failed', label: '失败' },
  cancelled: { cls: 'cancelled', label: '已取消' }
};

export function createAdeTasksView(ctx) {
  const rootEl = document.createElement('div');
  rootEl.className = 'sidebar-view ade-tasks-view';
  rootEl.dataset.view = 'tasks';
  try { document.getElementById('sidebar')?.appendChild(rootEl); } catch (_) { /* noop */ }

  let sessions = [];
  let activeId = null;
  let filter = 'all';

  function render() {
    const runningCount = sessions.filter((s) => s.status === 'running' || s.status === 'queued').length;
    const list = sessions.filter((s) => {
      if (filter === 'running') return s.status === 'running' || s.status === 'queued';
      if (filter === 'done') return s.status === 'done';
      if (filter === 'failed') return s.status === 'failed' || s.status === 'cancelled';
      return true;
    });
    rootEl.innerHTML = `
      <div class="view-header ade-tasks-header">
        <div>
          <div class="view-title">ADE 任务</div>
          <div class="view-sub">${runningCount ? `${runningCount} 个任务正在执行` : '向智能体派发目标，跟踪计划、变更与回滚'}</div>
        </div>
        <button class="btn btn-primary btn-sm ade-task-new" data-task-new title="新建智能体任务">${icon('FilePlus2', 13)} 新任务</button>
      </div>
      <div class="ade-task-filters">
        ${[
          ['all', `全部 ${sessions.length}`],
          ['running', `运行中 ${runningCount}`],
          ['done', '已完成'],
          ['failed', '异常']
        ].map(([k, label]) => `<button class="ade-filter-chip ${filter === k ? 'active' : ''}" data-task-filter="${k}">${label}</button>`).join('')}
      </div>
      <div class="ade-task-list">
        ${list.length ? list.map((s) => {
          const meta = STATUS_DOT[s.status] || { cls: '', label: s.status };
          const changes = s.changes?.length || 0;
          return `<div class="ade-task-item ${s.id === activeId ? 'active' : ''}" data-task-id="${escapeHtml(s.id)}" role="button" tabindex="0">
            <div class="ade-task-item-top">
              <span class="ade-task-dot ${s.rolledBack ? 'rolled' : meta.cls}">${s.status === 'running' || s.status === 'queued' ? `<span class="spin">${icon('RefreshCw', 10)}</span>` : s.rolledBack ? icon('RotateCcw', 10) : s.status === 'done' ? icon('Check', 10) : s.status === 'failed' ? icon('AlertTriangle', 10) : icon('Square', 9)}</span>
              <span class="ade-task-title">${escapeHtml(s.title || s.prompt || '未命名任务')}</span>
              <span class="ade-task-time">${escapeHtml(fmtTime(s.updatedAt))}</span>
            </div>
            <div class="ade-task-item-meta">
              <span class="ade-task-status ${s.rolledBack ? 'rolled' : meta.cls}">${s.rolledBack ? '已回滚' : meta.label}</span>
              <span class="ade-task-ws">${icon('FolderOpen', 10)} ${escapeHtml(workspaceName(s.workspace))}</span>
              ${changes ? `<span class="ade-task-changes">${icon('FilePen', 10)} ${changes} 个文件</span>` : ''}
              ${s.mode === 'full-auto' ? '<span class="ade-task-mode">全自动</span>' : s.mode === 'ask' ? '<span class="ade-task-mode">逐步确认</span>' : ''}
            </div>
            <button class="ade-task-del icon-btn sm" data-task-remove="${escapeHtml(s.id)}" title="删除任务记录">${icon('Trash2', 12)}</button>
          </div>`;
        }).join('') : `<div class="ade-task-empty">
          <div class="ade-task-empty-orb">${icon('Bot', 22)}</div>
          <b>${sessions.length ? '该筛选下没有任务' : '还没有智能体任务'}</b>
          <span>${sessions.length ? '切换筛选查看其他任务。' : '在右侧 Nova ADE 面板输入目标，或在下方新建任务。'}</span>
          <button class="btn btn-primary btn-sm" data-task-new>${icon('Sparkles', 13)} 派发第一个任务</button>
        </div>`}
      </div>`;
  }

  rootEl.addEventListener('click', async (e) => {
    const removeBtn = e.target.closest('[data-task-remove]');
    if (removeBtn) {
      e.stopPropagation();
      const id = removeBtn.dataset.taskRemove;
      const ok = await ctx.overlays.choice({
        title: '删除任务记录',
        message: '确定删除该任务记录吗？',
        detail: '仅删除任务历史与快照；已应用到工作区的文件改动不会被撤销（可先打开任务点击“回滚全部修改”）。',
        icon: 'Trash2', tone: 'warning',
        buttons: [{ id: 'del', label: '删除', kind: 'danger' }, { id: 'cancel', label: '取消', kind: 'secondary' }],
        cancelId: 'cancel'
      });
      if (ok !== 'del') return;
      const res = await window.nova.ade.remove(id);
      if (!res?.ok) { ctx.overlays.toast(res?.error || '删除失败', 'error'); return; }
      if (activeId === id) { activeId = null; ctx.ade.newTask(); }
      await ctx.ade.refreshSessions();
      return;
    }
    const newBtn = e.target.closest('[data-task-new]');
    if (newBtn) { ctx.ade.newTask(); ctx.bus.emit('ai:state', { open: true }); ctx.ade.toggle(true); return; }
    const filterBtn = e.target.closest('[data-task-filter]');
    if (filterBtn) { filter = filterBtn.dataset.taskFilter; render(); return; }
    const item = e.target.closest('[data-task-id]');
    if (item) ctx.ade.openSession(item.dataset.taskId);
  });

  rootEl.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const item = e.target.closest('[data-task-id]');
    if (!item) return;
    e.preventDefault();
    ctx.ade.openSession(item.dataset.taskId);
  });

  ctx.bus.on('ade:current', ({ id } = {}) => {
    activeId = id || null;
    if (ctx.sidebar?.current === 'tasks') render();
  });

  render();

  return {
    rootEl,
    setSessions(list) { sessions = Array.isArray(list) ? list : []; if (ctx.sidebar?.current === 'tasks') render(); else render(); },
    setActive(id) { activeId = id || null; render(); },
    render
  };
}