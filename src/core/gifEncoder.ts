/**
 * Pure client-side animated GIF89a encoder with median-cut global palette quantization,
 * optional binary transparency, NETSCAPE2.0 looping, and standard LZW compression.
 * Zero external dependencies.
 */

export interface GifEncodeOptions {
  fps: number;
  transparent?: boolean;
  /** 0 = infinite loop */
  loop?: number;
}

class ByteWriter {
  private buf: number[] = [];

  writeByte(b: number): void {
    this.buf.push(b & 0xff);
  }

  writeU16(v: number): void {
    this.buf.push(v & 0xff, (v >>> 8) & 0xff);
  }

  writeAscii(s: string): void {
    for (let i = 0; i < s.length; i++) this.buf.push(s.charCodeAt(i) & 0xff);
  }

  writeBytes(arr: ArrayLike<number>): void {
    for (let i = 0; i < arr.length; i++) this.buf.push(arr[i] & 0xff);
  }

  toUint8Array(): Uint8Array {
    return new Uint8Array(this.buf);
  }
}

interface ColorBox {
  colors: [number, number, number][];
}

function buildMedianCutPalette(
  frames: Uint8ClampedArray[],
  maxColors: number
): [number, number, number][] {
  // Subsample pixels deterministically across frames so quantization stays fast
  const samples: [number, number, number][] = [];
  const totalPixels = frames.reduce((s, f) => s + f.length / 4, 0);
  const stride = Math.max(1, Math.floor(totalPixels / 18000));
  let counter = 0;

  for (const frame of frames) {
    for (let i = 0; i < frame.length; i += 4) {
      if (frame[i + 3] < 128) continue;
      if (counter % stride === 0) {
        samples.push([frame[i], frame[i + 1], frame[i + 2]]);
      }
      counter++;
    }
  }

  if (samples.length === 0) {
    return [[18, 18, 20]];
  }

  const boxes: ColorBox[] = [{ colors: samples }];

  while (boxes.length < maxColors) {
    // Pick box with largest channel range
    let splitIdx = -1;
    let bestRange = 0;
    let bestChannel = 0;

    for (let i = 0; i < boxes.length; i++) {
      const cols = boxes[i].colors;
      if (cols.length < 2) continue;
      let minR = 255, maxR = 0, minG = 255, maxG = 0, minB = 255, maxB = 0;
      for (const [r, g, b] of cols) {
        if (r < minR) minR = r;
        if (r > maxR) maxR = r;
        if (g < minG) minG = g;
        if (g > maxG) maxG = g;
        if (b < minB) minB = b;
        if (b > maxB) maxB = b;
      }
      const rr = maxR - minR;
      const rg = maxG - minG;
      const rb = maxB - minB;
      const maxRange = Math.max(rr, rg, rb);
      if (maxRange > bestRange) {
        bestRange = maxRange;
        splitIdx = i;
        bestChannel = rr >= rg && rr >= rb ? 0 : rg >= rb ? 1 : 2;
      }
    }

    if (splitIdx < 0 || bestRange === 0) break;
    const chosen = boxes.splice(splitIdx, 1)[0];
    chosen.colors.sort((a, b) => a[bestChannel] - b[bestChannel]);
    const mid = Math.floor(chosen.colors.length / 2);
    boxes.push({ colors: chosen.colors.slice(0, mid) });
    boxes.push({ colors: chosen.colors.slice(mid) });
  }

  return boxes.map((box) => {
    let sr = 0, sg = 0, sb = 0;
    for (const [r, g, b] of box.colors) {
      sr += r;
      sg += g;
      sb += b;
    }
    const n = box.colors.length || 1;
    return [Math.round(sr / n), Math.round(sg / n), Math.round(sb / n)];
  });
}

function lzwEncode(indices: Uint8Array, minCodeSize: number): Uint8Array {
  const clearCode = 1 << minCodeSize;
  const eoiCode = clearCode + 1;
  let codeSize = minCodeSize + 1;
  let nextCode = eoiCode + 1;

  const out: number[] = [];
  let bitBuf = 0;
  let bitCount = 0;

  const writeBits = (code: number, size: number) => {
    bitBuf |= code << bitCount;
    bitCount += size;
    while (bitCount >= 8) {
      out.push(bitBuf & 0xff);
      bitBuf >>>= 8;
      bitCount -= 8;
    }
  };

  let table = new Map<number, number>();
  const resetTable = () => {
    table = new Map<number, number>();
    codeSize = minCodeSize + 1;
    nextCode = eoiCode + 1;
  };

  writeBits(clearCode, codeSize);

  let prefix = indices[0] ?? 0;
  for (let i = 1; i < indices.length; i++) {
    const k = indices[i];
    const key = (prefix << 8) | k;
    const hit = table.get(key);
    if (hit !== undefined) {
      prefix = hit;
    } else {
      writeBits(prefix, codeSize);
      if (nextCode < 4096) {
        table.set(key, nextCode);
        if (nextCode === (1 << codeSize) && codeSize < 12) {
          codeSize++;
        }
        nextCode++;
      } else {
        writeBits(clearCode, codeSize);
        resetTable();
      }
      prefix = k;
    }
  }

  writeBits(prefix, codeSize);
  writeBits(eoiCode, codeSize);
  if (bitCount > 0) out.push(bitBuf & 0xff);

  return new Uint8Array(out);
}

