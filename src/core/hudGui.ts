import type { RgbaImage } from './panoramaSlicer';

export const HUD_GUI_STUDIO_PATH = '__studio__/hud-gui';

export type HudStudioTab = 'hud' | 'containers' | 'dark-mode';

export type HudElementGroup =
  | 'hotbar'
  | 'hearts'
  | 'armor'
  | 'hunger'
  | 'air'
  | 'xp'
  | 'crosshair'
  | 'bossbar';

export type HeartVariant =
  | 'normal'
  | 'poison'
  | 'wither'
  | 'frozen'
  | 'absorbing'
  | 'hardcore';

export type BossBarColor =
  | 'pink'
  | 'blue'
  | 'red'
  | 'green'
  | 'yellow'
  | 'purple'
  | 'white';

export type BossBarNotch =
  | 'none'
  | 'notched_6'
  | 'notched_10'
  | 'notched_12'
  | 'notched_20';

export const BOSS_BAR_COLORS: { id: BossBarColor; label: string; hex: string }[] = [
  { id: 'pink', label: 'Pink', hex: '#ec00b8' },
  { id: 'blue', label: 'Blue', hex: '#00b7ec' },
  { id: 'red', label: 'Red', hex: '#ec3500' },
  { id: 'green', label: 'Green', hex: '#1ce900' },
  { id: 'yellow', label: 'Yellow', hex: '#e9e900' },
  { id: 'purple', label: 'Purple', hex: '#7b00ec' },
  { id: 'white', label: 'White', hex: '#ececec' },
];

export const BOSS_BAR_NOTCHES: { id: BossBarNotch; label: string }[] = [
  { id: 'none', label: 'Solid' },
  { id: 'notched_6', label: '6 Notches' },
  { id: 'notched_10', label: '10 Notches' },
  { id: 'notched_12', label: '12 Notches' },
  { id: 'notched_20', label: '20 Notches' },
];

export const HEART_VARIANTS: { id: HeartVariant; label: string }[] = [
  { id: 'normal', label: 'Normal' },
  { id: 'poison', label: 'Poison' },
  { id: 'wither', label: 'Wither' },
  { id: 'frozen', label: 'Frozen' },
  { id: 'absorbing', label: 'Absorbing' },
  { id: 'hardcore', label: 'Hardcore' },
];

export const LEGACY_ATLAS_PATHS = {
  icons: 'assets/minecraft/textures/gui/icons.png',
  widgets: 'assets/minecraft/textures/gui/widgets.png',
  bars: 'assets/minecraft/textures/gui/bars.png',
} as const;

