import * as monaco from 'monaco-editor';
import EditorWorker from 'monaco-editor/editor/editor.worker?worker';
import JsonWorker from 'monaco-editor/language/json/json.worker?worker';
import CssWorker from 'monaco-editor/language/css/css.worker?worker';
import HtmlWorker from 'monaco-editor/language/html/html.worker?worker';
import TsWorker from 'monaco-editor/language/typescript/ts.worker?worker';
import { hexToRgba } from '../core/utils.js';

self.MonacoEnvironment = {
  getWorker(_workerId, label) {
    if (label === 'json') return new JsonWorker();
    if (label === 'css' || label === 'scss' || label === 'less') return new CssWorker();
    if (label === 'html' || label === 'handlebars' || label === 'razor') return new HtmlWorker();
    if (label === 'typescript' || label === 'javascript') return new TsWorker();
    return new EditorWorker();
  }
};

const BASE_RULES = {
  'nova-dark': {
    base: 'vs-dark',
    isDark: true,
    colors: {
      'editor.background': '#0e1118',
      'editor.foreground': '#d7dce8',
      'editorLineNumber.foreground': '#3f4860',
      'editorLineNumber.activeForeground': '#a9b3cc',
      'editor.lineHighlightBackground': '#ffffff08',
      'editor.selectionHighlightBackground': '#7c6cff22',
      'editor.wordHighlightBackground': '#7c6cff24',
      'editor.wordHighlightStrongBackground': '#22d3ee24',
      'editor.findMatchBackground': '#7c6cff55',
      'editor.findMatchHighlightBackground': '#7c6cff30',
      'editorIndentGuide.background1': '#ffffff10',
      'editorIndentGuide.activeBackground1': '#7c6cff80',
      'editorWhitespace.foreground': '#ffffff20',
      'editorBracketMatch.background': '#7c6cff22',
      'editorBracketMatch.border': '#7c6cff90',
      'editorGutter.background': '#0e1118',
      'editorWidget.background': '#141927',
      'editorWidget.border': '#2a3249',
      'editorSuggestWidget.background': '#141927',
      'editorSuggestWidget.border': '#2a3249',
      'editorSuggestWidget.selectedBackground': '#2a3350',
      'editorSuggestWidget.highlightForeground': '#a79bff',
      'editorHoverWidget.background': '#141927',
      'editorHoverWidget.border': '#2a3249',
      'editorStickyScroll.background': '#0e1118',
      'editorStickyScrollHover.background': '#151a27',
      'minimap.background': '#0e1118',
      'scrollbarSlider.background': '#ffffff14',
      'scrollbarSlider.hoverBackground': '#ffffff22',
      'scrollbarSlider.activeBackground': '#ffffff30',
      'editorOverviewRuler.border': '#00000000',
      'editorGroupHeader.tabsBackground': '#0c0f16',
      'editorGroupHeader.tabsBorder': '#1c2232',
      'tab.inactiveBackground': '#0c0f16',
      'tab.activeBackground': '#0e1118',
      'tab.hoverBackground': '#141927',
      'tab.border': '#1c2232',
      'tab.activeBorderTop': '#7c6cff',
      'tab.activeForeground': '#e8ecf6',
      'tab.inactiveForeground': '#7d879e',
      'breadcrumb.background': '#0e1118',
      'breadcrumb.foreground': '#6f7992',
      'breadcrumb.focusForeground': '#c3cbe0',
      'menu.background': '#141927',
      'menu.foreground': '#d7dce8',
      'menu.selectionBackground': '#2a3350',
      'menu.border': '#2a3249',
      'input.background': '#0b0e15',
      'input.border': '#2a3249',
      'input.foreground': '#e8ecf6',
      'focusBorder': '#7c6cff',
      'list.hoverBackground': '#ffffff0c',
      'list.activeSelectionBackground': '#2a3350',
      'list.activeSelectionForeground': '#ffffff',
      'list.focusBackground': '#2a3350',
      'peekView.border': '#7c6cff'
    },
    rules: [
      { token: 'comment', foreground: '6b7690', fontStyle: 'italic' },
      { token: 'keyword', foreground: 'c792ea' },
      { token: 'keyword.control', foreground: 'c792ea' },
      { token: 'keyword.operator', foreground: '89ddff' },
      { token: 'string', foreground: 'a5e075' },
      { token: 'string.escape', foreground: 'f78c6c' },
      { token: 'number', foreground: 'f78c6c' },
      { token: 'regexp', foreground: 'f78c6c' },
      { token: 'type', foreground: 'ffcb6b' },
      { token: 'type.identifier', foreground: 'ffcb6b' },
      { token: 'identifier', foreground: 'd7dce8' },
      { token: 'function', foreground: '82aaff' },
      { token: 'variable', foreground: 'd7dce8' },
      { token: 'constant', foreground: 'f78c6c' },
      { token: 'operator', foreground: '89ddff' },
      { token: 'delimiter', foreground: '89ddff' },
      { token: 'delimiter.bracket', foreground: 'a6accd' },
      { token: 'tag', foreground: 'f07178' },
      { token: 'metatag', foreground: 'f07178' },
      { token: 'attribute.name', foreground: 'ffcb6b' },
      { token: 'attribute.value', foreground: 'a5e075' },
      { token: 'annotation', foreground: 'ffcb6b' },
      { token: 'namespace', foreground: 'ffcb6b' }
    ]
  },
  'nova-light': {
    base: 'vs',
    isDark: false,
    colors: {
      'editor.background': '#ffffff',
      'editor.foreground': '#242b3d',
      'editorLineNumber.foreground': '#b3bccf',
      'editorLineNumber.activeForeground': '#4b5675',
      'editor.lineHighlightBackground': '#5b5bd608',
      'editor.selectionHighlightBackground': '#5b5bd61c',
      'editor.wordHighlightBackground': '#5b5bd618',
      'editor.wordHighlightStrongBackground': '#0891b218',
      'editor.findMatchBackground': '#f59e0b55',
      'editor.findMatchHighlightBackground': '#f59e0b30',
      'editorIndentGuide.background1': '#e6e9f2',
      'editorIndentGuide.activeBackground1': '#5b5bd680',
      'editorWhitespace.foreground': '#cbd2e1',
      'editorBracketMatch.background': '#5b5bd61c',
      'editorBracketMatch.border': '#5b5bd690',
      'editorGutter.background': '#ffffff',
      'editorWidget.background': '#ffffff',
      'editorWidget.border': '#d5dbe9',
      'editorSuggestWidget.background': '#ffffff',
      'editorSuggestWidget.border': '#d5dbe9',
      'editorSuggestWidget.selectedBackground': '#eef0ff',
      'editorSuggestWidget.highlightForeground': '#4f46e5',
      'editorHoverWidget.background': '#ffffff',
      'editorHoverWidget.border': '#d5dbe9',
      'editorStickyScroll.background': '#ffffff',
      'editorStickyScrollHover.background': '#f4f6fb',
      'minimap.background': '#ffffff',
      'scrollbarSlider.background': '#1e293b14',
      'scrollbarSlider.hoverBackground': '#1e293b22',
      'scrollbarSlider.activeBackground': '#1e293b30',
      'editorOverviewRuler.border': '#00000000',
      'editorGroupHeader.tabsBackground': '#f2f4fa',
      'editorGroupHeader.tabsBorder': '#dde2ee',
      'tab.inactiveBackground': '#f2f4fa',
      'tab.activeBackground': '#ffffff',
      'tab.hoverBackground': '#e9edf6',
      'tab.border': '#dde2ee',
      'tab.activeBorderTop': '#5b5bd6',
      'tab.activeForeground': '#1c2438',
      'tab.inactiveForeground': '#6b7690',
      'breadcrumb.background': '#ffffff',
      'breadcrumb.foreground': '#7b869e',
      'breadcrumb.focusForeground': '#28314a',
      'menu.background': '#ffffff',
      'menu.foreground': '#242b3d',
      'menu.selectionBackground': '#eef0ff',
      'menu.border': '#d5dbe9',
      'input.background': '#ffffff',
      'input.border': '#d5dbe9',
      'input.foreground': '#242b3d',
      'focusBorder': '#5b5bd6',
      'list.hoverBackground': '#1e293b0a',
      'list.activeSelectionBackground': '#eef0ff',
      'list.activeSelectionForeground': '#1c2438',
      'list.focusBackground': '#eef0ff'
    },
    rules: [
      { token: 'comment', foreground: '8b95ab', fontStyle: 'italic' },
      { token: 'keyword', foreground: '7c3aed' },
      { token: 'keyword.control', foreground: '7c3aed' },
      { token: 'keyword.operator', foreground: '0284c7' },
      { token: 'string', foreground: '15803d' },
      { token: 'string.escape', foreground: 'c2410c' },
      { token: 'number', foreground: 'c2410c' },
      { token: 'regexp', foreground: 'c2410c' },
      { token: 'type', foreground: 'b45309' },
      { token: 'type.identifier', foreground: 'b45309' },
      { token: 'identifier', foreground: '242b3d' },
      { token: 'function', foreground: '2563eb' },
      { token: 'variable', foreground: '242b3d' },
      { token: 'constant', foreground: 'c2410c' },
      { token: 'operator', foreground: '0284c7' },
      { token: 'delimiter', foreground: '64748b' },
      { token: 'delimiter.bracket', foreground: '475569' },
      { token: 'tag', foreground: 'be123c' },
      { token: 'metatag', foreground: 'be123c' },
      { token: 'attribute.name', foreground: 'b45309' },
      { token: 'attribute.value', foreground: '15803d' }
    ]
  },
  synthwave: {
    base: 'vs-dark',
    isDark: true,
    colors: {
      'editor.background': '#120b20',
      'editor.foreground': '#f1e6ff',
      'editorLineNumber.foreground': '#5a437d',
      'editorLineNumber.activeForeground': '#ffb3ec',
      'editor.lineHighlightBackground': '#ff7edb0a',
      'editor.selectionHighlightBackground': '#ff7edb24',
      'editor.wordHighlightBackground': '#36f9f620',
      'editor.wordHighlightStrongBackground': '#ff7edb28',
      'editor.findMatchBackground': '#ff7edb55',
      'editor.findMatchHighlightBackground': '#ff7edb30',
      'editorIndentGuide.background1': '#ffffff12',
      'editorIndentGuide.activeBackground1': '#ff7edb90',
      'editorWhitespace.foreground': '#ffffff22',
      'editorBracketMatch.background': '#ff7edb26',
      'editorBracketMatch.border': '#ff7edb90',
      'editorGutter.background': '#120b20',
      'editorWidget.background': '#1b1130',
      'editorWidget.border': '#3b285c',
      'editorSuggestWidget.background': '#1b1130',
      'editorSuggestWidget.border': '#3b285c',
      'editorSuggestWidget.selectedBackground': '#35205a',
      'editorSuggestWidget.highlightForeground': '#36f9f6',
      'editorHoverWidget.background': '#1b1130',
      'editorHoverWidget.border': '#3b285c',
      'editorStickyScroll.background': '#120b20',
      'editorStickyScrollHover.background': '#1b1130',
      'minimap.background': '#120b20',
      'scrollbarSlider.background': '#ffffff16',
      'scrollbarSlider.hoverBackground': '#ffffff26',
      'scrollbarSlider.activeBackground': '#ffffff36',
      'editorOverviewRuler.border': '#00000000',
      'editorGroupHeader.tabsBackground': '#0e0819',
      'editorGroupHeader.tabsBorder': '#26193f',
      'tab.inactiveBackground': '#0e0819',
      'tab.activeBackground': '#120b20',
      'tab.hoverBackground': '#1b1130',
      'tab.border': '#26193f',
      'tab.activeBorderTop': '#ff4ecd',
      'tab.activeForeground': '#fff0ff',
      'tab.inactiveForeground': '#9a83bd',
      'breadcrumb.background': '#120b20',
      'breadcrumb.foreground': '#8e78b3',
      'breadcrumb.focusForeground': '#f1e6ff',
      'menu.background': '#1b1130',
      'menu.foreground': '#f1e6ff',
      'menu.selectionBackground': '#35205a',
      'menu.border': '#3b285c',
      'input.background': '#0d0718',
      'input.border': '#3b285c',
      'input.foreground': '#f1e6ff',
      'focusBorder': '#ff4ecd',
      'list.hoverBackground': '#ffffff0d',
      'list.activeSelectionBackground': '#35205a',
      'list.activeSelectionForeground': '#ffffff',
      'list.focusBackground': '#35205a'
    },
    rules: [
      { token: 'comment', foreground: '7d6a9e', fontStyle: 'italic' },
      { token: 'keyword', foreground: 'ff7edb' },
      { token: 'keyword.control', foreground: 'ff7edb' },
      { token: 'keyword.operator', foreground: '36f9f6' },
      { token: 'string', foreground: 'fede5d' },
      { token: 'string.escape', foreground: 'fe4450' },
      { token: 'number', foreground: 'fe4450' },
      { token: 'regexp', foreground: 'fe4450' },
      { token: 'type', foreground: '36f9f6' },
      { token: 'type.identifier', foreground: '36f9f6' },
      { token: 'identifier', foreground: 'f1e6ff' },
      { token: 'function', foreground: '72f1b8' },
      { token: 'variable', foreground: 'f1e6ff' },
      { token: 'constant', foreground: 'fe4450' },
      { token: 'operator', foreground: '36f9f6' },
      { token: 'delimiter', foreground: 'b6a1d9' },
      { token: 'delimiter.bracket', foreground: 'd3bdf5' },
      { token: 'tag', foreground: 'fe4450' },
      { token: 'metatag', foreground: 'fe4450' },
      { token: 'attribute.name', foreground: 'fede5d' },
      { token: 'attribute.value', foreground: '72f1b8' }
    ]
  }
};

