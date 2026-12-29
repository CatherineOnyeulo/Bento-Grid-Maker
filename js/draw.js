// Drawing shared by the screen and every download, so what you save always matches what you see.
import { geometry, boardBoxes } from './layout.js';
import { mix, luminance, mulberry32, clamp, hexToRgb, rgbToHex, easeGlide, bezier } from './util.js';
import { fontString, ensureFont } from './fonts.js';
import { drawWidget } from './widgets.js';

/* ================= timing ================= */
export const INTRO_DUR = 560;
export const INTRO_STAGGER = 60;
export function introLength(n) { return n ? INTRO_DUR + INTRO_STAGGER * (n - 1) + 160 : 0; }
const easeBack = bezier(0.34, 1.56, 0.64, 1);
const STILL_T = { dx: 0, dy: 0, s: 1, a: 1 };

// Where a box is during the board intro. t = ms since the intro started; null = intro finished.
export function introAt(kind, i, n, rect, g, t, from) {
  if (t == null || !kind || kind === 'none') return STILL_T;
  let delay = i * INTRO_STAGGER;
  if (kind === 'cascade') {
    const d = (rect.x + rect.y) / (g.W + g.H);
    delay = d * INTRO_STAGGER * Math.max(4, n);
  }
  const p = clamp((t - delay) / INTRO_DUR, 0, 1);
  const e = easeGlide(p);
  switch (kind) {
    case 'settle': return { dx: 0, dy: 28 * (1 - e), s: 0.94 + 0.06 * e, a: clamp(p * 1.6, 0, 1) };
    case 'cascade': return { dx: 0, dy: 0, s: 0.82 + 0.18 * e, a: clamp(p * 1.8, 0, 1) };
    case 'pop': { const b = easeBack(p); return { dx: 0, dy: 0, s: 0.55 + 0.45 * b, a: clamp(p * 2.2, 0, 1) }; }
    case 'slide': {
      const cx = rect.x + rect.w / 2, cy = rect.y + rect.h / 2;
      const dl = cx, dr = g.W - cx, dt = cy, db = g.H - cy;
      const m = Math.min(dl, dr, dt, db);
      let dx = 0, dy = 0;
      if (m === dl) dx = -(rect.x + rect.w + 20); else if (m === dr) dx = g.W - rect.x + 20; else if (m === dt) dy = -(rect.y + rect.h + 20); else dy = g.H - rect.y + 20;
      return { dx: dx * (1 - e), dy: dy * (1 - e), s: 1, a: 1 };
    }
    case 'assemble': {
      if (!from) return STILL_T;
      return { dx: (from.x - rect.x) * (1 - e), dy: (from.y - rect.y) * (1 - e), s: 1 - 0.08 * Math.sin(Math.PI * p), a: 1 };
    }
    default: return STILL_T;
  }
}

// "assemble": each box starts where another box ends, so they glide into place.
export function assembleFrom(S, g) {
  const boxes = boardBoxes(S).filter((b) => S.placement[b.id]);
  const rects = boxes.map((b) => g.rect(S.placement[b.id]));
  const n = rects.length;
  const map = new Map();
  boxes.forEach((b, i) => map.set(b.id, rects[(i * 5 + 3) % n] || rects[i]));
  return map;
}

// Box-level motion (moves the whole box). Loops; t in ms.
export function boxMotionAt(box, t, still) {
  if (still || !box.motion) return STILL_T;
  if (box.motion === 'float') return { dx: 0, dy: 10 * Math.sin((2 * Math.PI * t) / 4000), s: 1, a: 1 };
  if (box.motion === 'pulse') return { dx: 0, dy: 0, s: 1 + 0.025 * Math.sin((2 * Math.PI * t) / 3200), a: 1 };
  return STILL_T;
}

// Does this box need redrawing every frame?
export function boxIsLive(box, assets) {
  if (box.type === 'media') {
    if (box.media.length > 1) return true;
    if (box.motion === 'zoom' || box.motion === 'pan') return true;
    return box.media.some((id) => assets.get(id)?.kind === 'video');
  }
  return box.motion === 'marquee' || box.motion === 'typewriter' || box.motion === 'rise';
}

