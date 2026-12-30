import { hydrateIcons, setIcon, svg } from './icons.js';
import {
  sanitize, defaultState, SIZES, SIZE_USE, LIMITS, BRAND_COLORS, LAYOUTS, PATTERNS, MEDIA_MOTIONS, TEXT_MOTIONS, WIDGET_MOTIONS, POS,
  getPref, setPref, putBlob, getBlob, allBlobKeys, delBlob, newMediaBox, newTextBox, newWidgetBox, newLayer,
} from './store.js';
import { computePlacement, geometry, boardBoxes, signature, LAYOUT_INFO, overlap } from './layout.js';
import { inspect, trimClear, cutOut } from './cutout.js';
import { readLogo, kitColors, brandBoxes, BRAND_SET } from './brand.js';
import { isMine, loadMine, saveMine, freeName, fromBoard } from './mylayouts.js';
import { DESIGNED, isDesigned, designedValid, wearMine, designLimits, rowsAndCols, MIN } from './designed.js';
import {
  startBoard, listBoards, readBoard, writeBoard, dropBoard, setCurrent, boardTitle, hasBrand, isBlank, usedFiles, joinLibrary, forgetFile, filesInUse, copyOf, editedText, thumbKey,
} from './boards.js';
import { Board } from './board.js';
import { drawBoxContent, drawBackground, boardInk, cropOf, DEFAULT_CROP, isMark } from './draw.js';
import { FONTS, fontById, cssFamily, onFontLoaded, fontsReadyFor } from './fonts.js';
import { LOOKS, applyLook, lookOf } from './looks.js';
import { drawBoard } from './draw.js';
import { WIDGETS, WIDGET_LIMITS, widgetName, numberIn, cleanPercent, tagsFrom } from './widgetdata.js';
import { TEXT_STYLES, styleById } from './textstyles.js';
import { paletteFrom, suggestions, matches } from './palette.js';
import { drawSample, SAMPLE_NAMES } from './samples.js';
import { exportStill, exportGif, exportVideo, canScale, GIF_SIZES, VIDEO_SIZES, dimsFor, suggestedLength, hasMovement, videoType, videoExt } from './export.js';
import { uid, debounce, mulberry32, shuffled, reducedMotion, onReducedMotionChange, sleep, isHex, mix, hexToRgb, luminance } from './util.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];

let { id: boardId, at: editedAt, s: S } = startBoard();
const assets = new Map(); // id -> { kind, img, small, url, w, h } | { kind: 'video', el, url, w, h }
let selected = null;
let focusLayer = null;
let palette = [];
let matchIndex = 0;
let pendingTarget = null; // where files from the device go (replace, add to box, a cell, background)

const NEUTRALS = ['#FFFFFF', '#F7F4EE', '#EDE9E2', '#D8CFC2', '#8A8F98', '#2B2B2E', '#141516'];
const MOTION_NAMES = { none: 'None', zoom: 'Slow zoom', pan: 'Pan', float: 'Float', pulse: 'Pulse', marquee: 'Marquee', typewriter: 'Typewriter', rise: 'Rise in' };
const getBox = (id = selected) => S.boxes.find((b) => b.id === id) || null;
const pictures = () => S.library.filter((m) => !m.role); // the logo files have their own place, in Brand
const wholeOf = (id) => { const m = libItem(id); return m?.role === 'cut' ? m.pair : id; }; // a cut-out counts as its picture
const libItem = (id) => S.library.find((m) => m.id === id) || null;

/* ================= saving + undo ================= */
const saveEl = $('#saveState');
let blobsOk = true;
function setSaveState(state, text) { saveEl.dataset.state = state; saveEl.querySelector('.txt').textContent = text; }
let dirty = false; // changed since it was last saved
const persist = debounce(() => {
  if (!dirty) return;
  dirty = !writeBoard(boardId, S, editedAt);
  if (dirty) setSaveState('error', 'Not saved: browser storage is full');
  else if (!blobsOk) setSaveState('error', 'Some files can’t be kept in this browser');
  else setSaveState('idle', 'Saved in this browser');
}, 300);
function touch() { dirty = true; editedAt = Date.now(); setSaveState('saving', 'Saving…'); persist(); }

let lastSnap = '';
const past = [];
const future = [];
function commit() {
  const snap = JSON.stringify(S);
  if (snap === lastSnap) return;
  if (lastSnap) past.push(lastSnap);
  if (past.length > 80) past.shift();
  future.length = 0;
  lastSnap = snap;
  touch();
  updateHistoryButtons();
}
const commitSoon = debounce(commit, 500);
function restore(snap) {
  S = sanitize(JSON.parse(snap));
  if (selected && !getBox()) select(null);
  touch();
  updateHistoryButtons();
  refresh('glide');
}
function undo() { commitSoon.flush(); if (!past.length) return; future.push(lastSnap); lastSnap = past.pop(); restore(lastSnap); }
function redo() { if (!future.length) return; past.push(lastSnap); lastSnap = future.pop(); restore(lastSnap); }
function updateHistoryButtons() { $('#undoBtn').disabled = !past.length; $('#redoBtn').disabled = !future.length; }

/* ================= layout ================= */
function relayout() {
  const r = computePlacement(S);
  S.grid = r.grid;
  S.placement = r.placement;
  S.pins = r.pins;
  if (r.order) S.order = r.order; // a designed layout picks which box suits which place
  if (!isDesigned(S.layout) && S.rows && r.grid.R > S.rows) S.rows = r.grid.R; // too few rows to hold every box
}
function placementValid() {
  if (isDesigned(S.layout)) return (!S.boxes.length || designedValid(S)) && S.order.every((id) => S.placement[id]);
  if (S.grid.plan || S.grid.C !== S.cols || (S.rows && S.grid.R !== S.rows)) return false;
  return S.order.every((id) => S.placement[id]);
}

/* ================= board ================= */
const board = new Board({
  wrap: $('#boardWrap'),
  board: $('#board'),
  bgCanvas: $('#boardBg'),
  assets,
  onSwap(a, b) {
    const pa = S.placement[a], pb = S.placement[b];
    if (!pa || !pb) return;
    const wasPinned = S.pins[a] || S.pins[b];
    S.placement[a] = pb;
    S.placement[b] = pa;
    if (wasPinned) { S.pins[a] = pb.slice(); S.pins[b] = pa.slice(); }
    const ia = S.order.indexOf(a), ib = S.order.indexOf(b);
    S.order[ia] = b;
    S.order[ib] = a;
    if (S.grid.plan) S.grid.plan = { ...S.grid.plan, ids: S.order.slice() };
    board.sync(S, 'glide');
    commit();
    renderAll();
  },
  onMoveTo(id, c, r) {
    const p = S.placement[id];
    if (!p) return;
    const w = Math.min(p[2], S.grid.C - c), h = Math.min(p[3], S.grid.R - r);
    setPin(id, [c, r, Math.max(1, w), Math.max(1, h)]);
    relayout();
    board.sync(S, 'glide');
    commit();
    renderAll();
  },
  onSelect(id, layer, quiet) { select(id, { layer, quiet }); },
  onEdit(id, layer, onBoard) {
    const b = getBox(id);
    if (!b) return;
    if (onBoard && !mq.matches && b.layers.length) { startTyping(id, layer); return; }
    select(id);
    if (b.type === 'widget') focusWidget();
    else if (b.type === 'media' && !b.layers.length) openPicker({ kind: 'replace', box: id, index: 0 });
    else focusFirstLayer();
  },
  onContext(id, x, y) { showBoxMenu(id, x, y); },
  onEmpty(c, r, x, y) { showCellMenu(c, r, x, y); },
  onResize(id, rect, done) {
    setPin(id, rect);
    relayout();
    board.sync(S, 'glide');
    renderBoxSize();
    if (done) { commit(); renderAll(); }
  },
  onDelete(id) { deleteBox(id); },
  onCrop(id, mid, crop, done) {
    const b = getBox(id);
    if (!b) return;
    const next = { ...(b.crop || {}) };
    if (!crop || (Math.abs(crop[0] - 0.5) < 0.001 && Math.abs(crop[1] - 0.5) < 0.001 && crop[2] <= 1.001)) delete next[mid];
    else next[mid] = crop.map((v) => Math.round(v * 1000) / 1000);
    if (Object.keys(next).length) b.crop = next; else delete b.crop;
    board.refresh();
    renderCrop();
    if (done) commit();
  },
  onAdjust(id) {
    if (selected !== id) select(id, { quiet: true });
    renderCrop();
    spotlight('pictures');
    tipOnce('crop-drag');
  },
  onAdjustEnd() { commit(); renderCrop(); },
});

function setPin(id, rect) {
  const pins = { ...S.pins };
  for (const k of Object.keys(pins)) if (k !== id && overlap(pins[k], rect)) delete pins[k];
  delete pins[id]; // keep the newest size last: older ones give way first
  pins[id] = rect.slice();
  S.pins = pins;
}

const boardArea = $('#boardArea');
let lastAspect = null;
function fitBoard() {
  const g = geometry(S);
  const cs = getComputedStyle(boardArea);
  const aw = boardArea.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
  const ah = boardArea.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
  if (aw <= 0 || ah <= 0) return;
  board.setScale(Math.max(0.05, Math.min(aw / g.W, ah / g.H)));
}
new ResizeObserver(() => fitBoard()).observe(boardArea);

$('#board').addEventListener('pointerdown', (e) => { if (e.target === e.currentTarget || e.target.id === 'boardBg') select(null); });

function refresh(mode = 'glide') {
  if (!placementValid()) relayout();
  board.sync(S, mode);
  if (lastAspect !== S.aspect) { lastAspect = S.aspect; fitBoard(); }
  board.drawBg();
  renderAll();
}

/* ================= selection ================= */
function select(id, { layer = null, quiet = false } = {}) {
  const changed = id !== selected;
  if (board.adjust && board.adjust.id !== id) board.endAdjust();
  selected = id && getBox(id) ? id : null;
  focusLayer = layer;
  board.setSelected(selected);
  const tab = $('.tab[data-tab="box"]');
  tab.hidden = !selected;
  if (selected && !quiet && !mq.matches) activeTab = 'box';
  if (!selected && activeTab === 'box') activeTab = lastTool;
  if (changed || layer) placePanels();
  renderBox();
  renderMotion();
  if (selected && changed) {
    if (!mq.matches && !quiet && getBox().type === 'widget') $('#sheetBody').scrollTop = 0; // numbers first
    if (!layer) spotlight(mq.matches ? lastTool : 'pictures', mq.matches);
    tipOnce('box');
  }
  // On a phone a tap only selects (no keyboard), and brings the text controls into view.
  if (selected && !mq.matches && !quiet && (layer || (changed && getBox().type === 'text'))) {
    const card = $(layer ? `.layer[data-id="${layer}"]` : '#layers .layer');
    if (card) card.scrollIntoView({ block: 'start', behavior: reducedMotion() ? 'auto' : 'smooth' });
  } else if (layer) {
    const card = $(`.layer[data-id="${layer}"]`);
    if (card) {
      card.scrollIntoView({ block: 'nearest', behavior: reducedMotion() ? 'auto' : 'smooth' });
      const ta = $('.layer-text', card);
      setTimeout(() => { ta.focus({ preventScroll: true }); ta.setSelectionRange(ta.value.length, ta.value.length); }, 60);
    }
  }
}
function focusFirstLayer() {
  const b = getBox();
  if (!b || !b.layers.length) return;
  focusLayer = b.layers[0].id;
  renderBox();
  const ta = $(`.layer[data-id="${focusLayer}"] .layer-text`);
  if (ta) setTimeout(() => { ta.focus({ preventScroll: true }); ta.select(); }, 60);
}

/* ================= typing (phones) =================
   Double-tap text: the keyboard opens on the text editor. While it is open the app fits in the space above it,
   so the board and the editor (words, font, size, colour) are both in view. */
const sheetText = () => { const a = document.activeElement; return !mq.matches && a && a.matches('#sheetBody .layer-text') ? a : null; };
function startTyping(id, layer) {
  const b = getBox(id);
  const l = b.layers.find((x) => x.id === layer) || b.layers[0];
  if (selected !== id) select(id, { quiet: true });
  activeTab = 'box';
  focusLayer = l.id;
  placePanels();
  renderBox();
  // straight away, inside the tap, or the keyboard will not open
  const ta = $(`.layer[data-id="${l.id}"] .layer-text`);
  ta.focus({ preventScroll: true });
  ta.setSelectionRange(ta.value.length, ta.value.length);
}
let typingOn = false;
const full = { w: 0, h: 0 }; // the page without a keyboard
// Some phones hide the keyboard but keep the words selected, so look at the space left, not just the selection.
function keyboardOpen() {
  if (full.w !== innerWidth) { full.w = innerWidth; full.h = 0; }
  full.h = Math.max(full.h, innerHeight);
  return !!window.visualViewport && visualViewport.height * visualViewport.scale < full.h - 120;
}
function fitTyping() {
  const ta = keyboardOpen() ? sheetText() : null;
  const app = $('#app');
  if (!ta && !typingOn) return;
  const was = typingOn ? app.style.height : null;
  typingOn = !!ta;
  app.classList.toggle('typing', typingOn);
  const vv = window.visualViewport;
  app.style.height = ta && vv ? `${Math.round(vv.height)}px` : '';
  app.style.transform = ta && vv && vv.offsetTop ? `translateY(${Math.round(vv.offsetTop)}px)` : '';
  // only when the space changes, so scrolling the editor yourself is left alone
  if (!ta || was !== app.style.height) { showCard(); clearTimeout(cardTimer); cardTimer = setTimeout(showCard, 260); }
}
let cardTimer;
function showCard() {
  const card = sheetText()?.closest('.layer') || $('.layer.focus');
  const body = $('#sheetBody');
  if (!mq.matches && card && card.getClientRects().length) body.scrollTo({ top: body.scrollTop + card.getBoundingClientRect().top - body.getBoundingClientRect().top - 8, behavior: 'instant' });
}
function bindTyping() {
  document.addEventListener('focusin', () => { if (sheetText()) { closeTip(); fitTyping(); } });
  document.addEventListener('focusout', () => setTimeout(fitTyping, 120));
  // tapping the board puts the keyboard away
  document.addEventListener('pointerdown', (e) => { const ta = sheetText(); if (ta && !$('#sheet').contains(e.target)) { ta.blur(); setTimeout(fitTyping, 120); } }, true);
  keyboardOpen(); // remember the full height
  if (window.visualViewport) for (const t of ['resize', 'scroll']) visualViewport.addEventListener(t, fitTyping);
}

/* ================= files ================= */
function loadImg(url) {
  return new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => res(img);
    img.onerror = () => rej(new Error('bad image'));
    img.src = url;
  });
}
function smallCopy(img, w, h) {
  const k = Math.min(1, 1400 / Math.max(w, h));
  if (k >= 1) return img;
  const c = document.createElement('canvas');
  c.width = Math.round(w * k); c.height = Math.round(h * k);
  const x = c.getContext('2d');
  x.imageSmoothingQuality = 'high';
  x.drawImage(img, 0, 0, c.width, c.height);
  return c;
}
async function loadAsset(id, blob, kind) {
  const url = URL.createObjectURL(blob);
  if (kind === 'video') {
    const el = document.createElement('video');
    el.muted = true; el.loop = true; el.playsInline = true; el.autoplay = true; el.preload = 'auto';
    el.setAttribute('muted', ''); el.setAttribute('playsinline', '');
    el.src = url;
    $('#videoHost').append(el);
    await new Promise((res, rej) => {
      el.addEventListener('loadeddata', res, { once: true });
      el.addEventListener('error', () => rej(new Error('bad video')), { once: true });
      setTimeout(res, 8000);
    });
    el.play().catch(() => {});
    const a = { kind: 'video', el, url, w: el.videoWidth || 1280, h: el.videoHeight || 720, dur: el.duration || 0 };
    assets.set(id, a);
    return a;
  }
  const img = await loadImg(url);
  try { await img.decode(); } catch (e) { /* already loaded */ }
  const a = { kind: 'image', img, url, w: img.naturalWidth, h: img.naturalHeight };
  a.small = smallCopy(img, a.w, a.h);
  try { Object.assign(a, inspect(a.small)); } catch (e) { /* treated as an ordinary picture */ }
  assets.set(id, a);
  return a;
}
async function normalize(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await loadImg(url);
    const w = img.naturalWidth, h = img.naturalHeight;
    const MAX = 3200;
    const okType = ['image/jpeg', 'image/png', 'image/webp'].includes(file.type);
    if (Math.max(w, h) <= MAX && okType) return { blob: file, w, h };
    const k = Math.min(1, MAX / Math.max(w, h));
    const c = document.createElement('canvas');
    c.width = Math.round(w * k); c.height = Math.round(h * k);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    const type = file.type === 'image/jpeg' || /hei[cf]/.test(file.type) ? 'image/jpeg' : 'image/png'; // keep see-through parts
    const blob = await new Promise((r) => c.toBlob(r, type, 0.92));
    return { blob, w: c.width, h: c.height };
  } finally { URL.revokeObjectURL(url); }
}

// See-through pictures lose the empty space round them.
async function tidy(pic) {
  if (pic.blob.type === 'image/jpeg') return pic;
  const url = URL.createObjectURL(pic.blob);
  try { return inspect(await loadImg(url)).clear ? await trimClear(pic.blob) : pic; } catch (e) { return pic; } finally { URL.revokeObjectURL(url); }
}

/* ---------- pictures on a colour ---------- */
const PAD = 0.12;
const apart = (a, b) => { const A = hexToRgb(a), B = hexToRgb(b); return Math.hypot(A[0] - B[0], A[1] - B[1], A[2] - B[2]); };
// A brand colour the picture stands out on, used least so far; without a kit, a soft tint of the picture.
function colorBehind(b) {
  const id = b.media[0];
  const own = paletteFor([id]);
  if (!S.brand.colors.length) return own[0] ? mix(own[0], '#F7F4EE', 0.72) : '#E4E1DA';
  const used = (c) => S.boxes.filter((x) => x !== b && x.fill === c).length;
  const lost = (c) => (own[0] && apart(own[0], c) < 90 ? 3 : 0) + (own[1] && apart(own[1], c) < 60 ? 1 : 0);
  return S.brand.colors.map((c, i) => [used(c) + lost(c) + i * 0.01, c]).sort((x, y) => x[0] - y[0])[0][1];
}
function putOnColor(b) {
  b.fit = 'contain';
  b.pad = b.pad || PAD;
  if (!isHex(b.fill || '')) b.fill = colorBehind(b);
}
// See-through pictures go on a colour by themselves; the rest fill their box.
function dress(b) { if (b.fit === 'cover' && assets.get(b.media[0])?.clear) putOnColor(b); return b; }
const pictureBox = (id) => dress(newMediaBox([id]));

