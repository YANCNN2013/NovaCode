'use strict';

const fs = require('fs');
const path = require('path');

const CONFIG_FILES = ['settings.json', 'keybindings.json', 'themes.json', 'snippets.json', 'locales.json', 'remote.json'];

const DEFAULT_FILES = {
  'keybindings.json': {
    version: 1,
    bindings: [
      { key: 'ctrl+alt+n', command: 'file.new', when: '' },
      { key: 'ctrl+alt+o', command: 'workspace.openFolderDialog', when: '' }
    ]
  },
  'themes.json': {
    version: 1,
    themes: []
  },
  'snippets.json': {
    version: 1,
    snippets: {
      markdown: [
        { prefix: 'todo', body: '- [ ] ${1:待办事项}', description: 'Markdown 待办事项' }
      ]
    }
  },
  'remote.json': {
    version: 1,
    profiles: []
  },
  'locales.json': {
    version: 1,
    customLocales: [],
    overrides: {}
  }
};

function clone(v) {
  return JSON.parse(JSON.stringify(v));
}

function pretty(value) {
  return JSON.stringify(value, null, 2) + '\n';
}

function validateFileName(name) {
  if (!CONFIG_FILES.includes(name)) throw new Error(`未知的配置文件：${name}`);
  return name;
}

class ConfigManager {
  constructor(userDataDir, defaultSettings) {
    this.userDataDir = userDataDir;
    this.configDir = path.join(userDataDir, 'config');
    this.defaultFiles = {
      ...clone(DEFAULT_FILES),
      'settings.json': clone(defaultSettings || {})
    };
    this.ensure();
  }

  filePath(name) {
    return path.join(this.configDir, validateFileName(name));
  }

  ensure() {
    fs.mkdirSync(this.configDir, { recursive: true });
    // Migrate pre-1.1 settings.json from the userData root into config/settings.json.
    const legacySettings = path.join(this.userDataDir, 'settings.json');
    const newSettings = path.join(this.configDir, 'settings.json');
    if (!fs.existsSync(newSettings) && fs.existsSync(legacySettings)) {
      try {
        fs.copyFileSync(legacySettings, newSettings);
      } catch (err) {
        console.error('[config] settings migration failed:', err.message);
      }
    }
    for (const name of CONFIG_FILES) {
      const target = this.filePath(name);
      if (!fs.existsSync(target)) {
        try {
          fs.writeFileSync(target, pretty(this.defaultFiles[name]), 'utf8');
        } catch (err) {
          console.error(`[config] failed to create ${name}:`, err.message);
        }
      }
    }
  }

  readRaw(name) {
    validateFileName(name);
    try {
      return fs.readFileSync(this.filePath(name), 'utf8');
    } catch (_) {
      return pretty(this.defaultFiles[name]);
    }
  }

  readJson(name, fallback = null) {
    validateFileName(name);
    try {
      const parsed = JSON.parse(this.readRaw(name));
      if (parsed && typeof parsed === 'object') return parsed;
    } catch (_) { /* corrupt: fall through */ }
    return fallback != null ? clone(fallback) : clone(this.defaultFiles[name]);
  }

  writeJson(name, content) {
    validateFileName(name);
    let text = typeof content === 'string' ? content : pretty(content);
    let parsed;
    try {
      parsed = JSON.parse(text);
    } catch (err) {
      throw new Error(`JSON 语法错误：${err.message}`);
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('配置文件顶层必须是 JSON 对象（{ ... }）');
    }
    fs.mkdirSync(this.configDir, { recursive: true });
    const target = this.filePath(name);
    const tmp = `${target}.tmp`;
    fs.writeFileSync(tmp, text.endsWith('\n') ? text : text + '\n', 'utf8');
    fs.renameSync(tmp, target);
    return parsed;
  }

  read(name) {
    validateFileName(name);
    const file = this.filePath(name);
    const content = this.readRaw(name);
    let parsed = null;
    let error = null;
    try { parsed = JSON.parse(content); } catch (err) { error = err.message; }
    let stat = null;
    try { stat = fs.statSync(file); } catch (_) { /* noop */ }
    return {
      name,
      path: file,
      content,
      parsed,
      error,
      updatedAt: stat ? stat.mtimeMs : null,
      size: stat ? stat.size : content.length
    };
  }

