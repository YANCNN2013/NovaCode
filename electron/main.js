'use strict';

const {
  app, BrowserWindow, ipcMain, dialog, shell, protocol, net, clipboard, Menu, nativeTheme
} = require('electron');
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const { pathToFileURL } = require('url');

if (process.env.NOVACODE_USER_DATA) {
  try {
    app.setPath('userData', path.resolve(process.env.NOVACODE_USER_DATA));
  } catch (err) {
    console.error('[main] failed to set userData:', err.message);
  }
}

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'nova',
    privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true, codeCache: true }
  }
]);

const storeDefaults = { recent: [], windowBounds: null };
if (process.env.NOVACODE_ALLOW_MULTI !== '1') {
  const gotLock = app.requestSingleInstanceLock();
  if (!gotLock) {
    app.quit();
  }
}

const { JsonStore, DEFAULT_SETTINGS } = require('./services/store');
const { ConfigManager } = require('./services/config');
const { RemoteManager, isRemote } = require('./services/remote');
const { ExtensionManager } = require('./services/extensions');
const files = require('./services/files');
const search = require('./services/search');
const git = require('./services/git');
const { TerminalManager } = require('./services/terminal');
const { RunnerManager } = require('./services/runner');
const { DebugManager } = require('./services/debugger');
const { LLMService } = require('./services/llm');
const { AgentManager } = require('./services/agent');

const isDev = Boolean(process.env.VITE_DEV_SERVER_URL);
const DIST_DIR = path.join(__dirname, '..', 'dist');
const DEMO_SOURCE = app.isPackaged
  ? path.join(process.resourcesPath, 'demo-workspace')
  : path.join(__dirname, '..', 'demo-workspace');

let mainWindow = null;
let allowClose = false;
let closeRequestPending = false;
let store = null;
let settings = null;
let config = null;
let remotes = null;
let extensions = null;
let llm = null;
let agent = null;
const pendingAgentPerms = new Map();
const terminals = new TerminalManager();
const runners = new RunnerManager();
const debuggerManager = new DebugManager();

const watcher = new files.WorkspaceWatcher((change) => {
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) win.webContents.send('fs:changed', change);
  }
});

function sendTo(win, channel, payload) {
  if (win && !win.isDestroyed()) win.webContents.send(channel, payload);
}

function broadcast(channel, payload) {
  for (const win of BrowserWindow.getAllWindows()) sendTo(win, channel, payload);
}

function registerAppProtocol() {
  protocol.handle('nova', async (request) => {
    try {
      const url = new URL(request.url);
      let rel = decodeURIComponent(url.pathname);
      if (!rel || rel === '/') rel = '/index.html';
      const target = path.normalize(path.join(DIST_DIR, rel));
      if (target !== DIST_DIR && !target.startsWith(DIST_DIR + path.sep)) {
        return new Response('Forbidden', { status: 403 });
      }
      if (!fs.existsSync(target)) {
        return new Response('Not Found', { status: 404 });
      }
      return await net.fetch(pathToFileURL(target).toString());
    } catch (err) {
      return new Response(`Bad Request: ${err.message}`, { status: 400 });
    }
  });
}

function sanitizeBounds(bounds) {
  if (!bounds || typeof bounds !== 'object') return null;
  const { screen } = require('electron');
  const displays = screen.getAllDisplays();
  const visible = displays.some((d) => {
    const wa = d.workArea;
    return bounds.x < wa.x + wa.width - 80 && bounds.x + bounds.width > wa.x + 80 && bounds.y < wa.y + wa.height - 40 && bounds.y + bounds.height > wa.y + 40;
  });
  return visible ? bounds : null;
}