async function setCut(b, i, on) {
  const id = b.media[i], m = libItem(id);
  if (!m) return;
  let to = on ? S.library.find((x) => x.role === 'cut' && x.pair === id)?.id : wholeOf(id);
  if (on && !(to && assets.has(to))) {
    try {
      const made = await cutOut(await fetch(assets.get(id).url).then((r) => r.blob()));
      to = 'img_' + uid();
      const a = await loadAsset(to, made.blob, 'image');
      a.role = 'cut';
      try { await putBlob(to, made.blob); } catch (e) { blobsOk = false; }
      S.library.push({ id: to, kind: 'image', w: a.w, h: a.h, name: m.name, dur: 0, sample: false, role: 'cut', pair: id });
    } catch (e) { toast('No plain background found in this picture'); return; }
  }
  const box = getBox(b.id); // undo may have replaced it meanwhile
  if (!box || box.media[i] !== id) return;
  box.media[i] = to;
  if (box.crop) delete box.crop[id];
  if (on) putOnColor(box);
  relayout();
  refresh('glide');
  board.redrawAll();
  commit();
  updatePalette();
}

const isVideo = (f) => f.type.startsWith('video/') || /\.(mp4|webm|mov|m4v)$/i.test(f.name);
const isImage = (f) => f.type.startsWith('image/') || /\.(jpe?g|png|webp|gif|avif|heic|heif)$/i.test(f.name);

// Adds files to the library. Returns the new library ids.
async function addToLibrary(list) {
  const ids = [];
  for (const it of list) {
    const id = (it.kind === 'video' ? 'vid_' : 'img_') + uid();
    try {
      const a = await loadAsset(id, it.blob, it.kind);
      try { await putBlob(id, it.blob); } catch (e) { blobsOk = false; }
      S.library.push({ id, kind: it.kind, w: a.w, h: a.h, name: it.name || 'Untitled', dur: a.dur || 0, sample: !!it.sample });
      ids.push(id);
    } catch (e) { /* skip unreadable */ }
  }
  return ids;
}

async function addFiles(fileList, target = pendingTarget) {
  pendingTarget = null;
  const files = [...fileList].filter((f) => isImage(f) || isVideo(f));
  if (!files.length) { toast('Those aren’t pictures or videos. Try JPG, PNG, WebP or MP4.'); return; }
  const list = [];
  let failed = 0;
  for (const f of files) {
    const name = f.name.replace(/\.[^.]+$/, '');
    if (isVideo(f)) {
      if (f.size > 400 * 1024 * 1024) { failed++; continue; }
      list.push({ blob: f, kind: 'video', name });
    } else {
      try { list.push({ ...(await tidy(await normalize(f))), kind: 'image', name }); } catch (e) { failed++; }
    }
  }
  const ids = await addToLibrary(list);
  failed += list.length - ids.length;
  if (!ids.length) { toast('Those files couldn’t be read here. Try JPG, PNG or MP4.'); return; }
  placeNew(ids, target);
  toast(`${ids.length} ${ids.length > 1 ? 'files' : 'file'} added${failed ? ` · ${failed} couldn’t be read` : ''}`);
}

async function addSample(i, target) {
  const s = await drawSample(i);
  const ids = await addToLibrary([{ blob: s.blob, kind: 'image', name: s.name, sample: true }]);
  if (ids.length) placeNew(ids, target);
  return ids[0];
}

// Puts new library items where they were asked for.
function placeNew(ids, target) {
  const first = !S.boxes.length;
  if (target && target.kind === 'replace') {
    const b = getBox(target.box);
    if (b) { b.media[target.index] = ids[0]; dress(b); }
  } else if (target && target.kind === 'addTo') {
    const b = getBox(target.box);
    if (b) b.media.push(...ids);
  } else if (target && target.kind === 'avatar') {
    addPics(target.box, ids);
  } else if (target && target.kind === 'cell') {
    if (S.boxes.length < LIMITS.boxes) {
      const b = pictureBox(ids[0]);
      S.boxes.push(b); S.order.push(b.id);
      setPin(b.id, [target.c, target.r, 1, 1]);
    }
  } else if (target && target.kind === 'bg') {
    S.bg.imageId = ids[0];
    S.bg.type = 'image';
    const pal = paletteFor([ids[0]]);
    if (pal[0]) S.bg.c1 = pal[0];
  } else {
    let added = 0;
    for (const id of ids) {
      if (S.boxes.length >= LIMITS.boxes) break;
      const b = pictureBox(id);
      S.boxes.push(b); S.order.push(b.id);
      added++;
    }
    if (added < ids.length) toast(`The board holds ${LIMITS.boxes} boxes. The rest are in your library, ready to swap in.`);
  }
  relayout();
  refresh(first ? 'intro' : 'glide');
  commit();
  updatePalette();
}

// Library tap: on the board, or off it.
function toggleOnBoard(libId) {
  const using = S.boxes.filter((b) => b.media.some((m) => wholeOf(m) === libId));
  if (using.length) {
    for (const b of using) {
      b.media = b.media.filter((m) => wholeOf(m) !== libId);
      if (!b.media.length) removeBoxData(b.id);
    }
    if (selected && !getBox()) select(null);
  } else {
    if (S.boxes.length >= LIMITS.boxes) { toast(`The board holds ${LIMITS.boxes} boxes. Take one off first.`); return; }
    const b = pictureBox(libId);
    S.boxes.push(b); S.order.push(b.id);
  }
  relayout();
  refresh('glide');
  commit();
}

function removeBoxData(id) {
  S.boxes = S.boxes.filter((b) => b.id !== id);
  S.order = S.order.filter((x) => x !== id);
  delete S.pins[id];
  delete S.placement[id];
}

function deleteBox(id) {
  const b = getBox(id);
  if (!b) return;
  removeBoxData(id);
  if (selected === id) select(null);
  relayout();
  refresh('glide');
  commit();
  toast(b.type === 'widget' ? `${widgetName(b)} deleted` : b.type === 'text' ? 'Text box deleted' : 'Box deleted · the file is still in your library', { label: 'Undo', run: undo });
}

function deleteLibItem(libId) {
  const m = libItem(libId);
  if (!m) return;
  const goes = new Set(S.library.filter((x) => x.id === libId || (x.role === 'cut' && x.pair === libId)).map((x) => x.id));
  S.library = S.library.filter((x) => !goes.has(x.id));
  for (const b of [...S.boxes]) {
    if (!b.media.some((x) => goes.has(x))) continue;
    b.media = b.media.filter((x) => !goes.has(x));
    if (!b.media.length) removeBoxData(b.id);
  }
  for (const b of S.boxes) if (b.widget?.pics) b.widget.pics = b.widget.pics.filter((x) => x !== libId);
  if (S.bg.imageId === libId) { S.bg.imageId = null; if (S.bg.type === 'image') S.bg.type = 'color'; }
  if (selected && !getBox()) select(null);
  relayout();
  refresh('glide');
  commit();
  updatePalette();
  const still = forgetFile([...goes], boardId);
  toast(`${m.kind === 'video' ? 'Video' : 'Picture'} removed from your library${still ? '. Your other boards keep it' : ''}`, { label: 'Undo', run: undo });
}

function duplicateBox(id) {
  const b = getBox(id);
  if (!b) return;
  if (S.boxes.length >= LIMITS.boxes) { toast(`The board holds ${LIMITS.boxes} boxes.`); return; }
  const copy = JSON.parse(JSON.stringify(b));
  copy.id = 'b_' + uid();
  copy.layers.forEach((l) => { l.id = 'l_' + uid(); });
  S.boxes.push(copy);
  S.order.splice(S.order.indexOf(id) + 1, 0, copy.id);
  relayout();
  refresh('glide');
  commit();
  select(copy.id);
}

function addTextBox(styleId, cell) {
  if (S.boxes.length >= LIMITS.boxes) { toast(`The board holds ${LIMITS.boxes} boxes. Delete one to add text.`); return; }
  const st = styleById(styleId) || TEXT_STYLES[0];
  const b = newTextBox(st.layers(), st.fill, [Math.min(st.span[0], S.cols), st.span[1]]);
  S.boxes.push(b);
  // a headline reads first, so it goes to the top; other text joins the end
  if (!cell && st.id.startsWith('headline')) S.order.unshift(b.id); else S.order.push(b.id);
  if (cell) setPin(b.id, [cell.c, cell.r, 1, 1]);
  relayout();
  refresh('glide');
  commit();
  select(b.id);
  focusFirstLayer();
}

// Stats wear the brand: a kit colour behind, and the kit colour that shows best on it for the part that matters.
const contrast = (a, b) => { const x = luminance(a), y = luminance(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
function brandWidget(b) {
  const cs = S.brand.colors;
  if (!cs.length) return b;
  const used = (c) => S.boxes.filter((x) => x.fill === c).length;
  b.fill = cs.map((c, i) => [used(c) + i * 0.01, c]).sort((x, y) => x[0] - y[0])[0][1];
  const on = cs.filter((c) => c !== b.fill && contrast(c, b.fill) >= 3).sort((x, y) => saturation(y) - saturation(x))[0];
  if (on) b.widget.accent = on;
  return b;
}
const saturation = (hex) => { const c = hexToRgb(hex); return Math.max(...c) - Math.min(...c); };

function addWidget(kind, cell) {
  if (S.boxes.length >= LIMITS.boxes) { toast(`The board holds ${LIMITS.boxes} boxes. Delete one to add a widget.`); return; }
  const b = brandWidget(newWidgetBox(kind));
  b.span[0] = Math.min(b.span[0], S.cols);
  // picture circles start with the first pictures from the library
  if (kind === 'avatars') b.widget.pics = pictures().filter((m) => m.kind === 'image').slice(0, 5).map((m) => m.id);
  S.boxes.push(b);
  S.order.push(b.id);
  if (cell) setPin(b.id, [cell.c, cell.r, 1, 1]);
  relayout();
  refresh('glide');
  commit();
  select(b.id);
  if (mq.matches) focusWidget(); // on a phone the keyboard would cover the board
}

function applyStyle(styleId) {
  const b = getBox();
  if (!b) return;
  const st = styleById(styleId);
  if (!st) return;
  b.layers = st.layers();
  if (b.type === 'text') { b.fill = st.fill; b.span = st.span.slice(); }
  board.refresh();
  commit();
  renderBox(true);
  toast(`${st.name} style applied`, { label: 'Undo', run: undo });
}

/* ================= shuffle, layouts, grid ================= */
function shuffle() {
  if (S.boxes.length < 2) { toast('Add a few pictures first'); return; }
  const look = () => signature(S) + (isMine(S.layout) ? S.order.join() : ''); // in a saved layout the places stay; the boxes change places
  const before = look();
  if (S.mine) S.mine.mix = true;
  const rnd = mulberry32((Date.now() ^ (S.seed * 2654435761)) >>> 0);
  for (let i = 0; i < 8; i++) {
    S.seed = 1 + Math.floor(rnd() * 1e9);
    S.order = shuffled(S.order, rnd);
    relayout();
    if (look() !== before) break;
  }
  refresh('glide');
  commit();
  for (const b of $$('#shuffleBtn, #shuffleBtn2, #shuffleBtn3')) b.classList.toggle('spin');
}

function setLayout(l, mine = null) {
  S.layout = l;
  S.mine = mine;
  S.pins = {};
  relayout();
  refresh('glide');
  commit();
}

function gridChanged() {
  S.pins = {};
  relayout();
  refresh('glide');
  commit();
}

function stepGrid(key, d) {
  const st = $(`.stepper[data-stepper="${key}"]`);
  if (isDesigned(S.layout)) {
    const lim = designLimits(S.layout, S.aspect, S.boxes.length)[key];
    if (!lim) return;
    const own = key === 'cols' ? 'dcols' : 'drows';
    const to = Math.min(lim[1], (S[own] || rowsAndCols(S)[key]) + d);
    if (to < lim[0] || to === S[own]) { nudge(st); return; }
    S[own] = to;
    st.classList.remove('bump'); void st.offsetWidth; st.classList.add('bump');
    gridChanged();
    return;
  }
  const [lo, hi] = LIMITS[key];
  const cur = key === 'rows' ? S.rows || S.grid.R : S[key];
  const next = cur + d;
  if (next < lo || next > hi) { nudge(st); return; }
  S[key] = next;
  st.classList.remove('bump'); void st.offsetWidth; st.classList.add('bump');
  gridChanged();
  if (S.rows && key === 'rows' && S.rows !== next) toast('Your boxes need at least that many rows');
}

function stepBox(dim, d) {
  const id = selected;
  const p = id && S.placement[id];
  if (!p) return;
  let [c, r, w, h] = p;
  const st = $(`.stepper[data-boxstep="${dim}"]`);
  const min = isDesigned(S.layout) ? MIN : 1;
  if (dim === 'w') { w += d; if (w < min || w > S.grid.C) return nudge(st); if (c + w > S.grid.C) c = S.grid.C - w; }
  else { h += d; if (h < min || h > S.grid.R) return nudge(st); if (r + h > S.grid.R) r = S.grid.R - h; }
  st.classList.remove('bump'); void st.offsetWidth; st.classList.add('bump');
  setPin(id, [c, r, w, h]);
  relayout();
  if (S.placement[id].join() === p.join()) nudge(st); // its neighbours have no room left to give
  board.sync(S, 'glide');
  commit();
  renderAll();
}
function nudge(el) { el.classList.remove('limit'); void el.offsetWidth; el.classList.add('limit'); }

/* ================= panels: desktop panes or phone sheet ================= */
const mq = matchMedia('(min-width: 1100px)');
let activeTab = 'pictures';
let lastTool = 'pictures';
const panel = (name) => $(`.panel[data-panel="${name}"]`);
const ALL_PANELS = ['box', 'pictures', 'layout', 'board', 'brand', 'text', 'stats', 'background', 'motion'];

// Panels that are not shown wait here, still in the page, so their controls stay up to date.
const store = document.createElement('div');
store.hidden = true;
store.id = 'panelStore';
document.body.append(store);

function placePanels() {
  if (mq.matches) {
    const left = panel(lastTool);
    const right = selected ? panel('box') : panel('board');
    for (const n of ALL_PANELS) { const p = panel(n); if (p !== left && p !== right && p.parentElement !== store) store.append(p); }
    if (left.parentElement !== $('#paneLeft')) { $('#paneLeft').append(left); enter(left); $('#paneLeft').scrollTop = 0; }
    if (right.parentElement !== $('#paneRight')) { $('#paneRight').append(right); enter(right); $('#paneRight').scrollTop = 0; }
    $$('.panel').forEach((p) => p.classList.add('active'));
  } else {
    const body = $('#sheetBody');
    for (const n of ALL_PANELS) if (panel(n).parentElement !== body) body.append(panel(n));
    const show = activeTab === 'layout' ? ['layout', 'board'] : [activeTab];
    $$('.panel').forEach((p) => p.classList.toggle('active', show.includes(p.dataset.panel)));
  }
  $$('.rail-btn').forEach((b) => b.setAttribute('aria-current', String(b.dataset.tool === lastTool)));
  $$('.tab').forEach((t) => t.setAttribute('aria-selected', String(t.dataset.tab === activeTab)));
  if (!mq.matches) { // seven tabs do not all fit on a small phone
    const bar = $('.tabs'), on = $(`.tab[data-tab="${activeTab}"]`);
    if (on && !on.hidden) bar.scrollLeft = on.offsetLeft - (bar.clientWidth - on.offsetWidth) / 2;
  }
  requestAnimationFrame(fitBoard);
}
function enter(el) {
  if (reducedMotion()) return;
  el.animate([{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], { duration: 200, easing: 'cubic-bezier(.2,.8,.2,1)' });
}
function setTool(name) {
  lastTool = name;
  activeTab = name;
  placePanels();
  spotlight(name);
  if (name === 'background') renderLooks();
  if (name === 'motion') tipOnce('motion');
}
function setTab(name) {
  activeTab = name;
  if (name !== 'box') lastTool = name;
  placePanels();
  $('#sheetBody').scrollTop = 0;
  if (name === 'background') renderLooks();
  if (name === 'motion') tipOnce('motion');
}

/* ================= colour control: swatches + any colour + hex ================= */
function colorCtl({ label, get, set, auto = false, none = false }) {
  const el = document.createElement('div');
  el.className = 'colorctl';
  el.innerHTML = '<div class="row-head"><span></span><input class="hex" type="text" maxlength="7" spellcheck="false" autocomplete="off"></div><div class="swatches"></div>';
  $('span', el).textContent = label;
  const hex = $('.hex', el);
  hex.setAttribute('aria-label', `${label}: colour code`);
  const sw = $('.swatches', el);
  const add = document.createElement('label');
  add.className = 'swatch add';
  add.title = 'Any colour';
  add.innerHTML = `<i>${svg('plus', 14, 2.25)}</i><input type="color" aria-label="${label}: pick any colour">`;
  const picker = $('input', add);
  picker.addEventListener('input', () => { set(picker.value.toUpperCase()); after(); });
  picker.addEventListener('change', () => commit());
  hex.addEventListener('change', () => {
    let v = hex.value.trim();
    if (v && v[0] !== '#') v = '#' + v;
    if (isHex(v)) { hex.removeAttribute('aria-invalid'); set(v.toUpperCase()); after(); commit(); }
    else hex.setAttribute('aria-invalid', 'true');
  });
  hex.addEventListener('keydown', (e) => { if (e.key === 'Enter') hex.blur(); });
  let lastKey = '';
  let afterFn = () => {};
  function after() { afterFn(); update(); }
  const btn = (v, cls, text, aria) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `swatch ${cls}`.trim();
    b.dataset.v = v;
    if (text) b.textContent = text;
    if (!cls) b.style.background = v;
    b.setAttribute('aria-label', aria);
    b.title = aria;
    b.addEventListener('click', () => { set(v === 'none' ? null : v); after(); commit(); });
    return b;
  };
  function update() {
    const list = [...new Set([...S.brand.colors, ...suggestions(palette), ...NEUTRALS])];
    const key = list.join();
    if (key !== lastKey) {
      lastKey = key;
      sw.replaceChildren();
      if (auto) sw.append(btn('auto', 'word', 'Auto', 'Automatic colour'));
      if (none) sw.append(btn('none', 'none', '', 'No colour'));
      for (const c of list) sw.append(btn(c, '', '', c));
      sw.append(add);
    }
    const v = get();
    const key2 = v === null ? 'none' : v;
    $$('.swatch[data-v]', sw).forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.v === key2)));
    add.setAttribute('aria-pressed', String(isHex(v || '') && !list.includes(v)));
    if (document.activeElement !== hex) hex.value = isHex(v || '') ? v : '';
    hex.placeholder = v === 'auto' ? 'Auto' : v === null ? 'None' : '#000000';
    if (isHex(v || '')) picker.value = v.toLowerCase();
  }
  return { el, update, onChange(fn) { afterFn = fn; } };
}

/* ================= library + samples ================= */
function mediaThumb(a, kind) {
  if (kind === 'video') {
    const v = document.createElement('video');
    v.muted = true; v.playsInline = true; v.preload = 'metadata';
    if (a) v.src = a.url + '#t=0.1';
    return v;
  }
  const img = document.createElement('img');
  img.alt = '';
  if (a) img.src = a.url;
  return img;
}

