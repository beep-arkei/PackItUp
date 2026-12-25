/**
 * Generates a crisp 256x256 geometric PackItUp app icon (build/icon.png & build/icon.ico).
 * Strictly an application launcher brand mark — neutral charcoal frame (#121214) + amber mark (#d99b38).
 */
import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';

const SIZE = 256;

// CRC32 helper for PNG chunks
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

// Render 16x16 grid scaled cleanly to 256x256 (16px per cell)
const BG = [0x12, 0x12, 0x14, 0xff];
const BORDER = [0x2e, 0x2e, 0x33, 0xff];
const PANEL = [0x18, 0x18, 0x1b, 0xff];
const AMBER = [0xd9, 0x9b, 0x38, 0xff];
const AMBER_HI = [0xe8, 0xb6, 0x5c, 0xff];
const AMBER_DK = [0x9f, 0x6d, 0x1e, 0xff];

const grid = Array.from({ length: 16 }, () => Array.from({ length: 16 }, () => BG));

for (let y = 0; y < 16; y++) {
  for (let x = 0; x < 16; x++) {
    if (x === 0 || x === 15 || y === 0 || y === 15) {
      grid[y][x] = BORDER;
    } else if (x >= 1 && x <= 14 && y >= 1 && y <= 14) {
      grid[y][x] = PANEL;
    }
  }
}

// Simple crisp geometric studio mark (isometric packed box emblem in amber tones)
const topFace = [
  [7, 3], [8, 3],
  [5, 4], [6, 4], [7, 4], [8, 4], [9, 4], [10, 4],
  [3, 5], [4, 5], [5, 5], [6, 5], [7, 5], [8, 5], [9, 5], [10, 5], [11, 5], [12, 5],
  [5, 6], [6, 6], [7, 6], [8, 6], [9, 6], [10, 6],
  [7, 7], [8, 7],
];
for (const [x, y] of topFace) grid[y][x] = AMBER_HI;

const leftFace = [
  [3, 6], [4, 6],
  [3, 7], [4, 7], [5, 7], [6, 7],
  [3, 8], [4, 8], [5, 8], [6, 8], [7, 8],
  [3, 9], [4, 9], [5, 9], [6, 9], [7, 9],
  [3, 10], [4, 10], [5, 10], [6, 10], [7, 10],
  [5, 11], [6, 11], [7, 11],
  [7, 12],
];
for (const [x, y] of leftFace) grid[y][x] = AMBER;

const rightFace = [
  [11, 6], [12, 6],
  [9, 7], [10, 7], [11, 7], [12, 7],
  [8, 8], [9, 8], [10, 8], [11, 8], [12, 8],
  [8, 9], [9, 9], [10, 9], [11, 9], [12, 9],
  [8, 10], [9, 10], [10, 10], [11, 10], [12, 10],
  [8, 11], [9, 11], [10, 11],
  [8, 12],
];
for (const [x, y] of rightFace) grid[y][x] = AMBER_DK;

// Subtle dark center crease
for (const [x, y] of [[7, 8], [8, 8]]) grid[y][x] = PANEL;

const raw = Buffer.alloc(SIZE * (1 + SIZE * 4));
for (let y = 0; y < SIZE; y++) {
  const rowOffset = y * (1 + SIZE * 4);
  raw[rowOffset] = 0; // no filter
  const gy = Math.floor(y / 16);
  for (let x = 0; x < SIZE; x++) {
    const gx = Math.floor(x / 16);
    const px = grid[gy][gx];
    const p = rowOffset + 1 + x * 4;
    raw[p] = px[0];
    raw[p + 1] = px[1];
    raw[p + 2] = px[2];
    raw[p + 3] = px[3];
  }
}

const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(SIZE, 0);
ihdr.writeUInt32BE(SIZE, 4);
ihdr[8] = 8; // bit depth
ihdr[9] = 6; // RGBA
ihdr[10] = 0;
ihdr[11] = 0;
ihdr[12] = 0;

const png = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  pngChunk('IHDR', ihdr),
  pngChunk('IDAT', deflateSync(raw, { level: 9 })),
  pngChunk('IEND', Buffer.alloc(0)),
]);

// Wrap 256x256 PNG inside a valid single-entry Windows ICO container
const icoHeader = Buffer.alloc(6 + 16);
icoHeader.writeUInt16LE(0, 0); // reserved
icoHeader.writeUInt16LE(1, 2); // type: icon
icoHeader.writeUInt16LE(1, 4); // count: 1
icoHeader[6] = 0; // width 256
icoHeader[7] = 0; // height 256
icoHeader[8] = 0; // palette
icoHeader[9] = 0; // reserved
icoHeader.writeUInt16LE(1, 10); // planes
icoHeader.writeUInt16LE(32, 12); // bpp
icoHeader.writeUInt32LE(png.length, 14); // image size
icoHeader.writeUInt32LE(22, 18); // image offset

const ico = Buffer.concat([icoHeader, png]);

mkdirSync('build', { recursive: true });
writeFileSync('build/icon.png', png);
writeFileSync('build/icon.ico', ico);
console.log(`Generated build/icon.png (${png.length} B) and build/icon.ico (${ico.length} B)`);
