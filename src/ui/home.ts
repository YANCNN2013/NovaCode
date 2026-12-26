import { api, errorText } from '../bridge';
import { allAgents } from '../agents';
import { store } from '../store';
import type { Session } from '../types';
import type { UiContext } from './context';
import { badge, button, h, iconButton, iconEl, relativeTime } from './dom';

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

function agentColor(id: string): string {
  return AGENT_COLORS[id] ?? '#f2b544';
}

export function renderHome(container: HTMLElement, ctx: UiContext): void {
  container.innerHTML = '';
  const state = store.state;
  const activeSessions = state.sessions.filter((s) => !s.archived && s.status !== 'merged');
  const running = activeSessions.filter((s) => s.status === 'running');
  const reviewing = activeSessions.filter((s) => s.status === 'review');
  const idle = activeSessions.filter((s) => s.status !== 'running' && s.status !== 'review');
  const totalChanges = activeSessions.reduce((acc, s) => acc + (store.stats[s.id]?.changes ?? 0), 0);
  const totalAhead = activeSessions.reduce((acc, s) => acc + (store.stats[s.id]?.ahead ?? 0), 0);

  const dateStr = new Date().toLocaleDateString('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit', weekday: 'short' });

  const hero = h(
    'section',
    { class: 'hero' },
    h(
      'div',
      { class: 'hero-copy' },
      h('div', { class: 'overline' }, `MISSION CONTROL · ${dateStr}`),
      h('h1', { html: '并行委派，逐项审阅，<em>干净合并。</em>' }),
      h(
        'p',
        { class: 'hero-desc' },
        'Nova ADE 是编码智能体的监督与编排工作台。每个任务独占一个 git worktree 与分支；在同一个窗口里运行你已有的 Claude Code、Codex、OpenCode 等 CLI 智能体，审阅逐行 Diff，再把结果安全合并回主干。也可以把同一份任务同时交给多个智能体「同题多跑」，用合并闸门择优合入。',
      ),
    ),
    h(
      'div',
      { class: 'hero-actions' },
      button('添加仓库', { icon: 'folder', variant: 'outline', size: 'lg', onClick: () => void ctx.addRepo(false) }),
      button('同题多跑', { icon: 'spark', variant: 'outline', size: 'lg', onClick: () => ctx.newRace() }),
      button('新建会话', { icon: 'plus', variant: 'primary', size: 'lg', onClick: () => ctx.newSession() }),
    ),
  );

  const page = h('div', { class: 'page' });
  page.appendChild(hero);

  if (!state.repos.length) {
    page.appendChild(renderOnboarding(ctx));
    container.appendChild(h('div', { class: 'view-scroll' }, page));
    return;
  }

  const metrics = h(
    'section',
    { class: 'metrics-strip' },
    metric('ACTIVE AGENTS', String(running.length), '正在运行', true, `${activeSessions.length} 个活跃会话`),
    metric('WORKTREES', String(activeSessions.length), '隔离工作区', false, '每个会话独立分支'),
    metric('OPEN CHANGES', String(totalChanges), '待审阅变更', false, `${totalAhead} 个提交领先主干`),
    metric('REPOSITORIES', String(state.repos.length), '已接入仓库', false, state.repos.map((r) => r.name).slice(0, 2).join(' · ') || '—'),
  );
  page.appendChild(metrics);

  const board = h('div', { class: 'board' });
  board.appendChild(renderColumn('运行中', 'RUNNING', running, ctx, true));
  board.appendChild(renderColumn('待审阅', 'REVIEW', reviewing, ctx, false));
  board.appendChild(renderColumn('空闲', 'IDLE', idle, ctx, false));

  const boardSection = h(
    'section',
    null,
    h(
      'div',
      { class: 'section-head' },
      h('div', { class: 'section-title' }, h('span', { class: 'index' }, '01'), '任务看板'),
      h('div', { class: 'section-meta' }, `${activeSessions.length} SESSIONS · ${totalAhead} COMMITS AHEAD`),
    ),
    board,
  );

  const sideStack = h('div', { class: 'side-stack' }, renderRacesPanel(ctx), renderReposPanel(ctx), renderRosterPanel(ctx));
  const homeGrid = h('div', { class: 'home-grid' }, boardSection, sideStack);
  page.appendChild(homeGrid);
  container.appendChild(h('div', { class: 'view-scroll' }, page));
}