function renderLibrary() {
  const ul = $('#thumbs');
  const used = new Set(S.boxes.flatMap((b) => b.media.map(wholeOf)));
  const existing = new Map($$('.thumb', ul).map((li) => [li.dataset.lib, li]));
  for (const m of pictures()) {
    let li = existing.get(m.id);
    if (!li) {
      li = document.createElement('li');
      li.className = 'thumb';
      li.dataset.lib = m.id;
      li.tabIndex = 0;
      li.setAttribute('role', 'button');
      li.append(mediaThumb(assets.get(m.id), m.kind));
      li.insertAdjacentHTML('beforeend', `<span class="on-tag" aria-hidden="true">${svg('check', 12, 3)}</span>${m.kind === 'video' ? `<span class="kind-tag">${svg('video', 11, 2)}Video</span>` : ''}<button type="button" class="thumb-del">${svg('trash', 13, 2)}</button>`);
      $('.thumb-del', li).setAttribute('aria-label', `Remove ${m.name} from your library`);
      $('.thumb-del', li).title = 'Remove from library';
      $('.thumb-del', li).addEventListener('click', (e) => { e.stopPropagation(); deleteLibItem(m.id); });
      li.addEventListener('click', () => toggleOnBoard(m.id));
      li.addEventListener('keydown', (e) => { if (e.target === li && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); toggleOnBoard(m.id); } });
    }
    existing.delete(m.id);
    const on = used.has(m.id);
    li.classList.toggle('clear', !!assets.get(m.id)?.clear);
    li.classList.toggle('off', !on);
    li.setAttribute('aria-label', `${m.name}, ${on ? 'on the board. Tap to take it off' : 'not on the board. Tap to add it'}`);
    ul.append(li);
  }
  for (const li of existing.values()) li.remove();
  const pics = pictures();
  const onBoard = pics.filter((m) => used.has(m.id)).length;
  $('#picCount').textContent = pics.length ? `${onBoard} of ${pics.length} on board` : '0';
  $('#libNote').hidden = !pics.length;
}

const sampleThumbs = [];
async function renderSamples() {
  const ul = $('#samples');
  if (ul.children.length) return;
  for (let i = 0; i < SAMPLE_NAMES.length; i++) {
    const li = document.createElement('li');
    li.className = 'thumb';
    li.tabIndex = 0;
    li.setAttribute('role', 'button');
    li.setAttribute('aria-label', `Add the sample "${SAMPLE_NAMES[i]}"`);
    li.title = SAMPLE_NAMES[i];
    li.innerHTML = `<img alt=""><span class="add-tag" aria-hidden="true">${svg('plus', 13, 2.5)}</span>`;
    const go = async () => { li.style.pointerEvents = 'none'; await addSample(i); li.style.pointerEvents = ''; };
    li.addEventListener('click', go);
    li.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } });
    ul.append(li);
  }
  for (let i = 0; i < SAMPLE_NAMES.length; i++) {
    const s = await drawSample(i);
    const url = URL.createObjectURL(s.blob);
    sampleThumbs[i] = url;
    $$('img', ul)[i].src = url;
  }
}

async function addAllSamples() {
  const btns = [$('#sampleAll'), $('#emptySample')];
  btns.forEach((b) => (b.disabled = true));
  try {
    const list = [];
    for (let i = 0; i < SAMPLE_NAMES.length; i++) { const s = await drawSample(i); list.push({ blob: s.blob, kind: 'image', name: s.name, sample: true }); }
    const ids = await addToLibrary(list);
    if (!S.boxes.some((b) => b.type === 'text') && S.boxes.length < LIMITS.boxes) {
      const layers = styleById('headline-line').layers();
      layers[0].text = 'Spring selects';
      layers[1].text = 'Studio work 2026';
      const tb = newTextBox(layers, null, [2, 1]);
      S.boxes.push(tb); S.order.push(tb.id);
    }
    placeNew(ids, null);
  } finally {
    btns.forEach((b) => (b.disabled = false));
  }
}

/* ================= my layouts ================= */
let mine = loadMine();
let mineKey = '';
let renaming = null; // id of the saved layout being renamed, or null when a new one is being saved
let justSaved = null;
function storeMine(list) {
  if (!saveMine(list)) { toast('Not saved: browser storage is full'); return false; }
  mine = list;
  renderLayouts();
  return true;
}
function openMineForm(m = null) {
  renaming = m && m.id;
  mine = loadMine(); // another tab may have changed it
  const input = $('#mineName');
  input.value = m ? m.name : freeName('My layout', mine);
  input.setAttribute('aria-label', m ? `New name for ${m.name}` : 'Name of the layout');
  $('#mineOk').textContent = m ? 'Rename' : 'Save';
  $('#mineForm').hidden = false;
  $('#mineSave').setAttribute('aria-expanded', 'true');
  input.focus();
  input.select();
}
function closeMineForm(back = true) {
  if ($('#mineForm').hidden) return;
  $('#mineForm').hidden = true;
  $('#mineSave').setAttribute('aria-expanded', 'false');
  if (back) (renaming ? $(`.mine[data-id="${renaming}"] .mine-more`) : $('#mineSave'))?.focus();
  renaming = null;
}
function submitMine() {
  const list = loadMine();
  const name = freeName($('#mineName').value, list, renaming);
  if (renaming) {
    const id = renaming;
    if (storeMine(list.map((m) => (m.id === id ? { ...m, name } : m)))) closeMineForm();
    return;
  }
  if (S.boxes.length < 2) return;
  const m = fromBoard(S, uid(), name);
  if (!m) { toast('This grid could not be saved'); return; }
  justSaved = m.id;
  if (!storeMine([m, ...list])) return;
  closeMineForm(false);
  // the board now wears it, and nothing moves
  S.layout = 'my:' + m.id;
  S.mine = { ...m, mix: false };
  S.pins = {};
  if (!wearMine(S)) relayout();
  refresh('glide');
  commit();
  $(`.mine[data-id="${m.id}"] .layout-btn`)?.focus();
}
function deleteMine(m) {
  const list = loadMine();
  const at = list.findIndex((x) => x.id === m.id);
  if (at < 0 || !storeMine(list.filter((x) => x.id !== m.id))) return;
  $('#mineSave').focus();
  toast(`“${m.name}” deleted`, { label: 'Undo', run: () => { const now = loadMine(); now.splice(at, 0, { ...m, name: freeName(m.name, now) }); storeMine(now); } });
}
function renderMine() {
  const grid = $('#mineGrid');
  $('#mineSave').disabled = S.boxes.length < 2;
  $('#mineEmpty').hidden = !!mine.length;
  const key = JSON.stringify([mine, S.boxes.map((b) => [b.id, b.type, b.media[0], b.span, b.pad]), S.aspect, S.gap, S.radius]);
  if (key !== mineKey) {
    mineKey = key;
    const base = previewBoard();
    grid.replaceChildren(...mine.map((m) => {
      const el = document.createElement('div');
      el.className = 'mine' + (m.id === justSaved ? ' new' : '');
      el.dataset.id = m.id;
      const pic = layoutPicture({ ...base, layout: 'my:' + m.id, mine: m, pins: {}, grid: {} });
      el.innerHTML = `<button type="button" class="layout-btn">${pic}<span></span></button><button type="button" class="icon-btn mine-more" aria-haspopup="menu">${svg('ellipsis', 16)}</button>`;
      const [use, more] = el.children;
      $('span', use).textContent = m.name;
      use.title = m.name;
      use.addEventListener('click', () => setLayout('my:' + m.id, { ...m, mix: false }));
      more.setAttribute('aria-label', `Rename or delete ${m.name}`);
      const menu = (x, y) => openMenu([
        { text: 'Rename', icon: 'pencil', run: () => openMineForm(m) },
        { text: 'Delete', icon: 'trash', danger: true, run: () => deleteMine(m) },
      ], x, y);
      more.addEventListener('click', () => { const r = more.getBoundingClientRect(); menu(r.left, r.bottom + 4); });
      el.addEventListener('contextmenu', (e) => { e.preventDefault(); menu(e.clientX, e.clientY); });
      return el;
    }));
    justSaved = null;
  }
  for (const el of grid.children) el.firstElementChild.setAttribute('aria-pressed', String(S.layout === 'my:' + el.dataset.id));
}

/* ================= layout previews ================= */
// the board itself, or a made-up set of pictures while it is empty
function previewBoard() {
  if (S.boxes.length) return S;
  const lib = [[3, 4], [4, 3], [1, 1], [2, 3], [3, 2], [1, 1], [4, 5]].map(([w, h], i) => ({ id: 'd' + i, kind: 'image', w, h, name: '' }));
  const boxes = lib.map((m) => ({ ...newMediaBox([m.id]), id: 'x' + m.id }));
  return { ...S, library: lib, boxes, order: boxes.map((b) => b.id), pins: {} };
}
function layoutPicture(T) {
  const r = computePlacement(T, {});
  const g = geometry(T, r.grid);
  const rects = boardBoxes(T).map((b) => { const q = g.rect(r.placement[b.id]); return `<rect class="c" x="${q.x.toFixed(1)}" y="${q.y.toFixed(1)}" width="${q.w.toFixed(1)}" height="${q.h.toFixed(1)}" rx="${Math.min(30, S.radius)}"/>`; });
  return `<svg viewBox="0 0 ${g.W} ${g.H}" aria-hidden="true">${rects.join('')}</svg>`;
}
let layoutKey = '';
function renderLayouts() {
  const grid = $('#layoutGrid');
  renderMine();
  $('#layoutName').textContent = isMine(S.layout) ? (mine.find((m) => m.id === S.mine.id) || S.mine).name : LAYOUT_INFO[S.layout];
  const key = JSON.stringify([S.boxes.map((b) => [b.id, b.type, b.media[0], b.span, b.fit, b.pad, b.fill]), S.brand.colors, S.order, S.cols, S.rows, S.dcols, S.drows, S.aspect, S.gap, S.radius, S.seed]);
  if (key !== layoutKey) {
    layoutKey = key;
    grid.replaceChildren();
    const base = previewBoard();
    const label = (text) => { const el = document.createElement('p'); el.className = 'mini-label layouts-label'; el.textContent = text; grid.append(el); };
    for (const l of LAYOUTS) {
      if (l === DESIGNED[0]) label('Designed');
      if (l === 'fit') label('Simple grids');
      const T = { ...base, layout: l, pins: {} };
      const r = computePlacement(T, {});
      const g = geometry(T, r.grid);
      const size = (b) => { const p = r.placement[b.id]; return p ? p[2] * p[3] : 0; };
      const firstMedia = l === 'showcase' ? boardBoxes(T).sort((a, b) => size(b) - size(a))[0] : boardBoxes(T).find((b) => b.type === 'media');
      let rects = '';
      for (const b of boardBoxes(T)) {
        const p = r.placement[b.id];
        if (!p) continue;
        const q = g.rect(p);
        const cls = b.type === 'text' ? 'c t' : b === firstMedia && ['showcase', 'hero', 'spotlight', 'banner', 'split'].includes(l) ? 'c m0' : 'c';
        rects += `<rect class="${cls}" x="${q.x.toFixed(1)}" y="${q.y.toFixed(1)}" width="${q.w.toFixed(1)}" height="${q.h.toFixed(1)}" rx="${Math.min(30, S.radius)}"/>`;
      }
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'layout-btn';
      btn.dataset.layout = l;
      btn.innerHTML = `<svg viewBox="0 0 ${g.W} ${g.H}" aria-hidden="true">${rects}</svg><span>${LAYOUT_INFO[l]}</span>`;
      btn.addEventListener('click', () => setLayout(l));
      grid.append(btn);
    }
  }
  $$('.layout-btn', grid).forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.layout === S.layout)));
}

/* ================= board panel ================= */
function setFill(input) {
  const p = ((input.value - input.min) / (input.max - input.min)) * 100;
  input.style.setProperty('--fill', `${p}%`);
}
function renderBoardPanel() {
  const [W, H] = SIZES[S.aspect];
  $$('#aspectSeg button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.aspect === S.aspect)));
  $('#aspectNote').textContent = `${W} × ${H} · ${SIZE_USE[S.aspect]}`;
  $('#sizeLabel').textContent = `${S.aspect} · ${W} × ${H}`;
  const D = isDesigned(S.layout) ? { lim: designLimits(S.layout, S.aspect, S.boxes.length), now: rowsAndCols(S) } : null;
  $('.stepper[data-stepper="cols"]').closest('.ctl-row').hidden = !!D && !D.lim.cols;
  $('.stepper[data-stepper="rows"]').closest('.ctl-row').hidden = !!D && !D.lim.rows;
  $('#gridNote').hidden = !D || !!D.lim.rows;
  $('#gridNote').textContent = isMine(S.layout) ? 'Your saved layout sets its own columns and rows. Drag a box edge to change its size.' : S.layout === 'showcase' ? 'Showcase sets its own columns and rows. Drag a box edge to change its size.' : 'Staggered sets its own rows. Drag a box edge to change its size.';
  $('#colsVal').textContent = S.cols;
  $('#colsNote').textContent = 'min 2 · max 6';
  $('#colsAuto').hidden = !D || !D.lim.cols || !S.dcols;
  const cs = $('.stepper[data-stepper="cols"]');
  cs.querySelector('[data-step="-1"]').disabled = S.cols <= LIMITS.cols[0];
  cs.querySelector('[data-step="1"]').disabled = S.cols >= LIMITS.cols[1];
  const R = S.rows || S.grid.R;
  $('#rowsVal').textContent = R;
  $('#rowsNote').textContent = S.rows ? 'min 2 · max 10' : 'automatic · min 2 · max 10';
  $('#rowsAuto').hidden = !S.rows;
  const rs = $('.stepper[data-stepper="rows"]');
  rs.querySelector('[data-step="-1"]').disabled = R <= LIMITS.rows[0];
  rs.querySelector('[data-step="1"]').disabled = R >= LIMITS.rows[1];
  if (D) {
    for (const [key, own] of [['cols', 'dcols'], ['rows', 'drows']]) {
      const lim = D.lim[key];
      if (!lim) continue;
      const v = S[own] ? Math.min(lim[1], S[own]) : D.now[key];
      $(`#${key}Val`).textContent = v;
      $(`#${key}Note`).textContent = `${S[own] ? '' : 'automatic · '}min ${lim[0]} · max ${lim[1]}`;
      const st = $(`.stepper[data-stepper="${key}"]`);
      st.querySelector('[data-step="-1"]').disabled = v <= lim[0];
      st.querySelector('[data-step="1"]').disabled = v >= lim[1];
    }
    $('#rowsAuto').hidden = !S.drows;
  }
  const gr = $('#gapRange'), rr = $('#radiusRange');
  gr.value = S.gap; rr.value = S.radius;
  setFill(gr); setFill(rr);
  $('#gapVal').textContent = `${S.gap} px`;
  $('#radiusVal').textContent = `${S.radius} px`;
}

/* ================= text panel ================= */
const styleCanvases = [];
function renderTextPanel() {
  const grid = $('#styleGrid');
  if (!grid.children.length) {
    for (const st of TEXT_STYLES) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'style-btn';
      b.innerHTML = '<canvas aria-hidden="true"></canvas><span></span>';
      $('span', b).textContent = st.name;
      b.setAttribute('aria-label', `Add a text box: ${st.name}`);
      b.addEventListener('click', () => addTextBox(st.id));
      grid.append(b);
      styleCanvases.push([st, $('canvas', b)]);
    }
    const sel = $('#boardFont');
    for (const f of FONTS) {
      const o = document.createElement('option');
      o.value = f.id; o.textContent = f.name; o.style.fontFamily = cssFamily(f.id);
      sel.append(o);
    }
  }
  $('#boardFont').value = S.font;
  $('#boardFont').style.fontFamily = cssFamily(S.font);
  const full = S.boxes.length >= LIMITS.boxes;
  $$('.style-btn', grid).forEach((b) => (b.disabled = full));
  drawStylePreviews();
  const texts = boardBoxes(S).filter((b) => b.type === 'text' && b.layers.length);
  $('#textCount').textContent = `${texts.length} text box${texts.length === 1 ? '' : 'es'}`;
  const ul = $('#textList');
  ul.replaceChildren(...texts.map((b) => {
    const li = document.createElement('li');
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.innerHTML = `${svg('type', 14)}<span></span><small>Edit</small>`;
    $('span', btn).textContent = b.layers.map((l) => l.text).filter(Boolean).join(' · ') || 'Empty text box';
    btn.addEventListener('click', () => { select(b.id); focusFirstLayer(); });
    li.append(btn);
    return li;
  }));
  $('#textListBlock').hidden = !texts.length;
}
function drawStylePreviews() {
  const colors = boardInk(S.bg);
  const dpr = Math.min(2, devicePixelRatio || 1);
  for (const [st, c] of styleCanvases) {
    const cw = c.clientWidth || 140, ch = cw / 2;
    c.width = Math.round(cw * dpr); c.height = Math.round(ch * dpr);
    const ctx = c.getContext('2d');
    const bw = 520, bh = 260;
    ctx.setTransform(c.width / bw, 0, 0, c.height / bh, 0, 0);
    drawBackground(ctx, S.bg, bw, bh, assets);
    const box = { type: 'text', media: [], layers: st.layers(), fill: st.fill, motion: 'none', show: { mode: 'slide', every: 2 } };
    const m = 22;
    ctx.save();
    ctx.translate(m, m);
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(0, 0, bw - m * 2, bh - m * 2, 18); else ctx.rect(0, 0, bw - m * 2, bh - m * 2);
    ctx.clip();
    drawBoxContent(ctx, S, box, bw - m * 2, bh - m * 2, assets, colors, { still: true });
    ctx.restore();
  }
}

/* ================= looks ================= */
function pickLook(l) {
  commitSoon.flush(); // anything half-changed is saved first, so Undo goes back to exactly what was there
  applyLook(S, l);
  refresh('glide');
  board.redrawAll();
  commit();
  updatePalette();
}
// Every preview is the same small example, without pictures, so what you compare is the look.
let example = null;
const lookBoard = () => {
  if (example) return example;
  const n = newWidgetBox('number'), r = newWidgetBox('ring'), b = newWidgetBox('bars');
  const h = newTextBox([newLayer({ text: 'Your headline', size: 104, weight: 600, lh: 1, ls: -0.02, pos: 'tl' })], null, [2, 1]);
  return (example = {
    aspect: '1:1', boxes: [n, h, b, r], order: [n.id, h.id, b.id, r.id], grid: { C: 2, R: 2 },
    placement: { [n.id]: [0, 0, 1, 1], [h.id]: [1, 0, 1, 1], [b.id]: [0, 1, 1, 1], [r.id]: [1, 1, 1, 1] },
  });
};
const drawLooks = debounce(() => {
  const wrap = $('#looks');
  if (!wrap.getClientRects().length) return; // drawn when the panel is opened
  const base = lookBoard();
  for (const l of LOOKS) {
    const T = applyLook({ ...S, ...base, bg: { ...S.bg }, boxes: JSON.parse(JSON.stringify(base.boxes)) }, l);
    drawBoard($(`[data-look="${l.id}"] canvas`, wrap).getContext('2d'), T, assets, { scale: 240 / 1080, still: true });
  }
}, 120);
function renderLooks() {
  const wrap = $('#looks');
  if (!wrap.children.length) {
    for (const l of LOOKS) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'look';
      b.dataset.look = l.id;
      b.innerHTML = `<span class="look-pic"><canvas width="240" height="240" aria-hidden="true"></canvas></span><span></span>`;
      b.lastElementChild.textContent = l.name;
      b.addEventListener('click', () => pickLook(l));
      wrap.append(b);
    }
  }
  const on = lookOf(S);
  $$('.look', wrap).forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.look === on)));
  drawLooks();
}

