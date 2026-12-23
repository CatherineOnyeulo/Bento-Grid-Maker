// What each stat widget holds, and how saved widget data is checked. No drawing here (see widgets.js).
// Every number and word is typed by the user; nothing is counted or fetched.
import { clamp, isHex } from './util.js';

export const WIDGET_LIMITS = { bars: 8, pics: 8, tags: 12, label: 60, value: 12, barLabel: 14, tag: 24 };

export const WIDGETS = [
  { id: 'ring', name: 'Progress ring', icon: 'circlePercent', span: [1, 1], make: () => ({ value: 72, label: 'Goal reached' }) },
  { id: 'number', name: 'Number + change', icon: 'trendingUp', span: [2, 1], make: () => ({ value: '57K', change: '+10%', label: 'Followers' }) },
  {
    id: 'bars', name: 'Bar chart', icon: 'chartColumn', span: [2, 2],
    make: () => ({ label: 'Posts each month', bars: [['Jan', '12'], ['Feb', '18'], ['Mar', '15'], ['Apr', '27']].map(([label, value]) => ({ label, value })), hi: 3 }),
  },
  { id: 'avatars', name: 'Picture circles', icon: 'users', span: [2, 1], make: () => ({ pics: [], more: '', label: 'Happy clients' }) },
  { id: 'tags', name: 'Tags', icon: 'tag', span: [2, 1], make: () => ({ label: 'What I do', tags: ['Branding', 'Web design', 'Motion', 'Print'] }) },
];
export const widgetById = (id) => WIDGETS.find((w) => w.id === id);
export const widgetName = (box) => widgetById(box.widget?.kind)?.name || 'Widget';

// "57K" → 57000, "£1,200" → 1200, "4.5%" → 4.5. Not a number (or below zero) → null.
export function numberIn(text) {
  const m = /^\+?(\d+\.?\d*|\.\d+)([kmb])?/i.exec(String(text ?? '').replace(/[,\s£$€]/g, ''));
  if (!m) return null;
  return +m[1] * ({ k: 1e3, m: 1e6, b: 1e9 }[(m[2] || '').toLowerCase()] || 1);
}

export const cleanPercent = (v) => clamp(Math.round((parseFloat(v) || 0) * 10) / 10, 0, 100);
export function tagsFrom(text) {
  return String(text ?? '').split(/[\n,]/).map((t) => t.trim().slice(0, WIDGET_LIMITS.tag)).filter(Boolean).slice(0, WIDGET_LIMITS.tags);
}

const str = (v, max) => String(v ?? '').slice(0, max);
const colorOrNull = (v) => (isHex(v) ? v.toUpperCase() : null);

// Repair saved widget data. Returns null when it is not a widget this version knows.
export function cleanWidget(w, libIds) {
  if (!w || typeof w !== 'object' || !widgetById(w.kind)) return null;
  const L = WIDGET_LIMITS;
  const out = { kind: w.kind, label: str(w.label, L.label), accent: colorOrNull(w.accent), ink: colorOrNull(w.ink) };
  if (w.kind === 'ring') out.value = cleanPercent(w.value);
  if (w.kind === 'number') { out.value = str(w.value, L.value); out.change = str(w.change, L.value); }
  if (w.kind === 'bars') {
    out.bars = (Array.isArray(w.bars) ? w.bars : []).slice(0, L.bars).map((b) => ({ label: str(b?.label, L.barLabel), value: str(b?.value, L.value) }));
    if (!out.bars.length) out.bars.push({ label: '', value: '0' });
    out.hi = Number.isInteger(w.hi) && w.hi >= 0 && w.hi < out.bars.length ? w.hi : -1;
  }
  if (w.kind === 'avatars') {
    out.pics = [...new Set(Array.isArray(w.pics) ? w.pics : [])].filter((id) => libIds.has(id)).slice(0, L.pics);
    out.more = str(w.more, 6);
  }
  if (w.kind === 'tags') out.tags = tagsFrom((Array.isArray(w.tags) ? w.tags : []).join('\n'));
  return out;
}

// One sentence for screen readers.
export function describeWidget(w) {
  const label = w.label ? `${w.label}: ` : '';
  switch (w.kind) {
    case 'ring': return `Progress ring. ${label}${w.value}%`;
    case 'number': return `Number. ${label}${[w.value, w.change].filter(Boolean).join(', ')}`;
    case 'bars': return `Bar chart. ${label}${w.bars.map((b) => `${b.label} ${b.value}`.trim()).join(', ')}`;
    case 'avatars': return `Picture circles. ${label}${w.pics.length} picture${w.pics.length === 1 ? '' : 's'}${w.more ? `, ${w.more}` : ''}`;
    default: return `Tags. ${label}${w.tags.join(', ')}`;
  }
}
