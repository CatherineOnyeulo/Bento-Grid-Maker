// Ready-made looks: one click sets the background, gap, corners and the colours of text and number tiles.
// Pictures, logos, fonts, sizes, words and the layout are never touched. No drawing or page code here.
import { defaultBg } from './store.js';
import { boardInk, fillOf, layoutText, drawBoxContent } from './draw.js';
import { luminance, hexToRgb } from './util.js';

// Each look: `ink` is for words standing straight on the background. `tiles` are the quiet tiles, taken in turn.
// `loud` is the one tile that carries the strong colour. accent: rings, bars and tags inside a number tile.
const look = (id, name, gap, radius, bg, ink, tiles, loud) => ({ id, name, gap, radius, bg, ink, tiles, loud });
const tile = (fill, ink, accent) => ({ fill, ink, accent });

export const LOOKS = [
  look('night', 'Night', 14, 28, { type: 'gradient', kind: 'radial', angle: 40, c1: '#26305A', c2: '#0C101E' }, '#EEF0F7',
    [tile('#2C3560', '#EEF0F7', '#F2C76B'), tile('#161C33', '#EEF0F7', '#F2C76B')], tile('#F2C76B', '#1D1804', '#26305A')),
  look('paper', 'Paper', 16, 6, { type: 'color', c1: '#F1ECE2', grain: true }, '#2A2520',
    [tile('#FBF8F1', '#2A2520', '#7C4F10'), tile('#E2D9C8', '#2A2520', '#6B430C')], tile('#2A2520', '#F6F0E4', '#E3B866')),
  look('pastel', 'Pastel', 18, 36, { type: 'gradient', kind: 'mesh', angle: 60, c1: '#F1E8FA', c2: '#CBE2FB', c3: '#FBDDE5' }, '#2E2A45',
    [tile('#FFF6D6', '#2E2A45', '#4B3A9B'), tile('#D3F0E1', '#2E2A45', '#4B3A9B')], tile('#CDBDF7', '#251C4D', '#3B2C85')),
  look('mono', 'Mono', 8, 0, { type: 'color', c1: '#E7E8EB' }, '#17181A',
    [tile('#F8F8F9', '#17181A', '#17181A'), tile('#CFD1D6', '#17181A', '#17181A')], tile('#17181A', '#F4F5F6', '#F4F5F6')),
  look('neon', 'Neon', 12, 20, { type: 'pattern', pattern: 'dots', c1: '#0E0B16', pcolor: '#2B2443', pscale: 1 }, '#F3F0FF',
    [tile('#201A33', '#F3F0FF', '#FF86C2'), tile('#2F2550', '#F3F0FF', '#FF86C2')], tile('#FF86C2', '#22071A', '#22071A')),
  look('sage', 'Sage', 16, 24, { type: 'color', c1: '#D3DDCB' }, '#1C2919',
    [tile('#EEF3E8', '#1C2919', '#3F6238'), tile('#C8D5BD', '#1C2919', '#2F4A2B')], tile('#2F4A2B', '#F1F5EC', '#C9DDB8')),
  look('ink', 'Ink', 8, 12, { type: 'color', c1: '#F4F6FC' }, '#142052',
    [tile('#E1E7F8', '#142052', '#1B2A6B'), tile('#BCC8EE', '#142052', '#1B2A6B')], tile('#1B2A6B', '#F4F6FC', '#C3CDEE')),
  look('sunset', 'Sunset', 20, 36, { type: 'gradient', kind: 'linear', angle: 165, c1: '#FFDDA6', c3: '#FFB48C', c2: '#F0918F' }, '#3B0F26',
    [tile('#FFF0DC', '#3B0F26', '#9A2647'), tile('#FFCDB0', '#3B0F26', '#8C1F40')], tile('#5E173A', '#FFF0E0', '#FFB48C')),
  look('blueprint', 'Blueprint', 12, 2, { type: 'pattern', pattern: 'grid', c1: '#1C4A97', pcolor: '#3460AB', pscale: 1 }, '#F0F6FF',
    [tile('#143A78', '#F0F6FF', '#BFE0FF'), tile('#0F2E61', '#F0F6FF', '#BFE0FF')], tile('#E6F1FF', '#143A78', '#143A78')),
  look('lime', 'Lime', 10, 18, { type: 'color', c1: '#D2F05A' }, '#1B2406',
    [tile('#F4FBD8', '#1B2406', '#3F5A0A'), tile('#B7DA38', '#1B2406', '#1B2406')], tile('#1B2406', '#F2FBD0', '#D2F05A')),
  look('rose', 'Rose', 16, 44, { type: 'color', c1: '#F5D6DC' }, '#4A1224',
    [tile('#FDF1F2', '#4A1224', '#A02346'), tile('#EDBCC6', '#4A1224', '#7E1836')], tile('#8E1D3D', '#FFF1F3', '#FAD3DA')),
  look('sand', 'Sand', 24, 14, { type: 'pattern', pattern: 'waves', c1: '#E6D5B8', pcolor: '#DDC9A6', pscale: 2 }, '#2C1E0C',
    [tile('#F6ECD9', '#2C1E0C', '#7A4A1C'), tile('#D3B98C', '#2C1E0C', '#5C3510')], tile('#6B3F16', '#FBF1DF', '#F0D29B')),
];
export const lookById = (id) => LOOKS.find((l) => l.id === id);

