import './styles.css';
import { createApp } from './app';

const app = createApp();

app.init().catch((err) => {
  const root = document.getElementById('app');
  if (root) {
    root.innerHTML = `<div style="height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;background:#0b0d0c;color:#ecebe3;font-family:system-ui;padding:32px;text-align:center">
      <div style="font-family:monospace;font-size:11px;letter-spacing:.12em;color:#ff5a1f">NOVA ADE FAILED TO START</div>
      <div style="font-size:15px;font-weight:600">应用初始化失败</div>
      <div style="max-width:560px;color:#a2aba1;font-size:13px;line-height:1.6">${String(err instanceof Error ? err.message : err).replace(/</g, '&lt;')}</div>
    </div>`;
  }
  console.error(err);
});