/* ================= colours that follow the background ================= */
export function bgAverage(bg) {
  if (bg.type === 'gradient') return bg.c3 ? mix(mix(bg.c1, bg.c2, 0.5), bg.c3, 0.33) : mix(bg.c1, bg.c2, 0.5);
  if (bg.type === 'pattern') return mix(bg.c1, bg.pcolor, 0.15);
  if (bg.type === 'image') return bg.shade > 0.25 ? mix(bg.c1, '#000000', bg.shade) : bg.c1;
  return bg.c1;
}
export function boardInk(bg) {
  const avg = bgAverage(bg);
  const dark = luminance(avg) < 0.36;
  return {
    ink: dark ? '#F7F4EE' : '#141516',
    surface: dark ? mix(avg, '#FFFFFF', 0.1) : mix(avg, '#FFFFFF', 0.6),
  };
}
export const inkOn = (hex) => (luminance(hex) < 0.36 ? '#F7F4EE' : '#141516');
export function fillOf(box, colors) {
  if (box.fill === null) return null;
  if (box.fill === 'auto' || !box.fill) return colors.surface;
  return box.fill;
}

/* ================= background ================= */
let noiseTile = null;
function getNoise() {
  if (noiseTile) return noiseTile;
  const c = document.createElement('canvas');
  c.width = c.height = 160;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(160, 160);
  const rnd = mulberry32(7);
  for (let i = 0; i < img.data.length; i += 4) {
    const v = Math.floor(rnd() * 255);
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
    img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  noiseTile = c;
  return c;
}

const rgba = (hex, a) => { const [r, g, b] = hexToRgb(hex); return `rgba(${r},${g},${b},${a})`; };

function gradientFill(ctx, bg, W, H) {
  const stops = bg.c3 ? [[0, bg.c1], [0.5, bg.c3], [1, bg.c2]] : [[0, bg.c1], [1, bg.c2]];
  if (bg.kind === 'radial') {
    const a = (bg.angle * Math.PI) / 180;
    const cx = W / 2 + Math.sin(a) * W * 0.25, cy = H / 2 - Math.cos(a) * H * 0.25;
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.hypot(W, H) * 0.7);
    stops.forEach(([o, c]) => g.addColorStop(o, c));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    return;
  }
  if (bg.kind === 'mesh') {
    ctx.fillStyle = bg.c1;
    ctx.fillRect(0, 0, W, H);
    const a = (bg.angle * Math.PI) / 180;
    const blobs = [
      [0.5 + 0.38 * Math.cos(a), 0.5 + 0.38 * Math.sin(a), bg.c2],
      [0.5 + 0.42 * Math.cos(a + 2.3), 0.5 + 0.42 * Math.sin(a + 2.3), bg.c3 || mix(bg.c1, bg.c2, 0.5)],
      [0.5 + 0.35 * Math.cos(a + 4.1), 0.5 + 0.35 * Math.sin(a + 4.1), mix(bg.c2, '#FFFFFF', 0.25)],
    ];
    const R = Math.max(W, H) * 0.75;
    for (const [x, y, c] of blobs) {
      const g = ctx.createRadialGradient(x * W, y * H, 0, x * W, y * H, R);
      g.addColorStop(0, rgba(c, 0.95));
      g.addColorStop(1, rgba(c, 0));
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
    }
    return;
  }
  // linear, CSS-style angle (0 = to top, 90 = to right)
  const a = (bg.angle * Math.PI) / 180;
  const dx = Math.sin(a), dy = -Math.cos(a);
  const L = Math.abs(W * dx) + Math.abs(H * dy);
  const g = ctx.createLinearGradient(W / 2 - (dx * L) / 2, H / 2 - (dy * L) / 2, W / 2 + (dx * L) / 2, H / 2 + (dy * L) / 2);
  stops.forEach(([o, c]) => g.addColorStop(o, c));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
}

