// The designed layouts: Rows, Staggered and Showcase.
// A layout is a tree: a part is split into rows ("v") or columns ("h") until each piece holds one box.
// The tree always fills the board exactly, so resizing, adding or deleting a box never leaves a hole.
import { SIZES } from './store.js';
import { mulberry32 } from './util.js';
import { isMine, withPlaces, keepPlaces, withSizes } from './mylayouts.js';

export const DESIGNED = ['rows', 'staggered', 'showcase'];
export const isDesigned = (layout) => DESIGNED.includes(layout) || isMine(layout); // both work on a fine grid and pick which box goes where
export const MIN = 2; // smallest box, in cells of the fine grid

// A fine grid of roughly square cells, so edges can sit almost anywhere.
const FINE = { '1:1': [12, 12], '4:5': [12, 15], '9:16': [12, 21], '16:9': [20, 12] };

const leaf = (w = 1) => ({ w });
const split = (d, k, w = 1) => (k.length === 1 ? { ...k[0], w } : { d, k, w });
const isLeaf = (n) => !n.k;
function leaves(n, out = []) { if (isLeaf(n)) out.push(n); else for (const c of n.k) leaves(c, out); return out; }
const minOf = (n, d) => (isLeaf(n) ? MIN : n.d === d ? n.k.reduce((a, c) => a + minOf(c, d), 0) : Math.max(...n.k.map((c) => minOf(c, d))));

/* ---------- sizes ---------- */
// Shares `total` cells out by weight. Every part gets its minimum; `fixed` sizes are kept when there is room.
function share(total, weights, mins, fixed = []) {
  const n = weights.length;
  const need = mins.reduce((a, m, i) => a + (fixed[i] != null ? Math.max(m, fixed[i]) : m), 0);
  const allFixed = weights.every((_, i) => fixed[i] != null);
  const keep = need <= total && !allFixed;
  const base = mins.map((m, i) => (keep && fixed[i] != null ? Math.max(m, fixed[i]) : m));
  const open = weights.map((_, i) => !(keep && fixed[i] != null));
  const size = base.slice();
  let left = total - base.reduce((a, b) => a + b, 0);
  const wsum = weights.reduce((a, w, i) => a + (open[i] ? w : 0), 0) || 1;
  const pool = total - base.reduce((a, b, i) => a + (open[i] ? 0 : b), 0);
  // one cell at a time to whichever part is furthest below its share
  while (left > 0) {
    let bi = -1, bd = -Infinity;
    for (let i = 0; i < n; i++) if (open[i]) { const d = (weights[i] / wsum) * pool - size[i]; if (d > bd + 1e-9) { bd = d; bi = i; } }
    size[bi]++;
    left--;
  }
  return size;
}

// Lays the tree out. Hand-made sizes (`pins`) are honoured where the box sits; the newest wins.
function place(root, ids, pins, C, R) {
  const rank = new Map(Object.keys(pins).map((id, i) => [id, i]));
  const all = leaves(root);
  const idOf = new Map(all.map((l, i) => [l, ids[i]]));
  const out = {};
  // the newest pinned box inside a part that would set its size in direction d
  const pinned = (n, d) => {
    if (isLeaf(n)) { const id = idOf.get(n); return rank.has(id) ? id : null; }
    if (n.d === d) return null; // split the same way deeper down: those parts take care of it
    let best = null;
    for (const c of n.k) { const id = pinned(c, d); if (id != null && (best == null || rank.get(id) > rank.get(best))) best = id; }
    return best;
  };
  const walk = (n, c, r, w, h) => {
    if (isLeaf(n)) { out[idOf.get(n)] = [c, r, w, h]; return; }
    const horiz = n.d === 'h';
    const total = horiz ? w : h, start = horiz ? c : r;
    const mins = n.k.map((x) => minOf(x, n.d)), weights = n.k.map((x) => x.w);
    const who = n.k.map((x) => pinned(x, n.d));
    const fixed = who.map((id) => (id == null ? null : pins[id][horiz ? 2 : 3]));
    let lead = -1;
    who.forEach((id, i) => { if (id != null && (lead < 0 || rank.get(id) > rank.get(who[lead]))) lead = i; });
    let sizes;
    if (lead < 0) sizes = share(total, weights, mins);
    else {
      // the newest one keeps its edges; the parts before and after it share what is left on their side
      const sum = (a) => a.reduce((x, y) => x + y, 0);
      const before = sum(mins.slice(0, lead)), after = sum(mins.slice(lead + 1));
      const rect = pins[who[lead]];
      let a = Math.max(before, Math.min((horiz ? rect[0] : rect[1]) - start, total - after - mins[lead]));
      let b = Math.min(total - after, Math.max(a + mins[lead], (horiz ? rect[0] : rect[1]) - start + fixed[lead]));
      if (lead === 0) a = 0;
      if (lead === n.k.length - 1) b = total;
      sizes = [
        ...share(a, weights.slice(0, lead), mins.slice(0, lead), fixed.slice(0, lead)),
        b - a,
        ...share(total - b, weights.slice(lead + 1), mins.slice(lead + 1), fixed.slice(lead + 1)),
      ];
    }
    let at = start;
    n.k.forEach((x, i) => { horiz ? walk(x, at, r, sizes[i], h) : walk(x, c, at, w, sizes[i]); at += sizes[i]; });
  };
  walk(root, 0, 0, C, R);
  return out;
}

