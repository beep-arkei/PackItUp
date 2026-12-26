/**
 * Pure data definitions, 7x7 scene layouts, multi-face block texture mappings,
 * time-of-day lighting presets, and Minecraft biome colormap sampling helpers
 * for the Mini Biome Diorama Preview.
 *
 * Zero React/DOM dependencies and zero hardcoded/mock textures.
 */

import type { EntityRigId } from './entityRigs';

export const BIOME_DIORAMA_STUDIO_PATH = '__packitup__:biome-diorama';

export type DioramaPresetId = 'overworld' | 'cave' | 'nether';
export type DioramaTimeOfDay = 'noon' | 'sunset' | 'night' | 'pitch-black';
export type DioramaBiomeId =
  | 'plains'
  | 'forest'
  | 'desert'
  | 'swamp'
  | 'taiga'
  | 'jungle'
  | 'badlands'
  | 'cherry-grove';
export type DioramaMobId = 'creeper' | 'cow' | 'pig' | 'sheep' | 'wolf' | 'none';
export type DioramaBlockKind = 'cube' | 'cross' | 'torch' | 'lantern' | 'fluid' | 'chest';

export interface DioramaLightDef {
  color: string;
  intensity: number;
  distance: number;
}

export interface DioramaBlockPlacement {
  slotId: string;
  x: number;
  y: number;
  z: number;
  blockId: string;
  kind: DioramaBlockKind;
  tint?: 'grass' | 'foliage' | 'water';
  emitsLight?: DioramaLightDef;
}

export interface DioramaBlockFaces {
  top: string;
  bottom: string;
  north: string;
  south: string;
  east: string;
  west: string;
  sideOverlay?: string;
  primaryPath: string;
  topTint?: 'grass' | 'foliage';
  overlayTint?: 'grass' | 'foliage';
  allTint?: 'grass' | 'foliage' | 'water';
  /** Optional fallback texture path for pre-1.20.3 packs (e.g. grass.png vs short_grass.png). */
  fallbackPaths?: string[];
}

export interface DioramaPresetMeta {
  id: DioramaPresetId;
  label: string;
  shortLabel: string;
  description: string;
}

export const DIORAMA_PRESETS: DioramaPresetMeta[] = [
  {
    id: 'overworld',
    label: 'Overworld Meadow',
    shortLabel: 'Overworld',
    description: 'Grass meadow, subterranean ore cutaway, oak tree, shelter, chest, torch, water pool, and mob.',
  },
  {
    id: 'cave',
    label: 'Underground Cave',
    shortLabel: 'Cave & Mine',
    description: 'Deepslate & tuff cavern with major ores, mineshaft support beam, torch, lantern, and lava pool.',
  },
  {
    id: 'nether',
    label: 'Nether Outpost',
    shortLabel: 'Nether',
    description: 'Netherrack, basalt, blackstone, crimson nylium, soul sand, nether bricks arch, glowstone, and lava.',
  },
];

export interface DioramaTimePreset {
  id: DioramaTimeOfDay;
  label: string;
  skyHex: string;
  ambientIntensity: number;
  ambientColor: string;
  sunIntensity: number;
  sunColor: string;
  sunPos: [number, number, number];
  hemiSky: string;
  hemiGround: string;
  hemiIntensity: number;
  blockLightScale: number;
  fluidEmissiveBoost: number;
}

