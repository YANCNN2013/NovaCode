import { icon } from '../core/icons.js';
import { escapeHtml, debounce } from '../core/utils.js';
import { THEMES } from '../editor/monaco.js';
import { t, applyI18nDom } from '../core/i18n.js';

const MODULES = [
  {
    id: 'ai', name: 'Nova AI 编程助手', icon: 'Sparkles', tone: '', version: '1.1.0', category: '核心',
    desc: '内置离线编程问答、代码解释、错误诊断与重构建议，并支持接入任意 OpenAI 兼容模型。',
    modKey: 'ai'
  },
  {
    id: 'snippets', name: '智能代码片段', icon: 'Braces', tone: 'cyan', version: '1.1.0', category: '编辑增强',
    desc: '内置 JavaScript、TypeScript、Python、CSS 与 HTML 常用片段；支持在 snippets.json 中为任意语言自定义 VS Code 风格片段。',
    modKey: 'snippets'
  },
  {
    id: 'diagnostics', name: '实时语法诊断', icon: 'ShieldCheck', tone: 'green', version: '1.1.0', category: '语言服务',
    desc: '基于 Monaco 语言服务实时检查语法与类型问题，并汇总到“问题”面板，点击即可跳转。'
  },
  {
    id: 'format', name: '代码格式化', icon: 'AlignLeft', tone: '', version: '1.1.0', category: '语言服务',
    desc: '使用 Monaco 内置格式化器整理 HTML、CSS、JSON、TypeScript 与 JavaScript 代码，可配合保存时格式化。'
  },
  {
    id: 'plang', name: 'P-Lang 语言支持', icon: 'FileCode2', tone: 'green', version: '1.1.0', category: '语言服务',
    desc: '为 .p 源文件提供语法高亮、括号匹配、关键字补全与 pcc 编译运行支持。',
    modKey: 'plang'
  },
  {
    id: 'git', name: 'Git 版本控制', icon: 'GitBranch', tone: '', version: '1.1.0', category: '工作流',
    desc: '暂存、提交、差异对比、提交历史详情、分支切换/新建/合并/删除、冲突中止与远程同步。'
  },
  {
    id: 'terminal', name: '集成终端', icon: 'Terminal', tone: 'cyan', version: '1.1.0', category: '工作流',
    desc: '基于 xterm.js 与 node-pty 的真实 Shell 终端，支持多标签、自适应尺寸、ANSI 色彩与远程 SSH 终端。'
  },
  {
    id: 'debug', name: 'Node.js 断点调试器', icon: 'Bug', tone: 'green', version: '1.1.0', category: '调试',
    desc: '通过 Node Inspector 协议实现真实断点、单步执行、调用栈、作用域变量查看与表达式求值。'
  },
  {
    id: 'remote', name: 'SSH 远程开发', icon: 'Server', tone: 'cyan', version: '1.1.0', category: '远程',
    desc: '连接远程 Linux/macOS 主机，浏览并编辑远程文件，使用远程终端、搜索、运行与 Git；支持密码、私钥与 ssh-agent。'
  },
  {
    id: 'vsix', name: 'VS Code 扩展兼容（VSIX）', icon: 'Puzzle', tone: '', version: '1.1.0', category: '扩展生态',
    desc: '安装 .vsix 扩展包以增加语言高亮（TextMate 转 Monarch）、代码片段、主题、快捷键与命令清单。'
  }
];

function formatVersion(v) {
  const s = String(v || '').trim();
  return s.length > 42 ? s.slice(0, 42) + '…' : s;
}