export const MODERN_HUD_SPRITES = {
  hotbar: 'assets/minecraft/textures/gui/sprites/hud/hotbar.png',
  hotbarSelection: 'assets/minecraft/textures/gui/sprites/hud/hotbar_selection.png',
  hotbarOffhandLeft: 'assets/minecraft/textures/gui/sprites/hud/hotbar_offhand_left.png',
  crosshair: 'assets/minecraft/textures/gui/sprites/hud/crosshair.png',
  armorEmpty: 'assets/minecraft/textures/gui/sprites/hud/armor_empty.png',
  armorHalf: 'assets/minecraft/textures/gui/sprites/hud/armor_half.png',
  armorFull: 'assets/minecraft/textures/gui/sprites/hud/armor_full.png',
  foodEmpty: 'assets/minecraft/textures/gui/sprites/hud/food_empty.png',
  foodHalf: 'assets/minecraft/textures/gui/sprites/hud/food_half.png',
  foodFull: 'assets/minecraft/textures/gui/sprites/hud/food_full.png',
  foodEmptyHunger: 'assets/minecraft/textures/gui/sprites/hud/food_empty_hunger.png',
  foodHalfHunger: 'assets/minecraft/textures/gui/sprites/hud/food_half_hunger.png',
  foodFullHunger: 'assets/minecraft/textures/gui/sprites/hud/food_full_hunger.png',
  air: 'assets/minecraft/textures/gui/sprites/hud/air.png',
  airBursting: 'assets/minecraft/textures/gui/sprites/hud/air_bursting.png',
  xpBackground: 'assets/minecraft/textures/gui/sprites/hud/experience_bar_background.png',
  xpProgress: 'assets/minecraft/textures/gui/sprites/hud/experience_bar_progress.png',
  heartContainer: 'assets/minecraft/textures/gui/sprites/hud/heart/container.png',
  heartContainerHardcore: 'assets/minecraft/textures/gui/sprites/hud/heart/container_hardcore.png',
  heartFull: 'assets/minecraft/textures/gui/sprites/hud/heart/full.png',
  heartHalf: 'assets/minecraft/textures/gui/sprites/hud/heart/half.png',
  heartFullHardcore: 'assets/minecraft/textures/gui/sprites/hud/heart/hardcore_full.png',
  heartHalfHardcore: 'assets/minecraft/textures/gui/sprites/hud/heart/hardcore_half.png',
  heartFullPoison: 'assets/minecraft/textures/gui/sprites/hud/heart/poisoned_full.png',
  heartHalfPoison: 'assets/minecraft/textures/gui/sprites/hud/heart/poisoned_half.png',
  heartFullWither: 'assets/minecraft/textures/gui/sprites/hud/heart/withered_full.png',
  heartHalfWither: 'assets/minecraft/textures/gui/sprites/hud/heart/withered_half.png',
  heartFullFrozen: 'assets/minecraft/textures/gui/sprites/hud/heart/frozen_full.png',
  heartHalfFrozen: 'assets/minecraft/textures/gui/sprites/hud/heart/frozen_half.png',
  heartFullAbsorbing: 'assets/minecraft/textures/gui/sprites/hud/heart/absorbing_full.png',
  heartHalfAbsorbing: 'assets/minecraft/textures/gui/sprites/hud/heart/absorbing_half.png',
} as const;

export function getBossBarPaths(color: BossBarColor, notch: BossBarNotch): {
  bg: string;
  progress: string;
  notchBg: string | null;
  notchProgress: string | null;
} {
  return {
    bg: `assets/minecraft/textures/gui/sprites/boss_bar/${color}_background.png`,
    progress: `assets/minecraft/textures/gui/sprites/boss_bar/${color}_progress.png`,
    notchBg: notch === 'none' ? null : `assets/minecraft/textures/gui/sprites/boss_bar/${notch}_background.png`,
    notchProgress: notch === 'none' ? null : `assets/minecraft/textures/gui/sprites/boss_bar/${notch}_progress.png`,
  };
}

export function getHeartPaths(variant: HeartVariant): { container: string; full: string; half: string } {
  switch (variant) {
    case 'poison':
      return {
        container: MODERN_HUD_SPRITES.heartContainer,
        full: MODERN_HUD_SPRITES.heartFullPoison,
        half: MODERN_HUD_SPRITES.heartHalfPoison,
      };
    case 'wither':
      return {
        container: MODERN_HUD_SPRITES.heartContainer,
        full: MODERN_HUD_SPRITES.heartFullWither,
        half: MODERN_HUD_SPRITES.heartHalfWither,
      };
    case 'frozen':
      return {
        container: MODERN_HUD_SPRITES.heartContainer,
        full: MODERN_HUD_SPRITES.heartFullFrozen,
        half: MODERN_HUD_SPRITES.heartHalfFrozen,
      };
    case 'absorbing':
      return {
        container: MODERN_HUD_SPRITES.heartContainer,
        full: MODERN_HUD_SPRITES.heartFullAbsorbing,
        half: MODERN_HUD_SPRITES.heartHalfAbsorbing,
      };
    case 'hardcore':
      return {
        container: MODERN_HUD_SPRITES.heartContainerHardcore,
        full: MODERN_HUD_SPRITES.heartFullHardcore,
        half: MODERN_HUD_SPRITES.heartHalfHardcore,
      };
    default:
      return {
        container: MODERN_HUD_SPRITES.heartContainer,
        full: MODERN_HUD_SPRITES.heartFull,
        half: MODERN_HUD_SPRITES.heartHalf,
      };
  }
}

