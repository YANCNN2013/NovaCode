import { api, errorText } from '../bridge';
import { allAgents, commandForAgent, shellAgent } from '../agents';
import { store } from '../store';
import type { AgentPreset, BranchInfo, GateReport, Race, Repo, Session } from '../types';
import type { ConfirmOptions, UiContext } from './context';
import { button, h, iconButton, iconEl, relativeTime, uid } from './dom';
import { gateFailureSummary, renderGateChecks } from './gate';
import { terminalManager } from './terminal';

let modalRoot: HTMLElement | null = null;
let escapeHandler: (() => void) | null = null;

function root(): HTMLElement {
  if (!modalRoot) {
    modalRoot = document.getElementById('modal-root');
    if (!modalRoot) {
      modalRoot = document.createElement('div');
      modalRoot.id = 'modal-root';
      document.body.appendChild(modalRoot);
    }
  }
  return modalRoot;
}

export function closeModal(): void {
  const r = root();
  r.innerHTML = '';
  escapeHandler = null;
}

export function modalEscape(): void {
  if (escapeHandler) escapeHandler();
  else closeModal();
}

export function hasOpenModal(): boolean {
  return root().childElementCount > 0;
}

function openModal(backdropClass: string, onEscape?: () => void): { backdrop: HTMLElement; modal: HTMLElement } {
  const r = root();
  r.innerHTML = '';
  escapeHandler = onEscape ?? closeModal;
  const modal = h('div', { class: `modal ${backdropClass}`.trim(), role: 'dialog', 'aria-modal': 'true' });
  const backdrop = h('div', { class: 'modal-backdrop' }, modal);
  backdrop.addEventListener('mousedown', (e) => {
    if (e.target === backdrop) escapeHandler?.();
  });
  r.appendChild(backdrop);
  return { backdrop, modal };
}

function errorBox(): HTMLElement {
  return h('div', { class: 'form-error', style: 'display:none' });
}

function showError(box: HTMLElement, message: string): void {
  box.style.display = 'flex';
  box.innerHTML = '';
  box.append(iconEl('alert', 15), h('span', null, message));
}

function hideError(box: HTMLElement): void {
  box.style.display = 'none';
  box.innerHTML = '';
}

export function openConfirmModal(opts: ConfirmOptions): Promise<boolean> {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (value: boolean) => {
      if (settled) return;
      settled = true;
      closeModal();
      resolve(value);
    };
    const { modal } = openModal('narrow', () => finish(false));
    const head = h(
      'div',
      { class: 'modal-head' },
      h('div', null, h('span', { class: 'overline' }, opts.overline ?? 'CONFIRM'), h('h2', null, opts.title)),
      iconButton('close', '关闭', () => finish(false), { variant: 'quiet' }),
    );
    const body = h('div', { class: 'modal-body' }, h('p', { style: 'font-size:13px; line-height:1.65; color:var(--text-2)' }, opts.message));
    const foot = h(
      'div',
      { class: 'modal-foot' },
      button(opts.cancelLabel ?? '取消', { variant: 'ghost', size: 'md', onClick: () => finish(false) }),
      button(opts.confirmLabel ?? '确认', {
        variant: opts.danger ? 'danger' : 'primary',
        size: 'md',
        onClick: () => finish(true),
      }),
    );
    modal.append(head, body, foot);
    (modal.querySelector('.btn-primary, .btn-danger') as HTMLElement | null)?.focus?.();
  });
}

function suggestBranch(title: string, salt: string): string {
  const ascii = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 28);
  return `nova/${ascii || 'task'}-${salt}`;
}