/* ================= background panel ================= */
let bgCtls = null;
const bgAfter = () => { board.drawBg(); board.redrawAll(); };
function bgControls() {
  if (bgCtls) return bgCtls;
  const c1 = colorCtl({ label: 'Colour', get: () => S.bg.c1, set: (v) => { S.bg.c1 = v; } });
  const c2 = colorCtl({ label: 'Second colour', get: () => S.bg.c2, set: (v) => { S.bg.c2 = v; } });
  const c3 = colorCtl({ label: 'Middle colour (optional)', get: () => S.bg.c3 || null, set: (v) => { S.bg.c3 = v || ''; }, none: true });
  const pc = colorCtl({ label: 'Pattern colour', get: () => S.bg.pcolor, set: (v) => { S.bg.pcolor = v; } });
  for (const c of [c1, c2, c3, pc]) c.onChange(() => { bgAfter(); renderBackground(); drawStylePreviews(); });
  $('#bgColors').append(c1.el, c2.el, c3.el, pc.el);
  bgCtls = { c1, c2, c3, pc };
  const pg = $('#patternGrid');
  for (const p of PATTERNS) {
    const b = document.createElement('button');
    b.type = 'button';
    b.dataset.pattern = p;
    b.setAttribute('aria-label', `${p} pattern`);
    b.title = p[0].toUpperCase() + p.slice(1);
    b.innerHTML = '<canvas width="80" height="80"></canvas>';
    b.addEventListener('click', () => { S.bg.pattern = p; S.bg.type = 'pattern'; bgAfter(); renderBackground(); commit(); });
    pg.append(b);
  }
  return bgCtls;
}
function renderBackground() {
  renderLooks();
  const c = bgControls();
  const t = S.bg.type;
  $$('#bgTypeSeg button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.bg === t)));
  $$('.bg-sub').forEach((el) => (el.hidden = el.dataset.for !== t));
  $('.row-head span', c.c1.el).textContent = t === 'gradient' ? 'First colour' : t === 'pattern' ? 'Base colour' : t === 'image' ? 'Colour behind' : 'Colour';
  c.c2.el.hidden = t !== 'gradient';
  c.c3.el.hidden = t !== 'gradient';
  c.pc.el.hidden = t !== 'pattern';
  for (const k of ['c1', 'c2', 'c3', 'pc']) c[k].update();
  $$('#gradKindSeg button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.kind === S.bg.kind)));
  const ar = $('#angleRange'); ar.value = S.bg.angle; setFill(ar); $('#angleVal').textContent = `${S.bg.angle}°`;
  const ps = $('#pscaleRange'); ps.value = Math.round(S.bg.pscale * 100); setFill(ps); $('#pscaleVal').textContent = `${Math.round(S.bg.pscale * 100)}%`;
  const br = $('#blurRange'); br.value = S.bg.blur; setFill(br); $('#blurVal').textContent = S.bg.blur;
  const sr = $('#shadeRange'); sr.value = Math.round(S.bg.shade * 100); setFill(sr); $('#shadeVal').textContent = Math.round(S.bg.shade * 100);
  $('#grainOn').setAttribute('aria-checked', String(S.bg.grain));
  $('#matchBtn').disabled = !palette.length;
  const bp = $('#bgPic');
  const a = S.bg.imageId && assets.get(S.bg.imageId);
  bp.replaceChildren();
  if (a) { const img = document.createElement('img'); img.alt = ''; img.src = a.url; bp.append(img); }
  else { const s = document.createElement('span'); s.textContent = 'No picture yet'; bp.append(s); }
  $$('#patternGrid button').forEach((b) => {
    b.setAttribute('aria-pressed', String(S.bg.pattern === b.dataset.pattern));
    const cv = $('canvas', b);
    const ctx = cv.getContext('2d');
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    drawBackground(ctx, { ...S.bg, type: 'pattern', pattern: b.dataset.pattern, pscale: 0.6, grain: false }, 80, 80);
  });
}

/* ================= motion panel ================= */
function renderMotion() {
  $$('#introList button').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.intro === S.intro)));
  $('#motionNote').hidden = !reducedMotion();
  const sb = getBox();
  $('#boxMotionGo').hidden = !sb;
  $('#boxMotionNote').textContent = sb
    ? 'The selected box can have its own motion, separate from the intro.'
    : 'Select a box on the board to give just that box its own motion: slow zoom, pan, float, pulse, or moving text.';
  const moving = boardBoxes(S).filter((b) => b.motion !== 'none' || b.media.length > 1 || b.media.some((id) => libItem(id)?.kind === 'video'));
  $('#motionList').replaceChildren(...moving.map((b) => {
    const li = document.createElement('li');
    const btn = document.createElement('button');
    btn.type = 'button';
    const what = b.type === 'widget' ? widgetName(b) : b.type === 'text' ? (b.layers[0]?.text || 'Text') : b.media.length > 1 ? `Slideshow of ${b.media.length}` : libItem(b.media[0])?.name || 'Picture';
    const how = [b.motion !== 'none' ? MOTION_NAMES[b.motion] : '', b.media.length > 1 ? 'slideshow' : '', b.media.some((id) => libItem(id)?.kind === 'video') ? 'video' : ''].filter(Boolean).join(' · ');
    btn.innerHTML = `${svg('sparkles', 14)}<span></span><small></small>`;
    $('span', btn).textContent = what;
    $('small', btn).textContent = how;
    btn.addEventListener('click', () => select(b.id));
    li.append(btn);
    return li;
  }));
}

/* ================= box inspector ================= */
let boxCtls = null;
const layerCards = new Map();
function boxControls() {
  if (boxCtls) return boxCtls;
  const fillCtl = colorCtl({ label: 'Box fill', get: () => getBox()?.fill ?? null, set: (v) => { const b = getBox(); if (b) b.fill = v; }, auto: true, none: true });
  const behindCtl = colorCtl({ label: 'Colour around the picture', get: () => getBox()?.fill ?? null, set: (v) => { const b = getBox(); if (b) b.fill = v; }, auto: true, none: true });
  fillCtl.onChange(() => board.refresh());
  const brandSoon = debounce(renderBrand, 120);
  behindCtl.onChange(() => { board.refresh(); brandSoon(); });
  $('#boxFill').append(fillCtl.el);
  $('#containFill').append(behindCtl.el);
  const chips = $('#boxStyleChips');
  for (const st of TEXT_STYLES) {
    const c = document.createElement('button');
    c.type = 'button'; c.className = 'chip'; c.textContent = st.name;
    c.title = `Use the ${st.name} style (replaces this box's text)`;
    c.addEventListener('click', () => applyStyle(st.id));
    chips.append(c);
  }
  boxCtls = { fillCtl, behindCtl };
  return boxCtls;
}

/* ---------- stat widgets: numbers, words and colours ---------- */
// The Stats panel: each kind drawn as it would arrive on the board.
function renderStats() {
  const full = S.boxes.length >= LIMITS.boxes;
  const colors = boardInk(S.bg);
  const pics = pictures().filter((m) => m.kind === 'image').slice(0, 5).map((m) => m.id);
  $('#statNote').textContent = full ? `The board is full (${LIMITS.boxes} boxes). Delete a box to add one of these.` : 'Tap one to add it, then type your own numbers.';
  $('#statTiles').replaceChildren(...WIDGETS.map((w) => {
    const el = document.createElement('button');
    el.type = 'button';
    el.className = 'style-btn stat-btn';
    el.dataset.kind = w.id;
    el.disabled = full;
    el.setAttribute('aria-label', `Add to the board: ${w.name}`);
    const box = brandWidget(newWidgetBox(w.id));
    if (box.widget.pics) box.widget.pics = pics;
    const c = document.createElement('canvas');
    const [cw, ch] = [320, 240];
    c.width = cw; c.height = ch;
    drawBoxContent(c.getContext('2d'), S, box, cw, ch, assets, colors, { still: true, small: true });
    const s = document.createElement('span');
    s.textContent = w.name;
    el.append(c, s);
    el.addEventListener('click', () => addWidget(w.id));
    return el;
  }));
}
let wKey = '';
let wUpdates = [];
let wColors = null;
const theWidget = () => getBox()?.widget || null;
const widgetLive = () => { board.refresh(); commitSoon(); };
function focusWidget() {
  const f = $('#widgetFields input:not([type="range"]), #widgetFields textarea');
  if (f) setTimeout(() => { f.focus({ preventScroll: true }); f.select(); }, 60);
}

// One labelled field. `bad` returns a short message when what was typed can't be used.
let wId = 0;
function wInput({ label, get, set, max, placeholder = '', hint = '', area = false, mode = '', hideLabel = false, bad = null }) {
  const el = document.createElement('div');
  el.className = 'w-field';
  const id = `wf${++wId}`;
  const input = document.createElement(area ? 'textarea' : 'input');
  input.className = 'input';
  input.id = id;
  if (area) input.rows = 5; else { input.type = 'text'; input.autocomplete = 'off'; }
  if (max) input.maxLength = max;
  if (mode) input.inputMode = mode;
  input.placeholder = placeholder;
  if (hideLabel) input.setAttribute('aria-label', label);
  else { const l = document.createElement('label'); l.className = 'mini-label'; l.htmlFor = id; l.textContent = label; el.append(l); }
  el.append(input);
  const note = document.createElement('span');
  note.className = 'sub-note';
  note.id = `${id}n`;
  if (hint || bad) { el.append(note); input.setAttribute('aria-describedby', note.id); }
  const check = () => {
    const msg = bad ? bad(input.value) : '';
    note.textContent = msg || hint;
    note.hidden = !note.textContent;
    if (msg) input.setAttribute('aria-invalid', 'true'); else input.removeAttribute('aria-invalid');
  };
  input.addEventListener('input', () => { if (!theWidget()) return; set(input.value); widgetLive(); showAccent(); });
  input.addEventListener('blur', () => { commitSoon.flush(); if (theWidget()) input.value = get(); check(); board.sync(S, 'glide'); renderMotion(); });
  if (!area) input.addEventListener('keydown', (e) => { if (e.key === 'Enter') input.blur(); });
  wUpdates.push(() => { if (document.activeElement !== input) { input.value = get(); check(); } });
  return el;
}

function wRing() {
  const el = document.createElement('div');
  el.className = 'slider';
  el.innerHTML = '<div class="slider-head"><label for="wPct">Percentage</label><span class="w-pct"><input class="input" id="wPctNum" type="text" inputmode="decimal" maxlength="5" autocomplete="off" aria-label="Percentage, 0 to 100"><i>%</i></span></div><input type="range" id="wPct" min="0" max="100" step="1">';
  const r = $('#wPct', el), n = $('#wPctNum', el);
  r.addEventListener('input', () => { const w = theWidget(); if (!w) return; w.value = +r.value; n.value = r.value; setFill(r); widgetLive(); });
  r.addEventListener('change', () => commit());
  n.addEventListener('input', () => { const w = theWidget(); if (!w) return; w.value = cleanPercent(n.value); r.value = w.value; setFill(r); widgetLive(); });
  n.addEventListener('blur', () => { commitSoon.flush(); const w = theWidget(); if (w) n.value = w.value; });
  n.addEventListener('keydown', (e) => { if (e.key === 'Enter') n.blur(); });
  wUpdates.push(() => { const w = theWidget(); if (document.activeElement !== n) n.value = w.value; if (document.activeElement !== r) r.value = w.value; setFill(r); });
  return el;
}

function wBars(count) {
  const wrap = document.createElement('div');
  wrap.className = 'w-bars';
  wrap.setAttribute('role', 'group');
  wrap.setAttribute('aria-label', 'Bars');
  wrap.insertAdjacentHTML('beforeend', '<div class="w-bar w-bar-head" aria-hidden="true"><span>Name</span><span>Number</span><span></span><span></span></div>');
  for (let i = 0; i < count; i++) {
    const row = document.createElement('div');
    row.className = 'w-bar';
    const bar = () => theWidget()?.bars?.[i];
    row.append(
      wInput({ label: `Bar ${i + 1} name`, hideLabel: true, max: WIDGET_LIMITS.barLabel, get: () => bar()?.label ?? '', set: (v) => { const b = bar(); if (b) b.label = v; } }),
      wInput({ label: `Bar ${i + 1} number`, hideLabel: true, max: WIDGET_LIMITS.value, get: () => bar()?.value ?? '', set: (v) => { const b = bar(); if (b) b.value = v; }, bad: (v) => (numberIn(v) === null ? 'Type a number, like 57 or 57K' : '') }),
    );
    row.insertAdjacentHTML('beforeend', `<button type="button" class="icon-btn w-hi" aria-label="Highlight bar ${i + 1}" title="Highlight this bar"><span></span></button><button type="button" class="icon-btn danger" aria-label="Remove bar ${i + 1}" title="Remove">${svg('x', 15, 2)}</button>`);
    const [hi, rm] = $$('button', row);
    hi.addEventListener('click', () => { const w = theWidget(); if (!w) return; w.hi = w.hi === i ? -1 : i; board.refresh(); commit(); renderBox(); });
    rm.disabled = count < 2;
    rm.addEventListener('click', () => {
      const w = theWidget();
      if (!w || w.bars.length < 2) return;
      w.bars.splice(i, 1);
      if (w.hi === i) w.hi = -1; else if (w.hi > i) w.hi--;
      board.refresh(); commit(); renderBox();
    });
    wUpdates.push(() => hi.setAttribute('aria-pressed', String(theWidget().hi === i)));
    wrap.append(row);
  }
  const add = document.createElement('button');
  add.type = 'button';
  add.className = 'btn btn-line';
  add.innerHTML = `${svg('plus', 14, 2)}<span>Add a bar</span>`;
  add.disabled = count >= WIDGET_LIMITS.bars;
  add.addEventListener('click', () => {
    const w = theWidget();
    if (!w || w.bars.length >= WIDGET_LIMITS.bars) return;
    w.bars.push({ label: '', value: '0' });
    board.refresh(); commit(); renderBox();
    const rows = $$('#widgetFields .w-bar');
    $('input', rows[rows.length - 1]).focus();
  });
  const note = document.createElement('p');
  note.className = 'note';
  note.textContent = `Tap the dot to highlight one bar, or tap it again to colour them all. Up to ${WIDGET_LIMITS.bars} bars.`;
  wrap.append(add, note);
  return wrap;
}

function addPics(boxId, ids) {
  const w = getBox(boxId)?.widget;
  if (!w?.pics) return;
  const pics = ids.filter((id) => libItem(id)?.kind === 'image' && !w.pics.includes(id));
  w.pics = [...w.pics, ...pics].slice(0, WIDGET_LIMITS.pics);
}
function wPics() {
  const wrap = document.createElement('div');
  wrap.className = 'w-field';
  wrap.innerHTML = `<div class="row-head"><span class="mini-label">Pictures</span><span class="count mono"></span></div><p class="note"></p><ul class="thumbs w-pics" aria-label="Pictures in the circles"></ul><button type="button" class="btn btn-line">${svg('imagePlus', 15)}<span>Add from your device or samples</span></button>`;
  $('button', wrap).addEventListener('click', () => openPicker({ kind: 'avatar', box: selected }));
  const ul = $('.w-pics', wrap);
  let key = null;
  wUpdates.push(() => {
    const w = theWidget();
    const imgs = pictures().filter((m) => m.kind === 'image');
    const k = imgs.map((m) => m.id).join();
    if (k !== key) {
      key = k;
      ul.replaceChildren(...imgs.map((m) => {
        const li = document.createElement('li');
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'w-pic';
        btn.dataset.id = m.id;
        btn.setAttribute('aria-label', m.name);
        btn.append(mediaThumb(assets.get(m.id), 'image'));
        btn.insertAdjacentHTML('beforeend', '<b class="mono" aria-hidden="true"></b>');
        btn.addEventListener('click', () => {
          const ww = theWidget();
          if (!ww?.pics) return;
          if (ww.pics.includes(m.id)) ww.pics = ww.pics.filter((x) => x !== m.id);
          else if (ww.pics.length >= WIDGET_LIMITS.pics) { toast(`Up to ${WIDGET_LIMITS.pics} pictures. Take one out first.`); return; } else ww.pics.push(m.id);
          board.refresh(); commit(); renderBox();
        });
        li.append(btn);
        return li;
      }));
    }
    $('.count', wrap).textContent = `${w.pics.length} of ${WIDGET_LIMITS.pics}`;
    $('.note', wrap).textContent = imgs.length ? 'Tap a picture to put it in or take it out. They line up in the order you tap.' : 'Add pictures to fill the circles.';
    $$('.w-pic', ul).forEach((b) => {
      const at = w.pics.indexOf(b.dataset.id);
      b.setAttribute('aria-pressed', String(at >= 0));
      $('b', b).textContent = at >= 0 ? at + 1 : '';
    });
  });
  return wrap;
}

function buildWidgetFields(w) {
  wUpdates = [];
  const text = (key, label, more = {}) => wInput({ label, max: WIDGET_LIMITS.label, get: () => theWidget()?.[key] ?? '', set: (v) => { const x = theWidget(); if (x) x[key] = v; }, ...more });
  switch (w.kind) {
    case 'ring': return [wRing(), text('label', 'Label')];
    case 'number': return [
      text('value', 'Number', { max: WIDGET_LIMITS.value, placeholder: '57K' }),
      text('change', 'Change', { max: WIDGET_LIMITS.value, placeholder: '+10%', hint: 'Start with + or − to get an arrow. Leave it empty for none.' }),
      text('label', 'Label'),
    ];
    case 'bars': return [text('label', 'Title'), wBars(w.bars.length)];
    case 'avatars': return [wPics(), text('more', 'Extra circle', { max: 6, placeholder: '+12', hint: 'Shown after the last picture. Leave it empty for none.' }), text('label', 'Label')];
    default: return [
      text('label', 'Title'),
      wInput({ label: 'Tags', area: true, get: () => (theWidget()?.tags || []).join('\n'), set: (v) => { const x = theWidget(); if (x) x.tags = tagsFrom(v); }, hint: `One on each line, or with commas. Up to ${WIDGET_LIMITS.tags}, ${WIDGET_LIMITS.tag} letters each.` }),
    ];
  }
}
// picture circles only need this colour when there is an extra circle
function showAccent() { const w = theWidget(); wColors.accent.el.hidden = w.kind === 'avatars' && !w.more.trim(); }
const ACCENT_LABEL = { ring: 'Ring colour', number: 'Change colour', bars: 'Bar colour', avatars: 'Extra circle colour', tags: 'Tag colour' };
function renderWidget(b) {
  const w = b.widget;
  const key = [b.id, w.kind, w.bars ? w.bars.length : ''].join('|');
  if (key !== wKey) { wKey = key; $('#widgetFields').replaceChildren(...buildWidgetFields(w)); }
  if (!wColors) {
    const col = (k) => colorCtl({ label: '', get: () => theWidget()?.[k] || 'auto', set: (v) => { const x = theWidget(); if (x) x[k] = v === 'auto' ? null : v; }, auto: true });
    wColors = { accent: col('accent'), ink: col('ink'), fill: colorCtl({ label: 'Box fill', get: () => getBox()?.fill ?? null, set: (v) => { const x = getBox(); if (x) x.fill = v; }, auto: true, none: true }) };
    const name = (c, label) => { $('.row-head span', c.el).textContent = label; $('.hex', c.el).setAttribute('aria-label', `${label}: colour code`); $('input[type="color"]', c.el)?.setAttribute('aria-label', `${label}: pick any colour`); };
    wColors.name = name;
    for (const k of ['accent', 'ink', 'fill']) { wColors[k].onChange(() => board.refresh()); $('#widgetColors').append(wColors[k].el); }
  }
  for (const k of ['accent', 'ink', 'fill']) wColors[k].update();
  wColors.name(wColors.accent, ACCENT_LABEL[w.kind]);
  wColors.name(wColors.ink, 'Text colour');
  showAccent();
  for (const fn of wUpdates) fn();
}

