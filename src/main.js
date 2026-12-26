import './styles/base.css';
import './styles/layout.css';
import './styles/editor.css';
import './styles/views.css';
import './styles/config-center.css';
import './styles/ade.css';
import '@xterm/xterm/css/xterm.css';

import { createBus } from './core/utils.js';
import { applyTheme } from './core/theme.js';
import { configureMonaco, registerCustomThemes } from './editor/monaco.js';
import { configureI18n, setLocale, applyI18nDom, t } from './core/i18n.js';
import { setCustomSnippets, getRegisteredSnippets } from './editor/snippets.js';
import { applyExtensions, getExtensionThemes, getExtensionKeybindings } from './core/extensions-runtime.js';
import { createOverlays } from './ui/overlays.js';
import { createCommands } from './core/commands.js';
import { createFiles } from './core/files.js';
import { createWorkspace } from './core/workspace.js';
import { createPalette } from './editor/palette.js';
import { createEditor } from './editor/editor.js';
import { createWelcome } from './views/welcome.js';
import { createExplorer } from './views/explorer.js';
import { createSearch } from './views/search.js';
import { createScm } from './views/scm.js';
import { createRun } from './views/run.js';
import { createExtensions } from './views/extensions.js';
import { createRemoteView } from './views/remote.js';
import { createConfigCenter } from './views/config-center.js';
import { createSettings } from './views/settings.js';
import { createSidebar } from './ui/sidebar.js';
import { createActivityBar } from './ui/activitybar.js';
import { createTitlebar } from './ui/titlebar.js';
import { createStatusbar } from './ui/statusbar.js';
import { createPanel } from './panel/panel.js';
import { createADE } from './ade/ade.js';
import { createAdeTasksView } from './views/ade-tasks.js';

const LOCAL_DEFAULTS = {
  theme: 'nova-dark',
  accent: '#7c6cff',
  uiLanguage: 'zh-CN',
  configSyncDir: '',
  fontSize: 14,
  fontFamily: "'JetBrains Mono', 'Cascadia Code', 'Fira Code', Consolas, monospace",
  tabSize: 2,
  wordWrap: 'off',
  minimap: true,
  lineNumbers: 'on',
  autoSave: 'off',
  autoSaveDelay: 1000,
  formatOnSave: false,
  bracketPairColorization: true,
  stickyScroll: true,
  renderWhitespace: 'selection',
  terminalFontSize: 13,
  terminalShell: '',
  uiCompact: false,
  explorerExclude: ['node_modules', '.git', '.DS_Store'],
  aiBaseUrl: '',
  aiApiKey: '',
  aiModel: '',
  aiProvider: 'local',
  aiTemperature: 0.3,
  aiMaxTokens: 2048,
  llmLocalEngine: 'auto',
  llmLocalUrl: '',
  llmLocalModel: '',
  llmLocalModelPath: '',
  llmLocalServerPath: '',
  llmLocalPort: 11435,
  llmLocalContext: 4096,
  llmLocalGpuLayers: 0,
  llmLocalAutoStart: true,
  adeMaxSteps: 12,
  zoomFactor: 1
};

function loadModules() {
  const defaults = { ai: true, snippets: true, smartPair: true };
  try {
    const raw = localStorage.getItem('nova.modules');
    if (!raw) return defaults;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return defaults;
    for (const k of Object.keys(defaults)) {
      if (typeof parsed[k] === 'boolean') defaults[k] = parsed[k];
    }
  } catch (_) { /* noop */ }
  return defaults;
}

function applyBodySettings(settings) {
  document.body.classList.toggle('ui-compact', Boolean(settings.uiCompact));
  const root = document.documentElement;
  if (!root.dataset.theme) root.dataset.theme = settings.theme || 'nova-dark';
}

function normalizeSettings(raw) {
  const settings = { ...LOCAL_DEFAULTS, ...(raw && typeof raw === 'object' ? raw : {}) };
  settings.zoomFactor = Math.min(1.3, Math.max(0.8, Number(settings.zoomFactor) || 1));
  settings.fontSize = Number(settings.fontSize) || 14;
  settings.tabSize = Number(settings.tabSize) || 2;
  settings.terminalFontSize = Number(settings.terminalFontSize) || 13;
  if (!settings.uiLanguage) settings.uiLanguage = 'zh-CN';
  return settings;
}

