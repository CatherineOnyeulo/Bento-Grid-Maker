// The on-screen board. Each box is drawn by draw.js (the same code the downloads use) into its own canvas.
// Boxes glide between places, can be dragged onto each other to swap, resized with snapping handles,
// and right-clicked (or long-pressed) for a menu.
import { geometry, boardBoxes, emptyCells } from './layout.js';
import { drawBackground, drawBoxContent, boardInk, introAt, introLength, assembleFrom, boxMotionAt, boxIsLive, placeMedia, cropOf, slideState, isMark } from './draw.js';
import { describeWidget } from './widgetdata.js';
import { easeGlide, reducedMotion, clamp } from './util.js';

const GLIDE_MS = 460;
const lerpRect = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, w: a.w + (b.w - a.w) * t, h: a.h + (b.h - a.h) * t });
const sameRect = (a, b) => Math.abs(a.x - b.x) < 0.5 && Math.abs(a.y - b.y) < 0.5 && Math.abs(a.w - b.w) < 0.5 && Math.abs(a.h - b.h) < 0.5;
const HANDLES = ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw'];

export class Board {
  constructor(o) {
    Object.assign(this, o);
    this.el = o.board;
    this.boxes = new Map();
    this.cells = [];
    this.scale = 1;
    this.S = null;
    this.raf = 0;
    this.t0 = performance.now();
    this.introStart = null;
    this.selected = null;
    this.press = null;
    this.target = null;
    this.fontTick = 0;
    this._frame = this._frame.bind(this);

    // selection overlay: ring + handles, above the boxes
    this.sel = document.createElement('div');
    this.sel.className = 'sel';
    this.sel.hidden = true;
    for (const h of HANDLES) {
      const d = document.createElement('span');
      d.className = `handle h-${h}`;
      d.dataset.h = h;
      d.addEventListener('pointerdown', (e) => this._resizeDown(e, h));
      d.addEventListener('pointermove', (e) => this._resizeMove(e));
      d.addEventListener('pointerup', (e) => this._resizeUp(e));
      d.addEventListener('pointercancel', (e) => this._resizeUp(e));
      this.sel.append(d);
    }
    this.el.append(this.sel);

    // moving a picture inside its box: a faint view of the whole picture, and a small bar
    this.adjust = null;
    this.ghost = document.createElement('canvas');
    this.ghost.className = 'adjust-ghost';
    this.ghost.hidden = true;
    this.ghost.setAttribute('aria-hidden', 'true');
    this.el.insertBefore(this.ghost, this.sel);
    this.bar = document.createElement('div');
    this.bar.className = 'adjust-bar';
    this.bar.hidden = true;
    this.bar.innerHTML = '<span class=\"t-fine\">Drag to move · scroll to zoom</span><span class=\"t-coarse\">Pinch to zoom</span><button type="button" data-a="reset">Centre</button><button type="button" data-a="done" class="done">Done</button>';
    this.bar.addEventListener('pointerdown', (e) => e.stopPropagation());
    this.bar.querySelector('[data-a="done"]').addEventListener('click', () => this.endAdjust());
    this.bar.querySelector('[data-a="reset"]').addEventListener('click', () => {
      const a = this.adjust;
      if (a) this.onCrop(a.id, a.mid, null, true);
    });
    this.el.append(this.bar);
    document.addEventListener('pointerdown', (e) => {
      const a = this.adjust;
      if (!a) return;
      // a second finger while moving a picture: pinch to zoom, wherever it lands
      if (this.press && this.press.crop && e.pointerType === 'touch') {
        if (!this.pinch && e.pointerId !== this.press.id) this._pinchStart(e);
        e.preventDefault(); e.stopPropagation();
        return;
      }
      const b = this.boxes.get(a.id);
      if (b && b.el.contains(e.target)) return;
      if (this.bar.contains(e.target) || (e.target.closest && e.target.closest('[data-keep-adjust]'))) return;
      this.endAdjust();
    }, true);
    document.addEventListener('pointermove', (e) => this._pinchMove(e), true);
    for (const type of ['pointerup', 'pointercancel']) document.addEventListener(type, (e) => this._pinchEnd(e), true);
  }

