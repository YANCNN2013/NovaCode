import { icon, fileIconHtml } from '../core/icons.js';
import { escapeHtml, basename, dirname, clamp } from '../core/utils.js';
import { createTerminalManager } from './terminal.js';
import { t } from '../core/i18n.js';

const HEIGHT_KEY = 'nova.panelHeight';
const TABS = [
  { id: 'problems', key: 'panel.problems', label: '问题' },
  { id: 'output', key: 'panel.output', label: '输出' },
  { id: 'debug', key: 'panel.debug', label: '调试控制台' },
  { id: 'terminal', key: 'panel.terminal', label: '终端' }
];

export function createPanel(ctx) {
  const api = window.nova;
  const el = document.getElementById('panel');
  const editorArea = document.getElementById('editor-area');
  const resizer = document.getElementById('panel-resizer');

  let visible = true;
  let activeTab = 'terminal';
  let maximized = false;
  let outputChannel = 'output';
  let problems = [];
  let consoleRendered = 0;
  let consoleDirty = true;
  let outputRaf = 0;
  let outputDirty = true;
  let initialized = false;
  const outputs = { output: [], git: [] };
  const CHANNEL_LABELS = { output: '运行', git: 'Git' };

  function tabsHtml() {
    return TABS.map((tb) => `<button class="panel-tab" data-panel-tab="${tb.id}" role="tab" title="${t(tb.key)}">
          <span>${t(tb.key)}</span>
          <span class="tab-count" data-tab-count="${tb.id}"></span>
        </button>`).join('');
  }

  el.innerHTML = `
    <div class="panel-header">
      <div class="panel-tabs" role="tablist">${tabsHtml()}</div>
      <div class="panel-actions" data-role="panel-actions"></div>
    </div>
    <div class="panel-body">
      <div class="panel-pane" data-panel-pane="problems">
        <div class="problems-pane" data-role="problems"></div>
      </div>
      <div class="panel-pane" data-panel-pane="output">
        <div class="output-toolbar">
          <select class="input" data-role="output-channel" title="选择输出通道">
            <option value="output">运行</option>
            <option value="git">Git</option>
          </select>
          <button class="btn btn-ghost btn-xs" data-panel-act="clear-output" title="清空当前输出通道">${icon('Trash2', 13)} 清空</button>
          <button class="btn btn-ghost btn-xs" data-panel-act="copy-output" title="复制当前输出通道全部内容">${icon('Copy', 13)} 复制</button>
          <span class="faint" style="margin-left:auto;font-size:11px" data-role="output-meta"></span>
        </div>
        <pre class="output-content selectable" data-role="output"></pre>
      </div>
      <div class="panel-pane" data-panel-pane="debug">
        <div class="debugconsole-pane" style="display:flex;flex-direction:column">
          <div class="console-log selectable" data-role="console"></div>
          <div class="console-input-row">
            <span class="prompt">›</span>
            <input data-role="console-input" placeholder="启动调试后在此求值表达式，Enter 执行，↑↓ 浏览历史" spellcheck="false" autocomplete="off" />
          </div>
        </div>
      </div>
      <div class="panel-pane" data-panel-pane="terminal"></div>
    </div>`;

  const tabsEl = el.querySelector('.panel-tabs');
  const actionsEl = el.querySelector('[data-role="panel-actions"]');
  const problemsEl = el.querySelector('[data-role="problems"]');
  const outputEl = el.querySelector('[data-role="output"]');
  const outputMetaEl = el.querySelector('[data-role="output-meta"]');
  const outputSelect = el.querySelector('[data-role="output-channel"]');
  const consoleEl = el.querySelector('[data-role="console"]');
  const consoleInput = el.querySelector('[data-role="console-input"]');
  const panes = [...el.querySelectorAll('[data-panel-pane]')];
  const terminalHost = el.querySelector('[data-panel-pane="terminal"]');

  const terminal = createTerminalManager(ctx, () => { updateHeader(); });
  terminalHost.appendChild(terminal.paneEl);
  terminal.setVisiblePane(false);

  function refreshLocale() {
    tabsEl.innerHTML = tabsHtml();
    updateHeader();
  }

  /* ------------------------------ Header ------------------------------ */
  function updateHeader() {
    for (const tab of el.querySelectorAll('[data-panel-tab]')) {
      tab.classList.toggle('active', tab.dataset.panelTab === activeTab);
      tab.setAttribute('aria-selected', String(tab.dataset.panelTab === activeTab));
    }
    // Problem counts
    const counts = el.querySelector('[data-tab-count="problems"]');
    const errors = problems.filter((p) => p.severity === 'error').length;
    const warnings = problems.filter((p) => p.severity === 'warning').length;
    counts.textContent = String(errors + warnings);
    counts.className = `tab-count ${errors ? 'has-errors' : warnings ? 'has-warnings' : ''}`;
    // Debug paused indicator
    const dbgCount = el.querySelector('[data-tab-count="debug"]');
    const rs = ctx.runView?.getRunState?.();
    if (rs?.debugPaused) { dbgCount.textContent = '●'; dbgCount.className = 'tab-count has-warnings'; }
    else if (rs?.debugActive) { dbgCount.textContent = '运行中'; dbgCount.className = 'tab-count'; }
    else { dbgCount.textContent = ''; dbgCount.className = 'tab-count'; }
    // Terminal count
    const termCount = el.querySelector('[data-tab-count="terminal"]');
    const n = terminal.getCount();
    termCount.textContent = n ? String(n) : '';
    // Contextual actions
    let actions = '';
    if (activeTab === 'debug') actions += `<button class="icon-btn sm" data-panel-act="clear-console" title="清空调试控制台">${icon('Trash2', 14)}</button>`;
    if (activeTab === 'terminal') actions += `<button class="icon-btn sm" data-panel-act="new-terminal" title="新建终端">${icon('Plus', 15)}</button>`;
    actions += `<button class="icon-btn sm panel-max-btn" data-panel-act="maximize" title="${maximized ? '还原面板大小' : '最大化面板'}">${icon(maximized ? 'Minimize2' : 'Maximize2', 14)}</button>`;
    actions += `<button class="icon-btn sm" data-panel-act="close" title="关闭面板 (Ctrl+J)">${icon('X', 15)}</button>`;
    actionsEl.innerHTML = actions;
  }

  /* ------------------------------ Problems ------------------------------ */
  function renderProblems() {
    if (!problems.length) {
      problemsEl.innerHTML = `<div class="panel-empty">${icon('CircleCheck', 30, 'empty-icon')}<div><strong style="color:var(--text);font-weight:600">未检测到问题</strong><br/>代码中的语法与类型问题会实时显示在这里，点击可跳转到对应位置。</div></div>`;
      return;
    }
    const prev = problemsEl.scrollTop;
    const groups = new Map();
    for (const p of problems) {
      const key = p.path || p.fileName || '(unknown)';
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(p);
    }
    let html = '';
    for (const [path, list] of groups) {
      const name = list[0].fileName || basename(path);
      const dir = dirname(path);
      html += `<div class="problem-group">
        <div class="problem-group-head">
          ${fileIconHtml(name, false, false, 14)}
          <span>${escapeHtml(name)}</span>
          <span class="pg-count">${list.length}</span>
          <span class="faint" style="font-weight:400;font-size:10.5px;margin-left:auto;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:45%">${escapeHtml(dir)}</span>
        </div>
        ${list.map((p) => `<div class="problem-row" data-problem-path="${escapeHtml(path)}" data-line="${p.line}" data-col="${p.column}" data-endcol="${p.endColumn || p.column}" title="${escapeHtml(p.message)}">
          <span class="pr-icon ${p.severity}">${icon(p.severity === 'error' ? 'CircleX' : p.severity === 'warning' ? 'AlertTriangle' : 'Info', 13)}</span>
          <span class="pr-msg">${escapeHtml(p.message)}${p.code ? ` <span class="faint">(${escapeHtml(String(p.code))})</span>` : ''}</span>
          <span class="pr-loc">${p.line}:${p.column}</span>
        </div>`).join('')}
      </div>`;
    }
    problemsEl.innerHTML = html;
    problemsEl.scrollTop = prev;
  }

  function setProblems(list) {
    problems = Array.isArray(list) ? list : [];
    renderProblems();
    updateHeader();
  }

  /* ------------------------------ Output ------------------------------ */
  function scheduleOutputRender() {
    if (outputRaf) return;
    outputRaf = requestAnimationFrame(() => {
      outputRaf = 0;
      if (visible && activeTab === 'output') renderOutput();
      else outputDirty = true;
    });
  }

  function renderOutput() {
    outputDirty = false;
    const chunks = outputs[outputChannel] || [];
    if (!chunks.length) {
      outputEl.innerHTML = `<span class="out-meta">（“${CHANNEL_LABELS[outputChannel] || outputChannel}” 通道暂无输出）</span>`;
    } else {
      outputEl.innerHTML = chunks.map((c) => {
        const cls = ['stderr', 'step', 'meta', 'ok'].includes(c.type) ? `out-${c.type}` : '';
        return cls ? `<span class="${cls}">${escapeHtml(c.text)}</span>` : escapeHtml(c.text);
      }).join('');
    }
    outputMetaEl.textContent = `${CHANNEL_LABELS[outputChannel] || outputChannel} · ${chunks.length} 段输出`;
    outputEl.scrollTop = outputEl.scrollHeight;
  }

  function appendOutput(channel, text, type = '') {
    const key = channel === 'git' ? 'git' : 'output';
    if (text === undefined || text === null || text === '') return;
    const arr = outputs[key];
    arr.push({ text: String(text), type: type || '' });
    if (arr.length > 4000) arr.splice(0, arr.length - 4000);
    if (key === outputChannel) scheduleOutputRender();
  }

  function clearOutput(channel = outputChannel) {
    outputs[channel] = [];
    if (channel === outputChannel) renderOutput();
  }

  async function copyOutput() {
    const text = (outputs[outputChannel] || []).map((c) => c.text).join('');
    if (!text) { ctx.overlays.toast('当前通道没有可复制的内容', 'info', { timeout: 1500, record: false }); return; }
    await api.clipboard.writeText(text);
    ctx.overlays.toast('输出内容已复制到剪贴板', 'success', { timeout: 1600, record: false });
  }

  /* ------------------------------ Debug console ------------------------------ */
  function renderConsole() {
    const logs = ctx.runView?.getConsoleLogs?.() || [];
    if (!logs.length) {
      consoleEl.innerHTML = `<div class="cl-sys">NovaCode 调试控制台\n启动调试（F5）后，可在此查看程序输出，并对当前调用帧中的表达式求值。\n在编辑器中点击行号左侧即可设置断点。</div>`;
      consoleRendered = 0;
      consoleDirty = false;
      return;
    }
    // Rebuild fully when the log array was cleared or capped; append incrementally otherwise.
    if (consoleRendered > logs.length || consoleDirty || consoleRendered === 0) {
      consoleEl.innerHTML = logs.map((l) => `<div class="${l.cls || 'cl-sys'}">${escapeHtml(l.text)}</div>`).join('');
    } else if (consoleRendered < logs.length) {
      const frag = logs.slice(consoleRendered).map((l) => `<div class="${l.cls || 'cl-sys'}">${escapeHtml(l.text)}</div>`).join('');
      consoleEl.insertAdjacentHTML('beforeend', frag);
    }
    consoleRendered = logs.length;
    consoleDirty = false;
    consoleEl.scrollTop = consoleEl.scrollHeight;
  }

  function clearConsole() {
    ctx.runView?.clearConsole?.();
    consoleRendered = 0;
    consoleDirty = true;
    renderConsole();
  }

  function updateConsolePlaceholder() {
    const rs = ctx.runView?.getRunState?.();
    if (rs?.debugActive) {
      consoleInput.placeholder = rs.debugPaused ? '在当前暂停的调用帧中求值，Enter 执行，↑↓ 浏览历史' : '在全局作用域求值，Enter 执行，↑↓ 浏览历史';
    } else {
      consoleInput.placeholder = '启动调试后在此求值表达式，Enter 执行，↑↓ 浏览历史';
    }
  }

  async function submitConsole() {
    const value = consoleInput.value;
    if (!value.trim()) return;
    consoleInput.value = '';
    await ctx.runView?.evaluateConsole?.(value);
    consoleInput.focus();
  }
  consoleInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); submitConsole(); }
    else if (e.key === 'ArrowUp') {
      e.preventDefault();
      const prev = ctx.runView?.consoleHistoryPrev?.(consoleInput.value);
      if (prev !== null && prev !== undefined) { consoleInput.value = prev; setTimeout(() => consoleInput.setSelectionRange(prev.length, prev.length), 0); }
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      const next = ctx.runView?.consoleHistoryNext?.(consoleInput.value);
      if (next !== null && next !== undefined) { consoleInput.value = next; setTimeout(() => consoleInput.setSelectionRange(next.length, next.length), 0); }
    }
  });

  /* ------------------------------ Visibility & tabs ------------------------------ */
  function applyVisibility() {
    editorArea.classList.toggle('panel-hidden', !visible);
    editorArea.classList.toggle('panel-maximized', visible && maximized);
    for (const p of panes) p.classList.toggle('active', p.dataset.panelPane === activeTab);
    if (visible && activeTab === 'terminal') terminal.setVisiblePane(true);
    else terminal.setVisiblePane(false);
    updateHeader();
  }

  function onActivateTab() {
    if (activeTab === 'problems') renderProblems();
    else if (activeTab === 'output') { if (outputDirty) renderOutput(); }
    else if (activeTab === 'debug') { renderConsole(); updateConsolePlaceholder(); setTimeout(() => { consoleInput.focus(); }, 50); }
    else if (activeTab === 'terminal') terminal.onShow();
  }

  function show(tab, opts = {}) {
    if (tab && TABS.some((t) => t.id === tab)) activeTab = tab;
    if (opts.channel && (opts.channel === 'output' || opts.channel === 'git')) {
      if (outputChannel !== opts.channel) outputDirty = true;
      outputChannel = opts.channel;
      outputSelect.value = outputChannel;
    }
    visible = true;
    if (opts.createIfEmpty && activeTab === 'terminal' && !terminal.hasAny()) {
      // onActivateTab -> terminal.onShow will auto-create the first terminal.
    }
    applyVisibility();
    onActivateTab();
  }

  function setVisible(v) {
    if (v) { show(activeTab); return; }
    if (!visible) return;
    visible = false;
    if (activeTab === 'terminal') terminal.onHide();
    applyVisibility();
  }

  function toggleVisible() {
    if (visible) setVisible(false); else show(activeTab);
  }

  function toggleMaximized() {
    if (!visible) { show(activeTab); }
    maximized = !maximized;
    applyVisibility();
    if (activeTab === 'terminal') terminal.layout();
    if (activeTab === 'debug') setTimeout(() => consoleInput.focus(), 30);
  }

  function setActiveTab(tab) {
    if (!TABS.some((t) => t.id === tab)) return;
    if (activeTab === tab && visible) return;
    if (activeTab === 'terminal' && tab !== 'terminal') terminal.onHide();
    activeTab = tab;
    visible = true;
    applyVisibility();
    onActivateTab();
  }

  function newTerminal() {
    if (!terminal.hasAny()) { show('terminal'); return; }
    const needActivate = !(visible && activeTab === 'terminal');
    activeTab = 'terminal';
    visible = true;
    applyVisibility();
    if (needActivate) onActivateTab();
    terminal.create({ focus: true });
  }

  function applyHeight(h) {
    const maxH = Math.max(160, (editorArea.clientHeight || 700) - 130);
    const height = clamp(Math.round(Number(h) || 252), 110, maxH);
    el.style.height = `${height}px`;
    try { localStorage.setItem(HEIGHT_KEY, String(height)); } catch (_) { /* noop */ }
    return height;
  }
  let savedHeight = 0;
  try { savedHeight = Number(localStorage.getItem(HEIGHT_KEY)) || 0; if (savedHeight) el.style.height = `${savedHeight}px`; } catch (_) { /* noop */ }

  /* ------------------------------ Events ------------------------------ */
  tabsEl.addEventListener('click', (e) => {
    const tab = e.target.closest('[data-panel-tab]');
    if (!tab) return;
    const id = tab.dataset.panelTab;
    // Clicking the active tab header collapses/expands panel, matching familiar IDE behaviour.
    if (visible && activeTab === id) {
      setVisible(false);
      return;
    }
    setActiveTab(id);
  });

  el.addEventListener('click', async (e) => {
    const act = e.target.closest('[data-panel-act]');
    if (act) {
      const a = act.dataset.panelAct;
      if (a === 'close') setVisible(false);
      else if (a === 'maximize') toggleMaximized();
      else if (a === 'clear-console') clearConsole();
      else if (a === 'new-terminal') newTerminal();
      else if (a === 'clear-output') clearOutput();
      else if (a === 'copy-output') copyOutput();
      return;
    }
    const prow = e.target.closest('[data-problem-path]');
    if (prow) {
      await ctx.editor.revealLocation(prow.dataset.problemPath, {
        line: Number(prow.dataset.line),
        column: Number(prow.dataset.col),
        endColumn: Number(prow.dataset.endcol),
        focus: true
      });
    }
  });

  outputSelect.addEventListener('change', () => {
    outputChannel = outputSelect.value === 'git' ? 'git' : 'output';
    renderOutput();
  });

  // Panel height resizing
  resizer.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || maximized || !visible) return;
    e.preventDefault();
    const startY = e.clientY;
    const startH = el.getBoundingClientRect().height;
    resizer.classList.add('dragging');
    document.body.classList.add('resizing-row');
    const onMove = (ev) => {
      const h = clamp(startH + (startY - ev.clientY), 110, Math.max(160, editorArea.clientHeight - 130));
      el.style.height = `${h}px`;
    };
    const onUp = () => {
      resizer.classList.remove('dragging');
      document.body.classList.remove('resizing-row');
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      applyHeight(el.getBoundingClientRect().height);
      terminal.layout();
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  });
  resizer.addEventListener('dblclick', () => { if (!maximized) { applyHeight(252); terminal.layout(); } });

  window.addEventListener('resize', () => { terminal.layout(); });

  ctx.bus.on('debug:console', () => {
    consoleDirty = true;
    if (visible && activeTab === 'debug') renderConsole();
  });
  ctx.bus.on('run:state', () => {
    updateHeader();
    updateConsolePlaceholder();
    if (visible && activeTab === 'debug') consoleDirty = true;
  });
  ctx.bus.on('run:exit', () => { updateHeader(); });

  function init() {
    if (initialized) return;
    initialized = true;
    if (savedHeight) applyHeight(savedHeight);
    outputSelect.value = outputChannel;
    renderProblems();
    renderOutput();
    renderConsole();
    updateConsolePlaceholder();
    applyVisibility();
    // Start with the integrated terminal open on first launch so the full IDE workspace is immediately usable.
    if (visible && activeTab === 'terminal') onActivateTab();
  }

  function onWorkspaceOpened(root) {
    // Existing terminals stay where they are; new ones created afterwards start in the new workspace root.
    void root;
  }

  function dispose() {
    try { ctx.bus.off?.('debug:console'); } catch (_) { /* noop */ }
  }

  return {
    el,
    init,
    dispose,
    show,
    setVisible,
    toggleVisible,
    toggleMaximized,
    setActiveTab,
    isVisible: () => visible,
    isMaximized: () => maximized,
    getActiveTab: () => activeTab,
    appendOutput,
    clearOutput,
    setProblems,
    onWorkspaceOpened,
    newTerminal,
    refreshLocale,
    terminal
  };
}