/**
 * Pure Modded Extensions engine for Continuity, Entity Texture Features (ETF), and OptiFine:
 * - Connected Textures (CTM): compact 5-tile, full 47-tile bijective bitmask, horizontal, vertical, random, repeat
 * - 1-click 5-compact → 47-full RGBA quadrant tile generator
 * - Random & Nametag Mob Variants (.properties generator/parser)
 * - Standalone _e.png Emissive helpers & validation
 *
 * Zero React/DOM dependencies and zero hardcoded/mock textures.
 */

import type { AssetEntry, ValidationIssue } from './types';

export const EXTENSIONS_STUDIO_PATH = '__packitup__:extensions-studio';
export const EMISSIVE_PROPERTIES_PATH = 'assets/minecraft/optifine/emissive.properties';
export const DEFAULT_EMISSIVE_PROPERTIES = 'suffix.emissive=_e\n';

export type CtmMethod =
  | 'ctm_compact'
  | 'ctm'
  | 'horizontal'
  | 'vertical'
  | 'random'
  | 'repeat';

export type CtmConnectMode = 'block' | 'tile' | 'material';

export interface CtmConfig {
  blockId: string;
  method: CtmMethod;
  connect: CtmConnectMode;
  tileCount: number;
  weights?: number[];
  repeatWidth?: number;
  repeatHeight?: number;
  biomes?: string;
  heights?: string;
}

export interface NeighborFlags {
  n: boolean;
  ne: boolean;
  e: boolean;
  se: boolean;
  s: boolean;
  sw: boolean;
  w: boolean;
  nw: boolean;
}

export const CTM_COMPACT_LABELS: { index: number; label: string; description: string }[] = [
  { index: 0, label: '0: Isolated', description: 'All four outer edges/corners bordered' },
  { index: 1, label: '1: All Edges Connected', description: 'Open interior with no borders' },
  { index: 2, label: '2: Vertical', description: 'Connected top & bottom (side borders)' },
  { index: 3, label: '3: Horizontal', description: 'Connected left & right (top/bottom borders)' },
  { index: 4, label: '4: Interior Corners', description: 'Inner concave corner joints' },
];

export const CTM_HV_LABELS: Record<'horizontal' | 'vertical', string[]> = {
  horizontal: ['0: Left End', '1: Middle', '2: Right End', '3: Isolated'],
  vertical: ['0: Bottom End', '1: Middle', '2: Top End', '3: Isolated'],
};

interface Ctm47Spec {
  index: number;
  n: boolean;
  e: boolean;
  s: boolean;
  w: boolean;
  ne: boolean;
  se: boolean;
  sw: boolean;
  nw: boolean;
  label: string;
}

function make47Spec(
  index: number,
  n: number,
  e: number,
  s: number,
  w: number,
  ne: number,
  se: number,
  sw: number,
  nw: number,
  label: string
): Ctm47Spec {
  return {
    index,
    n: Boolean(n),
    e: Boolean(e),
    s: Boolean(s),
    w: Boolean(w),
    ne: Boolean(ne),
    se: Boolean(se),
    sw: Boolean(sw),
    nw: Boolean(nw),
    label,
  };
}

/**
 * Canonical bijective OptiFine/Continuity 47-tile CTM neighbor specification.
 * All 47 valid masked 8-neighbor combinations map uniquely to indices 0..46.
 */
