import { icon } from '../core/icons.js';
import { escapeHtml, timeAgo } from '../core/utils.js';
import { logoSvg } from '../ui/logo.js';
import { applyI18nDom } from '../core/i18n.js';

export function createWelcome(ctx) {
  function render(host) {
    if (!host) return;
    const recent = ctx.state.recent || [];
    const ws = ctx.state.workspace;
    host.innerHTML = `
      <div class="welcome">
        <div class="welcome-hero">
          <div class="welcome-logo">${logoSvg(56)}</div>
          <div class="welcome-copy">
            <div class="welcome-eyebrow"><span class="pulse-dot"></span> <span data-i18n="welcome.eyebrow">Nova ADE · 智能体开发环境</span>${ws ? ` · ${escapeHtml(ws.name)}` : ''}</div>
            <h1 class="welcome-title"><span data-i18n="welcome.titleLead">把目标交给 ADE，</span><span data-i18n="welcome.titleAccent">规划、编码、验证、回滚</span></h1>
            <p class="welcome-sub" data-i18n="welcome.subtitle">Agentic Development Environment：你描述任务目标，Nova ADE 自主规划步骤、调用工具读写工作区文件、运行命令与测试，并展示完整时间线、变更 Diff 与检查点回滚。底层支持本地轻量 LLM 与在线 API，IDE 编辑、终端、Git、调试与 VS Code VSIX 扩展作为检查与兜底界面完整保留。</p>
            <div class="welcome-actions">
              <button class="btn btn-primary ade-welcome-cta" data-welcome="new-task">${icon('Bot', 15)} <span data-i18n="welcome.newTask">新建 ADE 任务</span></button>
              <button class="btn btn-secondary" data-welcome="open-folder">${icon('FolderOpen', 15)} <span data-i18n="welcome.openFolder">打开文件夹</span></button>
              <button class="btn btn-secondary" data-welcome="open-demo">${icon('Rocket', 15)} <span data-i18n="welcome.openDemo">打开示例项目</span></button>
              <button class="btn btn-ghost" data-welcome="new-file">${icon('FilePlus2', 15)} <span data-i18n="welcome.newFile">新建文件</span></button>
            </div>
          </div>
        </div>

        <div class="welcome-grid">
          <div class="welcome-card">
            <div class="welcome-card-head"><span data-i18n="welcome.recent">最近打开</span><span class="faint" style="font-weight:500;letter-spacing:0;text-transform:none">${recent.length ? `${recent.length} 个项目` : ''}</span></div>
            <div class="welcome-recent">
              ${recent.length ? recent.slice(0, 6).map((r) => `
                <div class="recent-item" data-recent="${escapeHtml(r.path)}" role="button" tabindex="0">
                  <span class="ri-icon">${icon('FolderOpen', 16)}</span>
                  <span class="ri-body">
                    <span class="ri-name">${escapeHtml(r.name || r.path)}</span>
                    <span class="ri-path">${escapeHtml(r.path)}</span>
                  </span>
                  <span class="ri-time">${r.openedAt ? escapeHtml(timeAgo(r.openedAt)) : ''}</span>
                  <button class="icon-btn xs ri-remove" data-recent-remove="${escapeHtml(r.path)}" data-i18n-title="welcome.recentRemove" title="从最近列表中移除">${icon('X', 12)}</button>
                </div>`).join('') : `<div class="empty-state" style="padding:24px 12px">${icon('Clock', 26, 'empty-icon')}<span data-i18n="welcome.recentEmpty">还没有最近项目，打开一个文件夹或先体验内置示例项目</span></div>`}
            </div>
          </div>

          <div class="welcome-card">
            <div class="welcome-card-head"><span data-i18n="welcome.startTitle">快速开始</span><span class="faint" style="font-weight:500;letter-spacing:0;text-transform:none" data-i18n="welcome.quickStartHint">点击即可体验</span></div>
            <div class="welcome-features">
              <button class="feature-tile ade-feature-primary" data-welcome-feature="ai">
                <span class="ft-icon">${icon('Bot', 15)}</span>
                <span><span class="ft-title" data-i18n="welcome.feat.ai.t">Nova ADE 任务控制台</span><span class="ft-desc" data-i18n="welcome.feat.ai.d">自主规划、修改文件、运行验证、Diff 与一键回滚</span></span>
              </button>
              <button class="feature-tile" data-welcome-feature="palette">
                <span class="ft-icon">${icon('Command', 15)}</span>
                <span><span class="ft-title" data-i18n="welcome.feat.palette.t">命令面板</span><span class="ft-desc" data-i18n="welcome.feat.palette.d">Ctrl+Shift+P 统一调度全部功能</span></span>
              </button>
              <button class="feature-tile" data-welcome-feature="debug">
                <span class="ft-icon">${icon('Bug', 15)}</span>
                <span><span class="ft-title" data-i18n="welcome.feat.debug.t">运行与调试</span><span class="ft-desc" data-i18n="welcome.feat.debug.d">断点、调用栈、变量监视与单步执行</span></span>
              </button>
              <button class="feature-tile" data-welcome-feature="git">
                <span class="ft-icon">${icon('GitBranch', 15)}</span>
                <span><span class="ft-title" data-i18n="welcome.feat.git.t">Git 工作流</span><span class="ft-desc" data-i18n="welcome.feat.git.d">差异对比、暂存、提交历史与分支管理</span></span>
              </button>
            </div>
          </div>
        </div>

        <div class="welcome-shortcuts">
          <div class="shortcut-card"><span class="kbd">Ctrl</span><span class="kbd">Shift</span><span class="kbd">A</span><span data-i18n="welcome.sc.ade">打开 ADE 控制台</span></div>
          <div class="shortcut-card"><span class="kbd">Ctrl</span><span class="kbd">Shift</span><span class="kbd">T</span><span data-i18n="welcome.sc.tasks">切换 ADE 任务</span></div>
          <div class="shortcut-card"><span class="kbd">Ctrl</span><span class="kbd">P</span><span data-i18n="welcome.sc.open">快速打开文件</span></div>
          <div class="shortcut-card"><span class="kbd">Ctrl</span><span class="kbd">\`</span><span data-i18n="welcome.sc.term">切换集成终端</span></div>
        </div>

        <div class="welcome-foot">
          ${icon('Bot', 14)}
          <span data-i18n="welcome.foot">提示：在右侧 Nova ADE 控制台输入任务目标，智能体会先规划再动手修改；每次文件修改自动保存快照，可点击文件查看 Diff 并一键回滚。</span>
        </div>
      </div>`;

    host.querySelectorAll('[data-welcome]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const action = btn.dataset.welcome;
        if (action === 'open-folder') ctx.workspace.openFolderDialog();
        else if (action === 'open-demo') ctx.workspace.openDemo();
        else if (action === 'new-file') ctx.editor.openUntitled();
        else if (action === 'new-task') { ctx.ai?.toggle?.(true); ctx.ai?.newTask?.(); ctx.ai?.focusInput?.(); }
        else if (action === 'remote') ctx.sidebar.show('remote');
      });
    });
    host.querySelectorAll('[data-welcome-feature]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const f = btn.dataset.welcomeFeature;
        if (f === 'palette') ctx.palette.openCommands();
        else if (f === 'debug') { ctx.sidebar.show('run'); }
        else if (f === 'git') { ctx.sidebar.show('scm'); }
        else if (f === 'ai') { ctx.ai.toggle(true); ctx.ai.newTask?.(); ctx.ai.focusInput?.(); }
      });
    });
    host.querySelectorAll('[data-recent]').forEach((row) => {
      row.addEventListener('click', (e) => {
        if (e.target.closest('[data-recent-remove]')) return;
        ctx.workspace.openFolderFromRecent(row.dataset.recent);
      });
      row.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); ctx.workspace.openFolderFromRecent(row.dataset.recent); }
      });
    });
    host.querySelectorAll('[data-recent-remove]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        ctx.workspace.removeRecent(btn.dataset.recentRemove);
      });
    });
    applyI18nDom(host);
  }

  function refreshVisible() {
    document.querySelectorAll('.welcome-host').forEach((host) => {
      if (!host.classList.contains('hidden') && host.offsetParent !== null) render(host);
    });
  }

  ctx.bus.on('recent:changed', refreshVisible);
  ctx.bus.on('locale:changed', () => refreshVisible());

  return { render, refreshVisible };
}