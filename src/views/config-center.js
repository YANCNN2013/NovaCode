/* JSON Config Center — edits every file in userData/config/ with live validation, backup & sync. */
import { icon } from '../core/icons.js';
import { monaco, applyMonacoTheme } from '../editor/monaco.js';
import { t, applyI18nDom, getLocaleOptions, getLocale } from '../core/i18n.js';

const FILES = [
  { name: 'settings.json', labelKey: 'config.tabSettings', desc: '主题、界面语言、编辑器、保存、终端与 AI 设置' },
  { name: 'keybindings.json', labelKey: 'config.tabKeybindings', desc: '{ "bindings": [ { "key": "ctrl+alt+n", "command": "file.new", "when": "" } ] }' },
  { name: 'themes.json', labelKey: 'config.tabThemes', desc: '{ "version": 1, "themes": [ { "id": "...", "name": "...", "base": "vs-dark", "ui": { "--bg": "#..." }, "colors": {}, "rules": [] } ] }' },
  { name: 'snippets.json', labelKey: 'config.tabSnippets', desc: '{ "version": 1, "snippets": { "javascript": [ { "prefix": "log", "body": "console.log($1)", "description": "..." } ] } }' },
  { name: 'locales.json', labelKey: 'config.tabLocales', desc: '{ "version": 1, "customLocales": [ { "id": "fr-FR", "label": "Français", "extends": "en-US", "strings": { "menu.file": "Fichier" } } ], "overrides": {} }' },
  { name: 'remote.json', labelKey: 'config.tabRemote', desc: '{ "version": 1, "profiles": [ { "id": "...", "name": "...", "host": "...", "port": 22, "username": "..." } ] }' }
];

