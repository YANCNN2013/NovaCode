import { store } from '../store';
import type { UiContext } from './context';
import { h, iconEl } from './dom';
import type { IconName } from './icons';

interface CommandItem {
  id: string;
  label: string;
  hint: string;
  keys?: string;
  icon: IconName;
  run: () => void;
}

let paletteEl: HTMLElement | null = null;

function ensureRoot(): HTMLElement {
  let root = document.getElementById('palette-root');
  if (!root) {
    root = document.createElement('div');
    root.id = 'palette-root';
    document.body.appendChild(root);
  }
  return root;
}

export function isPaletteOpen(): boolean {
  return Boolean(paletteEl);
}

export function closePalette(): void {
  paletteEl?.remove();
  paletteEl = null;
}

export function openCommandPalette(ctx: UiContext): void {
  closePalette();
  const session = store.session(store.route.sessionId);
  const items: CommandItem[] = [
    { id: 'new', label: '新建隔离会话', hint: '创建 worktree 并启动编码智能体', keys: 'Ctrl N', icon: 'plus', run: () => ctx.newSession() },
    { id: 'new-race', label: '发起同题多跑', hint: '同一个 Brief 同时交给 2–4 个智能体，并行开工后对比择优', icon: 'spark', run: () => ctx.newRace() },
    { id: 'races', label: '打开同题多跑中心', hint: '查看进行中的 Race 与已采纳结果', keys: 'Ctrl Shift R', icon: 'spark', run: () => ctx.openRace() },
    { id: 'home', label: '返回 Mission Control', hint: '任务看板与仓库总览', icon: 'panel', run: () => ctx.openHome() },
    { id: 'settings', label: '打开设置', hint: '主题、智能体、配置文件与快捷键', keys: 'Ctrl ,', icon: 'settings', run: () => ctx.openSettings() },
    { id: 'add-repo', label: '添加 Git 仓库', hint: '接入一个本地仓库作为任务来源', icon: 'folder', run: () => void ctx.addRepo(false) },
    { id: 'detect', label: '重新探测 PATH 中的智能体 CLI', hint: '刷新 Claude Code / Codex / OpenCode 等可用状态', icon: 'refresh', run: () => void store.refreshAgents() },
    { id: 'theme-carbon', label: '切换主题：Carbon', hint: '深色油墨工业主题', icon: 'spark', run: () => { store.applyTheme('carbon'); store.emit(); } },
    { id: 'theme-porcelain', label: '切换主题：Porcelain', hint: '暖纸色浅色主题', icon: 'spark', run: () => { store.applyTheme('porcelain'); store.emit(); } },
    { id: 'copy-config', label: '复制配置文件路径', hint: store.paths?.configFile ?? 'config.json', icon: 'copy', run: () => void ctx.copy(store.paths?.configFile ?? '', '配置路径') },
  ];
  if (session) {
    items.unshift(
      { id: 'tab-terminal', label: '会话：Terminal', hint: `${session.agentName} 交互终端`, keys: 'Alt 1', icon: 'terminal', run: () => ctx.openTab('terminal') },
      { id: 'tab-changes', label: '会话：Changes', hint: '审阅 Diff、暂存与提交', keys: 'Alt 2', icon: 'diff', run: () => ctx.openTab('changes') },
      { id: 'tab-files', label: '会话：Files', hint: '浏览与编辑 worktree 文件', keys: 'Alt 3', icon: 'files', run: () => ctx.openTab('files') },
      { id: 'tab-brief', label: '会话：Brief', hint: '任务说明与智能体交接', keys: 'Alt 4', icon: 'brief', run: () => ctx.openTab('brief') },
      { id: 'merge', label: '审阅并合并当前会话', hint: `${session.branch} → ${session.baseBranch}`, icon: 'merge', run: () => ctx.openMerge(session) },
    );
  }

  let filtered = items;
  let activeIndex = 0;

  const input = h('input', {
    class: 'palette-input',
    placeholder: '输入命令或搜索…',
    spellcheck: false,
  });
  const list = h('div', { class: 'palette-list' });
  const overlay = h('div', { class: 'palette-overlay' });
  const box = h(
    'div',
    { class: 'palette-box', role: 'dialog', 'aria-modal': 'true' },
    h('div', { class: 'palette-search' }, iconEl('search', 16), input, h('span', { class: 'kbd' }, 'Esc')),
    list,
  );
  overlay.appendChild(box);
  ensureRoot().appendChild(overlay);
  paletteEl = overlay;

  const execute = (item: CommandItem) => {
    closePalette();
    window.setTimeout(() => item.run(), 0);
  };

  const renderList = () => {
    list.innerHTML = '';
    if (!filtered.length) {
      list.appendChild(h('div', { class: 'palette-empty' }, '没有匹配的命令'));
      return;
    }
    filtered.forEach((item, i) => {
      list.appendChild(
        h(
          'button',
          {
            class: `palette-item ${i === activeIndex ? 'is-active' : ''}`,
            type: 'button',
            onMouseDown: (e: MouseEvent) => {
              e.preventDefault();
              execute(item);
            },
            onMouseEnter: () => {
              activeIndex = i;
              renderList();
            },
          },
          h('span', { class: 'p-icon' }, iconEl(item.icon, 15)),
          h('span', { class: 'p-main' }, h('span', { class: 'p-label' }, item.label), h('span', { class: 'p-hint' }, item.hint)),
          item.keys ? h('span', { class: 'kbd' }, item.keys) : null,
        ),
      );
    });
  };

  const update = () => {
    const q = input.value.trim().toLowerCase();
    filtered = !q
      ? items
      : items.filter((it) => `${it.label} ${it.hint} ${it.keys ?? ''} ${it.id}`.toLowerCase().includes(q));
    activeIndex = Math.min(activeIndex, Math.max(0, filtered.length - 1));
    renderList();
  };

  input.addEventListener('input', () => {
    activeIndex = 0;
    update();
  });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      closePalette();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      activeIndex = Math.min(filtered.length - 1, activeIndex + 1);
      renderList();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      activeIndex = Math.max(0, activeIndex - 1);
      renderList();
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (filtered[activeIndex]) execute(filtered[activeIndex]);
    }
  });
  overlay.addEventListener('mousedown', (e) => {
    if (e.target === overlay) closePalette();
  });

  update();
  window.setTimeout(() => input.focus(), 20);
}