// A sample set of "work" drawn right here in the browser, in mixed shapes (tall, wide, square).
import { fontString } from './fonts.js';
const FONT_TITLE = (px) => fontString('instrument-serif', 400, px);
const FONT_SANS = (w, px) => fontString('geist', w, px);

function make(w, h, paint) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  paint(ctx, w, h);
  return new Promise((res) => c.toBlob((b) => res({ blob: b, w, h }), 'image/png'));
}

const rr = (ctx, x, y, w, h, r) => { ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x, y, w, h, r) : ctx.rect(x, y, w, h); };

const JOBS = [
    // 1. tall poster
    ['Poster', 1200, 1560, (ctx, w, h) => {
      ctx.fillStyle = '#E8552D'; ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#F7F4EE'; ctx.beginPath(); ctx.arc(w * 0.72, h * 0.62, w * 0.46, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#141516'; ctx.font = FONT_TITLE(170); ctx.fillText('Bloom', 80, 250);
      ctx.font = FONT_SANS(500, 34); ctx.fillText('SPRING FESTIVAL · 04.26', 86, 320);
      ctx.fillStyle = '#141516'; ctx.beginPath(); ctx.arc(w * 0.72, h * 0.62, w * 0.12, 0, Math.PI * 2); ctx.fill();
    }],
    // 2. wide app screens
    ['App screens', 1800, 1100, (ctx, w, h) => {
      ctx.fillStyle = '#2F55F4'; ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 3; i++) {
        const x = 260 + i * 450, y = 150 + (i === 1 ? -40 : 40);
        ctx.fillStyle = '#F7F4EE'; rr(ctx, x, y, 380, 780, 56); ctx.fill();
        ctx.fillStyle = '#2F55F4';
        rr(ctx, x + 36, y + 90, 308, 180, 24); ctx.fill();
        ctx.fillStyle = '#C9D3FF';
        for (let k = 0; k < 4; k++) { rr(ctx, x + 36, y + 310 + k * 90, k % 2 ? 200 : 308, 54, 16); ctx.fill(); }
      }
    }],
    // 3. square arch
    ['Arch', 1300, 1300, (ctx, w, h) => {
      ctx.fillStyle = '#F2C94C'; ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#141516';
      ctx.beginPath(); ctx.moveTo(w * 0.2, h); ctx.lineTo(w * 0.2, h * 0.52); ctx.arc(w * 0.5, h * 0.52, w * 0.3, Math.PI, 0); ctx.lineTo(w * 0.8, h); ctx.fill();
      ctx.fillStyle = '#E8552D'; ctx.beginPath(); ctx.arc(w * 0.5, h * 0.3, w * 0.07, 0, Math.PI * 2); ctx.fill();
    }],
    // 4. tall type specimen
    ['Type specimen', 1000, 1600, (ctx, w, h) => {
      ctx.fillStyle = '#1B1B1B'; ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#F7F4EE'; ctx.font = FONT_TITLE(520); ctx.textAlign = 'center'; ctx.fillText('Aa', w / 2, h * 0.58);
      ctx.font = FONT_SANS(400, 40); ctx.fillStyle = 'rgba(247,244,238,.7)'; ctx.fillText('Instrument Serif', w / 2, h * 0.72);
      ctx.font = FONT_SANS(500, 30); ctx.fillText('ABCDEFGHIJKLM 0123456789', w / 2, h * 0.9);
    }],
    // 5. wide pattern
    ['Pattern', 1700, 1100, (ctx, w, h) => {
      ctx.fillStyle = '#3E6B4F'; ctx.fillRect(0, 0, w, h);
      for (let y = 0; y < 5; y++) for (let x = 0; x < 8; x++) {
        const cx = 150 + x * 200, cy = 150 + y * 200;
        ctx.beginPath(); ctx.arc(cx, cy, 62, 0, Math.PI * 2);
        if ((x + y) % 3 === 0) { ctx.fillStyle = '#F2C94C'; ctx.fill(); } else { ctx.strokeStyle = '#F7F4EE'; ctx.lineWidth = 10; ctx.stroke(); }
      }
    }],
    // 6. square stripes
    ['Stripes', 1200, 1200, (ctx, w, h) => {
      for (let x = 0; x < w; x += 80) { ctx.fillStyle = (x / 80) % 2 ? '#CBBFAE' : '#D8CFC2'; ctx.fillRect(x, 0, 80, h); }
      ctx.fillStyle = '#E8552D'; ctx.beginPath(); ctx.arc(w * 0.66, h * 0.4, 150, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#141516'; ctx.fillRect(w * 0.18, h * 0.66, w * 0.5, 26);
    }],
    // 7. portrait shapes
    ['Shapes', 1100, 1400, (ctx, w, h) => {
      ctx.fillStyle = '#EBD3E6'; ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#6B3FA0'; rr(ctx, 140, 180, 520, 520, 40); ctx.fill();
      ctx.fillStyle = '#F2C94C'; ctx.beginPath(); ctx.arc(760, 860, 220, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#141516'; ctx.beginPath(); ctx.moveTo(180, 1250); ctx.lineTo(520, 860); ctx.lineTo(860, 1250); ctx.fill();
    }],
];

export const SAMPLE_NAMES = JOBS.map((j) => j[0]);

const cache = new Map();
// One sample as a PNG blob { blob, w, h, name }. Drawn once, then reused.
export function drawSample(i) {
  if (!cache.has(i)) {
    const [name, w, h, paint] = JOBS[i];
    cache.set(i, make(w, h, paint).then((r) => ({ ...r, name })));
  }
  return cache.get(i);
}
export async function drawSamples() {
  const out = [];
  for (let i = 0; i < JOBS.length; i++) out.push(await drawSample(i));
  return out;
}
