import { icon } from '../core/icons.js';
import { escapeHtml, timeAgo } from '../core/utils.js';

export function createOverlays(ctx) {
  const toastRoot = document.getElementById('toast-root');
  const modalRoot = document.getElementById('modal-root');
  const cmRoot = document.getElementById('context-menu-root');
  let activeMenu = null;
  let activeMenuCleanup = null;
  let modalState = null;
  let notifCenter = null;
  let notifOutsideHandler = null;

  /* ----------------------------- Toasts & notifications ----------------------------- */
  const TOAST_ICONS = { info: 'Info', success: 'CircleCheck', error: 'CircleX', warning: 'AlertTriangle' };
  const TOAST_TITLES = { info: '提示', success: '成功', error: '出错了', warning: '请注意' };

  function recordNotification(message, type = 'info') {
    ctx.state.notifications.unshift({ id: `n-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, message: String(message), type, time: Date.now() });
    if (ctx.state.notifications.length > 60) ctx.state.notifications.length = 60;
    ctx.bus.emit('notifications:update');
  }

  function toast(message, type = 'info', opts = {}) {
    const msg = String(message ?? '');
    const tone = ['info', 'success', 'error', 'warning'].includes(type) ? type : 'info';
    const title = opts.title === false ? '' : (opts.title || TOAST_TITLES[tone]);
    if (opts.record !== false) recordNotification(msg, tone);
    if (opts.toast === false) return null;

    const el = document.createElement('div');
    el.className = `toast ${tone}`;
    el.setAttribute('role', 'status');
    el.innerHTML = `
      <span class="toast-icon">${icon(TOAST_ICONS[tone], 17)}</span>
      <div class="toast-body">
        ${title ? `<div class="toast-title">${escapeHtml(title)}</div>` : ''}
        <div class="toast-msg">${escapeHtml(msg)}</div>
        ${opts.actionLabel ? `<div class="toast-action"><button class="btn btn-sm btn-secondary toast-act">${escapeHtml(opts.actionLabel)}</button></div>` : ''}
      </div>
      <button class="toast-close" aria-label="关闭">${icon('X', 13)}</button>`;
    const remove = () => {
      if (!el.isConnected) return;
      el.classList.add('leaving');
      setTimeout(() => el.remove(), 190);
    };
    el.querySelector('.toast-close').addEventListener('click', remove);
    if (opts.actionLabel && typeof opts.onAction === 'function') {
      el.querySelector('.toast-act')?.addEventListener('click', () => { opts.onAction(); remove(); });
    }
    toastRoot.appendChild(el);
    const maxToasts = 5;
    while (toastRoot.children.length > maxToasts) toastRoot.firstElementChild.remove();
    const timeout = opts.timeout ?? (tone === 'error' ? 6200 : 3800);
    if (timeout > 0) setTimeout(remove, timeout);
    return el;
  }

  function closeNotificationCenter() {
    if (notifCenter) {
      notifCenter.remove();
      notifCenter = null;
    }
    if (notifOutsideHandler) {
      document.removeEventListener('pointerdown', notifOutsideHandler, true);
      notifOutsideHandler = null;
    }
  }

  function renderNotificationCenter() {
    if (!notifCenter) return;
    const list = ctx.state.notifications;
    notifCenter.innerHTML = `
      <div class="notif-head">
        <b>通知中心</b>
        <div style="display:flex;gap:2px">
          <button class="btn btn-ghost btn-xs" data-nc="clear" ${list.length ? '' : 'disabled'}>清空全部</button>
          <button class="icon-btn sm" data-nc="close" title="关闭">${icon('X', 14)}</button>
        </div>
      </div>
      <div class="notif-list">
        ${list.length ? list.map((n) => `
          <div class="notif-item">
            <span class="ni-icon ${n.type}">${icon(TOAST_ICONS[n.type] || 'Info', 14)}</span>
            <span class="ni-msg">${escapeHtml(n.message)}</span>
            <span class="ni-time">${escapeHtml(timeAgo(n.time))}</span>
          </div>`).join('') : `<div class="empty-state" style="padding:28px 14px">${icon('Bell', 26, 'empty-icon')}<span>暂无通知</span></div>`}
      </div>`;
    notifCenter.querySelector('[data-nc="close"]')?.addEventListener('click', closeNotificationCenter);
    notifCenter.querySelector('[data-nc="clear"]')?.addEventListener('click', () => {
      ctx.state.notifications = [];
      ctx.bus.emit('notifications:update');
      renderNotificationCenter();
    });
  }

  function toggleNotificationCenter() {
    if (notifCenter) {
      closeNotificationCenter();
      return;
    }
    notifCenter = document.createElement('div');
    notifCenter.className = 'notif-center';
    document.body.appendChild(notifCenter);
    renderNotificationCenter();
    setTimeout(() => {
      notifOutsideHandler = (e) => {
        if (notifCenter && !notifCenter.contains(e.target) && !e.target.closest('[data-status-action="notifications"]')) closeNotificationCenter();
      };
      document.addEventListener('pointerdown', notifOutsideHandler, true);
    }, 0);
  }

  ctx.bus.on('notifications:update', renderNotificationCenter);

  /* ----------------------------- Modal dialogs ----------------------------- */
  function closeModal(result = { id: null, value: null }) {
    if (!modalState) return;
    const { resolve, cleanup } = modalState;
    modalState = null;
    cleanup?.();
    modalRoot.innerHTML = '';
    resolve(result);
  }

  function openModal(opts = {}) {
    if (modalState) closeModal({ id: null, value: null });
    return new Promise((resolve) => {
      const buttons = (opts.buttons || opts.actions || [{ id: 'ok', label: '确定', kind: 'primary' }]).map((b, i) => ({
        id: b.id !== undefined ? b.id : (b.primary ? 'primary' : `b${i}`),
        label: b.label || '确定',
        kind: b.kind || (b.primary ? 'primary' : b.danger ? 'danger' : 'secondary')
      }));
      const cancelId = opts.cancelId === undefined ? buttons[buttons.length - 1]?.id : opts.cancelId;
      const input = opts.input || null;
      const tone = opts.tone || '';
      const iconTone = tone === 'danger' ? 'danger' : tone === 'warning' ? 'warning' : '';
      modalRoot.innerHTML = `
        <div class="modal-backdrop">
          <div class="modal" role="dialog" aria-modal="true" style="${opts.width ? `width:${opts.width}px;max-width:92vw` : ''}">
            <div class="modal-head">
              <span class="modal-icon ${iconTone}">${icon(opts.icon || (tone === 'danger' ? 'AlertTriangle' : tone === 'warning' ? 'AlertTriangle' : 'Info'), 18)}</span>
              <div class="modal-title">${escapeHtml(opts.title || 'NovaCode')}</div>
            </div>
            <div class="modal-body">
              ${opts.message || !opts.html ? `<div class="modal-msg">${escapeHtml(opts.message || '')}</div>` : ''}
              ${opts.detail ? `<div class="modal-detail">${escapeHtml(opts.detail)}</div>` : ''}
              ${opts.html ? `<div class="modal-html selectable">${opts.html}</div>` : ''}
              ${input ? (input.multiline
                ? `<textarea class="input modal-input selectable" placeholder="${escapeHtml(input.placeholder || '')}" rows="3">${escapeHtml(input.value || '')}</textarea>`
                : `<input class="input modal-input selectable" type="${input.type || 'text'}" value="${escapeHtml(input.value || '')}" placeholder="${escapeHtml(input.placeholder || '')}" spellcheck="false" />`) : ''}
            </div>
            <div class="modal-actions">
              ${buttons.map((b, i) => `<button class="btn ${b.kind === 'primary' ? 'btn-primary' : b.kind === 'danger' ? 'btn-danger' : b.kind === 'ghost' ? 'btn-ghost' : 'btn-secondary'}" data-modal-btn="${i}">${escapeHtml(b.label)}</button>`).join('')}
            </div>
          </div>
        </div>`;
      const backdrop = modalRoot.querySelector('.modal-backdrop');
      const modal = modalRoot.querySelector('.modal');
      const inputEl = modalRoot.querySelector('.modal-input');
      let settled = false;
      const finish = (id) => {
        if (settled) return;
        settled = true;
        const value = inputEl ? inputEl.value : null;
        closeModal({ id, value });
      };
      const onKey = (e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          finish(cancelId);
        } else if (e.key === 'Enter' && !(inputEl && inputEl.tagName === 'TEXTAREA' && !e.ctrlKey && !e.metaKey)) {
          if (document.activeElement && document.activeElement.tagName === 'BUTTON') return;
          e.preventDefault();
          e.stopPropagation();
          const primary = buttons.find((b) => b.kind === 'primary' || b.kind === 'danger') || buttons[0];
          finish(primary.id);
        }
      };
      document.addEventListener('keydown', onKey, true);
      const cleanup = () => document.removeEventListener('keydown', onKey, true);
      modalState = { resolve, cleanup };
      modal.querySelectorAll('[data-modal-btn]').forEach((btn) => {
        btn.addEventListener('click', () => finish(buttons[Number(btn.dataset.modalBtn)].id));
      });
      backdrop.addEventListener('pointerdown', (e) => {
        if (e.target === backdrop) finish(cancelId);
      });
      if (inputEl) {
        setTimeout(() => {
          inputEl.focus();
          if (inputEl.select && opts.input?.select !== false) inputEl.select();
        }, 20);
      } else {
        setTimeout(() => modal.querySelector('[data-modal-btn]')?.focus(), 20);
      }
    });
  }

  async function confirm(opts = {}) {
    const res = await openModal({
      title: opts.title || '确认操作',
      message: opts.message || '',
      detail: opts.detail || '',
      tone: opts.danger ? 'danger' : 'info',
      icon: opts.icon || (opts.danger ? 'AlertTriangle' : 'CircleHelp'),
      buttons: [
        { id: 'confirm', label: opts.confirmLabel || '确定', kind: opts.danger ? 'danger' : 'primary' },
        { id: 'cancel', label: opts.cancelLabel || '取消', kind: 'secondary' }
      ],
      cancelId: 'cancel'
    });
    return res.id === 'confirm';
  }

  async function choice(opts = {}) {
    const res = await openModal({
      title: opts.title || '请选择',
      message: opts.message || '',
      detail: opts.detail || '',
      tone: opts.tone || '',
      icon: opts.icon || 'CircleHelp',
      buttons: opts.buttons || [{ id: 'ok', label: '确定', kind: 'primary' }],
      cancelId: opts.cancelId === undefined ? 'cancel' : opts.cancelId
    });
    return res.id;
  }

  async function prompt(opts = {}) {
    const res = await openModal({
      title: opts.title || '输入',
      message: opts.message || '',
      detail: opts.detail || '',
      icon: opts.icon || 'Pencil',
      input: {
        value: opts.value || '',
        placeholder: opts.placeholder || '',
        multiline: Boolean(opts.multiline),
        type: opts.type || 'text',
        select: opts.select !== false
      },
      buttons: [
        { id: 'confirm', label: opts.confirmLabel || '确定', kind: 'primary' },
        { id: 'cancel', label: opts.cancelLabel || '取消', kind: 'secondary' }
      ],
      cancelId: 'cancel'
    });
    if (res.id !== 'confirm') return null;
    const value = String(res.value ?? '');
    return opts.trim === false ? value : value.trim();
  }

  async function alert(opts = {}) {
    await openModal({
      title: opts.title || 'NovaCode',
      message: opts.message || '',
      detail: opts.detail || '',
      icon: opts.icon || 'Info',
      tone: opts.tone || '',
      buttons: [{ id: 'ok', label: opts.button || '好的', kind: 'primary' }],
      cancelId: 'ok'
    });
    return true;
  }

  /* ----------------------------- Context menu ----------------------------- */
  function closeContextMenu() {
    if (activeMenuCleanup) { activeMenuCleanup(); activeMenuCleanup = null; }
    if (activeMenu) { activeMenu.remove(); activeMenu = null; }
  }

  function contextMenu(x, y, items = []) {
    closeContextMenu();
    const menu = document.createElement('div');
    menu.className = 'context-menu';
    menu.setAttribute('role', 'menu');
    const usable = items.filter((it) => it && (it.separator || it.label));
    if (!usable.length) return;
    menu.innerHTML = usable.map((it, i) => {
      if (it.separator) return `<div class="cm-sep"></div>`;
      return `<button class="cm-item ${it.danger ? 'danger' : ''}" data-cm="${i}" ${it.disabled ? 'disabled' : ''} role="menuitem">
        <span class="cm-icon">${it.icon ? icon(it.icon, 14) : ''}</span>
        <span class="cm-label">${escapeHtml(it.label)}</span>
        ${it.shortcut ? `<span class="cm-shortcut">${escapeHtml(it.shortcut)}</span>` : ''}
      </button>`;
    }).join('');
    cmRoot.appendChild(menu);
    activeMenu = menu;
    const rect = menu.getBoundingClientRect();
    const left = Math.max(6, Math.min(x, window.innerWidth - rect.width - 6));
    const top = Math.max(6, Math.min(y, window.innerHeight - rect.height - 6));
    menu.style.left = `${left}px`;
    menu.style.top = `${top}px`;

    const onPointerDown = (e) => {
      if (!menu.contains(e.target)) closeContextMenu();
    };
    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        closeContextMenu();
      }
    };
    const onScroll = () => closeContextMenu();
    setTimeout(() => {
      document.addEventListener('pointerdown', onPointerDown, true);
      document.addEventListener('keydown', onKey, true);
      window.addEventListener('blur', closeContextMenu, { once: true });
      window.addEventListener('resize', onScroll, { once: true });
    }, 0);
    activeMenuCleanup = () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('keydown', onKey, true);
      window.removeEventListener('blur', closeContextMenu);
      window.removeEventListener('resize', onScroll);
    };
    menu.querySelectorAll('[data-cm]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const item = usable[Number(btn.dataset.cm)];
        closeContextMenu();
        if (item && typeof item.action === 'function') {
          Promise.resolve(item.action()).catch((err) => toast(err?.message || String(err), 'error'));
        }
      });
    });
  }

  return { toast, recordNotification, confirm, choice, prompt, alert, openModal, closeModal, contextMenu, closeContextMenu, toggleNotificationCenter, closeNotificationCenter };
}