export function openNewSessionModal(ctx: UiContext, preselectRepoId?: string): void {
  const repos = store.state.repos;
  if (!repos.length) {
    closeModal();
    void ctx.addRepo(true);
    return;
  }
  const { modal } = openModal('');
  const salt = Math.random().toString(36).slice(2, 6);
  let selectedRepo: Repo = repos.find((r) => r.id === preselectRepoId) ?? repos[0];
  let branches: BranchInfo[] = [];
  let baseBranch = '';
  let selectedAgent: AgentPreset | null = null;
  let title = '';
  let branch = '';
  let branchTouched = false;
  let brief = '';
  let creating = false;

  const agents = [shellAgent(store.paths), ...allAgents(store.state.settings.customAgents).filter((a) => a.id !== 'shell')];
  const ready = (a: AgentPreset) => a.id === 'shell' || Boolean(store.detected[a.program]);
  const preferred = ['claude', 'codex', 'opencode', 'gemini', 'aider'];
  selectedAgent =
    agents.find((a) => preferred.includes(a.id) && ready(a)) ?? agents.find((a) => ready(a)) ?? agents[0];

  const errorEl = errorBox();

  // Header
  const head = h(
    'div',
    { class: 'modal-head' },
    h('div', null, h('span', { class: 'overline' }, 'NEW SESSION / ISOLATED WORKTREE'), h('h2', null, '派发一个隔离任务')),
    iconButton('close', '关闭', () => closeModal(), { variant: 'quiet' }),
  );

  // Repo picker
  const repoGrid = h('div', { class: 'repo-pick-grid' });
  function renderRepoGrid(): void {
    repoGrid.innerHTML = '';
    for (const repo of repos) {
      repoGrid.appendChild(
        h(
          'button',
          {
            class: `repo-pick ${repo.id === selectedRepo.id ? 'is-active' : ''}`,
            type: 'button',
            title: repo.path,
            onClick: () => {
              if (selectedRepo.id === repo.id) return;
              selectedRepo = repo;
              renderRepoGrid();
              void loadBranches();
            },
          },
          h('span', { class: 'rp-icon' }, iconEl('folder', 15)),
          h('div', { class: 'rp-main' }, h('div', { class: 'rp-name' }, repo.name), h('div', { class: 'rp-path' }, repo.path)),
        ),
      );
    }
    repoGrid.appendChild(
      h(
        'button',
        { class: 'repo-pick add', type: 'button', onClick: () => { closeModal(); void ctx.addRepo(true); } },
        iconEl('plus', 13),
        '添加仓库',
      ),
    );
  }

  const branchSelect = h('select', { class: 'field-select' });
  branchSelect.addEventListener('change', () => {
    baseBranch = branchSelect.value;
  });

  async function loadBranches(): Promise<void> {
    branches = await store.refreshBranches(selectedRepo.path);
    if (!branches.length) {
      // Fall back to common branch names when repo is empty or unreadable.
      branches = [{ name: 'main', short: '', time: '', subject: '' }];
    }
    branchSelect.innerHTML = '';
    for (const b of branches) {
      branchSelect.appendChild(h('option', { value: b.name }, `${b.name}  ·  ${b.short}${b.subject ? `  —  ${b.subject}` : ''}`));
    }
    const preferredBase = branches.find((b) => b.name === 'main' || b.name === 'master') ?? branches[0];
    baseBranch = preferredBase.name;
    branchSelect.value = baseBranch;
  }

  // Title / branch / brief
  const titleInput = h('input', {
    class: 'field-input',
    placeholder: '例如：为 API 增加 token bucket 限流',
    spellcheck: false,
    onInput: (e: Event) => {
      title = (e.target as HTMLInputElement).value;
      if (!branchTouched) {
        branch = suggestBranch(title, salt);
        branchInput.value = branch;
      }
      createBtn.disabled = !title.trim();
    },
  });
  const branchInput = h('input', {
    class: 'field-input mono',
    value: branch,
    spellcheck: false,
    style: 'color: var(--accent-2)',
    onInput: (e: Event) => {
      branchTouched = true;
      branch = (e.target as HTMLInputElement).value;
    },
  });
  branch = suggestBranch('', salt);
  branchInput.value = branch;

  const briefInput = h('textarea', {
    class: 'field-textarea',
    rows: '4',
    placeholder: '描述目标、验收标准与需要注意的约束。这段说明会保存到会话 Brief 中，并在启动时交给所选智能体。',
    spellcheck: false,
    onInput: (e: Event) => {
      brief = (e.target as HTMLTextAreaElement).value;
    },
  });

  // Agent picker
  const agentGrid = h('div', { class: 'agent-pick-grid' });
  function renderAgentGrid(): void {
    agentGrid.innerHTML = '';
    for (const a of agents) {
      const ok = ready(a);
      agentGrid.appendChild(
        h(
          'button',
          {
            class: `agent-pick ${selectedAgent?.id === a.id ? 'is-active' : ''}`,
            type: 'button',
            title: a.tagline,
            disabled: !ok,
            style: ok ? '' : 'opacity:.45; cursor:not-allowed',
            onClick: () => {
              if (!ok) return;
              selectedAgent = a;
              renderAgentGrid();
            },
          },
          h('span', { class: 'agent-glyph', style: `background:${a.color}` }),
          h('div', { class: 'ap-main' }, h('div', { class: 'ap-name' }, a.name), h('div', { class: 'ap-state ' + (a.id === 'shell' ? 'ok' : ok ? 'ok' : 'missing') }, a.id === 'shell' ? 'SHELL · READY' : ok ? 'READY' : 'NOT FOUND')),
        ),
      );
    }
  }

  const form = h(
    'div',
    { class: 'form-grid' },
    h('div', { class: 'form-field full' }, h('div', { class: 'form-label' }, '仓库', h('span', { class: 'opt' }, '选择要在哪个仓库创建 worktree')), repoGrid),
    h('div', { class: 'form-field' }, h('div', { class: 'form-label' }, '基分支'), branchSelect),
    h('div', { class: 'form-field' }, h('div', { class: 'form-label' }, '新分支', h('span', { class: 'opt' }, '自动建议，可手动修改')), branchInput),
    h('div', { class: 'form-field full' }, h('div', { class: 'form-label' }, '任务标题'), titleInput),
    h('div', { class: 'form-field full' }, h('div', { class: 'form-label' }, '任务说明', h('span', { class: 'opt' }, '可选 · 保存到 Brief，并在启动时发送给智能体')), briefInput),
    h('div', { class: 'form-field full' }, h('div', { class: 'form-label' }, '执行智能体', h('span', { class: 'opt' }, '需要已安装并在 PATH 中 · 不代管登录或 API Key')), agentGrid),
  );
  const body = h('div', { class: 'modal-body' }, form, errorEl);

  const cancelBtn = button('取消', { variant: 'ghost', size: 'md', onClick: () => closeModal() });
  const createBtn = button('创建隔离会话', {
    icon: 'plus',
    variant: 'primary',
    size: 'md',
    disabled: true,
    onClick: () => void create(),
  });
  const foot = h(
    'div',
    { class: 'modal-foot' },
    h('span', { class: 'hint' }, '主仓库当前分支不会被改动 · 创建后自动进入会话终端'),
    h('span', { class: 'spacer' }),
    cancelBtn,
    createBtn,
  );

  async function create(): Promise<void> {
    if (creating) return;
    hideError(errorEl);
    if (!title.trim()) {
      showError(errorEl, '请填写任务标题。');
      return;
    }
    if (!selectedAgent) {
      showError(errorEl, '请选择一个智能体。');
      return;
    }
    const cleanBranch = branch.trim().replace(/\s+/g, '-');
    if (!cleanBranch) {
      showError(errorEl, '分支名不能为空。');
      return;
    }
    if (cleanBranch === baseBranch) {
      showError(errorEl, '新分支不能与基分支同名。');
      return;
    }
    if (!selectedAgent.program) {
      showError(errorEl, '所选智能体没有可执行命令。');
      return;
    }
    creating = true;
    createBtn.disabled = true;
    createBtn.innerHTML = '';
    createBtn.append(iconEl('refresh', 14), h('span', { class: 'btn-label' }, '正在创建 worktree…'));
    const sessionId = uid('s');
    try {
      const wt = await api.createWorktree(selectedRepo.path, baseBranch, cleanBranch, store.state.settings.worktreeRoot, sessionId);
      const launch = commandForAgent(selectedAgent, store.state.settings.autoSendBrief ? brief : '');
      const now = Date.now();
      const session: Session = {
        id: sessionId,
        title: title.trim(),
        brief: brief.trim(),
        repoId: selectedRepo.id,
        repoPath: selectedRepo.path,
        baseBranch,
        branch: wt.branch || cleanBranch,
        worktreePath: wt.path,
        agentId: selectedAgent.id,
        agentName: selectedAgent.name,
        program: launch.program,
        args: launch.args,
        promptMode: selectedAgent.promptMode,
        status: 'idle',
        createdAt: now,
        updatedAt: now,
        lastActiveAt: now,
      };
      store.update((s) => {
        s.sessions.push(session);
      });
      closeModal();
      ctx.openSession(session.id, 'terminal');
      store.toast('success', '隔离会话已创建', `${session.branch} · ${session.agentName}`);
      void store.refreshStat(session).then(() => ctx.refreshSidebar());
    } catch (err) {
      creating = false;
      createBtn.disabled = false;
      createBtn.innerHTML = '';
      createBtn.append(iconEl('plus', 15), h('span', { class: 'btn-label' }, '创建隔离会话'));
      showError(errorEl, errorText(err));
    }
  }

  renderRepoGrid();
  renderAgentGrid();
  modal.append(head, body, foot);
  void loadBranches().then(() => titleInput.focus());
}

