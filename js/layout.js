// The layout engine: turns boxes into grid places that fill the board with no holes.
// Boxes the user resized ("pins") keep their place; the rest are packed around them.
import { SIZES, LIMITS } from './store.js';
import { mulberry32 } from './util.js';
import { isDesigned, computeDesigned } from './designed.js';

export const padFor = (gap) => Math.round(24 + gap * 0.75);

export function autoRows(C, W, H, gap, n) {
  const pad = padFor(gap);
  const cw = (W - 2 * pad - (C - 1) * gap) / C;
  let R = Math.max(2, Math.round((H - 2 * pad + gap) / (cw + gap)));
  if (C * R < n) R = Math.ceil(n / C);
  return Math.min(R, LIMITS.rows[1]);
}

// Pixel geometry for the board, in base (1×) pixels.
export function geometry(S, grid = S.grid) {
  const [W, H] = SIZES[S.aspect];
  const gap = S.gap;
  const pad = padFor(gap);
  const C = grid.C, R = grid.R;
  const cw = (W - 2 * pad - (C - 1) * gap) / C;
  const ch = (H - 2 * pad - (R - 1) * gap) / R;
  const rect = (p) => ({
    x: pad + p[0] * (cw + gap),
    y: pad + p[1] * (ch + gap),
    w: p[2] * cw + (p[2] - 1) * gap,
    h: p[3] * ch + (p[3] - 1) * gap,
  });
  // board point -> cell edge index (for snapping while resizing)
  const colAt = (x) => Math.round((x - pad + gap / 2) / (cw + gap));
  const rowAt = (y) => Math.round((y - pad + gap / 2) / (ch + gap));
  const cellAt = (x, y) => [Math.floor((x - pad + gap / 2) / (cw + gap)), Math.floor((y - pad + gap / 2) / (ch + gap))];
  return { W, H, gap, pad, C, R, cw, ch, rect, colAt, rowAt, cellAt, radius: S.radius };
}

export function boardBoxes(S) {
  const byId = new Map(S.boxes.map((b) => [b.id, b]));
  return S.order.map((id) => byId.get(id)).filter(Boolean);
}

export function mediaOf(S, box) {
  if (!box || box.type !== 'media') return null;
  return S.library.find((m) => m.id === box.media[0]) || null;
}

export const LAYOUT_INFO = {
  rows: 'Rows',
  staggered: 'Staggered',
  showcase: 'Showcase',
  fit: 'Fit to pictures',
  mosaic: 'Mosaic',
  columns: 'Columns',
  hero: 'One big',
  spotlight: 'Spotlight',
  banner: 'Banner',
  split: 'Split',
  even: 'Even grid',
  stagger: 'Zigzag',
};

function aspectOf(S, box) {
  const m = mediaOf(S, box);
  return m ? (m.w || 1) / (m.h || 1) : 1;
}

function want(S, box, i, C, R, rnd, first) {
  if (box.type !== 'media') return (box.span || [Math.min(2, C), 1]).slice();
  const a = aspectOf(S, box);
  const fit = () => (a < 0.8 ? [1, 2] : a > 1.3 ? [2, 1] : i === first ? [2, 2] : [1, 1]);
  switch (S.layout) {
    case 'mosaic': {
      const P = [[2, 2], [1, 1], [1, 2], [2, 1], [1, 1], [2, 1], [1, 2], [1, 1]];
      return P[Math.floor(rnd() * P.length)].slice();
    }
    case 'columns': return [1, a < 0.9 ? 2 : 1];
    case 'hero': return i === first ? [Math.max(2, Math.round(C * 0.6)), Math.max(2, Math.round(R * 0.5))] : [1, 1];
    case 'even': return [1, 1];
    case 'stagger': return i % 2 ? [1, 2] : [2, 1];
    case 'spotlight': case 'banner': case 'split': return i === first ? [1, 1] : a < 0.8 ? [1, 2] : a > 1.3 ? [2, 1] : [1, 1];
    default: return fit();
  }
}

// a fixed place for the first picture in some layouts
function anchorFor(layout, C, R) {
  if (layout === 'spotlight') {
    const w = C >= 4 ? C - 2 : Math.max(1, C - 1), h = R >= 4 ? R - 2 : Math.max(1, R - 1);
    return [Math.floor((C - w) / 2), Math.floor((R - h) / 2), w, h];
  }
  if (layout === 'banner') return [0, 0, C, Math.max(1, Math.round(R * 0.36))];
  if (layout === 'split') return [0, 0, Math.ceil(C / 2), R];
  return null;
}

function shape(S, box) {
  if (box.type !== 'media') { const s = box.span || [2, 1]; return s[0] > s[1] ? 'wide' : s[1] > s[0] ? 'tall' : 'square'; }
  const a = aspectOf(S, box);
  return a < 0.8 ? 'tall' : a > 1.3 ? 'wide' : 'square';
}

