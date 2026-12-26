// Generates the Nova ADE icon set without any native image dependency.
// Usage: node scripts/make-icons.mjs
import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = resolve(root, 'src-tauri', 'icons');
mkdirSync(outDir, { recursive: true });

const INK = [12, 14, 13, 255];
const FRAME = [34, 39, 36, 255];
const PAPER = [236, 235, 227, 255];
const VERMILION = [255, 90, 31, 255];
const CLEAR = [0, 0, 0, 0];

function insideRoundedRect(x, y, r) {
  if (x < 0 || y < 0 || x > 1 || y > 1) return false;
  const cx = Math.min(Math.max(x, r), 1 - r);
  const cy = Math.min(Math.max(y, r), 1 - r);
  const dx = x - cx;
  const dy = y - cy;
  return dx * dx + dy * dy <= r * r;
}

// Signed distance style test against the diagonal band of the N.
function insideDiagonal(x, y) {
  // Line from (0.30, 0.75) to (0.70, 0.25): x + y = 1.0
  const d = Math.abs(x + y - 1.0) / Math.SQRT2;
  const halfWidth = 0.062;
  if (d > halfWidth) return false;
  // Clip the diagonal to the vertical span of the strokes.
  return y >= 0.245 && y <= 0.755 && x >= 0.235 && x <= 0.765;
}

function shade(x, y) {
  if (!insideRoundedRect(x, y, 0.19)) return CLEAR;
  // Outer keyline and inner frame
  if (!insideRoundedRect(x, y, 0.165)) return FRAME;
  const inLeft = x >= 0.235 && x <= 0.335 && y >= 0.245 && y <= 0.755;
  const inRight = x >= 0.665 && x <= 0.765 && y >= 0.245 && y <= 0.755;
  if (insideDiagonal(x, y)) return VERMILION;
  if (inLeft || inRight) return PAPER;
  // Small registration tick top-right for a technical feel
  if (x >= 0.60 && x <= 0.765 && y >= 0.115 && y <= 0.14) return VERMILION;
  return INK;
}

function render(size) {
  const ss = 4;
  const w = size * ss;
  const rgba = Buffer.alloc(size * size * 4);
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < ss; sy++) {
        for (let sx = 0; sx < ss; sx++) {
          const x = (px + (sx + 0.5) / ss) / size;
          const y = (py + (sy + 0.5) / ss) / size;
          const c = shade(x, y);
          r += c[0] * c[3];
          g += c[1] * c[3];
          b += c[2] * c[3];
          a += c[3];
        }
      }
      const n = ss * ss;
      const alpha = a / n;
      const o = (py * size + px) * 4;
      if (alpha === 0) {
        rgba[o] = rgba[o + 1] = rgba[o + 2] = rgba[o + 3] = 0;
      } else {
        rgba[o] = Math.round(r / a);
        rgba[o + 1] = Math.round(g / a);
        rgba[o + 2] = Math.round(b / a);
        rgba[o + 3] = Math.round(alpha);
      }
    }
  }
  return rgba;
}

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const tag = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([tag, data])));
  return Buffer.concat([len, tag, data, crc]);
}

function encodePng(size, rgba) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    rgba.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  }
  return Buffer.concat([
    sig,
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

function encodeIco(entries) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(entries.length, 4);
  const dir = Buffer.alloc(16 * entries.length);
  let offset = 6 + dir.length;
  entries.forEach((e, i) => {
    const o = i * 16;
    dir[o] = e.size >= 256 ? 0 : e.size;
    dir[o + 1] = e.size >= 256 ? 0 : e.size;
    dir[o + 2] = 0;
    dir[o + 3] = 0;
    dir.writeUInt16LE(1, o + 4);
    dir.writeUInt16LE(32, o + 6);
    dir.writeUInt32LE(e.png.length, o + 8);
    dir.writeUInt32LE(offset, o + 12);
    offset += e.png.length;
  });
  return Buffer.concat([header, dir, ...entries.map((e) => e.png)]);
}

const cache = new Map();
function png(size) {
  if (!cache.has(size)) cache.set(size, encodePng(size, render(size)));
  return cache.get(size);
}

writeFileSync(resolve(outDir, '32x32.png'), png(32));
writeFileSync(resolve(outDir, '128x128.png'), png(128));
writeFileSync(resolve(outDir, '128x128@2x.png'), png(256));
writeFileSync(resolve(outDir, 'icon.png'), png(512));
writeFileSync(
  resolve(outDir, 'icon.ico'),
  encodeIco([16, 24, 32, 48, 64, 128, 256].map((size) => ({ size, png: png(size) }))),
);
console.log('icons written to', outDir);