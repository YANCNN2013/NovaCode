import {
  Files, Folder, FolderOpen, FileCode2, FileText, FileJson, FileType, FileImage, FileCog, Hash, Braces,
  Palette, Database, Globe, Terminal, Search, GitBranch, GitCommitHorizontal, GitPullRequest, GitCompareArrows, GitGraph, Play, Bug,
  Blocks, Sparkles, Settings, Settings2, PanelLeft, PanelLeftClose, PanelBottom, PanelBottomClose, PanelRight,
  PanelRightClose, Maximize2, Minimize2, Square, X, Plus, Minus, ChevronRight, ChevronDown, ChevronUp,
  ChevronLeft, RefreshCw, Ellipsis, FolderPlus, FilePlus2, Trash2, Pencil, Copy, Check, Send, Bot, User,
  Zap, Command, Save, AlertCircle, AlertTriangle, Info, CircleCheck, CircleX, CircleDot, ListFilter,
  CaseSensitive, WholeWord, Regex, Replace, ReplaceAll, Undo2, Redo2, ArrowUp, ArrowDown, ArrowRight,
  ArrowLeft, RotateCw, StepForward, StepBack, ArrowDownToLine, ArrowUpFromLine, Pause, ExternalLink, Link,
  Clock, History, Star, Download, CheckCheck, LayoutPanelLeft, SplitSquareHorizontal, Monitor, Moon, Sun,
  Eye, EyeOff, Code2, FilePlus, FolderSearch, ListCollapse, FoldVertical, PanelTop, Keyboard, CircleHelp,
  Package, Puzzle, WandSparkles, FilePen, FileX, FolderMinus, ListTree, CirclePlay, SquareTerminal, Bell,
  BellDot, Rocket, Layers, SlidersHorizontal, Type, WrapText, AlignLeft, IndentIncrease, CircleSlash, MousePointer2, ListChecks,
  CornerDownRight, RotateCcw, PackageSearch, ShieldCheck, TriangleAlert, Eraser, Globe2, Unplug,
  Server, HardDrive, Plug, GitMerge, Languages, Upload, CloudDownload, CloudUpload, KeyRound, Laptop
} from 'lucide';

const ICONS = {
  Files, Folder, FolderOpen, FileCode2, FileText, FileJson, FileType, FileImage, FileCog, Hash, Braces,
  Palette, Database, Globe, Terminal, Search, GitBranch, GitCommitHorizontal, GitPullRequest, GitCompareArrows, GitGraph, Play, Bug,
  Blocks, Sparkles, Settings, Settings2, PanelLeft, PanelLeftClose, PanelBottom, PanelBottomClose, PanelRight,
  PanelRightClose, Maximize2, Minimize2, Square, X, Plus, Minus, ChevronRight, ChevronDown, ChevronUp,
  ChevronLeft, RefreshCw, Ellipsis, FolderPlus, FilePlus2, Trash2, Pencil, Copy, Check, Send, Bot, User,
  Zap, Command, Save, AlertCircle, AlertTriangle, Info, CircleCheck, CircleX, CircleDot, ListFilter,
  CaseSensitive, WholeWord, Regex, Replace, ReplaceAll, Undo2, Redo2, ArrowUp, ArrowDown, ArrowRight,
  ArrowLeft, RotateCw, StepForward, StepBack, ArrowDownToLine, ArrowUpFromLine, Pause, ExternalLink, Link,
  Clock, History, Star, Download, CheckCheck, LayoutPanelLeft, SplitSquareHorizontal, Monitor, Moon, Sun,
  Eye, EyeOff, Code2, FilePlus, FolderSearch, ListCollapse, FoldVertical, PanelTop, Keyboard, CircleHelp,
  Package, Puzzle, WandSparkles, FilePen, FileX, FolderMinus, ListTree, CirclePlay, SquareTerminal, Bell,
  BellDot, Rocket, Layers, SlidersHorizontal, Type, WrapText, AlignLeft, IndentIncrease, CircleSlash, MousePointer2, ListChecks,
  CornerDownRight, RotateCcw, PackageSearch, ShieldCheck, TriangleAlert, Eraser, Globe2, Unplug,
  Server, HardDrive, Plug, GitMerge, Languages, Upload, CloudDownload, CloudUpload, KeyRound, Laptop
};