export const THEMES = [
  { id: 'nova-dark', name: 'Nova Dark', description: '深邃暗夜 · 紫罗兰强调色', swatch: ['#0e1118', '#7c6cff', '#22d3ee'], defaultAccent: '#7c6cff' },
  { id: 'nova-light', name: 'Nova Light', description: '明亮清爽 · 靛蓝强调色', swatch: ['#ffffff', '#5b5bd6', '#0ea5e9'], defaultAccent: '#5b5bd6' },
  { id: 'synthwave', name: 'Synthwave', description: '霓虹暗紫 · 赛博复古', swatch: ['#120b20', '#ff4ecd', '#36f9f6'], defaultAccent: '#ff4ecd' }
];

const CUSTOM_RULES = new Map();

const SCOPE_TOKEN_MAP = [
  [/^comment|punctuation\.definition\.comment/i, 'comment'],
  [/^keyword\.operator/i, 'keyword.operator'],
  [/^keyword|^storage\.(type|modifier)\.(control|import)?/i, 'keyword'],
  [/^string\.regexp|^constant\.other\.character/i, 'regexp'],
  [/^string|^constant\.character/i, 'string'],
  [/^constant\.numeric|^constant\.language|^support\.constant/i, 'number'],
  [/^constant|^variable\.other\.constant/i, 'constant'],
  [/^entity\.name\.function|^support\.function/i, 'function'],
  [/^entity\.name\.(class|type)|^entity\.name\.namespace|^support\.(type|class)/i, 'type'],
  [/^entity\.name\.tag|^entity\.other\.attribute-name/i, 'tag'],
  [/^entity\.name\.attribute|^entity\.other\.attribute-name/i, 'attribute.name'],
  [/^entity\.other\.attribute-value/i, 'attribute.value'],
  [/^variable|^meta\.definition\.variable/i, 'variable'],
  [/^support\.type|^storage\.type/i, 'type'],
  [/^invalid/i, 'invalid'],
  [/^markup\.heading/i, 'keyword'],
  [/^markup\.inserted/i, 'string'],
  [/^markup\.deleted/i, 'number']
];

