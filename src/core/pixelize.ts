export type FramingMode = 'cover' | 'contain' | 'stretch';
export type DownsampleAlgo = 'area' | 'nearest' | 'center';
export type DitherMode = 'none' | 'bayer2' | 'bayer4' | 'floyd-steinberg';

export interface PixelizeOptions {
  targetWidth: number;
  targetHeight: number;
  framing: FramingMode;
  cropZoom: number; // 1..4 (used in cover mode)
  panX: number; // -1..1 (used in cover mode)
  panY: number; // -1..1 (used in cover mode)
  algorithm: DownsampleAlgo;
  quantizeEnabled: boolean;
  maxColors: number; // 4..256
  ditherMode: DitherMode;
  ditherStrength: number; // 0..100
  alphaCutoffEnabled: boolean;
  alphaThreshold: number; // 0..100
}

export const DEFAULT_PIXELIZE_OPTIONS: Omit<PixelizeOptions, 'targetWidth' | 'targetHeight'> = {
  framing: 'cover',
  cropZoom: 1,
  panX: 0,
  panY: 0,
  algorithm: 'area',
  quantizeEnabled: false,
  maxColors: 32,
  ditherMode: 'bayer4',
  ditherStrength: 35,
  alphaCutoffEnabled: true,
  alphaThreshold: 50,
};

/**
 * Computes texture-aware recommended target dimensions from the asset's native vanilla
 * dimensions (or current dimensions) and the project's pack resolution (e.g., 16x, 32x, 64x).
 * - Standard 16x16 block/item in a 32x pack -> 32x32
 * - 64x32 mob texture in a 32x pack -> 128x64
 * - 16x256 animated strip in a 32x pack -> 32x512
 */
export function computeRecommendedDimensions(
  vanillaDims: { width: number; height: number } | null,
  currentDims: { width: number; height: number },
  packResolution: number
): { width: number; height: number } {
  const base = vanillaDims ?? currentDims;
  const scale = Math.max(0.5, packResolution / 16);
  const w = Math.max(1, Math.min(2048, Math.round(base.width * scale)));
  const h = Math.max(1, Math.min(2048, Math.round(base.height * scale)));
  return { width: w, height: h };
}

/**
 * Computes the working Pixel Studio grid dimensions for a texture:
 * - Scales proportionally to `effectivePackRes` relative to `vanillaDims`.
 * - When `!isExplicitOverride`, keeps oversized atlases (native max dim >= 256) at
 *   native size and caps automatic upscaled dimensions at 1024px to avoid stalls.
 */
export function computeTextureCanvasDimensions(
  vanillaDims: { width: number; height: number } | null,
  currentDims: { width: number; height: number },
  effectivePackRes: number,
  isExplicitOverride: boolean
): { width: number; height: number } {
  const base = vanillaDims ?? currentDims;
  if (!isExplicitOverride && Math.max(base.width, base.height) >= 256) {
    return { width: base.width, height: base.height };
  }
  const recommended = computeRecommendedDimensions(vanillaDims, currentDims, effectivePackRes);
  if (!isExplicitOverride) {
    const maxDim = Math.max(recommended.width, recommended.height);
    if (maxDim > 1024) {
      const capScale = 1024 / maxDim;
      return {
        width: Math.max(1, Math.round(recommended.width * capScale)),
        height: Math.max(1, Math.round(recommended.height * capScale)),
      };
    }
  }
  return recommended;
}

const BAYER_2X2 = [
  [0, 2],
  [3, 1],
];

const BAYER_4X4 = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
];

interface ColorBox {
  pixels: [number, number, number][];
}

function channelRange(pixels: [number, number, number][], ch: 0 | 1 | 2): number {
  let min = 255;
  let max = 0;
  for (let i = 0; i < pixels.length; i++) {
    const v = pixels[i][ch];
    if (v < min) min = v;
    if (v > max) max = v;
  }
  return max - min;
}

/**
 * Pure Median-Cut color palette quantizer ignoring fully transparent pixels.
 */
