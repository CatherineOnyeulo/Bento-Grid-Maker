// My layouts: a grid the user shaped, kept as its places only (no pictures, no words).
// A saved layout is { id, name, C, R, cells: [[column, row, width, height], …] }. The cells always cover
// the whole grid, and every change made here keeps it that way, so a board never gets a hole.
const KEY = 'bento:my-layouts';
const MIN = 2; // smallest place, in cells
const MAX_PLACES = 48; // a board holds 12 boxes; open spots that cannot be closed also count as places
const NAME_MAX = 30;

export const isMine = (layout) => typeof layout === 'string' && layout.startsWith('my:');

const covers = (C, R, cells) => {
  const seen = new Uint8Array(C * R);
  for (const [c, r, w, h] of cells) {
    if (c < 0 || r < 0 || w < 1 || h < 1 || c + w > C || r + h > R) return false;
    for (let y = r; y < r + h; y++) for (let x = c; x < c + w; x++) { if (seen[y * C + x]) return false; seen[y * C + x] = 1; }
  }
  return seen.every(Boolean);
};
const finer = (T, axis) => ({ ...T, [axis ? 'R' : 'C']: T[axis ? 'R' : 'C'] * 2, cells: T.cells.map((p) => p.map((v, i) => (i % 2 === axis ? v * 2 : v))) });

// Anything that came out of storage goes through here. Returns null when it is not a usable layout.
export function cleanMine(m) {
  if (!m || typeof m !== 'object' || !m.id || !Array.isArray(m.cells)) return null;
  const C = Math.round(+m.C), R = Math.round(+m.R);
  if (!(C >= 1 && C <= 96 && R >= 1 && R <= 96) || !m.cells.length || m.cells.length > MAX_PLACES) return null;
  const cells = m.cells.map((p) => (Array.isArray(p) && p.length === 4 ? p.map((v) => Math.round(+v)) : null));
  if (cells.some((p) => !p || p.some((v) => !Number.isFinite(v))) || !covers(C, R, cells)) return null;
  let T = { C, R, cells };
  if (cells.some((p) => p[2] < MIN)) T = finer(T, 0);
  if (cells.some((p) => p[3] < MIN)) T = finer(T, 1);
  return { id: String(m.id), name: String(m.name || '').trim().slice(0, NAME_MAX) || 'My layout', ...T };
}

/* ---------- the saved list ---------- */
export function loadMine() {
  try {
    const list = JSON.parse(localStorage.getItem(KEY));
    return Array.isArray(list) ? list.map(cleanMine).filter(Boolean) : [];
  } catch (e) { return []; }
}
export function saveMine(list) {
  try { localStorage.setItem(KEY, JSON.stringify(list)); return true; } catch (e) { return false; }
}
// "Mine", then "Mine 2", so two layouts never share a name
export function freeName(name, list, own = null) {
  const taken = new Set(list.filter((m) => m.id !== own).map((m) => m.name.toLowerCase()));
  const base = name.trim().slice(0, NAME_MAX) || 'My layout';
  if (!taken.has(base.toLowerCase())) return base;
  for (let i = 2; ; i++) { const n = `${base.slice(0, NAME_MAX - 4)} ${i}`; if (!taken.has(n.toLowerCase())) return n; }
}

/* ---------- changing the number of places ---------- */
// Takes one place away: the places along one of its sides grow over it. Of the sides that line up, the one
// that leaves the best shapes is used. Null when no side lines up.
function without(cells, i, shape = 1) {
  const [c, r, w, h] = cells[i];
  const sides = [
    [(p) => p[0] + p[2] === c, 1, (p) => [p[0], p[1], p[2] + w, p[3]]],
    [(p) => p[0] === c + w, 1, (p) => [c, p[1], p[2] + w, p[3]]],
    [(p) => p[1] + p[3] === r, 0, (p) => [p[0], p[1], p[2], p[3] + h]],
    [(p) => p[1] === r + h, 0, (p) => [p[0], r, p[2], p[3] + h]],
  ];
  let best = null;
  for (const [touches, a, grown] of sides) {
    const lo = cells[i][a], size = cells[i][a + 2];
    const by = cells.filter((p) => touches(p) && p[a] >= lo && p[a] + p[a + 2] <= lo + size);
    if (by.reduce((s, p) => s + p[a + 2], 0) !== size) continue;
    const next = cells.filter((_, k) => k !== i).map((p) => (by.includes(p) ? grown(p) : p));
    const cost = strips(next, shape);
    if (!best || cost < best.cost) best = { next, cost };
  }
  return best && best.next;
}
// How far the places are from comfortable shapes: long thin strips cost most. `shape` = width ÷ height of one cell.
const strips = (cells, shape) => cells.reduce((a, [, , w, h]) => a + Math.log((w * shape) / h) ** 2, 0);
const biggest = (cells) => cells.reduce((b, p, i) => (p[2] * p[3] > cells[b][2] * cells[b][3] ? i : b), 0);