function grow(S, spans, boxes, fixed, budget, C, R, start, cap) {
  const s = spans.map((x) => x.slice());
  let left = budget;
  let progress = true;
  const n = s.length;
  while (left > 0 && progress) {
    progress = false;
    for (let k = 0; k < n && left > 0; k++) {
      const i = (start + k) % n;
      if (fixed[i]) continue;
      const box = boxes[i];
      const [w, h] = s[i];
      const kind = shape(S, box);
      const tryW = kind === 'wide' ? true : kind === 'tall' ? false : w <= h;
      const maxH = box.type !== 'media' ? Math.max(2, (box.span || [1, 1])[1]) : R;
      const opts = tryW ? [[w + 1, h], [w, h + 1]] : [[w, h + 1], [w + 1, h]];
      for (const [nw, nh] of opts) {
        const cost = nw * nh - w * h;
        if (nw > C || nh > maxH || cost > left || nw * nh > cap) continue;
        if (kind === 'tall' && nw > nh) continue;
        if (kind === 'wide' && nh > nw) continue;
        s[i] = [nw, nh];
        left -= cost;
        progress = true;
        break;
      }
    }
  }
  return s;
}

function packAndFill(spans, fixed, C, R) {
  const occ = new Int16Array(C * R).fill(-1);
  const rects = spans.map(() => null);
  const locked = spans.map(() => false);
  const free = (c, r, w, h) => {
    if (c < 0 || r < 0 || c + w > C || r + h > R) return false;
    for (let y = r; y < r + h; y++) for (let x = c; x < c + w; x++) if (occ[y * C + x] !== -1) return false;
    return true;
  };
  const mark = (c, r, w, h, id) => { for (let y = r; y < r + h; y++) for (let x = c; x < c + w; x++) occ[y * C + x] = id; };

  fixed.forEach((f, i) => {
    if (!f) return;
    const [c, r, w, h] = f;
    if (free(c, r, w, h)) { mark(c, r, w, h, i); rects[i] = f.slice(); locked[i] = true; }
  });
  let dropped = 0;
  let cursor = 0;
  spans.forEach(([w, h], i) => {
    if (locked[i]) return;
    while (cursor < C * R && occ[cursor] !== -1) cursor++;
    if (cursor >= C * R) { dropped++; return; }
    // try the cursor first, then any free cell (pinned boxes can leave gaps that the cursor skips)
    const tryAt = (c, r) => {
      for (let hh = h; hh >= 1; hh--) for (let ww = w; ww >= 1; ww--) if (free(c, r, ww, hh)) { mark(c, r, ww, hh, i); rects[i] = [c, r, ww, hh]; return true; }
      return false;
    };
    if (tryAt(cursor % C, Math.floor(cursor / C))) return;
    for (let cell = cursor; cell < C * R; cell++) if (occ[cell] === -1 && tryAt(cell % C, Math.floor(cell / C))) return;
    dropped++;
  });

  // fill holes by stretching a neighbouring box that was not resized by hand
  let changed = true;
  while (changed) {
    changed = false;
    for (let cell = 0; cell < C * R; cell++) {
      if (occ[cell] !== -1) continue;
      const c = cell % C, r = Math.floor(cell / C);
      const tries = [];
      if (c > 0) tries.push([occ[cell - 1], 'right']);
      if (r > 0) tries.push([occ[cell - C], 'down']);
      if (c < C - 1) tries.push([occ[cell + 1], 'left']);
      if (r < R - 1) tries.push([occ[cell + C], 'up']);
      for (const [id, dir] of tries) {
        if (id < 0 || !rects[id] || locked[id]) continue;
        const [x, y, w, h] = rects[id];
        let nr = null;
        if (dir === 'right' && x + w < C) nr = [x, y, w + 1, h];
        if (dir === 'down' && y + h < R) nr = [x, y, w, h + 1];
        if (dir === 'left' && x > 0) nr = [x - 1, y, w + 1, h];
        if (dir === 'up' && y > 0) nr = [x, y - 1, w, h + 1];
        if (!nr) continue;
        let ok = true;
        for (let yy = nr[1]; yy < nr[1] + nr[3] && ok; yy++) {
          for (let xx = nr[0]; xx < nr[0] + nr[2]; xx++) {
            const o = occ[yy * C + xx];
            if (o !== -1 && o !== id) { ok = false; break; }
          }
        }
        if (!ok) continue;
        rects[id] = nr;
        mark(nr[0], nr[1], nr[2], nr[3], id);
        changed = true;
        break;
      }
    }
  }
  let holes = 0;
  for (let i = 0; i < occ.length; i++) if (occ[i] === -1) holes++;
  return { rects, holes, dropped };
}