function metric(label: string, value: string, unit: string, live: boolean, foot: string): HTMLElement {
  return h(
    'div',
    { class: `metric-cell ${live ? 'live' : ''}` },
    h('div', { class: 'metric-label' }, live && Number(value) > 0 ? h('span', { class: 'status-dot running', style: 'width:5px;height:5px;box-shadow:none' }) : null, label),
    h('div', { class: 'metric-value' }, value, h('span', { class: 'unit' }, unit)),
    h('div', { class: 'metric-foot' }, foot),
  );
}

function renderColumn(title: string, eng: string, sessions: Session[], ctx: UiContext, withNew: boolean): HTMLElement {
  const col = h(
    'div',
    { class: 'board-col' },
    h(
      'div',
      { class: 'board-col-head' },
      eng === 'RUNNING' ? h('span', { class: `status-dot ${sessions.length ? 'running' : 'idle'}`, style: 'box-shadow:none;width:5px;height:5px' }) : null,
      eng === 'REVIEW' ? h('span', { class: 'status-dot review', style: 'width:5px;height:5px' }) : null,
      title,
      h('span', { class: 'count' }, String(sessions.length)),
    ),
  );
  const body = h('div', { class: 'board-col-body' });
  if (withNew) {
    body.appendChild(
      h(
        'button',
        { class: 'new-task-card', type: 'button', onClick: () => ctx.newSession() },
        iconEl('plus', 14),
        '新建隔离会话',
      ),
    );
  }
  for (const s of sessions) body.appendChild(taskCard(s, ctx));
  if (!sessions.length && !withNew) {
    body.appendChild(
      h('div', { class: 'board-empty' }, eng === 'REVIEW' ? '提交更改后，会话会出现在这里等待审阅。' : '空闲的 worktree 会停在这里，随时可以继续。'),
    );
  }
  if (!sessions.length && withNew) {
    body.appendChild(
      h('div', { class: 'board-empty' }, '当前没有智能体在运行。\n新建一个会话，把任务交给它。'),
    );
  }
  col.appendChild(body);
  return col;
}

function taskCard(session: Session, ctx: UiContext): HTMLElement {
  const stat = store.stats[session.id];
  const changes = stat?.changes ?? 0;
  const ahead = stat?.ahead ?? 0;
  const statusText = session.status === 'running' ? 'RUNNING' : session.status === 'review' ? 'REVIEW' : 'IDLE';
  const statusCls = session.status === 'running' ? 'accent' : session.status === 'review' ? 'amber' : 'outline';
  return h(
    'button',
    {
      class: 'task-card',
      type: 'button',
      title: `打开会话：${session.title}`,
      onClick: () => ctx.openSession(session.id),
    },
    h(
      'div',
      { class: 'task-card-top' },
      h(
        'span',
        { class: 'agent-chip' },
        h('span', { class: 'agent-glyph', style: `background:${agentColor(session.agentId)}` }),
        session.agentName,
      ),
      h('span', { class: 'task-card-tags' }, session.raceId ? badge('RACE', 'outline') : null, badge(statusText, statusCls)),
    ),
    h('div', { class: 'task-card-title' }, session.title),
    h(
      'div',
      { class: 'task-card-branch' },
      iconEl('branch', 11),
      `${session.baseBranch} ← ${session.branch}`,
    ),
    h(
      'div',
      { class: 'task-card-foot' },
      h(
        'span',
        { class: 'task-card-stats' },
        h('span', { class: 'stat add' }, iconEl('diff', 11), `${changes} changes`),
        h('span', { class: 'stat delta' }, iconEl('git-commit', 11), `${ahead} ahead`),
      ),
      h('span', { title: new Date(session.updatedAt).toLocaleString() }, relativeTime(session.updatedAt)),
    ),
  );
}

