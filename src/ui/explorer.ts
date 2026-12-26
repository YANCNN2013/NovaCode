import { basicSetup } from 'codemirror';
import { EditorState, Compartment, type Extension } from '@codemirror/state';
import { EditorView, keymap } from '@codemirror/view';
import { defaultKeymap, historyKeymap, indentWithTab } from '@codemirror/commands';
import { HighlightStyle, syntaxHighlighting } from '@codemirror/language';
import { tags as t } from '@lezer/highlight';
import { api, errorText } from '../bridge';
import { store } from '../store';
import type { FsEntry, Session } from '../types';
import { button, h, iconButton, iconEl } from './dom';
import type { UiContext } from './context';

function editorTheme(): Extension {
  const css = getComputedStyle(document.documentElement);
  const v = (name: string) => css.getPropertyValue(name).trim();
  const dark = store.state.settings.theme === 'carbon';
  const palette = dark
    ? {
        keyword: '#ff9270',
        string: '#a9d98f',
        number: '#f2b544',
        comment: '#69746a',
        type: '#82aaff',
        prop: '#d8c0ff',
        func: '#ecebe3',
      }
    : {
        keyword: '#c43e0d',
        string: '#2f7a4c',
        number: '#9a6400',
        comment: '#8a8e84',
        type: '#2f5fb5',
        prop: '#6d4bb5',
        func: '#1b1d19',
      };
  const highlight = HighlightStyle.define([
    { tag: [t.keyword, t.controlKeyword, t.moduleKeyword, t.operatorKeyword], color: palette.keyword },
    { tag: [t.string, t.special(t.string), t.regexp], color: palette.string },
    { tag: [t.number, t.bool, t.null, t.atom], color: palette.number },
    { tag: [t.comment, t.blockComment, t.lineComment], color: palette.comment, fontStyle: 'italic' },
    { tag: [t.typeName, t.className, t.namespace], color: palette.type },
    { tag: [t.propertyName, t.attributeName], color: palette.prop },
    { tag: [t.function(t.variableName), t.function(t.propertyName)], color: palette.func },
    { tag: [t.definition(t.variableName), t.variableName], color: v('--text') },
    { tag: [t.operator, t.punctuation, t.bracket], color: v('--text-2') },
    { tag: [t.heading], color: v('--text'), fontWeight: '650' },
    { tag: [t.link, t.url], color: palette.type, textDecoration: 'underline' },
    { tag: [t.invalid], color: v('--red') },
    { tag: [t.meta, t.processingInstruction], color: palette.comment },
  ]);
  const base = EditorView.theme(
    {
      '&': {
        height: '100%',
        backgroundColor: v('--code-bg'),
        color: v('--text'),
        fontSize: `${store.state.settings.editorFontSize}px`,
      },
      '.cm-scroller': {
        fontFamily: "'JetBrains Mono Variable', 'Cascadia Code', Consolas, monospace",
        lineHeight: '1.65',
        paddingTop: '10px',
      },
      '.cm-content': { caretColor: v('--accent') },
      '.cm-cursor, .cm-dropCursor': { borderLeftColor: v('--accent'), borderLeftWidth: '2px' },
      '&.cm-focused .cm-selectionBackground, .cm-selectionBackground, ::selection': {
        backgroundColor: dark ? 'rgba(255, 90, 31, 0.22)' : 'rgba(225, 74, 18, 0.18)',
      },
      '.cm-activeLine': { backgroundColor: dark ? 'rgba(255,255,255,0.028)' : 'rgba(0,0,0,0.032)' },
      '.cm-gutters': {
        backgroundColor: 'transparent',
        color: v('--text-3'),
        border: 'none',
        paddingLeft: '10px',
        opacity: '0.85',
      },
      '.cm-activeLineGutter': { backgroundColor: 'transparent', color: v('--text-2') },
      '.cm-lineNumbers .cm-gutterElement': { minWidth: '32px', padding: '0 8px 0 0' },
      '.cm-foldPlaceholder': {
        backgroundColor: v('--surface-2'),
        border: `1px solid ${v('--border-strong')}`,
        color: v('--text-2'),
      },
      '.cm-tooltip': {
        backgroundColor: v('--surface-2'),
        border: `1px solid ${v('--border-strong')}`,
        color: v('--text'),
      },
      '.cm-tooltip-autocomplete > ul > li[aria-selected]': {
        backgroundColor: v('--accent-soft'),
        color: v('--text'),
      },
      '.cm-searchMatch': { backgroundColor: dark ? 'rgba(242, 181, 68, 0.22)' : 'rgba(242, 181, 68, 0.3)' },
      '.cm-searchMatch.cm-searchMatch-selected': { backgroundColor: dark ? 'rgba(255, 90, 31, 0.35)' : 'rgba(225, 74, 18, 0.3)' },
      '.cm-panels': { backgroundColor: v('--surface'), color: v('--text'), borderColor: v('--border') },
      '.cm-panels input, .cm-panels button': {
        backgroundColor: v('--inset'),
        color: v('--text'),
        border: `1px solid ${v('--border')}`,
        borderRadius: '3px',
      },
      '.cm-matchingBracket': { backgroundColor: dark ? 'rgba(130,170,255,0.18)' : 'rgba(53,103,196,0.15)', outline: 'none' },
    },
    { dark },
  );
  return [base, syntaxHighlighting(highlight)];
}

