import { describe, expect, it } from 'vitest';
import {
  assetPathToModelRef,
  computeFaceUv,
  normalizeModelRef,
  resolveModelChain,
  resolveTextureVariable,
  type MinecraftModelJson,
  type ModelElement,
} from '../minecraftModelResolver';
import {
  ENTITY_RIGS,
  buildEntityRigGroup,
  createMinecraftBox,
  detectEntityRig,
} from '../entityRigs';
import { buildItemPerimeterGeometryData } from '../threeModelBuilder';
import * as THREE from 'three';
import { classifyAssetPath } from '../assetMeta';

describe('minecraftModelResolver', () => {
  it('normalizes model refs and preserves builtin/*', () => {
    expect(normalizeModelRef('minecraft:block/fence_side')).toBe(
      'assets/minecraft/models/block/fence_side.json'
    );
    expect(normalizeModelRef('block/birch_fence_side')).toBe(
      'assets/minecraft/models/block/birch_fence_side.json'
    );
    expect(normalizeModelRef('builtin/generated')).toBe('builtin/generated');
    expect(assetPathToModelRef('assets/minecraft/models/block/birch_fence_side.json')).toBe(
      'minecraft:block/birch_fence_side'
    );
  });

  it('resolves parent chain, merges textures, inherits elements, and resolves #vars', async () => {
    const mockDb: Record<string, MinecraftModelJson> = {
      'assets/minecraft/models/block/birch_fence_side.json': {
        parent: 'minecraft:block/fence_side',
        textures: {
          texture: 'minecraft:block/birch_planks',
        },
      },
      'assets/minecraft/models/block/fence_side.json': {
        textures: {
          particle: '#texture',
        },
        elements: [
          {
            from: [7, 12, 0],
            to: [9, 15, 9],
            faces: {
              north: { uv: [7, 1, 9, 4], texture: '#texture' },
              east: { uv: [0, 1, 9, 4], texture: '#texture' },
              west: { uv: [0, 1, 9, 4], texture: '#texture' },
              up: { uv: [7, 0, 9, 9], texture: '#texture' },
              down: { uv: [7, 0, 9, 9], texture: '#texture' },
            },
          },
        ],
        display: {
          gui: { rotation: [30, 225, 0], scale: [0.625, 0.625, 0.625] },
        },
      },
    };

    const resolved = await resolveModelChain(
      'assets/minecraft/models/block/birch_fence_side.json',
      async (p) => mockDb[p] ?? null
    );

    expect(resolved.parentChain).toEqual([
      'assets/minecraft/models/block/birch_fence_side.json',
      'assets/minecraft/models/block/fence_side.json',
    ]);
    expect(resolved.elements.length).toBe(1);
    expect(resolved.elementsSource).toBe('assets/minecraft/models/block/fence_side.json');
    expect(resolveTextureVariable('#particle', resolved.textures)).toBe(
      'assets/minecraft/textures/block/birch_planks.png'
    );
    expect(resolveTextureVariable('#texture', resolved.textures)).toBe(
      'assets/minecraft/textures/block/birch_planks.png'
    );
    expect(resolved.display.gui?.scale).toEqual([0.625, 0.625, 0.625]);
    expect(resolved.missingParents).toEqual([]);
  });

  it('guards against circular parent references', async () => {
    const mockDb: Record<string, MinecraftModelJson> = {
      'assets/minecraft/models/block/a.json': { parent: 'minecraft:block/b' },
      'assets/minecraft/models/block/b.json': { parent: 'minecraft:block/a' },
    };
    const resolved = await resolveModelChain(
      'assets/minecraft/models/block/a.json',
      async (p) => mockDb[p] ?? null
    );
    expect(resolved.parentChain.length).toBe(2);
  });

  it('detects builtin/generated and item/generated layered items', async () => {
    const mockDb: Record<string, MinecraftModelJson> = {
      'assets/minecraft/models/item/iron_sword.json': {
        parent: 'minecraft:item/handheld',
        textures: { layer0: 'minecraft:item/iron_sword' },
      },
      'assets/minecraft/models/item/handheld.json': {
        parent: 'builtin/generated',
      },
    };
    const resolved = await resolveModelChain(
      'assets/minecraft/models/item/iron_sword.json',
      async (p) => mockDb[p] ?? null
    );
    expect(resolved.isGeneratedItem).toBe(true);
    expect(resolved.layerTextures).toEqual([
      {
        key: 'layer0',
        ref: 'minecraft:item/iron_sword',
        assetPath: 'assets/minecraft/textures/item/iron_sword.png',
      },
    ]);
  });

  it('computes default and explicit face UVs with normalized rotation', () => {
    const el: ModelElement = { from: [2, 4, 6], to: [10, 12, 14] };
    expect(computeFaceUv(el, 'north')).toEqual({ uv: [6, 4, 14, 12], rotation: 0 });
    expect(computeFaceUv(el, 'south')).toEqual({ uv: [2, 4, 10, 12], rotation: 0 });
    expect(computeFaceUv(el, 'east')).toEqual({ uv: [2, 4, 10, 12], rotation: 0 });
    expect(computeFaceUv(el, 'west')).toEqual({ uv: [6, 4, 14, 12], rotation: 0 });
    expect(computeFaceUv(el, 'up')).toEqual({ uv: [2, 6, 10, 14], rotation: 0 });
    expect(computeFaceUv(el, 'down')).toEqual({ uv: [2, 2, 10, 10], rotation: 0 });
    expect(computeFaceUv(el, 'north', { uv: [0, 0, 8, 8], rotation: 90 })).toEqual({
      uv: [0, 0, 8, 8],
      rotation: 90,
    });
    expect(computeFaceUv(el, 'north', { rotation: 270 }).rotation).toBe(270);
  });
});

