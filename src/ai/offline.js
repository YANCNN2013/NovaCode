// NovaCode · Offline rule-based coding assistant
// Provides useful, deterministic answers without network access. All analysis is heuristic and local.

const MAX_LIST = 12;

function esc(s) { return String(s ?? ''); }

function splitParams(str) {
  const s = String(str || '').trim();
  if (!s) return [];
  const out = [];
  let depth = 0, cur = '';
  for (const ch of s) {
    if ('([{<'.includes(ch)) depth++;
    else if (')]}>'.includes(ch)) depth = Math.max(0, depth - 1);
    if (ch === ',' && depth === 0) { if (cur.trim()) out.push(cur.trim()); cur = ''; }
    else cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

function paramName(p) {
  let s = String(p || '').trim();
  if (!s) return '';
  s = s.replace(/^\.\.\./, '');
  const cut = s.split(/[=:?]/)[0].trim();
  return cut.split(/\s+/).pop().replace(/^[*&]+/, '') || cut;
}

const KEYWORDS = new Set(['if', 'for', 'while', 'switch', 'catch', 'function', 'else', 'return', 'do', 'try', 'with', 'foreach', 'using', 'lock', 'sizeof', 'typeof', 'new', 'delete', 'throw', 'case', 'default', 'class', 'struct', 'constructor', 'super', 'main']);

function countMatches(text, re) {
  const m = text.match(re);
  return m ? m.length : 0;
}

function lineOfIndex(text, idx) {
  return text.slice(0, idx).split('\n').length;
}

function findBlockEnd(lines, startIdx, python = false) {
  if (python) {
    const start = lines[startIdx];
    const indent = start.match(/^\s*/)[0].length;
    let end = startIdx;
    for (let i = startIdx + 1; i < lines.length; i++) {
      const l = lines[i];
      if (!l.trim()) continue;
      const ind = l.match(/^\s*/)[0].length;
      if (ind <= indent) break;
      end = i;
    }
    return end;
  }
  let depth = 0, started = false;
  for (let i = startIdx; i < lines.length && i < startIdx + 400; i++) {
    const l = lines[i].replace(/(["'`])(?:\\.|(?!\1).)*\1/g, '""').replace(/\/\/.*$/, '');
    for (const ch of l) {
      if (ch === '{') { depth++; started = true; }
      else if (ch === '}') depth--;
    }
    if (started && depth <= 0) return i;
    if (!started && i > startIdx + 2) return startIdx;
  }
  return Math.min(lines.length - 1, startIdx + 30);
}

export function analyzeStructure(code, lang = '') {
  const src = String(code || '');
  const lines = src.split(/\r?\n/);
  const isPy = lang === 'python';
  const functions = [];
  const classes = [];
  const imports = [];
  const seen = new Set();

  const addFn = (name, paramsRaw, lineIdx, kind, extra = {}) => {
    if (!name || KEYWORDS.has(name) || seen.has(`${name}:${lineIdx}`)) return;
    seen.add(`${name}:${lineIdx}`);
    const bodyEnd = findBlockEnd(lines, lineIdx, isPy);
    const body = lines.slice(lineIdx, bodyEnd + 1).join('\n');
    functions.push({
      name, params: splitParams(paramsRaw).map(paramName).filter(Boolean),
      rawParams: String(paramsRaw || '').trim(),
      line: lineIdx + 1, endLine: bodyEnd + 1, bodyLines: bodyEnd - lineIdx + 1, kind,
      isAsync: Boolean(extra.async) || /\basync\b/.test(lines[lineIdx] || ''),
      recursive: countMatches(body, new RegExp(`\\b${name.replace(/[$]/g, '\\$')}\\s*\\(`, 'g')) > 1,
      body
    });
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const noComment = line.replace(/\/\/.*$/, '').replace(/\/\*.*?\*\//g, '');
    let m;
    // JS/TS function declaration
    if ((m = noComment.match(/^\s*(?:export\s+)?(?:default\s+)?(?:async\s+)?function\s*\*?\s*([A-Za-z_$][\w$]*)\s*\(([^)]*)\)/))) {
      addFn(m[1], m[2], i, 'function', { async: /async/.test(m[0]) });
    } else if (isPy && (m = noComment.match(/^\s*(?:async\s+)?def\s+([A-Za-z_]\w*)\s*\(([^)]*)\)\s*(?:->[^:]+)?:/))) {
      addFn(m[1], m[2], i, 'def', { async: /async/.test(m[0]) });
    } else if ((m = noComment.match(/^\s*(?:export\s+)?(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?(?:\(([^)]*)\)|([A-Za-z_$][\w$]*))\s*=>/))) {
      addFn(m[1], m[2] !== undefined ? m[2] : m[3], i, 'arrow', { async: /async/.test(m[0]) });
    } else if ((m = noComment.match(/^\s*func\s+(?:\([^)]*\)\s*)?([A-Za-z_]\w*)\s*\(([^)]*)\)/))) {
      addFn(m[1], m[2], i, 'go');
    } else if (!/^\s*(?:return|else|case|throw|new|delete|await|yield|typeof|sizeof)\b/.test(noComment) && (m = noComment.match(/^\s*(?:(?:public|private|protected|static|final|virtual|inline|constexpr|extern|override|synchronized|abstract)\s+)*[A-Za-z_][\w:<>,\[\]\s*&]*?\s+([A-Za-z_]\w*)\s*\(([^;{}]*)\)\s*(?:const\s*)?(?:throws\s+[\w.,\s]+)?\{/))) {
      const nm = m[1];
      if (!KEYWORDS.has(nm) && !/^\s*(?:if|for|while|switch|catch|foreach)\s*\(/.test(noComment)) addFn(nm, m[2], i, 'method');
    }
    // Classes
    if ((m = noComment.match(/^\s*(?:export\s+)?(?:default\s+)?(?:abstract\s+)?class\s+([A-Za-z_$][\w$]*)(?:\s+extends\s+([A-Za-z_$][\w$.]*))?/))) {
      classes.push({ name: m[1], extends: m[2] || '', line: i + 1 });
    } else if (isPy && (m = noComment.match(/^\s*class\s+([A-Za-z_]\w*)(?:\(([^)]*)\))?\s*:/))) {
      classes.push({ name: m[1], extends: m[2] || '', line: i + 1 });
    }
    // Imports / requires
    if ((m = noComment.match(/^\s*import\s+(?:type\s+)?(?:.+?\s+from\s+)?['"]([^'"]+)['"]/))) imports.push({ source: m[1], line: i + 1 });
    else if ((m = noComment.match(/^\s*from\s+([\w.]+)\s+import\s+/))) imports.push({ source: m[1], line: i + 1 });
    else if (isPy && (m = noComment.match(/^\s*import\s+([\w.]+)/))) imports.push({ source: m[1], line: i + 1 });
    else if ((m = noComment.match(/require\(\s*['"]([^'"]+)['"]\s*\)/))) imports.push({ source: m[1], line: i + 1 });
  }

  // Called in-file functions for flow hints
  const fnNames = new Set(functions.map((f) => f.name));
  for (const f of functions) {
    f.calls = [...fnNames].filter((n) => n !== f.name && new RegExp(`\\b${n.replace(/[$]/g, '\\$')}\\s*\\(`).test(f.body));
  }

  return {
    src, lines, functions: functions.slice(0, 40), classes: classes.slice(0, 12), imports: imports.slice(0, 20),
    nonEmptyLines: lines.filter((l) => l.trim()).length,
    totalLines: lines.length,
    hasTry: /\btry\s*\{|\btry\s*:/.test(src) || /\bexcept\b/.test(src),
    consoleCalls: countMatches(src, /\b(?:console\.(?:log|warn|error|debug)|print|println|fmt\.Print\w*)\s*\(/g),
    todoLines: lines.map((l, i) => ({ line: i + 1, text: l.trim() })).filter((x) => /\b(?:TODO|FIXME|XXX|HACK)\b/i.test(x.text)).slice(0, 10),
    exportedNames: extractExports(src)
  };
}

function extractExports(src) {
  const names = new Set();
  let m;
  const re1 = /export\s+(?:default\s+)?(?:async\s+)?(?:function|class|const|let|var)\s+([A-Za-z_$][\w$]*)/g;
  while ((m = re1.exec(src))) names.add(m[1]);
  const re2 = /export\s*\{([^}]+)\}/g;
  while ((m = re2.exec(src))) {
    for (const part of m[1].split(',')) {
      const n = part.trim().split(/\s+as\s+/).pop().trim();
      if (n && /^[A-Za-z_$][\w$]*$/.test(n)) names.add(n);
    }
  }
  return [...names];
}

function commentSyntax(lang) {
  if (lang === 'python') return '#';
  if (['html', 'xml', 'markdown'].includes(lang)) return '<!-- -->';
  return '//';
}

function staticFindings(info) {
  const { code, language: lang } = info;
  const src = String(code || '');
  const lines = src.split(/\r?\n/);
  const out = [];
  const add = (line, message, hint, severity = 'warn') => out.push({ line, message, hint, severity });

  lines.forEach((l, i) => {
    const lineNo = i + 1;
    if (/\b(?:TODO|FIXME|XXX|HACK)\b/i.test(l)) add(lineNo, `存在待办标记：${l.trim().slice(0, 70)}`, '在提交前完成或转为任务跟踪。', 'info');
    if (l.length > 140) add(lineNo, `行长度达到 ${l.length} 个字符`, '拆分表达式或提取中间变量，并运行格式化。', 'info');
    if (/[ \t]+$/.test(l) && l.trim()) add(lineNo, '行尾存在多余空白', '保存前清理行尾空白。', 'info');
  });

  if (['javascript', 'typescript'].includes(lang) || /\b(?:const|let|function)\b/.test(src)) {
    const looseEq = [];
    lines.forEach((l, i) => {
      const stripped = l.replace(/(["'`])(?:\\.|(?!\1).)*\1/g, '""').replace(/\/\/.*$/, '');
      if (/[^=!<>]==[^=]/.test(stripped) || /!=[^=]/.test(stripped)) looseEq.push(i + 1);
    });
    if (looseEq.length) add(looseEq[0], `检测到 ${looseEq.length} 处松散相等比较（== / !=），例如第 ${looseEq.slice(0, 3).join('、')} 行`, '除非明确需要类型转换，否则改用 === / !==。');
    const varLines = lines.map((l, i) => (/^\s*var\s+/.test(l) ? i + 1 : 0)).filter(Boolean);
    if (varLines.length) add(varLines[0], `使用了 ${varLines.length} 处 var 声明`, '改为 let / const 以获得块级作用域。', 'info');
    if (/\beval\s*\(/.test(src)) add(lineOfIndex(src, src.search(/\beval\s*\(/)), '使用了 eval()', 'eval 会执行任意代码并影响性能与安全，请改用显式解析或函数。');
    if (/\bdebugger\b/.test(src)) add(lineOfIndex(src, src.search(/\bdebugger\b/)), '遗留了 debugger 语句', '调试结束后移除。', 'info');
  }
  if (lang === 'python' || /^\s*def\s+\w+\s*\(/m.test(src)) {
    lines.forEach((l, i) => {
      if (/^\s*except\s*:/.test(l)) add(i + 1, '使用了裸 except:', '捕获具体异常类型（如 except ValueError:）以便定位问题。');
      if (/\b(?:==|!=)\s*None\b/.test(l)) add(i + 1, '使用 == None 进行比较', 'Python 中建议使用 is None / is not None。', 'info');
      if (/\bprint\s*\(/.test(l) && !/^\s*#/.test(l)) {
        // collected below in aggregate to avoid noise
      }
    });
    const prints = lines.map((l, i) => (/\bprint\s*\(/.test(l) && !/^\s*#/.test(l) ? i + 1 : 0)).filter(Boolean);
    if (prints.length > 2) add(prints[0], `存在 ${prints.length} 处 print() 调用`, '生产代码建议改用 logging 模块控制日志级别。', 'info');
  }
  const debugCount = countMatches(src, /console\.log\s*\(/g);
  if (debugCount > 2 && !out.some((x) => x.message.includes('debugger'))) add(lineOfIndex(src, src.search(/console\.log\s*\(/)), `存在 ${debugCount} 处 console.log() 调用`, '提交前清理调试输出，或改用统一日志工具。', 'info');
  const dup = new Map();
  lines.forEach((l) => {
    const t = l.trim();
    if (t.length < 16 || /^[{}()[\];,]+$/.test(t) || /^(?:\/\/|#|\*|\/\*)/.test(t)) return;
    dup.set(t, (dup.get(t) || 0) + 1);
  });
  const repeated = [...dup.entries()].filter(([, n]) => n >= 3).sort((a, b) => b[1] - a[1]).slice(0, 3);
  for (const [text, n] of repeated) add(lineOfIndex(src, src.indexOf(text)), `相同代码行重复出现 ${n} 次：${text.slice(0, 60)}`, '提取为常量、辅助函数或循环体。', 'info');
  return out;
}

function classifyMarker(msg) {
  const m = String(msg || '');
  if (/Cannot find (?:name|module)|is not defined|ModuleNotFoundError|No module named|未定义/i.test(m)) return '检查标识符拼写、作用域以及 import / require 路径；确认依赖已安装。';
  if (/possibly 'undefined'|possibly 'null'|Object is possibly|NoneType|undefined/i.test(m)) return '在使用前进行空值判断，或使用可选链（?.）与空值合并（??）/默认值。';
  if (/not assignable|Type '.*' is not|类型不匹配|Incompatible types/i.test(m)) return '核对变量、参数与返回值的类型注解，必要时补充类型转换或泛型。';
  if (/Expected|Unexpected token|Unterminated|SyntaxError|Invalid syntax|missing \)/i.test(m)) return '检查该行附近的括号、引号、逗号、冒号或缩进是否成对匹配。';
  if (/Property '.*' does not exist|has no attribute|不存在属性/i.test(m)) return '检查对象类型与属性名，确认是否缺少声明或类型定义。';
  if (/Unused|declared but never|未使用/i.test(m)) return '移除未使用的变量/导入，或确认是否遗漏了引用。';
  if (/IndentationError|unexpected indent|expected an indented block/i.test(m)) return '统一使用空格缩进（建议 4 个空格），并确保冒号后的代码块有缩进。';
  if (/deprecated|deprecat/i.test(m)) return '该 API 已弃用，请查阅替代接口并规划迁移。';
  return '查看该位置上下文，结合堆栈信息逐步缩小范围；修复后保存以刷新诊断。';
}

function funcLine(f) {
  return `\`${f.name}(${f.params.join(', ')})\` — 第 ${f.line} 行` + (f.isAsync ? '，异步函数' : '') + `，约 ${f.bodyLines} 行` + (f.recursive ? '，包含递归调用' : '');
}

function describeFlow(a) {
  const steps = [];
  if (a.imports.length) steps.push(`依赖导入：加载 ${a.imports.slice(0, 5).map((x) => `\`${x.source}\``).join('、')}${a.imports.length > 5 ? ` 等 ${a.imports.length} 个模块` : ''}。`);
  const topLevel = a.lines.slice(0, 40).filter((l) => l.trim() && !/^\s*(?:\/\/|#|\*|\/\*|import\b|from\b|require\()/.test(l)).length;
  if (a.classes.length) steps.push(`类定义：声明了 ${a.classes.slice(0, 4).map((c) => `\`${c.name}\``).join('、')}${a.classes.length > 4 ? ' 等' : ''}，封装相关状态与方法。`);
  if (a.functions.length) {
    const entries = a.functions.filter((f) => !a.functions.some((o) => o !== f && o.calls.includes(f.name))).slice(0, 4);
    const entryNames = (entries.length ? entries : a.functions.slice(0, 3)).map((f) => `\`${f.name}\``).join('、');
    steps.push(`函数定义：声明了 ${a.functions.length} 个函数，入口候选包括 ${entryNames}。`);
    const chained = a.functions.filter((f) => f.calls.length).slice(0, 2);
    if (chained.length) steps.push(`函数调用关系：${chained.map((f) => `\`${f.name}\` 调用 ${f.calls.slice(0, 3).map((n) => `\`${n}\``).join('、')}`).join('；')}。`);
  }
  if (!steps.length && topLevel > 0) steps.push(`文件包含约 ${topLevel} 行顶层语句（未检测到函数或类定义），代码可能按从上到下的顺序直接执行。`);
  if (topLevel > 0 && a.functions.length) steps.push('模块加载时还会执行文件顶层的语句（如常量声明、初始化与函数调用）。');
  return steps;
}

/* ============================== Intents ============================== */

function capabilitiesReply(info) {
  const lines = [
    '你好，我是 **Nova AI**，NovaCode 内置的编程助手。当前运行在离线规则引擎模式，不联网也能完成以下任务：',
    '',
    '- **解释代码**：梳理当前文件的结构、函数职责与调用关系',
    '- **诊断问题**：汇总语言服务报告的语法/类型错误，并做常见风险静态检查',
    '- **生成测试**：为 JavaScript / TypeScript（node:test）或 Python（unittest）生成测试骨架',
    '- **优化重构**：识别过长函数、重复代码、松散比较、调试残留等可改进点',
    '- **补充注释**：为函数生成 JSDoc / docstring 文档注释模板',
    '- **生成代码**：快速给出防抖、节流、深拷贝、排序、二分查找等常用实现',
    '',
    '在 **设置 → Nova AI 助手** 中填写 OpenAI 兼容接口地址、API Key 与模型名称后，可切换为在线大模型回答任意开放式问题。'
  ];
  if (info.hasFile) lines.push('', `当前上下文：\`${info.fileName}\`（${info.languageName || info.language || '未知语言'}${info.isSelection ? '，选中片段' : ''}）。直接告诉我你想对这段代码做什么即可。`);
  return lines.join('\n');
}

function explainReply(info) {
  if (!info.hasCode) {
    return '当前没有可解释的代码。\n\n请先打开一个文件（或选中一段代码），然后再问我，例如：\n- “解释当前文件的代码结构和主要逻辑”\n- “解释选中代码的作用”\n\n你也可以先在编辑器中选中代码，Nova AI 会自动把选区作为上下文。';
  }
  const a = analyzeStructure(info.code, info.language);
  const out = [];
  out.push('### 代码概览');
  out.push(`- **对象**：${info.isSelection ? `选中代码（来自 \`${info.fileName || '未命名'}\`）` : `\`${info.fileName || '当前文件'}\`（${info.languageName || info.language}）`}`);
  out.push(`- **规模**：${a.totalLines} 行（${a.nonEmptyLines} 行非空），检测到 **${a.functions.length}** 个函数、**${a.classes.length}** 个类、**${a.imports.length}** 处依赖导入`);
  out.push('');
  out.push('### 主要结构');
  if (a.classes.length) {
    out.push('**类定义**');
    for (const c of a.classes) out.push(`- \`class ${c.name}\` — 第 ${c.line} 行${c.extends ? `，继承自 \`${c.extends}\`` : ''}`);
    out.push('');
  }
  if (a.functions.length) {
    out.push('**函数 / 方法**');
    for (const f of a.functions.slice(0, MAX_LIST)) out.push(`- ${funcLine(f)}${f.calls.length ? `；内部调用 ${f.calls.slice(0, 4).map((n) => `\`${n}\``).join('、')}` : ''}`);
    if (a.functions.length > MAX_LIST) out.push(`- …以及另外 ${a.functions.length - MAX_LIST} 个函数`);
  } else {
    out.push('- 未检测到标准函数或类定义，可能是脚本式顶层代码、配置、模板或结构较特殊。');
  }
  if (a.imports.length) {
    out.push('', '**外部依赖**');
    for (const im of a.imports.slice(0, 8)) out.push(`- \`${im.source}\`（第 ${im.line} 行）`);
  }
  const flow = describeFlow(a);
  if (flow.length) {
    out.push('', '### 执行流程（静态推断）');
    flow.forEach((s, i) => out.push(`${i + 1}. ${s}`));
  }
  out.push('', '### 值得注意');
  const notes = [];
  const longFns = a.functions.filter((f) => f.bodyLines >= 45);
  if (longFns.length) notes.push(`函数体较长：${longFns.slice(0, 3).map((f) => `\`${f.name}\`（${f.bodyLines} 行，第 ${f.line} 行）`).join('、')}，可考虑按职责拆分。`);
  const asyncFns = a.functions.filter((f) => f.isAsync);
  if (asyncFns.length) notes.push(`包含 ${asyncFns.length} 个异步函数（${asyncFns.slice(0, 3).map((f) => `\`${f.name}\``).join('、')}），调用方需要 \`await\` 或处理返回的 Promise。`);
  if (a.functions.length > 0 && !a.hasTry) notes.push('未检测到 try / catch（或 Python 的 try / except）错误处理结构，异步与 I/O 路径需要留意异常。');
  if (a.functions.some((f) => f.recursive)) notes.push(`存在递归函数：${a.functions.filter((f) => f.recursive).map((f) => `\`${f.name}\``).join('、')}，请确认终止条件与递归深度。`);
  if (a.consoleCalls > 2) notes.push(`包含 ${a.consoleCalls} 处控制台 / 打印输出调用，可能残留调试代码。`);
  if (a.todoLines.length) notes.push(`包含 ${a.todoLines.length} 处 TODO / FIXME 标记（第 ${a.todoLines.slice(0, 4).map((t) => t.line).join('、')} 行）。`);
  if (!notes.length) notes.push('从静态结构看未发现明显的复杂度或风险信号；更细的业务语义需要结合运行行为判断。');
  for (const n of notes) out.push(`- ${n}`);
  out.push('', '你可以继续让我：**诊断问题**、**生成单元测试**、**给出优化建议** 或 **补充函数注释**。');
  return out.join('\n');
}

function diagnoseReply(info) {
  const out = ['### 诊断结果'];
  const markers = info.problems || [];
  if (!info.hasCode && !markers.length) {
    out.push('当前没有打开的文件，语言服务也没有报告问题。请打开出错的代码文件，或把报错信息粘贴给我并说明复现步骤。');
    return out.join('\n');
  }
  if (markers.length) {
    out.push(`语言服务在当前${info.hasFile ? `文件 \`${info.fileName}\`` : '工作区'}中报告了 **${markers.length}** 个问题：`, '');
    for (const p of markers.slice(0, MAX_LIST)) {
      out.push(`- **${p.severity === 'error' ? '错误' : p.severity === 'warning' ? '警告' : '提示'}** 第 ${p.line}:${p.column} 行：${p.message}`);
      out.push(`  - 修复方向：${classifyMarker(p.message)}`);
    }
    if (markers.length > MAX_LIST) out.push(`- …以及另外 ${markers.length - MAX_LIST} 个问题，可在底部“问题”面板查看全部。`);
  } else {
    out.push(`语言服务没有在${info.hasFile ? ` \`${info.fileName}\` ` : '当前文件'}中报告语法或类型错误。若程序行为不符合预期，请结合下面的静态检查与运行时排查。`);
  }
  const findings = info.hasCode ? staticFindings(info) : [];
  out.push('', '### 静态检查（离线启发式）');
  if (findings.length) {
    for (const f of findings.slice(0, MAX_LIST)) out.push(`- 第 ${f.line} 行：${f.message} → **建议**：${f.hint}`);
    if (findings.length > MAX_LIST) out.push(`- …另有 ${findings.length - MAX_LIST} 条提示`);
  } else if (info.hasCode) {
    out.push('- 未发现常见的风险模式（松散比较、var、残留 debugger、重复代码、超长行、待办标记等）。');
  } else {
    out.push('- 无代码可供静态检查。');
  }
  out.push('', '### 建议的排查步骤');
  out.push('1. 先修复“错误”级别的问题并保存文件，让诊断刷新；错误往往会连锁引发多个警告。');
  out.push('2. 若问题只在运行时出现，可在可疑函数内按 F9 设置断点，按 F5 启动调试，查看调用栈与作用域变量。');
  out.push('3. 用最小输入复现问题，检查边界值（空值、空数组、0、超长字符串）与异步调用是否缺少 await。');
  out.push('4. 修复后运行当前文件（Ctrl+F5）验证输出，必要时补充单元测试防止回归。');
  if (markers.length) out.push('', '> 提示：点击“问题”面板中的条目可以直接跳转到出错位置。');
  return out.join('\n');
}

function testReply(info) {
  if (!info.hasCode) {
    return '当前没有可用于生成测试的代码。\n\n请先打开源文件，再让我生成测试；我也可以根据你的描述给出测试用例设计清单。';
  }
  const a = analyzeStructure(info.code, info.language);
  const lang = info.language;
  const fns = a.functions.filter((f) => !['method'].includes(f.kind) || a.functions.length === 1);
  const isJs = ['javascript', 'typescript'].includes(lang);
  const isPy = lang === 'python';
  const out = [];

  if (isJs) {
    const esm = /^\s*(?:export|import)\s/m.test(info.code);
    const exportsList = a.exportedNames.length ? a.exportedNames : fns.map((f) => f.name);
    const importNames = [...new Set([...exportsList, ...a.classes.map((c) => c.name)])].filter((n) => /^[A-Za-z_$][\w$]*$/.test(n));
    const modFile = info.fileName || 'module.js';
    const testFile = modFile.replace(/\.[^.]+$/, '') + '.test.js';
    out.push(`### 单元测试方案（${esm ? 'ES Modules' : 'CommonJS'}）`);
    out.push(`已检测到 ${fns.length} 个函数、${a.classes.length} 个类。下面使用 Node.js 内置测试运行器（\`node:test\` + \`node:assert/strict\`），无需安装额外依赖。`, '');
    out.push(`建议将以下内容保存为 \`${testFile}\`（与源文件同目录），并确保被测函数已导出：`, '');
    const lines = [];
    if (esm) {
      lines.push("import test from 'node:test';");
      lines.push("import assert from 'node:assert/strict';");
      lines.push(`import { ${importNames.length ? importNames.join(', ') : '/* TODO: 导出名称 */'} } from './${modFile}';`);
    } else {
      lines.push("const test = require('node:test');");
      lines.push("const assert = require('node:assert/strict');");
      lines.push(`const { ${importNames.length ? importNames.join(', ') : '/* TODO: 导出名称 */'} } = require('./${modFile}');`);
    }
    lines.push('');
    if (fns.length) {
      for (const f of fns.slice(0, 8)) {
        const argsHint = f.params.length ? `/* TODO: 传入 ${f.params.join(', ')} */` : '';
        lines.push(`test('${f.name}：应返回预期结果', ${f.isAsync ? 'async ' : ''}() => {`);
        lines.push(`  // 安排：准备输入数据${f.params.length ? `（参数：${f.params.join(', ')}）` : ''}`);
        lines.push(`  const result = ${f.isAsync ? 'await ' : ''}${f.name}(${argsHint});`);
        lines.push('  // 断言：替换为具体的期望值');
        lines.push(`  assert.notEqual(result, undefined, '${f.name} 不应返回 undefined');`);
        lines.push('});');
        lines.push('');
        if (f.params.length) {
          lines.push(`test('${f.name}：边界输入应被正确处理', () => {`);
          lines.push('  // TODO: 覆盖空值、0、空数组 / 空字符串或极值');
          lines.push(`  assert.equal(typeof ${f.name}, 'function');`);
          lines.push('});');
          lines.push('');
        }
      }
    }
    for (const c of a.classes.slice(0, 3)) {
      lines.push(`test('${c.name}：应能实例化并暴露方法', () => {`);
      lines.push(`  const instance = new ${c.name}(/* TODO: 构造参数 */);`);
      lines.push('  assert.ok(instance instanceof Object);');
      lines.push('});');
      lines.push('');
    }
    if (!fns.length && !a.classes.length) {
      lines.push("test('模块应能正常加载', () => {");
      lines.push('  // TODO: 导出可测试的函数后，替换为真实断言');
      lines.push('  assert.ok(true);');
      lines.push('});');
      lines.push('');
    }
    if (!esm && !/module\.exports|exports\./.test(info.code)) {
      lines.push('// 注意：未在源码中发现 module.exports。CommonJS 测试需要先导出被测函数，例如：');
      lines.push(`// module.exports = { ${fns.slice(0, 4).map((f) => f.name).join(', ') || 'yourFunction'} };`);
    } else if (esm && !a.exportedNames.length && fns.length) {
      lines.push('// 注意：未检测到 export 语句。ESM 测试需要先导出被测函数，例如：');
      lines.push(`// export { ${fns.slice(0, 4).map((f) => f.name).join(', ')} };`);
    }
    out.push('```js', ...lines, '```', '');
    out.push(`运行方式：\`node --test ${testFile}\`（在项目根目录或测试文件所在目录执行）。`);
    out.push('', '### 建议覆盖的用例');
    for (const f of fns.slice(0, 6)) out.push(`- \`${f.name}\`：正常输入、边界值（空 / 0 / 极值）、异常或错误输入${f.isAsync ? '、异步拒绝（reject）' : ''}`);
    if (!fns.length) out.push('- 模块加载、导出的常量与顶层行为');
    out.push('', '> 以上断言为骨架，请根据函数职责补充具体输入与期望值；需要我针对某个函数细化测试数据可以直接说明。');
    return out.join('\n');
  }

  if (isPy) {
    const pyFns = fns.filter((f) => !/^_/.test(f.name));
    const modName = (info.fileName || 'module.py').replace(/\.py$/i, '');
    const testFile = `test_${modName}.py`;
    const importNames = (pyFns.length ? pyFns.map((f) => f.name) : a.classes.map((c) => c.name)).filter((n) => /^[A-Za-z_]\w*$/.test(n));
    out.push('### 单元测试方案（unittest）');
    out.push(`已检测到 ${pyFns.length} 个模块级函数、${a.classes.length} 个类。下面使用 Python 标准库 \`unittest\`，保存为 \`${testFile}\`（与 \`${modName}.py\` 同目录）。`, '');
    const lines = [
      'import unittest',
      `from ${modName} import ${importNames.length ? importNames.slice(0, 12).join(', ') : '/* TODO: 被测对象 */'}`.replace('/* TODO: 被测对象 */', 'solution'),
      '',
      `class Test${modName.replace(/(^|_)(\w)/g, (m, a1, b) => b.toUpperCase())}(unittest.TestCase):`
    ];
    if (pyFns.length) {
      for (const f of pyFns.slice(0, 6)) {
        lines.push(`    def test_${f.name}_normal(self):`);
        lines.push(`        # TODO: 准备输入并调用 ${f.name}()`);
        lines.push(`        result = ${f.name}()`);
        lines.push('        self.assertIsNotNone(result)');
        lines.push('');
        lines.push(`    def test_${f.name}_edge(self):`);
        lines.push('        # TODO: 覆盖空值、0、空列表等边界输入');
        lines.push('        self.assertTrue(True)');
        lines.push('');
      }
    } else {
      lines.push("    def test_module(self):");
      lines.push('        # TODO: 为模块或类补充真实断言');
      lines.push('        self.assertTrue(True)');
      lines.push('');
    }
    lines.push("if __name__ == '__main__':");
    lines.push('    unittest.main()');
    out.push('```python', ...lines, '```', '');
    out.push(`运行方式：\`python3 -m unittest ${testFile}\`。`);
    out.push('', '### 建议覆盖的用例');
    for (const f of pyFns.slice(0, 6)) out.push(`- \`${f.name}\`：正常输入、边界值（None / 0 / 空集合）、非法输入引发预期异常`);
    if (a.classes.length) out.push(`- 类 ${a.classes.slice(0, 3).map((c) => `\`${c.name}\``).join('、')}：构造、方法行为与状态变化`);
    if (!pyFns.length && !a.classes.length) out.push('- 模块导入与顶层脚本行为');
    return out.join('\n');
  }

  out.push(`### 测试设计建议（${info.languageName || lang || '当前语言'}）`);
  out.push('离线模式目前可为 JavaScript / TypeScript 与 Python 直接生成可运行测试骨架；对于当前语言，我提供结构化的测试用例设计：', '');
  out.push('**检测到的可测单元**');
  if (fns.length) for (const f of fns.slice(0, MAX_LIST)) out.push(`- ${funcLine(f)}`);
  else out.push('- 未检测到标准函数定义，可将顶层逻辑提取为可单独调用的函数后再测试。');
  out.push('', '**用例清单（每个函数建议至少覆盖）**');
  out.push('1. 正常路径：典型输入应得到预期输出（黄金用例）。');
  out.push('2. 边界条件：最小值 / 最大值 / 0 / 空字符串 / 空数组 / 单元素。');
  out.push('3. 异常路径：非法参数、空指针、越界索引、除零等应返回错误码或抛出预期异常。');
  out.push('4. 状态与副作用：多次调用、全局状态、文件 / 网络 I/O 是否可重复且被正确清理。');
  out.push('', '**落地方式**：Go 使用 \`testing\` 包（\`go test ./...\`），Rust 使用 \`#[test]\`（\`cargo test\`），C/C++ 可使用 Unity / GoogleTest，Java 使用 JUnit。配置在线模型后可生成对应框架的完整测试代码。');
  return out.join('\n');
}

function commentReply(info) {
  if (!info.hasCode) return '当前没有可为它生成注释的代码。请先打开文件或选中函数，然后让我“补充函数注释”。';
  const a = analyzeStructure(info.code, info.language);
  const lang = info.language;
  const out = [];
  out.push('### 注释 / 文档模板');
  if (!a.functions.length) {
    const c = commentSyntax(lang);
    out.push('未检测到标准函数定义。可以为文件添加头部说明，并为主要代码块补充“为什么这样做”的注释：', '');
    if (lang === 'python') out.push('```python', '"""', `${info.fileName || '模块'}：TODO 说明模块职责、主要输入输出与使用方式。`, '"""', '```');
    else out.push('```' + (lang === 'javascript' ? 'js' : lang === 'typescript' ? 'ts' : ''), `${c} ${info.fileName || '文件'}：TODO 说明模块职责、主要输入输出与使用方式。`, `${c} 维护提示：关键算法、边界条件与外部依赖在此说明。`, '```');
    return out.join('\n');
  }
  out.push(`检测到 ${a.functions.length} 个函数，以下注释模板可直接粘贴到对应函数定义上方：`, '');
  for (const f of a.functions.slice(0, 6)) {
    if (lang === 'python') {
      const ps = f.params.filter((p) => p !== 'self' && p !== 'cls');
      const lines = [`def ${f.name}(${f.rawParams}):`, '    """TODO：用一句话描述函数职责。', ''];
      if (ps.length) {
        lines.push('    Args:');
        for (const p of ps) lines.push(`        ${p}: TODO 说明参数 ${p} 的含义与取值范围。`);
      }
      lines.push('', '    Returns:', '        TODO 说明返回值类型与含义；若函数只产生副作用可写 None。');
      lines.push('', '    Raises:', '        TODO 说明可能抛出的异常（如 ValueError）。', '    """');
      out.push(`第 ${f.line} 行 \`${f.name}\`：`, '```python', ...lines, '```', '');
    } else if (lang === 'go') {
      out.push(`第 ${f.line} 行 \`${f.name}\`：`, '```go', `// ${f.name} TODO：用一句话描述函数职责。`, `// 参数：${f.params.join(', ') || '无'}；返回：TODO。`, '```', '');
    } else {
      const isTs = lang === 'typescript';
      const lines = ['/**', ` * TODO：用一句话描述 ${f.name} 的职责。`];
      for (const p of f.params) lines.push(` * @param {${isTs ? 'unknown' : '*'}} ${p} - TODO 参数说明`);
      lines.push(` * @returns {${isTs ? 'Promise<unknown>' : (f.isAsync ? 'Promise<*>' : '*')}} TODO 返回值说明`);
      out.push(`第 ${f.line} 行 \`${f.name}\`：`, '```' + (isTs ? 'ts' : 'js'), ...lines, ' */', '```', '');
    }
  }
  if (a.functions.length > 6) out.push(`其余 ${a.functions.length - 6} 个函数可按相同格式补充。`);
  out.push('> 注释建议解释“为什么”和约束条件，而不是重复代码字面含义；生成后请替换 TODO 为真实语义。');
  return out.join('\n');
}

function optimizeReply(info) {
  if (!info.hasCode) return '当前没有可优化的代码。请先打开文件或选中要重构的代码片段。';
  const a = analyzeStructure(info.code, info.language);
  const findings = staticFindings(info);
  const out = ['### 静态评估'];
  out.push(`- **规模**：${a.totalLines} 行，${a.functions.length} 个函数，最长函数 ${a.functions.length ? Math.max(...a.functions.map((f) => f.bodyLines)) : 0} 行`);
  out.push(`- **结构**：类 ${a.classes.length} 个 · 导入 ${a.imports.length} 处 · 错误处理 ${a.hasTry ? '已存在' : '未检测到'} · 控制台输出 ${a.consoleCalls} 处`);
  out.push('', '### 可改进点');
  const items = [];
  const longFns = a.functions.filter((f) => f.bodyLines >= 45).sort((x, y) => y.bodyLines - x.bodyLines);
  for (const f of longFns.slice(0, 4)) items.push(`**拆分长函数**：\`${f.name}\`（第 ${f.line} 行，约 ${f.bodyLines} 行）职责可能过多，建议按“准备数据 / 核心计算 / 输出与错误处理”拆成小函数。`);
  const manyParams = a.functions.filter((f) => f.params.length > 4);
  for (const f of manyParams.slice(0, 3)) items.push(`**参数过多**：\`${f.name}\` 有 ${f.params.length} 个参数（第 ${f.line} 行），可改为配置对象或拆分为多个函数。`);
  const deepLines = [];
  a.lines.forEach((l, i) => {
    if (!l.trim()) return;
    const indent = l.match(/^[ \t]*/)[0].replace(/\t/g, '  ').length;
    if (indent >= 16 && !/^\s*[)\]}]/.test(l)) deepLines.push(i + 1);
  });
  if (deepLines.length > 3) items.push(`**嵌套较深**：约 ${deepLines.length} 行代码缩进达到 4 层以上（例如第 ${deepLines.slice(0, 4).join('、')} 行），可通过提前 return、卫语句或提取函数降低嵌套。`);
  for (const f of findings.filter((x) => !x.message.includes('待办标记')).slice(0, 6)) items.push(`**第 ${f.line} 行**：${f.message} → ${f.hint}`);
  if (a.functions.some((f) => f.recursive)) items.push(`**递归**：${a.functions.filter((f) => f.recursive).map((f) => `\`${f.name}\``).join('、')} 使用递归，可考虑记忆化或改为迭代以避免栈溢出。`);
  if (!items.length) items.push('未发现明显的复杂度、重复代码或风格问题，当前实现整体较简洁。可优先补充测试与边界检查来增强健壮性。');
  items.forEach((s, i) => out.push(`${i + 1}. ${s}`));
  out.push('', '### 建议的重构步骤');
  out.push('1. 先运行格式化（`Shift+Alt+F`）统一缩进与换行，让结构性改动更容易审阅。');
  out.push('2. 为待修改的函数补充单元测试（可以让我生成测试骨架），确保重构前后行为一致。');
  out.push('3. 提取重复逻辑为具名辅助函数，函数名描述“做什么”而不是“怎么做”。');
  out.push('4. 用卫语句（提前 return）减少嵌套，控制单个函数在 40 行以内、参数不超过 4 个。');
  out.push('5. 重构完成后运行当前文件并检查“问题”面板，确认没有新增诊断。');
  out.push('', '需要的话可以继续让我：**为某个函数生成重构版本**、**生成单元测试** 或 **补充注释**。');
  return out.join('\n');
}

/* ---------------------------- Code generation ---------------------------- */
function libDebounce() {
  return `防抖（debounce）会在事件停止触发 \`wait\` 毫秒后才执行一次回调，适合搜索框输入、窗口缩放等高频场景。\n\n\`\`\`js\nfunction debounce(fn, wait = 300, { leading = false } = {}) {\n  let timer = null;\n  let lastArgs = null;\n  let lastThis = null;\n  function invoke() {\n    const args = lastArgs;\n    const ctx = lastThis;\n    timer = null;\n    lastArgs = lastThis = null;\n    fn.apply(ctx, args);\n  }\n  function debounced(...args) {\n    const callNow = leading && timer === null;\n    lastArgs = args;\n    lastThis = this;\n    if (timer) clearTimeout(timer);\n    timer = setTimeout(invoke, wait);\n    if (callNow) fn.apply(this, args);\n  }\n  debounced.cancel = () => {\n    if (timer) clearTimeout(timer);\n    timer = null;\n    lastArgs = lastThis = null;\n  };\n  debounced.flush = () => {\n    if (timer) { clearTimeout(timer); invoke(); }\n  };\n  return debounced;\n}\n\n// 示例：输入停止 300ms 后再搜索\nconst onSearch = debounce((keyword) => console.log('搜索：', keyword), 300);\n\`\`\`\n\n- 支持 \`cancel()\` 取消挂起调用、\`flush()\` 立即执行；\`leading: true\` 可在首次触发时立即执行。`;
}
function libThrottle() {
  return `节流（throttle）保证回调在 \`interval\` 毫秒内最多执行一次，适合滚动、拖拽、鼠标移动。\n\n\`\`\`js\nfunction throttle(fn, interval = 200, { leading = true, trailing = true } = {}) {\n  let lastTime = 0;\n  let timer = null;\n  let lastArgs = null;\n  let lastThis = null;\n  function throttled(...args) {\n    const now = Date.now();\n    if (!lastTime && !leading) lastTime = now;\n    const remaining = interval - (now - lastTime);\n    lastArgs = args;\n    lastThis = this;\n    if (remaining <= 0 || remaining > interval) {\n      if (timer) { clearTimeout(timer); timer = null; }\n      lastTime = now;\n      fn.apply(lastThis, lastArgs);\n      lastArgs = lastThis = null;\n    } else if (!timer && trailing) {\n      timer = setTimeout(() => {\n        lastTime = leading ? Date.now() : 0;\n        timer = null;\n        if (lastArgs) { fn.apply(lastThis, lastArgs); lastArgs = lastThis = null; }\n      }, remaining);\n    }\n  }\n  throttled.cancel = () => { if (timer) clearTimeout(timer); timer = null; lastTime = 0; lastArgs = lastThis = null; };\n  return throttled;\n}\n\`\`\`\n\n- \`leading\`：首次是否立即执行；\`trailing\`：间隔结束时是否补执行最后一次调用。`;
}
function libDeepClone() {
  return `\`\`\`js\nfunction deepClone(value, seen = new WeakMap()) {\n  // 原始值与函数直接返回（函数按引用共享）\n  if (value === null || typeof value !== 'object') return value;\n  if (seen.has(value)) return seen.get(value);\n  if (value instanceof Date) return new Date(value.getTime());\n  if (value instanceof RegExp) return new RegExp(value.source, value.flags);\n  if (value instanceof Map) {\n    const m = new Map();\n    seen.set(value, m);\n    for (const [k, v] of value) m.set(deepClone(k, seen), deepClone(v, seen));\n    return m;\n  }\n  if (value instanceof Set) {\n    const s = new Set();\n    seen.set(value, s);\n    for (const v of value) s.add(deepClone(v, seen));\n    return s;\n  }\n  if (ArrayBuffer.isView(value)) return new value.constructor(value);\n  const out = Array.isArray(value) ? [] : Object.create(Object.getPrototypeOf(value));\n  seen.set(value, out);\n  for (const key of Reflect.ownKeys(value)) {\n    const desc = Object.getOwnPropertyDescriptor(value, key);\n    if (desc && 'value' in desc) desc.value = deepClone(desc.value, seen);\n    Object.defineProperty(out, key, desc);\n  }\n  return out;\n}\n\`\`\`\n\n- 使用 \`WeakMap\` 处理循环引用；支持 Date、RegExp、Map、Set、TypedArray 与 Symbol 键。若运行时支持 \`structuredClone\`，简单场景可直接使用原生实现。`;
}
function libQuicksort(lang) {
  if (lang === 'python') return `\`\`\`python\ndef quick_sort(arr):\n    """返回升序排列的新列表（不修改原列表）。"""\n    if len(arr) <= 1:\n        return list(arr)\n    pivot = arr[len(arr) // 2]\n    left = [x for x in arr if x < pivot]\n    middle = [x for x in arr if x == pivot]\n    right = [x for x in arr if x > pivot]\n    return quick_sort(left) + middle + quick_sort(right)\n\n\nprint(quick_sort([5, 2, 9, 1, 5, 6]))  # [1, 2, 5, 5, 6, 9]\n\`\`\`\n\n- 平均时间复杂度 O(n log n)，最坏 O(n²)（已通过三路划分缓解重复元素问题）；空间复杂度 O(n)。`;
  return `\`\`\`js\nfunction quickSort(arr) {\n  if (arr.length <= 1) return arr.slice();\n  const pivot = arr[arr.length >> 1];\n  const left = [], middle = [], right = [];\n  for (const x of arr) {\n    if (x < pivot) left.push(x);\n    else if (x > pivot) right.push(x);\n    else middle.push(x);\n  }\n  return [...quickSort(left), ...middle, ...quickSort(right)];\n}\n\nconsole.log(quickSort([5, 2, 9, 1, 5, 6])); // [1, 2, 5, 5, 6, 9]\n\`\`\`\n\n- 平均 O(n log n)、最坏 O(n²)；采用三路划分处理重复元素。若数据近乎有序，可改用随机基准或归并排序保证最坏情况。`;
}
function libBinarySearch(lang) {
  if (lang === 'python') return `\`\`\`python\ndef binary_search(nums, target):\n    """在升序列表 nums 中查找 target，返回下标；不存在返回 -1。"""\n    lo, hi = 0, len(nums) - 1\n    while lo <= hi:\n        mid = (lo + hi) // 2\n        if nums[mid] == target:\n            return mid\n        if nums[mid] < target:\n            lo = mid + 1\n        else:\n            hi = mid - 1\n    return -1\n\`\`\`\n\n- O(log n) 时间、O(1) 空间；注意 \`lo <= hi\` 与 \`mid ± 1\` 的边界写法。`;
  return `\`\`\`js\nfunction binarySearch(nums, target) {\n  let lo = 0, hi = nums.length - 1;\n  while (lo <= hi) {\n    const mid = (lo + hi) >>> 1; // 无符号右移，避免溢出\n    if (nums[mid] === target) return mid;\n    if (nums[mid] < target) lo = mid + 1;\n    else hi = mid - 1;\n  }\n  return -1;\n}\n\`\`\`\n\n- 时间复杂度 O(log n)，空间 O(1)；前提是数组已按升序排列。`;
}
function libBubbleSort() {
  return `\`\`\`js\nfunction bubbleSort(arr) {\n  const a = arr.slice();\n  for (let i = 0; i < a.length - 1; i++) {\n    let swapped = false;\n    for (let j = 0; j < a.length - 1 - i; j++) {\n      if (a[j] > a[j + 1]) {\n        [a[j], a[j + 1]] = [a[j + 1], a[j]];\n        swapped = true;\n      }\n    }\n    if (!swapped) break; // 本轮无交换说明已有序\n  }\n  return a;\n}\n\`\`\`\n\n- O(n²) 最坏 / 平均，最好 O(n)（已优化提前退出）；适合教学与小数组。`;
}
function libFibonacci(lang) {
  if (lang === 'python') return `\`\`\`python\nfrom functools import lru_cache\n\n@lru_cache(maxsize=None)\ndef fib(n):\n    if n < 0:\n        raise ValueError("n 必须是非负整数")\n    return n if n < 2 else fib(n - 1) + fib(n - 2)\n\nprint(fib(50))  # 12586269025\n\`\`\`\n\n- 记忆化后时间 O(n)、空间 O(n)；迭代写法可进一步降到 O(1) 空间。`;
  return `\`\`\`js\nfunction fib(n, memo = new Map()) {\n  if (n < 0) throw new RangeError('n 必须是非负整数');\n  if (n < 2) return n;\n  if (memo.has(n)) return memo.get(n);\n  const value = fib(n - 1, memo) + fib(n - 2, memo);\n  memo.set(n, value);\n  return value;\n}\n\`\`\`\n\n- 记忆化递归：时间 O(n)、空间 O(n)；数值超过 \`Number.MAX_SAFE_INTEGER\` 时请改用 \`BigInt\`。`;
}
function libStackQueue() {
  return `\`\`\`js\n// 栈：后进先出（LIFO）\nclass Stack {\n  #items = [];\n  push(x) { this.#items.push(x); return this; }\n  pop() { return this.#items.pop(); }\n  peek() { return this.#items[this.#items.length - 1]; }\n  get size() { return this.#items.length; }\n  isEmpty() { return this.#items.length === 0; }\n}\n\n// 队列：先进先出（FIFO），使用头指针避免 shift() 的 O(n) 搬移\nclass Queue {\n  #items = [];\n  #head = 0;\n  enqueue(x) { this.#items.push(x); return this; }\n  dequeue() {\n    if (this.#head >= this.#items.length) return undefined;\n    const v = this.#items[this.#head++];\n    if (this.#head > 64 && this.#head * 2 > this.#items.length) {\n      this.#items = this.#items.slice(this.#head);\n      this.#head = 0;\n    }\n    return v;\n  }\n  peek() { return this.#items[this.#head]; }\n  get size() { return this.#items.length - this.#head; }\n  isEmpty() { return this.#head >= this.#items.length; }\n}\n\`\`\`\n\n- 均摊时间复杂度 O(1)；栈也可直接用数组，队列避免频繁 \`shift()\` 更高效。`;
}
function libFetch() {
  return `\`\`\`js\nasync function requestJSON(url, { method = 'GET', body, headers = {}, timeout = 10000, signal } = {}) {\n  const controller = new AbortController();\n  const timer = setTimeout(() => controller.abort(), timeout);\n  const onAbort = () => controller.abort();\n  signal?.addEventListener('abort', onAbort, { once: true });\n  try {\n    const res = await fetch(url, {\n      method,\n      headers: { 'Content-Type': 'application/json', ...headers },\n      body: body !== undefined ? JSON.stringify(body) : undefined,\n      signal: controller.signal\n    });\n    const text = await res.text();\n    let data = null;\n    try { data = text ? JSON.parse(text) : null; } catch (_) { data = text; }\n    if (!res.ok) {\n      throw new Error(\`请求失败：HTTP \${res.status} \${typeof data === 'string' ? data.slice(0, 200) : JSON.stringify(data)}\`);\n    }\n    return data;\n  } catch (err) {\n    if (err.name === 'AbortError') throw new Error('请求超时或已取消');\n    throw err;\n  } finally {\n    clearTimeout(timer);\n    signal?.removeEventListener('abort', onAbort);\n  }\n}\n\`\`\`\n\n- 使用 \`AbortController\` 同时支持超时与外部取消；解析响应前先读取文本，避免非 JSON 响应导致难懂的异常。`;
}

