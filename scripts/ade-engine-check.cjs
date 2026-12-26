'use strict';
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { AgentManager } = require('../electron/services/agent');

const P = 19555;
const requests = [];
const script = [
  { plan: ['a', 'b'], thought: 'read', progress: 0, tool: 'read_file', arguments: { path: 'hello.txt' } },
  { thought: 'replace', progress: 1, tool: 'replace_in_file', arguments: { path: 'hello.txt', search: 'hello', replace: 'hello ADE' } },
  { thought: 'write', progress: 2, tool: 'write_file', arguments: { path: 'ade-note.txt', content: 'created\n' } },
  { thought: 'cmd', progress: 3, tool: 'run_command', arguments: { command: 'node -v' } },
  { thought: 'done', progress: 4, final: ['## DONE', '', '```text', 'hello ADE', '```', 'All good.'].join(String.fromCharCode(10)) }
];
const server = http.createServer((req, res) => {
  const chunks = [];
  req.on('data', (c) => chunks.push(c));
  req.on('end', () => {
    const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    const msgs = body.messages || [];
    const assistantCount = msgs.filter((m) => m.role === 'assistant').length;
    const lastUser = msgs.slice().reverse().find((m) => m.role === 'user')?.content || '';
    requests.push({ assistantCount, msgCount: msgs.length, roles: msgs.map((m) => m.role).join(','), lastUser: lastUser.slice(0, 80) });
    const step = script[assistantCount] || { thought: 'fallback', final: 'FALLBACK ' + assistantCount };
    const content = JSON.stringify(step);
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ choices: [{ message: { role: 'assistant', content } }], model: 'mock' }));
  });
});

(async () => {
  await new Promise((r) => server.listen(P, '127.0.0.1', r));
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ade-unit-'));
  const ws = path.join(tmp, 'ws'); fs.mkdirSync(ws); fs.writeFileSync(path.join(ws, 'hello.txt'), 'hello\n');
  const settings = { aiProvider: 'openai', aiBaseUrl: `http://127.0.0.1:${P}/v1`, aiApiKey: 'x', aiModel: 'mock', aiTemperature: 0.2, aiMaxTokens: 800, adeMaxSteps: 10 };
  let finishResolve;
  const done = new Promise((r) => { finishResolve = r; });
  let manager;
  const fakeLlm = {
    async chat(_s, payload) {
      const r = await fetch(`http://127.0.0.1:${P}/v1/chat/completions`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ messages: payload.messages }) });
      const j = await r.json();
      return { ok: true, content: j.choices[0].message.content, model: 'mock' };
    }
  };
  manager = new AgentManager({
    userDataDir: tmp, getSettings: () => settings, getLlm: () => fakeLlm,
    emit: (ev) => {
      if (ev.type === 'ade:state' && ['done', 'failed', 'cancelled'].includes(ev.state.status)) finishResolve(ev);
    },
    requestPermission: async () => ({ approved: true }), onFileChanged: () => {}
  });
  const started = manager.startTask({ prompt: 'do task', workspace: ws, mode: 'full-auto', context: {} });
  await done;
  await new Promise((r) => setTimeout(r, 300));
  const s = manager.getSession(started.session.id);
  console.log('STATUS', s.status, 'ERROR', s.error, 'FINAL', JSON.stringify(s.final));
  console.log('REQUESTS', JSON.stringify(requests, null, 2));
  console.log('EVENTS', s.events.map((e) => `${e.kind}:${e.tool || ''}:${e.ok ?? ''}:${(e.text || e.output || '').slice(0, 40).replace(/\n/g, ' ')}`).join('\n'));
  console.log('CHANGES', JSON.stringify(s.changes));
  console.log('hello:', JSON.stringify(fs.readFileSync(path.join(ws, 'hello.txt'), 'utf8')));
  console.log('note exists:', fs.existsSync(path.join(ws, 'ade-note.txt')));
  const rb = manager.rollbackTask(s.id);
  console.log('ROLLBACK', JSON.stringify(rb), 'hello after:', JSON.stringify(fs.readFileSync(path.join(ws, 'hello.txt'), 'utf8')), 'note after:', fs.existsSync(path.join(ws, 'ade-note.txt')));
  server.close();
  fs.rmSync(tmp, { recursive: true, force: true });
})();