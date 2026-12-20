// Picks colours out of your pictures so the background can match them. Runs on this device only.
import { rgbToHex, hexToRgb, mix, luminance } from './util.js';

const cache = new Map();

export function colorsOf(id, img) {
  if (cache.has(id)) return cache.get(id);
  const N = 40;
  const c = document.createElement('canvas');
  c.width = c.height = N;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0, N, N);
  const d = ctx.getImageData(0, 0, N, N).data;
  const buckets = new Map();
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] < 128) continue;
    const r = d[i], g = d[i + 1], b = d[i + 2];
    const key = ((r >> 5) << 6) | ((g >> 5) << 3) | (b >> 5);
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    const sat = max === 0 ? 0 : (max - min) / max;
    const w = 0.35 + sat;
    const e = buckets.get(key) || { r: 0, g: 0, b: 0, w: 0 };
    e.r += r * w; e.g += g * w; e.b += b * w; e.w += w;
    buckets.set(key, e);
  }
  const out = [...buckets.values()]
    .sort((a, b) => b.w - a.w)
    .slice(0, 4)
    .map((e) => ({ hex: rgbToHex([e.r / e.w, e.g / e.w, e.b / e.w]), w: e.w }));
  cache.set(id, out);
  return out;
}

const dist = (a, b) => {
  const A = hexToRgb(a), B = hexToRgb(b);
  return Math.hypot(A[0] - B[0], A[1] - B[1], A[2] - B[2]);
};

// The main colours across all pictures, most present first.
export function paletteFrom(entries) {
  const all = [];
  for (const { id, img } of entries) for (const c of colorsOf(id, img)) all.push(c);
  all.sort((a, b) => b.w - a.w);
  const picked = [];
  for (const c of all) {
    if (picked.every((p) => dist(p, c.hex) > 60)) picked.push(c.hex);
    if (picked.length >= 4) break;
  }
  return picked;
}

// Background suggestions made from the palette: soft tints, the colours themselves and deep shades.
export function suggestions(pal) {
  const out = [];
  for (const c of pal) {
    out.push(mix(c, '#F7F4EE', 0.78));
    out.push(c);
    out.push(mix(c, '#0E0F10', 0.7));
  }
  return [...new Set(out)].slice(0, 9);
}

// Ready-made matches for the "Match" button, cycled one per press.
export function matches(pal) {
  if (!pal.length) return [];
  const a = pal[0], b = pal[1] || mix(pal[0], '#FFFFFF', 0.4), c = pal[2] || mix(pal[0], '#000000', 0.4);
  const soft = (x) => mix(x, '#F7F4EE', 0.78);
  const deep = (x) => mix(x, '#0E0F10', 0.72);
  return [
    { type: 'color', c1: soft(a), c2: soft(b) },
    { type: 'gradient', c1: soft(a), c2: soft(b) },
    { type: 'grain', c1: deep(a), c2: deep(b) },
    { type: 'gradient', c1: deep(b), c2: deep(c) },
    { type: 'color', c1: luminance(a) > 0.5 ? deep(a) : soft(c), c2: soft(c) },
  ];
}
