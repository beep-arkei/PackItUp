import { decodePngRgba } from './pngCodec';

export interface PngOptimizeOptions {
  /** Keep `_n.png` / `_s.png` LabPBR maps as truecolor (still strips metadata & recompresses). */
  skipPbrPalette?: boolean;
}

export interface PngOptimizeResult {
  buffer: ArrayBuffer;
  originalBytes: number;
  optimizedBytes: number;
  colorTypeUsed: number;
  skipped: boolean;
}

export interface PngOptimizeProgress {
  done: number;
  total: number;
  currentPath: string;
}

export interface PngOptimizationSummary {
  count: number;
  originalBytes: number;
  optimizedBytes: number;
  savedBytes: number;
  savedPercent: number;
}

const PNG_SIGNATURE = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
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

function paethPredictor(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

function isLabPbrMapPath(path: string): boolean {
  const lower = path.replace(/\\/g, '/').toLowerCase();
  return lower.endsWith('_n.png') || lower.endsWith('_s.png');
}

async function zlibDeflate(input: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([input.slice()]).stream().pipeThrough(new CompressionStream('deflate'));
  const buf = await new Response(stream).arrayBuffer();
  return new Uint8Array(buf);
}

/**
 * Applies adaptive per-scanline PNG filtering using the Minimum Sum of Absolute
 * Differences (MSAD) heuristic across all 5 PNG filter types (0–4).
 */
function filterScanlinesAdaptive(
  raw: Uint8Array,
  height: number,
  rowBytes: number,
  bpp: number,
  allowFilters: boolean
): Uint8Array {
  const out = new Uint8Array(height * (1 + rowBytes));
  if (!allowFilters) {
    for (let y = 0; y < height; y++) {
      const dst = y * (1 + rowBytes);
      out[dst] = 0;
      out.set(raw.subarray(y * rowBytes, (y + 1) * rowBytes), dst + 1);
    }
    return out;
  }

  const candidate = new Uint8Array(rowBytes);
  const bestRow = new Uint8Array(rowBytes);

  for (let y = 0; y < height; y++) {
    const srcStart = y * rowBytes;
    const prevStart = (y - 1) * rowBytes;
    let bestFilter = 0;
    let bestScore = Infinity;

    for (let f = 0; f < 5; f++) {
      let score = 0;
      for (let x = 0; x < rowBytes; x++) {
        const cur = raw[srcStart + x];
        const a = x >= bpp ? raw[srcStart + x - bpp] : 0;
        const b = y > 0 ? raw[prevStart + x] : 0;
        const c = y > 0 && x >= bpp ? raw[prevStart + x - bpp] : 0;

        let val = cur;
        if (f === 1) val = (cur - a) & 0xff;
        else if (f === 2) val = (cur - b) & 0xff;
        else if (f === 3) val = (cur - ((a + b) >> 1)) & 0xff;
        else if (f === 4) val = (cur - paethPredictor(a, b, c)) & 0xff;

        candidate[x] = val;
        score += val < 128 ? val : 256 - val;
      }

      if (score < bestScore) {
        bestScore = score;
        bestFilter = f;
        bestRow.set(candidate);
      }
    }

    const dst = y * (1 + rowBytes);
    out[dst] = bestFilter;
    out.set(bestRow, dst + 1);
  }

  return out;
}

function packSubByteRow(indices: Uint8Array, width: number, height: number, bitDepth: 1 | 2 | 4 | 8): {
  raw: Uint8Array;
  rowBytes: number;
} {
  if (bitDepth === 8) return { raw: indices, rowBytes: width };
  const rowBytes = Math.ceil((width * bitDepth) / 8);
  const raw = new Uint8Array(height * rowBytes);
  const pxPerByte = 8 / bitDepth;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = indices[y * width + x];
      const byteOff = y * rowBytes + Math.floor(x / pxPerByte);
      const shift = 8 - bitDepth - (x % pxPerByte) * bitDepth;
      raw[byteOff] |= idx << shift;
    }
  }
  return { raw, rowBytes };
}

function assemblePng(
  width: number,
  height: number,
  bitDepth: number,
  colorType: number,
  compressedIdat: Uint8Array,
  plte?: Uint8Array,
  trns?: Uint8Array
): ArrayBuffer {
  const ihdr = new Uint8Array(13);
  const view = new DataView(ihdr.buffer);
  view.setUint32(0, width, false);
  view.setUint32(4, height, false);
  ihdr[8] = bitDepth;
  ihdr[9] = colorType;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const chunks: Uint8Array[] = [makeChunk('IHDR', ihdr)];
  if (plte) chunks.push(makeChunk('PLTE', plte));
  if (trns && trns.length > 0) chunks.push(makeChunk('tRNS', trns));
  chunks.push(makeChunk('IDAT', compressedIdat));
  chunks.push(makeChunk('IEND', new Uint8Array(0)));

  const totalLen = PNG_SIGNATURE.length + chunks.reduce((s, c) => s + c.length, 0);
  const out = new Uint8Array(totalLen);
  let pos = 0;
  out.set(PNG_SIGNATURE, pos);
  pos += PNG_SIGNATURE.length;
  for (const c of chunks) {
    out.set(c, pos);
    pos += c.length;
  }
  return out.buffer;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(kb >= 100 ? 0 : 1)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}

