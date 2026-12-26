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
import { detectEntityRig } from '../entityRigs';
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
  it('auto-detects vanilla entity rigs from path and texture size', () => {
    expect(detectEntityRig('assets/minecraft/textures/entity/cow/cow_temperate.png', 64, 64)).toBe(
      'cow_64'
    );
    expect(detectEntityRig('assets/minecraft/textures/entity/cow/cow.png', 64, 32)).toBe('cow_32');
    expect(detectEntityRig('assets/minecraft/textures/entity/creeper/creeper.png', 64, 32)).toBe(
      'creeper'
    );
    expect(detectEntityRig('assets/minecraft/textures/entity/zombie/zombie.png', 64, 64)).toBe(
      'humanoid_64'
    );
    expect(detectEntityRig('assets/minecraft/textures/entity/villager/villager.png', 64, 64)).toBe(
      'villager'
    );
    expect(detectEntityRig('assets/minecraft/textures/entity/unknown_mod_mob.png', 64, 64)).toBe(
      'generic_box'
    );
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
