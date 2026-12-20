// A small GIF89a encoder (global palette, LZW), so GIF downloads need nothing installed.

class Bytes {
  constructor(size = 1 << 20) { this.buf = new Uint8Array(size); this.n = 0; }
  grow(k) {
    if (this.n + k <= this.buf.length) return;
    let len = this.buf.length * 2;
    while (len < this.n + k) len *= 2;
    const b = new Uint8Array(len); b.set(this.buf.subarray(0, this.n)); this.buf = b;
  }
  byte(v) { this.grow(1); this.buf[this.n++] = v & 255; }
  u16(v) { this.byte(v); this.byte(v >> 8); }
  str(s) { for (let i = 0; i < s.length; i++) this.byte(s.charCodeAt(i)); }
  bytes(a) { this.grow(a.length); this.buf.set(a, this.n); this.n += a.length; }
  out() { return this.buf.subarray(0, this.n); }
}

// Median-cut palette from sampled RGB pixels. Returns Uint8Array(256*3).
export function buildPalette(samples) {
  const n = samples.length / 3;
  const idx = new Uint32Array(n);
  for (let i = 0; i < n; i++) idx[i] = i;
  const boxes = [{ start: 0, end: n }];
  const range = (b) => {
    let mn = [255, 255, 255], mx = [0, 0, 0];
    for (let i = b.start; i < b.end; i++) {
      const p = idx[i] * 3;
      for (let c = 0; c < 3; c++) { const v = samples[p + c]; if (v < mn[c]) mn[c] = v; if (v > mx[c]) mx[c] = v; }
    }
    const r = [mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2]];
    const ch = r[0] >= r[1] && r[0] >= r[2] ? 0 : r[1] >= r[2] ? 1 : 2;
    return { ch, size: r[ch] };
  };
  while (boxes.length < 256) {
    let best = -1, bestScore = 0, bestCh = 0;
    boxes.forEach((b, i) => {
      if (b.end - b.start < 2) return;
      const { ch, size } = range(b);
      const score = size * Math.sqrt(b.end - b.start);
      if (score > bestScore) { bestScore = score; best = i; bestCh = ch; }
    });
    if (best < 0) break;
    const b = boxes[best];
    const sub = Array.from(idx.subarray(b.start, b.end)).sort((x, y) => samples[x * 3 + bestCh] - samples[y * 3 + bestCh]);
    idx.set(sub, b.start);
    const mid = b.start + ((b.end - b.start) >> 1);
    boxes.splice(best, 1, { start: b.start, end: mid }, { start: mid, end: b.end });
  }
  const pal = new Uint8Array(256 * 3);
  boxes.forEach((b, i) => {
    let r = 0, g = 0, bl = 0;
    const cnt = b.end - b.start || 1;
    for (let k = b.start; k < b.end; k++) { const p = idx[k] * 3; r += samples[p]; g += samples[p + 1]; bl += samples[p + 2]; }
    pal[i * 3] = r / cnt; pal[i * 3 + 1] = g / cnt; pal[i * 3 + 2] = bl / cnt;
  });
  return pal;
}

export function makeMapper(pal) {
  const cache = new Int16Array(1 << 15).fill(-1);
  const count = 256;
  return function map(r, g, b) {
    const key = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
    let v = cache[key];
    if (v >= 0) return v;
    let best = 0, bd = Infinity;
    for (let i = 0; i < count; i++) {
      const dr = pal[i * 3] - r, dg = pal[i * 3 + 1] - g, db = pal[i * 3 + 2] - b;
      const d = dr * dr * 2 + dg * dg * 4 + db * db * 3;
      if (d < bd) { bd = d; best = i; }
    }
    cache[key] = best;
    return best;
  };
}

function lzw(out, pixels) {
  const minCode = 8;
  const clear = 1 << minCode, eof = clear + 1, initBits = minCode + 1;
  let nBits = initBits, maxcode = (1 << nBits) - 1, free = clear + 2, clearFlag = false;
  const dict = new Map();
  const data = new Bytes(pixels.length >> 1);
  let acc = 0, accBits = 0;
  const output = (code) => {
    acc |= code << accBits;
    accBits += nBits;
    while (accBits >= 8) { data.byte(acc & 255); acc >>>= 8; accBits -= 8; }
    if (free > maxcode || clearFlag) {
      if (clearFlag) { nBits = initBits; maxcode = (1 << nBits) - 1; clearFlag = false; }
      else { nBits++; maxcode = nBits === 12 ? 4096 : (1 << nBits) - 1; }
    }
    if (code === eof) { while (accBits > 0) { data.byte(acc & 255); acc >>>= 8; accBits -= 8; } }
  };
  output(clear);
  let ent = pixels[0];
  for (let i = 1; i < pixels.length; i++) {
    const c = pixels[i];
    const key = (c << 12) | ent;
    const hit = dict.get(key);
    if (hit !== undefined) { ent = hit; continue; }
    output(ent);
    ent = c;
    if (free < 4096) { dict.set(key, free++); }
    else { dict.clear(); free = clear + 2; clearFlag = true; output(clear); }
  }
  output(ent);
  output(eof);
  out.byte(minCode);
  const d = data.out();
  for (let i = 0; i < d.length; i += 255) {
    const len = Math.min(255, d.length - i);
    out.byte(len);
    out.bytes(d.subarray(i, i + len));
  }
  out.byte(0);
}

export class GifWriter {
  constructor(w, h, pal) {
    this.w = w; this.h = h; this.pal = pal;
    this.out = new Bytes(w * h);
    const o = this.out;
    o.str('GIF89a'); o.u16(w); o.u16(h);
    o.byte(0xF7); o.byte(0); o.byte(0);
    o.bytes(pal);
    o.byte(0x21); o.byte(0xFF); o.byte(11); o.str('NETSCAPE2.0'); o.byte(3); o.byte(1); o.u16(0); o.byte(0);
  }
  addFrame(indices, delayCs) {
    const o = this.out;
    o.byte(0x21); o.byte(0xF9); o.byte(4); o.byte(0x04); o.u16(delayCs); o.byte(0); o.byte(0);
    o.byte(0x2C); o.u16(0); o.u16(0); o.u16(this.w); o.u16(this.h); o.byte(0);
    lzw(o, indices);
  }
  finish() { this.out.byte(0x3B); return new Blob([this.out.out()], { type: 'image/gif' }); }
}