  _pinchStart(e) {
    const p = this.press;
    const c = cropOf(p.b.box, this.adjust.mid);
    this.pinch = { id: e.pointerId, a: { x: p.x ?? p.sx, y: p.y ?? p.sy }, b: { x: e.clientX, y: e.clientY }, z0: c[2] };
    this.pinch.d0 = Math.max(20, Math.hypot(this.pinch.a.x - e.clientX, this.pinch.a.y - e.clientY));
    p.moved = true;
  }
  _pinchMove(e) {
    const q = this.pinch, p = this.press;
    if (!q || !p || !this.adjust || (e.pointerId !== q.id && e.pointerId !== p.id)) return;
    e.stopPropagation();
    const at = e.pointerId === q.id ? q.b : q.a;
    at.x = e.clientX; at.y = e.clientY;
    const c = cropOf(p.b.box, this.adjust.mid);
    this.onCrop(this.adjust.id, this.adjust.mid, [c[0], c[1], clamp((q.z0 * Math.hypot(q.a.x - q.b.x, q.a.y - q.b.y)) / q.d0, 1, 4)], false);
  }
  _pinchEnd(e) {
    const q = this.pinch, p = this.press;
    if (!q || (e.pointerId !== q.id && !(p && e.pointerId === p.id))) return;
    this.pinch = null;
    if (!p || !this.adjust) return;
    // carry on dragging from here with the finger that is left
    p.sx = q.a.x; p.sy = q.a.y;
    p.c0 = cropOf(p.b.box, this.adjust.mid).slice();
  }

  /* ---------- move the picture inside its box ---------- */
  startAdjust(id, index) {
    const b = this.boxes.get(id);
    if (!b || b.box.type !== 'media' || !b.box.media.length) return;
    if (this.adjust) this.endAdjust(true);
    if (index == null) index = b.box.media.length > 1 ? slideState(b.box, performance.now() - this.t0, false, true).k : 0;
    index = clamp(index, 0, b.box.media.length - 1);
    this.adjust = { id, index, mid: b.box.media[index], gkey: '' };
    b.el.classList.add('adjusting');
    this.sel.hidden = true;
    this.ghost.hidden = false;
    this.bar.hidden = false;
    b.key = '';
    if (this.onAdjust) this.onAdjust(id, index);
    this._kick();
  }
  endAdjust(quiet = false) {
    const a = this.adjust;
    if (!a) return;
    this.adjust = null;
    const b = this.boxes.get(a.id);
    if (b) { b.el.classList.remove('adjusting'); b.key = ''; }
    this.ghost.hidden = true;
    this.bar.hidden = true;
    this.setSelected(this.selected);
    if (!quiet && this.onAdjustEnd) this.onAdjustEnd(a.id);
    this._kick();
  }
  _cropDrag(b, p, e) {
    const a = this.adjust;
    const asset = this.assets.get(a.mid);
    if (!asset) return;
    const r = b.to;
    const c0 = p.c0;
    const { dw, dh } = placeMedia(asset, r.w, r.h, b.box.fit, c0, b.box.pad);
    const dx = (e.clientX - p.sx) / this.scale, dy = (e.clientY - p.sy) / this.scale;
    const fx = dw > r.w + 0.5 ? clamp(c0[0] - dx / (dw - r.w), 0, 1) : c0[0];
    const fy = dh > r.h + 0.5 ? clamp(c0[1] - dy / (dh - r.h), 0, 1) : c0[1];
    this.onCrop(a.id, a.mid, [fx, fy, c0[2]], false);
  }
  _wheel(e, b) {
    const a = this.adjust;
    if (!a || a.id !== b.id) return;
    e.preventDefault();
    const c = cropOf(b.box, a.mid);
    const z = clamp(c[2] * Math.exp(-e.deltaY * 0.0015), 1, 4);
    this.onCrop(a.id, a.mid, [c[0], c[1], z], false);
    clearTimeout(this._wheelDone);
    this._wheelDone = setTimeout(() => this.onCrop(a.id, a.mid, cropOf(b.box, a.mid), true), 350);
  }

  get dpr() { return Math.min(window.devicePixelRatio || 1, 2.5); }

  setScale(s) {
    if (!this.S) return;
    const g = geometry(this.S);
    this.scale = s;
    this.wrap.style.width = `${Math.round(g.W * s)}px`;
    this.wrap.style.height = `${Math.round(g.H * s)}px`;
    this.el.style.width = `${g.W}px`;
    this.el.style.height = `${g.H}px`;
    this.el.style.transform = `scale(${s})`;
    this.el.style.setProperty('--inv', String(1 / s));
    this.drawBg();
    this.redrawAll();
  }

