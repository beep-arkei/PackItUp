/**
 * Generates the finalized PackItUp isometric pixel-crate icon across all formats:
 * - public/favicon.svg (web favicon)
 * - build/icon.png (512x512 nearest-neighbor PNG)
 * - build/icon.ico (multi-resolution Windows ICO: 256, 64, 48, 32, 16)
 */
import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';

const GRID = 32;

const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  CRC_TABLE[n] = c >>> 0;
}
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function hex(h) {
  const s = h.replace('#', '');
  return [
    parseInt(s.slice(0, 2), 16),
    parseInt(s.slice(2, 4), 16),
    parseInt(s.slice(4, 6), 16),
    255,
  ];
}

const C_FRAME = hex('#2e2e33');
const C_BEVEL = hex('#3f3f46');
const C_BG = hex('#18181b');
const C_INNER = hex('#141417');
const C_WELL = hex('#0e0e10');
const C_TOP_HI = hex('#fae0a5');
const C_TOP = hex('#f0c36d');
const C_TOP_IN = hex('#e8b65c');
const C_LEFT = hex('#d99b38');
const C_LEFT_HI = hex('#e2ab4f');
const C_LEFT_DK = hex('#b87e22');
const C_RIGHT = hex('#9a681b');
const C_RIGHT_HI = hex('#b27920');
const C_RIGHT_DK = hex('#7c5112');

const pixels = Array.from({ length: GRID }, () =>
  Array.from({ length: GRID }, () => C_FRAME)
);

function rect(x, y, w, h, color) {
  for (let py = y; py < y + h; py++) {
    for (let px = x; px < x + w; px++) {
      if (px >= 0 && px < GRID && py >= 0 && py < GRID) pixels[py][px] = color;
    }
  }
}

function pointInPoly(px, py, pts) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const xi = pts[i][0], yi = pts[i][1];
    const xj = pts[j][0], yj = pts[j][1];
    const intersect = ((yi > py) !== (yj > py)) &&
      (px < ((xj - xi) * (py - yi)) / (yj - yi + 1e-9) + xi);
    if (intersect) inside = !inside;
  }
  return inside;
}

function poly(pts, color) {
  for (let y = 0; y < GRID; y++) {
    for (let x = 0; x < GRID; x++) {
      if (pointInPoly(x + 0.5, y + 0.5, pts)) pixels[y][x] = color;
    }
  }
}

// Frame + bevel + charcoal tile
rect(0, 0, 31, 1, C_BEVEL);
rect(0, 0, 1, 31, C_BEVEL);
rect(1, 1, 30, 30, C_BG);
rect(2, 2, 28, 28, C_INNER);

// Lower crate body
poly([[6, 14], [16, 19], [16, 27], [6, 22]], C_LEFT);
poly([[6, 14], [16, 19], [16, 21], [6, 16]], C_LEFT_HI);
rect(8, 18, 2, 5, C_LEFT_DK);
rect(12, 20, 2, 5, C_LEFT_DK);

poly([[26, 14], [16, 19], [16, 27], [26, 22]], C_RIGHT);
poly([[26, 14], [16, 19], [16, 21], [26, 16]], C_RIGHT_HI);
rect(18, 20, 2, 5, C_RIGHT_DK);
rect(22, 18, 2, 5, C_RIGHT_DK);

// Dark inner crease
poly([[6, 14], [16, 9], [26, 14], [16, 19]], C_WELL);

// Lifted top pack layer
poly([[6, 10], [16, 15], [16, 17], [6, 12]], C_LEFT);
poly([[26, 10], [16, 15], [16, 17], [26, 12]], C_RIGHT);
poly([[6, 10], [16, 5], [26, 10], [16, 15]], C_TOP);
poly([[8, 10], [16, 6], [24, 10], [16, 14]], C_TOP_IN);

// Up arrow notch on top face
rect(15, 8, 2, 2, C_BG);
rect(13, 9, 2, 1, C_BG);
rect(17, 9, 2, 1, C_BG);
rect(15, 10, 2, 2, C_BG);
rect(15, 5, 2, 1, C_TOP_HI);

// Center seam highlight
rect(15, 19, 1, 8, C_TOP_IN);