describe('entityRigs', () => {
  it('provides 50+ categorized rigs and every rig builds valid geometry', () => {
    expect(ENTITY_RIGS.length).toBeGreaterThanOrEqual(50);
    const dummyTex = new THREE.CanvasTexture({} as HTMLCanvasElement);
    for (const rig of ENTITY_RIGS) {
      const built = buildEntityRigGroup(rig.id, dummyTex, rig.texWidth * 2, rig.texHeight * 2);
      expect(built.geometries.length).toBeGreaterThan(0);
      expect(built.materials.length).toBeGreaterThan(0);
      built.geometries.forEach((g) => g.dispose());
      built.materials.forEach((m) => m.dispose());
    }
    dummyTex.dispose();
  });

  it('creates clamped Mojang Box-UV geometry via createMinecraftBox', () => {
    const geo = createMinecraftBox(8, 8, 8, 0, 0, 64, 64);
    const uvs = geo.getAttribute('uv');
    expect(uvs.count).toBe(24);
    for (let i = 0; i < uvs.count; i++) {
      expect(uvs.getX(i)).toBeGreaterThanOrEqual(0);
      expect(uvs.getX(i)).toBeLessThanOrEqual(1);
      expect(uvs.getY(i)).toBeGreaterThanOrEqual(0);
      expect(uvs.getY(i)).toBeLessThanOrEqual(1);
    }
    geo.dispose();
  });

  it('auto-detects vanilla entity rigs from path and texture size', () => {
    expect(detectEntityRig('assets/minecraft/textures/entity/cow/cow_temperate.png', 64, 64)).toBe(
      'cow_64'
    );
    expect(detectEntityRig('assets/minecraft/textures/entity/cow/cow.png', 64, 32)).toBe('cow_32');
    expect(detectEntityRig('assets/minecraft/textures/entity/creeper/creeper.png', 64, 32)).toBe(
      'creeper'
    );
    expect(detectEntityRig('assets/minecraft/textures/entity/zombie/zombie.png', 64, 64)).toBe(
      'zombie'
    );
    expect(detectEntityRig('assets/minecraft/textures/entity/bee/bee.png', 64, 64)).toBe('bee');
    expect(detectEntityRig('assets/minecraft/textures/entity/warden/warden.png', 128, 128)).toBe(
      'warden'
    );
    expect(detectEntityRig('assets/minecraft/textures/entity/cat/tabby.png', 64, 32)).toBe('cat');
    expect(detectEntityRig('assets/minecraft/textures/entity/ghast/ghast.png', 64, 32)).toBe(
      'ghast'
    );
    expect(detectEntityRig('assets/minecraft/textures/entity/horse/horse_brown.png', 64, 64)).toBe(
      'horse'
    );
    expect(detectEntityRig('assets/minecraft/textures/entity/chest/normal.png', 64, 64)).toBe(
      'chest'
    );
    expect(detectEntityRig('assets/minecraft/textures/entity/chest/ender.png', 64, 64)).toBe(
      'ender_chest'
    );
    expect(detectEntityRig('assets/minecraft/textures/entity/shulker/shulker_purple.png', 64, 64)).toBe(
      'shulker'
    );
    expect(detectEntityRig('assets/minecraft/textures/entity/axolotl/axolotl_lucy.png', 64, 64)).toBe(
      'axolotl'
    );
    expect(detectEntityRig('assets/minecraft/textures/entity/enderdragon/dragon.png', 256, 256)).toBe(
      'ender_dragon'
    );
    expect(detectEntityRig('assets/minecraft/textures/entity/creaking/creaking.png', 64, 64)).toBe(
      'creaking'
    );
    expect(detectEntityRig('assets/minecraft/textures/entity/villager/villager.png', 64, 64)).toBe(
      'villager'
    );
    expect(detectEntityRig('assets/minecraft/textures/entity/unknown_mod_mob.png', 64, 64)).toBe(
      'generic_box'
    );
  });
});

