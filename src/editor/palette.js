import { icon, fileIconHtml } from '../core/icons.js';
import { escapeHtml, fuzzyScore, basename, dirname, relativePath } from '../core/utils.js';

export function createPalette(ctx) {
  const root = document.getElementById('palette-root');
  let session = null;

  function close(result = null) {
    if (!session) return;
    const { resolve, cleanup } = session;
    session = null;
    cleanup?.();
    root.innerHTML = '';
    if (resolve) resolve(result);
  }

  function isOpen() {
    return Boolean(session);
  }

  function highlight(text, query) {
    const t = String(text || '');
    const q = String(query || '').trim();
    if (!q) return escapeHtml(t);
    const idx = t.toLowerCase().indexOf(q.toLowerCase());
    if (idx < 0) return escapeHtml(t);
    return `${escapeHtml(t.slice(0, idx))}<mark>${escapeHtml(t.slice(idx, idx + q.length))}</mark>${escapeHtml(t.slice(idx + q.length))}`;
  }

  function setModeTag() {
    if (!session) return;
    const tag = session.el.querySelector('.palette-mode-tag');
    if (!tag) return;
    const labels = { commands: '命令', files: '文件', line: '跳转', pick: session.title || '选择' };
    tag.textContent = labels[session.mode] || '';
    tag.classList.toggle('hidden', session.mode === 'files' && !session.forceTag);
  }

  function getFiltered() {
    if (!session) return [];
    const raw = session.input.value;
    const q = session.mode === 'line' ? raw.replace(/^:/, '') : raw;
    if (session.mode === 'line') {
      const m = q.match(/^\s*(\d+)(?:\s*[:,]\s*(\d+))?\s*$/);
      if (!m) return [{ id: 'line-invalid', icon: 'Hash', label: '输入行号后按 Enter 跳转，例如 42 或 42:8', disabled: true }];
      const line = Number(m[1]);
      const col = m[2] ? Number(m[2]) : 1;
      return [{ id: 'line-go', icon: 'ArrowRight', label: `转到第 ${line} 行${m[2] ? `，第 ${col} 列` : ''}`, rawLabel: `转到第 ${line} 行`, run: () => ctx.commands.execute('go.line', { line, column: col }) }];
    }
    if (session.mode === 'pick') {
      const base = session.items || [];
      if (!q.trim()) return base.slice(0, 300);
      return base.map((it) => ({
        item: it,
        score: fuzzyScore(q, `${it.label} ${it.description || ''} ${it.detail || ''}`)
      })).filter((x) => x.score > 0).sort((a, b) => b.score - a.score).slice(0, 200).map((x) => x.item);
    }
    const base = session.items || [];
    const items = base.map((it) => ({
      item: it,
      score: fuzzyScore(q, `${it.label} ${it.desc || ''} ${it.id || ''}`)
    })).filter((x) => x.score > 0).sort((a, b) => b.score - a.score);
    if (session.mode === 'files' && !q.trim()) {
      const recent = ctx.editor?.getRecentFiles?.() || [];
      const order = new Map(recent.map((p, i) => [p, i]));
      const sorted = items.map((x) => ({ ...x, score: order.has(x.item.path) ? 100000 - order.get(x.item.path) : x.score })).sort((a, b) => b.score - a.score);
      return sorted.slice(0, 120).map((x) => x.item);
    }
    return items.slice(0, 120).map((x) => x.item);
  }

  function renderItem(it, idx) {
    const selected = idx === session.selected;
    if (session.mode === 'pick') {
      return `<button class="palette-item ${selected ? 'selected' : ''}" data-idx="${idx}">
        <span class="pi-icon">${it.iconHtml || icon(it.icon || 'CircleDot', 15)}</span>
        <span class="pi-main">
          <span class="pi-title">${highlight(it.label, session.mode === 'pick' ? session.input.value : '')}${it.current ? ` <span class="pill" style="height:17px;font-size:9.5px;padding:0 5px">当前</span>` : ''}</span>
          ${it.detail ? `<span class="pi-sub">${escapeHtml(it.detail)}</span>` : ''}
        </span>
        ${it.description ? `<span class="pi-desc">${escapeHtml(it.description)}</span>` : ''}
        ${it.key ? `<span class="kbd pi-key">${escapeHtml(it.key)}</span>` : ''}
      </button>`;
    }
    if (session.mode === 'files') {
      const name = basename(it.path);
      const dir = dirname(it.relPath || relativePath(ctx.state.workspace?.path, it.path));
      return `<button class="palette-item ${selected ? 'selected' : ''}" data-idx="${idx}">
        <span class="pi-icon">${fileIconHtml(name, false, false, 15)}</span>
        <span class="pi-main">
          <span class="pi-title">${highlight(name, session.input.value)}</span>
          <span class="pi-sub">${escapeHtml(dir || '.')}</span>
        </span>
        <span class="pi-desc">${escapeHtml(it.relPath || '')}</span>
      </button>`;
    }
    return `<button class="palette-item ${selected ? 'selected' : ''}" data-idx="${idx}" ${it.disabled ? 'disabled' : ''}>
      <span class="pi-icon">${icon(it.icon || 'Command', 15)}</span>
      <span class="pi-main">
        <span class="pi-title">${highlight(it.label, session.input.value)}</span>
        ${it.desc ? `<span class="pi-sub">${escapeHtml(it.desc)}</span>` : ''}
      </span>
      ${it.key ? `<span class="kbd pi-key">${escapeHtml(it.key)}</span>` : ''}
    </button>`;
  }

  function renderList() {
    if (!session) return;
    const listEl = session.el.querySelector('.palette-list');
    const filtered = getFiltered();
    session.filtered = filtered;
    if (session.selected >= filtered.length) session.selected = Math.max(0, filtered.length - 1);
    if (session.loading) {
      listEl.innerHTML = `<div class="palette-empty">正在加载文件索引…</div>`;
      return;
    }
    if (!filtered.length) {
      const emptyText = session.mode === 'files' ? '没有匹配的文件' : session.mode === 'commands' ? '没有匹配的命令' : '没有匹配的选项';
      listEl.innerHTML = `<div class="palette-empty">${emptyText}</div>`;
      return;
    }
    listEl.innerHTML = filtered.map((it, idx) => renderItem(it, idx)).join('');
    listEl.querySelectorAll('.palette-item').forEach((el) => {
      el.addEventListener('mouseenter', () => {
        const i = Number(el.dataset.idx);
        if (i !== session.selected) { session.selected = i; listEl.querySelectorAll('.palette-item').forEach((x) => x.classList.toggle('selected', Number(x.dataset.idx) === i)); }
      });
      el.addEventListener('click', () => selectCurrent(Number(el.dataset.idx)));
    });
    const sel = listEl.querySelector('.palette-item.selected');
    if (sel) sel.scrollIntoView({ block: 'nearest' });
  }

  function selectCurrent(idx) {
    if (!session) return;
    const target = idx === undefined ? session.selected : idx;
    const list = session.filtered || getFiltered();
    const item = list[target];
    if (!item || item.disabled) return;
    const mode = session.mode;
    if (mode === 'pick') {
      const value = item.value;
      close(value);
      return;
    }
    const run = typeof item.run === 'function' ? item.run : null;
    close(item);
    if (mode === 'files') {
      const file = item;
      setTimeout(() => { Promise.resolve(ctx.editor.openFile(file.path, { preview: true, focus: true })).catch((err) => ctx.overlays.toast(err?.message || String(err), 'error')); }, 0);
    } else if (run) {
      setTimeout(() => Promise.resolve(run()).catch((err) => ctx.overlays.toast(err?.message || String(err), 'error')), 0);
    }
  }

  function buildEl({ placeholder, footer, forceTag = false, title = '' }) {
    const el = document.createElement('div');
    el.className = 'palette-backdrop';
    el.innerHTML = `
      <div class="palette" role="dialog" aria-modal="true">
        <div class="palette-input-row">
          <span class="p-input-icon">${icon('Search', 17)}</span>
          <input class="palette-input selectable" spellcheck="false" autocomplete="off" placeholder="${escapeHtml(placeholder || '')}" />
          <span class="palette-mode-tag hidden"></span>
        </div>
        <div class="palette-list"></div>
        <div class="palette-footer">${footer || ''}</div>
      </div>`;
    return el;
  }

  function wireSession(el, input, { onClose } = {}) {
    const inputEl = el.querySelector('.palette-input');
    const listEl = el.querySelector('.palette-list');
    const onBackdrop = (e) => { if (e.target === el) close(null); };
    const onKey = (e) => {
      if (!session) return;
      if (e.key === 'Escape') {
        e.preventDefault(); e.stopPropagation();
        close(null);
      } else if (e.key === 'ArrowDown') {
        e.preventDefault(); e.stopPropagation();
        if (session.filtered?.length) { session.selected = (session.selected + 1) % session.filtered.length; renderList(); }
      } else if (e.key === 'ArrowUp') {
        e.preventDefault(); e.stopPropagation();
        if (session.filtered?.length) { session.selected = (session.selected - 1 + session.filtered.length) % session.filtered.length; renderList(); }
      } else if (e.key === 'Enter') {
        e.preventDefault(); e.stopPropagation();
        selectCurrent();
      } else if (e.key === 'Tab') {
        e.preventDefault();
      }
    };
    const onInput = () => {
      if (!session) return;
      let value = inputEl.value;
      if (session.mode === 'files' || session.mode === 'commands') {
        if (session.mode === 'files' && value.startsWith('>')) {
          inputEl.value = value.slice(1);
          session.mode = 'commands';
          session.items = buildCommandItems();
          setModeTag();
        } else if (session.mode === 'files' && value.startsWith(':')) {
          inputEl.value = value.slice(1);
          session.mode = 'line';
          setModeTag();
        } else if (session.mode === 'files' && value.startsWith('@')) {
          close(null);
          ctx.commands.execute('go.symbol');
          return;
        }
      }
      session.selected = 0;
      renderList();
    };
    el.addEventListener('pointerdown', onBackdrop);
    inputEl.addEventListener('input', onInput);
    document.addEventListener('keydown', onKey, true);
    const cleanup = () => {
      document.removeEventListener('keydown', onKey, true);
    };
    if (!session) return;
    session.input = inputEl;
    session.listEl = listEl;
    session.el = el;
    session.cleanup = cleanup;
  }

  function buildCommandItems() {
    return ctx.commands.list().map((c) => ({
      id: c.id, label: c.title, desc: c.category, key: c.keyDisplay || c.key || '', icon: c.icon || 'Command',
      run: () => ctx.commands.execute(c.id)
    }));
  }

  async function openCommands(prefill = '') {
    close(null);
    const el = buildEl({
      placeholder: '输入命令名称…',
      footer: `<span><span class="kbd">↑</span><span class="kbd">↓</span> 选择</span><span><span class="kbd">Enter</span> 执行</span><span><span class="kbd">Esc</span> 关闭</span><span style="margin-left:auto">输入 <b>&gt;</b> 命令 · <b>Ctrl+P</b> 快速打开文件</span>`
    });
    root.appendChild(el);
    session = { mode: 'commands', items: buildCommandItems(), filtered: [], selected: 0, resolve: null, title: '' };
    wireSession(el, el.querySelector('.palette-input'));
    session.input.value = prefill;
    setModeTag();
    renderList();
    session.input.focus();
  }

  async function openFiles(prefill = '') {
    close(null);
    const el = buildEl({
      placeholder: '按文件名搜索，输入 > 切换命令，输入 : 跳转行…',
      footer: `<span><span class="kbd">↑</span><span class="kbd">↓</span> 选择</span><span><span class="kbd">Enter</span> 打开</span><span><span class="kbd">Esc</span> 关闭</span><span style="margin-left:auto">输入 <b>&gt;</b> 运行命令 · <b>:</b> 转到行</span>`
    });
    root.appendChild(el);
    session = { mode: 'files', items: [], filtered: [], selected: 0, resolve: null, loading: true, title: '' };
    wireSession(el, el.querySelector('.palette-input'));
    session.input.value = prefill;
    setModeTag();
    renderList();
    session.input.focus();
    const currentSession = session;
    let files = [];
    try {
      files = await ctx.files.getFileIndex();
    } catch (err) {
      ctx.overlays.toast(err.message || '无法加载文件索引', 'error');
    }
    if (session !== currentSession) return;
    session.loading = false;
    session.items = files.map((f) => ({ path: f.path, relPath: f.relPath, label: f.relPath }));
    renderList();
  }

  function quickPick({ title = '选择', placeholder = '输入以筛选…', items = [], value = '' } = {}) {
    close(null);
    return new Promise((resolve) => {
      const el = buildEl({
        placeholder,
        forceTag: true,
        footer: `<span><span class="kbd">↑</span><span class="kbd">↓</span> 选择</span><span><span class="kbd">Enter</span> 确认</span><span><span class="kbd">Esc</span> 取消</span>`
      });
      el.querySelector('.p-input-icon').innerHTML = icon('ListFilter', 17);
      root.appendChild(el);
      session = { mode: 'pick', items, filtered: [], selected: Math.max(0, items.findIndex((it) => it.current)), resolve, title, loading: false };
      wireSession(el, el.querySelector('.palette-input'));
      session.input.value = value;
      setModeTag();
      renderList();
      session.input.focus();
    });
  }

  return { openCommands, openFiles, quickPick, close, isOpen };
}