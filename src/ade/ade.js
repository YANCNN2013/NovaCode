import { icon, fileIconHtml, languageName } from '../core/icons.js';
import { escapeHtml, debounce, relativePath, clamp } from '../core/utils.js';
import { resolveRendererProvider } from '../ai/providers.js';

const WIDTH_KEY = 'nova.aiWidth';
const OPEN_KEY = 'nova.aiOpen';
const MODE_KEY = 'nova.adeMode';

function inlineMd(text) {
  let s = escapeHtml(text);
  s = s.replace(/`([^`\n]+)`/g, (m, c) => `<code class="inline-code">${c}</code>`);
  s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<span style="color:var(--accent);text-decoration:underline">$1</span>');
  return s;
}

function renderTextBlocks(text) {
  const lines = String(text || '').split('\n');
  let html = '';
  let list = null;
  let para = [];
  let quote = [];
  const flushPara = () => { if (para.length) { html += `<p>${para.map((l) => inlineMd(l)).join('<br/>')}</p>`; para = []; } };
  const flushList = () => { if (list) { html += `</${list}>`; list = null; } };
  const flushQuote = () => { if (quote.length) { html += `<div class="md-quote">${quote.map((l) => inlineMd(l)).join('<br/>')}</div>`; quote = []; } };
  for (const raw of lines) {
    const line = raw.replace(/\s+$/, '');
    let m;
    if (!line.trim()) { flushPara(); flushList(); flushQuote(); continue; }
    if ((m = line.match(/^\s*#{1,4}\s+(.+)$/))) { flushPara(); flushList(); flushQuote(); html += `<h3>${inlineMd(m[1].replace(/\*\*/g, ''))}</h3>`; continue; }
    if ((m = line.match(/^\s*>\s?(.*)$/))) { flushPara(); flushList(); quote.push(m[1]); continue; }
    if ((m = line.match(/^\s*[-*+]\s+(.+)$/))) {
      flushPara(); flushQuote();
      if (list !== 'ul') { flushList(); html += '<ul>'; list = 'ul'; }
      html += `<li>${inlineMd(m[1])}</li>`;
      continue;
    }
    if ((m = line.match(/^\s*\d+[.)]\s+(.+)$/))) {
      flushPara(); flushQuote();
      if (list !== 'ol') { flushList(); html += '<ol>'; list = 'ol'; }
      html += `<li>${inlineMd(m[1])}</li>`;
      continue;
    }
    if (/^\s*(?:---+|\*\*\*+|___+)\s*$/.test(line)) { flushPara(); flushList(); flushQuote(); continue; }
    flushList(); flushQuote();
    para.push(line);
  }
  flushPara(); flushList(); flushQuote();
  return html;
}

function renderMarkdown(text) {
  const src = String(text || '').replace(/\r\n/g, '\n');
  const re = /```([\w+#.-]*)[ \t]*\n?([\s\S]*?)```/g;
  let html = '';
  let last = 0;
  let m;
  while ((m = re.exec(src))) {
    if (m.index > last) html += renderTextBlocks(src.slice(last, m.index));
    const lang = m[1] || 'text';
    const code = m[2].replace(/\n+$/, '');
    html += `<div class="ai-code">
      <div class="ai-code-head"><span>${escapeHtml(lang)}</span>
        <div class="ai-code-actions">
          <button class="ai-code-btn" data-code-action="copy" title="复制代码">${icon('Copy', 12)} 复制</button>
          <button class="ai-code-btn" data-code-action="insert" title="插入到当前编辑器光标位置">${icon('CornerDownRight', 12)} 插入</button>
        </div>
      </div>
      <pre><code>${escapeHtml(code)}</code></pre>
    </div>`;
    last = re.lastIndex;
  }
  if (last < src.length) html += renderTextBlocks(src.slice(last));
  return `<div class="ai-markdown">${html || '<p></p>'}</div>`;
}

const STATUS_META = {
  queued: { label: '排队中', cls: 'queued' },
  running: { label: '执行中', cls: 'running' },
  done: { label: '已完成', cls: 'done' },
  failed: { label: '失败', cls: 'failed' },
  cancelled: { label: '已取消', cls: 'cancelled' }
};

const TOOL_META = {
  list_files: { icon: 'FolderOpen', label: '浏览文件' },
  read_file: { icon: 'FileText', label: '读取文件' },
  search_files: { icon: 'Search', label: '搜索代码' },
  write_file: { icon: 'FilePen', label: '写入文件' },
  replace_in_file: { icon: 'Pencil', label: '修改文件' },
  run_command: { icon: 'Terminal', label: '执行命令' },
  git_status: { icon: 'GitBranch', label: 'Git 状态' }
};

export function createADE(ctx) {
  const api = window.nova;
  const panel = document.getElementById('ai-panel');
  const resizer = document.getElementById('ai-resizer');

  panel.innerHTML = `
    <div class="ai-header ade-header">
      <div class="ai-brand">
        <span class="ai-orb ade-orb">${icon('Bot', 14)}</span>
        <span class="ai-title">Nova ADE</span>
        <span class="ai-mode" data-role="mode">…</span>
      </div>
      <div class="ai-header-actions">
        <button class="icon-btn sm" data-ade-act="new" title="新建智能体任务">${icon('FilePlus2', 15)}</button>
        <button class="icon-btn sm" data-ade-act="settings" title="ADE 模型设置">${icon('Settings2', 15)}</button>
        <button class="icon-btn sm" data-ade-act="close" title="隐藏 ADE（Ctrl+Shift+A）">${icon('X', 15)}</button>
      </div>
    </div>
    <div class="ade-subbar">
      <span class="ade-sub-label">${icon('ShieldCheck', 12)} 权限</span>
      <select class="input ade-mode-select" data-role="mode-select" title="智能体权限模式">
        <option value="ask">每次确认（改文件/运行命令都询问）</option>
        <option value="auto-edit">自动改文件（命令需确认）</option>
        <option value="full-auto">全自动（自动改文件并执行命令）</option>
      </select>
      <span class="ade-subhint">快照可回滚</span>
    </div>
    <div class="ai-context-bar ade-context" data-role="context"></div>
    <div class="ai-messages ade-messages" data-role="messages"></div>
    <div class="ai-composer ade-composer">
      <div class="ai-input-wrap">
        <textarea class="ai-textarea selectable" data-role="input" rows="1" placeholder="描述任务目标，ADE 会规划步骤、修改文件并运行验证…" spellcheck="false"></textarea>
        <div class="ai-input-foot">
          <span class="hint" data-role="hint">Enter 发送 · Shift+Enter 换行</span>
          <button class="ai-send-btn" data-ade-act="send" title="派发任务 (Enter)" disabled>${icon('Send', 14)}</button>
        </div>
      </div>
      <div class="ai-footnote">Nova ADE 会在工作区内自主操作，修改前自动创建快照，可一键回滚 · <button data-ade-act="settings">配置模型</button></div>
    </div>`;

  const modeEl = panel.querySelector('[data-role="mode"]');
  const modeSelect = panel.querySelector('[data-role="mode-select"]');
  const contextEl = panel.querySelector('[data-role="context"]');
  const messagesEl = panel.querySelector('[data-role="messages"]');
  const inputEl = panel.querySelector('[data-role="input"]');
  const hintEl = panel.querySelector('[data-role="hint"]');
  const sendBtn = panel.querySelector('[data-ade-act="send"]');

  let open = true;
  let sessions = [];
  let sessionsById = new Map();
  let currentId = null;
  let currentSession = null;
  let renderTimer = 0;
  let lastCtxSig = '';
  let permissionBound = false;

  try {
    const savedMode = localStorage.getItem(MODE_KEY);
    if (['ask', 'auto-edit', 'full-auto'].includes(savedMode)) modeSelect.value = savedMode;
  } catch (_) { /* noop */ }

  function isBusy() {
    return Boolean(currentSession && (currentSession.status === 'queued' || currentSession.status === 'running'));
  }

  function providerInfo() {
    return resolveRendererProvider(ctx.state.settings || {});
  }

  function workspace() { return ctx.state.workspace || null; }

  /* ------------------------------ Width / open ------------------------------ */
  function applyWidth(w) {
    const maxW = Math.max(300, Math.min(640, (window.innerWidth || 1400) - 560));
    const width = clamp(Math.round(Number(w) || 380), 290, maxW);
    panel.style.width = `${width}px`;
    try { localStorage.setItem(WIDTH_KEY, String(width)); } catch (_) { /* noop */ }
    return width;
  }
  try { const saved = Number(localStorage.getItem(WIDTH_KEY)); if (saved) applyWidth(saved); } catch (_) { /* noop */ }

  resizer.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const startX = e.clientX;
    const startW = panel.getBoundingClientRect().width;
    resizer.classList.add('dragging');
    document.body.classList.add('resizing-col');
    const onMove = (ev) => {
      const maxW = Math.max(300, Math.min(640, (window.innerWidth || 1400) - 560));
      const w = clamp(startW - (ev.clientX - startX), 290, maxW);
      panel.style.width = `${w}px`;
    };
    const onUp = () => {
      resizer.classList.remove('dragging');
      document.body.classList.remove('resizing-col');
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      applyWidth(panel.getBoundingClientRect().width);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  });
  resizer.addEventListener('dblclick', () => applyWidth(400));

  function setOpen(v, opts = {}) {
    const want = Boolean(v);
    if (want && ctx.state.modules.ai === false) {
      if (!opts.silent) ctx.overlays.toast('ADE 智能体模块已停用，可在“扩展”中重新启用', 'info', { timeout: 2400 });
      return;
    }
    open = want;
    document.body.classList.toggle('ai-hidden', !open);
    document.body.classList.toggle('ade-active', true);
    if (!opts.keepPref) { try { localStorage.setItem(OPEN_KEY, open ? '1' : '0'); } catch (_) { /* noop */ } }
    ctx.bus.emit('ai:state', { open });
    if (open) {
      renderContext();
      updateChromeless();
      setTimeout(() => { try { inputEl.focus(); } catch (_) { /* noop */ } }, 40);
    }
  }
  function toggle(force) {
    if (typeof force === 'boolean') setOpen(force);
    else setOpen(!open);
  }
  function isOpen() { return open && ctx.state.modules.ai !== false; }

  /* ------------------------------ Context ------------------------------ */
  function collectContext() {
    const ws = workspace();
    const entry = ctx.editor?.getActiveFileEntry?.();
    const editor = ctx.editor?.getActiveEditor?.();
    let selectionPreview = '';
    if (entry && editor) {
      try {
        const sel = editor.getSelection();
        if (sel && !sel.isEmpty()) selectionPreview = entry.model.getValueInRange(sel).slice(0, 1400);
      } catch (_) { /* noop */ }
    }
    const fileProblems = entry ? (ctx.state.problems || []).filter((p) => p.path === entry.path || p.fileName === entry.name) : (ctx.state.problems || []);
    return {
      workspaceName: ws?.name || '',
      activeFile: entry && ws && entry.path ? relativePath(ws.path, entry.path) : (entry?.name || ''),
      language: entry?.languageName || (entry ? languageName(entry.language) : ''),
      selectionPreview,
      problems: fileProblems.slice(0, 10).map((p) => ({ severity: p.severity, line: p.line, column: p.column, message: p.message }))
    };
  }

  function renderContext() {
    const ws = workspace();
    const entry = ctx.editor?.getActiveFileEntry?.();
    const sig = [ws?.path || '', entry?.path || '', entry?.name || '', (ctx.state.problems || []).length].join('|');
    if (sig === lastCtxSig) return;
    lastCtxSig = sig;
    const chips = [];
    if (ws) chips.push(`<span class="ctx-chip on ade-chip" title="智能体的工作区沙箱">${icon('FolderOpen', 12)}<span>${escapeHtml(ws.name)}</span></span>`);
    else chips.push(`<span class="ctx-chip ade-chip off">${icon('FolderOpen', 12)}<span>未打开工作区</span></span>`);
    if (entry) chips.push(`<span class="ctx-chip on ade-chip" title="任务会把当前文件作为上下文">${fileIconHtml(entry.name, false, false, 12)}<span>${escapeHtml(entry.name)}</span></span>`);
    contextEl.innerHTML = chips.join('');
  }

  /* ------------------------------ Header / composer ------------------------------ */
  function updateChromeless() {
    const disabled = ctx.state.modules.ai === false;
    const info = providerInfo();
    if (disabled) modeEl.textContent = '已停用';
    else if (info.local) modeEl.textContent = `本地 · ${info.model}`;
    else if (info.configured) modeEl.textContent = `${info.label} · ${info.model}`;
    else modeEl.textContent = '未配置模型';
    modeEl.title = disabled
      ? 'ADE 模块已停用'
      : info.local
        ? `本地 LLM：${info.model}（独立推理进程，数据不出本机）`
        : info.configured
          ? `在线模型：${info.model}（${info.baseUrl}）`
          : '尚未配置模型，请在设置 → Nova ADE 中配置';
    const ws = workspace();
    if (disabled) hintEl.textContent = 'ADE 已停用，可在“扩展”中重新启用';
    else if (!ws) hintEl.textContent = '请先打开一个文件夹作为工作区';
    else if (!info.configured) hintEl.textContent = '请先配置本地或在线模型';
    else if (isBusy()) hintEl.textContent = '智能体正在执行任务…';
    else hintEl.textContent = info.local ? `本地推理 · ${info.model}` : `${info.label} · ${info.model}`;
    sendBtn.disabled = isBusy() || !inputEl.value.trim() || !ws || !info.configured || disabled;
    sendBtn.innerHTML = isBusy() ? `<span class="spin">${icon('RefreshCw', 14)}</span>${currentSession ? `<span class="ade-stop" data-ade-act="cancel" title="取消任务">${icon('Square', 12)}</span>` : ''}` : icon('Send', 14);
    sendBtn.title = isBusy() ? '任务执行中（点击停止按钮取消）' : '派发任务 (Enter)';
  }

  function updateSendOnly() {
    updateChromeless();
  }

  function autoResize() {
    inputEl.style.height = 'auto';
    inputEl.style.height = `${Math.min(150, Math.max(46, inputEl.scrollHeight || 46))}px`;
  }

  function scrollBottom() {
    messagesEl.scrollTop = messagesEl.scrollHeight;
  }

  function statusPill(status, rolledBack) {
    const meta = STATUS_META[status] || { label: status, cls: '' };
    return `<span class="ade-status-pill ${rolledBack ? 'rolled' : meta.cls}">${rolledBack ? '已回滚' : meta.label}</span>`;
  }

  /* ------------------------------ Hero ------------------------------ */
  function heroHtml() {
    const ws = workspace();
    const info = providerInfo();
    const disabled = ctx.state.modules.ai === false;
    const entry = ctx.editor?.getActiveFileEntry?.();
    const problems = ctx.state.problems || [];
    const suggestions = [
      { icon: 'Search', title: '审查并改进项目', desc: '浏览工作区结构，给出并落实改进', prompt: '请浏览当前工作区结构，找出最值得改进的 2–3 个地方，直接完成修改并运行验证。' },
      { icon: 'Bug', title: '诊断并修复问题', desc: '定位错误、修改代码并验证', prompt: entry ? `请分析当前文件 ${entry.name} 中的问题并直接修复，然后运行验证。` : '请检查工作区中的潜在问题并修复，然后运行验证。' },
      { icon: 'ListChecks', title: '补齐测试并运行', desc: '为现有代码写测试并执行', prompt: entry ? `请为当前文件 ${entry.name} 编写单元测试，并运行测试验证结果。` : '请为项目核心模块补充测试，并运行测试。' },
      { icon: 'FileText', title: '生成项目文档', desc: '阅读代码后产出 README', prompt: '请阅读项目代码，在工作区根目录生成或完善 README.md，说明安装、运行与项目结构。' }
    ];
    let notice = '';
    if (disabled) notice = `<div class="ade-alert warn">${icon('AlertTriangle', 13)} ADE 智能体模块当前已停用，请前往“扩展”重新启用。</div>`;
    else if (!ws) notice = `<div class="ade-alert warn">${icon('FolderOpen', 13)} 请先打开一个文件夹作为智能体工作区。<button class="btn btn-primary btn-sm" data-ade-act="open-folder">${icon('FolderOpen', 13)} 打开文件夹</button></div>`;
    else if (!info.configured) notice = `<div class="ade-alert warn">${icon('Sparkles', 13)} 尚未配置 LLM 模型。可以先用本地轻量模型（离线），或接入在线 API。<button class="btn btn-primary btn-sm" data-ade-act="settings">${icon('Settings2', 13)} 配置模型</button></div>`;
    else if (!entry && problems.length) notice = '';
    return `<div class="ai-hero ade-hero">
      <div class="ai-hero-orb ade-orb">${icon('Bot', 25)}</div>
      <h3>交给 ADE 一个目标</h3>
      <p>不是聊天，是交付任务。Nova ADE 会自主<b>规划</b>、<b>读写工作区文件</b>、<b>运行命令验证</b>，每个修改都有快照，可随时查看 Diff 或一键回滚。</p>
      ${notice}
      <div class="ai-suggestions ade-suggestions">
        ${suggestions.map((s) => `<button class="ai-suggestion ade-suggestion" data-ade-suggest="${escapeHtml(s.prompt)}" ${disabled || !ws ? 'disabled' : ''}>
          <b>${icon(s.icon, 13)} ${s.title}</b>
          <span>${s.desc}</span>
        </button>`).join('')}
      </div>
    </div>`;
  }

  /* ------------------------------ Timeline ------------------------------ */
  function renderPlan(plan, progress, running) {
    if (!plan || !plan.length) return '';
    return `<div class="ade-plan">
      <div class="ade-plan-head">${icon('ListChecks', 13)} 执行计划 <span class="faint">${Math.min(progress, plan.length)} / ${plan.length}</span></div>
      <ol class="ade-plan-list">
        ${plan.map((step, i) => {
          const done = i < progress;
          const active = !done && i === progress && running;
          return `<li class="ade-plan-step ${done ? 'done' : ''} ${active ? 'active' : ''}">
            <span class="ade-plan-dot">${done ? icon('Check', 11) : active ? '<span class="spin">' + icon('RefreshCw', 11) + '</span>' : (i + 1)}</span>
            <span>${escapeHtml(step)}</span>
          </li>`;
        }).join('')}
      </ol>
    </div>`;
  }

  function toolCard(evStart, evEnd) {
    const meta = TOOL_META[evStart.tool] || { icon: 'Wrench', label: evStart.tool };
    const done = Boolean(evEnd);
    const ok = evEnd ? Boolean(evEnd.ok) : null;
    const argsText = evStart.args && typeof evStart.args === 'object'
      ? Object.entries(evStart.args).filter(([, v]) => v !== undefined && v !== '' && v !== false).map(([k, v]) => `${k}: ${typeof v === 'string' ? v : JSON.stringify(v)}`).join(' · ')
      : '';
    const output = evEnd?.output ? String(evEnd.output).trim() : '';
    const outputHtml = output ? `<details class="ade-tool-details" ${ok === false ? 'open' : ''}><summary>查看输出</summary><pre>${escapeHtml(output)}</pre></details>` : '';
    const statusHtml = !done ? `<span class="spin ade-tool-spin">${icon('RefreshCw', 12)}</span>` : ok ? `<span class="ade-tool-ok">${icon('Check', 12)}</span>` : `<span class="ade-tool-fail">${icon('X', 12)}</span>`;
    return `<div class="ade-tool-card ${done ? (ok ? 'ok' : 'fail') : 'running'}">
      <div class="ade-tool-head">
        <span class="ade-tool-ico">${icon(meta.icon, 13)}</span>
        <span class="ade-tool-name">${escapeHtml(evStart.summary || meta.label)}</span>
        ${statusHtml}
      </div>
      ${argsText ? `<div class="ade-tool-args">${escapeHtml(argsText)}</div>` : ''}
      ${outputHtml}
    </div>`;
  }

  function renderEvents(events) {
    let html = '';
    for (let i = 0; i < events.length; i++) {
      const ev = events[i];
      if (ev.kind === 'thought') {
        html += `<div class="ade-ev thought"><div class="ade-ev-ico">${icon('Sparkles', 12)}</div><div class="ade-ev-body">${escapeHtml(ev.text || '')}</div></div>`;
      } else if (ev.kind === 'tool-start') {
        const end = events[i + 1]?.kind === 'tool-end' && events[i + 1]?.tool === ev.tool ? events[++i] : null;
        html += toolCard(ev, end);
      } else if (ev.kind === 'tool-end') {
        html += toolCard(ev, ev);
      } else if (ev.kind === 'command') {
        const ok = ev.exit_code === 0 && !ev.timed_out;
        html += `<div class="ade-command-card ${ok ? 'ok' : 'fail'}">
          <div class="ade-tool-head"><span class="ade-tool-ico">${icon('Terminal', 13)}</span><code>${escapeHtml(ev.command || '')}</code><span class="${ok ? 'ade-tool-ok' : 'ade-tool-fail'}">退出码 ${escapeHtml(String(ev.exit_code ?? '?'))}${ev.timed_out ? ' · 超时' : ''}</span></div>
          ${ev.output ? `<pre>${escapeHtml(ev.output)}</pre>` : ''}
        </div>`;
      } else if (ev.kind === 'final') {
        html += `<div class="ade-final-bubble"><div class="ade-final-head">${icon('Check', 13)} 智能体最终汇报</div>${renderMarkdown(ev.text || '')}</div>`;
      } else if (ev.kind === 'error') {
        html += `<div class="ade-alert error">${icon('AlertTriangle', 13)} ${escapeHtml(ev.text || '任务失败')}</div>`;
      } else if (ev.kind === 'info') {
        html += `<div class="ade-info-line">${icon('Info', 12)} ${escapeHtml(ev.text || '')}</div>`;
      }
    }
    return html;
  }

  function renderChanges(session) {
    const changes = session.changes || [];
    if (!changes.length) return '';
    const running = session.status === 'running' || session.status === 'queued';
    const rows = changes.map((c) => `<button class="ade-change-row" data-ade-change="${escapeHtml(c.relPath)}" title="点击查看任务前后 Diff">
      <span class="ade-change-ico">${fileIconHtml(c.relPath, false, false, 13)}</span>
      <span class="ade-change-path">${escapeHtml(c.relPath)}</span>
      <span class="ade-change-stat">${c.status === 'added' ? '<b class="add">新增</b>' : `<b class="add">+${c.added || 0}</b> <b class="del">-${c.removed || 0}</b>`}</span>
      <span class="ade-change-tag ${c.reverted || session.rolledBack ? 'reverted' : ''}">${c.reverted || session.rolledBack ? '已回滚' : 'Diff'}</span>
    </button>`).join('');
    return `<div class="ade-changes">
      <div class="ade-changes-head">
        <span>${icon('FilePen', 13)} 文件变更 <b>${changes.length}</b></span>
        ${!running && !session.rolledBack ? `<button class="btn btn-ghost btn-xs ade-rollback-btn" data-ade-act="rollback">${icon('RotateCcw', 12)} 回滚全部修改</button>` : ''}
      </div>
      <div class="ade-change-list">${rows}</div>
    </div>`;
  }

  function renderSession(session) {
    const running = session.status === 'queued' || session.status === 'running';
    const wsName = session.workspace ? session.workspace.split(/[\\/]/).filter(Boolean).pop() : '';
    const eventsHtml = renderEvents(session.events || []);
    const hasFinal = (session.events || []).some((e) => e.kind === 'final');
    const showLiveFinal = session.final && !hasFinal;
    return `
      <div class="ade-mission-card">
        <div class="ade-mission-top">
          <span class="ade-mission-tag">${icon('Target', 12)} 任务</span>
          ${statusPill(session.status, session.rolledBack)}
          <span class="ade-mission-meta">${icon('FolderOpen', 11)} ${escapeHtml(wsName || '工作区')}${session.model ? ` · ${escapeHtml(session.model)}` : ''}</span>
        </div>
        <div class="ade-mission-prompt selectable">${escapeHtml(session.prompt || '')}</div>
        <div class="ade-mission-actions">
          ${running ? `<button class="btn btn-secondary btn-xs" data-ade-act="cancel">${icon('Square', 12)} 取消任务</button>` : `<button class="btn btn-ghost btn-xs" data-ade-act="new">${icon('FilePlus2', 12)} 新任务</button>`}
          ${currentSession && currentSession.final ? `<button class="btn btn-ghost btn-xs" data-ade-act="copy-final">${icon('Copy', 12)} 复制汇报</button>` : ''}
        </div>
      </div>
      ${renderPlan(session.plan || [], session.progress || 0, running)}
      ${renderChanges(session)}
      <div class="ade-timeline">
        ${eventsHtml}
        ${running && !(session.events || []).length ? `<div class="ade-ev thought"><div class="ade-ev-ico"><span class="spin">${icon('RefreshCw', 12)}</span></div><div class="ade-ev-body">正在理解任务并制定执行计划…</div></div>` : ''}
        ${running && (session.events || []).length && !(session.events || []).some((e) => e.kind === 'tool-start' && !(session.events || []).some((x) => x.kind === 'tool-end')) ? `<div class="ade-ev thought"><div class="ade-ev-ico"><span class="spin">${icon('RefreshCw', 12)}</span></div><div class="ade-ev-body">智能体正在思考下一步…</div></div>` : ''}
        ${showLiveFinal ? `<div class="ade-final-bubble">${renderMarkdown(session.final)}</div>` : ''}
      </div>
      ${session.rolledBack ? `<div class="ade-info-line">${icon('RotateCcw', 12)} 本次任务的修改已全部回滚到任务开始前状态</div>` : ''}`;
  }

  function renderMessages() {
    if (!currentSession) {
      messagesEl.innerHTML = heroHtml();
      return;
    }
    messagesEl.innerHTML = renderSession(currentSession);
    scrollBottom();
  }

  function scheduleRender() {
    if (renderTimer) return;
    renderTimer = setTimeout(() => {
      renderTimer = 0;
      renderMessages();
      updateChromeless();
    }, 80);
  }

  /* ------------------------------ Sessions ------------------------------ */
  function setSessions(list) {
    if (!Array.isArray(list)) return;
    sessions = list;
    sessionsById = new Map(list.map((s) => [s.id, s]));
    ctx.adeTasks?.setSessions?.(list);
    ctx.bus.emit('ade:sessions', list);
  }

  async function refreshSessions() {
    try { setSessions(await api.ade.list()); } catch (err) { console.warn('[ade] list failed:', err); }
  }

  async function openSession(id) {
    if (!id) return;
    try {
      const s = await api.ade.get(id);
      if (!s) { ctx.overlays.toast('任务记录不存在', 'warning'); return; }
      currentId = id;
      currentSession = s;
      setOpen(true);
      renderMessages();
      updateChromeless();
      ctx.adeTasks?.setActive?.(id);
      ctx.bus.emit('ade:current', { id });
    } catch (err) { ctx.overlays.toast(`读取任务失败：${err?.message || err}`, 'error'); }
  }

  function newTask() {
    if (isBusy()) { ctx.overlays.toast('当前任务正在运行，请先取消或等待完成', 'info', { timeout: 2000 }); return; }
    currentId = null;
    currentSession = null;
    messagesEl.innerHTML = heroHtml();
    updateChromeless();
    ctx.adeTasks?.setActive?.(null);
    ctx.bus.emit('ade:current', { id: null });
    setTimeout(() => { try { inputEl.focus(); } catch (_) { /* noop */ } }, 30);
  }

  /* ------------------------------ Actions ------------------------------ */
  async function startTask(promptRaw) {
    if (isBusy()) return;
    const text = String(promptRaw ?? inputEl.value).trim();
    if (!text) return;
    const ws = workspace();
    if (!ws) { ctx.overlays.toast('请先打开一个文件夹作为工作区', 'info'); return; }
    const info = providerInfo();
    if (!info.configured) {
      ctx.overlays.toast('尚未配置模型，请先配置本地轻量模型或在线 API', 'info', { timeout: 2600 });
      ctx.editor.openSettings();
      return;
    }
    if (promptRaw === undefined) { inputEl.value = ''; autoResize(); }
    const mode = modeSelect.value || 'auto-edit';
    try {
      const res = await api.ade.start({ prompt: text, workspace: ws.path, mode, context: collectContext() });
      if (!res?.ok) { ctx.overlays.toast(res?.error || '无法启动任务', 'error'); return; }
      currentId = res.session.id;
      currentSession = res.session;
      setOpen(true);
      await refreshSessions();
      renderMessages();
      updateChromeless();
      ctx.adeTasks?.setActive?.(currentId);
      ctx.bus.emit('ade:current', { id: currentId });
    } catch (err) {
      ctx.overlays.toast(`启动任务失败：${err?.message || err}`, 'error');
    }
  }

  async function cancelTask() {
    if (!currentId) return;
    try { await api.ade.cancel(currentId); } catch (err) { ctx.overlays.toast(err?.message || err, 'error'); }
  }

  async function rollbackTask() {
    if (!currentId || !currentSession) return;
    const ok = await ctx.overlays.choice({
      title: '回滚任务修改',
      message: `确定把任务「${currentSession.title}」修改过的 ${currentSession.changes?.length || 0} 个文件恢复到任务开始前吗？`,
      detail: '智能体写入或替换的文件会恢复为任务开始前的快照；任务新创建的文件会被删除。此操作不会影响任务之外的改动。',
      icon: 'RotateCcw', tone: 'warning',
      buttons: [{ id: 'rollback', label: '回滚修改', kind: 'danger' }, { id: 'cancel', label: '取消', kind: 'secondary' }],
      cancelId: 'cancel'
    });
    if (ok !== 'rollback') return;
    try {
      const res = await api.ade.rollback(currentId);
      if (!res?.ok) { ctx.overlays.toast(res?.error || '回滚失败', 'error'); return; }
      ctx.overlays.toast(`已回滚 ${res.restored || 0} 个文件`, 'success', { timeout: 2000 });
      const s = await api.ade.get(currentId);
      if (s) currentSession = s;
      await refreshSessions();
      renderMessages();
      updateChromeless();
    } catch (err) { ctx.overlays.toast(`回滚失败：${err?.message || err}`, 'error'); }
  }

  async function viewChange(relPath) {
    if (!currentId || !relPath) return;
    try {
      const diff = await api.ade.diff(currentId, relPath);
      if (!diff?.ok) { ctx.overlays.toast(diff?.error || '无法读取变更', 'error'); return; }
      ctx.editor.openRawDiff({ relPath: diff.relPath, original: diff.original, modified: diff.modified, taskTitle: currentSession?.title || '' });
    } catch (err) { ctx.overlays.toast(`打开 Diff 失败：${err?.message || err}`, 'error'); }
  }

  /* ------------------------------ Permission dialog ------------------------------ */
  function bindPermission() {
    if (permissionBound || !api.ade?.onPermission) return;
    permissionBound = true;
    api.ade.onPermission(async (req) => {
      try {
        const choice = await ctx.overlays.choice({
          title: req.title || 'ADE 请求权限',
          message: req.message || '是否允许智能体执行该操作？',
          detail: req.detail || '',
          icon: req.kind === 'command' ? 'Terminal' : 'FilePen',
          tone: 'warning',
          buttons: [
            { id: 'allow', label: req.kind === 'command' ? '允许执行' : '允许修改', kind: 'primary' },
            { id: 'deny', label: '拒绝', kind: 'secondary' }
          ],
          cancelId: 'deny'
        });
        await api.ade.permissionResponse(req.requestId, choice === 'allow');
      } catch (_) {
        try { await api.ade.permissionResponse(req.requestId, false); } catch (_) { /* noop */ }
      }
    });
  }

  /* ------------------------------ Event wiring ------------------------------ */
  function handleTaskEvent(ev) {
    if (!ev || !ev.type) return;
    if (ev.type === 'ade:list') {
      setSessions(ev.sessions);
      return;
    }
    if (ev.type === 'ade:task-created') {
      if (ev.session) {
        sessionsById.set(ev.session.id, ev.session);
        if (currentId === ev.session.id) { currentSession = ev.session; scheduleRender(); }
      }
      return;
    }
    if (ev.type === 'ade:event') {
      if (ev.id === currentId && currentSession) {
        currentSession.events = [...(currentSession.events || []), ev.event];
        scheduleRender();
      }
      return;
    }
    if (ev.type === 'ade:state') {
      if (ev.id === currentId && currentSession) {
        currentSession = { ...currentSession, ...(ev.state || {}) };
        scheduleRender();
      }
      return;
    }
  }

  function bindAdeEvents() {
    api.ade?.onEvent?.(handleTaskEvent);
    bindPermission();
  }

  panel.addEventListener('click', async (e) => {
    const stopBtn = e.target.closest('[data-ade-act="cancel"]');
    if (stopBtn) { e.stopPropagation(); cancelTask(); return; }
    const actEl = e.target.closest('[data-ade-act]');
    if (actEl) {
      const act = actEl.dataset.adeAct;
      if (act === 'send') { if (!isBusy()) startTask(); }
      else if (act === 'new') newTask();
      else if (act === 'settings') ctx.editor.openSettings();
      else if (act === 'close') setOpen(false);
      else if (act === 'open-folder') ctx.workspace.openFolderDialog();
      else if (act === 'rollback') rollbackTask();
      else if (act === 'cancel') cancelTask();
      else if (act === 'copy-final' && currentSession?.final) {
        await api.clipboard.writeText(currentSession.final);
        ctx.overlays.toast('汇报已复制', 'success', { timeout: 1400, record: false });
      }
      return;
    }
    const changeRow = e.target.closest('[data-ade-change]');
    if (changeRow) { viewChange(changeRow.dataset.adeChange); return; }
    const suggest = e.target.closest('[data-ade-suggest]');
    if (suggest) { if (!isBusy()) startTask(suggest.dataset.adeSuggest || ''); return; }
    const codeBtn = e.target.closest('[data-code-action]');
    if (codeBtn) {
      e.stopPropagation();
      const box = codeBtn.closest('.ai-code');
      const code = box?.querySelector('pre')?.textContent || '';
      if (codeBtn.dataset.codeAction === 'copy') {
        await api.clipboard.writeText(code);
        ctx.overlays.toast('代码已复制', 'success', { timeout: 1400, record: false });
      } else if (codeBtn.dataset.codeAction === 'insert') {
        ctx.editor.insertText(code);
      }
    }
  });

  modeSelect.addEventListener('change', () => {
    try { localStorage.setItem(MODE_KEY, modeSelect.value); } catch (_) { /* noop */ }
  });

  inputEl.addEventListener('input', () => { autoResize(); updateSendOnly(); });
  inputEl.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      if (!isBusy()) startTask();
    }
  });

  const scheduleContext = debounce(() => renderContext(), 120);
  ctx.bus.on('editor:active', () => { scheduleContext(); if (!currentSession) messagesEl.innerHTML = heroHtml(); });
  ctx.bus.on('editor:cursor', scheduleContext);
  ctx.bus.on('workspace:changed', () => {
    lastCtxSig = '';
    renderContext();
    updateChromeless();
    if (!currentSession) messagesEl.innerHTML = heroHtml();
  });
  ctx.bus.on('problems:update', scheduleContext);
  ctx.bus.on('settings:changed', () => { updateChromeless(); if (!currentSession) messagesEl.innerHTML = heroHtml(); });
  ctx.bus.on('modules:changed', () => {
    updateChromeless();
    if (!currentSession) messagesEl.innerHTML = heroHtml();
    if (ctx.state.modules.ai === false && open) setOpen(false, { silent: true, keepPref: true });
  });

  /* ------------------------------ Init ------------------------------ */
  bindAdeEvents();
  refreshSessions().then(async () => {
    if (!sessions.length) return;
    if (!currentId) {
      // Do not hijack the composer on first open with an old task; show hero, tasks stay in sidebar.
    }
  });
  let initialOpen = true;
  try { initialOpen = localStorage.getItem(OPEN_KEY) !== '0'; } catch (_) { initialOpen = true; }
  if (initialOpen && ctx.state.modules.ai !== false) setOpen(true, { silent: true });
  else { document.body.classList.add('ai-hidden'); open = false; }
  renderContext();
  updateChromeless();
  messagesEl.innerHTML = heroHtml();

  return {
    setOpen, toggle, isOpen,
    focusInput: () => { if (isOpen()) inputEl.focus(); },
    newTask, openSession, refreshSessions, startTask, cancelTask, rollbackTask,
    getSessions: () => sessions,
    getCurrentSession: () => currentSession,
    isBusy,
    getProviderInfo: providerInfo,
    isOnline: () => { const i = providerInfo(); return !i.local && i.configured; }
  };
}