export interface AtlasSliceRect {
  atlas: 'icons' | 'widgets' | 'bars';
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Legacy `<1.20.2` atlas slice coordinates on a canonical 256×256 sheet.
 * Scaled proportionally by `atlasWidth / 256` for HD resource packs.
 */
export const LEGACY_ATLAS_SLICES: Record<string, AtlasSliceRect> = {
  [MODERN_HUD_SPRITES.hotbar]: { atlas: 'widgets', x: 0, y: 0, w: 182, h: 22 },
  [MODERN_HUD_SPRITES.hotbarSelection]: { atlas: 'widgets', x: 0, y: 22, w: 24, h: 24 },
  [MODERN_HUD_SPRITES.hotbarOffhandLeft]: { atlas: 'widgets', x: 24, y: 22, w: 29, h: 24 },
  [MODERN_HUD_SPRITES.crosshair]: { atlas: 'icons', x: 0, y: 0, w: 15, h: 15 },
  [MODERN_HUD_SPRITES.armorEmpty]: { atlas: 'icons', x: 16, y: 9, w: 9, h: 9 },
  [MODERN_HUD_SPRITES.armorHalf]: { atlas: 'icons', x: 25, y: 9, w: 9, h: 9 },
  [MODERN_HUD_SPRITES.armorFull]: { atlas: 'icons', x: 34, y: 9, w: 9, h: 9 },
  [MODERN_HUD_SPRITES.heartContainer]: { atlas: 'icons', x: 16, y: 0, w: 9, h: 9 },
  [MODERN_HUD_SPRITES.heartContainerHardcore]: { atlas: 'icons', x: 16, y: 45, w: 9, h: 9 },
  [MODERN_HUD_SPRITES.heartFull]: { atlas: 'icons', x: 52, y: 0, w: 9, h: 9 },
  [MODERN_HUD_SPRITES.heartHalf]: { atlas: 'icons', x: 61, y: 0, w: 9, h: 9 },
  [MODERN_HUD_SPRITES.heartFullHardcore]: { atlas: 'icons', x: 52, y: 45, w: 9, h: 9 },
  [MODERN_HUD_SPRITES.heartHalfHardcore]: { atlas: 'icons', x: 61, y: 45, w: 9, h: 9 },
  [MODERN_HUD_SPRITES.heartFullPoison]: { atlas: 'icons', x: 88, y: 0, w: 9, h: 9 },
  [MODERN_HUD_SPRITES.heartHalfPoison]: { atlas: 'icons', x: 97, y: 0, w: 9, h: 9 },
  [MODERN_HUD_SPRITES.heartFullWither]: { atlas: 'icons', x: 124, y: 0, w: 9, h: 9 },
  [MODERN_HUD_SPRITES.heartHalfWither]: { atlas: 'icons', x: 133, y: 0, w: 9, h: 9 },
  [MODERN_HUD_SPRITES.heartFullFrozen]: { atlas: 'icons', x: 160, y: 0, w: 9, h: 9 },
  [MODERN_HUD_SPRITES.heartHalfFrozen]: { atlas: 'icons', x: 169, y: 0, w: 9, h: 9 },
  [MODERN_HUD_SPRITES.heartFullAbsorbing]: { atlas: 'icons', x: 160, y: 0, w: 9, h: 9 },
  [MODERN_HUD_SPRITES.heartHalfAbsorbing]: { atlas: 'icons', x: 169, y: 0, w: 9, h: 9 },
  [MODERN_HUD_SPRITES.foodEmpty]: { atlas: 'icons', x: 16, y: 27, w: 9, h: 9 },
  [MODERN_HUD_SPRITES.foodFull]: { atlas: 'icons', x: 52, y: 27, w: 9, h: 9 },
  [MODERN_HUD_SPRITES.foodHalf]: { atlas: 'icons', x: 61, y: 27, w: 9, h: 9 },
  [MODERN_HUD_SPRITES.foodEmptyHunger]: { atlas: 'icons', x: 133, y: 27, w: 9, h: 9 },
  [MODERN_HUD_SPRITES.foodFullHunger]: { atlas: 'icons', x: 88, y: 27, w: 9, h: 9 },
  [MODERN_HUD_SPRITES.foodHalfHunger]: { atlas: 'icons', x: 97, y: 27, w: 9, h: 9 },
  [MODERN_HUD_SPRITES.air]: { atlas: 'icons', x: 16, y: 18, w: 9, h: 9 },
  [MODERN_HUD_SPRITES.airBursting]: { atlas: 'icons', x: 25, y: 18, w: 9, h: 9 },
  [MODERN_HUD_SPRITES.xpBackground]: { atlas: 'icons', x: 0, y: 64, w: 182, h: 5 },
  [MODERN_HUD_SPRITES.xpProgress]: { atlas: 'icons', x: 0, y: 69, w: 182, h: 5 },
};

export function getLegacyBossBarSlice(color: BossBarColor, notch: BossBarNotch): {
  bg: AtlasSliceRect;
  progress: AtlasSliceRect;
  notchBg: AtlasSliceRect | null;
  notchProgress: AtlasSliceRect | null;
} {
  const colorOrder: BossBarColor[] = ['pink', 'blue', 'red', 'green', 'yellow', 'purple', 'white'];
  const cIdx = Math.max(0, colorOrder.indexOf(color));
  const notchMap: Record<BossBarNotch, number | null> = {
    none: null,
    notched_6: 0,
    notched_10: 1,
    notched_12: 2,
    notched_20: 3,
  };
  const nIdx = notchMap[notch];
  return {
    bg: { atlas: 'bars', x: 0, y: cIdx * 10, w: 182, h: 5 },
    progress: { atlas: 'bars', x: 0, y: cIdx * 10 + 5, w: 182, h: 5 },
    notchBg: nIdx === null ? null : { atlas: 'bars', x: 0, y: 80 + nIdx * 20, w: 182, h: 5 },
    notchProgress: nIdx === null ? null : { atlas: 'bars', x: 0, y: 85 + nIdx * 20, w: 182, h: 5 },
  };
}

export function scaleAtlasRect(rect: AtlasSliceRect, atlasWidth: number): {
  x: number;
  y: number;
  w: number;
  h: number;
} {
  const scale = atlasWidth / 256;
  return {
    x: Math.round(rect.x * scale),
    y: Math.round(rect.y * scale),
    w: Math.max(1, Math.round(rect.w * scale)),
    h: Math.max(1, Math.round(rect.h * scale)),
  };
}

/**
 * Extracts a rectangular sub-image with straight-alpha RGBA bytes preserved verbatim.
 */
export function sliceRgbaRegion(
  atlas: RgbaImage,
  rx: number,
  ry: number,
  rw: number,
  rh: number
): RgbaImage {
  const sx0 = Math.max(0, Math.min(atlas.width - 1, Math.round(rx)));
  const sy0 = Math.max(0, Math.min(atlas.height - 1, Math.round(ry)));
  const w = Math.max(1, Math.min(atlas.width - sx0, Math.round(rw)));
  const h = Math.max(1, Math.min(atlas.height - sy0, Math.round(rh)));
  const out = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    const srcStart = ((sy0 + y) * atlas.width + sx0) * 4;
    const dstStart = y * w * 4;
    out.set(atlas.data.subarray(srcStart, srcStart + w * 4), dstStart);
  }
  return { width: w, height: h, data: out };
}

