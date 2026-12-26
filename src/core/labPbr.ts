/**
 * Pure LabPBR 1.3 specification engine for Iris / OptiFine shader packs
 * (BSL, Complementary, IterationT, Kappa, Rethinking Voxels).
 * Zero DOM/React dependencies — operates purely on straight-alpha RGBA Uint8ClampedArrays.
 */

export type PbrPaintChannel =
  | 'height'
  | 'ao'
  | 'smoothness'
  | 'metallic'
  | 'porosity-sss'
  | 'emissive';

export type PbrChannelView =
  | 'combined'
  | 'normal-rgb'
  | 'height'
  | 'ao'
  | 'smoothness'
  | 'metallic'
  | 'porosity-sss'
  | 'emissive';

export interface LabPbrNormalParams {
  bumpStrength: number; // 0.5 .. 10
  edgeSharpness: 1 | 2 | 3; // kernel radius in pixels
  invertHeight: boolean;
  aoStrength: number; // 0 .. 100
  seamlessWrap: boolean;
}

export interface LabPbrEmissiveMaskOpts {
  threshold: number; // 0 .. 100
  glowByte: number; // 1 .. 254 (LabPBR emissive byte)
  detectOreVeins: boolean;
}

export interface LabPbrMetalPreset {
  id: string;
  label: string;
  byte: number; // 230 .. 237 (hardcoded LabPBR metals)
  swatch: string;
}

export const LABPBR_METAL_PRESETS: LabPbrMetalPreset[] = [
  { id: 'iron', label: 'Iron', byte: 230, swatch: '#b8bcc2' },
  { id: 'gold', label: 'Gold', byte: 231, swatch: '#f5c742' },
  { id: 'aluminum', label: 'Aluminum', byte: 232, swatch: '#d2d6dc' },
  { id: 'chrome', label: 'Chrome', byte: 233, swatch: '#e4e8ee' },
  { id: 'copper', label: 'Copper', byte: 234, swatch: '#d9835b' },
  { id: 'lead', label: 'Lead', byte: 235, swatch: '#7a7e8a' },
  { id: 'platinum', label: 'Platinum', byte: 236, swatch: '#cbcfd6' },
  { id: 'silver', label: 'Silver', byte: 237, swatch: '#e6e8ec' },
];

export const LABPBR_DIELECTRIC_PRESETS: { label: string; byte: number }[] = [
  { label: 'Matte', byte: 0 },
  { label: 'Default', byte: 10 },
  { label: 'Glass', byte: 17 },
  { label: 'Diamond', byte: 43 },
];

export const LABPBR_SMOOTHNESS_PRESETS: { label: string; byte: number }[] = [
  { label: 'Matte', byte: 0 },
  { label: 'Rough', byte: 64 },
  { label: 'Satin', byte: 140 },
  { label: 'Polished', byte: 210 },
  { label: 'Mirror', byte: 255 },
];

export const LABPBR_POROSITY_SSS_PRESETS: { label: string; byte: number }[] = [
  { label: 'None', byte: 0 },
  { label: 'Porous', byte: 48 },
  { label: 'Max Por', byte: 64 },
  { label: 'Foliage', byte: 128 },
  { label: 'Ice/Snow', byte: 200 },
  { label: 'Max SSS', byte: 255 },
];

export const DEFAULT_NORMAL_PARAMS: LabPbrNormalParams = {
  bumpStrength: 2.5,
  edgeSharpness: 1,
  invertHeight: false,
  aoStrength: 55,
  seamlessWrap: true,
};

export interface PbrCompanionPaths {
  diffusePath: string;
  normalPath: string;
  specularPath: string;
  companionKind: 'normal' | 'specular' | null;
}

/**
 * Resolves the diffuse base path and companion `_n.png` / `_s.png` paths for any texture path.
 */
