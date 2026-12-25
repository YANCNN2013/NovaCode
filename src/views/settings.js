import { icon } from '../core/icons.js';
import { escapeHtml } from '../core/utils.js';
import { THEMES } from '../editor/monaco.js';
import { t, applyI18nDom, getLocaleOptions } from '../core/i18n.js';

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

  function s() { return ctx.state.settings; }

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
    return `
      <div class="settings-page">
        <div class="settings-wrap">
          <div class="settings-hero">
            <div class="sh-icon">${icon('Settings', 20)}</div>
            <div style="flex:1;min-width:0">
              <h2 data-i18n="settings.title">设置</h2>
              <p data-i18n="settings.desc">个性化 NovaCode 的外观、编辑器、保存行为、终端与 AI 助手。所有修改都会立即生效并自动保存为 JSON。</p>
            </div>
            <div class="settings-actions">
              <button class="btn btn-secondary btn-sm" data-settings-act="reset">${icon('RotateCcw', 13)} <span data-i18n="common.reset">恢复默认</span></button>
            </div>
          </div>

          <div class="settings-section settings-lang-section">
            <div class="settings-section-title">${icon('Languages', 14)} <span data-i18n="settings.language">界面语言</span></div>
            ${row('<span data-i18n="settings.language">界面语言</span>', '<span data-i18n="settings.languageDesc">切换 NovaCode 界面语言；也可以在 config/locales.json 中自定义语言与翻译覆盖。</span>', `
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

          <div class="settings-section">
            <div class="settings-section-title">${icon('Sparkles', 14)} <span data-i18n="settings.ai">Nova AI 助手</span></div>
            ${row('API Base URL', '填写 OpenAI 兼容接口地址（例如 https://api.openai.com/v1 或本地模型网关）。留空时使用内置离线模式。', `<input type="text" class="input mono" data-setting="aiBaseUrl" placeholder="https://api.openai.com/v1" spellcheck="false" />`)}
            ${row('API Key', '仅保存在本机用户数据目录中；请求由主进程直接发送，不经过第三方服务器。', `<input type="password" class="input mono" data-setting="aiApiKey" placeholder="sk-..." autocomplete="off" />`)}
            ${row('模型名称', '例如 gpt-4o-mini、deepseek-chat、qwen2.5-coder 等。', `<input type="text" class="input mono" data-setting="aiModel" placeholder="例如 gpt-4o-mini" spellcheck="false" />`)}
            <div class="settings-note" style="padding:10px 16px 12px">未配置 API 时，Nova AI 使用本地规则引擎回答，可解释代码、诊断错误、给出修复建议与生成片段，但不会将代码发送到网络。</div>
          </div>

          <div class="settings-section">
            <div class="settings-section-title">${icon('Info', 14)} <span data-i18n="settings.about">关于 NovaCode</span></div>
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
        placeholder: '切换 NovaCode 界面语言（uiLanguage）',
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
    if (t.matches?.('input[data-setting="aiBaseUrl"], input[data-setting="aiApiKey"], input[data-setting="aiModel"]')) {
      const key = t.dataset.setting;
      await ctx.updateSettings({ [key]: t.value.trim() });
      ctx.overlays.toast('AI 配置已保存', 'success', { timeout: 1400, record: false });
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
      <span class="faint">产品名称</span><span><b style="color:var(--text-strong)">NovaCode</b> · 桌面集成开发环境</span>
      <span class="faint">版本</span><span>v${escapeHtml(info.version || '1.1.0')}</span>
      <span class="faint">技术栈</span><span>Electron · Vite · 原生 JavaScript · Monaco Editor · xterm.js · node-pty</span>
      <span class="faint">运行平台</span><span>${escapeHtml(info.platform || window.nova.platform)} / ${escapeHtml(info.arch || '')} · Electron ${escapeHtml(info.electron || '')} · Chromium ${escapeHtml(info.chrome || '')}</span>
      <span class="faint">数据目录</span><span style="word-break:break-all">${escapeHtml(info.userData || '')}</span>
      <span class="faint">JSON 配置目录</span><span style="word-break:break-all">${escapeHtml(info.configDir || (info.userData ? info.userData + '/config' : ''))}</span>
      <span class="faint">已安装扩展</span><span style="word-break:break-all">${escapeHtml(info.extensionsDir || '')}</span>
      <span class="faint">默认分支 / 语言</span><span>内置运行器：JavaScript、TypeScript、Python、C/C++、Go、Java、Rust、Shell、P-Lang；断点调试：Node.js Inspector</span>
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
    if (!ctx.state.appInfo) {
      window.nova.app.getInfo().then((info) => {
        ctx.state.appInfo = info;
        if (aboutInfoEl && aboutInfoEl.isConnected) fillAbout();
      }).catch(() => {
        if (aboutInfoEl && aboutInfoEl.isConnected) aboutInfoEl.textContent = 'NovaCode Desktop IDE · v1.0.0';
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