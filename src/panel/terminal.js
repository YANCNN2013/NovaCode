import { Terminal } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import { WebLinksAddon } from '@xterm/addon-web-links';
import { SearchAddon } from '@xterm/addon-search';
import '@xterm/xterm/css/xterm.css';
import { icon } from '../core/icons.js';
import { escapeHtml, basename, debounce } from '../core/utils.js';

function themeFor(themeId, accent) {
  const acc = accent || '#7c6cff';
  if (themeId === 'nova-light') {
    return {
      background: '#ffffff', foreground: '#24292f', cursor: acc, cursorAccent: '#ffffff',
      selectionBackground: 'rgba(91, 91, 214, 0.22)',
      black: '#24292f', red: '#cf222e', green: '#116329', yellow: '#9a6700', blue: '#0969da', magenta: '#8250df', cyan: '#1b7c83', white: '#6e7781',
      brightBlack: '#57606a', brightRed: '#a40e26', brightGreen: '#1a7f37', brightYellow: '#7d4e00', brightBlue: '#218bff', brightMagenta: '#a475f9', brightCyan: '#3192aa', brightWhite: '#8c959f'
    };
  }
  if (themeId === 'synthwave') {
    return {
      background: '#0d0718', foreground: '#eadcfb', cursor: '#ff4ecd', cursorAccent: '#0d0718',
      selectionBackground: 'rgba(255, 78, 205, 0.3)',
      black: '#241b38', red: '#fe4450', green: '#72f1b8', yellow: '#fede5d', blue: '#36f9f6', magenta: '#ff4ecd', cyan: '#36f9f6', white: '#eadcfb',
      brightBlack: '#5b4b7a', brightRed: '#ff7b85', brightGreen: '#9df7d0', brightYellow: '#fff08a', brightBlue: '#7dfbfc', brightMagenta: '#ff8fe3', brightCyan: '#7dfbfc', brightWhite: '#ffffff'
    };
  }
  return {
    background: '#0b0e15', foreground: '#d7dce8', cursor: acc, cursorAccent: '#0b0e15',
    selectionBackground: 'rgba(124, 108, 255, 0.32)',
    black: '#1b2130', red: '#ff6b81', green: '#3ddc97', yellow: '#f5c451', blue: '#6ea8ff', magenta: '#c792ea', cyan: '#36d6e7', white: '#d7dce8',
    brightBlack: '#5c6784', brightRed: '#ff8a9b', brightGreen: '#63f0b0', brightYellow: '#ffd66b', brightBlue: '#8db9ff', brightMagenta: '#d9a9f5', brightCyan: '#5eead4', brightWhite: '#ffffff'
  };
}