/**
 * Writes a rectangular RGBA patch back into an atlas buffer without mutating the source.
 */
export function writeRgbaRegion(
  atlas: RgbaImage,
  patch: RgbaImage,
  dx: number,
  dy: number
): RgbaImage {
  const outData = new Uint8ClampedArray(atlas.data);
  const x0 = Math.round(dx);
  const y0 = Math.round(dy);
  for (let y = 0; y < patch.height; y++) {
    const ty = y0 + y;
    if (ty < 0 || ty >= atlas.height) continue;
    for (let x = 0; x < patch.width; x++) {
      const tx = x0 + x;
      if (tx < 0 || tx >= atlas.width) continue;
      const srcIdx = (y * patch.width + x) * 4;
      const dstIdx = (ty * atlas.width + tx) * 4;
      outData[dstIdx] = patch.data[srcIdx];
      outData[dstIdx + 1] = patch.data[srcIdx + 1];
      outData[dstIdx + 2] = patch.data[srcIdx + 2];
      outData[dstIdx + 3] = patch.data[srcIdx + 3];
    }
  }
  return { width: atlas.width, height: atlas.height, data: outData };
}

export interface SafeZoneBox {
  x: number;
  y: number;
  w: number;
  h: number;
  label: string;
  kind: 'slot' | 'label' | 'indicator';
}

