/**
 * 将数值限制在 [min, max] 区间内。
 * @param {number} value 待限制的数值
 * @param {number} min 最小值
 * @param {number} max 最大值
 * @returns {number}
 */
export function clamp(value, min, max) {
  if (min > max) throw new RangeError('min 不能大于 max');
  return Math.min(max, Math.max(min, value));
}

/**
 * 把分钟数格式化为易读的时长文本。
 * @param {number} minutes 时长（分钟），必须为非负数
 * @returns {string} 例如 "45 分钟"、"1 小时 20 分钟"
 */
export function formatDuration(minutes) {
  if (!Number.isFinite(minutes) || minutes < 0) {
    throw new TypeError('minutes 必须是非负数');
  }
  const total = Math.round(minutes);
  if (total < 60) return `${total} 分钟`;
  const hours = Math.floor(total / 60);
  const rest = total % 60;
  return rest ? `${hours} 小时 ${rest} 分钟` : `${hours} 小时`;
}

/**
 * 解析形如 "priority=high&sort=estimate" 的简易查询字符串。
 * @param {string} input
 * @returns {Record<string, string>}
 */
export function parseQuery(input = '') {
  const result = {};
  const text = String(input).replace(/^\?/, '');
  if (!text.trim()) return result;
  for (const part of text.split('&')) {
    if (!part) continue;
    const [rawKey, ...rest] = part.split('=');
    const key = decodeURIComponent(rawKey.trim());
    if (!key) continue;
    result[key] = decodeURIComponent(rest.join('=').trim());
  }
  return result;
}

/**
 * 按 keyFn 的结果去重，保留首次出现的元素。
 * @template T
 * @param {T[]} list
 * @param {(item: T) => string | number} keyFn
 * @returns {T[]}
 */
export function uniqueBy(list, keyFn) {
  const seen = new Set();
  const output = [];
  for (const item of list) {
    const key = keyFn(item);
    if (seen.has(key)) continue;
    seen.add(key);
    output.push(item);
  }
  return output;
}

/**
 * 根据数字生成确定性的「伪随机」颜色，用于任务标签着色。
 * @param {string} text
 * @returns {string} HSL 颜色
 */
export function colorFromText(text = '') {
  let hash = 0;
  for (let i = 0; i < text.length; i++) {
    hash = (hash * 31 + text.charCodeAt(i)) >>> 0;
  }
  const hue = hash % 360;
  return `hsl(${hue}, 68%, 58%)`;
}
