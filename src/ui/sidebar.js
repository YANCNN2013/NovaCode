import { clamp } from '../core/utils.js';

export function createSidebar(ctx) {
  const el = document.getElementById('sidebar');
  const resizer = document.getElementById('sidebar-resizer');
  const views = new Map();
  let activeId = null;
  let lastView = 'explorer';
  let hidden = false;
  const WIDTH_KEY = 'nova.sidebarWidth';

  function applyWidth(w) {
    const width = clamp(Math.round(Number(w) || 290), 190, 620);
    el.style.width = `${width}px`;
    try { localStorage.setItem(WIDTH_KEY, String(width)); } catch (_) { /* noop */ }
    return width;
  }
  try { const saved = Number(localStorage.getItem(WIDTH_KEY)); if (saved) applyWidth(saved); } catch (_) { /* noop */ }

  function register(id, controller) {
    views.set(id, controller);
  }

  function emit() {
    ctx.bus.emit('sidebar:changed', { activeId: hidden ? null : activeId, hidden, lastView });
  }

  function applyDom() {
    for (const [id, v] of views) {
      if (v?.rootEl) v.rootEl.classList.toggle('active', !hidden && id === activeId && !(v.disabled && v.disabled()));
    }
    document.body.classList.toggle('sidebar-hidden', hidden);
    emit();
  }

  function show(id, force = false) {
    if (!views.has(id)) return false;
    const v = views.get(id);
    if (!force && v.isAvailable && !v.isAvailable()) {
      // Views like run/debug are always available; this hook is reserved for future gating.
    }
    activeId = id;
    lastView = id;
    hidden = false;
    applyDom();
    try { views.get(id)?.onShow?.(); } catch (_) { /* noop */ }
    return true;
  }

  function hide() {
    if (activeId) lastView = activeId;
    hidden = true;
    applyDom();
  }

  function toggle(id) {
    if (!hidden && activeId === id) { hide(); return false; }
    show(id);
    return true;
  }

  function setHidden(v) {
    if (v) hide(); else show(activeId || lastView);
  }

  function isHidden() { return hidden; }
  function current() { return hidden ? null : activeId; }
  function get(id) { return views.get(id); }

  /* Resizing */
  resizer.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const startX = e.clientX;
    const startW = el.getBoundingClientRect().width;
    resizer.classList.add('dragging');
    document.body.classList.add('resizing-col');
    const onMove = (ev) => {
      const w = clamp(startW + (ev.clientX - startX), 190, 620);
      el.style.width = `${w}px`;
    };
    const onUp = () => {
      resizer.classList.remove('dragging');
      document.body.classList.remove('resizing-col');
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      applyWidth(el.getBoundingClientRect().width);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  });
  resizer.addEventListener('dblclick', () => applyWidth(290));

  return {
    register, show, hide, toggle, setHidden, isHidden, current, get,
    getActive: () => (hidden ? null : activeId),
    getLastView: () => lastView
  };
}