function tokenForScope(scope) {
  const first = String(scope || '').split(',')[0].trim();
  for (const [re, token] of SCOPE_TOKEN_MAP) if (re.test(first)) return token;
  return null;
}

function hexColor(v) {
  const s = String(v || '').trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{8}$/.test(s)) return s.slice(0, 6);
  if (/^[0-9a-fA-F]{6}$/.test(s)) return s;
  if (/^[0-9a-fA-F]{3}$/.test(s)) return s.split('').map((c) => c + c).join('');
  return null;
}

function normalizeCustomTheme(def) {
  if (!def || typeof def !== 'object') return null;
  const rawId = String(def.id || '').trim().toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '');
  if (!rawId || ['nova-dark', 'nova-light', 'synthwave'].includes(rawId)) return null;
  const baseRaw = String(def.base || def.uiTheme || (def.dark === false ? 'vs' : 'vs-dark')).toLowerCase();
  const base = baseRaw === 'vs' || baseRaw === 'hc-light' || baseRaw === 'light' ? 'vs' : 'vs-dark';
  const isDark = !String(def.uiTheme || '').includes('light') && def.dark !== false;
  const colors = def.colors && typeof def.colors === 'object' ? { ...def.colors } : {};
  let rules = Array.isArray(def.rules) ? def.rules.filter((r) => r && r.token) : [];
  if (!rules.length && Array.isArray(def.tokenColors)) {
    const seen = new Set();
    for (const tc of def.tokenColors) {
      if (!tc || !tc.settings) continue;
      const scopes = Array.isArray(tc.scope) ? tc.scope : String(tc.scope || '').split(',');
      const fg = hexColor(tc.settings.foreground);
      if (!fg) continue;
      for (const sc of scopes) {
        const token = tokenForScope(sc);
        if (!token || seen.has(token)) continue;
        seen.add(token);
        const rule = { token, foreground: fg };
        if (/italic/.test(String(tc.settings.fontStyle || ''))) rule.fontStyle = 'italic';
        else if (/bold/.test(String(tc.settings.fontStyle || ''))) rule.fontStyle = 'bold';
        rules.push(rule);
      }
    }
  }
  const ui = def.ui && typeof def.ui === 'object' ? { ...def.ui } : {};
  const accent = /^#[0-9a-fA-F]{6}$/.test(def.accent || '') ? def.accent : (hexColor(colors['editorCursor.foreground']) ? `#${hexColor(colors['editorCursor.foreground'])}` : (isDark ? '#7c6cff' : '#5b5bd6'));
  const swatch = Array.isArray(def.swatch) && def.swatch.length >= 3
    ? def.swatch.slice(0, 3)
    : [hexColor(colors['editor.background']) ? `#${hexColor(colors['editor.background'])}` : (isDark ? '#0e1118' : '#ffffff'), accent, hexColor(colors['editorLineNumber.activeForeground']) ? `#${hexColor(colors['editorLineNumber.activeForeground'])}` : '#22d3ee'];
  return {
    id: rawId,
    name: String(def.name || def.label || rawId),
    description: String(def.description || (def.source ? `来自 ${def.source}` : '自定义主题')),
    swatch,
    defaultAccent: accent,
    custom: true,
    isDark,
    base,
    fallback: isDark ? 'nova-dark' : 'nova-light',
    ui,
    spec: { base, isDark, colors, rules }
  };
}