export function openNewRaceModal(ctx: UiContext, preselectRepoId?: string): void {
  const repos = store.state.repos;
  if (!repos.length) {
    closeModal();
    void ctx.addRepo(false);
    store.toast('info', '先添加一个 Git 仓库', '接入后即可把同一个任务交给多个智能体并行完成');
    return;
  }
  const { modal } = openModal('');
  const salt = Math.random().toString(36).slice(2, 6);
  let selectedRepo: Repo = repos.find((r) => r.id === preselectRepoId) ?? repos[0];
  let branches: BranchInfo[] = [];
  let baseBranch = '';
  let title = '';
  let brief = '';
  let creating = false;

  const agents = allAgents(store.state.settings.customAgents).filter((a) => a.id !== 'shell');
  const ready = (a: AgentPreset) => Boolean(store.detected[a.program]);
  const preferred = ['claude', 'codex', 'opencode', 'gemini', 'aider', 'goose', 'crush', 'amp'];
  const selected = new Set<string>();
  for (const a of agents.filter(ready).sort((a, b) => preferred.indexOf(a.id) - preferred.indexOf(b.id)).slice(0, 3)) {
    selected.add(a.id);
  }

  const errorEl = errorBox();

  const head = h(
    'div',
    { class: 'modal-head' },
    h('div', null, h('span', { class: 'overline' }, 'NEW AGENT RACE / SAME BRIEF · PARALLEL CANDIDATES'), h('h2', null, '发起同题多跑')),
    iconButton('close', '关闭', () => closeModal(), { variant: 'quiet' }),
  );

  const repoGrid = h('div', { class: 'repo-pick-grid' });
  function renderRepoGrid(): void {
    repoGrid.innerHTML = '';
    for (const repo of repos) {
      repoGrid.appendChild(
        h(
          'button',
          {
            class: `repo-pick ${repo.id === selectedRepo.id ? 'is-active' : ''}`,
            type: 'button',
            title: repo.path,
            onClick: () => {
              if (selectedRepo.id === repo.id) return;
              selectedRepo = repo;
              renderRepoGrid();
              void loadBranches();
            },
          },
          h('span', { class: 'rp-icon' }, iconEl('folder', 15)),
          h('div', { class: 'rp-main' }, h('div', { class: 'rp-name' }, repo.name), h('div', { class: 'rp-path' }, repo.path)),
        ),
      );
    }
    repoGrid.appendChild(
      h(
        'button',
        { class: 'repo-pick add', type: 'button', onClick: () => { closeModal(); void ctx.addRepo(false); } },
        iconEl('plus', 13),
        '添加仓库',
      ),
    );
  }

  const branchSelect = h('select', { class: 'field-select' });
  branchSelect.addEventListener('change', () => {
    baseBranch = branchSelect.value;
  });

  async function loadBranches(): Promise<void> {
    branches = await store.refreshBranches(selectedRepo.path);
    if (!branches.length) {
      branches = [{ name: 'main', short: '', time: '', subject: '' }];
    }
    branchSelect.innerHTML = '';
    for (const b of branches) {
      branchSelect.appendChild(h('option', { value: b.name }, `${b.name}  ·  ${b.short}${b.subject ? `  —  ${b.subject}` : ''}`));
    }
    const preferredBase = branches.find((b) => b.name === 'main' || b.name === 'master') ?? branches[0];
    baseBranch = preferredBase.name;
    branchSelect.value = baseBranch;
  }

  const titleInput = h('input', {
    class: 'field-input',
    placeholder: '例如：为 API 增加 token bucket 限流',
    spellcheck: false,
    onInput: (e: Event) => {
      title = (e.target as HTMLInputElement).value;
      refreshCreateBtn();
    },
  });

  const briefInput = h('textarea', {
    class: 'field-textarea',
    rows: '4',
    placeholder: '所有候选智能体都会收到这同一份任务说明。写清目标、验收标准、约束以及不要碰的路径。',
    spellcheck: false,
    onInput: (e: Event) => {
      brief = (e.target as HTMLTextAreaElement).value;
      refreshCreateBtn();
    },
  });

  const verifyInput = h('input', {
    class: 'field-input mono',
    placeholder: '例如 npm test -- --run（留空则沿用设置页的验证命令）',
    value: store.state.settings.mergeGate.verifyCommand,
    spellcheck: false,
  });

  const agentGrid = h('div', { class: 'agent-pick-grid race-agent-grid' });
  const agentCount = h('span', { class: 'opt' });
  function renderAgentGrid(): void {
    agentGrid.innerHTML = '';
    for (const a of agents) {
      const ok = ready(a);
      const active = selected.has(a.id);
      agentGrid.appendChild(
        h(
          'button',
          {
            class: `agent-pick race-agent-pick ${active ? 'is-active' : ''}`,
            type: 'button',
            title: ok ? a.tagline : '该 CLI 未在 PATH 中找到',
            disabled: !ok,
            style: ok ? '' : 'opacity:.4; cursor:not-allowed',
            onClick: () => {
              if (!ok) return;
              if (selected.has(a.id)) selected.delete(a.id);
              else {
                if (selected.size >= 4) {
                  showError(errorEl, '最多同时选择 4 个候选智能体。');
                  return;
                }
                selected.add(a.id);
              }
              hideError(errorEl);
              renderAgentGrid();
              refreshCreateBtn();
            },
          },
          h('span', { class: 'agent-glyph', style: `background:${a.color}` }),
          h(
            'div',
            { class: 'ap-main' },
            h('div', { class: 'ap-name' }, a.name),
            h('div', { class: `ap-state ${ok ? 'ok' : 'missing'}` }, ok ? (active ? 'SELECTED' : 'READY') : 'NOT FOUND'),
          ),
          h('span', { class: 'race-pick-mark' }, active ? iconEl('check', 13) : null),
        ),
      );
    }
    agentCount.textContent = `${selected.size} / 4 已选 · 至少 2 个`;
  }

  const form = h(
    'div',
    { class: 'form-grid' },
    h('div', { class: 'form-field full' }, h('div', { class: 'form-label' }, '仓库', h('span', { class: 'opt' }, '每个候选都会从同一基分支创建独立 worktree')), repoGrid),
    h('div', { class: 'form-field' }, h('div', { class: 'form-label' }, '基分支'), branchSelect),
    h('div', { class: 'form-field' }, h('div', { class: 'form-label' }, '验证命令', h('span', { class: 'opt' }, '运行时写入 Nova 自动运行的闸门策略')), verifyInput),
    h('div', { class: 'form-field full' }, h('div', { class: 'form-label' }, '任务标题'), titleInput),
    h('div', { class: 'form-field full' }, h('div', { class: 'form-label' }, '共享任务说明（Brief）', h('span', { class: 'opt' }, '必填 · 同时发送给所有候选智能体')), briefInput),
    h('div', { class: 'form-field full' }, h('div', { class: 'form-label' }, '候选智能体', agentCount), agentGrid),
    h(
      'div',
      { class: 'race-modal-note' },
      iconEl('spark', 14),
      h(
        'span',
        null,
        '创建后 Nova 会为每个候选生成 nova/race-* 分支与 worktree，并立即并行启动它们的终端。跑完后进入对比台，按合并闸门检查文件、行数、敏感路径与验证命令，再决定采纳谁。',
      ),
    ),
  );
  const body = h('div', { class: 'modal-body' }, form, errorEl);

  const cancelBtn = button('取消', { variant: 'ghost', size: 'md', onClick: () => closeModal() });
  const createBtn = button('发起同题多跑', {
    icon: 'spark',
    variant: 'primary',
    size: 'md',
    disabled: true,
    onClick: () => void create(),
  });
  const foot = h(
    'div',
    { class: 'modal-foot' },
    h('span', { class: 'hint' }, '同一份 Brief · 独立分支 · 并行启动 · 合并闸门择优'),
    h('span', { class: 'spacer' }),
    cancelBtn,
    createBtn,
  );

  function refreshCreateBtn(): void {
    if (creating) return;
    createBtn.disabled = !(title.trim() && brief.trim() && selected.size >= 2);
  }

  async function create(): Promise<void> {
    if (creating) return;
    hideError(errorEl);
    if (!title.trim()) {
      showError(errorEl, '请填写任务标题。');
      return;
    }
    if (!brief.trim()) {
      showError(errorEl, '请填写共享任务说明，智能体需要它来开工。');
      return;
    }
    const picked = agents.filter((a) => selected.has(a.id));
    if (picked.length < 2) {
      showError(errorEl, '同题多跑至少需要选择 2 个已就绪的智能体。');
      return;
    }
    if (picked.length > 4) {
      showError(errorEl, '最多同时选择 4 个候选智能体。');
      return;
    }
    if (!baseBranch) {
      showError(errorEl, '请选择基分支。');
      return;
    }
    creating = true;
    createBtn.disabled = true;
    const raceId = uid('race');
    const slug = title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 20) || 'task';
    const created: { session: Session; worktreePath: string; branch: string }[] = [];
    try {
      for (let i = 0; i < picked.length; i++) {
        const agent = picked[i];
        createBtn.innerHTML = '';
        createBtn.append(iconEl('refresh', 14), h('span', { class: 'btn-label' }, `正在创建 ${i + 1}/${picked.length} 个 worktree…`));
        const sessionId = uid('s');
        const safeAgent = agent.id.replace(/[^a-z0-9-]/gi, '') || `agent${i + 1}`;
        const branch = `nova/race-${slug}-${salt}-${safeAgent}`;
        const wt = await api.createWorktree(selectedRepo.path, baseBranch, branch, store.state.settings.worktreeRoot, sessionId);
        const launch = commandForAgent(agent, store.state.settings.autoSendBrief ? brief.trim() : '');
        const now = Date.now();
        const session: Session = {
          id: sessionId,
          title: title.trim(),
          brief: brief.trim(),
          repoId: selectedRepo.id,
          repoPath: selectedRepo.path,
          baseBranch,
          branch: wt.branch || branch,
          worktreePath: wt.path,
          agentId: agent.id,
          agentName: agent.name,
          program: launch.program,
          args: launch.args,
          promptMode: agent.promptMode,
          status: 'idle',
          createdAt: now,
          updatedAt: now,
          lastActiveAt: now,
          raceId,
        };
        created.push({ session, worktreePath: wt.path, branch: wt.branch || branch });
      }
      const race: Race = {
        id: raceId,
        title: title.trim(),
        brief: brief.trim(),
        repoId: selectedRepo.id,
        repoPath: selectedRepo.path,
        baseBranch,
        candidateIds: created.map((c) => c.session.id),
        verifyCommand: verifyInput.value.trim() || store.state.settings.mergeGate.verifyCommand,
        createdAt: Date.now(),
        updatedAt: Date.now(),
        winnerId: null,
      };
      store.update((s) => {
        for (const c of created) s.sessions.push(c.session);
        s.races.push(race);
      });
      closeModal();
      for (const c of created) {
        void terminalManager.launchInBackground(c.session);
      }
      ctx.openRace(race.id);
      store.toast('success', '同题多跑已启动', `${created.length} 个候选并行开工 · ${race.baseBranch}`);
    } catch (err) {
      // Roll back any worktree created earlier in this attempt.
      for (const c of created) {
        try {
          await api.removeWorktree(selectedRepo.path, c.worktreePath, c.branch, true);
        } catch {
          /* best-effort rollback */
        }
      }
      creating = false;
      createBtn.disabled = false;
      createBtn.innerHTML = '';
      createBtn.append(iconEl('spark', 15), h('span', { class: 'btn-label' }, '发起同题多跑'));
      refreshCreateBtn();
      showError(errorEl, errorText(err));
    }
  }

  renderRepoGrid();
  renderAgentGrid();
  refreshCreateBtn();
  modal.append(head, body, foot);
  void loadBranches().then(() => titleInput.focus());
}

