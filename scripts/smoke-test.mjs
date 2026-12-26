#!/usr/bin/env node
/**
 * Nova ADE headless smoke test.
 *
 * Launches the real Electron app against an isolated user-data directory, drives it
 * through the Chrome DevTools Protocol and verifies the core end-to-end workflows:
 * welcome → demo workspace → editor → LLM config → ADE autonomous mission (plan, tools,
 * edits, command, diff, snapshot rollback, cancel) → quick open → workspace search
 * → run current file → breakpoint debugging → PTY terminal → JSON config center →
 * locales → VSIX extensions → Git UI.
 *
 * Usage: npm run smoke        (Linux without DISPLAY needs xvfb-run, installed by default on CI images)
 */
import { spawn, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
import WebSocket from 'ws';
import zlib from 'node:zlib';
import http from 'node:http';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const packagedExe = process.env.NOVACODE_SMOKE_EXE ? path.resolve(process.env.NOVACODE_SMOKE_EXE) : '';
const electronPath = require('electron');
const PORT = Number(process.env.NOVACODE_SMOKE_PORT || 9323);
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'novacode-smoke-'));
const USER_DATA = path.join(TMP, 'userdata');
const DEMO_DIR = path.join(TMP, 'NovaCode-Demo');
const LOG_FILE = path.join(TMP, 'app.log');
const MOCK_PORT = Number(process.env.NOVACODE_MOCK_LLM_PORT || 19433);
const MOCK_BASE = `http://127.0.0.1:${MOCK_PORT}/v1`;
let mockServer = null;
const mockLlmRequests = [];

/* Minimal OpenAI-compatible mock server used to drive the real ADE agent loop deterministically. */
function startMockLLM() {
  return new Promise((resolve, reject) => {
    mockServer = http.createServer((req, res) => {
      const chunks = [];
      req.on('data', (c) => chunks.push(c));
      req.on('end', () => {
        const raw = Buffer.concat(chunks).toString('utf8');
        let body = null;
        try { body = raw ? JSON.parse(raw) : null; } catch (_) { body = null; }
        const sendJson = (obj, code = 200) => {
          res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*' });
          res.end(JSON.stringify(obj));
        };
        if (req.method === 'GET' && req.url.startsWith('/v1/models')) {
          return sendJson({ object: 'list', data: [{ id: 'mock-ade', object: 'model', owned_by: 'nova-ade-smoke' }] });
        }
        if (req.method === 'POST' && req.url.startsWith('/v1/chat/completions')) {
          const messages = Array.isArray(body?.messages) ? body.messages : [];
          const firstUser = String(messages.find((m) => m.role === 'user')?.content || '');
          const assistantCount = messages.filter((m) => m.role === 'assistant').length;
          mockLlmRequests.push({ prompt: firstUser.slice(0, 120), assistantCount });
          const reply = (content, delayMs = 0) => {
            const finish = () => sendJson({
              id: `chatcmpl-mock-${mockLlmRequests.length}`,
              object: 'chat.completion',
              created: Math.floor(Date.now() / 1000),
              model: 'mock-ade',
              choices: [{ index: 0, message: { role: 'assistant', content }, finish_reason: 'stop' }],
              usage: { prompt_tokens: 64, completion_tokens: 48, total_tokens: 112 }
            });
            if (delayMs > 0) setTimeout(finish, delayMs); else finish();
          };
          if (firstUser.includes('SLOW_TASK')) {
            return reply(JSON.stringify({ thought: '慢速思考', final: '慢速任务已完成' }), 2600);
          }
          const script = [
            {
              plan: ['读取 hello.txt', '修改问候语', '创建说明文件', '运行命令验证', '汇报结果'],
              thought: '先读取 hello.txt 确认内容',
              progress: 0,
              tool: 'read_file',
              arguments: { path: 'hello.txt' }
            },
            {
              thought: '把 hello 替换为 hello ADE',
              progress: 1,
              tool: 'replace_in_file',
              arguments: { path: 'hello.txt', search: 'hello', replace: 'hello ADE' }
            },
            {
              thought: '创建说明文件 ade-note.txt',
              progress: 2,
              tool: 'write_file',
              arguments: { path: 'ade-note.txt', content: 'created by Nova ADE' + String.fromCharCode(10) }
            },
            {
              thought: '运行 node -v 验证命令执行通道',
              progress: 3,
              tool: 'run_command',
              arguments: { command: 'node -v' }
            },
            {
              thought: '所有步骤已完成，输出最终汇报',
              progress: 5,
              final: ['## 任务完成', '', '- 已将 `hello.txt` 中的 `hello` 修改为 `hello ADE`', '- 新建了 `ade-note.txt`', '- 已运行 `node -v` 验证命令执行环境', '', '```text', 'hello ADE', '```'].join(String.fromCharCode(10))
            }
          ];
          const step = script[assistantCount] || { thought: '收尾', progress: 5, final: '## 任务完成' + String.fromCharCode(10, 10) + '补充汇报。' };
          return reply(JSON.stringify(step));
        }
        sendJson({ error: { message: `mock: unsupported ${req.method} ${req.url}` } }, 404);
      });
    });
    mockServer.on('error', reject);
    mockServer.listen(MOCK_PORT, '127.0.0.1', () => resolve());
  });
}

function stopMockLLM() {
  try { mockServer?.close(); } catch (_) { /* noop */ }
  mockServer = null;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
let child = null;
let ws = null;
let msgId = 0;
const pending = new Map();

function record(name, ok, detail = '') {
  results.push({ name, ok: !!ok, detail: String(detail) });
  console.log(`${ok ? '  ✓' : '  ✗'} ${name}${detail ? ` — ${detail}` : ''}`);
}

function launch() {
  const flags = ['--no-sandbox', `--remote-debugging-port=${PORT}`, '--enable-logging=stderr'];
  const electronArgs = ['.', ...flags];
  let cmd;
  let args;
  if (packagedExe) {
    // Drive a packaged build instead of the dev tree: NOVACODE_SMOKE_EXE=release/win-unpacked/NovaCode.exe
    cmd = packagedExe;
    args = flags;
  } else {
    cmd = electronPath;
    args = electronArgs;
    if (process.platform === 'linux' && !process.env.DISPLAY) {
      cmd = 'xvfb-run';
      args = ['-a', '-s', '-screen 0 1440x900x24', electronPath, ...electronArgs];
    }
  }
  const logFd = fs.openSync(LOG_FILE, 'w');
  child = spawn(cmd, args, {
    cwd: ROOT,
    env: {
      ...process.env,
      NOVACODE_USER_DATA: USER_DATA,
      NOVACODE_DEMO_DIR: DEMO_DIR,
      NOVACODE_ALLOW_MULTI: '1'
    },
    stdio: ['ignore', logFd, logFd],
    detached: process.platform !== 'win32'
  });
}

async function waitForTarget(timeoutMs = 20000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json();
      const page = list.find((t) => t.type === 'page');
      if (page) return page;
    } catch (_) { /* not ready yet */ }
    await sleep(250);
  }
  throw new Error('Timed out waiting for Electron remote debugging target');
}