function renderRacesPanel(ctx: UiContext): HTMLElement {
  const races = [...store.state.races].sort((a, b) => b.updatedAt - a.updatedAt);
  const panel = h('div', { class: 'panel race-panel' });
  panel.appendChild(
    h(
      'div',
      { class: 'panel-head' },
      h('span', { class: 'panel-title' }, '同题多跑', h('span', { class: 'panel-sub' }, 'AGENT RACE')),
      h(
        'div',
        { style: 'display:flex; align-items:center; gap:4px' },
        races.length ? button('全部', { variant: 'ghost', size: 'sm', onClick: () => ctx.openRace() }) : null,
        iconButton('plus', '发起同题多跑', () => ctx.newRace(), { variant: 'quiet', size: 'sm' }),
      ),
    ),
  );
  const body = h('div', { class: 'panel-body race-panel-body' });
  if (!races.length) {
    body.appendChild(
      h(
        'div',
        { class: 'race-panel-empty' },
        h('p', null, '同一份 Brief 同时交给 2–4 个智能体，在独立 worktree 里并行开工，再按合并闸门择优合入。'),
        button('发起同题多跑', { icon: 'spark', variant: 'outline', size: 'sm', onClick: () => ctx.newRace() }),
      ),
    );
  } else {
    for (const race of races.slice(0, 3)) {
      const candidates = race.candidateIds.map((id) => store.session(id)).filter(Boolean);
      const winner = store.session(race.winnerId ?? undefined);
      body.appendChild(
        h(
          'button',
          { class: 'race-panel-row', type: 'button', title: `打开同题多跑：${race.title}`, onClick: () => ctx.openRace(race.id) },
          h('span', { class: `rp-status ${winner ? 'done' : 'open'}` }, iconEl(winner ? 'check' : 'spark', 11)),
          h(
            'span',
            { class: 'rp-main' },
            h('span', { class: 'rp-title' }, race.title),
            h('span', { class: 'rp-sub' }, winner ? `已采纳 ${winner.agentName} · ${candidates.length} 个候选` : `${candidates.length} 个候选 · ${relativeTime(race.updatedAt)}`),
          ),
          iconEl('chevron-right', 12),
        ),
      );
    }
  }
  panel.appendChild(body);
  return panel;
}

function renderReposPanel(ctx: UiContext): HTMLElement {
  const panel = h('div', { class: 'panel' });
  panel.appendChild(
    h(
      'div',
      { class: 'panel-head' },
      h('span', { class: 'panel-title' }, '仓库'),
      iconButton('plus', '添加 Git 仓库', () => void ctx.addRepo(false), { variant: 'quiet', size: 'sm' }),
    ),
  );
  const body = h('div', { class: 'panel-body' });
  for (const repo of store.state.repos) {
    const count = store.state.sessions.filter((s) => s.repoId === repo.id && s.status !== 'merged' && !s.archived).length;
    body.appendChild(
      h(
        'div',
        { class: 'repo-item' },
        h('div', { class: 'repo-item-icon' }, iconEl('folder', 14)),
        h(
          'div',
          { class: 'repo-item-main', style: 'cursor:pointer', title: '点击新建会话', onClick: () => ctx.newSession(repo.id) },
          h('div', { class: 'repo-item-name' }, repo.name),
          h('div', { class: 'repo-item-path' }, repo.path),
        ),
        count > 0 ? h('span', { class: 'badge outline' }, `${count}`) : null,
        h(
          'button',
          {
            class: 'btn btn-quiet btn-sm btn-icon-only repo-item-more',
            type: 'button',
            title: '从列表移除仓库',
            onClick: async (e: MouseEvent) => {
              e.stopPropagation();
              const ok = await ctx.confirm({
                overline: 'REMOVE REPOSITORY',
                title: `移除 ${repo.name}？`,
                message: '只会从 Nova ADE 的仓库列表中移除，不会删除磁盘上的任何文件；已有会话仍会保留在侧栏「已移除的仓库」下。',
                confirmLabel: '移除仓库',
                danger: true,
              });
              if (!ok) return;
              const removedId = repo.id;
              store.update((s) => {
                s.repos = s.repos.filter((r) => r.id !== removedId);
              });
              store.toast('info', '已移除仓库', repo.name);
            },
          },
          iconEl('trash', 12),
        ),
      ),
    );
  }
  if (!store.state.repos.length) body.appendChild(h('div', { class: 'board-empty' }, '暂无仓库'));
  panel.appendChild(body);
  return panel;
}

