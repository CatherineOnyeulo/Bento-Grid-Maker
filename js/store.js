// Everything is saved in this browser only: the board in localStorage, picture and video files in IndexedDB.
import { clamp, isHex, uid } from './util.js';
import { isMine, cleanMine } from './mylayouts.js';
import { cleanWidget, widgetById } from './widgetdata.js';

const KEY = 'bento:v2';
const OLD_KEY = 'bento:v1';

export const SIZES = {
  '1:1': [1080, 1080],
  '4:5': [1080, 1350],
  '9:16': [1080, 1920],
  '16:9': [1920, 1080],
};
export const SIZE_USE = { '1:1': 'square post', '4:5': 'portrait post', '9:16': 'story', '16:9': 'slide' };
export const BRAND_COLORS = 6;
export const LIMITS = { cols: [2, 6], rows: [2, 10], boxes: 12, gap: [0, 48], radius: [0, 64] };

// `mine` is a copy of the saved layout the board uses, so the board keeps it even if the saved one is deleted
export const LAYOUTS = ['rows', 'staggered', 'showcase', 'fit', 'mosaic', 'columns', 'hero', 'spotlight', 'banner', 'split', 'even', 'stagger'];
export const INTROS = ['none', 'settle', 'cascade', 'pop', 'slide', 'assemble'];
export const BG_TYPES = ['color', 'gradient', 'pattern', 'image'];
export const PATTERNS = ['dots', 'grid', 'lines', 'checks', 'waves', 'plus'];
export const MEDIA_MOTIONS = ['none', 'zoom', 'pan', 'float', 'pulse'];
export const TEXT_MOTIONS = ['none', 'marquee', 'typewriter', 'rise', 'float', 'pulse'];
export const WIDGET_MOTIONS = ['none', 'float', 'pulse']; // the whole box moves; nothing inside it does
export const POS = ['tl', 'tc', 'tr', 'ml', 'mc', 'mr', 'bl', 'bc', 'br'];

export function defaultBg() {
  return {
    type: 'color', c1: '#EDE9E2', c2: '#D8CFC2', c3: '', kind: 'linear', angle: 135,
    pattern: 'dots', pcolor: '#C9BFB0', pscale: 1,
    imageId: null, blur: 0, shade: 0,
    grain: false,
  };
}

export function defaultState() {
  return {
    v: 2,
    name: '',
    aspect: '4:5',
    layout: 'rows',
    mine: null,
    cols: 4,
    rows: 0, // 0 = automatic
    dcols: 0, drows: 0, // the same for the designed layouts (0 = automatic)
    gap: 16,
    radius: 24,
    font: 'geist',
    bg: defaultBg(),
    brand: { name: '', logo: null, icon: null, colors: [] },
    intro: 'settle',
    seed: 1,
    library: [],
    boxes: [],
    order: [],
    pins: {},
    placement: {},
    grid: { C: 4, R: 5 },
  };
}

export function newLayer(over = {}) {
  return {
    id: 'l_' + uid(), text: '', font: null, weight: 500, size: 48, color: null,
    pos: 'tl', lh: 1.15, ls: 0, upper: false, italic: false, ...over,
  };
}

export function newMediaBox(mediaIds) {
  return {
    id: 'b_' + uid(), type: 'media', media: mediaIds.slice(), fit: 'cover',
    show: { mode: 'slide', every: 2.5 }, motion: 'none', fill: 'auto', scrim: false, layers: [],
  };
}

export function newTextBox(layers, fill = 'auto', span = [1, 1]) {
  return { id: 'b_' + uid(), type: 'text', media: [], fit: 'cover', show: { mode: 'slide', every: 2.5 }, motion: 'none', fill, scrim: false, layers, span };
}

// A stat widget: ring, number, bars, avatars or tags (see widgetdata.js).
export function newWidgetBox(kind, over = {}) {
  const def = widgetById(kind);
  const b = newTextBox([], 'auto', def.span.slice());
  return { ...b, type: 'widget', widget: { kind, accent: null, ink: null, ...def.make(), ...over } };
}

