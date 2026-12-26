import { perceptualColorDistance } from './backgroundRemover';

export type LayerBlendMode = 'normal' | 'multiply' | 'overlay' | 'screen' | 'add';

export const LAYER_BLEND_MODES: { id: LayerBlendMode; label: string }[] = [
  { id: 'normal', label: 'Normal' },
  { id: 'multiply', label: 'Multiply' },
  { id: 'overlay', label: 'Overlay' },
  { id: 'screen', label: 'Screen' },
  { id: 'add', label: 'Add' },
];

export function blendChannel(base: number, top: number, mode: LayerBlendMode): number {
  const b = base / 255;
  const t = top / 255;
  let res = t;
  if (mode === 'multiply') res = b * t;
  else if (mode === 'screen') res = 1 - (1 - b) * (1 - t);
  else if (mode === 'overlay') res = b < 0.5 ? 2 * b * t : 1 - 2 * (1 - b) * (1 - t);
  else if (mode === 'add') res = Math.min(1, b + t);
  return Math.max(0, Math.min(255, Math.round(res * 255)));
}

export function createRectSelection(
  width: number,
  height: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number
): Uint8Array {
  const mask = new Uint8Array(width * height);
  const minX = Math.max(0, Math.min(x0, x1));
  const maxX = Math.min(width - 1, Math.max(x0, x1));
  const minY = Math.max(0, Math.min(y0, y1));
  const maxY = Math.min(height - 1, Math.max(y0, y1));
  for (let y = minY; y <= maxY; y++) {
    const row = y * width;
    for (let x = minX; x <= maxX; x++) {
      mask[row + x] = 1;
    }
  }
  return mask;
}

export function createFullSelection(width: number, height: number): Uint8Array {
  const mask = new Uint8Array(width * height);
  mask.fill(1);
  return mask;
}

export function invertSelectionMask(mask: Uint8Array): Uint8Array {
  const out = new Uint8Array(mask.length);
  for (let i = 0; i < mask.length; i++) {
    out[i] = mask[i] ? 0 : 1;
  }
  return out;
}

export function getSelectionBounds(
  mask: Uint8Array | null,
  width: number,
  height: number
): { minX: number; minY: number; maxX: number; maxY: number } | null {
  if (!mask) return null;
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < height; y++) {
    const row = y * width;
    for (let x = 0; x < width; x++) {
      if (mask[row + x]) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < minX || maxY < minY) return null;
  return { minX, minY, maxX, maxY };
}

export function createMagicWandSelection(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  sx: number,
  sy: number,
  tolerance = 16,
  contiguous = true
): Uint8Array {
  const mask = new Uint8Array(width * height);
  if (sx < 0 || sy < 0 || sx >= width || sy >= height) return mask;
  const startIdx = (sy * width + sx) * 4;
  const sr = rgba[startIdx];
  const sg = rgba[startIdx + 1];
  const sb = rgba[startIdx + 2];
  const sa = rgba[startIdx + 3];

  const matches = (idx: number) => {
    const aDiff = Math.abs(rgba[idx + 3] - sa);
    if (aDiff > Math.max(4, tolerance * 2)) return false;
    if (sa === 0 && rgba[idx + 3] === 0) return true;
    return perceptualColorDistance(rgba[idx], rgba[idx + 1], rgba[idx + 2], sr, sg, sb) <= tolerance;
  };

  if (!contiguous) {
    for (let p = 0; p < width * height; p++) {
      if (matches(p * 4)) mask[p] = 1;
    }
    return mask;
  }

  const stack: [number, number][] = [[sx, sy]];
  while (stack.length > 0) {
    const [x, y] = stack.pop()!;
    if (x < 0 || y < 0 || x >= width || y >= height) continue;
    const p = y * width + x;
    if (mask[p]) continue;
    if (!matches(p * 4)) continue;
    mask[p] = 1;
    stack.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
  }
  return mask;
}

/**
 * Removes L-shaped corner doubles created during freehand 1px pixel-art strokes.
 */
