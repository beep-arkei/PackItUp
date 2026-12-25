export interface DecodedPngRgba {
  width: number;
  height: number;
  data: Uint8ClampedArray;
  hasZeroAlphaRgb: boolean;
}

const PNG_SIGNATURE = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

// Precomputed CRC-32 table (IEEE 802.3)
const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  }
  CRC_TABLE[n] = c >>> 0;
}

function crc32(typeBytes: Uint8Array, dataBytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < typeBytes.length; i++) {
    c = CRC_TABLE[(c ^ typeBytes[i]) & 0xff] ^ (c >>> 8);
  }
  for (let i = 0; i < dataBytes.length; i++) {
    c = CRC_TABLE[(c ^ dataBytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function paethPredictor(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

async function zlibInflate(input: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([input.slice()]).stream().pipeThrough(new DecompressionStream('deflate'));
  const buf = await new Response(stream).arrayBuffer();
  return new Uint8Array(buf);
}

async function zlibDeflate(input: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([input.slice()]).stream().pipeThrough(new CompressionStream('deflate'));
  const buf = await new Response(stream).arrayBuffer();
  return new Uint8Array(buf);
}

function isPngSignature(bytes: Uint8Array): boolean {
  if (bytes.length < 24) return false;
  for (let i = 0; i < 8; i++) {
    if (bytes[i] !== PNG_SIGNATURE[i]) return false;
  }
  return true;
}

/**
 * Returns `true` when any pixel stores non-zero RGB color data at `alpha = 0`
 * (used by Minecraft additive emissive textures such as `enderman_eyes.png`).
 */
export function hasZeroAlphaRgbPixels(data: Uint8ClampedArray): boolean {
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] === 0 && (data[i] > 0 || data[i + 1] > 0 || data[i + 2] > 0)) {
      return true;
    }
  }
  return false;
}

/**
 * Checks whether every pixel in an RGBA buffer is completely empty (`R=G=B=A=0`).
 */
export function isCompletelyBlankRgba(data: Uint8ClampedArray): boolean {
  for (let i = 0; i < data.length; i += 4) {
    if (data[i] !== 0 || data[i + 1] !== 0 || data[i + 2] !== 0 || data[i + 3] !== 0) {
      return false;
    }
  }
  return true;
}

/**
 * Pure straight-alpha nearest-neighbor RGBA resampler.
 * Copies exact `(R, G, B, A)` bytes verbatim without premultiplied-alpha conversion,
 * preserving hidden RGB data at `alpha = 0` (e.g., `enderman_eyes.png`).
 */
export function resampleRgbaNearest(
  src: Uint8ClampedArray,
  srcW: number,
  srcH: number,
  dstW: number,
  dstH: number
): Uint8ClampedArray {
  const safeSrcW = Math.max(1, Math.floor(srcW));
  const safeSrcH = Math.max(1, Math.floor(srcH));
  const safeDstW = Math.max(1, Math.floor(dstW));
  const safeDstH = Math.max(1, Math.floor(dstH));
  if (safeSrcW === safeDstW && safeSrcH === safeDstH) {
    return new Uint8ClampedArray(src);
  }
  const out = new Uint8ClampedArray(safeDstW * safeDstH * 4);
  for (let y = 0; y < safeDstH; y++) {
    const sy = Math.min(safeSrcH - 1, Math.floor((y * safeSrcH) / safeDstH));
    for (let x = 0; x < safeDstW; x++) {
      const sx = Math.min(safeSrcW - 1, Math.floor((x * safeSrcW) / safeDstW));
      const sIdx = (sy * safeSrcW + sx) * 4;
      const dIdx = (y * safeDstW + x) * 4;
      out[dIdx] = src[sIdx];
      out[dIdx + 1] = src[sIdx + 1];
      out[dIdx + 2] = src[sIdx + 2];
      out[dIdx + 3] = src[sIdx + 3];
    }
  }
  return out;
}

/**
 * Decodes a non-interlaced PNG buffer into **exact straight-alpha RGBA** bytes
 * without going through HTML5 Canvas premultiplied-alpha conversion.
 * Preserves RGB values at `alpha = 0` (critical for `enderman_eyes.png` and similar).
 * Returns `null` for non-PNG, interlaced, or unsupported bit-depth files.
 */
export async function decodePngRgba(buffer: ArrayBuffer): Promise<DecodedPngRgba | null> {
  const bytes = new Uint8Array(buffer);
  if (!isPngSignature(bytes)) return null;

  const view = new DataView(buffer, 0, bytes.byteLength);
  let pos = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  let interlace = 0;
  let palette: Uint8Array | null = null;
  let trns: Uint8Array | null = null;
  const idatChunks: Uint8Array[] = [];

  while (pos + 8 <= bytes.length) {
    const length = view.getUint32(pos, false);
    const type = String.fromCharCode(bytes[pos + 4], bytes[pos + 5], bytes[pos + 6], bytes[pos + 7]);
    const dataStart = pos + 8;
    const dataEnd = dataStart + length;
    if (dataEnd + 4 > bytes.length) break;
    const chunkData = bytes.subarray(dataStart, dataEnd);

    if (type === 'IHDR') {
      if (length < 13) return null;
      width = view.getUint32(dataStart, false);
      height = view.getUint32(dataStart + 4, false);
      bitDepth = chunkData[8];
      colorType = chunkData[9];
      const compression = chunkData[10];
      const filterMethod = chunkData[11];
      interlace = chunkData[12];
      if (compression !== 0 || filterMethod !== 0 || interlace !== 0) return null;
    } else if (type === 'PLTE') {
      palette = chunkData;
    } else if (type === 'tRNS') {
      trns = chunkData;
    } else if (type === 'IDAT') {
      idatChunks.push(chunkData);
    } else if (type === 'IEND') {
      break;
    }
    pos = dataEnd + 4;
  }

  if (width <= 0 || height <= 0 || idatChunks.length === 0) return null;
  if (![0, 2, 3, 4, 6].includes(colorType)) return null;
  if (bitDepth !== 8 && bitDepth !== 16 && !(colorType === 3 && [1, 2, 4, 8].includes(bitDepth))) {
    return null;
  }
  if (colorType === 0 && ![1, 2, 4, 8, 16].includes(bitDepth)) return null;

  const totalIdat = idatChunks.reduce((s, c) => s + c.length, 0);
  const compressed = new Uint8Array(totalIdat);
  let off = 0;
  for (const c of idatChunks) {
    compressed.set(c, off);
    off += c.length;
  }

  let raw: Uint8Array;
  try {
    raw = await zlibInflate(compressed);
  } catch {
    return null;
  }

  const samplesPerPixel =
    colorType === 0 ? 1 : colorType === 2 ? 3 : colorType === 3 ? 1 : colorType === 4 ? 2 : 4;
  const bitsPerPixel = samplesPerPixel * bitDepth;
  const bytesPerPixelFilter = Math.max(1, Math.ceil(bitsPerPixel / 8));
  const rowBytes = Math.ceil((width * bitsPerPixel) / 8);
  const expectedLen = height * (1 + rowBytes);
  if (raw.length < expectedLen) return null;

  // Reconstruct scanlines (reverse all 5 PNG filter types)
  const recon = new Uint8Array(height * rowBytes);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (1 + rowBytes)];
    const srcRow = y * (1 + rowBytes) + 1;
    const dstRow = y * rowBytes;
    const prevRow = (y - 1) * rowBytes;

    for (let x = 0; x < rowBytes; x++) {
      const f = raw[srcRow + x];
      const a = x >= bytesPerPixelFilter ? recon[dstRow + x - bytesPerPixelFilter] : 0;
      const b = y > 0 ? recon[prevRow + x] : 0;
      const c = y > 0 && x >= bytesPerPixelFilter ? recon[prevRow + x - bytesPerPixelFilter] : 0;

      let v = f;
      if (filter === 1) v = (f + a) & 0xff;
      else if (filter === 2) v = (f + b) & 0xff;
      else if (filter === 3) v = (f + ((a + b) >> 1)) & 0xff;
      else if (filter === 4) v = (f + paethPredictor(a, b, c)) & 0xff;
      recon[dstRow + x] = v;
    }
  }

  // Expand to straight-alpha 8-bit RGBA
  const out = new Uint8ClampedArray(width * height * 4);
  const readSubByte = (rowStart: number, pixelIdx: number): number => {
    const bitOff = pixelIdx * bitDepth;
    const byteVal = recon[rowStart + (bitOff >> 3)];
    const shift = 8 - bitDepth - (bitOff & 7);
    const mask = (1 << bitDepth) - 1;
    return (byteVal >> shift) & mask;
  };
  const scaleTo8 = (v: number) => Math.round((v * 255) / ((1 << bitDepth) - 1));

  const trnsGray =
    colorType === 0 && trns && trns.length >= 2 ? ((trns[0] << 8) | trns[1]) : -1;
  const trnsRgb =
    colorType === 2 && trns && trns.length >= 6
      ? [(trns[0] << 8) | trns[1], (trns[2] << 8) | trns[3], (trns[4] << 8) | trns[5]]
      : null;

  for (let y = 0; y < height; y++) {
    const rowStart = y * rowBytes;
    for (let x = 0; x < width; x++) {
      const dst = (y * width + x) * 4;
      if (colorType === 6) {
        // RGBA
        if (bitDepth === 8) {
          const s = rowStart + x * 4;
          out[dst] = recon[s];
          out[dst + 1] = recon[s + 1];
          out[dst + 2] = recon[s + 2];
          out[dst + 3] = recon[s + 3];
        } else {
          const s = rowStart + x * 8;
          out[dst] = recon[s];
          out[dst + 1] = recon[s + 2];
          out[dst + 2] = recon[s + 4];
          out[dst + 3] = recon[s + 6];
        }
      } else if (colorType === 2) {
        // RGB
        if (bitDepth === 8) {
          const s = rowStart + x * 3;
          const r = recon[s];
          const g = recon[s + 1];
          const b = recon[s + 2];
          out[dst] = r;
          out[dst + 1] = g;
          out[dst + 2] = b;
          out[dst + 3] = trnsRgb && r === trnsRgb[0] && g === trnsRgb[1] && b === trnsRgb[2] ? 0 : 255;
        } else {
          const s = rowStart + x * 6;
          const r16 = (recon[s] << 8) | recon[s + 1];
          const g16 = (recon[s + 2] << 8) | recon[s + 3];
          const b16 = (recon[s + 4] << 8) | recon[s + 5];
          out[dst] = recon[s];
          out[dst + 1] = recon[s + 2];
          out[dst + 2] = recon[s + 4];
          out[dst + 3] = trnsRgb && r16 === trnsRgb[0] && g16 === trnsRgb[1] && b16 === trnsRgb[2] ? 0 : 255;
        }
      } else if (colorType === 3 && palette) {
        // Indexed palette
        const idx = bitDepth === 8 ? recon[rowStart + x] : readSubByte(rowStart, x);
        const pOff = idx * 3;
        out[dst] = palette[pOff] ?? 0;
        out[dst + 1] = palette[pOff + 1] ?? 0;
        out[dst + 2] = palette[pOff + 2] ?? 0;
        out[dst + 3] = trns && idx < trns.length ? trns[idx] : 255;
      } else if (colorType === 4) {
        // Grayscale + Alpha
        if (bitDepth === 8) {
          const s = rowStart + x * 2;
          const g = recon[s];
          out[dst] = g;
          out[dst + 1] = g;
          out[dst + 2] = g;
          out[dst + 3] = recon[s + 1];
        } else {
          const s = rowStart + x * 4;
          const g = recon[s];
          out[dst] = g;
          out[dst + 1] = g;
          out[dst + 2] = g;
          out[dst + 3] = recon[s + 2];
        }
      } else if (colorType === 0) {
        // Grayscale
        if (bitDepth === 8) {
          const g = recon[rowStart + x];
          out[dst] = g;
          out[dst + 1] = g;
          out[dst + 2] = g;
          out[dst + 3] = trnsGray >= 0 && g === trnsGray ? 0 : 255;
        } else if (bitDepth === 16) {
          const s = rowStart + x * 2;
          const g16 = (recon[s] << 8) | recon[s + 1];
          const g = recon[s];
          out[dst] = g;
          out[dst + 1] = g;
          out[dst + 2] = g;
          out[dst + 3] = trnsGray >= 0 && g16 === trnsGray ? 0 : 255;
        } else {
          const rawVal = readSubByte(rowStart, x);
          const g = scaleTo8(rawVal);
          out[dst] = g;
          out[dst + 1] = g;
          out[dst + 2] = g;
          out[dst + 3] = trnsGray >= 0 && rawVal === trnsGray ? 0 : 255;
        }
      }
    }
  }

  return {
    width,
    height,
    data: out,
    hasZeroAlphaRgb: hasZeroAlphaRgbPixels(out),
  };
}

