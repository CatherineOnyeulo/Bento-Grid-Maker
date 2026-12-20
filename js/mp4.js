// A small MP4 writer for one H.264 video track (no sound).
// The browser's own encoder (WebCodecs) makes the frames; this only packs them into a file.
// Everything happens on this device.

const enc = new TextEncoder();

function box(type, ...parts) {
  const body = concat(parts);
  const out = new Uint8Array(8 + body.length);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, out.length);
  out.set(enc.encode(type), 4);
  out.set(body, 8);
  return out;
}
const full = (type, version, flags, ...parts) => box(type, u8(version), u24(flags), ...parts);

function concat(parts) {
  let n = 0;
  for (const p of parts) n += p.length;
  const out = new Uint8Array(n);
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}
const u8 = (v) => Uint8Array.of(v & 255);
const u16 = (v) => Uint8Array.of((v >> 8) & 255, v & 255);
const u24 = (v) => Uint8Array.of((v >> 16) & 255, (v >> 8) & 255, v & 255);
const u32 = (v) => { const b = new Uint8Array(4); new DataView(b.buffer).setUint32(0, v >>> 0); return b; };
const zeros = (n) => new Uint8Array(n);
const MATRIX = concat([u32(0x00010000), u32(0), u32(0), u32(0), u32(0x00010000), u32(0), u32(0), u32(0), u32(0x40000000)]);

/**
 * samples: [{ data: Uint8Array, key: boolean }] in order, each lasting `frameTicks`.
 * avcC: the decoder description from the encoder.
 */
export function muxMp4({ width, height, timescale, frameTicks, samples, avcC }) {
  const n = samples.length;
  const duration = n * frameTicks;

  const avc1 = box('avc1',
    zeros(6), u16(1), // reserved, data reference index
    zeros(16), // pre-defined, reserved
    u16(width), u16(height),
    u32(0x00480000), u32(0x00480000), // 72 dpi
    u32(0), u16(1), zeros(32), // reserved, frame count, compressor name
    u16(0x0018), u16(0xffff),
    box('avcC', avcC),
    box('pasp', u32(1), u32(1)));

  const keys = [];
  samples.forEach((s, i) => { if (s.key) keys.push(i + 1); });

  const stbl = (chunkOffset) => box('stbl',
    full('stsd', 0, 0, u32(1), avc1),
    full('stts', 0, 0, u32(1), u32(n), u32(frameTicks)),
    full('stss', 0, 0, u32(keys.length), ...keys.map(u32)),
    full('stsc', 0, 0, u32(1), u32(1), u32(n), u32(1)),
    full('stsz', 0, 0, u32(0), u32(n), ...samples.map((s) => u32(s.data.length))),
    full('stco', 0, 0, u32(1), u32(chunkOffset)));

  const moov = (chunkOffset) => box('moov',
    full('mvhd', 0, 0, u32(0), u32(0), u32(timescale), u32(duration), u32(0x00010000), u16(0x0100), zeros(10), MATRIX, zeros(24), u32(2)),
    box('trak',
      full('tkhd', 0, 3, u32(0), u32(0), u32(1), u32(0), u32(duration), zeros(8), u16(0), u16(0), u16(0), u16(0), MATRIX, u32(width << 16), u32(height << 16)),
      box('mdia',
        full('mdhd', 0, 0, u32(0), u32(0), u32(timescale), u32(duration), u16(0x55c4), u16(0)),
        full('hdlr', 0, 0, u32(0), enc.encode('vide'), zeros(12), enc.encode('Bento Maker\0')),
        box('minf',
          full('vmhd', 0, 1, zeros(8)),
          box('dinf', full('dref', 0, 0, u32(1), full('url ', 0, 1))),
          stbl(chunkOffset)))));

  const ftyp = box('ftyp', enc.encode('isom'), u32(0x200), enc.encode('isomiso2avc1mp41'));
  const size = moov(0).length; // same size whatever the offset
  const dataStart = ftyp.length + size + 8;
  let mdatLen = 8;
  for (const s of samples) mdatLen += s.data.length;
  const mdatHead = concat([u32(mdatLen), enc.encode('mdat')]);
  return new Blob([ftyp, moov(dataStart), mdatHead, ...samples.map((s) => s.data)], { type: 'video/mp4' });
}

// H.264 settings the encoder may accept, plainest first (no B-frames, plays everywhere).
const CODECS = ['avc1.42E02A', 'avc1.42E028', 'avc1.4D0028', 'avc1.640028', 'avc1.42001F'];

export async function pickH264(width, height, fps, bitrate) {
  if (typeof VideoEncoder === 'undefined' || typeof VideoFrame === 'undefined') return null;
  for (const codec of CODECS) {
    const config = { codec, width, height, framerate: fps, bitrate, avc: { format: 'avc' }, latencyMode: 'quality' };
    try {
      const r = await VideoEncoder.isConfigSupported(config);
      if (r.supported) return r.config || config;
    } catch (e) { /* try the next */ }
  }
  return null;
}
export const canEncodeMp4 = () => typeof VideoEncoder !== 'undefined' && typeof VideoFrame !== 'undefined';