export function getPbrCompanionPaths(path: string): PbrCompanionPaths {
  const norm = path.replace(/\\/g, '/');
  const lower = norm.toLowerCase();
  if (!lower.endsWith('.png')) {
    return { diffusePath: norm, normalPath: norm, specularPath: norm, companionKind: null };
  }
  const stem = norm.slice(0, -4);
  const stemLower = stem.toLowerCase();
  if (stemLower.endsWith('_n')) {
    const base = stem.slice(0, -2);
    return {
      diffusePath: `${base}.png`,
      normalPath: `${base}_n.png`,
      specularPath: `${base}_s.png`,
      companionKind: 'normal',
    };
  }
  if (stemLower.endsWith('_s')) {
    const base = stem.slice(0, -2);
    return {
      diffusePath: `${base}.png`,
      normalPath: `${base}_n.png`,
      specularPath: `${base}_s.png`,
      companionKind: 'specular',
    };
  }
  return {
    diffusePath: norm,
    normalPath: `${stem}_n.png`,
    specularPath: `${stem}_s.png`,
    companionKind: null,
  };
}

/**
 * Returns `'normal'` or `'specular'` ONLY when `path` is a `*_n.png` / `*_s.png`
 * under `/textures/` AND its parent diffuse `<base>.png` exists in `assetPathSet`.
 */
export function isPbrCompanionOfExisting(
  path: string,
  assetPathSet: Set<string>
): 'normal' | 'specular' | null {
  const norm = path.replace(/\\/g, '/');
  const lower = norm.toLowerCase();
  if (!lower.includes('/textures/') || !lower.endsWith('.png')) return null;
  const info = getPbrCompanionPaths(norm);
  if (!info.companionKind) return null;
  return assetPathSet.has(info.diffusePath) ? info.companionKind : null;
}

export function getChannelDefaultByte(channel: PbrPaintChannel): number {
  switch (channel) {
    case 'height':
      return 255;
    case 'ao':
      return 255;
    case 'smoothness':
      return 0;
    case 'metallic':
      return 10; // ~4% dielectric F0
    case 'porosity-sss':
      return 0;
    case 'emissive':
      return 255; // LabPBR 1.3: 255 strictly means non-emissive (off)
  }
}

export function emissivePercentToByte(pct: number): number {
  const clamped = Math.max(0, Math.min(100, Math.round(pct)));
  if (clamped === 0) return 255;
  return Math.max(1, Math.min(254, Math.round((clamped / 100) * 254)));
}

export function emissiveByteToPercent(byte: number): number {
  const b = Math.max(0, Math.min(255, Math.round(byte)));
  if (b === 255 || b === 0) return 0;
  return Math.max(1, Math.min(100, Math.round((b / 254) * 100)));
}

export function createDefaultNormalMap(width: number, height: number): Uint8ClampedArray {
  const out = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < out.length; i += 4) {
    out[i] = 128; // flat X
    out[i + 1] = 128; // flat Y
    out[i + 2] = 255; // unoccluded AO
    out[i + 3] = 255; // max height
  }
  return out;
}

export function createDefaultSpecularMap(width: number, height: number): Uint8ClampedArray {
  const out = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < out.length; i += 4) {
    out[i] = 0; // matte
    out[i + 1] = 10; // ~4% dielectric F0
    out[i + 2] = 0; // zero porosity/SSS
    out[i + 3] = 255; // non-emissive default
  }
  return out;
}

export function getChannelByte(
  normalRgba: Uint8ClampedArray,
  specRgba: Uint8ClampedArray,
  pixelIndex: number,
  channel: PbrPaintChannel
): number {
  const o = pixelIndex * 4;
  switch (channel) {
    case 'height':
      return normalRgba[o + 3];
    case 'ao':
      return normalRgba[o + 2];
    case 'smoothness':
      return specRgba[o];
    case 'metallic':
      return specRgba[o + 1];
    case 'porosity-sss':
      return specRgba[o + 2];
    case 'emissive':
      return specRgba[o + 3];
  }
}

