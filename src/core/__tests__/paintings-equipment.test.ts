import { describe, expect, it } from 'vitest';
import {
  computePaintingBlockSize,
  computePaintingTargetDims,
  formatPaintingName,
  isPaintingAssetPath,
} from '../paintings';
import {
  detectEquipmentAsset,
  findArmorTrimOptions,
  findUvRegionAtPixel,
  isEquipmentTexturePath,
} from '../equipmentRigs';
import { classifyAssetPath } from '../assetMeta';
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

describe('paintings core helpers', () => {
  it('detects painting PNG paths strictly inside textures/painting/', () => {
    expect(isPaintingAssetPath('assets/minecraft/textures/painting/kebab.png')).toBe(true);
    expect(isPaintingAssetPath('assets/minecraft/textures/painting/back.png')).toBe(true);
    expect(isPaintingAssetPath('assets/minecraft/textures/painting/baroque.png')).toBe(true);
    expect(isPaintingAssetPath('assets/minecraft/textures/painting/kebab.png.mcmeta')).toBe(false);
    expect(isPaintingAssetPath('assets/minecraft/textures/block/oak_planks.png')).toBe(false);
  });

  it('computes exact in-game block sizes from vanilla and HD painting dimensions', () => {
    expect(computePaintingBlockSize(16, 16)).toEqual({ blocksW: 1, blocksH: 1, sizeKey: '1×1' });
    expect(computePaintingBlockSize(16, 32)).toEqual({ blocksW: 1, blocksH: 2, sizeKey: '1×2' });
    expect(computePaintingBlockSize(32, 16)).toEqual({ blocksW: 2, blocksH: 1, sizeKey: '2×1' });
    expect(computePaintingBlockSize(64, 48)).toEqual({ blocksW: 4, blocksH: 3, sizeKey: '4×3' });
    expect(computePaintingBlockSize(64, 64)).toEqual({ blocksW: 4, blocksH: 4, sizeKey: '4×4' });
    expect(computePaintingBlockSize(128, 96)).toEqual({ blocksW: 4, blocksH: 3, sizeKey: '4×3' });
  });

  it('computes pack-resolution target dimensions without stretching', () => {
    expect(computePaintingTargetDims(4, 3, 16)).toEqual({ width: 64, height: 48 });
    expect(computePaintingTargetDims(4, 3, 32)).toEqual({ width: 128, height: 96 });
    expect(computePaintingTargetDims(2, 2, 64)).toEqual({ width: 128, height: 128 });
  });

  it('formats painting names and classifies paintings under blocks/painting', () => {
    expect(formatPaintingName('assets/minecraft/textures/painting/burning_skull.png')).toBe(
      'Burning Skull'
    );
    const tags = classifyAssetPath('assets/minecraft/textures/painting/baroque.png');
    expect(tags.category).toBe('blocks');
    expect(tags.domain).toBe('painting');
  });
});