export const CTM_47_SPECS: Ctm47Spec[] = [
  // Row 0 (0..11)
  make47Spec(0, 0, 0, 0, 0, 0, 0, 0, 0, 'Isolated'),
  make47Spec(1, 0, 1, 0, 0, 0, 0, 0, 0, 'Edge: E'),
  make47Spec(2, 0, 1, 0, 1, 0, 0, 0, 0, 'Horizontal: W+E'),
  make47Spec(3, 0, 0, 0, 1, 0, 0, 0, 0, 'Edge: W'),
  make47Spec(4, 0, 1, 1, 0, 0, 0, 0, 0, 'L-Corner: S+E (no SE)'),
  make47Spec(5, 0, 0, 1, 1, 0, 0, 0, 0, 'L-Corner: S+W (no SW)'),
  make47Spec(6, 0, 1, 1, 1, 0, 1, 0, 0, 'T-Top: S+W+E+SE'),
  make47Spec(7, 0, 1, 1, 1, 0, 0, 1, 0, 'T-Top: S+W+E+SW'),
  make47Spec(8, 1, 1, 1, 1, 1, 0, 1, 1, 'Cross: missing SE'),
  make47Spec(9, 1, 1, 1, 1, 1, 1, 0, 1, 'Cross: missing SW'),
  make47Spec(10, 1, 1, 1, 1, 0, 1, 0, 1, 'Cross: missing NE+SW'),
  make47Spec(11, 1, 1, 1, 1, 1, 0, 1, 0, 'Cross: missing NW+SE'),
  // Row 1 (12..23)
  make47Spec(12, 0, 0, 1, 0, 0, 0, 0, 0, 'Edge: S'),
  make47Spec(13, 0, 1, 1, 0, 0, 1, 0, 0, 'Top-Left: S+E+SE'),
  make47Spec(14, 0, 1, 1, 1, 0, 1, 1, 0, 'Top: S+W+E+SW+SE'),
  make47Spec(15, 0, 0, 1, 1, 0, 0, 1, 0, 'Top-Right: S+W+SW'),
  make47Spec(16, 1, 1, 0, 0, 0, 0, 0, 0, 'L-Corner: N+E (no NE)'),
  make47Spec(17, 1, 0, 0, 1, 0, 0, 0, 0, 'L-Corner: N+W (no NW)'),
  make47Spec(18, 1, 1, 1, 0, 0, 1, 0, 0, 'T-Left: N+S+E+SE'),
  make47Spec(19, 1, 0, 1, 1, 0, 0, 1, 0, 'T-Right: N+S+W+SW'),
  make47Spec(20, 1, 1, 1, 1, 0, 1, 1, 1, 'Cross: missing NE'),
  make47Spec(21, 1, 1, 1, 1, 1, 1, 1, 0, 'Cross: missing NW'),
  make47Spec(22, 1, 1, 1, 1, 1, 0, 0, 1, 'Cross: missing SW+SE'),
  make47Spec(23, 1, 1, 1, 1, 0, 0, 1, 1, 'Cross: missing NE+SE'),
  // Row 2 (24..35)
  make47Spec(24, 1, 0, 1, 0, 0, 0, 0, 0, 'Vertical: N+S'),
  make47Spec(25, 1, 1, 1, 0, 1, 1, 0, 0, 'Left: N+S+E+NE+SE'),
  make47Spec(26, 1, 1, 1, 1, 1, 1, 1, 1, 'Center: All Connected'),
  make47Spec(27, 1, 0, 1, 1, 0, 0, 1, 1, 'Right: N+S+W+NW+SW'),
  make47Spec(28, 0, 1, 1, 1, 0, 0, 0, 0, 'T-Top: S+W+E (no corners)'),
  make47Spec(29, 1, 1, 1, 0, 0, 0, 0, 0, 'T-Left: N+S+E (no corners)'),
  make47Spec(30, 1, 1, 1, 0, 1, 0, 0, 0, 'T-Left: N+S+E+NE'),
  make47Spec(31, 1, 0, 1, 1, 0, 0, 0, 1, 'T-Right: N+S+W+NW'),
  make47Spec(32, 1, 1, 1, 1, 0, 1, 1, 0, 'Cross: missing NW+NE'),
  make47Spec(33, 1, 1, 1, 1, 1, 1, 0, 0, 'Cross: missing NW+SW'),
  make47Spec(34, 1, 1, 1, 1, 0, 0, 0, 1, 'Cross: only NW'),
  make47Spec(35, 1, 1, 1, 1, 1, 0, 0, 0, 'Cross: only NE'),
  // Row 3 (36..46)
  make47Spec(36, 1, 0, 0, 0, 0, 0, 0, 0, 'Edge: N'),
  make47Spec(37, 1, 1, 0, 0, 1, 0, 0, 0, 'Bottom-Left: N+E+NE'),
  make47Spec(38, 1, 1, 0, 1, 1, 0, 0, 1, 'Bottom: N+W+E+NW+NE'),
  make47Spec(39, 1, 0, 0, 1, 0, 0, 0, 1, 'Bottom-Right: N+W+NW'),
  make47Spec(40, 1, 1, 0, 1, 0, 0, 0, 0, 'T-Bottom: N+W+E (no corners)'),
  make47Spec(41, 1, 0, 1, 1, 0, 0, 0, 0, 'T-Right: N+S+W (no corners)'),
  make47Spec(42, 1, 1, 0, 1, 1, 0, 0, 0, 'T-Bottom: N+W+E+NE'),
  make47Spec(43, 1, 1, 0, 1, 0, 0, 0, 1, 'T-Bottom: N+W+E+NW'),
  make47Spec(44, 1, 1, 1, 1, 0, 0, 1, 0, 'Cross: only SW'),
  make47Spec(45, 1, 1, 1, 1, 0, 1, 0, 0, 'Cross: only SE'),
  make47Spec(46, 1, 1, 1, 1, 0, 0, 0, 0, 'Cross: no corners'),
];

