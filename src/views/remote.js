/* Remote Development (SSH) sidebar view: host profiles, connections, remote directory browser. */
import { icon, fileIconHtml } from '../core/icons.js';
import { escapeHtml, basename, dirname } from '../core/utils.js';
import { t, applyI18nDom } from '../core/i18n.js';

function remoteUri(profileId, absPath) {
  const clean = '/' + String(absPath || '/').replace(/^\/+/, '');
  return `ssh://${encodeURIComponent(profileId)}${clean === '/' ? '/' : clean}`;
}

function parseRemote(uri) {
  if (typeof uri !== 'string' || !uri.startsWith('ssh://')) return null;
  const rest = uri.slice(6);
  const idx = rest.indexOf('/');
  const profileId = decodeURIComponent(idx < 0 ? rest : rest.slice(0, idx));
  let p = idx < 0 ? '/' : rest.slice(idx) || '/';
  if (!p.startsWith('/')) p = '/' + p;
  return { profileId, path: p.replace(/\/+$/, '') || '/' };
}

function joinRemotePath(base, name) {
  return (String(base || '/').replace(/\/+$/, '') + '/' + name).replace(/\/+/g, '/');
}

function parentRemotePath(p) {
  const s = String(p || '/').replace(/\/+$/, '');
  if (!s || s === '/') return '/';
  const i = s.lastIndexOf('/');
  return i <= 0 ? '/' : s.slice(0, i);
}