// Returns { grid:{C,R}, placement:{id:[c,r,w,h]}, pins }. `pins` overrides S.pins (used while resizing).
// Every box always gets a place. When space runs out, the other boxes shrink first, then rows are added
// (if rows are automatic), then the oldest hand-made sizes give way, and last the newest one.
export function computePlacement(S, pins = S.pins) {
  const boxes = boardBoxes(S);
  if (isDesigned(S.layout)) return computeDesigned(S, boxes, pins);
  const [W, H] = SIZES[S.aspect];
  const C = S.cols;
  let R = S.rows || autoRows(C, W, H, S.gap, boxes.length);
  if (!boxes.length) return { grid: { C, R }, placement: {}, pins: {} };

  const tryR = (R, pins, tight = false) => {
    const T = C * R;
    const rnd = mulberry32(S.seed * 7919 + C * 31 + R);
    const first = boxes.findIndex((b) => b.type === 'media');
    const fixed = boxes.map((b) => (pins[b.id] ? clampRect(pins[b.id], C, R) : null));
    const anchor = anchorFor(S.layout, C, R);
    if (!tight && anchor && first >= 0 && !fixed[first] && !overlapsAny(anchor, fixed)) fixed[first] = anchor;
    let spans = boxes.map((b, i) => {
      if (fixed[i]) return [fixed[i][2], fixed[i][3]];
      if (tight) return [1, 1];
      const [w, h] = want(S, b, i, C, R, rnd, first);
      return [Math.min(w, C), Math.min(h, R)];
    });
    const area = (ss) => ss.reduce((a, [w, h]) => a + w * h, 0);
    while (area(spans) > T) {
      let bi = -1, ba = 1;
      spans.forEach(([w, h], i) => { if (!fixed[i] && w * h >= ba && w * h > 1) { ba = w * h; bi = i; } });
      if (bi < 0) break;
      const s = spans[bi];
      if (s[0] >= s[1]) s[0]--; else s[1]--;
    }
    const cap = Math.max(4, Math.ceil((T / boxes.length) * 2.5));
    const start = Math.floor(rnd() * boxes.length);
    let best = null;
    for (let budget = Math.max(0, T - area(spans)); budget >= 0; budget--) {
      const g = grow(S, spans, boxes, fixed, budget, C, R, start, cap);
      const res = packAndFill(g, fixed, C, R);
      const score = res.dropped * 1000 + res.holes * 10;
      if (!best || score < best.score) best = { ...res, score };
      if (res.dropped === 0 && res.holes === 0) break;
    }
    return best;
  };

  const maxR = LIMITS.rows[1];
  let used = {};
  for (const b of boxes) if (pins[b.id]) used[b.id] = pins[b.id];
  if (Object.keys(used).length > 1) used = Object.fromEntries(Object.entries(pins).filter(([id]) => used[id]));
  const fits = () => {
    let r = tryR(R, used);
    if (r.dropped) r = tryR(R, used, true);
    return r;
  };
  if (S.rows && C * R < boxes.length) R = Math.min(maxR, Math.ceil(boxes.length / C));
  let best = fits();
  if (!S.rows) while (best.dropped && R < maxR) { R++; best = fits(); }
  while (best.dropped) {
    const ids = Object.keys(used);
    if (!ids.length) break;
    if (ids.length > 1) delete used[ids[0]];
    else {
      const p = clampRect(used[ids[0]], C, R);
      if (p[2] * p[3] <= 1) delete used[ids[0]];
      else { if (p[2] >= p[3]) p[2]--; else p[3]--; used[ids[0]] = p; }
    }
    best = fits();
  }
  const placement = {};
  boxes.forEach((b, i) => { if (best.rects[i]) placement[b.id] = best.rects[i]; });
  return { grid: { C, R }, placement, pins: used };
}

function clampRect([c, r, w, h], C, R) {
  w = Math.max(1, Math.min(w, C)); h = Math.max(1, Math.min(h, R));
  c = Math.max(0, Math.min(c, C - w)); r = Math.max(0, Math.min(r, R - h));
  return [c, r, w, h];
}
const overlap = (a, b) => a[0] < b[0] + b[2] && b[0] < a[0] + a[2] && a[1] < b[1] + b[3] && b[1] < a[1] + a[3];
function overlapsAny(a, list) { return list.some((b) => b && overlap(a, b)); }
export { overlap };

// Cells that hold no box (shown as "+ add" spots on screen, never in a download).
export function emptyCells(S) {
  const { C, R } = S.grid;
  const occ = new Uint8Array(C * R);
  for (const id of S.order) {
    const p = S.placement[id];
    if (!p) continue;
    for (let y = p[1]; y < p[1] + p[3]; y++) for (let x = p[0]; x < p[0] + p[2]; x++) if (x < C && y < R) occ[y * C + x] = 1;
  }
  const out = [];
  for (let i = 0; i < occ.length; i++) if (!occ[i]) out.push([i % C, Math.floor(i / C)]);
  return out;
}

export function signature(S) {
  return JSON.stringify(S.order.map((id) => S.placement[id] || null));
}