  drawBg() {
    if (!this.S) return;
    const g = geometry(this.S);
    const c = this.bgCanvas;
    const k = this.scale * this.dpr;
    const w = Math.max(1, Math.round(g.W * k)), h = Math.max(1, Math.round(g.H * k));
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    const ctx = c.getContext('2d');
    ctx.setTransform(w / g.W, 0, 0, h / g.H, 0, 0);
    drawBackground(ctx, this.S.bg, g.W, g.H, this.assets);
  }

  // mode: 'glide' (animate to new places), 'snap' (jump), 'intro' (play the board intro)
  sync(S, mode = 'glide') {
    this.S = S;
    const g = (this.g = geometry(S));
    this.colors = boardInk(S.bg);
    const reduce = reducedMotion();
    const now = performance.now();
    const live = new Set();
    const list = boardBoxes(S).filter((b) => S.placement[b.id]);

    list.forEach((box, i) => {
      live.add(box.id);
      const target = g.rect(S.placement[box.id]);
      let b = this.boxes.get(box.id);
      if (!b) {
        b = this._create(box);
        this.boxes.set(box.id, b);
        b.cur = { ...target };
        b.to = { ...target };
        if (!reduce && mode === 'glide') {
          b.el.animate([{ opacity: 0, scale: '0.94' }, { opacity: 1, scale: '1' }], { duration: 260, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'backwards' });
        }
      } else {
        b.to = { ...target };
        if (mode === 'glide' && !reduce && !sameRect(b.cur, target)) {
          b.from = { ...b.cur };
          b.start = now;
          b.dur = GLIDE_MS;
        } else if (!b.drag) {
          b.from = null;
          b.cur = { ...target };
        }
      }
      b.box = box;
      b.idx = i;
      b.key = '';
      b.el.style.borderRadius = `${g.radius}px`;
      const logo = box.type === 'media' && isMark(this.assets.get(box.media[0]));
      const what = box.type === 'widget' ? describeWidget(box.widget) : logo ? 'Logo' : box.swatches ? 'Your brand colours' : box.type === 'text' && !box.layers.length ? 'Colour box' : box.type === 'text' ? `Text: ${box.layers.map((l) => l.text).join(' / ').slice(0, 80) || 'empty'}` : `${box.media.length > 1 ? `Slideshow of ${box.media.length}` : 'Picture'}`;
      b.el.setAttribute('aria-label', `${what}. Box ${i + 1} of ${list.length}. Arrow keys swap it with a neighbour. Delete removes it.`);
    });
    this.count = list.length;

    for (const [id, b] of this.boxes) {
      if (live.has(id)) continue;
      this.boxes.delete(id);
      if (reduce || mode === 'snap') { b.el.remove(); continue; }
      b.el.style.pointerEvents = 'none';
      const anim = b.el.animate([{ opacity: 1, scale: '1' }, { opacity: 0, scale: '0.94' }], { duration: 180, easing: 'ease-in', fill: 'forwards' });
      anim.onfinish = () => b.el.remove();
    }
    this._syncCells();
    if (mode === 'intro') this.playIntro();
    this.setSelected(this.selected);
    this._kick();
  }

  _syncCells() {
    for (const c of this.cells) c.remove();
    this.cells = [];
    if (!this.S || !this.boxes.size) return;
    for (const [c, r] of emptyCells(this.S)) {
      const rect = this.g.rect([c, r, 1, 1]);
      const el = document.createElement('button');
      el.type = 'button';
      el.className = 'cell-add';
      el.setAttribute('aria-label', 'Empty cell: add a picture, widget or text here');
      el.style.cssText = `transform:translate(${rect.x}px,${rect.y}px);width:${rect.w}px;height:${rect.h}px;border-radius:${this.g.radius}px`;
      el.innerHTML = '<span aria-hidden="true">+</span>';
      el.addEventListener('click', (e) => this.onEmpty(c, r, e.clientX, e.clientY));
      el.dataset.c = c; el.dataset.r = r;
      this.el.insertBefore(el, this.boxes.size ? this.el.querySelector('.box') : this.sel);
      this.cells.push(el);
    }
  }

  playIntro() {
    if (reducedMotion() || !this.S || this.S.intro === 'none') { this.introStart = null; return; }
    this.introStart = performance.now();
    this.introFrom = this.S.intro === 'assemble' ? assembleFrom(this.S, this.g) : null;
    this._kick();
  }