/**
 * 100% lossless pure-JS PNG re-encoder:
 * - Strips ancillary metadata chunks (`tEXt`, `iTXt`, `zTXt`, `pHYs`, `tIME`, etc.)
 * - Picks the smallest lossless PNG color type (indexed `PLTE`+`tRNS` when <= 256 unique
 *   RGBA colors, grayscale/gray+alpha, RGB, or RGBA)
 * - Strictly preserves every pixel's exact straight-alpha `(R, G, B, A)` bytes
 * - Respects `skipPbrPalette` so LabPBR `_n.png`/`_s.png` stay truecolor
 * - Never returns a larger buffer than input
 */
export async function optimizePngBuffer(
  buffer: ArrayBuffer,
  path = '',
  options: PngOptimizeOptions = {}
): Promise<PngOptimizeResult> {
  const originalBytes = buffer.byteLength;
  const decoded = await decodePngRgba(buffer);
  if (!decoded) {
    return {
      buffer,
      originalBytes,
      optimizedBytes: originalBytes,
      colorTypeUsed: -1,
      skipped: true,
    };
  }

  const { width, height, data } = decoded;
  const pixelCount = width * height;
  const skipPalette = Boolean(options.skipPbrPalette && isLabPbrMapPath(path));

  let allOpaque = true;
  let allGray = true;
  const colorSet = new Map<number, number>();
  let tooManyColors = skipPalette;

  for (let i = 0; i < pixelCount; i++) {
    const o = i * 4;
    const r = data[o];
    const g = data[o + 1];
    const b = data[o + 2];
    const a = data[o + 3];
    if (a !== 255) allOpaque = false;
    if (r !== g || g !== b) allGray = false;
    if (!tooManyColors) {
      const key = ((r << 24) | (g << 16) | (b << 8) | a) >>> 0;
      if (!colorSet.has(key)) {
        colorSet.set(key, colorSet.size);
        if (colorSet.size > 256) {
          tooManyColors = true;
        }
      }
    }
  }

  let bestBuf = buffer;
  let bestColorType = 6;

  const tryCandidate = async (
    bitDepth: number,
    colorType: number,
    raw: Uint8Array,
    rowBytes: number,
    bpp: number,
    allowFilters: boolean,
    plte?: Uint8Array,
    trns?: Uint8Array
  ) => {
    const filtered = filterScanlinesAdaptive(raw, height, rowBytes, bpp, allowFilters);
    const idat = await zlibDeflate(filtered);
    const candidateBuf = assemblePng(width, height, bitDepth, colorType, idat, plte, trns);
    if (candidateBuf.byteLength < bestBuf.byteLength) {
      bestBuf = candidateBuf;
      bestColorType = colorType;
    }
  };

  // Candidate A: Grayscale (colorType 0) / Grayscale+Alpha (colorType 4)
  if (allGray) {
    if (allOpaque) {
      const raw = new Uint8Array(pixelCount);
      for (let i = 0; i < pixelCount; i++) raw[i] = data[i * 4];
      await tryCandidate(8, 0, raw, width, 1, true);
    } else {
      const raw = new Uint8Array(pixelCount * 2);
      for (let i = 0; i < pixelCount; i++) {
        raw[i * 2] = data[i * 4];
        raw[i * 2 + 1] = data[i * 4 + 3];
      }
      await tryCandidate(8, 4, raw, width * 2, 2, true);
    }
  }

  // Candidate B: Truecolor RGB (colorType 2) or RGBA (colorType 6)
  if (allOpaque) {
    const raw = new Uint8Array(pixelCount * 3);
    for (let i = 0; i < pixelCount; i++) {
      raw[i * 3] = data[i * 4];
      raw[i * 3 + 1] = data[i * 4 + 1];
      raw[i * 3 + 2] = data[i * 4 + 2];
    }
    await tryCandidate(8, 2, raw, width * 3, 3, true);
  } else {
    const raw = new Uint8Array(data.buffer.slice(0));
    await tryCandidate(8, 6, raw, width * 4, 4, true);
  }

  // Candidate C: Indexed Palette (colorType 3) when <= 256 exact unique RGBA colors
  if (!tooManyColors && colorSet.size > 0 && colorSet.size <= 256) {
    // Sort translucent entries first so tRNS chunk can omit trailing 255 bytes
    const entries = Array.from(colorSet.keys()).sort((ka, kb) => {
      const aa = ka & 0xff;
      const ab = kb & 0xff;
      if (aa !== ab) return aa - ab;
      return ka - kb;
    });
    const remap = new Map<number, number>();
    const plte = new Uint8Array(entries.length * 3);
    let lastNonOpaque = -1;
    const fullTrns = new Uint8Array(entries.length);

    entries.forEach((key, idx) => {
      remap.set(key, idx);
      plte[idx * 3] = (key >>> 24) & 0xff;
      plte[idx * 3 + 1] = (key >>> 16) & 0xff;
      plte[idx * 3 + 2] = (key >>> 8) & 0xff;
      const a = key & 0xff;
      fullTrns[idx] = a;
      if (a < 255) lastNonOpaque = idx;
    });

    const trns = lastNonOpaque >= 0 ? fullTrns.subarray(0, lastNonOpaque + 1) : undefined;
    const indices = new Uint8Array(pixelCount);
    for (let i = 0; i < pixelCount; i++) {
      const o = i * 4;
      const key = ((data[o] << 24) | (data[o + 1] << 16) | (data[o + 2] << 8) | data[o + 3]) >>> 0;
      indices[i] = remap.get(key) ?? 0;
    }

    const bitDepth: 1 | 2 | 4 | 8 =
      entries.length <= 2 ? 1 : entries.length <= 4 ? 2 : entries.length <= 16 ? 4 : 8;
    const { raw, rowBytes } = packSubByteRow(indices, width, height, bitDepth);
    await tryCandidate(bitDepth, 3, raw, rowBytes, 1, false, plte, trns);
  }

  return {
    buffer: bestBuf,
    originalBytes,
    optimizedBytes: bestBuf.byteLength,
    colorTypeUsed: bestColorType,
    skipped: bestBuf === buffer,
  };
}

