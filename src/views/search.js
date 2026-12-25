import { icon, fileIconHtml } from '../core/icons.js';
import { escapeHtml, basename, dirname, clamp, debounce, relativePath } from '../core/utils.js';

export function createSearch(ctx) {
  const api = window.nova;
  const sidebar = document.getElementById('sidebar');
  const rootEl = document.createElement('div');
  rootEl.className = 'sidebar-view';
  rootEl.dataset.view = 'search';
  rootEl.innerHTML = `
    <div class="view-header">
      <span class="view-title" data-i18n="view.search">搜索</span>
      <div class="view-actions">
        <button class="icon-btn sm" data-act="refresh" title="刷新搜索">${icon('RefreshCw', 14)}</button>
        <button class="icon-btn sm" data-act="clear" title="清除搜索">${icon('X', 15)}</button>
      </div>
    </div>
    <div class="view-body">
      <div class="search-wrap">
        <div class="search-form">
          <div class="search-input-wrap">
            ${icon('Search', 14)}
            <input class="input selectable" data-role="query" placeholder="在文件夹中搜索（Enter 搜索）" spellcheck="false" autocomplete="off" />
          </div>
          <div class="search-opts">
            <button class="toggle-btn" data-opt="caseSensitive" title="区分大小写" aria-pressed="false">Aa</button>
            <button class="toggle-btn" data-opt="wholeWord" title="全字匹配" aria-pressed="false">ab</button>
            <button class="toggle-btn" data-opt="isRegex" title="使用正则表达式" aria-pressed="false">.*</button>
            <span class="spacer"></span>
            <button class="toggle-btn" data-act="toggle-replace" title="切换替换">${icon('Replace', 14)}</button>
            <button class="toggle-btn" data-act="toggle-filters" title="包含 / 排除的文件">${icon('ListFilter', 14)}</button>
          </div>
          <div class="search-extra" data-role="extra">
            <div class="search-input-wrap replace-row hidden" data-role="replace-row">
              ${icon('ReplaceAll', 14)}
              <input class="input selectable" data-role="replace" placeholder="替换为…" spellcheck="false" autocomplete="off" />
            </div>
            <div class="search-extra-label hidden" data-role="filters-row">
              <div class="search-input-wrap" style="flex:1">
                <input class="input selectable" data-role="include" placeholder="包含：*.js, src/**" title="包含的文件（逗号分隔，支持 * 与 ** 通配符）" spellcheck="false" autocomplete="off" />
              </div>
            </div>
            <div class="search-input-wrap hidden" data-role="exclude-row">
              <input class="input selectable" data-role="exclude" placeholder="排除：dist, *.min.js" title="排除的文件（逗号分隔）" spellcheck="false" autocomplete="off" />
            </div>
          </div>
        </div>
        <div class="search-summary" data-role="summary"></div>
        <div class="view-scroll search-results" data-role="results"></div>
      </div>
    </div>`;
  sidebar.appendChild(rootEl);

  const queryInput = rootEl.querySelector('[data-role="query"]');
  const replaceInput = rootEl.querySelector('[data-role="replace"]');
  const includeInput = rootEl.querySelector('[data-role="include"]');
  const excludeInput = rootEl.querySelector('[data-role="exclude"]');
  const replaceRow = rootEl.querySelector('[data-role="replace-row"]');
  const filtersRow = rootEl.querySelector('[data-role="filters-row"]');
  const excludeRow = rootEl.querySelector('[data-role="exclude-row"]');
  const extraEl = rootEl.querySelector('[data-role="extra"]');
  const summaryEl = rootEl.querySelector('[data-role="summary"]');
  const resultsEl = rootEl.querySelector('[data-role="results"]');
  const optButtons = [...rootEl.querySelectorAll('[data-opt]')];
  const replaceBtn = rootEl.querySelector('[data-act="toggle-replace"]');
  const filtersBtn = rootEl.querySelector('[data-act="toggle-filters"]');

  let replaceOpen = false;
  let filtersOpen = false;
  let seq = 0;
  let results = null;
  let errorMsg = '';
  let loading = false;
  const collapsedFiles = new Set();

  const opts = () => ctx.state.search.opts;

  function syncToggles() {
    for (const btn of optButtons) {
      const on = Boolean(opts()[btn.dataset.opt]);
      btn.classList.toggle('active', on);
      btn.setAttribute('aria-pressed', String(on));
    }
    replaceBtn.classList.toggle('active', replaceOpen);
    filtersBtn.classList.toggle('active', filtersOpen);
    replaceRow.classList.toggle('hidden', !replaceOpen);
    filtersRow.classList.toggle('hidden', !filtersOpen);
    excludeRow.classList.toggle('hidden', !filtersOpen);
    extraEl.classList.toggle('hidden', !replaceOpen && !filtersOpen);
  }

  function renderSummary() {
    const ws = ctx.state.workspace;
    if (!ws) { summaryEl.innerHTML = ''; return; }
    if (loading) {
      summaryEl.innerHTML = `<span style="display:inline-flex;align-items:center;gap:6px"><span class="spin">${icon('RefreshCw', 12)}</span> 正在搜索…</span>`;
      return;
    }
    if (errorMsg) {
      summaryEl.innerHTML = `<span class="text-red">${escapeHtml(errorMsg)}</span>`;
      return;
    }
    if (!results) { summaryEl.innerHTML = `<span class="faint">输入关键词开始工作区搜索</span>`; return; }
    if (!queryInput.value.trim()) { summaryEl.innerHTML = `<span class="faint">输入关键词开始工作区搜索</span>`; return; }
    if (!results.total) { summaryEl.innerHTML = `<span class="faint">未找到匹配结果</span>`; return; }
    summaryEl.innerHTML = `<span>在 <b>${results.files}</b> 个文件中有 <b>${results.total}</b> 个结果${results.truncated ? '（结果已截断）' : ''}</span>`;
  }

  function highlightLine(text, matches) {
    if (!text) return '';
    const src = String(text);
    let html = '';
    let pos = 0;
    const sorted = [...(matches || [])].sort((a, b) => a.column - b.column);
    for (const m of sorted) {
      const start = clamp(m.column - 1, 0, src.length);
      const end = clamp(m.endColumn - 1, start, src.length);
      if (start < pos) continue;
      html += escapeHtml(src.slice(pos, start));
      if (end > start) html += `<mark>${escapeHtml(src.slice(start, end))}</mark>`;
      pos = end;
    }
    html += escapeHtml(src.slice(pos));
    return html;
  }

  function renderResults() {
    const ws = ctx.state.workspace;
    if (!ws) {
      resultsEl.innerHTML = `
        <div class="empty-state" style="padding-top:34px">
          ${icon('Search', 28, 'empty-icon')}
          <strong>跨文件搜索</strong>
          <span>打开一个文件夹后，即可按文本、全字或正则表达式<br/>搜索整个项目，并一键替换所有匹配项。</span>
          <div class="empty-actions"><button class="btn btn-primary btn-sm" data-search-empty="open">${icon('FolderOpen', 14)} 打开文件夹</button></div>
        </div>`;
      return;
    }
    if (loading) { resultsEl.innerHTML = ''; return; }
    if (errorMsg) { resultsEl.innerHTML = `<div class="empty-state" style="padding-top:22px">${icon('AlertTriangle', 24, 'empty-icon')}<span>${escapeHtml(errorMsg)}</span></div>`; return; }
    if (!results) {
      resultsEl.innerHTML = `<div class="empty-state" style="padding-top:22px">${icon('Search', 24, 'empty-icon')}<span>支持正则、全字匹配与通配符筛选<br/>点击结果可精确跳转到对应位置</span></div>`;
      return;
    }
    if (!results.matches.length) {
      resultsEl.innerHTML = `<div class="empty-state" style="padding-top:22px">${icon('CircleCheck', 24, 'empty-icon')}<span>没有找到与 “${escapeHtml(queryInput.value.trim())}” 匹配的内容<br/>可以尝试关闭大小写 / 全字匹配，或调整排除规则</span></div>`;
      return;
    }
    const groups = new Map();
    for (const m of results.matches) {
      if (!groups.has(m.path)) groups.set(m.path, { path: m.path, relPath: m.relPath, items: [] });
      groups.get(m.path).items.push(m);
    }
    let html = '';
    for (const group of groups.values()) {
      const collapsed = collapsedFiles.has(group.path);
      const name = basename(group.relPath);
      const dir = dirname(group.relPath);
      html += `<div class="result-file" data-file="${escapeHtml(group.path)}">
        <div class="result-file-head" data-result-head="${escapeHtml(group.path)}">
          <span class="tree-twisty ${collapsed ? '' : 'open'}">${icon('ChevronRight', 12)}</span>
          ${fileIconHtml(name, false, false, 14)}
          <span class="rf-name">${escapeHtml(name)}</span>
          <span class="rf-dir">${escapeHtml(dir === '.' ? '' : dir)}</span>
          <span class="badge">${group.items.length}</span>
        </div>
        <div class="result-lines ${collapsed ? 'hidden' : ''}">
          ${group.items.map((m) => `<div class="result-line" data-result-path="${escapeHtml(group.path)}" data-line="${m.line}" data-col="${m.matches[0].column}" data-end="${m.matches[0].endColumn}">
            <span class="rl-no">${m.line}</span>
            <span class="rl-text">${highlightLine(m.lineText, m.matches)}</span>
          </div>`).join('')}
        </div>
      </div>`;
    }
    if (results.truncated) html += `<div class="faint" style="padding:8px 14px;font-size:11px">结果超过上限已截断，请缩小关键词或添加筛选条件。</div>`;
    resultsEl.innerHTML = html;
  }

  async function runSearch() {
    const ws = ctx.state.workspace;
    const query = queryInput.value;
    if (!ws) { results = null; errorMsg = ''; loading = false; renderSummary(); renderResults(); return; }
    if (!query) { results = null; errorMsg = ''; loading = false; seq++; renderSummary(); renderResults(); return; }
    const mySeq = ++seq;
    loading = true;
    errorMsg = '';
    renderSummary();
    renderResults();
    try {
      const res = await api.search.inWorkspace(ws.path, query, {
        ...opts(),
        include: includeInput.value.trim(),
        exclude: excludeInput.value.trim()
      });
      if (mySeq !== seq) return;
      results = res;
      loading = false;
      renderSummary();
      renderResults();
    } catch (err) {
      if (mySeq !== seq) return;
      loading = false;
      results = null;
      errorMsg = err.message || '搜索失败';
      renderSummary();
      renderResults();
    }
  }

  const debouncedSearch = debounce(() => runSearch(), 280);

  queryInput.addEventListener('input', () => { collapsedFiles.clear(); debouncedSearch(); });
  queryInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); debouncedSearch.cancel(); collapsedFiles.clear(); runSearch(); }
    if (e.key === 'Escape') { queryInput.value = ''; results = null; errorMsg = ''; debouncedSearch.cancel(); runSearch(); }
  });
  includeInput.addEventListener('input', () => debouncedSearch());
  excludeInput.addEventListener('input', () => debouncedSearch());
  includeInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') { debouncedSearch.cancel(); runSearch(); } });
  excludeInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') { debouncedSearch.cancel(); runSearch(); } });

  for (const btn of optButtons) {
    btn.addEventListener('click', () => {
      opts()[btn.dataset.opt] = !opts()[btn.dataset.opt];
      syncToggles();
      debouncedSearch.cancel();
      runSearch();
    });
  }
  replaceBtn.addEventListener('click', () => { replaceOpen = !replaceOpen; syncToggles(); if (replaceOpen) replaceInput.focus(); });
  filtersBtn.addEventListener('click', () => { filtersOpen = !filtersOpen; syncToggles(); if (filtersOpen) includeInput.focus(); });

  rootEl.querySelector('[data-act="refresh"]').addEventListener('click', () => { debouncedSearch.cancel(); runSearch(); });
  rootEl.querySelector('[data-act="clear"]').addEventListener('click', () => {
    queryInput.value = '';
    replaceInput.value = '';
    results = null; errorMsg = ''; loading = false; seq++;
    renderSummary(); renderResults(); queryInput.focus();
  });

  rootEl.querySelector('.view-actions').insertAdjacentHTML('beforebegin', '');
  // Replace-all button sits under the results summary and is rendered persistently when replace mode is open.
  const replaceAllBtn = document.createElement('button');
  replaceAllBtn.className = 'btn btn-secondary btn-sm';
  replaceAllBtn.style.cssText = 'display:none;margin:0 12px 6px;';
  replaceAllBtn.innerHTML = `${icon('ReplaceAll', 13)} 全部替换`;
  const searchForm = rootEl.querySelector('.search-form');
  searchForm.after(replaceAllBtn);

  function syncReplaceButton() {
    replaceAllBtn.style.display = replaceOpen ? 'inline-flex' : 'none';
  }
  replaceBtn.addEventListener('click', syncReplaceButton);
  syncReplaceButton();

  replaceAllBtn.addEventListener('click', async () => {
    const ws = ctx.state.workspace;
    const query = queryInput.value;
    if (!ws || !query) return;
    if (!results || !results.total) {
      ctx.overlays.toast('当前没有可替换的搜索结果', 'info', { timeout: 1800, record: false });
      return;
    }
    const replacement = replaceInput.value;
    const ok = await ctx.overlays.confirm({
      title: '全部替换',
      message: `将替换 ${results.files} 个文件中的 ${results.total} 处匹配，是否继续？`,
      detail: `查找：${query}    替换为：${replacement === '' ? '（空字符串）' : replacement}`,
      confirmLabel: '全部替换'
    });
    if (!ok) return;
    try {
      const res = await api.search.replace(ws.path, query, replacement, {
        ...opts(),
        include: includeInput.value.trim(),
        exclude: excludeInput.value.trim()
      });
      ctx.overlays.toast(res.replaced ? `已在 ${res.files} 个文件中替换 ${res.replaced} 处` : '没有发生替换', res.replaced ? 'success' : 'info');
      await ctx.editor.reloadCleanFiles?.();
      runSearch();
    } catch (err) {
      ctx.overlays.toast(err.message || '替换失败', 'error');
    }
  });

  resultsEl.addEventListener('click', async (e) => {
    const empty = e.target.closest('[data-search-empty]');
    if (empty) { ctx.workspace.openFolderDialog(); return; }
    const head = e.target.closest('[data-result-head]');
    if (head) {
      const file = head.dataset.resultHead;
      if (collapsedFiles.has(file)) collapsedFiles.delete(file); else collapsedFiles.add(file);
      renderResults();
      return;
    }
    const line = e.target.closest('[data-result-path]');
    if (!line) return;
    const path = line.dataset.resultPath;
    const lineNo = Number(line.dataset.line);
    const col = Number(line.dataset.col);
    const end = Number(line.dataset.end);
    if (ctx.state.activeGroupId !== 'search') { /* keep sidebar on search */ }
    await ctx.editor.revealLocation(path, { line: lineNo, column: col, endColumn: end, focus: true });
  });
  resultsEl.addEventListener('dblclick', async (e) => {
    const head = e.target.closest('[data-result-head]');
    if (!head) return;
    const file = head.dataset.resultHead;
    const grp = results?.matches.find((m) => m.path === file);
    if (!grp) return;
    await ctx.editor.revealLocation(file, { line: grp.line, column: grp.matches[0].column, endColumn: grp.matches[0].endColumn, focus: true });
  });

  function focus(selectionText) {
    syncToggles();
    if (typeof selectionText === 'string' && selectionText.trim() && !selectionText.includes('\n')) {
      queryInput.value = selectionText.trim();
      runSearch();
    }
    setTimeout(() => { queryInput.focus(); queryInput.select(); }, 30);
  }

  function onWorkspaceChanged() {
    collapsedFiles.clear();
    results = null; errorMsg = ''; loading = false; seq++;
    if (!ctx.state.workspace) {
      renderSummary();
      renderResults();
      return;
    }
    if (queryInput.value) runSearch();
    else { renderSummary(); renderResults(); }
  }

  // Restore previous query text (kept in state for session continuity).
  queryInput.value = ctx.state.search.query || '';
  syncToggles();
  renderSummary();
  renderResults();

  return { rootEl, focus, runSearch, onWorkspaceChanged };
}