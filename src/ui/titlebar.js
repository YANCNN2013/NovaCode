import { icon } from '../core/icons.js';
import { escapeHtml } from '../core/utils.js';
import { logoSvg } from './logo.js';
import { THEMES } from '../editor/monaco.js';
import { t, applyI18nDom, getLocale as getLoc } from '../core/i18n.js';

export function createTitlebar(ctx) {
  const el = document.getElementById('titlebar');
  const api = window.nova;
  let openMenuId = null;
  let dropdownEl = null;
  let closeTimer = null;
  const triggers = new Map();

  const LABEL_KEYS = {
    '文件': 'menu.file', '编辑': 'menu.edit', '选择': 'menu.selection', '查看': 'menu.view', '运行': 'menu.run', '终端': 'menu.terminal', '帮助': 'menu.help',
    '新建文件': 'menu.newFile', '打开文件…': 'menu.openFile', '打开文件夹…': 'menu.openFolder', '打开示例项目': 'menu.openDemo', '关闭文件夹': 'menu.closeFolder',
    '保存': 'menu.save', '另存为…': 'menu.saveAs', '全部保存': 'menu.saveAll', '关闭编辑器': 'menu.closeEditor', '关闭所有编辑器': 'menu.closeAll',
    '设置': 'menu.settings', '退出 Nova ADE': 'menu.exit',
    '撤销': 'menu.undo', '重做': 'menu.redo', '剪切': 'menu.cut', '复制': 'menu.copy', '粘贴': 'menu.paste', '全选': 'menu.selectAll',
    '查找': 'menu.find', '替换': 'menu.replace', '切换行注释': 'menu.toggleComment', '格式化文档': 'menu.format',
    '向上添加光标': 'menu.cursorUp', '向下添加光标': 'menu.cursorDown', '添加下一个匹配项': 'menu.addNextMatch', '选择所有匹配项': 'menu.selectAllMatches', '转到行/列…': 'menu.gotoLine',
    '命令面板…': 'menu.commandPalette', '快速打开文件…': 'menu.quickOpen', '资源管理器': 'menu.explorer', '搜索': 'menu.search', '源代码管理': 'menu.scm',
    '运行和调试': 'menu.runView', '扩展': 'menu.extensions', '远程开发': 'menu.remote', '侧边栏': 'menu.sidebar', '面板': 'menu.panel',
    'Nova ADE 控制台': 'menu.aiPanel', '向右拆分编辑器': 'menu.splitRight', '最大化面板 / 还原': 'menu.maximizePanel',
    '运行当前文件': 'menu.runFile', '继续调试': 'menu.continueDebug', '开始调试': 'menu.startDebug', '停止': 'menu.stop', '重新启动调试': 'menu.restartDebug',
    '切换断点': 'menu.toggleBreakpoint', '运行自定义命令…': 'menu.runCustom',
    '新建终端': 'menu.newTerminal', '切换终端面板': 'menu.toggleTerminal', '终止当前终端': 'menu.killTerminal',
    '显示输出面板': 'menu.showOutput', '显示问题面板': 'menu.showProblems', '显示调试控制台': 'menu.showDebugConsole',
    '键盘快捷键参考': 'menu.shortcuts', '切换开发者工具': 'menu.toggleDevTools', '关于 Nova ADE': 'menu.about'
  };
  function tr(label) {
    if (label === '终端') return t('menu.terminalPanel');
    const k = LABEL_KEYS[label];
    return k ? t(k) : label;
  }

  const MENUS = [
    {
      id: 'file', label: '文件',
      build: () => [
        { label: '新建文件', shortcut: 'Ctrl+N', action: () => cmd('file.new') },
        { label: '打开文件…', shortcut: 'Ctrl+O', action: () => cmd('file.open') },
        { label: '打开文件夹…', shortcut: 'Ctrl+Shift+O', action: () => cmd('workspace.openFolderDialog') },
        { label: '打开示例项目', action: () => cmd('workspace.openDemo') },
        { label: '关闭文件夹', action: () => cmd('workspace.closeFolder'), disabled: !ctx.state.workspace },
        { separator: true },
        { label: '保存', shortcut: 'Ctrl+S', action: () => cmd('file.save'), disabled: !ctx.editor.getActiveFileEntry() },
        { label: '另存为…', shortcut: 'Ctrl+Shift+S', action: () => cmd('file.saveAs'), disabled: !ctx.editor.getActiveFileEntry() },
        { label: '全部保存', shortcut: 'Ctrl+Alt+S', action: () => cmd('file.saveAll') },
        { separator: true },
        { label: '关闭编辑器', shortcut: 'Ctrl+W', action: () => cmd('file.closeTab') },
        { label: '关闭所有编辑器', action: () => cmd('file.closeAll') },
        { separator: true },
        { label: '设置', shortcut: 'Ctrl+,', action: () => cmd('app.settings') },
        { label: 'JSON 配置中心…', labelKey: 'menu.configCenter', action: () => cmd('app.configCenter') },
        { label: '切换界面语言…', action: () => cmd('app.configLanguage') },
        { separator: true },
        { label: '退出 Nova ADE', action: () => api.window.close() }
      ]
    },
    {
      id: 'edit', label: '编辑',
      build: () => {
        const has = Boolean(ctx.editor.getActiveEditor());
        return [
          { label: '撤销', shortcut: 'Ctrl+Z', action: () => trigger('undo'), disabled: !has },
          { label: '重做', shortcut: 'Ctrl+Y', action: () => trigger('redo'), disabled: !has },
          { separator: true },
          { label: '剪切', shortcut: 'Ctrl+X', action: () => trigger('editor.action.clipboardCutAction'), disabled: !has },
          { label: '复制', shortcut: 'Ctrl+C', action: () => trigger('editor.action.clipboardCopyAction'), disabled: !has },
          { label: '粘贴', shortcut: 'Ctrl+V', action: () => trigger('editor.action.clipboardPasteAction'), disabled: !has },
          { separator: true },
          { label: '全选', shortcut: 'Ctrl+A', action: () => trigger('editor.action.selectAll'), disabled: !has },
          { separator: true },
          { label: '查找', shortcut: 'Ctrl+F', action: () => trigger('actions.find'), disabled: !has },
          { label: '替换', shortcut: 'Ctrl+H', action: () => trigger('editor.action.startFindReplaceAction'), disabled: !has },
          { separator: true },
          { label: '切换行注释', shortcut: 'Ctrl+/', action: () => trigger('editor.action.commentLine'), disabled: !has },
          { label: '格式化文档', shortcut: 'Shift+Alt+F', action: () => cmd('edit.format'), disabled: !has }
        ];
      }
    },
    {
      id: 'selection', label: '选择',
      build: () => {
        const has = Boolean(ctx.editor.getActiveEditor());
        return [
          { label: '全选', shortcut: 'Ctrl+A', action: () => trigger('editor.action.selectAll'), disabled: !has },
          { separator: true },
          { label: '向上添加光标', shortcut: 'Ctrl+Alt+↑', action: () => trigger('editor.action.insertCursorAbove'), disabled: !has },
          { label: '向下添加光标', shortcut: 'Ctrl+Alt+↓', action: () => trigger('editor.action.insertCursorBelow'), disabled: !has },
          { label: '添加下一个匹配项', shortcut: 'Ctrl+D', action: () => trigger('editor.action.addSelectionToNextFindMatch'), disabled: !has },
          { label: '选择所有匹配项', action: () => trigger('editor.action.selectHighlights'), disabled: !has },
          { separator: true },
          { label: '转到行/列…', shortcut: 'Ctrl+G', action: () => cmd('go.line.prompt'), disabled: !has }
        ];
      }
    },
    {
      id: 'view', label: '查看',
      build: () => {
        const cur = ctx.sidebar.current();
        const aiOpen = Boolean(ctx.ai?.isOpen?.());
        const panelVisible = Boolean(ctx.panel?.isVisible?.());
        return [
          { label: '命令面板…', shortcut: 'Ctrl+Shift+P', action: () => cmd('view.commandPalette') },
          { label: '快速打开文件…', shortcut: 'Ctrl+P', action: () => cmd('view.quickOpen') },
          { separator: true },
          { label: 'ADE 任务', shortcut: 'Ctrl+Shift+T', checked: cur === 'tasks', action: () => ctx.sidebar.toggle('tasks') },
          { label: '资源管理器', shortcut: 'Ctrl+Shift+E', checked: cur === 'explorer', action: () => ctx.sidebar.toggle('explorer') },
          { label: '搜索', shortcut: 'Ctrl+Shift+F', checked: cur === 'search', action: () => ctx.sidebar.toggle('search') },
          { label: '源代码管理', shortcut: 'Ctrl+Shift+G', checked: cur === 'scm', action: () => ctx.sidebar.toggle('scm') },
          { label: '运行和调试', shortcut: 'Ctrl+Shift+D', checked: cur === 'run', action: () => ctx.sidebar.toggle('run') },
          { label: '扩展', shortcut: 'Ctrl+Shift+X', checked: cur === 'extensions', action: () => ctx.sidebar.toggle('extensions') },
          { label: '远程开发', checked: cur === 'remote', action: () => ctx.sidebar.toggle('remote') },
          { separator: true },
          { label: '侧边栏', shortcut: 'Ctrl+B', checked: !ctx.sidebar.isHidden(), action: () => cmd('view.toggleSidebar') },
          { label: '面板', shortcut: 'Ctrl+J', checked: panelVisible, action: () => cmd('view.togglePanel') },
          { label: '终端', shortcut: 'Ctrl+`', checked: panelVisible && ctx.panel?.getActiveTab?.() === 'terminal', action: () => cmd('terminal.toggle') },
          { label: 'Nova ADE 控制台', shortcut: 'Ctrl+Shift+A', checked: aiOpen, action: () => cmd('ai.toggle'), disabled: ctx.state.modules.ai === false },
          { separator: true },
          { label: '向右拆分编辑器', shortcut: 'Ctrl+\\', action: () => cmd('view.splitEditor') },
          { label: '最大化面板 / 还原', action: () => cmd('view.maximizePanel'), disabled: !ctx.panel?.isVisible?.() },
          { separator: true },
          ...THEMES.map((th) => ({
            label: `${t('menu.themePrefix')}${th.name}`,
            checked: ctx.state.settings.theme === th.id,
            action: async () => {
              await ctx.updateSettings({ theme: th.id, accent: th.defaultAccent });
              ctx.overlays.toast(`已切换到主题 ${th.name}`, 'success', { timeout: 1500, record: false });
            }
          }))
        ];
      }
    },
    {
      id: 'run', label: '运行',
      build: () => {
        const dbg = ctx.runView?.getRunState?.() || {};
        return [
          { label: '运行当前文件', shortcut: 'Ctrl+F5', action: () => cmd('run.runFile') },
          { label: dbg.debugActive ? '继续调试' : '开始调试', shortcut: 'F5', action: () => cmd('debug.start') },
          { label: '停止', shortcut: 'Shift+F5', action: () => cmd('run.stop'), disabled: !dbg.running },
          { separator: true },
          { label: '重新启动调试', shortcut: 'Ctrl+Shift+F5', action: () => cmd('debug.restart'), disabled: !dbg.debugActive },
          { label: '切换断点', shortcut: 'F9', action: () => cmd('debug.toggleBreakpoint') },
          { separator: true },
          { label: '运行自定义命令…', action: () => cmd('run.command') }
        ];
      }
    },
    {
      id: 'terminal', label: '终端',
      build: () => [
        { label: '新建终端', shortcut: 'Ctrl+Shift+`', action: () => cmd('terminal.new') },
        { label: '切换终端面板', shortcut: 'Ctrl+`', action: () => cmd('terminal.toggle') },
        { label: '运行当前文件', shortcut: 'Ctrl+F5', action: () => cmd('run.runFile') },
        { separator: true },
        { label: '终止当前终端', action: () => cmd('terminal.killActive') },
        { label: '显示输出面板', action: () => ctx.panel.show('output') },
        { label: '显示问题面板', action: () => ctx.panel.show('problems') },
        { label: '显示调试控制台', action: () => ctx.panel.show('debug') }
      ]
    },
    {
      id: 'help', label: '帮助',
      build: () => [
        { label: '键盘快捷键参考', action: () => showShortcuts() },
        { label: '打开示例项目', action: () => cmd('workspace.openDemo') },
        { label: '设置', shortcut: 'Ctrl+,', action: () => cmd('app.settings') },
        { separator: true },
        { label: '切换开发者工具', shortcut: 'Ctrl+Shift+I', action: () => api.window.toggleDevTools() },
        { label: '关于 Nova ADE', action: () => showAbout() }
      ]
    }
  ];

  /* ----------------------------- DOM ----------------------------- */
  el.innerHTML = `
    <div class="titlebar-left">
      <button class="brand" data-brand data-i18n-title="titlebar.brand" title="Nova ADE · 点击打开命令面板" aria-label="Nova ADE">${logoSvg(23)}<span class="brand-wordmark">ADE</span></button>
      <nav class="menubar" aria-label="主菜单">
        ${MENUS.map((m) => `<button class="menu-trigger" data-menu="${m.id}" aria-haspopup="true" aria-expanded="false">${escapeHtml(tr(m.label))}</button>`).join('')}
      </nav>
    </div>
    <div class="titlebar-center">
      <button class="command-center" data-command-center data-i18n-title="titlebar.commandCenter" title="搜索文件、运行命令（Ctrl+P / Ctrl+Shift+P）">
        ${icon('Search', 13)}
        <span class="cc-text" data-role="cc-text"></span>
        <span class="kbd">Ctrl</span><span class="kbd">K</span>
      </button>
    </div>
    <div class="titlebar-right">
      <button class="ai-toggle-pill" data-ai-toggle title="打开 / 关闭 Nova ADE 智能体控制台（Ctrl+Shift+A）">${icon('Bot', 13)} <span>Nova ADE</span></button>
      <div class="window-controls">
        <button class="win-btn" data-win="min" title="最小化" aria-label="最小化">${icon('Minus', 15)}</button>
        <button class="win-btn" data-win="max" title="最大化" aria-label="最大化">${icon('Square', 12)}</button>
        <button class="win-btn close" data-win="close" title="关闭" aria-label="关闭">${icon('X', 15)}</button>
      </div>
    </div>`;

  for (const t of el.querySelectorAll('.menu-trigger')) triggers.set(t.dataset.menu, t);

  function refreshCenter() {
    const txt = el.querySelector('[data-role="cc-text"]');
    if (!txt) return;
    const ws = ctx.state.workspace;
    const hint = getLoc() === 'zh-CN' ? '搜索文件、运行命令' : t('titlebar.commandCenter');
    txt.innerHTML = ws
      ? `<span class="cc-workspace">${escapeHtml(ws.name)}</span><span class="cc-sep">—</span>${escapeHtml(hint)}`
      : escapeHtml(t('titlebar.commandCenter'));
  }

  /* ----------------------------- Menu logic ----------------------------- */
  function closeMenu() {
    if (!openMenuId && !dropdownEl) return;
    for (const t of triggers.values()) { t.classList.remove('open'); t.setAttribute('aria-expanded', 'false'); }
    if (dropdownEl) dropdownEl.remove();
    dropdownEl = null;
    openMenuId = null;
  }
  function clearCloseTimer() { if (closeTimer) { clearTimeout(closeTimer); closeTimer = null; } }

  function openMenu(menuId, triggerEl, focusFirst = false) {
    clearCloseTimer();
    const menu = MENUS.find((m) => m.id === menuId);
    if (!menu) return;
    closeMenu();
    const items = menu.build().map((it) => {
      if (it.separator || it.labelKey) return it;
      if (it.label && it.label.startsWith(t('menu.themePrefix'))) return it;
      const translated = tr(it.label);
      return translated === it.label ? it : { ...it, label: translated };
    });
    openMenuId = menuId;
    triggerEl.classList.add('open');
    triggerEl.setAttribute('aria-expanded', 'true');
    const dd = document.createElement('div');
    dd.className = 'menu-dropdown';
    dd.setAttribute('role', 'menu');
    dd.dataset.menu = menuId;
    dd.innerHTML = items.map((it, i) => {
      if (it.separator) return `<div class="menu-sep"></div>`;
      const labelText = it.labelKey ? t(it.labelKey) : (it.uiKey ? tr(it.label) : it.label);
      return `<button class="menu-item ${it.danger ? 'danger' : ''}" data-menu-idx="${i}" role="menuitem" ${it.disabled ? 'disabled' : ''}>
        <span class="mi-check">${it.checked ? icon('Check', 13) : ''}</span>
        <span class="mi-label">${escapeHtml(labelText)}</span>
        ${it.shortcut ? `<span class="mi-shortcut">${escapeHtml(it.shortcut)}</span>` : ''}
      </button>`;
    }).join('');
    document.body.appendChild(dd);
    const rect = triggerEl.getBoundingClientRect();
    const ddRect = dd.getBoundingClientRect();
    const left = Math.max(6, Math.min(rect.left, window.innerWidth - ddRect.width - 6));
    dd.style.left = `${left}px`;
    dd.style.top = `${rect.bottom + 3}px`;
    dropdownEl = dd;

    dd.addEventListener('click', (e) => {
      const itemEl = e.target.closest('.menu-item');
      if (!itemEl || itemEl.disabled) return;
      const item = items[Number(itemEl.dataset.menuIdx)];
      if (!item) return;
      closeMenu();
      Promise.resolve().then(() => item.action?.()).catch((err) => ctx.overlays.toast(err?.message || String(err), 'error'));
    });
    dd.addEventListener('keydown', (e) => {
      const enabled = [...dd.querySelectorAll('.menu-item:not([disabled])')];
      const idx = enabled.indexOf(document.activeElement);
      if (e.key === 'ArrowDown') { e.preventDefault(); enabled[(idx + 1 + enabled.length) % enabled.length]?.focus(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); enabled[(idx - 1 + enabled.length) % enabled.length]?.focus(); }
      else if (e.key === 'Escape') { e.preventDefault(); closeMenu(); triggerEl.focus(); }
      else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        e.preventDefault();
        const curIdx = MENUS.findIndex((m) => m.id === menuId);
        const next = MENUS[(curIdx + (e.key === 'ArrowRight' ? 1 : -1) + MENUS.length) % MENUS.length];
        openMenu(next.id, triggers.get(next.id), true);
        dd.querySelector('.menu-item:not([disabled])')?.focus();
      }
    });
    if (focusFirst) dd.querySelector('.menu-item:not([disabled])')?.focus();
  }

  function toggleMenu(menuId) {
    if (openMenuId === menuId) closeMenu();
    else openMenu(menuId, triggers.get(menuId));
  }

  for (const [id, t] of triggers) {
    t.addEventListener('click', (e) => { e.stopPropagation(); toggleMenu(id); });
    t.addEventListener('pointerenter', () => { if (openMenuId && openMenuId !== id) openMenu(id, t); });
  }
  document.addEventListener('pointerdown', (e) => {
    if (!openMenuId) return;
    if (e.target.closest('.menu-dropdown') || e.target.closest('.menu-trigger')) return;
    closeMenu();
  }, true);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && openMenuId) { closeMenu(); }
  });
  window.addEventListener('blur', () => closeMenu());
  window.addEventListener('resize', () => closeMenu());

  /* ----------------------------- Actions ----------------------------- */
  function cmd(id) {
    return ctx.commands.execute(id);
  }
  function trigger(actionId) {
    const ed = ctx.editor.getActiveEditor();
    if (!ed) return;
    try { ed.trigger('menu', actionId, null); ed.focus(); } catch (_) { /* noop */ }
  }

  async function showShortcuts() {
    const rows = [
      ['Ctrl+Shift+P / F1', '打开命令面板'],
      ['Ctrl+P / Ctrl+E', '快速打开文件（输入 :行号 跳转，@ 跳转符号）'],
      ['Ctrl+S / Ctrl+Shift+S / Ctrl+Alt+S', '保存 / 另存为 / 全部保存'],
      ['Ctrl+N / Ctrl+O / Ctrl+W', '新建文件 / 打开文件 / 关闭当前标签'],
      ['Ctrl+B / Ctrl+J / Ctrl+`', '切换侧边栏 / 面板 / 终端'],
      ['Ctrl+Shift+E / F / G / D / X', '资源管理器 / 搜索 / 源代码管理 / 运行调试 / 扩展'],
      ['Ctrl+Shift+T', '切换 ADE 任务列表（Ctrl+Shift+T）'],
      ['Ctrl+Shift+A', '打开 / 关闭 Nova ADE 智能体控制台'],
      ['Ctrl+\\', '拆分编辑器（主区域 / 侧区域）'],
      ['Ctrl+1 / Ctrl+2 / Ctrl+Tab', '聚焦第一 / 第二个编辑组 / 下一个标签'],
      ['Ctrl+, / Ctrl+Shift+O / Ctrl+G', '设置 / 打开文件夹 / 转到行'],
      ['Ctrl+= / Ctrl+- / Ctrl+0', '放大 / 缩小 / 重置缩放'],
      ['F5 / Shift+F5 / Ctrl+F5', '开始或继续调试 / 停止 / 运行当前文件'],
      ['F9 / F10 / F11 / Shift+F11', '切换断点 / 单步跳过 / 单步进入 / 单步跳出'],
      ['F8 / Shift+F8', '下一个 / 上一个问题'],
      ['Ctrl+F / Ctrl+H', '编辑器内查找 / 替换'],
      ['Shift+Alt+F', '格式化文档'],
      ['Ctrl+Shift+I', '切换开发者工具']
    ];
    const html = `<div style="display:grid;grid-template-columns:auto 1fr;gap:8px 16px;max-height:56vh;overflow:auto;padding-right:4px">
      ${rows.map(([k, v]) => `<span class="kbd" style="justify-content:flex-start;height:auto;padding:3px 7px;white-space:normal">${escapeHtml(k)}</span><span style="color:var(--text-muted);font-size:12.5px;line-height:1.55">${escapeHtml(v)}</span>`).join('')}
    </div>`;
    await ctx.overlays.openModal({
      title: '键盘快捷键',
      icon: 'Keyboard',
      html,
      actions: [{ label: '知道了', primary: true }],
      width: 560
    });
  }

  async function showAbout() {
    let info = ctx.state.appInfo;
    if (!info) {
      try { info = await api.app.getInfo(); ctx.state.appInfo = info; } catch (_) { info = {}; }
    }
    const html = `<div style="text-align:center;padding:6px 4px 4px">
      <div style="width:64px;height:64px;margin:0 auto 12px;border-radius:18px;display:flex;align-items:center;justify-content:center;background:linear-gradient(145deg, rgba(var(--accent-rgb),.2), rgba(34,211,238,.08));border:1px solid rgba(var(--accent-rgb),.35)">${logoSvg(38)}</div>
      <div style="font-size:18px;font-weight:750;color:var(--text-strong);letter-spacing:-.01em">Nova ADE</div>
      <div style="font-size:12px;color:var(--text-muted);margin-top:4px">版本 v${escapeHtml(info.version || '2.0.0')} · Agentic Development Environment（智能体开发环境）</div>
      <div style="font-size:12px;color:var(--text-muted);line-height:1.75;margin-top:14px;text-align:left;background:var(--bg-raised);border:1px solid var(--border-soft);border-radius:10px;padding:10px 13px">
        以任务与智能体为核心：自主规划、工具调用读写工作区、运行命令验证、时间线 / Diff / 快照回滚。内置本地轻量 LLM 与在线 API 接入，并保留 Monaco 编辑器、xterm 终端、Git、调试与 VS Code VSIX 扩展作为检查与兜底界面。<br/>
        基于 <b style="color:var(--text)">Electron + Vite + 原生 JavaScript</b> 构建。<br/>
        运行平台：${escapeHtml(info.platform || api.platform)} / ${escapeHtml(info.arch || '')} · Electron ${escapeHtml(info.electron || '')} · Chromium ${escapeHtml(info.chrome || '')}
      </div>
    </div>`;
    await ctx.overlays.openModal({
      title: '关于 Nova ADE',
      html,
      actions: [{ label: '关闭', primary: true }],
      width: 440
    });
  }

  /* ----------------------------- Other bindings ----------------------------- */
  el.querySelector('[data-brand]').addEventListener('click', () => ctx.palette.openCommands());
  el.querySelector('[data-command-center]').addEventListener('click', () => ctx.palette.openCommands());

  el.querySelector('[data-ai-toggle]').addEventListener('click', () => {
    if (ctx.state.modules.ai === false) {
      ctx.overlays.toast('Nova ADE 模块已停用，可在“扩展”中重新启用', 'info', { timeout: 2400 });
      return;
    }
    ctx.ai?.toggle?.();
  });

  el.querySelector('.window-controls').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-win]');
    if (!btn) return;
    if (btn.dataset.win === 'min') api.window.minimize();
    else if (btn.dataset.win === 'max') api.window.toggleMaximize();
    else if (btn.dataset.win === 'close') api.window.close();
  });

  el.addEventListener('dblclick', (e) => {
    if (e.target.closest('button, .menubar, .command-center, .window-controls')) return;
    api.window.toggleMaximize();
  });

  const maxBtn = el.querySelector('[data-win="max"]');
  let maximized = false;
  function applyMaxState(v) {
    maximized = Boolean(v);
    if (!maxBtn) return;
    maxBtn.innerHTML = icon(maximized ? 'Copy' : 'Square', maximized ? 13 : 12);
    maxBtn.title = maximized ? '向下还原' : '最大化';
    maxBtn.setAttribute('aria-label', maxBtn.title);
  }
  api.window.isMaximized().then(applyMaxState).catch(() => {});
  api.window.onMaximizedChange((v) => applyMaxState(v));

  function updateAi(v) {
    const pill = el.querySelector('[data-ai-toggle]');
    if (pill) {
      pill.classList.toggle('active', Boolean(v));
      pill.title = getLoc() === 'zh-CN' ? (v ? '关闭 Nova ADE 智能体控制台（Ctrl+Shift+A）' : '打开 Nova ADE 智能体控制台（Ctrl+Shift+A）') : (v ? `Close Nova ADE (Ctrl+Shift+A)` : `Open Nova ADE (Ctrl+Shift+A)`);
    }
  }
  function updateAiVisibility() {
    const pill = el.querySelector('[data-ai-toggle]');
    if (pill) pill.classList.toggle('hidden', ctx.state.modules.ai === false);
  }

  ctx.bus.on('workspace:changed', refreshCenter);
  ctx.bus.on('ai:state', (st) => updateAi(st?.open));
  ctx.bus.on('modules:changed', () => { updateAiVisibility(); if (ctx.state.modules.ai === false) updateAi(false); });

  function refreshLocale() {
    for (const [id, btn] of triggers) {
      const m = MENUS.find((x) => x.id === id);
      if (m) btn.textContent = tr(m.label);
    }
    applyI18nDom(el);
    refreshCenter();
    updateAi(ctx.ai?.isOpen?.());
    applyMaxState(maximized);
    closeMenu();
  }

  refreshCenter();
  updateAi(ctx.ai?.isOpen?.());
  updateAiVisibility();

  return { el, closeMenu, refreshCenter, refreshLocale };
}