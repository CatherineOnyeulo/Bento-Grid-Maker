// The list of boards. Each board has its own place in this browser, so two of them can never overwrite each other.
// Pictures are shared: a board keeps its own list, and the lists are joined when you move from one to the next.
import { sanitize, defaultState, defaultBg, takeOldBoard, oldBoardMoved } from './store.js';
import { uid } from './util.js';

const PRE = 'bento:board:';
const NOW = 'bento:current';
export const thumbKey = (id) => 'thumb_' + id;

export function boardIds() {
  try { return Object.keys(localStorage).filter((k) => k.startsWith(PRE)).map((k) => k.slice(PRE.length)); } catch (e) { return []; }
}
export function readBoard(id) {
  try {
    const r = JSON.parse(localStorage.getItem(PRE + id));
    return r && r.s && typeof r.s === 'object' ? { id, at: +r.at || 0, s: sanitize(r.s) } : null;
  } catch (e) { return null; }
}
export function writeBoard(id, s, at = Date.now()) {
  try { localStorage.setItem(PRE + id, JSON.stringify({ at, s })); return true; } catch (e) { return false; }
}
export function dropBoard(id) { try { localStorage.removeItem(PRE + id); } catch (e) { /* ignore */ } }
export const listBoards = () => boardIds().map(readBoard).filter(Boolean).sort((a, b) => b.at - a.at);

// Remembered per tab first, so two tabs can each stay on their own board.
export function setCurrent(id) {
  for (const s of ['sessionStorage', 'localStorage']) try { window[s].setItem(NOW, id); } catch (e) { /* ignore */ }
}
export function startBoard() {
  let first = null;
  const old = takeOldBoard(); // from before there was a list
  if (old) {
    const all = listBoards();
    const same = (s) => JSON.stringify([s.boxes, s.brand, s.bg, s.name]);
    if (all.some((b) => same(b.s) === same(old))) oldBoardMoved();
    else {
      const id = uid();
      if (!writeBoard(id, old)) return { id, at: Date.now(), s: old };
      oldBoardMoved();
      if (!all.length) first = id;
    }
  }
  const ids = [first];
  for (const s of ['sessionStorage', 'localStorage']) try { ids.push(window[s].getItem(NOW)); } catch (e) { /* ignore */ }
  for (const id of ids) { const b = id && readBoard(id); if (b) return b; }
  return listBoards()[0] || { id: uid(), at: Date.now(), s: defaultState() };
}

export function boardTitle(s) {
  if (s.name.trim()) return s.name.trim();
  for (const id of s.order) {
    const l = s.boxes.find((b) => b.id === id && b.type === 'text')?.layers.find((x) => x.text && x.text.trim().length > 2); // not a letter used as an icon
    if (l) return l.text.replace(/\s+/g, ' ').trim().slice(0, 40);
  }
  return s.brand.name.trim() || 'Untitled board';
}
export const hasBrand = (s) => !!(s.brand.name.trim() || s.brand.logo || s.brand.icon || s.brand.colors.length);
export const isBlank = (s) => !s.boxes.length && !s.name.trim() && !hasBrand(s) && JSON.stringify(s.bg) === JSON.stringify(defaultBg());

// Every file a board needs, with its partner (a picture and its cut-out, a logo with and without its background).
export function usedFiles(s) {
  const used = new Set([s.brand.logo, s.brand.icon, s.bg.imageId, ...s.boxes.flatMap((b) => [...b.media, ...(b.widget?.pics || [])])].filter(Boolean));
  for (const m of s.library) if (m.pair && used.has(m.id)) used.add(m.pair);
  return used;
}
// The pictures you have now come along; the board's own files stay with it.
export function joinLibrary(s, pictures) {
  const have = new Set(pictures.map((m) => m.id));
  return [...pictures.map((m) => ({ ...m })), ...s.library.filter((m) => !have.has(m.id))];
}
// A picture taken out of the library also leaves the boards that do not show it. Returns how many still do.
export function forgetFile(ids, except) {
  let still = 0;
  for (const b of listBoards()) {
    if (b.id === except) continue;
    const used = usedFiles(b.s);
    if (ids.some((id) => used.has(id))) { still++; continue; }
    const left = b.s.library.filter((m) => !ids.includes(m.id));
    if (left.length !== b.s.library.length) writeBoard(b.id, { ...b.s, library: left }, b.at);
  }
  return still;
}
// Every file any board needs, or null when a board could not be read: then nothing may be cleaned up.
export function filesInUse() {
  const keep = new Set();
  for (const id of boardIds()) {
    const b = readBoard(id);
    if (!b) return null;
    b.s.library.forEach((m) => keep.add(m.id));
    keep.add(thumbKey(id));
  }
  return keep;
}
// A copy with its own box names, so it shares nothing with the first one but the pictures.
export function copyOf(s, name) {
  let text = JSON.stringify(s);
  for (const id of s.boxes.flatMap((b) => [b.id, ...b.layers.map((l) => l.id)])) text = text.split(`"${id}"`).join(`"${id.split('_')[0]}_${uid()}"`);
  return sanitize({ ...JSON.parse(text), name });
}
export function editedText(at, now = Date.now()) {
  const m = Math.floor((now - at) / 60000);
  if (m < 1) return 'Edited just now';
  if (m < 60) return `Edited ${m} min ago`;
  if (m < 60 * 24) return `Edited ${Math.floor(m / 60)} h ago`;
  if (m < 60 * 48) return 'Edited yesterday';
  return `Edited ${new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}`;
}
