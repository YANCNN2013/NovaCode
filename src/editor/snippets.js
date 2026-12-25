const JS_SNIPPETS = [
  { label: 'log', detail: 'console.log', insertText: 'console.log(${1:value});' },
  { label: 'fn', detail: '函数声明', insertText: 'function ${1:name}(${2:params}) {\n\t${3:// TODO}\n}' },
  { label: 'afn', detail: '箭头函数', insertText: 'const ${1:name} = (${2:params}) => {\n\t${3:// TODO}\n};' },
  { label: 'for', detail: 'for 循环', insertText: 'for (let ${1:i} = 0; ${1:i} < ${2:length}; ${1:i}++) {\n\t${3:// TODO}\n}' },
  { label: 'forof', detail: 'for...of 循环', insertText: 'for (const ${1:item} of ${2:items}) {\n\t${3:// TODO}\n}' },
  { label: 'foreach', detail: '数组 forEach', insertText: '${1:items}.forEach((${2:item}, ${3:index}) => {\n\t${4:// TODO}\n});' },
  { label: 'try', detail: 'try / catch 块', insertText: 'try {\n\t${1:// TODO}\n} catch (${2:error}) {\n\tconsole.error(${2:error});\n}' },
  { label: 'cls', detail: '类声明', insertText: 'class ${1:Name} {\n\tconstructor(${2:params}) {\n\t\t${3:// TODO}\n\t}\n}' },
  { label: 'imp', detail: 'ES 模块导入', insertText: "import { ${2:name} } from '${1:module}';" },
  { label: 'exp', detail: '默认导出', insertText: 'export default ${1:value};' },
  { label: 'timeout', detail: '延时 Promise', insertText: 'await new Promise((resolve) => setTimeout(resolve, ${1:1000}));' },
  { label: 'fetch', detail: 'fetch 请求封装', insertText: 'const response = await fetch(${1:url});\nif (!response.ok) throw new Error(`HTTP ${response.status}`);\nconst data = await response.json();' }
];

const PY_SNIPPETS = [
  { label: 'def', detail: '函数定义', insertText: 'def ${1:name}(${2:args}):\n\t${3:pass}' },
  { label: 'class', detail: '类定义', insertText: 'class ${1:Name}:\n\tdef __init__(self${2:, value}):\n\t\tself.${3:value} = ${4:value}' },
  { label: 'ifmain', detail: '主程序入口', insertText: "if __name__ == '__main__':\n\t${1:main()}" },
  { label: 'for', detail: 'for 循环', insertText: 'for ${1:item} in ${2:items}:\n\t${3:pass}' },
  { label: 'try', detail: 'try / except 块', insertText: 'try:\n\t${1:pass}\nexcept ${2:Exception} as ${3:exc}:\n\tprint(${3:exc})' },
  { label: 'with', detail: 'with 上下文管理器', insertText: 'with open(${1:path}, "${2:r}", encoding="utf-8") as ${3:f}:\n\t${4:data = f.read()}' }
];

const CSS_SNIPPETS = [
  { label: 'flex', detail: '弹性布局', insertText: 'display: flex;\nalign-items: center;\njustify-content: ${1:space-between};\ngap: ${2:8px};' },
  { label: 'grid', detail: '网格布局', insertText: 'display: grid;\ngrid-template-columns: repeat(${1:3}, minmax(0, 1fr));\ngap: ${2:16px};' },
  { label: 'center', detail: '绝对居中', insertText: 'display: flex;\nalign-items: center;\njustify-content: center;' },
  { label: 'transition', detail: '平滑过渡', insertText: 'transition: ${1:all} ${2:.2s} ${3:ease};' }
];

const HTML_SNIPPETS = [
  {
    label: '!',
    detail: 'HTML5 页面骨架',
    insertText: '<!doctype html>\n<html lang="zh-CN">\n<head>\n\t<meta charset="UTF-8" />\n\t<meta name="viewport" content="width=device-width, initial-scale=1.0" />\n\t<title>${1:Document}</title>\n</head>\n<body>\n\t${2}\n</body>\n</html>'
  }
];

const LANGUAGE_ALIASES = {
  js: 'javascript', javascript: 'javascript', jsx: 'javascriptreact', javascriptreact: 'javascriptreact',
  ts: 'typescript', typescript: 'typescript', tsx: 'typescriptreact', typescriptreact: 'typescriptreact',
  py: 'python', python: 'python', python3: 'python',
  css: 'css', scss: 'scss', sass: 'scss', less: 'less',
  html: 'html', htm: 'html', vue: 'html', svelte: 'html',
  md: 'markdown', markdown: 'markdown',
  sh: 'shell', bash: 'shell', shell: 'shell', zsh: 'shell',
  c: 'c', 'c++': 'cpp', cpp: 'cpp', cxx: 'cpp',
  cs: 'csharp', csharp: 'csharp', rs: 'rust', rust: 'rust', rb: 'ruby', ruby: 'ruby',
  go: 'go', golang: 'go', java: 'java', kt: 'kotlin', kotlin: 'kotlin',
  json: 'json', jsonc: 'json', yaml: 'yaml', yml: 'yaml', toml: 'ini',
  sql: 'sql', pgsql: 'pgsql', mysql: 'mysql', plang: 'plang', lua: 'lua', php: 'php',
  perl: 'perl', r: 'r', dart: 'dart', swift: 'swift', xml: 'xml', plaintext: 'plaintext', txt: 'plaintext',
  dockerfile: 'dockerfile', docker: 'dockerfile', powershell: 'powershell', ps1: 'powershell', bat: 'bat', cmd: 'bat'
};

