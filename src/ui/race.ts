import { api, errorText } from '../bridge';
import { store } from '../store';
import type { GatePolicy, GateReport, Race, Session } from '../types';
import type { UiContext } from './context';
import { badge, button, h, iconButton, iconEl, relativeTime, shortPath } from './dom';
import { gateCounts, gateFailureSummary, renderGateChecks, verdictBadge } from './gate';
import { terminalManager } from './terminal';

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

function racePolicy(race: Race): GatePolicy {
  const base = store.state.settings.mergeGate;
  const override = (race.verifyCommand ?? '').trim();
  return override ? { ...base, verifyCommand: override } : { ...base };
}

function repoLabel(race: Race): string {
  return race.repoPath.split(/[\\/]/).filter(Boolean).pop() || race.repoId || 'repo';
}

export function renderRaceHub(container: HTMLElement, ctx: UiContext): void {
  container.innerHTML = '';
  const page = h('div', { class: 'page race-page' });
  const races = [...store.state.races].sort((a, b) => b.createdAt - a.createdAt);
  const policy = store.state.settings.mergeGate;

  page.appendChild(
    h(
      'section',
      { class: 'hero race-hero' },
      h(
        'div',
        { class: 'hero-copy' },
        h('div', { class: 'overline' }, 'AGENT RACE · SAME BRIEF · ISOLATED WORKTREES'),
        h('h1', { html: '同题多跑，<em>择优合入。</em>' }),
        h(
          'p',
          { class: 'hero-desc' },
          '把同一个任务说明同时交给 2–4 个 CLI 智能体，每一个都在独立的 git worktree 和分支里开工。等它们跑完，把 Diff、改动体量、提交和验证结果并排摊开，再由合并闸门决定谁能合回主干。',
        ),
      ),
      h(
        'div',
        { class: 'hero-actions' },
        button('返回 Mission Control', { icon: 'panel', variant: 'outline', size: 'lg', onClick: () => ctx.openHome() }),
        button('发起同题多跑', { icon: 'spark', variant: 'primary', size: 'lg', onClick: () => ctx.newRace() }),
      ),
    ),
  );

  const policyStrip = h(
    'div',
    { class: 'race-policy-strip' },
    h(
      'div',
      { class: 'rps-main' },
      h('span', { class: 'overline' }, 'MERGE GATE POLICY'),
      h(
        'div',
        { class: 'rps-facts' },
        h('span', null, iconEl('play', 12), policy.verifyCommand.trim() ? `验证：${policy.verifyCommand}` : '验证命令：未配置'),
        h('span', null, `改动上限：${policy.maxChangedFiles} 文件 / ${policy.maxChangedLines} 行`),
        h('span', null, `禁止路径：${policy.forbiddenPaths.length} 条`),
      ),
    ),
    button('调整闸门策略', { icon: 'settings', variant: 'outline', size: 'sm', onClick: () => ctx.openSettings() }),
  );
  page.appendChild(policyStrip);

  if (!races.length) {
    page.appendChild(
      h(
        'section',
        { class: 'empty-onboarding race-onboarding' },
        h(
          'div',
          { class: 'empty-main' },
          h('span', { class: 'overline' }, 'FIRST RACE / 同题竞速'),
          h('h2', { html: '让智能体比赛，<br/>而不是盲选一个。' }),
          h(
            'p',
            null,
            '创建一个同题多跑：写清任务说明，勾选 2–4 个已经登录的 CLI 智能体。Nova 会为每个候选创建独立分支和 worktree，并行启动，并把它们的产出放进同一张对比台。',
          ),
          h(
            'div',
            { class: 'empty-actions' },
            button('发起第一场同题多跑', { icon: 'spark', variant: 'primary', size: 'lg', onClick: () => ctx.newRace() }),
            button('添加 Git 仓库', { icon: 'folder', variant: 'outline', size: 'lg', onClick: () => void ctx.addRepo(false) }),
          ),
        ),
        h(
          'div',
          { class: 'empty-steps' },
          h(
            'div',
            { class: 'empty-step' },
            h('div', { class: 'num' }, '01'),
            h('h4', null, '同一份任务说明'),
            h('p', null, '一次填写标题、Brief 与验证命令，同时启动所有候选智能体。'),
          ),
          h(
            'div',
            { class: 'empty-step' },
            h('div', { class: 'num' }, '02'),
            h('h4', null, '隔离竞速'),
            h('p', null, '每个候选独占 nova/race-* 分支与 worktree，互不踩文件。'),
          ),
          h(
            'div',
            { class: 'empty-step' },
            h('div', { class: 'num' }, '03'),
            h('h4', null, '闸门裁决'),
            h('p', null, '对比文件、行数、提交与验证结果；通过闸门才能采纳合并。'),
          ),
        ),
      ),
    );
  } else {
    const list = h('section', { class: 'race-hub-list' });
    list.appendChild(
      h(
        'div',
        { class: 'section-head' },
        h('div', { class: 'section-title' }, h('span', { class: 'index' }, '01'), '全部同题多跑'),
        h('div', { class: 'section-meta' }, `${races.length} RACES · ${store.activeRaces().length} AWAITING DECISION`),
      ),
    );
    const grid = h('div', { class: 'race-hub-grid' });
    for (const race of races) {
      const candidates = race.candidateIds
        .map((id) => store.session(id))
        .filter((s): s is Session => Boolean(s));
      const winner = store.session(race.winnerId ?? undefined);
      const row = h(
        'button',
        {
          class: `race-hub-card ${winner ? 'is-decided' : ''}`,
          type: 'button',
          onClick: () => ctx.openRace(race.id),
        },
        h(
          'div',
          { class: 'rhc-top' },
          h('span', { class: 'overline' }, `RACE · ${new Date(race.createdAt).toLocaleDateString('zh-CN')}`),
          winner ? badge('DECIDED', 'green') : badge('OPEN', 'amber'),
        ),
        h('h3', { class: 'rhc-title' }, race.title),
        h(
          'div',
          { class: 'rhc-meta' },
          iconEl('folder', 12),
          h('span', null, repoLabel(race)),
          h('span', { class: 'meta-sep' }, '·'),
          iconEl('branch', 12),
          h('span', { class: 'mono' }, race.baseBranch),
          h('span', { class: 'meta-sep' }, '·'),
          h('span', null, relativeTime(race.updatedAt)),
        ),
        h(
          'div',
          { class: 'rhc-candidates' },
          ...candidates.map((s) =>
            h(
              'span',
              { class: 'rhc-chip' },
              h('span', { class: 'agent-glyph', style: `background:${agentColor(s.agentId)}` }),
              s.agentName,
            ),
          ),
        ),
        h(
          'div',
          { class: 'rhc-foot' },
          h('span', null, `${candidates.length} 个候选`),
          h('span', { class: 'rhc-open' }, winner ? `采纳 ${winner.agentName}` : '打开对比台', iconEl('chevron-right', 13)),
        ),
      );
      grid.appendChild(row);
    }
    list.appendChild(grid);
    page.appendChild(list);
  }

  container.appendChild(h('div', { class: 'view-scroll' }, page));
}

