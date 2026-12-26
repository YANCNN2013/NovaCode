import { api, errorText } from '../bridge';
import { store } from '../store';
import type { Session, TabId } from '../types';
import type { UiContext } from './context';
import { badge, button, h, iconButton, iconEl, relativeTime, shortPath } from './dom';
import { mountTerminalTab, terminalManager } from './terminal';
import { mountChangesTab } from './changes';
import { mountFilesTab } from './explorer';
import { mountBriefTab } from './brief';

const AGENT_COLORS: Record<string, string> = {
  shell: '#9aa69b',
  claude: '#d97757',
  codex: '#e7e5dc',
  opencode: '#7aa2f7',
  gemini: '#8ab4f8',
  aider: '#7ee787',
  goose: '#c8a2ff',
  crush: '#ff8fb1',
  amp: '#f0c674',
  cursor: '#b7bcc4',
  qwen: '#8fd3ff',
};

const TABS: { id: TabId; label: string; icon: 'terminal' | 'diff' | 'files' | 'brief' }[] = [
  { id: 'terminal', label: 'Terminal', icon: 'terminal' },
  { id: 'changes', label: 'Changes', icon: 'diff' },
  { id: 'files', label: 'Files', icon: 'files' },
  { id: 'brief', label: 'Brief', icon: 'brief' },
];

export function renderSessionView(container: HTMLElement, sessionArg: Session, ctx: UiContext): () => void {
  container.innerHTML = '';
  const session = store.session(sessionArg.id) ?? sessionArg;
  const activeTab: TabId = store.route.tab ?? 'terminal';
  const cleanups: (() => void)[] = [];

  const stat = store.stats[session.id];
  const changeCount = stat?.changes ?? 0;
  const ahead = stat?.ahead ?? 0;

  const statusLabel =
    session.status === 'running'
      ? 'RUNNING'
      : session.status === 'review'
        ? 'NEEDS REVIEW'
        : session.status === 'merged'
          ? 'MERGED'
          : 'IDLE';
  const statusCls = session.status === 'running' ? 'accent' : session.status === 'review' ? 'amber' : session.status === 'merged' ? 'green' : 'outline';

  const repoName = session.repoPath.split(/[\\/]/).filter(Boolean).pop() || 'repo';

  const pathEl = h(
    'span',
    {
      class: 'worktree-path',
      title: `在资源管理器中打开 ${session.worktreePath}`,
      onClick: () => void api.openExplorer(session.worktreePath).catch((e) => store.toast('error', '无法打开目录', errorText(e))),
    },
    shortPath(session.worktreePath, 56),
  );

  const header = h(
    'header',
    { class: 'session-header' },
    h(
      'div',
      { class: 'session-head-main' },
      h(
        'div',
        { class: 'session-title-row' },
        h('h1', { class: 'session-title' }, session.title),
        badge(statusLabel, statusCls),
      ),
      h(
        'div',
        { class: 'session-meta-row' },
        h('span', { class: 'branch-pill' }, iconEl('branch', 11), session.branch),
        session.raceId
          ? h(
              'button',
              { class: 'race-back-chip', type: 'button', title: '返回同题多跑对比台', onClick: () => ctx.openRace(session.raceId ?? undefined) },
              iconEl('spark', 11),
              '返回同题对比',
            )
          : null,
        h('span', { class: 'meta-sep' }, '←'),
        h('span', null, session.baseBranch),
        h('span', { class: 'meta-sep' }, '·'),
        h('span', null, repoName),
        h('span', { class: 'meta-sep' }, '·'),
        pathEl,
      ),
    ),
    h(
      'div',
      { class: 'session-head-actions' },
      h(
        'span',
        { class: 'agent-chip', style: 'margin-right: 6px' },
        h('span', { class: 'agent-glyph', style: `background:${AGENT_COLORS[session.agentId] ?? '#f2b544'}` }),
        session.agentName,
      ),
      iconButton('folder-open', '在资源管理器中打开 worktree', () => void api.openExplorer(session.worktreePath).catch((e) => store.toast('error', '打开失败', errorText(e))), {
        variant: 'ghost',
      }),
      button(session.status === 'merged' ? '已合并' : '审阅并合并', {
        icon: 'merge',
        variant: session.status === 'merged' ? 'ghost' : 'outline',
        size: 'md',
        disabled: session.status === 'merged',
        title: `将 ${session.branch} 合并回 ${session.baseBranch}`,
        onClick: () => ctx.openMerge(session),
      }),
    ),
  );

  const tabbar = h('div', { class: 'tabbar' });
  const tabList = h('div', { class: 'tab-list' });
  for (const tab of TABS) {
    const count = tab.id === 'changes' && changeCount > 0 ? h('span', { class: 'tab-count' }, String(changeCount)) : null;
    tabList.appendChild(
      h(
        'button',
        {
          class: `tab ${activeTab === tab.id ? 'is-active' : ''}`,
          type: 'button',
          title: tabHint(tab.id),
          onClick: () => ctx.openTab(tab.id),
        },
        iconEl(tab.icon, 14),
        h('span', null, tab.label),
        count,
      ),
    );
  }
  const tabMeta = h(
    'div',
    { class: 'tabbar-meta' },
    ahead > 0 ? h('span', { class: 'delta' }, `↑ ${ahead} ahead`) : null,
    changeCount > 0 ? h('span', null, `${changeCount} changed`) : null,
    h('span', null, relativeTime(session.updatedAt)),
    iconButton('refresh', '刷新会话状态', () => ctx.refreshCurrentSession(), { variant: 'quiet', size: 'sm' }),
  );
  tabbar.append(tabList, tabMeta);

  const content = h('div', { class: 'tab-content', 'data-tab': activeTab });

  if (activeTab === 'terminal') {
    const handle = mountTerminalTab(content, session);
    cleanups.push(() => terminalManager.detach(session.id));
    // focus terminal when view opens (unless preview needs text visible; still fine)
    window.setTimeout(() => handle.refresh(), 30);
  } else if (activeTab === 'changes') {
    mountChangesTab(content, session, ctx);
  } else if (activeTab === 'files') {
    cleanups.push(mountFilesTab(content, session, ctx));
  } else if (activeTab === 'brief') {
    cleanups.push(mountBriefTab(content, session, ctx));
  }

  container.append(header, tabbar, content);
  return () => {
    for (const fn of cleanups) {
      try {
        fn();
      } catch {
        /* ignore */
      }
    }
  };
}

function tabHint(tab: TabId): string {
  switch (tab) {
    case 'terminal':
      return '智能体终端 (Alt+1)';
    case 'changes':
      return '变更、Diff、暂存与提交 (Alt+2)';
    case 'files':
      return '浏览与编辑 worktree 文件 (Alt+3)';
    case 'brief':
      return '任务说明与智能体交接 (Alt+4)';
  }
}