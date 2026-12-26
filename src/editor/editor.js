import { monaco } from './monaco.js';
import { registerSnippets } from './snippets.js';
import { icon, fileIconHtml } from '../core/icons.js';
import { detectLanguage, languageName } from '../core/languages.js';
import { escapeHtml, basename, dirname, relativePath, joinPath, clamp, debounce } from '../core/utils.js';

function pathsEqual(a, b) {
  if (!a || !b) return false;
  const na = String(a).replace(/\\/g, '/');
  const nb = String(b).replace(/\\/g, '/');
  return window.nova.platform === 'win32' ? na.toLowerCase() === nb.toLowerCase() : na === nb;
}

function pathKey(p) {
  return window.nova.platform === 'win32' ? String(p || '').replace(/\\/g, '/').toLowerCase() : String(p || '');
}

export function createEditor(ctx) {
  const api = window.nova;
  const root = document.getElementById('editor-groups');
  const openFiles = new Map();
  const pendingOpens = new Map();
  const diffTabs = new Map();
  const editors = new Map();
  const settingsTabKey = 'novacode://settings';
  let untitledSeq = 0;
  let recentFiles = [];
  let debugLocation = null;
  let settingsHandler = null;
  let initialized = false;
  const scheduleProblems = debounce(() => refreshProblems(), 180);
  const scheduleExplorerRefresh = debounce(() => ctx.explorer?.refresh?.(), 120);

  try {
    recentFiles = JSON.parse(localStorage.getItem('nova.recentFiles') || '[]').filter((x) => typeof x === 'string');
  } catch (_) { recentFiles = []; }

  function getGroup(gid) {
    return ctx.state.groups.find((g) => g.id === gid) || null;
  }

  function currentGroup() {
    return getGroup(ctx.state.activeGroupId) || ctx.state.groups[0];
  }

  function rememberRecent(path) {
    recentFiles = [path, ...recentFiles.filter((p) => p !== path)].slice(0, 40);
    try { localStorage.setItem('nova.recentFiles', JSON.stringify(recentFiles)); } catch (_) { /* noop */ }
  }

  function getRecentFiles() {
    return recentFiles.filter((p) => openFiles.has(p) || true).slice(0, 40);
  }

  function editorOptions() {
    const s = ctx.state.settings;
    const smart = ctx.state.modules.smartPair !== false;
    return {
      automaticLayout: true,
      fontSize: Number(s.fontSize) || 14,
      fontFamily: s.fontFamily || "'JetBrains Mono', Consolas, monospace",
      fontLigatures: true,
      lineHeight: Math.round((Number(s.fontSize) || 14) * 1.62),
      tabSize: Number(s.tabSize) || 2,
      insertSpaces: true,
      detectIndentation: false,
      wordWrap: s.wordWrap === 'on' ? 'on' : 'off',
      minimap: { enabled: Boolean(s.minimap), renderCharacters: false, maxColumn: 100, scale: 1, side: 'right', showSlider: 'mouseover' },
      lineNumbers: s.lineNumbers === 'relative' ? 'relative' : s.lineNumbers === 'off' ? 'off' : 'on',
      glyphMargin: true,
      folding: true,
      showFoldingControls: 'mouseover',
      lineDecorationsWidth: 12,
      lineNumbersMinChars: 4,
      renderLineHighlight: 'all',
      renderWhitespace: s.renderWhitespace || 'selection',
      bracketPairColorization: { enabled: Boolean(s.bracketPairColorization) },
      guides: { bracketPairs: 'active', indentation: true, highlightActiveIndentation: true },
      stickyScroll: { enabled: Boolean(s.stickyScroll), maxLineCount: 5 },
      smoothScrolling: true,
      cursorBlinking: 'smooth',
      cursorSmoothCaretAnimation: 'on',
      cursorWidth: 2,
      mouseWheelZoom: true,
      padding: { top: 10, bottom: 18 },
      scrollBeyondLastLine: false,
      suggest: { showStatusBar: true, preview: true, delay: 100 },
      quickSuggestions: { other: true, comments: false, strings: false },
      suggestSelection: 'first',
      acceptSuggestionOnEnter: 'on',
      tabCompletion: 'on',
      parameterHints: { enabled: true },
      formatOnPaste: true,
      autoClosingBrackets: smart ? 'languageDefined' : 'never',
      autoClosingQuotes: smart ? 'languageDefined' : 'never',
      autoSurround: smart ? 'languageDefined' : 'never',
      scrollbar: { verticalScrollbarSize: 10, horizontalScrollbarSize: 10, useShadows: false },
      overviewRulerBorder: false,
      fixedOverflowWidgets: true,
      multiCursorModifier: 'alt',
      linkedEditing: true,
      definitionLinkOpensInPeek: false,
      unicodeHighlight: { ambiguousCharacters: false, invisibleCharacters: true },
      wordBasedSuggestions: 'matchingDocuments',
      emptySelectionClipboard: true,
      copyWithSyntaxHighlighting: true
    };
  }

  function computeDirty(entry) {
    if (entry.untitled) return entry.pinnedDirty || entry.model.getValue().length > 0;
    return entry.model.getAlternativeVersionId() !== entry.savedVersionId;
  }

  function isPreviewTab(tab) {
    return Boolean(tab && tab.preview);
  }

  function activeTabOf(gid) {
    const g = getGroup(gid);
    if (!g || !g.active) return null;
    return g.tabs.find((t) => t.key === g.active) || null;
  }

  function getTabLabel(tab) {
    if (tab.type === 'settings') return { name: '设置', title: 'Nova ADE 设置', iconHtml: icon('Settings', 14, 'tab-settings-icon') };
    if (tab.type === 'diff') {
      const info = diffTabs.get(tab.key);
      const base = info ? basename(info.relPath) : 'Diff';
      if (info?.commit) {
        return { name: `${base} (${String(info.commit).slice(0, 7)})`, title: `提交 ${String(info.commit).slice(0, 7)} 对比：${info.relPath}`, iconHtml: icon('GitCompareArrows', 14) };
      }
      return { name: `${base} (${info?.staged ? '暂存' : '工作区'})`, title: info ? `Git 对比：${info.relPath}` : 'Git 对比', iconHtml: icon('GitCompareArrows', 14) };
    }
    const entry = openFiles.get(tab.key);
    if (!entry) return { name: basename(tab.key), title: tab.key, iconHtml: icon('FileText', 14) };
    return { name: entry.name, title: entry.untitled ? `${entry.name}（未保存）` : entry.path, iconHtml: fileIconHtml(entry.name, false, false, 14) };
  }

  function tabDirty(tab) {
    if (tab.type !== 'file') return false;
    const entry = openFiles.get(tab.key);
    return Boolean(entry && entry.dirty);
  }

  /* ----------------------------- Group DOM & Monaco editors ----------------------------- */
  function createGroupDom(gid) {
    const dom = document.createElement('div');
    dom.className = 'editor-group';
    dom.dataset.group = gid;
    dom.innerHTML = `
      <div class="tabs-bar">
        <div class="tabs-scroll" role="tablist"></div>
        <div class="tabs-actions">
          <button class="icon-btn sm" data-tab-action="split" title="拆分编辑器 (Ctrl+\\)">${icon('SplitSquareHorizontal', 15)}</button>
          <button class="icon-btn sm" data-tab-action="more" title="更多操作">${icon('Ellipsis', 15)}</button>
        </div>
      </div>
      <div class="breadcrumbs"></div>
      <div class="editor-stack">
        <div class="monaco-host"></div>
        <div class="diff-host hidden"></div>
        <div class="welcome-host hidden"></div>
        <div class="settings-host hidden" style="position:absolute;inset:0;min-width:0;min-height:0;"></div>
      </div>`;
    return dom;
  }

  function attachGroup(gid, dom) {
    const host = dom.querySelector('.monaco-host');
    const diffHost = dom.querySelector('.diff-host');
    const welcomeHost = dom.querySelector('.welcome-host');
    const settingsHost = dom.querySelector('.settings-host');
    const tabsScroll = dom.querySelector('.tabs-scroll');
    const breadcrumbs = dom.querySelector('.breadcrumbs');
    const actions = dom.querySelector('.tabs-actions');

    const editor = monaco.editor.create(host, { ...editorOptions(), model: null });
    const ed = {
      id: gid, dom, editor, host, diffHost, welcomeHost, settingsHost, tabsScroll, breadcrumbs, actions,
      diffEditor: null, diffContainer: null, diffBanner: null, diffOrigModel: null, diffModModel: null,
      bpCollection: editor.createDecorationsCollection([]),
      debugCollection: editor.createDecorationsCollection([]),
      currentFileKey: null, currentKind: null, pointerBound: false
    };
    editors.set(gid, ed);

    editor.onDidFocusEditorText(() => setActiveGroup(gid, false));
    editor.onDidChangeCursorPosition(() => {
      if (ctx.state.activeGroupId === gid && activeTabOf(gid)?.type === 'file') ctx.bus.emit('editor:cursor');
    });
    editor.onDidChangeCursorSelection(() => {
      if (ctx.state.activeGroupId === gid && activeTabOf(gid)?.type === 'file') ctx.bus.emit('editor:cursor');
    });
    editor.onMouseDown((e) => {
      const type = e.target && e.target.type;
      if (type === monaco.editor.MouseTargetType.GUTTER_GLYPH_MARGIN || type === monaco.editor.MouseTargetType.GUTTER_LINE_DECORATIONS) {
        const entry = ed.currentFileKey ? openFiles.get(ed.currentFileKey) : null;
        const line = e.target.position && e.target.position.lineNumber;
        const rightClick = Boolean(e.event && (e.event.rightButton || e.event.middleButton));
        if (entry && line && !entry.untitled && !rightClick) {
          if (ctx.debug && typeof ctx.debug.toggleBreakpoint === 'function') {
            ctx.debug.toggleBreakpoint(entry.path, line);
          }
        }
      }
    });
    editor.onDidChangeModel(() => {
      // Model switches are controlled by us; keep cursor status fresh.
      ctx.bus.emit('editor:cursor');
    });

    // Tab events
    tabsScroll.addEventListener('click', (e) => {
      const tabEl = e.target.closest('[data-tab-key]');
      if (!tabEl) return;
      const key = tabEl.dataset.tabKey;
      if (e.target.closest('[data-tab-close]')) {
        e.stopPropagation();
        closeTab(gid, key);
      } else {
        activateTab(gid, key, { focus: true });
      }
    });
    tabsScroll.addEventListener('dblclick', (e) => {
      const tabEl = e.target.closest('[data-tab-key]');
      if (!tabEl || e.target.closest('[data-tab-close]')) return;
      pinTab(gid, tabEl.dataset.tabKey);
    });
    tabsScroll.addEventListener('auxclick', (e) => {
      if (e.button !== 1) return;
      const tabEl = e.target.closest('[data-tab-key]');
      if (tabEl) { e.preventDefault(); closeTab(gid, tabEl.dataset.tabKey); }
    });
    tabsScroll.addEventListener('contextmenu', (e) => {
      const tabEl = e.target.closest('[data-tab-key]');
      if (!tabEl) return;
      e.preventDefault();
      showTabContextMenu(gid, tabEl.dataset.tabKey, e.clientX, e.clientY);
    });
    tabsScroll.addEventListener('wheel', (e) => {
      if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
        tabsScroll.scrollLeft += e.deltaY;
        e.preventDefault();
      }
    }, { passive: false });

    actions.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-tab-action]');
      if (!btn) return;
      const action = btn.dataset.tabAction;
      if (action === 'split') splitEditor();
      else if (action === 'merge') closeSplit();
      else if (action === 'more') showGroupMenu(gid, btn);
    });

    dom.querySelector('.editor-stack').addEventListener('pointerdown', () => {
      if (ctx.state.activeGroupId !== gid) setActiveGroup(gid, false);
    }, true);

    refreshGroupActions(gid);
    return ed;
  }

  function refreshGroupActions(gid) {
    const ed = editors.get(gid);
    if (!ed) return;
    const splitBtn = ed.actions.querySelector('[data-tab-action="split"]');
    const moreBtn = ed.actions.querySelector('[data-tab-action="more"]');
    if (splitBtn) splitBtn.title = ctx.state.groups.length > 1 ? '在另一侧打开当前文件 (Ctrl+\\)' : '拆分编辑器 (Ctrl+\\)';
    if (moreBtn) moreBtn.innerHTML = icon('Ellipsis', 15);
  }

  function disposeGroup(gid) {
    const ed = editors.get(gid);
    if (!ed) return;
    if (ed.currentFileKey) saveViewState(gid);
    try {
      ed.bpCollection?.clear();
      ed.debugCollection?.clear();
      disposeDiffModels(ed);
      ed.diffEditor?.dispose();
      ed.editor?.dispose();
    } catch (_) { /* noop */ }
    ed.dom.remove();
    editors.delete(gid);
  }

  function syncStructure() {
    const groups = ctx.state.groups;
    root.classList.toggle('split', groups.length > 1);
    groups.forEach((g, idx) => {
      let ed = editors.get(g.id);
      if (!ed) {
        const dom = createGroupDom(g.id);
        root.insertBefore(dom, root.children[idx] || null);
        ed = attachGroup(g.id, dom);
      }
      const target = root.children[idx] || null;
      if (ed.dom !== target) root.insertBefore(ed.dom, target);
    });
    for (const gid of [...editors.keys()]) {
      if (!groups.some((g) => g.id === gid)) disposeGroup(gid);
    }
    if (!groups.some((g) => g.id === ctx.state.activeGroupId)) ctx.state.activeGroupId = 'main';
    for (const [gid, ed] of editors) ed.dom.classList.toggle('focused-group', gid === ctx.state.activeGroupId);
  }

  /* ----------------------------- Tab rendering ----------------------------- */
  function renderTabs(gid) {
    const g = getGroup(gid);
    const ed = editors.get(gid);
    if (!g || !ed) return;
    ed.tabsScroll.innerHTML = g.tabs.map((tab) => {
      const info = getTabLabel(tab);
      const dirty = tabDirty(tab);
      const active = g.active === tab.key;
      return `<div class="tab ${active ? 'active' : ''} ${tab.preview ? 'preview' : ''} ${dirty ? 'dirty' : ''} ${tab.type === 'diff' ? 'diff-tab' : ''}" data-tab-key="${escapeHtml(tab.key)}" role="tab" aria-selected="${active}" title="${escapeHtml(info.title)}">
        ${info.iconHtml}
        <span class="tab-name">${escapeHtml(info.name)}</span>
        ${dirty ? `<span class="tab-dirty" title="未保存"></span>` : ''}
        <button class="tab-close" data-tab-close title="关闭 (Ctrl+W)" aria-label="关闭">${icon('X', 12)}</button>
      </div>`;
    }).join('');
    const activeEl = ed.tabsScroll.querySelector('.tab.active');
    if (activeEl) activeEl.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    refreshGroupActions(gid);
  }

  function renderBreadcrumbs(gid) {
    const g = getGroup(gid);
    const ed = editors.get(gid);
    if (!g || !ed) return;
    const tab = g.tabs.find((t) => t.key === g.active);
    if (!tab) { ed.breadcrumbs.innerHTML = ''; return; }
    const sep = `<span class="breadcrumb-sep">${icon('ChevronRight', 12)}</span>`;
    if (tab.type === 'settings') {
      ed.breadcrumbs.innerHTML = `<span class="breadcrumb-item">Nova ADE</span>${sep}<span class="breadcrumb-item">${icon('Settings', 12)} 设置</span><span class="bc-meta">用户设置 · settings.json</span>`;
      return;
    }
    if (tab.type === 'diff') {
      const info = diffTabs.get(tab.key);
      if (!info) { ed.breadcrumbs.innerHTML = ''; return; }
      const parts = info.relPath.split('/');
      if (info.commit) {
        ed.breadcrumbs.innerHTML = `<span class="breadcrumb-item">${icon('GitCompareArrows', 12)} 提交对比</span>${sep}${parts.map((p) => `<span class="breadcrumb-item">${escapeHtml(p)}</span>`).join(sep)}<span class="bc-meta"><span class="diff-badge commit">${escapeHtml(String(info.commit).slice(0, 7))}</span>${info.commitSubject ? escapeHtml(String(info.commitSubject).slice(0, 46)) : '只读对比'}</span>`;
        return;
      }
      ed.breadcrumbs.innerHTML = `<span class="breadcrumb-item">${icon('GitCompareArrows', 12)} Git 对比</span>${sep}${parts.map((p) => `<span class="breadcrumb-item">${escapeHtml(p)}</span>`).join(sep)}<span class="bc-meta"><span class="diff-badge ${info.staged ? 'staged' : ''}">${info.staged ? '已暂存' : '工作区'}</span>只读对比</span>`;
      return;
    }
    const entry = openFiles.get(tab.key);
    if (!entry) { ed.breadcrumbs.innerHTML = ''; return; }
    const ws = ctx.state.workspace;
    let html = '';
    if (entry.untitled) {
      html = `<span class="breadcrumb-item">${entry.name}</span>`;
    } else {
      const rel = relativePath(ws?.path, entry.path);
      const relDir = dirname(rel);
      const rootName = ws?.name || basename(dirname(entry.path)) || '文件';
      html += `<span class="breadcrumb-item" ${ws ? `data-bc-path="${escapeHtml(ws.path)}"` : ''}>${escapeHtml(rootName)}</span>`;
      if (relDir && relDir !== '.') {
        let acc = ws?.path || '';
        for (const part of relDir.split(/[\\/]/)) {
          acc = joinPath(acc, part);
          html += `${sep}<span class="breadcrumb-item" data-bc-path="${escapeHtml(acc)}">${escapeHtml(part)}</span>`;
        }
      }
      html += `${sep}<span class="breadcrumb-item" title="${escapeHtml(entry.path)}">${fileIconHtml(entry.name, false, false, 12)} ${escapeHtml(entry.name)}</span>`;
    }
    html += `<span class="bc-meta">${entry.dirty ? '<span class="dirty-label">● 未保存</span>' : ''}<span>${escapeHtml(languageName(entry.language))}</span><span>${entry.model.getLineCount()} 行</span></span>`;
    ed.breadcrumbs.innerHTML = html;
    ed.breadcrumbs.querySelectorAll('[data-bc-path]').forEach((el) => {
      el.addEventListener('click', () => ctx.explorer?.revealPath?.(el.dataset.bcPath, true));
    });
  }

  function saveViewState(gid) {
    const ed = editors.get(gid);
    if (!ed || !ed.currentFileKey) return;
    const entry = openFiles.get(ed.currentFileKey);
    if (entry && ed.editor.getModel() === entry.model) {
      try { entry.viewStates.set(gid, ed.editor.saveViewState()); } catch (_) { /* noop */ }
    }
  }

  function disposeDiffModels(ed) {
    if (!ed) return;
    try { if (ed.diffEditor) ed.diffEditor.setModel(null); } catch (_) { /* noop */ }
    try { ed.diffOrigModel?.dispose(); } catch (_) { /* noop */ }
    try { ed.diffModModel?.dispose(); } catch (_) { /* noop */ }
    ed.diffOrigModel = null;
    ed.diffModModel = null;
  }

  function ensureDiffEditor(ed) {
    if (ed.diffEditor) return ed.diffEditor;
    ed.diffHost.innerHTML = `<div class="diff-banner"></div><div class="diff-editor-container"></div>`;
    ed.diffBanner = ed.diffHost.querySelector('.diff-banner');
    ed.diffContainer = ed.diffHost.querySelector('.diff-editor-container');
    const s = ctx.state.settings;
    ed.diffEditor = monaco.editor.createDiffEditor(ed.diffContainer, {
      automaticLayout: true,
      fontSize: Number(s.fontSize) || 14,
      fontFamily: s.fontFamily,
      fontLigatures: true,
      renderSideBySide: true,
      readOnly: true,
      originalEditable: false,
      enableSplitViewResizing: true,
      ignoreTrimWhitespace: false,
      renderOverviewRuler: false,
      minimap: { enabled: false },
      scrollBeyondLastLine: false,
      diffAlgorithm: 'advanced',
      renderIndicators: true,
      padding: { top: 10, bottom: 14 },
      scrollbar: { verticalScrollbarSize: 10, horizontalScrollbarSize: 10, useShadows: false }
    });
    return ed.diffEditor;
  }

  function applyDecorations(ed, entry) {
    if (!ed || !entry) return;
    let lines = [];
    try { lines = ctx.debug?.getBreakpointsForFile?.(entry.path) || []; } catch (_) { lines = []; }
    ed.bpCollection.set(lines.map((line) => ({
      range: new monaco.Range(line, 1, line, 1),
      options: {
        glyphMarginClassName: 'bp-dot',
        glyphMarginHoverMessage: { value: `断点 · 第 ${line} 行（点击移除）` },
        zIndex: 10
      }
    })));
    if (debugLocation && pathsEqual(debugLocation.filePath, entry.path)) {
      const line = clamp(debugLocation.line, 1, entry.model.getLineCount());
      ed.debugCollection.set([{
        range: new monaco.Range(line, 1, line, 1),
        options: { isWholeLine: true, className: 'debug-line', glyphMarginClassName: 'debug-glyph', zIndex: 9 }
      }]);
    } else {
      ed.debugCollection.set([]);
    }
  }

  function updateGroupView(gid) {
    const g = getGroup(gid);
    const ed = editors.get(gid);
    if (!g || !ed) return;
    ed.dom.classList.toggle('focused-group', gid === ctx.state.activeGroupId);
    const tab = g.tabs.find((t) => t.key === g.active) || null;
    renderTabs(gid);
    renderBreadcrumbs(gid);

    if (!tab) {
      saveViewState(gid);
      ed.currentFileKey = null;
      ed.currentKind = null;
      ed.editor.setModel(null);
      ed.host.classList.add('hidden');
      ed.diffHost.classList.add('hidden');
      ed.settingsHost.classList.add('hidden');
      ed.welcomeHost.classList.remove('hidden');
      ctx.welcome?.render?.(ed.welcomeHost);
      return;
    }
    ed.welcomeHost.classList.add('hidden');

    if (tab.type === 'file') {
      const entry = openFiles.get(tab.key);
      if (!entry) { closeTab(gid, tab.key, { force: true }); return; }
      if (ed.currentKind !== 'file' || ed.currentFileKey !== tab.key) saveViewState(gid);
      ed.currentKind = 'file';
      ed.currentFileKey = tab.key;
      ed.diffHost.classList.add('hidden');
      ed.settingsHost.classList.add('hidden');
      ed.host.classList.remove('hidden');
      if (ed.diffEditor) {
        try { ed.diffEditor.setModel(null); } catch (_) { /* noop */ }
        disposeDiffModels(ed);
      }
      if (ed.editor.getModel() !== entry.model) {
        ed.editor.setModel(entry.model);
        const vs = entry.viewStates.get(gid);
        if (vs) { try { ed.editor.restoreViewState(vs); } catch (_) { /* noop */ } }
      }
      applyDecorations(ed, entry);
    } else if (tab.type === 'diff') {
      const info = diffTabs.get(tab.key);
      if (!info) { closeTab(gid, tab.key, { force: true }); return; }
      saveViewState(gid);
      ed.currentKind = 'diff';
      ed.currentFileKey = null;
      ed.editor.setModel(null);
      ed.host.classList.add('hidden');
      ed.settingsHost.classList.add('hidden');
      ed.diffHost.classList.remove('hidden');
      const de = ensureDiffEditor(ed);
      disposeDiffModels(ed);
      const stamp = Date.now();
      const orig = monaco.editor.createModel(info.original, info.language, monaco.Uri.parse(`nova-diff://original/${encodeURIComponent(tab.key)}/${stamp}`));
      const mod = monaco.editor.createModel(info.modified, info.language, monaco.Uri.parse(`nova-diff://modified/${encodeURIComponent(tab.key)}/${stamp}`));
      ed.diffOrigModel = orig;
      ed.diffModModel = mod;
      const badge = info.agent
        ? `<span class="diff-badge staged">ADE 变更</span>`
        : info.commit
        ? `<span class="diff-badge commit">提交 ${escapeHtml(String(info.commit).slice(0, 7))}</span>`
        : `<span class="diff-badge ${info.staged ? 'staged' : ''}">${info.staged ? '已暂存' : '工作区'}</span>`;
      const statusBadge = info.fileStatus ? `<span class="diff-status-badge" title="该文件在此提交中的变更类型">${escapeHtml(info.fileStatus)}</span>` : '';
      const sideNote = info.agent ? '左侧为任务开始前 · 右侧为智能体修改后' : (info.commit ? '左侧为父提交版本 · 右侧为该提交中的版本' : '左侧为改动前 · 右侧为改动后');
      ed.diffBanner.innerHTML = `${badge}${statusBadge}<strong>${escapeHtml(info.relPath)}</strong><span>${icon('ArrowLeft', 12)} ${sideNote} ${icon('ArrowRight', 12)}</span><span style="margin-left:auto" class="muted">只读对比视图</span>`;
      de.setModel({ original: orig, modified: mod });
      requestAnimationFrame(() => { try { de.layout(); } catch (_) { /* noop */ } });
    } else if (tab.type === 'settings') {
      saveViewState(gid);
      ed.currentKind = 'settings';
      ed.currentFileKey = null;
      ed.editor.setModel(null);
      ed.host.classList.add('hidden');
      ed.diffHost.classList.add('hidden');
      ed.welcomeHost.classList.add('hidden');
      ed.settingsHost.classList.remove('hidden');
      ctx.settingsView?.render?.(ed.settingsHost);
    }
  }

  function updateAllGroupDecorations() {
    for (const ed of editors.values()) {
      if (ed.currentKind === 'file' && ed.currentFileKey) {
        const entry = openFiles.get(ed.currentFileKey);
        if (entry) applyDecorations(ed, entry);
      }
    }
  }

  /* ----------------------------- Active state & focus ----------------------------- */
  function setActiveGroup(gid, emit = true) {
    if (!getGroup(gid)) return;
    if (ctx.state.activeGroupId === gid) return;
    saveViewState(ctx.state.activeGroupId);
    ctx.state.activeGroupId = gid;
    for (const [id, ed] of editors) ed.dom.classList.toggle('focused-group', id === gid);
    if (emit) { notifyActive(); ctx.bus.emit('editor:focus'); }
  }

  function notifyActive() {
    ctx.bus.emit('editor:active');
    updateWindowTitle();
  }

  function updateWindowTitle() {
    const g = currentGroup();
    const tab = g && g.active ? g.tabs.find((t) => t.key === g.active) : null;
    let name = 'Nova ADE';
    let dirty = false;
    if (tab) {
      const info = getTabLabel(tab);
      name = info.name;
      dirty = tabDirty(tab);
    } else if (ctx.state.workspace) {
      name = ctx.state.workspace.name;
    }
    document.title = `${dirty ? '● ' : ''}${name} — Nova ADE`;
  }

  function activateTab(gid, key, opts = {}) {
    const g = getGroup(gid);
    const ed = editors.get(gid);
    if (!g || !ed) return;
    if (!g.tabs.some((t) => t.key === key)) return;
    if (g.active === key) {
      if (opts.focus !== false) focusEditor(gid);
      return;
    }
    saveViewState(gid);
    g.active = key;
    ctx.state.activeGroupId = gid;
    updateGroupView(gid);
    for (const [id, e] of editors) e.dom.classList.toggle('focused-group', id === gid);
    notifyActive();
    if (opts.focus !== false) focusEditor(gid, key);
  }

  function focusEditor(gid, key) {
    const g = getGroup(gid);
    const ed = editors.get(gid);
    if (!g || !ed) return;
    const tab = g.tabs.find((t) => t.key === (key || g.active));
    if (tab && tab.type === 'file') {
      setTimeout(() => { try { ed.editor.focus(); } catch (_) { /* noop */ } }, 0);
    }
  }

  function pinTab(gid, key) {
    const g = getGroup(gid);
    const tab = g?.tabs.find((t) => t.key === key);
    if (tab && tab.preview) {
      tab.preview = false;
      renderTabs(gid);
    }
  }

  /* ----------------------------- Entry lifecycle ----------------------------- */
  function createEntryFromContent(path, content, opts = {}) {
    const name = opts.name || basename(path);
    const language = opts.language || detectLanguage(name, ctx.state.modules);
    const uri = opts.untitled ? monaco.Uri.parse(`untitled:///${encodeURIComponent(name)}-${Date.now()}`) : monaco.Uri.file(path);
    let model = monaco.editor.getModel(uri);
    if (model) {
      model.setValue(content);
      monaco.editor.setModelLanguage(model, language);
    } else {
      model = monaco.editor.createModel(content, language, uri);
    }
    const s = ctx.state.settings;
    model.updateOptions({ tabSize: Number(s.tabSize) || 2, insertSpaces: true });
    const entry = {
      key: opts.key || path,
      path: opts.untitled ? null : path,
      name,
      language,
      model,
      untitled: Boolean(opts.untitled),
      pinnedDirty: Boolean(opts.pinnedDirty),
      dirty: false,
      savedVersionId: opts.untitled ? model.getAlternativeVersionId() - 1 : model.getAlternativeVersionId(),
      viewStates: new Map(),
      changeSub: null,
      autoSaveTimer: null,
      suppress: false
    };
    entry.dirty = computeDirty(entry);
    openFiles.set(entry.key, entry);
    entry.changeSub = model.onDidChangeContent(() => handleModelChange(entry));
    return entry;
  }

  function disposeEntry(entry) {
    if (!entry) return;
    if (entry.autoSaveTimer) clearTimeout(entry.autoSaveTimer);
    try { entry.changeSub?.dispose(); } catch (_) { /* noop */ }
    for (const ed of editors.values()) {
      if (ed.editor.getModel() === entry.model) ed.editor.setModel(null);
    }
    try { entry.model.dispose(); } catch (_) { /* noop */ }
    openFiles.delete(entry.key);
  }

  function isKeyReferenced(key) {
    return ctx.state.groups.some((g) => g.tabs.some((t) => t.key === key));
  }

  function gcEntry(key) {
    if (isKeyReferenced(key)) return;
    const entry = openFiles.get(key);
    if (entry) disposeEntry(entry);
  }

  function handleModelChange(entry) {
    if (entry.suppress) return;
    for (const g of ctx.state.groups) {
      for (const tab of g.tabs) {
        if (tab.key === entry.key && tab.preview) tab.preview = false;
      }
    }
    const nextDirty = computeDirty(entry);
    if (nextDirty !== entry.dirty) {
      entry.dirty = nextDirty;
      for (const g of ctx.state.groups) {
        if (g.tabs.some((t) => t.key === entry.key)) { renderTabs(g.id); renderBreadcrumbs(g.id); }
      }
    }
    notifyActive();
    scheduleAutoSave(entry);
  }

  function scheduleAutoSave(entry) {
    if (entry.autoSaveTimer) clearTimeout(entry.autoSaveTimer);
    const mode = ctx.state.settings.autoSave;
    if (entry.untitled || mode !== 'afterDelay' || !entry.dirty) return;
    const delay = clamp(Number(ctx.state.settings.autoSaveDelay) || 1000, 300, 10000);
    entry.autoSaveTimer = setTimeout(() => {
      entry.autoSaveTimer = null;
      if (entry.dirty && openFiles.has(entry.key)) saveFile(entry.key, { auto: true, silent: true }).catch(() => {});
    }, delay);
  }

  function findEditorShowingEntry(entry) {
    for (const ed of editors.values()) {
      if (ed.currentKind === 'file' && ed.currentFileKey === entry.key) return ed;
    }
    for (const [gid, ed] of editors) {
      const g = getGroup(gid);
      if (g && g.tabs.some((t) => t.key === entry.key)) return ed;
    }
    return null;
  }

  async function refreshEntryFromDisk(entry, { silent = false } = {}) {
    if (!entry || entry.untitled) return false;
    let content;
    try { content = await api.fs.readFile(entry.path); } catch (_) { return false; }
    if (entry.model.getValue() === content) return false;
    const states = new Map(entry.viewStates);
    entry.suppress = true;
    try {
      entry.model.pushEditOperations(null, [{ range: entry.model.getFullModelRange(), text: content }], () => null);
      entry.model.pushStackElement();
    } finally {
      entry.suppress = false;
    }
    entry.savedVersionId = entry.model.getAlternativeVersionId();
    entry.dirty = false;
    for (const gid of states.keys()) {
      const ed = editors.get(gid);
      if (ed && ed.currentFileKey === entry.key) { try { ed.editor.restoreViewState(states.get(gid)); } catch (_) { /* noop */ } }
    }
    for (const g of ctx.state.groups) {
      if (g.tabs.some((t) => t.key === entry.key)) { renderTabs(g.id); renderBreadcrumbs(g.id); }
    }
    notifyActive();
    if (!silent) ctx.overlays.toast(`已从磁盘重新加载 ${entry.name}`, 'info', { timeout: 2000 });
    return true;
  }

  /* ----------------------------- Opening files & tabs ----------------------------- */
  function insertTab(gid, tab, { replacePreview = true } = {}) {
    const g = getGroup(gid);
    if (!g) return false;
    const existing = g.tabs.find((t) => t.key === tab.key);
    if (existing) return false;
    const activeIdx = g.tabs.findIndex((t) => t.key === g.active);
    if (replacePreview && activeIdx >= 0 && g.tabs[activeIdx].preview) {
      const old = g.tabs[activeIdx];
      saveViewState(gid);
      g.tabs.splice(activeIdx, 1, tab);
      if (old.key !== tab.key && old.type === 'file') gcEntry(old.key);
      if (old.key !== tab.key && old.type === 'diff') {
        const still = isKeyReferenced(old.key);
        if (!still) diffTabs.delete(old.key);
      }
    } else {
      g.tabs.push(tab);
    }
    return true;
  }

  function chooseTargetGroup(preferred) {
    if (preferred && getGroup(preferred)) return preferred;
    return currentGroup().id;
  }

  async function openFile(filePath, opts = {}) {
    if (!filePath) return null;
    // Serialize concurrent opens for the same path (e.g. demo auto-open racing a quick-open action)
    // so Monaco never attempts to create the same model URI twice. Keys are canonicalized because
    // Windows callers may mix "\" and "/" separators for the same file.
    const pkey = pathKey(filePath);
    while (pendingOpens.has(pkey)) {
      try { await pendingOpens.get(pkey); } catch (_) { /* previous attempt failed; try again */ }
    }
    const pending = openFileImpl(filePath, opts).finally(() => {
      if (pendingOpens.get(pkey) === pending) pendingOpens.delete(pkey);
    });
    pendingOpens.set(pkey, pending);
    return pending;
  }

  async function openFileImpl(filePath, opts = {}) {
    if (!filePath) return null;
    // Reuse the tab/entry already holding this file even if the separator style differs.
    const existingEntry = [...openFiles.values()].find((e) => e.path && pathsEqual(e.path, filePath));
    const key = existingEntry ? existingEntry.key : filePath;
    let gid = chooseTargetGroup(opts.groupId);
    const explicitGroup = Boolean(opts.groupId);
    let g = getGroup(gid);
    const targetTab = g.tabs.find((t) => t.key === key);

    if (targetTab) {
      ctx.state.activeGroupId = gid;
      activateTab(gid, key, { focus: opts.focus !== false });
      if (opts.line) revealInEntry(openFiles.get(key), gid, opts);
      else if (opts.focus !== false) focusEditor(gid);
      rememberRecent(key);
      return openFiles.get(key);
    }

    // If already open elsewhere and no explicit split target was requested, focus it there.
    if (!explicitGroup) {
      const other = ctx.state.groups.find((x) => x.tabs.some((t) => t.key === key));
      if (other) {
        ctx.state.activeGroupId = other.id;
        activateTab(other.id, key, { focus: opts.focus !== false });
        if (opts.line) revealInEntry(openFiles.get(key), other.id, opts);
        else if (opts.focus !== false) focusEditor(other.id);
        rememberRecent(key);
        return openFiles.get(key);
      }
    }

    // Explicit side group that does not exist yet: create it.
    if (gid === 'side' && !getGroup('side')) {
      ensureSideGroup();
      gid = 'side';
      g = getGroup('side');
    }

    let entry = openFiles.get(key);
    if (!entry) {
      let content;
      try {
        content = await api.fs.readFile(key);
      } catch (err) {
        ctx.overlays.toast(err.message || `无法打开文件：${basename(key)}`, 'error');
        return null;
      }
      entry = createEntryFromContent(key, content);
    }

    const preview = opts.preview === true;
    insertTab(gid, { key, type: 'file', preview }, { replacePreview: true });
    ctx.state.activeGroupId = gid;
    saveViewState(gid);
    g = getGroup(gid);
    g.active = key;
    updateGroupView(gid);
    for (const [id, e] of editors) e.dom.classList.toggle('focused-group', id === gid);
    notifyActive();
    rememberRecent(key);
    applyRevealOrFocus(entry, gid, opts);
    ctx.bus.emit('editor:opened', entry);
    return entry;
  }

  function applyRevealOrFocus(entry, gid, opts) {
    if (opts && opts.line) revealInEntry(entry, gid, opts);
    else if (!opts || opts.focus !== false) focusEditor(gid);
  }

  function revealInEntry(entry, gid, opts = {}) {
    const ed = editors.get(gid);
    const g = getGroup(gid);
    if (!ed || !entry || g.active !== entry.key) return;
    const model = entry.model;
    const line = clamp(Number(opts.line) || 1, 1, model.getLineCount());
    const maxCol = model.getLineMaxColumn(line);
    const col = clamp(Number(opts.column) || 1, 1, maxCol);
    let endCol = col;
    if (opts.endColumn) {
      endCol = clamp(Number(opts.endColumn) - 1, col, maxCol);
    } else if (opts.selectLine) {
      endCol = maxCol;
    }
    try {
      if (opts.column || opts.selectLine) {
        ed.editor.setSelection(new monaco.Selection(line, col, line, endCol));
      } else {
        ed.editor.setPosition({ lineNumber: line, column: 1 });
      }
      ed.editor.revealLineInCenterIfOutsideViewport(line, monaco.editor.ScrollType.Smooth);
      if (opts.focus !== false) ed.editor.focus();
    } catch (_) { /* noop */ }
  }

  async function revealLocation(filePath, opts = {}) {
    const groupWith = ctx.state.groups.find((g) => g.tabs.some((t) => t.key === filePath));
    let gid = groupWith ? groupWith.id : chooseTargetGroup(opts.groupId);
    if (!openFiles.has(filePath) || !groupWith) {
      const entry = await openFile(filePath, { ...opts, groupId: groupWith ? groupWith.id : gid });
      if (!entry) return;
      gid = groupWith ? groupWith.id : (editors.get(gid)?.currentFileKey === filePath ? gid : ctx.state.activeGroupId);
    } else {
      ctx.state.activeGroupId = gid;
      activateTab(gid, filePath, { focus: false });
    }
    // Locate the group actually showing the file now.
    for (const [id, ed] of editors) {
      if (ed.currentKind === 'file' && ed.currentFileKey === filePath) gid = id;
    }
    const g = getGroup(gid);
    if (g && g.active !== filePath) { saveViewState(gid); g.active = filePath; updateGroupView(gid); }
    const entry = openFiles.get(filePath);
    revealInEntry(entry, gid, { ...opts, focus: opts.focus !== false });
    ctx.state.activeGroupId = gid;
    for (const [id, e] of editors) e.dom.classList.toggle('focused-group', id === gid);
    notifyActive();
  }

  async function openDiff({ relPath, staged = false, commit = null, oldPath = null, commitSubject = '', fileStatus = '' }) {
    const ws = ctx.state.workspace;
    if (!ws) return;
    let data;
    try {
      if (commit) data = await api.git.commitDiff(ws.path, commit, relPath, oldPath || null);
      else data = await api.git.diff(ws.path, relPath, staged);
    } catch (err) {
      ctx.overlays.toast(err.message || '无法获取文件差异', 'error');
      return;
    }
    const key = commit ? `diff://commit/${commit}/${relPath}` : `diff://${staged ? 'staged' : 'work'}/${relPath}`;
    diffTabs.set(key, {
      key, relPath, staged, commit: commit || null, oldPath: oldPath || null, commitSubject: commitSubject || '', fileStatus: fileStatus || '',
      language: detectLanguage(relPath, ctx.state.modules),
      original: data.original || '',
      modified: data.modified || ''
    });
    let gid = currentGroup().id;
    let g = getGroup(gid);
    let existingTab = g.tabs.find((t) => t.key === key);
    if (!existingTab) {
      const other = ctx.state.groups.find((x) => x.tabs.some((t) => t.key === key));
      if (other) { gid = other.id; g = other; }
    }
    if (!g.tabs.some((t) => t.key === key)) {
      insertTab(gid, { key, type: 'diff', preview: false }, { replacePreview: true });
    }
    saveViewState(gid);
    g.active = key;
    ctx.state.activeGroupId = gid;
    updateGroupView(gid);
    for (const [id, e] of editors) e.dom.classList.toggle('focused-group', id === gid);
    notifyActive();
  }

  function openRawDiff({ relPath, original = '', modified = '', taskTitle = '' } = {}) {
    const key = `diff://ade/${relPath || 'change'}`;
    diffTabs.set(key, {
      key, relPath: relPath || 'change', staged: false, commit: null, oldPath: null,
      commitSubject: taskTitle || '', fileStatus: '', agent: true,
      language: detectLanguage(relPath || 'change'),
      original, modified
    });
    let gid = currentGroup().id;
    let g = getGroup(gid);
    const existingTab = g.tabs.find((t) => t.key === key);
    if (!existingTab) {
      insertTab(gid, { key, type: 'diff', preview: false }, { replacePreview: true });
    }
    saveViewState(gid);
    g.active = key;
    ctx.state.activeGroupId = gid;
    updateGroupView(gid);
    for (const [id, e] of editors) e.dom.classList.toggle('focused-group', id === gid);
    notifyActive();
  }

  function openUntitled(language = 'plaintext') {
    untitledSeq += 1;
    const name = `Untitled-${untitledSeq}`;
    const key = `untitled:${name}-${Date.now()}`;
    const entry = createEntryFromContent(key, '', { name, language, untitled: true, key, pinnedDirty: true });
    entry.dirty = true;
    const gid = currentGroup().id;
    const g = getGroup(gid);
    insertTab(gid, { key, type: 'file', preview: false }, { replacePreview: true });
    saveViewState(gid);
    g.active = key;
    updateGroupView(gid);
    notifyActive();
    focusEditor(gid);
    ctx.bus.emit('editor:opened', entry);
    return entry;
  }

  function openSettings() {
    const gid = currentGroup().id;
    const g = getGroup(gid);
    if (!g.tabs.some((t) => t.key === settingsTabKey)) {
      insertTab(gid, { key: settingsTabKey, type: 'settings', preview: false }, { replacePreview: true });
    }
    saveViewState(gid);
    g.active = settingsTabKey;
    ctx.state.activeGroupId = gid;
    updateGroupView(gid);
    for (const [id, e] of editors) e.dom.classList.toggle('focused-group', id === gid);
    notifyActive();
  }

  /* ----------------------------- Save / close / rename ----------------------------- */
  async function runFormatOnEntry(entry) {
    if (!entry) return false;
    const ed = findEditorShowingEntry(entry);
    if (!ed) return false;
    try {
      const action = ed.editor.getAction('editor.action.formatDocument');
      if (!action) return false;
      const supported = typeof action.isSupported === 'function' ? action.isSupported() : true;
      if (!supported) return false;
      await action.run();
      return true;
    } catch (_) {
      return false;
    }
  }

  function rekeyEntry(entry, newPath, newLanguage) {
    const oldKey = entry.key;
    const oldModel = entry.model;
    const existing = openFiles.get(newPath);
    if (existing && existing !== entry) {
      // Saving over another open file: discard the older entry.
      for (const g of ctx.state.groups) g.tabs = g.tabs.filter((t) => t.key !== newPath);
      for (const g of ctx.state.groups) if (g.active === newPath) g.active = null;
      disposeEntry(existing);
    }
    const language = newLanguage || detectLanguage(newPath, ctx.state.modules);
    const newModel = monaco.editor.createModel(oldModel.getValue(), language, monaco.Uri.file(newPath));
    const s = ctx.state.settings;
    newModel.updateOptions({ tabSize: Number(s.tabSize) || 2, insertSpaces: true });
    const viewStates = entry.viewStates;
    entry.viewStates = new Map(viewStates);

    for (const g of ctx.state.groups) {
      for (const tab of g.tabs) {
        if (tab.key === oldKey) { tab.key = newPath; tab.type = 'file'; tab.preview = false; }
      }
      if (g.active === oldKey) { g.active = newPath; }
    }
    for (const [gid, ed] of editors) {
      if (ed.currentKind === 'file' && ed.currentFileKey === oldKey) {
        ed.currentFileKey = newPath;
        ed.editor.setModel(newModel);
        const vs = entry.viewStates.get(gid);
        if (vs) { try { ed.editor.restoreViewState(vs); } catch (_) { /* noop */ } }
      }
    }
    try { entry.changeSub?.dispose(); } catch (_) { /* noop */ }
    try { oldModel.dispose(); } catch (_) { /* noop */ }
    openFiles.delete(oldKey);
    entry.key = newPath;
    entry.path = newPath;
    entry.name = basename(newPath);
    entry.language = language;
    entry.model = newModel;
    entry.untitled = false;
    entry.pinnedDirty = false;
    entry.dirty = false;
    entry.savedVersionId = newModel.getAlternativeVersionId();
    entry.changeSub = newModel.onDidChangeContent(() => handleModelChange(entry));
    openFiles.set(newPath, entry);
    for (const g of ctx.state.groups) {
      if (g.tabs.some((t) => t.key === newPath) && g.active !== newPath) { renderTabs(g.id); renderBreadcrumbs(g.id); }
    }
    if (editors.has(ctx.state.activeGroupId)) updateGroupView(ctx.state.activeGroupId);
  }

  async function saveFile(key, { saveAs = false, silent = false, auto = false } = {}) {
    const entry = openFiles.get(key);
    if (!entry) return false;
    const needDialog = entry.untitled || saveAs;
    let target = entry.path;
    let formatOk = false;
    if (ctx.state.settings.formatOnSave && !auto) {
      formatOk = await runFormatOnEntry(entry);
    }
    if (needDialog) {
      const ws = ctx.state.workspace;
      const suggested = entry.untitled ? joinPath(ws?.path || '', entry.name) : entry.path;
      const chosen = await api.dialog.saveFile(suggested);
      if (!chosen) return false;
      target = chosen;
    }
    try {
      await api.fs.writeFile(target, entry.model.getValue());
    } catch (err) {
      ctx.overlays.toast(err.message || '保存失败', 'error');
      return false;
    }
    const oldKey = entry.key;
    const oldPath = entry.path;
    if (needDialog) {
      rekeyEntry(entry, target);
    } else {
      entry.savedVersionId = entry.model.getAlternativeVersionId();
      entry.dirty = false;
      for (const g of ctx.state.groups) {
        if (g.tabs.some((t) => t.key === entry.key)) { renderTabs(g.id); renderBreadcrumbs(g.id); }
      }
    }
    notifyActive();
    const targetDir = dirname(target);
    if (targetDir && ctx.state.workspace && relativePath(ctx.state.workspace.path, target) && !relativePath(ctx.state.workspace.path, target).startsWith('..')) {
      ctx.explorer?.refreshDir?.(targetDir);
    }
    ctx.scm?.scheduleRefresh?.();
    if (!silent && !auto) {
      ctx.overlays.toast(saveAs || needDialog ? `已保存到 ${basename(target)}` : `已保存 ${entry.name}`, 'success', { timeout: 1600, record: false });
    }
    if (oldKey !== entry.key) ctx.explorer?.setActiveFile?.(entry.path);
    return true;
  }

  async function saveActive(opts = {}) {
    const g = currentGroup();
    const tab = g && g.tabs.find((t) => t.key === g.active);
    if (!tab || tab.type !== 'file') return false;
    return saveFile(tab.key, opts);
  }

  async function saveAll({ silent = false, onlyAuto = false } = {}) {
    let saved = 0;
    for (const entry of [...openFiles.values()]) {
      if (onlyAuto && entry.untitled) continue;
      if (entry.dirty) {
        if (entry.untitled && onlyAuto) continue;
        const ok = await saveFile(entry.key, { silent });
        if (ok) saved++;
      }
    }
    if (!silent && !onlyAuto) ctx.overlays.toast(saved ? `已保存 ${saved} 个文件` : '没有需要保存的文件', 'info', { timeout: 1800, record: false });
    return saved;
  }

  function getDirtyFiles() {
    return [...openFiles.values()].filter((e) => e.dirty).map((e) => e.name);
  }

  function getDirtyEntries() {
    return [...openFiles.values()].filter((e) => e.dirty).map((e) => ({ name: e.name, path: e.path, untitled: Boolean(e.untitled) }));
  }

  async function confirmCloseDirty(entry) {
    const choice = await ctx.overlays.choice({
      title: '是否保存更改？',
      message: `“${entry.name}” 中有未保存的更改。`,
      detail: '如果不保存，这些更改将会丢失。',
      icon: 'AlertTriangle',
      tone: 'warning',
      buttons: [
        { id: 'save', label: '保存', kind: 'primary' },
        { id: 'discard', label: '不保存', kind: 'danger' },
        { id: 'cancel', label: '取消', kind: 'secondary' }
      ],
      cancelId: 'cancel'
    });
    if (choice === 'cancel' || choice == null) return false;
    if (choice === 'save') {
      const ok = await saveFile(entry.key);
      return ok;
    }
    return true;
  }

  async function closeTab(gid, key, { force = false } = {}) {
    const g = getGroup(gid);
    const ed = editors.get(gid);
    if (!g || !ed) return false;
    const idx = g.tabs.findIndex((t) => t.key === key);
    if (idx < 0) return true;
    const tab = g.tabs[idx];
    if (tab.type === 'file' && !force) {
      const entry = openFiles.get(key);
      if (entry && entry.dirty) {
        if (ed.currentFileKey === key) saveViewState(gid);
        const proceed = await confirmCloseDirty(entry);
        if (!proceed) return false;
      }
    }
    const wasActive = g.active === key;
    if (ed.currentFileKey === key) saveViewState(gid);
    g.tabs.splice(idx, 1);
    if (wasActive) {
      const next = g.tabs[idx] || g.tabs[idx - 1] || null;
      g.active = next ? next.key : null;
    }
    if (tab.type === 'diff') {
      if (!isKeyReferenced(key)) diffTabs.delete(key);
    } else if (tab.type === 'file') {
      gcEntry(key);
    }
    const isEmptySide = gid === 'side' && g.tabs.length === 0;
    if (isEmptySide) {
      disposeGroup(gid);
      ctx.state.groups = ctx.state.groups.filter((x) => x.id !== gid);
      ctx.state.activeGroupId = 'main';
      syncStructure();
      for (const grp of ctx.state.groups) updateGroupView(grp.id);
    } else {
      updateGroupView(gid);
    }
    notifyActive();
    return true;
  }

  async function closeActiveTab() {
    const g = currentGroup();
    if (!g || !g.active) return;
    await closeTab(g.id, g.active);
  }

  async function closeOtherTabs(gid, keepKey) {
    const g = getGroup(gid);
    if (!g) return;
    for (const tab of [...g.tabs]) {
      if (tab.key === keepKey) continue;
      const ok = await closeTab(gid, tab.key);
      if (!ok) break;
    }
    const gg = getGroup(gid);
    if (gg && gg.tabs.some((t) => t.key === keepKey)) activateTab(gid, keepKey, { focus: true });
  }

  async function closeTabsToRight(gid, key) {
    const g = getGroup(gid);
    if (!g) return;
    const idx = g.tabs.findIndex((t) => t.key === key);
    if (idx < 0) return;
    for (const tab of [...g.tabs.slice(idx + 1)]) {
      const ok = await closeTab(gid, tab.key);
      if (!ok) break;
    }
  }

  async function closeAllTabs(gid) {
    const g = getGroup(gid);
    if (!g) return;
    for (const tab of [...g.tabs]) {
      const ok = await closeTab(gid, tab.key);
      if (!ok) break;
    }
  }

  function showTabContextMenu(gid, key, x, y) {
    const g = getGroup(gid);
    const tab = g?.tabs.find((t) => t.key === key);
    if (!tab) return;
    const entry = tab.type === 'file' ? openFiles.get(key) : null;
    const isPreview = Boolean(tab.preview);
    const items = [
      { label: '关闭', icon: 'X', shortcut: 'Ctrl+W', action: () => closeTab(gid, key) },
      { label: '关闭其他', icon: 'FoldVertical', action: () => closeOtherTabs(gid, key) },
      { label: '关闭右侧标签', icon: 'ArrowRight', action: () => closeTabsToRight(gid, key) },
      { label: '关闭所有', icon: 'ListCollapse', action: () => closeAllTabs(gid) }
    ];
    if (isPreview) items.push({ separator: true }, { label: '固定标签页', icon: 'Check', action: () => pinTab(gid, key) });
    if (tab.type === 'file') {
      items.push({ separator: true },
        { label: ctx.state.groups.length === 1 ? '拆分到右侧' : '在另一侧打开', icon: 'SplitSquareHorizontal', shortcut: 'Ctrl+\\', action: () => splitOpen(key) }
      );
      items.push({ separator: true },
        { label: '复制路径', icon: 'Copy', action: async () => { if (entry?.path) { await api.clipboard.writeText(entry.path); ctx.overlays.toast('已复制文件路径', 'info', { timeout: 1500, record: false }); } }, disabled: !entry?.path },
        { label: '在文件管理器中显示', icon: 'FolderOpen', action: () => { if (entry?.path) api.fs.showInFolder(entry.path); }, disabled: !entry?.path }
      );
    } else if (tab.type === 'diff') {
      items.push({ separator: true }, { label: '刷新差异', icon: 'RefreshCw', action: async () => {
        const info = diffTabs.get(key);
        if (!info) return;
        if (info.commit) await openDiff({ relPath: info.relPath, commit: info.commit, oldPath: info.oldPath, commitSubject: info.commitSubject, fileStatus: info.fileStatus });
        else await openDiff({ relPath: info.relPath, staged: info.staged });
      } });
    }
    ctx.overlays.contextMenu(x, y, items);
  }

  function showGroupMenu(gid, anchor) {
    const rect = anchor.getBoundingClientRect();
    const g = getGroup(gid);
    const tab = g?.tabs.find((t) => t.key === g.active);
    const items = [
      { label: ctx.state.groups.length > 1 ? '在另一侧打开当前文件' : '拆分编辑器', icon: 'SplitSquareHorizontal', shortcut: 'Ctrl+\\', action: () => splitEditor(), disabled: !tab },
      { label: '关闭其他标签', icon: 'FoldVertical', action: () => tab && closeOtherTabs(gid, tab.key), disabled: !tab },
      { label: '关闭所有标签', icon: 'ListCollapse', action: () => closeAllTabs(gid), disabled: !g?.tabs.length }
    ];
    if (ctx.state.groups.length > 1) items.push({ separator: true }, { label: '合并编辑器组', icon: 'Layers', action: () => closeSplit() });
    ctx.overlays.contextMenu(rect.left, rect.bottom + 4, items);
  }

  async function handleRenamed(oldPath, newPath) {
    const affected = [];
    for (const entry of openFiles.values()) {
      if (entry.untitled || !entry.path) continue;
      if (pathsEqual(entry.path, oldPath)) affected.push({ entry, target: newPath });
      else if (isSubPath(oldPath, entry.path)) {
        const rel = relativePath(oldPath, entry.path);
        affected.push({ entry, target: joinPath(newPath, ...rel.split('/')) });
      }
    }
    for (const { entry, target } of affected) {
      rekeyEntry(entry, target);
    }
    if (ctx.state.workspace && pathsEqual(ctx.state.workspace.path, oldPath)) {
      await ctx.workspace?.openFolder?.(newPath, { silent: true });
    }
    if (affected.length) notifyActive();
  }

  function isSubPath(parent, child) {
    const p = String(parent).replace(/\\/g, '/').replace(/\/+$/, '');
    const c = String(child).replace(/\\/g, '/');
    if (window.nova.platform === 'win32') return c.toLowerCase() === p.toLowerCase() || c.toLowerCase().startsWith(`${p.toLowerCase()}/`);
    return c === p || c.startsWith(`${p}/`);
  }

  async function handleDeleted(target) {
    const toClose = [];
    for (const entry of openFiles.values()) {
      if (entry.untitled || !entry.path) continue;
      if (pathsEqual(entry.path, target) || isSubPath(target, entry.path)) toClose.push(entry.key);
    }
    for (const key of toClose) {
      for (const g of ctx.state.groups) {
        if (g.tabs.some((t) => t.key === key)) await closeTab(g.id, key, { force: true });
      }
    }
  }

  let externalReloadNotice = 0;
  async function handleExternalChange(change) {
    if (!change || !change.path) return;
    if (change.type === 'unlink' || change.type === 'unlinkDir') {
      const affected = [...openFiles.values()].filter((e) => e.path && (pathsEqual(e.path, change.path) || (change.type === 'unlinkDir' && isSubPath(change.path, e.path))));
      for (const entry of affected) {
        if (ctx.state.groups.some((g) => g.tabs.some((t) => t.key === entry.key))) {
          if (!entry.dirty) {
            // Keep tab open but show a notice; closing/dispose is unfriendly while user may recreate the file.
            if (Date.now() - externalReloadNotice > 3000) {
              externalReloadNotice = Date.now();
              ctx.overlays.toast(`${entry.name} 已在磁盘上被删除或移动`, 'warning', { timeout: 3000 });
            }
          }
        }
      }
      return;
    }
    if (change.type === 'change') {
      for (const entry of openFiles.values()) {
        if (!entry.path || !pathsEqual(entry.path, change.path)) continue;
        if (!entry.dirty) {
          await refreshEntryFromDisk(entry, { silent: true });
        } else if (Date.now() - externalReloadNotice > 3000) {
          externalReloadNotice = Date.now();
          ctx.overlays.toast(`${entry.name} 已在外部修改，已保留你当前的编辑内容`, 'warning', { timeout: 3500 });
        }
      }
    }
  }


  async function reloadCleanFiles() {
    for (const entry of [...openFiles.values()]) {
      if (!entry.path || entry.untitled || entry.dirty) continue;
      try { await refreshEntryFromDisk(entry, { silent: true }); } catch (_) { /* noop */ }
    }
  }

  /* ----------------------------- Split view ----------------------------- */
  function ensureSideGroup() {
    if (getGroup('side')) return getGroup('side');
    const side = { id: 'side', tabs: [], active: null };
    ctx.state.groups.push(side);
    syncStructure();
    return side;
  }

  async function splitEditor() {
    const active = currentGroup();
    const tab = active && active.tabs.find((t) => t.key === active.active);
    if (!tab) {
      ctx.overlays.toast('请先打开一个文件或对比视图，再拆分编辑器', 'info', { timeout: 2200, record: false });
      return;
    }
    if (ctx.state.groups.length === 1) {
      const side = ensureSideGroup();
      side.tabs.push({ ...tab, preview: false });
      side.active = tab.key;
      ctx.state.activeGroupId = 'side';
      updateGroupView('side');
      syncStructure();
      notifyActive();
      focusEditor('side');
    } else {
      const target = active.id === 'main' ? 'side' : 'main';
      const targetGroup = getGroup(target);
      if (!targetGroup.tabs.some((t) => t.key === tab.key)) {
        targetGroup.tabs.push({ ...tab, preview: false });
      }
      saveViewState(active.id);
      ctx.state.activeGroupId = target;
      targetGroup.active = tab.key;
      updateGroupView(target);
      for (const [id, e] of editors) e.dom.classList.toggle('focused-group', id === target);
      notifyActive();
      focusEditor(target);
    }
  }

  async function splitOpen(key) {
    const sideExists = Boolean(getGroup('side'));
    if (!sideExists) ensureSideGroup();
    const current = currentGroup();
    const tab = ctx.state.groups.flatMap((g) => g.tabs).find((t) => t.key === key);
    if (!tab) return;
    const side = getGroup('side');
    if (current.id !== 'side') {
      if (!side.tabs.some((t) => t.key === key)) side.tabs.push({ ...tab, preview: false });
      ctx.state.activeGroupId = 'side';
      side.active = key;
      updateGroupView('side');
    } else {
      activateTab('side', key, { focus: true });
      return;
    }
    syncStructure();
    notifyActive();
    focusEditor('side');
  }

  async function closeSplit() {
    const side = getGroup('side');
    if (!side) return;
    for (const tab of [...side.tabs]) {
      if (!getGroup('side')) break;
      const ok = await closeTab('side', tab.key);
      if (!ok) return;
    }
  }

  /* ----------------------------- Status / info getters ----------------------------- */
  function getActiveFileEntry() {
    const g = currentGroup();
    const tab = g && g.tabs.find((t) => t.key === g.active);
    if (!tab || tab.type !== 'file') return null;
    return openFiles.get(tab.key) || null;
  }

  function getActiveEditor() {
    const g = currentGroup();
    const tab = g && g.tabs.find((t) => t.key === g.active);
    const ed = editors.get(g?.id);
    if (!ed || !tab || tab.type !== 'file') return null;
    return ed.editor;
  }

  function getAnyFileEditor() {
    const active = getActiveEditor();
    if (active) return { editor: active, entry: getActiveFileEntry() };
    for (const [gid, ed] of editors) {
      if (ed.currentKind === 'file' && ed.currentFileKey) {
        const entry = openFiles.get(ed.currentFileKey);
        if (entry) return { editor: ed.editor, entry };
      }
    }
    return null;
  }

  function getCursorInfo() {
    const entry = getActiveFileEntry();
    const editor = getActiveEditor();
    const g = currentGroup();
    const tab = g && g.tabs.find((t) => t.key === g.active);
    if (!tab) return null;
    if (tab.type === 'diff') return { kind: 'diff', label: '差异对比', eol: '—', tabSize: ctx.state.settings.tabSize };
    if (tab.type === 'settings') return { kind: 'settings', label: '设置', eol: '—', tabSize: ctx.state.settings.tabSize };
    if (!entry || !editor) return null;
    const pos = editor.getPosition() || { lineNumber: 1, column: 1 };
    const sel = editor.getSelection();
    const selected = sel && !sel.isEmpty() ? entry.model.getValueInRange(sel).length : 0;
    return {
      kind: 'file', entry, editor, line: pos.lineNumber, column: pos.column, selected,
      langId: entry.language, langName: languageName(entry.language),
      eol: entry.model.getEOL() === '\r\n' ? 'CRLF' : 'LF',
      tabSize: entry.model.getOptions().tabSize, insertSpaces: entry.model.getOptions().insertSpaces,
      dirty: entry.dirty, untitled: entry.untitled, totalLines: entry.model.getLineCount()
    };
  }

  function getSelectionText() {
    const entry = getActiveFileEntry();
    const editor = getActiveEditor();
    if (!entry || !editor) return '';
    const sel = editor.getSelection();
    if (!sel || sel.isEmpty()) return '';
    return entry.model.getValueInRange(sel);
  }

  function getCurrentContext(preferSelection = true) {
    const entry = getActiveFileEntry();
    if (!entry) return null;
    const editor = getActiveEditor();
    const sel = editor?.getSelection();
    const selected = preferSelection && sel && !sel.isEmpty() ? entry.model.getValueInRange(sel) : '';
    const code = selected || entry.model.getValue();
    return {
      entry,
      fileName: entry.name,
      path: entry.path,
      language: entry.language,
      languageName: languageName(entry.language),
      code,
      selectionOnly: Boolean(selected),
      startLine: selected ? sel.startLineNumber : 1,
      endLine: selected ? sel.endLineNumber : entry.model.getLineCount(),
      totalLines: entry.model.getLineCount()
    };
  }

  function insertText(text, opts = {}) {
    const target = getAnyFileEditor();
    if (!target) {
      ctx.overlays.toast('请先打开一个可编辑的文件，再插入代码', 'info');
      return false;
    }
    const { editor, entry } = target;
    if (!editor.getModel()) editor.setModel(entry.model);
    const selection = editor.getSelection() || new monaco.Selection(1, 1, 1, 1);
    editor.pushUndoStop();
    editor.executeEdits('nova-ai', [{ range: selection, text: String(text), forceMoveMarkers: true }]);
    editor.pushUndoStop();
    editor.focus();
    ctx.overlays.toast('已将代码插入到编辑器', 'success', { timeout: 1600, record: false });
    return true;
  }

  async function formatActive() {
    const entry = getActiveFileEntry();
    if (!entry) { ctx.overlays.toast('请先打开要格式化的文件', 'info'); return false; }
    const ok = await runFormatOnEntry(entry);
    if (!ok) ctx.overlays.toast(`当前没有可用于 ${languageName(entry.language)} 的格式化程序`, 'warning', { timeout: 2400 });
    else ctx.overlays.toast('已格式化文档', 'success', { timeout: 1400, record: false });
    return ok;
  }

  function toggleEol() {
    const entry = getActiveFileEntry();
    const editor = getActiveEditor();
    if (!entry || !editor) return;
    const crlf = entry.model.getEOL() === '\r\n';
    entry.model.pushEOL(crlf ? monaco.editor.EndOfLineSequence.LF : monaco.editor.EndOfLineSequence.CRLF);
    ctx.bus.emit('editor:cursor');
    ctx.overlays.toast(`行尾序列已切换为 ${crlf ? 'LF' : 'CRLF'}`, 'info', { timeout: 1500, record: false });
  }

  function setLanguage(langId) {
    const entry = getActiveFileEntry();
    const editor = getActiveEditor();
    if (!entry || !langId) return;
    monaco.editor.setModelLanguage(entry.model, langId);
    entry.language = langId;
    if (editor) editor.focus();
    renderBreadcrumbs(ctx.state.activeGroupId);
    notifyActive();
  }

  function setDebugLocation(filePath, line) {
    debugLocation = filePath && line ? { filePath, line: Number(line) } : null;
    updateAllGroupDecorations();
  }

  function clearDebugLocation() {
    debugLocation = null;
    updateAllGroupDecorations();
  }

  async function jumpToDebugLocation(filePath, line) {
    const existingGroup = ctx.state.groups.find((g) => g.tabs.some((t) => t.key === filePath));
    if (openFiles.has(filePath)) {
      const gid = existingGroup ? existingGroup.id : (getGroup('main') ? 'main' : currentGroup().id);
      if (!existingGroup) {
        const g = getGroup(gid);
        insertTab(gid, { key: filePath, type: 'file', preview: false }, { replacePreview: true });
        saveViewState(gid);
        g.active = filePath;
        ctx.state.activeGroupId = gid;
        updateGroupView(gid);
      } else {
        ctx.state.activeGroupId = gid;
        activateTab(gid, filePath, { focus: false });
      }
    } else {
      const gid = getGroup('main') ? 'main' : currentGroup().id;
      const entry = await openFile(filePath, { groupId: gid, focus: false });
      if (!entry) return;
    }
    setDebugLocation(filePath, line);
    for (const [gid, ed] of editors) {
      if (ed.currentKind === 'file' && ed.currentFileKey && pathsEqual(ed.currentFileKey, filePath)) {
        ctx.state.activeGroupId = gid;
        const entry = openFiles.get(ed.currentFileKey);
        if (entry && !(ctx.state.settings.autoSave === 'afterDelay')) { /* noop */ }
        const lineNo = clamp(Number(line) || 1, 1, entry.model.getLineCount());
        try {
          ed.editor.setPosition({ lineNumber: lineNo, column: 1 });
          ed.editor.revealLineInCenterIfOutsideViewport(lineNo, monaco.editor.ScrollType.Smooth);
          ed.dom.classList.add('focused-group');
        } catch (_) { /* noop */ }
      }
    }
    for (const [id, e] of editors) e.dom.classList.toggle('focused-group', id === ctx.state.activeGroupId);
    notifyActive();
  }

  /* ----------------------------- Problems ----------------------------- */
  function refreshProblems() {
    const problems = [];
    for (const entry of openFiles.values()) {
      let markers = [];
      try { markers = monaco.editor.getModelMarkers({ resource: entry.model.uri }); } catch (_) { markers = []; }
      for (const m of markers) {
        if (m.severity === monaco.MarkerSeverity.Hint && !m.message) continue;
        problems.push({
          path: entry.path || entry.key,
          fileName: entry.name,
          line: m.startLineNumber,
          column: m.startColumn,
          endLine: m.endLineNumber,
          endColumn: m.endColumn,
          severity: m.severity === monaco.MarkerSeverity.Error ? 'error' : m.severity === monaco.MarkerSeverity.Warning ? 'warning' : 'info',
          message: String(m.message || '').split('\n')[0].slice(0, 300),
          source: m.source || '',
          code: m.code && typeof m.code === 'object' ? m.code.value : m.code
        });
      }
    }
    const order = { error: 0, warning: 1, info: 2 };
    problems.sort((a, b) => (order[a.severity] - order[b.severity]) || a.path.localeCompare(b.path) || a.line - b.line || a.column - b.column);
    ctx.state.problems = problems;
    ctx.panel?.setProblems?.(problems);
    ctx.bus.emit('problems:update', problems);
  }

  function getProblemCounts() {
    let errors = 0, warnings = 0;
    for (const p of ctx.state.problems || []) {
      if (p.severity === 'error') errors++;
      else if (p.severity === 'warning') warnings++;
    }
    return { errors, warnings };
  }

  /* ----------------------------- Settings sync ----------------------------- */
  function applySettingsToEditors() {
    const s = ctx.state.settings;
    const opts = editorOptions();
    for (const ed of editors.values()) {
      try {
        ed.editor.updateOptions(opts);
        if (ed.diffEditor) {
          ed.diffEditor.updateOptions({ fontSize: Number(s.fontSize) || 14, fontFamily: s.fontFamily, fontLigatures: true });
        }
      } catch (_) { /* noop */ }
    }
    const tabSize = Number(s.tabSize) || 2;
    for (const entry of openFiles.values()) {
      try { entry.model.updateOptions({ tabSize, insertSpaces: true }); } catch (_) { /* noop */ }
    }
    ctx.bus.emit('editor:cursor');
  }

  /* ----------------------------- Init ----------------------------- */
  function init() {
    if (initialized) return;
    initialized = true;
    registerSnippets(monaco, ctx);
    syncStructure();
    for (const g of ctx.state.groups) updateGroupView(g.id);
    refreshProblems();
    settingsHandler = monaco.editor.onDidChangeMarkers(() => scheduleProblems());
    ctx.bus.on('settings:changed', () => applySettingsToEditors());
    ctx.bus.on('modules:changed', () => applySettingsToEditors());
    ctx.bus.on('workspace:changed', () => {
      for (const g of ctx.state.groups) {
        if (!g.active) updateGroupView(g.id);
      }
      updateWindowTitle();
    });
    window.addEventListener('blur', () => {
      if (ctx.state.settings.autoSave === 'onFocusChange') saveAll({ onlyAuto: true, silent: true }).catch(() => {});
    });
    window.addEventListener('focus', () => {
      // A quick external-change safety refresh for the active clean file.
      const entry = getActiveFileEntry();
      if (entry && !entry.dirty && !entry.untitled) {
        api.fs.stat(entry.path).then((st) => {
          if (st.exists && st.mtimeMs && entry._lastMtime && st.mtimeMs !== entry._lastMtime) refreshEntryFromDisk(entry, { silent: true });
          if (st.exists) entry._lastMtime = st.mtimeMs;
        }).catch(() => {});
      }
    });
  }

  return {
    init,
    monaco,
    openFile,
    openDiff,
    openRawDiff,
    openUntitled,
    openSettings,
    revealLocation,
    activateTab,
    closeTab,
    closeActiveTab,
    closeOtherTabs,
    closeTabsToRight,
    closeAllTabs,
    closeSplit,
    splitEditor,
    splitOpen,
    saveFile,
    saveActive,
    saveAll,
    formatActive,
    runFormatOnEntry,
    getDirtyFiles,
    getDirtyEntries,
    handleRenamed,
    handleDeleted,
    handleExternalChange,
    reloadCleanFiles,
    getActiveFileEntry,
    getActiveEditor,
    getActiveTab: () => { const g = currentGroup(); return g?.tabs.find((t) => t.key === g.active) || null; },
    getSelectionText,
    getCurrentContext,
    getCursorInfo,
    getRecentFiles,
    insertText,
    toggleEol,
    setLanguage,
    setDebugLocation,
    clearDebugLocation,
    jumpToDebugLocation,
    refreshBreakpointDecorations: updateAllGroupDecorations,
    refreshProblems,
    getProblemCounts,
    updateWindowTitle,
    applySettingsToEditors,
    pathsEqual,
    isOpen: (key) => openFiles.has(key)
  };
}