function patternFill(ctx, bg, W, H) {
  ctx.fillStyle = bg.c1;
  ctx.fillRect(0, 0, W, H);
  const s = bg.pscale || 1;
  ctx.save();
  ctx.fillStyle = bg.pcolor;
  ctx.strokeStyle = bg.pcolor;
  switch (bg.pattern) {
    case 'dots': {
      const step = 36 * s, r = 4.5 * s;
      for (let y = step / 2; y < H + step; y += step) for (let x = step / 2; x < W + step; x += step) { ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); }
      break;
    }
    case 'grid': {
      const step = 54 * s;
      ctx.lineWidth = 1.5 * s;
      ctx.beginPath();
      for (let x = 0; x <= W; x += step) { ctx.moveTo(x, 0); ctx.lineTo(x, H); }
      for (let y = 0; y <= H; y += step) { ctx.moveTo(0, y); ctx.lineTo(W, y); }
      ctx.stroke();
      break;
    }
    case 'lines': {
      const step = 30 * s;
      ctx.lineWidth = 9 * s;
      ctx.beginPath();
      for (let x = -H; x < W + H; x += step) { ctx.moveTo(x, 0); ctx.lineTo(x + H, H); }
      ctx.stroke();
      break;
    }
    case 'checks': {
      const step = 60 * s;
      for (let y = 0, r = 0; y < H; y += step, r++) for (let x = (r % 2) * step; x < W; x += step * 2) ctx.fillRect(x, y, step, step);
      break;
    }
    case 'waves': {
      const step = 40 * s, amp = 10 * s, len = 80 * s;
      ctx.lineWidth = 3 * s;
      for (let y = step / 2; y < H + step; y += step) {
        ctx.beginPath();
        for (let x = 0; x <= W; x += 6) { const yy = y + amp * Math.sin((x / len) * Math.PI * 2); x ? ctx.lineTo(x, yy) : ctx.moveTo(x, yy); }
        ctx.stroke();
      }
      break;
    }
    case 'plus': {
      const step = 56 * s, a = 9 * s;
      ctx.lineWidth = 3 * s;
      ctx.beginPath();
      for (let y = step / 2; y < H + step; y += step) for (let x = step / 2; x < W + step; x += step) { ctx.moveTo(x - a, y); ctx.lineTo(x + a, y); ctx.moveTo(x, y - a); ctx.lineTo(x, y + a); }
      ctx.stroke();
      break;
    }
  }
  ctx.restore();
}

// Blur by drawing small then large: works the same in every browser (Safari has no canvas filter).
const blurCache = new Map();
function blurred(src, sw, sh, blur) {
  const key = `${sw}x${sh}|${blur}`;
  const hit = blurCache.get(src);
  if (hit && hit.key === key) return hit.c;
  const k = 1 / (1 + blur / 3);
  const c = document.createElement('canvas');
  c.width = Math.max(2, Math.round(sw * k * 0.5));
  c.height = Math.max(2, Math.round(sh * k * 0.5));
  const x = c.getContext('2d');
  x.imageSmoothingQuality = 'high';
  x.drawImage(src, 0, 0, c.width, c.height);
  blurCache.set(src, { key, c });
  return c;
}

export function drawBackground(ctx, bg, W, H, assets) {
  if (bg.type === 'gradient') gradientFill(ctx, bg, W, H);
  else if (bg.type === 'pattern') patternFill(ctx, bg, W, H);
  else {
    ctx.fillStyle = bg.c1;
    ctx.fillRect(0, 0, W, H);
  }
  if (bg.type === 'image' && bg.imageId) {
    const a = assets && assets.get(bg.imageId);
    const src = a && (a.img || a.el);
    if (src) {
      const [dw, dh] = coverSize(a.w, a.h, W, H);
      const pic = bg.blur > 0 ? blurred(a.small || src, W, H, bg.blur) : src;
      ctx.save();
      ctx.imageSmoothingQuality = 'high';
      const over = bg.blur > 0 ? 1.06 : 1; // hide soft edges
      ctx.drawImage(pic, (W - dw * over) / 2, (H - dh * over) / 2, dw * over, dh * over);
      ctx.restore();
    }
    if (bg.shade) {
      ctx.fillStyle = bg.shade > 0 ? `rgba(0,0,0,${bg.shade})` : `rgba(255,255,255,${-bg.shade})`;
      ctx.fillRect(0, 0, W, H);
    }
  }
  if (bg.grain) {
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = 'overlay';
    ctx.globalAlpha = luminance(bgAverage(bg)) < 0.2 ? 0.16 : 0.24;
    ctx.fillStyle = ctx.createPattern(getNoise(), 'repeat');
    ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    ctx.restore();
  }
}