/* ---------- drawing up a layout ---------- */
const any = (rnd, list) => list[Math.floor(rnd() * list.length)];
const near = (rnd, spread = 0.2) => 1 - spread + rnd() * spread * 2;

// n split into `parts` counts, each 1..max, uneven on purpose
function counts(rnd, n, parts, max) {
  const c = Array(parts).fill(1);
  for (let left = n - parts, guard = 0; left > 0 && guard < 200; guard++) {
    const i = Math.floor(rnd() * parts);
    if (c[i] < max) { c[i]++; left--; }
  }
  return c;
}
const BAND = { 1: [[1]], 2: [[2, 1], [1, 2], [3, 2], [2, 3]], 3: [[1, 1, 1], [2, 1, 1], [1, 1, 2], [1, 2, 1]], 4: [[1, 1, 1, 1], [2, 1, 1, 2], [2, 1, 2, 1]] };
function band(rnd, m, w = 1) {
  const ws = any(rnd, BAND[m] || [Array.from({ length: m }, () => 1 + Math.floor(rnd() * 2))]);
  return split('h', ws.map((x) => leaf(x)), w);
}

export function designLimits(layout, aspect, n) {
  const [C, R] = FINE[aspect];
  n = Math.max(2, n);
  const across = Math.min(6, Math.floor(C / MIN), Math.max(2, n));
  if (layout === 'rows') return { cols: [2, across], rows: [Math.min(2, n), Math.min(10, Math.floor(R / MIN), Math.max(2, n))] };
  if (layout === 'staggered') return { cols: [2, across] };
  return {};
}

function rowsPlan(rnd, n, aspect, cols, rows) {
  const wide = aspect === '16:9';
  const L = designLimits('rows', aspect, n);
  const maxB = L.rows[1];
  let K = cols || (wide ? 4 : 3);
  K = Math.max(1, Math.min(n, Math.max(K, Math.ceil(n / maxB))));
  const least = Math.ceil(n / K);
  let B = rows ? Math.max(least, Math.min(rows, n, maxB)) : 0;
  if (!B) {
    const goal = Math.round(n / { '1:1': 2.3, '4:5': 2, '9:16': 1.7, '16:9': 3 }[aspect]);
    B = Math.max(least, Math.min(maxB, n, goal + Math.floor(rnd() * 2)));
  }
  if (n === 1) return leaf();
  const c = counts(rnd, n, B, K);
  let cost = 0;
  for (let i = 1; i < B; i++) if (c[i] === c[i - 1]) cost += 0.5;
  const kids = c.map((m) => band(rnd, m, near(rnd, 0.22) * (m === 1 ? 1.1 : m > 2 ? 0.9 : 1)));
  return { ...split('v', kids), cost };
}

function staggeredPlan(rnd, n, aspect, cols) {
  if (n === 1) return leaf();
  let K = cols || (aspect === '16:9' ? (n <= 5 ? 3 : 4) : n <= 4 ? 2 : 3);
  K = Math.max(1, Math.min(K, n));
  const col = (m, w = 1) => split('v', Array.from({ length: m }, () => leaf(any(rnd, [1, 1, 1.4, 1.8, 2.2]))), w);
  const across = K >= 3 && n >= K + 1 && rnd() < 0.7; // one wide box over (or under) two columns
  const c = counts(rnd, across ? n - 1 : n, K, 12);
  const lo = Math.min(...c), hi = Math.max(...c);
  const cost = (hi - lo > 1 ? (hi - lo) * 0.6 : 0);
  const kids = c.map((m) => col(m, near(rnd, 0.12)));
  if (across) {
    const at = any(rnd, [0, K - 2]);
    const pair = kids.splice(at, 2);
    const under = Math.max(c[at], c[at + 1]);
    const head = leaf(near(rnd, 0.2) / (under + 0.5));
    const both = split('h', pair, 1);
    kids.splice(at, 0, split('v', rnd() < 0.7 ? [head, both] : [both, head], pair[0].w + pair[1].w));
  }
  return { ...split('h', kids), cost };
}