export function cleanPixelPerfectStroke(points: [number, number][]): [number, number][] {
  if (points.length <= 2) return points;
  const out: [number, number][] = [points[0]];
  let i = 1;
  while (i < points.length - 1) {
    const [px, py] = out[out.length - 1];
    const [cx, cy] = points[i];
    const [nx, ny] = points[i + 1];
    const isCorner =
      (px === cx || py === cy) &&
      (nx === cx || ny === cy) &&
      px !== nx &&
      py !== ny &&
      Math.abs(px - nx) === 1 &&
      Math.abs(py - ny) === 1;
    if (isCorner) {
      i++;
      continue;
    }
    out.push(points[i]);
    i++;
  }
  out.push(points[points.length - 1]);
  return out;
}

/**
 * Midpoint / bounding-box ellipse rasterizer returning unique integer pixel coordinates.
 */
export function getEllipsePixels(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  filled: boolean
): [number, number][] {
  const minX = Math.min(x0, x1);
  const maxX = Math.max(x0, x1);
  const minY = Math.min(y0, y1);
  const maxY = Math.max(y0, y1);
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  const rx = Math.max(0.5, (maxX - minX) / 2);
  const ry = Math.max(0.5, (maxY - minY) / 2);

  const pts: [number, number][] = [];
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const nx = (x - cx) / (rx + 0.35);
      const ny = (y - cy) / (ry + 0.35);
      const d = nx * nx + ny * ny;
      if (filled) {
        if (d <= 1.0) pts.push([x, y]);
      } else {
        // 4-neighbor edge check for crisp 1px pixel-art ellipse ring
        if (d > 1.0) continue;
        const innerCheck = (ox: number, oy: number) => {
          const ix = (ox - cx) / (rx + 0.35);
          const iy = (oy - cy) / (ry + 0.35);
          return ix * ix + iy * iy > 1.0;
        };
        if (
          innerCheck(x - 1, y) ||
          innerCheck(x + 1, y) ||
          innerCheck(x, y - 1) ||
          innerCheck(x, y + 1)
        ) {
          pts.push([x, y]);
        }
      }
    }
  }
  return pts;
}

/**
 * Adjusts RGB luminance slightly lighter (Dodge) or darker (Burn).
 */
export function applyDodgeBurnColor(
  r: number,
  g: number,
  b: number,
  darken: boolean,
  strength = 18
): [number, number, number] {
  const delta = darken ? -strength : strength;
  return [
    Math.max(0, Math.min(255, Math.round(r + delta))),
    Math.max(0, Math.min(255, Math.round(g + delta))),
    Math.max(0, Math.min(255, Math.round(b + delta))),
  ];
}

/**
 * Replaces every pixel matching the clicked pixel color (within tolerance)
 * inside the active selection (or entire layer).
 */
export function replaceColorInBuffer(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  sx: number,
  sy: number,
  replacement: [number, number, number, number],
  tolerance = 10,
  selection?: Uint8Array | null,
  alphaLock = false
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(rgba);
  if (sx < 0 || sy < 0 || sx >= width || sy >= height) return out;
  const sIdx = (sy * width + sx) * 4;
  const sr = rgba[sIdx];
  const sg = rgba[sIdx + 1];
  const sb = rgba[sIdx + 2];
  const sa = rgba[sIdx + 3];

  for (let p = 0; p < width * height; p++) {
    if (selection && !selection[p]) continue;
    const i = p * 4;
    if (alphaLock && out[i + 3] === 0) continue;
    const aDiff = Math.abs(out[i + 3] - sa);
    if (aDiff > Math.max(4, tolerance * 2)) continue;
    if (sa === 0 && out[i + 3] === 0) {
      if (alphaLock) continue;
    } else if (perceptualColorDistance(out[i], out[i + 1], out[i + 2], sr, sg, sb) > tolerance) {
      continue;
    }
    out[i] = replacement[0];
    out[i + 1] = replacement[1];
    out[i + 2] = replacement[2];
    out[i + 3] = alphaLock ? out[i + 3] : replacement[3];
  }
  return out;
}

export function flipRgbaHorizontal(rgba: Uint8ClampedArray, width: number, height: number): Uint8ClampedArray {
  const out = new Uint8ClampedArray(rgba.length);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const s = (y * width + x) * 4;
      const d = (y * width + (width - 1 - x)) * 4;
      out[d] = rgba[s];
      out[d + 1] = rgba[s + 1];
      out[d + 2] = rgba[s + 2];
      out[d + 3] = rgba[s + 3];
    }
  }
  return out;
}