export function setChannelByte(
  normalRgba: Uint8ClampedArray,
  specRgba: Uint8ClampedArray,
  pixelIndex: number,
  channel: PbrPaintChannel,
  value: number
): void {
  const o = pixelIndex * 4;
  const v = Math.max(0, Math.min(255, Math.round(value)));
  switch (channel) {
    case 'height':
      normalRgba[o + 3] = Math.max(1, v); // avoid alpha=0 discard in shaders
      break;
    case 'ao':
      normalRgba[o + 2] = v;
      break;
    case 'smoothness':
      specRgba[o] = v;
      break;
    case 'metallic':
      specRgba[o + 1] = v;
      break;
    case 'porosity-sss':
      specRgba[o + 2] = v;
      break;
    case 'emissive':
      specRgba[o + 3] = v === 0 ? 255 : v;
      break;
  }
}

function sampleCoord(coord: number, max: number, wrap: boolean): number {
  if (wrap) {
    const m = coord % max;
    return m < 0 ? m + max : m;
  }
  return coord < 0 ? 0 : coord >= max ? max - 1 : coord;
}

/**
 * Recomputes tangent-space normals (`R = X`, `G = Y` with `+Y = up`) in-place
 * from the heightfield stored in `normalRgba`'s `A` channel, preserving `B` (AO) and `A` (Height).
 */
export function recomputeNormalsFromHeight(
  normalRgba: Uint8ClampedArray,
  width: number,
  height: number,
  bumpStrength: number,
  edgeSharpness: 1 | 2 | 3 = 1,
  seamlessWrap = true
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(normalRgba);
  const w = Math.max(1, width);
  const h = Math.max(1, height);
  const r = Math.max(1, Math.min(3, Math.round(edgeSharpness)));
  const hAt = (x: number, y: number): number => {
    const sx = sampleCoord(x, w, seamlessWrap);
    const sy = sampleCoord(y, h, seamlessWrap);
    return normalRgba[(sy * w + sx) * 4 + 3] / 255;
  };

  // Scharr-style weighted gradient kernel scaled by bumpStrength
  const scale = bumpStrength / (r * 16);

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const tl = hAt(x - r, y - r);
      const t = hAt(x, y - r);
      const tr = hAt(x + r, y - r);
      const l = hAt(x - r, y);
      const rt = hAt(x + r, y);
      const bl = hAt(x - r, y + r);
      const b = hAt(x, y + r);
      const br = hAt(x + r, y + r);

      const dX = (3 * tr + 10 * rt + 3 * br) - (3 * tl + 10 * l + 3 * bl);
      // Image Y increases downward; OpenGL/LabPBR +G points UP
      const dY = (3 * tl + 10 * t + 3 * tr) - (3 * bl + 10 * b + 3 * br);

      let nx = -dX * scale;
      let ny = -dY * scale;
      const nz = 1;
      const len = Math.hypot(nx, ny, nz) || 1;
      nx /= len;
      ny /= len;

      const o = (y * w + x) * 4;
      out[o] = Math.max(0, Math.min(255, Math.round((nx * 0.5 + 0.5) * 255)));
      out[o + 1] = Math.max(0, Math.min(255, Math.round((ny * 0.5 + 0.5) * 255)));
    }
  }
  return out;
}

/**
 * Generates a full LabPBR 1.3 `_n.png` map (R=X, G=Y, B=AO, A=Height/POM)
 * directly from the active diffuse texture's luminance.
 */