function showcasePlan(rnd, n, aspect) {
  if (n === 1) return leaf();
  const wide = aspect === '16:9';
  const hero = leaf(near(rnd, 0.08) * (wide ? 1.15 : 1.35));
  hero.hero = true;
  const rest = n - 1;
  // boxes stacked beside the big one; now and then two small ones share a row
  const stack = (m, w) => {
    const rows = [];
    for (let left = m; left > 0;) { const two = left >= 2 && (left > 4 || rnd() < 0.35); rows.push(two ? split('h', [leaf(), leaf()], 0.8) : leaf(any(rnd, [0.8, 1, 1.3]))); left -= two ? 2 : 1; }
    return split('v', rows, w);
  };
  let beside, below;
  if (wide) { beside = rest <= 4 ? rest : Math.min(rest, 3 + Math.floor(rnd() * 3)); below = rest - beside; }
  else if (rest <= 1) { beside = 0; below = rest; }
  else { beside = Math.min(rest, 1 + Math.floor(rnd() * Math.min(4, rest))); below = rest - beside; }
  const flip = rnd() < 0.5;
  const pair = beside ? split('h', flip ? [hero, stack(beside, 1)] : [stack(beside, 1), hero], 1) : hero;
  if (!below) return pair;
  const per = wide ? 5 : 3;
  const B = Math.ceil(below / per) + (below > 3 && !wide && rnd() < 0.4 ? 1 : 0);
  const bands = counts(rnd, below, Math.min(B, below), per).map((m) => band(rnd, m, near(rnd, 0.12)));
  const top = { ...pair, w: bands.length === 1 ? (wide ? 2.2 : 1.7) : 1.35 * Math.max(1, bands.length * 0.62) };
  return split('v', rnd() < 0.75 ? [top, ...bands] : [...bands, top]);
}

/* ---------- which box goes where ---------- */
const isLogo = (S, box) => { const r = box.type === 'media' && S.library.find((x) => x.id === box.media[0])?.role; return !!r && r !== 'cut'; };
// logos, colours and words: never in the big place, which is for a picture
const quiet = (S, box) => box.type !== 'media' || isLogo(S, box);
function targetOf(S, box) {
  if (box.type !== 'media') { const [w, h] = box.span || [2, 1]; return w > h ? 2 : h > w ? 0.6 : 1.1; }
  const m = S.library.find((x) => x.id === box.media[0]);
  if (isLogo(S, box)) return Math.max(1, Math.min(2.2, m.w / m.h)); // a logo has space around it
  if (m && box.pad) return Math.max(0.7, Math.min(1.7, m.w / m.h)); // stands on a colour, so the box need not match it
  return m ? (m.w || 1) / (m.h || 1) : 1;
}
function assign(S, boxes, rects, heroAt, W, H, C, R, rnd, loose = 0.12) {
  const n = boxes.length;
  const px = rects.map(([, , w, h]) => ({ a: (w * W / C) / (h * H / R), area: (w * h) / (C * R) }));
  const cost = boxes.map((b) => {
    const t = targetOf(S, b), text = quiet(S, b), plain = b.type === 'text' && !b.layers.length;
    return px.map((p, i) => {
      const off = Math.abs(Math.log(p.a / t));
      let v = off * off * (text ? 0.6 : 1);
      if (i === heroAt && text) v += 4; // the big place is for a picture
      if (text && p.a < 0.8 && t > 1) v += 0.5;
      if (plain) v += p.area * 5; // colour boxes stay small
      else if (text) v += Math.max(0, 0.05 - p.area) * 12 + Math.max(0, p.area - 0.2) * 3;
      if (b.type === 'widget') v += Math.max(0, 0.09 - p.area) * 14; // numbers need room to be read
      else if (b.pad && !text) v += Math.max(0, 0.08 - p.area) * 14; // a picture with space around it needs room
      return v + rnd() * loose;
    });
  });
  const at = boxes.map((_, i) => i); // box -> place
  for (let pass = 0, moved = true; moved && pass < 8; pass++) {
    moved = false;
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      if (cost[i][at[j]] + cost[j][at[i]] < cost[i][at[i]] + cost[j][at[j]] - 1e-9) { [at[i], at[j]] = [at[j], at[i]]; moved = true; }
    }
  }
  const order = Array(n);
  at.forEach((p, i) => { order[p] = boxes[i].id; });
  return { order, cost: at.reduce((a, p, i) => a + cost[i][p], 0) };
}