  setSelected(id) {
    this.selected = id && this.boxes.has(id) ? id : null;
    for (const [bid, b] of this.boxes) b.el.classList.toggle('selected', bid === this.selected);
    this.sel.hidden = !this.selected;
    this._kick();
  }

  restartMotion() { this.t0 = performance.now(); this._kick(); }
  refresh() { this._kick(); }
  redrawAll() { for (const b of this.boxes.values()) b.key = ''; this._kick(); }
  layerRects(id) { return this.boxes.get(id)?.rects || {}; }
  boxRect(id) { const b = this.boxes.get(id); return b ? b.el.getBoundingClientRect() : null; }

  _create(box) {
    const el = document.createElement('div');
    el.className = 'box';
    el.tabIndex = 0;
    el.setAttribute('role', 'button');
    el.dataset.id = box.id;
    const canvas = document.createElement('canvas');
    canvas.setAttribute('aria-hidden', 'true');
    el.append(canvas);
    const b = { id: box.id, el, canvas, cur: null, to: null, from: null, drag: null, key: '', idx: 0, box, rects: {} };
    el.addEventListener('pointerdown', (e) => this._down(e, b));
    el.addEventListener('pointermove', (e) => this._move(e, b));
    el.addEventListener('pointerup', (e) => this._up(e, b, false));
    el.addEventListener('pointercancel', (e) => this._up(e, b, true));
    el.addEventListener('contextmenu', (e) => { e.preventDefault(); this.onSelect(b.id, null, true); this.onContext(b.id, e.clientX, e.clientY); });
    el.addEventListener('dblclick', (e) => {
      if (b.touch) return; // fingers and pens: see _down
      if (b.box.type !== 'media') this.onEdit(b.id, this._layerAt(b, e));
      else if (!this.adjust) this.startAdjust(b.id);
    });
    // Phones only open the keyboard from a real tap, so a double-tap on text opens the editor here.
    el.addEventListener('click', () => { const d = b.typeNext; b.typeNext = null; if (d) this.onEdit(b.id, d.layer, true); });
    el.addEventListener('wheel', (e) => this._wheel(e, b), { passive: false });
    el.addEventListener('keydown', (e) => this._key(e, b));
    this.el.insertBefore(el, this.sel);
    return b;
  }

  /* ---------- drag to swap / move ---------- */
  _toBoard(x, y) {
    const r = this.el.getBoundingClientRect();
    return { x: (x - r.left) / this.scale, y: (y - r.top) / this.scale };
  }

  // The piece of text under the pointer, if any.
  _layerAt(b, e) {
    const pt = this._toBoard(e.clientX, e.clientY);
    const x = pt.x - b.to.x, y = pt.y - b.to.y;
    for (const [id, r] of Object.entries(b.rects || {})) if (x >= r.x - 12 && x <= r.x + r.w + 12 && y >= r.y - 8 && y <= r.y + r.h + 8) return id;
    return null;
  }

  _down(e, b) {
    if (e.button !== 0 || this.press || this.resizing) return;
    b.touch = e.pointerType !== 'mouse';
    b.typeNext = null;
    const last = this.lastTap;
    this.lastTap = null;
    const second = b.touch && last && last.id === b.id && performance.now() - last.t < 340 && Math.hypot(e.clientX - last.x, e.clientY - last.y) < 36;
    let quick = false;
    if (second && !(this.adjust && this.adjust.id === b.id)) {
      const layer = this._layerAt(b, e);
      if (b.box.type !== 'media' || layer) b.typeNext = { layer };
      else { this.startAdjust(b.id); quick = true; } // the same finger can drag straight away
    }
    if (this.adjust && this.adjust.id === b.id) {
      b.el.setPointerCapture(e.pointerId);
      this.press = { b, id: e.pointerId, sx: e.clientX, sy: e.clientY, moved: false, crop: true, quick, c0: cropOf(b.box, this.adjust.mid).slice() };
      b.el.classList.add('panning');
      return;
    }
    if (this.adjust) this.endAdjust();
    b.el.setPointerCapture(e.pointerId);
    this.press = { b, id: e.pointerId, sx: e.clientX, sy: e.clientY, moved: false, long: false };
    if (e.pointerType !== 'mouse') {
      this.press.timer = setTimeout(() => {
        const p = this.press;
        if (!p || p.moved || p.b !== b) return;
        p.long = true;
        if (navigator.vibrate) navigator.vibrate(8);
        this.onSelect(b.id, null, true);
        this.onContext(b.id, p.sx, p.sy);
      }, 480);
    }
  }

