// Downloads are drawn on a canvas with the same code as the screen. Nothing leaves the device.
import { drawBoard, introLength, buildCache } from './draw.js';
import { geometry, boardBoxes } from './layout.js';
import { GifWriter, buildPalette, makeMapper } from './gif.js';
import { muxMp4, pickH264, canEncodeMp4 } from './mp4.js';

export const MAX_CANVAS_AREA = 16_700_000; // the limit phones (iOS Safari) can draw

export function canScale(S, k) {
  const g = geometry(S);
  return g.W * k * g.H * k <= MAX_CANVAS_AREA;
}

const MIME = { png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp' };

export async function exportStill(S, assets, { format = 'png', scale = 2, quality = 0.92 }) {
  const g = geometry(S);
  const c = document.createElement('canvas');
  c.width = Math.round(g.W * scale);
  c.height = Math.round(g.H * scale);
  const ctx = c.getContext('2d', { alpha: format === 'png' });
  drawBoard(ctx, S, assets, { scale, t: 0, still: true });
  const type = MIME[format] || 'image/png';
  const blob = await new Promise((res) => c.toBlob(res, type, format === 'png' ? undefined : quality));
  c.width = c.height = 0;
  if (!blob) throw new Error('Your browser could not make this picture.');
  if (format === 'webp' && blob.type !== 'image/webp') throw new Error('This browser cannot save WebP. Try PNG or JPG.');
  return blob;
}

// Moving downloads are sized by the short side of the board.
export const GIF_SIZES = [480, 720, 1080];
export const VIDEO_SIZES = [720, 1080];
export const LENGTHS = [3, 5, 8, 12];
export function dimsFor(S, short) {
  const g = geometry(S);
  const k = short / Math.min(g.W, g.H);
  return [Math.round((g.W * k) / 2) * 2, Math.round((g.H * k) / 2) * 2];
}

// A sensible length (seconds) for what is on the board.
export function suggestedLength(S, assets) {
  const boxes = boardBoxes(S);
  let ms = (S.intro !== 'none' ? introLength(boxes.length) : 0) + 2500;
  for (const b of boxes) {
    if (b.type === 'media' && b.media.length > 1) ms = Math.max(ms, b.media.length * b.show.every * 1000);
    if (b.type === 'text' && b.motion !== 'none') ms = Math.max(ms, 6000);
    for (const id of b.media) { const a = assets.get(id); if (a && a.kind === 'video') ms = Math.max(ms, Math.min(12000, a.el.duration * 1000 || 0)); }
  }
  const s = ms / 1000;
  return LENGTHS.find((l) => l >= s) || LENGTHS[LENGTHS.length - 1];
}

export function hasMovement(S, assets) {
  if (S.intro !== 'none') return true;
  return boardBoxes(S).some((b) => b.motion !== 'none' || b.media.length > 1 || b.media.some((id) => assets.get(id)?.kind === 'video'));
}

// Fresh copies of the videos, so the download can control their time without touching the screen.
async function videoClones(S, assets) {
  const out = new Map(assets);
  const ids = new Set();
  for (const b of boardBoxes(S)) for (const id of b.media) if (assets.get(id)?.kind === 'video') ids.add(id);
  const clones = [];
  for (const id of ids) {
    const a = assets.get(id);
    const v = document.createElement('video');
    v.muted = true; v.playsInline = true; v.preload = 'auto'; v.loop = true; v.crossOrigin = 'anonymous';
    v.src = a.url;
    await new Promise((res) => {
      if (v.readyState >= 2) return res();
      v.addEventListener('loadeddata', res, { once: true });
      v.addEventListener('error', res, { once: true });
      setTimeout(res, 4000);
    });
    out.set(id, { ...a, el: v });
    clones.push(v);
  }
  return { assets: out, clones };
}

function seek(v, time) {
  return new Promise((res) => {
    const d = v.duration || 0;
    const target = d ? time % d : 0;
    if (Math.abs(v.currentTime - target) < 0.01 && v.readyState >= 2) return res();
    const done = () => { v.removeEventListener('seeked', done); res(); };
    v.addEventListener('seeked', done);
    v.currentTime = target;
    setTimeout(done, 1500);
  });
}

export async function exportGif(S, assets, { short = 480, seconds = 5, intro = true, fps = 15, onProgress = () => {}, signal } = {}) {
  const [w, h] = dimsFor(S, short);
  const k = w / geometry(S).W;
  if (seconds > 8 && short > 720) fps = 12;
  const frames = Math.round(seconds * fps);
  const delay = Math.round(100 / fps);
  const { assets: A, clones } = await videoClones(S, assets);
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true, alpha: false });
  const tAt = (i) => (i * 1000) / fps;
  const cache = buildCache(S, A, k);
  const draw = async (i) => {
    const t = tAt(i);
    for (const v of clones) await seek(v, t / 1000);
    drawBoard(ctx, S, A, { scale: k, t, introT: intro && S.intro !== 'none' ? t : null, cache });
    return ctx.getImageData(0, 0, w, h).data;
  };
  try {
    const sampleFrames = [0, Math.floor(frames / 3), Math.floor((2 * frames) / 3), frames - 1];
    const step = Math.max(1, Math.floor((w * h) / 40000));
    const samples = [];
    for (const f of sampleFrames) {
      const d = await draw(f);
      for (let p = 0; p < w * h; p += step) samples.push(d[p * 4], d[p * 4 + 1], d[p * 4 + 2]);
    }
    const pal = buildPalette(new Uint8Array(samples));
    const map = makeMapper(pal);
    const gif = new GifWriter(w, h, pal);
    const idx = new Uint8Array(w * h);
    for (let f = 0; f < frames; f++) {
      if (signal && signal.aborted) throw new DOMException('cancelled', 'AbortError');
      const d = await draw(f);
      for (let p = 0, q = 0; p < idx.length; p++, q += 4) idx[p] = map(d[q], d[q + 1], d[q + 2]);
      gif.addFrame(idx, delay);
      onProgress((f + 1) / frames);
      await new Promise((r) => setTimeout(r, 0));
    }
    return gif.finish();
  } finally {
    c.width = c.height = 0;
    cache.free();
    for (const v of clones) { v.pause(); v.removeAttribute('src'); v.load(); }
  }
}