function encodePng(outSize) {
  const raw = Buffer.alloc(outSize * (1 + outSize * 4));
  for (let y = 0; y < outSize; y++) {
    const rowOff = y * (1 + outSize * 4);
    raw[rowOff] = 0;
    const gy = Math.min(GRID - 1, Math.floor((y * GRID) / outSize));
    for (let x = 0; x < outSize; x++) {
      const gx = Math.min(GRID - 1, Math.floor((x * GRID) / outSize));
      const p = pixels[gy][gx];
      const off = rowOff + 1 + x * 4;
      raw[off] = p[0];
      raw[off + 1] = p[1];
      raw[off + 2] = p[2];
      raw[off + 3] = p[3];
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(outSize, 0);
  ihdr.writeUInt32BE(outSize, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', deflateSync(raw, { level: 9 })),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

const icoSizes = [256, 64, 48, 32, 16];
const icoPngs = icoSizes.map((s) => encodePng(s));

const header = Buffer.alloc(6);
header.writeUInt16LE(0, 0);
header.writeUInt16LE(1, 2);
header.writeUInt16LE(icoSizes.length, 4);

const dirEntries = [];
let offset = 6 + icoSizes.length * 16;
for (let i = 0; i < icoSizes.length; i++) {
  const s = icoSizes[i];
  const pngBuf = icoPngs[i];
  const entry = Buffer.alloc(16);
  entry[0] = s >= 256 ? 0 : s;
  entry[1] = s >= 256 ? 0 : s;
  entry[2] = 0;
  entry[3] = 0;
  entry.writeUInt16LE(1, 4);
  entry.writeUInt16LE(32, 6);
  entry.writeUInt32LE(pngBuf.length, 8);
  entry.writeUInt32LE(offset, 12);
  dirEntries.push(entry);
  offset += pngBuf.length;
}

const faviconSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" shape-rendering="crispEdges">
  <rect x="0" y="0" width="32" height="32" fill="#2e2e33"/>
  <rect x="0" y="0" width="31" height="1" fill="#3f3f46"/>
  <rect x="0" y="0" width="1" height="31" fill="#3f3f46"/>
  <rect x="1" y="1" width="30" height="30" fill="#18181b"/>
  <rect x="2" y="2" width="28" height="28" fill="#141417"/>
  <polygon points="6,14 16,19 16,27 6,22" fill="#d99b38"/>
  <polygon points="6,14 16,19 16,21 6,16" fill="#e2ab4f"/>
  <rect x="8" y="18" width="2" height="5" fill="#b87e22"/>
  <rect x="12" y="20" width="2" height="5" fill="#b87e22"/>
  <polygon points="26,14 16,19 16,27 26,22" fill="#9a681b"/>
  <polygon points="26,14 16,19 16,21 26,16" fill="#b27920"/>
  <rect x="18" y="20" width="2" height="5" fill="#7c5112"/>
  <rect x="22" y="18" width="2" height="5" fill="#7c5112"/>
  <polygon points="6,14 16,9 26,14 16,19" fill="#0e0e10"/>
  <polygon points="6,10 16,15 16,17 6,12" fill="#d99b38"/>
  <polygon points="26,10 16,15 16,17 26,12" fill="#9a681b"/>
  <polygon points="6,10 16,5 26,10 16,15" fill="#f0c36d"/>
  <polygon points="8,10 16,6 24,10 16,14" fill="#e8b65c"/>
  <rect x="15" y="8" width="2" height="2" fill="#18181b"/>
  <rect x="13" y="9" width="2" height="1" fill="#18181b"/>
  <rect x="17" y="9" width="2" height="1" fill="#18181b"/>
  <rect x="15" y="10" width="2" height="2" fill="#18181b"/>
  <rect x="15" y="5" width="2" height="1" fill="#fae0a5"/>
  <rect x="15" y="19" width="1" height="8" fill="#e8b65c" opacity="0.55"/>
</svg>
`;

mkdirSync('build', { recursive: true });
mkdirSync('public', { recursive: true });
writeFileSync('build/icon.png', encodePng(512));
writeFileSync('build/icon.ico', Buffer.concat([header, ...dirEntries, ...icoPngs]));
writeFileSync('public/favicon.svg', faviconSvg);
console.log('Generated finalized icons: public/favicon.svg, build/icon.png (512x512), build/icon.ico (multi-res).');
