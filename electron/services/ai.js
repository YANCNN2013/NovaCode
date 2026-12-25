'use strict';

function normalizeBase(url) {
  let base = String(url || '').trim().replace(/\/+$/, '');
  if (!base) return '';
  // Allow users to paste either https://host/v1 or the full /chat/completions URL.
  if (/\/chat\/completions$/i.test(base)) return base;
  return `${base}/chat/completions`;
}

async function chatWithOpenAICompatible({ baseUrl, apiKey, model, messages, temperature = 0.3 }) {
  const endpoint = normalizeBase(baseUrl);
  if (!endpoint) return { ok: false, error: '尚未配置 AI 服务地址' };
  if (!apiKey) return { ok: false, error: '尚未配置 API Key' };
  if (!model) return { ok: false, error: '尚未配置模型名称' };
  if (!Array.isArray(messages) || messages.length === 0) return { ok: false, error: '消息不能为空' };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 90000);
  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`
      },
      body: JSON.stringify({ model, messages, temperature, stream: false }),
      signal: controller.signal
    });
    const text = await res.text();
    let data;
    try { data = JSON.parse(text); } catch (_) { data = null; }
    if (!res.ok) {
      const detail = (data && data.error && (data.error.message || data.error)) || text.slice(0, 300) || `HTTP ${res.status}`;
      return { ok: false, error: `AI 服务返回 ${res.status}：${typeof detail === 'string' ? detail : JSON.stringify(detail)}` };
    }
    const content = data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
    if (!content) return { ok: false, error: 'AI 服务返回了空内容' };
    return { ok: true, content, model: data.model || model };
  } catch (err) {
    const msg = err.name === 'AbortError' ? '请求超时（90 秒）' : (err.message || '网络请求失败');
    return { ok: false, error: msg };
  } finally {
    clearTimeout(timer);
  }
}

module.exports = { chatWithOpenAICompatible };