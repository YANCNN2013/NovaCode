import { icon } from '../core/icons.js';
import { t, applyI18nDom } from '../core/i18n.js';

const TOP_ITEMS = [
  { id: 'tasks', icon: 'Bot', titleKey: 'activity.tasks', title: 'ADE 任务' },
  { id: 'explorer', icon: 'Files', titleKey: 'activity.explorer', title: '资源管理器 (Ctrl+Shift+E)' },
  { id: 'search', icon: 'Search', titleKey: 'activity.search', title: '搜索 (Ctrl+Shift+F)' },
  { id: 'scm', icon: 'GitBranch', titleKey: 'activity.scm', title: '源代码管理 (Ctrl+Shift+G)' },
  { id: 'run', icon: 'Play', titleKey: 'activity.run', title: '运行和调试 (Ctrl+Shift+D)' },
  { id: 'remote', icon: 'Server', titleKey: 'activity.remote', title: '远程开发 (SSH)' },
  { id: 'extensions', icon: 'Blocks', titleKey: 'activity.extensions', title: '扩展 (Ctrl+Shift+X)' }
];

export function createActivityBar(ctx) {
  const el = document.getElementById('activitybar');
  el.innerHTML = `
    <div class="activity-top">
      ${TOP_ITEMS.map((it) => `<button class="activity-item" data-view="${it.id}" title="${it.title}" aria-label="${it.title}">${icon(it.icon, 21)}</button>`).join('')}
    </div>
    <div class="activity-bottom">
      <button class="activity-item activity-ai-btn" data-ai-toggle data-i18n-title="activity.ai" data-i18n-aria="activity.ai" title="Nova ADE 智能体控制台 (Ctrl+Shift+A)" aria-label="Nova ADE 智能体控制台">${icon('Bot', 21)}<span class="ai-dot"></span></button>
      <div class="activity-spacer"></div>
      <button class="activity-item" data-act="settings" data-i18n-title="activity.settings" data-i18n-aria="activity.settings" title="设置 (Ctrl+,)" aria-label="设置">${icon('Settings', 21)}</button>
    </div>`;

  const topEl = el.querySelector('.activity-top');
  const bottomEl = el.querySelector('.activity-bottom');

  el.addEventListener('click', (e) => {
    const item = e.target.closest('.activity-item');
    if (!item) return;
    if (item.dataset.aiToggle !== undefined) { ctx.ai?.toggle?.(); return; }
    if (item.dataset.act === 'settings') { ctx.editor.openSettings(); return; }
    const id = item.dataset.view;
    if (id) ctx.sidebar.toggle(id);
  });

  function updateActive() {
    const cur = ctx.sidebar.current();
    for (const btn of topEl.querySelectorAll('[data-view]')) {
      btn.classList.toggle('active', btn.dataset.view === cur);
    }
  }

  function setBadge(view, count) {
    const btn = el.querySelector(`[data-view="${view}"]`);
    if (!btn) return;
    let badge = btn.querySelector('.activity-badge');
    if (!count) { if (badge) badge.remove(); return; }
    if (!badge) {
      badge = document.createElement('span');
      badge.className = 'activity-badge';
      btn.appendChild(badge);
    }
    badge.textContent = count > 99 ? '99+' : String(count);
  }

  function refreshLocale() {
    for (const it of TOP_ITEMS) {
      const btn = el.querySelector(`[data-view="${it.id}"]`);
      if (!btn) continue;
      const txt = t(it.titleKey);
      btn.title = txt;
      btn.setAttribute('aria-label', txt);
    }
    applyI18nDom(el);
  }

  ctx.bus.on('sidebar:changed', updateActive);
  ctx.bus.on('scm:status', (st) => {
    const count = st && st.isRepo ? (st.staged?.length || 0) + (st.changed?.length || 0) : 0;
    setBadge('scm', count);
  });
  ctx.bus.on('run:state', (rs) => {
    setBadge('run', rs && rs.debugActive ? (rs.debugPaused ? '!' : 1) : 0);
  });
  ctx.bus.on('ade:sessions', (list) => {
    const running = Array.isArray(list) ? list.filter((s) => s.status === 'running' || s.status === 'queued').length : 0;
    setBadge('tasks', running);
  });

  refreshLocale();
  updateActive();
  return { el, updateActive, setBadge, refreshLocale };
}