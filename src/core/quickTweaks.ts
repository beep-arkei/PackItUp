import type { RgbaImage } from './panoramaSlicer';

export type QuickTweakCategory = 'pvp' | 'visual' | 'blocks' | 'audio';

export type QuickTweakId =
  | 'lower-fire'
  | 'shorter-swords'
  | 'transparent-pumpkin'
  | 'clean-glass'
  | 'outlined-ores'
  | 'subtle-weather'
  | 'lower-shield'
  | 'clearer-water'
  | 'quieter-rain'
  | 'quieter-portals'
  | 'quieter-villagers'
  | 'quieter-ghasts'
  | 'quieter-pistons'
  | 'quieter-thunder';

export interface QuickTweakParams {
  'lower-fire': { heightReductionPct: number };
  'shorter-swords': { shortenPx: number };
  'transparent-pumpkin': { opacityPct: number };
  'clean-glass': { keepOuterRim: boolean };
  'outlined-ores': { thicknessPx: number; autoColorMatch: boolean; customColorHex: string };
  'subtle-weather': { opacityPct: number };
  'lower-shield': { yOffset: number };
  'clearer-water': { opacityPct: number };
  'quieter-rain': { gainDb: number };
  'quieter-portals': { gainDb: number };
  'quieter-villagers': { gainDb: number };
  'quieter-ghasts': { gainDb: number };
  'quieter-pistons': { gainDb: number };
  'quieter-thunder': { gainDb: number };
}

export const DEFAULT_QUICK_TWEAK_PARAMS: QuickTweakParams = {
  'lower-fire': { heightReductionPct: 45 },
  'shorter-swords': { shortenPx: 3 },
  'transparent-pumpkin': { opacityPct: 15 },
  'clean-glass': { keepOuterRim: true },
  'outlined-ores': { thicknessPx: 1, autoColorMatch: true, customColorHex: '#52d6e0' },
  'subtle-weather': { opacityPct: 45 },
  'lower-shield': { yOffset: -4.5 },
  'clearer-water': { opacityPct: 30 },
  'quieter-rain': { gainDb: -12 },
  'quieter-portals': { gainDb: -14 },
  'quieter-villagers': { gainDb: -12 },
  'quieter-ghasts': { gainDb: -12 },
  'quieter-pistons': { gainDb: -10 },
  'quieter-thunder': { gainDb: -10 },
};

export interface QuickTweakDef {
  id: QuickTweakId;
  title: string;
  category: QuickTweakCategory;
  kind: 'texture' | 'model-json' | 'audio';
  description: string;
  requiresLabel: string;
  matchPath: (path: string) => boolean;
}

export const QUICK_TWEAK_CATEGORIES: { id: QuickTweakCategory; label: string }[] = [
  { id: 'pvp', label: 'PvP & Combat' },
  { id: 'visual', label: 'Visual Utility' },
  { id: 'blocks', label: 'Blocks & World' },
  { id: 'audio', label: 'Audio Comfort' },
];

function norm(path: string): string {
  return path.replace(/\\/g, '/').toLowerCase();
}