async function languageFor(path: string): Promise<Extension> {
  const name = path.toLowerCase();
  const ext = name.includes('.') ? name.slice(name.lastIndexOf('.') + 1) : '';
  try {
    switch (ext) {
      case 'ts':
      case 'tsx':
      case 'mts':
      case 'cts': {
        const m = await import('@codemirror/lang-javascript');
        return m.javascript({ typescript: true, jsx: ext === 'tsx' });
      }
      case 'js':
      case 'jsx':
      case 'mjs':
      case 'cjs': {
        const m = await import('@codemirror/lang-javascript');
        return m.javascript({ typescript: false, jsx: ext === 'jsx' });
      }
      case 'json':
      case 'jsonc': {
        const m = await import('@codemirror/lang-json');
        return m.json();
      }
      case 'html':
      case 'htm':
      case 'vue':
      case 'svelte': {
        const m = await import('@codemirror/lang-html');
        return m.html();
      }
      case 'css':
      case 'scss':
      case 'less': {
        const m = await import('@codemirror/lang-css');
        return m.css();
      }
      case 'md':
      case 'mdx':
      case 'markdown': {
        const m = await import('@codemirror/lang-markdown');
        return m.markdown();
      }
      case 'py':
      case 'pyw': {
        const m = await import('@codemirror/lang-python');
        return m.python();
      }
      case 'rs': {
        const m = await import('@codemirror/lang-rust');
        return m.rust();
      }
      default:
        return [];
    }
  } catch {
    return [];
  }
}