export function renderRaceView(container: HTMLElement, raceArg: Race, ctx: UiContext): () => void {
  container.innerHTML = '';
  const race = store.race(raceArg.id) ?? raceArg;
  const candidates = race.candidateIds
    .map((id) => store.session(id))
    .filter((s): s is Session => Boolean(s));
  const policy = racePolicy(race);
  const gates: Record<string, GateReport | undefined> = {};
  const busy: Record<string, 'check' | 'sync' | 'ship' | undefined> = {};
  const errors: Record<string, string | undefined> = {};
  let disposed = false;

  const scroll = h('div', { class: 'view-scroll' });
  container.appendChild(scroll);

  const render = (): void => {
    if (disposed) return;
    scroll.innerHTML = '';
    const page = h('div', { class: 'page race-page' });

    const currentRace = store.race(race.id) ?? race;
    const winner = store.session(currentRace.winnerId ?? undefined);
    const checked = Object.values(gates).filter((g): g is GateReport => Boolean(g));
    const passCount = checked.filter((g) => g.verdict === 'pass').length;
    const warnCount = checked.filter((g) => g.verdict === 'warn').length;
    const failCount = checked.filter((g) => g.verdict === 'fail').length;

    const backBtn = button('全部同题多跑', { icon: 'chevron-right', variant: 'quiet', size: 'sm', class: 'race-back-btn', onClick: () => ctx.openRace() });
    const head = h(
      'header',
      { class: 'race-head' },
      h(
        'div',
        { class: 'race-head-main' },
        h('span', { class: 'overline' }, `AGENT RACE · ${candidates.length} CANDIDATES · BASE ${race.baseBranch}`),
        h('h1', { class: 'race-title' }, race.title),
        h(
          'div',
          { class: 'race-meta' },
          iconEl('folder', 12),
          h('span', null, repoLabel(race)),
          h('span', { class: 'meta-sep' }, '·'),
          iconEl('clock', 12),
          h('span', null, `发起于 ${relativeTime(race.createdAt)}`),
          h('span', { class: 'meta-sep' }, '·'),
          h('span', null, '同一份 Brief · 独立 worktree · 并行运行'),
        ),
        race.brief.trim()
          ? h('blockquote', { class: 'race-brief' }, h('span', { class: 'overline' }, 'SHARED BRIEF'), h('p', null, race.brief.trim()))
          : null,
      ),
      h(
        'div',
        { class: 'race-head-actions' },
        backBtn,
        button('刷新静态检查', {
          icon: 'refresh',
          variant: 'outline',
          size: 'md',
          title: '重新读取各候选分支的 Diff、提交与静态闸门检查',
          onClick: () => void loadAll(false),
        }),
        button('运行全部闸门', {
          icon: 'play',
          variant: 'primary',
          size: 'md',
          title: policy.verifyCommand.trim() ? `对所有候选执行验证命令：${policy.verifyCommand}` : '未配置验证命令；只执行静态检查',
          onClick: () => void loadAll(true),
        }),
      ),
    );
    page.appendChild(head);

    const ledger = h(
      'div',
      { class: 'race-ledger' },
      h(
        'div',
        { class: 'race-ledger-cell' },
        h('span', { class: 'k' }, 'CANDIDATES'),
        h('span', { class: 'v' }, String(candidates.length)),
        h('span', { class: 'f' }, '同题并行'),
      ),
      h(
        'div',
        { class: 'race-ledger-cell' },
        h('span', { class: 'k' }, 'GATE VERDICTS'),
        h('span', { class: 'v' }, `${passCount} / ${warnCount} / ${failCount}`),
        h('span', { class: 'f' }, '通过 / 备注 / 阻断'),
      ),
      h(
        'div',
        { class: 'race-ledger-cell wide' },
        h('span', { class: 'k' }, 'MERGE GATE POLICY'),
        h('span', { class: 'v policy-v' }, policy.verifyCommand.trim() ? policy.verifyCommand : '未配置验证命令'),
        h('span', { class: 'f' }, `最多 ${policy.maxChangedFiles} 文件 · ${policy.maxChangedLines} 行 · 禁止 ${policy.forbiddenPaths.length} 条路径`),
      ),
      h(
        'div',
        { class: 'race-ledger-actions' },
        button('调整策略', { icon: 'settings', variant: 'ghost', size: 'sm', onClick: () => ctx.openSettings() }),
      ),
    );
    page.appendChild(ledger);

    if (winner) {
      page.appendChild(
        h(
          'div',
          { class: 'race-winner-banner' },
          h('span', { class: 'rwp-icon' }, iconEl('check', 16)),
          h(
            'div',
            { class: 'rwp-main' },
            h('div', { class: 'rwp-title' }, `已采纳 ${winner.agentName}`),
            h('div', { class: 'rwp-sub' }, `${winner.branch} 已合并回 ${race.baseBranch}；其他候选保留在各自 worktree 中，方便复盘或继续试验。`),
          ),
          button('返回 Mission Control', { icon: 'panel', variant: 'outline', size: 'sm', onClick: () => ctx.openHome() }),
        ),
      );
    }

    const grid = h('div', { class: `race-grid count-${Math.min(4, Math.max(1, candidates.length))}` });
    candidates.forEach((session, idx) => {
      grid.appendChild(
        renderCandidateCard(session, idx, currentRace, policy, gates[session.id], busy[session.id], errors[session.id], winner?.id === session.id, ctx, {
          onCheck: () => void runGate(session, true),
          onSync: () => void syncBase(session),
          onAdopt: () => void adopt(session),
        }),
      );
    });
    page.appendChild(grid);
    scroll.appendChild(page);
  };

  const loadOne = async (session: Session, runVerify: boolean): Promise<GateReport | null> => {
    busy[session.id] = 'check';
    errors[session.id] = undefined;
    render();
    try {
      const gate = await api.gateCheck(session.worktreePath, race.baseBranch, policy, runVerify);
      gates[session.id] = gate;
      if (!disposed) render();
      return gate;
    } catch (err) {
      errors[session.id] = errorText(err);
      if (!disposed) render();
      return null;
    } finally {
      busy[session.id] = undefined;
    }
  };

  const loadAll = async (runVerify: boolean): Promise<void> => {
    const active = candidates.filter((s) => s.status !== 'merged' && !s.archived);
    if (!active.length) return;
    await Promise.all(
      active.map(async (session) => {
        busy[session.id] = 'check';
      }),
    );
    render();
    await Promise.all(active.map((session) => loadOne(session, runVerify).then(() => render())));
  };

  const runGate = async (session: Session, runVerify: boolean): Promise<GateReport | null> => loadOne(session, runVerify);

  const syncBase = async (session: Session): Promise<void> => {
    if (busy[session.id]) return;
    busy[session.id] = 'sync';
    errors[session.id] = undefined;
    render();
    try {
      const res = await api.rebaseOnto(session.worktreePath, race.baseBranch);
      if (res.ok) {
        store.toast('success', '已同步主干', `${session.agentName} · ${res.message}`);
      } else {
        errors[session.id] = res.message;
        store.toast('warn', '同步主干未完成', res.message);
      }
    } catch (err) {
      errors[session.id] = errorText(err);
    } finally {
      busy[session.id] = undefined;
      if (!disposed) {
        await runGate(session, false);
        render();
      }
    }
  };

  const adopt = async (session: Session): Promise<void> => {
    if (busy[session.id] || store.session(session.id)?.status === 'merged') return;
    busy[session.id] = 'ship';
    errors[session.id] = undefined;
    render();
    try {
      const gate = await api.gateCheck(session.worktreePath, race.baseBranch, policy, true);
      gates[session.id] = gate;
      let allowFailed = false;
      if (gate.verdict === 'fail') {
        busy[session.id] = undefined;
        render();
        const ok = await ctx.confirm({
          overline: 'MERGE GATE BLOCKED',
          title: `${session.agentName} 未通过合并闸门`,
          message: `${gateFailureSummary(gate)}\n\n仍然合并会绕过当前闸门策略，且只会带走已经提交的内容。建议回到会话修复后重试。`,
          confirmLabel: '仍然合并（跳过闸门）',
          cancelLabel: '返回修复',
          danger: true,
        });
        if (!ok) return;
        allowFailed = true;
        busy[session.id] = 'ship';
        render();
      }
      // 上一步已跑完包含验证命令的完整闸门；合并时只复核静态项，避免重复执行测试。
      const shipPolicy = { ...policy, verifyCommand: '' };
      const res = await api.shipCandidate(
        race.repoPath,
        race.baseBranch,
        session.branch,
        race.title,
        session.worktreePath,
        true,
        shipPolicy,
        allowFailed,
      );
      gates[session.id] = gate;
      if (!res.merged) {
        errors[session.id] = res.reason ?? '合并闸门阻止了合并';
        store.toast('warn', '合并被闸门阻止', res.reason ?? undefined);
        return;
      }
      await terminalManager.kill(session.id);
      store.update(
        (s) => {
          const target = s.sessions.find((x) => x.id === session.id);
          if (target) {
            target.status = 'merged';
            target.mergedAt = Date.now();
            target.updatedAt = Date.now();
            if (res.merge?.cleaned) target.archived = true;
          }
          const r = s.races.find((x) => x.id === race.id);
          if (r) {
            r.winnerId = session.id;
            r.updatedAt = Date.now();
          }
        },
        { silent: true },
      );
      void store.refreshAllStats().then(() => ctx.refreshSidebar());
      store.toast(
        'success',
        `已采纳 ${session.agentName} · ${res.merge?.commit ?? ''}`,
        `${session.branch} → ${race.baseBranch}${res.merge?.cleaned ? ' · worktree 已清理' : ''}`,
      );
    } catch (err) {
      errors[session.id] = errorText(err);
      store.toast('error', '合并失败', errorText(err));
    } finally {
      busy[session.id] = undefined;
      if (!disposed) render();
    }
  };

  render();
  const autoRun = store.preview && new URLSearchParams(location.hash.replace(/^#/, '')).get('run') === '1';
  if (candidates.length) {
    // Race candidates from older configs may have been merged/cleaned already.
    const active = candidates.filter((s) => s.status !== 'merged' || store.race(race.id)?.winnerId === s.id);
    if (autoRun) {
      void loadAll(true);
    } else {
      void Promise.all(active.filter((s) => s.status !== 'merged').map((s) => loadOne(s, false)));
    }
  }

  return () => {
    disposed = true;
  };
}

interface CandidateActions {
  onCheck: () => void;
  onSync: () => void;
  onAdopt: () => void;
}

function renderCandidateCard(
  session: Session,
  index: number,
  race: Race,
  policy: GatePolicy,
  gate: GateReport | undefined,
  state: 'check' | 'sync' | 'ship' | undefined,
  error: string | undefined,
  isWinner: boolean,
  ctx: UiContext,
  actions: CandidateActions,
): HTMLElement {
  const report = gate?.report;
  const merged = session.status === 'merged' || isWinner;
  const verdict = gate?.verdict;
  const counts = gate ? gateCounts(gate) : null;
  const rank = String.fromCharCode(65 + index);
  const topBadge = isWinner
    ? badge('WINNER', 'green')
    : merged
      ? badge('MERGED', 'green')
      : state === 'ship'
        ? badge('MERGING', 'accent')
        : state === 'sync'
          ? badge('REBASING', 'amber')
          : state === 'check'
            ? badge('CHECKING', 'outline')
            : verdict
              ? verdictBadge(verdict)
              : badge('PENDING', 'outline');

  const card = h('article', {
    class: `race-card ${isWinner ? 'is-winner' : ''} ${verdict ? `verdict-${verdict}` : ''} ${merged && !isWinner ? 'is-merged' : ''}`,
    'data-candidate': rank,
  });

  // Top identity row
  card.appendChild(
    h(
      'div',
      { class: 'race-card-top' },
      h('div', { class: 'rc-rank' }, h('span', { class: 'rc-rank-letter' }, rank), h('span', { class: 'overline' }, `CANDIDATE 0${index + 1}`)),
      topBadge,
    ),
  );

  card.appendChild(
    h(
      'div',
      { class: 'rc-agent' },
      h('span', { class: 'agent-glyph', style: `background:${agentColor(session.agentId)}; width:10px; height:10px; border-radius:50%; display:inline-block; flex-shrink:0` }),
      h(
        'div',
        { class: 'rc-agent-main' },
        h('div', { class: 'rc-agent-name' }, session.agentName),
        h('div', { class: 'rc-agent-branch mono' }, iconEl('branch', 11), session.branch),
      ),
      h('span', { class: 'rc-head mono', title: 'HEAD' }, report?.head || '—'),
    ),
  );

  // Stats
  const ins = report?.insertions ?? 0;
  const del = report?.deletions ?? 0;
  const total = ins + del;
  const insPct = total > 0 ? Math.max(3, Math.round((ins / total) * 100)) : 0;
  card.appendChild(
    h(
      'div',
      { class: 'rc-stats' },
      statCell('FILES', report ? String(report.filesChanged) : '—', report && report.filesChanged > policy.maxChangedFiles ? 'over' : ''),
      statCell('LINES', report ? `+${ins} / -${del}` : '—', report && report.changedLines > policy.maxChangedLines ? 'over' : ''),
      statCell('COMMITS', report ? `${report.ahead}` : '—', report && report.behind > 0 ? 'note' : ''),
    ),
  );
  card.appendChild(
    h(
      'div',
      { class: 'rc-ratio', title: `新增 ${ins} 行 / 删除 ${del} 行` },
      h('div', { class: 'rc-ratio-bar' },
        report ? h('span', { class: 'add', style: `width:${insPct}%` }) : null,
        report ? h('span', { class: 'del', style: `width:${insPct ? 100 - insPct : 0}%` }) : null,
      ),
      h('div', { class: 'rc-ratio-meta' },
        report ? h('span', null, `${report.filesChanged} changed`) : h('span', null, '等待读取变更…'),
        report && report.behind > 0 ? h('span', { class: 'rc-behind' }, `↓ ${report.behind} behind ${race.baseBranch}`) : null,
        report && report.uncommitted > 0 ? h('span', { class: 'rc-dirty' }, `${report.uncommitted} 未提交`) : null,
      ),
    ),
  );

  // Commits
  const commitBox = h('div', { class: 'rc-section' }, h('div', { class: 'rc-section-label' }, 'COMMITS'));
  if (report && report.commits.length) {
    for (const c of report.commits.slice(0, 2)) {
      commitBox.appendChild(
        h('div', { class: 'rc-commit' }, h('span', { class: 'mono hash' }, c.short), h('span', { class: 'subject' }, c.subject)),
      );
    }
    if (report.commits.length > 2) commitBox.appendChild(h('div', { class: 'rc-more' }, `+ ${report.commits.length - 2} 个提交`));
  } else {
    commitBox.appendChild(h('div', { class: 'rc-empty' }, report ? '尚无提交领先主干' : '—'));
  }
  card.appendChild(commitBox);

  // Files
  const filesBox = h('div', { class: 'rc-section' }, h('div', { class: 'rc-section-label' }, 'FILES'));
  if (report && report.files.length) {
    for (const f of report.files.slice(0, 4)) {
      filesBox.appendChild(
        h(
          'div',
          { class: 'rc-file' },
          h('span', { class: `rc-file-status st-${f.status}` }, f.status),
          h('span', { class: 'rc-file-path mono', title: f.path }, shortPath(f.path, 34)),
          h('span', { class: 'rc-file-stat' }, f.binary ? 'bin' : `+${f.insertions} -${f.deletions}`),
        ),
      );
    }
    if (report.files.length > 4) filesBox.appendChild(h('div', { class: 'rc-more' }, `+ ${report.files.length - 4} 个文件`));
  } else {
    filesBox.appendChild(h('div', { class: 'rc-empty' }, report ? '没有相对主干的文件改动' : '—'));
  }
  card.appendChild(filesBox);

  // Gate
  const gateBox = h('div', { class: 'rc-section rc-gate-section' });
  if (state === 'check' && !gate) {
    gateBox.appendChild(h('div', { class: 'rc-gate-loading' }, iconEl('refresh', 13), state === 'check' && policy.verifyCommand.trim() ? '正在运行验证命令…' : '正在读取合并闸门…'));
  } else if (gate) {
    gateBox.appendChild(renderGateChecks(gate, { dense: true }));
  } else if (state === 'check') {
    gateBox.appendChild(h('div', { class: 'rc-gate-loading' }, iconEl('refresh', 13), '正在重新检查…'));
  } else {
    gateBox.appendChild(h('div', { class: 'rc-empty' }, '等待合并闸门检查'));
  }
  card.appendChild(gateBox);

  if (error) card.appendChild(h('div', { class: 'rc-error' }, iconEl('alert', 13), h('span', null, error)));

  // Actions
  const disabledBusy = Boolean(state);
  card.appendChild(
    h(
      'div',
      { class: 'rc-actions' },
      h(
        'div',
        { class: 'rc-actions-row' },
        button('打开会话', { icon: 'terminal', variant: 'outline', size: 'sm', onClick: () => ctx.openSession(session.id, 'terminal') }),
        h('span', { class: 'spacer' }),
        iconButton('branch', '同步主干：把基分支 rebase 进当前候选，冲突时自动中止', actions.onSync, { variant: 'quiet', size: 'sm', class: 'rc-icon-btn' }),
        iconButton('play', '运行合并闸门：读取 Diff 并执行验证命令', actions.onCheck, { variant: 'quiet', size: 'sm', class: 'rc-icon-btn' }),
      ),
      button(isWinner ? '已采纳为最终结果' : merged ? '已合并' : state === 'ship' ? '正在合并…' : '采纳并合并', {
        icon: isWinner ? 'check' : 'merge',
        variant: isWinner || merged ? 'ghost' : 'primary',
        size: 'sm',
        disabled: disabledBusy || merged,
        class: 'rc-adopt',
        title: `通过合并闸门后，把 ${session.branch} 合并回 ${race.baseBranch}`,
        onClick: actions.onAdopt,
      }),
    ),
  );

  if (gate) {
    card.appendChild(
      h('div', { class: 'rc-footer' },
        h('span', null, counts ? `闸门 ${counts.passed}/${counts.total}` : ''),
        h('span', null, `检查于 ${relativeTime(gate.checkedAt)}`),
      ),
    );
  }

  return card;
}

function statCell(label: string, value: string, cls = ''): HTMLElement {
  return h(
    'div',
    { class: `rc-stat ${cls}` },
    h('span', { class: 'k' }, label),
    h('span', { class: 'v' }, value),
  );
}