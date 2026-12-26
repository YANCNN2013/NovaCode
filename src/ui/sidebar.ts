import { store } from '../store';
import type { Session } from '../types';
import type { UiContext } from './context';
import { h, iconEl } from './dom';
import type { IconName } from './icons';

function statusClass(s: Session): string {
  if (s.status === 'running') return 'running';
  if (s.status === 'review') return 'review';
  if (s.status === 'merged') return 'merged';
  return 'idle';
}

export function renderSidebar(container: HTMLElement, ctx: UiContext): void {
  container.innerHTML = '';
  const route = store.route;
  const activeCount = store.state.sessions.filter((s) => !s.archived && s.status !== 'merged').length;
  const activeRaceCount = store.activeRaces().length;

  const newBtn = h(
    'button',
    { class: 'new-session-btn', type: 'button', title: '新建隔离会话 (Ctrl+N)', onClick: () => ctx.newSession() },
    iconEl('plus', 16),
    h('span', null, '新建会话'),
    h('span', { class: 'kbd' }, 'Ctrl N'),
  );
  const top = h('div', { class: 'sidebar-top' }, newBtn);

  const nav = h(
    'nav',
    { class: 'side-nav' },
    sideLink('panel', 'Mission Control', route.view === 'home', () => ctx.openHome(), String(activeCount)),
    sideLink('spark', '同题多跑', route.view === 'race', () => ctx.openRace(), activeRaceCount ? String(activeRaceCount) : undefined),
    sideLink('settings', '设置', route.view === 'settings', () => ctx.openSettings()),
  );

  const scroll = h('div', { class: 'sidebar-scroll' });
  const head = h(
    'div',
    { class: 'side-section-head' },
    h('span', { class: 'overline' }, 'WORKSPACES / 会话'),
    h(
      'button',
      {
        class: 'btn btn-quiet btn-sm btn-icon-only',
        type: 'button',
        title: '添加 Git 仓库',
        onClick: () => void ctx.addRepo(false),
      },
      iconEl('plus', 13),
    ),
  );
  scroll.appendChild(head);

  const sessionsFor = (repoId: string) => store.state.sessions.filter((s) => s.repoId === repoId && s.status !== 'archived');
  const knownRepos = new Set(store.state.repos.map((r) => r.id));

  for (const repo of store.state.repos) {
    const group = h('div', { class: 'repo-group' });
    const repoHead = h(
      'div',
      { class: 'repo-name', title: repo.path },
      iconEl('folder', 12),
      h('span', null, repo.name),
    );
    group.appendChild(repoHead);
    const sessions = sessionsFor(repo.id);
    if (!sessions.length) {
      group.appendChild(h('div', { class: 'sidebar-empty', style: 'padding: 4px 10px 8px' }, '还没有会话。点击上方 + 新建一个隔离任务。'));
    } else {
      sessions.sort((a, b) => (b.lastActiveAt ?? b.updatedAt) - (a.lastActiveAt ?? a.updatedAt));
      for (const s of sessions) group.appendChild(sessionRow(s, route.view === 'session' && route.sessionId === s.id, ctx));
    }
    scroll.appendChild(group);
  }

  const orphans = store.state.sessions.filter((s) => !knownRepos.has(s.repoId) && s.status !== 'archived');
  if (orphans.length) {
    const group = h('div', { class: 'repo-group' });
    group.appendChild(h('div', { class: 'repo-name' }, iconEl('folder', 12), h('span', null, '已移除的仓库')));
    for (const s of orphans) group.appendChild(sessionRow(s, route.view === 'session' && route.sessionId === s.id, ctx));
    scroll.appendChild(group);
  }

  if (!store.state.repos.length) {
    scroll.appendChild(
      h(
        'div',
        { class: 'sidebar-empty' },
        '还没有接入仓库。Nova ADE 不会修改你的主仓库，而是为每个任务创建独立的 git worktree。',
      ),
    );
  }

  const foot = h('div', { class: 'sidebar-foot' });
  if (store.preview) {
    foot.append(h('span', { class: 'preview-tag' }, 'BROWSER PREVIEW'), h('span', null, `v${store.paths?.version ?? '3.1.0'}`));
  } else {
    foot.append(
      h('span', { class: 'sync-state' }, h('span', { class: 'sync-dot' }), 'config.json'),
      h('span', null, `v${store.paths?.version ?? '3.1.0'}`),
    );
  }

  container.append(top, nav, h('div', { class: 'sidebar-divider' }), scroll, foot);
}

function sideLink(icon: IconName, label: string, active: boolean, onClick: () => void, count?: string): HTMLButtonElement {
  return h(
    'button',
    { class: `side-link ${active ? 'is-active' : ''}`, type: 'button', onClick },
    iconEl(icon, 15),
    h('span', null, label),
    count !== undefined ? h('span', { class: 'count' }, count) : null,
  );
}

function sessionRow(session: Session, active: boolean, ctx: UiContext): HTMLButtonElement {
  const stat = store.stats[session.id];
  const changes = stat?.changes ?? 0;
  const ahead = stat?.ahead ?? 0;
  return h(
    'button',
    {
      class: `session-row ${active ? 'is-active' : ''}`,
      type: 'button',
      title: `${session.title}\n${session.branch}`,
      onClick: () => ctx.openSession(session.id),
    },
    h(
      'div',
      { class: 'session-row-top' },
      h('span', { class: `status-dot ${statusClass(session)}` }),
      h('span', { class: 'session-row-title' }, session.title),
    ),
    h(
      'div',
      { class: 'session-row-sub' },
      h('span', { class: 'branch' }, session.branch),
      session.raceId ? h('span', { class: 'stat race-tag', title: '同题多跑候选' }, iconEl('spark', 10)) : null,
      changes > 0 ? h('span', { class: 'stat', style: 'color: var(--accent-2)' }, iconEl('diff', 10), String(changes)) : null,
      ahead > 0 ? h('span', { class: 'stat' }, iconEl('git-commit', 10), String(ahead)) : null,
    ),
  );
}