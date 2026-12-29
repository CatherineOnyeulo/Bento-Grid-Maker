// Draws the stat widgets. Called by drawBoxContent, so the screen, pictures, GIFs and videos all match.
import { clamp, hexToRgb } from './util.js';
import { fontString, ensureFont } from './fonts.js';
import { inkOn, placeMedia } from './draw.js';
import { numberIn } from './widgetdata.js';

const rgba = (hex, a) => `rgba(${hexToRgb(hex).join(',')},${a})`;
const SOFT = 0.72; // labels: quieter than the figure, still easy to read
const QUIET = 0.2; // marks that are only context
const TRACK = 0.13;
const LINE = 1.18;

// Widgets use the board font in weights 500 and 600; fonts.js waits for both before a download.

/* ---------- text helpers ---------- */
function use(ctx, font, weight, size) {
  ensureFont(font, weight);
  ctx.font = fontString(font, weight, size);
}
function widthOf(ctx, font, weight, size, text) { use(ctx, font, weight, size); return ctx.measureText(text).width; }
function capOf(ctx, font, weight, size) {
  use(ctx, font, weight, size);
  return ctx.measureText('H0').actualBoundingBoxAscent || size * 0.72;
}
// The biggest size (up to `size`) at which every text fits the width.
function sizeFor(ctx, font, weight, texts, size, maxW, min = 11) {
  let s = size;
  for (const t of texts) { const w = widthOf(ctx, font, weight, s, t); if (w > maxW) s *= maxW / w; }
  return Math.max(min, s);
}
function cut(ctx, text, maxW) {
  if (ctx.measureText(text).width <= maxW) return text;
  let s = text;
  while (s.length > 1 && ctx.measureText(`${s}…`).width > maxW) s = s.slice(0, -1);
  return `${s.trimEnd()}…`;
}
// Wraps a label; shrinks a little before it cuts.
function wrapLabel(ctx, font, weight, text, size, maxW, maxLines) {
  const words = String(text || '').trim().split(/\s+/).filter(Boolean);
  if (!words.length) return { lines: [], size, h: 0, w: 0 };
  let s = size, lines = [];
  for (let i = 0; i < 12; i++) {
    use(ctx, font, weight, s);
    lines = [];
    let line = '';
    for (const word of words) {
      const test = line ? `${line} ${word}` : word;
      if (!line || ctx.measureText(test).width <= maxW) line = test; else { lines.push(line); line = word; }
    }
    lines.push(line);
    if (lines.length <= maxLines && lines.every((l) => ctx.measureText(l).width <= maxW)) break;
    if (s * 0.94 < Math.max(13, size * 0.6)) break;
    s *= 0.94;
  }
  if (lines.length > maxLines) lines = [...lines.slice(0, maxLines - 1), lines.slice(maxLines - 1).join(' ')];
  lines = lines.map((l) => cut(ctx, l, maxW));
  return { lines, size: s, h: lines.length * s * LINE, w: Math.max(...lines.map((l) => ctx.measureText(l).width)) };
}
function drawLabel(ctx, font, weight, lab, x, top, color, align = 'left') {
  if (!lab.lines.length) return;
  use(ctx, font, weight, lab.size);
  ctx.fillStyle = color;
  ctx.textAlign = align;
  lab.lines.forEach((l, i) => ctx.fillText(l, x, top + i * lab.size * LINE + lab.size * 0.9));
}

