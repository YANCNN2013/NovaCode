'use strict';

/**
 * NovaCode LLM service.
 *
 * - Local lightweight models via Ollama, llama.cpp server, LM Studio or any
 *   OpenAI-compatible local endpoint (auto-detected, optionally managed as a
 *   child process so inference never blocks the Electron main thread).
 * - Online APIs: OpenAI-compatible providers, Anthropic Claude and Google Gemini.
 */

const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const os = require('os');
const { spawn, execFile } = require('child_process');

const PROVIDERS = {
  local: {
    id: 'local', label: '本地轻量模型', kind: 'openai', local: true, requiresKey: false,
    baseUrl: 'http://127.0.0.1:11434/v1', defaultModel: 'qwen2.5-coder:0.5b',
    models: ['qwen2.5-coder:0.5b', 'qwen2.5-coder:1.5b', 'qwen2.5:0.5b']
  },
  openai: {
    id: 'openai', label: 'OpenAI', kind: 'openai', requiresKey: true,
    baseUrl: 'https://api.openai.com/v1', defaultModel: 'gpt-4o-mini',
    models: ['gpt-4o-mini', 'gpt-4.1-mini', 'gpt-4o', 'o4-mini']
  },
  anthropic: {
    id: 'anthropic', label: 'Anthropic Claude', kind: 'anthropic', requiresKey: true,
    baseUrl: 'https://api.anthropic.com', defaultModel: 'claude-sonnet-4-5',
    models: ['claude-sonnet-4-5', 'claude-opus-4-1', 'claude-haiku-4-5']
  },
  gemini: {
    id: 'gemini', label: 'Google Gemini', kind: 'gemini', requiresKey: true,
    baseUrl: 'https://generativelanguage.googleapis.com', defaultModel: 'gemini-2.5-flash',
    models: ['gemini-2.5-flash', 'gemini-2.5-pro']
  },
  deepseek: {
    id: 'deepseek', label: 'DeepSeek', kind: 'openai', requiresKey: true,
    baseUrl: 'https://api.deepseek.com/v1', defaultModel: 'deepseek-chat',
    models: ['deepseek-chat', 'deepseek-reasoner']
  },
  qwen: {
    id: 'qwen', label: '通义千问（DashScope）', kind: 'openai', requiresKey: true,
    baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1', defaultModel: 'qwen-plus',
    models: ['qwen-plus', 'qwen-turbo', 'qwen2.5-coder-plus']
  },
  moonshot: {
    id: 'moonshot', label: 'Moonshot Kimi', kind: 'openai', requiresKey: true,
    baseUrl: 'https://api.moonshot.cn/v1', defaultModel: 'moonshot-v1-8k',
    models: ['moonshot-v1-8k', 'moonshot-v1-32k']
  },
  zhipu: {
    id: 'zhipu', label: '智谱 GLM', kind: 'openai', requiresKey: true,
    baseUrl: 'https://open.bigmodel.cn/api/paas/v4', defaultModel: 'glm-4-flash',
    models: ['glm-4-flash', 'glm-4-plus']
  },
  siliconflow: {
    id: 'siliconflow', label: 'SiliconFlow 硅基流动', kind: 'openai', requiresKey: true,
    baseUrl: 'https://api.siliconflow.cn/v1', defaultModel: 'Qwen/Qwen2.5-Coder-7B-Instruct',
    models: ['Qwen/Qwen2.5-Coder-7B-Instruct', 'deepseek-ai/DeepSeek-V3']
  },
  openrouter: {
    id: 'openrouter', label: 'OpenRouter', kind: 'openai', requiresKey: true,
    baseUrl: 'https://openrouter.ai/api/v1', defaultModel: 'openai/gpt-4o-mini',
    models: ['openai/gpt-4o-mini', 'anthropic/claude-sonnet-4', 'google/gemini-2.5-flash']
  },
  groq: {
    id: 'groq', label: 'Groq', kind: 'openai', requiresKey: true,
    baseUrl: 'https://api.groq.com/openai/v1', defaultModel: 'llama-3.3-70b-versatile',
    models: ['llama-3.3-70b-versatile', 'qwen-qwq-32b']
  },
  custom: {
    id: 'custom', label: '自定义（OpenAI 兼容）', kind: 'openai', requiresKey: true,
    baseUrl: '', defaultModel: '', models: []
  }
};

const LOCAL_MODELS = [
  {
    id: 'smollm2-135m', name: 'SmolLM2 135M Instruct（极速，超低配电脑首选）', size: '约 105 MB', minRam: '1 GB',
    file: 'SmolLM2-135M-Instruct-Q4_K_M.gguf',
    url: 'https://huggingface.co/bartowski/SmolLM2-135M-Instruct-GGUF/resolve/main/SmolLM2-135M-Instruct-Q4_K_M.gguf',
    mirror: 'https://hf-mirror.com/bartowski/SmolLM2-135M-Instruct-GGUF/resolve/main/SmolLM2-135M-Instruct-Q4_K_M.gguf'
  },
  {
    id: 'qwen2.5-coder-0.5b', name: 'Qwen2.5-Coder 0.5B Instruct（轻量推荐，代码能力好）', size: '约 490 MB', minRam: '2 GB',
    file: 'Qwen2.5-Coder-0.5B-Instruct-Q4_K_M.gguf',
    url: 'https://huggingface.co/bartowski/Qwen2.5-Coder-0.5B-Instruct-GGUF/resolve/main/Qwen2.5-Coder-0.5B-Instruct-Q4_K_M.gguf',
    mirror: 'https://hf-mirror.com/bartowski/Qwen2.5-Coder-0.5B-Instruct-GGUF/resolve/main/Qwen2.5-Coder-0.5B-Instruct-Q4_K_M.gguf'
  },
  {
    id: 'qwen2.5-coder-1.5b', name: 'Qwen2.5-Coder 1.5B Instruct（均衡，4GB 内存以上推荐）', size: '约 1.1 GB', minRam: '4 GB',
    file: 'Qwen2.5-Coder-1.5B-Instruct-Q4_K_M.gguf',
    url: 'https://huggingface.co/bartowski/Qwen2.5-Coder-1.5B-Instruct-GGUF/resolve/main/Qwen2.5-Coder-1.5B-Instruct-Q4_K_M.gguf',
    mirror: 'https://hf-mirror.com/bartowski/Qwen2.5-Coder-1.5B-Instruct-GGUF/resolve/main/Qwen2.5-Coder-1.5B-Instruct-Q4_K_M.gguf'
  }
];