export function generateLabPbrNormalMap(
  diffuseRgba: Uint8ClampedArray,
  width: number,
  height: number,
  params: LabPbrNormalParams
): Uint8ClampedArray {
  const w = Math.max(1, width);
  const h = Math.max(1, height);
  const out = new Uint8ClampedArray(w * h * 4);
  const heights = new Float32Array(w * h);

  // Build normalized luminance heightfield
  for (let i = 0; i < w * h; i++) {
    const o = i * 4;
    const lum = (0.2126 * diffuseRgba[o] + 0.7152 * diffuseRgba[o + 1] + 0.0722 * diffuseRgba[o + 2]) / 255;
    heights[i] = params.invertHeight ? 1 - lum : lum;
  }

  const hAt = (x: number, y: number): number => {
    const sx = sampleCoord(x, w, params.seamlessWrap);
    const sy = sampleCoord(y, h, params.seamlessWrap);
    return heights[sy * w + sx];
  };

  const aoAmt = Math.max(0, Math.min(1, params.aoStrength / 100));

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = y * w + x;
      const o = idx * 4;
      const center = heights[idx];
      // Clamp height to 1..255 so alpha-tested shaders never discard pixels
      const heightByte = Math.max(1, Math.min(255, Math.round(center * 254 + 1)));

      // Crevice ambient occlusion: darken pixels recessed below neighborhood mean
      let occSum = 0;
      let count = 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dy === 0) continue;
          const nh = hAt(x + dx, y + dy);
          if (nh > center) occSum += nh - center;
          count++;
        }
      }
      const avgRecess = count > 0 ? occSum / count : 0;
      const ao = Math.max(0, Math.min(1, 1 - avgRecess * 3.8 * aoAmt));

      out[o] = 128;
      out[o + 1] = 128;
      out[o + 2] = Math.round(ao * 255);
      out[o + 3] = heightByte;
    }
  }

  return recomputeNormalsFromHeight(
    out,
    w,
    h,
    params.bumpStrength,
    params.edgeSharpness,
    params.seamlessWrap
  );
}

/**
 * 1-click "Auto-Mask Bright/Ore Pixels" helper for LabPBR `_s.png` Emissive (`A` channel).
 * Sets matched pixels to `glowByte` (`1..254`) and non-matched pixels to `255` (off).
 */
export function autoMaskEmissiveSpecular(
  diffuseRgba: Uint8ClampedArray,
  specRgba: Uint8ClampedArray,
  width: number,
  height: number,
  opts: LabPbrEmissiveMaskOpts
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(specRgba);
  const count = width * height;
  const glow = Math.max(1, Math.min(254, Math.round(opts.glowByte)));
  const threshNorm = Math.max(0, Math.min(1, opts.threshold / 100));

  // Estimate dominant background RGB via median of opaque pixels
  const rs: number[] = [];
  const gs: number[] = [];
  const bs: number[] = [];
  for (let i = 0; i < count; i++) {
    const o = i * 4;
    if (diffuseRgba[o + 3] >= 128) {
      rs.push(diffuseRgba[o]);
      gs.push(diffuseRgba[o + 1]);
      bs.push(diffuseRgba[o + 2]);
    }
  }
  const sortNum = (a: number, b: number) => a - b;
  rs.sort(sortNum);
  gs.sort(sortNum);
  bs.sort(sortNum);
  const mid = Math.floor(rs.length / 2);
  const medR = rs.length ? rs[mid] : 128;
  const medG = gs.length ? gs[mid] : 128;
  const medB = bs.length ? bs[mid] : 128;

  for (let i = 0; i < count; i++) {
    const o = i * 4;
    if (diffuseRgba[o + 3] < 128) {
      out[o + 3] = 255;
      continue;
    }
    const r = diffuseRgba[o];
    const g = diffuseRgba[o + 1];
    const b = diffuseRgba[o + 2];
    const maxC = Math.max(r, g, b);
    const minC = Math.min(r, g, b);
    const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
    const sat = maxC > 0 ? (maxC - minC) / maxC : 0;
    const bgDist = Math.hypot(r - medR, g - medG, b - medB) / 441.67;

    const brightHit = lum >= threshNorm;
    const oreHit = opts.detectOreVeins && (sat >= Math.max(0.28, threshNorm * 0.48) && bgDist >= 0.14);

    out[o + 3] = brightHit || oreHit ? glow : 255;
  }

  return out;
}

/**
 * Generates a crisp straight-alpha 2D preview buffer for the active LabPBR channel view.
 */