export const CTM_47_LABELS: string[] = CTM_47_SPECS.map((s) => s.label);

function neighborMaskKey(nb: NeighborFlags): number {
  const n = nb.n ? 1 : 0;
  const e = nb.e ? 1 : 0;
  const s = nb.s ? 1 : 0;
  const w = nb.w ? 1 : 0;
  const ne = nb.n && nb.e && nb.ne ? 1 : 0;
  const se = nb.s && nb.e && nb.se ? 1 : 0;
  const sw = nb.s && nb.w && nb.sw ? 1 : 0;
  const nw = nb.n && nb.w && nb.nw ? 1 : 0;
  return n | (e << 1) | (s << 2) | (w << 3) | (ne << 4) | (se << 5) | (sw << 6) | (nw << 7);
}

const MASK_TO_CTM47 = new Map<number, number>();
for (const spec of CTM_47_SPECS) {
  MASK_TO_CTM47.set(neighborMaskKey(spec), spec.index);
}

/**
 * Evaluates the exact canonical OptiFine/Continuity 47-tile index (0..46) for an 8-neighbor cell.
 */
export function evaluateCtm47TileIndex(nb: NeighborFlags): number {
  return MASK_TO_CTM47.get(neighborMaskKey(nb)) ?? 0;
}

/**
 * Maps each corner quadrant (TL, TR, BL, BR) to its source compact tile index (0..4).
 */
export function evaluateCompactQuadrantSources(nb: NeighborFlags): {
  tl: number;
  tr: number;
  bl: number;
  br: number;
} {
  const pick = (h: boolean, v: boolean, diag: boolean): number => {
    if (!h && !v) return 0; // Isolated corner
    if (h && !v) return 3; // Horizontal edge
    if (!h && v) return 2; // Vertical edge
    if (h && v && !diag) return 4; // Interior corner
    return 1; // Fully open interior
  };
  return {
    tl: pick(nb.w, nb.n, nb.nw),
    tr: pick(nb.e, nb.n, nb.ne),
    bl: pick(nb.w, nb.s, nb.sw),
    br: pick(nb.e, nb.s, nb.se),
  };
}

export function evaluateHorizontalTileIndex(w: boolean, e: boolean): number {
  if (!w && !e) return 3;
  if (!w && e) return 0;
  if (w && e) return 1;
  return 2;
}

export function evaluateVerticalTileIndex(n: boolean, s: boolean): number {
  if (!n && !s) return 3;
  if (n && !s) return 0;
  if (n && s) return 1;
  return 2;
}

/**
 * Pure pixel-accurate quadrant compositor generating all 47 full CTM tile RGBA buffers
 * directly from the user's 5 compact CTM tile RGBA buffers (`0..4`).
 */