export function buildMedianCutPalette(
  rgba: Uint8ClampedArray,
  maxColors: number
): [number, number, number][] {
  const target = Math.max(2, Math.min(256, Math.round(maxColors)));
  const all: [number, number, number][] = [];

  for (let i = 0; i < rgba.length; i += 4) {
    if (rgba[i + 3] < 16) continue;
    all.push([rgba[i], rgba[i + 1], rgba[i + 2]]);
  }

  if (all.length === 0) return [[0, 0, 0]];

  // Deduplicate if already within target
  const uniq = new Map<number, [number, number, number]>();
  for (const p of all) {
    const k = (p[0] << 16) | (p[1] << 8) | p[2];
    if (!uniq.has(k)) uniq.set(k, p);
    if (uniq.size > target) break;
  }
  if (uniq.size <= target) {
    return Array.from(uniq.values());
  }

  const boxes: ColorBox[] = [{ pixels: all }];
  while (boxes.length < target) {
    // Pick box with largest color range
    let splitIdx = -1;
    let bestRange = -1;
    let bestCh: 0 | 1 | 2 = 0;
    for (let i = 0; i < boxes.length; i++) {
      const px = boxes[i].pixels;
      if (px.length < 2) continue;
      const rR = channelRange(px, 0);
      const rG = channelRange(px, 1);
      const rB = channelRange(px, 2);
      const maxR = Math.max(rR, rG, rB);
      if (maxR > bestRange) {
        bestRange = maxR;
        splitIdx = i;
        bestCh = maxR === rR ? 0 : maxR === rG ? 1 : 2;
      }
    }
    if (splitIdx === -1 || bestRange === 0) break;

    const chosen = boxes.splice(splitIdx, 1)[0];
    chosen.pixels.sort((a, b) => a[bestCh] - b[bestCh]);
    const mid = chosen.pixels.length >> 1;
    boxes.push(
      { pixels: chosen.pixels.slice(0, mid) },
      { pixels: chosen.pixels.slice(mid) }
    );
  }

  return boxes.map((box) => {
    let r = 0;
    let g = 0;
    let b = 0;
    const len = box.pixels.length || 1;
    for (const p of box.pixels) {
      r += p[0];
      g += p[1];
      b += p[2];
    }
    return [Math.round(r / len), Math.round(g / len), Math.round(b / len)];
  });
}

function nearestColor(
  r: number,
  g: number,
  b: number,
  palette: [number, number, number][]
): [number, number, number] {
  let best = palette[0];
  let bestDist = Infinity;
  for (let i = 0; i < palette.length; i++) {
    const p = palette[i];
    const dr = r - p[0];
    const dg = g - p[1];
    const db = b - p[2];
    const dist = dr * dr + dg * dg + db * db;
    if (dist < bestDist) {
      bestDist = dist;
      best = p;
    }
  }
  return best;
}

/**
 * Computes source rectangle inside sourceWidth x sourceHeight for framing mode.
 */
export function computeSourceRect(
  sw: number,
  sh: number,
  tw: number,
  th: number,
  framing: FramingMode,
  cropZoom: number,
  panX: number,
  panY: number
): { sx: number; sy: number; sWidth: number; sHeight: number; dx: number; dy: number; dWidth: number; dHeight: number } {
  if (framing === 'stretch') {
    return { sx: 0, sy: 0, sWidth: sw, sHeight: sh, dx: 0, dy: 0, dWidth: tw, dHeight: th };
  }

  const srcAspect = sw / Math.max(1, sh);
  const dstAspect = tw / Math.max(1, th);

  if (framing === 'contain') {
    if (srcAspect > dstAspect) {
      const dH = tw / srcAspect;
      return { sx: 0, sy: 0, sWidth: sw, sHeight: sh, dx: 0, dy: (th - dH) / 2, dWidth: tw, dHeight: dH };
    }
    const dW = th * srcAspect;
    return { sx: 0, sy: 0, sWidth: sw, sHeight: sh, dx: (tw - dW) / 2, dy: 0, dWidth: dW, dHeight: th };
  }

  // Cover with pan & zoom
  let baseW = sw;
  let baseH = sh;
  if (srcAspect > dstAspect) {
    baseW = sh * dstAspect;
  } else {
    baseH = sw / dstAspect;
  }
  const zoom = Math.max(1, Math.min(4, cropZoom));
  const cropW = baseW / zoom;
  const cropH = baseH / zoom;
  const maxOffsetX = Math.max(0, (sw - cropW) / 2);
  const maxOffsetY = Math.max(0, (sh - cropH) / 2);
  const sx = (sw - cropW) / 2 + Math.max(-1, Math.min(1, panX)) * maxOffsetX;
  const sy = (sh - cropH) / 2 + Math.max(-1, Math.min(1, panY)) * maxOffsetY;
  return { sx, sy, sWidth: cropW, sHeight: cropH, dx: 0, dy: 0, dWidth: tw, dHeight: th };
}

