import { api, errorText } from '../bridge';
import { allAgents, sanitizeAgent } from '../agents';
import { store } from '../store';
import type { AgentPreset, PromptMode, ThemeName } from '../types';
import type { UiContext } from './context';
import { badge, button, h, iconEl } from './dom';
import { terminalManager } from './terminal';

export function renderSettings(container: HTMLElement, ctx: UiContext): void {
  container.innerHTML = '';
  const page = h('div', { class: 'page settings-page' });
  const paths = store.paths;

  const head = h(
    'div',
    { class: 'settings-head' },
    h(
      'div',
      null,
      h('span', { class: 'overline' }, 'PREFERENCES'),
      h('h1', null, '设置'),
      h('p', null, '界面、字体、智能体与环境配置。全部保存在一个可备份、可同步的 JSON 文件里。'),
    ),
    button('返回 Mission Control', { icon: 'panel', variant: 'outline', size: 'md', onClick: () => ctx.openHome() }),
  );
  page.appendChild(head);

  // 01 Appearance
  const appearance = section('01', '外观与编辑器', [
    h(
      'div',
      { class: 'settings-grid' },
      h(
        'div',
        { class: 'setting-card full' },
        h('div', { class: 'setting-label' }, '界面主题'),
        h('div', { class: 'setting-desc' }, 'Carbon 是接近印刷油墨的深色工业主题；Porcelain 是暖纸色的浅色主题。终端始终保持深色以维持 ANSI 配色对比。'),
        h(
          'div',
          { class: 'theme-picker' },
          themeOption('carbon', 'Carbon', 'DARK · INK & VERMILION', store.state.settings.theme === 'carbon', () => {
            store.applyTheme('carbon');
            store.emit();
          }),
          themeOption('porcelain', 'Porcelain', 'LIGHT · PAPER & VERMILION', store.state.settings.theme === 'porcelain', () => {
            store.applyTheme('porcelain');
            store.emit();
          }),
        ),
      ),
      h(
        'div',
        { class: 'setting-card' },
        settingRow(
          '终端字号',
          'xterm.js 渲染的 PTY 终端字体大小，立即生效。',
          rangeControl(store.state.settings.terminalFontSize, 10, 22, (value) => {
            store.state.settings.terminalFontSize = value;
            terminalManager.setFontSize(value);
            store.persist();
          }),
        ),
        settingRow(
          '编辑器字号',
          'CodeMirror 6 编辑器正文字号，下次打开 Files 标签页生效。',
          rangeControl(store.state.settings.editorFontSize, 10, 22, (value) => {
            store.state.settings.editorFontSize = value;
            store.persist();
          }),
        ),
      ),
      h(
        'div',
        { class: 'setting-card' },
        settingRow(
          '启动时发送任务说明',
          '对于支持 stdin 的智能体（OpenCode、Aider 等），终端就绪后自动把 Brief 写入输入。基于参数的智能体（Claude Code、Codex）在启动时已传入。',
          toggle(store.state.settings.autoSendBrief, (on) => {
            store.state.settings.autoSendBrief = on;
            store.persist();
            store.emit();
          }),
        ),
        settingRow(
          '浅色主题的编辑器配色',
          'Files 标签页的 CodeMirror 主题会根据当前主题自动切换高亮调色板。',
          badge(store.state.settings.theme === 'carbon' ? 'Carbon tokens' : 'Porcelain tokens', 'outline'),
        ),
      ),
    ),
  ]);
  page.appendChild(appearance);

  // 02 Agents
  const agents = allAgents(store.state.settings.customAgents);
  const agentRows = h('div', { class: 'agent-config-list' });
  agentRows.appendChild(
    h(
      'div',
      { class: 'agent-config-row head' },
      h('span', null, 'AGENT'),
      h('span', null, 'PROGRAM'),
      h('span', null, 'ARGS / MODE'),
      h('span', null, 'STATUS'),
      h('span', null, ''),
    ),
  );
  for (const a of agents) {
    const found = a.id === 'shell' || Boolean(store.detected[a.program]);
    const isCustom = Boolean(a.custom);
    agentRows.appendChild(
      h(
        'div',
        { class: 'agent-config-row', title: a.tagline },
        h(
          'span',
          { class: 'agent-name-cell' },
          h('span', { class: 'agent-glyph', style: `background:${a.color}; ${found ? '' : 'opacity:.35'}` }),
          h('span', null, a.name),
        ),
        h('span', { class: 'mono' }, a.id === 'shell' ? paths?.shell ?? 'shell' : a.program),
        h('span', { class: 'mono' }, `${a.args.join(' ') || '—'} · ${modeLabel(a.promptMode)}`),
        found ? badge('READY', 'green') : badge('MISSING', 'outline'),
        isCustom
          ? button('', {
              icon: 'trash',
              variant: 'quiet',
              size: 'sm',
              title: '删除自定义智能体',
              onClick: () => {
                store.update((s) => {
                  s.settings.customAgents = s.settings.customAgents.filter((x) => x.id !== a.id);
                });
                void store.refreshAgents();
                store.toast('info', '已删除自定义智能体', a.name);
              },
            })
          : h('span'),
      ),
    );
  }

  const nameInput = h('input', { class: 'field-input', placeholder: '名称，例如 My Agent', spellcheck: false });
  const programInput = h('input', { class: 'field-input', placeholder: '命令，例如 my-agent', spellcheck: false });
  const argsInput = h('input', { class: 'field-input', placeholder: '参数，例如 --model fast', spellcheck: false });
  const modeSelect = h(
    'select',
    { class: 'field-select' },
    h('option', { value: 'stdin' }, 'stdin 发送 Brief'),
    h('option', { value: 'arg' }, '作为参数传入 Brief'),
    h('option', { value: 'none' }, '不发送 Brief'),
  );
  const addAgentBtn = button('添加', {
    icon: 'plus',
    variant: 'outline',
    size: 'md',
    onClick: () => {
      const name = nameInput.value.trim();
      const program = programInput.value.trim();
      if (!name || !program) {
        store.toast('warn', '请填写名称和命令');
        return;
      }
      const id = `custom-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-') || Date.now().toString(36)}`;
      const preset = sanitizeAgent({
        id,
        name,
        program,
        args: argsInput.value.trim() ? argsInput.value.trim().match(/(?:[^\s"']+|"[^"]*"|'[^']*')+/g)?.map((x) => x.replace(/^["']|["']$/g, '')) ?? [] : [],
        promptMode: modeSelect.value as PromptMode,
        color: '#f2b544',
        tagline: `${program} (custom)`,
      });
      store.update((s) => {
        s.settings.customAgents = [...s.settings.customAgents.filter((x) => x.id !== id), preset];
      });
      void store.refreshAgents();
      store.toast('success', '已添加自定义智能体', `${name} · ${program}`);
    },
  });
  const customForm = h(
    'div',
    { class: 'custom-agent-form' },
    nameInput,
    programInput,
    argsInput,
    modeSelect,
    addAgentBtn,
  );
  const agentsCard = h(
    'div',
    { class: 'setting-card full' },
    agentRows,
    h('div', { class: 'setting-desc', style: 'margin-top:12px' }, 'READY 表示在系统 PATH 中找到了对应命令。若某个 CLI 显示 MISSING，请先在终端安装并用它自己的登录方式完成认证；Nova ADE 不代替你保存任何模型 API Key。'),
    h('span', { class: 'overline', style: 'display:block; margin-top:14px' }, 'ADD CUSTOM AGENT'),
    customForm,
  );
  page.appendChild(section('02', '智能体与 CLI 命令', [agentsCard]));

  // 03 Configuration
  const worktreeInput = h('input', {
    class: 'field-input mono',
    value: store.state.settings.worktreeRoot,
    spellcheck: false,
    style: 'margin-top:7px; font-size:11px',
  });
  const applyRootBtn = button('应用', {
    icon: 'check',
    variant: 'outline',
    size: 'sm',
    onClick: () => {
      const value = worktreeInput.value.trim();
      if (!value) {
        store.toast('warn', 'Worktree 根目录不能为空');
        return;
      }
      store.update((s) => {
        s.settings.worktreeRoot = value;
      });
      store.toast('success', '已更新 Worktree 根目录', '仅对之后新建的会话生效');
    },
  });
  const configCard = h(
    'div',
    { class: 'setting-card full' },
    h('div', { class: 'setting-label' }, '配置文件'),
    h('div', { class: 'setting-desc' }, '所有设置、仓库列表与会话元数据都保存在一个 JSON 文件中。把它放进你的同步盘或 Git 私有仓库，即可在多台设备之间备份和同步（worktree 目录本身不参与同步）。'),
    h('div', { class: 'path-box' }, iconEl('brief', 13), h('span', null, paths?.configFile ?? '~/.nova-ade/config.json'), button('', { icon: 'copy', variant: 'quiet', size: 'sm', title: '复制配置路径', onClick: () => void ctx.copy(paths?.configFile ?? '', '配置路径') })),
    h(
      'div',
      { class: 'btn-row' },
      button('立即保存配置', {
        icon: 'save',
        variant: 'primary',
        size: 'sm',
        onClick: async () => {
          await store.flush();
          store.toast('success', '配置已写入 JSON', paths?.configFile);
        },
      }),
      button('打开配置文件夹', {
        icon: 'folder-open',
        variant: 'outline',
        size: 'sm',
        onClick: () => void api.openExplorer(paths?.configDir ?? '').catch((e) => store.toast('error', '打开失败', errorText(e))),
      }),
      button('复制配置 JSON', {
        icon: 'copy',
        variant: 'outline',
        size: 'sm',
        onClick: () => void ctx.copy(JSON.stringify(store.state, null, 2), '完整配置 JSON'),
      }),
    ),
    h('div', { style: 'margin-top:16px; padding-top:14px; border-top:1px solid var(--border)' },
      h('div', { class: 'setting-label' }, 'Worktree 根目录'),
      h('div', { class: 'setting-desc' }, '每个会话的工作区创建在 <root>/<仓库名>/<会话 id>。可指向空间充足的其他磁盘。'),
      h('div', { style: 'display:flex; gap:8px; align-items:center' }, worktreeInput, applyRootBtn),
    ),
  );
  page.appendChild(section('03', '配置与同步', [configCard]));

  // 04 Shortcuts
  const shortcuts: [string, string][] = [
    ['Ctrl + N', '新建隔离会话'],
    ['Ctrl + K', '打开命令面板'],
    ['Ctrl + ,', '打开设置'],
    ['Alt + 1 / 2 / 3 / 4', '切换 Terminal / Changes / Files / Brief'],
    ['Ctrl + S', '保存当前编辑文件'],
    ['Ctrl + Enter', '在 Changes 中提交已暂存更改'],
    ['Esc', '关闭弹窗 / 命令面板'],
  ];
  const shortcutCard = h(
    'div',
    { class: 'setting-card full', style: 'padding:0' },
    ...shortcuts.map(([keys, desc]) =>
      h(
        'div',
        { class: 'setting-row', style: 'padding:9px 16px' },
        h('span', { style: 'font-size:12.5px' }, desc),
        h('span', { class: 'kbd' }, keys),
      ),
    ),
  );
  page.appendChild(section('04', '键盘快捷键', [shortcutCard]));

  // 05 About
  const about = h(
    'div',
    { class: 'settings-section' },
    h('div', { class: 'settings-section-head' }, h('span', { class: 'index' }, '05'), h('h2', null, '关于 Nova ADE')),
    h(
      'div',
      { class: 'about-grid' },
      aboutCell('VERSION', `Nova ADE ${paths?.version ?? '3.0.0'}`),
      aboutCell('RUNTIME', 'Tauri 2 · Rust · WebView2'),
      aboutCell('FRONTEND', 'Vite · TypeScript · CodeMirror 6 · xterm.js'),
      aboutCell('SHELL', paths?.shell ?? 'powershell'),
      aboutCell('PLATFORM', paths?.platform ?? 'windows'),
      aboutCell('CONFIG', '~/.nova-ade/config.json'),
    ),
  );
  page.appendChild(about);

  container.appendChild(h('div', { class: 'view-scroll' }, page));
}

function section(index: string, title: string, children: HTMLElement[]): HTMLElement {
  return h(
    'section',
    { class: 'settings-section' },
    h('div', { class: 'settings-section-head' }, h('span', { class: 'index' }, index), h('h2', null, title)),
    ...children,
  );
}

function themeOption(id: ThemeName, name: string, sub: string, active: boolean, onPick: () => void): HTMLElement {
  return h(
    'button',
    { class: `theme-option ${active ? 'is-active' : ''}`, type: 'button', onClick: onPick },
    h(
      'div',
      { class: `theme-preview ${id}` },
      h('div', { class: 'tp-side' }, h('div', { class: 'bar strong', style: 'width:70%' }), h('div', { class: 'bar', style: 'width:90%' }), h('div', { class: 'bar accent', style: 'width:50%' }), h('div', { class: 'bar', style: 'width:80%' })),
      h('div', { class: 'tp-main' }, h('div', { class: 'bar accent', style: 'width:24%; height:5px' }), h('div', { class: 'bar strong', style: 'width:68%; height:7px' }), h('div', { class: 'bar', style: 'width:92%' }), h('div', { class: 'bar', style: 'width:78%' }), h('div', { class: 'bar', style: 'width:56%' })),
    ),
    h('div', { class: 'theme-name' }, name),
    h('div', { class: 'theme-sub' }, sub),
  );
}

function settingRow(label: string, desc: string, control: Node): HTMLElement {
  return h(
    'div',
    { class: 'setting-row' },
    h('div', null, h('div', { class: 'setting-label' }, label), h('div', { class: 'setting-desc' }, desc)),
    control,
  );
}

function rangeControl(value: number, min: number, max: number, onChange: (v: number) => void): HTMLElement {
  const label = h('span', { class: 'range-value' }, `${value} px`);
  const input = h('input', {
    type: 'range',
    min: String(min),
    max: String(max),
    step: '1',
    value: String(value),
    onInput: (e: Event) => {
      const next = Number((e.target as HTMLInputElement).value);
      label.textContent = `${next} px`;
      onChange(next);
    },
  });
  return h('div', { class: 'range-control' }, input, label);
}

function toggle(on: boolean, onChange: (next: boolean) => void): HTMLButtonElement {
  const btn = h('button', {
    class: `toggle ${on ? 'is-on' : ''}`,
    type: 'button',
    role: 'switch',
    'aria-checked': String(on),
    onClick: () => {
      const next = !btn.classList.contains('is-on');
      btn.classList.toggle('is-on', next);
      btn.setAttribute('aria-checked', String(next));
      onChange(next);
    },
  });
  return btn;
}

function modeLabel(mode: PromptMode): string {
  return mode === 'arg' ? 'arg' : mode === 'stdin' ? 'stdin' : 'manual';
}

function aboutCell(k: string, v: string): HTMLElement {
  return h('div', { class: 'about-cell' }, h('div', { class: 'k' }, k), h('div', { class: 'v' }, v));
}