export function compose47TileRgbaFromCompact5(
  compactTiles: Uint8ClampedArray[],
  tileW: number,
  tileH: number
): Uint8ClampedArray[] {
  const halfW = Math.floor(tileW / 2);
  const halfH = Math.floor(tileH / 2);
  const out: Uint8ClampedArray[] = [];

  const copyQuad = (
    src: Uint8ClampedArray,
    dst: Uint8ClampedArray,
    x0: number,
    y0: number,
    x1: number,
    y1: number
  ) => {
    for (let y = y0; y < y1; y++) {
      const rowOff = y * tileW * 4;
      const start = rowOff + x0 * 4;
      const end = rowOff + x1 * 4;
      dst.set(src.subarray(start, end), start);
    }
  };

  for (let i = 0; i < 47; i++) {
    const spec = CTM_47_SPECS[i];
    const quads = evaluateCompactQuadrantSources(spec);
    const dst = new Uint8ClampedArray(tileW * tileH * 4);
    const srcTL = compactTiles[quads.tl] ?? compactTiles[0];
    const srcTR = compactTiles[quads.tr] ?? compactTiles[0];
    const srcBL = compactTiles[quads.bl] ?? compactTiles[0];
    const srcBR = compactTiles[quads.br] ?? compactTiles[0];
    copyQuad(srcTL, dst, 0, 0, halfW, halfH);
    copyQuad(srcTR, dst, halfW, 0, tileW, halfH);
    copyQuad(srcBL, dst, 0, halfH, halfW, tileH);
    copyQuad(srcBR, dst, halfW, halfH, tileW, tileH);
    out.push(dst);
  }

  return out;
}

export function getExpectedTileCount(cfg: CtmConfig): number {
  switch (cfg.method) {
    case 'ctm_compact':
      return 5;
    case 'ctm':
      return 47;
    case 'horizontal':
    case 'vertical':
      return 4;
    case 'repeat':
      return Math.max(1, (cfg.repeatWidth ?? 2) * (cfg.repeatHeight ?? 2));
    case 'random':
      return Math.max(2, Math.min(32, cfg.tileCount || 4));
  }
}

export function expandTileRangeSpec(spec: string): number[] {
  const result: number[] = [];
  const tokens = spec.trim().split(/[\s,]+/).filter(Boolean);
  for (const tok of tokens) {
    const rangeMatch = tok.match(/^(\d+)-(\d+)$/);
    if (rangeMatch) {
      const a = Number(rangeMatch[1]);
      const b = Number(rangeMatch[2]);
      const step = a <= b ? 1 : -1;
      for (let i = a; step > 0 ? i <= b : i >= b; i += step) {
        result.push(i);
      }
    } else if (/^\d+$/.test(tok)) {
      result.push(Number(tok));
    }
  }
  return result;
}

export function generateCtmProperties(cfg: CtmConfig): string {
  const lines: string[] = [];
  const blockName = cfg.blockId.replace(/^minecraft:/, '').replace(/^assets\/minecraft\/textures\/block\//, '').replace(/\.png$/i, '');
  lines.push(`matchBlocks=minecraft:${blockName}`);
  lines.push(`method=${cfg.method}`);
  const count = getExpectedTileCount(cfg);
  lines.push(`tiles=0-${count - 1}`);
  lines.push(`connect=${cfg.connect}`);
  if (cfg.method === 'repeat') {
    lines.push(`width=${Math.max(1, cfg.repeatWidth ?? 2)}`);
    lines.push(`height=${Math.max(1, cfg.repeatHeight ?? 2)}`);
  }
  if (cfg.method === 'random' && cfg.weights && cfg.weights.length > 0) {
    lines.push(`weights=${cfg.weights.slice(0, count).map((w) => Math.max(1, Math.round(w))).join(' ')}`);
  }
  if (cfg.biomes?.trim()) lines.push(`biomes=${cfg.biomes.trim()}`);
  if (cfg.heights?.trim()) lines.push(`heights=${cfg.heights.trim()}`);
  return `${lines.join('\n')}\n`;
}

export function parsePropertiesMap(raw: string): Map<string, string> {
  const map = new Map<string, string>();
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#') || trimmed.startsWith('!')) continue;
    const eqIdx = trimmed.indexOf('=');
    const colIdx = trimmed.indexOf(':');
    const sep = eqIdx >= 0 && (colIdx < 0 || eqIdx < colIdx) ? eqIdx : colIdx;
    if (sep <= 0) continue;
    const key = trimmed.slice(0, sep).trim();
    const val = trimmed.slice(sep + 1).trim();
    map.set(key, val);
  }
  return map;
}