export function registerCustomThemes(list, source = '') {
  for (let i = THEMES.length - 1; i >= 0; i--) if (THEMES[i].custom) THEMES.splice(i, 1);
  CUSTOM_RULES.clear();
  for (const item of Array.isArray(list) ? list : []) {
    const t = normalizeCustomTheme({ ...item, source: item.source || source });
    if (!t) continue;
    CUSTOM_RULES.set(t.id, t.spec);
    THEMES.push({
      id: t.id, name: t.name, description: t.description, swatch: t.swatch, defaultAccent: t.defaultAccent,
      custom: true, isDark: t.isDark, fallback: t.fallback, ui: t.ui
    });
  }
  return THEMES;
}

export function themeInfo(id) {
  return THEMES.find((t) => t.id === id) || THEMES[0];
}

const definedThemes = new Set();

export function applyMonacoTheme(themeId, accent) {
  const spec = CUSTOM_RULES.get(themeId) || BASE_RULES[themeId] || BASE_RULES['nova-dark'];
  const safeAccent = /^#[0-9a-fA-F]{6}$/.test(accent || '') ? accent : '#7c6cff';
  const name = `nova-${themeId}-${safeAccent.slice(1).toLowerCase()}`;
  if (!definedThemes.has(name)) {
    const accentColors = {
      'editorCursor.foreground': safeAccent,
      'editor.selectionBackground': hexToRgba(safeAccent, spec.isDark ? 0.32 : 0.22),
      'editor.inactiveSelectionBackground': hexToRgba(safeAccent, spec.isDark ? 0.16 : 0.12),
      'editorLineNumber.activeForeground': spec.isDark ? '#b7c0d8' : '#3e4966'
    };
    monaco.editor.defineTheme(name, {
      base: spec.base,
      inherit: true,
      rules: spec.rules,
      colors: { ...spec.colors, ...accentColors }
    });
    definedThemes.add(name);
  }
  monaco.editor.setTheme(name);
  return name;
}