export const TIME_OF_DAY_PRESETS: DioramaTimePreset[] = [
  {
    id: 'noon',
    label: 'Noon',
    skyHex: '#151821',
    ambientIntensity: 0.72,
    ambientColor: '#ffffff',
    sunIntensity: 1.35,
    sunColor: '#fff9ee',
    sunPos: [8, 12, 6],
    hemiSky: '#c7dcff',
    hemiGround: '#3a342c',
    hemiIntensity: 0.45,
    blockLightScale: 0.15,
    fluidEmissiveBoost: 0.85,
  },
  {
    id: 'sunset',
    label: 'Sunset',
    skyHex: '#1e1418',
    ambientIntensity: 0.46,
    ambientColor: '#ffd4b0',
    sunIntensity: 1.2,
    sunColor: '#ff9452',
    sunPos: [-10, 4.5, 6],
    hemiSky: '#ffaa75',
    hemiGround: '#241a24',
    hemiIntensity: 0.35,
    blockLightScale: 0.75,
    fluidEmissiveBoost: 1.0,
  },
  {
    id: 'night',
    label: 'Night',
    skyHex: '#0b0d14',
    ambientIntensity: 0.2,
    ambientColor: '#8ba4d6',
    sunIntensity: 0.3,
    sunColor: '#6d84b8',
    sunPos: [-7, 9, -6],
    hemiSky: '#3b4f78',
    hemiGround: '#101218',
    hemiIntensity: 0.22,
    blockLightScale: 1.45,
    fluidEmissiveBoost: 1.15,
  },
  {
    id: 'pitch-black',
    label: 'Pitch Black',
    skyHex: '#050507',
    ambientIntensity: 0.02,
    ambientColor: '#ffffff',
    sunIntensity: 0.0,
    sunColor: '#000000',
    sunPos: [0, 10, 0],
    hemiSky: '#000000',
    hemiGround: '#000000',
    hemiIntensity: 0.0,
    blockLightScale: 0.35,
    fluidEmissiveBoost: 1.2,
  },
];

export interface DioramaBiomePreset {
  id: DioramaBiomeId;
  label: string;
  temp: number;
  rain: number;
  waterHex: string;
  grassFallbackRgb: [number, number, number];
  foliageFallbackRgb: [number, number, number];
}

export const BIOME_TINT_PRESETS: DioramaBiomePreset[] = [
  {
    id: 'plains',
    label: 'Plains',
    temp: 0.8,
    rain: 0.4,
    waterHex: '#3f76e4',
    grassFallbackRgb: [145, 189, 89],
    foliageFallbackRgb: [119, 171, 47],
  },
  {
    id: 'forest',
    label: 'Forest',
    temp: 0.7,
    rain: 0.8,
    waterHex: '#3f76e4',
    grassFallbackRgb: [121, 192, 90],
    foliageFallbackRgb: [89, 174, 48],
  },
  {
    id: 'desert',
    label: 'Desert',
    temp: 1.0,
    rain: 0.0,
    waterHex: '#32a598',
    grassFallbackRgb: [191, 183, 85],
    foliageFallbackRgb: [174, 164, 42],
  },
  {
    id: 'swamp',
    label: 'Swamp',
    temp: 0.8,
    rain: 0.9,
    waterHex: '#617b64',
    grassFallbackRgb: [106, 112, 57],
    foliageFallbackRgb: [106, 112, 57],
  },
  {
    id: 'taiga',
    label: 'Taiga',
    temp: 0.25,
    rain: 0.8,
    waterHex: '#287082',
    grassFallbackRgb: [134, 183, 131],
    foliageFallbackRgb: [104, 165, 95],
  },
  {
    id: 'jungle',
    label: 'Jungle',
    temp: 0.95,
    rain: 0.9,
    waterHex: '#14a2c5',
    grassFallbackRgb: [89, 201, 60],
    foliageFallbackRgb: [48, 187, 11],
  },
  {
    id: 'badlands',
    label: 'Badlands',
    temp: 1.0,
    rain: 0.0,
    waterHex: '#4e7f81',
    grassFallbackRgb: [144, 129, 77],
    foliageFallbackRgb: [158, 129, 77],
  },
  {
    id: 'cherry-grove',
    label: 'Cherry Grove',
    temp: 0.5,
    rain: 0.8,
    waterHex: '#5db7ef',
    grassFallbackRgb: [182, 219, 97],
    foliageFallbackRgb: [182, 219, 97],
  },
];

export interface DioramaMobOption {
  id: DioramaMobId;
  label: string;
  rigId: EntityRigId;
  candidateTextures: string[];
  targetHeightBlocks: number;
}