function draw(S, boxes, C, R) {
  const [W, H] = SIZES[S.aspect];
  const n = boxes.length;
  const rnd = mulberry32((S.seed * 7919 + n * 131 + DESIGNED.indexOf(S.layout) * 17) >>> 0);
  let best = null;
  for (let t = 0, good = 0; t < 120 && good < 22; t++) {
    const root = S.layout === 'rows' ? rowsPlan(rnd, n, S.aspect, S.dcols, S.drows) : S.layout === 'staggered' ? staggeredPlan(rnd, n, S.aspect, S.dcols) : showcasePlan(rnd, n, S.aspect);
    if (minOf(root, 'h') > C || minOf(root, 'v') > R) continue;
    good++;
    const all = leaves(root);
    const keys = all.map((_, i) => i);
    const where = place(root, keys, {}, C, R);
    const rects = keys.map((k) => where[k]);
    const got = assign(S, boxes, rects, all.findIndex((l) => l.hero), W, H, C, R, rnd);
    let cost = got.cost / n + (root.cost || 0) * 0.35;
    for (const [, , w, h] of rects) { // no slivers
      const a = (w * W / C) / (h * H / R);
      if (a > 3.4) cost += (a - 3.4) * 0.25;
      if (a < 0.45) cost += (0.45 - a) * 2.5;
    }
    if (S.layout === 'staggered') { // edges in neighbouring columns should not line up
      let same = 0;
      for (const a of rects) for (const b of rects) if (a[0] + a[2] === b[0] && a[1] + a[3] === b[1] + b[3] && a[1] + a[3] < R) same++;
      cost += same * 0.22;
    }
    if (!best || cost < best.cost) best = { cost, root, order: got.order };
  }
  if (best) return best;
  // very full boards: plain rows
  const K = Math.min(Math.floor(C / MIN), Math.max(2, Math.ceil(n / Math.floor(R / MIN))));
  const kids = [];
  for (let left = n; left > 0; left -= K) kids.push(split('h', Array.from({ length: Math.min(K, left) }, () => leaf())));
  return { root: split('v', kids), order: boxes.map((b) => b.id) };
}

/* ---------- keeping a layout while boxes come and go ---------- */
function removeLeaf(root, gone) {
  const walk = (n) => {
    if (isLeaf(n)) return n === gone ? null : n;
    const k = n.k.map(walk).filter(Boolean);
    return !k.length ? null : k.length === 1 ? { ...k[0], w: n.w } : { ...n, k };
  };
  return walk(root);
}
function splitLeaf(root, target, d) {
  const walk = (n) => (n === target ? { d, w: n.w, k: [{ ...n, w: 1 }, leaf()] } : isLeaf(n) ? n : { ...n, k: n.k.map(walk) });
  return walk(root);
}
function adapt(plan, boxes, pins, C, R) {
  const now = new Set(boxes.map((b) => b.id));
  let root = plan.root, ids = plan.ids.slice();
  for (const id of plan.ids) if (!now.has(id)) { const i = ids.indexOf(id); root = removeLeaf(root, leaves(root)[i]); ids.splice(i, 1); if (!root) return null; }
  for (const b of boxes) {
    if (ids.includes(b.id)) continue;
    const where = place(root, ids, pins, C, R);
    // share the biggest box nobody has resized
    const free = ids.filter((id) => !pins[id] && Math.max(where[id][2], where[id][3]) >= MIN * 2);
    const id = (free.length ? free : ids).slice().sort((x, y) => where[y][2] * where[y][3] - where[x][2] * where[x][3])[0];
    const i = ids.indexOf(id);
    root = splitLeaf(root, leaves(root)[i], where[id][2] >= where[id][3] ? 'h' : 'v');
    ids.splice(i + 1, 0, b.id);
  }
  return minOf(root, 'h') <= C && minOf(root, 'v') <= R ? { root, ids } : null;
}

const validTree = (n, depth = 0) => !!n && typeof n === 'object' && depth < 20 && n.w > 0 && (!n.k || ((n.d === 'h' || n.d === 'v') && Array.isArray(n.k) && n.k.length > 1 && n.k.every((c) => validTree(c, depth + 1))));
const keyOf = (S) => [S.layout, S.aspect, S.seed, S.dcols || 0, S.drows || 0].join('|');