export function encodeAnimatedGif(
  frames: Uint8ClampedArray[],
  width: number,
  height: number,
  options: GifEncodeOptions
): Uint8Array {
  const safeW = Math.max(1, Math.floor(width));
  const safeH = Math.max(1, Math.floor(height));
  if (frames.length === 0) {
    throw new Error('Cannot encode GIF with zero frames.');
  }

  const transparent = Boolean(options.transparent);
  const maxOpaqueColors = transparent ? 255 : 256;
  const palette = buildMedianCutPalette(frames, maxOpaqueColors);
  const paletteSize = 256; // fixed 8-bit global color table
  const transparentIdx = 255;

  const writer = new ByteWriter();
  // Header
  writer.writeAscii('GIF89a');
  // Logical Screen Descriptor
  writer.writeU16(safeW);
  writer.writeU16(safeH);
  // Global color table flag (1), color res (7), sort (0), size (7 => 256 entries)
  writer.writeByte(0xf7);
  writer.writeByte(0); // bg color index
  writer.writeByte(0); // pixel aspect ratio

  // Global Color Table (256 * 3 bytes)
  for (let i = 0; i < paletteSize; i++) {
    const col = palette[i] ?? [0, 0, 0];
    writer.writeByte(col[0]);
    writer.writeByte(col[1]);
    writer.writeByte(col[2]);
  }

  // NETSCAPE2.0 looping application extension
  writer.writeByte(0x21);
  writer.writeByte(0xff);
  writer.writeByte(11);
  writer.writeAscii('NETSCAPE2.0');
  writer.writeByte(3);
  writer.writeByte(1);
  writer.writeU16(options.loop ?? 0);
  writer.writeByte(0);

  // Cache RGB -> nearest palette index
  const nearestCache = new Map<number, number>();
  const findNearest = (r: number, g: number, b: number): number => {
    const qr = r >> 3;
    const qg = g >> 3;
    const qb = b >> 3;
    const key = (qr << 10) | (qg << 5) | qb;
    const cached = nearestCache.get(key);
    if (cached !== undefined) return cached;

    let best = 0;
    let bestDist = Infinity;
    for (let i = 0; i < palette.length; i++) {
      const dr = r - palette[i][0];
      const dg = g - palette[i][1];
      const db = b - palette[i][2];
      const d = dr * dr + dg * dg + db * db;
      if (d < bestDist) {
        bestDist = d;
        best = i;
        if (d === 0) break;
      }
    }
    nearestCache.set(key, best);
    return best;
  };

  const delayCentisec = Math.max(2, Math.round(100 / Math.max(1, options.fps)));
  const minCodeSize = 8;

  for (const frame of frames) {
    // Graphic Control Extension
    writer.writeByte(0x21);
    writer.writeByte(0xf9);
    writer.writeByte(4);
    // Disposal 2 (restore to bg) if transparent, else 1
    const packed = transparent ? 0x09 : 0x04;
    writer.writeByte(packed);
    writer.writeU16(delayCentisec);
    writer.writeByte(transparent ? transparentIdx : 0);
    writer.writeByte(0);

    // Image Descriptor
    writer.writeByte(0x2c);
    writer.writeU16(0);
    writer.writeU16(0);
    writer.writeU16(safeW);
    writer.writeU16(safeH);
    writer.writeByte(0); // use global color table

    // Quantize frame pixels to palette indices
    const pixelCount = safeW * safeH;
    const indices = new Uint8Array(pixelCount);
    for (let i = 0; i < pixelCount; i++) {
      const o = i * 4;
      if (transparent && frame[o + 3] < 128) {
        indices[i] = transparentIdx;
      } else {
        indices[i] = findNearest(frame[o], frame[o + 1], frame[o + 2]);
      }
    }

    writer.writeByte(minCodeSize);
    const lzw = lzwEncode(indices, minCodeSize);
    // Write LZW sub-blocks (max 255 bytes each)
    for (let off = 0; off < lzw.length; off += 255) {
      const len = Math.min(255, lzw.length - off);
      writer.writeByte(len);
      writer.writeBytes(lzw.subarray(off, off + len));
    }
    writer.writeByte(0); // block terminator
  }

  // Trailer
  writer.writeByte(0x3b);
  return writer.toUint8Array();
}
