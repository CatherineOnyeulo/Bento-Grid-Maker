// See-through pictures: spots them, trims them, and takes a plain background out of ordinary ones.
// All of it runs on this device.
import { trimmed } from './brand.js';
import { clamp } from './util.js';

const PLAIN = 22; // how far a dot may be from the background colour and still count as background

// The colour round the edge of a picture, and how much of the edge has it.
function edgeOf(d, w, h) {
  const at = [];
  const step = Math.max(1, Math.floor((w + h) / 400));
  for (let x = 0; x < w; x += step) at.push(x * 4, ((h - 1) * w + x) * 4);
  for (let y = 0; y < h; y += step) at.push(y * w * 4, (y * w + w - 1) * 4);
  const mid = (n) => at.map((i) => d[i + n]).sort((a, b) => a - b)[at.length >> 1];
  const bg = [mid(0), mid(1), mid(2)];
  const same = at.filter((i) => Math.max(Math.abs(d[i] - bg[0]), Math.abs(d[i + 1] - bg[1]), Math.abs(d[i + 2] - bg[2])) <= PLAIN).length / at.length;
  return { bg, same };
}

// clear: parts of it are see-through. plain: it stands on one flat colour that can be taken out.
export function inspect(img) {
  const N = 96;
  const c = document.createElement('canvas');
  c.width = c.height = N;
  const x = c.getContext('2d', { willReadFrequently: true });
  x.drawImage(img, 0, 0, N, N);
  const d = x.getImageData(0, 0, N, N).data;
  let see = 0;
  for (let i = 3; i < d.length; i += 4) if (d[i] < 128) see++;
  const clear = see > N * N * 0.02;
  return { clear, plain: !clear && edgeOf(d, N, N).same > 0.72 };
}

const canvasOf = async (blob, max) => {
  const bmp = await createImageBitmap(blob);
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(bmp.width * k)); c.height = Math.max(1, Math.round(bmp.height * k));
  const x = c.getContext('2d', { willReadFrequently: true });
  x.imageSmoothingQuality = 'high';
  x.drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close();
  return c;
};

// Empty space round a see-through picture goes, so "space around" means what it says.
export const trimClear = async (blob) => trimmed(await canvasOf(blob, 3200));

// Takes the plain background out, working in from the edges only, so a white label on a product stays.
export async function cutOut(blob) {
  const c = await canvasOf(blob, 2400);
  const x = c.getContext('2d', { willReadFrequently: true });
  const { width: w, height: h } = c;
  const im = x.getImageData(0, 0, w, h), d = im.data;
  const { bg } = edgeOf(d, w, h);
  const far = new Uint8Array(w * h), gone = new Uint8Array(w * h);
  for (let p = 0, i = 0; p < far.length; p++, i += 4) far[p] = Math.max(Math.abs(d[i] - bg[0]), Math.abs(d[i + 1] - bg[1]), Math.abs(d[i + 2] - bg[2]));
  const queue = new Int32Array(w * h);
  let n = 0;
  const see = (p) => { if (!gone[p] && far[p] <= PLAIN) { gone[p] = 1; queue[n++] = p; } };
  for (let i = 0; i < w; i++) { see(i); see((h - 1) * w + i); }
  for (let i = 0; i < h; i++) { see(i * w); see(i * w + w - 1); }
  for (let q = 0; q < n; q++) {
    const p = queue[q], col = p % w;
    if (col) see(p - 1);
    if (col < w - 1) see(p + 1);
    if (p >= w) see(p - w);
    if (p < w * (h - 1)) see(p + w);
  }
  if (n < w * h * 0.02 || n > w * h * 0.995) throw new Error('nothing to cut');
  const R = 2;
  for (let y = 0, p = 0, i = 0; y < h; y++) for (let x0 = 0; x0 < w; x0++, p++, i += 4) {
    if (gone[p]) { d[i + 3] = 0; continue; }
    let edge = false, top = far[p];
    for (let yy = Math.max(0, y - R); yy <= Math.min(h - 1, y + R); yy++) for (let xx = Math.max(0, x0 - R); xx <= Math.min(w - 1, x0 + R); xx++) {
      const o = yy * w + xx;
      if (gone[o]) edge = true; else if (far[o] > top) top = far[o];
    }
    if (!edge) continue;
    const a = far[p] / top; // part picture, part background
    if (a > 0.96) continue;
    for (let k = 0; k < 3; k++) d[i + k] = clamp(bg[k] + (d[i + k] - bg[k]) / a, 0, 255);
    d[i + 3] = Math.round(a * 255);
  }
  x.putImageData(im, 0, 0);
  return trimmed(c);
}