export function mountFilesTab(container: HTMLElement, session: Session, ctx: UiContext): () => void {
  container.innerHTML = '';
  const root = session.worktreePath;
  const expanded = new Set<string>();
  const dirCache = new Map<string, FsEntry[]>();
  let selectedFile: string | null = null;
  let original = '';
  let dirty = false;
  let saving = false;
  let saveNote = '';
  let editorView: EditorView | null = null;
  const langCompartment = new Compartment();

  const treePane = h('div', { class: 'tree-pane' });
  const treeHead = h('div', { class: 'tree-head' });
  const treeScroll = h('div', { class: 'tree-scroll' });
  treePane.append(treeHead, treeScroll);

  const editorPane = h('div', { class: 'editor-pane' });
  const editorHead = h('div', { class: 'editor-head' });
  const editorHost = h('div', { class: 'editor-host' });
  editorPane.append(editorHead, editorHost);

  container.appendChild(h('div', { class: 'files-layout' }, treePane, editorPane));

  const refreshTreeBtn = iconButton('refresh', '刷新文件树', () => void reloadTree(), { variant: 'quiet', size: 'sm' });
  treeHead.append(h('span', null, 'WORKTREE FILES'), refreshTreeBtn);

  const rootName = root.split(/[\\/]/).filter(Boolean).pop() || 'worktree';

  async function loadDir(dir: string): Promise<FsEntry[]> {
    if (dirCache.has(dir)) return dirCache.get(dir)!;
    try {
      const entries = await api.listDir(dir);
      dirCache.set(dir, entries);
      return entries;
    } catch (err) {
      store.toast('error', '读取目录失败', errorText(err));
      return [];
    }
  }

  async function reloadTree(): Promise<void> {
    dirCache.clear();
    const keep = new Set(expanded);
    expanded.clear();
    for (const p of [root, ...keep]) {
      if (p === root || keep.has(p)) {
        expanded.add(p);
      }
    }
    await loadDir(root);
    for (const dir of keep) {
      if (dir !== root) {
        // Re-expand lazily; children load on demand.
        expanded.add(dir);
      }
    }
    await renderTree();
  }

  async function renderTree(): Promise<void> {
    treeScroll.innerHTML = '';
    const entries = await loadDir(root);
    treeScroll.appendChild(
      h(
        'button',
        {
          class: 'tree-row dir',
          style: 'font-weight: 600; color: var(--text)',
          type: 'button',
          onClick: async () => {
            if (expanded.has(root)) expanded.delete(root);
            else expanded.add(root);
            await renderTree();
          },
        },
        h('span', { class: 'twisty' }, iconEl(expanded.has(root) ? 'chevron-down' : 'chevron-right', 11)),
        iconEl('folder-open', 13),
        h('span', { class: 'tree-name' }, rootName),
      ),
    );
    if (!expanded.has(root)) return;
    const frag = document.createDocumentFragment();
    const appendEntries = async (list: FsEntry[], depth: number): Promise<void> => {
      for (const entry of list) {
        const isOpen = expanded.has(entry.path);
        const row = h(
          'button',
          {
            class: `tree-row ${entry.isDir ? 'dir' : ''} ${selectedFile === entry.path ? 'is-active' : ''}`,
            style: `padding-left: ${6 + depth * 13}px`,
            type: 'button',
            title: entry.path,
            onClick: async () => {
              if (entry.isDir) {
                if (expanded.has(entry.path)) expanded.delete(entry.path);
                else {
                  expanded.add(entry.path);
                  await loadDir(entry.path);
                }
                await renderTree();
              } else {
                await openFile(entry.path);
              }
            },
          },
          h('span', { class: 'twisty' }, entry.isDir ? iconEl(isOpen ? 'chevron-down' : 'chevron-right', 11) : null),
          iconEl(entry.isDir ? (isOpen ? 'folder-open' : 'folder') : 'file', 13),
          h('span', { class: 'tree-name' }, entry.name),
        );
        frag.appendChild(row);
        if (entry.isDir && isOpen) {
          const children = await loadDir(entry.path);
          await appendEntries(children, depth + 1);
        }
      }
    };
    await appendEntries(entries, 1);
    treeScroll.appendChild(frag);
  }

  function relative(path: string): string {
    return path.startsWith(root) ? path.slice(root.length).replace(/^[\\/]/, '') : path;
  }

  function renderEditorHead(): void {
    editorHead.innerHTML = '';
    if (!selectedFile) {
      editorHead.append(h('div', { class: 'editor-file' }, h('span', null, '未打开文件')));
      return;
    }
    const left = h(
      'div',
      { class: 'editor-file' },
      dirty ? h('span', { class: 'dirty-dot', title: '未保存' }) : null,
      iconEl('file', 13),
      h('span', { class: 'mono', style: 'overflow:hidden; text-overflow:ellipsis; white-space:nowrap' }, relative(selectedFile)),
      saveNote ? h('span', { style: 'color: var(--text-3); font-family: var(--font-mono); font-size: 9.5px' }, saveNote) : null,
    );
    const saveBtn = button('保存', {
      icon: 'save',
      variant: dirty ? 'primary' : 'ghost',
      size: 'sm',
      disabled: !dirty || saving,
      title: '保存文件 (Ctrl+S)',
      onClick: () => void saveFile(),
    });
    editorHead.append(left, h('div', { class: 'diff-head-actions' }, saveBtn));
  }

  function renderEmptyEditor(): void {
    editorHost.innerHTML = '';
    editorHost.appendChild(
      h(
        'div',
        { class: 'editor-empty' },
        h('div', { class: 'big-glyph', style: 'width:44px;height:44px;border:1px solid var(--border-strong);border-radius:5px;display:flex;align-items:center;justify-content:center' }, iconEl('files', 20)),
        h('h3', null, '浏览并编辑工作区文件'),
        h('p', null, '左侧是当前会话独占的 git worktree。点击文件即可用 CodeMirror 6 打开；Ctrl+S 保存到工作区，所有修改会立刻出现在 Changes 标签页中。'),
        button('在资源管理器中打开 worktree', {
          icon: 'external',
          variant: 'outline',
          size: 'sm',
          onClick: () => void api.openExplorer(root).catch((e) => store.toast('error', '打开失败', errorText(e))),
        }),
      ),
    );
  }

  function disposeEditor(): void {
    if (editorView) {
      editorView.destroy();
      editorView = null;
    }
  }

  async function saveFile(): Promise<void> {
    if (!selectedFile || !editorView || !dirty || saving) return;
    saving = true;
    renderEditorHead();
    try {
      const content = editorView.state.doc.toString();
      await api.writeFile(selectedFile, content);
      original = content;
      dirty = false;
      saveNote = `已保存 ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
      ctx.refreshSidebar();
    } catch (err) {
      store.toast('error', '保存失败', errorText(err));
    } finally {
      saving = false;
      renderEditorHead();
    }
  }

  async function openFile(path: string): Promise<void> {
    if (selectedFile === path) return;
    if (dirty) {
      const ok = await ctx.confirm({
        overline: 'UNSAVED CHANGES',
        title: '放弃未保存的修改？',
        message: `${relative(selectedFile ?? '')} 有尚未保存的内容。切换文件会丢失这些修改。`,
        confirmLabel: '放弃并切换',
        danger: true,
      });
      if (!ok) return;
    }
    selectedFile = path;
    dirty = false;
    saveNote = '';
    await renderTree();
    renderEditorHead();
    disposeEditor();
    editorHost.innerHTML = '';
    editorHost.appendChild(h('div', { class: 'editor-empty' }, '正在读取文件…'));
    try {
      const content = await api.readFile(path);
      original = content;
      const lang = await languageFor(path);
      editorHost.innerHTML = '';
      const saveKeymap = keymap.of([
        {
          key: 'Mod-s',
          preventDefault: true,
          run: () => {
            void saveFile();
            return true;
          },
        },
      ]);
      editorView = new EditorView({
        parent: editorHost,
        state: EditorState.create({
          doc: content,
          extensions: [
            basicSetup,
            keymap.of([...defaultKeymap, ...historyKeymap, indentWithTab]),
            saveKeymap,
            EditorState.tabSize.of(2),
            langCompartment.of(lang),
            editorTheme(),
            EditorView.updateListener.of((update) => {
              if (!update.docChanged) return;
              const nextDirty = update.state.doc.toString() !== original;
              if (nextDirty !== dirty) {
                dirty = nextDirty;
                if (!dirty) saveNote = '';
                renderEditorHead();
              }
            }),
          ],
        }),
      });
      editorView.focus();
    } catch (err) {
      editorHost.innerHTML = '';
      editorHost.appendChild(
        h(
          'div',
          { class: 'editor-empty' },
          h('div', { class: 'big-glyph', style: 'width:44px;height:44px;border:1px solid var(--border-strong);border-radius:5px;display:flex;align-items:center;justify-content:center' }, iconEl('alert', 20)),
          h('h3', null, '无法打开这个文件'),
          h('p', null, errorText(err)),
        ),
      );
    }
  }

  renderEditorHead();
  renderEmptyEditor();
  void (async () => {
    expanded.add(root);
    await loadDir(root);
    await renderTree();
  })();

  // Allow parent keyboard shortcuts to trigger save.
  const saveListener = (e: Event) => {
    if ((e as CustomEvent).detail === 'save') void saveFile();
  };
  window.addEventListener('nova:editor-save', saveListener);

  return () => {
    window.removeEventListener('nova:editor-save', saveListener);
    disposeEditor();
  };
}