export const PAINTING_STUDIO_PATH = '__studio__/paintings';

export const PAINTING_BACK_PATH = 'assets/minecraft/textures/painting/back.png';

export const WALL_BACKDROP_TEXTURES = {
  oakPlanks: 'assets/minecraft/textures/block/oak_planks.png',
  stoneBricks: 'assets/minecraft/textures/block/stone_bricks.png',
} as const;

export const PAINTING_SIZE_ORDER = [
  '1×1',
  '1×2',
  '2×1',
  '2×2',
  '3×3',
  '3×4',
  '4×2',
  '4×3',
  '4×4',
] as const;

export function isPaintingAssetPath(path: string): boolean {
  const norm = path.replace(/\\/g, '/');
  return /^assets\/minecraft\/textures\/painting\/[^/]+\.png$/i.test(norm);
}

function gcd(a: number, b: number): number {
  let x = Math.abs(Math.round(a));
  let y = Math.abs(Math.round(b));
  while (y !== 0) {
    const t = y;
    y = x % y;
    x = t;
  }
  return x || 1;
}

function snapPowerOfTwoFloor(n: number): number {
  if (n <= 16) return 16;
  let p = 16;
  while (p * 2 <= n) p *= 2;
  return p;
}

/**
 * Computes a painting's in-game block dimensions from its native pixel dimensions.
 * Vanilla Minecraft paintings use 16px per block (up to 64×64 = 4×4 blocks).
 * For HD packs without vanilla dimensions (`max > 80`), derives a clean unit
 * based on `gcd` / power-of-two sizing so block ratios remain accurate.
 */
export function computePaintingBlockSize(
  vanillaW: number,
  vanillaH: number
): { blocksW: number; blocksH: number; sizeKey: string } {
  const w = Math.max(1, Math.round(vanillaW));
  const h = Math.max(1, Math.round(vanillaH));

  let unit = 16;
  if (Math.max(w, h) > 80) {
    const g = gcd(w, h);
    if (g >= 16 && w / g <= 8 && h / g <= 8) {
      unit = g;
    } else {
      unit = snapPowerOfTwoFloor(Math.max(16, Math.round(Math.max(w, h) / 4)));
    }
  }

  const blocksW = Math.max(1, Math.round(w / unit));
  const blocksH = Math.max(1, Math.round(h / unit));
  return {
    blocksW,
    blocksH,
    sizeKey: `${blocksW}×${blocksH}`,
  };
}

export function computePaintingTargetDims(
  blocksW: number,
  blocksH: number,
  packResolution: number
): { width: number; height: number } {
  const res = Math.max(16, Math.round(packResolution));
  return {
    width: Math.max(1, Math.round(blocksW)) * res,
    height: Math.max(1, Math.round(blocksH)) * res,
  };
}

export function formatPaintingName(path: string): string {
  const file = path.replace(/\\/g, '/').split('/').pop() ?? path;
  const stem = file.replace(/\.png$/i, '');
  return stem
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export function comparePaintingSizes(a: string, b: string): number {
  const idxA = PAINTING_SIZE_ORDER.indexOf(a as (typeof PAINTING_SIZE_ORDER)[number]);
  const idxB = PAINTING_SIZE_ORDER.indexOf(b as (typeof PAINTING_SIZE_ORDER)[number]);
  if (idxA !== -1 && idxB !== -1) return idxA - idxB;
  if (idxA !== -1) return -1;
  if (idxB !== -1) return 1;
  return a.localeCompare(b);
}

let pendingPaintingPath: string | null = null;

export function setPendingPaintingPath(path: string): void {
  pendingPaintingPath = path;
}

export function consumePendingPaintingPath(): string | null {
  const val = pendingPaintingPath;
  pendingPaintingPath = null;
  return val;
}
