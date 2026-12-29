// Ready-made looks: one click sets the background, gap, corners and the colours of text and number tiles.
// Pictures, logos, fonts, sizes, words and the layout are never touched. No drawing or page code here.
import { defaultBg } from './store.js';
import { boardInk, fillOf } from './draw.js';
import { luminance } from './util.js';

// Each look: `ink` is for words standing straight on the background. `tiles` are the quiet tiles, taken in turn.
// `loud` is the one tile that carries the strong colour. accent: rings, bars and tags inside a number tile.
const look = (id, name, gap, radius, bg, ink, tiles, loud) => ({ id, name, gap, radius, bg, ink, tiles, loud });
const tile = (fill, ink, accent) => ({ fill, ink, accent });

export const LOOKS = [
  look('night', 'Night', 14, 28, { type: 'gradient', kind: 'radial', angle: 40, c1: '#26305A', c2: '#0C101E' }, '#EEF0F7',
    [tile('#2C3560', '#EEF0F7', '#F2C76B'), tile('#161C33', '#EEF0F7', '#F2C76B')], tile('#F2C76B', '#1D1804', '#26305A')),
  look('paper', 'Paper', 16, 6, { type: 'color', c1: '#F1ECE2', grain: true }, '#2A2520',
    [tile('#FBF8F1', '#2A2520', '#7C4F10'), tile('#E2D9C8', '#2A2520', '#6B430C')], tile('#2A2520', '#F6F0E4', '#E3B866')),
  look('pastel', 'Pastel', 18, 44, { type: 'gradient', kind: 'mesh', angle: 60, c1: '#F1E8FA', c2: '#CBE2FB', c3: '#FBDDE5' }, '#2E2A45',
    [tile('#FFF6D6', '#2E2A45', '#4B3A9B'), tile('#D3F0E1', '#2E2A45', '#4B3A9B')], tile('#CDBDF7', '#251C4D', '#3B2C85')),
  look('mono', 'Mono', 8, 0, { type: 'color', c1: '#E7E8EB' }, '#17181A',
    [tile('#F8F8F9', '#17181A', '#17181A'), tile('#CFD1D6', '#17181A', '#17181A')], tile('#17181A', '#F4F5F6', '#F4F5F6')),
  look('neon', 'Neon', 12, 20, { type: 'pattern', pattern: 'dots', c1: '#0E0B16', pcolor: '#2B2443', pscale: 1 }, '#F3F0FF',
    [tile('#201A33', '#F3F0FF', '#FF86C2'), tile('#2F2550', '#F3F0FF', '#FF86C2')], tile('#FF86C2', '#22071A', '#22071A')),
  look('sage', 'Sage', 16, 24, { type: 'color', c1: '#D3DDCB' }, '#22301F',
    [tile('#EEF3E8', '#22301F', '#3F6238'), tile('#C4D2B9', '#22301F', '#2F4A2B')], tile('#2F4A2B', '#F1F5EC', '#C9DDB8')),
  look('ink', 'Ink', 4, 12, { type: 'color', c1: '#F4F6FC' }, '#1B2A6B',
    [tile('#DDE3F6', '#1B2A6B', '#1B2A6B'), tile('#CDD6F1', '#1B2A6B', '#1B2A6B')], tile('#1B2A6B', '#F4F6FC', '#C3CDEE')),
  look('sunset', 'Sunset', 20, 36, { type: 'gradient', kind: 'linear', angle: 165, c1: '#FFDDA6', c3: '#FFB48C', c2: '#F0918F' }, '#3B0F26',
    [tile('#FFF0DC', '#3B0F26', '#9A2647'), tile('#FFCDB0', '#3B0F26', '#8C1F40')], tile('#5E173A', '#FFF0E0', '#FFB48C')),
  look('blueprint', 'Blueprint', 12, 2, { type: 'pattern', pattern: 'grid', c1: '#1C4A97', pcolor: '#3460AB', pscale: 1 }, '#F0F6FF',
    [tile('#143A78', '#F0F6FF', '#BFE0FF'), tile('#0F2E61', '#F0F6FF', '#BFE0FF')], tile('#E6F1FF', '#143A78', '#143A78')),
  look('lime', 'Lime', 10, 18, { type: 'color', c1: '#D2F05A' }, '#1B2406',
    [tile('#F4FBD8', '#1B2406', '#3F5A0A'), tile('#B7DA38', '#1B2406', '#1B2406')], tile('#1B2406', '#F2FBD0', '#D2F05A')),
  look('rose', 'Rose', 16, 64, { type: 'color', c1: '#F5D6DC' }, '#4A1224',
    [tile('#FDF1F2', '#4A1224', '#A02346'), tile('#EDBCC6', '#4A1224', '#7E1836')], tile('#8E1D3D', '#FFF1F3', '#FAD3DA')),
  look('sand', 'Sand', 24, 14, { type: 'pattern', pattern: 'waves', c1: '#E6D5B8', pcolor: '#DDC9A6', pscale: 2 }, '#2C1E0C',
    [tile('#F6ECD9', '#2C1E0C', '#7A4A1C'), tile('#D3B98C', '#2C1E0C', '#5C3510')], tile('#6B3F16', '#FBF1DF', '#F0D29B')),
];
export const lookById = (id) => LOOKS.find((l) => l.id === id);

// The picture chosen for a picture background is kept, so going back to it still works.
const bgOf = (S, l) => ({ ...defaultBg(), ...l.bg, imageId: S.bg.imageId, blur: S.bg.blur, shade: S.bg.shade });
// A brand's colour boxes have no words and belong to the brand.
const hasWords = (b) => b.type === 'widget' || (b.type === 'text' && b.layers.length > 0);

// Changes S to wear the look. The strong colour goes to one tile only: the first number tile, else the first text tile with a fill.
export function applyLook(S, l) {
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
  // Captions: only the words change. White on a shade over a picture; beside a picture that stands
  // on a colour, black or white, whichever reads better there.
  for (const b of S.boxes) {
    if (b.type !== 'media' || !b.layers.length) continue;
    if (b.fit === 'cover') b.scrim = true;
    const fill = fillOf(b, boardInk(S.bg));
    const color = b.scrim ? '#FFFFFF' : fill ? (luminance(fill) > 0.179 ? '#000000' : '#FFFFFF') : l.ink;
    for (const x of b.layers) x.color = color;
  }
  return S;
}

// The look the board is wearing, if its background, gap and corners still match one.
export function lookOf(S) {
  const same = (a, b) => Object.keys(b).every((k) => a[k] === b[k]);
  const l = LOOKS.find((x) => S.gap === x.gap && S.radius === x.radius && same(S.bg, x.bg) && S.bg.grain === !!x.bg.grain);
  return l ? l.id : null;
}