/* ---------- shapes ---------- */
function pill(ctx, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
function barShape(ctx, x, y, w, h, r) {
  r = Math.min(r, w / 2, h); // round on top, flat where it stands on zero
  ctx.beginPath();
  ctx.moveTo(x, y + h);
  ctx.lineTo(x, y + r);
  ctx.arcTo(x, y, x + r, y, r);
  ctx.lineTo(x + w - r, y);
  ctx.arcTo(x + w, y, x + w, y + r, r);
  ctx.lineTo(x + w, y + h);
  ctx.closePath();
}

/* ---------- the five widgets ---------- */
function ring(ctx, wd, e) {
  const { w, h, pad, font, ink, accent, labelSize } = e;
  const side = w > h * 1.35 && wd.label.trim();
  let d, cx, cy;
  if (side) {
    d = Math.min(h - pad * 2, w * 0.5);
    cx = pad + d / 2; cy = h / 2;
    const x = pad + d + pad;
    const lab = wrapLabel(ctx, font, 500, wd.label, labelSize * 1.3, w - x - pad, 3);
    drawLabel(ctx, font, 500, lab, x, cy - lab.h / 2, rgba(ink, SOFT));
  } else {
    const lab = wrapLabel(ctx, font, 500, wd.label, labelSize, w - pad * 2, 2);
    const gap = lab.h ? labelSize * 0.55 : 0;
    d = Math.max(20, Math.min(w - pad * 2, h - pad * 2 - lab.h - gap));
    const top = (h - d - gap - lab.h) / 2;
    cx = w / 2; cy = top + d / 2;
    drawLabel(ctx, font, 500, lab, cx, top + d + gap, rgba(ink, SOFT), 'center');
  }
  const line = d * 0.115, r = (d - line) / 2;
  ctx.lineWidth = line;
  ctx.strokeStyle = rgba(ink, TRACK);
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
  if (wd.value > 0) {
    const from = -Math.PI / 2, full = (Math.PI * 2 * wd.value) / 100;
    ctx.strokeStyle = accent;
    ctx.beginPath();
    if (wd.value >= 100) ctx.arc(cx, cy, r, 0, Math.PI * 2);
    else {
      // the round ends sit inside the arc, so the ring never shows more than the number says
      const cap = line / 2 / r;
      if (full > cap * 2) { ctx.lineCap = 'round'; ctx.arc(cx, cy, r, from + cap, from + full - cap); } else { ctx.lineCap = 'butt'; ctx.arc(cx, cy, r, from, from + full); }
    }
    ctx.stroke();
  }
  const text = `${wd.value}%`;
  const size = sizeFor(ctx, font, 600, [text], d * 0.27, (d - line * 2) * 0.8);
  const cap = capOf(ctx, font, 600, size);
  ctx.fillStyle = ink;
  ctx.textAlign = 'center';
  ctx.fillText(text, cx, cy + cap / 2);
}

// The way the change goes, read from its sign. An arrow says it too, so it never depends on colour.
const signOf = (t) => (/^\s*\+/.test(t) ? 1 : /^\s*[-−–]/.test(t) ? -1 : 0);
function changePill(ctx, font, text, size, maxW) {
  const dir = signOf(text);
  const padX = size * 0.62, arrow = dir ? size * 0.72 : 0, gap = dir ? size * 0.42 : 0;
  const s = sizeFor(ctx, font, 600, [text], size, maxW - padX * 2 - arrow - gap);
  const tw = widthOf(ctx, font, 600, s, text);
  return { text, dir, size: s, padX, arrow, gap, w: tw + padX * 2 + arrow + gap, h: size * 1.6 };
}
function drawChange(ctx, font, p, x, y, e) {
  const { ink, accent, accentSet } = e;
  ctx.fillStyle = accentSet ? accent : rgba(ink, 0.1);
  pill(ctx, x, y, p.w, p.h, p.h / 2);
  ctx.fill();
  const on = accentSet ? inkOn(accent) : ink;
  const cy = y + p.h / 2;
  let tx = x + p.padX;
  if (p.dir) {
    const a = p.arrow, x0 = tx, x1 = tx + a, up = p.dir > 0;
    const y0 = up ? cy + a / 2 : cy - a / 2, y1 = up ? cy - a / 2 : cy + a / 2;
    ctx.strokeStyle = on;
    ctx.lineWidth = Math.max(1.5, a * 0.17);
    ctx.lineCap = ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(x0, y0); ctx.lineTo(x1, y1);
    ctx.moveTo(x0 + a * 0.25, y1); ctx.lineTo(x1, y1); ctx.lineTo(x1, y1 + (y0 - y1) * 0.75);
    ctx.stroke();
    tx += a + p.gap;
  }
  const cap = capOf(ctx, font, 600, p.size);
  ctx.fillStyle = on;
  ctx.textAlign = 'left';
  ctx.fillText(p.text, tx, cy + cap / 2);
}
function number(ctx, wd, e) {
  const { w, h, pad, font, ink, labelSize } = e;
  const maxW = w - pad * 2;
  const lab = wrapLabel(ctx, font, 500, wd.label, labelSize, maxW, 2);
  const labGap = lab.h ? labelSize * 0.8 : 0;
  const room = h - pad * 2 - lab.h - labGap;
  const value = wd.value.trim(), change = wd.change.trim();
  const capK = capOf(ctx, font, 600, 100) / 100;
  const top = Math.min(w, h) * 0.66; // room to breathe in big boxes
  const sizeIn = (rw, rh) => sizeFor(ctx, font, 600, [value || ' '], Math.min(top, rh / capK), rw, 8);
  let size, p = null, beside = false;
  if (change) {
    p = changePill(ctx, font, change, labelSize * 1.12, maxW);
    const gap = labelSize * 0.7;
    const one = maxW - p.w - gap > 20 ? sizeIn(maxW - p.w - gap, room) : 0;
    const two = sizeIn(maxW, Math.max(10, room - p.h - gap));
    beside = !!value && one >= two;
    size = beside ? one : two;
    const base = h - pad - lab.h - labGap;
    if (beside) drawChange(ctx, font, p, pad + widthOf(ctx, font, 600, size, value) + gap, base - p.h, e);
    else drawChange(ctx, font, p, pad, pad, e);
  } else size = sizeIn(maxW, room);
  use(ctx, font, 600, size);
  ctx.fillStyle = ink;
  ctx.textAlign = 'left';
  ctx.fillText(value, pad - size * 0.03, h - pad - lab.h - labGap);
  drawLabel(ctx, font, 500, lab, pad, h - pad - lab.h, rgba(ink, SOFT));
}

function bars(ctx, wd, e) {
  const { w, h, pad, font, ink, accent, labelSize } = e;
  const maxW = w - pad * 2;
  const lab = wrapLabel(ctx, font, 600, wd.label, labelSize, maxW, 2);
  drawLabel(ctx, font, 600, lab, pad, pad, ink);
  const n = wd.bars.length;
  const step = maxW / (n - 0.28), bw = step * 0.72;
  const slot = step * 0.94;
  const small = labelSize * 0.8;
  const names = wd.bars.map((b) => b.label.trim()), values = wd.bars.map((b) => b.value.trim());
  const nameSize = sizeFor(ctx, font, 500, names, small, slot, 10);
  const valueSize = sizeFor(ctx, font, 600, values, small, slot, 4); // a number shrinks to fit; it is never cut short
  const nameH = names.some(Boolean) ? nameSize * 1.5 : 0;
  const base = h - pad - nameH;
  const topY = pad + (lab.h ? lab.h + labelSize * 0.5 : 0) + valueSize * 1.35;
  const room = Math.max(4, base - topY);
  const nums = wd.bars.map((b) => numberIn(b.value) || 0);
  const max = Math.max(...nums, 0) || 1;
  wd.bars.forEach((b, i) => {
    const x = pad + i * step, cx = x + bw / 2;
    const bh = (nums[i] / max) * room; // every bar starts at zero
    const main = wd.hi < 0 || wd.hi === i;
    if (bh > 0) { ctx.fillStyle = main ? accent : rgba(ink, QUIET); barShape(ctx, x, base - bh, bw, bh, Math.min(bw * 0.2, 14)); ctx.fill(); }
    ctx.textAlign = 'center';
    // the first and last words may be wider than their bar: keep them inside the box
    const at = (tw) => clamp(cx, pad + tw / 2, w - pad - tw / 2);
    use(ctx, font, 600, valueSize);
    let t = values[i];
    ctx.fillStyle = main ? ink : rgba(ink, SOFT);
    ctx.fillText(t, at(ctx.measureText(t).width), base - bh - valueSize * 0.42);
    use(ctx, font, 500, nameSize);
    t = cut(ctx, names[i], slot);
    ctx.fillStyle = main ? ink : rgba(ink, SOFT);
    ctx.fillText(t, at(ctx.measureText(t).width), h - pad - nameSize * 0.15);
  });
  ctx.fillStyle = rgba(ink, QUIET);
  ctx.fillRect(pad, base, maxW, Math.max(1, labelSize * 0.05));
}

function avatars(ctx, wd, e) {
  const { w, h, pad, font, ink, accent, accentSet, labelSize, assets, small } = e;
  const maxW = w - pad * 2;
  const lab = wrapLabel(ctx, font, 500, wd.label, labelSize, maxW, 2);
  const gap = lab.h ? labelSize * 0.7 : 0;
  const more = wd.more.trim();
  const pics = wd.pics.length ? wd.pics : [null, null, null]; // plain circles until pictures are chosen
  const n = pics.length + (more ? 1 : 0);
  const step = 0.72; // how much of each circle shows before the next begins
  const d = Math.max(8, Math.min(h - pad * 2 - lab.h - gap, maxW / (1 + (n - 1) * step), Math.min(w, h) * 0.72));
  const r = d / 2, y = h - pad - lab.h - gap - r, edge = Math.max(2, d * 0.05);
  const xAt = (i) => pad + r + i * d * step;
  for (let i = 0; i < n; i++) {
    const x = xAt(i);
    ctx.save();
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.clip();
    // leave a clean gap where the next circle sits on top (works with any fill, or none)
    if (i < n - 1) { ctx.beginPath(); ctx.rect(0, 0, w, h); ctx.arc(xAt(i + 1), y, r + edge, 0, Math.PI * 2); ctx.clip('evenodd'); }
    if (i < pics.length) {
      const a = pics[i] && assets.get(pics[i]);
      const src = a && ((small && a.small) || a.img);
      if (src) {
        if (a.clear) { ctx.fillStyle = accentSet ? accent : rgba(ink, 0.12); ctx.fillRect(x - r, y - r, d, d); }
        const { dw, dh, ox, oy } = placeMedia(a, d, d, 'cover');
        ctx.drawImage(src, x + ox - dw / 2, y + oy - dh / 2, dw, dh);
      } else { ctx.fillStyle = rgba(ink, 0.12 + i * 0.05); ctx.fillRect(x - r, y - r, d, d); }
    } else {
      ctx.fillStyle = accentSet ? accent : ink;
      ctx.fillRect(x - r, y - r, d, d);
      const size = sizeFor(ctx, font, 600, [more], d * 0.34, d * 0.72, 6);
      const cap = capOf(ctx, font, 600, size);
      ctx.fillStyle = inkOn(accentSet ? accent : ink);
      ctx.textAlign = 'center';
      ctx.fillText(more, x, y + cap / 2);
    }
    ctx.restore();
  }
  drawLabel(ctx, font, 500, lab, pad, h - pad - lab.h, rgba(ink, SOFT));
}

function tags(ctx, wd, e) {
  const { w, h, pad, font, ink, accent, accentSet, labelSize } = e;
  const maxW = w - pad * 2;
  const lab = wrapLabel(ctx, font, 600, wd.label, labelSize, maxW, 2);
  drawLabel(ctx, font, 600, lab, pad, pad, ink);
  if (!wd.tags.length) return;
  const room = h - pad * 2 - (lab.h ? lab.h + labelSize * 0.5 : 0);
  let size = labelSize * 1.15, rows, m;
  for (let i = 0; i < 40; i++) {
    m = { padX: size * 0.75, h: size * 1.8, gap: size * 0.35 };
    use(ctx, font, 500, size);
    rows = [[]];
    let x = 0, wide = false;
    for (const t of wd.tags) {
      const tw = ctx.measureText(t).width + m.padX * 2;
      if (tw > maxW) wide = true;
      if (x && x + tw > maxW) { rows.push([]); x = 0; }
      rows[rows.length - 1].push({ t, x, w: Math.min(tw, maxW) });
      x += tw + m.gap;
    }
    if ((!wide && rows.length * (m.h + m.gap) - m.gap <= room) || size < 7) break;
    size *= 0.94;
  }
  let y = h - pad - (rows.length * (m.h + m.gap) - m.gap);
  const cap = capOf(ctx, font, 500, size);
  ctx.textAlign = 'left';
  for (const row of rows) {
    for (const p of row) {
      ctx.fillStyle = accentSet ? accent : rgba(ink, 0.1);
      pill(ctx, pad + p.x, y, p.w, m.h, m.h / 2);
      ctx.fill();
      ctx.fillStyle = accentSet ? inkOn(accent) : ink;
      ctx.fillText(cut(ctx, p.t, p.w - m.padX * 2 + 1), pad + p.x + m.padX, y + m.h / 2 + cap / 2);
    }
    y += m.h + m.gap;
  }
}

const DRAW = { ring, number, bars, avatars, tags };

// Draws a widget into (0,0,w,h). The box fill is already there; `autoInk` reads well on it.
export function drawWidget(ctx, S, box, w, h, assets, autoInk, small) {
  const wd = box.widget;
  const fn = wd && DRAW[wd.kind];
  if (!fn) return;
  const side = Math.min(w, h);
  const ink = wd.ink || autoInk;
  ctx.save();
  ctx.textBaseline = 'alphabetic';
  fn(ctx, wd, {
    w, h, font: S.font, ink, accent: wd.accent || ink, accentSet: !!wd.accent, assets, small,
    pad: clamp(side * 0.08, 14, 48), // the same edge as text boxes, so they line up
    labelSize: clamp(side * 0.105, 18, 40),
  });
  ctx.restore();
}