export const QUICK_TWEAKS_CATALOG: QuickTweakDef[] = [
  {
    id: 'lower-fire',
    title: 'Lower Fire',
    category: 'pvp',
    kind: 'texture',
    description: 'Shifts each animation frame downward inside its frame slot so burning never blocks your screen.',
    requiresLabel: 'Requires loaded vanilla .jar',
    matchPath: (p) => /^assets\/minecraft\/textures\/block\/(soul_)?fire_[01]\.png$/.test(norm(p)),
  },
  {
    id: 'shorter-swords',
    title: 'Shorter Swords',
    category: 'pvp',
    kind: 'texture',
    description: 'Trims the upper diagonal blade of all 6 vanilla swords while keeping the hilt, guard, and crisp tip.',
    requiresLabel: 'Requires loaded vanilla .jar',
    matchPath: (p) =>
      /^assets\/minecraft\/textures\/item\/(wooden|stone|iron|golden|diamond|netherite)_sword\.png$/.test(norm(p)),
  },
  {
    id: 'lower-shield',
    title: 'Smaller / Lower Shield',
    category: 'pvp',
    kind: 'model-json',
    description: 'Lowers first-person shield Y-translation so combat view stays unobstructed when holding or blocking.',
    requiresLabel: 'Requires loaded vanilla .jar',
    matchPath: (p) =>
      /^assets\/minecraft\/models\/item\/shield(_blocking)?\.json$/.test(norm(p)),
  },
  {
    id: 'transparent-pumpkin',
    title: 'Transparent Pumpkin Blur',
    category: 'visual',
    kind: 'texture',
    description: 'Reduces carved pumpkin overlay opacity (or removes it at 0%) for clear vision in the End.',
    requiresLabel: 'Requires loaded vanilla .jar',
    matchPath: (p) => norm(p) === 'assets/minecraft/textures/misc/pumpkinblur.png',
  },
  {
    id: 'subtle-weather',
    title: 'Subtle Rain & Snow',
    category: 'visual',
    kind: 'texture',
    description: 'Softens rain and snow particle streak opacity to reduce visual clutter during storms.',
    requiresLabel: 'Requires loaded vanilla .jar',
    matchPath: (p) => /^assets\/minecraft\/textures\/environment\/(rain|snow)\.png$/.test(norm(p)),
  },
  {
    id: 'clearer-water',
    title: 'Clearer Water Overlay',
    category: 'visual',
    kind: 'texture',
    description: 'Lowers underwater screen overlay opacity for significantly better underwater visibility.',
    requiresLabel: 'Requires loaded vanilla .jar',
    matchPath: (p) => norm(p) === 'assets/minecraft/textures/misc/underwater.png',
  },
  {
    id: 'clean-glass',
    title: 'Clean / Borderless Glass',
    category: 'blocks',
    kind: 'texture',
    description: 'Removes diagonal interior glare streaks from clear glass and all 16 stained glass colors.',
    requiresLabel: 'Requires loaded vanilla .jar',
    matchPath: (p) =>
      /^assets\/minecraft\/textures\/block\/(glass|[a-z_]+_stained_glass)\.png$/.test(norm(p)),
  },
  {
    id: 'outlined-ores',
    title: 'Outlined Ores',
    category: 'blocks',
    kind: 'texture',
    description: 'Draws a crisp outer border around every ore block automatically matched to its dominant mineral color.',
    requiresLabel: 'Requires loaded vanilla .jar',
    matchPath: (p) => /^assets\/minecraft\/textures\/block\/[a-z0-9_]+_ore\.png$/.test(norm(p)),
  },
  {
    id: 'quieter-rain',
    title: 'Quieter Rain',
    category: 'audio',
    kind: 'audio',
    description: 'Lowers volume on ambient weather rain loops (rain1–rain4.ogg) encoded cleanly to Ogg Vorbis.',
    requiresLabel: 'Requires loaded vanilla assets/ sounds',
    matchPath: (p) => /^assets\/minecraft\/sounds\/ambient\/weather\/rain\d+\.ogg$/.test(norm(p)),
  },
  {
    id: 'quieter-portals',
    title: 'Quieter Nether Portals',
    category: 'audio',
    kind: 'audio',
    description: 'Tones down loud portal hum, travel, and trigger SFX in bases and Nether hubs.',
    requiresLabel: 'Requires loaded vanilla assets/ sounds',
    matchPath: (p) => /^assets\/minecraft\/sounds\/portal\/(portal|travel|trigger)\.ogg$/.test(norm(p)),
  },
  {
    id: 'quieter-villagers',
    title: 'Quieter Villagers',
    category: 'audio',
    kind: 'audio',
    description: 'Reduces volume on villager ambient, trade, yes, and no SFX in trading halls.',
    requiresLabel: 'Requires loaded vanilla assets/ sounds',
    matchPath: (p) => /^assets\/minecraft\/sounds\/mob\/villager\/.*\.ogg$/.test(norm(p)),
  },
  {
    id: 'quieter-ghasts',
    title: 'Quieter Ghasts',
    category: 'audio',
    kind: 'audio',
    description: 'Softens piercing Ghast cries, moans, and screams while exploring the Nether.',
    requiresLabel: 'Requires loaded vanilla assets/ sounds',
    matchPath: (p) => /^assets\/minecraft\/sounds\/mob\/ghast\/.*\.ogg$/.test(norm(p)),
  },
  {
    id: 'quieter-pistons',
    title: 'Quieter Pistons & Dispensers',
    category: 'audio',
    kind: 'audio',
    description: 'Reduces volume on piston extend/retract and dispenser/dropper click SFX.',
    requiresLabel: 'Requires loaded vanilla assets/ sounds',
    matchPath: (p) =>
      /^assets\/minecraft\/sounds\/(tile\/piston\/.*|random\/click)\.ogg$/.test(norm(p)),
  },
  {
    id: 'quieter-thunder',
    title: 'Quieter Thunder',
    category: 'audio',
    kind: 'audio',
    description: 'Attenuates sharp thunderclap booms (thunder1–thunder3.ogg) during thunderstorms.',
    requiresLabel: 'Requires loaded vanilla assets/ sounds',
    matchPath: (p) => /^assets\/minecraft\/sounds\/ambient\/weather\/thunder\d+\.ogg$/.test(norm(p)),
  },
];