export const DIORAMA_MOB_OPTIONS: DioramaMobOption[] = [
  {
    id: 'creeper',
    label: 'Creeper',
    rigId: 'creeper',
    candidateTextures: ['assets/minecraft/textures/entity/creeper/creeper.png'],
    targetHeightBlocks: 1.65,
  },
  {
    id: 'cow',
    label: 'Cow',
    rigId: 'cow_64',
    candidateTextures: [
      'assets/minecraft/textures/entity/cow/cow_temperate.png',
      'assets/minecraft/textures/entity/cow/cow.png',
    ],
    targetHeightBlocks: 1.38,
  },
  {
    id: 'pig',
    label: 'Pig',
    rigId: 'pig',
    candidateTextures: [
      'assets/minecraft/textures/entity/pig/pig_temperate.png',
      'assets/minecraft/textures/entity/pig/pig.png',
    ],
    targetHeightBlocks: 0.92,
  },
  {
    id: 'sheep',
    label: 'Sheep',
    rigId: 'sheep',
    candidateTextures: ['assets/minecraft/textures/entity/sheep/sheep.png'],
    targetHeightBlocks: 1.25,
  },
  {
    id: 'wolf',
    label: 'Wolf',
    rigId: 'wolf',
    candidateTextures: ['assets/minecraft/textures/entity/wolf/wolf.png'],
    targetHeightBlocks: 0.85,
  },
  {
    id: 'none',
    label: 'None',
    rigId: 'generic_box',
    candidateTextures: [],
    targetHeightBlocks: 1,
  },
];

/**
 * Resolves a mob's effective rigId given the loaded texture dimensions (legacy 64x32 cow vs modern 64x64 cow).
 */
export function resolveMobRigId(mobId: DioramaMobId, texW: number, texH: number): EntityRigId {
  if (mobId === 'cow') {
    return texH > 0 && texW / texH > 1.5 ? 'cow_32' : 'cow_64';
  }
  return DIORAMA_MOB_OPTIONS.find((m) => m.id === mobId)?.rigId ?? 'generic_box';
}

/**
 * Samples Minecraft's 256×256 triangular biome colormap (grass.png / foliage.png).
 * Falls back cleanly to standard biome RGB multipliers only if the colormap is absent.
 */
export function sampleBiomeColormapRgb(
  rgba: Uint8ClampedArray | null,
  width: number,
  height: number,
  temp: number,
  rain: number,
  fallbackRgb: [number, number, number]
): [number, number, number] {
  if (!rgba || width <= 0 || height <= 0 || rgba.length < width * height * 4) {
    return fallbackRgb;
  }
  const t = Math.max(0, Math.min(1, temp));
  const r = Math.max(0, Math.min(1, rain)) * t;
  const x = Math.max(0, Math.min(width - 1, Math.round((1 - t) * (width - 1))));
  const y = Math.max(0, Math.min(height - 1, Math.round((1 - r) * (height - 1))));
  const idx = (y * width + x) * 4;
  return [rgba[idx], rgba[idx + 1], rgba[idx + 2]];
}

const BLK = (name: string) => `assets/minecraft/textures/block/${name}.png`;

/**
 * Maps a Minecraft block ID (or full `assets/...` texture path for custom swaps)
 * to its per-face texture paths, optional overlay, and biome tint flags.
 */