/* ================= pictures and videos ================= */
export function coverSize(iw, ih, w, h) { const k = Math.max(w / iw, h / ih); return [iw * k, ih * k]; }
export function containSize(iw, ih, w, h) { const k = Math.min(w / iw, h / ih); return [iw * k, ih * k]; }

function mediaMotion(box, t, w, h, still) {
  if (still) return { iz: 1, ix: 0, iy: 0 };
  if (box.motion === 'zoom') return { iz: 1.03 + 0.07 * (0.5 - 0.5 * Math.cos((2 * Math.PI * t) / 8000)), ix: 0, iy: 0 };
  if (box.motion === 'pan') return { iz: 1.14, ix: 0.05 * w * Math.sin((2 * Math.PI * t) / 9000), iy: 0.03 * h * Math.cos((2 * Math.PI * t) / 9000) };
  return { iz: 1, ix: 0, iy: 0 };
}

// Where a picture sits in its box: [x, y] from 0 to 1 (0.5 = centred) and a zoom of 1 or more.
export const DEFAULT_CROP = [0.5, 0.5, 1];
export function cropOf(box, id) { return (box.crop && box.crop[id]) || DEFAULT_CROP; }
// The picture's drawn size and its centre offset inside a w × h box.
export function placeMedia(a, w, h, fit, crop = DEFAULT_CROP, pad = 0) {
  const [fx, fy, z] = crop;
  const air = 2 * pad * Math.min(w, h);
  let [dw, dh] = fit === 'contain' ? containSize(a.w, a.h, w - air, h - air) : coverSize(a.w, a.h, w, h);
  dw *= z; dh *= z;
  const ox = Math.max(0, dw - w) * (0.5 - fx);
  const oy = Math.max(0, dh - h) * (0.5 - fy);
  return { dw, dh, ox, oy };
}

// A logo in one colour. "auto" keeps its own colours unless part of it would get lost on what is behind it.
function lostOn(a, back) {
  if (!a.lums) {
    const c = document.createElement('canvas');
    c.width = c.height = 48;
    const x = c.getContext('2d', { willReadFrequently: true });
    x.drawImage(a.small || a.img, 0, 0, 48, 48);
    const d = x.getImageData(0, 0, 48, 48).data;
    a.lums = [];
    let clear = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 140) a.lums.push(luminance(rgbToHex([d[i], d[i + 1], d[i + 2]]))); else clear++;
    a.solid = clear < 48 * 48 * 0.02;
  }
  if (a.solid || !a.lums.length) return false;
  const L = luminance(back);
  const lost = a.lums.filter((l) => (Math.max(l, L) + 0.05) / (Math.min(l, L) + 0.05) < 2).length;
  return lost > a.lums.length * 0.1;
}
// logo files, as opposed to pictures ("cut" is a picture with its background taken out)
export const isMark = (a) => !!(a && a.role && a.role !== 'cut');
function tinted(a, tint, back) {
  if (!isMark(a) || !tint || a.kind !== 'image') return null;
  const lost = lostOn(a, back);
  if (a.solid || (tint === 'auto' && !lost)) return null;
  const hex = tint === 'auto' ? (luminance(back) < 0.36 ? '#FFFFFF' : '#141516') : tint;
  a.tints = a.tints || new Map();
  if (!a.tints.has(hex)) {
    if (a.tints.size > 5) a.tints.clear();
    const c = document.createElement('canvas');
    c.width = a.w; c.height = a.h;
    const x = c.getContext('2d');
    x.drawImage(a.img, 0, 0, a.w, a.h);
    x.globalCompositeOperation = 'source-in';
    x.fillStyle = hex;
    x.fillRect(0, 0, a.w, a.h);
    a.tints.set(hex, c);
  }
  return a.tints.get(hex);
}

function drawOne(ctx, a, w, h, fit, m, small, crop, box, back, round) {
  if (!a) return;
  const src = a.kind === 'video' ? a.el : tinted(a, box.tint, back) || (small && a.small) || a.img;
  if (!src) return;
  if (a.kind === 'video' && a.el.readyState < 2) return;
  const { dw, dh, ox, oy } = placeMedia(a, w, h, fit, crop, box.pad);
  ctx.save();
  ctx.translate(w / 2 + m.ix + ox, h / 2 + m.iy + oy);
  ctx.scale(m.iz, m.iz);
  // an ordinary picture standing on a colour gets round corners, like the boxes
  if (round && fit === 'contain' && box.pad && !a.clear && !isMark(a)) { roundRectPath(ctx, -dw / 2, -dh / 2, dw, dh, Math.min(round, dw / 2, dh / 2)); ctx.clip(); }
  ctx.drawImage(src, -dw / 2, -dh / 2, dw, dh);
  ctx.restore();
}