function createWindow() {
  const saved = sanitizeBounds(store.get('windowBounds'));
  const win = new BrowserWindow({
    width: saved?.width || 1480,
    height: saved?.height || 920,
    x: saved?.x,
    y: saved?.y,
    minWidth: 1024,
    minHeight: 640,
    show: false,
    frame: false,
    backgroundColor: '#0b0d13',
    title: 'Nova ADE',
    icon: path.join(__dirname, '..', 'build', 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      spellcheck: false,
      backgroundThrottling: false
    }
  });
  mainWindow = win;
  allowClose = false;
  closeRequestPending = false;
  if (saved && saved.isMaximized) win.maximize();

  win.once('ready-to-show', () => {
    win.show();
    try {
      const zoom = Number(settings.get('zoomFactor')) || 1;
      win.webContents.setZoomFactor(Math.min(2, Math.max(0.6, zoom)));
    } catch (_) { /* noop */ }
  });

  win.on('maximize', () => sendTo(win, 'window:maximized', { maximized: true }));
  win.on('unmaximize', () => sendTo(win, 'window:maximized', { maximized: false }));

  win.on('close', (e) => {
    if (allowClose) {
      try {
        const b = win.getNormalBounds();
        store.set({ windowBounds: { ...b, isMaximized: win.isMaximized() } });
      } catch (_) { /* noop */ }
      return;
    }
    e.preventDefault();
    if (closeRequestPending) return;
    closeRequestPending = true;
    sendTo(win, 'app:requestClose', {});
    setTimeout(() => { closeRequestPending = false; }, 800);
  });

  win.on('closed', () => {
    if (mainWindow === win) mainWindow = null;
  });

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    const current = win.webContents.getURL();
    if (url !== current && !url.startsWith('nova://') && !url.startsWith('http://localhost:5173')) {
      e.preventDefault();
      if (/^https?:\/\//i.test(url)) shell.openExternal(url);
    }
  });

  if (isDev) {
    win.loadURL(process.env.VITE_DEV_SERVER_URL);
    if (process.env.NOVACODE_DEVTOOLS === '1') win.webContents.openDevTools({ mode: 'detach' });
  } else {
    win.loadURL('nova://app/index.html');
  }
  win.webContents.on('did-fail-load', (_e, code, desc, url) => {
    console.error('[main] did-fail-load:', code, desc, url);
  });
}

function addRecent(dir) {
  const recent = Array.isArray(store.get('recent')) ? store.get('recent') : [];
  const next = [
    { path: dir, name: path.basename(dir) || dir, openedAt: Date.now() },
    ...recent.filter((r) => r.path !== dir)
  ].slice(0, 12);
  store.set({ recent: next });
  return next;
}

async function openDemo(force) {
  if (!fs.existsSync(DEMO_SOURCE)) throw new Error(`找不到内置示例项目：${DEMO_SOURCE}`);
  const target = process.env.NOVACODE_DEMO_DIR
    ? path.resolve(process.env.NOVACODE_DEMO_DIR)
    : path.join(app.getPath('documents'), 'NovaCode-Demo');
  if (force && fs.existsSync(target)) await fsp.rm(target, { recursive: true, force: true });
  if (!fs.existsSync(target)) {
    await files.copyRecursive(DEMO_SOURCE, target);
  }
  addRecent(target);
  return target;
}