/* ---------- video: recorded from the canvas in real time ---------- */
const VIDEO_TYPES = ['video/mp4;codecs=avc1.42E01F', 'video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
export function videoType() {
  if (canEncodeMp4()) return 'video/mp4';
  return recorderType();
}
function recorderType() {
  if (typeof MediaRecorder === 'undefined' || !HTMLCanvasElement.prototype.captureStream) return null;
  return VIDEO_TYPES.find((t) => { try { return MediaRecorder.isTypeSupported(t); } catch (e) { return false; } }) || null;
}
export const videoExt = (type) => (type && type.startsWith('video/mp4') ? 'mp4' : 'webm');

// Video is made frame by frame: each frame is drawn for its exact moment and handed to the
// browser's encoder with its own time, so nothing is dropped or skipped (the intro stays smooth),
// and it is quicker than real time. Browsers without that encoder record the canvas as it plays.
export async function exportVideo(S, assets, opts = {}) {
  const { short = 1080, fps = 30 } = opts;
  if (canEncodeMp4()) {
    const [w, h] = dimsFor(S, short);
    const config = await pickH264(w, h, fps, short >= 1080 ? 12_000_000 : 6_000_000);
    if (config) return encodeVideo(S, assets, config, opts);
  }
  return recordVideo(S, assets, opts);
}

async function encodeVideo(S, assets, config, { short = 1080, seconds = 5, intro = true, fps = 30, onProgress = () => {}, signal } = {}) {
  const [w, h] = dimsFor(S, short);
  const k = w / geometry(S).W;
  const { assets: A, clones } = await videoClones(S, assets);
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d', { alpha: false });
  const cache = buildCache(S, A, k);
  const withIntro = intro && S.intro !== 'none';
  const frames = Math.round(seconds * fps);
  const timescale = fps * 1000;
  const frameTicks = 1000;
  const samples = [];
  let avcC = null, failed = null;
  const encoder = new VideoEncoder({
    output: (chunk, meta) => {
      const d = meta && meta.decoderConfig && meta.decoderConfig.description;
      if (d && !avcC) avcC = new Uint8Array(ArrayBuffer.isView(d) ? d.buffer.slice(d.byteOffset, d.byteOffset + d.byteLength) : d.slice(0));
      const data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      samples.push({ data, key: chunk.type === 'key', ts: chunk.timestamp });
    },
    error: (e) => { failed = e; },
  });
  try {
    encoder.configure(config);
    for (let i = 0; i < frames; i++) {
      if (signal && signal.aborted) throw new DOMException('cancelled', 'AbortError');
      if (failed) throw failed;
      const t = (i * 1000) / fps;
      for (const v of clones) await seek(v, t / 1000);
      drawBoard(ctx, S, A, { scale: k, t, introT: withIntro ? t : null, cache });
      const frame = new VideoFrame(c, { timestamp: Math.round((i * 1e6) / fps), duration: Math.round(1e6 / fps) });
      encoder.encode(frame, { keyFrame: i % (fps * 2) === 0 });
      frame.close();
      onProgress((i + 1) / frames);
      // let the encoder keep up, and keep the page responsive
      while (encoder.encodeQueueSize > 4) await new Promise((r) => setTimeout(r, 4));
      if (i % 6 === 5) await new Promise((r) => setTimeout(r, 0));
    }
    await encoder.flush();
    if (failed) throw failed;
  } finally {
    if (encoder.state !== 'closed') encoder.close();
    for (const v of clones) { v.pause(); v.removeAttribute('src'); v.load(); }
    cache.free();
    c.width = c.height = 0;
  }
  if (!avcC || samples.length !== frames) throw new Error('This browser could not make the video. Try GIF.');
  samples.sort((a, b) => a.ts - b.ts);
  return muxMp4({ width: w, height: h, timescale, frameTicks, samples, avcC });
}

async function recordVideo(S, assets, { short = 1080, seconds = 5, intro = true, fps = 30, onProgress = () => {}, signal } = {}) {
  const type = recorderType();
  if (!type) throw new Error('This browser cannot make videos. Try GIF, or open Bento Maker in Chrome, Edge or Safari.');
  const [w, h] = dimsFor(S, short);
  const k = w / geometry(S).W;
  const { assets: A, clones } = await videoClones(S, assets);
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d', { alpha: false });
  const cache = buildCache(S, A, k);
  const withIntro = intro && S.intro !== 'none';
  const draw = (t) => drawBoard(ctx, S, A, { scale: k, t, introT: withIntro ? t : null, cache });

  // Warm up before recording: the first draw of each picture is the slow one.
  draw(0); draw(seconds * 500); draw(0);
  await new Promise((r) => requestAnimationFrame(() => r()));

  // Frames are handed to the recorder one at a time, each for an exact moment of the board.
  // If a frame is slow, the next one waits for it instead of skipping ahead, so nothing jumps.
  const stream = c.captureStream(0);
  const track = stream.getVideoTracks()[0];
  const manual = track && typeof track.requestFrame === 'function';
  let auto = null;
  if (!manual) { stream.getTracks().forEach((tr) => tr.stop()); auto = c.captureStream(fps); }
  const rec = new MediaRecorder(auto || stream, { mimeType: type, videoBitsPerSecond: short >= 1080 ? 10_000_000 : 6_000_000 });
  const chunks = [];
  rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
  const stopped = new Promise((res) => { rec.onstop = res; });
  const frames = Math.round(seconds * fps);
  const step = 1000 / fps;
  const wait = (ms) => new Promise((r) => setTimeout(r, Math.max(0, ms)));
  try {
    rec.start(500);
    await wait(120); // let the recorder settle before the first frame
    for (const v of clones) { v.currentTime = 0; v.play().catch(() => {}); }
    const start = performance.now();
    for (let i = 0; i <= frames; i++) {
      if (signal && signal.aborted) throw new DOMException('cancelled', 'AbortError');
      const t = Math.min(i * step, seconds * 1000);
      draw(t);
      if (manual) track.requestFrame();
      onProgress(i / frames);
      // pace to real time, measured from the frames actually drawn
      await wait(start + (i + 1) * step - performance.now());
    }
    await wait(step * 2); // hold the last frame for a moment so the end is not cut
  } finally {
    if (rec.state !== 'inactive') rec.stop();
    await stopped;
    (auto || stream).getTracks().forEach((tr) => tr.stop());
    for (const v of clones) { v.pause(); v.removeAttribute('src'); v.load(); }
    cache.free();
    c.width = c.height = 0;
  }
  if (signal && signal.aborted) throw new DOMException('cancelled', 'AbortError');
  return new Blob(chunks, { type: type.split(';')[0] });
}