const pick = (v, list, d) => (list.includes(v) ? v : d);
const colorOrNull = (v) => (isHex(v) ? v.toUpperCase() : null);

function cleanLayer(l) {
  const d = newLayer();
  const out = { ...d, ...(l && typeof l === 'object' ? l : {}) };
  out.id = typeof out.id === 'string' ? out.id : d.id;
  out.text = String(out.text ?? '').slice(0, 400);
  out.font = typeof out.font === 'string' ? out.font : null;
  out.weight = [400, 500, 600, 700].includes(+out.weight) ? +out.weight : 500;
  out.size = clamp(Math.round(+out.size || 48), 8, 400);
  out.color = colorOrNull(out.color);
  out.pos = pick(out.pos, POS, 'tl');
  out.lh = clamp(+out.lh || 1.15, 0.7, 2.5);
  out.ls = clamp(+out.ls || 0, -0.1, 0.5);
  out.upper = !!out.upper;
  out.italic = !!out.italic;
  return out;
}

function cleanBox(b, libIds) {
  if (!b || typeof b !== 'object' || !b.id) return null;
  const type = b.type === 'text' || b.type === 'widget' ? b.type : 'media';
  const out = {
    id: String(b.id),
    type,
    media: (Array.isArray(b.media) ? b.media : []).filter((m) => libIds.has(m)),
    fit: b.fit === 'contain' ? 'contain' : 'cover',
    show: { mode: pick(b.show?.mode, ['slide', 'fade', 'scroll'], 'slide'), every: clamp(+b.show?.every || 2.5, 1, 8) },
    motion: pick(b.motion, type === 'text' ? TEXT_MOTIONS : type === 'widget' ? WIDGET_MOTIONS : MEDIA_MOTIONS, 'none'),
    fill: b.fill === null ? null : b.fill === 'auto' || b.fill === undefined ? 'auto' : colorOrNull(b.fill) || 'auto',
    scrim: !!b.scrim,
    ...(b.shade === 'full' ? { shade: 'full' } : {}), // set by a look: a caption shade strong enough for any picture
    layers: (Array.isArray(b.layers) ? b.layers : []).slice(0, 8).map(cleanLayer),
  };
  // where each picture sits in this box (only for pictures still in it)
  if (b.crop && typeof b.crop === 'object') {
    const crop = {};
    for (const id of out.media) {
      const c = b.crop[id];
      if (Array.isArray(c) && c.length === 3) crop[id] = [clamp(+c[0] || 0, 0, 1), clamp(+c[1] || 0, 0, 1), clamp(+c[2] || 1, 1, 4)];
    }
    if (Object.keys(crop).length) out.crop = crop;
  }
  out.pad = clamp(+b.pad || 0, 0, 0.4); // space around a picture that shows whole
  out.tint = b.tint === null || b.tint === undefined ? null : b.tint === 'auto' ? 'auto' : colorOrNull(b.tint); // logos only
  if (type === 'text' && b.swatches) out.swatches = true; // stripes of the brand colours
  if (Array.isArray(b.span)) out.span = [clamp(+b.span[0] || 1, 1, 6), clamp(+b.span[1] || 1, 1, 10)];
  if (type === 'widget') {
    out.widget = cleanWidget(b.widget, libIds);
    if (!out.widget) return null;
    out.media = [];
    out.layers = [];
  }
  if (type === 'media' && !out.media.length) return null;
  return out;
}