  _move(e, b) {
    const p = this.press;
    if (!p || p.b !== b || e.pointerId !== p.id || p.long) return;
    if (p.crop) {
      p.x = e.clientX; p.y = e.clientY;
      if (this.pinch || (!p.moved && Math.hypot(p.x - p.sx, p.y - p.sy) < 3)) return;
      p.moved = true;
      this._cropDrag(b, p, e);
      return;
    }
    const dx = e.clientX - p.sx, dy = e.clientY - p.sy;
    if (!p.moved) {
      if (Math.hypot(dx, dy) < 6) return;
      p.moved = true;
      clearTimeout(p.timer);
      b.from = null;
      b.drag = { dx: 0, dy: 0 };
      b.el.classList.add('dragging');
      this.sel.hidden = true;
    }
    b.drag.dx = dx / this.scale;
    b.drag.dy = dy / this.scale;
    const pt = this._toBoard(e.clientX, e.clientY);
    let target = null;
    for (const o of this.boxes.values()) {
      if (o === b) continue;
      const r = o.to;
      if (pt.x >= r.x && pt.x <= r.x + r.w && pt.y >= r.y && pt.y <= r.y + r.h) { target = o.el; break; }
    }
    if (!target) {
      for (const c of this.cells) {
        const r = this.g.rect([+c.dataset.c, +c.dataset.r, 1, 1]);
        if (pt.x >= r.x && pt.x <= r.x + r.w && pt.y >= r.y && pt.y <= r.y + r.h) { target = c; break; }
      }
    }
    if (target !== this.target) {
      if (this.target) this.target.classList.remove('drop-target');
      if (target) target.classList.add('drop-target');
      this.target = target;
    }
    this._kick();
  }

  _up(e, b, cancelled) {
    const p = this.press;
    if (!p || p.b !== b || e.pointerId !== p.id) return;
    clearTimeout(p.timer);
    this.press = null;
    if (p.crop) {
      b.el.classList.remove('panning');
      if (p.moved && this.adjust) this.onCrop(this.adjust.id, this.adjust.mid, cropOf(b.box, this.adjust.mid), true);
      if (p.quick && p.moved) this.endAdjust(); // double-tap and drag: letting go finishes it
      return;
    }
    if (p.long) return;
    if (!p.moved) {
      if (!cancelled) {
        if (b.touch) this.lastTap = { id: b.id, x: e.clientX, y: e.clientY, t: performance.now() };
        if (!b.typeNext) this.onSelect(b.id, this._layerAt(b, e));
      }
      return;
    }
    const target = cancelled ? null : this.target;
    if (this.target) this.target.classList.remove('drop-target');
    this.target = null;
    b.el.classList.remove('dragging');
    b.cur = { x: b.cur.x + b.drag.dx, y: b.cur.y + b.drag.dy, w: b.cur.w, h: b.cur.h };
    b.drag = null;
    this.sel.hidden = this.selected !== b.id ? this.sel.hidden : false;
    if (target && target.classList.contains('cell-add')) {
      this.onMoveTo(b.id, +target.dataset.c, +target.dataset.r);
    } else if (target) {
      this.onSwap(b.id, target.dataset.id);
    } else {
      b.from = { ...b.cur };
      b.start = performance.now();
      b.dur = reducedMotion() ? 0 : 360;
      this._kick();
    }
  }

