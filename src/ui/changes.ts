import { api, errorText } from '../bridge';
import { store } from '../store';
import type { CommitInfo, Divergence, GitChange, Session } from '../types';
import { button, h, iconButton, iconEl } from './dom';
import type { UiContext } from './context';

interface DiffRow {
  kind: 'add' | 'del' | 'ctx' | 'hunk' | 'note';
  oldNo: string;
  newNo: string;
  sign: string;
  text: string;
}

const KIND_LETTER: Record<string, string> = {
  modified: 'M',
  added: 'A',
  deleted: 'D',
  renamed: 'R',
  untracked: 'U',
  conflicted: '!',
};

export function parseDiff(patch: string): { rows: DiffRow[]; additions: number; deletions: number; binary: boolean } {
  const rows: DiffRow[] = [];
  let additions = 0;
  let deletions = 0;
  let oldNo = 0;
  let newNo = 0;
  let binary = false;
  let sawHunk = false;
  const lines = patch.replace(/\r\n/g, '\n').split('\n');
  for (const line of lines) {
    if (line.startsWith('@@')) {
      const m = line.match(/^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@(.*)$/);
      oldNo = m ? Number(m[1]) : 0;
      newNo = m ? Number(m[2]) : 0;
      sawHunk = true;
      rows.push({ kind: 'hunk', oldNo: '', newNo: '', sign: '', text: line });
      continue;
    }
    if (!sawHunk) {
      if (/^Binary files|^GIT binary patch/.test(line)) {
        binary = true;
        rows.push({ kind: 'note', oldNo: '', newNo: '', sign: '', text: line });
      }
      continue;
    }
    if (line.startsWith('\\')) {
      rows.push({ kind: 'note', oldNo: '', newNo: '', sign: '', text: line });
      continue;
    }
    if (line.startsWith('+')) {
      additions++;
      rows.push({ kind: 'add', oldNo: '', newNo: String(newNo++), sign: '+', text: line.slice(1) });
    } else if (line.startsWith('-')) {
      deletions++;
      rows.push({ kind: 'del', oldNo: String(oldNo++), newNo: '', sign: '−', text: line.slice(1) });
    } else if (line.startsWith(' ')) {
      rows.push({ kind: 'ctx', oldNo: String(oldNo++), newNo: String(newNo++), sign: ' ', text: line.slice(1) });
    } else if (line === '') {
      // trailing newline of patch output
    } else {
      rows.push({ kind: 'note', oldNo: '', newNo: '', sign: '', text: line });
    }
  }
  if (!sawHunk && !binary) {
    const trimmed = patch.trim();
    if (trimmed) {
      for (const line of trimmed.split('\n')) {
        rows.push({ kind: 'note', oldNo: '', newNo: '', sign: '', text: line });
      }
    }
  }
  return { rows, additions, deletions, binary };
}