// Turn a save from the first version into the new shape.
function migrateV1(s) {
  const st = defaultState();
  st.name = s.name || '';
  st.aspect = s.aspect;
  st.layout = s.mode;
  st.cols = s.cols;
  st.gap = s.gap;
  st.radius = s.radius;
  st.seed = s.seed || 1;
  if (s.bg) {
    st.bg = { ...defaultBg(), c1: s.bg.c1, c2: s.bg.c2 };
    if (s.bg.type === 'gradient') st.bg.type = 'gradient';
    if (s.bg.type === 'grain') st.bg.grain = true;
  }
  const order = Array.isArray(s.order) ? s.order : [];
  const items = Array.isArray(s.items) ? s.items : [];
  const byId = new Map(items.map((i) => [i.id, i]));
  for (const id of order) {
    const it = byId.get(id);
    if (!it) continue;
    if (it.kind === 'image') {
      st.library.push({ id: it.id, kind: 'image', w: it.w, h: it.h, name: it.name || 'Picture' });
      const b = newMediaBox([it.id]);
      st.boxes.push(b);
      st.order.push(b.id);
    } else if (it.kind === 'title' && it.on !== false && it.text) {
      const layers = [newLayer({ text: it.text, size: 88, weight: 600, lh: 1, ls: -0.02 })];
      if (it.sub) layers.push(newLayer({ text: it.sub, size: 22, upper: true, ls: 0.08, pos: 'bl' }));
      const b = newTextBox(layers, null, [2, 1]);
      st.boxes.push(b);
      st.order.push(b.id);
    } else if (it.kind === 'text' && it.text) {
      const b = newTextBox([newLayer({ text: it.text, size: 36 })]);
      st.boxes.push(b);
      st.order.push(b.id);
    }
  }
  st.boxes = st.boxes.slice(0, LIMITS.boxes);
  st.order = st.order.filter((id) => st.boxes.some((b) => b.id === id));
  return st;
}

// Repair anything odd in saved data so a bad save can never break the page.
export function sanitize(s) {
  const d = defaultState();
  if (!s || typeof s !== 'object') return d;
  const out = { ...d, ...s, v: 2 };
  out.name = String(out.name || '').slice(0, 40);
  out.aspect = SIZES[out.aspect] ? out.aspect : d.aspect;
  out.mine = isMine(out.layout) ? cleanMine(out.mine) : null;
  if (out.mine) { out.layout = 'my:' + out.mine.id; out.mine.mix = !!s.mine.mix; }
  else out.layout = pick(out.layout, LAYOUTS, isMine(out.layout) ? 'rows' : 'fit');
  out.cols = clamp(Math.round(+out.cols || d.cols), ...LIMITS.cols);
  out.rows = +out.rows ? clamp(Math.round(+out.rows), ...LIMITS.rows) : 0;
  out.dcols = +out.dcols ? clamp(Math.round(+out.dcols), ...LIMITS.cols) : 0;
  out.drows = +out.drows ? clamp(Math.round(+out.drows), ...LIMITS.rows) : 0;
  out.gap = clamp(Math.round(+out.gap), ...LIMITS.gap) || 0;
  out.radius = clamp(Math.round(+out.radius), ...LIMITS.radius) || 0;
  out.font = typeof out.font === 'string' ? out.font : 'geist';
  out.intro = pick(out.intro, INTROS, 'settle');
  out.seed = Math.round(+out.seed) || 1;

  const bg = { ...defaultBg(), ...(s.bg || {}) };
  bg.type = pick(bg.type, BG_TYPES, 'color');
  bg.c1 = colorOrNull(bg.c1) || d.bg.c1;
  bg.c2 = colorOrNull(bg.c2) || d.bg.c2;
  bg.c3 = colorOrNull(bg.c3) || '';
  bg.kind = pick(bg.kind, ['linear', 'radial', 'mesh'], 'linear');
  bg.angle = clamp(Math.round(+bg.angle), 0, 360) || 0;
  bg.pattern = pick(bg.pattern, PATTERNS, 'dots');
  bg.pcolor = colorOrNull(bg.pcolor) || d.bg.pcolor;
  bg.pscale = clamp(+bg.pscale || 1, 0.4, 3);
  bg.blur = clamp(+bg.blur || 0, 0, 60);
  bg.shade = clamp(+bg.shade || 0, -0.8, 0.8);
  bg.grain = !!bg.grain;
  out.bg = bg;

  out.library = (Array.isArray(s.library) ? s.library : [])
    .filter((m) => m && m.id && (m.kind === 'image' || m.kind === 'video'))
    .map((m) => ({ id: String(m.id), kind: m.kind, w: +m.w || 1, h: +m.h || 1, name: String(m.name || 'Untitled').slice(0, 60), dur: +m.dur || 0, sample: !!m.sample, ...(['logo', 'icon', 'whole', 'cut'].includes(m.role) ? { role: m.role, pair: m.pair ? String(m.pair) : null } : {}) }));
  const libIds = new Set(out.library.map((m) => m.id));
  const brand = s.brand && typeof s.brand === 'object' ? s.brand : {};
  out.brand = {
    name: String(brand.name || '').slice(0, 40),
    logo: libIds.has(brand.logo) ? brand.logo : null,
    icon: libIds.has(brand.icon) ? brand.icon : null,
    colors: (Array.isArray(brand.colors) ? brand.colors : []).map(colorOrNull).filter(Boolean).slice(0, BRAND_COLORS),
  };
  if (bg.imageId && !libIds.has(bg.imageId)) bg.imageId = null;

  out.boxes = (Array.isArray(s.boxes) ? s.boxes : []).map((b) => cleanBox(b, libIds)).filter(Boolean).slice(0, LIMITS.boxes);
  const boxIds = new Set(out.boxes.map((b) => b.id));
  out.order = (Array.isArray(s.order) ? s.order : []).filter((id) => boxIds.has(id));
  for (const b of out.boxes) if (!out.order.includes(b.id)) out.order.push(b.id);
  out.pins = {};
  if (s.pins && typeof s.pins === 'object') for (const [k, v] of Object.entries(s.pins)) if (boxIds.has(k) && Array.isArray(v) && v.length === 4) out.pins[k] = v.map((n) => Math.max(0, Math.round(+n) || 0));
  out.placement = s.placement && typeof s.placement === 'object' ? s.placement : {};
  out.grid = s.grid && s.grid.C ? s.grid : d.grid;
  return out;
}