function renderBoxSize() {
  const b = getBox();
  if (!b) return;
  const p = S.placement[b.id];
  if (!p) return;
  $('#boxW').textContent = p[2];
  $('#boxH').textContent = p[3];
  $('#wNote').textContent = `of ${S.grid.C} cells`;
  $('#hNote').textContent = `of ${S.grid.R} cells`;
  const ws = $('.stepper[data-boxstep="w"]'), hs = $('.stepper[data-boxstep="h"]');
  ws.querySelector('[data-step="-1"]').disabled = p[2] <= (isDesigned(S.layout) ? MIN : 1);
  ws.querySelector('[data-step="1"]').disabled = p[2] >= S.grid.C;
  hs.querySelector('[data-step="-1"]').disabled = p[3] <= (isDesigned(S.layout) ? MIN : 1);
  hs.querySelector('[data-step="1"]').disabled = p[3] >= S.grid.R;
  $('#sizeReset').hidden = !S.pins[b.id];
}

function renderBox(rebuild = false) {
  const b = getBox();
  if (!b) return;
  const c = boxControls();
  const isText = b.type === 'text', isWidget = b.type === 'widget';
  const kinds = b.media.map((id) => libItem(id)?.kind);
  const isLogo = b.type === 'media' && isMark(libItem(b.media[0]));
  $('#hBox').textContent = isWidget ? widgetName(b) : isLogo ? 'Logo box' : isText && !b.layers.length ? (b.swatches ? 'Your colours' : 'Colour box') : isText ? 'Text box' : b.media.length > 1 ? `Slideshow · ${b.media.length}` : kinds[0] === 'video' ? 'Video box' : 'Picture box';
  $$('.panel[data-panel="box"] [data-for]').forEach((el) => (el.hidden = !el.dataset.for.split(' ').includes(b.type)));
  renderBoxSize();

  if (isWidget) renderWidget(b);
  else if (!isText) {
    const onColor = b.fit === 'contain' && b.pad > 0;
    const ci = cropIndexFor(b), cid = b.media[ci], cutNow = libItem(cid)?.role === 'cut';
    $('#cutCtl').hidden = isLogo || !(cutNow || assets.get(cid)?.plain);
    $('#cutOn').setAttribute('aria-checked', String(cutNow));
    $('#padCtl').hidden = !(isLogo || onColor);
    const pr = $('#padRange'); pr.value = Math.round((b.pad || 0) * 100); setFill(pr); $('#padVal').textContent = `${Math.round((b.pad || 0) * 100)}%`;
    $('#tintCtl').hidden = !isLogo;
    const tint = b.tint === null ? 'own' : b.tint === 'auto' ? 'auto' : b.tint === '#FFFFFF' ? 'white' : 'dark';
    $$('#tintSeg button').forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.tint === tint)));
    $('#mediaTitle').textContent = isLogo ? 'Logo' : b.media.length > 1 ? 'In this box' : kinds[0] === 'video' ? 'Video' : 'Picture';
    const strip = $('#mediaStrip');
    strip.replaceChildren(...b.media.map((id, i) => {
      const li = document.createElement('li');
      li.append(mediaThumb(assets.get(id), libItem(id)?.kind));
      li.classList.toggle('logo', !!assets.get(id)?.clear || isMark(libItem(id)));
      const acts = document.createElement('div');
      acts.className = 'mini-acts';
      acts.innerHTML = `<button type="button" data-a="mv" aria-label="Move this picture in the box" title="Move in box">${svg('move', 13, 2)}</button><button type="button" data-a="rep" aria-label="Replace this one" title="Replace">${svg('refresh', 13, 2)}</button>${b.media.length > 1 ? `<button type="button" data-a="rm" aria-label="Take this one out" title="Take out">${svg('x', 13, 2.25)}</button>` : ''}`;
      $('[data-a="rep"]', acts).addEventListener('click', () => openPicker({ kind: 'replace', box: b.id, index: i }));
      $('[data-a="mv"]', acts).addEventListener('click', () => board.startAdjust(b.id, i));
      li.dataset.keepAdjust = '';
      const rm = $('[data-a="rm"]', acts);
      if (rm) rm.addEventListener('click', () => { b.media.splice(i, 1); board.refresh(); commit(); renderAll(); });
      li.append(acts);
      return li;
    }));
    $$('#fitSeg button').forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.fit === (onColor && !isLogo ? 'color' : b.fit))));
    $('#fitSeg [data-fit="color"]').hidden = isLogo;
    $('#fitSeg').className = `seg ${isLogo ? 'seg-2' : 'seg-3'}`;
    renderCrop();
    c.behindCtl.el.hidden = b.fit !== 'contain';
    c.behindCtl.update();
    $('#showOpts').hidden = b.media.length < 2;
    $$('#showSeg button').forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.show === b.show.mode)));
    const er = $('#everyRange'); er.value = b.show.every; setFill(er); $('#everyVal').textContent = `${b.show.every} s`;
  } else {
    c.fillCtl.update();
  }

  $('#layersTitle').textContent = isText ? 'Text' : 'Caption';
  $('#layerAdd span').textContent = isText || b.layers.length ? 'Add text' : 'Add caption';
  $('#layerAdd').disabled = b.layers.length >= 8;
  $('#scrimRow').hidden = isText || !b.layers.length;
  $('#scrimOn').setAttribute('aria-checked', String(b.scrim));
  const wrap = $('#layers');
  const ids = b.layers.map((l) => l.id).join();
  if (rebuild || wrap.dataset.key !== `${b.id}|${ids}`) {
    wrap.dataset.key = `${b.id}|${ids}`;
    wrap.replaceChildren();
    layerCards.clear();
    b.layers.forEach((l) => { const card = makeLayerCard(l); wrap.append(card.el); layerCards.set(l.id, card); });
  }
  b.layers.forEach((l, i) => { const card = layerCards.get(l.id); if (card) card.update(l, i, b.layers.length); });

  const chips = $('#boxMotionChips');
  const list = isWidget ? WIDGET_MOTIONS : isText ? TEXT_MOTIONS : MEDIA_MOTIONS;
  if (chips.dataset.kind !== b.type) {
    chips.dataset.kind = b.type;
    chips.replaceChildren(...list.map((m) => {
      const ch = document.createElement('button');
      ch.type = 'button'; ch.className = 'chip'; ch.setAttribute('role', 'radio'); ch.dataset.m = m; ch.textContent = MOTION_NAMES[m];
      ch.addEventListener('click', () => { const bb = getBox(); if (!bb) return; bb.motion = m; board.restartMotion(); board.redrawAll(); commit(); renderBox(); renderMotion(); });
      return ch;
    }));
  }
  $$('.chip', chips).forEach((ch) => ch.setAttribute('aria-checked', String(ch.dataset.m === b.motion)));
}

function makeLayerCard(layer) {
  const el = $('#layerTpl').content.firstElementChild.cloneNode(true);
  el.dataset.id = layer.id;
  hydrateIcons(el);
  const L = () => getBox()?.layers.find((x) => x.id === layer.id);
  const live = () => { board.refresh(); commitSoon(); };
  const ta = $('.layer-text', el);
  ta.addEventListener('input', () => { const l = L(); if (!l) return; l.text = ta.value; live(); });
  ta.addEventListener('focus', () => { $$('.layer.focus').forEach((x) => x.classList.remove('focus')); el.classList.add('focus'); focusLayer = layer.id; });
  ta.addEventListener('blur', () => { commitSoon.flush(); renderTextPanel(); });
  const fontSel = $('[data-f="font"]', el);
  const o0 = document.createElement('option'); o0.value = ''; fontSel.append(o0);
  for (const f of FONTS) { const o = document.createElement('option'); o.value = f.id; o.textContent = f.name; o.style.fontFamily = cssFamily(f.id); fontSel.append(o); }
  fontSel.addEventListener('change', () => { const l = L(); if (!l) return; l.font = fontSel.value || null; board.refresh(); commit(); renderBox(); });
  const wSel = $('[data-f="weight"]', el);
  wSel.addEventListener('change', () => { const l = L(); if (!l) return; l.weight = +wSel.value; board.refresh(); commit(); });
  const out = (f, l) => { $(`[data-o="${f}"]`, el).textContent = f === 'size' ? `${l.size} px` : f === 'lh' ? l.lh.toFixed(2) : `${Math.round(l.ls * 100)}%`; };
  for (const f of ['size', 'lh', 'ls']) {
    const r = $(`[data-f="${f}"]`, el);
    r.addEventListener('input', () => { const l = L(); if (!l) return; l[f] = +r.value; setFill(r); out(f, l); live(); });
    r.addEventListener('change', () => commit());
  }
  const col = colorCtl({ label: 'Text colour', get: () => L()?.color || 'auto', set: (v) => { const l = L(); if (l) l.color = v === 'auto' || !v ? null : v; }, auto: true });
  col.onChange(() => board.refresh());
  $('.layer-color', el).append(col.el);
  const pg = $('.pos-grid', el);
  const posNames = { tl: 'top left', tc: 'top centre', tr: 'top right', ml: 'middle left', mc: 'centre', mr: 'middle right', bl: 'bottom left', bc: 'bottom centre', br: 'bottom right' };
  for (const p of POS) {
    const b = document.createElement('button');
    b.type = 'button'; b.dataset.p = p; b.setAttribute('aria-label', `Place ${posNames[p]}`); b.title = posNames[p];
    b.addEventListener('click', () => { const l = L(); if (!l) return; l.pos = p; board.refresh(); commit(); renderBox(); });
    pg.append(b);
  }
  $$('.tog', el).forEach((t) => t.addEventListener('click', () => { const l = L(); if (!l) return; l[t.dataset.t] = !l[t.dataset.t]; board.refresh(); commit(); renderBox(); }));
  $('[data-a="up"]', el).addEventListener('click', () => moveLayer(layer.id, -1));
  $('[data-a="down"]', el).addEventListener('click', () => moveLayer(layer.id, 1));
  $('[data-a="del"]', el).addEventListener('click', () => { const b = getBox(); if (!b) return; b.layers = b.layers.filter((x) => x.id !== layer.id); board.refresh(); commit(); renderAll(); });

  function update(l, i, n) {
    if (document.activeElement !== ta && ta.value !== l.text) ta.value = l.text;
    o0.textContent = `Board font (${fontById(S.font).name})`;
    fontSel.value = l.font || '';
    fontSel.style.fontFamily = cssFamily(l.font || S.font);
    wSel.value = String(l.weight);
    ta.style.fontFamily = cssFamily(l.font || S.font);
    for (const f of ['size', 'lh', 'ls']) { const r = $(`[data-f="${f}"]`, el); if (document.activeElement !== r) r.value = l[f]; setFill(r); out(f, l); }
    col.update();
    $$('button', pg).forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.p === l.pos)));
    $$('.tog', el).forEach((t) => t.setAttribute('aria-pressed', String(!!l[t.dataset.t])));
    $('[data-a="up"]', el).disabled = i === 0;
    $('[data-a="down"]', el).disabled = i === n - 1;
    el.classList.toggle('focus', focusLayer === l.id);
  }
  return { el, update };
}
function moveLayer(id, d) {
  const b = getBox();
  if (!b) return;
  const i = b.layers.findIndex((l) => l.id === id);
  const j = i + d;
  if (i < 0 || j < 0 || j >= b.layers.length) return;
  [b.layers[i], b.layers[j]] = [b.layers[j], b.layers[i]];
  board.refresh();
  commit();
  renderBox();
}
function addLayer() {
  const b = getBox();
  if (!b) return;
  const caption = b.type === 'media' && !b.layers.length;
  const l = newLayer(caption ? { text: 'Caption', size: 34, weight: 600, pos: 'bl' } : { text: 'New text', size: 36, pos: b.layers.length ? 'bl' : 'tl' });
  b.layers.push(l);
  if (caption) b.scrim = !(b.fit === 'contain' && b.pad); // on a plain colour the words read without a shade
  focusLayer = l.id;
  board.refresh();
  commit();
  renderBox();
  const ta = $(`.layer[data-id="${l.id}"] .layer-text`);
  if (ta) { ta.scrollIntoView({ block: 'nearest' }); ta.focus({ preventScroll: true }); ta.select(); }
}

/* ================= which part of the picture shows ================= */
function cropIndexFor(b) {
  if (board.adjust && board.adjust.id === b.id) return board.adjust.index;
  return 0;
}
function renderCrop() {
  const b = getBox();
  if (!b || b.type !== 'media') return;
  const i = cropIndexFor(b);
  const mid = b.media[i];
  const c = cropOf(b, mid);
  const on = !!(board.adjust && board.adjust.id === b.id);
  const mv = $('#cropMove');
  mv.setAttribute('aria-pressed', String(on));
  $('span', mv).textContent = on ? 'Done moving' : 'Move the picture';
  $('#cropLabel').textContent = b.media.length > 1 ? `Which part shows · picture ${i + 1}` : 'Which part shows';
  const z = $('#cropZoom');
  if (document.activeElement !== z) z.value = Math.round(c[2] * 100);
  setFill(z);
  $('#cropZoomVal').textContent = `${Math.round(c[2] * 100)}%`;
  $('#cropReset').hidden = c === DEFAULT_CROP;
}

/* ================= the box editor follows the tool you pick ================= */
let spotTimer;
function spotlight(tool, scroll = true) {
  const panelEl = panel('box');
  const blocks = $$('.block[data-spot]', panelEl);
  blocks.forEach((el) => el.classList.remove('spot'));
  if (!selected) return;
  if (tool !== 'text') { focusLayer = null; $$('.layer.focus').forEach((x) => x.classList.remove('focus')); }
  const hit = blocks.filter((el) => !el.hidden && el.dataset.spot.split(' ').includes(tool));
  hit.forEach((el) => { el.classList.remove('spot'); void el.offsetWidth; el.classList.add('spot'); });
  if (scroll && hit[0]) {
    const pane = mq.matches ? $('#paneRight') : $('#sheetBody');
    const top = hit[0].getBoundingClientRect().top - pane.getBoundingClientRect().top + pane.scrollTop - 16;
    pane.scrollTo({ top: Math.max(0, top), behavior: reducedMotion() ? 'auto' : 'smooth' });
  }
  clearTimeout(spotTimer);
}

/* ================= first-time tips ================= */
const TIPS = {
  board: { at: () => $('#boardWrap'), side: 'bottom', touch: 'Tap a box to edit it. Double-tap a picture and drag to move it inside its box. Double-tap words to type. Drag a box onto another to swap them. Press and hold for more.', text: 'Click a box to edit it. Drag one box onto another to swap them. Double-click a picture to choose which part of it shows. Right-click (or long-press on a phone) for more.' },
  box: { at: () => (mq.matches ? $('#paneRight') : $('.tab[data-tab="box"]')), side: mq.matches ? 'left' : 'top', touch: 'Everything about the box you tapped is here: its size, picture, text and its own motion.', text: 'This is the editor for the box you picked: its size, picture, text and its own motion. The tools on the left light up the matching part here.' },
  'crop-drag': { at: () => (mq.matches ? $('#cropMove') : board.bar), side: mq.matches ? 'left' : 'top', touch: 'Drag to choose what shows, and pinch to zoom. The faint part gets cut off. Tap anywhere else when it looks right.', text: 'Drag the picture to choose what shows. The faint part is what gets cut off. Click outside or press Done when it looks right.' },
  motion: { at: () => $('#introList'), side: mq.matches ? 'right' : 'top', text: 'The intro moves the whole board, once, as it arrives. To make one box move on its own, select that box and use Motion for this box.' },
};
const seenTips = new Set(getPref('tips', []));
let tipEl = null, tipId = null;
const tipQueue = [];
function tipOnce(id) {
  if (seenTips.has(id) || tipId === id || tipQueue.includes(id)) return;
  if (tipId) { tipQueue.push(id); return; }
  tipId = id; // taken now, shown after a short pause
  setTimeout(() => showTip(id), 350);
}
function showTip(id) {
  const t = TIPS[id];
  const anchor = t && t.at();
  if (!anchor || !anchor.getClientRects().length || seenTips.has(id)) { tipId = null; nextTip(); return; }
  tipId = id;
  tipEl = document.createElement('div');
  tipEl.className = `tip tip-${t.side}`;
  tipEl.setAttribute('role', 'status');
  tipEl.dataset.keepAdjust = '';
  tipEl.innerHTML = `<span class="tip-icon">${svg('lightbulb', 15, 2)}</span><p></p><button type="button">Got it</button>`;
  $('p', tipEl).textContent = (!mq.matches && t.touch) || t.text;
  $('button', tipEl).addEventListener('click', () => closeTip(true));
  document.body.append(tipEl);
  placeTip(anchor, t.side);
  if (!reducedMotion()) tipEl.animate([{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], { duration: 250, easing: 'cubic-bezier(.2,.8,.2,1)' });
}
function placeTip(anchor, side) {
  const r = anchor.getBoundingClientRect();
  const w = Math.min(300, innerWidth - 24);
  tipEl.style.width = `${w}px`;
  const h = tipEl.offsetHeight;
  let x, y;
  if (side === 'left') { x = r.left - w - 14; y = r.top + 24; }
  else if (side === 'right') { x = r.right + 14; y = r.top; }
  else if (side === 'top') { x = r.left + r.width / 2 - w / 2; y = r.top - h - 14; }
  else { x = r.left + r.width / 2 - w / 2; y = Math.min(r.bottom + 14, innerHeight - h - 12); }
  tipEl.style.left = `${Math.max(12, Math.min(x, innerWidth - w - 12))}px`;
  tipEl.style.top = `${Math.max(12, Math.min(y, innerHeight - h - 12))}px`;
}
function closeTip(seen) {
  if (!tipEl) return;
  if (seen) { seenTips.add(tipId); setPref('tips', [...seenTips]); }
  tipEl.remove();
  tipEl = null;
  tipId = null;
  nextTip();
}
function nextTip() { const n = tipQueue.shift(); if (n) { tipId = n; setTimeout(() => showTip(n), 250); } }
window.addEventListener('resize', () => { if (tipEl) closeTip(false); });

/* ================= menus ================= */
// While a window is open, menus and messages must sit inside it to be seen and tapped.
const onTop = (el) => { const host = $('dialog[open]') || document.body; if (el.parentElement !== host) host.append(el); };
const ctxEl = $('#ctxMenu');
let ctxOpen = false;
function openMenu(items, x, y) {
  onTop(ctxEl);
  ctxEl.replaceChildren();
  for (const it of items) {
    if (it === '-') { ctxEl.append(document.createElement('hr')); continue; }
    if (it.label) { const s = document.createElement('div'); s.className = 'ctx-label'; s.textContent = it.label; ctxEl.append(s); continue; }
    const b = document.createElement('button');
    b.type = 'button';
    b.setAttribute('role', 'menuitem');
    if (it.danger) b.className = 'danger';
    b.innerHTML = `${svg(it.icon || 'plus', 16)}<span></span>`;
    $('span', b).textContent = it.text;
    b.disabled = !!it.disabled;
    b.addEventListener('click', () => { closeMenu(); it.run(); });
    ctxEl.append(b);
  }
  ctxEl.hidden = false;
  ctxOpen = true;
  if (mq.matches) {
    const r = ctxEl.getBoundingClientRect();
    ctxEl.style.left = `${Math.max(8, Math.min(x, innerWidth - r.width - 8))}px`;
    ctxEl.style.top = `${Math.max(8, Math.min(y, innerHeight - r.height - 8))}px`;
  } else { ctxEl.style.left = ''; ctxEl.style.top = ''; }
  const first = $('button:not(:disabled)', ctxEl);
  if (first) first.focus({ preventScroll: true });
}
function closeMenu() { if (!ctxOpen) return; ctxEl.hidden = true; ctxOpen = false; }
document.addEventListener('pointerdown', (e) => { if (ctxOpen && !ctxEl.contains(e.target)) closeMenu(); }, true);
window.addEventListener('resize', closeMenu);
ctxEl.addEventListener('keydown', (e) => {
  const btns = $$('button:not(:disabled)', ctxEl);
  const i = btns.indexOf(document.activeElement);
  if (e.key === 'ArrowDown') { e.preventDefault(); btns[(i + 1) % btns.length].focus(); }
  if (e.key === 'ArrowUp') { e.preventDefault(); btns[(i - 1 + btns.length) % btns.length].focus(); }
  if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeMenu(); }
});

