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
            <div class="welcome-eyebrow"><span class="pulse-dot"></span> <span data-i18n="welcome.eyebrow">NovaCode Studio · 桌面 IDE</span>${ws ? ` · ${escapeHtml(ws.name)}` : ''}</div>
            <h1 class="welcome-title"><span data-i18n="welcome.titleLead">专注代码，</span><span data-i18n="welcome.titleAccent">其余交给 NovaCode</span></h1>
            <p class="welcome-sub" data-i18n="welcome.subtitle">集成 Monaco 智能编辑、多语言运行与 Node 断点调试、真实 Git 工作流、xterm 终端、全局搜索和 Nova AI 助手的一体化桌面开发环境。</p>
            <div class="welcome-actions">
              <button class="btn btn-primary" data-welcome="open-folder">${icon('FolderOpen', 15)} <span data-i18n="welcome.openFolder">打开文件夹</span></button>
              <button class="btn btn-secondary" data-welcome="open-demo">${icon('Rocket', 15)} <span data-i18n="welcome.openDemo">打开示例项目</span></button>
              <button class="btn btn-ghost" data-welcome="new-file">${icon('FilePlus2', 15)} <span data-i18n="welcome.newFile">新建文件</span></button>
              <button class="btn btn-ghost" data-welcome="remote">${icon('Server', 15)} <span data-i18n="welcome.remoteBtn">连接远程主机</span></button>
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
              <button class="feature-tile" data-welcome-feature="ai">
                <span class="ft-icon">${icon('Sparkles', 15)}</span>
                <span><span class="ft-title" data-i18n="welcome.feat.ai.t">Nova AI 助手</span><span class="ft-desc" data-i18n="welcome.feat.ai.d">离线代码解读、审查、测试生成，可接在线模型</span></span>
              </button>
            </div>
          </div>
        </div>

        <div class="welcome-shortcuts">
          <div class="shortcut-card"><span class="kbd">Ctrl</span><span class="kbd">P</span><span data-i18n="welcome.sc.open">快速打开文件</span></div>
          <div class="shortcut-card"><span class="kbd">Ctrl</span><span class="kbd">\`</span><span data-i18n="welcome.sc.term">切换集成终端</span></div>
          <div class="shortcut-card"><span class="kbd">Ctrl</span><span class="kbd">\\</span><span data-i18n="welcome.sc.split">拆分编辑器</span></div>
          <div class="shortcut-card"><span class="kbd">F5</span><span data-i18n="welcome.sc.debug">调试 / 继续</span></div>
        </div>

        <div class="welcome-foot">
          ${icon('Sparkles', 14)}
          <span data-i18n="welcome.foot">提示：把文件夹直接拖进窗口即可打开；在编辑器行号左侧点击可设置断点，按 F1 查看全部命令。</span>
        </div>
      </div>`;

    host.querySelectorAll('[data-welcome]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const action = btn.dataset.welcome;
        if (action === 'open-folder') ctx.workspace.openFolderDialog();
        else if (action === 'open-demo') ctx.workspace.openDemo();
        else if (action === 'new-file') ctx.editor.openUntitled();
        else if (action === 'remote') ctx.sidebar.show('remote');
      });
    });
    host.querySelectorAll('[data-welcome-feature]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const f = btn.dataset.welcomeFeature;
        if (f === 'palette') ctx.palette.openCommands();
        else if (f === 'debug') { ctx.sidebar.show('run'); }
        else if (f === 'git') { ctx.sidebar.show('scm'); }
        else if (f === 'ai') ctx.ai.toggle(true);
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