import { icon } from '../core/icons.js';
import { escapeHtml, formatBytes } from '../core/utils.js';
import { THEMES } from '../editor/monaco.js';
import { t, applyI18nDom, getLocaleOptions } from '../core/i18n.js';
import { AI_PROVIDERS, providerMeta, resolveRendererProvider } from '../ai/providers.js';

const ACCENT_PRESETS = [
  { name: '紫罗兰', value: '#7c6cff' },
  { name: '靛蓝', value: '#5b5bd6' },
  { name: '天青', value: '#0ea5e9' },
  { name: '青绿', value: '#14b8a6' },
  { name: '翠绿', value: '#22c55e' },
  { name: '琥珀', value: '#f59e0b' },
  { name: '珊瑚', value: '#f43f5e' },
  { name: '霓虹粉', value: '#ff4ecd' }
];

export function createSettings(ctx) {
  let pageEl = null;
  let accentHexEl = null;
  let aboutInfoEl = null;
  let boundSettingsHandler = null;
  let llmCatalog = [];
  let llmStatus = null;
  let llmStatusLoading = false;
  let llmLoadingPromise = null;
  let llmEventBound = false;

  function s() { return ctx.state.settings; }

  function textInput(key, placeholder) {
    return `<input type="text" class="input mono" data-setting="${key}" placeholder="${escapeHtml(placeholder)}" spellcheck="false" />`;
  }

  function row(label, desc, control) {
    return `<div class="setting-row">
      <div class="setting-info"><div class="setting-label">${label}</div><div class="setting-desc">${desc}</div></div>
      <div class="setting-control">${control}</div>
    </div>`;
  }
  function toggle(key) {
    return `<button class="switch" data-toggle="${key}" role="switch" aria-label="${key}" title="点击切换"></button>`;
  }
  function select(key, options) {
    return `<select class="input" data-setting="${key}">${options.map(([v, label]) => `<option value="${escapeHtml(v)}">${escapeHtml(label)}</option>`).join('')}</select>`;
  }
  function range(key, min, max, step, unit = '') {
    return `<input type="range" data-setting="${key}" data-unit="${unit}" min="${min}" max="${max}" step="${step}" /><span class="range-value" data-range-for="${key}"></span>`;
  }

  function buildHtml() {
    const cur = s();
    const resolvedProvider = resolveRendererProvider(cur);
    const providerId = resolvedProvider.id;
    const isLocal = providerId === 'local';
    const pmeta = providerMeta(providerId);
    const providerOptions = [
      ['local', '本地轻量模型（离线可用，推荐）'],
      ...AI_PROVIDERS.filter((p) => p.id !== 'local').map((p) => [p.id, p.label])
    ];
    return `
      <div class="settings-page">
        <div class="settings-wrap">
          <div class="settings-hero">
            <div class="sh-icon">${icon('Settings', 20)}</div>
            <div style="flex:1;min-width:0">
              <h2 data-i18n="settings.title">设置</h2>
              <p data-i18n="settings.desc">个性化 Nova ADE 的外观、编辑器、保存行为、终端与 AI 助手。所有修改都会立即生效并自动保存为 JSON。</p>
            </div>
            <div class="settings-actions">
              <button class="btn btn-secondary btn-sm" data-settings-act="reset">${icon('RotateCcw', 13)} <span data-i18n="common.reset">恢复默认</span></button>
            </div>
          </div>

          <div class="settings-section settings-lang-section">
            <div class="settings-section-title">${icon('Languages', 14)} <span data-i18n="settings.language">界面语言</span></div>
            ${row('<span data-i18n="settings.language">界面语言</span>', '<span data-i18n="settings.languageDesc">切换 Nova ADE 界面语言；也可以在 config/locales.json 中自定义语言与翻译覆盖。</span>', `
              <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;justify-content:flex-end">
                <select class="input" data-setting="uiLanguage">${getLocaleOptions().map((o) => `<option value="${escapeHtml(o.id)}">${escapeHtml(o.label)} (${escapeHtml(o.id)})${o.custom ? ' · 自定义' : ''}</option>`).join('')}</select>
                <button class="btn btn-secondary btn-sm" data-settings-act="pick-language">${icon('Globe2', 13)} 快速切换…</button>
              </div>`)}
          </div>

          <div class="settings-section settings-config-section">
            <div class="settings-section-title">${icon('Braces', 14)} <span data-i18n="settings.configCenter">JSON 配置中心</span></div>
            ${row('<span data-i18n="settings.configCenter">JSON 配置中心</span>', '<span data-i18n="settings.configCenterDesc">在 JSON 中自定义主题、快捷键、代码片段、语言与远程主机，并导出/导入备份或在多设备间同步。</span>', `
              <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;justify-content:flex-end">
                <button class="btn btn-primary btn-sm" data-settings-act="config-center">${icon('Braces', 13)} <span data-i18n="settings.configCenterBtn">打开 JSON 配置中心</span></button>
                <button class="btn btn-secondary btn-sm" data-settings-act="export-config">${icon('Download', 13)} <span data-i18n="config.export">导出配置备份…</span></button>
                <button class="btn btn-secondary btn-sm" data-settings-act="import-config">${icon('Upload', 13)} <span data-i18n="config.import">导入配置备份…</span></button>
              </div>`)}
            <div class="settings-note" style="padding:0 16px 12px">settings.json · keybindings.json · themes.json · snippets.json · locales.json · remote.json — 位于 <code>config/</code> 目录，可整体备份、版本管理或放入云盘目录多设备同步。</div>
          </div>

          <div class="settings-section">
            <div class="settings-section-title">${icon('Palette', 14)} <span data-i18n="settings.appearance">外观</span></div>
            <div class="theme-cards">
              ${THEMES.map((th) => `<button class="theme-pick" data-theme-set="${th.id}">
                <span class="tp-swatch">${th.swatch.map((c) => `<span style="background:${c}"></span>`).join('')}</span>
                <span style="min-width:0"><b>${escapeHtml(th.name)}${th.custom ? ' <span class="pill" style="font-size:9px;height:15px;padding:0 4px">自定义</span>' : ''}</b><small>${escapeHtml(th.description)}</small></span>
              </button>`).join('')}
            </div>
            ${row('强调色', '用于按钮、选中态、活动标签与编辑器光标的主题色。', `
              <div style="display:flex;align-items:center;gap:5px;flex-wrap:wrap;justify-content:flex-end">
                ${ACCENT_PRESETS.map((c) => `<button class="color-dot" data-accent="${c.value}" title="${c.name} ${c.value}" style="background:${c.value}"></button>`).join('')}
                <span class="color-dot-wrap" title="自定义强调色"><input type="color" data-accent-custom /></span>
                <span class="range-value" data-role="accent-hex" style="min-width:64px"></span>
              </div>`)}
            ${row('界面缩放', '整体缩放工作台与编辑器的显示比例。', range('zoomFactor', 0.8, 1.3, 0.05, '%'))}
            ${row('紧凑模式', '缩小侧栏、标签栏与状态栏的间距，在一屏内显示更多内容。', toggle('uiCompact'))}
          </div>

          <div class="settings-section">
            <div class="settings-section-title">${icon('Code2', 14)} <span data-i18n="settings.editor">编辑器</span></div>
            ${row('字体大小', '编辑器正文字号（像素）。', range('fontSize', 11, 24, 1, 'px'))}
            ${row('缩进宽度', '按 Tab 键时插入的空格数量。', select('tabSize', [[2, '2 个空格'], [4, '4 个空格'], [8, '8 个空格']]))}
            ${row('自动换行', '在视口宽度处折行显示长行（不会修改文件内容）。', toggle('wordWrapOn'))}
            ${row('显示小地图', '在编辑器右侧显示代码缩略图。', toggle('minimap'))}
            ${row('行号', '控制行号的显示方式。', select('lineNumbers', [['on', '绝对行号'], ['relative', '相对行号'], ['off', '隐藏行号']]))}
            ${row('括号对着色', '为嵌套的括号对使用不同颜色，便于识别匹配范围。', toggle('bracketPairColorization'))}
            ${row('粘性滚动', '滚动代码时将当前作用域的声明固定在编辑器顶部。', toggle('stickyScroll'))}
            ${row('空白字符渲染', '选择何时显示空格与制表符。', select('renderWhitespace', [['selection', '仅选中内容'], ['all', '始终显示'], ['none', '从不显示']]))}
            ${row('保存时格式化', '保存文件时自动调用语言格式化器（支持 JS / TS / JSON / CSS / HTML）。', toggle('formatOnSave'))}
          </div>

          <div class="settings-section">
            <div class="settings-section-title">${icon('Save', 14)} <span data-i18n="settings.files">文件与保存</span></div>
            ${row('自动保存', '控制何时自动保存已修改的文件。', select('autoSave', [['off', '关闭（手动保存）'], ['afterDelay', '延迟后自动保存'], ['onFocusChange', '切换焦点时保存']]))}
            ${row('自动保存延迟', '在“延迟后自动保存”模式下，停止输入多久后写入磁盘。', `<input type="number" class="input" data-setting="autoSaveDelay" min="300" max="10000" step="100" /><span class="range-value" style="min-width:24px">ms</span>`)}
            ${row('资源管理器排除项', '资源管理器与文件索引中忽略的目录或文件，使用逗号分隔。', `<input type="text" class="input mono" data-setting="explorerExclude" placeholder="node_modules, .git, dist" style="width:230px" />`)}
          </div>

          <div class="settings-section">
            <div class="settings-section-title">${icon('Terminal', 14)} <span data-i18n="settings.terminal">终端</span></div>
            ${row('终端字体大小', '集成终端（xterm.js）的正文字号。', range('terminalFontSize', 11, 20, 1, 'px'))}
            ${row('Shell 路径', '新建终端时使用的 Shell 可执行文件。留空则自动选择（Windows 使用 PowerShell，Linux / macOS 使用 bash）。', `<input type="text" class="input mono" data-setting="terminalShell" placeholder="自动检测" style="width:230px" />`)}
          </div>

          <div class="settings-section settings-ai-section">
            <div class="settings-section-title">${icon('Bot', 14)} <span data-i18n="settings.ai">Nova ADE · 大模型</span></div>
            ${row('模型来源', '本地轻量 LLM 可离线运行且代码不出本机；在线 API 支持 OpenAI、Claude、Gemini、DeepSeek、通义千问、Kimi、智谱、OpenRouter 等。', select('aiProvider', providerOptions))}
            <div data-role="ai-provider-panel" data-provider="${escapeHtml(providerId)}">
              <div data-ai-panel="local" style="${isLocal ? '' : 'display:none'}">
                ${row('本地推理引擎', '自动检测会检查 Ollama（11434）、llama.cpp（8080）、LM Studio（1234）和托管端口；也可由 Nova ADE 启动并托管 llama.cpp / Ollama，推理在独立进程中运行。', select('llmLocalEngine', [['auto', '自动检测 / 自动启动'], ['ollama', 'Ollama'], ['llamacpp', 'llama.cpp server（托管启动）'], ['lmstudio', 'LM Studio'], ['custom', '自定义本地服务地址']]))}
                ${row('本地服务地址', '留空时自动检测；启动托管模型后会自动填入 http://127.0.0.1:11435/v1。', textInput('llmLocalUrl', '自动检测，如 http://127.0.0.1:11434/v1'))}
                ${row('本地模型名称', 'Ollama 模型名（如 qwen2.5-coder:0.5b）或 llama.cpp 使用的 GGUF 文件名。', textInput('llmLocalModel', '推荐 qwen2.5-coder:0.5b'))}
                ${row('GGUF 模型路径', '已有本地 GGUF 模型时可直接填写绝对路径，供 llama.cpp 托管启动使用。', textInput('llmLocalModelPath', '例如 D:\\models\\qwen2.5-coder-0.5b.gguf'))}
                ${row('llama-server 路径', '可选：手动指定 llama.cpp 的 llama-server 可执行文件；留空会从 PATH 与数据目录自动查找。', textInput('llmLocalServerPath', '自动检测 llama-server'))}
                <div class="settings-note llm-note">
                  <div class="llm-actions">
                    <button class="btn btn-secondary btn-sm" data-settings-act="llm-refresh">${icon('RefreshCw', 13)} 检测本地模型</button>
                    <button class="btn btn-primary btn-sm" data-settings-act="llm-start">${icon('Play', 13)} 启动本地模型</button>
                    <button class="btn btn-secondary btn-sm" data-settings-act="llm-stop">${icon('Square', 13)} 停止托管服务</button>
                  </div>
                  <div class="llm-download-row">
                    <select class="input" data-role="llm-model-pick"><option value="">正在读取轻量模型目录…</option></select>
                    <button class="btn btn-secondary btn-sm" data-settings-act="llm-download">${icon('Download', 13)} 下载 GGUF</button>
                    <button class="btn btn-secondary btn-sm" data-settings-act="llm-pull">${icon('CloudDownload', 13)} Ollama 拉取</button>
                  </div>
                  <div class="llm-status" data-role="llm-status">正在检测本地推理引擎…</div>
                  <div class="llm-progress" data-role="llm-progress" style="display:none"></div>
                </div>
              </div>
              <div data-ai-panel="online" style="${isLocal ? 'display:none' : ''}">
                ${row('API Base URL', '预设服务商会自动填充，也可改为任意 OpenAI 兼容代理地址。', textInput('aiBaseUrl', pmeta.baseUrl || 'https://api.example.com/v1'))}
                ${row('API Key', '保存在本机 JSON 配置中，请求由主进程直接发送，不经过第三方服务器。', `<input type="password" class="input mono" data-setting="aiApiKey" placeholder="${pmeta.requiresKey ? 'sk-...' : '本地服务通常无需 Key'}" autocomplete="off" />`)}
                ${row('模型名称', `<span data-role="ai-model-hint">默认 ${escapeHtml(pmeta.defaultModel || '请填写模型 ID')}</span>`, `<input type="text" class="input mono" data-setting="aiModel" list="ai-model-list" placeholder="${escapeHtml(pmeta.defaultModel || '例如 gpt-4o-mini')}" spellcheck="false" /><datalist id="ai-model-list">${(pmeta.models || []).map((m) => `<option value="${escapeHtml(m)}"></option>`).join('')}</datalist>`)}
                <div class="settings-note llm-note">
                  <div class="llm-actions">
                    <button class="btn btn-primary btn-sm" data-settings-act="ai-test">${icon('Plug', 13)} 测试连接</button>
                    <button class="btn btn-secondary btn-sm" data-settings-act="ai-list-models">${icon('RefreshCw', 13)} 获取模型列表</button>
                  </div>
                  <div class="llm-status" data-role="ai-test-status">连接测试会验证地址、API Key 与可用模型列表。</div>
                </div>
              </div>
            </div>
            ${row('温度', '0–2：数值越低回答越稳定，代码任务推荐 0.2–0.4。', `<input type="number" class="input" data-setting="aiTemperature" min="0" max="2" step="0.05" style="width:100px" />`)}
            ${row('最大输出 Tokens', '限制单次回复的最大生成长度，默认 2048。', `<input type="number" class="input" data-setting="aiMaxTokens" min="128" max="32768" step="128" style="width:120px" />`)}
            ${row('智能体最大步数', '单个 ADE 任务最多调用模型的轮数（含工具调用），默认 12，范围 4–24。步数越多可完成越复杂的任务，但耗时更长。', `<input type="number" class="input" data-setting="adeMaxSteps" min="4" max="24" step="1" style="width:100px" />`)}
            <div class="settings-note" style="padding:10px 16px 12px">Nova ADE 的所有自主任务都使用这里的模型：它负责规划、调用文件/搜索/命令工具并验证结果。<b>推荐本地轻量模型：Qwen2.5-Coder 0.5B</b>（约 490 MB，2GB 内存可跑）或 <b>SmolLM2 135M</b>（约 105 MB，超低配电脑首选）；复杂任务建议使用在线 API 或更大的本地模型。模型由独立推理进程运行，不会阻塞编辑器与界面；在线请求同样在主进程后台执行。</div>
          </div>

          <div class="settings-section">
            <div class="settings-section-title">${icon('Info', 14)} <span data-i18n="settings.about">关于 Nova ADE</span></div>
            <div class="settings-note" data-role="about-info" style="padding:12px 16px 14px">正在读取版本信息…</div>
          </div>
        </div>
      </div>`;
  }

  function syncUI() {
    if (!pageEl || !pageEl.isConnected) return;
    const cur = s();
    // Theme cards
    for (const el of pageEl.querySelectorAll('[data-theme-set]')) el.classList.toggle('active', el.dataset.themeSet === cur.theme);
    // Accent dots + custom picker
    for (const el of pageEl.querySelectorAll('[data-accent]')) {
      const active = String(cur.accent || '').toLowerCase() === el.dataset.accent.toLowerCase();
      el.style.boxShadow = active ? '0 0 0 2px var(--bg-editor), 0 0 0 4px var(--accent)' : '';
      el.style.transform = active ? 'scale(1.08)' : '';
    }
    const custom = pageEl.querySelector('[data-accent-custom]');
    if (custom && /^#[0-9a-fA-F]{6}$/.test(cur.accent || '')) custom.value = cur.accent;
    if (accentHexEl) accentHexEl.textContent = String(cur.accent || '').toLowerCase();
    // Range values
    for (const r of pageEl.querySelectorAll('input[type="range"][data-setting]')) {
      const key = r.dataset.setting;
      const val = Number(cur[key]);
      if (Number.isFinite(val)) r.value = String(val);
      const label = pageEl.querySelector(`[data-range-for="${key}"]`);
      if (label) {
        const unit = r.dataset.unit || '';
        label.textContent = unit === '%' ? `${Math.round((Number(cur[key]) || 1) * 100)}%` : `${cur[key]}${unit ? ` ${unit}` : ''}`;
      }
    }
    // Selects
    for (const sel of pageEl.querySelectorAll('select[data-setting]')) {
      const key = sel.dataset.setting;
      if (document.activeElement === sel) continue;
      sel.value = String(cur[key]);
    }
    // Inputs
    for (const inp of pageEl.querySelectorAll('input[data-setting]:not([type="range"])')) {
      if (document.activeElement === inp) continue;
      const key = inp.dataset.setting;
      if (inp.dataset.parsed === 'exclude') inp.value = (cur.explorerExclude || []).join(', ');
      else inp.value = cur[key] ?? '';
    }
    // Switches
    for (const sw of pageEl.querySelectorAll('.switch[data-toggle]')) {
      const key = sw.dataset.toggle;
      let on;
      if (key === 'wordWrapOn') on = cur.wordWrap === 'on';
      else on = Boolean(cur[key]);
      sw.classList.toggle('on', on);
      sw.setAttribute('aria-checked', String(on));
    }
  }

  function syncDerivedState() {
    if (!pageEl || !pageEl.isConnected) return;
    const cur = s();
    const delayInput = pageEl.querySelector('input[data-setting="autoSaveDelay"]');
    if (delayInput) delayInput.disabled = cur.autoSave !== 'afterDelay';
    const provSel = pageEl.querySelector('select[data-setting="aiProvider"]');
    if (provSel) provSel.value = resolveRendererProvider(cur).id;
  }

  /* ----------------------------- ADE / LLM settings helpers ----------------------------- */
  function aiStatusEl(role) {
    return pageEl?.querySelector(`[data-role="${role}"]`) || null;
  }

  function updateAIProviderUI(providerId) {
    if (!pageEl || !pageEl.isConnected) return;
    const id = providerId || resolveRendererProvider(s()).id;
    const meta = providerMeta(id);
    const wrap = pageEl.querySelector('[data-role="ai-provider-panel"]');
    if (wrap) {
      wrap.dataset.provider = id;
      for (const p of wrap.querySelectorAll('[data-ai-panel]')) {
        p.style.display = p.dataset.aiPanel === (id === 'local' ? 'local' : 'online') ? '' : 'none';
      }
    }
    const base = pageEl.querySelector('input[data-setting="aiBaseUrl"]');
    if (base) {
      base.placeholder = meta.baseUrl || 'https://api.example.com/v1';
      if (base.dataset.providerMode !== id) {
        base.dataset.providerMode = id;
        if (document.activeElement !== base) base.value = id === 'custom' ? (s().aiBaseUrl || '') : meta.baseUrl;
      }
    }
    const model = pageEl.querySelector('input[data-setting="aiModel"]');
    if (model) model.placeholder = meta.defaultModel || '例如 gpt-4o-mini';
    const hint = pageEl.querySelector('[data-role="ai-model-hint"]');
    if (hint) hint.textContent = meta.defaultModel ? `默认 ${meta.defaultModel}` : '请填写模型 ID';
    const list = pageEl.querySelector('#ai-model-list');
    if (list) list.innerHTML = (meta.models || []).map((m) => `<option value="${escapeHtml(m)}"></option>`).join('');
  }

  async function fillLLMCatalog(force = false) {
    if (llmCatalog.length && !force) {
      const sel = pageEl?.querySelector('[data-role="llm-model-pick"]');
      if (sel && !sel.options.length) {
        sel.innerHTML = llmCatalog.map((m) => `<option value="${escapeHtml(m.id)}">${escapeHtml(m.name)} · ${escapeHtml(m.size || '')}</option>`).join('');
      }
      return;
    }
    try {
      const list = await window.nova.llm.catalog();
      if (Array.isArray(list) && list.length) llmCatalog = list;
    } catch (_) { /* noop */ }
    const sel = pageEl?.querySelector('[data-role="llm-model-pick"]');
    if (sel && llmCatalog.length) {
      const prev = sel.value;
      sel.innerHTML = llmCatalog.map((m) => `<option value="${escapeHtml(m.id)}">${escapeHtml(m.name)} · ${escapeHtml(m.size || '')}</option>`).join('');
      if (prev && llmCatalog.some((m) => m.id === prev)) sel.value = prev;
      else if (llmCatalog.some((m) => m.id === 'qwen2.5-coder-0.5b')) sel.value = 'qwen2.5-coder-0.5b';
    }
  }

  function renderLLMStatusHTML(st) {
    const eps = st?.endpoints || [];
    const bins = st?.binaries || {};
    const dls = st?.downloadedModels || [];
    const managed = st?.managed || {};
    const epHtml = eps.length
      ? eps.map((e) => `<div class="llm-line"><span class="llm-dot on"></span><b>${escapeHtml(e.label || e.engine)}</b> <code>${escapeHtml(e.url)}</code>${e.models?.length ? ` · ${e.models.length} 个模型：${escapeHtml(e.models.slice(0, 4).join('、'))}` : ''}</div>`).join('')
      : '<div class="llm-line"><span class="llm-dot off"></span>未检测到运行中的本地模型服务</div>';
    const dlText = dls.length ? dls.map((m) => `${m.file}（${formatBytes(m.size)}）`).join('、') : '暂无';
    return `${epHtml}
      <div class="llm-line"><b>Ollama</b>：${bins.ollama ? `已安装 <code>${escapeHtml(bins.ollama)}</code>` : '未检测到'} · <b>llama-server</b>：${bins.llamaServer ? `已找到 <code>${escapeHtml(bins.llamaServer)}</code>` : '未检测到'}</div>
      <div class="llm-line"><b>已下载 GGUF</b>：${escapeHtml(dlText)}</div>
      <div class="llm-line"><b>托管服务</b>：${managed.running ? `运行中 · ${escapeHtml(managed.kind || '')} · ${escapeHtml(managed.url || '')}` : '未运行'}</div>`;
  }

  async function refreshLLMStatus(force = false) {
    if (!pageEl || !pageEl.isConnected) return;
    if (llmStatusLoading && !force) return;
    llmStatusLoading = true;
    try {
      llmStatus = await window.nova.llm.status();
      const el = aiStatusEl('llm-status');
      if (el && llmStatus) el.innerHTML = renderLLMStatusHTML(llmStatus);
    } catch (err) {
      const el = aiStatusEl('llm-status');
      if (el) el.textContent = `检测本地模型失败：${err?.message || err}`;
    } finally {
      llmStatusLoading = false;
    }
  }

  function setLLMProgress(text, visible = true, isError = false) {
    const el = aiStatusEl('llm-progress');
    if (!el) return;
    el.style.display = visible ? '' : 'none';
    el.classList.toggle('error', Boolean(isError));
    if (text !== undefined) el.textContent = text;
  }

  function setAITestStatus(text, isError = false) {
    const el = aiStatusEl('ai-test-status');
    if (!el) return;
    el.textContent = text;
    el.classList.toggle('error', Boolean(isError));
  }

  function bindLLMEvents() {
    if (llmEventBound || !window.nova?.llm?.onEvent) return;
    llmEventBound = true;
    window.nova.llm.onEvent((ev) => {
      if (!ev || !pageEl || !pageEl.isConnected) return;
      if (ev.type === 'download-progress') {
        const pct = ev.percent != null ? ` ${ev.percent}%` : '';
        setLLMProgress(`正在下载 ${ev.name || ev.id}：${formatBytes(ev.received)}${ev.total ? ` / ${formatBytes(ev.total)}` : ''}${pct}`);
      } else if (ev.type === 'download-start') {
        setLLMProgress(`开始下载 ${ev.name || ev.id}…`);
      } else if (ev.type === 'download-done') {
        setLLMProgress(`下载完成：${ev.name || ev.id}，可点击“启动本地模型”。`);
        refreshLLMStatus(true);
      } else if (ev.type === 'download-error') {
        setLLMProgress(`下载失败：${ev.error || ''}`, true, true);
      } else if (ev.type === 'pull-progress') {
        setLLMProgress(`Ollama 拉取 ${ev.model}：${ev.text || ''}`);
      } else if (ev.type === 'pull-done') {
        setLLMProgress(`Ollama 模型 ${ev.model} 已就绪。`);
        refreshLLMStatus(true);
      } else if (ev.type === 'starting' || ev.type === 'started' || ev.type === 'stopped') {
        setLLMProgress(ev.message || (ev.type === 'started' ? `本地模型已启动：${ev.model || ''}` : ev.type === 'stopped' ? '本地托管服务已停止。' : '正在启动本地模型服务…'));
        if (ev.type !== 'starting') refreshLLMStatus(true);
      }
    });
  }

  async function onPageEvent(e) {
    const target = e.target;
    const themeBtn = target.closest?.('[data-theme-set]');
    if (themeBtn) {
      const info = THEMES.find((t) => t.id === themeBtn.dataset.themeSet);
      if (info && info.id !== s().theme) {
        await ctx.updateSettings({ theme: info.id, accent: info.defaultAccent });
        syncUI();
      }
      return;
    }
    const accentBtn = target.closest?.('[data-accent]');
    if (accentBtn) {
      if (accentBtn.dataset.accent.toLowerCase() !== String(s().accent).toLowerCase()) {
        await ctx.updateSettings({ accent: accentBtn.dataset.accent });
        syncUI();
      }
      return;
    }
    const sw = target.closest?.('.switch[data-toggle]');
    if (sw) {
      const key = sw.dataset.toggle;
      if (key === 'wordWrapOn') await ctx.updateSettings({ wordWrap: s().wordWrap === 'on' ? 'off' : 'on' });
      else await ctx.updateSettings({ [key]: !s()[key] });
      syncUI();
      syncDerivedState();
      return;
    }
    const actBtn = target.closest?.('[data-settings-act]');
    if (actBtn) {
      const act = actBtn.dataset.settingsAct;
      if (act === 'ai-test' || act === 'ai-list-models') {
        setAITestStatus(act === 'ai-test' ? '正在测试连接…' : '正在获取模型列表…');
        try {
          const res = act === 'ai-test' ? await window.nova.ai.test() : await window.nova.ai.listModels();
          if (res?.ok) {
            if (res.models?.length) {
              const list = pageEl.querySelector('#ai-model-list');
              if (list) list.innerHTML = res.models.map((m) => `<option value="${escapeHtml(m)}"></option>`).join('');
            }
            const text = act === 'ai-test'
              ? `✅ ${res.message || '连接成功'}`
              : `✅ 发现 ${res.models?.length || 0} 个模型：${(res.models || []).slice(0, 12).join('、')}${(res.models || []).length > 12 ? ' …' : ''}`;
            setAITestStatus(text);
          } else {
            setAITestStatus(`❌ ${res?.error || '连接失败'}`, true);
          }
        } catch (err) { setAITestStatus(`❌ ${err?.message || err}`, true); }
        return;
      }
      if (act === 'llm-refresh') { await refreshLLMStatus(true); return; }
      if (act === 'llm-start') {
        setLLMProgress('正在启动本地模型服务，首次加载模型可能需要几十秒…');
        try {
          const res = await window.nova.llm.start();
          if (res?.ok) {
            const patch = { aiProvider: 'local' };
            if (res.url) patch.llmLocalUrl = res.url;
            if (res.model) patch.llmLocalModel = res.model;
            await ctx.updateSettings(patch);
            setLLMProgress(`✅ ${res.message || '本地模型已启动'}${res.url ? `（${res.url}）` : ''}`);
            ctx.overlays.toast('本地模型已就绪', 'success', { timeout: 2200 });
          } else {
            setLLMProgress(`❌ ${res?.error || '启动失败'}`, true, true);
            ctx.overlays.toast(res?.error || '启动本地模型失败', 'error', { timeout: 3600 });
          }
        } catch (err) {
          setLLMProgress(`❌ ${err?.message || err}`, true, true);
        }
        await refreshLLMStatus(true);
        return;
      }
      if (act === 'llm-stop') {
        try { await window.nova.llm.stop(); setLLMProgress('本地托管服务已停止。'); } catch (err) { setLLMProgress(`停止失败：${err?.message || err}`, true, true); }
        await refreshLLMStatus(true);
        return;
      }
      if (act === 'llm-download') {
        await fillLLMCatalog();
        const pick = pageEl.querySelector('[data-role="llm-model-pick"]');
        const id = pick?.value || 'qwen2.5-coder-0.5b';
        const item = llmCatalog.find((m) => m.id === id);
        setLLMProgress(`准备下载 ${item?.name || id}…`);
        try {
          const res = await window.nova.llm.download(id);
          if (res?.ok) {
            const patch = { aiProvider: 'local', llmLocalModelPath: res.path };
            if (s().llmLocalEngine !== 'ollama') patch.llmLocalEngine = 'llamacpp';
            await ctx.updateSettings(patch);
            setLLMProgress(`✅ ${res.alreadyDownloaded ? '模型已存在' : '下载完成'}：${res.name || id}。点击“启动本地模型”即可开始推理。`);
            ctx.overlays.toast(res.alreadyDownloaded ? '模型文件已存在' : '轻量模型下载完成', 'success', { timeout: 2400 });
            await refreshLLMStatus(true);
          } else {
            setLLMProgress(`❌ ${res?.error || '下载失败'}`, true, true);
            ctx.overlays.toast(res?.error || '模型下载失败', 'error', { timeout: 4200 });
          }
        } catch (err) { setLLMProgress(`❌ ${err?.message || err}`, true, true); }
        return;
      }
      if (act === 'llm-pull') {
        const model = s().llmLocalModel || 'qwen2.5-coder:0.5b';
        setLLMProgress(`正在通过 Ollama 拉取 ${model}…`);
        try {
          const res = await window.nova.llm.pull(model);
          if (res?.ok) {
            await ctx.updateSettings({ aiProvider: 'local', llmLocalEngine: 'ollama', llmLocalModel: model });
            setLLMProgress(`✅ Ollama 模型 ${model} 已就绪。`);
            ctx.overlays.toast('Ollama 模型拉取完成', 'success', { timeout: 2400 });
            await refreshLLMStatus(true);
          } else {
            setLLMProgress(`❌ ${res?.error || '拉取失败'}`, true, true);
            ctx.overlays.toast(res?.error || 'Ollama 拉取失败', 'error', { timeout: 4200 });
          }
        } catch (err) { setLLMProgress(`❌ ${err?.message || err}`, true, true); }
        return;
      }
    }
    if (actBtn && actBtn.dataset.settingsAct === 'config-center') {
      ctx.configCenter?.open?.('settings.json');
      return;
    }
    if (actBtn && actBtn.dataset.settingsAct === 'export-config') {
      ctx.configCenter?.exportBackup?.();
      return;
    }
    if (actBtn && actBtn.dataset.settingsAct === 'import-config') {
      ctx.configCenter?.importBackup?.();
      return;
    }
    if (actBtn && actBtn.dataset.settingsAct === 'pick-language') {
      const options = getLocaleOptions();
      const cur = s().uiLanguage || 'zh-CN';
      const picked = await ctx.palette.quickPick({
        title: '选择界面语言 / Display Language',
        placeholder: '切换 Nova ADE 界面语言（uiLanguage）',
        items: options.map((o) => ({ label: `${o.label} (${o.id})`, icon: o.id === cur ? 'Check' : 'Globe2', description: o.id === cur ? '当前语言' : (o.custom ? '自定义语言（locales.json）' : '内置语言'), value: o.id }))
      });
      if (picked && picked !== cur) {
        await ctx.updateSettings({ uiLanguage: picked });
        try { await ctx.reloadAllConfig(); } catch (_) { /* noop */ }
      }
      return;
    }
    if (actBtn && actBtn.dataset.settingsAct === 'reset') {
      const ok = await ctx.overlays.confirm({
        title: '恢复默认设置',
        message: '确定要将所有设置恢复为默认值吗？',
        detail: '主题、强调色、编辑器选项、终端与 AI 配置都将被重置，已打开的标签与文件不受影响。',
        confirmLabel: '恢复默认',
        danger: true
      });
      if (!ok) return;
      await ctx.resetSettings();
      render(pageEl.parentElement);
      ctx.overlays.toast('已恢复默认设置', 'success', { timeout: 1800 });
      return;
    }
  }

  async function onPageInput(e) {
    const t = e.target;
    if (t.matches?.('input[type="color"][data-accent-custom]')) {
      const v = t.value;
      if (/^#[0-9a-fA-F]{6}$/.test(v)) {
        await ctx.updateSettings({ accent: v });
        if (accentHexEl) accentHexEl.textContent = v.toLowerCase();
        for (const el of pageEl.querySelectorAll('[data-accent]')) { el.style.boxShadow = ''; el.style.transform = ''; }
      }
      return;
    }
    if (t.matches?.('input[type="range"][data-setting]')) {
      const key = t.dataset.setting;
      const val = Number(t.value);
      const label = pageEl.querySelector(`[data-range-for="${key}"]`);
      if (label) {
        const unit = t.dataset.unit || '';
        label.textContent = unit === '%' ? `${Math.round(val * 100)}%` : `${val}${unit ? ` ${unit}` : ''}`;
      }
      await ctx.updateSettings({ [key]: val });
      return;
    }
    if (t.matches?.('input[data-setting="autoSaveDelay"]')) {
      const val = Math.min(10000, Math.max(300, Number(t.value) || 1000));
      await ctx.updateSettings({ autoSaveDelay: val });
      return;
    }
  }

  async function onPageChange(e) {
    const t = e.target;
    if (t.matches?.('select[data-setting]')) {
      const key = t.dataset.setting;
      let val = t.value;
      if (key === 'tabSize') val = Number(val);
      if (key === 'aiProvider') {
        const meta = providerMeta(val);
        const patch = { aiProvider: val };
        if (val !== 'local' && val !== 'custom') {
          patch.aiBaseUrl = meta.baseUrl;
          patch.aiModel = meta.defaultModel;
        }
        await ctx.updateSettings(patch);
        updateAIProviderUI(val);
        syncUI();
        syncDerivedState();
        if (val === 'local') refreshLLMStatus(true);
        return;
      }
      await ctx.updateSettings({ [key]: val });
      if (key === 'uiLanguage') {
        try { await ctx.reloadAllConfig(); } catch (err) { console.warn('[settings] locale reload failed:', err); }
      }
      syncUI();
      syncDerivedState();
      return;
    }
    if (t.matches?.('input[data-setting="explorerExclude"]')) {
      const list = t.value.split(/[,\n]/).map((x) => x.trim()).filter(Boolean);
      await ctx.updateSettings({ explorerExclude: list });
      syncUI();
      return;
    }
    if (t.matches?.('input[data-setting="terminalShell"]')) {
      await ctx.updateSettings({ terminalShell: t.value.trim() });
      return;
    }
    if (t.matches?.('input[data-setting]')) {
      const key = t.dataset.setting;
      let val = t.value.trim();
      if (t.type === 'number') {
        val = Number(val);
        if (!Number.isFinite(val)) return;
        if (key === 'aiTemperature') val = Math.min(2, Math.max(0, val));
        if (key === 'aiMaxTokens') val = Math.min(32768, Math.max(128, Math.round(val)));
        if (key === 'adeMaxSteps') val = Math.min(24, Math.max(4, Math.round(val)));
      }
      await ctx.updateSettings({ [key]: val });
      if (/^ai|^llmLocal|^adeMaxSteps/.test(key)) {
        ctx.overlays.toast(key === 'adeMaxSteps' ? 'ADE 步数限制已保存' : '模型配置已保存', 'success', { timeout: 1300, record: false });
      }
      return;
    }
    if (t.matches?.('input[data-setting="autoSaveDelay"]')) {
      const val = Math.min(10000, Math.max(300, Number(t.value) || 1000));
      await ctx.updateSettings({ autoSaveDelay: val });
      syncUI();
    }
  }

  function fillAbout() {
    if (!aboutInfoEl) return;
    const info = ctx.state.appInfo || {};
    aboutInfoEl.innerHTML = `<div style="display:grid;grid-template-columns:120px 1fr;gap:6px 14px;align-items:center">
      <span class="faint">产品名称</span><span><b style="color:var(--text-strong)">Nova ADE</b> · Agentic Development Environment（智能体开发环境）</span>
      <span class="faint">版本</span><span>v${escapeHtml(info.version || '2.0.0')}</span>
      <span class="faint">技术栈</span><span>Electron · Vite · 原生 JavaScript · Monaco Editor · xterm.js · node-pty · 本地/在线 LLM</span>
      <span class="faint">运行平台</span><span>${escapeHtml(info.platform || window.nova.platform)} / ${escapeHtml(info.arch || '')} · Electron ${escapeHtml(info.electron || '')} · Chromium ${escapeHtml(info.chrome || '')}</span>
      <span class="faint">数据目录</span><span style="word-break:break-all">${escapeHtml(info.userData || '')}</span>
      <span class="faint">JSON 配置目录</span><span style="word-break:break-all">${escapeHtml(info.configDir || (info.userData ? info.userData + '/config' : ''))}</span>
      <span class="faint">已安装扩展</span><span style="word-break:break-all">${escapeHtml(info.extensionsDir || '')}</span>
      <span class="faint">默认分支 / 语言</span><span>内置运行器：JavaScript、TypeScript、Python、C/C++、Go、Java、Rust、Shell；断点调试：Node.js Inspector</span>
    </div>`;
  }

  let lastHost = null;
  function render(host) {
    if (!host) return;
    lastHost = host;
    host.innerHTML = buildHtml();
    applyI18nDom(host);
    pageEl = host.querySelector('.settings-page');
    accentHexEl = pageEl.querySelector('[data-role="accent-hex"]');
    aboutInfoEl = pageEl.querySelector('[data-role="about-info"]');
    const excl = pageEl.querySelector('input[data-setting="explorerExclude"]');
    if (excl) excl.dataset.parsed = 'exclude';
    pageEl.addEventListener('click', onPageEvent);
    pageEl.addEventListener('input', onPageInput);
    pageEl.addEventListener('change', onPageChange);
    syncUI();
    syncDerivedState();
    fillAbout();
    bindLLMEvents();
    fillLLMCatalog();
    updateAIProviderUI(resolvedProvider.id);
    refreshLLMStatus(true);
    if (!ctx.state.appInfo) {
      window.nova.app.getInfo().then((info) => {
        ctx.state.appInfo = info;
        if (aboutInfoEl && aboutInfoEl.isConnected) fillAbout();
      }).catch(() => {
        if (aboutInfoEl && aboutInfoEl.isConnected) aboutInfoEl.textContent = 'Nova ADE · Agentic Development Environment · v2.0.0';
      });
    }
  }

  if (boundSettingsHandler) ctx.bus.off?.('settings:changed', boundSettingsHandler);
  boundSettingsHandler = () => { syncUI(); syncDerivedState(); };
  ctx.bus.on('settings:changed', boundSettingsHandler);
  ctx.bus.on('locale:changed', () => {
    if (pageEl && pageEl.isConnected && lastHost) render(lastHost);
  });
  ctx.bus.on('themes:changed', () => {
    if (pageEl && pageEl.isConnected && lastHost) render(lastHost);
  });

  return { render, syncUI };
}