const LOCAL_CANDIDATES = [
  { engine: 'ollama', label: 'Ollama', port: 11434, url: 'http://127.0.0.1:11434/v1', tags: 'http://127.0.0.1:11434/api/tags' },
  { engine: 'llamacpp', label: 'llama.cpp server', port: 8080, url: 'http://127.0.0.1:8080/v1' },
  { engine: 'lmstudio', label: 'LM Studio', port: 1234, url: 'http://127.0.0.1:1234/v1' }
];

function trimSlash(s) {
  return String(s || '').trim().replace(/\/+$/, '');
}

function normalizeOpenAIBase(raw) {
  let s = trimSlash(raw);
  if (!s) return s;
  s = s.replace(/\/chat\/completions$/i, '');
  try {
    const u = new URL(s);
    if (!u.pathname || u.pathname === '/') return `${u.origin}/v1`;
    return s;
  } catch (_) {
    return s;
  }
}

function openAIChatEndpoint(raw) {
  const base = normalizeOpenAIBase(raw);
  if (/\/chat\/completions$/i.test(trimSlash(raw))) return trimSlash(raw);
  return `${base}/chat/completions`;
}

function openAIModelsEndpoint(raw) {
  return `${normalizeOpenAIBase(raw)}/models`;
}

function anthropicEndpoint(raw, suffix = '/v1/messages') {
  let s = trimSlash(raw) || 'https://api.anthropic.com';
  if (/\/v1\/messages$/i.test(s)) s = s.replace(/\/v1\/messages$/i, '');
  if (/\/v1$/i.test(s)) s = s.replace(/\/v1$/i, '');
  return `${s}${suffix}`;
}

function localModelDir(userDataDir) {
  return path.join(userDataDir, 'models');
}

function binDir(userDataDir) {
  return path.join(userDataDir, 'bin');
}

async function fetchJson(url, options = {}, timeoutMs = 2500) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...options, signal: ctrl.signal });
    const text = await res.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch (_) { data = null; }
    if (!res.ok) {
      const msg = (data && (data.error?.message || data.message || data.error)) || text.slice(0, 200) || `HTTP ${res.status}`;
      throw new Error(String(msg));
    }
    return data;
  } finally {
    clearTimeout(timer);
  }
}

async function execText(cmd, args, timeoutMs = 2500) {
  return new Promise((resolve) => {
    execFile(cmd, args, { timeout: timeoutMs, windowsHide: true }, (err, stdout, stderr) => {
      if (err) resolve({ ok: false, error: err.message, stdout: String(stdout || ''), stderr: String(stderr || '') });
      else resolve({ ok: true, stdout: String(stdout || ''), stderr: String(stderr || '') });
    });
  });
}

async function whichBinary(name) {
  const finder = process.platform === 'win32' ? 'where' : 'which';
  const r = await execText(finder, [name], 2500);
  if (!r.ok) return '';
  const first = r.stdout.split(/\r?\n/).map((s) => s.trim()).find(Boolean);
  return first || '';
}

function cleanMessages(messages) {
  const list = Array.isArray(messages) ? messages : [];
  const out = [];
  for (const m of list) {
    if (!m || !['system', 'user', 'assistant'].includes(m.role)) continue;
    const content = typeof m.content === 'string' ? m.content : String(m.content ?? '');
    if (!content.trim() && m.role !== 'assistant') continue;
    out.push({ role: m.role, content });
  }
  return out;
}

function friendlyNetworkError(err) {
  const msg = String(err?.message || err || '');
  if (/abort|timeout|timed out/i.test(msg)) return '请求超时，请检查网络或模型服务是否已启动';
  if (/fetch failed|ECONNREFUSED|ENOTFOUND|EAI_AGAIN|socket/i.test(msg)) return `无法连接模型服务：${msg}`;
  return msg || '模型请求失败';
}

function parseSSE(res, onData) {
  return (async () => {
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buf = '';
    const flush = (block) => {
      for (const line of block.split(/\r?\n/)) {
        if (!line.startsWith('data:')) continue;
        const data = line.slice(5).trim();
        if (data) onData(data);
      }
    };
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true }).replace(/\r\n/g, '\n');
      let idx;
      while ((idx = buf.indexOf('\n\n')) >= 0) {
        const block = buf.slice(0, idx);
        buf = buf.slice(idx + 2);
        flush(block);
      }
    }
    if (buf.trim()) flush(buf);
  })();
}