// The same layout with n places. To lose one: whichever leaves the best shapes, small ones first.
// To gain one: the biggest is split in two.
export function withPlaces(T, n, W, H) {
  let t = { C: T.C, R: T.R, cells: T.cells.map((p) => p.slice()) };
  while (t.cells.length > Math.max(1, n)) {
    const shape = (W / t.C) / (H / t.R);
    let best = null;
    t.cells.forEach((p, i) => {
      const next = without(t.cells, i, shape);
      const cost = next && strips(next, shape) + (p[2] * p[3] * 4) / (t.C * t.R);
      if (next && (!best || cost < best.cost)) best = { next, cost };
    });
    t.cells = best.next;
  }
  while (t.cells.length < n) t = halve(t, biggest(t.cells), W, H);
  return t;
}
function halve(t, i, W, H) {
  const axis = (t.cells[i][2] / t.C) * W >= (t.cells[i][3] / t.R) * H ? 0 : 1;
  if (t.cells[i][axis + 2] < MIN * 2) t = finer(t, axis);
  const p = t.cells[i], q = p.slice();
  const half = Math.ceil(p[axis + 2] / 2);
  const cells = t.cells.slice();
  q[axis] += half; q[axis + 2] -= half;
  cells[i] = p.map((v, k) => (k === axis + 2 ? half : v));
  cells.splice(i + 1, 0, q);
  return { ...t, cells };
}
// Keeps everything in place while boxes are deleted or added. Null when that cannot be done.
export function keepPlaces(t, ids, now, W, H) {
  let cells = t.cells, at = ids.slice(), g = t;
  for (const id of ids) if (!now.includes(id)) { const i = at.indexOf(id); cells = cells.length > 1 ? without(cells, i, (W / t.C) / (H / t.R)) : null; if (!cells) return null; at.splice(i, 1); }
  g = { C: t.C, R: t.R, cells };
  for (const id of now) if (!at.includes(id)) { const i = biggest(g.cells); g = halve(g, i, W, H); at.splice(i + 1, 0, id); }
  return g.C === t.C && g.R === t.R ? { ...g, ids: at } : null; // hand-made sizes only make sense on the same grid
}

/* ---------- resizing by hand ---------- */
// Moves one edge. Every place that shares that edge line moves with it, so nothing overlaps or opens up.
function moveEdge(cells, i, axis, end, to, size) {
  const at = cells[i][axis] + (end ? cells[i][axis + 2] : 0);
  if (at === 0 || at === size || to === at) return;
  const o = 1 - axis;
  const group = new Set([i]);
  const before = (p) => p[axis] + p[axis + 2] === at, after = (p) => p[axis] === at;
  for (let grew = true; grew;) {
    grew = false;
    cells.forEach((p, k) => {
      if (group.has(k) || !(before(p) || after(p))) return;
      for (const g of group) { const q = cells[g]; if (p[o] < q[o] + q[o + 2] && q[o] < p[o] + p[o + 2]) { group.add(k); grew = true; return; } }
    });
  }
  let lo = -Infinity, hi = Infinity;
  for (const k of group) { const room = cells[k][axis + 2] - MIN; if (before(cells[k])) lo = Math.max(lo, -room); else hi = Math.min(hi, room); }
  const d = Math.max(lo, Math.min(hi, to - at));
  for (const k of [...group].map((x) => [x, before(cells[x])])) { const p = cells[k[0]]; if (k[1]) p[axis + 2] += d; else { p[axis] += d; p[axis + 2] -= d; } }
}
// Hand-made sizes, oldest first, so the newest one wins.
export function withSizes(t, ids, pins) {
  const cells = t.cells.map((p) => p.slice());
  for (const [id, [c, r, w, h]] of Object.entries(pins)) {
    const i = ids.indexOf(id);
    if (i < 0) continue;
    moveEdge(cells, i, 0, false, c, t.C);
    moveEdge(cells, i, 0, true, c + w, t.C);
    moveEdge(cells, i, 1, false, r, t.R);
    moveEdge(cells, i, 1, true, r + h, t.R);
  }
  return cells;
}

/* ---------- saving what is on the board ---------- */
export function fromBoard(S, id, name) {
  const { C, R } = S.grid;
  let cells = S.order.map((b) => S.placement[b]).filter(Boolean).map((p) => p.slice());
  const boxes = cells.length;
  // open spots: neighbours grow over them; one that cannot be closed stays as a place of its own
  const seen = new Uint8Array(C * R);
  for (const [c, r, w, h] of cells) for (let y = r; y < r + h; y++) for (let x = c; x < c + w; x++) seen[y * C + x] = 1;
  for (let i = 0; i < seen.length; i++) if (!seen[i]) cells.push([i % C, Math.floor(i / C), 1, 1]);
  for (let shut = true; shut;) {
    shut = false;
    for (let i = cells.length - 1; i >= boxes; i--) { const next = without(cells, i); if (next) { cells = next; shut = true; } }
  }
  return cleanMine({ id, name, C, R, cells });
}