export function createConfigCenter(ctx) {
  const api = window.nova;
  let root = null;
  let editor = null;
  let host = null;
  let currentTab = 'settings.json';
  let drafts = new Map();
  let savedContent = new Map();
  let dirty = new Set();
  let errors = new Set();
  let statusEl = null;
  let openSeq = 0;

  function labelFor(name) {
    const f = FILES.find((x) => x.name === name);
    return f ? t(f.labelKey) : name;
  }

  function pretty(obj) {
    return JSON.stringify(obj, null, 2) + '\n';
  }

  function build() {
    if (root) return root;
    root = document.createElement('div');
    root.className = 'cfg-overlay hidden';
    root.id = 'config-center-root';
    root.innerHTML = `
      <div class="cfg-dialog" role="dialog" aria-modal="true">
        <div class="cfg-header">
          <div class="cfg-heading">
            <span class="cfg-logo">${icon('Braces', 20)}</span>
            <div class="cfg-heading-text">
              <strong data-i18n="config.title">JSON 配置中心</strong>
              <span data-i18n="config.subtitle"></span>
            </div>
          </div>
          <button class="icon-btn" data-cfg="close" data-i18n-title="common.close" title="关闭">${icon('X', 16)}</button>
        </div>
        <div class="cfg-body">
          <aside class="cfg-tabs">
            ${FILES.map((f) => `<button class="cfg-tab" data-cfg-tab="${f.name}">
              ${icon('FileJson', 15)}<span class="cfg-tab-text"><b>${f.name}</b><small>${f.desc}</small></span>
            </button>`).join('')}
            <div class="cfg-sync-note">
              ${icon('CloudUpload', 16)}
              <div>
                <strong data-i18n="common.syncing">同步</strong>
                <span data-i18n="config.syncDesc"></span>
                <code class="cfg-sync-dir" data-role="syncdir"></code>
              </div>
            </div>
          </aside>
          <section class="cfg-main">
            <div class="cfg-filebar">
              <div class="cfg-file-name"><span data-role="filename">settings.json</span><span class="cfg-dirty hidden" data-role="dirty" data-i18n="config.unsaved">有未保存的修改</span></div>
              <div class="cfg-file-actions">
                <button class="btn btn-secondary btn-sm" data-cfg="format">${icon('AlignLeft', 14)} <span>格式化</span></button>
                <button class="btn btn-secondary btn-sm" data-cfg="defaults">${icon('RotateCcw', 14)} <span data-i18n="common.reset">恢复默认</span></button>
                <button class="btn btn-primary btn-sm" data-cfg="save">${icon('Save', 14)} <span data-i18n="common.saveApply">保存并应用</span></button>
              </div>
            </div>
            <div class="cfg-editor-host" data-role="editor-host"></div>
            <div class="cfg-format-hint">${icon('Info', 13)} <span data-i18n="config.formatTitle">JSON 格式说明</span>：<span data-role="hint"></span></div>
          </section>
        </div>
        <div class="cfg-footer">
          <div class="cfg-status" data-role="status"></div>
          <div class="cfg-actions">
            <button class="btn btn-secondary btn-sm" data-cfg="openDir">${icon('FolderOpen', 14)} <span data-i18n="config.openDir">打开配置文件夹</span></button>
            <button class="btn btn-secondary btn-sm" data-cfg="export">${icon('Download', 14)} <span data-i18n="config.export">导出配置备份…</span></button>
            <button class="btn btn-secondary btn-sm" data-cfg="import">${icon('Upload', 14)} <span data-i18n="config.import">导入配置备份…</span></button>
            <span class="cfg-sep"></span>
            <button class="btn btn-secondary btn-sm" data-cfg="push">${icon('CloudUpload', 14)} <span data-i18n="config.syncPush">同步到文件夹</span></button>
            <button class="btn btn-secondary btn-sm" data-cfg="pull">${icon('CloudDownload', 14)} <span data-i18n="config.syncPull">从文件夹恢复</span></button>
          </div>
        </div>
      </div>`;
    document.body.appendChild(root);
    root.addEventListener('mousedown', (e) => { if (e.target === root) close(); });
    root.addEventListener('click', onRootClick);
    applyI18nDom(root);
    return root;
  }

  function ensureEditor() {
    if (editor) return;
    host = root.querySelector('[data-role="editor-host"]');
    try {
      editor = monaco.editor.create(host, {
        value: '',
        language: 'json',
        automaticLayout: true,
        minimap: { enabled: false },
        fontSize: 13,
        tabSize: 2,
        insertSpaces: true,
        scrollBeyondLastLine: false,
        wordWrap: 'on',
        folding: true,
        renderLineHighlight: 'line',
        lineNumbersMinChars: 3,
        padding: { top: 10, bottom: 10 },
        fixedOverflowWidgets: true
      });
      try { applyMonacoTheme(ctx.state.settings.theme, ctx.state.settings.accent); } catch (_) { /* noop */ }
      editor.onDidChangeModelContent(() => {
        if (!root || root.classList.contains('hidden')) return;
        const val = editor.getValue();
        drafts.set(currentTab, val);
        if (val !== savedContent.get(currentTab)) dirty.add(currentTab); else dirty.delete(currentTab);
        validate();
        updateMeta();
      });
    } catch (err) {
      console.warn('[config-center] Monaco unavailable, falling back to textarea:', err);
      const ta = document.createElement('textarea');
      ta.className = 'cfg-textarea';
      ta.spellcheck = false;
      host.appendChild(ta);
      editor = {
        _ta: ta,
        getValue: () => ta.value,
        setValue: (v) => { ta.value = v; },
        focus: () => ta.focus(),
        layout: () => {},
        getModel: () => null
      };
      ta.addEventListener('input', () => {
        drafts.set(currentTab, ta.value);
        if (ta.value !== savedContent.get(currentTab)) dirty.add(currentTab); else dirty.delete(currentTab);
        validate();
        updateMeta();
      });
    }
  }

  function setStatus(text, tone = 'info') {
    if (!statusEl) statusEl = root.querySelector('[data-role="status"]');
    statusEl.className = `cfg-status ${tone}`;
    statusEl.innerHTML = `${icon(tone === 'error' ? 'CircleX' : (tone === 'ok' ? 'CircleCheck' : 'Info'), 13)} <span>${text}</span>`;
  }

  function updateMeta() {
    const nameEl = root.querySelector('[data-role="filename"]');
    if (nameEl) nameEl.textContent = currentTab;
    const dirtyEl = root.querySelector('[data-role="dirty"]');
    if (dirtyEl) dirtyEl.classList.toggle('hidden', !dirty.has(currentTab));
    const hint = root.querySelector('[data-role="hint"]');
    const f = FILES.find((x) => x.name === currentTab);
    if (hint && f) hint.textContent = f.desc;
    const sd = root.querySelector('[data-role="syncdir"]');
    if (sd) sd.textContent = ctx.state.settings?.configSyncDir ? `目录：${ctx.state.settings.configSyncDir}` : '';
    for (const btn of root.querySelectorAll('[data-cfg-tab]')) {
      btn.classList.toggle('active', btn.dataset.cfgTab === currentTab);
      btn.classList.toggle('dirty', dirty.has(btn.dataset.cfgTab));
      btn.classList.toggle('invalid', errors.has(btn.dataset.cfgTab));
    }
  }

  function validate(silent = false) {
    const name = currentTab;
    const text = drafts.get(name) ?? '';
    let error = null;
    try { const p = JSON.parse(text); if (!p || typeof p !== 'object' || Array.isArray(p)) throw new Error('顶层必须是 JSON 对象'); } catch (err) { error = err; }
    const model = editor?.getModel?.();
    if (model) {
      const markers = [];
      if (error) {
        const msg = String(error.message || error);
        let line = 1, col = 1;
        const lm = msg.match(/position\s+(\d+)/i);
        if (lm && typeof model.getPositionAt === 'function') {
          const pos = model.getPositionAt(Math.min(text.length, Number(lm[1])));
          line = pos.lineNumber; col = pos.column;
        } else {
          const m2 = msg.match(/line\s+(\d+)\s+column\s+(\d+)/i);
          if (m2) { line = Number(m2[1]); col = Number(m2[2]); }
        }
        markers.push({ severity: monaco.MarkerSeverity.Error, message: msg, startLineNumber: line, startColumn: col, endLineNumber: line, endColumn: col + 1 });
        errors.add(name);
      } else errors.delete(name);
      try { monaco.editor.setModelMarkers(model, 'nova-config', markers); } catch (_) { /* noop */ }
    } else if (error) errors.add(name); else errors.delete(name);
    if (error) {
      if (!silent) setStatus(`JSON 语法错误：${String(error.message || error)}`, 'error');
      return false;
    }
    if (!silent) {
      const lines = text.split('\n').length;
      setStatus(`JSON 合法 · ${lines} 行${dirty.has(name) ? ' · 有未保存修改' : ''}`, dirty.has(name) ? 'info' : 'ok');
    }
    return true;
  }

  function loadTabContent(name) {
    currentTab = name;
    ensureEditor();
    const text = drafts.has(name) ? drafts.get(name) : '';
    editor.setValue(text);
    // setValue fires onDidChangeModelContent asynchronously; recompute dirty explicitly.
    if (text !== savedContent.get(name)) dirty.add(name); else dirty.delete(name);
    validate(true);
    updateMeta();
    if (!errors.has(name)) {
      const lines = text.split('\n').length;
      setStatus(`JSON 合法 · ${lines} 行${dirty.has(name) ? ' · 有未保存修改' : ''}`, dirty.has(name) ? 'info' : 'ok');
    } else {
      const textVal = drafts.get(name) || '';
      let msg = '';
      try { JSON.parse(textVal); } catch (e) { msg = e.message; }
      setStatus(`JSON 语法错误：${msg}`, 'error');
    }
  }

  async function loadAllFiles() {
    const all = await api.config.getAll();
    drafts = new Map();
    savedContent = new Map();
    dirty = new Set();
    errors = new Set();
    for (const f of FILES) {
      const file = all.files[f.name];
      const content = file?.content ?? pretty(file?.parsed ?? {});
      drafts.set(f.name, content);
      savedContent.set(f.name, content);
    }
    ctx.config = ctx.config || {};
    ctx.config.configDir = all.configDir;
  }

  function markActiveTab() {
    for (const btn of root.querySelectorAll('[data-cfg-tab]')) btn.classList.toggle('active', btn.dataset.cfgTab === currentTab);
  }

  async function open(tab) {
    build();
    const seq = ++openSeq;
    root.classList.remove('hidden');
    applyI18nDom(root);
    markActiveTab();
    try {
      await loadAllFiles();
      if (seq !== openSeq) return;
      markActiveTab();
      const want = tab && FILES.some((f) => f.name === tab) ? tab : (currentTab || 'settings.json');
      loadTabContent(want);
      requestAnimationFrame(() => { try { editor?.layout?.(); if (!editor?.getModel) editor?.focus?.(); } catch (_) { /* noop */ } });
      setStatus(t('config.loaded'), 'info');
    } catch (err) {
      setStatus(`载入配置失败：${err?.message || err}`, 'error');
    }
  }

  function close() {
    if (!root) return;
    root.classList.add('hidden');
  }

  function isOpen() {
    return Boolean(root && !root.classList.contains('hidden'));
  }

  async function saveCurrent() {
    if (!validate()) { ctx.overlays.toast('JSON 语法有误，请修正后再保存', 'error'); return false; }
    const text = drafts.get(currentTab) || editor.getValue();
    try {
      await api.config.write(currentTab, text);
      savedContent.set(currentTab, text);
      dirty.delete(currentTab);
      updateMeta();
      await ctx.reloadAllConfig({ keepConfigCenter: true });
      // Reload from disk in case the main process normalized content.
      try {
        const file = await api.config.read(currentTab);
        if (file && file.parsed) {
          const normalized = file.content;
          drafts.set(currentTab, normalized);
          savedContent.set(currentTab, normalized);
          if (editor.getValue() !== normalized) editor.setValue(normalized);
          dirty.delete(currentTab);
        }
      } catch (_) { /* noop */ }
      validate(true);
      updateMeta();
      setStatus(`${t('config.saved')}：${currentTab}`, 'ok');
      ctx.overlays.toast(`${t('config.saved')}：${currentTab}`, 'success', { timeout: 1800, record: false });
      return true;
    } catch (err) {
      setStatus(`保存失败：${err?.message || err}`, 'error');
      ctx.overlays.toast(`保存失败：${err?.message || err}`, 'error');
      return false;
    }
  }

  async function resetCurrent() {
    const answer = await ctx.overlays.choice({
      title: t('common.reset'),
      message: `将 ${currentTab} 恢复为默认内容？`,
      detail: '当前文件中的自定义内容会被默认模板覆盖。',
      icon: 'RotateCcw',
      buttons: [{ id: 'ok', label: t('common.reset'), kind: 'primary' }, { id: 'cancel', label: t('common.cancel'), kind: 'secondary' }],
      cancelId: 'cancel'
    });
    if (answer !== 'ok') return;
    try {
      await api.config.reset(currentTab);
      const file = await api.config.read(currentTab);
      const text = file.content;
      drafts.set(currentTab, text);
      savedContent.set(currentTab, text);
      dirty.delete(currentTab);
      editor.setValue(text);
      errors.delete(currentTab);
      await ctx.reloadAllConfig({ keepConfigCenter: true });
      validate(true);
      updateMeta();
      setStatus(`${currentTab} 已恢复默认`, 'ok');
    } catch (err) {
      setStatus(`恢复默认失败：${err?.message || err}`, 'error');
    }
  }

  async function exportBackup() {
    try {
      const res = await api.config.exportBackup();
      if (!res || res.canceled) return;
      ctx.overlays.toast(`配置备份已导出：${res.path}`, 'success', { timeout: 3000 });
    } catch (err) { ctx.overlays.toast(`导出失败：${err?.message || err}`, 'error'); }
  }

  async function importBackup() {
    const confirm = await ctx.overlays.choice({
      title: '导入配置备份',
      message: '导入备份会覆盖当前的 settings / keybindings / themes / snippets / locales / remote 配置。',
      detail: '建议先导出当前配置作为备份；导入后所有窗口会立即重新应用配置。',
      icon: 'Upload',
      buttons: [{ id: 'ok', label: '选择备份文件…', kind: 'primary' }, { id: 'cancel', label: '取消', kind: 'secondary' }],
      cancelId: 'cancel'
    });
    if (confirm !== 'ok') return;
    try {
      const res = await api.config.importBackup();
      if (!res || res.canceled) return;
      await ctx.reloadAllConfig();
      if (isOpen()) {
        await loadAllFiles();
        loadTabContent(currentTab);
      }
      ctx.overlays.toast(`已导入配置备份（${res.files?.length || '全部'} 个文件）`, 'success', { timeout: 2600 });
    } catch (err) {
      ctx.overlays.toast(`导入失败：${err?.message || err}`, 'error');
      if (isOpen()) setStatus(`导入失败：${err?.message || err}`, 'error');
    }
  }

  async function sync(action) {
    try {
      let folder = ctx.state.settings?.configSyncDir || '';
      if (!folder) folder = ''; // main process opens a folder picker
      const res = await api.config.sync(action, folder);
      if (!res || res.canceled) return;
      if (res.folder) ctx.state.settings = { ...ctx.state.settings, configSyncDir: res.folder };
      await ctx.reloadAllConfig();
      if (isOpen()) {
        await loadAllFiles();
        loadTabContent(currentTab);
      }
      ctx.overlays.toast(action === 'push' ? `配置已同步到：${res.folder}` : `已从文件夹恢复配置：${res.folder}`, 'success', { timeout: 3200 });
    } catch (err) {
      ctx.overlays.toast(`同步失败：${err?.message || err}`, 'error');
    }
  }

  async function pickLanguage() {
    const options = getLocaleOptions();
    const current = getLocale();
    const answer = await ctx.overlays.choice({
      title: '选择界面语言 / Display Language',
      message: '切换 Nova ADE 的界面语言，设置会写入 settings.json 的 uiLanguage。',
      detail: `当前：${current} · 也可以在 config/locales.json 中添加自定义语言与翻译覆盖。`,
      icon: 'Languages',
      buttons: options.map((o) => ({ id: o.id, label: `${o.id === current ? '● ' : ''}${o.label} (${o.id})`, kind: o.id === current ? 'primary' : 'secondary' })),
      cancelId: null
    });
    const hit = options.find((o) => o.id === answer);
    if (!hit) return;
    await ctx.updateSettings({ uiLanguage: hit.id });
    await ctx.reloadAllConfig();
    ctx.overlays.toast(`界面语言已切换为 ${hit.label}`, 'success', { timeout: 1800, record: false });
  }

  function onRootClick(e) {
    const tabBtn = e.target.closest('[data-cfg-tab]');
    if (tabBtn) {
      const name = tabBtn.dataset.cfgTab;
      if (!FILES.some((f) => f.name === name)) return;
      drafts.set(currentTab, editor?.getValue?.() ?? drafts.get(currentTab) ?? '');
      loadTabContent(name);
      return;
    }
    const act = e.target.closest('[data-cfg]')?.dataset.cfg;
    if (!act) return;
    if (act === 'close') close();
    else if (act === 'save') saveCurrent();
    else if (act === 'defaults') resetCurrent();
    else if (act === 'format') {
      try {
        const parsed = JSON.parse(editor.getValue());
        const text = JSON.stringify(parsed, null, 2) + '\n';
        editor.setValue(text);
        drafts.set(currentTab, text);
        dirty.add(currentTab);
        validate();
        updateMeta();
      } catch (err) { setStatus(`无法格式化：${err.message}`, 'error'); }
    } else if (act === 'openDir') api.config.openDir().catch((err) => ctx.overlays.toast(err?.message || String(err), 'error'));
    else if (act === 'export') exportBackup();
    else if (act === 'import') importBackup();
    else if (act === 'push') sync('push');
    else if (act === 'pull') sync('pull');
  }

  document.addEventListener('keydown', (e) => {
    if (!isOpen()) return;
    if (e.key === 'Escape') { e.preventDefault(); close(); return; }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); saveCurrent(); }
  });

  return {
    open,
    close,
    isOpen,
    exportBackup,
    importBackup,
    pickLanguage,
    refreshLocale: () => { if (root) { applyI18nDom(root); updateMeta(); } },
    getCurrentTab: () => currentTab,
    getFiles: () => FILES.map((f) => f.name)
  };
}