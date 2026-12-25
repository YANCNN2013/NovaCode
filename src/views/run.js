import { icon } from '../core/icons.js';
import { escapeHtml, basename, dirname, timeAgo, relativePath } from '../core/utils.js';
import { detectLanguage, languageSupportsDebug, languageIsRunnable, languageName } from '../core/icons.js';

const BP_KEY = 'novacode:breakpoints';
const WATCH_KEY = 'novacode:watch';
const CONSOLE_MAX = 600;

export function createRun(ctx) {
  const api = window.nova;
  const sidebar = document.getElementById('sidebar');
  const editorArea = document.getElementById('editor-area');
  const rootEl = document.createElement('div');
  rootEl.className = 'sidebar-view';
  rootEl.dataset.view = 'run';
  rootEl.innerHTML = `
    <div class="view-header">
      <span class="view-title" data-i18n="view.run">运行和调试</span>
      <div class="view-actions">
        <button class="icon-btn sm" data-run-act="run" title="运行当前文件（Ctrl+F5）">${icon('Play', 14)}</button>
        <button class="icon-btn sm" data-run-act="debug" title="调试当前文件（F5）">${icon('Bug', 14)}</button>
      </div>
    </div>
    <div class="view-body">
      <div class="view-scroll" data-role="scroll"></div>
    </div>`;
  sidebar.appendChild(rootEl);
  const scrollEl = rootEl.querySelector('[data-role="scroll"]');

  // Floating debug toolbar over the editor area.
  const toolbarEl = document.createElement('div');
  toolbarEl.className = 'debug-editor-toolbar hidden';
  editorArea.appendChild(toolbarEl);

  /* ------------------------------ State ------------------------------ */
  const runs = new Map();
  let currentRunId = null;
  let pendingRunStart = false;
  let runningInfo = null;

  const debugState = {
    active: false,
    starting: false,
    paused: false,
    file: null,
    reason: '',
    description: '',
    callFrames: [],
    selectedFrameId: null,
    scopes: [],
    scopesLoading: false
  };
  let restartingFile = null;
  let ignoreNextExited = false;
  let scopeSeq = 0;
  let inspectSeq = 0;

  const breakpoints = new Map();
  const watch = [];
  let consoleLogs = [];
  let consoleHistory = [];
  let consoleHistoryIdx = -1;
  let watchDraft = '';
  let watchInputFocused = false;
  let supportedRuntimes = [];
  const collapsedSections = { bps: false, frames: false, vars: false, watch: false };
  let activeInfo = computeActiveInfo();

  function loadStored() {
    try {
      const bp = JSON.parse(localStorage.getItem(BP_KEY) || '{}');
      for (const [file, lines] of Object.entries(bp)) {
        if (Array.isArray(lines) && lines.length) breakpoints.set(file, new Set(lines.map(Number).filter((n) => Number.isFinite(n) && n > 0)));
      }
    } catch (_) { /* noop */ }
    try {
      const w = JSON.parse(localStorage.getItem(WATCH_KEY) || '[]');
      if (Array.isArray(w)) for (const expr of w) if (typeof expr === 'string' && expr.trim() && !watch.some((x) => x.expr === expr)) watch.push({ expr, value: '', ok: true, pending: true });
    } catch (_) { /* noop */ }
  }
  function saveBreakpoints() {
    try {
      const obj = {};
      for (const [f, lines] of breakpoints) if (lines.size) obj[f] = [...lines].sort((a, b) => a - b);
      localStorage.setItem(BP_KEY, JSON.stringify(obj));
    } catch (_) { /* noop */ }
  }
  function saveWatch() {
    try { localStorage.setItem(WATCH_KEY, JSON.stringify(watch.map((w) => w.expr))); } catch (_) { /* noop */ }
  }
  loadStored();

  /* --------------------------- Breakpoint API --------------------------- */
  function getBreakpointsForFile(file) {
    const set = breakpoints.get(file);
    return set ? [...set].sort((a, b) => a - b) : [];
  }

  function toggleBreakpoint(file, line) {
    if (!file || !line) return false;
    const ln = Number(line);
    let set = breakpoints.get(file);
    let added;
    if (!set) { set = new Set(); breakpoints.set(file, set); }
    if (set.has(ln)) { set.delete(ln); added = false; } else { set.add(ln); added = true; }
    if (!set.size) breakpoints.delete(file);
    saveBreakpoints();
    try { ctx.editor.refreshBreakpointDecorations(file); } catch (_) { /* noop */ }
    if (debugState.active) {
      api.debug.setBreakpoints(file, getBreakpointsForFile(file)).catch(() => {});
    }
    render();
    return added;
  }

  function removeBreakpointsForFile(file) {
    breakpoints.delete(file);
    saveBreakpoints();
    try { ctx.editor.refreshBreakpointDecorations(file); } catch (_) { /* noop */ }
    if (debugState.active) api.debug.setBreakpoints(file, []).catch(() => {});
    render();
  }

  function clearAllBreakpoints() {
    const files = [...breakpoints.keys()];
    breakpoints.clear();
    saveBreakpoints();
    for (const f of files) {
      try { ctx.editor.refreshBreakpointDecorations(f); } catch (_) { /* noop */ }
      if (debugState.active) api.debug.setBreakpoints(f, []).catch(() => {});
    }
    render();
  }

  /* ------------------------------ Console ------------------------------ */
  function pushConsole(text, cls = 'cl-sys') {
    consoleLogs.push({ text: String(text ?? ''), cls });
    if (consoleLogs.length > CONSOLE_MAX) consoleLogs = consoleLogs.slice(-CONSOLE_MAX);
    ctx.bus.emit('debug:console');
  }
  function getConsoleLogs() { return consoleLogs; }
  function clearConsole() { consoleLogs = []; ctx.bus.emit('debug:console'); }

  function appendOutput(text, type = 'meta') {
    ctx.panel?.appendOutput?.('output', text, type);
  }
  function appendDebugOut(text, stream = 'stdout') {
    if (!text) return;
    // Debug console shows program output; output channel mirrors stdout/stderr for run & debug sessions.
    pushConsole(text.replace(/\n$/, ''), stream === 'stderr' ? 'cl-err' : 'cl-out');
    if (debugState.active && stream !== 'console') appendOutput(text, stream === 'stderr' ? 'stderr' : undefined);
  }

  /* ------------------------------ Helpers ------------------------------ */
  function computeActiveInfo() {
    const entry = ctx.editor?.getActiveFileEntry?.();
    if (!entry || !entry.path) return null;
    const lang = detectLanguage(entry.path);
    return {
      path: entry.path,
      name: basename(entry.path),
      lang,
      langName: languageName(lang),
      runnable: languageIsRunnable(lang),
      debuggable: languageSupportsDebug(lang)
    };
  }
  function relDisplay(path) {
    const ws = ctx.state.workspace;
    if (ws && path) {
      const rel = relativePath(ws.path, path);
      if (rel && !rel.startsWith('..')) return rel;
    }
    return basename(path || '');
  }

  function emitState() {
    ctx.bus.emit('run:state', getRunState());
  }
  function getRunState() {
    const activeRuns = [...runs.values()].filter((r) => r.status === 'running');
    return {
      running: activeRuns.length > 0 || debugState.active,
      runningCount: activeRuns.length + (debugState.active ? 1 : 0),
      debugActive: debugState.active,
      debugPaused: debugState.paused,
      debugStarting: debugState.starting,
      debugFile: debugState.file,
      currentRunId
    };
  }

  function resetDebugState(keepFile = false) {
    debugState.active = false;
    debugState.starting = false;
    debugState.paused = false;
    debugState.reason = '';
    debugState.description = '';
    debugState.callFrames = [];
    debugState.selectedFrameId = null;
    debugState.scopes = [];
    debugState.scopesLoading = false;
    if (!keepFile) debugState.file = null;
    for (const w of watch) { w.pending = true; w.value = ''; }
    try { ctx.editor.clearDebugLocation(); } catch (_) { /* noop */ }
    renderToolbar();
    render();
    emitState();
  }

  /* ------------------------------ Rendering ------------------------------ */
  function renderToolbar() {
    if (!debugState.active) {
      toolbarEl.classList.add('hidden');
      toolbarEl.innerHTML = '';
      return;
    }
    toolbarEl.classList.remove('hidden');
    const frame = debugState.callFrames.find((f) => f.id === debugState.selectedFrameId);
    const loc = frame ? `${basename(frame.filePath || debugState.file || '')}:${frame.line}` : basename(debugState.file || '');
    const status = debugState.starting
      ? '正在启动调试器…'
      : debugState.paused
        ? `已暂停 · <strong>${escapeHtml(loc)}</strong>${frame ? ` · ${escapeHtml(frame.functionName)}` : ''}`
        : '调试运行中…';
    toolbarEl.innerHTML = `
      <button class="dt-btn resume" data-dbg-act="resume" title="继续 (F5)" ${debugState.starting ? 'disabled' : ''}>${icon('Play', 15)}</button>
      <button class="dt-btn" data-dbg-act="pause" title="暂停 (F6)" ${(!debugState.paused && !debugState.starting) ? '' : 'disabled'}>${icon('Pause', 15)}</button>
      <button class="dt-btn" data-dbg-act="stepOver" title="单步跳过 (F10)" ${debugState.paused ? '' : 'disabled'}>${icon('StepForward', 15)}</button>
      <button class="dt-btn" data-dbg-act="stepInto" title="单步进入 (F11)" ${debugState.paused ? '' : 'disabled'}>${icon('ArrowDownToLine', 15)}</button>
      <button class="dt-btn" data-dbg-act="stepOut" title="单步跳出 (Shift+F11)" ${debugState.paused ? '' : 'disabled'}>${icon('ArrowUpFromLine', 15)}</button>
      <span class="dt-sep"></span>
      <button class="dt-btn" data-dbg-act="restart" title="重新启动 (Ctrl+Shift+F5)">${icon('RotateCcw', 15)}</button>
      <button class="dt-btn stop" data-dbg-act="stop" title="停止 (Shift+F5)">${icon('Square', 14)}</button>
      <span class="dt-sep"></span>
      <span class="dt-status">${status}</span>`;
  }

  function renderTop(activeRuns) {
    const dbg = debugState;
    let top = '';
    if (dbg.active) {
      const frame = dbg.callFrames.find((f) => f.id === dbg.selectedFrameId);
      const loc = frame ? `${basename(frame.filePath || dbg.file || '')}:${frame.line}` : basename(dbg.file || '');
      const lineCls = dbg.paused ? 'paused' : 'active';
      const statusText = dbg.starting
        ? '正在启动调试器…'
        : dbg.paused
          ? `已暂停在 ${escapeHtml(loc)}${dbg.reason ? ` · ${escapeHtml(reasonLabel(dbg.reason))}` : ''}`
          : '调试运行中…';
      top += `<div class="run-status-line ${lineCls}"><span class="run-dot"></span><span>${statusText}</span></div>`;
      top += `<div class="run-btn-row">
        ${dbg.paused
          ? `<button class="btn btn-primary btn-sm" data-run-act="resume" title="继续 F5">${icon('Play', 13)} 继续</button>`
          : `<button class="btn btn-secondary btn-sm" data-run-act="pause" title="暂停 F6" ${dbg.starting ? 'disabled' : ''}>${icon('Pause', 13)} 暂停</button>`}
        <button class="btn btn-secondary btn-sm" data-run-act="stepOver" title="单步跳过 F10" ${dbg.paused ? '' : 'disabled'}>${icon('StepForward', 13)} 跳过</button>
      </div>
      <div class="run-btn-row">
        <button class="btn btn-secondary btn-sm" data-run-act="stepInto" title="单步进入 F11" ${dbg.paused ? '' : 'disabled'}>${icon('ArrowDownToLine', 13)} 进入</button>
        <button class="btn btn-secondary btn-sm" data-run-act="stepOut" title="单步跳出 Shift+F11" ${dbg.paused ? '' : 'disabled'}>${icon('ArrowUpFromLine', 13)} 跳出</button>
        <button class="btn btn-danger btn-sm" data-run-act="stop" title="停止调试 Shift+F5">${icon('Square', 12)} 停止</button>
      </div>
      <div class="run-hint">调试文件：${escapeHtml(relDisplay(dbg.file || ''))} · 可在编辑器行号旁点击设置断点</div>`;
    } else {
      const info = activeInfo;
      const canRun = Boolean(info && info.runnable);
      const canDebug = Boolean(info && info.debuggable);
      const isRunning = activeRuns.length > 0;
      top += `<button class="btn btn-primary run-primary-btn" data-run-act="run" title="运行当前文件 (Ctrl+F5)">
        ${icon(isRunning ? 'RotateCw' : 'Play', 14)} <span>${isRunning ? '重新运行当前文件' : '运行当前文件'}</span>
        <span style="margin-left:auto;opacity:.7;font-size:10.5px">Ctrl+F5</span>
      </button>`;
      top += `<div class="run-btn-row">
        <button class="btn btn-secondary btn-sm" data-run-act="debug" title="调试当前文件 (F5)" ${canDebug ? '' : 'disabled'}>${icon('Bug', 13)} 开始调试</button>
        ${isRunning
          ? `<button class="btn btn-danger btn-sm" data-run-act="stopRun" title="停止运行 (Shift+F5)">${icon('Square', 12)} 停止运行</button>`
          : `<button class="btn btn-secondary btn-sm" data-run-act="runCommand" title="在工作区执行自定义 Shell 命令">${icon('Terminal', 13)} 运行命令…</button>`}
      </div>`;
      if (info) {
        const hint = !info.runnable
          ? `“${info.name}” 是 ${info.langName} 文件，暂不支持直接运行。可以打开终端手动执行，或使用“运行命令…”。`
          : info.debuggable
            ? `已就绪：${info.name}（${info.langName}）· 点击行号旁可添加断点，按 F5 开始调试。`
            : `已就绪：${info.name}（${info.langName}）· 该语言可直接运行；断点调试目前支持 JavaScript / TypeScript。`;
        top += `<div class="run-hint">${escapeHtml(hint)}</div>`;
      } else {
        top += `<div class="run-hint">打开一个已保存的代码文件后，即可运行或调试它。在终端面板中也可以直接执行任意命令。</div>`;
      }
    }
    return `<div class="run-top">${top}</div>`;
  }

  function reasonLabel(reason) {
    return {
      breakpoint: '断点', step: '单步', exception: '异常', debugCommand: '暂停命令',
      other: '其他', 'OOM': '内存溢出', 'assert': '断言', 'DOM': 'DOM', 'EventListener': '事件监听', 'promiseRejection': 'Promise 拒绝'
    }[reason] || reason || '暂停';
  }

  function renderSectionHead(id, title, count, actionsHtml = '') {
    return `<div class="section-head ${collapsedSections[id] ? 'collapsed' : ''}" data-run-section="${id}">
      <span class="chev">${icon('ChevronDown', 13)}</span>
      <span class="sh-title">${title}</span>
      <span class="sh-meta">${count}</span>
      <span class="sh-actions">${actionsHtml}</span>
    </div>`;
  }

  function render() {
    const activeRuns = [...runs.values()].filter((r) => r.status === 'running');
    const ws = ctx.state.workspace;

    // ---- Breakpoints ----
    const bpFiles = [...breakpoints.keys()].filter((f) => breakpoints.get(f)?.size).sort((a, b) => a.localeCompare(b));
    let bpHtml = '';
    if (!bpFiles.length) {
      bpHtml = `<div class="run-hint" style="padding:4px 12px 8px">还没有断点。打开 JavaScript / TypeScript 文件后，点击行号左侧的空白区域即可添加断点（F9）。</div>`;
    } else {
      for (const file of bpFiles) {
        const exists = ws ? true : true;
        void exists;
        const lines = getBreakpointsForFile(file);
        for (const ln of lines) {
          bpHtml += `<div class="bp-row" data-bp-file="${escapeHtml(file)}" data-bp-line="${ln}" title="${escapeHtml(file)} : ${ln}">
            <span class="bp-dotmark"></span>
            <span class="bp-file">${escapeHtml(relDisplay(file))}</span>
            <span class="bp-line">:${ln}</span>
            <button class="icon-btn xs danger" data-bp-remove title="移除断点">${icon('X', 13)}</button>
          </div>`;
        }
      }
    }
    const totalBps = bpFiles.reduce((n, f) => n + breakpoints.get(f).size, 0);

    // ---- Call stack ----
    let framesHtml = '';
    if (!debugState.active) {
      framesHtml = `<div class="run-hint" style="padding:4px 12px 8px">当前没有活动的调试会话。在 JavaScript / TypeScript 文件中按 F5 开始调试。</div>`;
    } else if (debugState.paused && debugState.callFrames.length) {
      framesHtml = debugState.callFrames.map((f) => `<div class="frame-row ${f.id === debugState.selectedFrameId ? 'selected' : ''}" data-frame-id="${escapeHtml(f.id)}" title="${escapeHtml(f.filePath || '')} : ${f.line}">
        <span style="color:var(--accent);display:inline-flex">${icon(f.index === 0 ? 'CircleDot' : 'CornerDownRight', 13)}</span>
        <span class="frame-fn">${escapeHtml(f.functionName || '(匿名函数)')}</span>
        <span class="frame-loc">${escapeHtml(basename(f.filePath || debugState.file || '') || '…')}:${f.line}</span>
      </div>`).join('');
    } else {
      framesHtml = `<div class="run-hint" style="padding:4px 12px 8px">${debugState.starting ? '正在连接调试器…' : '程序正在运行，暂停后会在此显示调用栈。'}</div>`;
    }

    // ---- Variables ----
    let varsHtml = '';
    if (!debugState.paused) {
      varsHtml = `<div class="run-hint" style="padding:4px 12px 8px">${debugState.active ? '程序运行时无法查看变量，请在断点处暂停。' : '启动调试并在断点处暂停后，这里会显示当前作用域的变量。'}</div>`;
    } else if (debugState.scopesLoading) {
      varsHtml = `<div class="run-hint" style="padding:4px 12px 8px;display:flex;align-items:center;gap:6px"><span class="spin">${icon('RefreshCw', 12)}</span> 正在读取变量…</div>`;
    } else if (!debugState.scopes.length) {
      varsHtml = `<div class="run-hint" style="padding:4px 12px 8px">当前作用域没有可显示的局部变量（可能位于模块顶层）。</div>`;
    } else {
      for (const scope of debugState.scopes) {
        if (!scope.variables || !scope.variables.length) continue;
        varsHtml += `<div class="scope-block">
          <div class="scope-title">${escapeHtml(scope.label || scope.type)}</div>
          ${scope.variables.map((v) => `<div class="var-row" title="${escapeHtml(v.name)} = ${escapeHtml(v.value)}">
            <span class="var-name">${escapeHtml(v.name)}</span>
            <span class="var-sep">=</span>
            <span class="var-value">${escapeHtml(v.value)}</span>
          </div>`).join('')}
        </div>`;
      }
      if (!varsHtml) varsHtml = `<div class="run-hint" style="padding:4px 12px 8px">当前作用域没有可显示的局部变量。</div>`;
    }

    // ---- Watch ----
    const watchRows = watch.map((w, i) => {
      const valText = w.pending ? (debugState.paused ? '计算中…' : '未暂停') : (w.ok ? w.value : `⚠ ${w.value}`);
      return `<div class="watch-row" title="${escapeHtml(w.expr)} = ${escapeHtml(w.ok ? w.value : (w.value || ''))}">
        <span class="watch-expr">${escapeHtml(w.expr)}</span>
        <span class="watch-val ${w.pending || !debugState.paused ? 'pending' : ''}" style="${!w.ok && !w.pending ? 'color:var(--red)' : ''}">${escapeHtml(valText)}</span>
        <button class="icon-btn xs danger" data-watch-remove="${i}" title="移除监视表达式">${icon('X', 12)}</button>
      </div>`;
    }).join('');

    const runtimeList = supportedRuntimes.map((r) => r.name).join(' · ');

    scrollEl.innerHTML = `
      <div class="run-wrap">
        ${renderTop(activeRuns)}
        ${activeRuns.length ? `<div class="run-hint" style="padding:0 12px 8px">正在运行：${escapeHtml(activeRuns.map((r) => r.label || relDisplay(r.file || '')).join('、'))}</div>` : ''}
        <div class="run-sections">
          <div class="run-section">
            ${renderSectionHead('bps', '断点', totalBps, totalBps ? `<button class="icon-btn xs" data-run-act="clear-bps" title="移除所有断点">${icon('Trash2', 12)}</button>` : '')}
            <div class="${collapsedSections.bps ? 'hidden' : ''}">${bpHtml}</div>
          </div>
          <div class="run-section">
            ${renderSectionHead('frames', '调用栈', debugState.callFrames.length)}
            <div class="${collapsedSections.frames ? 'hidden' : ''}">${framesHtml}</div>
          </div>
          <div class="run-section">
            ${renderSectionHead('vars', '变量', debugState.scopes.reduce((n, s) => n + (s.variables?.length || 0), 0))}
            <div class="${collapsedSections.vars ? 'hidden' : ''}">${varsHtml}</div>
          </div>
          <div class="run-section">
            ${renderSectionHead('watch', '监视', watch.length)}
            <div class="${collapsedSections.watch ? 'hidden' : ''}">
              <div class="watch-add">
                <input class="input selectable" data-role="watch-input" placeholder="添加监视表达式，例如 user.name" spellcheck="false" autocomplete="off" />
                <button class="btn btn-secondary btn-sm" data-run-act="add-watch" title="添加监视">${icon('Plus', 13)}</button>
              </div>
              ${watchRows || '<div class="run-hint" style="padding:2px 12px 8px">监视表达式会在暂停时求值，便于跟踪变量与属性变化。</div>'}
            </div>
          </div>
        </div>
        <div class="run-hint" style="padding:10px 12px 18px">内置运行器：${escapeHtml(runtimeList || 'JavaScript · TypeScript · Python · C · C++ · Go · Java · Rust · Shell · P-Lang')}${debugState.active ? '' : '<br/>断点调试：Node.js Inspector（JavaScript / TypeScript）'}</div>
      </div>`;

    const wi = scrollEl.querySelector('[data-role="watch-input"]');
    if (wi) {
      wi.value = watchDraft;
      if (watchInputFocused) wi.focus();
    }
  }

  /* ------------------------------ Run logic ------------------------------ */
  function handleRunnerEvent(ev) {
    if (!ev || !ev.id) return;
    let run = runs.get(ev.id);
    if (!run) {
      run = { id: ev.id, file: ev.file || null, label: ev.label || '', language: ev.language || '', status: 'running', code: null };
      runs.set(ev.id, run);
    }
    if (ev.type === 'start') {
      run.status = 'running';
      if (pendingRunStart) { currentRunId = ev.id; pendingRunStart = false; runningInfo = run; }
      if (ev.id === currentRunId) {
        appendOutput(`▶ 运行：${run.label || ''}\n`, 'meta');
      }
      render(); emitState();
      return;
    }
    if (ev.id !== currentRunId) {
      if (ev.type === 'exit') { run.status = 'exited'; run.code = ev.code; if (currentRunId === ev.id) currentRunId = null; emitState(); }
      return;
    }
    if (ev.type === 'step') {
      appendOutput(ev.label ? `$ ${ev.label}\n` : '', 'step');
    } else if (ev.type === 'stdout') {
      appendOutput(ev.text || '', undefined);
    } else if (ev.type === 'stderr') {
      appendOutput(ev.text || '', 'stderr');
    } else if (ev.type === 'exit') {
      run.status = 'exited';
      run.code = ev.code;
      appendOutput(`\n[进程已结束，退出码 ${ev.code ?? '—'}${ev.signal ? `，信号 ${ev.signal}` : ''}]\n`, ev.code === 0 ? 'ok' : 'stderr');
      ctx.bus.emit('run:exit', { id: ev.id, code: ev.code });
      render(); emitState();
    }
  }

  async function runActive(options = {}) {
    activeInfo = computeActiveInfo();
    const target = options.file || activeInfo?.path;
    if (!target) {
      ctx.overlays.toast('请先打开并保存一个代码文件', 'warning', { timeout: 2200 });
      return;
    }
    const lang = detectLanguage(target);
    if (!languageIsRunnable(lang)) {
      ctx.overlays.toast(`暂不支持直接运行 ${languageName(lang)} 文件，可在终端或“运行命令”中手动执行`, 'warning', { timeout: 2800 });
      return;
    }
    // Kill any previous active runs so the output panel tracks the latest run cleanly.
    const prev = [...runs.values()].filter((r) => r.status === 'running');
    for (const r of prev) { try { await api.runner.kill(r.id); } catch (_) { /* noop */ } }
    currentRunId = null;
    pendingRunStart = true;
    try {
      const info = await api.runner.run({ file: target, cwd: ctx.state.workspace?.path || dirname(target) });
      if (!runs.has(info.id)) runs.set(info.id, { id: info.id, file: target, label: info.label, status: 'running', code: null });
      if (pendingRunStart) { currentRunId = info.id; pendingRunStart = false; }
      runningInfo = { id: info.id, label: info.label, file: target };
      ctx.panel?.show?.('output', { channel: 'output' });
      ctx.panel?.setVisible?.(true);
      render(); emitState();
    } catch (err) {
      pendingRunStart = false; runningInfo = null;
      appendOutput(`运行失败：${err.message || err}\n`, 'stderr');
      ctx.panel?.show?.('output', { channel: 'output' });
      ctx.panel?.setVisible?.(true);
      ctx.overlays.toast(err.message || '运行失败', 'error');
      emitState();
    }
  }

  async function stopRuns() {
    const active = [...runs.values()].filter((r) => r.status === 'running');
    if (!active.length) { ctx.overlays.toast('当前没有正在运行的程序', 'info', { timeout: 1600, record: false }); return; }
    for (const r of active) { try { await api.runner.kill(r.id); } catch (_) { /* noop */ } }
    appendOutput('\n[已请求终止正在运行的程序]\n', 'meta');
    ctx.overlays.toast('已停止运行', 'info', { timeout: 1600, record: false });
  }

  async function runCommand() {
    const ws = ctx.state.workspace;
    if (!ws) { ctx.overlays.toast('请先打开一个文件夹，再执行自定义命令', 'warning'); return; }
    const cmd = await ctx.overlays.prompt({
      title: '运行命令',
      message: '输入要在工作区根目录执行的 Shell 命令',
      placeholder: '例如 npm install、node src/app.js 或 ls -la',
      confirmLabel: '运行'
    });
    if (!cmd || !cmd.trim()) return;
    const prev = [...runs.values()].filter((r) => r.status === 'running');
    for (const r of prev) { try { await api.runner.kill(r.id); } catch (_) { /* noop */ } }
    currentRunId = null;
    pendingRunStart = true;
    try {
      const info = await api.runner.run({ file: null, cwd: ws.path, command: cmd.trim() });
      if (!runs.has(info.id)) runs.set(info.id, { id: info.id, file: null, label: info.label, status: 'running', code: null });
      if (pendingRunStart) { currentRunId = info.id; pendingRunStart = false; }
      ctx.panel?.show?.('output', { channel: 'output' });
      ctx.panel?.setVisible?.(true);
      render(); emitState();
    } catch (err) {
      pendingRunStart = false;
      ctx.overlays.toast(err.message || '无法执行命令', 'error');
    }
  }

  /* ------------------------------ Debug logic ------------------------------ */
  async function startDebug(fileArg) {
    const file = fileArg || activeInfo?.path || computeActiveInfo()?.path;
    if (!file) { ctx.overlays.toast('请先打开并保存一个 JavaScript / TypeScript 文件', 'warning', { timeout: 2400 }); return; }
    const lang = detectLanguage(file);
    if (!languageSupportsDebug(lang)) {
      ctx.overlays.toast(`断点调试目前支持 JavaScript / TypeScript 文件（当前为 ${languageName(lang)}）`, 'warning', { timeout: 2800 });
      return;
    }
    if (debugState.active) {
      restartingFile = null;
      ignoreNextExited = true;
      try { await api.debug.stop(); } catch (_) { ignoreNextExited = false; }
      debugState.active = false; debugState.paused = false; debugState.starting = false;
    }
    // Make sure the latest on-disk content is what gets debugged; auto-save dirty tabs when enabled.
    try { await ctx.editor.saveFile?.(file, { silent: true, auto: true }); } catch (_) { /* noop */ }

    debugState.active = true;
    debugState.starting = true;
    debugState.paused = false;
    debugState.file = file;
    debugState.reason = '';
    debugState.description = '';
    debugState.callFrames = [];
    debugState.selectedFrameId = null;
    debugState.scopes = [];
    for (const w of watch) { w.pending = true; w.value = ''; }
    const bps = [...breakpoints.entries()].filter(([, s]) => s.size).map(([f, s]) => ({ file: f, lines: [...s].sort((a, b) => a - b) }));
    appendOutput(`\n● 开始调试：${relDisplay(file)}（已加载 ${bps.reduce((n, b) => n + b.lines.length, 0)} 个断点）\n`, 'meta');
    pushConsole(`调试会话已启动：${relDisplay(file)}`, 'cl-sys');
    ctx.panel?.show?.('debug');
    ctx.panel?.setVisible?.(true);
    renderToolbar();
    render();
    emitState();
    try {
      const res = await api.debug.start({ file, cwd: ctx.state.workspace?.path || dirname(file), breakpoints: bps });
      if (!res || res.ok === false) {
        pushConsole('调试器启动失败，请查看输出面板中的错误信息。', 'cl-err');
        resetDebugState();
      }
    } catch (err) {
      pushConsole(`调试器启动失败：${err.message || err}`, 'cl-err');
      appendOutput(`调试器启动失败：${err.message || err}\n`, 'stderr');
      resetDebugState();
    }
  }

  async function stopDebug() {
    if (!debugState.active) return;
    restartingFile = null;
    try { await api.debug.stop(); } catch (_) { /* noop */ }
  }

  async function restartDebug() {
    const file = debugState.file || activeInfo?.path;
    if (!file) return;
    if (debugState.active) {
      restartingFile = file;
      try { await api.debug.stop(); } catch (_) { restartingFile = null; resetDebugState(); }
    } else {
      await startDebug(file);
    }
  }

  async function debugControl(action) {
    if (!debugState.active) {
      if (action === 'resume') await startDebug();
      else if (action === 'stepOver' || action === 'stepInto' || action === 'stepOut') await startDebug();
      return;
    }
    if (debugState.starting && action !== 'stop') return;
    if (action === 'pause' && (debugState.paused || !debugState.active)) return;
    if (action !== 'pause' && action !== 'resume' && !debugState.paused && action !== 'stop') return;
    try {
      const res = await api.debug.control(action);
      if (res && res.ok === false) ctx.overlays.toast(res.error || '调试命令执行失败', 'error', { timeout: 2200 });
    } catch (err) {
      ctx.overlays.toast(err.message || '调试命令执行失败', 'error', { timeout: 2200 });
    }
  }

  async function loadScopes() {
    const my = ++inspectSeq;
    if (!debugState.paused || !debugState.selectedFrameId) {
      debugState.scopes = []; debugState.scopesLoading = false; render(); return;
    }
    debugState.scopesLoading = true;
    render();
    try {
      const res = await api.debug.inspectFrame(debugState.selectedFrameId);
      if (my !== inspectSeq) return;
      debugState.scopes = res?.scopes || [];
    } catch (err) {
      if (my !== inspectSeq) return;
      debugState.scopes = [];
      pushConsole(`读取作用域变量失败：${err.message || err}`, 'cl-err');
    }
    debugState.scopesLoading = false;
    render();
  }

  async function evalWatches() {
    const my = ++scopeSeq;
    if (!debugState.paused) {
      for (const w of watch) { w.pending = true; }
      render();
      return;
    }
    for (const w of watch) { w.pending = true; }
    render();
    const frameId = debugState.selectedFrameId || null;
    for (const w of watch) {
      if (my !== scopeSeq) return;
      try {
        const res = await api.debug.evaluate(w.expr, frameId);
        if (my !== scopeSeq) return;
        w.ok = Boolean(res?.ok);
        w.value = res?.value ?? '';
        w.pending = false;
      } catch (err) {
        if (my !== scopeSeq) return;
        w.ok = false; w.value = err.message || String(err); w.pending = false;
      }
      render();
    }
  }

  function handleDebugEvent(ev) {
    if (!ev || !ev.type) return;
    switch (ev.type) {
      case 'started': {
        if (!debugState.active) return;
        debugState.starting = false;
        pushConsole(`调试器已连接，正在运行直到命中断点…`, 'cl-sys');
        renderToolbar(); render(); emitState();
        break;
      }
      case 'paused': {
        if (!debugState.active) return;
        const frames = ev.callFrames || [];
        debugState.starting = false;
        debugState.paused = true;
        debugState.reason = ev.reason || 'other';
        debugState.description = ev.description || '';
        debugState.callFrames = frames;
        debugState.selectedFrameId = frames[0]?.id || null;
        const top = frames[0];
        const loc = top ? `${relDisplay(top.filePath || debugState.file || '')}:${top.line}` : relDisplay(debugState.file || '');
        pushConsole(`⏸ 已暂停 ${top ? `于 ${top.functionName} (${loc})` : ''} · ${reasonLabel(debugState.reason)}${debugState.description ? ` · ${debugState.description}` : ''}`, 'cl-paused');
        if (top) {
          const targetFile = top.filePath || debugState.file;
          ctx.editor.jumpToDebugLocation(targetFile, top.line).catch(() => {});
          try { ctx.explorer?.revealPath?.(targetFile); } catch (_) { /* noop */ }
        }
        renderToolbar(); render(); emitState();
        loadScopes();
        evalWatches();
        break;
      }
      case 'resumed': {
        if (!debugState.active) return;
        debugState.paused = false;
        debugState.callFrames = [];
        debugState.selectedFrameId = null;
        debugState.scopes = [];
        debugState.scopesLoading = false;
        for (const w of watch) { w.pending = true; }
        try { ctx.editor.clearDebugLocation(); } catch (_) { /* noop */ }
        pushConsole('▶ 继续运行…', 'cl-sys');
        renderToolbar(); render(); emitState();
        break;
      }
      case 'output': {
        if (!debugState.active && !restartingFile) { /* late output after exit: still log */ }
        appendDebugOut(ev.text || '', ev.stream || 'stdout');
        break;
      }
      case 'exited': {
        if (ignoreNextExited) { ignoreNextExited = false; pushConsole('■ 调试会话已停止', 'cl-sys'); break; }
        const rf = restartingFile;
        restartingFile = null;
        const wasActive = debugState.active;
        if (ev.forced) pushConsole('■ 调试会话已停止', 'cl-sys');
        else pushConsole(`■ 调试会话已结束${ev.code != null ? `，退出码 ${ev.code}` : ''}${ev.signal ? `（${ev.signal}）` : ''}`, ev.code === 0 || ev.code == null ? 'cl-sys' : 'cl-err');
        if (wasActive || debugState.file) {
          appendOutput(`\n[调试会话结束${ev.code != null ? `，退出码 ${ev.code}` : ''}${ev.signal ? `，信号 ${ev.signal}` : ''}]\n`, ev.code === 0 || ev.forced ? 'ok' : 'stderr');
        }
        resetDebugState();
        if (rf) setTimeout(() => { startDebug(rf); }, 80);
        else if (!ev.forced && ev.code != null) {
          ctx.overlays.toast(`调试结束，退出码 ${ev.code}`, ev.code === 0 ? 'success' : 'warning', { timeout: 2000, record: false });
        }
        break;
      }
      default: break;
    }
  }

  /* --------------------------- Console evaluation --------------------------- */
  async function evaluateConsole(expr) {
    const expression = String(expr ?? '').trim();
    pushConsole(expression, 'cl-input');
    if (!expression) return { ok: false, value: '' };
    consoleHistory = consoleHistory.filter((x) => x !== expression);
    consoleHistory.push(expression);
    consoleHistoryIdx = -1;
    if (!debugState.active) {
      pushConsole('当前没有活动的调试会话。按 F5 启动调试后即可在控制台中求值。', 'cl-err');
      return { ok: false, value: '当前没有活动的调试会话' };
    }
    try {
      const res = await api.debug.evaluate(expression, debugState.paused ? debugState.selectedFrameId : null);
      if (res?.ok) {
        pushConsole(res.value, 'cl-result');
        return res;
      }
      pushConsole(res?.value || '求值失败', 'cl-err');
      return res || { ok: false, value: '求值失败' };
    } catch (err) {
      pushConsole(err.message || String(err), 'cl-err');
      return { ok: false, value: err.message || String(err) };
    }
  }

  /* ------------------------------ Events ------------------------------ */
  scrollEl.addEventListener('click', async (e) => {
    const actBtn = e.target.closest('[data-run-act]');
    if (actBtn) {
      e.stopPropagation();
      const act = actBtn.dataset.runAct;
      if (act === 'run') await runActive();
      else if (act === 'debug') { activeInfo = computeActiveInfo(); if (debugState.active) { if (debugState.paused) await debugControl('resume'); } else await startDebug(activeInfo?.path); }
      else if (act === 'resume') await debugControl('resume');
      else if (act === 'pause') await debugControl('pause');
      else if (act === 'stepOver') await debugControl('stepOver');
      else if (act === 'stepInto') await debugControl('stepInto');
      else if (act === 'stepOut') await debugControl('stepOut');
      else if (act === 'stop') await stopDebug();
      else if (act === 'stopRun') await stopRuns();
      else if (act === 'runCommand') await runCommand();
      else if (act === 'clear-bps') {
        const ok = await ctx.overlays.confirm({ title: '移除所有断点', message: '确定要移除工作区中的所有断点吗？', confirmLabel: '全部移除', danger: true });
        if (ok) clearAllBreakpoints();
      } else if (act === 'add-watch') submitWatch();
      return;
    }
    const bpRemove = e.target.closest('[data-bp-remove]');
    if (bpRemove) {
      e.stopPropagation();
      const row = bpRemove.closest('[data-bp-file]');
      if (row) toggleBreakpoint(row.dataset.bpFile, Number(row.dataset.bpLine));
      return;
    }
    const watchRemove = e.target.closest('[data-watch-remove]');
    if (watchRemove) {
      e.stopPropagation();
      const idx = Number(watchRemove.dataset.watchRemove);
      watch.splice(idx, 1);
      saveWatch();
      render();
      return;
    }
    const sec = e.target.closest('[data-run-section]');
    if (sec) {
      const id = sec.dataset.runSection;
      collapsedSections[id] = !collapsedSections[id];
      render();
      return;
    }
    const frame = e.target.closest('[data-frame-id]');
    if (frame) {
      const id = frame.dataset.frameId;
      debugState.selectedFrameId = id;
      const f = debugState.callFrames.find((x) => x.id === id);
      if (f) {
        ctx.editor.jumpToDebugLocation(f.filePath || debugState.file, f.line).catch(() => {});
      }
      render();
      loadScopes();
      evalWatches();
      return;
    }
    const bpRow = e.target.closest('[data-bp-file]');
    if (bpRow) {
      const file = bpRow.dataset.bpFile;
      const line = Number(bpRow.dataset.bpLine);
      try {
        await ctx.editor.openFile(file, { preview: true });
        await ctx.editor.revealLocation(file, { line, column: 1, focus: true });
      } catch (err) {
        ctx.overlays.toast(err.message || '无法打开断点所在文件', 'error');
      }
    }
  });

  scrollEl.addEventListener('input', (e) => {
    if (e.target.matches('[data-role="watch-input"]')) watchDraft = e.target.value;
  });
  scrollEl.addEventListener('focusin', (e) => {
    if (e.target.matches('[data-role="watch-input"]')) watchInputFocused = true;
  });
  scrollEl.addEventListener('focusout', (e) => {
    if (e.target.matches('[data-role="watch-input"]')) watchInputFocused = false;
  });
  scrollEl.addEventListener('keydown', (e) => {
    if (e.target.matches('[data-role="watch-input"]') && e.key === 'Enter') { e.preventDefault(); submitWatch(); }
    if (e.target.matches('[data-role="watch-input"]') && e.key === 'Escape') { watchDraft = ''; e.target.value = ''; e.target.blur(); }
  });

  rootEl.querySelector('.view-actions').addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-run-act]');
    if (!btn) return;
    if (btn.dataset.runAct === 'run') await runActive();
    else if (btn.dataset.runAct === 'debug') { activeInfo = computeActiveInfo(); if (debugState.active) await debugControl('resume'); else await startDebug(activeInfo?.path); }
  });

  toolbarEl.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-dbg-act]');
    if (!btn) return;
    const act = btn.dataset.dbgAct;
    if (act === 'stop') await stopDebug();
    else if (act === 'restart') await restartDebug();
    else await debugControl(act);
  });

  function submitWatch() {
    const input = scrollEl.querySelector('[data-role="watch-input"]');
    const expr = (input ? input.value : watchDraft).trim();
    if (!expr) return;
    if (watch.some((w) => w.expr === expr)) { ctx.overlays.toast('该监视表达式已存在', 'info', { timeout: 1500, record: false }); return; }
    watch.push({ expr, value: '', ok: true, pending: true });
    watchDraft = '';
    watchInputFocused = true;
    saveWatch();
    render();
    evalWatches();
  }

  api.runner.onEvent((ev) => handleRunnerEvent(ev));
  api.debug.onEvent((ev) => handleDebugEvent(ev));

  ctx.bus.on('editor:active', () => {
    activeInfo = computeActiveInfo();
    render();
  });
  ctx.bus.on('workspace:changed', () => {
    activeInfo = computeActiveInfo();
    render();
  });

  // Load supported runtimes once for the hint section.
  api.runner.list().then((list) => {
    supportedRuntimes = Array.isArray(list) ? list : [];
    render();
  }).catch(() => {});

  render();
  renderToolbar();

  return {
    rootEl,
    // run
    runActive,
    stopRuns,
    runCommand,
    getRunState,
    // debug
    startDebug,
    stopDebug,
    restartDebug,
    debugControl,
    evaluateConsole,
    getConsoleLogs,
    clearConsole,
    submitConsole: evaluateConsole,
    consoleHistoryPrev: (current) => {
      if (!consoleHistory.length) return null;
      if (consoleHistoryIdx === -1) consoleHistoryIdx = consoleHistory.length;
      if (consoleHistoryIdx > 0) consoleHistoryIdx--;
      return consoleHistory[consoleHistoryIdx] ?? current;
    },
    consoleHistoryNext: (current) => {
      if (consoleHistoryIdx === -1) return null;
      if (consoleHistoryIdx < consoleHistory.length - 1) { consoleHistoryIdx++; return consoleHistory[consoleHistoryIdx]; }
      consoleHistoryIdx = -1;
      return '';
    },
    // breakpoints
    toggleBreakpoint,
    getBreakpointsForFile,
    removeBreakpointsForFile,
    clearAllBreakpoints,
    isDebugActive: () => debugState.active
  };
}