export function createTerminalManager(ctx, onStateChange) {
  const api = window.nova;
  const paneEl = document.createElement('div');
  paneEl.className = 'terminal-pane';
  paneEl.style.cssText = 'display:none;flex:1 1 auto;min-height:0;flex-direction:column;overflow:hidden;';
  paneEl.innerHTML = `
    <div class="terminal-tabs-bar" data-role="tabs">
      <div class="terminal-tabs" data-role="tabs-list" style="display:flex;align-items:center;gap:3px;flex:1 1 auto;min-width:0;overflow-x:auto;scrollbar-width:none;"></div>
      <div class="tt-actions" style="display:flex;align-items:center;gap:1px;flex:0 0 auto">
        <button class="icon-btn xs" data-term-act="new" title="新建终端 (Ctrl+Shift+\`)">${icon('Plus', 14)}</button>
        <button class="icon-btn xs" data-term-act="kill" title="终止当前终端">${icon('Square', 12)}</button>
        <button class="icon-btn xs" data-term-act="clear" title="清除终端内容">${icon('Eraser', 13)}</button>
      </div>
    </div>
    <div class="terminal-body" data-role="body">
      <div class="panel-empty" data-role="empty" style="position:absolute;inset:0;background:var(--terminal-bg)">
        ${icon('Terminal', 30, 'empty-icon')}
        <div><strong style="color:var(--text);font-weight:600">还没有打开的终端</strong><br/>在工作区目录中启动一个真实的 Shell 会话</div>
        <button class="btn btn-primary btn-sm" data-term-act="new">${icon('Plus', 14)} 新建终端</button>
      </div>
    </div>`;
  const tabsList = paneEl.querySelector('[data-role="tabs-list"]');
  const bodyEl = paneEl.querySelector('[data-role="body"]');
  const emptyEl = paneEl.querySelector('[data-role="empty"]');
  const tabsBar = paneEl.querySelector('[data-role="tabs"]');

  const terms = new Map();
  let activeId = null;
  let seq = 0;
  let fitTimer = null;

  function currentTheme() {
    return themeFor(document.documentElement.dataset.theme || 'nova-dark', ctx.state.settings.accent);
  }

  function isPaneVisible() {
    return paneEl.style.display !== 'none' && bodyEl.offsetWidth > 0 && bodyEl.offsetHeight > 0;
  }

  function fitActive() {
    const t = terms.get(activeId);
    if (!t || t.exited || !isPaneVisible()) return;
    try {
      t.fit.fit();
      if (t.term.cols > 0 && t.term.rows > 0) api.pty.resize(t.id, t.term.cols, t.term.rows);
    } catch (_) { /* noop */ }
  }
  const scheduleFit = debounce(() => fitActive(), 60);
  if (typeof ResizeObserver !== 'undefined') {
    const ro = new ResizeObserver(() => { if (isPaneVisible()) scheduleFit(); });
    ro.observe(bodyEl);
  }

  function renderTabs() {
    tabsList.innerHTML = [...terms.values()].map((t) => `<div class="terminal-tab ${t.id === activeId ? 'active' : ''} ${t.exited ? 'exited' : ''} ${t.failed ? 'exited' : ''}" data-term-id="${t.id}" title="${escapeHtml(t.tooltip || '')}">
      <span>${escapeHtml(t.title)}</span>
      <button class="tt-close" data-term-close="${t.id}" title="关闭终端">${icon('X', 11)}</button>
    </div>`).join('');
    const has = terms.size > 0;
    emptyEl.classList.toggle('hidden', has);
    tabsBar.classList.toggle('hidden', !has);
    for (const t of terms.values()) t.el.classList.toggle('active', t.id === activeId);
    const sel = tabsList.querySelector('.terminal-tab.active');
    if (sel) sel.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    onStateChange?.();
  }

  function setActive(id, focus = true) {
    if (!terms.has(id)) return;
    activeId = id;
    renderTabs();
    setTimeout(() => {
      fitActive();
      if (focus) { try { terms.get(id)?.term.focus(); } catch (_) { /* noop */ } }
    }, 30);
  }

  async function create({ forceNew = true, focus = true } = {}) {
    const ws = ctx.state.workspace;
    const cwd = ws?.path || undefined;
    const settings = ctx.state.settings;
    const id = `pending-${++seq}`;
    // Create a placeholder DOM immediately so the panel can show progress.
    const el = document.createElement('div');
    el.className = 'terminal-instance';
    bodyEl.appendChild(el);
    const term = new Terminal({
      fontSize: Number(settings.terminalFontSize) || 13,
      fontFamily: "'JetBrains Mono', 'Cascadia Code', 'Fira Code', Consolas, 'Noto Sans Mono CJK SC', monospace",
      cursorBlink: true,
      cursorStyle: 'bar',
      allowProposedApi: true,
      scrollback: 6000,
      lineHeight: 1.25,
      letterSpacing: 0,
      theme: currentTheme(),
      windowsMode: false,
      convertEol: false
    });
    const fit = new FitAddon();
    term.loadAddon(fit);
    term.loadAddon(new WebLinksAddon((event, uri) => {
      if (/^https?:\/\//i.test(uri)) api.app.openExternal(uri);
    }));
    let search = null;
    try { search = new SearchAddon(); term.loadAddon(search); } catch (_) { search = null; }
    term.open(el);
    const placeholder = {
      id, term, fit, search, el, title: `终端 ${terms.size + 1}`, tooltip: '', cwd: cwd || '', shell: '', exited: false, failed: false
    };
    terms.set(id, placeholder);
    activeId = id;
    renderTabs();
    setTimeout(() => { try { fit.fit(); } catch (_) { /* noop */ } }, 20);

    let info;
    try {
      info = await api.pty.create({ cwd, cols: term.cols || 80, rows: term.rows || 24 });
    } catch (err) {
      placeholder.failed = true;
      placeholder.exited = true;
      placeholder.title = `终端 ${seq}`;
      term.writeln(`\x1b[31m无法创建终端：${err.message || err}\x1b[0m`);
      renderTabs();
      ctx.overlays.toast(err.message || '无法创建终端', 'error');
      return placeholder;
    }
    // Re-key the placeholder to the real PTY id.
    terms.delete(id);
    placeholder.id = info.id;
    placeholder.shell = info.shell || '';
    placeholder.cwd = info.cwd || cwd || '';
    placeholder.title = `终端 ${seq}`;
    placeholder.tooltip = `${info.shell || 'shell'} · ${info.cwd || ''}`;
    terms.set(info.id, placeholder);
    if (activeId === id) activeId = info.id;
    renderTabs();
    term.onData((data) => { api.pty.write(info.id, data); });
    term.onResize(({ cols, rows }) => { api.pty.resize(info.id, cols, rows); });
    if (search) {
      // Extra search shortcut support inside terminal (Ctrl+Shift+F opens in-terminal search prompt is handled by browser find instead).
      void search;
    }
    setTimeout(() => {
      fitActive();
      if (focus) { try { term.focus(); } catch (_) { /* noop */ } }
    }, 60);
    return placeholder;
  }

  function close(id) {
    const t = terms.get(id);
    if (!t) return;
    if (!t.exited && !t.failed) { try { api.pty.kill(id); } catch (_) { /* noop */ } }
    try { t.term.dispose(); } catch (_) { /* noop */ }
    t.el.remove();
    terms.delete(id);
    if (activeId === id) {
      const next = [...terms.keys()].pop() || null;
      activeId = next;
    }
    renderTabs();
    if (activeId) setTimeout(() => fitActive(), 30);
  }

  function killActive() {
    const t = terms.get(activeId);
    if (!t || t.exited || t.failed) return;
    api.pty.kill(t.id);
  }

  function clearActive() {
    const t = terms.get(activeId);
    if (!t) return;
    try { t.term.clear(); t.term.focus(); } catch (_) { /* noop */ }
    void t;
  }

  function sendText(text) {
    const t = terms.get(activeId);
    if (!t || t.exited || t.failed) return;
    api.pty.write(t.id, text);
    t.term.focus();
  }

  function applySettings() {
    const settings = ctx.state.settings;
    const th = currentTheme();
    for (const t of terms.values()) {
      try {
        t.term.options.fontSize = Number(settings.terminalFontSize) || 13;
        t.term.options.theme = th;
      } catch (_) { /* noop */ }
      if (t.id === activeId) { t.el.classList.add('active'); }
    }
    setTimeout(() => fitActive(), 40);
  }

  /* ------------------------------ PTY events ------------------------------ */
  api.pty.onData(({ id, data }) => {
    const t = terms.get(id);
    if (t) t.term.write(data);
  });
  api.pty.onExit(({ id, exitCode, signal }) => {
    const t = terms.get(id);
    if (!t || t.exited) return;
    t.exited = true;
    try {
      t.term.writeln(`\r\n\x1b[2m[进程已退出，退出码 ${exitCode ?? '—'}${signal ? `，信号 ${signal}` : ''}]\x1b[0m`);
    } catch (_) { /* noop */ }
    t.tooltip = `${t.tooltip}（已退出）`;
    renderTabs();
  });

  /* ------------------------------ DOM events ------------------------------ */
  paneEl.addEventListener('click', (e) => {
    const act = e.target.closest('[data-term-act]');
    if (act) {
      e.stopPropagation();
      const a = act.dataset.termAct;
      if (a === 'new') ctx.panel.show('terminal', { createIfEmpty: true });
      else if (a === 'kill') killActive();
      else if (a === 'clear') clearActive();
      return;
    }
    const closeBtn = e.target.closest('[data-term-close]');
    if (closeBtn) {
      e.stopPropagation();
      close(closeBtn.dataset.termClose);
      return;
    }
    const tab = e.target.closest('.terminal-tab');
    if (tab) setActive(tab.dataset.termId);
  });
  ctx.bus.on('settings:changed', applySettings);

  function onShow() {
    if (!terms.size && ctx.state.settings.terminalAutoCreate !== false) {
      // First time the terminal panel is opened, create an interactive terminal automatically.
      create({ focus: true });
    } else {
      setTimeout(() => { fitActive(); const t = terms.get(activeId); try { t?.term.focus(); } catch (_) { /* noop */ } }, 40);
    }
  }
  function onHide() { /* terminals keep running in background */ }

  function layout() {
    if (isPaneVisible()) setTimeout(() => fitActive(), 30);
  }

  function setVisiblePane(v) {
    paneEl.style.display = v ? 'flex' : 'none';
    if (v) layout();
  }

  return {
    paneEl,
    create,
    close,
    killActive,
    clearActive,
    sendText,
    fitActive,
    applySettings,
    onShow,
    onHide,
    layout,
    setVisiblePane,
    getActiveId: () => activeId,
    getCount: () => terms.size,
    hasAny: () => terms.size > 0,
    getActiveTitle: () => terms.get(activeId)?.title || '终端'
  };
}