function showBoxMenu(id, x, y) {
  const b = getBox(id);
  if (!b) return;
  const items = [];
  if (b.type === 'media') {
    items.push({ text: 'Edit box', icon: 'pencil', run: () => select(id) });
    items.push({ text: b.media.length > 1 ? 'Replace the first one…' : 'Replace…', icon: 'refresh', run: () => openPicker({ kind: 'replace', box: id, index: 0 }) });
    items.push({ text: 'Add to this box (slideshow)…', icon: 'images', run: () => openPicker({ kind: 'addTo', box: id }) });
    items.push({ text: 'Move the picture…', icon: 'move', run: () => { select(id, { quiet: true }); board.startAdjust(id); } });
    items.push({ text: b.fit === 'cover' ? 'Show all of it' : 'Fill the box', icon: 'maximize', run: () => { b.fit = b.fit === 'cover' ? 'contain' : 'cover'; board.refresh(); commit(); renderAll(); } });
    items.push({ text: b.layers.length ? 'Edit caption' : 'Add a caption', icon: 'type', run: () => { select(id); if (!b.layers.length) addLayer(); else if (!mq.matches) startTyping(id); else focusFirstLayer(); } });
  } else if (b.type === 'widget') {
    items.push({ text: 'Edit the numbers', icon: 'pencil', run: () => { select(id); if (mq.matches) focusWidget(); } });
  } else {
    items.push({ text: 'Edit text', icon: 'pencil', run: () => { if (!mq.matches) return startTyping(id); select(id); focusFirstLayer(); } });
    items.push({ text: 'Add another line of text', icon: 'type', run: () => { select(id); addLayer(); } });
  }
  items.push('-');
  items.push({ text: 'Duplicate', icon: 'copy', run: () => duplicateBox(id), disabled: S.boxes.length >= LIMITS.boxes });
  if (S.pins[id]) items.push({ text: 'Let the layout decide its size', icon: 'reset', run: () => { delete S.pins[id]; relayout(); refresh('glide'); commit(); } });
  items.push({ text: 'Delete', icon: 'trash', danger: true, run: () => deleteBox(id) });
  openMenu(items, x, y);
}

function showCellMenu(c, r, x, y) {
  select(null);
  if (S.boxes.length >= LIMITS.boxes) { toast(`The board holds ${LIMITS.boxes} boxes. Delete one to add here.`); return; }
  openMenu(addItems({ c, r }), x, y);
}

function addItems(cell) {
  return [
    { text: 'Picture or video here…', icon: 'imagePlus', run: () => openPicker({ kind: 'cell', ...cell }) },
    '-',
    { label: 'Stats' },
    ...WIDGETS.map((w) => ({ text: w.name, icon: w.icon, run: () => addWidget(w.id, cell) })),
    '-',
    { label: 'Text' },
    ...TEXT_STYLES.map((st) => ({ text: st.name, icon: 'type', run: () => addTextBox(st.id, cell) })),
  ];
}

/* ================= brand kit ================= */
const brandFile = document.createElement('input');
brandFile.type = 'file';
brandFile.accept = 'image/*,.svg';
let brandSlot = 'logo';
const roomLeft = () => LIMITS.boxes - S.boxes.length;

function setBrandAsset(slot, id) {
  const old = S.brand[slot];
  S.brand[slot] = id;
  if (!old) return;
  for (const b of S.boxes) {
    if (!b.media.includes(old)) continue;
    b.media = id ? b.media.map((m) => (m === old ? id : m)) : b.media.filter((m) => m !== old);
    if (!b.media.length) removeBoxData(b.id);
  }
  if (selected && !getBox()) select(null);
}
function brandChanged() {
  relayout();
  refresh('glide');
  board.redrawAll();
  commit();
  updatePalette();
}
async function addLogo(file, slot) {
  const card = $(`.logo-slot[data-slot="${slot}"]`);
  card.classList.add('busy');
  try {
    const { clean, whole } = await readLogo(file);
    const name = (file.name || '').replace(/\.[^.]+$/, '') || 'Logo';
    const put = async (f, role) => {
      const id = 'img_' + uid();
      const a = await loadAsset(id, f.blob, 'image');
      a.role = role;
      try { await putBlob(id, f.blob); } catch (e) { blobsOk = false; }
      return { id, kind: 'image', w: a.w, h: a.h, name, dur: 0, sample: false, role };
    };
    const main = await put(clean || whole, slot);
    main.pair = null;
    S.library.push(main);
    if (clean && whole) { // both kept, so taking the background out can be undone
      const other = await put(whole, 'whole');
      main.pair = other.id; other.pair = main.id;
      S.library.push(other);
    }
    setBrandAsset(slot, main.id);
    if (!S.brand.colors.length) S.brand.colors = kitColors(paletteFor([main.id]));
    brandChanged();
    toast(clean && whole ? 'Logo added, background taken out' : slot === 'icon' ? 'Icon added' : 'Logo added');
  } catch (e) { toast('That file couldn’t be read. Try a PNG or SVG.'); }
  card.classList.remove('busy');
}
// Colours used on the board follow the kit: change the kit colour and every place that uses it changes too.
function placesOf(hex) {
  const out = [];
  const see = (o, k) => { if (o[k] === hex) out.push((v) => { o[k] = v; }); };
  for (const k of ['c1', 'c2', 'c3', 'pcolor']) see(S.bg, k);
  for (const b of S.boxes) { see(b, 'fill'); see(b, 'tint'); if (b.widget) { see(b.widget, 'accent'); see(b.widget, 'ink'); } for (const l of b.layers) see(l, 'color'); }
  return out;
}
function addBrandBoxes(keys) {
  const made = brandBoxes(S).filter((x) => keys.includes(x.key));
  if (!made.length) return;
  const room = roomLeft();
  if (room <= 0) { toast(`The board holds ${LIMITS.boxes} boxes. Delete one first.`); return; }
  const add = made.slice(0, room);
  for (const { box } of add) { S.boxes.push(box); S.order.push(box.id); }
  brandChanged();
  toast(add.length < made.length ? `Only ${add.length} fitted. The board holds ${LIMITS.boxes} boxes.` : `${add.length > 1 ? `${add.length} boxes` : made[0].label} added`, { label: 'Undo', run: undo });
}
// Pictures that stand on a colour, or could because they are see-through.
const behindBoxes = () => S.boxes.filter((b) => b.type === 'media' && !isMark(libItem(b.media[0])) && ((b.fit === 'contain' && b.pad > 0) || assets.get(b.media[0])?.clear));
function renderBrand() {
  const br = S.brand;
  for (const slot of ['logo', 'icon']) {
    const el = $(`.logo-slot[data-slot="${slot}"]`);
    const a = br[slot] && assets.get(br[slot]);
    el.classList.toggle('has', !!a);
    const img = $('img', el);
    img.hidden = !a;
    if (a && img.src !== a.url) img.src = a.url;
    $('.logo-add', el).hidden = !!a;
    $('.logo-pick', el).setAttribute('aria-label', a ? `Change your ${slot}` : `Add your ${slot}`);
    $('.logo-del', el).hidden = !a;
  }
  const cut = $('#logoCut'), pair = libItem(br.logo)?.pair;
  cut.closest('.ctl-row').hidden = !(pair && assets.has(pair));
  cut.setAttribute('aria-checked', String(libItem(br.logo)?.role !== 'whole'));
  $('#brandNameRow').hidden = !!br.logo;
  $('#brandLast').hidden = hasBrand(S) || !lastBrand;
  if (document.activeElement !== $('#brandName')) $('#brandName').value = br.name;

  const row = $('#brandColors');
  row.replaceChildren(...br.colors.map((hex, i) => {
    const li = document.createElement('li');
    li.innerHTML = `<label class="brand-color"><input type="color"></label><button type="button" class="brand-color-del">${svg('x', 11, 2.5)}</button>`;
    const lab = $('label', li), inp = $('input', li), del = $('button', li);
    lab.style.background = hex;
    lab.title = hex;
    inp.value = hex.toLowerCase();
    inp.setAttribute('aria-label', `Brand colour ${i + 1}, ${hex}. Change it`);
    let places = null;
    inp.addEventListener('input', () => {
      if (!places) places = placesOf(S.brand.colors[i]);
      const v = inp.value.toUpperCase();
      S.brand.colors[i] = v;
      places.forEach((f) => f(v));
      lab.style.background = v;
      board.refresh(); board.drawBg(); board.redrawAll();
    });
    inp.addEventListener('change', () => { places = null; board.redrawAll(); commit(); renderAll(); updatePalette(); });
    del.setAttribute('aria-label', `Remove brand colour ${i + 1}`);
    del.addEventListener('click', () => { S.brand.colors.splice(i, 1); board.redrawAll(); commit(); renderAll(); updatePalette(); });
    return li;
  }));
  if (br.colors.length < BRAND_COLORS) {
    const li = document.createElement('li');
    li.innerHTML = `<button type="button" class="brand-color-add" aria-label="Add a brand colour" title="Add a colour">${svg('plus', 16, 2)}</button>`;
    $('button', li).addEventListener('click', () => {
      const next = [...paletteFor(pictures().map((m) => m.id)), '#C8F135', '#2F55F5', '#E8552D', '#101114', '#F5F3EE', '#7A5CF0'].find((c) => !S.brand.colors.includes(c));
      S.brand.colors.push(next);
      board.redrawAll(); commit(); renderAll(); updatePalette();
    });
    row.append(li);
  }
  $('#brandColorNote').textContent = br.colors.length ? `Tap a colour to change it. Boxes using it change too. Up to ${BRAND_COLORS}.` : `Added from your logo, or pick your own. Up to ${BRAND_COLORS}.`;
  $('#brandFromPics').hidden = !(br.logo || pictures().some((m) => m.kind === 'image'));
  $('#brandFromPics').textContent = br.logo ? 'Take from my logo' : 'Take from my pictures';

  $('#brandBehind').hidden = !br.colors.length || !behindBoxes().some((b) => !b.pad || !br.colors.includes(b.fill));
  const made = brandBoxes(S);
  $('#brandMake').hidden = !made.length;
  $('#brandHint').hidden = !!made.length;
  $('#brandSet').disabled = roomLeft() <= 0;
  $('#brandMakeNote').textContent = roomLeft() <= 0 ? `The board is full (${LIMITS.boxes} boxes). Delete a box to add one of these.` : 'Tap one to add it. A set adds your logo, icon and colours.';
  const colors = boardInk(S.bg);
  $('#brandTiles').replaceChildren(...made.map(({ key, label, box }) => {
    const el = document.createElement('button');
    el.type = 'button';
    el.className = 'style-btn';
    el.dataset.key = key;
    el.disabled = roomLeft() <= 0;
    el.setAttribute('aria-label', `Add to the board: ${label}`);
    const c = document.createElement('canvas');
    c.width = 400; c.height = 200;
    const x = c.getContext('2d');
    drawBoxContent(x, S, box, 400, 200, assets, colors, { still: true });
    const s = document.createElement('span');
    s.textContent = label;
    el.append(c, s);
    el.addEventListener('click', () => addBrandBoxes([key]));
    return el;
  }));
}
function bindBrand() {
  for (const el of $$('.logo-slot')) {
    const slot = el.dataset.slot;
    $('.logo-pick', el).addEventListener('click', () => { brandSlot = slot; brandFile.click(); });
    $('.logo-del', el).addEventListener('click', () => { setBrandAsset(slot, null); brandChanged(); toast(`${slot === 'icon' ? 'Icon' : 'Logo'} removed`, { label: 'Undo', run: undo }); });
  }
  brandFile.addEventListener('change', () => { if (brandFile.files[0]) addLogo(brandFile.files[0], brandSlot); brandFile.value = ''; });
  $('#logoCut').addEventListener('click', () => {
    const now = libItem(S.brand.logo), other = now && libItem(now.pair);
    if (!other) return;
    setBrandAsset('logo', other.id);
    brandChanged();
  });
  $('#brandName').addEventListener('input', (e) => { S.brand.name = e.target.value; commitSoon(); });
  $('#brandName').addEventListener('change', () => { if (S.brand.name.trim() && !S.brand.colors.length) S.brand.colors = kitColors(paletteFor(pictures().map((m) => m.id))); commit(); renderAll(); updatePalette(); });
  $('#brandFromPics').addEventListener('click', () => {
    const old = S.brand.colors;
    const next = kitColors(paletteFor(S.brand.logo ? [S.brand.logo] : pictures().map((m) => m.id)));
    const moves = old.map((c, i) => [placesOf(c), next[i] || c]);
    S.brand.colors = next;
    moves.forEach(([fs, v]) => fs.forEach((f) => f(v)));
    board.refresh(); board.drawBg(); board.redrawAll(); commit(); renderAll(); updatePalette();
  });
  $('#brandSet').addEventListener('click', () => addBrandBoxes(BRAND_SET));
  const pr = $('#padRange');
  pr.addEventListener('input', () => { const b = getBox(); if (!b) return; b.pad = +pr.value / 100; setFill(pr); $('#padVal').textContent = `${pr.value}%`; board.refresh(); board.redrawAll(); });
  pr.addEventListener('change', () => { commit(); renderBox(); });
  $('#brandBehind').addEventListener('click', () => {
    const on = behindBoxes();
    for (const b of on) b.fill = null;
    for (const b of on) { b.fill = 'auto'; putOnColor(b); }
    brandChanged();
    toast(`${on.length} ${on.length > 1 ? 'pictures' : 'picture'} on your colours`, { label: 'Undo', run: undo });
  });
  $$('#tintSeg button').forEach((t) => t.addEventListener('click', () => {
    const b = getBox();
    if (!b) return;
    b.tint = { auto: 'auto', own: null, white: '#FFFFFF', dark: '#141516' }[t.dataset.tint];
    board.refresh(); board.redrawAll(); commit(); renderBox();
  }));
}

/* ================= picker: replace / add / cell / background ================= */
const pick = $('#pickDialog');
let pickTarget = null;
function pickItem(label, thumb, go) {
  const li = document.createElement('li');
  li.className = 'thumb';
  li.tabIndex = 0;
  li.setAttribute('role', 'button');
  li.setAttribute('aria-label', label);
  li.append(thumb);
  li.addEventListener('click', go);
  li.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } });
  return li;
}
function openPicker(target) {
  closeMenu();
  pickTarget = target;
  const titles = { replace: 'Replace with…', addTo: 'Add to this box', cell: 'Put in this spot', avatar: 'Add to the circles', bg: 'Background picture' };
  $('#pickTitle').textContent = titles[target.kind];
  const imagesOnly = target.kind === 'bg';
  $('#pickLib').replaceChildren(...pictures().filter((m) => !imagesOnly || m.kind === 'image').map((m) => {
    const li = pickItem(`Use ${m.name}`, mediaThumb(assets.get(m.id), m.kind), () => { pick.close(); useLibFor(m.id, target); });
    if (m.kind === 'video') li.insertAdjacentHTML('beforeend', `<span class="kind-tag">${svg('video', 11, 2)}Video</span>`);
    return li;
  }));
  $('#pickSamples').replaceChildren(...SAMPLE_NAMES.map((name, i) => {
    const img = document.createElement('img');
    img.alt = '';
    if (sampleThumbs[i]) img.src = sampleThumbs[i];
    return pickItem(`Use the sample ${name}`, img, async () => { pick.close(); await addSample(i, target); });
  }));
  pick.showModal();
}
function useLibFor(libId, target) {
  if (target.kind === 'replace') { const b = getBox(target.box); if (b) { b.media[target.index] = libId; dress(b); } }
  else if (target.kind === 'addTo') { const b = getBox(target.box); if (b && !b.media.includes(libId)) b.media.push(libId); }
  else if (target.kind === 'cell') {
    if (S.boxes.length >= LIMITS.boxes) return;
    const b = pictureBox(libId);
    S.boxes.push(b); S.order.push(b.id);
    setPin(b.id, [target.c, target.r, 1, 1]);
  } else if (target.kind === 'avatar') {
    addPics(target.box, [libId]);
  } else if (target.kind === 'bg') {
    S.bg.imageId = libId; S.bg.type = 'image';
    const pal = paletteFor([libId]); if (pal[0]) S.bg.c1 = pal[0];
  }
  relayout();
  refresh('glide');
  commit();
}

/* ================= palette ================= */
function paletteFor(ids) {
  const entries = ids.map((id) => ({ id, a: assets.get(id) }))
    .filter((e) => e.a && (e.a.kind === 'image' || e.a.el.readyState >= 2))
    .map((e) => ({ id: e.id, img: e.a.kind === 'image' ? e.a.small || e.a.img : e.a.el }));
  try { return paletteFrom(entries); } catch (e) { return []; }
}
const updatePalette = debounce(() => {
  const used = [...new Set(S.boxes.flatMap((b) => b.media))].filter((id) => !isMark(libItem(id)));
  palette = [...new Set([...S.brand.colors, ...paletteFor(used.length ? used : pictures().map((m) => m.id))])].slice(0, 9);
  renderBackground();
  if (selected) renderBox();
}, 150);