async function connect(wsUrl) {
  ws = new WebSocket(wsUrl, { perMessageDeflate: false, maxPayload: 64 * 1024 * 1024 });
  ws.on('message', (raw) => {
    let msg;
    try { msg = JSON.parse(raw.toString()); } catch (_) { return; }
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) reject(new Error(msg.error.message || JSON.stringify(msg.error)));
      else resolve(msg.result);
    }
  });
  await new Promise((resolve, reject) => {
    ws.once('open', resolve);
    ws.once('error', reject);
  });
}

function send(method, params = {}) {
  return new Promise((resolve, reject) => {
    const id = ++msgId;
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });
}

async function evaluate(expression) {
  const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true });
  if (r.exceptionDetails) {
    throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text || 'Evaluation failed');
  }
  return r.result?.value;
}

async function poll(fn, timeoutMs = 12000, interval = 300) {
  const t0 = Date.now();
  let last;
  while (Date.now() - t0 < timeoutMs) {
    try {
      last = await fn();
      if (last) return last;
    } catch (_) { /* keep polling */ }
    await sleep(interval);
  }
  return null;
}


/* ---------------- 1.1 helpers: minimal ZIP writer + VSIX fixture ---------------- */
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** Build a standard ZIP archive (deflate entries) with UTF-8 file names. */
function makeZip(entries) {
  const chunks = [];
  const central = [];
  let offset = 0;
  for (const ent of entries) {
    const name = Buffer.from(ent.name, 'utf8');
    const data = Buffer.isBuffer(ent.data) ? ent.data : Buffer.from(String(ent.data), 'utf8');
    const comp = zlib.deflateRawSync(data);
    const crc = crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(0x0800, 6); local.writeUInt16LE(8, 8);
    local.writeUInt16LE(0, 10); local.writeUInt16LE(0, 12); local.writeUInt32LE(crc, 14); local.writeUInt32LE(comp.length, 18);
    local.writeUInt32LE(data.length, 22); local.writeUInt16LE(name.length, 26); local.writeUInt16LE(0, 28);
    chunks.push(local, name, comp);
    const cd = Buffer.alloc(46);
    cd.writeUInt32LE(0x02014b50, 0); cd.writeUInt16LE(20, 4); cd.writeUInt16LE(20, 6); cd.writeUInt16LE(0x0800, 8);
    cd.writeUInt16LE(8, 10); cd.writeUInt16LE(0, 12); cd.writeUInt16LE(0, 14); cd.writeUInt32LE(crc, 16);
    cd.writeUInt32LE(comp.length, 20); cd.writeUInt32LE(data.length, 24); cd.writeUInt16LE(name.length, 28);
    cd.writeUInt16LE(0, 30); cd.writeUInt16LE(0, 32); cd.writeUInt16LE(0, 34); cd.writeUInt16LE(0, 36);
    cd.writeUInt32LE(0, 38); cd.writeUInt32LE(offset, 42);
    central.push(cd, name);
    offset += local.length + name.length + comp.length;
  }
  const centralBuf = Buffer.concat(central);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0); eocd.writeUInt16LE(0, 4); eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8); eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralBuf.length, 12); eocd.writeUInt32LE(offset, 16); eocd.writeUInt16LE(0, 20);
  return Buffer.concat([...chunks, centralBuf, eocd]);
}

function buildProbeVsix(filePath) {
  const manifest = {
    name: 'probe-lang', publisher: 'novacode', version: '0.1.0', displayName: 'Probe Lang', description: 'NovaCode smoke-test fixture',
    categories: ['Programming Languages'],
    contributes: {
      languages: [{ id: 'probelang', aliases: ['Probe Lang', 'probe'], extensions: ['.probe'], filenames: ['ProbeFile'] }],
      grammars: [{ language: 'probelang', scopeName: 'source.probe', path: './syntaxes/probe.tmLanguage.json' }],
      snippets: [{ language: 'probelang', path: './snippets/probe.json' }],
      themes: [{ id: 'probe-night', label: 'Probe Night', uiTheme: 'vs-light', path: './themes/probe-night.json' }],
      keybindings: [{ key: 'ctrl+alt+p', command: 'probe.hello', when: '' }],
      commands: [{ command: 'probe.hello', title: 'Probe Hello', category: 'Probe' }]
    }
  };
  const grammar = {
    scopeName: 'source.probe',
    patterns: [
      { match: '\\b(fn|let)\\b', name: 'keyword.control.probe' },
      { match: '"([^"\\\\]|\\\\.)*"', name: 'string.quoted.double.probe' },
      { match: '\\b[0-9]+\\b', name: 'constant.numeric.probe' }
    ]
  };
  const snippets = { 'Probe main': { prefix: 'pmain', body: ['fn main() {', '  $0', '}'], description: 'Probe main function' } };
  const theme = {
    name: 'Probe Night', type: 'light',
    colors: { 'editor.background': '#fbf7ef', 'editor.foreground': '#2b2b2b' },
    tokenColors: [{ scope: 'keyword', settings: { foreground: '#aa2255' } }, { scope: 'string', settings: { foreground: '#227733' } }]
  };
  const zip = makeZip([
    { name: 'extension/package.json', data: JSON.stringify(manifest, null, 2) },
    { name: 'extension/syntaxes/probe.tmLanguage.json', data: JSON.stringify(grammar) },
    { name: 'extension/snippets/probe.json', data: JSON.stringify(snippets) },
    { name: 'extension/themes/probe-night.json', data: JSON.stringify(theme) }
  ]);
  fs.writeFileSync(filePath, zip);
}