export function icon(name, size = 16, cls = '') {
  const node = ICONS[name] || ICONS.FileText;
  const inner = node.map(([tag, attrs]) => {
    const a = Object.entries(attrs).map(([k, v]) => `${k}="${String(v).replace(/"/g, '&quot;')}"`).join(' ');
    return `<${tag} ${a}/>`;
  }).join('');
  return `<svg class="icon ${cls}" xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;
}

const FILE_VISUALS = [
  { exts: ['js', 'mjs', 'cjs', 'jsx'], icon: 'FileCode2', color: '#f7df1e' },
  { exts: ['ts', 'tsx', 'mts', 'cts'], icon: 'FileCode2', color: '#4f9cf9' },
  { exts: ['py', 'pyw'], icon: 'FileCode2', color: '#4b9be0' },
  { exts: ['html', 'htm', 'vue', 'svelte'], icon: 'Globe', color: '#f0743e' },
  { exts: ['css', 'scss', 'sass', 'less'], icon: 'Palette', color: '#4ca8f5' },
  { exts: ['json', 'jsonc', 'json5'], icon: 'Braces', color: '#f2c94c' },
  { exts: ['md', 'mdx', 'markdown'], icon: 'FileText', color: '#6ea8fe' },
  { exts: ['p'], icon: 'Hash', color: '#c084fc' },
  { exts: ['c', 'h'], icon: 'FileCog', color: '#6ea8fe' },
  { exts: ['cpp', 'cc', 'cxx', 'hpp', 'hh'], icon: 'FileCog', color: '#8b9dff' },
  { exts: ['go'], icon: 'FileCode2', color: '#22c7e6' },
  { exts: ['rs'], icon: 'FileCog', color: '#ff8c52' },
  { exts: ['java', 'kt', 'kts'], icon: 'FileCode2', color: '#f5a742' },
  { exts: ['cs'], icon: 'FileCode2', color: '#9b7ff5' },
  { exts: ['rb'], icon: 'FileCode2', color: '#ff6b81' },
  { exts: ['php'], icon: 'FileCode2', color: '#8e9cf5' },
  { exts: ['sh', 'bash', 'zsh', 'fish', 'ps1', 'bat', 'cmd'], icon: 'Terminal', color: '#7ee787' },
  { exts: ['yml', 'yaml', 'toml', 'ini', 'env', 'conf', 'cfg'], icon: 'Settings2', color: '#b392f0' },
  { exts: ['xml', 'svg'], icon: 'FileCode2', color: '#fb923c' },
  { exts: ['sql', 'db', 'sqlite'], icon: 'Database', color: '#38bdf8' },
  { exts: ['png', 'jpg', 'jpeg', 'gif', 'webp', 'ico', 'bmp', 'avif'], icon: 'FileImage', color: '#f472b6' },
  { exts: ['lock'], icon: 'Package', color: '#fbbf24' },
  { exts: ['txt', 'log', 'csv', 'tsv'], icon: 'FileText', color: '#94a3b8' },
  { exts: ['pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx'], icon: 'FileType', color: '#f87171' },
  { exts: ['zip', 'tar', 'gz', 'rar', '7z'], icon: 'Package', color: '#fbbf24' }
];

export function getFileVisual(name = '', isDirectory = false, expanded = false) {
  if (isDirectory) {
    return { icon: expanded ? 'FolderOpen' : 'Folder', color: '#e5b567' };
  }
  const lower = String(name).toLowerCase();
  if (lower === 'dockerfile' || lower.startsWith('dockerfile.')) return { icon: 'FileCog', color: '#38bdf8' };
  if (lower === 'makefile' || lower === 'cmakelists.txt') return { icon: 'FileCog', color: '#f59e0b' };
  if (lower === 'license' || lower === 'licence') return { icon: 'FileText', color: '#cbd5e1' };
  if (lower.startsWith('.git')) return { icon: 'GitBranch', color: '#f97316' };
  const ext = lower.includes('.') ? lower.split('.').pop() : '';
  const hit = FILE_VISUALS.find((v) => v.exts.includes(ext));
  return hit ? { icon: hit.icon, color: hit.color } : { icon: 'FileText', color: '#8b96ad' };
}

export function fileIconHtml(name, isDirectory = false, expanded = false, size = 15) {
  const v = getFileVisual(name, isDirectory, expanded);
  return `<span class="file-icon" style="color:${v.color}">${icon(v.icon, size)}</span>`;
}

export const LANGUAGE_DEFS = [
  { id: 'javascript', name: 'JavaScript', exts: ['js', 'mjs', 'cjs', 'jsx'], runnable: true, debug: true },
  { id: 'typescript', name: 'TypeScript', exts: ['ts', 'tsx', 'mts', 'cts'], runnable: true, debug: true },
  { id: 'python', name: 'Python', exts: ['py', 'pyw'], runnable: true },
  { id: 'html', name: 'HTML', exts: ['html', 'htm'] },
  { id: 'css', name: 'CSS', exts: ['css'] },
  { id: 'scss', name: 'SCSS', exts: ['scss', 'sass'] },
  { id: 'less', name: 'Less', exts: ['less'] },
  { id: 'json', name: 'JSON', exts: ['json', 'jsonc', 'json5', 'geojson', 'bowerrc', 'eslintrc'] },
  { id: 'markdown', name: 'Markdown', exts: ['md', 'mdx', 'markdown'] },
  { id: 'plang', name: 'P-Lang', exts: ['p'], runnable: true },
  { id: 'c', name: 'C', exts: ['c', 'h'], runnable: true },
  { id: 'cpp', name: 'C++', exts: ['cpp', 'cc', 'cxx', 'hpp', 'hh'], runnable: true },
  { id: 'go', name: 'Go', exts: ['go'], runnable: true },
  { id: 'rust', name: 'Rust', exts: ['rs'], runnable: true },
  { id: 'java', name: 'Java', exts: ['java'], runnable: true },
  { id: 'csharp', name: 'C#', exts: ['cs'] },
  { id: 'ruby', name: 'Ruby', exts: ['rb'] },
  { id: 'php', name: 'PHP', exts: ['php'] },
  { id: 'shell', name: 'Shell Script', exts: ['sh', 'bash', 'zsh', 'fish'], runnable: true },
  { id: 'powershell', name: 'PowerShell', exts: ['ps1'] },
  { id: 'bat', name: 'Batch', exts: ['bat', 'cmd'] },
  { id: 'yaml', name: 'YAML', exts: ['yml', 'yaml'] },
  { id: 'ini', name: 'INI', exts: ['ini', 'toml', 'cfg', 'conf', 'env'] },
  { id: 'xml', name: 'XML', exts: ['xml', 'svg'] },
  { id: 'sql', name: 'SQL', exts: ['sql'] },
  { id: 'dockerfile', name: 'Dockerfile', exts: [], filenames: ['dockerfile'] },
  { id: 'lua', name: 'Lua', exts: ['lua'] },
  { id: 'r', name: 'R', exts: ['r'] },
  { id: 'dart', name: 'Dart', exts: ['dart'] },
  { id: 'swift', name: 'Swift', exts: ['swift'] },
  { id: 'perl', name: 'Perl', exts: ['pl', 'pm'] },
  // ---- Extended language catalog (Monaco built-in basic languages) ----
  { id: 'kotlin', name: 'Kotlin', exts: ['kt', 'kts'], runnable: true },
  { id: 'scala', name: 'Scala', exts: ['scala', 'sc'] },
  { id: 'fsharp', name: 'F#', exts: ['fs', 'fsi', 'fsx'] },
  { id: 'clojure', name: 'Clojure', exts: ['clj', 'cljs', 'cljc', 'edn'] },
  { id: 'elixir', name: 'Elixir', exts: ['ex', 'exs'] },
  { id: 'julia', name: 'Julia', exts: ['jl'] },
  { id: 'graphql', name: 'GraphQL', exts: ['graphql', 'gql'] },
  { id: 'protobuf', name: 'Protocol Buffers', exts: ['proto'] },
  { id: 'solidity', name: 'Solidity', exts: ['sol'] },
  { id: 'vb', name: 'Visual Basic', exts: ['vb'] },
  { id: 'pascal', name: 'Pascal', exts: ['pas', 'pp', 'dpr'] },
  { id: 'tcl', name: 'Tcl', exts: ['tcl'] },
  { id: 'coffee', name: 'CoffeeScript', exts: ['coffee'] },
  { id: 'hcl', name: 'HCL / Terraform', exts: ['tf', 'tfvars', 'hcl'] },
  { id: 'systemverilog', name: 'SystemVerilog', exts: ['sv', 'svh'] },
  { id: 'wgsl', name: 'WGSL', exts: ['wgsl'] },
  { id: 'cypher', name: 'Cypher', exts: ['cyp', 'cypher'] },
  { id: 'sparql', name: 'SPARQL', exts: ['sparql', 'rq'] },
  { id: 'pgsql', name: 'PostgreSQL', exts: ['pgsql', 'psql'] },
  { id: 'mysql', name: 'MySQL', exts: ['mysql'] },
  { id: 'redis', name: 'Redis', exts: ['redis'] },
  { id: 'restructuredtext', name: 'reStructuredText', exts: ['rst'] },
  { id: 'pug', name: 'Pug', exts: ['pug', 'jade'] },
  { id: 'abap', name: 'ABAP', exts: ['abap'] },
  { id: 'apex', name: 'Apex', exts: ['trigger'] },
  { id: 'liquid', name: 'Liquid', exts: ['liquid'] },
  { id: 'twig', name: 'Twig', exts: ['twig'] },
  { id: 'handlebars', name: 'Handlebars', exts: ['hbs', 'handlebars'] },
  { id: 'razor', name: 'Razor', exts: ['cshtml', 'razor'] },
  { id: 'scheme', name: 'Scheme', exts: ['scm', 'ss'] },
  { id: 'bicep', name: 'Bicep', exts: ['bicep'] },
  { id: 'azcli', name: 'Azure CLI', exts: ['azcli'] },
  { id: 'mips', name: 'MIPS Assembly', exts: ['mips', 's'] },
  { id: 'typespec', name: 'TypeSpec', exts: ['tsp'] },
  { id: 'msdax', name: 'DAX', exts: ['dax'] },
  { id: 'freemarker2', name: 'FreeMarker', exts: ['ftl'] },
  { id: 'm3', name: 'Modula-3', exts: ['m3', 'i3', 'mg'] },
  { id: 'qsharp', name: 'Q#', exts: ['qs'] },
  { id: 'pascaligo', name: 'PascaLIGO', exts: ['ligo'] },
  { id: 'cameligo', name: 'CameLIGO', exts: ['mligo'] },
  { id: 'lexon', name: 'Lexon', exts: ['lex'] },
  { id: 'flow9', name: 'Flow', exts: ['flow'] },
  { id: 'postiats', name: 'ATS', exts: ['dats', 'sats', 'hats'] },
  { id: 'sophia', name: 'Sophia', exts: ['aes'] },
  { id: 'ecl', name: 'ECL', exts: ['ecl'] },
  { id: 'csp', name: 'CSP', exts: ['csp'] },
  { id: 'sb', name: 'Small Basic', exts: ['sb'] },
  { id: 'st', name: 'Structured Text', exts: ['st'] },
  { id: 'pla', name: 'PLA', exts: ['pla'] },
  { id: 'plaintext', name: '纯文本', exts: ['txt', 'log', 'text'], fallback: true }
];

const BY_EXT = new Map();
const BY_ID = new Map();
for (const def of LANGUAGE_DEFS) {
  BY_ID.set(def.id, def);
  for (const ext of def.exts) BY_EXT.set(ext, def.id);
}
// Container / tooling files are more useful as plain text / JSON rather than Perl.
BY_EXT.set('pl', 'plaintext');
BY_EXT.set('lock', 'json');

// Dynamic languages registered by VSIX extensions at runtime.
const dynamicDefs = new Map();

export function resetDynamicLanguages() {
  for (const [id, def] of dynamicDefs) {
    BY_ID.delete(id);
    for (const ext of def.exts) {
      if (BY_EXT.get(ext) !== id) continue;
      const prev = def.prevExts && def.prevExts[ext];
      if (prev) BY_EXT.set(ext, prev); else BY_EXT.delete(ext);
    }
    const i = LANGUAGE_DEFS.findIndex((d) => d.dynamic && d.id === id);
    if (i >= 0) LANGUAGE_DEFS.splice(i, 1);
  }
  dynamicDefs.clear();
}

export function registerLanguageDef(raw) {
  if (!raw || !raw.id) return null;
  const id = String(raw.id).toLowerCase();
  const exts = (Array.isArray(raw.extensions) ? raw.extensions : []).map((e) => String(e || '').trim().replace(/^\./, '').toLowerCase()).filter(Boolean);
  const def = {
    id,
    name: raw.name || raw.displayName || id,
    exts,
    filenames: (Array.isArray(raw.filenames) ? raw.filenames : []).map((f) => String(f || '').toLowerCase()).filter(Boolean),
    runnable: Boolean(raw.runnable),
    dynamic: true,
    source: raw.source || ''
  };
  const prev = BY_ID.get(id);
  if (prev && !prev.dynamic) return prev; // never override a built-in language id
  if (prev && prev.dynamic) {
    for (const ext of prev.exts) if (BY_EXT.get(ext) === id) BY_EXT.delete(ext);
  }
  def.prevExts = {};
  for (const ext of exts) def.prevExts[ext] = BY_EXT.get(ext) || '';
  dynamicDefs.set(id, def);
  BY_ID.set(id, def);
  for (const ext of exts) BY_EXT.set(ext, id);
  const existing = LANGUAGE_DEFS.find((d) => d.id === id);
  if (existing) Object.assign(existing, def);
  else LANGUAGE_DEFS.push(def);
  return def;
}

export function getLanguageDef(id) {
  return BY_ID.get(id) || null;
}

export function detectLanguage(fileNameOrPath = '', modules = {}) {
  const base = String(fileNameOrPath).split(/[\\/]/).pop().toLowerCase();
  if (base === 'dockerfile' || base.startsWith('dockerfile.')) return 'dockerfile';
  if (base === 'makefile' || base === 'cmakelists.txt') return 'plaintext';
  if (base === 'package-lock.json') return 'json';
  for (const def of dynamicDefs.values()) {
    if (def.filenames && def.filenames.includes(base)) return def.id;
  }
  const ext = base.includes('.') ? base.split('.').pop() : '';
  if (!ext) return 'plaintext';
  const lang = BY_EXT.get(ext) || 'plaintext';
  if (lang === 'plang' && modules.plang === false) return 'plaintext';
  return lang;
}

export function languageName(id) {
  const def = BY_ID.get(id);
  if (def) return def.name;
  return id ? id.charAt(0).toUpperCase() + id.slice(1) : '纯文本';
}

export function languageSupportsDebug(id) {
  return id === 'javascript' || id === 'typescript';
}

export function languageIsRunnable(id) {
  const def = BY_ID.get(id);
  return Boolean(def && def.runnable);
}

export function allLanguageIds() {
  return LANGUAGE_DEFS.map((d) => ({ id: d.id, name: d.name }));
}