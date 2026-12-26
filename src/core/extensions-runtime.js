/* Applies declarative capabilities from installed VSIX extensions (languages, grammars, snippets, themes, keybindings, commands). */
import { monaco } from '../editor/monaco.js';
import { registerLanguageDef, resetDynamicLanguages } from './icons.js';
import { setExtensionSnippets } from '../editor/snippets.js';

let extensionThemes = [];
let extensionKeybindings = [];
let registeredMonacoLangs = new Set();
let registeredProviders = new Set();

export function getExtensionThemes() {
  return extensionThemes;
}

export function getExtensionKeybindings() {
  return extensionKeybindings;
}

const TOKEN_RULES = [
  [/^comment|^punctuation\.definition\.comment/i, 'comment'],
  [/^string\.regexp|^constant\.other\.character/i, 'regexp'],
  [/^string|^constant\.character/i, 'string'],
  [/^constant\.numeric|^constant\.language|^support\.constant/i, 'number'],
  [/^constant/i, 'constant'],
  [/^keyword\.operator/i, 'operator'],
  [/^keyword|^storage\.(type|modifier)/i, 'keyword'],
  [/^entity\.name\.function|^support\.function/i, 'function'],
  [/^entity\.name\.(class|type|namespace|module)|^entity\.name\.tag|^support\.(type|class)|^storage\.type/i, 'type'],
  [/^entity\.other\.attribute-name|^entity\.name\.attribute/i, 'attribute.name'],
  [/^entity\.other\.attribute-value/i, 'attribute.value'],
  [/^variable|^meta\.definition\.variable/i, 'variable'],
  [/^invalid/i, 'invalid'],
  [/^markup\.heading/i, 'keyword'],
  [/^markup\.inserted/i, 'string'],
  [/^markup\.deleted/i, 'number']
];

function scopeToToken(scope) {
  const first = String(scope || '').split(',')[0].trim();
  for (const [re, tok] of TOKEN_RULES) if (re.test(first)) return tok;
  return 'identifier';
}

function regexFrom(src) {
  let s = String(src || '').trim();
  if (!s) return null;
  let flags = '';
  if (s.startsWith('(?i)')) { s = s.slice(4); flags = 'i'; }
  // Remove anchors that break Monarch's implicit position anchoring; keep lookarounds.
  s = s.replace(/^\^+/, '');
  if (!s) return null;
  try { return new RegExp(s, flags); } catch (_) {
    try { return new RegExp(s.replace(/\(\?[=!<][^)]*\)/g, ''), flags); } catch (_) { return null; }
  }
}

const GENERIC_KEYWORDS = /\b(if|else|elif|for|while|do|switch|case|default|break|continue|return|function|func|fn|def|class|struct|enum|interface|trait|impl|import|from|export|include|package|namespace|using|public|private|protected|static|const|let|var|val|mut|async|await|yield|try|catch|except|finally|throw|raise|new|this|self|super|extends|implements|true|false|null|nil|none|and|or|not|in|is|as|match|type|module|where|begin|end|then|fi|done)\b/;