/**
 * Batch-optimizes PNG buffers using a Web Worker when available, gracefully
 * falling back to chunked main-thread optimization if Workers cannot spawn.
 */
export async function optimizePngBatch(
  items: { path: string; buffer: ArrayBuffer }[],
  options: PngOptimizeOptions = {},
  onProgress?: (p: PngOptimizeProgress) => void
): Promise<{
  results: Map<string, ArrayBuffer>;
  summary: PngOptimizationSummary;
}> {
  const results = new Map<string, ArrayBuffer>();
  let originalBytes = 0;
  let optimizedBytes = 0;

  if (items.length === 0) {
    return {
      results,
      summary: { count: 0, originalBytes: 0, optimizedBytes: 0, savedBytes: 0, savedPercent: 0 },
    };
  }

  let worker: Worker | null = null;
  let workerFailed = typeof Worker === 'undefined';

  if (!workerFailed) {
    try {
      worker = new Worker(new URL('./pngOptimizer.worker.ts', import.meta.url), {
        type: 'module',
      });
    } catch {
      workerFailed = true;
    }
  }

  const runOnWorker = (item: { path: string; buffer: ArrayBuffer }, id: number) =>
    new Promise<PngOptimizeResult>((resolve, reject) => {
      if (!worker) return reject(new Error('No worker'));
      const onMsg = (ev: MessageEvent) => {
        if (ev.data?.id !== id) return;
        worker?.removeEventListener('message', onMsg);
        worker?.removeEventListener('error', onErr);
        resolve(ev.data.result as PngOptimizeResult);
      };
      const onErr = (err: ErrorEvent) => {
        worker?.removeEventListener('message', onMsg);
        worker?.removeEventListener('error', onErr);
        reject(err.error ?? new Error(err.message || 'Worker error'));
      };
      worker.addEventListener('message', onMsg);
      worker.addEventListener('error', onErr);
      const copy = item.buffer.slice(0);
      worker.postMessage(
        { id, path: item.path, buffer: copy, skipPbrPalette: Boolean(options.skipPbrPalette) },
        [copy]
      );
    });

  try {
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      let res: PngOptimizeResult;
      if (!workerFailed && worker) {
        try {
          res = await runOnWorker(item, i);
        } catch {
          workerFailed = true;
          worker.terminate();
          worker = null;
          res = await optimizePngBuffer(item.buffer, item.path, options);
        }
      } else {
        res = await optimizePngBuffer(item.buffer, item.path, options);
      }
      results.set(item.path, res.buffer);
      originalBytes += res.originalBytes;
      optimizedBytes += res.optimizedBytes;
      onProgress?.({ done: i + 1, total: items.length, currentPath: item.path });
    }
  } finally {
    worker?.terminate();
  }

  const savedBytes = Math.max(0, originalBytes - optimizedBytes);
  const savedPercent = originalBytes > 0 ? Math.round((savedBytes / originalBytes) * 100) : 0;
  return {
    results,
    summary: {
      count: items.length,
      originalBytes,
      optimizedBytes,
      savedBytes,
      savedPercent,
    },
  };
}