describe('equipmentRigs core helpers', () => {
  it('classifies legacy armor and trims under entities/armor', () => {
    const legacy = classifyAssetPath('assets/minecraft/textures/models/armor/diamond_layer_1.png');
    expect(legacy.category).toBe('entities');
    expect(legacy.domain).toBe('armor');

    const trim = classifyAssetPath('assets/minecraft/textures/trims/models/armor/coast_gold.png');
    expect(trim.category).toBe('entities');
    expect(trim.domain).toBe('armor');
  });

  it('detects modern 1.21.2+ armor, elytra, legacy armor, trims, and shields', () => {
    const modL1 = detectEquipmentAsset('assets/minecraft/textures/entity/equipment/humanoid/diamond.png');
    expect(modL1).toEqual({
      kind: 'armor-layer-1',
      isModern: true,
      material: 'diamond',
      layer1Path: 'assets/minecraft/textures/entity/equipment/humanoid/diamond.png',
      layer2Path: 'assets/minecraft/textures/entity/equipment/humanoid_leggings/diamond.png',
    });

    const modL2 = detectEquipmentAsset('assets/minecraft/textures/entity/equipment/humanoid_leggings/diamond.png');
    expect(modL2?.kind).toBe('armor-layer-2');
    expect(modL2?.isModern).toBe(true);

    const modElytra = detectEquipmentAsset('assets/minecraft/textures/entity/equipment/wings/elytra.png');
    expect(modElytra?.kind).toBe('elytra');
    expect(modElytra?.isModern).toBe(true);

    const legL1 = detectEquipmentAsset('assets/minecraft/textures/models/armor/iron_layer_1.png');
    expect(legL1).toEqual({
      kind: 'armor-layer-1',
      isModern: false,
      material: 'iron',
      layer1Path: 'assets/minecraft/textures/models/armor/iron_layer_1.png',
      layer2Path: 'assets/minecraft/textures/models/armor/iron_layer_2.png',
    });

    const legL2 = detectEquipmentAsset('assets/minecraft/textures/models/armor/iron_layer_2.png');
    expect(legL2?.kind).toBe('armor-layer-2');
    expect(legL2?.isModern).toBe(false);

    const legElytra = detectEquipmentAsset('assets/minecraft/textures/entity/elytra.png');
    expect(legElytra?.kind).toBe('elytra');
    expect(legElytra?.isModern).toBe(false);

    const trim1 = detectEquipmentAsset('assets/minecraft/textures/trims/models/armor/sentry_gold.png');
    expect(trim1?.kind).toBe('armor-trim-layer-1');
    expect(trim1?.layer2Path).toBe('assets/minecraft/textures/trims/models/armor/sentry_leggings_gold.png');

    const trim2 = detectEquipmentAsset('assets/minecraft/textures/trims/models/armor/sentry_leggings_gold.png');
    expect(trim2?.kind).toBe('armor-trim-layer-2');
    expect(trim2?.layer1Path).toBe('assets/minecraft/textures/trims/models/armor/sentry_gold.png');

    expect(detectEquipmentAsset('assets/minecraft/textures/entity/shield_base.png')?.kind).toBe('shield');
    expect(detectEquipmentAsset('assets/minecraft/textures/entity/shield_base_nopattern.png')?.kind).toBe('shield');
    expect(isEquipmentTexturePath('assets/minecraft/textures/block/stone.png')).toBe(false);
  });

  it('pairs armor trim overlay options from loaded assets', () => {
    const trims = findArmorTrimOptions([
      makeAsset('assets/minecraft/textures/trims/models/armor/coast_diamond.png'),
      makeAsset('assets/minecraft/textures/trims/models/armor/coast_leggings_diamond.png'),
      makeAsset('assets/minecraft/textures/trims/models/armor/wild.png'),
      makeAsset('assets/minecraft/textures/trims/models/armor/wild_leggings.png'),
    ]);
    expect(trims).toHaveLength(2);
    expect(trims[0].id).toBe('coast_diamond');
    expect(trims[0].layer2Path).toBe('assets/minecraft/textures/trims/models/armor/coast_leggings_diamond.png');
    expect(trims[1].id).toBe('wild');
    expect(trims[1].layer2Path).toBe('assets/minecraft/textures/trims/models/armor/wild_leggings.png');
  });

  it('maps 2D pixels to canonical UV regions on both 64×32 and HD 128×64 sheets', () => {
    // Helmet sits at [0,0,32,16] on 64x32
    expect(findUvRegionAtPixel('layer1', 10, 8, 64, 32)?.piece).toBe('helmet');
    expect(findUvRegionAtPixel('layer1', 20, 16, 128, 64)?.piece).toBe('helmet');
    // Chestplate torso sits at [16,16,24,16] on 64x32
    expect(findUvRegionAtPixel('layer1', 22, 20, 64, 32)?.id).toBe('chestplate-torso');
    expect(findUvRegionAtPixel('layer1', 44, 40, 128, 64)?.id).toBe('chestplate-torso');
    // Boots sit at [0,16,16,16]
    expect(findUvRegionAtPixel('layer1', 4, 24, 64, 32)?.piece).toBe('boots');
    // Shield plate sits at [0,0,26,23] on 64x64
    expect(findUvRegionAtPixel('shield', 8, 10, 64, 64)?.id).toBe('shield-plate');
    expect(findUvRegionAtPixel('shield', 30, 6, 64, 64)?.id).toBe('shield-handle');
  });
});