function generateReply(prompt, info) {
  const t = prompt.toLowerCase();
  const lang = info.language || '';
  const preferPy = lang === 'python' || /python/.test(t);
  const want = (re) => re.test(t);
  let title = '', body = '';
  if (want(/防抖|debounce/)) { title = '防抖（debounce）实现'; body = libDebounce(); }
  else if (want(/节流|throttle/)) { title = '节流（throttle）实现'; body = libThrottle(); }
  else if (want(/深拷贝|深复制|deep\s*clone/)) { title = '深拷贝（deepClone）实现'; body = libDeepClone(); }
  else if (want(/快速排序|快排|quicksort/)) { title = '快速排序实现'; body = libQuicksort(preferPy ? 'python' : 'js'); }
  else if (want(/二分查找|二分搜索|binary\s*search/)) { title = '二分查找实现'; body = libBinarySearch(preferPy ? 'python' : 'js'); }
  else if (want(/冒泡排序|bubble\s*sort/)) { title = '冒泡排序实现'; body = libBubbleSort(); }
  else if (want(/斐波那契|fibonacci|fib\b/)) { title = '斐波那契数列实现'; body = libFibonacci(preferPy ? 'python' : 'js'); }
  else if (want(/栈|队列|stack|queue/)) { title = '栈与队列实现'; body = libStackQueue(); }
  else if (want(/fetch|请求|http|接口调用|ajax/)) { title = '健壮的 Fetch 请求封装'; body = libFetch(); }
  else {
    // Generic language-aware skeleton
    const skeleton = genericSkeleton(info, prompt);
    return `### 实现思路\n\n离线模式暂未内置这个具体需求的成品代码，但可以按下面的步骤实现（配置在线模型后可生成完整实现）：\n\n1. **明确接口**：确定函数名、输入参数、返回值与错误约定。\n2. **拆解步骤**：把需求分为输入校验、核心逻辑、结果组装三个阶段。\n3. **处理边界**：空值、空集合、极值、重复输入与非法参数。\n4. **验证**：为正常路径与边界条件各准备至少一个用例。\n\n### 代码骨架（${info.languageName || lang || '通用'}）\n\n${skeleton}\n\n你也可以直接说“写一个防抖函数 / 快速排序 / 二分查找 / 深拷贝 / 栈和队列 / Fetch 请求封装”，离线引擎内置了这些常用实现。`;
  }
  const out = [`### ${title}`, '', body];
  if (info.hasFile) out.push('', `> 当前文件为 \`${info.fileName}\`（${info.languageName || lang || '未知语言'}）。点击代码块右上角的“插入”即可把代码放到当前光标位置。`);
  out.push('', '需要我补充对应的**单元测试**或**边界用例分析**吗？直接说“为这段代码生成单元测试”。');
  return out.join('\n');
}

