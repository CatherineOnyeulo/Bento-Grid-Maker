// The brand kit: cleans up a logo file on this device, and makes logo and colour boxes from it.
import { newMediaBox, newTextBox, newLayer } from './store.js';
import { luminance, clamp } from './util.js';

const MAX = 1600;

/* ---------- logo files ---------- */
function load(url) {
  return new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('unreadable')); i.src = url; });
}
const toBlob = (c) => new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('unreadable'))), 'image/png'));

// Cuts empty space off the edges, so "space around" means the same for every logo.
export async function trimmed(c) {
  const { width: w, height: h } = c;
  const d = c.getContext('2d').getImageData(0, 0, w, h).data;
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] > 12) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < 0) throw new Error('empty');
  const out = document.createElement('canvas');
  out.width = x1 - x0 + 1; out.height = y1 - y0 + 1;
  out.getContext('2d').drawImage(c, -x0, -y0);
  return { blob: await toBlob(out), w: out.width, h: out.height };
}

// Returns { clean, whole }: `whole` is the logo as it came; `clean` has its plain background taken out.
// Only one of them exists when the file already has a see-through background, or has no plain one.
export async function readLogo(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await load(url);
    const iw = img.naturalWidth || 1000, ih = img.naturalHeight || 1000;
    const svg = file.type === 'image/svg+xml' || /\.svg$/i.test(file.name || '');
    const k = svg ? MAX / Math.max(iw, ih) : Math.min(1, MAX / Math.max(iw, ih));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(iw * k)); c.height = Math.max(1, Math.round(ih * k));
    const x = c.getContext('2d', { willReadFrequently: true });
    x.imageSmoothingQuality = 'high';
    x.drawImage(img, 0, 0, c.width, c.height);
    const { width: w, height: h } = c;
    const im = x.getImageData(0, 0, w, h), d = im.data;
    let clear = 0;
    for (let i = 3; i < d.length; i += 4) if (d[i] < 250) clear++;
    if (clear > w * h * 0.01) return { clean: await trimmed(c), whole: null };
    const whole = { blob: await toBlob(c), w, h };
    const corner = [0, (w - 1) * 4, (h - 1) * w * 4, (w * h - 1) * 4].map((i) => [d[i], d[i + 1], d[i + 2]]);
    const bg = [0, 1, 2].map((n) => corner.reduce((a, p) => a + p[n], 0) / 4);
    if (corner.some((p) => p.some((v, n) => Math.abs(v - bg[n]) > 14))) return { clean: null, whole };
    // Dots like the background go. Dots on an edge are part logo, part background: how much of each is
    // worked out from the strongest dot close by, so no pale outline is left behind.
    const far = new Uint8Array(w * h);
    for (let p = 0, i = 0; p < far.length; p++, i += 4) far[p] = Math.max(Math.abs(d[i] - bg[0]), Math.abs(d[i + 1] - bg[1]), Math.abs(d[i + 2] - bg[2]));
    const GONE = 14, R = 3;
    let kept = 0;
    for (let y = 0, p = 0, i = 0; y < h; y++) for (let x0 = 0; x0 < w; x0++, p++, i += 4) {
      if (far[p] <= GONE) { d[i + 3] = 0; continue; }
      kept++;
      let edge = false, top = far[p];
      for (let yy = Math.max(0, y - R); yy <= Math.min(h - 1, y + R); yy++) for (let xx = Math.max(0, x0 - R); xx <= Math.min(w - 1, x0 + R); xx++) {
        const f = far[yy * w + xx];
        if (f <= GONE) edge = true; else if (f > top) top = f;
      }
      if (!edge) continue;
      const a = far[p] / top;
      if (a > 0.96) continue;
      for (let n = 0; n < 3; n++) d[i + n] = clamp(bg[n] + (d[i + n] - bg[n]) / a, 0, 255);
      d[i + 3] = Math.round(a * 255);
    }
    if (!kept) return { clean: null, whole };
    x.putImageData(im, 0, 0);
    return { clean: await trimmed(c), whole };
  } finally { URL.revokeObjectURL(url); }
}

/* ---------- colours ---------- */
export const byLight = (colors) => colors.slice().sort((a, b) => luminance(a) - luminance(b));
const DARK = '#101114', LIGHT = '#F5F3EE';
// The logo's own colours, with a dark and a light one so there is always contrast to work with.
export function kitColors(found) {
  const out = found.filter((c) => luminance(c) > 0.012 && luminance(c) < 0.86).slice(0, 3);
  const dark = found.find((c) => luminance(c) <= 0.012) || DARK;
  if (!out.length) out.push('#2B2D31');
  if (!out.some((c) => luminance(c) < 0.03)) out.push(dark);
  out.push(LIGHT);
  return out;
}

/* ---------- boxes ---------- */
function markBox(S, which, fill) {
  const br = S.brand;
  const id = which === 'icon' ? br.icon || br.logo : br.logo || br.icon;
  if (id) return { ...newMediaBox([id]), fit: 'contain', fill, pad: which === 'icon' ? 0.27 : 0.22, tint: 'auto' };
  const name = (br.name || '').trim();
  if (!name) return null;
  const text = which === 'icon' ? [...name][0].toUpperCase() : name;
  return newTextBox([newLayer({ text, size: which === 'icon' ? 180 : 120, weight: 700, pos: 'mc', ls: -0.03, lh: 1, color: null })], fill, which === 'icon' ? [1, 1] : [2, 1]);
}
// Everything the kit can make right now.
export function brandBoxes(S) {
  const cs = S.brand.colors;
  if (!cs.length) return [];
  const order = byLight(cs), dark = order[0], light = order[order.length - 1], main = cs[0];
  const out = [];
  const put = (key, label, box) => { if (box) out.push({ key, label, box }); };
  put('logo', 'Logo', markBox(S, 'logo', main));
  put('icon', S.brand.icon || !S.brand.logo ? 'Icon' : 'Logo, dark', markBox(S, 'icon', dark === main ? order[1] || dark : dark));
  put('light', 'Logo, light', markBox(S, 'logo', light));
  if (cs.length > 1) put('colors', 'Your colours', { ...newTextBox([], main, [2, 1]), swatches: true });
  put('color', 'One colour', newTextBox([], main, [1, 1]));
  return out;
}
export const BRAND_SET = ['logo', 'icon', 'colors'];