export function parseCtmProperties(raw: string, fallbackBlockId: string): CtmConfig {
  const map = parsePropertiesMap(raw);
  const rawMatch = map.get('matchBlocks') ?? map.get('matchTiles') ?? fallbackBlockId;
  const blockId = rawMatch.split(/\s+/)[0].replace(/^minecraft:/, '').replace(/\.png$/i, '') || fallbackBlockId;
  const rawMethod = map.get('method') as CtmMethod | undefined;
  const validMethods: CtmMethod[] = ['ctm_compact', 'ctm', 'horizontal', 'vertical', 'random', 'repeat'];
  const method: CtmMethod = rawMethod && validMethods.includes(rawMethod) ? rawMethod : 'ctm_compact';
  const rawConnect = map.get('connect') as CtmConnectMode | undefined;
  const connect: CtmConnectMode = rawConnect === 'tile' || rawConnect === 'material' ? rawConnect : 'block';
  const expanded = map.get('tiles') ? expandTileRangeSpec(map.get('tiles')!) : [];
  const weights = map.get('weights')
    ? map.get('weights')!.split(/\s+/).map(Number).filter((n) => Number.isFinite(n) && n > 0)
    : undefined;
  const repeatWidth = map.get('width') ? Number(map.get('width')) : 2;
  const repeatHeight = map.get('height') ? Number(map.get('height')) : 2;

  return {
    blockId,
    method,
    connect,
    tileCount: expanded.length || (method === 'ctm' ? 47 : method === 'ctm_compact' ? 5 : 4),
    weights,
    repeatWidth: Number.isFinite(repeatWidth) && repeatWidth > 0 ? repeatWidth : 2,
    repeatHeight: Number.isFinite(repeatHeight) && repeatHeight > 0 ? repeatHeight : 2,
    biomes: map.get('biomes') ?? '',
    heights: map.get('heights') ?? '',
  };
}

// ---------- Random & Nametag Mob Variants (ETF / OptiFine) ----------

export type NametagMatchMode = 'exact' | 'contains' | 'regex';

export interface MobVariantRule {
  id: string;
  textureIndex: number; // e.g. 2, 3, ...
  weight: number;
  namePattern: string;
  nameMode: NametagMatchMode;
  biomes: string;
  minY: string;
  maxY: string;
  baby: 'any' | 'adult' | 'baby';
}