export function getBlockFaceTextures(blockId: string): DioramaBlockFaces {
  const norm = blockId.trim().replace(/\\/g, '/');

  if (norm.startsWith('assets/')) {
    return {
      top: norm,
      bottom: norm,
      north: norm,
      south: norm,
      east: norm,
      west: norm,
      primaryPath: norm,
    };
  }

  switch (norm) {
    case 'grass_block':
      return {
        top: BLK('grass_block_top'),
        bottom: BLK('dirt'),
        north: BLK('grass_block_side'),
        south: BLK('grass_block_side'),
        east: BLK('grass_block_side'),
        west: BLK('grass_block_side'),
        sideOverlay: BLK('grass_block_side_overlay'),
        primaryPath: BLK('grass_block_top'),
        topTint: 'grass',
        overlayTint: 'grass',
      };
    case 'oak_log':
      return {
        top: BLK('oak_log_top'),
        bottom: BLK('oak_log_top'),
        north: BLK('oak_log'),
        south: BLK('oak_log'),
        east: BLK('oak_log'),
        west: BLK('oak_log'),
        primaryPath: BLK('oak_log'),
      };
    case 'oak_leaves': {
      const p = BLK('oak_leaves');
      return {
        top: p,
        bottom: p,
        north: p,
        south: p,
        east: p,
        west: p,
        primaryPath: p,
        allTint: 'foliage',
      };
    }
    case 'crafting_table':
      return {
        top: BLK('crafting_table_top'),
        bottom: BLK('oak_planks'),
        north: BLK('crafting_table_front'),
        south: BLK('crafting_table_front'),
        east: BLK('crafting_table_side'),
        west: BLK('crafting_table_side'),
        primaryPath: BLK('crafting_table_front'),
      };
    case 'basalt':
      return {
        top: BLK('basalt_top'),
        bottom: BLK('basalt_top'),
        north: BLK('basalt_side'),
        south: BLK('basalt_side'),
        east: BLK('basalt_side'),
        west: BLK('basalt_side'),
        primaryPath: BLK('basalt_side'),
      };
    case 'crimson_nylium':
      return {
        top: BLK('crimson_nylium'),
        bottom: BLK('netherrack'),
        north: BLK('crimson_nylium_side'),
        south: BLK('crimson_nylium_side'),
        east: BLK('crimson_nylium_side'),
        west: BLK('crimson_nylium_side'),
        primaryPath: BLK('crimson_nylium'),
      };
    case 'water': {
      const p = BLK('water_still');
      return {
        top: p,
        bottom: p,
        north: p,
        south: p,
        east: p,
        west: p,
        primaryPath: p,
        allTint: 'water',
      };
    }
    case 'lava': {
      const p = BLK('lava_still');
      return {
        top: p,
        bottom: p,
        north: p,
        south: p,
        east: p,
        west: p,
        primaryPath: p,
      };
    }
    case 'short_grass': {
      const p = BLK('short_grass');
      return {
        top: p,
        bottom: p,
        north: p,
        south: p,
        east: p,
        west: p,
        primaryPath: p,
        allTint: 'grass',
        fallbackPaths: [BLK('grass')],
      };
    }
    case 'chest': {
      const p = 'assets/minecraft/textures/entity/chest/normal.png';
      return {
        top: p,
        bottom: p,
        north: p,
        south: p,
        east: p,
        west: p,
        primaryPath: p,
      };
    }
    default: {
      const p = BLK(norm);
      return {
        top: p,
        bottom: p,
        north: p,
        south: p,
        east: p,
        west: p,
        primaryPath: p,
      };
    }
  }
}

export interface DioramaLayout {
  placements: DioramaBlockPlacement[];
  mobAnchor: [number, number, number] | null;
}

/**
 * Generates a curated 7×7 voxel diorama layout (all x, z strictly in 0..6)
 * for one of the three built-in scene presets.
 */