const TRANS = 700;
export function slideState(box, t, still, instant) {
  const n = box.media.length;
  if (n < 2 || still) return { k: 0, next: 0, p: 0 };
  const every = box.show.every * 1000;
  const k = Math.floor(t / every) % n;
  const local = t % every;
  const p = !instant && local > every - TRANS ? easeGlide((local - (every - TRANS)) / TRANS) : 0;
  return { k, next: (k + 1) % n, p };
}

/* ================= text ================= */
const hasLS = typeof CanvasRenderingContext2D !== 'undefined' && 'letterSpacing' in CanvasRenderingContext2D.prototype;
function setLS(ctx, px) { if (hasLS) ctx.letterSpacing = `${px}px`; }
function measure(ctx, s, lsPx) {
  if (!lsPx || hasLS) return ctx.measureText(s).width;
  let w = 0; for (const ch of s) w += ctx.measureText(ch).width;
  return w + lsPx * Math.max(0, [...s].length - 1);
}
function fillSpaced(ctx, s, x, y, lsPx, align) {
  if (!lsPx || hasLS) { ctx.textAlign = align; ctx.fillText(s, x, y); return; }
  const total = measure(ctx, s, lsPx);
  let cx = align === 'center' ? x - total / 2 : align === 'right' ? x - total : x;
  ctx.textAlign = 'left';
  for (const ch of s) { ctx.fillText(ch, cx, y); cx += ctx.measureText(ch).width + lsPx; }
}

function wrap(ctx, text, maxW, lsPx) {
  const out = [];
  for (const para of String(text).split('\n')) {
    const words = para.split(/\s+/).filter(Boolean);
    if (!words.length) { out.push(''); continue; }
    let line = '';
    for (const w of words) {
      const test = line ? line + ' ' + w : w;
      if (measure(ctx, test, lsPx) <= maxW || !line) {
        if (!line && measure(ctx, w, lsPx) > maxW) {
          let part = '';
          for (const ch of w) { if (measure(ctx, part + ch, lsPx) > maxW && part) { out.push(part); part = ch; } else part += ch; }
          line = part;
        } else line = test;
      } else { out.push(line); line = w; }
    }
    if (line) out.push(line);
  }
  return out.length ? out : [''];
}

const COL = { l: 'left', c: 'center', r: 'right' };

