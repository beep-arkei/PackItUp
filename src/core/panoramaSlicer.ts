export interface RgbaImage {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

export type PanoramaSliceMode = 'equirectangular' | 'wide-photo';

export interface PanoramaSliceOptions {
  mode: PanoramaSliceMode;
  faceSize: number;
  yawDeg: number;
  mirrorEdges: boolean;
  blurRadius: number;
  vignetteStrength: number; // 0..100
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function mod1(x: number): number {
  const m = x % 1;
  return m < 0 ? m + 1 : m;
}

function sampleBilinear(
  src: RgbaImage,
  u: number,
  v: number,
  wrapX: boolean,
  out: Uint8ClampedArray,
  dstIdx: number
): void {
  const sw = src.width;
  const sh = src.height;
  const data = src.data;

  const fx = (wrapX ? mod1(u) : clamp(u, 0, 1)) * (sw - 1);
  const fy = clamp(v, 0, 1) * (sh - 1);

  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  const x1 = wrapX ? (x0 + 1) % sw : Math.min(sw - 1, x0 + 1);
  const y1 = Math.min(sh - 1, y0 + 1);

  const tx = fx - x0;
  const ty = fy - y0;
  const itx = 1 - tx;
  const ity = 1 - ty;

  const i00 = (y0 * sw + x0) * 4;
  const i10 = (y0 * sw + x1) * 4;
  const i01 = (y1 * sw + x0) * 4;
  const i11 = (y1 * sw + x1) * 4;

  const w00 = itx * ity;
  const w10 = tx * ity;
  const w01 = itx * ty;
  const w11 = tx * ty;

  out[dstIdx] = Math.round(data[i00] * w00 + data[i10] * w10 + data[i01] * w01 + data[i11] * w11);
  out[dstIdx + 1] = Math.round(data[i00 + 1] * w00 + data[i10 + 1] * w10 + data[i01 + 1] * w01 + data[i11 + 1] * w11);
  out[dstIdx + 2] = Math.round(data[i00 + 2] * w00 + data[i10 + 2] * w10 + data[i01 + 2] * w01 + data[i11 + 2] * w11);
  out[dstIdx + 3] = Math.round(data[i00 + 3] * w00 + data[i10 + 3] * w10 + data[i01 + 3] * w01 + data[i11 + 3] * w11);
}

/**
 * Returns the world direction vector matching Minecraft's panorama cube faces
 * and Three.js inward-facing plane orientations in `TitleScreenPreview`.
 * `u` ranges `[-1, 1]` (left → right), `v` ranges `[1, -1]` (top → bottom).
 */
export function cubeFaceDirection(face: number, u: number, v: number): [number, number, number] {
  switch (face) {
    case 0: return [u, v, -1];   // Front (-Z)
    case 1: return [1, v, u];    // Right (+X)
    case 2: return [-u, v, 1];   // Back (+Z)
    case 3: return [-1, v, -u];  // Left (-X)
    case 4: return [u, 1, v];    // Top (+Y)
    case 5: return [u, -1, -v];  // Bottom (-Y)
    default: return [u, v, -1];
  }
}

/**
 * Projects a 360° equirectangular panorama image (typically 2:1) onto all 6
 * Minecraft cubemap faces (`panorama_0.png` through `panorama_5.png`).
 */
export function sliceEquirectangularToCubemap(
  src: RgbaImage,
  opts: PanoramaSliceOptions
): RgbaImage[] {
  const size = Math.max(1, Math.round(opts.faceSize));
  const yawRad = (opts.yawDeg * Math.PI) / 180;
  const cosY = Math.cos(yawRad);
  const sinY = Math.sin(yawRad);
  const invTwoPi = 1 / (Math.PI * 2);
  const invPi = 1 / Math.PI;

  const faces: RgbaImage[] = [];
  for (let f = 0; f < 6; f++) {
    const out = new Uint8ClampedArray(size * size * 4);
    for (let y = 0; y < size; y++) {
      const v = 1 - ((y + 0.5) / size) * 2;
      for (let x = 0; x < size; x++) {
        const u = ((x + 0.5) / size) * 2 - 1;
        const [dx, dy, dz] = cubeFaceDirection(f, u, v);
        const rx = dx * cosY - dz * sinY;
        const rz = dx * sinY + dz * cosY;
        const len = Math.hypot(rx, dy, rz) || 1;

        const lon = Math.atan2(rx, -rz);
        const lat = Math.asin(clamp(dy / len, -1, 1));
        const eqU = mod1(lon * invTwoPi + 0.5);
        const eqV = clamp(0.5 - lat * invPi, 0, 1);

        sampleBilinear(src, eqU, eqV, true, out, (y * size + x) * 4);
      }
    }
    faces.push({ width: size, height: size, data: out });
  }
  return faces;
}

function averageBandColor(src: RgbaImage, startRow: number, endRow: number): [number, number, number] {
  const sw = src.width;
  const y0 = clamp(Math.floor(startRow), 0, src.height - 1);
  const y1 = clamp(Math.ceil(endRow), y0 + 1, src.height);
  let r = 0;
  let g = 0;
  let b = 0;
  let count = 0;
  for (let y = y0; y < y1; y++) {
    for (let x = 0; x < sw; x++) {
      const i = (y * sw + x) * 4;
      r += src.data[i];
      g += src.data[i + 1];
      b += src.data[i + 2];
      count++;
    }
  }
  if (count === 0) return [0, 0, 0];
  return [Math.round(r / count), Math.round(g / count), Math.round(b / count)];
}

/**
 * Projects a standard wide photo/artwork around the 4 horizontal faces (`0`–`3`)
 * with optional edge mirroring to eliminate seams, and generates smooth sky/ground
 * color-matched gradients for top (`4`) and bottom (`5`).
 */
export function sliceWidePhotoToCubemap(
  src: RgbaImage,
  opts: PanoramaSliceOptions
): RgbaImage[] {
  const size = Math.max(1, Math.round(opts.faceSize));
  const yawRad = (opts.yawDeg * Math.PI) / 180;
  const cosY = Math.cos(yawRad);
  const sinY = Math.sin(yawRad);

  const bandRows = Math.max(1, Math.round(src.height * 0.08));
  const skyColor = averageBandColor(src, 0, bandRows);
  const groundColor = averageBandColor(src, src.height - bandRows, src.height);
  const zenithColor: [number, number, number] = [
    Math.round(skyColor[0] * 0.72),
    Math.round(skyColor[1] * 0.78),
    Math.round(Math.min(255, skyColor[2] * 0.92 + 12)),
  ];
  const nadirColor: [number, number, number] = [
    Math.round(groundColor[0] * 0.58),
    Math.round(groundColor[1] * 0.58),
    Math.round(groundColor[2] * 0.62),
  ];

  const halfFov = Math.PI * 0.28; // slightly wider vertical coverage for pleasant framing
  const tmpSample = new Uint8ClampedArray(4);

  const faces: RgbaImage[] = [];
  for (let f = 0; f < 6; f++) {
    const out = new Uint8ClampedArray(size * size * 4);
    for (let y = 0; y < size; y++) {
      const v = 1 - ((y + 0.5) / size) * 2;
      for (let x = 0; x < size; x++) {
        const u = ((x + 0.5) / size) * 2 - 1;
        const [dx, dy, dz] = cubeFaceDirection(f, u, v);
        const rx = dx * cosY - dz * sinY;
        const rz = dx * sinY + dz * cosY;
        const horiz = Math.hypot(rx, rz) || 1e-6;
        const lat = Math.atan2(dy, horiz);
        const idx = (y * size + x) * 4;

        if (f === 4) {
          // Top sky cap: blend from horizon sky color to zenith tint based on elevation
          const t = clamp(Math.sin(Math.max(0, lat)), 0, 1);
          out[idx] = Math.round(skyColor[0] + (zenithColor[0] - skyColor[0]) * t);
          out[idx + 1] = Math.round(skyColor[1] + (zenithColor[1] - skyColor[1]) * t);
          out[idx + 2] = Math.round(skyColor[2] + (zenithColor[2] - skyColor[2]) * t);
          out[idx + 3] = 255;
          continue;
        }
        if (f === 5) {
          // Bottom ground cap: blend from horizon ground color to nadir tint
          const t = clamp(Math.sin(Math.max(0, -lat)), 0, 1);
          out[idx] = Math.round(groundColor[0] + (nadirColor[0] - groundColor[0]) * t);
          out[idx + 1] = Math.round(groundColor[1] + (nadirColor[1] - groundColor[1]) * t);
          out[idx + 2] = Math.round(groundColor[2] + (nadirColor[2] - groundColor[2]) * t);
          out[idx + 3] = 255;
          continue;
        }

        const lon = Math.atan2(rx, -rz);
        let rawU = mod1(lon / (Math.PI * 2) + 0.5);
        if (opts.mirrorEdges) {
          // Triangle-wave ping-pong mapping removes hard wrap seam
          const doubled = mod1(rawU) * 2;
          rawU = doubled <= 1 ? doubled : 2 - doubled;
        }
        const photoV = 0.5 - lat / (halfFov * 2);

        if (photoV >= 0 && photoV <= 1) {
          sampleBilinear(src, rawU, photoV, !opts.mirrorEdges, out, idx);
          out[idx + 3] = 255;
        } else if (photoV < 0) {
          // Smooth blend upward into sky gradient
          const blend = clamp(-photoV / 0.25, 0, 1);
          sampleBilinear(src, rawU, 0, !opts.mirrorEdges, tmpSample, 0);
          out[idx] = Math.round(tmpSample[0] + (skyColor[0] - tmpSample[0]) * blend);
          out[idx + 1] = Math.round(tmpSample[1] + (skyColor[1] - tmpSample[1]) * blend);
          out[idx + 2] = Math.round(tmpSample[2] + (skyColor[2] - tmpSample[2]) * blend);
          out[idx + 3] = 255;
        } else {
          // Smooth blend downward into ground gradient
          const blend = clamp((photoV - 1) / 0.25, 0, 1);
          sampleBilinear(src, rawU, 1, !opts.mirrorEdges, tmpSample, 0);
          out[idx] = Math.round(tmpSample[0] + (groundColor[0] - tmpSample[0]) * blend);
          out[idx + 1] = Math.round(tmpSample[1] + (groundColor[1] - tmpSample[1]) * blend);
          out[idx + 2] = Math.round(tmpSample[2] + (groundColor[2] - tmpSample[2]) * blend);
          out[idx + 3] = 255;
        }
      }
    }
    faces.push({ width: size, height: size, data: out });
  }
  return faces;
}

/**
 * Applies a fast separable box blur and/or radial corner vignette to an RGBA image.
 */
export function applyBlurAndVignette(
  img: RgbaImage,
  blurRadius: number,
  vignetteStrength: number
): RgbaImage {
  const w = img.width;
  const h = img.height;
  const r = Math.max(0, Math.min(8, Math.round(blurRadius)));
  const vig = clamp(vignetteStrength / 100, 0, 1);

  if (r === 0 && vig === 0) {
    return { width: w, height: h, data: new Uint8ClampedArray(img.data) };
  }

  let cur = new Uint8ClampedArray(img.data);

  if (r > 0) {
    const tmp = new Uint8ClampedArray(w * h * 4);
    const out = new Uint8ClampedArray(w * h * 4);
    const win = r * 2 + 1;

    // Horizontal pass
    for (let y = 0; y < h; y++) {
      const row = y * w;
      let sr = 0, sg = 0, sb = 0, sa = 0;
      for (let k = -r; k <= r; k++) {
        const idx = (row + clamp(k, 0, w - 1)) * 4;
        sr += cur[idx];
        sg += cur[idx + 1];
        sb += cur[idx + 2];
        sa += cur[idx + 3];
      }
      for (let x = 0; x < w; x++) {
        const dIdx = (row + x) * 4;
        tmp[dIdx] = Math.round(sr / win);
        tmp[dIdx + 1] = Math.round(sg / win);
        tmp[dIdx + 2] = Math.round(sb / win);
        tmp[dIdx + 3] = Math.round(sa / win);

        const removeIdx = (row + clamp(x - r, 0, w - 1)) * 4;
        const addIdx = (row + clamp(x + r + 1, 0, w - 1)) * 4;
        sr += cur[addIdx] - cur[removeIdx];
        sg += cur[addIdx + 1] - cur[removeIdx + 1];
        sb += cur[addIdx + 2] - cur[removeIdx + 2];
        sa += cur[addIdx + 3] - cur[removeIdx + 3];
      }
    }

    // Vertical pass
    for (let x = 0; x < w; x++) {
      let sr = 0, sg = 0, sb = 0, sa = 0;
      for (let k = -r; k <= r; k++) {
        const idx = (clamp(k, 0, h - 1) * w + x) * 4;
        sr += tmp[idx];
        sg += tmp[idx + 1];
        sb += tmp[idx + 2];
        sa += tmp[idx + 3];
      }
      for (let y = 0; y < h; y++) {
        const dIdx = (y * w + x) * 4;
        out[dIdx] = Math.round(sr / win);
        out[dIdx + 1] = Math.round(sg / win);
        out[dIdx + 2] = Math.round(sb / win);
        out[dIdx + 3] = Math.round(sa / win);

        const removeIdx = (clamp(y - r, 0, h - 1) * w + x) * 4;
        const addIdx = (clamp(y + r + 1, 0, h - 1) * w + x) * 4;
        sr += tmp[addIdx] - tmp[removeIdx];
        sg += tmp[addIdx + 1] - tmp[removeIdx + 1];
        sb += tmp[addIdx + 2] - tmp[removeIdx + 2];
        sa += tmp[addIdx + 3] - tmp[removeIdx + 3];
      }
    }
    cur = out;
  }

  if (vig > 0) {
    const cx = w * 0.5;
    const cy = h * 0.5;
    const maxDist = Math.hypot(cx, cy) || 1;
    for (let y = 0; y < h; y++) {
      const dy = y - cy;
      for (let x = 0; x < w; x++) {
        const dist = Math.hypot(x - cx, dy) / maxDist;
        const factor = 1 - vig * Math.pow(clamp((dist - 0.25) / 0.75, 0, 1), 1.8) * 0.72;
        const i = (y * w + x) * 4;
        cur[i] = Math.round(cur[i] * factor);
        cur[i + 1] = Math.round(cur[i + 1] * factor);
        cur[i + 2] = Math.round(cur[i + 2] * factor);
      }
    }
  }

  return { width: w, height: h, data: cur };
}

export function slicePanoramaToCubemap(
  src: RgbaImage,
  opts: PanoramaSliceOptions
): RgbaImage[] {
  const rawFaces =
    opts.mode === 'equirectangular'
      ? sliceEquirectangularToCubemap(src, opts)
      : sliceWidePhotoToCubemap(src, opts);
  if (opts.blurRadius <= 0 && opts.vignetteStrength <= 0) return rawFaces;
  return rawFaces.map((f) => applyBlurAndVignette(f, opts.blurRadius, opts.vignetteStrength));
}

/**
 * Pure 90° clockwise rotation preserving exact straight-alpha `(R, G, B, A)` bytes.
 */
export function rotateRgba90CW(src: RgbaImage): RgbaImage {
  const w = src.width;
  const h = src.height;
  const out = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const sIdx = (y * w + x) * 4;
      const nx = h - 1 - y;
      const ny = x;
      const dIdx = (ny * h + nx) * 4;
      out[dIdx] = src.data[sIdx];
      out[dIdx + 1] = src.data[sIdx + 1];
      out[dIdx + 2] = src.data[sIdx + 2];
      out[dIdx + 3] = src.data[sIdx + 3];
    }
  }
  return { width: h, height: w, data: out };
}