async function chatOpenAI(cfg, messages, onDelta) {
  const wantStream = typeof onDelta === 'function';
  const body = {
    model: cfg.model,
    messages,
    temperature: Number.isFinite(cfg.temperature) ? cfg.temperature : 0.3,
    stream: wantStream
  };
  if (cfg.maxTokens > 0) body.max_tokens = cfg.maxTokens;
  const headers = { 'Content-Type': 'application/json' };
  if (cfg.apiKey) headers.Authorization = `Bearer ${cfg.apiKey}`;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 300000);
  try {
    const res = await fetch(openAIChatEndpoint(cfg.baseUrl), {
      method: 'POST', headers, body: JSON.stringify(body), signal: ctrl.signal
    });
    if (!res.ok) {
      let text = '';
      try { text = await res.text(); } catch (_) { /* noop */ }
      let msg = text.slice(0, 400);
      try { const j = JSON.parse(text); msg = j.error?.message || j.message || msg; } catch (_) { /* noop */ }
      throw new Error(msg || `HTTP ${res.status}`);
    }
    const ctype = res.headers.get('content-type') || '';
    if (!wantStream || !ctype.includes('text/event-stream')) {
      const text = await res.text();
      let data;
      try { data = JSON.parse(text); } catch (_) { throw new Error(`模型返回了无法解析的内容：${text.slice(0, 160)}`); }
      const content = data.choices?.[0]?.message?.content ?? data.choices?.[0]?.text ?? data.content ?? '';
      if (wantStream && content) onDelta(String(content), content);
      return { content: String(content), model: data.model || cfg.model, usage: data.usage || null };
    }
    let full = '';
    await parseSSE(res, (data) => {
      if (data === '[DONE]') return;
      let j;
      try { j = JSON.parse(data); } catch (_) { return; }
      if (j.error) throw new Error(j.error.message || String(j.error));
      const delta = j.choices?.[0]?.delta?.content ?? j.choices?.[0]?.message?.content ?? j.choices?.[0]?.text ?? '';
      if (delta) { full += delta; onDelta(delta, full); }
    });
    return { content: full, model: cfg.model, usage: null };
  } finally {
    clearTimeout(timer);
  }
}

async function chatAnthropic(cfg, messages, onDelta) {
  const wantStream = typeof onDelta === 'function';
  const system = messages.filter((m) => m.role === 'system').map((m) => m.content).join('\n\n');
  const chat = messages.filter((m) => m.role !== 'system').map((m) => ({ role: m.role === 'assistant' ? 'assistant' : 'user', content: m.content }));
  const body = {
    model: cfg.model,
    max_tokens: cfg.maxTokens > 0 ? cfg.maxTokens : 2048,
    temperature: Number.isFinite(cfg.temperature) ? cfg.temperature : 0.3,
    messages: chat,
    stream: wantStream
  };
  if (system) body.system = system;
  const headers = {
    'Content-Type': 'application/json',
    'x-api-key': cfg.apiKey || '',
    'anthropic-version': '2023-06-01'
  };
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 300000);
  try {
    const res = await fetch(anthropicEndpoint(cfg.baseUrl), { method: 'POST', headers, body: JSON.stringify(body), signal: ctrl.signal });
    if (!res.ok) {
      let text = '';
      try { text = await res.text(); } catch (_) { /* noop */ }
      let msg = text.slice(0, 400);
      try { const j = JSON.parse(text); msg = j.error?.message || j.message || msg; } catch (_) { /* noop */ }
      throw new Error(msg || `HTTP ${res.status}`);
    }
    if (!wantStream) {
      const data = await res.json();
      const content = (data.content || []).map((b) => b.text || '').join('');
      return { content, model: data.model || cfg.model, usage: data.usage || null };
    }
    let full = '';
    await parseSSE(res, (data) => {
      let j;
      try { j = JSON.parse(data); } catch (_) { return; }
      if (j.type === 'error') throw new Error(j.error?.message || 'Anthropic 流式请求出错');
      if (j.type === 'content_block_delta' && j.delta?.type === 'text_delta' && j.delta.text) {
        full += j.delta.text;
        onDelta(j.delta.text, full);
      }
    });
    return { content: full, model: cfg.model, usage: null };
  } finally {
    clearTimeout(timer);
  }
}

async function chatGemini(cfg, messages, onDelta) {
  const wantStream = typeof onDelta === 'function';
  const system = messages.filter((m) => m.role === 'system').map((m) => m.content).join('\n\n');
  const contents = messages.filter((m) => m.role !== 'system').map((m) => ({
    role: m.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: m.content }]
  }));
  const body = {
    contents,
    generationConfig: {
      temperature: Number.isFinite(cfg.temperature) ? cfg.temperature : 0.3,
      ...(cfg.maxTokens > 0 ? { maxOutputTokens: cfg.maxTokens } : {})
    }
  };
  if (system) body.systemInstruction = { parts: [{ text: system }] };
  const base = trimSlash(cfg.baseUrl) || 'https://generativelanguage.googleapis.com';
  const action = wantStream ? 'streamGenerateContent?alt=sse&key=' : 'generateContent?key=';
  const url = `${base}/v1beta/models/${encodeURIComponent(cfg.model)}:${action}${encodeURIComponent(cfg.apiKey || '')}`;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 300000);
  try {
    const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: ctrl.signal });
    if (!res.ok) {
      let text = '';
      try { text = await res.text(); } catch (_) { /* noop */ }
      let msg = text.slice(0, 400);
      try { const j = JSON.parse(text); msg = j.error?.message || msg; } catch (_) { /* noop */ }
      throw new Error(msg || `HTTP ${res.status}`);
    }
    const extract = (j) => {
      if (j.error) throw new Error(j.error.message || 'Gemini 请求出错');
      return (j.candidates?.[0]?.content?.parts || []).map((p) => p.text || '').join('');
    };
    if (!wantStream) {
      const data = await res.json();
      const content = extract(data);
      return { content, model: cfg.model, usage: data.usageMetadata || null };
    }
    let full = '';
    await parseSSE(res, (data) => {
      let j;
      try { j = JSON.parse(data); } catch (_) { return; }
      const text = extract(j);
      if (text) { full += text; onDelta(text, full); }
    });
    return { content: full, model: cfg.model, usage: null };
  } finally {
    clearTimeout(timer);
  }
}