  getAll() {
    const files = {};
    for (const name of CONFIG_FILES) files[name] = this.read(name);
    return { configDir: this.configDir, files };
  }

  getDefaults(name) {
    validateFileName(name);
    return pretty(this.defaultFiles[name]);
  }

  reset(name) {
    validateFileName(name);
    return this.writeJson(name, pretty(this.defaultFiles[name]));
  }

  buildBundle(appVersion) {
    const files = {};
    for (const name of CONFIG_FILES) {
      files[name] = this.readJson(name, this.defaultFiles[name]);
    }
    return {
      format: 'nova-ade-config-backup',
      version: 1,
      app: 'Nova ADE',
      appVersion: appVersion || '',
      exportedAt: new Date().toISOString(),
      files
    };
  }

  exportBundle(destPath, appVersion) {
    if (!destPath) throw new Error('未指定备份文件路径');
    const bundle = this.buildBundle(appVersion);
    fs.mkdirSync(path.dirname(destPath), { recursive: true });
    fs.writeFileSync(destPath, pretty(bundle), 'utf8');
    return { path: destPath, files: Object.keys(bundle.files) };
  }

  importBundle(sourcePath) {
    if (!sourcePath) throw new Error('未指定备份文件路径');
    let parsed;
    try {
      parsed = JSON.parse(fs.readFileSync(sourcePath, 'utf8'));
    } catch (err) {
      throw new Error(`无法读取备份文件：${err.message}`);
    }
    const files = parsed && typeof parsed === 'object' && parsed.files && typeof parsed.files === 'object'
      ? parsed.files
      : (parsed && typeof parsed === 'object' ? parsed : null);
    if (!files) throw new Error('备份文件格式无效：缺少 files 字段');
    const written = [];
    for (const name of CONFIG_FILES) {
      if (files[name] && typeof files[name] === 'object' && !Array.isArray(files[name])) {
        this.writeJson(name, pretty(files[name]));
        written.push(name);
      }
    }
    if (!written.length) throw new Error('备份文件中没有可导入的 Nova ADE 配置');
    return { files: written, exportedAt: parsed.exportedAt || null, appVersion: parsed.appVersion || null };
  }

  syncToFolder(folder) {
    if (!folder) throw new Error('未指定同步文件夹');
    const targetDir = path.join(folder, 'NovaADE-config');
    fs.mkdirSync(targetDir, { recursive: true });
    for (const name of CONFIG_FILES) {
      const data = this.readJson(name, this.defaultFiles[name]);
      const target = path.join(targetDir, name);
      const tmp = `${target}.tmp`;
      fs.writeFileSync(tmp, pretty(data), 'utf8');
      fs.renameSync(tmp, target);
    }
    return { dir: targetDir, files: CONFIG_FILES.slice() };
  }

  syncFromFolder(folder) {
    if (!folder) throw new Error('未指定同步文件夹');
    const newDir = path.join(folder, 'NovaADE-config');
    const legacyDir = path.join(folder, 'NovaCode-config');
    const sourceDir = fs.existsSync(newDir) ? newDir : (fs.existsSync(legacyDir) ? legacyDir : newDir);
    if (!fs.existsSync(sourceDir)) throw new Error(`同步文件夹中不存在 NovaADE-config：${sourceDir}`);
    const imported = [];
    for (const name of CONFIG_FILES) {
      const source = path.join(sourceDir, name);
      if (!fs.existsSync(source)) continue;
      let parsed;
      try { parsed = JSON.parse(fs.readFileSync(source, 'utf8')); } catch (err) { throw new Error(`${name} 不是有效的 JSON：${err.message}`); }
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error(`${name} 顶层必须是 JSON 对象`);
      this.writeJson(name, pretty(parsed));
      imported.push(name);
    }
    if (!imported.length) throw new Error('同步文件夹中没有可导入的配置文件');
    return { dir: sourceDir, files: imported };
  }
}

module.exports = { ConfigManager, CONFIG_FILES, DEFAULT_FILES };