export function resolveQuickTweakTargets(
  tweakId: QuickTweakId,
  allAssetPaths: string[]
): string[] {
  const def = QUICK_TWEAKS_CATALOG.find((t) => t.id === tweakId);
  if (!def) return [];
  return allAssetPaths.filter((p) => def.matchPath(p)).sort((a, b) => a.localeCompare(b));
}

export function shouldForceMonoForTweak(path: string): boolean {
  const n = norm(path);
  return (
    n.includes('/sounds/mob/') ||
    n.includes('/sounds/tile/') ||
    n.includes('/sounds/block/') ||
    n.includes('/sounds/random/') ||
    n.includes('/sounds/portal/')
  );
}

// ---------------------------------------------------------------------------
// Pure Nearest-Neighbor Straight-Alpha RGBA Transforms (16x..512x)
// ---------------------------------------------------------------------------

export function transformLowerFireRgba(
  src: RgbaImage,
  heightReductionPct: number
): RgbaImage {
  const { width: w, height: h, data } = src;
  const out = new Uint8ClampedArray(data.length);
  const frameH = h >= w ? w : h;
  const frameCount = Math.max(1, Math.floor(h / frameH));
  const pct = Math.max(0, Math.min(85, heightReductionPct)) / 100;
  const shift = Math.max(0, Math.min(frameH - 1, Math.round(frameH * pct)));

  for (let f = 0; f < frameCount; f++) {
    const startY = f * frameH;
    for (let y = 0; y < frameH - shift; y++) {
      const srcRow = (startY + y) * w * 4;
      const dstRow = (startY + y + shift) * w * 4;
      out.set(data.subarray(srcRow, srcRow + w * 4), dstRow);
    }
  }

  // Copy any trailing partial rows untouched
  const covered = frameCount * frameH;
  if (covered < h) {
    out.set(data.subarray(covered * w * 4), covered * w * 4);
  }
  return { width: w, height: h, data: out };
}

export function transformShorterSwordRgba(
  src: RgbaImage,
  shortenPxAt16: number
): RgbaImage {
  const { width: w, height: h, data } = src;
  const out = new Uint8ClampedArray(data.length);
  const shift = Math.max(1, Math.round(shortenPxAt16 * (w / 16)));
  const cutoff = Math.round(w * 0.56);

  // 1. Keep lower-left hilt & crossguard verbatim
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const diag = x + (h - 1 - y);
      if (diag <= cutoff) {
        const idx = (y * w + x) * 4;
        out[idx] = data[idx];
        out[idx + 1] = data[idx + 1];
        out[idx + 2] = data[idx + 2];
        out[idx + 3] = data[idx + 3];
      }
    }
  }

  // 2. Shift upper-right blade & tip inward along diagonal without overwriting opaque guard
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const diag = x + (h - 1 - y);
      if (diag <= cutoff) continue;
      const sIdx = (y * w + x) * 4;
      if (data[sIdx + 3] === 0) continue;

      const tx = x - shift;
      const ty = y + shift;
      if (tx < 0 || ty < 0 || tx >= w || ty >= h) continue;
      const dIdx = (ty * w + tx) * 4;
      if (out[dIdx + 3] > 0) continue; // preserve hilt/guard silhouette
      out[dIdx] = data[sIdx];
      out[dIdx + 1] = data[sIdx + 1];
      out[dIdx + 2] = data[sIdx + 2];
      out[dIdx + 3] = data[sIdx + 3];
    }
  }

  return { width: w, height: h, data: out };
}

