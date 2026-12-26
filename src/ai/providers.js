// Shared renderer-side metadata for LLM providers. Keep in sync with electron/services/llm.js.
export const AI_PROVIDERS = [
  {
    id: 'local', label: '本地轻量模型', local: true, requiresKey: false,
    baseUrl: 'http://127.0.0.1:11434/v1', defaultModel: 'qwen2.5-coder:0.5b',
    hint: 'Ollama / llama.cpp / LM Studio，本地独立进程推理，数据不出本机',
    models: ['qwen2.5-coder:0.5b', 'qwen2.5-coder:1.5b', 'qwen2.5:0.5b']
  },
  {
    id: 'openai', label: 'OpenAI', requiresKey: true,
    baseUrl: 'https://api.openai.com/v1', defaultModel: 'gpt-4o-mini',
    models: ['gpt-4o-mini', 'gpt-4.1-mini', 'gpt-4o', 'o4-mini']
  },
  {
    id: 'anthropic', label: 'Anthropic Claude', requiresKey: true,
    baseUrl: 'https://api.anthropic.com', defaultModel: 'claude-sonnet-4-5',
    models: ['claude-sonnet-4-5', 'claude-opus-4-1', 'claude-haiku-4-5']
  },
  {
    id: 'gemini', label: 'Google Gemini', requiresKey: true,
    baseUrl: 'https://generativelanguage.googleapis.com', defaultModel: 'gemini-2.5-flash',
    models: ['gemini-2.5-flash', 'gemini-2.5-pro']
  },
  {
    id: 'deepseek', label: 'DeepSeek', requiresKey: true,
    baseUrl: 'https://api.deepseek.com/v1', defaultModel: 'deepseek-chat',
    models: ['deepseek-chat', 'deepseek-reasoner']
  },
  {
    id: 'qwen', label: '通义千问（DashScope）', requiresKey: true,
    baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1', defaultModel: 'qwen-plus',
    models: ['qwen-plus', 'qwen-turbo', 'qwen2.5-coder-plus']
  },
  {
    id: 'moonshot', label: 'Moonshot Kimi', requiresKey: true,
    baseUrl: 'https://api.moonshot.cn/v1', defaultModel: 'moonshot-v1-8k',
    models: ['moonshot-v1-8k', 'moonshot-v1-32k']
  },
  {
    id: 'zhipu', label: '智谱 GLM', requiresKey: true,
    baseUrl: 'https://open.bigmodel.cn/api/paas/v4', defaultModel: 'glm-4-flash',
    models: ['glm-4-flash', 'glm-4-plus']
  },
  {
    id: 'siliconflow', label: 'SiliconFlow 硅基流动', requiresKey: true,
    baseUrl: 'https://api.siliconflow.cn/v1', defaultModel: 'Qwen/Qwen2.5-Coder-7B-Instruct',
    models: ['Qwen/Qwen2.5-Coder-7B-Instruct', 'deepseek-ai/DeepSeek-V3']
  },
  {
    id: 'openrouter', label: 'OpenRouter', requiresKey: true,
    baseUrl: 'https://openrouter.ai/api/v1', defaultModel: 'openai/gpt-4o-mini',
    models: ['openai/gpt-4o-mini', 'anthropic/claude-sonnet-4', 'google/gemini-2.5-flash']
  },
  {
    id: 'groq', label: 'Groq', requiresKey: true,
    baseUrl: 'https://api.groq.com/openai/v1', defaultModel: 'llama-3.3-70b-versatile',
    models: ['llama-3.3-70b-versatile', 'qwen-qwq-32b']
  },
  {
    id: 'custom', label: '自定义（OpenAI 兼容）', requiresKey: true,
    baseUrl: '', defaultModel: '', models: []
  }
];

export function providerMeta(id) {
  return AI_PROVIDERS.find((p) => p.id === id) || AI_PROVIDERS.find((p) => p.id === 'custom');
}

export function resolveRendererProvider(settings = {}) {
  let id = String(settings.aiProvider || '').trim();
  if (!id) id = (settings.aiBaseUrl && settings.aiApiKey && settings.aiModel) ? 'custom' : 'local';
  const meta = providerMeta(id);
  if (id === 'local') {
    const engine = String(settings.llmLocalEngine || 'auto');
    return {
      id, meta, local: true, configured: true,
      model: String(settings.llmLocalModel || '').trim() || meta.defaultModel,
      engine,
      label: '本地',
      detail: engine === 'auto' ? '自动检测本地推理引擎' : `本地引擎：${engine}`
    };
  }
  const baseUrl = String(settings.aiBaseUrl || '').trim() || meta.baseUrl;
  const model = String(settings.aiModel || '').trim() || meta.defaultModel;
  const configured = Boolean(baseUrl && model && (!meta.requiresKey || String(settings.aiApiKey || '').trim()));
  return { id, meta, local: false, configured, baseUrl, model, label: meta.label };
}