/**
 * Centers and fits a custom logo onto a transparent canvas matching Minecraft's
 * expected aspect ratio (`targetAspect = width / height`) so the game never stretches it.
 */
export function smartFitLogoRgba(
  src: RgbaImage,
  targetAspect: number,
  minWidth: number,
  paddingPercent = 6
): RgbaImage {
  const safeAspect = Math.max(0.25, targetAspect);
  const padRatio = clamp(paddingPercent / 100, 0, 0.35);

  const neededWFromSrc = Math.max(
    minWidth,
    src.width / Math.max(0.3, 1 - padRatio * 2),
    (src.height * safeAspect) / Math.max(0.3, 1 - padRatio * 2)
  );
  const outW = Math.max(16, Math.min(2048, Math.round(neededWFromSrc)));
  const outH = Math.max(16, Math.min(2048, Math.round(outW / safeAspect)));

  const innerW = Math.max(1, outW * (1 - padRatio * 2));
  const innerH = Math.max(1, outH * (1 - padRatio * 2));
  const scale = Math.min(innerW / Math.max(1, src.width), innerH / Math.max(1, src.height));
  const drawW = Math.max(1, Math.round(src.width * scale));
  const drawH = Math.max(1, Math.round(src.height * scale));
  const offsetX = Math.floor((outW - drawW) / 2);
  const offsetY = Math.floor((outH - drawH) / 2);

  const out = new Uint8ClampedArray(outW * outH * 4);
  for (let y = 0; y < drawH; y++) {
    const v = (y + 0.5) / drawH;
    for (let x = 0; x < drawW; x++) {
      const u = (x + 0.5) / drawW;
      const dIdx = ((offsetY + y) * outW + (offsetX + x)) * 4;
      sampleBilinear(src, u, v, false, out, dIdx);
    }
  }

  return { width: outW, height: outH, data: out };
}