// Lays out the text layers of a box. Returns lines to draw and each layer's rectangle (for clicking).
export function layoutText(ctx, box, w, h, boardFont, autoColor) {
  const pad = clamp(Math.min(w, h) * 0.08, 14, 48);
  const maxW = Math.max(10, w - pad * 2);
  const layers = box.layers.filter((l) => l.text.trim() !== '' || box.layers.length === 1);
  let k = 1;
  let plan = null;
  for (let tries = 0; tries < 30; tries++) {
    plan = [];
    let tooWide = false;
    const rows = { t: [], m: [], b: [] };
    for (const l of layers) {
      const size = l.size * k;
      const font = l.font || boardFont;
      ensureFont(font, l.weight, l.italic);
      ctx.font = fontString(font, l.weight, size, l.italic);
      const lsPx = l.ls * size;
      setLS(ctx, lsPx);
      const text = l.upper ? l.text.toUpperCase() : l.text;
      const lines = wrap(ctx, text || ' ', maxW, lsPx);
      for (const ln of lines) if (measure(ctx, ln, lsPx) > maxW + 1) tooWide = true;
      // never break inside a word: shrink until the longest word fits
      for (const word of text.split(/\s+/)) if (word && measure(ctx, word, lsPx) > maxW + 1) tooWide = true;
      const item = { l, size, font, lsPx, lines, height: lines.length * size * l.lh };
      rows[l.pos[0]].push(item);
      plan.push(item);
    }
    // stack height for each row = the tallest of its three columns
    const rowH = {};
    for (const r of ['t', 'm', 'b']) {
      let best = 0;
      for (const c of ['l', 'c', 'r']) {
        const col = rows[r].filter((it) => it.l.pos[1] === c);
        const hh = col.reduce((a, it, i) => a + it.height + (i ? it.size * 0.35 : 0), 0);
        best = Math.max(best, hh);
      }
      rowH[r] = best;
    }
    const used = ['t', 'm', 'b'].filter((r) => rowH[r] > 0);
    const total = used.reduce((a, r) => a + rowH[r], 0) + Math.max(0, used.length - 1) * pad * 0.5;
    if ((total <= h - pad * 2 && !tooWide) || k < 0.2) {
      // place
      const out = [];
      const rects = {};
      for (const r of ['t', 'm', 'b']) {
        for (const c of ['l', 'c', 'r']) {
          const col = rows[r].filter((it) => it.l.pos[1] === c);
          if (!col.length) continue;
          const hh = col.reduce((a, it, i) => a + it.height + (i ? it.size * 0.35 : 0), 0);
          let y = r === 't' ? pad : r === 'b' ? h - pad - hh : (h - hh) / 2;
          const x = c === 'l' ? pad : c === 'r' ? w - pad : w / 2;
          col.forEach((it, i) => {
            if (i) y += it.size * 0.35;
            const top = y;
            const color = it.l.color || autoColor;
            it.lines.forEach((ln) => {
              const base = y + (it.l.lh * it.size - it.size) / 2 + it.size * 0.8;
              out.push({ id: it.l.id, text: ln, x, y: base, font: fontString(it.font, it.l.weight, it.size, it.l.italic), lsPx: it.lsPx, align: COL[c], color, size: it.size });
              y += it.size * it.l.lh;
            });
            let lw = 0;
            ctx.font = fontString(it.font, it.l.weight, it.size, it.l.italic);
            setLS(ctx, it.lsPx);
            for (const ln of it.lines) lw = Math.max(lw, measure(ctx, ln, it.lsPx));
            const rx = c === 'l' ? x : c === 'r' ? x - lw : x - lw / 2;
            rects[it.l.id] = { x: rx, y: top, w: lw, h: y - top };
          });
        }
      }
      setLS(ctx, 0);
      return { lines: out, rects, pad };
    }
    k *= 0.92;
  }
  setLS(ctx, 0);
  return { lines: [], rects: {}, pad };
}

const TEXT_LOOP = 6000;
function drawTextLines(ctx, lay, box, t, still, w) {
  const motion = still ? 'none' : box.motion;
  if (motion === 'marquee') {
    // each piece of text runs as one line across the box
    const seen = new Set();
    for (const ln of lay.lines) {
      if (seen.has(ln.id)) continue;
      seen.add(ln.id);
      const all = lay.lines.filter((x) => x.id === ln.id).map((x) => x.text).join(' ');
      ctx.font = ln.font;
      setLS(ctx, ln.lsPx);
      ctx.fillStyle = ln.color;
      const gapW = ln.size * 1.5;
      const tw = measure(ctx, all, ln.lsPx) + gapW;
      const speed = 90 + ln.size * 0.6;
      let x = -((t / 1000) * speed % tw);
      while (x < w) { fillSpaced(ctx, all, x, ln.y, ln.lsPx, 'left'); x += tw; }
    }
    setLS(ctx, 0);
    return;
  }
  let budget = Infinity;
  if (motion === 'typewriter') {
    const total = lay.lines.reduce((a, l) => a + l.text.length, 0);
    const ph = (t % TEXT_LOOP) / TEXT_LOOP;
    budget = Math.floor(total * clamp(ph / 0.55, 0, 1));
  }
  const order = [...new Set(lay.lines.map((l) => l.id))];
  for (const ln of lay.lines) {
    let s = ln.text;
    if (budget !== Infinity) { s = s.slice(0, Math.max(0, budget)); budget -= ln.text.length; if (!s) continue; }
    ctx.save();
    if (motion === 'rise') {
      const j = order.indexOf(ln.id);
      const ms = t % TEXT_LOOP;
      const p = easeGlide(clamp((ms - j * 220) / 700, 0, 1));
      const out = ms > TEXT_LOOP - 500 ? 1 - (ms - (TEXT_LOOP - 500)) / 500 : 1;
      ctx.globalAlpha *= p * out;
      ctx.translate(0, (1 - p) * ln.size * 0.6);
    }
    ctx.font = ln.font;
    setLS(ctx, ln.lsPx);
    ctx.fillStyle = ln.color;
    ctx.textBaseline = 'alphabetic';
    fillSpaced(ctx, s, ln.x, ln.y, ln.lsPx, ln.align);
    ctx.restore();
  }
  setLS(ctx, 0);
}