export interface ContainerScreenMeta {
  id: string;
  label: string;
  path: string;
  width: number;
  height: number;
  zones: SafeZoneBox[];
}

function slotGrid(x: number, y: number, cols: number, rows: number, label: string): SafeZoneBox[] {
  const boxes: SafeZoneBox[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      boxes.push({
        x: x + c * 18,
        y: y + r * 18,
        w: 18,
        h: 18,
        label: r === 0 && c === 0 ? label : '',
        kind: 'slot',
      });
    }
  }
  return boxes;
}

function playerInvZones(invY: number): SafeZoneBox[] {
  return [
    { x: 7, y: invY - 12, w: 68, h: 10, label: 'Inventory', kind: 'label' },
    ...slotGrid(7, invY, 9, 3, 'Main Inv'),
    ...slotGrid(7, invY + 58, 9, 1, 'Hotbar'),
  ];
}

export const CONTAINER_SCREENS: ContainerScreenMeta[] = [
  {
    id: 'inventory',
    label: 'Inventory',
    path: 'assets/minecraft/textures/gui/container/inventory.png',
    width: 176,
    height: 166,
    zones: [
      ...slotGrid(7, 7, 1, 4, 'Armor'),
      { x: 25, y: 7, w: 52, h: 72, label: 'Player', kind: 'indicator' },
      ...slotGrid(76, 61, 1, 1, 'Offhand'),
      { x: 97, y: 5, w: 48, h: 10, label: 'Crafting', kind: 'label' },
      ...slotGrid(97, 17, 2, 2, 'Craft 2×2'),
      { x: 134, y: 26, w: 18, h: 18, label: 'Arrow', kind: 'indicator' },
      ...slotGrid(153, 27, 1, 1, 'Out'),
      ...playerInvZones(83),
    ],
  },
  {
    id: 'crafting_table',
    label: 'Crafting Table',
    path: 'assets/minecraft/textures/gui/container/crafting_table.png',
    width: 176,
    height: 166,
    zones: [
      { x: 28, y: 5, w: 52, h: 10, label: 'Crafting', kind: 'label' },
      ...slotGrid(29, 16, 3, 3, '3×3 Grid'),
      { x: 89, y: 34, w: 24, h: 17, label: 'Arrow', kind: 'indicator' },
      ...slotGrid(123, 34, 1, 1, 'Result'),
      ...playerInvZones(83),
    ],
  },
  {
    id: 'generic_54',
    label: 'Chest (Large)',
    path: 'assets/minecraft/textures/gui/container/generic_54.png',
    width: 176,
    height: 222,
    zones: [
      { x: 7, y: 5, w: 68, h: 10, label: 'Chest', kind: 'label' },
      ...slotGrid(7, 17, 9, 6, '54 Slots'),
      ...playerInvZones(139),
    ],
  },
  {
    id: 'furnace',
    label: 'Furnace',
    path: 'assets/minecraft/textures/gui/container/furnace.png',
    width: 176,
    height: 166,
    zones: [
      { x: 64, y: 5, w: 48, h: 10, label: 'Furnace', kind: 'label' },
      ...slotGrid(55, 16, 1, 1, 'Input'),
      { x: 56, y: 36, w: 14, h: 14, label: 'Flame', kind: 'indicator' },
      ...slotGrid(55, 52, 1, 1, 'Fuel'),
      { x: 79, y: 34, w: 24, h: 17, label: 'Progress', kind: 'indicator' },
      ...slotGrid(115, 34, 1, 1, 'Out'),
      ...playerInvZones(83),
    ],
  },
  {
    id: 'blast_furnace',
    label: 'Blast Furnace',
    path: 'assets/minecraft/textures/gui/container/blast_furnace.png',
    width: 176,
    height: 166,
    zones: [
      { x: 52, y: 5, w: 72, h: 10, label: 'Blast Furnace', kind: 'label' },
      ...slotGrid(55, 16, 1, 1, 'Input'),
      { x: 56, y: 36, w: 14, h: 14, label: 'Flame', kind: 'indicator' },
      ...slotGrid(55, 52, 1, 1, 'Fuel'),
      { x: 79, y: 34, w: 24, h: 17, label: 'Progress', kind: 'indicator' },
      ...slotGrid(115, 34, 1, 1, 'Out'),
      ...playerInvZones(83),
    ],
  },
  {
    id: 'anvil',
    label: 'Anvil',
    path: 'assets/minecraft/textures/gui/container/anvil.png',
    width: 176,
    height: 166,
    zones: [
      { x: 59, y: 5, w: 74, h: 10, label: 'Repair & Name', kind: 'label' },
      { x: 59, y: 20, w: 110, h: 16, label: 'Name Input', kind: 'indicator' },
      ...slotGrid(26, 46, 1, 1, 'Item'),
      { x: 50, y: 47, w: 13, h: 13, label: '+', kind: 'indicator' },
      ...slotGrid(75, 46, 1, 1, 'Add'),
      { x: 99, y: 45, w: 28, h: 21, label: 'Arrow', kind: 'indicator' },
      ...slotGrid(133, 46, 1, 1, 'Out'),
      ...playerInvZones(83),
    ],
  },
  {
    id: 'enchanting_table',
    label: 'Enchanting Table',
    path: 'assets/minecraft/textures/gui/container/enchanting_table.png',
    width: 176,
    height: 166,
    zones: [
      { x: 11, y: 4, w: 56, h: 10, label: 'Enchant', kind: 'label' },
      ...slotGrid(14, 46, 1, 1, 'Item'),
      ...slotGrid(34, 46, 1, 1, 'Lapis'),
      { x: 60, y: 14, w: 108, h: 19, label: 'Option 1', kind: 'indicator' },
      { x: 60, y: 33, w: 108, h: 19, label: 'Option 2', kind: 'indicator' },
      { x: 60, y: 52, w: 108, h: 19, label: 'Option 3', kind: 'indicator' },
      ...playerInvZones(83),
    ],
  },
  {
    id: 'brewing_stand',
    label: 'Brewing Stand',
    path: 'assets/minecraft/textures/gui/container/brewing_stand.png',
    width: 176,
    height: 166,
    zones: [
      { x: 54, y: 5, w: 68, h: 10, label: 'Brewing', kind: 'label' },
      ...slotGrid(16, 16, 1, 1, 'Fuel'),
      ...slotGrid(78, 16, 1, 1, 'Top'),
      { x: 97, y: 16, w: 9, h: 28, label: 'Brew', kind: 'indicator' },
      { x: 63, y: 14, w: 12, h: 29, label: 'Bubbles', kind: 'indicator' },
      ...slotGrid(55, 50, 1, 1, 'B1'),
      ...slotGrid(78, 57, 1, 1, 'B2'),
      ...slotGrid(101, 50, 1, 1, 'B3'),
      ...playerInvZones(83),
    ],
  },
  {
    id: 'beacon',
    label: 'Beacon',
    path: 'assets/minecraft/textures/gui/container/beacon.png',
    width: 230,
    height: 219,
    zones: [
      { x: 42, y: 7, w: 64, h: 10, label: 'Primary', kind: 'label' },
      { x: 132, y: 7, w: 64, h: 10, label: 'Secondary', kind: 'label' },
      { x: 24, y: 20, w: 92, h: 80, label: 'Powers I–III', kind: 'indicator' },
      { x: 134, y: 40, w: 64, h: 48, label: 'Tier IV', kind: 'indicator' },
      ...slotGrid(135, 109, 1, 1, 'Pay'),
      { x: 164, y: 107, w: 22, h: 22, label: 'OK', kind: 'indicator' },
      { x: 190, y: 107, w: 22, h: 22, label: 'X', kind: 'indicator' },
      ...slotGrid(35, 136, 9, 3, 'Main Inv'),
      ...slotGrid(35, 194, 9, 1, 'Hotbar'),
    ],
  },
  {
    id: 'hopper',
    label: 'Hopper',
    path: 'assets/minecraft/textures/gui/container/hopper.png',
    width: 176,
    height: 133,
    zones: [
      { x: 7, y: 5, w: 56, h: 10, label: 'Hopper', kind: 'label' },
      ...slotGrid(43, 19, 5, 1, '5 Slots'),
      ...playerInvZones(50),
    ],
  },
  {
    id: 'shulker_box',
    label: 'Shulker Box',
    path: 'assets/minecraft/textures/gui/container/shulker_box.png',
    width: 176,
    height: 166,
    zones: [
      { x: 7, y: 5, w: 68, h: 10, label: 'Shulker Box', kind: 'label' },
      ...slotGrid(7, 17, 9, 3, '27 Slots'),
      ...playerInvZones(83),
    ],
  },
];

