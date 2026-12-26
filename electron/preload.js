'use strict';

const { contextBridge, ipcRenderer, webUtils } = require('electron');

function on(channel, callback) {
  const listener = (_event, payload) => {
    try { callback(payload); } catch (err) { console.error(`[preload] listener error on ${channel}:`, err); }
  };
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
}

const api = {
  platform: process.platform,
  isMac: process.platform === 'darwin',
  isDev: Boolean(process.env.VITE_DEV_SERVER_URL),
  getPathForFile(file) {
    try { return webUtils.getPathForFile(file) || ''; } catch (_) { return ''; }
  },
  window: {
    minimize: () => ipcRenderer.invoke('window:minimize'),
    toggleMaximize: () => ipcRenderer.invoke('window:toggleMaximize'),
    close: () => ipcRenderer.invoke('window:close'),
    confirmClose: () => ipcRenderer.send('app:confirmClose'),
    isMaximized: () => ipcRenderer.invoke('window:isMaximized'),
    setZoom: (factor) => ipcRenderer.invoke('window:setZoom', factor),
    toggleDevTools: () => ipcRenderer.invoke('app:toggleDevTools'),
    onMaximizedChange: (cb) => on('window:maximized', cb),
    onCloseRequest: (cb) => on('app:requestClose', cb)
  },
  dialog: {
    openFolder: () => ipcRenderer.invoke('dialog:openFolder'),
    openFile: () => ipcRenderer.invoke('dialog:openFile'),
    saveFile: (defaultPath) => ipcRenderer.invoke('dialog:saveFile', defaultPath),
    confirm: (opts) => ipcRenderer.invoke('dialog:confirm', opts),
    message: (opts) => ipcRenderer.invoke('dialog:message', opts)
  },
  clipboard: {
    writeText: (text) => ipcRenderer.invoke('clipboard:writeText', text),
    readText: () => ipcRenderer.invoke('clipboard:readText')
  },
  workspace: {
    getRecent: () => ipcRenderer.invoke('workspace:getRecent'),
    addRecent: (dir) => ipcRenderer.invoke('workspace:addRecent', dir),
    removeRecent: (dir) => ipcRenderer.invoke('workspace:removeRecent', dir),
    openDemo: (force) => ipcRenderer.invoke('workspace:openDemo', force)
  },
  fs: {
    readDir: (dir, excludes) => ipcRenderer.invoke('fs:readDir', { dir, excludes }),
    readFile: (file) => ipcRenderer.invoke('fs:readFile', file),
    writeFile: (file, content) => ipcRenderer.invoke('fs:writeFile', { file, content }),
    createFile: (file) => ipcRenderer.invoke('fs:createFile', file),
    createDir: (dir) => ipcRenderer.invoke('fs:createDir', dir),
    rename: (oldPath, newPath) => ipcRenderer.invoke('fs:rename', { oldPath, newPath }),
    delete: (target) => ipcRenderer.invoke('fs:delete', target),
    stat: (target) => ipcRenderer.invoke('fs:stat', target),
    watch: (root) => ipcRenderer.invoke('fs:watch', root),
    showInFolder: (target) => ipcRenderer.invoke('fs:showInFolder', target),
    listFiles: (root, excludes) => ipcRenderer.invoke('fs:listFiles', { root, excludes }),
    onChanged: (cb) => on('fs:changed', cb)
  },
  search: {
    inWorkspace: (root, query, opts) => ipcRenderer.invoke('search:inWorkspace', { root, query, opts }),
    replace: (root, query, replacement, opts) => ipcRenderer.invoke('search:replace', { root, query, replacement, opts })
  },
  git: {
    status: (root) => ipcRenderer.invoke('git:status', root),
    stage: (root, paths) => ipcRenderer.invoke('git:stage', { root, paths }),
    unstage: (root, paths) => ipcRenderer.invoke('git:unstage', { root, paths }),
    commit: (root, message) => ipcRenderer.invoke('git:commit', { root, message }),
    log: (root, limit) => ipcRenderer.invoke('git:log', { root, limit }),
    branches: (root) => ipcRenderer.invoke('git:branches', root),
    checkout: (root, name) => ipcRenderer.invoke('git:checkout', { root, name }),
    createBranch: (root, name) => ipcRenderer.invoke('git:createBranch', { root, name }),
    init: (root) => ipcRenderer.invoke('git:init', root),
    deleteBranch: (root, name, force) => ipcRenderer.invoke('git:deleteBranch', { root, name, force }),
    merge: (root, name) => ipcRenderer.invoke('git:merge', { root, name }),
    abortMerge: (root) => ipcRenderer.invoke('git:abortMerge', root),
    commitDetail: (root, hash) => ipcRenderer.invoke('git:commitDetail', { root, hash }),
    commitDiff: (root, hash, relPath, oldPath) => ipcRenderer.invoke('git:commitDiff', { root, hash, relPath, oldPath }),
    discard: (root, paths) => ipcRenderer.invoke('git:discard', { root, paths }),
    diff: (root, relPath, staged) => ipcRenderer.invoke('git:diff', { root, relPath, staged }),
    sync: (root, action) => ipcRenderer.invoke('git:sync', { root, action })
  },
  config: {
    getAll: () => ipcRenderer.invoke('config:getAll'),
    read: (name) => ipcRenderer.invoke('config:read', name),
    write: (name, content) => ipcRenderer.invoke('config:write', { name, content }),
    reset: (name) => ipcRenderer.invoke('config:reset', name),
    defaults: (name) => ipcRenderer.invoke('config:defaults', name),
    openDir: () => ipcRenderer.invoke('config:openDir'),
    exportBackup: () => ipcRenderer.invoke('config:export'),
    importBackup: () => ipcRenderer.invoke('config:import'),
    sync: (action, folder) => ipcRenderer.invoke('config:sync', { action, folder }),
    onChanged: (cb) => on('config:changed', cb)
  },
  extensions: {
    list: () => ipcRenderer.invoke('ext:list'),
    installVsix: (filePath) => ipcRenderer.invoke('ext:installVsix', filePath),
    setEnabled: (id, enabled) => ipcRenderer.invoke('ext:setEnabled', { id, enabled }),
    remove: (id) => ipcRenderer.invoke('ext:remove', id),
    openDir: () => ipcRenderer.invoke('ext:openDir'),
    toolchains: (force) => ipcRenderer.invoke('ext:toolchains', force)
  },
  remote: {
    list: () => ipcRenderer.invoke('remote:list'),
    saveProfile: (profile) => ipcRenderer.invoke('remote:saveProfile', profile),
    deleteProfile: (id) => ipcRenderer.invoke('remote:deleteProfile', id),
    connect: (id, secret) => ipcRenderer.invoke('remote:connect', { id, secret }),
    disconnect: (id) => ipcRenderer.invoke('remote:disconnect', id),
    home: (id) => ipcRenderer.invoke('remote:home', id)
  },
  pty: {
    create: (opts) => ipcRenderer.invoke('pty:create', opts),
    write: (id, data) => ipcRenderer.invoke('pty:write', { id, data }),
    resize: (id, cols, rows) => ipcRenderer.invoke('pty:resize', { id, cols, rows }),
    kill: (id) => ipcRenderer.invoke('pty:kill', id),
    onData: (cb) => on('pty:data', cb),
    onExit: (cb) => on('pty:exit', cb)
  },
  runner: {
    run: (payload) => ipcRenderer.invoke('runner:run', payload),
    kill: (id) => ipcRenderer.invoke('runner:kill', id),
    list: () => ipcRenderer.invoke('runner:list'),
    onEvent: (cb) => on('runner:event', cb)
  },
  debug: {
    start: (payload) => ipcRenderer.invoke('debug:start', payload),
    setBreakpoints: (file, lines) => ipcRenderer.invoke('debug:setBreakpoints', { file, lines }),
    control: (action) => ipcRenderer.invoke('debug:control', action),
    inspectFrame: (frameId) => ipcRenderer.invoke('debug:inspectFrame', frameId),
    evaluate: (expression, frameId) => ipcRenderer.invoke('debug:evaluate', { expression, frameId }),
    stop: () => ipcRenderer.invoke('debug:stop'),
    onEvent: (cb) => on('debug:event', cb)
  },
  settings: {
    get: () => ipcRenderer.invoke('settings:get'),
    set: (patch) => ipcRenderer.invoke('settings:set', patch),
    reset: () => ipcRenderer.invoke('settings:reset')
  },
  ai: {
    chat: (payload) => ipcRenderer.invoke('ai:chat', payload),
    providers: () => ipcRenderer.invoke('ai:providers'),
    listModels: (overrides) => ipcRenderer.invoke('ai:listModels', overrides),
    test: (overrides) => ipcRenderer.invoke('ai:test', overrides),
    onDelta: (callback) => {
      const listener = (_event, payload) => callback(payload);
      ipcRenderer.on('ai:stream', listener);
      return () => ipcRenderer.removeListener('ai:stream', listener);
    }
  },
  llm: {
    status: () => ipcRenderer.invoke('llm:status'),
    catalog: () => ipcRenderer.invoke('llm:catalog'),
    start: (overrides) => ipcRenderer.invoke('llm:start', overrides),
    stop: () => ipcRenderer.invoke('llm:stop'),
    download: (id) => ipcRenderer.invoke('llm:download', id),
    pull: (model) => ipcRenderer.invoke('llm:pull', model),
    onEvent: (callback) => {
      const listener = (_event, payload) => callback(payload);
      ipcRenderer.on('llm:event', listener);
      return () => ipcRenderer.removeListener('llm:event', listener);
    }
  },
  ade: {
    list: () => ipcRenderer.invoke('ade:list'),
    get: (id) => ipcRenderer.invoke('ade:get', id),
    start: (payload) => ipcRenderer.invoke('ade:start', payload),
    cancel: (id) => ipcRenderer.invoke('ade:cancel', id),
    rollback: (id) => ipcRenderer.invoke('ade:rollback', id),
    remove: (id) => ipcRenderer.invoke('ade:delete', id),
    diff: (id, relPath) => ipcRenderer.invoke('ade:diff', { id, relPath }),
    permissionResponse: (requestId, approved) => ipcRenderer.invoke('ade:permissionResponse', { requestId, approved }),
    onEvent: (callback) => {
      const listener = (_event, payload) => callback(payload);
      ipcRenderer.on('ade:event', listener);
      return () => ipcRenderer.removeListener('ade:event', listener);
    },
    onPermission: (callback) => {
      const listener = (_event, payload) => callback(payload);
      ipcRenderer.on('ade:permission', listener);
      return () => ipcRenderer.removeListener('ade:permission', listener);
    }
  },
  app: {
    getInfo: () => ipcRenderer.invoke('app:getInfo'),
    openExternal: (url) => ipcRenderer.invoke('shell:openExternal', url)
  }
};

contextBridge.exposeInMainWorld('nova', api);