/* ================= one box ================= */
// Draws a box's content into (0,0,w,h); the caller clips to the rounded box. Returns the text layout.
// The shade a look puts behind a caption: even behind all the words, then fading out over the picture.
// Black on a picture that fills its box; the box's own colour where the picture stands on one.
function captionShade(ctx, lay, w, h, fill) {
  const top = Math.min(...lay.lines.map((l) => l.y - l.size)), bottom = Math.max(...lay.lines.map((l) => l.y + l.size * 0.35));
  const up = (top + bottom) / 2 > h / 2; // words low in the box: the shade rises from the bottom edge
  const reach = Math.min(1, Math.max(0, up ? h - top : bottom) / h), fade = Math.min(1, reach + 0.25);
  const L = fill ? luminance(fill) : 0;
  const strength = !fill ? 0.62 : L > 0.3 || L < 0.1 ? 0.86 : 1; // a middling colour leaves the words no room to spare
  const g = ctx.createLinearGradient(0, up ? h : 0, 0, up ? 0 : h);
  const c = fill || '#000000';
  g.addColorStop(0, rgba(c, strength));
  g.addColorStop(reach, rgba(c, strength));
  if (fade > reach) g.addColorStop(fade, rgba(c, 0));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
}

export function drawBoxContent(ctx, S, box, w, h, assets, colors, { t = 0, still = false, instant = false, small = false, showIndex = null } = {}) {
  const fill = fillOf(box, colors);
  let autoInk = colors.ink;
  const back = fill || bgAverage(S.bg);
  if (box.type === 'media') {
    const round = S.radius * 0.6;
    if (fill && (box.fit === 'contain' || box.media.some((id) => assets.get(id)?.clear))) { ctx.fillStyle = fill; ctx.fillRect(0, 0, w, h); }
    const m = mediaMotion(box, t, w, h, still || instant);
    const st = showIndex != null ? { k: showIndex, next: showIndex, p: 0 } : slideState(box, t, still, instant);
    const cur = assets.get(box.media[st.k]);
    const nxt = assets.get(box.media[st.next]);
    const cc = cropOf(box, box.media[st.k]), cn = cropOf(box, box.media[st.next]);
    if (!st.p) drawOne(ctx, cur, w, h, box.fit, m, small, cc, box, back, round);
    else if (box.show.mode === 'fade') {
      drawOne(ctx, cur, w, h, box.fit, m, small, cc, box, back, round);
      ctx.save(); ctx.globalAlpha = st.p; drawOne(ctx, nxt, w, h, box.fit, m, small, cn, box, back, round); ctx.restore();
    } else {
      const vertical = box.show.mode === 'scroll';
      const ox = vertical ? 0 : -st.p * w, oy = vertical ? -st.p * h : 0;
      ctx.save(); ctx.translate(ox, oy); drawOne(ctx, cur, w, h, box.fit, m, small, cc, box, back, round); ctx.restore();
      ctx.save(); ctx.translate(ox + (vertical ? 0 : w), oy + (vertical ? h : 0)); drawOne(ctx, nxt, w, h, box.fit, m, small, cn, box, back, round); ctx.restore();
    }
    if (!box.layers.length) return null;
    autoInk = box.fit === 'contain' && box.pad && fill && !box.scrim ? inkOn(fill) : '#FFFFFF';
  } else if (box.swatches && S.brand && S.brand.colors.length) {
    // stripes along the longer side; the edges are rounded up so no line shows between them
    const cs = S.brand.colors, n = cs.length, across = w >= h;
    cs.forEach((c, i) => {
      ctx.fillStyle = c;
      const a = Math.floor(((across ? w : h) * i) / n), b = Math.ceil(((across ? w : h) * (i + 1)) / n);
      if (across) ctx.fillRect(a, 0, b - a, h); else ctx.fillRect(0, a, w, b - a);
    });
    autoInk = inkOn(cs[0]);
  } else if (fill) {
    ctx.fillStyle = fill;
    ctx.fillRect(0, 0, w, h);
    autoInk = inkOn(fill);
  }
  if (box.type === 'widget') { drawWidget(ctx, S, box, w, h, assets, autoInk, small); return null; }
  const lay = layoutText(ctx, box, w, h, S.font, autoInk);
  if (box.type === 'media' && box.scrim && box.shade === 'full' && lay.lines.length) captionShade(ctx, lay, w, h, box.fit === 'contain' ? fill : null);
  else if (box.type === 'media' && box.scrim && lay.lines.length) {
    const ys = lay.lines.map((l) => l.y);
    const top = Math.min(...ys), bottom = Math.max(...ys);
    const mid = (top + bottom) / 2;
    const fromBottom = mid > h / 2;
    const g = ctx.createLinearGradient(0, fromBottom ? h : 0, 0, fromBottom ? Math.max(0, top - h * 0.25) : Math.min(h, bottom + h * 0.25));
    g.addColorStop(0, 'rgba(0,0,0,0.62)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  }
  drawTextLines(ctx, lay, box, t, still || instant, w);
  return lay;
}

export function roundRectPath(ctx, x, y, w, h, r) {
  r = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// The whole board, for downloads. t = ms of motion; introT = ms since the intro began (null = settled).
// For moving downloads: the background and every box that never changes are drawn once, at full size,
// so each frame only redraws what moves. That keeps frames fast and the intro smooth.
export function buildCache(S, assets, scale) {
  const g = geometry(S);
  const colors = boardInk(S.bg);
  const make = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w * scale)); c.height = Math.max(1, Math.round(h * scale)); return c; };
  const bg = make(g.W, g.H);
  const bx = bg.getContext('2d');
  bx.setTransform(bg.width / g.W, 0, 0, bg.height / g.H, 0, 0);
  bx.imageSmoothingQuality = 'high';
  drawBackground(bx, S.bg, g.W, g.H, assets);
  const boxes = new Map();
  for (const box of boardBoxes(S)) {
    const p = S.placement[box.id];
    if (!p || boxIsLive(box, assets)) continue;
    const r = g.rect(p);
    const c = make(r.w, r.h);
    const x = c.getContext('2d');
    x.setTransform(c.width / r.w, 0, 0, c.height / r.h, 0, 0);
    x.imageSmoothingQuality = 'high';
    roundRectPath(x, 0, 0, r.w, r.h, g.radius);
    x.clip();
    drawBoxContent(x, S, box, r.w, r.h, assets, colors, { t: 0, still: true });
    boxes.set(box.id, c);
  }
  return { bg, boxes, free() { bg.width = bg.height = 0; for (const c of boxes.values()) c.width = c.height = 0; } };
}