// The picture chosen for a picture background is kept, so going back to it still works.
const bgOf = (S, l) => ({ ...defaultBg(), ...l.bg, imageId: S.bg.imageId, blur: S.bg.blur, shade: S.bg.shade });
// A brand's colour boxes have no words and belong to the brand.
const hasWords = (b) => b.type === 'widget' || (b.type === 'text' && b.layers.length > 0);

const READS = 4.5; // the contrast words need
const SHAPES = [[480, 480], [760, 380], [380, 640], [300, 220]]; // boxes a caption may land in when the layout changes
let probe = null;
const lum = (d, i) => {
  const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * f(d[i]) + 0.7152 * f(d[i + 1]) + 0.0722 * f(d[i + 2]);
};
// The lowest contrast a caption gets over its picture, in every shape. The faintest 2% of dots are left out.
function captionContrast(S, box, assets, colors, { scrim, color }) {
  probe ||= document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  const k = 0.2;
  const li = luminance(color);
  let low = 99;
  for (const [w, h] of SHAPES) {
    probe.canvas.width = Math.ceil(w * k); probe.canvas.height = Math.ceil(h * k);
    probe.setTransform(k, 0, 0, k, 0, 0);
    probe.fillStyle = S.bg.c1;
    probe.fillRect(0, 0, w, h);
    const { rects } = layoutText(probe, box, w, h, S.font, color);
    const bare = { ...box, scrim, layers: box.layers.map((x) => ({ ...x, color: 'rgba(0,0,0,0)' })) };
    drawBoxContent(probe, S, bare, w, h, assets, colors, { still: true, small: true });
    for (const x of box.layers) {
      const r = rects[x.id];
      if (!r || !x.text.trim()) continue;
      const d = probe.getImageData(Math.round(r.x * k), Math.round(r.y * k), Math.max(1, Math.round(r.w * k)), Math.max(1, Math.round(r.h * k))).data;
      const all = [];
      for (let i = 0; i < d.length; i += 4) { const v = lum(d, i); all.push((Math.max(v, li) + 0.05) / (Math.min(v, li) + 0.05)); }
      all.sort((a, b) => a - b);
      low = Math.min(low, all[Math.floor(all.length * 0.02)]);
    }
  }
  return low;
}

// Changes S to wear the look. The strong colour goes to one tile only: the first number tile, else the first text tile with a fill.
// Pictures are only read, to see which caption colour can be read on them.
export function applyLook(S, l, assets) {
  S.bg = bgOf(S, l);
  S.gap = l.gap;
  S.radius = l.radius;
  const byOrder = S.order.map((id) => S.boxes.find((b) => b.id === id)).filter((b) => b && hasWords(b));
  const filled = byOrder.filter((b) => b.type === 'widget' || b.fill !== null);
  const loud = filled.find((b) => b.type === 'widget') || filled[0];
  let turn = 0;
  for (const b of byOrder) {
    const t = b === loud ? l.loud : filled.includes(b) ? l.tiles[turn++ % l.tiles.length] : { fill: null, ink: l.ink };
    b.fill = t.fill;
    if (b.widget) { b.widget.ink = t.ink; b.widget.accent = t.accent; }
    for (const x of b.layers) x.color = t.ink;
  }
  // Captions: only the words and their shade change. White on a shade if that reads well, else whichever reads best.
  const colors = boardInk(S.bg);
  for (const b of S.boxes) {
    if (b.type !== 'media' || !b.layers.length) continue;
    const plain = b.fit !== 'cover' && fillOf(b, colors);
    const tries = [{ scrim: true, color: '#FFFFFF' }, { scrim: false, color: '#FFFFFF' }, { scrim: false, color: '#000000' }];
    if (plain) tries.push(tries.shift()); // words beside a picture on a colour do not need a shade
    let best = null;
    for (const t of tries) {
      const c = captionContrast(S, b, assets, colors, t);
      if (!best || c > best.c) best = { ...t, c };
      if (c >= READS) break;
    }
    b.scrim = best.scrim;
    for (const x of b.layers) x.color = best.color;
  }
  return S;
}

// The look the board is wearing, if its background, gap and corners still match one.
export function lookOf(S) {
  const same = (a, b) => Object.keys(b).every((k) => a[k] === b[k]);
  const l = LOOKS.find((x) => S.gap === x.gap && S.radius === x.radius && same(S.bg, x.bg) && S.bg.grain === !!x.bg.grain);
  return l ? l.id : null;
}