export interface NineSliceSpriteOption {
  label: string;
  path: string;
}

export const NINE_SLICE_SPRITES: NineSliceSpriteOption[] = [
  { label: 'Button (Normal)', path: 'assets/minecraft/textures/gui/sprites/widget/button.png' },
  { label: 'Button (Highlighted)', path: 'assets/minecraft/textures/gui/sprites/widget/button_highlighted.png' },
  { label: 'Button (Disabled)', path: 'assets/minecraft/textures/gui/sprites/widget/button_disabled.png' },
  { label: 'Slot', path: 'assets/minecraft/textures/gui/sprites/container/slot.png' },
  { label: 'Scroller', path: 'assets/minecraft/textures/gui/sprites/widget/scroller.png' },
  { label: 'Scroller Background', path: 'assets/minecraft/textures/gui/sprites/widget/scroller_background.png' },
  { label: 'Tooltip Background', path: 'assets/minecraft/textures/gui/sprites/tooltip/background.png' },
  { label: 'Tooltip Frame', path: 'assets/minecraft/textures/gui/sprites/tooltip/frame.png' },
  { label: 'Tab Selected', path: 'assets/minecraft/textures/gui/sprites/widget/tab_selected.png' },
  { label: 'Tab Unselected', path: 'assets/minecraft/textures/gui/sprites/widget/tab.png' },
];