export function getMobRandomPaths(vanillaEntityPath: string, mirrorLegacy = false): {
  stem: string;
  modernDir: string;
  legacyDir: string | null;
  modernPropsPath: string;
  legacyPropsPath: string | null;
} {
  const norm = vanillaEntityPath.replace(/\\/g, '/');
  const rel = norm.replace(/^assets\/minecraft\/textures\/entity\//i, '').replace(/\.png$/i, '');
  const parts = rel.split('/');
  const stem = parts[parts.length - 1] || 'mob';
  const modernDir = `assets/minecraft/optifine/random/entity/${rel}`;
  const legacyDir = mirrorLegacy ? `assets/minecraft/optifine/mob/${rel}` : null;
  return {
    stem,
    modernDir,
    legacyDir,
    modernPropsPath: `${modernDir}/${stem}.properties`,
    legacyPropsPath: legacyDir ? `${legacyDir}/${stem}.properties` : null,
  };
}

export function formatNametagRule(pattern: string, mode: NametagMatchMode): string {
  const trimmed = pattern.trim();
  if (!trimmed) return '';
  if (mode === 'contains') return `ipattern:*${trimmed}*`;
  if (mode === 'regex') return `iregex:${trimmed}`;
  return trimmed;
}

export function generateRandomMobProperties(rules: MobVariantRule[]): string {
  const lines: string[] = [];
  rules.forEach((rule, idx) => {
    const n = idx + 1;
    lines.push(`textures.${n}=${Math.max(1, Math.round(rule.textureIndex))}`);
    if (rule.weight > 0) {
      lines.push(`weights.${n}=${Math.max(1, Math.round(rule.weight))}`);
    }
    const nameStr = formatNametagRule(rule.namePattern, rule.nameMode);
    if (nameStr) lines.push(`name.${n}=${nameStr}`);
    if (rule.biomes.trim()) lines.push(`biomes.${n}=${rule.biomes.trim()}`);
    if (rule.minY.trim() || rule.maxY.trim()) {
      const lo = rule.minY.trim() || '-64';
      const hi = rule.maxY.trim() || '320';
      lines.push(`heights.${n}=${lo}-${hi}`);
    }
    if (rule.baby === 'baby') lines.push(`baby.${n}=true`);
    else if (rule.baby === 'adult') lines.push(`baby.${n}=false`);
  });
  return lines.length > 0 ? `${lines.join('\n')}\n` : '';
}

export function parseRandomMobProperties(raw: string): MobVariantRule[] {
  const map = parsePropertiesMap(raw);
  const indices = new Set<number>();
  for (const k of map.keys()) {
    const m = k.match(/\.(?<n>\d+)$/);
    if (m?.groups?.n) indices.add(Number(m.groups.n));
  }
  const sorted = Array.from(indices).sort((a, b) => a - b);
  return sorted.map((n) => {
    const rawName = map.get(`name.${n}`) ?? '';
    let nameMode: NametagMatchMode = 'exact';
    let namePattern = rawName;
    if (rawName.startsWith('iregex:')) {
      nameMode = 'regex';
      namePattern = rawName.slice('iregex:'.length);
    } else if (rawName.startsWith('ipattern:*') && rawName.endsWith('*')) {
      nameMode = 'contains';
      namePattern = rawName.slice('ipattern:*'.length, -1);
    }
    const heightsRaw = map.get(`heights.${n}`) ?? '';
    const hMatch = heightsRaw.match(/^(-?\d+)-(-?\d+)$/);
    const babyRaw = map.get(`baby.${n}`)?.toLowerCase();
    const baby: 'any' | 'adult' | 'baby' =
      babyRaw === 'true' ? 'baby' : babyRaw === 'false' ? 'adult' : 'any';
    return {
      id: `rule-${n}`,
      textureIndex: Number(map.get(`textures.${n}`) ?? n + 1) || n + 1,
      weight: Number(map.get(`weights.${n}`) ?? 1) || 1,
      namePattern,
      nameMode,
      biomes: map.get(`biomes.${n}`) ?? '',
      minY: hMatch ? hMatch[1] : '',
      maxY: hMatch ? hMatch[2] : '',
      baby,
    };
  });
}

// ---------- Standalone Emissive Helpers ----------

export function getEmissiveOverlayPath(basePath: string, suffix = '_e'): string {
  const norm = basePath.replace(/\\/g, '/');
  if (!norm.toLowerCase().endsWith('.png')) return `${norm}${suffix}.png`;
  if (norm.toLowerCase().endsWith(`${suffix}.png`)) return norm;
  return `${norm.slice(0, -4)}${suffix}.png`;
}

/**
 * Extracts pixels brighter than `thresholdPercent` (0..100) from the user's real base RGBA buffer
 * into a transparent overlay buffer for standalone `_e.png` emissives.
 */
export function extractBrightestPixelsRgba(
  baseRgba: Uint8ClampedArray,
  width: number,
  height: number,
  thresholdPercent: number
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(width * height * 4);
  const thresh = Math.max(0, Math.min(255, (thresholdPercent / 100) * 255));
  for (let i = 0; i < width * height; i++) {
    const o = i * 4;
    const a = baseRgba[o + 3];
    if (a < 16) continue;
    const lum = 0.2126 * baseRgba[o] + 0.7152 * baseRgba[o + 1] + 0.0722 * baseRgba[o + 2];
    if (lum >= thresh) {
      out[o] = baseRgba[o];
      out[o + 1] = baseRgba[o + 1];
      out[o + 2] = baseRgba[o + 2];
      out[o + 3] = a;
    }
  }
  return out;
}

// ---------- Validation ----------

export function validateOptifineProperties(
  path: string,
  rawText: string,
  knownAssetPaths?: Set<string>
): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const norm = path.replace(/\\/g, '/');
  const lower = norm.toLowerCase();
  const dir = norm.slice(0, norm.lastIndexOf('/'));

  const lines = rawText.split(/\r?\n/);
  lines.forEach((line, idx) => {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#') || trimmed.startsWith('!')) return;
    if (!trimmed.includes('=') && !trimmed.includes(':')) {
      issues.push({
        id: `prop-syntax:${norm}:${idx + 1}`,
        path: norm,
        severity: 'error',
        code: 'invalid-properties',
        message: `Line ${idx + 1} is missing "=" separator: "${trimmed.slice(0, 48)}"`,
      });
    }
  });

  const map = parsePropertiesMap(rawText);

  if (lower.includes('/optifine/ctm/')) {
    const method = map.get('method');
    const validMethods = ['ctm_compact', 'ctm', 'horizontal', 'vertical', 'random', 'repeat', 'overlay', 'fixed', 'top'];
    if (method && !validMethods.includes(method)) {
      issues.push({
        id: `ctm-method:${norm}`,
        path: norm,
        severity: 'warning',
        code: 'invalid-properties',
        message: `Unknown CTM method "${method}".`,
      });
    }

    const tilesRaw = map.get('tiles');
    if (tilesRaw && knownAssetPaths && knownAssetPaths.size > 0) {
      const indices = expandTileRangeSpec(tilesRaw);
      const missing: number[] = [];
      for (const idx of indices) {
        const expected = `${dir}/${idx}.png`.toLowerCase();
        if (!knownAssetPaths.has(expected)) missing.push(idx);
      }
      if (missing.length > 0) {
        const preview = missing.slice(0, 8).join(', ') + (missing.length > 8 ? ` (+${missing.length - 8} more)` : '');
        issues.push({
          id: `ctm-missing-tiles:${norm}`,
          path: norm,
          severity: 'warning',
          code: 'invalid-properties',
          message: `Missing CTM tile PNGs: ${preview}.`,
        });
      }
    }
  }

  if (lower.includes('/optifine/random/') || lower.includes('/optifine/mob/')) {
    const stem = norm.slice(norm.lastIndexOf('/') + 1).replace(/\.properties$/i, '');
    for (const [key, val] of map.entries()) {
      const m = key.match(/^textures\.(\d+)$/);
      if (!m) continue;
      const n = m[1];
      const texIndices = val.split(/\s+/).filter(Boolean);
      const weightRaw = map.get(`weights.${n}`);
      if (weightRaw) {
        const wList = weightRaw.split(/\s+/).filter(Boolean);
        if (wList.length !== texIndices.length) {
          issues.push({
            id: `mob-weights:${norm}:${n}`,
            path: norm,
            severity: 'warning',
            code: 'invalid-properties',
            message: `Rule #${n}: weights.${n} count (${wList.length}) does not match textures.${n} count (${texIndices.length}).`,
          });
        }
      }
      if (knownAssetPaths && knownAssetPaths.size > 0) {
        for (const tIdx of texIndices) {
          if (!/^\d+$/.test(tIdx) || Number(tIdx) <= 1) continue;
          const expected = `${dir}/${stem}${tIdx}.png`.toLowerCase();
          if (!knownAssetPaths.has(expected)) {
            issues.push({
              id: `mob-missing-tex:${norm}:${tIdx}`,
              path: norm,
              severity: 'warning',
              code: 'missing-texture',
              message: `Missing mob variant texture "${stem}${tIdx}.png".`,
            });
          }
        }
      }
    }
  }

  return issues;
}

export function validateEmissiveAssets(
  assets: AssetEntry[],
  knownAssetPaths: Set<string>
): ValidationIssue[] {
  const hasAnyEmissiveOverlay = assets.some((a) => {
    const lower = a.path.replace(/\\/g, '/').toLowerCase();
    return lower.includes('/textures/') && lower.endsWith('_e.png');
  });
  if (hasAnyEmissiveOverlay && !knownAssetPaths.has(EMISSIVE_PROPERTIES_PATH.toLowerCase())) {
    return [
      {
        id: 'emissive-missing-props',
        path: EMISSIVE_PROPERTIES_PATH,
        severity: 'warning',
        code: 'invalid-properties',
        message: 'Found *_e.png emissive overlays, but assets/minecraft/optifine/emissive.properties (suffix.emissive=_e) is missing.',
      },
    ];
  }
  return [];
}