export function renderLabPbrChannelPreview(
  diffuseRgba: Uint8ClampedArray,
  normalRgba: Uint8ClampedArray,
  specRgba: Uint8ClampedArray,
  width: number,
  height: number,
  view: PbrChannelView
): Uint8ClampedArray {
  const count = width * height;
  const out = new Uint8ClampedArray(count * 4);

  for (let i = 0; i < count; i++) {
    const o = i * 4;
    const alpha = diffuseRgba[o + 3];
    if (alpha === 0 && view !== 'normal-rgb') {
      out[o] = 0;
      out[o + 1] = 0;
      out[o + 2] = 0;
      out[o + 3] = 0;
      continue;
    }

    switch (view) {
      case 'normal-rgb': {
        const nx = (normalRgba[o] / 255) * 2 - 1;
        const ny = (normalRgba[o + 1] / 255) * 2 - 1;
        const nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));
        out[o] = normalRgba[o];
        out[o + 1] = normalRgba[o + 1];
        out[o + 2] = Math.round((nz * 0.5 + 0.5) * 255);
        out[o + 3] = 255;
        break;
      }
      case 'height': {
        const h = normalRgba[o + 3];
        out[o] = h;
        out[o + 1] = h;
        out[o + 2] = h;
        out[o + 3] = 255;
        break;
      }
      case 'ao': {
        const ao = normalRgba[o + 2];
        out[o] = ao;
        out[o + 1] = ao;
        out[o + 2] = ao;
        out[o + 3] = 255;
        break;
      }
      case 'smoothness': {
        const s = specRgba[o];
        out[o] = s;
        out[o + 1] = s;
        out[o + 2] = s;
        out[o + 3] = 255;
        break;
      }
      case 'metallic': {
        const m = specRgba[o + 1];
        if (m >= 230) {
          // Gold-amber highlight for hardcoded LabPBR metals (230..254)
          out[o] = 240;
          out[o + 1] = 190;
          out[o + 2] = 72;
        } else {
          out[o] = m;
          out[o + 1] = m;
          out[o + 2] = Math.min(255, Math.round(m * 1.15));
        }
        out[o + 3] = 255;
        break;
      }
      case 'porosity-sss': {
        const b = specRgba[o + 2];
        if (b <= 64) {
          // Cool slate/blue for porosity
          const t = b / 64;
          out[o] = Math.round(28 + t * 50);
          out[o + 1] = Math.round(45 + t * 95);
          out[o + 2] = Math.round(80 + t * 145);
        } else {
          // Emerald/teal ramp for subsurface scattering (65..255)
          const t = (b - 65) / 190;
          out[o] = Math.round(40 + t * 70);
          out[o + 1] = Math.round(115 + t * 140);
          out[o + 2] = Math.round(90 + t * 95);
        }
        out[o + 3] = 255;
        break;
      }
      case 'emissive': {
        const e = specRgba[o + 3];
        if (e === 255 || e === 0) {
          out[o] = 18;
          out[o + 1] = 18;
          out[o + 2] = 22;
        } else {
          const t = e / 254;
          out[o] = Math.round(80 + t * 175);
          out[o + 1] = Math.round(25 + t * 185);
          out[o + 2] = Math.round(12 + t * 78);
        }
        out[o + 3] = 255;
        break;
      }
      case 'combined': {
        // Composite subtle directional shading + specular + emissive preview
        const nx = (normalRgba[o] / 255) * 2 - 1;
        const ny = (normalRgba[o + 1] / 255) * 2 - 1;
        const nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));
        const ndl = Math.max(0.28, nx * 0.45 + ny * 0.55 + nz * 0.7);
        const ao = 0.45 + 0.55 * (normalRgba[o + 2] / 255);
        const smooth = specRgba[o] / 255;
        const specHighlight = Math.pow(Math.max(0, nz * 0.75 + ny * 0.45 + nx * 0.35), 4 + smooth * 28) * smooth * 140;
        const isMetal = specRgba[o + 1] >= 230;
        const eByte = specRgba[o + 3];
        const em = eByte > 0 && eByte < 255 ? eByte / 254 : 0;

        const baseMul = ndl * ao * (isMetal ? 1.15 : 1);
        out[o] = Math.max(0, Math.min(255, Math.round(diffuseRgba[o] * baseMul + specHighlight * (isMetal ? diffuseRgba[o] / 255 : 1) + diffuseRgba[o] * em * 0.9)));
        out[o + 1] = Math.max(0, Math.min(255, Math.round(diffuseRgba[o + 1] * baseMul + specHighlight * (isMetal ? diffuseRgba[o + 1] / 255 : 1) + diffuseRgba[o + 1] * em * 0.9)));
        out[o + 2] = Math.max(0, Math.min(255, Math.round(diffuseRgba[o + 2] * baseMul + specHighlight * (isMetal ? diffuseRgba[o + 2] / 255 : 1) + diffuseRgba[o + 2] * em * 0.9)));
        out[o + 3] = alpha;
        break;
      }
    }
  }

  return out;
}