  _key(e, b) {
    if (this.adjust && this.adjust.id === b.id) {
      const step = { ArrowLeft: [0.05, 0], ArrowRight: [-0.05, 0], ArrowUp: [0, 0.05], ArrowDown: [0, -0.05] }[e.key];
      if (step) {
        e.preventDefault();
        const c = cropOf(b.box, this.adjust.mid);
        this.onCrop(b.id, this.adjust.mid, [clamp(c[0] + step[0], 0, 1), clamp(c[1] + step[1], 0, 1), c[2]], true);
        return;
      }
      if (e.key === 'Enter' || e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); this.endAdjust(); return; }
    }
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      this.onSelect(b.id, null);
      return;
    }
    if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); this.onDelete(b.id); return; }
    if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) {
      e.preventDefault();
      const r = b.el.getBoundingClientRect();
      this.onContext(b.id, r.left + r.width / 2, r.top + r.height / 2);
      return;
    }
    const dirs = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    const d = dirs[e.key];
    if (!d) return;
    e.preventDefault();
    const c = { x: b.to.x + b.to.w / 2, y: b.to.y + b.to.h / 2 };
    let best = null, bestScore = Infinity;
    for (const o of this.boxes.values()) {
      if (o === b) continue;
      const oc = { x: o.to.x + o.to.w / 2, y: o.to.y + o.to.h / 2 };
      const vx = oc.x - c.x, vy = oc.y - c.y;
      const along = vx * d[0] + vy * d[1];
      if (along <= 1) continue;
      const across = Math.abs(vx * d[1]) + Math.abs(vy * d[0]);
      const score = along + across * 2;
      if (score < bestScore) { bestScore = score; best = o; }
    }
    if (best) {
      this.onSwap(b.id, best.id);
      b.el.focus({ preventScroll: true });
    }
  }

  /* ---------- resize with handles that snap to cells ---------- */
  _resizeDown(e, h) {
    if (e.button !== 0 || !this.selected) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    const p = this.S.placement[this.selected];
    if (!p) return;
    this.resizing = { h, id: e.pointerId, box: this.selected, p0: p.slice(), last: p.join(',') };
    this.sel.classList.add('resizing');
  }
  _resizeMove(e) {
    const rz = this.resizing;
    if (!rz || e.pointerId !== rz.id) return;
    const g = this.g;
    const pt = this._toBoard(e.clientX, e.clientY);
    let [c, r, w, h] = rz.p0;
    let L = c, T = r, Rr = c + w, B = r + h;
    if (rz.h.includes('e')) Rr = Math.max(L + 1, Math.min(g.C, g.colAt(pt.x)));
    if (rz.h.includes('w')) L = Math.min(Rr - 1, Math.max(0, g.colAt(pt.x)));
    if (rz.h.includes('s')) B = Math.max(T + 1, Math.min(g.R, g.rowAt(pt.y)));
    if (rz.h.includes('n')) T = Math.min(B - 1, Math.max(0, g.rowAt(pt.y)));
    const rect = [L, T, Rr - L, B - T];
    const key = rect.join(',');
    if (key === rz.last) return;
    rz.last = key;
    rz.rect = rect;
    this.onResize(rz.box, rect, false);
  }
  _resizeUp(e) {
    const rz = this.resizing;
    if (!rz || e.pointerId !== rz.id) return;
    this.resizing = null;
    this.sel.classList.remove('resizing');
    if (rz.rect) this.onResize(rz.box, rz.rect, true);
  }

  /* ---------- frame loop ---------- */
  _kick() { if (!this.raf) this.raf = requestAnimationFrame(this._frame); }

  _frame(now) {
    this.raf = 0;
    if (!this.S) return;
    const reduce = reducedMotion();
    const t = now - this.t0;
    let busy = !!this.press || !!this.resizing;
    let introT = null;
    if (this.introStart != null) {
      introT = now - this.introStart;
      if (introT > introLength(this.count)) { this.introStart = null; introT = null; } else busy = true;
    }
    for (const b of this.boxes.values()) {
      if (b.from) {
        const p = b.dur > 0 ? Math.min(1, (now - b.start) / b.dur) : 1;
        b.cur = lerpRect(b.from, b.to, easeGlide(p));
        if (p >= 1) { b.from = null; b.cur = { ...b.to }; } else busy = true;
      }
      const it = introT != null ? introAt(this.S.intro, b.idx, this.count, b.to, this.g, introT, this.introFrom && this.introFrom.get(b.id)) : null;
      const bm = boxMotionAt(b.box, t, reduce || !!b.drag || (this.adjust && this.adjust.id === b.id));
      if (bm.dy || bm.s !== 1) busy = true;
      if (boxIsLive(b.box, this.assets)) busy = true;
      this._apply(b, it, bm, t, reduce);
    }
    if (this.adjust) busy = this._drawAdjust() || busy;
    // selection overlay follows the selected box
    const sb = this.selected && this.boxes.get(this.selected);
    if (sb && !sb.drag && !this.adjust) {
      const r = sb.cur;
      this.sel.style.transform = `translate(${r.x}px, ${r.y}px)`;
      this.sel.style.width = `${r.w}px`;
      this.sel.style.height = `${r.h}px`;
      this.sel.style.borderRadius = `${this.g.radius}px`;
    }
    if (busy) this._kick();
  }

  _drawAdjust() {
    const a = this.adjust;
    const b = this.boxes.get(a.id);
    if (!b || !b.box.media.includes(a.mid)) { this.endAdjust(); return false; }
    const asset = this.assets.get(a.mid);
    if (!asset) return false;
    const r = b.cur;
    const crop = cropOf(b.box, a.mid);
    const { dw, dh, ox, oy } = placeMedia(asset, r.w, r.h, b.box.fit, crop, b.box.pad);
    const gx = r.x + r.w / 2 + ox - dw / 2, gy = r.y + r.h / 2 + oy - dh / 2;
    const st = this.ghost.style;
    st.transform = `translate(${gx}px, ${gy}px)`;
    st.width = `${dw}px`;
    st.height = `${dh}px`;
    const k = Math.min(this.scale * this.dpr, 2400 / Math.max(dw, dh));
    const cw = Math.max(1, Math.round(dw * k)), ch = Math.max(1, Math.round(dh * k));
    const video = asset.kind === 'video';
    const key = `${a.mid}|${cw}x${ch}`;
    if (video || key !== a.gkey) {
      a.gkey = key;
      if (this.ghost.width !== cw || this.ghost.height !== ch) { this.ghost.width = cw; this.ghost.height = ch; }
      const src = video ? asset.el : asset.small || asset.img;
      if (!video || asset.el.readyState >= 2) this.ghost.getContext('2d').drawImage(src, 0, 0, cw, ch);
    }
    const inv = 1 / this.scale;
    // keep the bar inside the board, even for a box at the edge
    const bw = this.bar.offsetWidth, bh = this.bar.offsetHeight, m = 8 * inv;
    const bx = clamp(r.x + r.w / 2 - bw / 2, m, Math.max(m, this.g.W - bw - m));
    // a box narrower than the bar: put the bar at the board edge away from the box, so it never hides it
    const narrow = bw > r.w - 16 * inv;
    const edge = r.y + r.h / 2 > this.g.H / 2 ? m : this.g.H - bh - m;
    const by = narrow ? edge : clamp(r.y + r.h - bh - 10 * inv, m, Math.max(m, this.g.H - bh - m));
    this.bar.style.transform = `translate(${bx}px, ${by}px)`;
    return video;
  }

  _apply(b, it, bm, t, reduce) {
    const r = b.cur;
    const dx = (b.drag ? b.drag.dx : 0) + (it ? it.dx : 0) + bm.dx;
    const dy = (b.drag ? b.drag.dy : 0) + (it ? it.dy : 0) + bm.dy;
    const s = (it ? it.s : 1) * bm.s * (b.drag ? 1.03 : 1);
    const st = b.el.style;
    st.width = `${r.w}px`;
    st.height = `${r.h}px`;
    st.transform = `translate(${r.x + dx}px, ${r.y + dy}px) scale(${s})`;
    st.opacity = it ? String(it.a) : '';

    const live = boxIsLive(b.box, this.assets);
    const k = this.scale * this.dpr;
    const cw = Math.max(1, Math.round(r.w * k)), ch = Math.max(1, Math.round(r.h * k));
    const adj = this.adjust && this.adjust.id === b.id ? this.adjust : null;
    const key = `${cw}x${ch}|${this.colors.ink}${this.colors.surface}|${this.S.font}|${this.fontTick}|${adj ? 'adj' + adj.index : ''}|${JSON.stringify(b.box)}`;
    if ((!live || adj) && key === b.key && !(adj && this.assets.get(adj.mid)?.kind === 'video')) return;
    b.key = key;
    if (b.canvas.width !== cw || b.canvas.height !== ch) { b.canvas.width = cw; b.canvas.height = ch; }
    const ctx = b.canvas.getContext('2d');
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, cw, ch);
    ctx.setTransform(cw / r.w, 0, 0, ch / r.h, 0, 0);
    ctx.imageSmoothingQuality = 'high';
    const lay = drawBoxContent(ctx, this.S, b.box, r.w, r.h, this.assets, this.colors, adj ? { t, still: true, small: true, showIndex: adj.index } : { t, instant: reduce, small: true });
    b.rects = lay ? lay.rects : {};
  }
}