export function flipRgbaVertical(rgba: Uint8ClampedArray, width: number, height: number): Uint8ClampedArray {
  const out = new Uint8ClampedArray(rgba.length);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const s = (y * width + x) * 4;
      const d = ((height - 1 - y) * width + x) * 4;
      out[d] = rgba[s];
      out[d + 1] = rgba[s + 1];
      out[d + 2] = rgba[s + 2];
      out[d + 3] = rgba[s + 3];
    }
  }
  return out;
}

export function rotateRgba90CCW(
  rgba: Uint8ClampedArray,
  width: number,
  height: number
): { width: number; height: number; data: Uint8ClampedArray } {
  const out = new Uint8ClampedArray(rgba.length);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const s = (y * width + x) * 4;
      const nx = y;
      const ny = width - 1 - x;
      const d = (ny * height + nx) * 4;
      out[d] = rgba[s];
      out[d + 1] = rgba[s + 1];
      out[d + 2] = rgba[s + 2];
      out[d + 3] = rgba[s + 3];
    }
  }
  return { width: height, height: width, data: out };
}

/**
 * Toroidal wrap-around pixel shift for seamless Minecraft block tiling.
 */
export function wrapOffsetRgba(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  dx: number,
  dy: number
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(rgba.length);
  const shiftX = ((Math.round(dx) % width) + width) % width;
  const shiftY = ((Math.round(dy) % height) + height) % height;
  for (let y = 0; y < height; y++) {
    const ny = (y + shiftY) % height;
    for (let x = 0; x < width; x++) {
      const nx = (x + shiftX) % width;
      const s = (y * width + x) * 4;
      const d = (ny * width + nx) * 4;
      out[d] = rgba[s];
      out[d + 1] = rgba[s + 1];
      out[d + 2] = rgba[s + 2];
      out[d + 3] = rgba[s + 3];
    }
  }
  return out;
}

/**
 * Generates a crisp 1px outer or inner outline around non-transparent pixels.
 */
export function generateAutoOutline(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  outlineRgba: [number, number, number, number],
  mode: 'outer' | 'inner',
  selection?: Uint8Array | null
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(rgba);
  const isOpaque = (x: number, y: number) => {
    if (x < 0 || y < 0 || x >= width || y >= height) return false;
    return rgba[(y * width + x) * 4 + 3] > 0;
  };

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const p = y * width + x;
      if (selection && !selection[p]) continue;
      const i = p * 4;
      const curOpaque = rgba[i + 3] > 0;

      if (mode === 'outer') {
        if (curOpaque) continue;
        if (
          isOpaque(x - 1, y) ||
          isOpaque(x + 1, y) ||
          isOpaque(x, y - 1) ||
          isOpaque(x, y + 1)
        ) {
          out[i] = outlineRgba[0];
          out[i + 1] = outlineRgba[1];
          out[i + 2] = outlineRgba[2];
          out[i + 3] = outlineRgba[3];
        }
      } else {
        if (!curOpaque) continue;
        if (
          !isOpaque(x - 1, y) ||
          !isOpaque(x + 1, y) ||
          !isOpaque(x, y - 1) ||
          !isOpaque(x, y + 1)
        ) {
          out[i] = outlineRgba[0];
          out[i + 1] = outlineRgba[1];
          out[i + 2] = outlineRgba[2];
          out[i + 3] = outlineRgba[3];
        }
      }
    }
  }
  return out;
}

/**
 * Re-centers non-transparent content inside the canvas bounds without cropping pixels.
 */
export function centerCropFitRgba(
  rgba: Uint8ClampedArray,
  width: number,
  height: number
): Uint8ClampedArray {
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (rgba[(y * width + x) * 4 + 3] > 0) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < minX || maxY < minY) return new Uint8ClampedArray(rgba);
  const bw = maxX - minX + 1;
  const bh = maxY - minY + 1;
  const targetX = Math.floor((width - bw) / 2);
  const targetY = Math.floor((height - bh) / 2);
  const out = new Uint8ClampedArray(rgba.length);
  for (let y = 0; y < bh; y++) {
    for (let x = 0; x < bw; x++) {
      const s = ((minY + y) * width + (minX + x)) * 4;
      const d = ((targetY + y) * width + (targetX + x)) * 4;
      out[d] = rgba[s];
      out[d + 1] = rgba[s + 1];
      out[d + 2] = rgba[s + 2];
      out[d + 3] = rgba[s + 3];
    }
  }
  return out;
}