export function mountChangesTab(container: HTMLElement, session: Session, ctx: UiContext): void {
  container.innerHTML = '';
  let changes: GitChange[] = [];
  let selectedPath: string | null = null;
  let diffText = '';
  let diffData = parseDiff('');
  let commits: CommitInfo[] = [];
  let divergence: Divergence = { ahead: 0, behind: 0 };
  let loading = true;
  let diffLoading = false;
  let error: string | null = null;
  let message = '';
  let busy = false;
  let showSummary = true;

  const side = h('div', { class: 'changes-side' });
  const sideHead = h('div', { class: 'changes-side-head' });
  const listEl = h('div', { class: 'change-list' });
  const commitBox = h('div', { class: 'commit-box' });
  side.append(sideHead, listEl, commitBox);

  const diffPane = h('div', { class: 'diff-pane' });
  const diffHead = h('div', { class: 'diff-head' });
  const diffBody = h('div', { class: 'diff-body' });

  const layout = h('div', { class: 'changes-layout' }, side, diffPane);
  container.appendChild(layout);

  const refreshBtn = iconButton('refresh', '刷新工作区状态', () => void loadAll(), { variant: 'quiet', size: 'sm' });

  function splitPath(p: string): { dir: string; file: string } {
    const idx = Math.max(p.lastIndexOf('/'), p.lastIndexOf('\\'));
    if (idx < 0) return { dir: '', file: p };
    return { dir: p.slice(0, idx), file: p.slice(idx + 1) };
  }

  async function loadAll(): Promise<void> {
    loading = true;
    error = null;
    renderAll();
    try {
      const [st, lg, dv] = await Promise.all([
        api.status(session.worktreePath),
        api.log(session.worktreePath, session.baseBranch).catch(() => [] as CommitInfo[]),
        api.divergence(session.worktreePath, session.baseBranch).catch(() => ({ ahead: 0, behind: 0 })),
      ]);
      changes = st;
      commits = lg;
      divergence = dv;
      if (selectedPath && !changes.some((c) => c.path === selectedPath)) {
        selectedPath = null;
        showSummary = true;
      }
      if (!selectedPath && changes.length > 0 && showSummary === false) {
        selectedPath = changes[0].path;
        showSummary = false;
        await loadDiff();
      }
      store.stats[session.id] = { changes: changes.length, ahead: divergence.ahead };
      ctx.refreshSidebar();
    } catch (err) {
      error = errorText(err);
      changes = [];
    } finally {
      loading = false;
      renderAll();
    }
  }

  async function loadDiff(): Promise<void> {
    if (!selectedPath) {
      diffText = '';
      diffData = parseDiff('');
      diffLoading = false;
      renderDiff();
      return;
    }
    diffLoading = true;
    renderDiff();
    try {
      diffText = await api.diff(session.worktreePath, selectedPath, false);
      diffData = parseDiff(diffText);
    } catch (err) {
      diffText = '';
      diffData = { rows: [{ kind: 'note', oldNo: '', newNo: '', sign: '', text: `无法读取 diff：${errorText(err)}` }], additions: 0, deletions: 0, binary: false };
    } finally {
      diffLoading = false;
      renderDiff();
    }
  }

  async function selectFile(path: string): Promise<void> {
    selectedPath = path;
    showSummary = false;
    renderList();
    renderDiff();
    await loadDiff();
  }

  async function toggleStage(change: GitChange, e: MouseEvent): Promise<void> {
    e.stopPropagation();
    if (busy) return;
    busy = true;
    try {
      if (change.staged && !change.unstaged) {
        await api.unstage(session.worktreePath, [change.path]);
      } else {
        await api.stage(session.worktreePath, [change.path]);
      }
      await loadAll();
      if (selectedPath) await loadDiff();
    } catch (err) {
      store.toast('error', '暂存操作失败', errorText(err));
    } finally {
      busy = false;
    }
  }

  async function discardChange(change: GitChange, e: MouseEvent): Promise<void> {
    e.stopPropagation();
    const ok = await ctx.confirm({
      overline: 'DISCARD CHANGES',
      title: '丢弃这个文件的更改？',
      message:
        change.kind === 'untracked'
          ? `未跟踪文件 ${change.path} 将被永久删除（工作区文件中）。`
          : `${change.path} 中尚未提交的修改将被永久丢弃，且无法恢复。`,
      confirmLabel: '丢弃更改',
      danger: true,
    });
    if (!ok) return;
    try {
      await api.discard(session.worktreePath, [change.path]);
      if (selectedPath === change.path) selectedPath = null;
      await loadAll();
      store.toast('info', '已丢弃更改', change.path);
    } catch (err) {
      store.toast('error', '丢弃失败', errorText(err));
    }
  }

  async function stageAll(): Promise<void> {
    if (!changes.length || busy) return;
    busy = true;
    try {
      const paths = changes.filter((c) => c.unstaged || !c.staged).map((c) => c.path);
      if (paths.length) await api.stage(session.worktreePath, paths);
      await loadAll();
      if (selectedPath) await loadDiff();
    } catch (err) {
      store.toast('error', '暂存失败', errorText(err));
    } finally {
      busy = false;
    }
  }

  async function unstageAll(): Promise<void> {
    if (busy) return;
    const paths = changes.filter((c) => c.staged).map((c) => c.path);
    if (!paths.length) return;
    busy = true;
    try {
      await api.unstage(session.worktreePath, paths);
      await loadAll();
      if (selectedPath) await loadDiff();
    } catch (err) {
      store.toast('error', '取消暂存失败', errorText(err));
    } finally {
      busy = false;
    }
  }

  async function doCommit(): Promise<void> {
    if (busy) return;
    const stagedCount = changes.filter((c) => c.staged).length;
    if (!message.trim()) {
      store.toast('warn', '请填写提交信息');
      return;
    }
    if (stagedCount === 0) {
      store.toast('warn', '没有已暂存的更改', '先点击文件右侧的 + 或「全部暂存」。');
      return;
    }
    busy = true;
    renderCommit();
    try {
      const hash = await api.commit(session.worktreePath, message.trim());
      message = '';
      store.toast('success', `已提交 ${hash}`, `提交到分支 ${session.branch}`);
      await loadAll();
      store.update((s) => {
        const target = s.sessions.find((x) => x.id === session.id);
        if (target) {
          target.lastActiveAt = Date.now();
          target.status = 'review';
          target.updatedAt = Date.now();
        }
      }, { silent: true });
      ctx.refreshSidebar();
      if (selectedPath) await loadDiff();
    } catch (err) {
      store.toast('error', '提交失败', errorText(err));
    } finally {
      busy = false;
      renderCommit();
    }
  }

  function renderSideHead(): void {
    sideHead.innerHTML = '';
    const left = h(
      'div',
      { class: 'change-summary' },
      h('b', null, String(changes.length)),
      ' 个变更',
      changes.length ? h('span', null, '·') : null,
      changes.length ? h('span', null, `${changes.filter((c) => c.staged).length} 已暂存`) : null,
    );
    sideHead.append(left, h('div', { class: 'btn-row' }, refreshBtn));
  }

  function renderList(): void {
    listEl.innerHTML = '';
    if (loading) {
      listEl.appendChild(h('div', { class: 'board-empty' }, '正在读取工作区状态…'));
      return;
    }
    if (error) {
      listEl.appendChild(h('div', { class: 'board-empty' }, `无法读取 Git 状态：${error}`));
      return;
    }
    if (!changes.length) {
      listEl.appendChild(
        h(
          'div',
          { class: 'diff-empty', style: 'padding: 34px 14px' },
          h('div', { class: 'big-glyph' }, iconEl('check', 20)),
          h('h3', null, '工作区干净'),
          h('p', null, '当前分支没有未提交的修改。你可以回到终端给智能体下一条指令，或直接把已提交的工作合并回主干。'),
          button('审阅并合并', { icon: 'merge', variant: 'outline', size: 'sm', onClick: () => ctx.openMerge(session) }),
        ),
      );
      return;
    }
    for (const change of changes) {
      const { dir, file } = splitPath(change.path);
      const active = selectedPath === change.path && !showSummary;
      const row = h(
        'div',
        {
          class: `change-row ${active ? 'is-active' : ''}`,
          onClick: () => void selectFile(change.path),
          title: change.orig ? `${change.orig} → ${change.path}` : change.path,
        },
        h('span', { class: `kind-tag ${change.kind}` }, KIND_LETTER[change.kind] ?? '?'),
        h('span', { class: 'change-path' }, h('span', { class: 'change-file' }, file), h('span', { class: 'change-dir' }, dir || change.kind)),
        h(
          'span',
          { class: 'status-marks' },
          change.staged ? h('span', { class: 'staged-mark', title: '已暂存' }) : null,
          change.unstaged ? h('span', { class: 'unstaged-mark', title: '未暂存' }) : null,
        ),
        h(
          'span',
          { class: 'change-actions' },
          h(
            'button',
            {
              class: 'btn btn-quiet btn-sm btn-icon-only',
              type: 'button',
              title: change.staged && !change.unstaged ? '取消暂存' : '暂存此文件',
              onClick: (e: MouseEvent) => void toggleStage(change, e),
            },
            iconEl(change.staged && !change.unstaged ? 'undo' : 'plus', 12),
          ),
          h(
            'button',
            {
              class: 'btn btn-quiet btn-sm btn-icon-only',
              type: 'button',
              title: '丢弃更改',
              onClick: (e: MouseEvent) => void discardChange(change, e),
            },
            iconEl('trash', 12),
          ),
        ),
      );
      listEl.appendChild(row);
    }
  }

  function renderCommit(): void {
    commitBox.innerHTML = '';
    const textarea = h('textarea', {
      class: 'commit-input',
      placeholder: '提交信息（例如 feat: add token bucket limiter）',
      spellcheck: false,
      value: message,
      onInput: (e: Event) => {
        message = (e.target as HTMLTextAreaElement).value;
        updateCommitButton();
      },
    });
    textarea.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        void doCommit();
      }
    });
    const stagedCount = changes.filter((c) => c.staged).length;
    const stageAllBtn = button('全部暂存', {
      icon: 'plus',
      variant: 'ghost',
      size: 'sm',
      title: '暂存所有未暂存的更改',
      disabled: !changes.some((c) => !c.staged || c.unstaged) || busy,
      onClick: () => void stageAll(),
    });
    const unstageBtn = button('取消暂存', {
      icon: 'undo',
      variant: 'ghost',
      size: 'sm',
      title: '取消暂存所有文件',
      disabled: stagedCount === 0 || busy,
      onClick: () => void unstageAll(),
    });
    const commitBtn = button(`提交已暂存 (${stagedCount})`, {
      icon: 'git-commit',
      variant: 'primary',
      size: 'sm',
      title: '提交已暂存文件 (Ctrl+Enter)',
      disabled: stagedCount === 0 || busy,
      onClick: () => void doCommit(),
    });
    const actions = h('div', { class: 'commit-actions' }, stageAllBtn, unstageBtn, h('span', { class: 'spacer' }), commitBtn);
    commitBox.append(textarea, actions);
    commitBox.dataset.staged = String(stagedCount);
  }

  function updateCommitButton(): void {
    const stagedCount = changes.filter((c) => c.staged).length;
    const btn = commitBox.querySelector('.btn-primary') as HTMLButtonElement | null;
    if (btn) btn.disabled = stagedCount === 0 || busy || !message.trim();
  }

  function renderSummary(): HTMLElement {
    const wrap = h('div', { class: 'review-summary' });
    const flow = h(
      'div',
      { class: 'review-flow' },
      h('span', { class: 'ref base' }, session.baseBranch),
      h('span', { class: 'arrow' }, '← merge ←'),
      h('span', { class: 'ref head' }, session.branch),
      h('span', { class: 'array' }),
    );
    wrap.appendChild(flow);
    if (!commits.length) {
      wrap.appendChild(h('div', { class: 'board-empty', style: 'text-align:left; padding: 2px 0 6px' }, '还没有领先基分支的提交。先暂存并提交改动，或在终端让智能体继续完成工作。'));
    } else {
      const list = h('div', { class: 'review-commits' });
      for (const c of commits) {
        list.appendChild(
          h(
            'div',
            { class: 'commit-row' },
            h('span', { class: 'hash' }, c.short),
            h('span', { class: 'subject' }, c.subject),
            h('span', { class: 'when' }, `${c.author} · ${c.time}`),
          ),
        );
      }
      wrap.appendChild(list);
    }
    return wrap;
  }

  function renderDiffHeader(): void {
    diffHead.innerHTML = '';
    if (showSummary || !selectedPath) {
      diffHead.append(
        h('div', { class: 'diff-head-file' }, '审阅概览'),
        h(
          'div',
          { class: 'diff-head-actions' },
          h('span', { class: 'badge amber' }, `${divergence.ahead} 个提交领先`),
          divergence.behind ? h('span', { class: 'badge red' }, `${divergence.behind} 个落后`) : null,
          button('审阅并合并…', { icon: 'merge', variant: 'outline', size: 'sm', onClick: () => ctx.openMerge(session) }),
        ),
      );
    } else {
      const change = changes.find((c) => c.path === selectedPath);
      const stats = h(
        'span',
        { class: 'change-summary' },
        h('span', { style: 'color: var(--green)' }, `+${diffData.additions}`),
        h('span', { style: 'color: var(--red)' }, `−${diffData.deletions}`),
      );
      const actions = h('div', { class: 'diff-head-actions' }, stats);
      if (change) {
        actions.appendChild(
          button(change.staged && !change.unstaged ? '取消暂存' : '暂存文件', {
            icon: change.staged && !change.unstaged ? 'undo' : 'plus',
            variant: 'ghost',
            size: 'sm',
            onClick: (e) => void toggleStage(change, e as unknown as MouseEvent),
          }),
        );
      }
      diffHead.append(h('div', { class: 'diff-head-file' }, selectedPath), actions);
    }
  }

  function renderDiff(): void {
    renderDiffHeader();
    if (showSummary || !selectedPath) {
      diffBody.innerHTML = '';
      diffBody.appendChild(renderSummary());
      if (!changes.length) {
        diffBody.appendChild(
          h(
            'div',
            { class: 'diff-empty' },
            h('p', null, '左侧还没有可审阅的文件变更。'),
          ),
        );
      } else {
        const hint = h('div', { class: 'diff-empty' });
        hint.appendChild(h('div', { class: 'big-glyph' }, iconEl('diff', 20)));
        hint.appendChild(h('h3', null, '选择一个文件查看 Diff'));
        hint.appendChild(h('p', null, '左侧列出工作区中所有已暂存和未暂存的变更；点击任意文件即可逐行审阅。'));
        diffBody.appendChild(hint);
      }
      return;
    }
    diffBody.innerHTML = '';
    if (diffLoading) {
      diffBody.appendChild(h('div', { class: 'diff-empty' }, '正在加载 Diff…'));
      return;
    }
    if (!diffData.rows.length) {
      diffBody.appendChild(h('div', { class: 'diff-empty' }, '此文件没有可展示的文本差异（可能是重命名或空变更）。'));
      return;
    }
    const frag = document.createDocumentFragment();
    for (const row of diffData.rows) {
      const line = document.createElement('div');
      line.className = `diff-line ${row.kind === 'ctx' ? '' : row.kind}`;
      const oldEl = document.createElement('span');
      oldEl.className = 'ln';
      oldEl.textContent = row.oldNo;
      const newEl = document.createElement('span');
      newEl.className = 'ln';
      newEl.textContent = row.newNo;
      const signEl = document.createElement('span');
      signEl.className = 'sign';
      signEl.textContent = row.sign;
      const codeEl = document.createElement('span');
      codeEl.className = 'code';
      codeEl.textContent = row.text || ' ';
      line.append(oldEl, newEl, signEl, codeEl);
      frag.appendChild(line);
    }
    diffBody.appendChild(frag);
  }

  function renderAll(): void {
    renderSideHead();
    renderList();
    renderCommit();
    renderDiff();
    if (error) {
      diffBody.innerHTML = '';
      diffBody.appendChild(h('div', { class: 'diff-empty' }, h('h3', null, 'Git 状态读取失败'), h('p', null, error)));
    }
  }

  diffPane.append(diffHead, diffBody);
  renderAll();
  void loadAll();
}