export function buildDioramaLayout(preset: DioramaPresetId): DioramaLayout {
  const map = new Map<string, DioramaBlockPlacement>();
  const set = (
    x: number,
    y: number,
    z: number,
    blockId: string,
    kind: DioramaBlockKind = 'cube',
    extras?: Partial<Pick<DioramaBlockPlacement, 'tint' | 'emitsLight'>>
  ) => {
    const slotId = `${x},${y},${z}`;
    map.set(slotId, { slotId, x, y, z, blockId, kind, ...extras });
  };
  const del = (x: number, y: number, z: number) => {
    map.delete(`${x},${y},${z}`);
  };

  if (preset === 'overworld') {
    // y = 0: subterranean stone + visible ore cutaway on front/right edges
    for (let x = 0; x < 7; x++) {
      for (let z = 0; z < 7; z++) {
        set(x, 0, z, 'stone');
      }
    }
    set(2, 0, 6, 'coal_ore');
    set(5, 0, 6, 'diamond_ore');
    set(6, 0, 2, 'iron_ore');
    set(6, 0, 4, 'coal_ore');
    set(0, 0, 2, 'iron_ore');

    // y = 1: dirt sub-layer + sand bed under water pool
    for (let x = 0; x < 7; x++) {
      for (let z = 0; z < 7; z++) {
        const isPoolFloor = x >= 5 && z >= 5;
        set(x, 1, z, isPoolFloor ? 'sand' : 'dirt');
      }
    }
    set(3, 1, 6, 'stone');
    set(4, 1, 6, 'iron_ore');
    set(6, 1, 1, 'stone');

    // y = 2: grass meadow surface + recessed water pool + sand bank
    for (let x = 0; x < 7; x++) {
      for (let z = 0; z < 7; z++) {
        if (x >= 5 && z >= 5) {
          set(x, 2, z, 'water', 'fluid', { tint: 'water' });
        } else if ((x === 4 && z >= 5) || (z === 4 && x >= 5)) {
          set(x, 2, z, 'sand');
        } else {
          set(x, 2, z, 'grass_block', 'cube', { tint: 'grass' });
        }
      }
    }

    // Mini cobblestone & oak_planks structure corner (x = 0..2, z = 4..6)
    set(0, 3, 6, 'cobblestone');
    set(1, 3, 6, 'oak_planks');
    set(2, 3, 6, 'cobblestone');
    set(0, 3, 5, 'oak_planks');
    set(0, 3, 4, 'cobblestone');
    set(0, 4, 6, 'cobblestone');
    set(1, 4, 6, 'oak_planks');
    set(2, 4, 6, 'oak_planks');
    set(0, 4, 5, 'oak_planks');
    set(0, 4, 4, 'oak_planks');
    set(1, 3, 5, 'crafting_table');
    set(2, 3, 5, 'chest', 'chest');
    set(2, 5, 6, 'torch', 'torch', {
      emitsLight: { color: '#ffaa44', intensity: 4.5, distance: 7 },
    });
    set(0, 5, 4, 'torch', 'torch', {
      emitsLight: { color: '#ffaa44', intensity: 4.5, distance: 7 },
    });

    // Oak tree at (1, 3..6, 1)
    set(1, 3, 1, 'oak_log');
    set(1, 4, 1, 'oak_log');
    for (let x = 0; x <= 2; x++) {
      for (let z = 0; z <= 2; z++) {
        if (!(x === 1 && z === 1)) {
          set(x, 4, z, 'oak_leaves', 'cube', { tint: 'foliage' });
        }
        set(x, 5, z, 'oak_leaves', 'cube', { tint: 'foliage' });
      }
    }
    set(1, 6, 1, 'oak_leaves', 'cube', { tint: 'foliage' });
    set(0, 6, 1, 'oak_leaves', 'cube', { tint: 'foliage' });
    set(2, 6, 1, 'oak_leaves', 'cube', { tint: 'foliage' });
    set(1, 6, 0, 'oak_leaves', 'cube', { tint: 'foliage' });
    set(1, 6, 2, 'oak_leaves', 'cube', { tint: 'foliage' });

    // Crossed flowers & tall grass
    set(3, 3, 2, 'poppy', 'cross');
    set(4, 3, 1, 'short_grass', 'cross', { tint: 'grass' });
    set(2, 3, 2, 'short_grass', 'cross', { tint: 'grass' });
    set(3, 3, 4, 'short_grass', 'cross', { tint: 'grass' });

    return {
      placements: Array.from(map.values()),
      mobAnchor: [4, 3, 2.5],
    };
  }

  if (preset === 'cave') {
    // y = 0: deepslate floor with lava pool edge
    for (let x = 0; x < 7; x++) {
      for (let z = 0; z < 7; z++) {
        if (x >= 5 && z >= 5) {
          set(x, 0, z, 'lava', 'fluid', {
            emitsLight: { color: '#ff6a1a', intensity: 4.0, distance: 6 },
          });
        } else {
          set(x, 0, z, 'deepslate');
        }
      }
    }
    set(3, 0, 6, 'diamond_ore');
    set(6, 0, 3, 'redstone_ore');
    set(1, 0, 6, 'lapis_ore');

    // Back & left stepped cavern walls (x = 0, z = 0) with major ores
    for (let x = 0; x < 7; x++) {
      set(x, 1, 0, 'deepslate');
      set(x, 2, 0, x % 2 === 0 ? 'stone' : 'tuff');
      if (x <= 5) set(x, 3, 0, 'stone');
      if (x <= 3) set(x, 4, 0, 'cobblestone');
    }
    for (let z = 1; z < 7; z++) {
      set(0, 1, z, z % 2 === 0 ? 'deepslate' : 'tuff');
      set(0, 2, z, 'stone');
      if (z <= 4) set(0, 3, z, z === 3 ? 'cobblestone' : 'stone');
      if (z <= 2) set(0, 4, z, 'stone');
    }
    // Embedded corner rocky ledge
    set(1, 1, 1, 'tuff');
    set(2, 1, 1, 'deepslate');
    set(1, 2, 1, 'stone');
    set(1, 1, 2, 'cobblestone');
    set(5, 1, 1, 'tuff');
    set(6, 1, 1, 'stone');

    // Showcase all major ores prominently
    set(2, 1, 0, 'diamond_ore');
    set(4, 1, 0, 'redstone_ore');
    set(3, 2, 0, 'gold_ore');
    set(5, 2, 0, 'emerald_ore');
    set(1, 3, 0, 'lapis_ore');
    set(0, 2, 2, 'iron_ore');
    set(0, 1, 4, 'diamond_ore');
    set(0, 2, 4, 'coal_ore');
    set(0, 3, 1, 'emerald_ore');
    set(2, 1, 1, 'gold_ore');
    set(5, 1, 1, 'lapis_ore');

    // Mineshaft support frame (oak_planks)
    set(2, 1, 3, 'oak_planks');
    set(2, 2, 3, 'oak_planks');
    set(2, 3, 3, 'oak_planks');
    set(4, 1, 3, 'oak_planks');
    set(4, 2, 3, 'oak_planks');
    set(4, 3, 3, 'oak_planks');
    set(3, 3, 3, 'oak_planks');
    set(2, 3, 2, 'oak_planks');
    set(4, 3, 2, 'oak_planks');
    set(2, 3, 1, 'oak_planks');

    // Clear hanging spot & place lights
    del(3, 2, 3);
    set(2, 2, 4, 'torch', 'torch', {
      emitsLight: { color: '#ffaa44', intensity: 4.8, distance: 8 },
    });
    set(3, 2, 3, 'lantern', 'lantern', {
      emitsLight: { color: '#ffbe55', intensity: 5.5, distance: 9 },
    });

    return {
      placements: Array.from(map.values()),
      mobAnchor: null,
    };
  }

  // nether: Nether Outpost
  for (let x = 0; x < 7; x++) {
    for (let z = 0; z < 7; z++) {
      if (z >= 5) {
        set(x, 0, z, 'lava', 'fluid', {
          emitsLight: { color: '#ff5e14', intensity: 4.2, distance: 6.5 },
        });
      } else {
        set(x, 0, z, (x + z) % 3 === 0 ? 'blackstone' : 'netherrack');
      }
    }
  }
  set(2, 0, 4, 'nether_quartz_ore');
  set(4, 0, 4, 'nether_quartz_ore');
  set(6, 0, 2, 'blackstone');

  // y = 1: elevated terrain split (crimson_nylium left, netherrack center, soul_sand right)
  for (let x = 0; x < 7; x++) {
    for (let z = 0; z < 5; z++) {
      if (x <= 2 && z <= 3) {
        set(x, 1, z, 'crimson_nylium');
      } else if (x >= 4 && z >= 1 && z <= 3) {
        set(x, 1, z, 'soul_sand');
      } else {
        set(x, 1, z, 'netherrack');
      }
    }
  }
  set(1, 1, 4, 'nether_quartz_ore');
  set(5, 1, 4, 'blackstone');

  // Nether Bricks Outpost Arch (x = 0..2, z = 0..2)
  set(0, 2, 0, 'nether_bricks');
  set(0, 3, 0, 'nether_bricks');
  set(0, 4, 0, 'nether_bricks');
  set(2, 2, 0, 'nether_bricks');
  set(2, 3, 0, 'nether_bricks');
  set(2, 4, 0, 'nether_bricks');
  set(1, 4, 0, 'nether_bricks');
  set(0, 2, 2, 'nether_bricks');
  set(0, 3, 2, 'nether_bricks');
  set(0, 4, 2, 'nether_bricks');
  set(0, 4, 1, 'nether_bricks');
  set(2, 2, 2, 'blackstone');

  // Basalt column & Glowstone lighting
  set(5, 2, 0, 'basalt');
  set(5, 3, 0, 'basalt');
  set(4, 2, 0, 'basalt');
  set(1, 4, 1, 'glowstone', 'cube', {
    emitsLight: { color: '#ffcf6e', intensity: 5.2, distance: 8.5 },
  });
  set(4, 2, 2, 'glowstone', 'cube', {
    emitsLight: { color: '#ffcf6e', intensity: 4.5, distance: 7.5 },
  });

  // Crimson roots accent on nylium
  set(1, 2, 3, 'crimson_roots', 'cross');

  return {
    placements: Array.from(map.values()),
    mobAnchor: null,
  };
}