function textMateToMonarch(grammar) {
  const repo = (grammar && grammar.repository) || {};
  let stateSeq = 0;
  const states = {};

  function buildRules(patterns, depth, activeIncludes) {
    const rules = [];
    if (!Array.isArray(patterns) || depth > 5) return rules;
    for (const p of patterns) {
      if (!p || typeof p !== 'object') continue;
      if (p.include) {
        const inc = String(p.include);
        if (inc.startsWith('#')) {
          const key = inc.slice(1);
          if (activeIncludes.has(key) || !repo[key]) continue;
          activeIncludes.add(key);
          const target = repo[key];
          const sub = target.patterns ? target.patterns : [target];
          rules.push(...buildRules(sub, depth + 1, activeIncludes));
          activeIncludes.delete(key);
        }
        continue;
      }
      const token = p.name ? scopeToToken(p.name) : (p.captures ? 'identifier' : 'identifier');
      if (p.match) {
        const re = regexFrom(p.match);
        if (re) rules.push([re, p.name ? scopeToToken(p.name) : (p.captures && p.captures[0] && p.captures[0].name ? scopeToToken(p.captures[0].name) : 'identifier')]);
      } else if (p.begin) {
        const bRe = regexFrom(p.begin);
        const eRe = p.end ? regexFrom(p.end) : null;
        if (!bRe) continue;
        if (eRe && depth < 4) {
          const stateName = `s${++stateSeq}`;
          const subPatterns = p.patterns || [];
          const subRules = buildRules(subPatterns, depth + 1, activeIncludes);
          states[stateName] = [[eRe, token, '@pop'], ...subRules];
          rules.push([bRe, token, `@${stateName}`]);
        } else {
          rules.push([bRe, token]);
        }
      }
    }
    return rules;
  }

  const root = buildRules(grammar && grammar.patterns, 0, new Set());
  if (!root.length) {
    return {
      ignoreCase: true,
      defaultToken: '',
      tokenizer: {
        root: [
          [/\/\/.*$/, 'comment'],
          [/#.*$/, 'comment'],
          [/\/\*/, 'comment', '@comment'],
          [/"/, 'string', '@dquote'],
          [/'/, 'string', '@squote'],
          [/`/, 'string', '@bquote'],
          [/\b\d+(\.\d+)?\b/, 'number'],
          [GENERIC_KEYWORDS, 'keyword'],
          [/[a-zA-Z_$][\w$]*/, 'identifier']
        ],
        comment: [[/\*\//, 'comment', '@pop'], [/./, 'comment']],
        dquote: [[/\\["\\]/, 'string'], [/"/, 'string', '@pop'], [/[^"\\]+/, 'string'], [/./, 'string']],
        squote: [[/\\['\\]/, 'string'], [/'/, 'string', '@pop'], [/[^'\\]+/, 'string'], [/./, 'string']],
        bquote: [[/\\`/, 'string'], [/`/, 'string', '@pop'], [/[^`\\]+/, 'string'], [/./, 'string']]
      }
    };
  }
  return {
    ignoreCase: Boolean(grammar && grammar.ignoreCase),
    defaultToken: '',
    tokenizer: { root, ...states }
  };
}

function ensureLanguage(id, meta = {}) {
  const lid = String(id || '').trim().toLowerCase();
  if (!lid) return null;
  const exts = (meta.extensions || []).map((e) => String(e || '').replace(/^\./, '').toLowerCase()).filter(Boolean);
  if (!registeredMonacoLangs.has(lid)) {
    const opts = { id: lid };
    if (exts.length) opts.extensions = exts.map((e) => '.' + e);
    if (Array.isArray(meta.aliases) && meta.aliases.length) opts.aliases = meta.aliases;
    if (Array.isArray(meta.filenames) && meta.filenames.length) opts.filenames = meta.filenames;
    try { monaco.languages.register(opts); } catch (_) { /* noop */ }
    registeredMonacoLangs.add(lid);
    // Provide basic editing behaviours for brand-new language ids on first registration.
    if (!registeredProviders.has(lid)) {
      try {
        monaco.languages.setLanguageConfiguration(lid, {
          comments: { lineComment: '//', blockComment: ['/*', '*/'] },
          brackets: [['{', '}'], ['[', ']'], ['(', ')']],
          autoClosingPairs: [
            { open: '{', close: '}' }, { open: '[', close: ']' }, { open: '(', close: ')' },
            { open: '"', close: '"', notIn: ['string'] }, { open: "'", close: "'", notIn: ['string'] }
          ],
          surroundingPairs: [
            { open: '{', close: '}' }, { open: '[', close: ']' }, { open: '(', close: ')' },
            { open: '"', close: '"' }, { open: "'", close: "'" }
          ]
        });
      } catch (_) { /* noop */ }
      registeredProviders.add(lid);
    }
  }
  return lid;
}

export function applyExtensions(installed, ctx) {
  resetDynamicLanguages();
  extensionThemes = [];
  extensionKeybindings = [];
  const snippetEntries = [];
  const summary = { languages: [], themes: [], keybindings: [], commands: [], snippets: 0 };
  const list = Array.isArray(installed) ? installed : [];
  for (const ext of list) {
    if (!ext || ext.enabled === false) continue;
    const extName = ext.displayName || ext.name || ext.id;
    const langs = Array.isArray(ext.languages) ? ext.languages : [];
    for (const lang of langs) {
      if (!lang || !lang.id) continue;
      const lid = String(lang.id).toLowerCase();
      const exts = (lang.extensions || []).map((e) => String(e || '').replace(/^\./, '').toLowerCase()).filter(Boolean);
      registerLanguageDef({ id: lid, name: lang.displayName || lang.name || lang.id, extensions: exts, filenames: lang.filenames, source: extName });
      ensureLanguage(lid, lang);
      if (!summary.languages.includes(lid)) summary.languages.push(lid);
    }
    for (const g of Array.isArray(ext.grammars) ? ext.grammars : []) {
      if (!g || !g.grammar) continue;
      let lid = String(g.language || '').toLowerCase().trim();
      if (!lid) {
        const scope = String(g.scopeName || '');
        const m = scope.match(/\.([a-z0-9_+-]+)$/i);
        if (m) lid = m[1].toLowerCase();
      }
      if (!lid) continue;
      const langMeta = langs.find((l) => String(l.id).toLowerCase() === lid) || {};
      ensureLanguage(lid, langMeta);
      try {
        monaco.languages.setMonarchTokensProvider(lid, textMateToMonarch(g.grammar));
        if (!summary.languages.includes(lid)) summary.languages.push(lid);
      } catch (err) {
        console.warn('[extensions] grammar conversion failed:', ext.id, g.scopeName, err);
      }
    }
    for (const sn of Array.isArray(ext.snippets) ? ext.snippets : []) {
      if (sn && sn.language && Array.isArray(sn.snippets)) {
        snippetEntries.push(sn);
        summary.snippets += sn.snippets.length;
      }
    }
    for (const th of Array.isArray(ext.themes) ? ext.themes : []) {
      if (!th || !th.id) continue;
      extensionThemes.push({
        id: th.id,
        name: `${th.name || th.id} · ${extName}`,
        description: `VSIX 主题 · ${extName}`,
        uiTheme: th.uiTheme,
        colors: th.colors || {},
        tokenColors: th.tokenColors || [],
        source: extName
      });
      summary.themes.push(th.name || th.id);
    }
    for (const kb of Array.isArray(ext.keybindings) ? ext.keybindings : []) {
      if (kb && kb.key && kb.command) {
        extensionKeybindings.push({ key: kb.key, command: kb.command, when: kb.when || '', ext: ext.id });
        summary.keybindings.push(kb);
      }
    }
    for (const c of Array.isArray(ext.commands) ? ext.commands : []) {
      if (!c || !c.command) continue;
      summary.commands.push(c);
      if (ctx?.commands && !ctx.commands.has(c.command)) {
        ctx.commands.register({
          id: c.command,
          title: c.title || c.command,
          category: c.category || extName,
          icon: 'Puzzle',
          run: () => {
            ctx.overlays?.toast?.(`扩展 ${extName} 声明的命令「${c.title || c.command}」：Nova ADE 以声明式方式兼容 VSIX，不执行扩展宿主 Node 代码。`, 'info', { timeout: 3200 });
          }
        });
      }
    }
  }
  setExtensionSnippets(snippetEntries);
  return summary;
}