export function transformOpacityRgba(
  src: RgbaImage,
  opacityPct: number
): RgbaImage {
  const { width: w, height: h, data } = src;
  const out = new Uint8ClampedArray(data.length);
  const scale = Math.max(0, Math.min(100, opacityPct)) / 100;
  if (scale <= 0) {
    return { width: w, height: h, data: out };
  }
  for (let i = 0; i < data.length; i += 4) {
    out[i] = data[i];
    out[i + 1] = data[i + 1];
    out[i + 2] = data[i + 2];
    out[i + 3] = Math.round(data[i + 3] * scale);
  }
  return { width: w, height: h, data: out };
}

function median(vals: number[]): number {
  if (vals.length === 0) return 0;
  const sorted = vals.slice().sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

export function transformCleanGlassRgba(
  src: RgbaImage,
  keepOuterRim: boolean
): RgbaImage {
  const { width: w, height: h, data } = src;
  const out = new Uint8ClampedArray(data);
  const rim = Math.max(1, Math.round(w / 16));

  let interiorTotal = 0;
  let interiorTransparent = 0;
  const rs: number[] = [];
  const gs: number[] = [];
  const bs: number[] = [];
  const as: number[] = [];

  for (let y = rim; y < h - rim; y++) {
    for (let x = rim; x < w - rim; x++) {
      const idx = (y * w + x) * 4;
      interiorTotal++;
      if (data[idx + 3] === 0) {
        interiorTransparent++;
      } else {
        rs.push(data[idx]);
        gs.push(data[idx + 1]);
        bs.push(data[idx + 2]);
        as.push(data[idx + 3]);
      }
    }
  }

  const isClearGlass = interiorTotal > 0 && interiorTransparent / interiorTotal >= 0.5;
  const fillR = isClearGlass ? 0 : median(rs);
  const fillG = isClearGlass ? 0 : median(gs);
  const fillB = isClearGlass ? 0 : median(bs);
  const fillA = isClearGlass ? 0 : median(as);

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const isBorder = x < rim || x >= w - rim || y < rim || y >= h - rim;
      if (isBorder && keepOuterRim) continue;
      const idx = (y * w + x) * 4;
      out[idx] = fillR;
      out[idx + 1] = fillG;
      out[idx + 2] = fillB;
      out[idx + 3] = fillA;
    }
  }

  return { width: w, height: h, data: out };
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return [82, 214, 224];
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return [
    Number.isFinite(r) ? r : 82,
    Number.isFinite(g) ? g : 214,
    Number.isFinite(b) ? b : 224,
  ];
}

function extractDominantOreColor(
  src: RgbaImage,
  fallbackHex: string,
  pathHint?: string
): [number, number, number] {
  const { data } = src;
  const rs: number[] = [];
  const gs: number[] = [];
  const bs: number[] = [];
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 200) continue;
    rs.push(data[i]);
    gs.push(data[i + 1]);
    bs.push(data[i + 2]);
  }
  if (rs.length === 0) return hexToRgb(fallbackHex);

  const medR = median(rs);
  const medG = median(gs);
  const medB = median(bs);
  const medLuma = 0.2126 * medR + 0.7152 * medG + 0.0722 * medB;
  const hint = (pathHint ?? '').toLowerCase();

  let bestScore = -1;
  let bestRgb: [number, number, number] | null = null;
  let sumR = 0;
  let sumG = 0;
  let sumB = 0;
  let weightSum = 0;

  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 200) continue;
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const maxC = Math.max(r, g, b);
    const minC = Math.min(r, g, b);
    const sat = maxC === 0 ? 0 : (maxC - minC) / maxC;
    const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    const diff = Math.hypot(r - medR, g - medG, b - medB);

    let score = sat * 180 + diff * 0.8;
    if (hint.includes('coal') && luma < medLuma - 20) score += (medLuma - luma) * 2.2;
    else if ((hint.includes('quartz') || hint.includes('iron')) && luma > medLuma + 20) {
      score += (luma - medLuma) * 1.4;
    }

    if (score > bestScore) {
      bestScore = score;
      bestRgb = [r, g, b];
    }
    if (score > 48) {
      sumR += r * score;
      sumG += g * score;
      sumB += b * score;
      weightSum += score;
    }
  }

  if (weightSum > 0) {
    return [
      Math.round(sumR / weightSum),
      Math.round(sumG / weightSum),
      Math.round(sumB / weightSum),
    ];
  }
  return bestRgb ?? hexToRgb(fallbackHex);
}

