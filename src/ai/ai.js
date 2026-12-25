import { icon, fileIconHtml, languageName } from '../core/icons.js';
import { escapeHtml, debounce, relativePath, clamp, sleep } from '../core/utils.js';
import { generateOfflineReply } from './offline.js';

const WIDTH_KEY = 'nova.aiWidth';
const OPEN_KEY = 'nova.aiOpen';
const MAX_PROMPT_CODE = 14000;

function inlineMd(text) {
  let s = escapeHtml(text);
  s = s.replace(/`([^`\n]+)`/g, (m, c) => `<code class="inline-code">${c}</code>`);
  s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<span style="color:var(--accent);text-decoration:underline">$1</span>');
  return s;
}

function codeBlockHtml(lang, code) {
  const label = lang || 'text';
  return `<div class="ai-code">
    <div class="ai-code-head">
      <span>${escapeHtml(label)}</span>
      <div class="ai-code-actions">
        <button class="ai-code-btn" data-code-action="copy" title="复制代码">${icon('Copy', 12)} 复制</button>
        <button class="ai-code-btn" data-code-action="insert" title="插入到当前编辑器光标位置">${icon('CornerDownRight', 12)} 插入</button>
      </div>
    </div>
    <pre><code>${escapeHtml(code.replace(/\n+$/, ''))}</code></pre>
  </div>`;
}

function renderTextBlocks(text) {
  const lines = String(text || '').split('\n');
  let html = '';
  let list = null;
  let para = [];
  let quote = [];
  const flushPara = () => {
    if (!para.length) return;
    html += `<p>${para.map((l) => inlineMd(l)).join('<br/>')}</p>`;
    para = [];
  };
  const flushList = () => {
    if (!list) return;
    html += `</${list}>`;
    list = null;
  };
  const flushQuote = () => {
    if (!quote.length) return;
    html += `<div class="md-quote">${quote.map((l) => inlineMd(l)).join('<br/>')}</div>`;
    quote = [];
  };
  for (const raw of lines) {
    const line = raw.replace(/\s+$/, '');
    let m;
    if (!line.trim()) { flushPara(); flushList(); flushQuote(); continue; }
    if ((m = line.match(/^\s*#{1,4}\s+(.+)$/))) {
      flushPara(); flushList(); flushQuote();
      html += `<h3>${inlineMd(m[1].replace(/\*\*/g, ''))}</h3>`;
      continue;
    }
    if ((m = line.match(/^\s*>\s?(.*)$/))) {
      flushPara(); flushList(); quote.push(m[1]);
      continue;
    }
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
    html += codeBlockHtml(m[1], m[2]);
    last = re.lastIndex;
  }
  if (last < src.length) html += renderTextBlocks(src.slice(last));
  return `<div class="ai-markdown">${html || '<p></p>'}</div>`;
}

export function createAI(ctx) {
  const api = window.nova;
  const panel = document.getElementById('ai-panel');
  const resizer = document.getElementById('ai-resizer');
  const sidebarEl = document.getElementById('sidebar');

  panel.innerHTML = `
    <div class="ai-header">
      <div class="ai-brand">
        <span class="ai-orb">${icon('Sparkles', 14)}</span>
        <span class="ai-title">Nova AI</span>
        <span class="ai-mode" data-role="mode">离线模式</span>
      </div>
      <div class="ai-header-actions">
        <button class="icon-btn sm" data-ai-act="new" title="新对话">${icon('FilePlus2', 15)}</button>
        <button class="icon-btn sm" data-ai-act="settings" title="AI 设置">${icon('Settings2', 15)}</button>
        <button class="icon-btn sm" data-ai-act="close" title="隐藏 AI 助手（Ctrl+Shift+A）">${icon('X', 15)}</button>
      </div>
    </div>
    <div class="ai-context-bar" data-role="context"></div>
    <div class="ai-messages" data-role="messages"></div>
    <div class="ai-composer">
      <div class="ai-input-wrap">
        <textarea class="ai-textarea selectable" data-role="input" rows="1" placeholder="询问关于代码的问题…（Enter 发送，Shift+Enter 换行）" spellcheck="false"></textarea>
        <div class="ai-input-foot">
          <span class="hint" data-role="hint">Enter 发送 · Shift+Enter 换行</span>
          <button class="ai-send-btn" data-ai-act="send" title="发送 (Enter)" disabled>${icon('Send', 14)}</button>
        </div>
      </div>
      <div class="ai-footnote">Nova AI 可能会出错，请核查重要信息 · <button data-ai-act="settings">配置模型</button></div>
    </div>`;

  const modeEl = panel.querySelector('[data-role="mode"]');
  const contextEl = panel.querySelector('[data-role="context"]');
  const messagesEl = panel.querySelector('[data-role="messages"]');
  const inputEl = panel.querySelector('[data-role="input"]');
  const hintEl = panel.querySelector('[data-role="hint"]');
  const sendBtn = panel.querySelector('[data-ai-act="send"]');

  let open = true;
  let messages = [];
  let busy = false;
  let includeFile = true;
  let includeSelection = true;
  let includeProblems = true;
  let includeProject = false;
  let lastCtxSig = '';
  let newChatCount = 0;

  /* ------------------------------ Theme / width / open ------------------------------ */
  function applyWidth(w) {
    const maxW = Math.max(280, Math.min(620, (window.innerWidth || 1400) - 560));
    const width = clamp(Math.round(Number(w) || 340), 270, maxW);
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
      const maxW = Math.max(280, Math.min(620, (window.innerWidth || 1400) - 560));
      const w = clamp(startW - (ev.clientX - startX), 270, maxW);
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
  resizer.addEventListener('dblclick', () => applyWidth(340));

  function isOnline() {
    const s = ctx.state.settings;
    return Boolean(s.aiBaseUrl && s.aiApiKey && s.aiModel);
  }

  function setOpen(v, opts = {}) {
    const want = Boolean(v);
    if (want && ctx.state.modules.ai === false) {
      if (!opts.silent) ctx.overlays.toast('Nova AI 模块已停用，可在“扩展”中重新启用', 'info', { timeout: 2400 });
      return;
    }
    open = want;
    document.body.classList.toggle('ai-hidden', !open);
    if (!opts.keepPref) { try { localStorage.setItem(OPEN_KEY, open ? '1' : '0'); } catch (_) { /* noop */ } }
    ctx.bus.emit('ai:state', { open });
    if (open) {
      renderContextBar(true);
      updateMode();
      setTimeout(() => { try { inputEl.focus(); } catch (_) { /* noop */ } }, 40);
    }
  }
  function toggle(force) {
    if (typeof force === 'boolean') setOpen(force);
    else setOpen(!open);
  }
  function isOpen() { return open && ctx.state.modules.ai !== false; }

  /* ------------------------------ Context ------------------------------ */
  function getSelectionInfo() {
    const entry = ctx.editor?.getActiveFileEntry?.();
    const editor = ctx.editor?.getActiveEditor?.();
    if (!entry || !editor) return { entry: null, selectionText: '', selRange: null };
    let selectionText = '';
    let selRange = null;
    try {
      const sel = editor.getSelection();
      if (sel && !sel.isEmpty()) {
        selectionText = entry.model.getValueInRange(sel);
        selRange = { startLine: sel.startLineNumber, endLine: sel.endLineNumber };
      }
    } catch (_) { /* noop */ }
    return { entry, selectionText, selRange };
  }

  function collectContext() {
    const ws = ctx.state.workspace;
    const { entry, selectionText, selRange } = getSelectionInfo();
    const hasSelection = Boolean(selectionText);
    const useSelection = includeFile && includeSelection && hasSelection;
    let code = '';
    if (entry && includeFile) {
      try { code = useSelection ? selectionText : entry.model.getValue(); } catch (_) { code = ''; }
    }
    const allProblems = ctx.state.problems || [];
    const fileProblems = entry ? allProblems.filter((p) => p.path === entry.path || p.fileName === entry.name) : allProblems;
    let projectFiles = [];
    if (ws && includeProject) {
      const idx = ctx.files?.getFileIndex?.() || [];
      projectFiles = idx.slice(0, 70).map((f) => f.relPath || (ws ? relativePath(ws.path, f.path) : f.path));
    }
    return {
      ws, entry, hasSelection, selRange, selectionText,
      hasFile: Boolean(entry), hasCode: Boolean(code), code,
      isSelection: useSelection,
      fileName: entry?.name || '', path: entry?.path || '',
      language: entry?.language || '', languageName: entry?.language ? languageName(entry.language) : '',
      codeLabel: entry ? (useSelection ? `selected code from ${entry.name}` : `file ${entry.name}`) : '',
      problems: includeProblems ? fileProblems.slice(0, 16) : [],
      projectFiles,
      workspaceName: ws?.name || ''
    };
  }

  function renderContextBar(force = false) {
    const sig = [
      ctx.state.workspace?.path || '', includeFile, includeSelection, includeProblems, includeProject,
      ctx.editor?.getActiveFileEntry?.()?.path || '',
      (ctx.state.problems || []).length
    ].join('|') + '|' + (() => { const s = getSelectionInfo(); return s.selectionText ? `${s.selectionText.length}:${s.selectionText.slice(0, 24)}` : ''; })();
    if (!force && sig === lastCtxSig) return;
    lastCtxSig = sig;
    const ws = ctx.state.workspace;
    const { entry, selectionText, selRange } = getSelectionInfo();
    if (!ws && !entry) {
      contextEl.innerHTML = `<span class="faint" style="font-size:11px;display:inline-flex;align-items:center;gap:5px">${icon('Layers', 12)} 无上下文 · 打开文件后可引用代码</span>`;
      return;
    }
    const chips = [];
    if (ws) chips.push(`<button class="ctx-chip ${includeProject ? 'on' : ''}" data-ai-ctx="project" title="点击${includeProject ? '移除' : '加入'}工作区文件列表上下文">${icon('FolderOpen', 12)}<span>项目 · ${escapeHtml(ws.name)}</span></button>`);
    if (entry) {
      const label = `${entry.name}${includeFile && includeSelection && selectionText ? ' · 选区' : ''}`;
      chips.push(`<button class="ctx-chip ${includeFile ? 'on' : ''}" data-ai-ctx="file" title="${includeFile ? '已引用当前文件内容，点击移除' : '点击将当前文件内容加入上下文'}">${fileIconHtml(entry.name, false, false, 12)}<span>${escapeHtml(label)}</span></button>`);
    }
    if (entry && selectionText) {
      const on = includeFile && includeSelection;
      chips.push(`<button class="ctx-chip ${on ? 'on' : ''}" data-ai-ctx="selection" title="第 ${selRange.startLine}-${selRange.endLine} 行，共 ${selectionText.length} 个字符；点击${on ? '改为引用整个文件' : '仅引用选中代码'}">${icon('MousePointer2', 12)}<span>选区 · ${selectionText.length} 字符</span></button>`);
    }
    const problemCount = entry ? (ctx.state.problems || []).filter((p) => p.path === entry.path || p.fileName === entry.name).length : (ctx.state.problems || []).length;
    if (problemCount) {
      chips.push(`<button class="ctx-chip ${includeProblems ? 'on' : ''}" data-ai-ctx="problems" title="点击${includeProblems ? '移除' : '加入'}诊断问题上下文">${icon('AlertTriangle', 12)}<span>${problemCount} 个问题</span></button>`);
    }
    contextEl.innerHTML = chips.join('');
  }

  /* ------------------------------ Mode / UI ------------------------------ */
  function updateMode() {
    const disabled = ctx.state.modules.ai === false;
    const online = isOnline();
    if (disabled) modeEl.textContent = '已停用';
    else if (online) modeEl.textContent = ctx.state.settings.aiModel;
    else modeEl.textContent = '离线模式';
    modeEl.title = online ? `在线模型：${ctx.state.settings.aiModel}（${ctx.state.settings.aiBaseUrl}）` : '使用内置离线规则引擎，不发送任何数据到网络';
    hintEl.textContent = online ? 'Enter 发送 · Shift+Enter 换行 · 已连接在线模型' : 'Enter 发送 · Shift+Enter 换行 · 离线模式';
    updateSend();
  }

  function updateSend() {
    sendBtn.disabled = busy || !inputEl.value.trim();
    sendBtn.innerHTML = busy ? `<span class="spin">${icon('RefreshCw', 14)}</span>` : icon('Send', 14);
    sendBtn.title = busy ? '正在生成回答…' : '发送 (Enter)';
  }

  function autoResize() {
    inputEl.style.height = 'auto';
    inputEl.style.height = `${Math.min(150, Math.max(46, inputEl.scrollHeight || 46))}px`;
  }

  function scrollMessages() {
    messagesEl.scrollTop = messagesEl.scrollHeight;
  }

  function heroHtml() {
    const online = isOnline();
    const disabled = ctx.state.modules.ai === false;
    const entry = ctx.editor?.getActiveFileEntry?.();
    const desc = disabled
      ? 'Nova AI 模块当前已停用。请前往“扩展”视图重新启用“Nova AI 编程助手”。'
      : online
        ? `已连接在线模型 <b style="color:var(--text)">${escapeHtml(ctx.state.settings.aiModel)}</b>，会结合当前文件、选区与诊断结果回答任意编程问题。`
        : '当前使用内置离线规则引擎：可解释代码、诊断错误、生成单元测试、给出优化建议、补充注释与生成常用算法。支持接入 OpenAI 兼容模型。';
    const suggestions = [
      { key: 'explain', icon: 'FileText', title: '解释当前代码', desc: '梳理结构、函数与调用关系', prompt: '请解释当前文件的代码结构和主要逻辑。' },
      { key: 'diagnose', icon: 'ShieldCheck', title: '诊断并修复问题', desc: '分析报错与警告并给出修复方向', prompt: '请帮我诊断当前文件中的错误和警告，并给出修复建议。' },
      { key: 'test', icon: 'ListChecks', title: '生成单元测试', desc: '为当前文件生成可运行测试骨架', prompt: '请为当前文件的函数生成单元测试用例。' },
      { key: 'optimize', icon: 'Zap', title: '优化与重构', desc: '发现复杂度与可改进点', prompt: '请给出当前文件的优化与重构建议。' }
    ];
    return `<div class="ai-hero">
      <div class="ai-hero-orb">${icon('Sparkles', 24)}</div>
      <h3>有什么可以帮你？</h3>
      <p>${desc}${entry ? `<br/>当前文件：<code class="inline-code">${escapeHtml(entry.name)}</code>` : '<br/>打开一个代码文件，我就能结合上下文为你分析。'}</p>
      <div class="ai-suggestions">
        ${suggestions.map((s) => `<button class="ai-suggestion" data-ai-suggest="${s.key}" data-prompt="${escapeHtml(s.prompt)}" ${disabled ? 'disabled' : ''}>
          <b>${icon(s.icon, 13)} ${s.title}</b>
          <span>${s.desc}</span>
        </button>`).join('')}
      </div>
    </div>`;
  }

  function renderMessages() {
    if (!messages.length) {
      messagesEl.innerHTML = heroHtml();
      return;
    }
    let html = '';
    messages.forEach((m, i) => {
      if (m.role === 'user') {
        html += `<div class="ai-msg user">
          <div class="ai-avatar">${icon('User', 13)}</div>
          <div class="ai-bubble selectable">${escapeHtml(m.content)}</div>
        </div>`;
      } else {
        html += `<div class="ai-msg assistant" data-msg-idx="${i}">
          <div class="ai-avatar">${icon('Sparkles', 13)}</div>
          <div class="ai-bubble">
            ${renderMarkdown(m.content)}
            <div class="ai-msg-actions">
              <button data-ai-action="copy-msg" data-idx="${i}" title="复制回答">${icon('Copy', 11)} 复制</button>
              <button data-ai-action="insert-msg" data-idx="${i}" title="将回答文本插入到当前编辑器">${icon('FilePlus', 11)} 插入回答</button>
              <button data-ai-action="regen" data-idx="${i}" title="基于上一条提问重新生成" ${busy ? 'disabled' : ''}>${icon('RotateCw', 11)} 重新生成</button>
              <span style="margin-left:auto">${escapeHtml(m.mode || '离线引擎')}</span>
            </div>
          </div>
        </div>`;
      }
    });
    if (busy) {
      html += `<div class="ai-msg assistant">
        <div class="ai-avatar">${icon('Sparkles', 13)}</div>
        <div class="ai-bubble"><span class="ai-typing"><i></i><i></i><i></i></span></div>
      </div>`;
    }
    messagesEl.innerHTML = html;
    scrollMessages();
  }

  function renderAll() {
    renderContextBar(true);
    updateMode();
    renderMessages();
    updateSend();
  }

  /* ------------------------------ Online prompt ------------------------------ */
  function buildSystemPrompt(info) {
    const parts = [
      '你是 NovaCode IDE 内置的 AI 编程助手。请始终使用简体中文回答，表达简洁、准确、可执行；代码必须放在带语言标识的 Markdown 代码块中；引用错误位置时给出文件与行号。',
      `当前环境：NovaCode 桌面 IDE，运行平台 ${window.nova.platform}。`
    ];
    if (info.ws) parts.push(`当前工作区：${info.ws.name}`);
    if (info.entry) parts.push(`当前活动文件：${info.fileName}（${info.languageName || info.language || '纯文本'}）`);
    if (info.code) {
      const truncated = info.code.length > MAX_PROMPT_CODE;
      const code = truncated ? `${info.code.slice(0, MAX_PROMPT_CODE)}\n...（代码已截断，原长 ${info.code.length} 字符）` : info.code;
      parts.push(`\n【用户希望引用的${info.isSelection ? '选中代码' : '当前文件内容'}】\n\n\`\`\`${info.language || ''}\n${code}\n\`\`\``);
    }
    if (info.problems && info.problems.length) {
      parts.push(`\n【语言服务报告的问题】\n${info.problems.map((p) => `- [${p.severity}] 第 ${p.line}:${p.column} 行 ${p.message}`).join('\n')}`);
    }
    if (info.projectFiles && info.projectFiles.length) {
      parts.push(`\n【工作区文件列表（部分）】\n${info.projectFiles.join(', ')}`);
    }
    return parts.join('\n');
  }

  /* ------------------------------ Reply pipeline ------------------------------ */
  async function produceReply(text, { pushUser = true } = {}) {
    if (busy) return;
    if (ctx.state.modules.ai === false) {
      ctx.overlays.toast('Nova AI 模块已停用，可在“扩展”中重新启用', 'info', { timeout: 2200 });
      return;
    }
    if (pushUser) messages.push({ role: 'user', content: text });
    busy = true;
    renderMessages();
    updateSend();
    const info = collectContext();
    let reply = '';
    let mode = '离线引擎';
    try {
      if (isOnline()) {
        const s = ctx.state.settings;
        mode = `在线 · ${s.aiModel}`;
        const history = messages.slice(-12).map((m) => ({
          role: m.role,
          content: m.content.length > 8000 ? `${m.content.slice(0, 8000)}\n...（已截断）` : m.content
        }));
        const res = await api.ai.chat({
          baseUrl: s.aiBaseUrl, apiKey: s.aiApiKey, model: s.aiModel,
          messages: [{ role: 'system', content: buildSystemPrompt(info) }, ...history]
        });
        if (res && res.ok && res.content) {
          reply = String(res.content).trim();
        } else {
          const fb = generateOfflineReply(text, info);
          reply = `⚠ **在线模型请求失败**：${res?.error || '未知错误'}\n\n已自动切换到内置离线引擎：\n\n---\n\n${fb}`;
          mode = '离线兜底';
        }
      } else {
        await sleep(240);
        reply = generateOfflineReply(text, info);
        mode = '离线引擎';
      }
    } catch (err) {
      const fb = generateOfflineReply(text, info);
      reply = `⚠ **生成回答时出现异常**：${err?.message || err}\n\n已自动切换到内置离线引擎：\n\n---\n\n${fb}`;
      mode = '离线兜底';
    }
    if (!reply) reply = '（没有生成有效回答，请重试或换个说法。）';
    messages.push({ role: 'assistant', content: reply, mode });
    busy = false;
    renderMessages();
    updateSend();
    renderContextBar(true);
  }

  async function sendMessage(raw) {
    if (busy) return;
    const text = String(raw ?? inputEl.value).trim();
    if (!text) return;
    if (raw === undefined) {
      inputEl.value = '';
      autoResize();
    }
    await produceReply(text, { pushUser: true });
  }

  async function regenerate(index) {
    if (busy) return;
    let userIdx = index - 1;
    while (userIdx >= 0 && messages[userIdx].role !== 'user') userIdx--;
    if (userIdx < 0) return;
    const prompt = messages[userIdx].content;
    messages = messages.slice(0, userIdx + 1);
    await produceReply(prompt, { pushUser: false });
  }

  function newChat() {
    if (busy) { ctx.overlays.toast('请等待当前回答完成后再开始新对话', 'info', { timeout: 1800, record: false }); return; }
    if (!messages.length) { inputEl.focus(); return; }
    messages = [];
    newChatCount++;
    renderMessages();
    renderContextBar(true);
    inputEl.focus();
    ctx.overlays.toast('已开始新对话', 'info', { timeout: 1400, record: false });
    void newChatCount;
  }

  /* ------------------------------ Events ------------------------------ */
  inputEl.addEventListener('input', () => { autoResize(); updateSend(); });
  inputEl.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      if (!busy) sendMessage();
    }
  });

  panel.addEventListener('click', async (e) => {
    const actBtn = e.target.closest('[data-ai-act]');
    if (actBtn) {
      const act = actBtn.dataset.aiAct;
      if (act === 'send') sendMessage();
      else if (act === 'new') newChat();
      else if (act === 'close') setOpen(false);
      else if (act === 'settings') ctx.editor.openSettings();
      return;
    }
    const ctxChip = e.target.closest('[data-ai-ctx]');
    if (ctxChip) {
      const k = ctxChip.dataset.aiCtx;
      if (k === 'file') includeFile = !includeFile;
      else if (k === 'selection') { if (!includeFile) includeFile = true; includeSelection = !includeSelection; }
      else if (k === 'problems') includeProblems = !includeProblems;
      else if (k === 'project') includeProject = !includeProject;
      renderContextBar(true);
      inputEl.focus();
      return;
    }
    const suggest = e.target.closest('[data-ai-suggest]');
    if (suggest) {
      if (busy) return;
      sendMessage(suggest.dataset.prompt || suggest.title);
      return;
    }
    const codeBtn = e.target.closest('[data-code-action]');
    if (codeBtn) {
      e.stopPropagation();
      const box = codeBtn.closest('.ai-code');
      const code = box?.querySelector('pre')?.textContent || '';
      if (codeBtn.dataset.codeAction === 'copy') {
        await api.clipboard.writeText(code);
        const old = codeBtn.innerHTML;
        codeBtn.innerHTML = `${icon('Check', 12)} 已复制`;
        ctx.overlays.toast('代码已复制到剪贴板', 'success', { timeout: 1500, record: false });
        setTimeout(() => { if (codeBtn.isConnected) codeBtn.innerHTML = old; }, 1400);
      } else if (codeBtn.dataset.codeAction === 'insert') {
        ctx.editor.insertText(code);
      }
      return;
    }
    const msgBtn = e.target.closest('[data-ai-action]');
    if (msgBtn) {
      const action = msgBtn.dataset.aiAction;
      const idx = Number(msgBtn.dataset.idx);
      const msg = messages[idx];
      if (action === 'copy-msg' && msg) {
        await api.clipboard.writeText(msg.content);
        ctx.overlays.toast('回答已复制到剪贴板', 'success', { timeout: 1500, record: false });
      } else if (action === 'insert-msg' && msg) {
        ctx.editor.insertText(msg.content);
      } else if (action === 'regen') {
        regenerate(idx);
      }
    }
  });

  const scheduleContext = debounce(() => renderContextBar(), 120);
  ctx.bus.on('editor:active', () => { renderContextBar(true); if (!messages.length) renderMessages(); });
  ctx.bus.on('editor:cursor', scheduleContext);
  ctx.bus.on('workspace:changed', () => { renderContextBar(true); if (!messages.length) renderMessages(); updateMode(); });
  ctx.bus.on('problems:update', () => renderContextBar());
  ctx.bus.on('settings:changed', () => { updateMode(); renderContextBar(true); if (!messages.length) renderMessages(); });
  let reopenAfterEnable = false;
  ctx.bus.on('modules:changed', () => {
    updateMode();
    if (!messages.length) renderMessages();
    if (ctx.state.modules.ai === false) {
      if (open) { reopenAfterEnable = true; setOpen(false, { silent: true, keepPref: true }); }
    } else if (reopenAfterEnable) {
      reopenAfterEnable = false;
      setOpen(true, { silent: true, keepPref: true });
    }
  });

  /* ------------------------------ Init ------------------------------ */
  let initialOpen = true;
  try { initialOpen = localStorage.getItem(OPEN_KEY) !== '0'; } catch (_) { initialOpen = true; }
  if (initialOpen && ctx.state.modules.ai !== false) setOpen(true, { silent: true });
  else { document.body.classList.add('ai-hidden'); open = false; }
  renderAll();

  return {
    setOpen, toggle, isOpen,
    focusInput: () => { if (isOpen()) inputEl.focus(); },
    newChat,
    sendMessage,
    getMessages: () => messages,
    isOnline
  };
}