export function createRemoteView(ctx) {
  const api = window.nova;
  const sidebar = document.getElementById('sidebar');
  const rootEl = document.createElement('div');
  rootEl.className = 'sidebar-view';
  rootEl.dataset.view = 'remote';
  rootEl.innerHTML = `
    <div class="view-header">
      <span class="view-title" data-i18n="view.remote">远程开发</span>
      <div class="view-actions">
        <button class="icon-btn sm" data-remote-act="add" data-i18n-title="remote.addHost" title="添加主机">${icon('Plus', 15)}</button>
        <button class="icon-btn sm" data-remote-act="refresh" data-i18n-title="common.refresh" title="刷新">${icon('RefreshCw', 14)}</button>
      </div>
    </div>
    <div class="view-body"><div class="view-scroll" data-role="content"></div></div>`;
  sidebar.appendChild(rootEl);
  const contentEl = rootEl.querySelector('[data-role="content"]');

  let profiles = [];
  let sessions = [];
  let busy = new Set();
  let refreshing = false;
  let browser = null; // { profileId, path, entries, loading, error }
  let formOverlay = null;

  function isConnected(id) {
    return sessions.some((s) => s.profileId === id && s.connected);
  }

  function sessionOf(id) {
    return sessions.find((s) => s.profileId === id && s.connected);
  }

  function toast(msg, type = 'info', opts = {}) {
    try { ctx.overlays.toast(msg, type, { timeout: 2600, record: false, ...opts }); } catch (_) { /* noop */ }
  }

  async function refresh(force = false) {
    if (refreshing) return;
    refreshing = true;
    try {
      const data = await api.remote.list();
      profiles = data.profiles || [];
      sessions = data.sessions || [];
      if (browser && browser.profileId && !isConnected(browser.profileId)) browser = null;
      // If the current workspace is a remote folder, default the browser to its profile/path.
      if (!browser && ctx.state.workspace?.path && ctx.state.workspace.path.startsWith('ssh://')) {
        const parsed = parseRemote(ctx.state.workspace.path);
        if (parsed && isConnected(parsed.profileId)) {
          browser = { profileId: parsed.profileId, path: parsed.path, entries: null, loading: false, error: '' };
          loadBrowserDir(parsed.profileId, parsed.path);
        }
      }
      render();
    } catch (err) {
      if (force) toast(`远程主机列表加载失败：${err?.message || err}`, 'error');
    } finally {
      refreshing = false;
    }
  }

  function render() {
    applyI18nDom(rootEl);
    if (!profiles.length) {
      contentEl.innerHTML = `
        <div class="empty-state remote-empty" style="padding:30px 18px">
          ${icon('Server', 32, 'empty-icon')}
          <strong data-i18n="remote.noProfiles">还没有远程主机</strong>
          <span data-i18n="remote.noProfilesDesc"></span>
          <div class="empty-actions">
            <button class="btn btn-primary btn-sm" data-remote-act="add">${icon('Plus', 14)} <span data-i18n="remote.addHost">添加主机</span></button>
          </div>
        </div>
        <div class="remote-hint">${icon('Info', 13)}<span>SSH 密码 / 私钥口令只在连接时使用，不会写入 remote.json。支持密码、私钥与 ssh-agent 三种认证方式。</span></div>`;
      applyI18nDom(contentEl);
      return;
    }
    const cards = profiles.map((p) => {
      const connected = isConnected(p.id);
      const sess = sessionOf(p.id);
      const isBusy = busy.has(p.id);
      const authLabel = p.authType === 'privateKey' ? '私钥' : (p.authType === 'agent' ? 'ssh-agent' : '密码');
      return `<div class="remote-card ${connected ? 'connected' : ''}" data-profile="${escapeHtml(p.id)}">
        <div class="remote-card-top">
          <span class="remote-ico">${icon(connected ? 'Server' : 'HardDrive', 16)}</span>
          <div class="remote-card-title">
            <strong>${escapeHtml(p.name || `${p.username}@${p.host}`)}</strong>
            <span>${escapeHtml(p.username || '')}@${escapeHtml(p.host || '')}:${Number(p.port) || 22} · ${authLabel}</span>
          </div>
          <span class="remote-badge ${connected ? 'on' : ''}">${connected ? '已连接' : '未连接'}</span>
        </div>
        ${connected && sess ? `<div class="remote-session-line">${icon('FolderOpen', 12)} <span>${escapeHtml(sess.home || '/')}</span><small>连接于 ${new Date(sess.connectedAt || Date.now()).toLocaleTimeString()}</small></div>` : ''}
        <div class="remote-card-actions">
          ${connected
            ? `<button class="btn btn-primary btn-sm" data-remote-act="open-folder" data-id="${escapeHtml(p.id)}">${icon('FolderOpen', 13)} 打开远程文件夹</button>
               <button class="btn btn-secondary btn-sm" data-remote-act="disconnect" data-id="${escapeHtml(p.id)}" ${isBusy ? 'disabled' : ''}>${icon('Unplug', 13)} ${t('remote.disconnect')}</button>`
            : `<button class="btn btn-primary btn-sm" data-remote-act="connect" data-id="${escapeHtml(p.id)}" ${isBusy ? 'disabled' : ''}>${icon('Plug', 13)} ${isBusy ? '连接中…' : t('remote.connect')}</button>`}
          <span class="flex-1"></span>
          <button class="icon-btn sm" data-remote-act="edit" data-id="${escapeHtml(p.id)}" title="编辑主机">${icon('Pencil', 13)}</button>
          <button class="icon-btn sm" data-remote-act="delete" data-id="${escapeHtml(p.id)}" title="删除主机">${icon('Trash2', 13)}</button>
        </div>
        ${connected && browser && browser.profileId === p.id ? renderBrowser() : ''}
      </div>`;
    }).join('');
    contentEl.innerHTML = `
      <div class="remote-list">${cards}</div>
      <div class="remote-hint">${icon('Info', 13)}<span>远程文件通过 SFTP 读写，远程终端、搜索、运行与 Git 通过 SSH 执行；远程目录不支持文件监听，保存后可手动刷新。</span></div>`;
    applyI18nDom(contentEl);
  }

  function renderBrowser() {
    const b = browser;
    const upDisabled = b.path === '/' ? 'disabled' : '';
    const entries = Array.isArray(b.entries) ? b.entries : [];
    const sorted = [...entries].sort((a, c) => Number(Boolean(c.isDirectory)) - Number(Boolean(a.isDirectory)) || String(a.name).localeCompare(String(c.name)));
    const rows = sorted.map((ent) => `<button class="remote-entry" data-remote-act="entry" data-name="${escapeHtml(ent.name)}" data-dir="${ent.isDirectory ? '1' : '0'}">
      ${ent.isDirectory ? icon('Folder', 14, 'file-icon-folder') : fileIconHtml(ent.name, false, false, 14)}
      <span class="remote-entry-name">${escapeHtml(ent.name)}</span>
    </button>`).join('');
    return `<div class="remote-browser">
      <div class="remote-browser-bar">
        <button class="icon-btn sm" data-remote-act="browser-up" title="上级目录" ${upDisabled}>${icon('ArrowUp', 13)}</button>
        <input class="input remote-path-input" data-role="browser-path" value="${escapeHtml(b.path)}" spellcheck="false" />
        <button class="icon-btn sm" data-remote-act="browser-go" title="跳转">${icon('ArrowRight', 13)}</button>
        <button class="icon-btn sm" data-remote-act="browser-refresh" title="刷新目录">${icon('RefreshCw', 13)}</button>
      </div>
      <div class="remote-browser-actions">
        <button class="btn btn-primary btn-sm" data-remote-act="browser-open">${icon('FolderOpen', 13)} 打开此文件夹</button>
        <span class="remote-browser-uri">${escapeHtml(remoteUri(b.profileId, b.path))}</span>
      </div>
      <div class="remote-entries">
        ${b.loading ? `<div class="remote-browser-state">${icon('RefreshCw', 14)} 正在读取远程目录…</div>` : ''}
        ${b.error ? `<div class="remote-browser-state error">${icon('CircleX', 14)} ${escapeHtml(b.error)}</div>` : ''}
        ${!b.loading && !b.error && !sorted.length ? `<div class="remote-browser-state">空目录</div>` : ''}
        ${rows}
      </div>
    </div>`;
  }

  async function loadBrowserDir(profileId, path) {
    browser = { profileId, path: path || '/', entries: browser?.entries || null, loading: true, error: '' };
    render();
    try {
      const list = await api.fs.readDir(remoteUri(profileId, path || '/'));
      if (!browser || browser.profileId !== profileId || browser.path !== (path || '/')) return;
      browser.entries = Array.isArray(list) ? list : [];
      browser.loading = false;
    } catch (err) {
      if (!browser) return;
      browser.loading = false;
      browser.error = `无法读取远程目录：${err?.message || err}`;
      browser.entries = [];
    }
    render();
  }

  async function connect(profile) {
    if (busy.has(profile.id)) return;
    const secret = {};
    if (profile.authType === 'privateKey') {
      const res = await ctx.overlays.openModal({
        title: `连接 ${profile.name || profile.host}`,
        message: `使用私钥 ${profile.privateKeyPath || '(未设置)'} 认证。若私钥已加密，请输入口令；未加密可直接留空并确定。`,
        icon: 'KeyRound',
        input: { type: 'password', placeholder: '私钥口令（可留空）', value: '' },
        buttons: [{ id: 'ok', label: '连接', kind: 'primary' }, { id: 'cancel', label: '取消', kind: 'secondary' }],
        cancelId: 'cancel'
      });
      if (res.id !== 'ok') return;
      if (res.value) secret.passphrase = res.value;
    } else if (profile.authType !== 'agent') {
      const res = await ctx.overlays.openModal({
        title: `连接 ${profile.name || profile.host}`,
        message: `请输入 ${profile.username}@${profile.host} 的 SSH 密码（仅本次会话使用，不会保存到磁盘）。`,
        icon: 'KeyRound',
        input: { type: 'password', placeholder: 'SSH 密码', value: '' },
        buttons: [{ id: 'ok', label: '连接', kind: 'primary' }, { id: 'cancel', label: '取消', kind: 'secondary' }],
        cancelId: 'cancel'
      });
      if (res.id !== 'ok') return;
      secret.password = res.value || '';
    }
    busy.add(profile.id);
    render();
    toast(`正在连接 ${profile.username}@${profile.host}…`, 'info', { timeout: 1600 });
    try {
      const out = await api.remote.connect(profile.id, secret);
      sessions = [out.session, ...sessions.filter((s) => s.profileId !== profile.id)];
      toast(`已连接到 ${profile.name || profile.host}`, 'success');
      browser = { profileId: profile.id, path: out.session?.home || '/', entries: null, loading: false, error: '' };
      await refresh(true);
      await loadBrowserDir(profile.id, out.session?.home || '/');
    } catch (err) {
      toast(`连接失败：${err?.message || err}`, 'error', { timeout: 4600 });
      busy.delete(profile.id);
      await refresh(true);
    }
    busy.delete(profile.id);
    render();
  }

  async function disconnect(id) {
    if (busy.has(id)) return;
    busy.add(id);
    try {
      const out = await api.remote.disconnect(id);
      sessions = out.sessions || [];
      if (browser && browser.profileId === id) browser = null;
      const ws = ctx.state.workspace?.path || '';
      if (ws.startsWith(`ssh://${encodeURIComponent(id)}/`)) {
        try { await ctx.workspace.closeFolder?.(); } catch (_) { /* noop */ }
      }
      toast('已断开远程连接', 'info');
    } catch (err) {
      toast(`断开失败：${err?.message || err}`, 'error');
    }
    busy.delete(id);
    await refresh(true);
  }

  async function openRemoteFolder(profile, path) {
    let target = path;
    if (!target) {
      try { target = await api.remote.home(profile.id); } catch (_) { target = '/'; }
    }
    const uri = remoteUri(profile.id, target || '/');
    try {
      await ctx.workspace.openFolder(uri);
      toast(`已在远程主机 ${profile.name || profile.host} 打开 ${target || '/'}`, 'success', { timeout: 2200 });
    } catch (err) {
      toast(`打开远程文件夹失败：${err?.message || err}`, 'error', { timeout: 4200 });
    }
  }

  function openForm(profile) {
    const editing = Boolean(profile);
    const p = profile || { name: '', host: '', port: 22, username: '', authType: 'password', privateKeyPath: '' };
    if (formOverlay) formOverlay.remove();
    formOverlay = document.createElement('div');
    formOverlay.className = 'cfg-overlay remote-form-overlay';
    formOverlay.innerHTML = `
      <div class="remote-form" role="dialog" aria-modal="true">
        <div class="remote-form-head">
          <strong>${editing ? '编辑 SSH 主机' : '添加 SSH 主机'}</strong>
          <button class="icon-btn sm" data-form="cancel">${icon('X', 15)}</button>
        </div>
        <div class="remote-form-body">
          <label><span>显示名称</span><input class="input" data-field="name" value="${escapeHtml(p.name || '')}" placeholder="例如：生产服务器 / 实验室 GPU" /></label>
          <div class="remote-form-row">
            <label style="flex:2"><span>主机地址 *</span><input class="input" data-field="host" value="${escapeHtml(p.host || '')}" placeholder="192.168.1.10 或 example.com" spellcheck="false" /></label>
            <label style="flex:1"><span>端口</span><input class="input" data-field="port" type="number" min="1" max="65535" value="${Number(p.port) || 22}" /></label>
          </div>
          <label><span>用户名 *</span><input class="input" data-field="username" value="${escapeHtml(p.username || '')}" placeholder="root / ubuntu / 你的用户名" spellcheck="false" /></label>
          <label><span>认证方式</span>
            <select class="input" data-field="authType">
              <option value="password" ${p.authType === 'password' || !p.authType ? 'selected' : ''}>密码（每次连接时输入，不保存）</option>
              <option value="privateKey" ${p.authType === 'privateKey' ? 'selected' : ''}>私钥文件（支持口令）</option>
              <option value="agent" ${p.authType === 'agent' ? 'selected' : ''}>ssh-agent</option>
            </select>
          </label>
          <label data-field-row="privateKeyPath" style="${p.authType === 'privateKey' ? '' : 'display:none'}"><span>私钥路径</span><input class="input" data-field="privateKeyPath" value="${escapeHtml(p.privateKeyPath || '')}" placeholder="~/.ssh/id_ed25519" spellcheck="false" /></label>
          <div class="remote-form-note">${icon('ShieldCheck', 13)} 密码与私钥口令不会写入配置文件；remote.json 只保存主机、端口、用户名与认证方式。</div>
        </div>
        <div class="remote-form-actions">
          <button class="btn btn-secondary btn-sm" data-form="cancel">取消</button>
          <button class="btn btn-primary btn-sm" data-form="save">${icon('Save', 13)} 保存主机</button>
        </div>
      </div>`;
    document.body.appendChild(formOverlay);
    const select = formOverlay.querySelector('[data-field="authType"]');
    select.addEventListener('change', () => {
      const row = formOverlay.querySelector('[data-field-row="privateKeyPath"]');
      row.style.display = select.value === 'privateKey' ? '' : 'none';
    });
    formOverlay.addEventListener('mousedown', (e) => { if (e.target === formOverlay) closeForm(); });
    formOverlay.addEventListener('click', async (e) => {
      const act = e.target.closest('[data-form]')?.dataset.form;
      if (!act) return;
      if (act === 'cancel') { closeForm(); return; }
      if (act === 'save') {
        const val = (f) => formOverlay.querySelector(`[data-field="${f}"]`)?.value?.trim() || '';
        const next = {
          ...(profile || {}),
          name: val('name') || `${val('username')}@${val('host')}`,
          host: val('host'),
          port: Number(val('port')) || 22,
          username: val('username'),
          authType: val('authType') || 'password',
          privateKeyPath: val('authType') === 'privateKey' ? val('privateKeyPath') : ''
        };
        if (!next.host) { toast('请填写主机地址', 'error'); return; }
        if (!next.username) { toast('请填写用户名', 'error'); return; }
        if (next.authType === 'privateKey' && !next.privateKeyPath) { toast('使用私钥认证时请填写私钥路径', 'error'); return; }
        try {
          await api.remote.saveProfile(next);
          closeForm();
          toast(editing ? '主机配置已更新' : '已添加 SSH 主机', 'success', { timeout: 1800 });
          await refresh(true);
        } catch (err) {
          toast(`保存主机失败：${err?.message || err}`, 'error');
        }
      }
    });
    setTimeout(() => formOverlay?.querySelector('[data-field="host"]')?.focus(), 30);
  }

  function closeForm() {
    if (formOverlay) { formOverlay.remove(); formOverlay = null; }
  }

  contentEl.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-remote-act]');
    if (!btn) return;
    const act = btn.dataset.remoteAct;
    if (act === 'add') { openForm(null); return; }
    if (act === 'refresh') { await refresh(true); if (browser) loadBrowserDir(browser.profileId, browser.path); return; }
    if (act === 'edit') {
      const p = profiles.find((x) => x.id === btn.dataset.id);
      if (p) openForm(p);
      return;
    }
    if (act === 'delete') {
      const p = profiles.find((x) => x.id === btn.dataset.id);
      if (!p) return;
      const ok = await ctx.overlays.choice({
        title: '删除远程主机',
        message: `确定删除「${p.name || p.host}」吗？`,
        detail: '如果该主机已连接，连接会被断开；已打开的远程文件不会被关闭。',
        icon: 'Trash2',
        tone: 'warning',
        buttons: [{ id: 'ok', label: '删除', kind: 'danger' }, { id: 'cancel', label: '取消', kind: 'secondary' }],
        cancelId: 'cancel'
      });
      if (ok !== 'ok') return;
      try {
        await api.remote.deleteProfile(p.id);
        toast('已删除远程主机', 'info');
        await refresh(true);
      } catch (err) { toast(`删除失败：${err?.message || err}`, 'error'); }
      return;
    }
    if (act === 'connect') {
      const p = profiles.find((x) => x.id === btn.dataset.id);
      if (p) connect(p);
      return;
    }
    if (act === 'disconnect') { disconnect(btn.dataset.id); return; }
    if (act === 'open-folder') {
      const p = profiles.find((x) => x.id === btn.dataset.id);
      if (!p) return;
      if (btn.dataset.path) await openRemoteFolder(p, btn.dataset.path);
      else {
        let home = '/';
        try { home = await api.remote.home(p.id); } catch (_) { /* noop */ }
        browser = { profileId: p.id, path: home, entries: browser?.entries || null, loading: true, error: '' };
        render();
        await loadBrowserDir(p.id, home);
      }
      return;
    }
    if (!browser) return;
    if (act === 'browser-up') { loadBrowserDir(browser.profileId, parentRemotePath(browser.path)); return; }
    if (act === 'browser-go') {
      const input = contentEl.querySelector('[data-role="browser-path"]');
      const p = (input?.value || '/').trim() || '/';
      loadBrowserDir(browser.profileId, p.startsWith('/') ? p : '/' + p);
      return;
    }
    if (act === 'browser-refresh') { loadBrowserDir(browser.profileId, browser.path); return; }
    if (act === 'browser-open') {
      const p = profiles.find((x) => x.id === browser.profileId);
      if (p) openRemoteFolder(p, browser.path);
      return;
    }
    if (act === 'entry') {
      const name = btn.dataset.name;
      const isDir = btn.dataset.dir === '1';
      const full = joinRemotePath(browser.path, name);
      if (isDir) { loadBrowserDir(browser.profileId, full); return; }
      try {
        await ctx.editor.openFile(remoteUri(browser.profileId, full), { preview: false });
      } catch (err) {
        toast(`打开远程文件失败：${err?.message || err}`, 'error');
      }
    }
  });

  contentEl.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target?.matches?.('[data-role="browser-path"]')) {
      e.preventDefault();
      const p = e.target.value.trim() || '/';
      if (browser) loadBrowserDir(browser.profileId, p.startsWith('/') ? p : '/' + p);
    }
  });

  return {
    rootEl,
    refresh,
    render,
    onShow: () => { refresh(true); },
    refreshLocale: () => { applyI18nDom(rootEl); render(); },
    getProfiles: () => profiles,
    getSessions: () => sessions
  };
}