export function openMergeModal(session: Session, ctx: UiContext): void {
  const { modal } = openModal('');
  let cleanup = true;
  let busy = false;
  let overrideArmed = false;
  let latestGate: GateReport | null = null;
  const policy = { ...store.state.settings.mergeGate, forbiddenPaths: [...store.state.settings.mergeGate.forbiddenPaths] };

  const errorEl = errorBox();
  const ahead = store.stats[session.id]?.ahead ?? 0;
  const changed = store.stats[session.id]?.changes ?? 0;

  const head = h(
    'div',
    { class: 'modal-head' },
    h('div', null, h('span', { class: 'overline' }, 'REVIEW & MERGE · GATE PROTECTED'), h('h2', null, '将任务合并回主干')),
    iconButton('close', '关闭', () => closeModal(), { variant: 'quiet' }),
  );

  const flow = h(
    'div',
    { class: 'merge-flow' },
    h('div', { class: 'merge-ref from' }, h('span', { class: 'k' }, 'SOURCE BRANCH'), h('span', { class: 'v' }, session.branch)),
    h('div', { class: 'merge-arrow' }, iconEl('chevron-right', 18)),
    h('div', { class: 'merge-ref to' }, h('span', { class: 'k' }, 'TARGET BRANCH'), h('span', { class: 'v' }, session.baseBranch)),
  );

  const facts = h(
    'div',
    { class: 'merge-facts' },
    mergeFact('COMMITS AHEAD', String(ahead)),
    mergeFact('UNCOMMITTED FILES', String(changed)),
    mergeFact('AGENT', session.agentName),
  );

  const gateHost = h(
    'div',
    { class: 'merge-gate-host' },
    h('div', { class: 'rc-gate-loading' }, iconEl('refresh', 14), '正在读取合并闸门…'),
  );

  function renderGateHost(): void {
    gateHost.innerHTML = '';
    if (!latestGate) return;
    gateHost.appendChild(renderGateChecks(latestGate));
    if (latestGate.verdict === 'fail') {
      const armed = overrideArmed;
      gateHost.appendChild(
        h(
          'div',
          { class: 'gate-block-hint' },
          iconEl('alert', 13),
          h('span', null, armed ? '闸门仍未通过。再次点击「仍然合并」将绕过闸门，仅合并已提交内容。' : '修复失败项后重新合并；也可以再次点击合并按钮，明确选择跳过闸门。'),
        ),
      );
    }
  }

  async function loadInitialGate(): Promise<void> {
    try {
      latestGate = await api.gateCheck(session.worktreePath, session.baseBranch, policy, false);
      renderGateHost();
    } catch (err) {
      gateHost.innerHTML = '';
      gateHost.appendChild(h('div', { class: 'form-error', style: 'display:flex' }, iconEl('alert', 14), h('span', null, errorText(err))));
    }
  }

  const checkbox = h('input', { type: 'checkbox', checked: true });
  checkbox.addEventListener('change', () => {
    cleanup = checkbox.checked;
  });
  const option = h(
    'label',
    { class: 'merge-option' },
    checkbox,
    h(
      'div',
      null,
      h('div', { class: 'mo-title' }, '合并后归档会话并移除 worktree'),
      h('div', { class: 'mo-desc' }, `删除 ${session.branch} 的隔离工作区与已合并分支，保留会话记录与 Diff 历史在 config.json 中。`),
    ),
  );

  const warning = h(
    'div',
    { class: 'merge-warn' },
    iconEl('info', 14),
    h('span', null, `合并会以 --no-ff 方式在 ${session.baseBranch} 上创建合并提交。运行时自动执行合并闸门：提交产出、工作区干净、文件/行数上限、敏感路径以及验证命令（${policy.verifyCommand.trim() || '未配置'}）。主仓库有未提交修改时会被拒绝；若发生冲突，Nova 会自动中止合并并列出冲突文件。`),
  );

  const body = h('div', { class: 'modal-body' }, flow, facts, gateHost, option, warning, errorEl);

  const mergeBtn = button(`合并到 ${session.baseBranch}`, {
    icon: 'merge',
    variant: 'primary',
    size: 'md',
    onClick: () => void doMerge(),
  });

  function resetMergeButton(label = `合并到 ${session.baseBranch}`, danger = false): void {
    mergeBtn.className = `btn ${danger ? 'btn-danger' : 'btn-primary'} btn-md`;
    mergeBtn.disabled = false;
    mergeBtn.innerHTML = '';
    mergeBtn.append(iconEl(danger ? 'alert' : 'merge', 15), h('span', { class: 'btn-label' }, label));
  }

  const foot = h(
    'div',
    { class: 'modal-foot' },
    h('span', { class: 'hint' }, `会话创建于 ${relativeTime(session.createdAt)} · 闸门策略来自 config.json`),
    h('span', { class: 'spacer' }),
    button('取消', { variant: 'ghost', size: 'md', onClick: () => closeModal() }),
    mergeBtn,
  );

  async function doMerge(): Promise<void> {
    if (busy) return;
    busy = true;
    hideError(errorEl);
    mergeBtn.disabled = true;
    mergeBtn.innerHTML = '';
    mergeBtn.append(iconEl('refresh', 14), h('span', { class: 'btn-label' }, policy.verifyCommand.trim() ? '正在运行合并闸门…' : '正在检查合并闸门…'));
    gateHost.innerHTML = '';
    gateHost.appendChild(h('div', { class: 'rc-gate-loading' }, iconEl('refresh', 14), policy.verifyCommand.trim() ? `正在执行：${policy.verifyCommand}` : '正在检查变更、敏感路径与工作区…'));
    try {
      const gate = await api.gateCheck(session.worktreePath, session.baseBranch, policy, true);
      latestGate = gate;
      renderGateHost();
      if (gate.verdict === 'pass') overrideArmed = false;
      if (gate.verdict === 'fail' && !overrideArmed) {
        overrideArmed = true;
        busy = false;
        renderGateHost();
        resetMergeButton('仍然合并（跳过闸门）', true);
        showError(errorEl, `合并闸门未通过：${gateFailureSummary(gate)}。修复后重新点击合并，或再次点击「仍然合并」跳过闸门。`);
        return;
      }
      const allowOverride = overrideArmed && gate.verdict === 'fail';
      mergeBtn.innerHTML = '';
      mergeBtn.append(iconEl('refresh', 14), h('span', { class: 'btn-label' }, '正在合并…'));
      // 闸门（含验证命令）已在上一步完整执行，这里只做合并前静态复核，避免把测试跑两遍。
      const shipPolicy = { ...policy, verifyCommand: '' };
      const res = await api.shipCandidate(
        session.repoPath,
        session.baseBranch,
        session.branch,
        session.title,
        session.worktreePath,
        cleanup,
        shipPolicy,
        allowOverride,
      );
      latestGate = gate;
      renderGateHost();
      if (!res.merged || !res.merge) {
        busy = false;
        overrideArmed = false;
        resetMergeButton();
        showError(errorEl, res.reason ?? '合并闸门阻止了合并。');
        return;
      }
      await terminalManager.kill(session.id);
      store.update((s) => {
        const target = s.sessions.find((x) => x.id === session.id);
        if (target) {
          target.status = 'merged';
          target.mergedAt = Date.now();
          target.updatedAt = Date.now();
          if (res.merge?.cleaned) target.archived = true;
        }
        if (session.raceId) {
          const race = s.races.find((r) => r.id === session.raceId);
          if (race) {
            race.winnerId = session.id;
            race.updatedAt = Date.now();
          }
        }
      });
      closeModal();
      ctx.openHome();
      store.toast('success', `已合并 ${res.merge.commit} → ${res.merge.baseBranch}`, res.merge.cleaned ? '会话已归档，worktree 与分支已清理。' : '合并完成；worktree 仍保留，可继续检查。');
      void store.refreshAllStats().then(() => ctx.refreshSidebar());
    } catch (err) {
      busy = false;
      overrideArmed = false;
      resetMergeButton();
      showError(errorEl, errorText(err));
    }
  }

  modal.append(head, body, foot);
  void loadInitialGate();
}

function mergeFact(k: string, v: string): HTMLElement {
  return h('div', { class: 'merge-fact' }, h('div', { class: 'k' }, k), h('div', { class: 'v' }, v));
}