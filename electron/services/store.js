'use strict';

const fs = require('fs');
const path = require('path');

const DEFAULT_SETTINGS = {
  theme: 'nova-dark',
  accent: '#7c6cff',
  fontSize: 14,
  fontFamily: "'JetBrains Mono', 'Cascadia Code', 'Fira Code', Consolas, monospace",
  tabSize: 2,
  wordWrap: 'off',
  minimap: true,
  lineNumbers: 'on',
  autoSave: 'off',
  autoSaveDelay: 1000,
  formatOnSave: false,
  bracketPairColorization: true,
  stickyScroll: true,
  renderWhitespace: 'selection',
  terminalFontSize: 13,
  terminalShell: '',
  uiCompact: false,
  explorerExclude: ['node_modules', '.git', '.DS_Store'],
  aiProvider: 'local',
  aiBaseUrl: '',
  aiApiKey: '',
  aiModel: '',
  aiTemperature: 0.3,
  aiMaxTokens: 2048,
  llmLocalEngine: 'auto',
  llmLocalUrl: '',
  llmLocalModel: '',
  llmLocalModelPath: '',
  llmLocalServerPath: '',
  llmLocalPort: 11435,
  llmLocalContext: 4096,
  llmLocalGpuLayers: 0,
  llmLocalAutoStart: true,
  adeMaxSteps: 12,
  zoomFactor: 1,
  uiLanguage: 'zh-CN',
  configSyncDir: ''
};

class JsonStore {
  constructor(filePath, defaults = {}) {
    this.filePath = filePath;
    this.defaults = JSON.parse(JSON.stringify(defaults));
    this.data = JSON.parse(JSON.stringify(defaults));
    this.load();
  }

  load() {
    try {
      const raw = fs.readFileSync(this.filePath, 'utf8');
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        this.data = { ...this.defaults, ...parsed };
      }
    } catch (_) {
      // First run or corrupt file: fall back to defaults.
    }
  }

  save() {
    try {
      fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
      const tmp = `${this.filePath}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2), 'utf8');
      fs.renameSync(tmp, this.filePath);
    } catch (err) {
      console.error('[store] save failed:', err.message);
    }
  }

  get(key) {
    return key === undefined ? this.data : this.data[key];
  }

  reload() {
    this.data = JSON.parse(JSON.stringify(this.defaults));
    this.load();
    return this.data;
  }

  set(patch) {
    this.data = { ...this.data, ...patch };
    this.save();
    return this.data;
  }

  replace(next) {
    this.data = { ...this.defaults, ...next };
    this.save();
    return this.data;
  }

  reset() {
    this.data = JSON.parse(JSON.stringify(this.defaults));
    this.save();
    return this.data;
  }
}

module.exports = { JsonStore, DEFAULT_SETTINGS };