const P_LANG_KEYWORDS = [
  'class', 'func', 'define', 'let', 'var', 'const', 'if', 'elif', 'else', 'while', 'for', 'in',
  'return', 'break', 'continue', 'try', 'catch', 'finally', 'raise', 'throw', 'new', 'import',
  'from', 'as', 'and', 'or', 'not', 'is', 'True', 'False', 'None', 'true', 'false', 'null',
  'public', 'private', 'static', 'extends', 'this', 'super', 'match', 'case', 'pass'
];
const P_LANG_TYPES = ['int', 'float', 'double', 'str', 'bool', 'list', 'dict', 'void', 'object', 'string', 'char', 'any', 'auto'];

let pLangRegistered = false;

export function registerPLang() {
  if (pLangRegistered) return;
  pLangRegistered = true;
  monaco.languages.register({ id: 'plang', extensions: ['.p'], aliases: ['P', 'P-Lang', 'p-lang'] });
  monaco.languages.setLanguageConfiguration('plang', {
    comments: { lineComment: '#', blockComment: ['/*', '*/'] },
    brackets: [['(', ')'], ['[', ']'], ['{', '}']],
    autoClosingPairs: [
      { open: '(', close: ')' }, { open: '[', close: ']' }, { open: '{', close: '}' },
      { open: '"', close: '"', notIn: ['string'] }, { open: "'", close: "'", notIn: ['string'] }
    ],
    surroundingPairs: [
      { open: '(', close: ')' }, { open: '[', close: ']' }, { open: '{', close: '}' },
      { open: '"', close: '"' }, { open: "'", close: "'" }
    ],
    indentationRules: {
      increaseIndentPattern: /^\s*(class|func|if|elif|else|while|for|try|catch|finally)\b.*[:{]\s*$/,
      decreaseIndentPattern: /^\s*(elif|else|catch|finally)\b/
    }
  });
  monaco.languages.setMonarchTokensProvider('plang', {
    defaultToken: '',
    tokenPostfix: '.p',
    keywords: P_LANG_KEYWORDS,
    typeKeywords: P_LANG_TYPES,
    operators: ['=', '==', '!=', '<', '>', '<=', '>=', '+', '-', '*', '/', '%', '**', '+=', '-=', '*=', '/=', '&&', '||', '!', '->', '=>', ':', '.', ',', ';', '?', '@'],
    symbols: /[=><!~?:&|+\-*\/\^%]+/,
    tokenizer: {
      root: [
        [/#.*$/, 'comment'],
        [/\/\/.*$/, 'comment'],
        [/\/\*/, 'comment', '@comment'],
        [/"""/, 'string', '@string3'],
        [/"/, 'string', '@string2'],
        [/'/, 'string', '@string1'],
        [/\b\d+(\.\d+)?([eE][+-]?\d+)?\b/, 'number'],
        [/[A-Za-z_]\w*/, { cases: { '@typeKeywords': 'type', '@keywords': 'keyword', '@default': 'identifier' } }],
        [/[{}()\[\]]/, '@brackets'],
        [/[;,.]/, 'delimiter'],
        [/@symbols/, { cases: { '@operators': 'operator', '@default': '' } }],
        [/\s+/, 'white']
      ],
      comment: [
        [/[^/*]+/, 'comment'],
        [/\*\//, 'comment', '@pop'],
        [/[/*]/, 'comment']
      ],
      string2: [
        [/[^\\"]+/, 'string'],
        [/\\./, 'string.escape'],
        [/"/, 'string', '@pop']
      ],
      string1: [
        [/[^\\']+/, 'string'],
        [/\\./, 'string.escape'],
        [/'/, 'string', '@pop']
      ],
      string3: [
        [/[^\\]+/, 'string'],
        [/\\./, 'string.escape'],
        [/"""/, 'string', '@pop']
      ]
    }
  });
  monaco.languages.registerCompletionItemProvider('plang', {
    triggerCharacters: ['.', ':'],
    provideCompletionItems(model, position) {
      const word = model.getWordUntilPosition(position);
      const range = new monaco.Range(position.lineNumber, word.startColumn, position.lineNumber, word.endColumn);
      const kws = [...P_LANG_KEYWORDS, ...P_LANG_TYPES].map((k) => ({ label: k, kind: monaco.languages.CompletionItemKind.Keyword, insertText: k, range }));
      return { suggestions: kws };
    }
  });
}

const NODE_GLOBALS = `
declare function require(id: string): any;
declare function require(id: string, options?: any): any;
declare const module: { exports: any; require: typeof require; id: string; filename: string };
declare const exports: any;
declare const __dirname: string;
declare const __filename: string;
declare const process: {
  argv: string[]; env: Record<string, string | undefined>; platform: string; version: string; versions: Record<string, string>;
  cwd(): string; exit(code?: number): never; nextTick(cb: (...args: any[]) => void, ...args: any[]): void;
  on(event: string, listener: (...args: any[]) => void): any; stdout: any; stderr: any;
};
declare const Buffer: any;
declare module 'fs' { const x: any; export = x; }
declare module 'path' { const x: any; export = x; }
declare module 'http' { const x: any; export = x; }
declare module 'node:test' { export const test: any; export const describe: any; export const it: any; }
declare module 'node:assert/strict' { const x: any; export = x; }
declare module 'assert' { const x: any; export = x; }
`;

const tsDefaults = monaco.languages.typescript;

export function setupTypeScriptDefaults() {
  const compiler = {
    target: tsDefaults.ScriptTarget.ES2022,
    module: tsDefaults.ModuleKind.ESNext,
    moduleResolution: tsDefaults.ModuleResolutionKind.NodeJs,
    allowNonTsExtensions: true,
    allowJs: true,
    checkJs: false,
    esModuleInterop: true,
    allowSyntheticDefaultImports: true,
    jsx: tsDefaults.JsxEmit.React,
    strict: false,
    noEmit: true
  };
  try {
    tsDefaults.typescriptDefaults.setCompilerOptions(compiler);
    tsDefaults.javascriptDefaults.setCompilerOptions(compiler);
    tsDefaults.typescriptDefaults.setDiagnosticsOptions({ noSemanticValidation: false, noSyntaxValidation: false });
    tsDefaults.javascriptDefaults.setDiagnosticsOptions({
      noSemanticValidation: false,
      noSyntaxValidation: false,
      diagnosticCodesToIgnore: [1108, 1378, 2318, 2792, 7016]
    });
    tsDefaults.typescriptDefaults.addExtraLib(NODE_GLOBALS, 'file:///nova/node-globals.d.ts');
    tsDefaults.javascriptDefaults.addExtraLib(NODE_GLOBALS, 'file:///nova/node-globals.d.ts');
  } catch (err) {
    console.warn('[monaco] TypeScript defaults setup failed:', err);
  }
}

export function configureMonaco() {
  registerPLang();
  setupTypeScriptDefaults();
}

export { monaco };
export default monaco;