function registerIpc() {
  // ---------- window ----------
  ipcMain.handle('window:minimize', (e) => {
    const win = BrowserWindow.fromWebContents(e.sender);
    if (win) win.minimize();
  });
  ipcMain.handle('window:toggleMaximize', (e) => {
    const win = BrowserWindow.fromWebContents(e.sender);
    if (!win) return false;
    if (win.isMaximized()) win.unmaximize();
    else win.maximize();
    return win.isMaximized();
  });
  ipcMain.handle('window:close', (e) => {
    const win = BrowserWindow.fromWebContents(e.sender);
    if (win) win.close();
  });
  ipcMain.handle('window:isMaximized', (e) => {
    const win = BrowserWindow.fromWebContents(e.sender);
    return Boolean(win && win.isMaximized());
  });
  ipcMain.handle('window:setZoom', (e, factor) => {
    const value = Math.min(2, Math.max(0.6, Number(factor) || 1));
    e.sender.setZoomFactor(value);
    return value;
  });
  ipcMain.on('app:confirmClose', () => {
    allowClose = true;
    if (mainWindow) mainWindow.close();
  });
  ipcMain.handle('app:toggleDevTools', (e) => {
    e.sender.toggleDevTools();
    return true;
  });

  // ---------- dialogs ----------
  ipcMain.handle('dialog:openFolder', async (e) => {
    const win = BrowserWindow.fromWebContents(e.sender);
    const res = await dialog.showOpenDialog(win, {
      title: '打开文件夹',
      properties: ['openDirectory', 'createDirectory'],
      buttonLabel: '打开文件夹'
    });
    return res.canceled || !res.filePaths.length ? null : res.filePaths[0];
  });
  ipcMain.handle('dialog:openFile', async (e) => {
    const win = BrowserWindow.fromWebContents(e.sender);
    const res = await dialog.showOpenDialog(win, {
      title: '打开文件',
      properties: ['openFile', 'multiSelections'],
      buttonLabel: '打开'
    });
    return res.canceled ? [] : res.filePaths;
  });
  ipcMain.handle('dialog:saveFile', async (e, defaultPath) => {
    const win = BrowserWindow.fromWebContents(e.sender);
    const res = await dialog.showSaveDialog(win, {
      title: '另存为',
      defaultPath: defaultPath || undefined,
      buttonLabel: '保存'
    });
    return res.canceled || !res.filePath ? null : res.filePath;
  });
  ipcMain.handle('dialog:confirm', async (e, opts = {}) => {
    const win = BrowserWindow.fromWebContents(e.sender);
    const res = await dialog.showMessageBox(win, {
      type: opts.danger ? 'warning' : 'question',
      title: opts.title || 'Nova ADE',
      message: opts.message || '确定要继续吗？',
      detail: opts.detail || '',
      buttons: [opts.confirmLabel || '确定', opts.cancelLabel || '取消'],
      defaultId: opts.danger ? 1 : 0,
      cancelId: 1,
      noLink: true
    });
    return res.response === 0;
  });
  ipcMain.handle('dialog:message', async (e, opts = {}) => {
    const win = BrowserWindow.fromWebContents(e.sender);
    await dialog.showMessageBox(win, {
      type: opts.type || 'info',
      title: opts.title || 'Nova ADE',
      message: opts.message || '',
      detail: opts.detail || '',
      buttons: [opts.button || '好的'],
      noLink: true
    });
    return true;
  });

  // ---------- clipboard / shell ----------
  ipcMain.handle('clipboard:writeText', (_e, text) => {
    clipboard.writeText(String(text ?? ''));
    return true;
  });
  ipcMain.handle('clipboard:readText', () => clipboard.readText());
  ipcMain.handle('shell:openExternal', (_e, url) => {
    if (typeof url === 'string' && /^(https?:|mailto:)/i.test(url)) shell.openExternal(url);
    return true;
  });
  ipcMain.handle('fs:showInFolder', (_e, target) => {
    if (target && !isRemote(target)) shell.showItemInFolder(target);
    return true;
  });

  // ---------- workspace ----------
  ipcMain.handle('workspace:getRecent', () => {
    const recent = Array.isArray(store.get('recent')) ? store.get('recent') : [];
    const valid = recent.filter((r) => r && r.path && (isRemote(r.path) || fs.existsSync(r.path)));
    if (valid.length !== recent.length) store.set({ recent: valid });
    return valid;
  });
  ipcMain.handle('workspace:addRecent', (_e, dir) => addRecent(dir));
  ipcMain.handle('workspace:removeRecent', (_e, dir) => {
    const recent = (store.get('recent') || []).filter((r) => r.path !== dir);
    store.set({ recent });
    return recent;
  });
  ipcMain.handle('workspace:openDemo', (_e, force) => openDemo(Boolean(force)));

  // ---------- fs (local + ssh:// remote routing) ----------
  ipcMain.handle('fs:readDir', (_e, { dir, excludes } = {}) => isRemote(dir) ? remotes.readDir(dir, excludes) : files.readDir(dir, excludes));
  ipcMain.handle('fs:readFile', (_e, file) => isRemote(file) ? remotes.readFile(file) : files.readFileText(file));
  ipcMain.handle('fs:writeFile', (_e, { file, content } = {}) => isRemote(file) ? remotes.writeFile(file, content) : files.writeFileText(file, content));
  ipcMain.handle('fs:createFile', (_e, file) => isRemote(file) ? remotes.createFile(file) : files.createFile(file));
  ipcMain.handle('fs:createDir', (_e, dir) => isRemote(dir) ? remotes.createDir(dir) : files.createDir(dir));
  ipcMain.handle('fs:rename', (_e, { oldPath, newPath } = {}) => (isRemote(oldPath) || isRemote(newPath)) ? remotes.renamePath(oldPath, newPath) : files.renamePath(oldPath, newPath));
  ipcMain.handle('fs:delete', (_e, target) => isRemote(target) ? remotes.deletePath(target) : files.deletePath(target));
  ipcMain.handle('fs:stat', (_e, target) => isRemote(target) ? remotes.stat(target) : files.statPath(target));
  ipcMain.handle('fs:listFiles', (_e, { root, excludes } = {}) => isRemote(root) ? remotes.listFiles(root, excludes) : files.listFiles(root, excludes));
  ipcMain.handle('fs:watch', async (_e, root) => {
    await watcher.setRoot(root && !isRemote(root) ? root : null);
    return true;
  });

  // ---------- search ----------
  ipcMain.handle('search:inWorkspace', (_e, { root, query, opts } = {}) => isRemote(root) ? remotes.searchInWorkspace(root, query, opts || {}) : search.searchInWorkspace(root, query, opts || {}));
  ipcMain.handle('search:replace', (_e, { root, query, replacement, opts } = {}) => isRemote(root) ? remotes.replaceInWorkspace(root, query, replacement, opts || {}) : search.replaceInWorkspace(root, query, replacement, opts || {}));

  // ---------- git ----------
  ipcMain.handle('git:status', (_e, root) => git.getStatus(root));
  ipcMain.handle('git:stage', (_e, { root, paths } = {}) => git.stage(root, paths));
  ipcMain.handle('git:unstage', (_e, { root, paths } = {}) => git.unstage(root, paths));
  ipcMain.handle('git:commit', (_e, { root, message } = {}) => git.commit(root, message));
  ipcMain.handle('git:log', (_e, { root, limit } = {}) => git.getLog(root, limit || 30));
  ipcMain.handle('git:branches', (_e, root) => git.branches(root));
  ipcMain.handle('git:checkout', (_e, { root, name } = {}) => git.checkout(root, name));
  ipcMain.handle('git:createBranch', (_e, { root, name } = {}) => git.createBranch(root, name));
  ipcMain.handle('git:deleteBranch', (_e, { root, name, force } = {}) => git.deleteBranch(root, name, Boolean(force)));
  ipcMain.handle('git:merge', (_e, { root, name } = {}) => git.merge(root, name));
  ipcMain.handle('git:abortMerge', (_e, root) => git.abortMerge(root));
  ipcMain.handle('git:init', (_e, root) => git.initRepo(root));
  ipcMain.handle('git:discard', (_e, { root, paths } = {}) => git.discard(root, paths));
  ipcMain.handle('git:diff', (_e, { root, relPath, staged } = {}) => git.getDiff(root, relPath, Boolean(staged)));
  ipcMain.handle('git:commitDetail', (_e, { root, hash } = {}) => git.getCommit(root, hash));
  ipcMain.handle('git:commitDiff', (_e, { root, hash, relPath, oldPath } = {}) => git.getCommitFileDiff(root, hash, relPath, oldPath));
  ipcMain.handle('git:sync', (_e, { root, action } = {}) => git.sync(root, action));

  // ---------- terminal (local PTY + remote SSH shells) ----------
  ipcMain.handle('pty:create', (e, opts = {}) => {
    if (isRemote(opts.cwd)) return remotes.createPty(e.sender, opts);
    return terminals.create(e.sender, { ...opts, shell: opts.shell || settings.get('terminalShell') });
  });
  ipcMain.handle('pty:write', (_e, { id, data } = {}) => { if (remotes.writePty(id, data)) return true; terminals.write(id, data); return true; });
  ipcMain.handle('pty:resize', (_e, { id, cols, rows } = {}) => { if (remotes.resizePty(id, cols, rows)) return true; terminals.resize(id, cols, rows); return true; });
  ipcMain.handle('pty:kill', (_e, id) => { if (remotes.killPty(id)) return true; terminals.kill(id); return true; });

  // ---------- runner (local + remote exec) ----------
  ipcMain.handle('runner:run', (e, payload = {}) => (isRemote(payload.cwd) || isRemote(payload.file)) ? remotes.run(e.sender, payload) : runners.run(e.sender, payload));
  ipcMain.handle('runner:kill', (_e, id) => { if (remotes.killRun(id)) return true; runners.kill(id); return true; });
  ipcMain.handle('runner:list', () => runners.listRunners());

  // ---------- debugger ----------
  ipcMain.handle('debug:start', (e, payload = {}) => debuggerManager.start(e.sender, payload));
  ipcMain.handle('debug:setBreakpoints', (_e, { file, lines } = {}) => debuggerManager.setBreakpoints(file, lines));
  ipcMain.handle('debug:control', (_e, action) => debuggerManager.control(action));
  ipcMain.handle('debug:inspectFrame', (_e, frameId) => debuggerManager.inspectFrame(frameId));
  ipcMain.handle('debug:evaluate', (_e, { expression, frameId } = {}) => debuggerManager.evaluate(expression, frameId));
  ipcMain.handle('debug:stop', () => debuggerManager.stop());

  // ---------- JSON config center ----------
  const broadcastConfig = (name) => {
    const payload = { name, configDir: config.configDir };
    for (const win of BrowserWindow.getAllWindows()) sendTo(win, 'config:changed', payload);
  };
  ipcMain.handle('config:getAll', () => config.getAll());
  ipcMain.handle('config:read', (_e, name) => config.read(name));
  ipcMain.handle('config:write', (e, { name, content } = {}) => {
    config.writeJson(name, content);
    if (name === 'settings.json') {
      settings.reload();
      const z = Number(settings.get('zoomFactor')) || 1;
      if (!e.sender.isDestroyed()) e.sender.setZoomFactor(Math.min(2, Math.max(0.6, z)));
    }
    broadcastConfig(name);
    return { ok: true, settings: settings.get(), configDir: config.configDir };
  });
  ipcMain.handle('config:reset', (e, name) => {
    config.reset(name);
    if (name === 'settings.json') {
      settings.reload();
      const z = Number(settings.get('zoomFactor')) || 1;
      if (!e.sender.isDestroyed()) e.sender.setZoomFactor(Math.min(2, Math.max(0.6, z)));
    }
    broadcastConfig(name);
    return { ok: true, settings: settings.get() };
  });
  ipcMain.handle('config:defaults', (_e, name) => config.getDefaults(name));
  ipcMain.handle('config:openDir', async () => {
    const err = await shell.openPath(config.configDir);
    return err ? { ok: false, error: err } : { ok: true, dir: config.configDir };
  });
  ipcMain.handle('config:export', async (e) => {
    const win = BrowserWindow.fromWebContents(e.sender);
    const date = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const res = await dialog.showSaveDialog(win, {
      title: '导出 Nova ADE 配置备份',
      defaultPath: path.join(app.getPath('documents'), `NovaADE-config-${date}.json`),
      filters: [{ name: 'JSON 配置备份', extensions: ['json'] }],
      buttonLabel: '导出备份'
    });
    if (res.canceled || !res.filePath) return { canceled: true };
    const out = config.exportBundle(res.filePath, app.getVersion());
    return { canceled: false, ...out };
  });
  ipcMain.handle('config:import', async (e) => {
    const win = BrowserWindow.fromWebContents(e.sender);
    const res = await dialog.showOpenDialog(win, {
      title: '导入 Nova ADE 配置备份',
      properties: ['openFile'],
      filters: [{ name: 'JSON 配置备份', extensions: ['json'] }],
      buttonLabel: '导入'
    });
    if (res.canceled || !res.filePaths.length) return { canceled: true };
    const out = config.importBundle(res.filePaths[0]);
    settings.reload();
    const z = Number(settings.get('zoomFactor')) || 1;
    if (!e.sender.isDestroyed()) e.sender.setZoomFactor(Math.min(2, Math.max(0.6, z)));
    broadcastConfig('*');
    return { canceled: false, ...out, settings: settings.get() };
  });
  ipcMain.handle('config:sync', async (e, { action, folder } = {}) => {
    let dir = folder;
    if (!dir) {
      const win = BrowserWindow.fromWebContents(e.sender);
      const res = await dialog.showOpenDialog(win, { title: '选择用于多设备同步的文件夹（如 OneDrive / 坚果云 / iCloud 目录）', properties: ['openDirectory', 'createDirectory'], buttonLabel: '选择文件夹' });
      if (res.canceled || !res.filePaths.length) return { canceled: true };
      dir = res.filePaths[0];
      settings.set({ configSyncDir: dir });
    }
    if (action === 'push') {
      const out = config.syncToFolder(dir);
      broadcastConfig('*');
      return { canceled: false, action, folder: dir, ...out };
    }
    const out = config.syncFromFolder(dir);
    settings.reload();
    broadcastConfig('*');
    return { canceled: false, action, folder: dir, ...out, settings: settings.get() };
  });

  // ---------- VS Code 兼容扩展（VSIX）与工具链 ----------
  ipcMain.handle('ext:list', () => ({ extensions: extensions.listInstalled(), dir: extensions.extDir }));
  ipcMain.handle('ext:installVsix', async (e, filePath) => {
    let target = filePath;
    if (!target) {
      const win = BrowserWindow.fromWebContents(e.sender);
      const res = await dialog.showOpenDialog(win, { title: '安装 VS Code 扩展（.vsix）', properties: ['openFile'], filters: [{ name: 'VS Code 扩展包', extensions: ['vsix'] }], buttonLabel: '安装' });
      if (res.canceled || !res.filePaths.length) return { canceled: true };
      target = res.filePaths[0];
    }
    const meta = extensions.installVsix(target);
    return { canceled: false, extension: meta, extensions: extensions.listInstalled() };
  });
  ipcMain.handle('ext:setEnabled', (_e, { id, enabled } = {}) => extensions.setEnabled(id, Boolean(enabled)));
  ipcMain.handle('ext:remove', (_e, id) => extensions.remove(id));
  ipcMain.handle('ext:openDir', async () => { await shell.openPath(extensions.extDir); return true; });
  ipcMain.handle('ext:toolchains', (_e, force) => extensions.scanToolchains(Boolean(force)));

  // ---------- 远程开发（SSH） ----------
  ipcMain.handle('remote:list', () => ({ profiles: remotes.listProfiles(), sessions: remotes.listSessions() }));
  ipcMain.handle('remote:saveProfile', (_e, profile) => ({ profiles: remotes.upsertProfile(profile || {}), sessions: remotes.listSessions() }));
  ipcMain.handle('remote:deleteProfile', (_e, id) => ({ profiles: remotes.deleteProfile(id), sessions: remotes.listSessions() }));
  ipcMain.handle('remote:connect', async (_e, { id, secret } = {}) => {
    const info = await remotes.connect(id, secret || {});
    return { session: info, profiles: remotes.listProfiles() };
  });
  ipcMain.handle('remote:disconnect', (_e, id) => { remotes.disconnect(id); return { profiles: remotes.listProfiles(), sessions: remotes.listSessions() }; });
  ipcMain.handle('remote:home', async (_e, id) => {
    const info = remotes.sessionInfo(id);
    return info.connected ? info.home || '/' : '/';
  });

  // ---------- settings ----------
  ipcMain.handle('settings:get', () => settings.get());
  ipcMain.handle('settings:set', (e, patch = {}) => {
    const next = settings.set(patch);
    if (Object.prototype.hasOwnProperty.call(patch, 'zoomFactor')) {
      const z = Math.min(2, Math.max(0.6, Number(patch.zoomFactor) || 1));
      e.sender.setZoomFactor(z);
    }
    return next;
  });
  ipcMain.handle('settings:reset', (e) => {
    const next = settings.reset();
    e.sender.setZoomFactor(Number(next.zoomFactor) || 1);
    return next;
  });

  // ---------- AI / LLM ----------
  ipcMain.handle('ai:chat', (e, payload = {}) => llm.chat(settings.get(), payload, {
    onDelta: (delta, full) => sendTo(BrowserWindow.fromWebContents(e.sender), 'ai:stream', { requestId: payload.requestId || '', delta, full })
  }));
  ipcMain.handle('ai:providers', () => llm.providers());
  ipcMain.handle('ai:listModels', (_e, overrides = {}) => llm.listModels(settings.get(), overrides || {}));
  ipcMain.handle('ai:test', (_e, overrides = {}) => llm.testConnection(settings.get(), overrides || {}));
  ipcMain.handle('llm:status', () => llm.status(settings.get()));
  ipcMain.handle('llm:catalog', () => llm.catalog());
  ipcMain.handle('llm:start', (_e, overrides = {}) => llm.startLocal(settings.get(), overrides || {}));
  ipcMain.handle('llm:stop', () => llm.stopLocal());
  ipcMain.handle('llm:download', (_e, id) => llm.downloadModel(id));
  ipcMain.handle('llm:pull', (_e, model) => llm.pullOllama(model));

  // ---------- Nova ADE（智能体开发环境）----------
  ipcMain.handle('ade:list', () => agent.listSessions());
  ipcMain.handle('ade:get', (_e, id) => agent.getSession(id));
  ipcMain.handle('ade:start', (_e, payload = {}) => agent.startTask(payload || {}));
  ipcMain.handle('ade:cancel', (_e, id) => agent.cancelTask(id));
  ipcMain.handle('ade:rollback', (_e, id) => agent.rollbackTask(id));
  ipcMain.handle('ade:delete', (_e, id) => agent.deleteSession(id));
  ipcMain.handle('ade:diff', (_e, { id, relPath } = {}) => agent.getChangeDiff(id, relPath));
  ipcMain.handle('ade:permissionResponse', (_e, { requestId, approved } = {}) => {
    const pending = pendingAgentPerms.get(requestId);
    if (!pending) return { ok: false };
    clearTimeout(pending.timer);
    pendingAgentPerms.delete(requestId);
    pending.resolve({ approved: Boolean(approved) });
    return { ok: true };
  });

  // ---------- app ----------
  ipcMain.handle('app:getInfo', () => ({
    name: 'Nova ADE',
    version: app.getVersion(),
    platform: process.platform,
    arch: process.arch,
    isPackaged: app.isPackaged,
    electron: process.versions.electron,
    chrome: process.versions.chrome,
    node: process.versions.node,
    v8: process.versions.v8,
    userData: app.getPath('userData'),
    documents: app.getPath('documents'),
    settingsFile: config.filePath('settings.json'),
    configDir: config.configDir,
    extensionsDir: extensions.extDir,
    demoSource: DEMO_SOURCE,
    distDir: DIST_DIR
  }));
}