// The one board saved before there was a list of boards, or null.
export function takeOldBoard() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return sanitize(JSON.parse(raw));
    const old = localStorage.getItem(OLD_KEY);
    if (old) return sanitize(migrateV1(JSON.parse(old)));
  } catch (e) { /* unreadable */ }
  return null;
}
export function oldBoardMoved() { try { localStorage.removeItem(KEY); localStorage.removeItem(OLD_KEY); } catch (e) { /* ignore */ } }

export function getPref(key, fallback) {
  try { const v = localStorage.getItem('bento:' + key); return v == null ? fallback : JSON.parse(v); } catch (e) { return fallback; }
}
export function setPref(key, value) {
  try { localStorage.setItem('bento:' + key, JSON.stringify(value)); } catch (e) { /* ignore */ }
}

/* ---- IndexedDB for picture and video files ---- */
let dbp = null;
function db() {
  if (!dbp) {
    dbp = new Promise((resolve, reject) => {
      if (!('indexedDB' in window)) return reject(new Error('no indexedDB'));
      const req = indexedDB.open('bento', 1);
      req.onupgradeneeded = () => req.result.createObjectStore('images');
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  return dbp;
}
function run(mode, fn) {
  return db().then((d) => new Promise((resolve, reject) => {
    const tx = d.transaction('images', mode);
    const store = tx.objectStore('images');
    let result;
    const req = fn(store);
    if (req) req.onsuccess = () => { result = req.result; };
    tx.oncomplete = () => resolve(result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  }));
}
export const putBlob = (id, blob) => run('readwrite', (s) => s.put(blob, id));
export const getBlob = (id) => run('readonly', (s) => s.get(id));
export const delBlob = (id) => run('readwrite', (s) => s.delete(id));
export const allBlobKeys = () => run('readonly', (s) => s.getAllKeys());
