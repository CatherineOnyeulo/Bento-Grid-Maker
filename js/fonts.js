// Board fonts. All are loaded from Google Fonts (font files only; nothing about your work is sent).
export const FONTS = [
  { id: 'geist', name: 'Geist', css: 'Geist', fb: 'system-ui, sans-serif', group: 'Sans' },
  { id: 'inter-tight', name: 'Inter Tight', css: 'Inter Tight', fb: 'system-ui, sans-serif', group: 'Sans' },
  { id: 'dm-sans', name: 'DM Sans', css: 'DM Sans', fb: 'system-ui, sans-serif', group: 'Sans' },
  { id: 'space-grotesk', name: 'Space Grotesk', css: 'Space Grotesk', fb: 'system-ui, sans-serif', group: 'Sans' },
  { id: 'bricolage', name: 'Bricolage Grotesque', css: 'Bricolage Grotesque', fb: 'system-ui, sans-serif', group: 'Sans' },
  { id: 'syne', name: 'Syne', css: 'Syne', fb: 'system-ui, sans-serif', group: 'Display' },
  { id: 'fraunces', name: 'Fraunces', css: 'Fraunces', fb: 'Georgia, serif', group: 'Serif' },
  { id: 'playfair', name: 'Playfair Display', css: 'Playfair Display', fb: 'Georgia, serif', group: 'Serif' },
  { id: 'dm-serif', name: 'DM Serif Display', css: 'DM Serif Display', fb: 'Georgia, serif', group: 'Serif' },
  { id: 'instrument-serif', name: 'Instrument Serif', css: 'Instrument Serif', fb: 'Georgia, serif', group: 'Serif' },
  { id: 'jetbrains', name: 'JetBrains Mono', css: 'JetBrains Mono', fb: 'ui-monospace, monospace', group: 'Mono' },
  { id: 'caveat', name: 'Caveat', css: 'Caveat', fb: 'cursive', group: 'Hand' },
];
const byId = new Map(FONTS.map((f) => [f.id, f]));
export const fontById = (id) => byId.get(id) || FONTS[0];

export function fontString(id, weight, size, italic = false) {
  const f = fontById(id);
  return `${italic ? 'italic ' : ''}${weight} ${Math.max(1, size)}px "${f.css}", ${f.fb}`;
}
export function cssFamily(id) { const f = fontById(id); return `"${f.css}", ${f.fb}`; }

const loaded = new Set();
const waiting = new Map();
let onLoad = () => {};
export function onFontLoaded(fn) { onLoad = fn; }

// Make sure a face is ready for canvas drawing; redraws the board when it arrives.
export function ensureFont(id, weight = 400, italic = false) {
  if (!document.fonts) return true;
  const key = `${id}|${weight}|${italic}`;
  if (loaded.has(key)) return true;
  if (!waiting.has(key)) {
    const p = document.fonts.load(fontString(id, weight, 40, italic)).catch(() => {}).then(() => {
      loaded.add(key);
      waiting.delete(key);
      onLoad();
    });
    waiting.set(key, p);
  }
  return false;
}

export function fontsFor(S) {
  const out = [];
  for (const b of S.boxes) for (const l of b.layers) out.push([l.font || S.font, l.weight, l.italic]);
  if (S.boxes.some((b) => b.type === 'widget')) out.push([S.font, 500, false], [S.font, 600, false]);
  return out;
}

// Wait (briefly) for every face the board uses — before a download, so nothing draws in a fallback.
export async function fontsReadyFor(S, ms = 3000) {
  if (!document.fonts) return;
  const jobs = fontsFor(S).map(([id, w, it]) => document.fonts.load(fontString(id, w, 40, it)).catch(() => {}));
  jobs.push(document.fonts.load(fontString('geist', 500, 40)).catch(() => {}));
  await Promise.race([Promise.all(jobs), new Promise((r) => setTimeout(r, ms))]);
  for (const [id, w, it] of fontsFor(S)) loaded.add(`${id}|${w}|${it}`);
}