describe('buildItemPerimeterGeometryData (native-res item extruder)', () => {
  it('merges contiguous opaque perimeter runs at 16x16, 128x128, and 256x256 without downsampling', () => {
    for (const dim of [16, 128, 256]) {
      const rgba = new Uint8ClampedArray(dim * dim * 4);
      // Draw a solid centered square covering [dim/4 .. 3*dim/4 - 1]
      const start = Math.floor(dim / 4);
      const end = Math.floor((dim * 3) / 4);
      for (let y = start; y < end; y++) {
        for (let x = start; x < end; x++) {
          const i = (y * dim + x) * 4;
          rgba[i] = 220;
          rgba[i + 1] = 180;
          rgba[i + 2] = 60;
          rgba[i + 3] = 255;
        }
      }
      const res = buildItemPerimeterGeometryData(rgba, dim, dim, 1 / 16);
      // Solid rectangle has exactly 4 run-length-merged edge quads (+ 2 front/back quads = 6 total)
      expect(res.edgeQuadCount).toBe(4);
      expect(res.indices).toBeInstanceOf(Uint32Array);
      expect(res.indices.length).toBe(6 * 6);
      // Verify exact 1/16 world thickness
      let minZ = Infinity;
      let maxZ = -Infinity;
      for (let i = 2; i < res.positions.length; i += 3) {
        minZ = Math.min(minZ, res.positions[i]);
        maxZ = Math.max(maxZ, res.positions[i]);
      }
      expect(maxZ - minZ).toBeCloseTo(1 / 16, 5);
    }
  });
});

describe('assetMeta modern client definitions', () => {
  it('classifies assets/minecraft/items/birch_fence.json under models / item_def', () => {
    const tags = classifyAssetPath('assets/minecraft/items/birch_fence.json');
    expect(tags.mediaType).toBe('model');
    expect(tags.category).toBe('models');
    expect(tags.domain).toBe('Item Definitions');
    expect(tags.subject).toBe('birch_fence');
  });

  it('classifies shaders and atlases cleanly', () => {
    const atlas = classifyAssetPath('assets/minecraft/atlases/blocks.json');
    expect(atlas.domain).toBe('atlas');
    expect(atlas.category).toBe('models');

    const shader = classifyAssetPath('assets/minecraft/shaders/core/terrain.fsh');
    expect(shader.domain).toBe('shader');
    expect(shader.mediaType).toBe('text');
  });
});