// Same result shape as the other layouts, plus `order`: a new layout chooses which box suits which place.
export function computeDesigned(S, boxes, pinsIn) {
  if (isMine(S.layout)) return computeMine(S, boxes, pinsIn);
  const [C, R] = FINE[S.aspect];
  if (!boxes.length) return { grid: { C, R }, placement: {}, pins: {} };
  const have = new Set(boxes.map((b) => b.id));
  let pins = Object.fromEntries(Object.entries(pinsIn).filter(([id]) => have.has(id)));
  const old = S.grid && S.grid.plan;
  let plan = null;
  if (old && old.key === keyOf(S) && validTree(old.root) && Array.isArray(old.ids) && leaves(old.root).length === old.ids.length) {
    if (old.ids.length === boxes.length && old.ids.every((id) => have.has(id))) plan = { root: old.root, ids: old.ids };
    else if (Object.keys(pins).length) plan = adapt(old, boxes, pins, C, R);
  }
  if (!plan) { const d = draw(S, boxes, C, R); plan = { root: d.root, ids: d.order }; pins = {}; }
  const placement = place(plan.root, plan.ids, pins, C, R);
  for (const id of Object.keys(pins)) pins[id] = placement[id].slice();
  return { grid: { C, R, plan: { key: keyOf(S), root: plan.root, ids: plan.ids } }, placement, pins, order: plan.ids.slice() };
}
// A layout the user saved: its own places, with each box given the one that suits its shape.
function computeMine(S, boxes, pinsIn) {
  const [W, H] = SIZES[S.aspect];
  const T = S.mine;
  if (!boxes.length) return { grid: { C: T.C, R: T.R }, placement: {}, pins: {} };
  const now = boxes.map((b) => b.id);
  let pins = Object.fromEntries(Object.entries(pinsIn).filter(([id]) => now.includes(id)));
  const old = S.grid && S.grid.plan;
  let plan = null;
  if (old && old.key === keyOf(S) && Array.isArray(old.cells) && Array.isArray(old.ids) && old.cells.length === old.ids.length) {
    const t = { C: S.grid.C, R: S.grid.R, cells: old.cells };
    if (old.ids.length === now.length && old.ids.every((id) => now.includes(id))) plan = { ...t, ids: old.ids };
    else if (Object.keys(pins).length) plan = keepPlaces(t, old.ids, now, W, H);
  }
  if (!plan) {
    pins = {};
    const t = withPlaces(T, now.length, W, H);
    const area = t.cells.map((p) => p[2] * p[3]);
    const big = area.indexOf(Math.max(...area));
    const stands = area.every((a, i) => i === big || a * 1.5 <= area[big]); // one place is clearly the biggest: for a picture
    const rnd = mulberry32((S.seed * 7919 + now.length * 131) >>> 0);
    plan = { ...t, ids: assign(S, boxes, t.cells, stands ? big : -1, W, H, t.C, t.R, rnd, S.mine.mix ? 1.2 : 0).order };
  }
  let placement;
  for (let i = 0, was = null; i < 6 && was !== JSON.stringify(pins); i++) { // until the hand-made sizes agree with each other
    was = JSON.stringify(pins);
    const cells = withSizes(plan, plan.ids, pins);
    placement = Object.fromEntries(plan.ids.map((id, k) => [id, cells[k]]));
    for (const id of Object.keys(pins)) pins[id] = placement[id].slice();
  }
  return { grid: { C: plan.C, R: plan.R, plan: { key: keyOf(S), cells: plan.cells, ids: plan.ids } }, placement, pins, order: plan.ids.slice() };
}
// The board already looks like the layout it was just saved as: nothing should move.
export function wearMine(S) {
  if (S.mine.cells.length !== S.order.length) return false;
  S.grid = { C: S.mine.C, R: S.mine.R, plan: { key: keyOf(S), cells: S.mine.cells, ids: S.order.slice() } };
  return true;
}
export const designedValid = (S) => !!(S.grid.plan && S.grid.plan.key === keyOf(S));
export function rowsAndCols(S) { // what the layout uses now, for the Columns and Rows controls
  const root = S.grid.plan && S.grid.plan.root;
  if (!root || isLeaf(root)) return { cols: 1, rows: 1 };
  const wide = (n) => (isLeaf(n) ? 1 : n.d === 'h' ? n.k.reduce((a, c) => a + wide(c), 0) : Math.max(...n.k.map(wide)));
  return { cols: wide(root), rows: root.d === 'v' ? root.k.length : 1 };
}