export interface NineSliceConfig {
  width: number;
  height: number;
  border: { left: number; top: number; right: number; bottom: number };
  stretchInner?: boolean;
}

export function parseNineSliceMcmeta(
  rawJson: string | null,
  fallbackW = 200,
  fallbackH = 20
): NineSliceConfig {
  const def: NineSliceConfig = {
    width: fallbackW,
    height: fallbackH,
    border: { left: 4, top: 4, right: 4, bottom: 4 },
    stretchInner: false,
  };
  if (!rawJson) return def;
  try {
    const parsed = JSON.parse(rawJson);
    const scaling = parsed?.gui?.scaling;
    if (!scaling || scaling.type !== 'nine_slice') return def;
    const width = Math.max(1, Number(scaling.width) || fallbackW);
    const height = Math.max(1, Number(scaling.height) || fallbackH);
    const b = scaling.border;
    let border = { left: 4, top: 4, right: 4, bottom: 4 };
    if (typeof b === 'number' && Number.isFinite(b)) {
      const v = Math.max(0, Math.round(b));
      border = { left: v, top: v, right: v, bottom: v };
    } else if (b && typeof b === 'object') {
      border = {
        left: Math.max(0, Math.round(Number(b.left) || 0)),
        top: Math.max(0, Math.round(Number(b.top) || 0)),
        right: Math.max(0, Math.round(Number(b.right) || 0)),
        bottom: Math.max(0, Math.round(Number(b.bottom) || 0)),
      };
    }
    return {
      width,
      height,
      border,
      stretchInner: Boolean(scaling.stretch_inner),
    };
  } catch {
    return def;
  }
}