/* ================= render everything ================= */
function renderAll() {
  $('#empty').hidden = S.boxes.length > 0;
  if (S.boxes.length) tipOnce('board');
  const has = S.boxes.length > 1;
  for (const b of $$('#shuffleBtn, #shuffleBtn2, #shuffleBtn3')) b.disabled = !has;
  if (document.activeElement !== $('#projName')) $('#projName').value = S.name || '';
  $('#boardsName').textContent = boardTitle(S);
  $('#clearBtn').disabled = isBlank(S);
  renderLibrary();
  renderLayouts();
  renderBoardPanel();
  renderTextPanel();
  renderStats();
  renderBackground();
  renderMotion();
  renderBrand();
  if (selected) renderBox();
}

/* ================= my boards ================= */
const boardsDl = $('#boardsDialog');
let switching = false; // on the way from one board to another
let adding = 0; // files still being read: they belong to the board they were dropped on
let lastBrand = null; // { brand, files } from the board edited last, for a board that has none
let newestBoard = null;
const held = (fn) => async (...args) => {
  while (switching) await sleep(40);
  adding++;
  try { return await fn(...args); } finally { adding--; }
};
addFiles = held(addFiles); addSample = held(addSample); addAllSamples = held(addAllSamples); addLogo = held(addLogo); setCut = held(setCut);

const brandOf = (s) => {
  const ids = new Set([s.brand.logo, s.brand.icon].filter(Boolean));
  return { brand: { ...s.brand, colors: [...s.brand.colors] }, files: s.library.filter((m) => ids.has(m.id) || ids.has(m.pair)) };
};
function findLastBrand() {
  const b = listBoards().find((x) => x.id !== boardId && hasBrand(x.s));
  lastBrand = b ? brandOf(b.s) : null;
}

// Brings a board's files back from this browser. Only a file the browser no longer has is dropped.
// One that fails to open is tried again, then kept.
async function bringFile(m, missing) {
  if (assets.has(m.id)) return;
  const b = await getBlob(m.id);
  if (b) { const a = await loadAsset(m.id, b, m.kind); if (m.role) a.role = m.role; } else missing.add(m.id);
}
async function bringFiles(s) {
  const missing = new Set(), retry = [];
  await Promise.all(s.library.map((m) => bringFile(m, missing).catch(() => retry.push(m))));
  let failed = 0;
  for (const m of retry) { try { await bringFile(m, missing); } catch (e) { failed++; } }
  if (missing.size) s = sanitize({ ...s, library: s.library.filter((m) => !missing.has(m.id)) });
  // logo files that were swapped out or removed in an earlier visit
  const inUse = usedFiles(s);
  s.library = s.library.filter((m) => !m.role || inUse.has(m.id) || inUse.has(m.pair));
  return { s, missing: missing.size, failed };
}
function tellFiles({ missing, failed }) {
  if (failed) toast(`${failed} ${failed > 1 ? 'files' : 'file'} couldn’t open just now. Reload to try again.`);
  else if (missing) toast(`This browser cleared ${missing} saved ${missing > 1 ? 'files' : 'file'}. Add ${missing > 1 ? 'them' : 'it'} again.`);
}
// Puts a board on the screen. Its undo history starts here.
function wear(id, s, at) {
  S = s;
  boardId = id;
  editedAt = at;
  setCurrent(id);
  past.length = 0;
  future.length = 0;
  focusLayer = null;
  if (!placementValid()) relayout();
  lastSnap = JSON.stringify(S);
  dirty = true;
  persist.flush();
  updateHistoryButtons();
  findLastBrand();
  board.sync(S, 'snap');
  lastAspect = S.aspect;
  fitBoard();
  board.drawBg();
  renderAll();
  board.playIntro();
  updatePalette();
}

// Saves this board, then shows the one `make` gives. True when it worked.
async function goTo(make) {
  if (switching) return false;
  if (adding || busy) { toast(busy ? 'Your download is still being made. Try again in a moment.' : 'Your files are still being added. Try again in a moment.'); return false; }
  switching = true;
  try {
    if (board.adjust) board.endAdjust();
    select(null);
    saveNow();
    if (dirty) { toast('This board couldn’t be saved, so it stays open. Browser storage is full.'); return false; }
    const next = make();
    if (!next) { toast('That board couldn’t be opened'); return false; }
    const from = boardId, blank = isBlank(S);
    if (!blank) keepThumb(); // drawn now, stored in its own time
    const r = await bringFiles({ ...next.s, library: joinLibrary(next.s, pictures()) });
    saveNow();
    wear(next.id, r.s, next.at);
    if (blank && from !== next.id) dropBoard(from); // an untouched board leaves nothing behind
    tellFiles(r);
    return true;
  } catch (e) {
    toast('That board couldn’t be opened');
    return false;
  } finally { switching = false; }
}
const freshBoard = () => ({ id: uid(), at: Date.now(), s: defaultState() });
async function openBoard(id) {
  if (id === boardId || await goTo(() => readBoard(id))) boardsDl.close();
}
async function newBoard() {
  if (isBlank(S)) { boardsDl.close(); toast('This board is empty and ready to use'); return; }
  if (!await goTo(freshBoard)) return;
  boardsDl.close();
  toast('New board. Your last one is in My boards');
}
function duplicateBoard(id) {
  if (id === boardId) saveNow();
  const all = listBoards(), from = all.find((b) => b.id === id);
  if (!from) return;
  const s = copyOf(from.s, freeName(`${boardTitle(from.s).slice(0, 24)} copy`, all.map((b) => ({ id: b.id, name: b.s.name }))));
  const made = uid();
  if (!writeBoard(made, s)) { toast('Not copied: browser storage is full'); return; }
  getBlob(thumbKey(id)).then((b) => b && putBlob(thumbKey(made), b)).catch(() => {});
  newestBoard = made;
  renderBoards();
  toast(`“${s.name}” made`, { label: 'Open it', run: () => openBoard(made) });
}
async function deleteBoard(id) {
  const was = id === boardId;
  if (was) saveNow();
  const gone = readBoard(id);
  if (!gone) return;
  if (was) {
    const other = listBoards().find((b) => b.id !== id);
    if (!await goTo(() => other || freshBoard())) return;
  }
  dropBoard(id);
  findLastBrand();
  renderBrand();
  renderBoards();
  $('#boardNew').focus();
  toast(`“${boardTitle(gone.s)}” deleted`, { label: 'Undo', run: async () => {
    if (!writeBoard(id, gone.s, gone.at)) { toast('Browser storage is full'); return; }
    if (was) await goTo(() => readBoard(id));
    findLastBrand();
    renderBrand();
    if (boardsDl.open) renderBoards();
  } });
}
function renameBoard(id, name) {
  name = name.trim().slice(0, 40);
  if (id === boardId) { S.name = name; commit(); renderAll(); } else {
    const b = readBoard(id);
    if (b && !writeBoard(id, { ...b.s, name }, b.at)) toast('Not renamed: browser storage is full');
  }
  renderBoards();
}

/* previews: drawn from the board itself when its files are open, or from a small picture kept when you left it */
function drawThumb(s) {
  const [W, H] = SIZES[s.aspect], k = 360 / Math.max(W, H);
  const c = document.createElement('canvas');
  c.width = Math.round(W * k); c.height = Math.round(H * k);
  drawBoard(c.getContext('2d'), s, assets, { scale: k, still: true });
  return c;
}
async function keepThumb() {
  const id = boardId;
  try {
    const blob = await new Promise((r) => drawThumb(S).toBlob(r, 'image/jpeg', 0.85));
    if (blob) await putBlob(thumbKey(id), blob);
  } catch (e) { /* the outline is shown instead */ }
}
async function boardPicture(b) {
  if ([...usedFiles(b.s)].every((id) => assets.has(id))) return drawThumb(b.s);
  const blob = await getBlob(thumbKey(b.id)).catch(() => null);
  if (blob) {
    const url = URL.createObjectURL(blob);
    try { const img = await loadImg(url); img.alt = ''; return img; } finally { URL.revokeObjectURL(url); }
  }
  const el = document.createElement('div');
  el.className = 'board-outline';
  el.innerHTML = layoutPicture(b.s);
  return el.firstElementChild;
}
function renderBoards() {
  const all = listBoards();
  $('#boardsGrid').replaceChildren(...all.map((b) => {
    const s = b.id === boardId ? S : b.s;
    const now = b.id === boardId, title = boardTitle(s);
    const li = document.createElement('li');
    li.className = 'board-card' + (b.id === newestBoard ? ' new' : '');
    li.dataset.id = b.id;
    li.innerHTML = `<button type="button" class="board-open"><span class="board-pic"></span><span class="board-name"></span><small></small></button><button type="button" class="icon-btn board-more" aria-haspopup="menu">${svg('ellipsis', 16)}</button>`;
    const [open, more] = li.children;
    open.setAttribute('aria-current', String(now));
    open.setAttribute('aria-label', now ? `${title}, open now` : `Open ${title}`);
    $('.board-name', open).textContent = title;
    $('small', open).textContent = now ? 'Open now' : editedText(b.at);
    boardPicture({ ...b, s }).then((pic) => $('.board-pic', open).replaceChildren(pic)).catch(() => {});
    open.addEventListener('click', () => openBoard(b.id));
    more.setAttribute('aria-label', `More for ${title}`);
    const menu = (x, y) => openMenu([
      { text: 'Rename', icon: 'pencil', run: () => nameField(li, b.id, s.name || (title === 'Untitled board' ? '' : title)) },
      { text: 'Duplicate', icon: 'copy', run: () => duplicateBoard(b.id) },
      ...(now && !isBlank(S) ? [{ text: 'Clear…', icon: 'eraser', run: () => { boardsDl.close(); openMenu(clearItems(), x, y); } }] : []),
      '-',
      { text: 'Delete', icon: 'trash', danger: true, run: () => deleteBoard(b.id) },
    ], x, y);
    more.addEventListener('click', () => { const r = more.getBoundingClientRect(); menu(r.left, r.bottom + 4); });
    li.addEventListener('contextmenu', (e) => { e.preventDefault(); menu(e.clientX, e.clientY); });
    return li;
  }));
  newestBoard = null;
}
function nameField(li, id, value) {
  const f = document.createElement('form');
  f.className = 'board-rename';
  f.innerHTML = `<input class="input" type="text" maxlength="40" placeholder="Board name" aria-label="Board name" autocomplete="off"><button type="submit" class="btn btn-line">Rename</button>`;
  const input = $('input', f);
  let over = false;
  const end = (keep) => {
    if (over) return;
    over = true;
    if (keep) renameBoard(id, input.value); else f.remove();
    $(`.board-card[data-id="${id}"] .board-more`)?.focus();
  };
  input.value = value;
  f.addEventListener('submit', (e) => { e.preventDefault(); end(true); });
  f.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); end(false); } });
  f.addEventListener('focusout', (e) => { if (!f.contains(e.relatedTarget)) end(input.value.trim() !== value.trim()); });
  li.append(f);
  input.focus();
  input.select();
}
function openBoards() {
  closeMenu();
  saveNow();
  select(null);
  renderBoards();
  boardsDl.showModal();
  $('.board-open[aria-current="true"]')?.focus({ preventScroll: true });
}

/* clearing the board you are on */
function clearBoxes() {
  select(null);
  S.boxes = []; S.order = []; S.pins = {}; S.placement = {};
  relayout();
  refresh('glide');
  commit();
  updatePalette();
  toast('Boxes cleared. Your pictures are still in your library', { label: 'Undo', run: undo });
}
function clearAll() {
  select(null);
  const kept = hasBrand(S) ? brandOf(S) : null;
  S = { ...defaultState(), name: S.name, aspect: S.aspect, library: pictures() };
  if (kept) lastBrand = kept;
  relayout();
  refresh('glide');
  commit();
  updatePalette();
  toast('Board cleared. Your pictures are still in your library', { label: 'Undo', run: undo });
}
const clearItems = () => [
  { label: 'Clear this board' },
  { text: 'Just the boxes', icon: 'layout', disabled: !S.boxes.length, run: clearBoxes },
  { text: 'Everything: boxes, brand and background', icon: 'eraser', run: clearAll },
];
function openClearMenu() {
  const r = $('#clearBtn').getBoundingClientRect();
  openMenu(clearItems(), r.left, r.bottom + 4);
}
async function useLastBrand() {
  if (!lastBrand) return;
  const { brand, files } = lastBrand, missing = new Set();
  try { for (const m of files) await bringFile(m, missing); } catch (e) { toast('Your logo couldn’t be opened just now'); return; }
  const have = new Set(S.library.map((m) => m.id));
  S.library.push(...files.filter((m) => !missing.has(m.id) && !have.has(m.id)).map((m) => ({ ...m })));
  S.brand = { ...brand, colors: [...brand.colors], logo: missing.has(brand.logo) ? null : brand.logo, icon: missing.has(brand.icon) ? null : brand.icon };
  brandChanged();
  toast('Your last brand is here', { label: 'Undo', run: undo });
}
useLastBrand = held(useLastBrand);

function bindBoards() {
  $('#boardsBtn').addEventListener('click', openBoards);
  $('#boardNew').addEventListener('click', newBoard);
  $('#boardsClose').addEventListener('click', () => boardsDl.close());
  boardsDl.addEventListener('click', (e) => { if (e.target === boardsDl) boardsDl.close(); });
  $('#clearBtn').addEventListener('click', openClearMenu);
  $('#brandLast').addEventListener('click', () => useLastBrand());
  for (const d of $$('dialog')) d.addEventListener('close', () => { if (ctxEl.parentElement === d) closeMenu(); onTop(ctxEl); onTop($('#toast')); });
}

/* ================= theme ================= */
function applyTheme(t) {
  document.documentElement.dataset.theme = t;
  const btn = $('#themeBtn');
  setIcon($('i', btn), t === 'dark' ? 'moon' : 'sun');
  btn.setAttribute('aria-label', t === 'dark' ? 'Switch to light mode' : 'Switch to dark mode');
  btn.title = btn.getAttribute('aria-label');
  $('meta[name="theme-color"]').setAttribute('content', t === 'dark' ? '#0E0F10' : '#EEEEEB');
}

/* ================= toast ================= */
let toastTimer;
function toast(msg, action) {
  const el = $('#toast');
  onTop(el);
  el.replaceChildren();
  const span = document.createElement('span');
  span.textContent = msg;
  el.append(span);
  el.style.pointerEvents = action ? 'auto' : 'none';
  if (action) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = action.label;
    b.className = 'toast-act';
    b.addEventListener('click', () => { el.classList.remove('on'); action.run(); });
    el.append(b);
  }
  el.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('on'), action ? 5000 : 2800);
}

/* ================= download ================= */
const dl = $('#dlDialog');
const ex = Object.assign({ fmt: 'png', scale: 2, q: 0.92, gif: 480, vid: 1080, len: 0, intro: true }, getPref('export2', {}));
let lastExport = null;
const exportKey = () => JSON.stringify([lastSnap, ex]);
const VTYPE = videoType();
// A name that says what the file is: the board's name (or its first line of text),
// the shape it's for, what kind of file, and its size. e.g. "My first product - 4x5 post - picture 2160x2700.png"
const SHAPE_NAMES = { '1:1': 'square', '4:5': 'post', '9:16': 'story', '16:9': 'slide' };
function fileName(type) {
  const t = boardBoxes(S).find((b) => b.type === 'text' && b.layers.some((l) => l.text && l.text.trim()));
  const raw = (S.name && S.name.trim()) || (t && t.layers.find((l) => l.text && l.text.trim()).text) || 'Bento';
  const title = raw.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 48).trim() || 'Bento';
  const shape = `${S.aspect.replace(':', 'x')} ${SHAPE_NAMES[S.aspect] || ''}`.trim();
  const [W, H] = SIZES[S.aspect];
  let kind;
  if (ex.fmt === 'gif') { const [w, h] = dimsFor(S, ex.gif); kind = `GIF ${lengthNow()}s ${w}x${h}`; }
  else if (ex.fmt === 'video') { const [w, h] = dimsFor(S, ex.vid); kind = `video ${lengthNow()}s ${w}x${h}`; }
  else kind = `picture ${W * ex.scale}x${H * ex.scale}`;
  const ext = ex.fmt === 'video' ? videoExt(type || VTYPE) : ex.fmt;
  return `${title} - ${shape} - ${kind}.${ext}`;
}
// Saving the same thing again gets "(1)", "(2)"… so nothing is overwritten. Remembered in this browser.
function uniqueName(name) {
  const saved = getPref('saved', {});
  const n = saved[name] || 0;
  saved[name] = n + 1;
  const keys = Object.keys(saved);
  if (keys.length > 300) for (const k of keys.slice(0, keys.length - 300)) delete saved[k];
  setPref('saved', saved);
  if (!n) return name;
  const dot = name.lastIndexOf('.');
  return `${name.slice(0, dot)} (${n})${name.slice(dot)}`;
}
const moving = () => ex.fmt === 'gif' || ex.fmt === 'video';
const lengthNow = () => ex.len || suggestedLength(S, assets);