export function transformOutlinedOreRgba(
  src: RgbaImage,
  thicknessPxAt16: number,
  autoColorMatch: boolean,
  customColorHex: string,
  pathHint?: string
): RgbaImage {
  const { width: w, height: h, data } = src;
  const out = new Uint8ClampedArray(data);
  const t = Math.max(1, Math.min(Math.floor(Math.min(w, h) / 4), Math.round(thicknessPxAt16 * (w / 16))));
  const [cr, cg, cb] = autoColorMatch
    ? extractDominantOreColor(src, customColorHex, pathHint)
    : hexToRgb(customColorHex);

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (x < t || x >= w - t || y < t || y >= h - t) {
        const idx = (y * w + x) * 4;
        out[idx] = cr;
        out[idx + 1] = cg;
        out[idx + 2] = cb;
        out[idx + 3] = 255;
      }
    }
  }

  return { width: w, height: h, data: out };
}

export function transformLowerShieldModelJson(
  rawJson: string,
  yOffset: number
): string {
  const parsed = JSON.parse(rawJson) as Record<string, unknown>;
  const existingDisplay =
    parsed.display && typeof parsed.display === 'object' && !Array.isArray(parsed.display)
      ? ({ ...(parsed.display as Record<string, unknown>) } as Record<string, unknown>)
      : {};

  for (const key of ['firstperson_righthand', 'firstperson_lefthand']) {
    const slot =
      existingDisplay[key] && typeof existingDisplay[key] === 'object' && !Array.isArray(existingDisplay[key])
        ? ({ ...(existingDisplay[key] as Record<string, unknown>) } as Record<string, unknown>)
        : {};
    const curTrans = Array.isArray(slot.translation) ? [...slot.translation] : [0, 0, 0];
    curTrans[0] = Number(curTrans[0]) || 0;
    curTrans[1] = Number(yOffset);
    curTrans[2] = Number(curTrans[2]) || 0;
    slot.translation = curTrans;
    existingDisplay[key] = slot;
  }

  return JSON.stringify({ ...parsed, display: existingDisplay }, null, 2);
}

export function applyTextureQuickTweak(
  id: QuickTweakId,
  src: RgbaImage,
  params: QuickTweakParams,
  pathHint?: string
): RgbaImage {
  switch (id) {
    case 'lower-fire':
      return transformLowerFireRgba(src, params['lower-fire'].heightReductionPct);
    case 'shorter-swords':
      return transformShorterSwordRgba(src, params['shorter-swords'].shortenPx);
    case 'transparent-pumpkin':
      return transformOpacityRgba(src, params['transparent-pumpkin'].opacityPct);
    case 'clean-glass':
      return transformCleanGlassRgba(src, params['clean-glass'].keepOuterRim);
    case 'outlined-ores': {
      const p = params['outlined-ores'];
      return transformOutlinedOreRgba(src, p.thicknessPx, p.autoColorMatch, p.customColorHex, pathHint);
    }
    case 'subtle-weather':
      return transformOpacityRgba(src, params['subtle-weather'].opacityPct);
    case 'clearer-water':
      return transformOpacityRgba(src, params['clearer-water'].opacityPct);
    default:
      return src;
  }
}