async function boot() {
  const api = window.nova;
  if (!api) {
    document.getElementById('editor-groups').innerHTML = '<div style="padding:32px;color:#e5e7eb;font-family:sans-serif">Nova ADE 需要在 Electron 桌面环境中运行（未检测到 window.nova 预加载接口）。</div>';
    return;
  }

  let settings = { ...LOCAL_DEFAULTS };
  try {
    const saved = await api.settings.get();
    if (saved && typeof saved === 'object') settings = normalizeSettings(saved);
  } catch (err) {
    console.error('[boot] failed to load settings:', err);
  }

  const state = {
    workspace: null,
    groups: [{ id: 'main', tabs: [], active: null }],
    activeGroupId: 'main',
    settings,
    modules: loadModules(),
    problems: [],
    recent: [],
    notifications: [],
    search: { opts: { caseSensitive: false, wholeWord: false, isRegex: false }, query: '' },
    appInfo: null,
    // 1.1 JSON-config driven state
    customThemes: [],
    userKeybindings: [],
    installedExtensions: [],
    remoteProfiles: []
  };

  const ctx = { state, bus: createBus(), api };
  ctx.config = { dir: '', files: {} };
  ctx.snippets = { get: (lang) => getRegisteredSnippets(lang || 'plaintext') };

  try { configureMonaco(); } catch (err) { console.warn('[boot] configureMonaco failed:', err); }

  // Initial locale (final value is re-applied after config loads).
  configureI18n({});
  setLocale(settings.uiLanguage);
  try { applyTheme(settings.theme, settings.accent); } catch (err) { console.error('[boot] theme failed:', err); }
  applyBodySettings(settings);

  /* ----------------------------- Core UI services ----------------------------- */
  ctx.overlays = createOverlays(ctx);
  ctx.files = createFiles(ctx);
  ctx.sidebar = createSidebar(ctx);
  ctx.palette = createPalette(ctx);
  ctx.workspace = createWorkspace(ctx);
  ctx.welcome = createWelcome(ctx);
  ctx.settingsView = createSettings(ctx);
  ctx.configCenter = createConfigCenter(ctx);

  /* ----------------------------- Feature views ----------------------------- */
  ctx.explorer = createExplorer(ctx);
  ctx.search = createSearch(ctx);
  ctx.scm = createScm(ctx);
  ctx.runView = createRun(ctx);
  ctx.debug = ctx.runView;
  ctx.extensions = createExtensions(ctx);
  ctx.extensionsView = ctx.extensions;
  ctx.remoteView = createRemoteView(ctx);
  ctx.adeTasks = createAdeTasksView(ctx);
  ctx.editor = createEditor(ctx);
  ctx.panel = createPanel(ctx);

  /* ----------------------------- Settings API ----------------------------- */
  ctx.updateSettings = async function updateSettings(patch = {}) {
    if (!patch || typeof patch !== 'object') return ctx.state.settings;
    const next = { ...ctx.state.settings, ...patch };
    if (Object.prototype.hasOwnProperty.call(patch, 'zoomFactor')) {
      next.zoomFactor = Math.min(1.3, Math.max(0.8, Number(next.zoomFactor) || 1));
    }
    if (Object.prototype.hasOwnProperty.call(patch, 'fontSize')) next.fontSize = Number(next.fontSize) || 14;
    if (Object.prototype.hasOwnProperty.call(patch, 'tabSize')) next.tabSize = Number(next.tabSize) || 2;
    if (Object.prototype.hasOwnProperty.call(patch, 'terminalFontSize')) next.terminalFontSize = Number(next.terminalFontSize) || 13;
    if (Object.prototype.hasOwnProperty.call(patch, 'autoSaveDelay')) next.autoSaveDelay = Math.min(10000, Math.max(300, Number(next.autoSaveDelay) || 1000));
    ctx.state.settings = next;
    if (Object.prototype.hasOwnProperty.call(patch, 'theme') || Object.prototype.hasOwnProperty.call(patch, 'accent')) {
      try { applyTheme(next.theme, next.accent); } catch (err) { console.error('[settings] theme error:', err); }
    }
    applyBodySettings(next);
    if (Object.prototype.hasOwnProperty.call(patch, 'uiLanguage')) {
      try { ctx.refreshLocale(); } catch (err) { console.warn('[settings] locale refresh failed:', err); }
    }
    ctx.bus.emit('settings:changed', patch);
    try {
      const saved = await api.settings.set(patch);
      if (saved && typeof saved === 'object') {
        ctx.state.settings = { ...ctx.state.settings, ...saved };
        applyBodySettings(ctx.state.settings);
      }
    } catch (err) {
      console.error('[settings] persist failed:', err);
      ctx.overlays?.toast?.(`保存设置失败：${err?.message || err}`, 'error');
    }
    return ctx.state.settings;
  };

  ctx.resetSettings = async function resetSettings() {
    let next;
    try {
      next = await api.settings.reset();
    } catch (err) {
      console.error('[settings] reset failed:', err);
      next = { ...LOCAL_DEFAULTS };
    }
    ctx.state.settings = normalizeSettings(next || {});
    try { applyTheme(ctx.state.settings.theme, ctx.state.settings.accent); } catch (_) { /* noop */ }
    applyBodySettings(ctx.state.settings);
    ctx.refreshLocale();
    ctx.bus.emit('settings:changed', { reset: true });
    return ctx.state.settings;
  };

  /* ----------------------------- Config plumbing ----------------------------- */
  ctx.applyKeybindings = function applyKeybindings() {
    if (!ctx.commands) return 0;
    const extKb = getExtensionKeybindings().map((b) => ({ key: b.key, command: b.command, when: b.when || '' }));
    const count = ctx.commands.setUserKeybindings([...(ctx.state.userKeybindings || []), ...extKb]);
    ctx.bus.emit('keybindings:changed');
    return count;
  };

  ctx.registerAllThemes = function registerAllThemes() {
    return registerCustomThemes([...(ctx.state.customThemes || []), ...getExtensionThemes()]);
  };

  ctx.applyInstalledExtensions = async function applyInstalledExtensions() {
    let list = [];
    try {
      const res = await api.extensions.list();
      list = Array.isArray(res) ? res : (res.extensions || []);
    } catch (err) {
      console.warn('[config] extensions.list failed:', err);
    }
    ctx.state.installedExtensions = list;
    let summary = { languages: [], themes: [], keybindings: [], commands: [], snippets: 0 };
    try { summary = applyExtensions(list, ctx); } catch (err) { console.error('[config] applying VSIX extensions failed:', err); }
    ctx.registerAllThemes();
    ctx.applyKeybindings();
    try { applyTheme(ctx.state.settings.theme, ctx.state.settings.accent); } catch (_) { /* noop */ }
    ctx.bus.emit('themes:changed');
    return { list, summary };
  };

  ctx.refreshLocale = function refreshLocale() {
    const loc = ctx.state.settings.uiLanguage || 'zh-CN';
    setLocale(loc);
    try { applyI18nDom(document); } catch (_) { /* noop */ }
    try { ctx.titlebar?.refreshLocale?.(); } catch (_) { /* noop */ }
    try { ctx.activitybar?.refreshLocale?.(); } catch (_) { /* noop */ }
    try { ctx.panel?.refreshLocale?.(); } catch (_) { /* noop */ }
    try { ctx.statusbar?.refreshLocale?.(); } catch (_) { /* noop */ }
    try { ctx.remoteView?.refreshLocale?.(); } catch (_) { /* noop */ }
    try { ctx.extensionsView?.render?.(); } catch (_) { /* noop */ }
    try { ctx.configCenter?.refreshLocale?.(); } catch (_) { /* noop */ }
    ctx.bus.emit('locale:changed');
    return loc;
  };

  let reloadRunning = false;
  let reloadQueued = false;

  async function applyConfigOnce() {
    let all;
    try {
      all = await api.config.getAll();
    } catch (err) {
      console.warn('[config] load failed:', err);
      return;
    }
    if (!all || typeof all !== 'object') return;
    ctx.config.dir = all.configDir || '';
    ctx.config.files = all.files || {};
    const parsedOf = (name) => {
      const f = ctx.config.files[name];
      return f && f.parsed && typeof f.parsed === 'object' ? f.parsed : null;
    };

    const localesCfg = parsedOf('locales.json');
    configureI18n(localesCfg || {});

    const s = parsedOf('settings.json');
    if (s) ctx.state.settings = normalizeSettings(s);
    else ctx.state.settings = normalizeSettings(ctx.state.settings);
    applyBodySettings(ctx.state.settings);

    const kb = parsedOf('keybindings.json');
    ctx.state.userKeybindings = Array.isArray(kb) ? kb : (Array.isArray(kb?.bindings) ? kb.bindings : (Array.isArray(kb?.keybindings) ? kb.keybindings : []));

    const th = parsedOf('themes.json');
    ctx.state.customThemes = Array.isArray(th?.themes) ? th.themes : [];

    const sn = parsedOf('snippets.json');
    let snippetMap = {};
    if (sn && sn.snippets && typeof sn.snippets === 'object') snippetMap = sn.snippets;
    else if (sn && typeof sn === 'object') {
      snippetMap = Object.fromEntries(Object.entries(sn).filter(([k, v]) => k !== 'version' && v && typeof v === 'object'));
    }
    setCustomSnippets(snippetMap);

    const rm = parsedOf('remote.json');
    ctx.state.remoteProfiles = Array.isArray(rm?.profiles) ? rm.profiles : [];

    ctx.registerAllThemes();
    await ctx.applyInstalledExtensions();

    // Re-apply selected theme in case it was removed or renamed.
    try { applyTheme(ctx.state.settings.theme, ctx.state.settings.accent); } catch (err) { console.warn('[config] theme apply failed:', err); }
    applyBodySettings(ctx.state.settings);

    ctx.refreshLocale();
    ctx.bus.emit('settings:changed', { reloaded: true });
    ctx.bus.emit('themes:changed');
    ctx.bus.emit('config:reloaded');
    try { ctx.remoteView?.refresh?.(true); } catch (_) { /* noop */ }
  }

  ctx.reloadAllConfig = async function reloadAllConfig() {
    if (reloadRunning) { reloadQueued = true; return; }
    reloadRunning = true;
    try { await applyConfigOnce(); } catch (err) { console.error('[config] reload failed:', err); }
    finally {
      reloadRunning = false;
      if (reloadQueued) {
        reloadQueued = false;
        setTimeout(() => { ctx.reloadAllConfig().catch(() => {}); }, 30);
      }
    }
  };

  /* ----------------------------- Sidebar registration ----------------------------- */
  ctx.sidebar.register('tasks', { rootEl: ctx.adeTasks.rootEl, onShow: () => { try { ctx.adeTasks.render?.(); } catch (_) { /* noop */ } } });
  ctx.sidebar.register('explorer', { rootEl: ctx.explorer.rootEl });
  ctx.sidebar.register('search', { rootEl: ctx.search.rootEl, onShow: () => { try { ctx.search.focus(); } catch (_) { /* noop */ } } });
  ctx.sidebar.register('scm', { rootEl: ctx.scm.rootEl, onShow: () => { try { ctx.scm.scheduleRefresh?.(); } catch (_) { /* noop */ } } });
  ctx.sidebar.register('run', { rootEl: ctx.runView.rootEl });
  ctx.sidebar.register('remote', { rootEl: ctx.remoteView.rootEl, onShow: () => { try { ctx.remoteView.onShow?.(); } catch (_) { /* noop */ } } });
  ctx.sidebar.register('extensions', { rootEl: ctx.extensions.rootEl, onShow: () => { try { ctx.extensions.onShow?.(); } catch (_) { /* noop */ } } });

  /* ----------------------------- Editor & views init ----------------------------- */
  ctx.editor.init();
  try { await ctx.workspace.refreshRecent(); } catch (_) { /* noop */ }
  ctx.welcome.refreshVisible();

  ctx.panel.init();
  ctx.ai = createADE(ctx);
  ctx.ade = ctx.ai;
  ctx.commands = createCommands(ctx);

  ctx.titlebar = createTitlebar(ctx);
  ctx.activitybar = createActivityBar(ctx);
  ctx.statusbar = createStatusbar(ctx);
  ctx.sidebar.show('tasks');

  // Load JSON configs (settings/themes/keybindings/snippets/locales/remote + VSIX extensions) and apply.
  try { await ctx.reloadAllConfig(); } catch (err) { console.warn('[boot] config load failed:', err); }

  api.config?.onChanged?.(() => { ctx.reloadAllConfig().catch(() => {}); });

  api.app.getInfo().then((info) => { ctx.state.appInfo = info; }).catch(() => {});

  /* ----------------------------- File watcher bridge ----------------------------- */
  api.fs.onChanged((change) => {
    if (!change || !change.path) return;
    ctx.bus.emit('fs:changed', change);
    try { ctx.explorer.handleFsChange(change); } catch (err) { console.error('[fs] explorer handler:', err); }
    try { ctx.editor.handleExternalChange(change); } catch (err) { console.error('[fs] editor handler:', err); }
    if (change.type === 'add' || change.type === 'unlink' || change.type === 'addDir' || change.type === 'unlinkDir') {
      try { ctx.scm.scheduleRefresh?.(); } catch (_) { /* noop */ }
    }
  });

  /* ----------------------------- Drag & drop ----------------------------- */
  document.addEventListener('dragover', (e) => {
    if (e.dataTransfer && [...e.dataTransfer.types].includes('Files')) e.preventDefault();
  });
  document.addEventListener('drop', async (e) => {
    if (!e.dataTransfer || !e.dataTransfer.files || !e.dataTransfer.files.length) return;
    e.preventDefault();
    const file = e.dataTransfer.files[0];
    const p = api.getPathForFile ? api.getPathForFile(file) : '';
    if (!p) return;
    try {
      const st = await api.fs.stat(p);
      if (st.exists && st.isDirectory) await ctx.workspace.openFolder(p);
      else if (st.exists) await ctx.editor.openFile(p, { preview: false });
    } catch (err) {
      ctx.overlays.toast(err?.message || '无法打开拖入的文件', 'error');
    }
  });

  /* ----------------------------- Window close confirmation ----------------------------- */
  let closing = false;
  api.window.onCloseRequest(async () => {
    if (closing) return;
    closing = true;
    try {
      let dirty = [];
      try { dirty = ctx.editor.getDirtyEntries ? ctx.editor.getDirtyEntries() : ctx.editor.getDirtyFiles().map((name) => ({ name })); } catch (_) { dirty = []; }
      if (dirty.length) {
        const names = dirty.slice(0, 6).map((d) => d.name).join('、');
        const more = dirty.length > 6 ? ` 等 ${dirty.length} 个文件` : '';
        const choice = await ctx.overlays.choice({
          title: '有未保存的更改',
          message: `以下文件有未保存的更改：${names}${more}`,
          detail: '关闭 Nova ADE 前是否保存这些更改？',
          icon: 'AlertTriangle',
          tone: 'warning',
          buttons: [
            { id: 'save', label: '全部保存', kind: 'primary' },
            { id: 'discard', label: '不保存并退出', kind: 'danger' },
            { id: 'cancel', label: '取消', kind: 'secondary' }
          ],
          cancelId: 'cancel'
        });
        if (choice === 'save') {
          await ctx.editor.saveAll({ silent: true });
          let remaining = [];
          try { remaining = ctx.editor.getDirtyEntries ? ctx.editor.getDirtyEntries() : ctx.editor.getDirtyFiles(); } catch (_) { remaining = []; }
          if (remaining.length) return; // cancelled a save dialog or save failed → keep window open
        } else if (choice !== 'discard') {
          return;
        }
      }
      api.window.confirmClose();
    } catch (err) {
      console.error('[close] confirmation failed:', err);
    } finally {
      closing = false;
    }
  });

  /* ----------------------------- Restore last workspace ----------------------------- */
  try {
    const restored = await ctx.workspace.restoreLast();
    if (restored) ctx.bus.emit('editor:active');
  } catch (err) {
    console.warn('[boot] restoreLast failed:', err);
  }

  // Expose for debugging & smoke tests only.
  window.__NOVA__ = { ctx, state };
}

boot().catch((err) => {
  console.error('[boot] fatal error:', err && err.stack || err);
  window.__BOOT_ERROR__ = String(err && err.stack || err);
  try {
    const root = document.getElementById('editor-groups');
    if (root) {
      root.innerHTML = `<div style="padding:40px;color:#e5e7eb;font-family:sans-serif;line-height:1.8">
        <h2 style="margin:0 0 8px">Nova ADE 启动失败</h2>
        <div style="color:#f87171">${String(err && err.stack || err).replace(/</g, '&lt;')}</div>
      </div>`;
    }
  } catch (_) { /* noop */ }
});