app.whenReady().then(() => {
  Menu.setApplicationMenu(null);
  store = new JsonStore(path.join(app.getPath('userData'), 'workspace-store.json'), storeDefaults);
  config = new ConfigManager(app.getPath('userData'), DEFAULT_SETTINGS);
  settings = new JsonStore(config.filePath('settings.json'), DEFAULT_SETTINGS);
  remotes = new RemoteManager(config);
  extensions = new ExtensionManager(config, app.getPath('userData'));
  llm = new LLMService({
    userDataDir: app.getPath('userData'),
    getSettings: () => settings.get(),
    emit: (ev) => broadcast('llm:event', ev)
  });
  agent = new AgentManager({
    userDataDir: app.getPath('userData'),
    getSettings: () => settings.get(),
    getLlm: () => llm,
    emit: (ev) => broadcast('ade:event', ev),
    requestPermission: (req) => new Promise((resolve) => {
      const win = mainWindow || BrowserWindow.getAllWindows()[0];
      if (!win) { resolve({ approved: false }); return; }
      const requestId = `perm_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      const timer = setTimeout(() => {
        pendingAgentPerms.delete(requestId);
        resolve({ approved: false, timeout: true });
      }, 120000);
      pendingAgentPerms.set(requestId, { resolve, timer });
      sendTo(win, 'ade:permission', { requestId, ...req });
    }),
    onFileChanged: (absPath, type) => broadcast('fs:changed', { type: type || 'change', path: absPath })
  });
  git.setRemoteAdapter({
    isRemote,
    execGit: (root, args) => remotes.execGit(root, args),
    readText: (root, rel) => remotes.readRel(root, rel),
    remove: (root, rel) => remotes.removeRel(root, rel)
  });
  registerAppProtocol();
  registerIpc();
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('second-instance', () => {
  if (mainWindow) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
  }
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

app.on('before-quit', () => {
  watcher.stop();
  terminals.killAll();
  runners.killAll();
  debuggerManager.stop();
  try { llm?.dispose(); } catch (_) { /* noop */ }
  try {
    for (const s of agent?.listSessions?.() || []) {
      if (s.status === 'running' || s.status === 'queued') agent.cancelTask(s.id);
    }
  } catch (_) { /* noop */ }
  for (const p of pendingAgentPerms.values()) { try { clearTimeout(p.timer); p.resolve({ approved: false }); } catch (_) { /* noop */ } }
  pendingAgentPerms.clear();
  try { remotes.disconnectAll(); } catch (_) { /* noop */ }
});