class LLMService {
  constructor({ userDataDir, getSettings, emit }) {
    this.userDataDir = userDataDir;
    this.getSettings = typeof getSettings === 'function' ? getSettings : () => ({});
    this.emit = typeof emit === 'function' ? emit : () => {};
    this.managed = null; // { child, kind, url, model, port }
    this._downloads = new Map();
  }

  providers() {
    return Object.values(PROVIDERS).map((p) => ({ ...p, models: [...(p.models || [])] }));
  }

  catalog() {
    return LOCAL_MODELS.map((m) => ({ ...m }));
  }

  resolveConfig(settings = this.getSettings(), overrides = {}) {
    const s = { ...(settings || {}), ...(overrides || {}) };
    let provider = String(s.aiProvider || '').trim();
    const legacyOnline = Boolean(s.aiBaseUrl && s.aiApiKey && s.aiModel);
    if (!provider) provider = legacyOnline ? 'custom' : 'local';
    if (!PROVIDERS[provider]) provider = 'custom';
    const preset = PROVIDERS[provider];
    const temperature = Number(s.aiTemperature);
    const maxTokens = Number(s.aiMaxTokens);
    const base = {
      provider,
      providerLabel: preset.label,
      kind: preset.kind,
      temperature: Number.isFinite(temperature) ? temperature : 0.3,
      maxTokens: Number.isFinite(maxTokens) && maxTokens > 0 ? Math.round(maxTokens) : 2048,
      apiKey: String(s.aiApiKey || '').trim()
    };
    if (provider === 'local') {
      const engine = String(s.llmLocalEngine || 'auto');
      let baseUrl = trimSlash(s.llmLocalUrl);
      if (!baseUrl) {
        if (engine === 'lmstudio') baseUrl = 'http://127.0.0.1:1234/v1';
        else if (engine === 'llamacpp') baseUrl = 'http://127.0.0.1:8080/v1';
        else if (this.managed && this.managed.url) baseUrl = this.managed.url;
        else if (engine === 'custom') baseUrl = '';
        else baseUrl = 'http://127.0.0.1:11434/v1';
      }
      let model = String(s.llmLocalModel || '').trim();
      if (!model && this.managed && this.managed.model) model = this.managed.model;
      if (!model) model = preset.defaultModel;
      return {
        ...base,
        engine,
        baseUrl: normalizeOpenAIBase(baseUrl),
        model,
        providerLabel: engine === 'auto' ? '本地模型' : `本地 · ${engine}`
      };
    }
    const baseUrl = trimSlash(s.aiBaseUrl) || preset.baseUrl;
    const model = String(s.aiModel || '').trim() || preset.defaultModel;
    return { ...base, baseUrl, model, needsKey: Boolean(preset.requiresKey) };
  }

  async chat(settings, payload = {}, options = {}) {
    const cfg = this.resolveConfig(settings, payload.overrides || {});
    if (!cfg.baseUrl) return { ok: false, error: '尚未配置 API Base URL，请在设置中填写模型服务地址', needsSetup: true };
    if (!cfg.model) return { ok: false, error: '尚未选择模型，请在设置中填写模型名称', needsSetup: true };
    if (!cfg.local && cfg.needsKey && !cfg.apiKey) return { ok: false, error: `尚未填写 ${cfg.providerLabel} 的 API Key，请在设置中配置`, needsSetup: true };
    if (cfg.local && cfg.engine === 'auto' && !String(settings?.llmLocalUrl || '').trim()) {
      // Prefer a running local endpoint if the default Ollama port is not the one actually serving.
      try {
        const st = await this.detectLocal({ ...settings, ...(payload.overrides || {}) });
        const running = st.endpoints.find((e) => e.models && e.models.length);
        if (running) {
          cfg.baseUrl = normalizeOpenAIBase(running.url);
          if (!String(settings?.llmLocalModel || '').trim()) cfg.model = running.models[0];
          cfg.providerLabel = `本地 · ${running.engine}`;
        }
      } catch (_) { /* fall back to default config */ }
    }
    const messages = cleanMessages(payload.messages);
    if (!messages.length) return { ok: false, error: '没有可发送的消息' };
    const onDelta = typeof options.onDelta === 'function' ? options.onDelta : null;
    try {
      let result;
      if (cfg.kind === 'anthropic') result = await chatAnthropic(cfg, messages, onDelta);
      else if (cfg.kind === 'gemini') result = await chatGemini(cfg, messages, onDelta);
      else result = await chatOpenAI(cfg, messages, onDelta);
      return {
        ok: true,
        content: result.content || '',
        model: result.model || cfg.model,
        provider: cfg.provider,
        providerLabel: cfg.providerLabel,
        usage: result.usage || null
      };
    } catch (err) {
      return { ok: false, error: friendlyNetworkError(err), provider: cfg.provider, providerLabel: cfg.providerLabel, model: cfg.model };
    }
  }

