import { escapeHtml } from './utils.js';
import { THEMES } from '../editor/monaco.js';
import { logoSvg } from '../ui/logo.js';
import { t } from './i18n.js';

function isMacPlatform() {
  return Boolean(window.nova?.isMac);
}

function comboDisplay(combo, isMac) {
  const keyNames = {
    Backquote: '`', Minus: '-', Equal: '=', Backslash: '\\', Slash: '/', Comma: ',', Period: '.',
    BracketLeft: '[', BracketRight: ']', Tab: 'Tab', Enter: 'Enter', Space: 'Space',
    ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Escape: 'Esc'
  };
  const key = (tok) => {
    if (keyNames[tok]) return keyNames[tok];
    if (/^Key[A-Z]$/.test(tok)) return tok.slice(3);
    if (/^Digit[0-9]$/.test(tok)) return tok.slice(5);
    return tok;
  };
  return String(combo).split('+').map((tok) => {
    if (tok === 'Mod') return isMac ? '⌘' : 'Ctrl';
    if (tok === 'Shift') return isMac ? '⇧' : 'Shift';
    if (tok === 'Alt') return isMac ? '⌥' : 'Alt';
    return key(tok);
  }).join('+');
}

export function createCommands(ctx) {
  const api = window.nova;
  const isMac = isMacPlatform();
  const registry = new Map();
  const order = [];

  function register(def) {
    registry.set(def.id, def);
    order.push(def);
    return def;
  }

  function trigger(actionId) {
    const ed = ctx.editor?.getActiveEditor?.();
    if (!ed) return false;
    try { ed.trigger('nova', actionId, null); ed.focus(); return true; } catch (_) { return false; }
  }

  function requireEditor(hint = '请先打开一个代码文件') {
    const entry = ctx.editor?.getActiveFileEntry?.();
    if (!entry) { ctx.overlays.toast(hint, 'info', { timeout: 1800, record: false }); return null; }
    return entry;
  }

  /* ----------------------------- File / workspace ----------------------------- */
  register({
    id: 'file.new', title: '新建文件', category: '文件', icon: 'FilePlus2', key: comboDisplay('Mod+KeyN', isMac),
    run: () => { ctx.editor.openUntitled(); }
  });
  register({
    id: 'file.open', title: '打开文件…', category: '文件', icon: 'FolderOpen', key: comboDisplay('Mod+KeyO', isMac),
    run: async () => {
      const p = await api.dialog.openFile();
      if (p) await ctx.editor.openFile(p, { preview: false });
    }
  });
  register({
    id: 'workspace.openFolderDialog', title: '打开文件夹…', category: '文件', icon: 'FolderOpen', key: comboDisplay('Mod+Shift+KeyO', isMac),
    run: () => ctx.workspace.openFolderDialog()
  });
  register({
    id: 'workspace.openDemo', title: '打开示例项目', category: '文件', icon: 'Rocket',
    run: () => ctx.workspace.openDemo()
  });
  register({
    id: 'workspace.closeFolder', title: '关闭文件夹', category: '文件', icon: 'FolderMinus',
    run: () => ctx.workspace.closeFolder()
  });
  register({
    id: 'file.save', title: '保存', category: '文件', icon: 'Save', key: comboDisplay('Mod+KeyS', isMac),
    run: () => ctx.editor.saveActive()
  });
  register({
    id: 'file.saveAs', title: '另存为…', category: '文件', icon: 'Save', key: comboDisplay('Mod+Shift+KeyS', isMac),
    run: () => ctx.editor.saveActive({ saveAs: true })
  });
  register({
    id: 'file.saveAll', title: '全部保存', category: '文件', icon: 'Save', key: comboDisplay('Mod+Alt+KeyS', isMac),
    run: () => ctx.editor.saveAll()
  });
  register({
    id: 'file.closeTab', title: '关闭编辑器', category: '文件', icon: 'X', key: comboDisplay('Mod+KeyW', isMac),
    run: () => ctx.editor.closeActiveTab()
  });
  register({
    id: 'file.closeAll', title: '关闭所有编辑器', category: '文件', icon: 'X',
    run: () => ctx.editor.closeAllTabs()
  });
  register({
    id: 'app.settings', title: '打开设置', category: '首选项', icon: 'Settings', key: comboDisplay('Mod+Comma', isMac),
    run: () => ctx.editor.openSettings()
  });

  /* ----------------------------- Edit / selection ----------------------------- */
  register({
    id: 'edit.undo', title: '撤销', category: '编辑', icon: 'Undo2', key: comboDisplay('Mod+KeyZ', isMac),
    run: () => trigger('undo')
  });
  register({
    id: 'edit.redo', title: '重做', category: '编辑', icon: 'Redo2', key: 'Ctrl+Y',
    run: () => trigger('redo')
  });
  register({
    id: 'edit.find', title: '查找', category: '编辑', icon: 'Search', key: comboDisplay('Mod+KeyF', isMac), hidden: true,
    run: () => trigger('actions.find')
  });
  register({
    id: 'edit.replace', title: '替换', category: '编辑', icon: 'Replace', key: comboDisplay('Mod+KeyH', isMac),
    run: () => trigger('editor.action.startFindReplaceAction')
  });
  register({
    id: 'edit.toggleComment', title: '切换行注释', category: '编辑', icon: 'AlignLeft', key: comboDisplay('Mod+Slash', isMac), hidden: true,
    run: () => trigger('editor.action.commentLine')
  });
  register({
    id: 'edit.format', title: '格式化文档', category: '编辑', icon: 'AlignLeft', key: 'Shift+Alt+F',
    run: () => ctx.editor.formatActive()
  });
  register({
    id: 'selection.addCursorAbove', title: '向上添加光标', category: '选择', icon: 'MousePointer2', key: comboDisplay('Mod+Alt+ArrowUp', isMac), hidden: true,
    run: () => trigger('editor.action.insertCursorAbove')
  });
  register({
    id: 'selection.addCursorBelow', title: '向下添加光标', category: '选择', icon: 'MousePointer2', key: comboDisplay('Mod+Alt+ArrowDown', isMac), hidden: true,
    run: () => trigger('editor.action.insertCursorBelow')
  });
  register({
    id: 'selection.addNextOccurrence', title: '添加下一个匹配项', category: '选择', icon: 'MousePointer2', key: comboDisplay('Mod+KeyD', isMac),
    run: () => trigger('editor.action.addSelectionToNextFindMatch')
  });
  register({
    id: 'selection.selectAllOccurrences', title: '选择所有匹配项', category: '选择', icon: 'MousePointer2',
    run: () => trigger('editor.action.selectHighlights')
  });

  /* ----------------------------- Go ------------------------------------------ */
  register({
    id: 'go.line.prompt', title: '转到行/列…', category: '转到', icon: 'Hash', key: comboDisplay('Mod+KeyG', isMac),
    run: () => ctx.palette.openFiles(':')
  });
  register({
    id: 'go.line', title: '转到指定行', category: '转到', icon: 'Hash', hidden: true,
    run: async (args = {}) => {
      const entry = requireEditor('请先打开一个文件，再跳转到指定行');
      if (!entry) return;
      const line = Math.max(1, Math.round(Number(args.line) || 1));
      const column = Math.max(1, Math.round(Number(args.column) || 1));
      await ctx.editor.revealLocation(entry.path, { line, column, focus: true });
    }
  });
  register({
    id: 'go.symbol', title: '转到文件中的符号…', category: '转到', icon: 'ListTree', key: 'Ctrl+Shift+O',
    run: async () => {
      const entry = requireEditor('请先打开一个代码文件，再查找符号');
      if (!entry) return;
      const symbols = collectSymbols(entry);
      if (!symbols.length) {
        ctx.overlays.toast('当前文件中没有识别到函数、类或类型定义', 'info', { timeout: 1800, record: false });
        return;
      }
      const pick = await ctx.palette.quickPick({
        title: '转到符号',
        placeholder: '按名称筛选文件中的函数、类与类型…',
        items: symbols.map((sym) => ({
          label: sym.name, description: `第 ${sym.line} 行`, detail: sym.kind, icon: 'CircleDot',
          value: { line: sym.line, column: sym.column }
        }))
      });
      if (pick && pick.value) await execute('go.line', pick.value);
    }
  });
  register({
    id: 'go.nextProblem', title: '下一个问题', category: '转到', icon: 'AlertTriangle', key: 'F8', hidden: true,
    run: () => goProblem(1)
  });
  register({
    id: 'go.prevProblem', title: '上一个问题', category: '转到', icon: 'AlertTriangle', key: 'Shift+F8', hidden: true,
    run: () => goProblem(-1)
  });

  function collectSymbols(entry) {
    const out = [];
    const seen = new Set();
    const patterns = [
      [/^\s*(?:export\s+)?(?:default\s+)?(?:async\s+)?function\s*\*?\s*([A-Za-z_$][\w$]*)/, '函数'],
      [/^\s*(?:export\s+)?(?:default\s+)?(?:abstract\s+)?class\s+([A-Za-z_$][\w$]*)/, '类'],
      [/^\s*(?:export\s+)?(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?(?:\([^)]*\)|[A-Za-z_$][\w$]*)\s*=>/, '函数'],
      [/^\s*(?:export\s+)?(?:interface|type|enum)\s+([A-Za-z_$][\w$]*)/, '类型'],
      [/^\s*(?:async\s+)?def\s+([A-Za-z_]\w*)\s*\(/, '函数'],
      [/^\s*class\s+([A-Za-z_]\w*)/, '类'],
      [/^\s*(?:pub\s+)?(?:async\s+)?fn\s+([A-Za-z_]\w*)/, '函数'],
      [/^\s*func\s+(?:\([^)]*\)\s*)?([A-Za-z_]\w*)\s*\(/, '函数'],
      [/^\s*(?:public|private|protected|static|final|abstract|synchronized|\s)+[\w<>\[\],.?]+\s+([A-Za-z_]\w*)\s*\([^;]*\)\s*\{/, '方法'],
      [/^\s*([A-Za-z_$][\w$]*)\s*\([^;]*\)\s*\{\s*$/, '方法']
    ];
    let lines = [];
    try { lines = entry.model.getValue().split('\n'); } catch (_) { lines = []; }
    for (let i = 0; i < lines.length && out.length < 300; i++) {
      const line = lines[i];
      if (line.length > 240) continue;
      for (const [re, kind] of patterns) {
        const m = re.exec(line);
        if (m && m[1] && !['if', 'for', 'while', 'switch', 'catch', 'function', 'return', 'else'].includes(m[1])) {
          const key = `${i + 1}:${m[1]}`;
          if (!seen.has(key)) {
            seen.add(key);
            out.push({ name: m[1], kind, line: i + 1, column: Math.max(1, line.indexOf(m[1]) + 1) });
          }
          break;
        }
      }
    }
    return out;
  }

  async function goProblem(dir) {
    const list = [...(ctx.state.problems || [])];
    if (!list.length) {
      ctx.overlays.toast('工作区中没有问题', 'info', { timeout: 1400, record: false });
      return;
    }
    const entry = ctx.editor.getActiveFileEntry();
    const ed = ctx.editor.getActiveEditor();
    const curLine = ed?.getPosition?.()?.lineNumber || 0;
    let idx = -1;
    if (entry) idx = list.findIndex((p) => p.path === entry.path && p.line > curLine);
    if (dir < 0) {
      if (entry) {
        for (let i = list.length - 1; i >= 0; i--) {
          if (list[i].path === entry.path && list[i].line < curLine) { idx = i; break; }
          if (idx === -1 && list[i].path === entry.path && list[i].line === curLine) idx = -2;
        }
        if (idx === -1) {
          for (let i = list.length - 1; i >= 0; i--) {
            if (list[i].path === entry.path) { idx = i; break; }
          }
        }
      }
      if (idx < 0) idx = list.length - 1;
    } else if (idx < 0) {
      idx = 0;
    }
    const p = list[idx];
    if (!p) return;
    await ctx.editor.revealLocation(p.path, { line: p.line, column: p.column || 1, endColumn: p.endColumn || undefined, focus: true });
  }

  /* ----------------------------- View / layout ----------------------------- */
  register({
    id: 'view.commandPalette', title: '显示所有命令', category: '查看', icon: 'Command', key: comboDisplay('Mod+Shift+KeyP', isMac),
    run: () => ctx.palette.openCommands()
  });
  register({
    id: 'view.quickOpen', title: '快速打开文件…', category: '查看', icon: 'Search', key: `${comboDisplay('Mod+KeyP', isMac)} / ${comboDisplay('Mod+KeyE', isMac)}`,
    run: () => ctx.palette.openFiles()
  });
  register({
    id: 'view.toggleSidebar', title: '切换侧边栏', category: '查看', icon: 'PanelLeft', key: comboDisplay('Mod+KeyB', isMac),
    run: () => ctx.sidebar.setHidden(!ctx.sidebar.isHidden())
  });
  register({
    id: 'view.togglePanel', title: '切换面板', category: '查看', icon: 'PanelBottom', key: comboDisplay('Mod+KeyJ', isMac),
    run: () => ctx.panel.toggleVisible()
  });
  register({
    id: 'view.maximizePanel', title: '最大化面板 / 还原', category: '查看', icon: 'Maximize2',
    run: () => { if (ctx.panel.isVisible()) ctx.panel.toggleMaximized(); else ctx.panel.show('terminal'); }
  });
  register({
    id: 'view.splitEditor', title: '向右拆分编辑器', category: '查看', icon: 'SplitSquareHorizontal', key: comboDisplay('Mod+Backslash', isMac),
    run: () => ctx.editor.splitEditor()
  });
  register({
    id: 'view.closeSplit', title: '关闭拆分编辑器', category: '查看', icon: 'SplitSquareHorizontal', hidden: true,
    run: () => ctx.editor.closeSplit()
  });
  register({
    id: 'view.showExplorer', title: '显示资源管理器', category: '查看', icon: 'Files', key: comboDisplay('Mod+Shift+KeyE', isMac), hidden: true,
    run: () => ctx.sidebar.toggle('explorer')
  });
  register({
    id: 'view.showSearch', title: '显示搜索', category: '查看', icon: 'Search', key: comboDisplay('Mod+Shift+KeyF', isMac), hidden: true,
    run: () => ctx.sidebar.toggle('search')
  });
  register({
    id: 'view.showScm', title: '显示源代码管理', category: '查看', icon: 'GitBranch', key: comboDisplay('Mod+Shift+KeyG', isMac), hidden: true,
    run: () => ctx.sidebar.toggle('scm')
  });
  register({
    id: 'view.showRun', title: '显示运行和调试', category: '查看', icon: 'Play', key: comboDisplay('Mod+Shift+KeyD', isMac), hidden: true,
    run: () => ctx.sidebar.toggle('run')
  });
  register({
    id: 'view.showExtensions', title: '显示扩展', category: '查看', icon: 'Blocks', key: comboDisplay('Mod+Shift+KeyX', isMac), hidden: true,
    run: () => ctx.sidebar.toggle('extensions')
  });
  register({
    id: 'view.showTasks', title: '显示 ADE 任务', category: '查看', icon: 'Bot', key: comboDisplay('Mod+Shift+KeyT', isMac),
    run: () => ctx.sidebar.toggle('tasks')
  });
  register({
    id: 'ade.newTask', title: 'ADE：新建智能体任务', category: 'ADE', icon: 'Bot', key: comboDisplay('Mod+Alt+KeyN', isMac),
    run: () => { ctx.ai?.toggle?.(true); ctx.ai?.newTask?.(); ctx.ai?.focusInput?.(); }
  });
  register({
    id: 'ade.openConsole', title: 'ADE：聚焦智能体控制台', category: 'ADE', icon: 'MessageSquare', key: comboDisplay('Mod+Shift+KeyA', isMac),
    run: () => { ctx.ai?.toggle?.(true); ctx.ai?.focusInput?.(); }
  });
  register({
    id: 'ai.toggle', title: '切换 Nova ADE 智能体控制台', category: '查看', icon: 'Bot', key: comboDisplay('Mod+Shift+KeyA', isMac),
    run: () => ctx.ai?.toggle?.()
  });

  const themeCommands = [
    { id: 'theme.nova-dark', title: '切换到主题：Nova Dark（深色）', name: 'nova-dark' },
    { id: 'theme.nova-light', title: '切换到主题：Nova Light（浅色）', name: 'nova-light' },
    { id: 'theme.synthwave', title: '切换到主题：Synthwave（霓虹）', name: 'synthwave' }
  ];
  for (const t of themeCommands) {
    register({
      id: t.id, title: t.title, category: '首选项', icon: 'Palette',
      run: async () => {
        const info = THEMES.find((x) => x.id === t.name);
        if (!info) return;
        await ctx.updateSettings({ theme: info.id, accent: info.defaultAccent });
        ctx.overlays.toast(`已切换主题：${info.name}`, 'success', { timeout: 1400, record: false });
      }
    });
  }

  register({
    id: 'workbench.zoomIn', title: '放大界面', category: '查看', icon: 'Maximize2', hidden: true,
    run: () => zoomBy(0.05)
  });
  register({
    id: 'workbench.zoomOut', title: '缩小界面', category: '查看', icon: 'Search', hidden: true,
    run: () => zoomBy(-0.05)
  });
  register({
    id: 'workbench.zoomReset', title: '重置界面缩放', category: '查看', icon: 'Search', hidden: true,
    run: async () => { await ctx.updateSettings({ zoomFactor: 1 }); ctx.overlays.toast('界面缩放已重置为 100%', 'info', { timeout: 1200, record: false }); }
  });
  register({
    id: 'workbench.toggleDevTools', title: '切换开发者工具', category: '帮助', icon: 'Code2', key: comboDisplay('Mod+Shift+KeyI', isMac), hidden: true,
    run: () => api.window.toggleDevTools()
  });
  register({
    id: 'workbench.nextTab', title: '切换到下一个标签页', category: '查看', icon: 'ArrowRight', hidden: true,
    run: () => cycleTab(1)
  });
  register({
    id: 'workbench.prevTab', title: '切换到上一个标签页', category: '查看', icon: 'ArrowLeft', hidden: true,
    run: () => cycleTab(-1)
  });
  register({
    id: 'workbench.focusGroup1', title: '聚焦第一编辑组', category: '查看', icon: 'PanelLeft', hidden: true,
    run: () => focusGroupByIndex(0)
  });
  register({
    id: 'workbench.focusGroup2', title: '聚焦第二编辑组', category: '查看', icon: 'PanelRight', hidden: true,
    run: () => focusGroupByIndex(1)
  });

  async function zoomBy(delta) {
    const cur = Number(ctx.state.settings.zoomFactor) || 1;
    const next = Math.min(1.3, Math.max(0.8, Math.round((cur + delta) * 100) / 100));
    await ctx.updateSettings({ zoomFactor: next });
    ctx.overlays.toast(`界面缩放：${Math.round(next * 100)}%`, 'info', { timeout: 1100, record: false });
  }

  function activeGroup() {
    return ctx.state.groups.find((g) => g.id === ctx.state.activeGroupId) || ctx.state.groups[0];
  }

  function cycleTab(dir) {
    const g = activeGroup();
    if (!g || g.tabs.length < 2) return;
    const idx = Math.max(0, g.tabs.findIndex((t) => t.key === g.active));
    const next = g.tabs[(idx + dir + g.tabs.length) % g.tabs.length];
    if (next) ctx.editor.activateTab(g.id, next.key, { focus: true });
  }

  function focusGroupByIndex(index) {
    const g = ctx.state.groups[index];
    if (!g) return;
    const dom = document.querySelector(`.editor-group[data-group="${g.id}"]`);
    const stack = dom?.querySelector('.editor-stack');
    if (stack) {
      try { stack.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); } catch (_) { /* noop */ }
    }
    if (g.active) {
      ctx.editor.activateTab(g.id, g.active, { focus: true });
      if (ctx.state.activeGroupId !== g.id) ctx.state.activeGroupId = g.id;
    }
    ctx.bus.emit('editor:active');
  }

  /* ----------------------------- Run / debug / terminal ----------------------------- */
  register({
    id: 'run.runFile', title: '运行当前文件', category: '运行', icon: 'CirclePlay', key: 'Ctrl+F5',
    run: () => ctx.runView.runActive()
  });
  register({
    id: 'run.stop', title: '停止运行 / 调试', category: '运行', icon: 'Square', key: 'Shift+F5',
    run: () => ctx.runView.stopRuns()
  });
  register({
    id: 'run.command', title: '运行自定义命令…', category: '运行', icon: 'Terminal',
    run: () => ctx.runView.runCommand()
  });
  register({
    id: 'debug.start', title: '开始调试 / 继续', category: '运行', icon: 'Bug', key: 'F5',
    run: async () => {
      const rs = ctx.runView.getRunState();
      if (rs.debugActive) {
        if (rs.debugPaused) await ctx.runView.debugControl('resume');
        else ctx.overlays.toast('调试会话正在运行中', 'info', { timeout: 1500, record: false });
      } else {
        await ctx.runView.startDebug();
      }
    }
  });
  register({
    id: 'debug.restart', title: '重新启动调试', category: '运行', icon: 'RotateCw', key: 'Ctrl+Shift+F5',
    run: () => ctx.runView.restartDebug()
  });
  register({
    id: 'debug.toggleBreakpoint', title: '切换断点', category: '运行', icon: 'CircleDot', key: 'F9',
    run: () => {
      const entry = ctx.editor.getActiveFileEntry();
      const ed = ctx.editor.getActiveEditor();
      const line = ed?.getPosition?.()?.lineNumber;
      if (!entry || !line) {
        ctx.overlays.toast('请先打开文件并将光标定位到要设置断点的行', 'info', { timeout: 1800, record: false });
        return;
      }
      const added = ctx.runView.toggleBreakpoint(entry.path, line);
      ctx.overlays.toast(`${added ? '已添加断点' : '已移除断点'}：${entry.name} 第 ${line} 行`, 'info', { timeout: 1400, record: false });
    }
  });
  register({
    id: 'debug.pause', title: '暂停调试', category: '运行', icon: 'Pause', key: 'F6', hidden: true,
    run: async () => {
      const rs = ctx.runView.getRunState();
      if (!rs.debugActive) { ctx.overlays.toast('当前没有正在运行的调试会话', 'info', { timeout: 1500, record: false }); return; }
      if (rs.debugPaused) { ctx.overlays.toast('调试已处于暂停状态', 'info', { timeout: 1400, record: false }); return; }
      await ctx.runView.debugControl('pause');
    }
  });
  register({
    id: 'debug.stepOver', title: '单步跳过 (Step Over)', category: '运行', icon: 'StepForward', key: 'F10', hidden: true,
    run: () => ctx.runView.debugControl('stepOver')
  });
  register({
    id: 'debug.stepInto', title: '单步进入 (Step Into)', category: '运行', icon: 'ArrowDownToLine', key: 'F11', hidden: true,
    run: () => ctx.runView.debugControl('stepInto')
  });
  register({
    id: 'debug.stepOut', title: '单步跳出 (Step Out)', category: '运行', icon: 'ArrowUpFromLine', key: 'Shift+F11', hidden: true,
    run: () => ctx.runView.debugControl('stepOut')
  });

  register({
    id: 'terminal.toggle', title: '切换终端面板', category: '终端', icon: 'Terminal', key: comboDisplay('Mod+Backquote', isMac),
    run: () => {
      if (ctx.panel.isVisible() && ctx.panel.getActiveTab() === 'terminal') ctx.panel.setVisible(false);
      else ctx.panel.show('terminal');
    }
  });
  register({
    id: 'terminal.new', title: '新建终端', category: '终端', icon: 'Plus', key: comboDisplay('Mod+Shift+Backquote', isMac),
    run: async () => { ctx.panel.show('terminal'); await ctx.panel.newTerminal(); }
  });
  register({
    id: 'terminal.killActive', title: '终止当前终端', category: '终端', icon: 'Square',
    run: () => {
      ctx.panel.show('terminal');
      ctx.panel.terminal?.killActive?.();
    }
  });

  /* ----------------------------- Help ----------------------------- */
  register({
    id: 'help.shortcuts', title: '键盘快捷键参考', category: '帮助', icon: 'Keyboard',
    run: () => showShortcuts()
  });
  register({
    id: 'help.about', title: '关于 Nova ADE', category: '帮助', icon: 'Info',
    run: () => showAbout()
  });
  register({
    id: 'app.configCenter', title: '打开 JSON 配置中心', category: '首选项', icon: 'Braces',
    run: () => ctx.configCenter?.open?.()
  });
  register({
    id: 'app.exportConfig', title: '导出配置备份…', category: '首选项', icon: 'Download',
    run: () => ctx.configCenter?.exportBackup?.()
  });
  register({
    id: 'app.importConfig', title: '导入配置备份…', category: '首选项', icon: 'Upload',
    run: () => ctx.configCenter?.importBackup?.()
  });
  register({
    id: 'app.configLanguage', title: '切换界面语言…', category: '首选项', icon: 'Languages',
    run: () => ctx.configCenter?.pickLanguage?.()
  });
  register({
    id: 'view.showRemote', title: '显示远程开发', category: '视图', icon: 'Server',
    run: () => ctx.sidebar.show('remote')
  });
  register({
    id: 'remote.focus', title: '远程开发：管理 SSH 主机', category: '远程', icon: 'Server',
    run: () => ctx.sidebar.show('remote')
  });
  register({
    id: 'extensions.installVsix', title: '扩展：安装 VSIX 扩展包…', category: '扩展', icon: 'PackagePlus',
    run: () => ctx.extensionsView?.installVsix?.()
  });

  async function showShortcuts() {
    const rows = [
      ['Ctrl+Shift+P / F1', '打开命令面板'],
      ['Ctrl+P / Ctrl+E', '快速打开文件（输入 :行号 跳转，@ 跳转符号）'],
      ['Ctrl+S / Ctrl+Shift+S / Ctrl+Alt+S', '保存 / 另存为 / 全部保存'],
      ['Ctrl+N / Ctrl+O / Ctrl+W', '新建文件 / 打开文件 / 关闭当前标签'],
      ['Ctrl+B / Ctrl+J / Ctrl+`', '切换侧边栏 / 面板 / 终端'],
      ['Ctrl+Shift+T', 'ADE 任务列表（查看历史任务、状态与回滚）'],
      ['Ctrl+Shift+A', '打开 / 关闭 Nova ADE 智能体控制台'],
      ['Ctrl+Shift+E / F / G / D / X', '资源管理器 / 搜索 / 源代码管理 / 运行调试 / 扩展'],
      ['Ctrl+\\', '拆分编辑器（主区域 / 侧区域）'],
      ['Ctrl+1 / Ctrl+2 / Ctrl+Tab', '聚焦第一 / 第二个编辑组 / 下一个标签'],
      ['Ctrl+, / Ctrl+Shift+O / Ctrl+G', '设置 / 打开文件夹 / 转到行'],
      ['Ctrl+= / Ctrl+- / Ctrl+0', '放大 / 缩小 / 重置缩放'],
      ['F5 / Shift+F5 / Ctrl+Shift+F5', '开始或继续调试 / 停止调试 / 重新启动调试'],
      ['Ctrl+F5 / F6', '运行当前文件 / 暂停调试'],
      ['F9 / F10 / F11 / Shift+F11', '切换断点 / 单步跳过 / 单步进入 / 单步跳出'],
      ['F8 / Shift+F8', '下一个 / 上一个问题'],
      ['Ctrl+F / Ctrl+H', '编辑器内查找 / 替换'],
      ['Shift+Alt+F', '格式化文档'],
      ['Ctrl+Shift+I', '切换开发者工具'],
      ['Ctrl+Shift+`', '新建终端']
    ];
    if (userBindings.length) {
      rows.push(['', '— 自定义（keybindings.json）—']);
      for (const b of userBindings) {
        const cmd = list().find((c) => c.id === b.command);
        rows.push([b.key, `${cmd ? cmd.title : b.command}${b.when ? `（${b.when}）` : ''}`]);
      }
    }
    const html = `<div style="display:grid;grid-template-columns:auto 1fr;gap:8px 16px;max-height:56vh;overflow:auto;padding-right:4px">
      ${rows.map(([k, v]) => `<span class="kbd" style="justify-content:flex-start;height:auto;padding:3px 7px;white-space:normal">${escapeHtml(k)}</span><span style="color:var(--text-muted);font-size:12.5px;line-height:1.55">${escapeHtml(v)}</span>`).join('')}
    </div>`;
    await ctx.overlays.openModal({ title: '键盘快捷键', icon: 'Keyboard', html, actions: [{ label: '知道了', primary: true }], width: 560 });
  }

  async function showAbout() {
    let info = ctx.state.appInfo;
    if (!info) {
      try { info = await api.app.getInfo(); ctx.state.appInfo = info; } catch (_) { info = {}; }
    }
    const html = `<div style="text-align:center;padding:6px 4px 4px">
      <div style="width:64px;height:64px;margin:0 auto 12px;border-radius:18px;display:flex;align-items:center;justify-content:center;background:linear-gradient(145deg, rgba(var(--accent-rgb),.2), rgba(34,211,238,.08));border:1px solid rgba(var(--accent-rgb),.35)">${logoSvg(38)}</div>
      <div style="font-size:18px;font-weight:750;color:var(--text-strong);letter-spacing:-.01em">Nova ADE</div>
      <div style="font-size:12px;color:var(--text-muted);margin-top:4px">版本 v${escapeHtml(info.version || '2.0.0')} · Agentic Development Environment（智能体开发环境）</div>
      <div style="font-size:12px;color:var(--text-muted);line-height:1.75;margin-top:14px;text-align:left;background:var(--bg-raised);border:1px solid var(--border-soft);border-radius:10px;padding:10px 13px">
        以任务与智能体为核心：自主规划、工具调用读写工作区、运行命令验证、时间线 / Diff / 快照回滚；支持本地轻量 LLM 与在线 API，保留 Monaco 编辑器、终端、Git、调试与 VS Code VSIX 扩展作为检查与兜底界面。<br/>
        基于 <b style="color:var(--text)">Electron + Vite + 原生 JavaScript</b> 构建。<br/>
        运行平台：${escapeHtml(info.platform || api.platform)} / ${escapeHtml(info.arch || '')} · Electron ${escapeHtml(info.electron || '')} · Chromium ${escapeHtml(info.chrome || '')}
      </div>
    </div>`;
    await ctx.overlays.openModal({ title: '关于 Nova ADE', html, actions: [{ label: '关闭', primary: true }], width: 440 });
  }

  /* ----------------------------- Keybindings ----------------------------- */
  const KEY_BINDINGS = [
    { combo: 'Mod+Shift+KeyP', command: 'view.commandPalette', global: true },
    { combo: 'F1', command: 'view.commandPalette', global: true },
    { combo: 'Mod+KeyP', command: 'view.quickOpen', global: true },
    { combo: 'Mod+KeyE', command: 'view.quickOpen', global: true },
    { combo: 'Mod+KeyS', command: 'file.save', global: true },
    { combo: 'Mod+Shift+KeyS', command: 'file.saveAs', global: true },
    { combo: 'Mod+Alt+KeyS', command: 'file.saveAll', global: true },
    { combo: 'Mod+KeyN', command: 'file.new', global: true },
    { combo: 'Mod+KeyO', command: 'file.open', global: true },
    { combo: 'Mod+Shift+KeyO', command: 'workspace.openFolderDialog', global: true },
    { combo: 'Mod+KeyW', command: 'file.closeTab', global: true },
    { combo: 'Mod+KeyB', command: 'view.toggleSidebar', global: true },
    { combo: 'Mod+KeyJ', command: 'view.togglePanel', global: true },
    { combo: 'Mod+Backquote', command: 'terminal.toggle', global: true },
    { combo: 'Mod+Shift+Backquote', command: 'terminal.new', global: true },
    { combo: 'Mod+Shift+KeyE', command: 'view.showExplorer', global: true },
    { combo: 'Mod+Shift+KeyF', command: 'view.showSearch', global: true },
    { combo: 'Mod+Shift+KeyG', command: 'view.showScm', global: true },
    { combo: 'Mod+Shift+KeyD', command: 'view.showRun', global: true },
    { combo: 'Mod+Shift+KeyX', command: 'view.showExtensions', global: true },
    { combo: 'Mod+Shift+KeyT', command: 'view.showTasks', global: true },
    { combo: 'Mod+Shift+KeyA', command: 'ai.toggle', global: true },
    { combo: 'Mod+Backslash', command: 'view.splitEditor', global: true },
    { combo: 'Mod+Shift+Backslash', command: 'view.splitEditor', global: true },
    { combo: 'Mod+Digit1', command: 'workbench.focusGroup1', global: true },
    { combo: 'Mod+Digit2', command: 'workbench.focusGroup2', global: true },
    { combo: 'Mod+Tab', command: 'workbench.nextTab', global: true },
    { combo: 'Mod+Shift+Tab', command: 'workbench.prevTab', global: true },
    { combo: 'Mod+Comma', command: 'app.settings', global: true },
    { combo: 'Mod+Equal', command: 'workbench.zoomIn', global: true },
    { combo: 'Mod+Shift+Equal', command: 'workbench.zoomIn', global: true },
    { combo: 'Mod+Minus', command: 'workbench.zoomOut', global: true },
    { combo: 'Mod+Digit0', command: 'workbench.zoomReset', global: true },
    { combo: 'Mod+Shift+KeyI', command: 'workbench.toggleDevTools', global: true },
    { combo: 'F5', command: 'debug.start', global: true },
    { combo: 'Shift+F5', command: 'run.stop', global: true },
    { combo: 'Mod+F5', command: 'run.runFile', global: true },
    { combo: 'Mod+Shift+F5', command: 'debug.restart', global: true },
    { combo: 'F6', command: 'debug.pause', global: true },
    { combo: 'F9', command: 'debug.toggleBreakpoint', global: true },
    { combo: 'F10', command: 'debug.stepOver', global: true },
    { combo: 'F11', command: 'debug.stepInto', global: true },
    { combo: 'Shift+F11', command: 'debug.stepOut', global: true },
    { combo: 'F8', command: 'go.nextProblem', global: true },
    { combo: 'Shift+F8', command: 'go.prevProblem', global: true },
    { combo: 'Shift+Alt+KeyF', command: 'edit.format', global: true },
    // Editor-scoped shortcuts: when focus is inside Monaco/xterm/inputs, the host handles these natively.
    { combo: 'Mod+KeyF', command: 'edit.find', global: false },
    { combo: 'Mod+KeyH', command: 'edit.replace', global: false },
    { combo: 'Mod+KeyG', command: 'go.line.prompt', global: false },
    { combo: 'Mod+Slash', command: 'edit.toggleComment', global: false },
    { combo: 'Mod+Alt+ArrowUp', command: 'selection.addCursorAbove', global: false },
    { combo: 'Mod+Alt+ArrowDown', command: 'selection.addCursorBelow', global: false },
    { combo: 'Mod+KeyD', command: 'selection.addNextOccurrence', global: false }
  ];
  let effectiveMap = new Map(KEY_BINDINGS.map((b) => [b.combo, b]));
  let userBindings = [];

  const NAMED_CODES = {
    comma: 'Comma', period: 'Period', dot: 'Period', slash: 'Slash', backslash: 'Backslash', '\\': 'Backslash',
    backquote: 'Backquote', '`': 'Backquote', minus: 'Minus', equal: 'Equal', plus: 'Equal', '=': 'Equal',
    bracketleft: 'BracketLeft', '[': 'BracketLeft', bracketright: 'BracketRight', ']': 'BracketRight',
    semicolon: 'Semicolon', ';': 'Semicolon', quote: 'Quote', "'": 'Quote',
    enter: 'Enter', return: 'Enter', escape: 'Escape', esc: 'Escape', tab: 'Tab', space: 'Space',
    arrowup: 'ArrowUp', up: 'ArrowUp', arrowdown: 'ArrowDown', down: 'ArrowDown',
    arrowleft: 'ArrowLeft', left: 'ArrowLeft', arrowright: 'ArrowRight', right: 'ArrowRight',
    backspace: 'Backspace', delete: 'Delete', del: 'Delete', insert: 'Insert', home: 'Home', end: 'End',
    pageup: 'PageUp', pagedown: 'PageDown'
  };

  function normalizeKeyString(raw) {
    const s = String(raw || '').trim();
    if (!s) return null;
    const parts = s.split('+').map((x) => x.trim()).filter(Boolean);
    if (!parts.length) return null;
    const mods = new Set();
    let code = '';
    for (const part of parts) {
      const low = part.toLowerCase();
      if (low === 'ctrl' || low === 'control' || low === 'mod' || low === 'cmd' || low === 'command' || low === 'meta' || low === 'win' || low === 'super') {
        mods.add('Mod');
      } else if (low === 'alt' || low === 'option' || low === 'opt') {
        mods.add('Alt');
      } else if (low === 'shift') {
        mods.add('Shift');
      } else if (/^f([1-9]|1[0-9]|2[0-4])$/.test(low)) {
        code = `F${low.slice(1)}`;
      } else if (/^key[a-z]$/.test(low)) {
        code = `Key${low.slice(3).toUpperCase()}`;
      } else if (/^digit[0-9]$/.test(low)) {
        code = `Digit${low.slice(5)}`;
      } else if (/^[a-z]$/.test(low)) {
        code = `Key${low.toUpperCase()}`;
      } else if (/^[0-9]$/.test(low)) {
        code = `Digit${low}`;
      } else if (NAMED_CODES[low]) {
        code = NAMED_CODES[low];
      } else {
        return null;
      }
    }
    if (!code) return null;
    const ordered = [];
    if (mods.has('Mod')) ordered.push('Mod');
    if (mods.has('Shift')) ordered.push('Shift');
    if (mods.has('Alt')) ordered.push('Alt');
    return [...ordered, code].join('+');
  }

  function setUserKeybindings(list) {
    userBindings = [];
    effectiveMap = new Map(KEY_BINDINGS.map((b) => [b.combo, b]));
    for (const item of Array.isArray(list) ? list : []) {
      if (!item || typeof item !== 'object') continue;
      const keyRaw = String(item.key || item.combo || '').trim();
      const command = String(item.command || '').trim();
      if (!keyRaw || !command || command.startsWith('-')) continue;
      const combo = normalizeKeyString(keyRaw);
      if (!combo) { console.warn('[keybindings] invalid key:', keyRaw); continue; }
      const when = String(item.when || '').trim();
      const global = item.global === false ? false : !/editor|textFocus|terminal|inputFocus/i.test(when);
      effectiveMap.set(combo, { combo, command, global, user: true });
      userBindings.push({ key: keyRaw, command, when });
    }
    return userBindings.length;
  }

  function getKeybindings() {
    return {
      user: userBindings.map((b) => ({ ...b })),
      effective: [...effectiveMap.values()].filter((b) => b.global !== false).map((b) => ({
        combo: b.combo, key: comboDisplay(b.combo, isMac), command: b.command, user: Boolean(b.user)
      }))
    };
  }

  function comboOfEvent(e) {
    const parts = [];
    const mod = isMac ? e.metaKey : e.ctrlKey;
    if (mod) parts.push('Mod');
    if (e.shiftKey) parts.push('Shift');
    if (e.altKey) parts.push('Alt');
    let code = e.code || '';
    if (!code) {
      const k = e.key || '';
      if (/^[a-zA-Z]$/.test(k)) code = `Key${k.toUpperCase()}`;
      else if (/^[0-9]$/.test(k)) code = `Digit${k}`;
      else code = k;
    } else if (code === 'NumpadAdd') code = 'Equal';
    else if (code === 'NumpadSubtract') code = 'Minus';
    else if (code === 'Numpad0') code = 'Digit0';
    else if (code === 'NumpadEnter') code = 'Enter';
    return [...parts, code].join('+');
  }

  function onKeyDown(e) {
    if (e.defaultPrevented || e.isComposing) return;
    if (ctx.palette?.isOpen?.()) return;
    if (document.querySelector('#modal-root .modal')) return;
    const combo = comboOfEvent(e);
    const binding = effectiveMap.get(combo);
    if (!binding) return;
    const target = e.target;
    const active = document.activeElement;
    const inMonaco = Boolean(target?.closest?.('.monaco-editor') || active?.closest?.('.monaco-editor'));
    const inTerminal = Boolean(target?.closest?.('.xterm') || active?.closest?.('.xterm'));
    const editable = Boolean(
      target?.matches?.('input, textarea, select, [contenteditable="true"]') ||
      target?.isContentEditable
    );
    if (!binding.global && (inMonaco || inTerminal || editable)) return;
    // On macOS, Ctrl+Tab / Ctrl+1-like system combos should not be hijacked when Cmd isn't held.
    e.preventDefault();
    e.stopPropagation();
    execute(binding.command).catch((err) => {
      console.error('[commands] execution failed:', binding.command, err);
      ctx.overlays.toast(err?.message || String(err), 'error');
    });
  }
  document.addEventListener('keydown', onKeyDown, true);

  function execute(id, args) {
    const cmd = registry.get(id);
    if (!cmd) {
      console.warn(`[commands] unknown command: ${id}`);
      return Promise.resolve();
    }
    try {
      const out = cmd.run(args);
      if (out && typeof out.then === 'function') {
        return out.catch((err) => {
          console.error(`[commands] "${id}" failed:`, err);
          ctx.overlays.toast(err?.message || String(err), 'error');
        });
      }
      return Promise.resolve(out);
    } catch (err) {
      console.error(`[commands] "${id}" failed:`, err);
      ctx.overlays.toast(err?.message || String(err), 'error');
      return Promise.resolve();
    }
  }

  function list() {
    return order.filter((c) => !c.hidden).map((c) => {
      const keys = [];
      for (const b of effectiveMap.values()) {
        if (b.command === c.id && !keys.some((k) => k.combo === b.combo)) keys.push(b);
      }
      keys.sort((a, b) => Number(Boolean(b.user)) - Number(Boolean(a.user)));
      const disp = keys.slice(0, 2).map((b) => comboDisplay(b.combo, isMac)).join(' / ');
      const translated = t(`cmd.${c.id}`);
      return {
        id: c.id,
        title: translated !== `cmd.${c.id}` ? translated : c.title,
        category: c.category,
        icon: c.icon || 'Command',
        key: disp || c.key || '',
        keyDisplay: disp || c.key || '',
        desc: c.category
      };
    });
  }

  return {
    register,
    execute,
    list,
    has: (id) => registry.has(id),
    setUserKeybindings,
    getKeybindings,
    normalizeKeyString: (raw) => normalizeKeyString(raw),
    dispose: () => document.removeEventListener('keydown', onKeyDown, true)
  };
}