function makeChunk(type: string, data: Uint8Array): Uint8Array {
  const chunk = new Uint8Array(12 + data.length);
  const view = new DataView(chunk.buffer);
  view.setUint32(0, data.length, false);
  const typeBytes = new Uint8Array([
    type.charCodeAt(0),
    type.charCodeAt(1),
    type.charCodeAt(2),
    type.charCodeAt(3),
  ]);
  chunk.set(typeBytes, 4);
  chunk.set(data, 8);
  view.setUint32(8 + data.length, crc32(typeBytes, data), false);
  return chunk;
}

/**
 * Encodes straight-alpha 8-bit RGBA pixel data directly to a PNG `ArrayBuffer`
 * preserving every `(R, G, B, A)` byte verbatim (including `alpha = 0` RGB pixels).
 */
export async function encodePngRgba(
  width: number,
  height: number,
  data: Uint8ClampedArray
): Promise<ArrayBuffer> {
  const rowBytes = width * 4;
  if (data.length !== width * height * 4) {
    throw new Error(`Invalid RGBA buffer length (${data.length} vs ${width * height * 4})`);
  }

  const scanlines = new Uint8Array(height * (1 + rowBytes));
  for (let y = 0; y < height; y++) {
    const dst = y * (1 + rowBytes);
    scanlines[dst] = 0; // filter type 0 (None)
    scanlines.set(data.subarray(y * rowBytes, (y + 1) * rowBytes), dst + 1);
  }

  const compressed = await zlibDeflate(scanlines);

  const ihdr = new Uint8Array(13);
  const ihdrView = new DataView(ihdr.buffer);
  ihdrView.setUint32(0, width, false);
  ihdrView.setUint32(4, height, false);
  ihdr[8] = 8; // bit depth 8
  ihdr[9] = 6; // color type RGBA
  ihdr[10] = 0; // deflate
  ihdr[11] = 0; // filter method
  ihdr[12] = 0; // no interlace

  const ihdrChunk = makeChunk('IHDR', ihdr);
  const idatChunk = makeChunk('IDAT', compressed);
  const iendChunk = makeChunk('IEND', new Uint8Array(0));

  const out = new Uint8Array(PNG_SIGNATURE.length + ihdrChunk.length + idatChunk.length + iendChunk.length);
  let pos = 0;
  out.set(PNG_SIGNATURE, pos); pos += PNG_SIGNATURE.length;
  out.set(ihdrChunk, pos); pos += ihdrChunk.length;
  out.set(idatChunk, pos); pos += idatChunk.length;
  out.set(iendChunk, pos);
  return out.buffer;
}
