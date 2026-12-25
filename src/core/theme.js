import { applyMonacoTheme, themeInfo } from '../editor/monaco.js';

export function hexToRgbTriplet(hex) {
  let h = String(hex || '#7c6cff').replace('#', '');
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  if (!/^[0-9a-fA-F]{6}$/.test(h)) h = '7c6cff';
  return `${parseInt(h.slice(0, 2), 16)}, ${parseInt(h.slice(2, 4), 16)}, ${parseInt(h.slice(4, 6), 16)}`;
}

function luminance(hex) {
  let h = String(hex || '#7c6cff').replace('#', '');
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  if (!/^[0-9a-fA-F]{6}$/.test(h)) h = '7c6cff';
  const vals = [0, 2, 4].map((i) => {
    const c = parseInt(h.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * vals[0] + 0.7152 * vals[1] + 0.0722 * vals[2];
}

const appliedUiKeys = new Set();

function clearCustomUi(root) {
  for (const k of appliedUiKeys) root.style.removeProperty(k);
  appliedUiKeys.clear();
}

function sanitizeCssValue(v) {
  const s = String(v == null ? '' : v).trim();
  if (!s || s.length > 160 || /[;{}<>]/.test(s)) return null;
  return s;
}

export function applyTheme(themeId, accent) {
  const info = themeInfo(themeId);
  const safeAccent = /^#[0-9a-fA-F]{6}$/.test(accent || '') ? accent : info.defaultAccent;
  const root = document.documentElement;
  clearCustomUi(root);
  root.dataset.theme = info.custom ? (info.fallback || 'nova-dark') : info.id;
  if (info.custom && info.ui) {
    for (const [k, v] of Object.entries(info.ui)) {
      if (!/^--[a-z0-9-]+$/i.test(k)) continue;
      const val = sanitizeCssValue(v);
      if (!val) continue;
      root.style.setProperty(k, val);
      appliedUiKeys.add(k);
    }
  }
  root.style.setProperty('--accent', safeAccent);
  root.style.setProperty('--accent-rgb', hexToRgbTriplet(safeAccent));
  root.style.setProperty('--accent-ink', luminance(safeAccent) > 0.58 ? '#10131c' : '#ffffff');
  const monacoTheme = applyMonacoTheme(info.id, safeAccent);
  return { theme: info.id, accent: safeAccent, monacoTheme };
}