async function run() {
  launch();
  const page = await waitForTarget();
  await connect(page.webSocketDebuggerUrl);
  await send('Runtime.enable');
  record('Electron 启动并建立调试连接', true, `port ${PORT}`);

  // 1. Welcome page
  const boot = await poll(() => evaluate(`(() => {
    const c = window.__NOVA__?.ctx;
    if (!c) return null;
    return { ws: !!c.state.workspace, demoBtn: [...document.querySelectorAll('button')].some(b => b.textContent.includes('打开示例')) };
  })()`), 15000);
  if (!boot) throw new Error('Renderer did not boot (window.__NOVA__ missing)');
  record('渲染进程初始化完成', true, boot.demoBtn ? '欢迎页已显示' : '已恢复上次工作区');

  // 2. Open demo workspace
  if (!boot.ws) {
    await evaluate(`(() => { const b = [...document.querySelectorAll('button')].find(x => x.textContent.includes('打开示例')); b?.click(); return !!b; })()`);
  }
  const wsPath = await poll(() => evaluate(`window.__NOVA__.ctx.state.workspace?.path || ''`), 15000);
  if (!wsPath) throw new Error('Workspace failed to open');
  record('示例项目已打开', true, wsPath);

  // 3. Editor loads app.js through Monaco
  const editorInfo = await evaluate(`(async () => {
    const c = window.__NOVA__.ctx;
    const f = c.state.workspace.path + '/src/app.js';
    await c.editor.openFile(f);
    await new Promise(r => setTimeout(r, 1200));
    const ed = c.editor.getActiveEditor();
    return { file: c.editor.getActiveFileEntry()?.path || '', lines: ed ? ed.getModel().getLineCount() : 0 };
  })()`);
  record('Monaco 打开并加载 src/app.js', editorInfo.lines >= 100, `${editorInfo.lines} 行`);

  // 4. Nova ADE: real LLM provider config + autonomous agent loop (plan → tools → edits → command → report) + diff + rollback + cancel
  const ADE_DIR = path.join(TMP, 'ADE-Workspace');
  fs.mkdirSync(ADE_DIR, { recursive: true });
  fs.writeFileSync(path.join(ADE_DIR, 'hello.txt'), 'hello\n', 'utf8');
  let ade = null;
  try {
    ade = await evaluate(`(async () => {
      const c = window.__NOVA__.ctx;
      const api = window.nova;
      const sleep = (ms) => new Promise(r => setTimeout(r, ms));
      const adeDir = ${JSON.stringify(ADE_DIR)};
      const demoWs = ${JSON.stringify(wsPath)};
      await c.updateSettings({
        aiProvider: 'openai',
        aiBaseUrl: ${JSON.stringify(MOCK_BASE)},
        aiApiKey: 'sk-smoke-test',
        aiModel: 'mock-ade',
        aiTemperature: 0.2,
        adeMaxSteps: 10
      });
      await sleep(500);
      const test = await api.ai.test();
      const provs = await api.ai.providers();
      const providerIds = (Array.isArray(provs) ? provs : []).map(p => p.id);

      // Open the isolated ADE workspace
      await c.workspace.openFolder(adeDir);
      await sleep(900);
      c.ai.toggle(true);
      c.ai.newTask();
      await sleep(350);
      const headerTitle = document.querySelector('#ai-panel .ai-title')?.textContent || '';
      const modeText = document.querySelector('#ai-panel [data-role="mode"]')?.textContent || '';
      const taskViewVisible = !!document.querySelector('.ade-tasks-view');
      const heroText = document.querySelector('#ai-panel .ade-hero')?.innerText || '';

      // Provide a prompt through the real composer and dispatch with the send button
      const input = document.querySelector('#ai-panel [data-role="input"]');
      input.value = 'ADE_SMOKE_TASK 请把 hello.txt 中的 hello 改成 hello ADE，创建 ade-note.txt，并运行 node -v 验证。';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      await sleep(150);
      const sendBtn = document.querySelector('#ai-panel [data-ade-act="send"]');
      const sendEnabled = sendBtn && !sendBtn.disabled;
      sendBtn?.click();
      let finalState = null;
      let permApproved = 0;
      for (let i = 0; i < 160; i++) {
        await sleep(250);
        // Approve ADE permission dialogs (ask mode) through the real overlay UI
        const allowBtn = [...document.querySelectorAll('.modal .modal-actions .btn-primary')].find(b => /允许/.test(b.textContent || ''));
        if (allowBtn) {
          allowBtn.click();
          permApproved++;
          await sleep(120);
          continue;
        }
        const s = c.ai.getCurrentSession();
        if (s && ['done', 'failed', 'cancelled'].includes(s.status)) { finalState = s; break; }
      }
      await sleep(500);
      const sess = c.ai.getCurrentSession() || finalState || {};
      const planSteps = document.querySelectorAll('#ai-panel .ade-plan-step').length;
      const toolCards = document.querySelectorAll('#ai-panel .ade-tool-card').length;
      const finalText = document.querySelector('#ai-panel .ade-final-bubble')?.innerText || '';
      const changeRows = [...document.querySelectorAll('#ai-panel .ade-change-row')].map(r => r.dataset.adeChange || '');
      const taskItems = document.querySelectorAll('.ade-task-item').length;
      const helloAfter = String(await api.fs.readFile(adeDir + '/hello.txt'));
      const noteExists = (await api.fs.stat(adeDir + '/ade-note.txt')).exists;
      const eventKinds = (sess.events || []).map(e => e.kind);
      const events = sess.events || [];

      // Open the diff view for hello.txt from the change list
      const row = [...document.querySelectorAll('#ai-panel .ade-change-row')].find(r => (r.dataset.adeChange || '') === 'hello.txt');
      row?.click();
      await sleep(1300);
      const diffBanner = document.querySelector('.diff-banner')?.innerText || '';
      const diffHasOriginal = [...document.querySelectorAll('.diff-editor-host .view-lines, .diff-host .view-lines')].length >= 1;

      // Roll back the mission to the pre-task snapshot
      const rb = await api.ade.rollback(sess.id);
      await sleep(500);
      const sessAfterRb = await api.ade.get(sess.id);
      await c.ai.openSession(sess.id);
      await sleep(450);
      const helloRestored = String(await api.fs.readFile(adeDir + '/hello.txt'));
      const noteAfterRb = (await api.fs.stat(adeDir + '/ade-note.txt')).exists;
      const rolledUi = document.querySelector('#ai-panel .ade-mission-card')?.innerText || '';

      // Cancellation: start a slow mission, cancel while the model is thinking
      c.ai.newTask();
      await sleep(200);
      const slow = await api.ade.start({ prompt: 'SLOW_TASK 测试取消', workspace: adeDir, mode: 'full-auto', context: {} });
      await sleep(450);
      const cancelRes = await api.ade.cancel(slow.session.id);
      await sleep(900);
      const slowSess = await api.ade.get(slow.session.id);
      const slowState = c.ai.getCurrentSession();

      await c.workspace.openFolder(demoWs);
      await sleep(900);

      return {
        testOk: !!test?.ok, providerCount: providerIds.length, providerIds,
        headerTitle, modeText, taskViewVisible, heroText: heroText.slice(0, 80),
        sendEnabled, permApproved,
        status: sess.status, error: sess.error || '', planSteps, planLen: (sess.plan || []).length,
        toolCards, finalText: finalText.slice(0, 120), changeRows, taskItems,
        helloAfter, noteExists, eventKinds: eventKinds.slice(0, 20),
        diffBanner: diffBanner.slice(0, 120), diffHasOriginal,
        rbOk: !!rb?.ok, rbRestored: rb?.restored, rolledBack: !!sessAfterRb?.rolledBack,
        helloRestored, noteAfterRb, rolledUi: rolledUi.slice(0, 80),
        cancelOk: !!cancelRes?.ok, slowStatus: slowSess?.status, slowFinal: slowSess?.final || ''
      };
    })()`);
  } catch (err) { ade = { err: err.message }; }
  record('LLM 服务：本地/在线供应商与连接测试', !!ade && !ade.err && ade.testOk && ade.providerCount >= 10 && ade.providerIds.includes('local') && ade.providerIds.includes('openai'), ade.err || `连接=${ade.testOk} · 供应商=${ade.providerCount}`);
  record('ADE 控制台与任务列表界面', !!ade && !ade.err && ade.headerTitle === 'Nova ADE' && ade.taskViewVisible && ade.sendEnabled && /交给 ADE 一个目标/.test(ade.heroText), ade.err || `标题=${ade.headerTitle} · 模式=${ade.modeText}`);
  record('ADE 自主任务：规划 → 读/改/写文件 → 运行命令 → 汇报', !!ade && !ade.err && ade.status === 'done' && ade.planSteps >= 4 && ade.toolCards >= 4 && ade.eventKinds.includes('thought') && ade.eventKinds.includes('tool-end') && ade.eventKinds.includes('command') && ade.eventKinds.includes('final') && ade.helloAfter.includes('hello ADE') && ade.noteExists && ade.changeRows.length === 2 && ade.taskItems >= 1 && ade.permApproved >= 2 && /完成/.test(ade.finalText), ade.err || `状态=${ade.status} · 计划=${ade.planSteps} · 工具卡=${ade.toolCards} · 权限确认=${ade.permApproved} · 请求数=${mockLlmRequests.length} · 变更=${(ade.changeRows || []).join(',')} · 文件=${ade.helloAfter?.trim()} · 汇报=${ade.finalText?.replace(/\s+/g, ' ').slice(0, 50)}${ade.error ? ' · err=' + ade.error : ''}`);
  record('ADE 变更 Diff 视图与快照回滚', !!ade && !ade.err && /ADE 变更/.test(ade.diffBanner) && /hello\.txt/.test(ade.diffBanner) && ade.rbOk && ade.rolledBack && ade.helloRestored.trim() === 'hello' && ade.noteAfterRb === false && /已回滚/.test(ade.rolledUi), ade.err || `Diff=${ade.diffBanner?.slice(0, 40)} · 回滚文件=${ade.rbRestored} · 恢复=${JSON.stringify(ade.helloRestored?.trim())} · 新文件仍存在=${ade.noteAfterRb}`);
  record('ADE 任务取消', !!ade && !ade.err && ade.cancelOk && ade.slowStatus === 'cancelled', ade.err || `取消后状态=${ade.slowStatus}`);

  // 5. Quick open through the command palette (real keyboard path)
  const quick = await evaluate(`(async () => {
    const c = window.__NOVA__.ctx;
    c.palette.openFiles();
    await new Promise(r => setTimeout(r, 900));
    const inp = document.querySelector('.palette-input');
    inp.value = 'store.js';
    inp.dispatchEvent(new Event('input', { bubbles: true }));
    await new Promise(r => setTimeout(r, 450));
    const items = [...document.querySelectorAll('.palette-item')];
    inp.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await new Promise(r => setTimeout(r, 1000));
    return { items: items.length, file: c.editor.getActiveFileEntry()?.path || '' };
  })()`);
  record('快速打开（命令面板 → 文件）', quick.file.replace(/\\/g, '/').endsWith('src/store.js'), quick.file.replace(wsPath, '…'));

  // 6. Workspace search API
  const search = await evaluate(`(async () => {
    const c = window.__NOVA__.ctx;
    const r = await window.nova.search.inWorkspace(c.state.workspace.path, 'TaskStore', { caseSensitive: false, wholeWord: false, isRegex: false });
    return { files: r.files ?? 0, matches: r.total ?? 0 };
  })()`);
  record('工作区搜索 TaskStore', search.files === 4 && search.matches === 15, `${search.files} 文件 / ${search.matches} 结果`);

  // 7. Run current file
  await evaluate(`(async () => {
    const c = window.__NOVA__.ctx;
    await c.editor.openFile(c.state.workspace.path + '/src/app.js');
    await new Promise(r => setTimeout(r, 700));
    c.panel.show('output');
    await c.runView.runActive();
    return true;
  })()`);
  const runOut = await poll(() => evaluate(`(() => {
    const c = window.__NOVA__.ctx;
    const txt = document.querySelector('.output-content')?.innerText || '';
    return (!c.runView.getRunState().running && txt.includes('NovaCode Demo · 任务面板')) ? txt.slice(-80) : null;
  })()`), 10000);
  record('运行当前文件并输出到面板', !!runOut, runOut ? '检测到任务面板输出' : '未检测到输出');

  // 8. Debugger: breakpoint → pause at line 99 → step ×2 → evaluate → resume → clean exit
  const debug = await evaluate(`(async () => {
    const c = window.__NOVA__.ctx;
    const sleep = (ms) => new Promise(r => setTimeout(r, ms));
    const f = c.state.workspace.path + '/src/app.js';
    const rv = c.runView;
    if (rv.isDebugActive()) { await rv.stopDebug(); await sleep(800); }
    if (!rv.getBreakpointsForFile(f).includes(99)) rv.toggleBreakpoint(f, 99);
    rv.clearConsole?.();
    await rv.startDebug(f);
    let paused = false;
    for (let i = 0; i < 30 && !paused; i++) { await sleep(250); paused = rv.getRunState().debugPaused; }
    const logsPaused = rv.getConsoleLogs().map(x => x.text);
    const pausedAt = logsPaused.find(t => t.includes('已暂停') && t.includes('app.js:99')) || '';
    await rv.debugControl('stepOver'); await sleep(800);
    await rv.debugControl('stepOver'); await sleep(800);
    const ev = await rv.evaluateConsole('budget');
    await rv.debugControl('resume');
    let ended = false;
    for (let i = 0; i < 30 && !ended; i++) { await sleep(250); ended = !rv.getRunState().debugActive; }
    const logs = rv.getConsoleLogs().map(x => x.text);
    return {
      paused: !!pausedAt,
      pausedAt,
      reason: pausedAt.includes('断点'),
      evalOk: ev && ev.ok && String(ev.value) === '120',
      evalValue: ev && ev.value,
      ended,
      exitOk: logs.some(t => t.includes('调试会话已结束') && t.includes('退出码 0'))
    };
  })()`);
  record('调试：命中断点并暂停', debug.paused && debug.reason, debug.pausedAt);
  record('调试：单步并求值 budget', debug.evalOk, `budget = ${debug.evalValue}`);
  record('调试：继续运行并干净退出', debug.ended && debug.exitOk, debug.exitOk ? '退出码 0' : '未收到退出事件');

  // 9. Integrated terminal backend (node-pty) — echoes a marker through a real PTY session.
  // On Windows use cmd.exe for this check: it echoes plainly without PSReadLine syntax colouring.
  const pty = await evaluate(`(async () => {
    const sleep = (ms) => new Promise(r => setTimeout(r, ms));
    const clean = (s) => String(s).replace(/\\x1b\\[[0-9;?]*[A-Za-z]/g, '').replace(/\\x1b\\][^\\x07]*(\\x07|\\x1b\\\\)/g, '').replace(/\\s+/g, ' ').trim();
    let data = '';
    const off = window.nova.pty.onData((p) => { if (p && typeof p.data === 'string') data += p.data; });
    const opts = { cwd: window.__NOVA__.ctx.state.workspace.path, cols: 100, rows: 24 };
    if (window.nova.platform === 'win32') { opts.shell = 'C:\\\\Windows\\\\System32\\\\cmd.exe'; }
    let created;
    try {
      created = await window.nova.pty.create(opts);
    } catch (err) {
      try { off && off(); } catch (_) { /* noop */ }
      return { ok: false, tail: '', err: err.message || String(err) };
    }
    await sleep(1500);
    const marker = 'NOVA_PTY_OK_42';
    await window.nova.pty.write(created.id, 'echo ' + marker + (window.nova.platform === 'win32' ? '\\r\\n' : '\\n'));
    for (let i = 0; i < 20 && !clean(data).includes(marker); i++) await sleep(300);
    try { await window.nova.pty.kill(created.id); } catch (_) { /* noop */ }
    try { off && off(); } catch (_) { /* noop */ }
    const text = clean(data);
    return { ok: text.includes(marker), tail: text.slice(-90), err: '' };
  })()`);
  record('集成终端（node-pty 真实 PTY 回显）', pty.ok, pty.ok ? (pty.tail || '') : (pty.err || pty.tail || '未收到回显'));


  /* ============================ Nova ADE 2.0 checks ============================ */
  const SYNC_DIR = path.join(TMP, 'sync-folder');
  fs.mkdirSync(SYNC_DIR, { recursive: true });

  // 11. JSON Config Center: UI window, custom keybindings/theme/snippets/locales/remote, backup & folder sync
  let cfg = null;
  try {
    cfg = await evaluate(`(async () => {
      const c = window.__NOVA__.ctx;
      const api = window.nova;
      const sleep = (ms) => new Promise(r => setTimeout(r, ms));
      const syncDir = ${JSON.stringify(SYNC_DIR)};
      c.configCenter.open('keybindings.json');
      await sleep(1200);
      const root = document.getElementById('config-center-root');
      const uiOpen = !!root && !root.classList.contains('hidden');
      const tabCount = root ? root.querySelectorAll('[data-cfg-tab]').length : 0;
      c.configCenter.close();
      await sleep(200);

      await api.config.write('keybindings.json', JSON.stringify({ bindings: [
        { key: 'ctrl+alt+n', command: 'file.new', when: '' },
        { key: 'ctrl+alt+k', command: 'app.configCenter', when: '' }
      ] }, null, 2));
      await api.config.write('themes.json', JSON.stringify({ version: 1, themes: [{
        id: 'probe-ocean', name: 'Probe Ocean', base: 'vs-dark',
        ui: { '--bg': '#0b1f2a' },
        colors: { 'editor.background': '#0b1f2a', 'editorCursor.foreground': '#33d6ff' },
        rules: [{ token: 'keyword', foreground: 'ff77aa' }]
      }] }, null, 2));
      await api.config.write('snippets.json', JSON.stringify({ version: 1, snippets: {
        javascript: [{ prefix: 'nlog', body: 'console.log($1);', description: 'Probe log' }]
      } }, null, 2));
      await api.config.write('locales.json', JSON.stringify({ version: 1,
        customLocales: [{ id: 'fr-FR', label: 'Francais', extends: 'en-US', strings: { 'menu.file': 'Fichier' } }],
        overrides: {}
      }, null, 2));
      await api.config.write('remote.json', JSON.stringify({ version: 1, profiles: [
        { id: 'probe-host', name: 'Probe Host', host: '127.0.0.1', port: 2222, username: 'demo' }
      ] }, null, 2));
      await sleep(1800);
      await c.reloadAllConfig();
      await sleep(500);

      const kb = c.commands.getKeybindings();
      const keyCustom = kb.user.some(b => b.key === 'ctrl+alt+k' && b.command === 'app.configCenter');
      const defaultKey = kb.effective.some(b => b.command === 'file.new' && b.user === true);
      await c.updateSettings({ theme: 'probe-ocean' });
      await sleep(250);
      const themeUi = document.documentElement.style.getPropertyValue('--bg').trim();
      await c.updateSettings({ theme: 'nova-dark' });
      const snip = c.snippets.get('javascript').some(s => s.prefix === 'nlog' && String(s.body).indexOf('console.log') >= 0);

      c.sidebar.show('remote');
      await sleep(600);
      const remoteCards = document.querySelectorAll('.remote-card').length;
      const remoteText = [...document.querySelectorAll('.remote-card')].map(e => e.innerText).join(' | ');
      const rlist = await api.remote.list();
      const remoteProfile = rlist.profiles.some(p => p.id === 'probe-host');
      c.sidebar.show('explorer');

      const push = await api.config.sync('push', syncDir);
      await sleep(400);
      await api.config.write('keybindings.json', JSON.stringify({ bindings: [] }, null, 2));
      await sleep(1500);
      await c.reloadAllConfig();
      await sleep(400);
      const clearedUser = c.commands.getKeybindings().user.length;
      const pull = await api.config.sync('pull', syncDir);
      await sleep(1500);
      await c.reloadAllConfig();
      await sleep(500);
      const restored = c.commands.getKeybindings().user.some(b => b.key === 'ctrl+alt+k' && b.command === 'app.configCenter');
      return { uiOpen, tabCount, keyCustom, defaultKey, themeUi, snip, remoteCards, remoteText, remoteProfile, clearedUser, pushDir: push && push.dir, pullFiles: pull && pull.files, restored };
    })()`);
  } catch (err) { cfg = { err: err.message }; }
  record('JSON 配置中心窗口（6 个配置文件）', cfg.uiOpen && cfg.tabCount === 6, cfg.err || `打开=${cfg.uiOpen} · 标签=${cfg.tabCount}`);
  record('自定义快捷键 / 主题 / 片段即时生效', cfg.keyCustom && cfg.defaultKey && cfg.themeUi === '#0b1f2a' && cfg.snip, cfg.err || `快捷键=${cfg.keyCustom} · 默认键=${cfg.defaultKey} · 主题变量=${cfg.themeUi} · 片段=${cfg.snip}`);
  record('远程主机配置与侧栏视图', cfg.remoteProfile && cfg.remoteCards >= 1 && String(cfg.remoteText || '').includes('Probe Host'), cfg.err || `档案=${cfg.remoteProfile} · 卡片=${cfg.remoteCards}`);
  record('配置备份同步到文件夹并恢复', cfg.pushDir && Array.isArray(cfg.pullFiles) && cfg.pullFiles.length === 6 && cfg.clearedUser === 0 && cfg.restored, cfg.err || `push→${cfg.pushDir ? 'NovaADE-config' : '失败'} · pull=${(cfg.pullFiles || []).length} 文件 · 恢复=${cfg.restored}`);

  // 12. Interface language: English / Japanese / custom locale file / back to Chinese
  let loc = null;
  try {
    loc = await evaluate(`(async () => {
      const c = window.__NOVA__.ctx;
      const sleep = (ms) => new Promise(r => setTimeout(r, ms));
      const label = () => (document.querySelector('.menu-trigger[data-menu="file"]')?.textContent || '').trim();
      const zh = label();
      await c.updateSettings({ uiLanguage: 'en-US' }); await sleep(300); const en = label();
      await c.updateSettings({ uiLanguage: 'ja-JP' }); await sleep(300); const ja = label();
      await c.updateSettings({ uiLanguage: 'fr-FR' }); await sleep(300); const fr = label();
      await c.updateSettings({ uiLanguage: 'zh-CN' }); await sleep(300); const back = label();
      return { zh, en, ja, fr, back };
    })()`);
  } catch (err) { loc = { err: err.message }; }
  record('界面语言切换（中文 / English / 日本語 / 自定义语言）', loc.zh === '文件' && loc.en === 'File' && loc.ja === 'ファイル' && loc.fr === 'Fichier' && loc.back === '文件', loc.err || `${loc.zh} → ${loc.en} → ${loc.ja} → ${loc.fr} → ${loc.back}`);

  // 13. VS Code extension (VSIX) install → language, grammar, snippets, theme, keybinding, command; toolchain scan
  let vsix = null;
  try {
    const VSIX_PATH = path.join(TMP, 'novacode-probe-lang-0.1.0.vsix');
    buildProbeVsix(VSIX_PATH);
    vsix = await evaluate(`(async () => {
      const c = window.__NOVA__.ctx;
      const api = window.nova;
      const sleep = (ms) => new Promise(r => setTimeout(r, ms));
      const vsixPath = ${JSON.stringify(VSIX_PATH)};
      const demoDir = c.state.workspace.path;
      const installed = await api.extensions.installVsix(vsixPath);
      await sleep(1400);
      await c.reloadAllConfig();
      await sleep(600);
      const ext = installed && installed.extension ? installed.extension : {};
      const kb = c.commands.getKeybindings();
      const extKb = kb.user.some(b => b.key === 'ctrl+alt+p' && b.command === 'probe.hello');
      const extCmd = c.commands.has('probe.hello');
      await api.fs.writeFile(demoDir + '/hello.probe', 'fn main() {\\n  let x = "hi";\\n}\\n');
      await c.editor.openFile(demoDir + '/hello.probe');
      await sleep(1100);
      const ed = c.editor.getActiveEditor();
      const langId = ed ? ed.getModel().getLanguageId() : '';
      const langSnippets = c.snippets.get('probelang').map(s => s.prefix);
      const snipOk = langSnippets.includes('pmain');
      await c.updateSettings({ theme: 'vsix-novacode-probe-lang-probe-night' });
      await sleep(250);
      const vsixThemeDom = document.documentElement.dataset.theme || '';
      await c.updateSettings({ theme: 'nova-dark' });
      const listed = (await api.extensions.list()).extensions || [];
      const inList = listed.some(e => e.id === 'novacode.probe-lang' && e.enabled !== false);
      await api.extensions.remove('novacode.probe-lang');
      try { await api.fs.delete(demoDir + '/hello.probe'); } catch (_) { /* noop */ }
      await sleep(800);
      await c.reloadAllConfig();
      await sleep(400);
      const afterRemove = ((await api.extensions.list()).extensions || []).length;
      const tools = await api.extensions.toolchains(false);
      const toolList = Array.isArray(tools) ? tools : [];
      const readyIds = toolList.filter(x => x && x.installed === true).map(x => x.id);
      return {
        id: ext.id || '', langs: (ext.languages || []).length, grammars: (ext.grammars || []).length,
        snippets: (ext.snippets || []).length, themes: (ext.themes || []).length,
        kb: (ext.keybindings || []).length, cmds: (ext.commands || []).length,
        extKb, extCmd, langId, snipOk, vsixThemeDom, inList, afterRemove,
        extSnips: (ext.snippets || []).map(sn => ({ lang: sn.language, n: (sn.snippets || []).length, prefixes: (sn.snippets || []).map(x => x.prefix) })),
        langSnippets,
        toolCount: toolList.length, readyCount: readyIds.length, readyIds: readyIds.slice(0, 8)
      };
    })()`);
  } catch (err) { vsix = { err: err.message }; }
  record('VSIX 安装与解析（语言/语法/片段/主题/快捷键/命令）', !vsix.err && vsix.id === 'novacode.probe-lang' && vsix.langs === 1 && vsix.grammars === 1 && vsix.snippets === 1 && vsix.themes === 1 && vsix.kb === 1 && vsix.cmds === 1, vsix.err || `id=${vsix.id} · 语言=${vsix.langs} 语法=${vsix.grammars} 片段=${vsix.snippets} 主题=${vsix.themes} 快捷键=${vsix.kb} 命令=${vsix.cmds}`);
  record('VSIX 运行时生效（新语言识别 / 片段 / 主题 / 快捷键 / 命令）', !vsix.err && vsix.extKb && vsix.extCmd && vsix.langId === 'probelang' && vsix.snipOk && vsix.vsixThemeDom === 'nova-light', vsix.err || `语言=${vsix.langId} · 片段=${vsix.snipOk}${vsix.langSnippets && vsix.langSnippets.length ? '（' + vsix.langSnippets.join(',') + '）' : ''} · 主题=${vsix.vsixThemeDom} · 快捷键=${vsix.extKb} · 命令=${vsix.extCmd}`);
  record('VSIX 移除与工具链扫描', !vsix.err && vsix.inList && vsix.afterRemove === 0 && vsix.toolCount >= 40 && vsix.readyCount >= 1, vsix.err || `工具链 ${vsix.toolCount} 项 / 就绪 ${vsix.readyCount} 项（${(vsix.readyIds || []).join(', ')}）`);

  // 14. Git backend: stage / commit / branch switch / merge conflict / abort / clean merge / delete branch / commit detail & diff
  let gitRes = null;
  try {
    const GIT_DIR = path.join(TMP, 'GitDemo');
    fs.mkdirSync(GIT_DIR, { recursive: true });
    const hasGit = spawnSync('git', ['--version'], { encoding: 'utf8' }).status === 0;
    if (hasGit) {
      spawnSync('git', ['-C', GIT_DIR, 'init', '-b', 'main'], { encoding: 'utf8' });
      spawnSync('git', ['-C', GIT_DIR, 'config', 'user.email', 'smoke@novacode.dev'], { encoding: 'utf8' });
      spawnSync('git', ['-C', GIT_DIR, 'config', 'user.name', 'NovaCode Smoke'], { encoding: 'utf8' });
      spawnSync('git', ['-C', GIT_DIR, 'config', 'commit.gpgsign', 'false'], { encoding: 'utf8' });
    }
    gitRes = await evaluate(`(async () => {
      const c = window.__NOVA__.ctx;
      const g = window.nova.git;
      const fs = window.nova.fs;
      const sleep = (ms) => new Promise(r => setTimeout(r, ms));
      const dir = ${JSON.stringify(GIT_DIR)};
      await g.init(dir);
      const isRepo = (await g.status(dir)).isRepo === true;
      await fs.writeFile(dir + '/a.txt', 'line one\\n');
      await fs.writeFile(dir + '/b.txt', 'base\\n');
      const s1 = await g.status(dir);
      await g.stage(dir, ['a.txt', 'b.txt']);
      const s2 = await g.status(dir);
      await g.commit(dir, 'chore: initial commit');

      await g.createBranch(dir, 'feature');
      await fs.writeFile(dir + '/a.txt', 'line one\\nfeature line\\n');
      await g.stage(dir, ['a.txt']);
      await g.commit(dir, 'feat: feature branch change');
      const logFeature = await g.log(dir, 10);
      const featureHash = logFeature[0] && logFeature[0].hash;
      await g.checkout(dir, 'main');
      const onMain = (await g.status(dir)).branch || '';

      await fs.writeFile(dir + '/a.txt', 'line one\\nmain line\\n');
      await fs.writeFile(dir + '/c.txt', 'main file\\n');
      await g.stage(dir, ['a.txt', 'c.txt']);
      await g.commit(dir, 'feat: main branch change');

      let mergeErr = '';
      try { await g.merge(dir, 'feature'); } catch (e) { mergeErr = String(e && e.message || e); }
      const sConflict = await g.status(dir);
      const conflictFile = (sConflict.files || []).find(f => f.path === 'a.txt') || {};
      const detail = await g.commitDetail(dir, featureHash);
      const fd = await g.commitDiff(dir, featureHash, 'a.txt', null);
      await g.abortMerge(dir);
      const sAbort = await g.status(dir);

      await g.createBranch(dir, 'clean-branch');
      await fs.writeFile(dir + '/d.txt', 'clean file\\n');
      await g.stage(dir, ['d.txt']);
      await g.commit(dir, 'feat: clean branch file');
      await g.checkout(dir, 'main');
      const mergeOut = await g.merge(dir, 'clean-branch');
      const sMerged = await g.status(dir);
      await g.deleteBranch(dir, 'clean-branch', false);
      const branches = await g.branches(dir);
      const deleted = !branches.some(b => b.name === 'clean-branch');
      const branchNames = branches.map(b => b.name);
      const cleanCommit = (await g.log(dir, 10)).find(x => x.subject === 'feat: clean branch file');
      const cleanDetail = cleanCommit ? await g.commitDetail(dir, cleanCommit.hash) : null;

      return {
        isRepo, untracked: (s1.files || []).length, staged: (s2.staged || []).length, onMain,
        conflictError: /冲突|CONFLICT/i.test(mergeErr), merging: sConflict.merging === true,
        conflictFile: conflictFile.conflict === true, conflicts: (sConflict.conflicts || []).length,
        detailSubject: detail.subject || '', detailFiles: (detail.files || []).map(f => f.path),
        oldText: fd.original || '', newText: fd.modified || '',
        abortedClean: sAbort.merging === false && sAbort.clean === true,
        mergedClean: sMerged.merging === false && sMerged.clean === true && (sMerged.files || []).length === 0,
        deleted, branchNames, cleanMergedFiles: cleanDetail ? (cleanDetail.files || []).map(f => f.path) : []
      };
    })()`);
  } catch (err) { gitRes = { err: err.message }; }
  record('Git 暂存、提交与分支切换', !gitRes.err && gitRes.isRepo && gitRes.untracked === 2 && gitRes.staged === 2 && gitRes.onMain === 'main', gitRes.err || `未跟踪=${gitRes.untracked} · 已暂存=${gitRes.staged} · 当前分支=${gitRes.onMain}`);
  record('Git 合并冲突检测与中止合并', !gitRes.err && gitRes.conflictError && gitRes.merging && gitRes.conflictFile && gitRes.conflicts >= 1 && gitRes.abortedClean, gitRes.err || `冲突=${gitRes.conflictFile} · 合并中=${gitRes.merging} · 中止后干净=${gitRes.abortedClean}`);
  record('Git 提交详情与提交文件对比', !gitRes.err && gitRes.detailSubject === 'feat: feature branch change' && (gitRes.detailFiles || []).includes('a.txt') && String(gitRes.oldText).includes('line one') && String(gitRes.newText).includes('feature line'), gitRes.err || `${gitRes.detailSubject} · 文件=${(gitRes.detailFiles || []).join(',')}`);
  record('Git 干净合并与删除分支', !gitRes.err && gitRes.mergedClean && gitRes.deleted && (gitRes.cleanMergedFiles || []).includes('d.txt'), gitRes.err || `合并=${gitRes.mergedClean} · 删除分支=${gitRes.deleted} · 合并提交文件=${(gitRes.cleanMergedFiles || []).join(',')}`);

  // 15. Git UI: SCM history → commit detail card → click file → commit diff tab
  let gitUi = null;
  try {
    gitUi = await evaluate(`(async () => {
      const c = window.__NOVA__.ctx;
      const sleep = (ms) => new Promise(r => setTimeout(r, ms));
      const gitDir = ${JSON.stringify(path.join(TMP, 'GitDemo'))};
      const demoDir = ${JSON.stringify(DEMO_DIR)};
      await c.workspace.openFolder(gitDir);
      await sleep(1300);
      c.sidebar.show('scm');
      await sleep(500);
      await c.scm.refresh();
      await sleep(400);
      const log = await window.nova.git.log(gitDir, 10);
      const target = log.find(x => x.subject === 'feat: feature branch change') || log[0];
      await c.scm.showCommit(target.hash);
      await sleep(900);
      const detailEl = document.querySelector('.commit-detail');
      const detailText = detailEl ? detailEl.innerText : '';
      const rows = detailEl ? detailEl.querySelectorAll('.commit-file-row') : [];
      const rowCount = rows.length;
      let clicked = false;
      for (const row of rows) {
        if ((row.dataset.commitFile || '') === 'a.txt') { row.click(); clicked = true; break; }
      }
      if (!clicked && rows[0]) { rows[0].click(); clicked = true; }
      await sleep(1100);
      const banner = document.querySelector('.diff-banner') ? document.querySelector('.diff-banner').innerText : '';
      const badge = document.querySelector('.bc-meta .diff-badge.commit') ? document.querySelector('.bc-meta .diff-badge.commit').innerText : '';
      await c.workspace.openFolder(demoDir);
      await sleep(900);
      c.sidebar.show('explorer');
      return { subject: target.subject, detailShown: !!detailEl, detailHasSubject: detailText.includes(target.subject), rowCount, clicked, banner: banner.slice(0, 90), badge };
    })()`);
  } catch (err) { gitUi = { err: err.message }; }
  record('Git 界面：提交详情卡片与文件对比标签', !gitUi.err && gitUi.detailShown && gitUi.detailHasSubject && gitUi.rowCount >= 1 && gitUi.clicked && /提交/.test(gitUi.banner) && /^[0-9a-f]{7}$/.test((gitUi.badge || '').trim()), gitUi.err || `详情=${gitUi.detailShown} · 主题匹配=${gitUi.detailHasSubject} · 文件行=${gitUi.rowCount} · 对比徽章=${gitUi.badge} · 横幅=${String(gitUi.banner || '').slice(0, 40)}`);

  // 10. No uncaught page errors during the session
  const errs = await evaluate(`(window.__NOVACODE_ERRORS__ || []).length || 0`);
  record('运行期无未捕获脚本错误', errs === 0, `${errs} 个`);
}