  async listModels(settings, overrides = {}) {
    const cfg = this.resolveConfig(settings, overrides);
    if (cfg.provider === 'local') return this.listLocalModels(cfg, settings, overrides);
    try {
      let models = [];
      if (cfg.kind === 'anthropic') {
        if (!cfg.apiKey) return { ok: false, error: '请先填写 API Key', models: [] };
        const data = await fetchJson(anthropicEndpoint(cfg.baseUrl, '/v1/models'), {
          headers: { 'x-api-key': cfg.apiKey, 'anthropic-version': '2023-06-01' }
        }, 12000);
        models = (data.data || []).map((m) => m.id).filter(Boolean);
      } else if (cfg.kind === 'gemini') {
        if (!cfg.apiKey) return { ok: false, error: '请先填写 API Key', models: [] };
        const data = await fetchJson(`${trimSlash(cfg.baseUrl) || 'https://generativelanguage.googleapis.com'}/v1beta/models?key=${encodeURIComponent(cfg.apiKey)}`, {}, 12000);
        models = (data.models || []).map((m) => String(m.name || '').replace(/^models\//, '')).filter(Boolean);
      } else {
        const headers = {};
        if (cfg.apiKey) headers.Authorization = `Bearer ${cfg.apiKey}`;
        const data = await fetchJson(openAIModelsEndpoint(cfg.baseUrl), { headers }, 12000);
        models = (data.data || data.models || []).map((m) => (typeof m === 'string' ? m : m.id || m.name)).filter(Boolean);
      }
      models = [...new Set(models)].sort((a, b) => a.localeCompare(b));
      return { ok: true, models, provider: cfg.provider, baseUrl: cfg.baseUrl };
    } catch (err) {
      return { ok: false, error: friendlyNetworkError(err), models: [] };
    }
  }

  async listLocalModels(cfg, settings, overrides = {}) {
    try {
      const headers = {};
      if (cfg.apiKey) headers.Authorization = `Bearer ${cfg.apiKey}`;
      let models = [];
      try {
        const data = await fetchJson(openAIModelsEndpoint(cfg.baseUrl), { headers }, 5000);
        models = (data.data || data.models || []).map((m) => (typeof m === 'string' ? m : m.id || m.name)).filter(Boolean);
      } catch (firstErr) {
        // Ollama native tags endpoint (when /v1 is not available).
        const u = new URL(cfg.baseUrl);
        const tagsUrl = `${u.origin}/api/tags`;
        try {
          const data = await fetchJson(tagsUrl, {}, 5000);
          models = (data.models || []).map((m) => m.name || m.model).filter(Boolean);
        } catch (_) {
          return { ok: false, error: `无法连接本地模型服务（${cfg.baseUrl}）：${friendlyNetworkError(firstErr)}。请先启动 Ollama / llama.cpp server，或在设置中点击“启动本地模型”。`, models: [] };
        }
      }
      models = [...new Set(models)].sort((a, b) => a.localeCompare(b));
      return { ok: true, models, provider: cfg.provider, baseUrl: cfg.baseUrl };
    } catch (err) {
      return { ok: false, error: friendlyNetworkError(err), models: [] };
    }
  }

  async testConnection(settings, overrides = {}) {
    const cfg = this.resolveConfig(settings, overrides);
    if (!cfg.local && cfg.needsKey && !cfg.apiKey) return { ok: false, error: '请先填写 API Key' };
    const listed = await this.listModels(settings, overrides);
    if (listed.ok) {
      const found = listed.models.includes(cfg.model);
      return {
        ok: true,
        models: listed.models,
        provider: cfg.provider,
        model: cfg.model,
        message: `连接成功，共发现 ${listed.models.length} 个模型${found ? '（当前模型可用）' : ''}`
      };
    }
    // Some custom endpoints do not implement /models: probe with a tiny chat request.
    if (cfg.kind === 'openai' && !cfg.local) {
      const probe = await this.chat(settings, { messages: [{ role: 'user', content: 'ping' }], overrides: { ...overrides, aiMaxTokens: 8 } });
      if (probe.ok) return { ok: true, models: [], provider: cfg.provider, model: cfg.model, message: '连接成功（服务未提供模型列表接口，已通过对话探测）' };
      return { ok: false, error: probe.error || listed.error || '连接失败' };
    }
    return { ok: false, error: listed.error || '连接失败' };
  }

  async detectLocal(settings = this.getSettings()) {
    const s = { ...(settings || {}) };
    const userData = this.userDataDir;
    const [ollamaBin, llamaBin] = await Promise.all([
      whichBinary('ollama'),
      whichBinary(process.platform === 'win32' ? 'llama-server.exe' : 'llama-server')
    ]);
    let managedBinary = '';
    try {
      const bits = process.arch === 'x64' ? 'x64' : (process.arch === 'arm64' ? 'arm64' : process.arch);
      const guessed = path.join(binDir(userData), process.platform === 'win32' ? 'llama-server.exe' : 'llama-server');
      if (fs.existsSync(guessed)) managedBinary = guessed;
    } catch (_) { /* noop */ }
    const llamaServerPath = String(s.llmLocalServerPath || '').trim();
    const candidates = [];
    const seen = new Set();
    const add = (engine, url, label) => {
      const key = normalizeOpenAIBase(url);
      if (!key || seen.has(key)) return;
      seen.add(key);
      candidates.push({ engine, label, url: key });
    };
    if (String(s.llmLocalUrl || '').trim()) add('custom', s.llmLocalUrl, '已配置地址');
    for (const c of LOCAL_CANDIDATES) add(c.engine, c.url, c.label);
    add('llamacpp', `http://127.0.0.1:${Number(s.llmLocalPort) || 11435}/v1`, 'llama.cpp 托管');
    const checks = await Promise.all(candidates.map(async (c) => {
      const headers = {};
      const apiKey = String(s.aiApiKey || '').trim();
      if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
      try {
        const origin = new URL(c.url).origin;
        let models = [];
        try {
          const data = await fetchJson(`${c.url}/models`, { headers }, 1800);
          models = (data.data || data.models || []).map((m) => (typeof m === 'string' ? m : m.id || m.name)).filter(Boolean);
        } catch (e) {
          if (c.engine !== 'ollama') throw e;
          const tags = await fetchJson(`${origin}/api/tags`, {}, 1800);
          models = (tags.models || []).map((m) => m.name || m.model).filter(Boolean);
        }
        return { ...c, online: true, models };
      } catch (_) {
        return { ...c, online: false, models: [] };
      }
    }));
    const endpoints = checks.filter((c) => c.online);
    let downloadedModels = [];
    try {
      const dir = localModelDir(userData);
      const entries = await fsp.readdir(dir).catch(() => []);
      for (const name of entries) {
        if (!/\.gguf$/i.test(name)) continue;
        const full = path.join(dir, name);
        const st = await fsp.stat(full).catch(() => null);
        if (st && st.isFile()) downloadedModels.push({ file: name, path: full, size: st.size });
      }
    } catch (_) { /* noop */ }
    return {
      endpoints,
      binaries: {
        ollama: ollamaBin || '',
        llamaServer: llamaServerPath || llamaBin || managedBinary || ''
      },
      downloadedModels,
      managed: this.managed ? { running: true, kind: this.managed.kind, url: this.managed.url, model: this.managed.model } : { running: false },
      modelsDir: localModelDir(userData),
      config: {
        engine: s.llmLocalEngine || 'auto',
        url: s.llmLocalUrl || '',
        model: s.llmLocalModel || '',
        autoStart: s.llmLocalAutoStart !== false
      }
    };
  }

  async status(settings = this.getSettings()) {
    const st = await this.detectLocal(settings);
    return { ...st, catalog: this.catalog(), providers: this.providers() };
  }

  _emit(event) {
    try { this.emit(event); } catch (_) { /* noop */ }
  }

  _findLlamaServer(settings, detected) {
    const configured = String(settings?.llmLocalServerPath || '').trim();
    if (configured && fs.existsSync(configured)) return configured;
    if (detected?.binaries?.llamaServer) return detected.binaries.llamaServer;
    const guessed = path.join(binDir(this.userDataDir), process.platform === 'win32' ? 'llama-server.exe' : 'llama-server');
    return fs.existsSync(guessed) ? guessed : '';
  }

  _findModelFile(settings, detected) {
    const configured = String(settings?.llmLocalModelPath || '').trim();
    if (configured && fs.existsSync(configured)) return configured;
    const wanted = String(settings?.llmLocalModel || '').trim();
    const dir = localModelDir(this.userDataDir);
    const downloaded = detected?.downloadedModels || [];
    if (wanted) {
      const cat = LOCAL_MODELS.find((m) => m.id === wanted || m.file === wanted || m.id === path.basename(wanted, '.gguf'));
      const hit = downloaded.find((m) => m.file === wanted || (cat && m.file === cat.file) || m.file.toLowerCase().includes(wanted.toLowerCase()));
      if (hit) return hit.path;
      const direct = path.join(dir, wanted);
      if (fs.existsSync(direct)) return direct;
      const byShort = downloaded.find((m) => m.file.toLowerCase().includes(wanted.toLowerCase()));
      if (byShort) return byShort.path;
    }
    return downloaded[0]?.path || '';
  }

  async _waitForUrl(url, timeoutMs, childRef) {
    const started = Date.now();
    while (Date.now() - started < timeoutMs) {
      if (childRef && childRef.exitCode !== null && childRef.exitCode !== undefined) throw new Error(`本地模型进程已退出（code ${childRef.exitCode}）`);
      try {
        const ctrl = new AbortController();
        const t = setTimeout(() => ctrl.abort(), 1500);
        const res = await fetch(url, { signal: ctrl.signal });
        clearTimeout(t);
        if (res.ok) return true;
      } catch (_) { /* retry */ }
      await new Promise((r) => setTimeout(r, 700));
    }
    return false;
  }

  async _spawnManaged(kind, cmd, args, url, model, settings, healthUrl) {
    const env = { ...process.env };
    const child = spawn(cmd, args, { env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    this.managed = { child, kind, url, model, port: Number(settings?.llmLocalPort) || 11435 };
    const logFile = path.join(this.userDataDir, 'logs', 'local-llm.log');
    try { fs.mkdirSync(path.dirname(logFile), { recursive: true }); } catch (_) { /* noop */ }
    let logStream = null;
    try { logStream = fs.createWriteStream(logFile, { flags: 'a' }); } catch (_) { /* noop */ }
    const onData = (buf) => {
      const text = buf.toString();
      try { logStream?.write(text); } catch (_) { /* noop */ }
      this._emit({ type: 'log', kind, text: text.slice(-4000) });
    };
    child.stdout?.on('data', onData);
    child.stderr?.on('data', onData);
    child.on('exit', (code, signal) => {
      try { logStream?.end(); } catch (_) { /* noop */ }
      if (this.managed && this.managed.child === child) {
        this.managed = null;
        this._emit({ type: 'stopped', kind, code, signal });
      }
    });
    this._emit({ type: 'starting', kind, message: `正在启动 ${kind} 本地模型服务…` });
    const ok = await this._waitForUrl(healthUrl || `${url}/models`, kind === 'llamacpp' ? 120000 : 90000, child);
    if (!ok) {
      this.stopLocal();
      throw new Error(`${kind} 启动超时，请查看日志：${logFile}`);
    }
    this._emit({ type: 'started', kind, url, model });
    return { ok: true, kind, url, model, managed: true };
  }

  async startLocal(settings = this.getSettings(), overrides = {}) {
    const s = { ...(settings || {}), ...(overrides || {}) };
    if (this.managed) return { ok: true, kind: this.managed.kind, url: this.managed.url, model: this.managed.model, managed: true, message: '本地模型服务已在运行' };
    const detected = await this.detectLocal(s);
    const engine = String(s.llmLocalEngine || 'auto');
    // Already-running local server: reuse it.
    if (engine === 'auto' || engine === 'custom' || !engine) {
      const preferredUrl = normalizeOpenAIBase(s.llmLocalUrl || '');
      const running = (preferredUrl && detected.endpoints.find((e) => e.url === preferredUrl))
        || detected.endpoints.find((e) => e.engine === 'ollama')
        || detected.endpoints.find((e) => e.models?.length)
        || detected.endpoints[0];
      if (running) {
        const model = String(s.llmLocalModel || '').trim() || running.models[0] || PROVIDERS.local.defaultModel;
        return { ok: true, kind: running.engine, url: running.url, model, managed: false, message: `检测到运行中的 ${running.label}（${running.url}）` };
      }
    } else if (engine === 'ollama') {
      const running = detected.endpoints.find((e) => e.engine === 'ollama');
      if (running) {
        const model = String(s.llmLocalModel || '').trim() || running.models[0] || PROVIDERS.local.defaultModel;
        return { ok: true, kind: 'ollama', url: running.url, model, managed: false, message: 'Ollama 已在运行' };
      }
    }
    if (engine === 'lmstudio') {
      const running = detected.endpoints.find((e) => e.engine === 'lmstudio');
      if (running) {
        const model = String(s.llmLocalModel || '').trim() || running.models[0] || '';
        return { ok: true, kind: 'lmstudio', url: running.url, model, managed: false, message: 'LM Studio 本地服务已在运行' };
      }
      return { ok: false, error: '未检测到 LM Studio 本地服务。请先在 LM Studio 中启动 Local Server（默认端口 1234），或改用内置 llama.cpp / Ollama。' };
    }
    // Ollama installed: start `ollama serve` when needed.
    if ((engine === 'ollama' || engine === 'auto') && detected.binaries.ollama) {
      const model = String(s.llmLocalModel || '').trim() || 'qwen2.5-coder:0.5b';
      const res = await this._spawnManaged('ollama', detected.binaries.ollama, ['serve'], 'http://127.0.0.1:11434/v1', model, s, 'http://127.0.0.1:11434/api/tags');
      return { ...res, message: '已启动 Ollama 本地服务' };
    }
    // llama.cpp managed server.
    if (engine === 'auto' || engine === 'llamacpp') {
      const server = this._findLlamaServer(s, detected);
      const modelFile = this._findModelFile(s, detected);
      if (!server) {
        return {
          ok: false,
          error: '未检测到 llama-server 或 Ollama。请安装 Ollama（推荐，安装后点击“启动本地模型”），或下载 llama.cpp 并设置 llama-server 路径；也可以直接下载 GGUF 模型后配置模型路径。'
        };
      }
      if (!modelFile) {
        return { ok: false, error: '尚未找到本地 GGUF 模型文件。请先点击“下载轻量模型”，或在设置中填写已下载的 GGUF 模型路径。' };
      }
      const port = Number(s.llmLocalPort) || 11435;
      const args = ['-m', modelFile, '--host', '127.0.0.1', '--port', String(port), '-c', String(Number(s.llmLocalContext) || 4096)];
      const gpuLayers = Number.isFinite(Number(s.llmLocalGpuLayers)) ? Number(s.llmLocalGpuLayers) : 0;
      args.push('-ngl', String(Math.max(0, gpuLayers)));
      const threads = Math.max(1, Math.min(8, (os.cpus()?.length || 4) - 1));
      args.push('-t', String(threads));
      const url = `http://127.0.0.1:${port}/v1`;
      const res = await this._spawnManaged('llamacpp', server, args, url, path.basename(modelFile), s, `http://127.0.0.1:${port}/health`);
      return { ...res, message: `本地模型已启动：${path.basename(modelFile)}（CPU 线程 ${threads}，如显存充足可在设置中提高 GPU 层数）` };
    }
    return { ok: false, error: '未找到可用的本地模型运行时。请安装 Ollama 或 llama.cpp server 后重试。' };
  }

  stopLocal() {
    const m = this.managed;
    this.managed = null;
    if (!m || !m.child) return { ok: true, stopped: false };
    try {
      if (process.platform === 'win32' && m.child.pid) {
        try { execFile('taskkill', ['/pid', String(m.child.pid), '/T', '/F'], { windowsHide: true }, () => {}); } catch (_) { /* noop */ }
      } else {
        m.child.kill('SIGTERM');
        setTimeout(() => { try { m.child.kill('SIGKILL'); } catch (_) { /* noop */ } }, 1500);
      }
    } catch (_) { /* noop */ }
    this._emit({ type: 'stopped', kind: m.kind, code: 0, signal: 'SIGTERM' });
    return { ok: true, stopped: true };
  }

  async downloadModel(idOrPayload) {
    const id = typeof idOrPayload === 'string' ? idOrPayload : idOrPayload?.id;
    const item = LOCAL_MODELS.find((m) => m.id === id);
    if (!item) return { ok: false, error: '未知的本地模型' };
    const dir = localModelDir(this.userDataDir);
    fs.mkdirSync(dir, { recursive: true });
    const dest = path.join(dir, item.file);
    try {
      const st = await fsp.stat(dest);
      if (st.isFile() && st.size > 1024 * 1024) {
        return { ok: true, id: item.id, path: dest, name: item.name, alreadyDownloaded: true };
      }
    } catch (_) { /* not downloaded */ }
    if (this._downloads.has(item.id)) return { ok: false, error: '该模型正在下载中' };
    const ctrl = new AbortController();
    this._downloads.set(item.id, ctrl);
    const temp = `${dest}.part`;
    let lastEmit = 0;
    const tryUrl = async (url) => {
      const res = await fetch(url, { signal: ctrl.signal, redirect: 'follow', headers: { 'User-Agent': 'NovaCode/1.2' } });
      if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
      const total = Number(res.headers.get('content-length') || 0);
      const out = fs.createWriteStream(temp);
      const reader = res.body.getReader();
      let received = 0;
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          received += value.byteLength;
          if (!out.write(Buffer.from(value))) await new Promise((r) => out.once('drain', r));
          const now = Date.now();
          if (now - lastEmit > 180) {
            lastEmit = now;
            this._emit({ type: 'download-progress', id: item.id, name: item.name, received, total, percent: total ? Math.round((received / total) * 100) : null });
          }
        }
      } finally {
        await new Promise((resolve) => out.end(resolve));
      }
      const st = await fsp.stat(temp).catch(() => null);
      if (!st || st.size < 1024 * 1024) throw new Error('下载文件不完整');
      await fsp.rename(temp, dest);
    };
    try {
      this._emit({ type: 'download-start', id: item.id, name: item.name, url: item.url });
      try {
        await tryUrl(item.url);
      } catch (err) {
        if (ctrl.signal.aborted) throw new Error('下载已取消');
        this._emit({ type: 'log', kind: 'download', text: `官方源下载失败，尝试镜像：${err.message}` });
        await tryUrl(item.mirror);
      }
      this._emit({ type: 'download-done', id: item.id, name: item.name, path: dest });
      return { ok: true, id: item.id, path: dest, name: item.name, url: item.url };
    } catch (err) {
      try { await fsp.unlink(temp); } catch (_) { /* noop */ }
      this._emit({ type: 'download-error', id: item.id, error: err.message });
      return { ok: false, error: `模型下载失败：${err.message}（如网络受限，可先在能访问 HuggingFace 的环境下载 ${item.file} 并放入 ${dir}）` };
    } finally {
      this._downloads.delete(item.id);
    }
  }

  async pullOllama(modelRaw) {
    const model = String(modelRaw || '').trim();
    if (!model || !/^[\w.:/@+-]+$/.test(model)) return { ok: false, error: '无效的 Ollama 模型名称' };
    const detected = await this.detectLocal();
    const bin = detected.binaries.ollama || (await whichBinary('ollama'));
    if (!bin) return { ok: false, error: '未检测到 Ollama，请先安装 Ollama（https://ollama.com/download），或改用 llama.cpp + GGUF 模型。' };
    this._emit({ type: 'pull-start', model });
    return new Promise((resolve) => {
      const child = spawn(bin, ['pull', model], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
      let last = '';
      const onData = (buf) => {
        const text = buf.toString();
        const line = text.trim().split(/\r?\n/).pop() || '';
        if (line && line !== last) {
          last = line;
          const m = line.match(/(\d+)%/);
          this._emit({ type: 'pull-progress', model, text: line.slice(-300), percent: m ? Number(m[1]) : null });
        }
      };
      child.stdout?.on('data', onData);
      child.stderr?.on('data', onData);
      child.on('error', (err) => resolve({ ok: false, error: `无法运行 ollama：${err.message}` }));
      child.on('exit', (code) => {
        if (code === 0) {
          this._emit({ type: 'pull-done', model });
          resolve({ ok: true, model });
        } else {
          resolve({ ok: false, error: `Ollama 拉取模型失败（退出码 ${code}），请确认 Ollama 服务已启动且网络可用` });
        }
      });
    });
  }

  dispose() {
    try { this.stopLocal(); } catch (_) { /* noop */ }
    for (const ctrl of this._downloads.values()) { try { ctrl.abort(); } catch (_) { /* noop */ } }
    this._downloads.clear();
  }
}

module.exports = {
  LLMService,
  PROVIDERS,
  LOCAL_MODELS,
  normalizeOpenAIBase,
  openAIChatEndpoint,
  openAIModelsEndpoint,
  anthropicEndpoint
};