function renderDownload() {
  const [W, H] = SIZES[S.aspect];
  $$('#fmtSeg button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.fmt === ex.fmt)));
  const cards = $('#scaleCards');
  cards.replaceChildren();
  if (moving()) {
    $('#scaleLabel').textContent = 'Size';
    const list = ex.fmt === 'gif' ? GIF_SIZES : VIDEO_SIZES;
    const names = ex.fmt === 'gif' ? ['Small', 'Medium', 'Large'] : ['720p', '1080p'];
    const key = ex.fmt === 'gif' ? 'gif' : 'vid';
    list.forEach((s, i) => {
      const [w, h] = dimsFor(S, s);
      cards.append(card(names[i], `${w} × ${h}`, ex[key] === s, () => { ex[key] = s; saveEx(); renderDownload(); }));
    });
    cards.style.gridTemplateColumns = `repeat(${list.length}, minmax(0, 1fr))`;
  } else {
    cards.style.gridTemplateColumns = '';
    $('#scaleLabel').textContent = 'Sharpness';
    if (!canScale(S, ex.scale)) ex.scale = 2;
    [1, 2, 3].forEach((k) => {
      const ok = canScale(S, k);
      const c = card(`${k}×`, `${W * k} × ${H * k}`, ex.scale === k, () => { ex.scale = k; saveEx(); renderDownload(); });
      c.disabled = !ok;
      if (!ok) c.title = 'Too big for phones to draw';
      cards.append(c);
    });
  }
  $('#qualGroup').hidden = !(ex.fmt === 'jpg' || ex.fmt === 'webp');
  $$('#qualSeg button').forEach((b) => b.setAttribute('aria-pressed', String(+b.dataset.q === ex.q)));
  $('#lenGroup').hidden = !moving();
  const len = lengthNow();
  $$('#lenSeg button').forEach((b) => b.setAttribute('aria-pressed', String(+b.dataset.len === len)));
  $('#dlIntro').setAttribute('aria-checked', String(ex.intro));
  $('#dlIntro').closest('.ctl-row').hidden = S.intro === 'none';
  const hint = $('#dlHint');
  const still = !hasMovement(S, assets);
  if (ex.fmt === 'video' && !VTYPE) hint.textContent = 'This browser can’t make videos. Try GIF, or use Chrome, Edge or Safari.';
  else if (moving() && still) hint.textContent = 'Nothing moves on this board yet. Pick an intro under Motion, or select a box and give it motion.';
  else if (ex.fmt === 'video') hint.textContent = VTYPE === 'video/mp4' && typeof VideoEncoder !== 'undefined' ? `Made frame by frame, so the intro plays smoothly. Saved as MP4, no sound.` : `Recorded as it plays, so a ${len} s video takes about ${len} s. Saved as ${videoExt(VTYPE).toUpperCase()}, no sound.`;
  else if (ex.fmt === 'gif') hint.textContent = 'Plays the intro, then each box’s own motion. Bigger sizes take longer to make.';
  else if (ex.fmt === 'png') hint.textContent = '2× is the sharp one for posts. PNG keeps every detail.';
  else hint.textContent = `${ex.fmt === 'jpg' ? 'JPG' : 'WebP'} makes a smaller file. Best keeps it closest to the screen.`;
  $('#saveBtn').disabled = ex.fmt === 'video' && !VTYPE;
  $('#saveLabel').textContent = ex.fmt === 'video' ? `Save ${len} s video` : ex.fmt === 'gif' ? `Save ${len} s GIF` : `Save ${S.aspect} ${ex.fmt.toUpperCase()} · ${ex.scale}×`;
  $('#shareBtn').hidden = !canShareFiles();
}
function card(title, sub, pressed, onClick) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'card';
  b.setAttribute('aria-pressed', String(pressed));
  b.innerHTML = '<strong></strong><span></span>';
  b.querySelector('strong').textContent = title;
  b.querySelector('span').textContent = sub;
  b.addEventListener('click', onClick);
  return b;
}
function saveEx() { setPref('export2', ex); }
function canShareFiles() {
  try {
    return !!(navigator.canShare && navigator.canShare({ files: [new File([new Blob(['x'], { type: 'image/png' })], 'x.png', { type: 'image/png' })] })) && matchMedia('(pointer: coarse)').matches;
  } catch (e) { return false; }
}

async function makeExport(onProgress) {
  commitSoon.flush();
  const key = exportKey();
  if (lastExport && lastExport.key === key) return lastExport;
  await fontsReadyFor(S);
  let blob;
  const opts = { seconds: lengthNow(), intro: ex.intro, onProgress };
  if (ex.fmt === 'gif') blob = await exportGif(S, assets, { ...opts, short: ex.gif });
  else if (ex.fmt === 'video') blob = await exportVideo(S, assets, { ...opts, short: ex.vid });
  else blob = await exportStill(S, assets, { format: ex.fmt, scale: ex.scale, quality: ex.q });
  lastExport = { key, blob, name: fileName(blob.type) };
  return lastExport;
}
function saveBlob(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
let busy = false;
async function onSave(share = false) {
  if (busy) return;
  busy = true;
  const btn = $('#saveBtn');
  const prog = $('.save-progress', btn);
  const label = $('#saveLabel');
  const word = ex.fmt === 'video' ? 'Making your video' : ex.fmt === 'gif' ? 'Making your GIF' : 'Drawing';
  const busyTimer = setTimeout(() => { btn.dataset.state = 'busy'; label.textContent = `${word}…`; }, 300);
  try {
    const out = await makeExport((p) => { prog.style.width = `${Math.round(p * 100)}%`; label.textContent = `${word}… ${Math.round(p * 100)}%`; });
    clearTimeout(busyTimer);
    const name = uniqueName(out.name);
    if (share) {
      try { await navigator.share({ files: [new File([out.blob], name, { type: out.blob.type })], title: 'Bento Maker' }); }
      catch (e) { if (e.name === 'AbortError') { btn.dataset.state = ''; renderDownload(); return; } saveBlob(out.blob, name); }
    } else saveBlob(out.blob, name);
    btn.dataset.state = 'done';
    label.textContent = share ? 'Shared' : 'Saved';
    await sleep(1500);
    btn.dataset.state = '';
    renderDownload();
  } catch (e) {
    clearTimeout(busyTimer);
    btn.dataset.state = '';
    renderDownload();
    toast(e && e.message ? e.message : 'That download didn’t work. Try PNG.');
  } finally {
    prog.style.width = '0';
    busy = false;
  }
}
function openDownload() {
  if (!S.boxes.length) { toast('Add some pictures or text first'); return; }
  select(null);
  renderDownload();
  dl.showModal();
}

/* ================= wiring ================= */
function bind() {
  bindTyping();
  bindBrand();
  // Click the empty space (around the board, or the board between boxes) to deselect.
  let downAt = null, wasAdjusting = false, wasMenu = false;
  window.addEventListener('pointerdown', (e) => { downAt = [e.clientX, e.clientY]; wasAdjusting = !!board.adjust; wasMenu = ctxOpen; }, true);
  $('#stage').addEventListener('click', (e) => {
    if (!selected || wasAdjusting || wasMenu) return;
    if (downAt && Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) > 6) return; // it was a drag
    if (e.target.closest('.box, .sel, .adjust-bar, .empty, .tip, button, input, a, [role=menu]')) return;
    select(null);
  });
  $('#undoBtn').addEventListener('click', undo);
  $('#redoBtn').addEventListener('click', redo);
  $('#themeBtn').addEventListener('click', () => {
    const t = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    applyTheme(t);
    try { localStorage.setItem('bento:theme', t); } catch (e) { /* ignore */ }
  });
  for (const b of $$('#shuffleBtn, #shuffleBtn2, #shuffleBtn3')) b.addEventListener('click', shuffle);
  $('#mineSave').addEventListener('click', () => { if ($('#mineForm').hidden || renaming) openMineForm(); else closeMineForm(); });
  $('#mineForm').addEventListener('submit', (e) => { e.preventDefault(); submitMine(); });
  $('#mineCancel').addEventListener('click', () => closeMineForm());
  $('#mineForm').addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeMineForm(); } });
  $('#downloadBtn').addEventListener('click', openDownload);
  $('#projName').addEventListener('input', (e) => { S.name = e.target.value; commitSoon(); });
  bindBoards();

  $$('.rail-btn').forEach((b) => b.addEventListener('click', () => setTool(b.dataset.tool)));
  $$('.tab').forEach((t) => t.addEventListener('click', () => setTab(t.dataset.tab)));

  // files
  const fileInput = $('#fileInput');
  const choose = (target = null) => { pendingTarget = target; fileInput.accept = target && ['bg', 'avatar'].includes(target.kind) ? 'image/*' : 'image/*,video/*'; fileInput.click(); };
  $('#dropzone').addEventListener('click', () => choose());
  $('#emptyChoose').addEventListener('click', () => choose());
  $('#pickDevice').addEventListener('click', () => { const t = pickTarget; pick.close(); choose(t); });
  fileInput.addEventListener('change', () => { if (fileInput.files.length) addFiles(fileInput.files); fileInput.value = ''; });
  $('#sampleAll').addEventListener('click', addAllSamples);
  $('#emptySample').addEventListener('click', addAllSamples);
  $('#emptyText').addEventListener('click', () => addTextBox('headline-line'));
  $('#pickClose').addEventListener('click', () => pick.close());
  pick.addEventListener('click', (e) => { if (e.target === pick) pick.close(); });

  let dragDepth = 0;
  const veil = $('#dropVeil');
  const hasFiles = (e) => e.dataTransfer && [...e.dataTransfer.types].includes('Files');
  window.addEventListener('dragenter', (e) => { if (!hasFiles(e)) return; e.preventDefault(); dragDepth++; veil.classList.add('on'); });
  window.addEventListener('dragover', (e) => { if (hasFiles(e)) e.preventDefault(); });
  window.addEventListener('dragleave', (e) => { if (!hasFiles(e)) return; dragDepth = Math.max(0, dragDepth - 1); if (!dragDepth) veil.classList.remove('on'); });
  window.addEventListener('drop', (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    const slot = document.elementsFromPoint(e.clientX, e.clientY).map((x) => x.closest('.logo-slot')).find(Boolean);
    if (slot && e.dataTransfer.files[0]) { dragDepth = 0; veil.classList.remove('on'); addLogo(e.dataTransfer.files[0], slot.dataset.slot); return; }
    dragDepth = 0;
    veil.classList.remove('on');
    addFiles(e.dataTransfer.files, null);
  });
  window.addEventListener('paste', (e) => {
    const files = [...(e.clipboardData?.files || [])].filter((f) => isImage(f) || isVideo(f));
    if (files.length) { e.preventDefault(); addFiles(files, null); }
  });

  // board panel
  $$('#aspectSeg button').forEach((b) => b.addEventListener('click', () => { if (S.aspect === b.dataset.aspect) return; S.aspect = b.dataset.aspect; S.rows = 0; S.dcols = 0; S.drows = 0; gridChanged(); }));
  $$('.stepper[data-stepper]').forEach((st) => st.querySelectorAll('[data-step]').forEach((b) => b.addEventListener('click', () => stepGrid(st.dataset.stepper, +b.dataset.step))));
  $('#rowsAuto').addEventListener('click', () => { S[isDesigned(S.layout) ? 'drows' : 'rows'] = 0; gridChanged(); });
  $('#colsAuto').addEventListener('click', () => { S.dcols = 0; gridChanged(); });
  const gap = $('#gapRange'), rad = $('#radiusRange');
  gap.addEventListener('input', () => { S.gap = +gap.value; setFill(gap); $('#gapVal').textContent = `${S.gap} px`; board.sync(S, 'snap'); });
  rad.addEventListener('input', () => { S.radius = +rad.value; setFill(rad); $('#radiusVal').textContent = `${S.radius} px`; board.sync(S, 'snap'); });
  gap.addEventListener('change', () => { commit(); renderLayouts(); });
  rad.addEventListener('change', () => { commit(); renderLayouts(); });

  // text panel
  $('#boardFont').addEventListener('change', (e) => { S.font = e.target.value; board.redrawAll(); commit(); renderAll(); });

  // background
  $$('#bgTypeSeg button').forEach((b) => b.addEventListener('click', () => {
    S.bg.type = b.dataset.bg;
    if (S.bg.type === 'image' && !S.bg.imageId) {
      const firstImg = pictures().find((m) => m.kind === 'image');
      if (firstImg) { S.bg.imageId = firstImg.id; S.bg.blur = 24; S.bg.shade = 0.2; const pal = paletteFor([firstImg.id]); if (pal[0]) S.bg.c1 = pal[0]; }
      else openPicker({ kind: 'bg' });
    }
    bgAfter(); renderBackground(); drawStylePreviews(); commit();
  }));
  $$('#gradKindSeg button').forEach((b) => b.addEventListener('click', () => { S.bg.kind = b.dataset.kind; bgAfter(); renderBackground(); commit(); }));
  const rng = (id, fn) => { const r = $(id); r.addEventListener('input', () => { fn(+r.value); setFill(r); bgAfter(); renderBackground(); }); r.addEventListener('change', commit); };
  rng('#angleRange', (v) => { S.bg.angle = v; });
  rng('#pscaleRange', (v) => { S.bg.pscale = v / 100; });
  rng('#blurRange', (v) => { S.bg.blur = v; });
  rng('#shadeRange', (v) => { S.bg.shade = v / 100; });
  $('#grainOn').addEventListener('click', () => { S.bg.grain = !S.bg.grain; bgAfter(); renderBackground(); commit(); });
  $('#bgPick').addEventListener('click', () => openPicker({ kind: 'bg' }));
  $('#matchBtn').addEventListener('click', () => {
    const list = matches(palette);
    if (!list.length) return;
    const m = list[matchIndex % list.length];
    matchIndex++;
    S.bg = { ...S.bg, c1: m.c1, c2: m.c2, c3: '', type: m.type === 'grain' ? 'color' : m.type, grain: m.type === 'grain' };
    bgAfter(); renderBackground(); drawStylePreviews(); commit();
  });

  // motion
  $$('#introList button').forEach((b) => b.addEventListener('click', () => { S.intro = b.dataset.intro; commit(); renderMotion(); board.playIntro(); }));
  $('#playIntro').addEventListener('click', () => {
    if (S.intro === 'none') { toast('Pick an intro first'); return; }
    if (reducedMotion()) { toast('Your device asks for less motion, so the intro is skipped here. It still plays in downloads.'); return; }
    board.playIntro();
  });
  onReducedMotionChange(() => { renderMotion(); board.redrawAll(); });

  // box inspector
  $('#boxDel').addEventListener('click', () => selected && deleteBox(selected));
  $('#boxDup').addEventListener('click', () => selected && duplicateBox(selected));
  $('#boxClose').addEventListener('click', () => select(null));
  $$('.stepper[data-boxstep]').forEach((st) => st.querySelectorAll('[data-step]').forEach((b) => b.addEventListener('click', () => stepBox(st.dataset.boxstep, +b.dataset.step))));
  $('#sizeReset').addEventListener('click', () => { if (!selected) return; delete S.pins[selected]; relayout(); refresh('glide'); commit(); });
  $('#mediaAdd').addEventListener('click', () => selected && openPicker({ kind: 'addTo', box: selected }));
  $('#cropMove').addEventListener('click', () => {
    if (!selected) return;
    if (board.adjust && board.adjust.id === selected) board.endAdjust(); else board.startAdjust(selected, 0);
  });
  $('#cropReset').addEventListener('click', () => { const b = getBox(); if (b) board.onCrop(b.id, b.media[cropIndexFor(b)], null, true); });
  const cz = $('#cropZoom');
  cz.addEventListener('input', () => {
    const b = getBox(); if (!b) return;
    const mid = b.media[cropIndexFor(b)];
    const c = cropOf(b, mid);
    board.onCrop(b.id, mid, [c[0], c[1], +cz.value / 100], false);
  });
  cz.addEventListener('change', commit);
  $('#boxMotionGo').addEventListener('click', () => {
    if (!selected) return;
    if (!mq.matches) setTab('box');
    spotlight('motion');
  });
  $$('#fitSeg button').forEach((b) => b.addEventListener('click', () => { const bx = getBox(); if (!bx) return; 
    if (b.dataset.fit === 'color') putOnColor(bx);
    else { bx.fit = b.dataset.fit; if (!isMark(libItem(bx.media[0]))) bx.pad = 0; }
    board.refresh(); board.redrawAll(); commit(); renderBox(); renderLayouts(); renderBrand(); }));
  $('#cutOn').addEventListener('click', async () => {
    const bx = getBox(), sw = $('#cutOn');
    if (!bx || sw.disabled) return;
    const on = sw.getAttribute('aria-checked') !== 'true';
    sw.disabled = true; sw.setAttribute('aria-checked', String(on)); // answers at once, then does the work
    await new Promise((r) => setTimeout(r, 30));
    await setCut(bx, cropIndexFor(bx), on);
    sw.disabled = false;
    renderBox();
  });
  $$('#showSeg button').forEach((b) => b.addEventListener('click', () => { const bx = getBox(); if (!bx) return; bx.show.mode = b.dataset.show; board.restartMotion(); commit(); renderBox(); }));
  const er = $('#everyRange');
  er.addEventListener('input', () => { const bx = getBox(); if (!bx) return; bx.show.every = +er.value; setFill(er); $('#everyVal').textContent = `${bx.show.every} s`; board.refresh(); });
  er.addEventListener('change', commit);
  $('#layerAdd').addEventListener('click', addLayer);
  $('#scrimOn').addEventListener('click', () => { const bx = getBox(); if (!bx) return; bx.scrim = !bx.scrim; board.refresh(); commit(); renderBox(); });

  // download
  $('#dlClose').addEventListener('click', () => dl.close());
  dl.addEventListener('click', (e) => { if (e.target === dl) dl.close(); });
  $$('#fmtSeg button').forEach((b) => b.addEventListener('click', () => { ex.fmt = b.dataset.fmt; saveEx(); renderDownload(); }));
  $$('#qualSeg button').forEach((b) => b.addEventListener('click', () => { ex.q = +b.dataset.q; saveEx(); renderDownload(); }));
  $$('#lenSeg button').forEach((b) => b.addEventListener('click', () => { ex.len = +b.dataset.len; saveEx(); renderDownload(); }));
  $('#dlIntro').addEventListener('click', () => { ex.intro = !ex.intro; saveEx(); renderDownload(); });
  $('#saveBtn').addEventListener('click', () => onSave(false));
  $('#shareBtn').addEventListener('click', () => onSave(true));

  // keyboard
  document.addEventListener('keydown', (e) => {
    const typing = e.target.closest && e.target.closest('input, textarea, select, [contenteditable]');
    const mod = e.ctrlKey || e.metaKey;
    if (mod && boardsDl.open) return;
    if (mod && e.key.toLowerCase() === 'z' && !typing) { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
    if (mod && e.key.toLowerCase() === 'y' && !typing) { e.preventDefault(); redo(); return; }
    if (mod && e.key.toLowerCase() === 'd' && !typing && selected) { e.preventDefault(); duplicateBox(selected); return; }
    if (typing || $('dialog[open]') || mod || e.altKey) return;
    if (e.key === 's' || e.key === 'S') { e.preventDefault(); shuffle(); }
    if ((e.key === 'Delete' || e.key === 'Backspace') && selected && !e.target.closest('.box')) { e.preventDefault(); deleteBox(selected); }
    if (e.key === 'Escape') { if (ctxOpen) closeMenu(); else if (tipEl) closeTip(true); else if (board.adjust) board.endAdjust(); else select(null); }
  });

  mq.addEventListener('change', () => { closeMenu(); placePanels(); });
  onFontLoaded(debounce(() => { board.fontTick++; board.redrawAll(); drawStylePreviews(); drawLooks(); }, 60));
}

/* ================= start ================= */
// Phones can drop a hidden page at any moment: save before that, and redraw on the way back
// (a phone may also have cleared the drawings to free memory).
function saveNow() { commitSoon.flush(); persist.flush(); }
let booted = false;
document.addEventListener('visibilitychange', () => {
  if (!booted) return;
  if (document.hidden) saveNow(); else { board.drawBg(); board.redrawAll(); }
});
window.addEventListener('pagehide', () => { if (booted) saveNow(); });
window.addEventListener('pageshow', (e) => { if (booted && e.persisted) { board.drawBg(); board.redrawAll(); } });

async function init() {
  hydrateIcons();
  applyTheme(document.documentElement.dataset.theme === 'light' ? 'light' : 'dark');
  bind();
  placePanels();

  const r = await bringFiles(S);
  booted = true;
  wear(boardId, r.s, editedAt);
  renderSamples();
  tellFiles(r);

  // tidy up files no board points to any more
  try {
    const keep = filesInUse();
    if (keep) S.library.forEach((m) => keep.add(m.id)); // even if this board could not be saved
    if (keep) for (const k of await allBlobKeys()) if (!keep.has(k)) delBlob(k).catch(() => {});
  } catch (e) { /* ignore */ }
}

init();
