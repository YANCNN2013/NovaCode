export function createBus() {
  const listeners = new Map();
  return {
    on(event, fn) {
      if (!listeners.has(event)) listeners.set(event, new Set());
      listeners.get(event).add(fn);
      return () => listeners.get(event)?.delete(fn);
    },
    emit(event, payload) {
      const set = listeners.get(event);
      if (!set) return;
      for (const fn of [...set]) {
        try { fn(payload); } catch (err) { console.error(`[bus] handler error for "${event}":`, err); }
      }
    }
  };
}

export function debounce(fn, wait = 200) {
  let timer = null;
  const wrapped = (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => { timer = null; fn(...args); }, wait);
  };
  wrapped.cancel = () => { clearTimeout(timer); timer = null; };
  wrapped.flush = (...args) => { clearTimeout(timer); timer = null; fn(...args); };
  return wrapped;
}

export function throttle(fn, wait = 100) {
  let last = 0;
  let timer = null;
  let lastArgs = null;
  return (...args) => {
    const now = Date.now();
    lastArgs = args;
    if (now - last >= wait) {
      last = now;
      fn(...args);
    } else if (!timer) {
      timer = setTimeout(() => {
        timer = null;
        last = Date.now();
        fn(...lastArgs);
      }, wait - (now - last));
    }
  };
}

export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function basename(p = '') {
  const parts = String(p).split(/[\\/]/).filter(Boolean);
  return parts[parts.length - 1] || String(p);
}

export function dirname(p = '') {
  const s = String(p).replace(/[\\/]+$/, '');
  const idx = Math.max(s.lastIndexOf('/'), s.lastIndexOf('\\'));
  if (idx < 0) return '';
  if (idx === 0) return s[0];
  return s.slice(0, idx);
}

export function joinPath(base, ...parts) {
  if (!base) return parts.join('/');
  const sep = base.includes('\\') && !base.includes('/') ? '\\' : '/';
  let out = String(base).replace(/[\\/]+$/, '');
  for (const part of parts) {
    const clean = String(part).replace(/^[\\/]+/, '').replace(/[\\/]+$/, '');
    if (clean) out += sep + clean;
  }
  return out;
}

export function isSubPath(parent, child) {
  if (!parent || !child) return false;
  const norm = (s) => String(s).replace(/\\/g, '/').replace(/\/+$/, '');
  const p = norm(parent);
  const c = norm(child);
  return c === p || c.startsWith(`${p}/`);
}

export function relativePath(root, target) {
  if (!root || !target) return target || '';
  const normRoot = String(root).replace(/\\/g, '/').replace(/\/+$/, '');
  const normTarget = String(target).replace(/\\/g, '/');
  if (normTarget.startsWith(`${normRoot}/`)) return normTarget.slice(normRoot.length + 1);
  return normTarget;
}

export function formatBytes(n) {
  if (!Number.isFinite(n)) return '';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

export function timeAgo(dateLike) {
  const t = typeof dateLike === 'number' ? dateLike : new Date(dateLike).getTime();
  if (!Number.isFinite(t)) return '';
  const diff = Math.max(0, Date.now() - t);
  const m = Math.floor(diff / 60000);
  if (m < 1) return '刚刚';
  if (m < 60) return `${m} 分钟前`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} 小时前`;
  const d = Math.floor(h / 24);
  if (d < 30) return `${d} 天前`;
  const date = new Date(t);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export function fmtDateTime(dateLike) {
  const d = new Date(dateLike);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function fuzzyScore(query, text) {
  const q = String(query || '').toLowerCase().trim();
  const t = String(text || '').toLowerCase();
  if (!q) return 1;
  if (t === q) return 10000;
  const direct = t.indexOf(q);
  if (direct >= 0) return 5000 - direct * 3 + (direct === 0 ? 600 : 0);
  let qi = 0;
  let score = 0;
  let streak = 0;
  let lastIdx = -1;
  for (let ti = 0; ti < t.length && qi < q.length; ti++) {
    if (t[ti] === q[qi]) {
      score += 12;
      if (ti === lastIdx + 1) { streak++; score += streak * 8; } else { streak = 0; }
      if (ti === 0 || /[\\/_.\-\s]/.test(t[ti - 1])) score += 10;
      lastIdx = ti;
      qi++;
    }
  }
  if (qi < q.length) return 0;
  return score - t.length * 0.15;
}

export function stripAnsi(text = '') {
  return String(text)
    .replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, '')
    .replace(/\x1b\][^\x07]*(\x07|\x1b\\)/g, '')
    .replace(/\x1b[()][A-Za-z0-9]/g, '')
    .replace(/\r/g, '');
}

export function hexToRgba(hex, alpha = 1) {
  let h = String(hex || '#7c6cff').replace('#', '');
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  if (h.length !== 6) h = '7c6cff';
  const num = parseInt(h, 16);
  const r = (num >> 16) & 255;
  const g = (num >> 8) & 255;
  const b = num & 255;
  return alpha >= 1 ? `rgb(${r}, ${g}, ${b})` : `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function clamp(v, min, max) {
  return Math.min(max, Math.max(min, v));
}