const BUILTIN = {
  javascript: JS_SNIPPETS,
  typescript: JS_SNIPPETS,
  javascriptreact: JS_SNIPPETS,
  typescriptreact: JS_SNIPPETS,
  python: PY_SNIPPETS,
  css: CSS_SNIPPETS,
  html: HTML_SNIPPETS
};

let customByLang = new Map();
let extensionByLang = new Map();
let registered = new Set();
let activeMonaco = null;
let activeCtx = null;

function canonicalLang(lang) {
  const low = String(lang || '').trim().toLowerCase();
  return LANGUAGE_ALIASES[low] || low;
}

function normalizeBody(body) {
  if (Array.isArray(body)) return body.join('\n');
  return body == null ? '' : String(body);
}

export function normalizeSnippet(raw) {
  if (!raw || typeof raw !== 'object') return null;
  // VS Code style { prefix, body, description } or Nova style { label, detail, insertText }
  const prefixRaw = raw.prefix != null ? raw.prefix : (raw.label != null ? raw.label : null);
  const bodyRaw = raw.body != null ? raw.body : raw.insertText;
  if (prefixRaw == null || bodyRaw == null) return null;
  const prefix = Array.isArray(prefixRaw) ? String(prefixRaw[0] || '') : String(prefixRaw);
  const insertText = normalizeBody(bodyRaw);
  if (!prefix || !insertText) return null;
  const description = String(raw.description != null ? raw.description : (raw.detail != null ? raw.detail : '自定义代码片段'));
  return {
    prefix,
    body: insertText,
    description,
    scope: raw.scope ? String(raw.scope) : ''
  };
}

function mapByLanguage(source) {
  const map = new Map();
  if (!source || typeof source !== 'object') return map;
  for (const [lang, list] of Object.entries(source)) {
    if (!Array.isArray(list)) continue;
    const key = canonicalLang(lang);
    const bucket = map.get(key) || [];
    for (const item of list) {
      const s = normalizeSnippet(item);
      if (s) bucket.push(s);
    }
    map.set(key, bucket);
  }
  return map;
}

export function setCustomSnippets(snippetObj) {
  customByLang = mapByLanguage(snippetObj);
  if (activeMonaco && activeCtx) syncProviders();
}

export function setExtensionSnippets(entries) {
  // entries: [{ language, snippets: [{ prefix, body, description }] }]
  const merged = {};
  for (const ent of Array.isArray(entries) ? entries : []) {
    if (!ent || !ent.language) continue;
    const langs = String(ent.language).split(',').map((x) => x.trim()).filter(Boolean);
    for (const lang of langs) {
      if (!merged[lang]) merged[lang] = [];
      merged[lang].push(...(Array.isArray(ent.snippets) ? ent.snippets : []));
    }
  }
  extensionByLang = mapByLanguage(merged);
  if (activeMonaco && activeCtx) syncProviders();
}

export function getRegisteredSnippets(lang) {
  return getSnippetsFor(lang).map((s) => ({ ...s }));
}

export function getCustomSnippets() {
  const out = {};
  for (const [lang, list] of customByLang) out[lang] = list.map((s) => ({ ...s }));
  return out;
}

function getSnippetsFor(lang) {
  const key = canonicalLang(lang);
  const builtin = (BUILTIN[key] || []).map((s) => normalizeSnippet(s)).filter(Boolean);
  const ext = extensionByLang.get(key) || [];
  const custom = customByLang.get(key) || [];
  const seen = new Set();
  const out = [];
  // User custom snippets take priority, then extension snippets, then built-ins.
  for (const s of [...custom, ...ext, ...builtin]) {
    const k = s.prefix;
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(s);
  }
  return out;
}

function buildProvider(monaco, ctx, lang, { triggerCharacters = [] } = {}) {
  return {
    triggerCharacters,
    provideCompletionItems(model, position) {
      if (ctx.state.modules.snippets === false) return { suggestions: [] };
      const snippets = getSnippetsFor(lang);
      if (!snippets.length) return { suggestions: [] };
      const word = model.getWordUntilPosition(position);
      const line = model.getLineContent(position.lineNumber);
      const before = line.slice(0, position.column - 1);
      // Only suggest snippets at the start of a statement / after whitespace, not after property access.
      const prevChar = before.slice(0, -word.word.length).trimEnd().slice(-1);
      if (prevChar === '.' || /[A-Za-z0-9_$]/.test(prevChar || '')) return { suggestions: [] };
      const range = new monaco.Range(position.lineNumber, word.startColumn, position.lineNumber, position.column);
      return {
        suggestions: snippets.map((s) => ({
          label: { label: s.prefix, description: s.description, detail: '代码片段' },
          kind: monaco.languages.CompletionItemKind.Snippet,
          detail: s.description,
          documentation: `插入代码片段：${s.description}`,
          insertText: s.body,
          insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
          sortText: `0_${s.prefix}`,
          filterText: s.prefix,
          range
        }))
      };
    }
  };
}

function syncProviders() {
  if (!activeMonaco || !activeCtx) return;
  const langs = new Set([...Object.keys(BUILTIN), ...customByLang.keys(), ...extensionByLang.keys()]);
  for (const lang of langs) {
    if (!lang || registered.has(lang)) continue;
    // Respect Monaco language capabilities: only register if Monaco knows the language id.
    if (activeMonaco.languages.getLanguages && !activeMonaco.languages.getLanguages().some((l) => l.id === lang)) continue;
    const triggers = lang === 'html' ? ['!', '<'] : [];
    activeMonaco.languages.registerCompletionItemProvider(lang, buildProvider(activeMonaco, activeCtx, lang, { triggerCharacters: triggers }));
    registered.add(lang);
  }
}

export function registerSnippets(monaco, ctx) {
  activeMonaco = monaco;
  activeCtx = ctx;
  syncProviders();
}