/**
 * Pure pixelization pipeline returning a crisp ImageData-compatible object.
 * Works cleanly in both browser and Node/Vitest (does not require DOM canvas).
 */
export function pixelizeImageData(
  source: { width: number; height: number; data: Uint8ClampedArray },
  opts: PixelizeOptions
): { width: number; height: number; data: Uint8ClampedArray } {
  const tw = Math.max(1, Math.min(2048, Math.round(opts.targetWidth)));
  const th = Math.max(1, Math.min(2048, Math.round(opts.targetHeight)));
  const sw = source.width;
  const sh = source.height;
  const src = source.data;
  const out = new Uint8ClampedArray(tw * th * 4);

  const rect = computeSourceRect(
    sw,
    sh,
    tw,
    th,
    opts.framing,
    opts.cropZoom,
    opts.panX,
    opts.panY
  );

  // Stage 1: Downsampling / resampling
  for (let y = 0; y < th; y++) {
    for (let x = 0; x < tw; x++) {
      const dstIdx = (y * tw + x) * 4;

      if (
        x + 0.5 < rect.dx ||
        x + 0.5 > rect.dx + rect.dWidth ||
        y + 0.5 < rect.dy ||
        y + 0.5 > rect.dy + rect.dHeight
      ) {
        continue; // transparent padding in contain mode
      }

      const u0 = (x - rect.dx) / rect.dWidth;
      const v0 = (y - rect.dy) / rect.dHeight;
      const u1 = (x + 1 - rect.dx) / rect.dWidth;
      const v1 = (y + 1 - rect.dy) / rect.dHeight;

      if (opts.algorithm === 'nearest' || opts.algorithm === 'center') {
        const uMid = opts.algorithm === 'center' ? (u0 + u1) * 0.5 : u0;
        const vMid = opts.algorithm === 'center' ? (v0 + v1) * 0.5 : v0;
        const sx = Math.max(0, Math.min(sw - 1, Math.floor(rect.sx + uMid * rect.sWidth)));
        const sy = Math.max(0, Math.min(sh - 1, Math.floor(rect.sy + vMid * rect.sHeight)));
        const sIdx = (sy * sw + sx) * 4;
        out[dstIdx] = src[sIdx];
        out[dstIdx + 1] = src[sIdx + 1];
        out[dstIdx + 2] = src[sIdx + 2];
        out[dstIdx + 3] = src[sIdx + 3];
      } else {
        // Alpha-weighted Area / Box Average
        const sx0 = Math.max(0, Math.floor(rect.sx + u0 * rect.sWidth));
        const sy0 = Math.max(0, Math.floor(rect.sy + v0 * rect.sHeight));
        const sx1 = Math.max(sx0 + 1, Math.min(sw, Math.ceil(rect.sx + u1 * rect.sWidth)));
        const sy1 = Math.max(sy0 + 1, Math.min(sh, Math.ceil(rect.sy + v1 * rect.sHeight)));

        let rSum = 0;
        let gSum = 0;
        let bSum = 0;
        let aSum = 0;
        let count = 0;
        for (let sy = sy0; sy < sy1; sy++) {
          for (let sx = sx0; sx < sx1; sx++) {
            const sIdx = (sy * sw + sx) * 4;
            const a = src[sIdx + 3];
            aSum += a;
            rSum += src[sIdx] * a;
            gSum += src[sIdx + 1] * a;
            bSum += src[sIdx + 2] * a;
            count++;
          }
        }
        const avgA = count > 0 ? aSum / count : 0;
        if (aSum > 0) {
          out[dstIdx] = Math.round(rSum / aSum);
          out[dstIdx + 1] = Math.round(gSum / aSum);
          out[dstIdx + 2] = Math.round(bSum / aSum);
        }
        out[dstIdx + 3] = Math.round(avgA);
      }
    }
  }

  // Stage 2: Crisp Alpha Cutoff (Minecraft cutout halo fix)
  if (opts.alphaCutoffEnabled) {
    const cutoff = (Math.max(0, Math.min(100, opts.alphaThreshold)) / 100) * 255;
    for (let i = 0; i < out.length; i += 4) {
      out[i + 3] = out[i + 3] >= cutoff ? 255 : 0;
      if (out[i + 3] === 0) {
        out[i] = 0;
        out[i + 1] = 0;
        out[i + 2] = 0;
      }
    }
  }

  // Stage 3: Optional Median-Cut Palette Quantization + Dithering
  if (opts.quantizeEnabled) {
    const palette = buildMedianCutPalette(out, opts.maxColors);
    const strength = Math.max(0, Math.min(1, opts.ditherStrength / 100));

    if (opts.ditherMode === 'floyd-steinberg' && strength > 0) {
      const work = new Float32Array(out.length);
      for (let i = 0; i < out.length; i++) work[i] = out[i];

      const addErr = (x: number, y: number, er: number, eg: number, eb: number, weight: number) => {
        if (x < 0 || y < 0 || x >= tw || y >= th) return;
        const idx = (y * tw + x) * 4;
        if (out[idx + 3] < 16) return;
        work[idx] = Math.max(0, Math.min(255, work[idx] + er * weight));
        work[idx + 1] = Math.max(0, Math.min(255, work[idx + 1] + eg * weight));
        work[idx + 2] = Math.max(0, Math.min(255, work[idx + 2] + eb * weight));
      };

      for (let y = 0; y < th; y++) {
        for (let x = 0; x < tw; x++) {
          const i = (y * tw + x) * 4;
          if (out[i + 3] < 16) continue;
          const r = work[i];
          const g = work[i + 1];
          const b = work[i + 2];
          const [nr, ng, nb] = nearestColor(r, g, b, palette);
          out[i] = nr;
          out[i + 1] = ng;
          out[i + 2] = nb;

          const er = (r - nr) * strength;
          const eg = (g - ng) * strength;
          const eb = (b - nb) * strength;
          addErr(x + 1, y, er, eg, eb, 7 / 16);
          addErr(x - 1, y + 1, er, eg, eb, 3 / 16);
          addErr(x, y + 1, er, eg, eb, 5 / 16);
          addErr(x + 1, y + 1, er, eg, eb, 1 / 16);
        }
      }
    } else {
      const spread = strength * 48;
      for (let y = 0; y < th; y++) {
        for (let x = 0; x < tw; x++) {
          const i = (y * tw + x) * 4;
          if (out[i + 3] < 16) continue;
          let bias = 0;
          if (opts.ditherMode === 'bayer2' && strength > 0) {
            bias = (BAYER_2X2[y % 2][x % 2] / 4 - 0.5) * spread;
          } else if (opts.ditherMode === 'bayer4' && strength > 0) {
            bias = (BAYER_4X4[y % 4][x % 4] / 16 - 0.5) * spread;
          }
          const [nr, ng, nb] = nearestColor(
            Math.max(0, Math.min(255, out[i] + bias)),
            Math.max(0, Math.min(255, out[i + 1] + bias)),
            Math.max(0, Math.min(255, out[i + 2] + bias)),
            palette
          );
          out[i] = nr;
          out[i + 1] = ng;
          out[i + 2] = nb;
        }
      }
    }
  }

  return { width: tw, height: th, data: out };
}