async function cleanup() {
  stopMockLLM();
  // Fire-and-forget window close: the page may disappear before the CDP reply arrives.
  try { if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ id: ++msgId, method: 'Runtime.evaluate', params: { expression: 'window.nova.window.close()' } })); } catch (_) { /* noop */ }
  await sleep(500);
  try { if (ws) ws.close(); } catch (_) { /* noop */ }
  if (child) {
    try {
      if (process.platform !== 'win32') { try { process.kill(-child.pid, 'SIGTERM'); } catch (_) { /* noop */ } }
      child.kill('SIGTERM');
    } catch (_) { /* noop */ }
    await sleep(400);
    try {
      if (process.platform !== 'win32') { try { process.kill(-child.pid, 'SIGKILL'); } catch (_) { /* noop */ } }
      child.kill('SIGKILL');
    } catch (_) { /* noop */ }
  }
  if (!process.env.NOVACODE_KEEP_TMP) {
    try { fs.rmSync(TMP, { recursive: true, force: true }); } catch (_) { /* noop */ }
  } else {
    console.log(`保留临时目录：${TMP}`);
  }
}

try {
  console.log('Nova ADE 冒烟测试');
  console.log(`  临时数据目录：${USER_DATA}`);
  await startMockLLM();
  console.log(`  模拟 LLM 服务：${MOCK_BASE}`);
  await run();
} catch (err) {
  record('冒烟测试执行', false, err.message);
  console.error(err.stack || err);
  try {
    const log = fs.readFileSync(LOG_FILE, 'utf8');
    console.error('--- Electron 日志末尾 ---\n' + log.split('\n').slice(-25).join('\n'));
  } catch (_) { /* noop */ }
} finally {
  await cleanup();
}

const failed = results.filter((r) => !r.ok);
console.log(`\n结果：${results.length - failed.length}/${results.length} 项通过`);
process.exit(failed.length ? 1 : 0);