function genericSkeleton(info, prompt) {
  const lang = info.language || 'javascript';
  const short = String(prompt || '').replace(/[`\n\r]/g, ' ').slice(0, 60);
  const todo = `TODO: ${short}`;
  if (lang === 'python') return `\`\`\`python\ndef solution(data):\n    """${todo}"""\n    # 1. 校验输入\n    if data is None:\n        raise ValueError("data 不能为空")\n    # 2. 核心逻辑\n    result = data\n    # 3. 返回结果\n    return result\n\`\`\``;
  if (lang === 'go') return `\`\`\`go\nfunc Solution(data any) (any, error) {\n    // ${todo}\n    if data == nil {\n        return nil, fmt.Errorf("data 不能为空")\n    }\n    return data, nil\n}\n\`\`\``;
  if (lang === 'rust') return `\`\`\`rust\nfn solution<T: Clone>(data: &[T]) -> Result<Vec<T>, String> {\n    // ${todo}\n    if data.is_empty() {\n        return Err("data 不能为空".to_string());\n    }\n    Ok(data.to_vec())\n}\n\`\`\``;
  if (lang === 'c' || lang === 'cpp') {
    return `\`\`\`${lang === 'c' ? 'c' : 'cpp'}\n#include <stddef.h>\n\n// ${todo}\nint solution(const int *input, size_t n, int *output) {\n    if (input == NULL || output == NULL) return -1; // 参数校验\n    /* TODO: 核心逻辑 */\n    (void)n;\n    return 0; // 0 表示成功\n}\n\`\`\``;
  }
  if (lang === 'java') return `\`\`\`java\npublic class Solution {\n    // ${todo}\n    public static Object solve(Object input) {\n        if (input == null) {\n            throw new IllegalArgumentException("input 不能为空");\n        }\n        // TODO: 核心逻辑\n        return input;\n    }\n}\n\`\`\``;
  const ts = lang === 'typescript';
  return `\`\`\`${ts ? 'ts' : 'js'}\n${ts ? 'function solution(input: unknown): unknown {' : 'function solution(input) {'}\n  // ${todo}\n  if (input === null || input === undefined) {\n    throw new TypeError('input 不能为空');\n  }\n  // TODO: 核心逻辑\n  return input;\n}\n\`\`\``;
}

function fallbackReply(prompt, info) {
  const out = [];
  out.push('当前处于 **离线规则引擎模式**，我无法可靠地回答任意开放式问题，但可以帮你处理与当前代码直接相关的任务。');
  if (info.hasFile) {
    const a = analyzeStructure(info.code, info.language);
    out.push('', `我看到的上下文：\`${info.fileName}\`（${info.languageName || info.language}，${a.totalLines} 行，${a.functions.length} 个函数${info.isSelection ? '，当前使用选中片段' : ''}）。`);
  }
  out.push('', '可以试试这样问我：');
  out.push('- “解释当前代码”');
  out.push('- “诊断当前文件的问题并给出修复建议”');
  out.push('- “为当前文件生成单元测试”');
  out.push('- “给出优化与重构建议”');
  out.push('- “为这些函数补充注释”');
  out.push('- “写一个防抖函数 / 快速排序 / 二分查找”');
  out.push('', '如果要回答开放式问题或生成定制业务代码，请在 **设置 → Nova AI 助手** 中配置 OpenAI 兼容的模型接口。');
  void prompt;
  return out.join('\n');
}

export function generateOfflineReply(prompt, info = {}) {
  const p = String(prompt || '').trim();
  const t = p.toLowerCase();
  if (!p) return '请输入你的问题，例如“解释当前代码”。';
  if (/^(?:你好|您好|hi\b|hello\b|嗨|在吗|哈喽)/i.test(t) || /(?:你能做什么|你会什么|有什么功能|帮助|help|怎么用)/i.test(t)) {
    return capabilitiesReply(info);
  }
  if (/(?:单元测试|测试用例|写测试|生成测试|tests?\b|jest|vitest|pytest|unittest|覆盖率)/i.test(t)) return testReply(info);
  if (/(?:注释|文档|docstring|jsdoc|文档字符串)/i.test(t) && !/(?:解释|说明代码)/.test(t)) return commentReply(info);
  if (/(?:优化|重构|性能|可读性|简化|精简|refactor|optimi[sz]e|清理代码)/i.test(t)) return optimizeReply(info);
  if (/(?:诊断|报错|错误|bug|修复|异常|不工作|失败|警告|哪里错|为什么.*(?:错|不行|失败)|debug|排查)/i.test(t)) return diagnoseReply(info);
  if (/(?:审查|review|检查代码|代码检查|规范|code review)/i.test(t)) return diagnoseReply(info);
  if (/(?:解释|说明|讲解|作用|做什么|干什么|逻辑|看懂|讲一下|explain|梳理)/i.test(t)) return explainReply(info);
  if (/(?:写一个|写个|实现一个|实现|生成|编写|create|build|如何实现|怎么实现|怎么用代码)/i.test(t)) return generateReply(p, info);
  return fallbackReply(p, info);
}