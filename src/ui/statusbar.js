import { icon, languageName, allLanguageIds } from '../core/icons.js';
import { escapeHtml, basename } from '../core/utils.js';
import { logoSvg } from './logo.js';
import { t, applyI18nDom, getLocale } from '../core/i18n.js';

export function createStatusbar(ctx) {
  const el = document.getElementById('statusbar');
  el.innerHTML = `
    <div class="status-left">
      <button class="status-item" data-status-action="about" data-i18n-title="menu.about" title="关于 Nova ADE">
        <span class="status-brand">${logoSvg(13)} Nova ADE</span>
      </button>
      <button class="status-item" data-status-action="branch" title="切换 Git 分支"><span data-role="branch"></span></button>
      <button class="status-item problems-zero" data-status-action="problems" title="查看问题面板（F8 / Shift+F8 跳转）"><span data-role="problems"></span></button>
      <button class="status-item hidden" data-status-action="run" data-role="run-item" title="查看运行和调试"><span data-role="run"></span></button>
    </div>
    <div class="status-right">
      <button class="status-item hidden" data-status-action="cursor" data-role="cursor-item" title="当前光标位置"><span data-role="cursor"></span></button>
      <button class="status-item" data-status-action="settings" data-i18n-title="activity.settings" title="打开设置"><span data-role="indent"></span></button>
      <button class="status-item" data-status-action="eol" title="点击切换行尾序列（LF / CRLF）"><span data-role="eol"></span></button>
      <button class="status-item" data-status-action="language" title="点击切换当前文件的语言模式"><span data-role="language"></span></button>
      <button class="status-item ai-status" data-status-action="ai" title="切换 Nova ADE 智能体控制台"><span data-role="ai"></span></button>
      <button class="status-item" data-status-action="notifications" data-i18n-title="status.notifications" title="通知中心"><span data-role="notif"></span></button>
    </div>`;

  const $ = (role) => el.querySelector(`[data-role="${role}"]`);
  const cursorItem = $('cursor-item');
  const runItem = $('run-item');

  function updateCursor() {
    const info = ctx.editor.getCursorInfo();
    if (!info || info.kind !== 'file') {
      cursorItem.classList.add('hidden');
      $('language').textContent = info && info.label ? info.label : '无活动编辑器';
      $('eol').textContent = info && info.eol ? info.eol : '—';
      $('indent').textContent = `空格: ${ctx.state.settings.tabSize ?? 2}`;
      return;
    }
    cursorItem.classList.remove('hidden');
    $('cursor').textContent = `行 ${info.line}，列 ${info.column}${info.selected ? `（已选 ${info.selected}）` : ''}`;
    $('indent').textContent = `${info.insertSpaces ? '空格' : 'Tab'}: ${info.tabSize}`;
    $('eol').textContent = info.eol;
    $('language').textContent = info.langName || languageName(info.langId) || '纯文本';
  }

  function updateProblems() {
    const { errors, warnings } = ctx.editor.getProblemCounts();
    const p = $('problems');
    p.innerHTML = `${icon('CircleX', 13)} <span>${errors}</span>&nbsp;&nbsp;${icon('TriangleAlert', 13)} <span>${warnings}</span>`;
    const item = el.querySelector('[data-status-action="problems"]');
    item.classList.toggle('problems-zero', errors === 0 && warnings === 0);
    item.title = `${errors} 个错误，${warnings} 个警告 · 点击打开问题面板`;
  }

  function updateBranch() {
    const st = ctx.scm?.getStatus?.();
    const host = $('branch');
    if (!ctx.state.workspace) {
      host.innerHTML = `${icon('GitBranch', 13)} <span>${escapeHtml(t('status.noFolder'))}</span>`;
      return;
    }
    if (!st) {
      host.innerHTML = `${icon('GitBranch', 13)} <span>Git…</span>`;
      return;
    }
    if (!st.isRepo) {
      host.innerHTML = `${icon('GitBranch', 13)} <span>${escapeHtml(t('status.gitUninit'))}</span>`;
      return;
    }
    const parts = [];
    if (st.ahead) parts.push(`↑${st.ahead}`);
    if (st.behind) parts.push(`↓${st.behind}`);
    host.innerHTML = `${icon('GitBranch', 13)} <span>${escapeHtml(st.branch || 'HEAD')}</span>${parts.length ? ` <span style="color:var(--text-faint);font-family:var(--font-mono);font-size:10.5px">${parts.join(' ')}</span>` : ''}`;
    const total = (st.staged?.length || 0) + (st.changed?.length || 0);
    host.parentElement.title = `${st.branch || 'HEAD'}${total ? ` · ${total} 个更改待提交` : ' · 工作区干净'} · 点击切换分支`;
  }

  function updateRun() {
    const rs = ctx.runView?.getRunState?.();
    if (!rs || !rs.running) { runItem.classList.add('hidden'); return; }
    runItem.classList.remove('hidden');
    if (rs.debugActive) {
      const name = basename(rs.debugFile || '');
      $('run').innerHTML = `<span class="dot" style="background:${rs.debugPaused ? 'var(--yellow)' : 'var(--green)'};box-shadow:none"></span>${rs.debugPaused ? `调试暂停：${escapeHtml(name)}` : `调试中：${escapeHtml(name)}`}`;
    } else {
      $('run').innerHTML = `<span class="dot"></span>运行中（${rs.runningCount}）`;
    }
  }

  function updateAi() {
    const host = $('ai');
    const item = el.querySelector('[data-status-action="ai"]');
    if (ctx.state.modules.ai === false) {
      host.innerHTML = `${icon('Bot', 13)} <span>ADE 已停用</span>`;
      item.style.opacity = '.6';
      item.title = 'Nova ADE 模块已停用，可在“扩展”中重新启用';
      return;
    }
    item.style.opacity = '';
    const info = ctx.ade?.getProviderInfo?.() || { local: true, configured: false, label: '本地', model: '' };
    const running = (ctx.ade?.getSessions?.() || []).filter((s) => s.status === 'running' || s.status === 'queued').length;
    const open = Boolean(ctx.ai?.isOpen?.());
    const label = info.configured ? `${info.local ? '本地' : info.label} · ${info.model}` : '未配置模型';
    host.innerHTML = `${icon('Bot', 13)} <span>ADE · ${escapeHtml(label)}${running ? ` · 执行中 ${running}` : ''}${open ? ' · 已打开' : ''}</span>`;
    item.title = `${info.configured ? (info.local ? '本地轻量 LLM：' + info.model : `在线模型：${info.label} · ${info.model}`) : '尚未配置 LLM：点击打开 ADE 控制台并在设置中配置本地或在线模型'} · 点击${open ? '关闭' : '打开'} ADE 控制台`;
  }

  function updateNotifications() {
    const list = ctx.state.notifications || [];
    const host = $('notif');
    host.innerHTML = `${icon('Bell', 13)}${list.length ? ` <span>${list.length}</span><span class="notif-dot" style="display:inline-block;margin-left:2px"></span>` : ''}`;
    host.parentElement.title = list.length ? `通知中心（${list.length} 条）` : '通知中心';
  }

  el.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-status-action]');
    if (!btn) return;
    const act = btn.dataset.statusAction;
    if (act === 'about') ctx.commands.execute('help.about');
    else if (act === 'branch') {
      if (!ctx.state.workspace) { ctx.workspace.openFolderDialog(); return; }
      const st = ctx.scm.getStatus();
      if (st && st.isRepo) ctx.scm.pickBranch();
      else if (st && !st.isRepo) ctx.scm.initRepo();
      else ctx.scm.refresh(true);
    } else if (act === 'problems') ctx.panel.show('problems');
    else if (act === 'run') {
      if (ctx.runView?.isDebugActive?.()) ctx.sidebar.show('run');
      else ctx.sidebar.show('run');
    } else if (act === 'cursor') {
      const ed = ctx.editor.getActiveEditor();
      if (ed) { ed.focus(); ed.trigger('statusbar', 'editor.action.gotoLine', null); }
    } else if (act === 'settings') ctx.editor.openSettings();
    else if (act === 'eol') ctx.editor.toggleEol();
    else if (act === 'language') pickLanguage();
    else if (act === 'ai') {
      if (ctx.state.modules.ai === false) { ctx.overlays.toast('Nova ADE 模块已停用，可在“扩展”中重新启用', 'info', { timeout: 2200 }); return; }
      ctx.ai?.toggle?.();
    } else if (act === 'notifications') ctx.overlays.toggleNotificationCenter();
  });

  async function pickLanguage() {
    const entry = ctx.editor.getActiveFileEntry();
    if (!entry) { ctx.overlays.toast('请先打开一个文件', 'info', { timeout: 1600, record: false }); return; }
    const items = allLanguageIds().map((id) => ({
      label: languageName(id),
      description: id === entry.language ? '当前语言模式' : id,
      current: id === entry.language,
      icon: 'Code2',
      value: id
    }));
    items.sort((a, b) => (b.current ? 1 : 0) - (a.current ? 1 : 0) || a.label.localeCompare(b.label, 'zh'));
    const id = await ctx.palette.quickPick({ title: '选择语言模式', placeholder: '搜索语言…', items });
    if (id) {
      ctx.editor.setLanguage(id);
      ctx.overlays.toast(`语言模式已切换为 ${languageName(id)}`, 'info', { timeout: 1500, record: false });
    }
  }

  ctx.bus.on('editor:cursor', updateCursor);
  ctx.bus.on('editor:active', updateCursor);
  ctx.bus.on('workspace:changed', () => { updateCursor(); updateBranch(); updateRun(); updateAi(); });
  ctx.bus.on('settings:changed', () => { updateCursor(); updateAi(); });
  ctx.bus.on('modules:changed', updateAi);
  ctx.bus.on('scm:status', updateBranch);
  ctx.bus.on('run:state', updateRun);
  ctx.bus.on('ai:state', updateAi);
  ctx.bus.on('ade:sessions', updateAi);
  ctx.bus.on('notifications:update', updateNotifications);
  ctx.bus.on('notification:center', updateNotifications);

  updateCursor();
  updateProblems();
  updateBranch();
  updateRun();
  updateAi();
  updateNotifications();

  function refreshLocale() {
    applyI18nDom(el);
    updateCursor();
    updateProblems();
    updateBranch();
    updateRun();
    updateAi();
    updateNotifications();
  }

  return { el, updateCursor, updateProblems, updateBranch, updateRun, updateAi, updateNotifications, refreshLocale };
}