function renderRosterPanel(ctx: UiContext): HTMLElement {
  const agents = allAgents(store.state.settings.customAgents);
  const ready = agents.filter((a) => a.id === 'shell' || store.detected[a.program]);
  const panel = h('div', { class: 'panel' });
  panel.appendChild(
    h(
      'div',
      { class: 'panel-head' },
      h('span', { class: 'panel-title' }, 'CLI 智能体'),
      h(
        'div',
        { style: 'display:flex; align-items:center; gap:6px' },
        h('span', { class: 'section-meta' }, `${ready.length}/${agents.length} READY`),
        iconButton('refresh', '重新探测 PATH 中的智能体 CLI', () => void store.refreshAgents(), { variant: 'quiet', size: 'sm' }),
      ),
    ),
  );
  const list = h('div', { class: 'agent-roster' });
  for (const a of agents) {
    const found = a.id === 'shell' || Boolean(store.detected[a.program]);
    list.appendChild(
      h(
        'div',
        { class: `roster-row ${found ? 'found' : ''}`, title: a.tagline },
        h('span', { class: 'agent-glyph', style: `background:${agentColor(a.id)}; ${found ? '' : 'opacity:.35'}` }),
        h('span', { class: 'name' }, a.name),
        h('span', { class: 'prog' }, a.id === 'shell' ? store.paths?.shell ?? 'shell' : a.program),
        h('span', { class: 'roster-state' }, found ? 'READY' : 'MISSING'),
      ),
    );
  }
  panel.appendChild(list);
  return panel;
}

function renderOnboarding(ctx: UiContext): HTMLElement {
  return h(
    'section',
    { class: 'empty-onboarding' },
    h(
      'div',
      { class: 'empty-main' },
      h('span', { class: 'overline' }, 'FIRST RUN / 接入你的第一个仓库'),
      h('h2', { html: '先把一个 Git 仓库<br/>交给 Nova。' }),
      h(
        'p',
        null,
        'Nova ADE 不会在你的主仓库里直接让智能体乱改。它会为每个任务创建独立 worktree 与分支，运行你本机已登录的编码智能体 CLI；完成后把 Diff 摊开给你逐行审阅，再合并回主干。',
      ),
      h(
        'div',
        { class: 'empty-actions' },
        button('添加 Git 仓库', { icon: 'folder', variant: 'primary', size: 'lg', onClick: () => void ctx.addRepo(true) }),
        button('打开设置', { icon: 'settings', variant: 'outline', size: 'lg', onClick: () => ctx.openSettings() }),
      ),
    ),
    h(
      'div',
      { class: 'empty-steps' },
      step('01', '接入仓库', '选一个本地 Git 仓库。Nova 读取分支与工作区状态，不改动你当前的检出。'),
      step('02', '派发隔离会话', '选择基分支与智能体（Claude Code / Codex / OpenCode / Shell…），自动创建 nova/* 分支与 worktree。'),
      step('03', '审阅、提交、合并', '在会话内看终端、逐行 Diff、暂存提交；确认无误后一键合并回基分支并清理 worktree。'),
    ),
  );
}

function step(num: string, title: string, desc: string): HTMLElement {
  return h(
    'div',
    { class: 'empty-step' },
    h('div', { class: 'num' }, num),
    h('h4', null, title),
    h('p', null, desc),
  );
}