export function drawBoard(ctx, S, assets, { scale = 1, t = 0, introT = null, still = false, cache = null } = {}) {
  const g = geometry(S);
  const colors = boardInk(S.bg);
  ctx.save();
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  if (cache) ctx.drawImage(cache.bg, 0, 0, g.W, g.H);
  else drawBackground(ctx, S.bg, g.W, g.H, assets);
  const boxes = boardBoxes(S).filter((b) => S.placement[b.id]);
  const from = S.intro === 'assemble' && introT != null ? assembleFrom(S, g) : null;
  boxes.forEach((box, i) => {
    const r = g.rect(S.placement[box.id]);
    const it = introAt(S.intro, i, boxes.length, r, g, introT, from && from.get(box.id));
    const bm = boxMotionAt(box, t, still);
    if (it.a <= 0) return;
    ctx.save();
    ctx.globalAlpha = it.a;
    ctx.translate(r.x + r.w / 2 + it.dx + bm.dx, r.y + r.h / 2 + it.dy + bm.dy);
    ctx.scale(it.s * bm.s, it.s * bm.s);
    ctx.translate(-r.w / 2, -r.h / 2);
    const cached = cache && cache.boxes.get(box.id);
    if (cached) ctx.drawImage(cached, 0, 0, r.w, r.h);
    else {
      roundRectPath(ctx, 0, 0, r.w, r.h, g.radius);
      ctx.clip();
      drawBoxContent(ctx, S, box, r.w, r.h, assets, colors, { t, still });
    }
    ctx.restore();
  });
  ctx.restore();
}
