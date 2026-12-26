import { describe, expect, it } from 'vitest';
import { classifyAssetPath } from '../assetMeta';
import { findRelatedAssets } from '../relatedAssets';
import type { AssetEntry } from '../types';

function makeAsset(path: string): AssetEntry {
  return {
    path,
    tags: classifyAssetPath(path),
    status: 'vanilla',
    edited: false,
    source: 'vanilla',
    sizeBytes: 128,
  };
}

describe('relatedAssets', () => {
  const sampleAssets = [
    'assets/minecraft/textures/block/acacia_door_top.png',
    'assets/minecraft/textures/block/acacia_door_bottom.png',
    'assets/minecraft/textures/item/acacia_door.png',
    'assets/minecraft/models/block/acacia_door_top_left.json',
    'assets/minecraft/blockstates/acacia_door.json',
    'assets/minecraft/items/acacia_door.json',
    'assets/minecraft/sounds/block/wooden_door/open1.ogg',
    'assets/minecraft/sounds/block/wooden_door/close1.ogg',
    'assets/minecraft/items/andesite_wall.json',
    'assets/minecraft/models/block/andesite_wall_inventory.json',
    'assets/minecraft/textures/block/andesite.png',
    'assets/minecraft/sounds/dig/stone1.ogg',
    'assets/minecraft/textures/entity/enderman/enderman.png',
    'assets/minecraft/textures/entity/enderman/enderman_eyes.png',
    'assets/minecraft/sounds/mob/endermen/stare.ogg',
    'assets/minecraft/textures/block/fire_0.png',
    'assets/minecraft/textures/block/fire_0.png.mcmeta',
    'assets/minecraft/textures/block/diamond_ore.png',
    'assets/minecraft/textures/block/diamond_ore_n.png',
    'assets/minecraft/textures/block/diamond_ore_s.png',
  ].map(makeAsset);

  it('links acacia door top to bottom part, item icon, models, blockstate, and door sounds', () => {
    const related = findRelatedAssets(
      'assets/minecraft/textures/block/acacia_door_top.png',
      sampleAssets
    );
    const paths = related.map((r) => r.entry.path);
    expect(paths).toContain('assets/minecraft/textures/block/acacia_door_bottom.png');
    expect(paths).toContain('assets/minecraft/textures/item/acacia_door.png');
    expect(paths).toContain('assets/minecraft/models/block/acacia_door_top_left.json');
    expect(paths).toContain('assets/minecraft/blockstates/acacia_door.json');
    expect(paths).toContain('assets/minecraft/items/acacia_door.json');
    expect(paths).toContain('assets/minecraft/sounds/block/wooden_door/open1.ogg');
    expect(paths).not.toContain('assets/minecraft/textures/block/acacia_door_top.png');
  });

  it('prioritizes direct JSON model/texture references for item definitions', () => {
    const related = findRelatedAssets(
      'assets/minecraft/items/andesite_wall.json',
      sampleAssets,
      {
        models: ['assets/minecraft/models/block/andesite_wall_inventory.json'],
        textures: ['assets/minecraft/textures/block/andesite.png'],
      }
    );
    expect(related[0]?.entry.path).toBe('assets/minecraft/models/block/andesite_wall_inventory.json');
    expect(related[0]?.relation).toBe('Referenced Model');
    expect(related[1]?.entry.path).toBe('assets/minecraft/textures/block/andesite.png');
    expect(related[1]?.relation).toBe('Used by Model');
    expect(related.some((r) => r.entry.path === 'assets/minecraft/sounds/dig/stone1.ogg')).toBe(true);
  });

  it('links entity sibling textures and aliased mob sounds (enderman <-> endermen)', () => {
    const related = findRelatedAssets(
      'assets/minecraft/textures/entity/enderman/enderman.png',
      sampleAssets
    );
    const paths = related.map((r) => r.entry.path);
    expect(paths).toContain('assets/minecraft/textures/entity/enderman/enderman_eyes.png');
    expect(paths).toContain('assets/minecraft/sounds/mob/endermen/stare.ogg');
  });

  it('links companion .png.mcmeta files', () => {
    const related = findRelatedAssets(
      'assets/minecraft/textures/block/fire_0.png',
      sampleAssets
    );
    expect(related[0]?.entry.path).toBe('assets/minecraft/textures/block/fire_0.png.mcmeta');
    expect(related[0]?.relation).toBe('Animation Metadata');
  });

  it('links LabPBR 1.3 _n.png and _s.png companion maps bidirectionally', () => {
    const fromDiffuse = findRelatedAssets(
      'assets/minecraft/textures/block/diamond_ore.png',
      sampleAssets
    );
    expect(fromDiffuse.some((r) => r.entry.path === 'assets/minecraft/textures/block/diamond_ore_n.png' && r.relation === 'LabPBR Normal / POM')).toBe(true);
    expect(fromDiffuse.some((r) => r.entry.path === 'assets/minecraft/textures/block/diamond_ore_s.png' && r.relation === 'LabPBR Specular')).toBe(true);

    const fromNormal = findRelatedAssets(
      'assets/minecraft/textures/block/diamond_ore_n.png',
      sampleAssets
    );
    expect(fromNormal[0]?.entry.path).toBe('assets/minecraft/textures/block/diamond_ore.png');
    expect(fromNormal[0]?.relation).toBe('Diffuse Base Texture');
  });
});