export function buildNineSliceMcmeta(
  existingJson: string | null,
  config: NineSliceConfig
): string {
  let base: Record<string, unknown> = {};
  if (existingJson) {
    try {
      const parsed = JSON.parse(existingJson);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        base = parsed;
      }
    } catch {
      base = {};
    }
  }
  const { left, top, right, bottom } = config.border;
  const uniform = left === top && top === right && right === bottom;
  const existingGui =
    base.gui && typeof base.gui === 'object' && !Array.isArray(base.gui)
      ? (base.gui as Record<string, unknown>)
      : {};
  const scaling: Record<string, unknown> = {
    type: 'nine_slice',
    width: Math.max(1, Math.round(config.width)),
    height: Math.max(1, Math.round(config.height)),
    border: uniform
      ? Math.max(0, Math.round(left))
      : {
          left: Math.max(0, Math.round(left)),
          top: Math.max(0, Math.round(top)),
          right: Math.max(0, Math.round(right)),
          bottom: Math.max(0, Math.round(bottom)),
        },
  };
  if (config.stretchInner) {
    scaling.stretch_inner = true;
  }
  return JSON.stringify(
    {
      ...base,
      gui: {
        ...existingGui,
        scaling,
      },
    },
    null,
    2
  );
}

export function isHudGuiAssetPath(path: string): boolean {
  const lower = path.replace(/\\/g, '/').toLowerCase();
  if (!lower.endsWith('.png')) return false;
  if (lower.includes('assets/minecraft/textures/gui/title/')) return false;
  return (
    lower.includes('assets/minecraft/textures/gui/sprites/hud/') ||
    lower.includes('assets/minecraft/textures/gui/sprites/boss_bar/') ||
    lower.includes('assets/minecraft/textures/gui/sprites/widget/') ||
    lower.includes('assets/minecraft/textures/gui/sprites/container/') ||
    lower.includes('assets/minecraft/textures/gui/sprites/tooltip/') ||
    lower.includes('assets/minecraft/textures/gui/container/') ||
    lower === LEGACY_ATLAS_PATHS.icons ||
    lower === LEGACY_ATLAS_PATHS.widgets ||
    lower === LEGACY_ATLAS_PATHS.bars
  );
}

export function getHudGuiTabForPath(path: string): HudStudioTab {
  const lower = path.replace(/\\/g, '/').toLowerCase();
  if (
    lower.includes('/container/') ||
    lower.includes('/widget/') ||
    lower.includes('/tooltip/')
  ) {
    return 'containers';
  }
  return 'hud';
}

let pendingHudGuiTab: HudStudioTab | null = null;

export function setPendingHudGuiTab(tab: HudStudioTab): void {
  pendingHudGuiTab = tab;
}

export function consumePendingHudGuiTab(): HudStudioTab | null {
  const val = pendingHudGuiTab;
  pendingHudGuiTab = null;
  return val;
}