export interface DecodedThreePbrMaps {
  normalRgba: Uint8ClampedArray;
  roughnessRgba: Uint8ClampedArray;
  metalnessRgba: Uint8ClampedArray;
  emissiveRgba: Uint8ClampedArray;
  aoRgba: Uint8ClampedArray;
}

/**
 * Decodes LabPBR 1.3 `_n.png` and `_s.png` into Three.js `MeshPhysicalMaterial` texture buffers:
 * - Normal: reconstructs Z = sqrt(max(0, 1 - nx^2 - ny^2))
 * - Roughness: (1 - R/255)^2
 * - Metalness: G >= 230 -> 255, else dielectric F0 contribution
 * - Emissive: A in 1..254 multiplies diffuse RGB; A === 255 (or 0) -> pure black
 * - AO: _n.B
 */
export function decodeLabPbrForThreeJs(
  diffuseRgba: Uint8ClampedArray,
  normalRgba: Uint8ClampedArray,
  specRgba: Uint8ClampedArray,
  width: number,
  height: number
): DecodedThreePbrMaps {
  const count = width * height;
  const outNormal = new Uint8ClampedArray(count * 4);
  const outRough = new Uint8ClampedArray(count * 4);
  const outMetal = new Uint8ClampedArray(count * 4);
  const outEmissive = new Uint8ClampedArray(count * 4);
  const outAo = new Uint8ClampedArray(count * 4);

  for (let i = 0; i < count; i++) {
    const o = i * 4;

    // 1. Tangent-space normal with reconstructed Z
    const nx = (normalRgba[o] / 255) * 2 - 1;
    const ny = (normalRgba[o + 1] / 255) * 2 - 1;
    const nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));
    outNormal[o] = normalRgba[o];
    outNormal[o + 1] = normalRgba[o + 1];
    outNormal[o + 2] = Math.round((nz * 0.5 + 0.5) * 255);
    outNormal[o + 3] = 255;

    // 2. AO from _n.B
    const ao = normalRgba[o + 2];
    outAo[o] = ao;
    outAo[o + 1] = ao;
    outAo[o + 2] = ao;
    outAo[o + 3] = 255;

    // 3. Perceptual roughness from _s.R: (1 - R)^2
    const smoothness = specRgba[o] / 255;
    const roughness = Math.pow(1 - smoothness, 2);
    const rByte = Math.max(0, Math.min(255, Math.round(roughness * 255)));
    outRough[o] = rByte;
    outRough[o + 1] = rByte;
    outRough[o + 2] = rByte;
    outRough[o + 3] = 255;

    // 4. Metallic from _s.G (230..254 = hardcoded metals)
    const gByte = specRgba[o + 1];
    const metalByte = gByte >= 230 ? 255 : 0;
    outMetal[o] = metalByte;
    outMetal[o + 1] = metalByte;
    outMetal[o + 2] = metalByte;
    outMetal[o + 3] = 255;

    // 5. Emissive from _s.A (255 = off, 1..254 = emissive strength)
    const eByte = specRgba[o + 3];
    const eStrength = eByte > 0 && eByte < 255 ? eByte / 254 : 0;
    outEmissive[o] = Math.round(diffuseRgba[o] * eStrength);
    outEmissive[o + 1] = Math.round(diffuseRgba[o + 1] * eStrength);
    outEmissive[o + 2] = Math.round(diffuseRgba[o + 2] * eStrength);
    outEmissive[o + 3] = 255;
  }

  return {
    normalRgba: outNormal,
    roughnessRgba: outRough,
    metalnessRgba: outMetal,
    emissiveRgba: outEmissive,
    aoRgba: outAo,
  };
}