export function createExtensions(ctx) {
  const api = window.nova;
  const sidebar = document.getElementById('sidebar');
  const rootEl = document.createElement('div');
  rootEl.className = 'sidebar-view';
  rootEl.dataset.view = 'extensions';
  rootEl.innerHTML = `
    <div class="view-header">
      <span class="view-title" data-i18n="view.extensions">扩展</span>
      <div class="view-actions">
        <button class="icon-btn sm" data-ext-act="install-vsix" data-i18n-title="ext.installVsix" title="安装 VSIX…">${icon('PackagePlus', 15)}</button>
        <button class="icon-btn sm" data-ext-act="refresh" title="刷新扩展与重置搜索">${icon('RefreshCw', 14)}</button>
      </div>
    </div>
    <div class="view-body">
      <div class="ext-wrap">
        <div class="ext-search">
          <div class="search-input-wrap">
            ${icon('Search', 14)}
            <input class="input selectable" data-role="ext-query" placeholder="搜索扩展、语言、工具链与主题…" spellcheck="false" autocomplete="off" />
          </div>
        </div>
        <div class="view-scroll ext-scroll" data-role="list"></div>
      </div>
    </div>`;
  sidebar.appendChild(rootEl);
  const queryInput = rootEl.querySelector('[data-role="ext-query"]');
  const listEl = rootEl.querySelector('[data-role="list"]');
  let query = '';
  let installed = [];
  let installedDir = '';
  let toolchains = [];
  let toolchainsLoading = false;
  let toolchainsLoaded = false;
  let installing = false;

  function filtered() {
    const q = query.trim().toLowerCase();
    const match = (s) => !q || String(s).toLowerCase().includes(q);
    return {
      mods: MODULES.filter((m) => match(`${m.name} ${m.desc} ${m.category} ${m.id}`)),
      themes: THEMES.filter((tm) => match(`${tm.name} ${tm.description} ${tm.id} ${tm.custom ? 'custom' : ''}`)),
      installed: installed.filter((ex) => match(`${ex.displayName || ''} ${ex.name || ''} ${ex.id || ''} ${ex.description || ''} ${ex.publisher || ''}`)),
      toolchains: toolchains.filter((tc) => match(`${tc.name || ''} ${tc.id || ''} ${tc.language || ''} ${tc.command || ''} ${tc.installed ? 'installed 已安装' : 'missing 未安装'}`))
    };
  }

  function moduleEnabled(m) {
    if (!m.modKey) return true;
    return ctx.state.modules[m.modKey] !== false;
  }

  function installedBadges(ex) {
    const bits = [];
    const n = (arr) => (Array.isArray(arr) ? arr.length : 0);
    if (n(ex.languages)) bits.push(`${n(ex.languages)} 语言`);
    if (n(ex.grammars)) bits.push(`${n(ex.grammars)} 语法`);
    if (n(ex.themes)) bits.push(`${n(ex.themes)} 主题`);
    if (ex.snippets?.length) bits.push(`${ex.snippets.reduce((a, s) => a + (Array.isArray(s.snippets) ? s.snippets.length : 0), 0)} 片段`);
    if (n(ex.keybindings)) bits.push(`${n(ex.keybindings)} 快捷键`);
    if (n(ex.commands)) bits.push(`${n(ex.commands)} 命令`);
    return bits;
  }

  function render() {
    applyI18nDom(rootEl);
    const { mods, themes, installed: exts, toolchains: tcs } = filtered();
    const currentTheme = ctx.state.settings.theme;
    const noResults = !mods.length && !themes.length && !exts.length && !tcs.length;
    let html = '';

    // ---- VSIX extensions ----
    html += `<div class="section-head" style="cursor:default"><span class="sh-title" style="padding-left:4px">${icon('Puzzle', 13)} VS Code 兼容扩展（VSIX）</span><span class="sh-meta">${exts.length}</span></div>`;
    if (exts.length) {
      html += `<div class="ext-list vsix-list" style="padding-top:4px">
        ${exts.map((ex) => {
          const on = ex.enabled !== false;
          const badges = installedBadges(ex);
          return `<div class="ext-card vsix-card" data-vsix-id="${escapeHtml(ex.id)}">
            <div class="ext-icon ${on ? 'vsix' : ''}">${icon('Puzzle', 18)}</div>
            <div class="ext-main">
              <div class="ext-name">${escapeHtml(ex.displayName || ex.name || ex.id)} <span class="vsix-ver">v${escapeHtml(ex.version || '0.0.0')}</span>${on ? '' : ' <span class="pill" style="font-size:9px;height:16px;padding:0 5px">已停用</span>'}</div>
              <div class="ext-desc">${escapeHtml(ex.description || '（扩展未提供描述）')}</div>
              ${badges.length ? `<div class="vsix-badges">${badges.map((b) => `<span>${escapeHtml(b)}</span>`).join('')}</div>` : ''}
              <div class="ext-meta"><span>${escapeHtml(ex.publisher || '')}</span><span>·</span><span>${escapeHtml(ex.id)}</span><span>·</span><span>VSIX</span></div>
            </div>
            <div class="ext-control vsix-controls">
              <button class="ext-switch ${on ? 'on' : ''}" data-vsix-toggle="${escapeHtml(ex.id)}" title="${on ? '点击停用扩展' : '点击启用扩展'}" role="switch" aria-checked="${on}"></button>
              <button class="icon-btn sm" data-vsix-remove="${escapeHtml(ex.id)}" title="移除扩展">${icon('Trash2', 13)}</button>
            </div>
          </div>`;
        }).join('')}
      </div>`;
    } else {
      html += `<div class="vsix-empty">
        <div>${icon('PackagePlus', 17)}<span>还没有安装 VSIX 扩展</span></div>
        <p data-i18n="ext.vsixDesc">支持安装 .vsix 扩展包中的声明式能力：语言注册与语法高亮、代码片段、主题、快捷键、命令清单与配置项；纯 Node 扩展宿主（任意 API 调用）不在兼容范围内。</p>
        <div class="vsix-empty-actions">
          <button class="btn btn-primary btn-sm" data-ext-act="install-vsix">${icon('PackagePlus', 13)} <span data-i18n="ext.installVsix">安装 VSIX…</span></button>
          <button class="btn btn-secondary btn-sm" data-ext-act="open-ext-dir">${icon('FolderOpen', 13)} <span>扩展目录</span></button>
        </div>
      </div>`;
    }

    // ---- Toolchains ----
    const installedCount = tcs.filter((x) => x.installed).length;
    html += `<div class="section-head" style="cursor:default;margin-top:6px">
      <span class="sh-title" style="padding-left:4px">${icon('Layers', 13)} <span data-i18n="ext.toolchains">语言与工具链</span></span>
      <span class="sh-meta">${installedCount}/${tcs.length}</span>
      <button class="icon-btn sm" data-ext-act="rescan" title="重新扫描工具链" style="margin-left:4px">${icon('RefreshCw', 13)}</button>
    </div>`;
    if (toolchainsLoading && !toolchainsLoaded) {
      html += `<div class="toolchain-loading">${icon('RefreshCw', 14)} 正在探测本机语言与工具链…</div>`;
    } else if (!tcs.length) {
      html += `<div class="toolchain-empty">${toolchainsLoaded && query ? '没有匹配的工具链' : '点击右侧刷新按钮扫描本机工具链'}</div>`;
    } else {
      html += `<div class="toolchain-list">${tcs.map((tc) => `<div class="toolchain-row ${tc.installed ? 'ok' : 'missing'}" title="${escapeHtml(tc.installed ? `${tc.path || tc.command || ''}` : `未在 PATH 中找到 ${tc.command || tc.id}`)}">
        <span class="toolchain-dot">${icon(tc.installed ? 'CircleCheck' : 'Minus', 13)}</span>
        <span class="toolchain-name">${escapeHtml(tc.name || tc.id)}</span>
        <span class="toolchain-meta">${tc.installed ? escapeHtml(formatVersion(tc.version || tc.command || '已安装')) : '未安装'}</span>
      </div>`).join('')}</div>`;
    }

    if (noResults) {
      html = `<div class="empty-state" style="padding-top:34px">${icon('PackageSearch', 26, 'empty-icon')}<span>没有找到与 “${escapeHtml(query)}” 匹配的扩展、工具链或主题<br/>试试搜索 “Python”、“Git”、“VSIX”、“主题” 或 “P-Lang”</span></div>`;
    } else {
      html += `<div class="settings-note" style="margin:12px 10px 0;padding:9px 11px;border-radius:10px;background:var(--bg-raised);border:1px solid var(--border-soft);font-size:11px;line-height:1.6;color:var(--text-faint)">
        <b style="color:var(--text-muted)">关于扩展兼容性</b><br/>NovaCode 1.1 通过解析 VSIX 的 <code>package.json</code> contributes 字段，提供语言注册、TextMate→Monarch 语法高亮、代码片段、主题、快捷键与命令清单；不会执行扩展包内的任意 Node.js 代码（无扩展宿主）。内置语言已覆盖 70+ Monaco 语言，工具链探测涵盖 40+ 常见编译器与运行时。
      </div>`;
    }

    // ---- Built-in modules ----
    if (mods.length) {
      html += `<div class="section-head" style="cursor:default;margin-top:8px"><span class="sh-title" style="padding-left:4px">内置功能模块</span><span class="sh-meta">${mods.length}</span></div>
        <div class="ext-list" style="padding-top:4px;display:flex;flex-direction:column;gap:0">
        ${mods.map((m) => {
          const on = moduleEnabled(m);
          return `<div class="ext-card" data-ext-id="${m.id}">
            <div class="ext-icon ${m.tone || ''}">${icon(m.icon, 18)}</div>
            <div class="ext-main">
              <div class="ext-name">${escapeHtml(m.name)}${on ? '' : ' <span class="pill" style="font-size:9px;height:16px;padding:0 5px">已停用</span>'}</div>
              <div class="ext-desc">${escapeHtml(m.desc)}</div>
              <div class="ext-meta"><span>v${m.version}</span><span>·</span><span>${escapeHtml(m.category)}</span><span>·</span><span>NovaCode</span></div>
            </div>
            <div class="ext-control">
              ${m.modKey
                ? `<button class="ext-switch ${on ? 'on' : ''}" data-ext-toggle="${m.modKey}" title="${on ? '点击停用' : '点击启用'}" role="switch" aria-checked="${on}"></button>`
                : `<span class="pill" style="font-size:9.5px;height:18px;color:var(--green);border-color:rgba(var(--green-rgb),.3);background:rgba(var(--green-rgb),.08)">已启用</span>`}
            </div>
          </div>`;
        }).join('')}
        </div>`;
    }

    // ---- Themes ----
    if (themes.length) {
      html += `<div class="section-head" style="cursor:default;margin-top:6px"><span class="sh-title" style="padding-left:4px">界面主题</span><span class="sh-meta">${themes.length}</span></div>
        <div class="theme-list" style="padding-top:6px">
          ${themes.map((tm) => `<button class="theme-card ${tm.id === currentTheme ? 'active' : ''}" data-theme-id="${tm.id}" title="点击切换主题：${escapeHtml(tm.name)}">
            <span class="theme-swatch">${tm.swatch.map((c) => `<span style="background:${c}"></span>`).join('')}</span>
            <span class="theme-main">
              <span class="theme-name">${escapeHtml(tm.name)}${tm.id === currentTheme ? ' · 当前' : ''}${tm.custom ? ' <span class="pill" style="font-size:9px;height:15px;padding:0 4px">自定义</span>' : ''}</span>
              <span class="theme-desc">${escapeHtml(tm.description)}</span>
            </span>
            ${tm.id === currentTheme ? `<span style="color:var(--accent);display:inline-flex">${icon('Check', 15)}</span>` : ''}
          </button>`).join('')}
        </div>`;
    }

    listEl.innerHTML = html;
    applyI18nDom(listEl);
  }

  const debouncedRender = debounce(() => render(), 90);

  async function loadInstalled() {
    try {
      const res = await api.extensions.list();
      installed = Array.isArray(res) ? res : (res.extensions || []);
      installedDir = Array.isArray(res) ? '' : (res.dir || '');
    } catch (err) {
      installed = [];
      console.warn('[extensions] list failed:', err);
    }
  }

  async function loadToolchains(force = false) {
    if (toolchainsLoading) return;
    toolchainsLoading = true;
    if (!toolchains.length) render();
    try {
      const list = await api.extensions.toolchains(force);
      toolchains = Array.isArray(list) ? list : [];
      toolchainsLoaded = true;
    } catch (err) {
      toolchains = [];
      console.warn('[extensions] toolchains scan failed:', err);
    } finally {
      toolchainsLoading = false;
      render();
    }
  }

  async function refreshAll(forceToolchains = false) {
    await loadInstalled();
    render();
    await loadToolchains(forceToolchains);
  }

  async function installVsix() {
    if (installing) return;
    installing = true;
    try {
      const res = await api.extensions.installVsix();
      if (!res || res.canceled) return;
      installed = res.extensions || [];
      const ex = res.extension || {};
      try { await ctx.applyInstalledExtensions(); } catch (err) { console.error('[extensions] apply failed:', err); }
      render();
      ctx.overlays.toast(`已安装扩展：${ex.displayName || ex.name || ex.id || 'VSIX 扩展'} v${ex.version || ''}`, 'success', { timeout: 2600 });
    } catch (err) {
      ctx.overlays.toast(`安装 VSIX 失败：${err?.message || err}`, 'error', { timeout: 4200 });
    } finally {
      installing = false;
    }
  }

  function toggleModule(key, btn) {
    const next = ctx.state.modules[key] === false;
    ctx.state.modules[key] = next;
    try { localStorage.setItem('nova.modules', JSON.stringify(ctx.state.modules)); } catch (_) { /* noop */ }
    if (btn) btn.classList.toggle('on', next);
    ctx.bus.emit('modules:changed');
    render();
    const names = { ai: 'Nova AI 编程助手', snippets: '智能代码片段', plang: 'P-Lang 语言支持', smartPair: '智能配对' };
    ctx.overlays.toast(`${names[key] || key} 已${next ? '启用' : '停用'}`, 'info', { timeout: 1700, record: false });
  }

  queryInput.addEventListener('input', () => { query = queryInput.value; debouncedRender(); });
  queryInput.addEventListener('keydown', (e) => { if (e.key === 'Escape') { queryInput.value = ''; query = ''; render(); } });

  rootEl.querySelector('.view-actions [data-ext-act="refresh"]').addEventListener('click', () => {
    query = ''; queryInput.value = '';
    refreshAll(true);
    queryInput.focus();
  });

  listEl.addEventListener('click', async (e) => {
    const actEl = e.target.closest('[data-ext-act]');
    if (actEl) {
      const act = actEl.dataset.extAct;
      if (act === 'install-vsix') installVsix();
      else if (act === 'open-ext-dir') api.extensions.openDir().catch((err) => ctx.overlays.toast(err?.message || String(err), 'error'));
      else if (act === 'rescan') loadToolchains(true);
      return;
    }
    const sw = e.target.closest('[data-ext-toggle]');
    if (sw) { toggleModule(sw.dataset.extToggle, sw); return; }
    const vsw = e.target.closest('[data-vsix-toggle]');
    if (vsw) {
      const id = vsw.dataset.vsixToggle;
      const ex = installed.find((x) => x.id === id);
      if (!ex) return;
      const next = ex.enabled === false;
      try {
        await api.extensions.setEnabled(id, next);
        await loadInstalled();
        await ctx.applyInstalledExtensions();
        render();
        ctx.overlays.toast(`扩展 ${ex.displayName || ex.id} 已${next ? '启用' : '停用'}`, 'info', { timeout: 1800, record: false });
      } catch (err) { ctx.overlays.toast(`切换扩展失败：${err?.message || err}`, 'error'); }
      return;
    }
    const vrm = e.target.closest('[data-vsix-remove]');
    if (vrm) {
      const id = vrm.dataset.vsixRemove;
      const ex = installed.find((x) => x.id === id);
      const ok = await ctx.overlays.choice({
        title: '移除 VSIX 扩展',
        message: `确定移除扩展「${ex?.displayName || id}」吗？`,
        detail: '移除后会重新应用主题、快捷键与代码片段；已注册到编辑器的语言高亮将在重启 NovaCode 后完全释放。',
        icon: 'Trash2',
        tone: 'warning',
        buttons: [{ id: 'ok', label: '移除', kind: 'danger' }, { id: 'cancel', label: '取消', kind: 'secondary' }],
        cancelId: 'cancel'
      });
      if (ok !== 'ok') return;
      try {
        await api.extensions.remove(id);
        await loadInstalled();
        await ctx.applyInstalledExtensions();
        render();
        ctx.overlays.toast('已移除扩展', 'info', { timeout: 1800, record: false });
      } catch (err) { ctx.overlays.toast(`移除扩展失败：${err?.message || err}`, 'error'); }
      return;
    }
    const themeCard = e.target.closest('[data-theme-id]');
    if (themeCard) {
      const id = themeCard.dataset.themeId;
      if (id === ctx.state.settings.theme) return;
      const info = THEMES.find((tm) => tm.id === id);
      if (!info) return;
      await ctx.updateSettings({ theme: id, accent: info.defaultAccent });
      render();
      ctx.overlays.toast(`已切换到主题 ${info.name}`, 'success', { timeout: 1700, record: false });
    }
  });

  ctx.bus.on('settings:changed', () => render());
  ctx.bus.on('modules:changed', () => render());
  ctx.bus.on('locale:changed', () => { applyI18nDom(rootEl); render(); });
  ctx.bus.on('themes:changed', () => { if (rootEl.classList.contains('active')) render(); });

  render();
  return {
    rootEl,
    render,
    refresh: refreshAll,
    installVsix,
    focus: () => { queryInput.focus(); queryInput.select(); },
    onShow: () => {
      if (!toolchainsLoaded && !toolchainsLoading) loadToolchains(false);
      loadInstalled().then(() => render());
    },
    getInstalled: () => installed
  };
}