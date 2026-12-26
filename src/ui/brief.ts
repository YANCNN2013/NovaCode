import { api, errorText } from '../bridge';
import { store } from '../store';
import type { Session } from '../types';
import { button, h, iconEl, relativeTime } from './dom';
import type { UiContext } from './context';
import { formatCommand } from './terminal';

export function mountBriefTab(container: HTMLElement, session: Session, ctx: UiContext): () => void {
  container.innerHTML = '';
  let saveTimer: number | null = null;
  let titleTimer: number | null = null;

  const note = h('div', { class: 'brief-save-hint' }, iconEl('check', 11), '自动保存到 config.json');

  const titleInput = h('input', {
    class: 'brief-title-input',
    value: session.title,
    placeholder: '任务标题',
    spellcheck: false,
    onInput: (e: Event) => {
      const value = (e.target as HTMLInputElement).value;
      if (titleTimer !== null) window.clearTimeout(titleTimer);
      titleTimer = window.setTimeout(() => {
        store.update((s) => {
          const target = s.sessions.find((x) => x.id === session.id);
          if (target) {
            target.title = value.trim() || '未命名任务';
            target.updatedAt = Date.now();
            session.title = target.title;
          }
        }, { silent: true });
        ctx.refreshSidebar();
        markSaved();
      }, 420);
    },
  });

  const briefArea = h('textarea', {
    class: 'brief-area',
    value: session.brief,
    placeholder: '描述任务目标、约束条件、验收标准与需要运行的测试…\n\n这段内容会作为任务说明保存，并可在启动智能体时作为初始提示传入。',
    spellcheck: false,
    onInput: (e: Event) => {
      const value = (e.target as HTMLTextAreaElement).value;
      if (saveTimer !== null) window.clearTimeout(saveTimer);
      saveTimer = window.setTimeout(() => {
        store.update((s) => {
          const target = s.sessions.find((x) => x.id === session.id);
          if (target) {
            target.brief = value;
            target.updatedAt = Date.now();
            session.brief = value;
          }
        }, { silent: true });
        markSaved();
      }, 450);
    },
  });

  function markSaved(): void {
    note.innerHTML = '';
    note.append(iconEl('check', 11), `已自动保存 · ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`);
  }

  const main = h(
    'div',
    { class: 'brief-main' },
    h('span', { class: 'overline' }, 'TASK BRIEF / 任务说明'),
    titleInput,
    briefArea,
    note,
  );

  const command = formatCommand(session.program, session.args);
  const handoff = h(
    'div',
    { class: 'handoff-card' },
    h('span', { class: 'overline' }, 'AGENT HANDOFF'),
    h(
      'div',
      { class: 'handoff-agent' },
      h('span', { class: 'agent-glyph', style: `background:${agentColor(session.agentId)}` }),
      session.agentName,
    ),
    h('div', { class: 'handoff-cmd', title: command }, command),
    button('复制任务说明', {
      icon: 'copy',
      variant: 'primary',
      size: 'md',
      onClick: () => void ctx.copy(briefArea.value, '任务说明'),
    }),
    button('打开终端继续操作', {
      icon: 'terminal',
      variant: 'outline',
      size: 'md',
      onClick: () => ctx.openTab('terminal'),
    }),
    h(
      'div',
      { class: 'handoff-note' },
      session.promptMode === 'arg'
        ? '启动时任务说明已作为命令行参数传给智能体；后续对话可直接在 Terminal 或底部输入框发送。'
        : session.promptMode === 'stdin'
          ? '启动后会自动把任务说明写入终端输入（可在设置中关闭）。也可以在 Terminal 底部输入框再次发送。'
          : '当前是原始 Shell 会话，任务说明不会自动执行，请复制后按需粘贴。',
    ),
  );

  const agents = h('div', { class: 'context-card' });
  agents.innerHTML = `<span class="overline">WORKTREE CONTEXT</span>
    <div style="margin-bottom:8px">每个会话独占一个 <code>git worktree</code> 与分支，互不干扰；主仓库检出保持不动。</div>
    <div style="font-family:var(--font-mono);font-size:10px;color:var(--text-2);word-break:break-all;margin-bottom:9px">${escapeHtml(session.worktreePath)}</div>`;
  const contextActions = h(
    'div',
    { class: 'btn-row' },
    button('复制路径', {
      icon: 'copy',
      variant: 'ghost',
      size: 'sm',
      onClick: () => void ctx.copy(session.worktreePath, 'Worktree 路径'),
    }),
    button('打开目录', {
      icon: 'external',
      variant: 'ghost',
      size: 'sm',
      onClick: () => void api.openExplorer(session.worktreePath).catch((e) => store.toast('error', '无法打开目录', errorText(e))),
    }),
  );
  agents.appendChild(contextActions);

  const agentsMd = h('div', { class: 'context-card', style: 'display:none' });

  const side = h('div', { class: 'brief-side' }, handoff, agents, agentsMd);
  const sheet = h('div', { class: 'brief-sheet' }, main, side);
  const layout = h('div', { class: 'brief-layout' }, sheet);
  container.appendChild(layout);

  void api
    .readFile(`${session.worktreePath}/AGENTS.md`)
    .then((text) => {
      agentsMd.style.display = 'block';
      agentsMd.innerHTML = '<span class="overline">AGENTS.md · PROJECT CONTEXT</span>';
      const pre = h('pre', {
        style:
          'font-family:var(--font-mono);font-size:10px;line-height:1.6;color:var(--text-2);white-space:pre-wrap;max-height:150px;overflow:auto;margin-top:4px',
      });
      pre.textContent = text.length > 1400 ? `${text.slice(0, 1400)}…` : text;
      agentsMd.appendChild(pre);
    })
    .catch(() => {
      // No AGENTS.md in this worktree — show a helpful hint instead.
      agentsMd.style.display = 'block';
      agentsMd.innerHTML = `<span class="overline">AGENTS.md · PROJECT CONTEXT</span>
        <div style="margin-top:2px">工作区里还没有 <code>AGENTS.md</code>。在仓库根目录添加它，可以让所有编码智能体共享项目约定、测试命令与代码风格。</div>`;
    });

  return () => {
    if (saveTimer !== null) window.clearTimeout(saveTimer);
    if (titleTimer !== null) window.clearTimeout(titleTimer);
  };
}

function agentColor(agentId: string): string {
  const colors: Record<string, string> = {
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
  return colors[agentId] ?? '#f2b544';
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}