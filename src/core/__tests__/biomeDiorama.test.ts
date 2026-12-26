import { describe, expect, it } from 'vitest';
import {
  BIOME_DIORAMA_STUDIO_PATH,
  BIOME_TINT_PRESETS,
  DIORAMA_MOB_OPTIONS,
  DIORAMA_PRESETS,
  TIME_OF_DAY_PRESETS,
  buildDioramaLayout,
  getBlockFaceTextures,
  resolveMobRigId,
  sampleBiomeColormapRgb,
  type DioramaPresetId,
} from '../biomeDiorama';

describe('biomeDiorama core', () => {
  it('exports a valid virtual studio sentinel path and complete preset lists', () => {
    expect(BIOME_DIORAMA_STUDIO_PATH).toBe('__packitup__:biome-diorama');
    expect(DIORAMA_PRESETS.map((p) => p.id)).toEqual(['overworld', 'cave', 'nether']);
    expect(TIME_OF_DAY_PRESETS.map((t) => t.id)).toEqual([
      'noon',
      'sunset',
      'night',
      'pitch-black',
    ]);
    expect(BIOME_TINT_PRESETS.map((b) => b.id)).toEqual([
      'plains',
      'forest',
      'desert',
      'swamp',
      'taiga',
      'jungle',
      'badlands',
      'cherry-grove',
    ]);
    expect(DIORAMA_MOB_OPTIONS.some((m) => m.id === 'creeper')).toBe(true);
    expect(DIORAMA_MOB_OPTIONS.some((m) => m.id === 'cow')).toBe(true);
    expect(DIORAMA_MOB_OPTIONS.some((m) => m.id === 'none')).toBe(true);
  });

  it.each<DioramaPresetId>(['overworld', 'cave', 'nether'])(
    'generates valid 7×7 bounds and unique slotIds for preset "%s"',
    (preset) => {
      const layout = buildDioramaLayout(preset);
      expect(layout.placements.length).toBeGreaterThan(20);
      const seen = new Set<string>();
      for (const pl of layout.placements) {
        expect(pl.x).toBeGreaterThanOrEqual(0);
        expect(pl.x).toBeLessThanOrEqual(6);
        expect(pl.z).toBeGreaterThanOrEqual(0);
        expect(pl.z).toBeLessThanOrEqual(6);
        expect(pl.y).toBeGreaterThanOrEqual(0);
        expect(pl.y).toBeLessThanOrEqual(6);
        expect(seen.has(pl.slotId)).toBe(false);
        seen.add(pl.slotId);
      }
    }
  );

  it('includes expected signature blocks and light emitters in each scene', () => {
    const overworld = buildDioramaLayout('overworld');
    const owBlocks = new Set(overworld.placements.map((p) => p.blockId));
    expect(owBlocks.has('grass_block')).toBe(true);
    expect(owBlocks.has('dirt')).toBe(true);
    expect(owBlocks.has('stone')).toBe(true);
    expect(owBlocks.has('diamond_ore')).toBe(true);
    expect(owBlocks.has('oak_log')).toBe(true);
    expect(owBlocks.has('oak_leaves')).toBe(true);
    expect(owBlocks.has('crafting_table')).toBe(true);
    expect(owBlocks.has('chest')).toBe(true);
    expect(owBlocks.has('torch')).toBe(true);
    expect(owBlocks.has('water')).toBe(true);
    expect(owBlocks.has('poppy')).toBe(true);
    expect(owBlocks.has('short_grass')).toBe(true);
    expect(overworld.mobAnchor).not.toBeNull();
    expect(overworld.placements.some((p) => Boolean(p.emitsLight))).toBe(true);

    const cave = buildDioramaLayout('cave');
    const caveBlocks = new Set(cave.placements.map((p) => p.blockId));
    expect(caveBlocks.has('deepslate')).toBe(true);
    expect(caveBlocks.has('tuff')).toBe(true);
    expect(caveBlocks.has('diamond_ore')).toBe(true);
    expect(caveBlocks.has('gold_ore')).toBe(true);
    expect(caveBlocks.has('redstone_ore')).toBe(true);
    expect(caveBlocks.has('emerald_ore')).toBe(true);
    expect(caveBlocks.has('lapis_ore')).toBe(true);
    expect(caveBlocks.has('lantern')).toBe(true);
    expect(caveBlocks.has('lava')).toBe(true);
    expect(cave.placements.filter((p) => Boolean(p.emitsLight)).length).toBeGreaterThanOrEqual(2);

    const nether = buildDioramaLayout('nether');
    const nBlocks = new Set(nether.placements.map((p) => p.blockId));
    expect(nBlocks.has('netherrack')).toBe(true);
    expect(nBlocks.has('nether_bricks')).toBe(true);
    expect(nBlocks.has('basalt')).toBe(true);
    expect(nBlocks.has('blackstone')).toBe(true);
    expect(nBlocks.has('soul_sand')).toBe(true);
    expect(nBlocks.has('glowstone')).toBe(true);
    expect(nBlocks.has('nether_quartz_ore')).toBe(true);
    expect(nBlocks.has('crimson_nylium')).toBe(true);
    expect(nBlocks.has('lava')).toBe(true);
    expect(nether.placements.some((p) => p.blockId === 'glowstone' && Boolean(p.emitsLight))).toBe(true);
  });

  it('samples biome colormap RGB at exact triangular Minecraft coordinates and falls back when null', () => {
    const fallback: [number, number, number] = [145, 189, 89];
    expect(sampleBiomeColormapRgb(null, 0, 0, 0.8, 0.4, fallback)).toEqual(fallback);

    const w = 256;
    const h = 256;
    const buf = new Uint8ClampedArray(w * h * 4);
    const temp = 0.8;
    const rain = 0.4;
    const expectedX = Math.round((1 - temp) * (w - 1));
    const expectedY = Math.round((1 - rain * temp) * (h - 1));
    const idx = (expectedY * w + expectedX) * 4;
    buf[idx] = 101;
    buf[idx + 1] = 202;
    buf[idx + 2] = 53;
    buf[idx + 3] = 255;

    expect(sampleBiomeColormapRgb(buf, w, h, temp, rain, fallback)).toEqual([101, 202, 53]);
  });

  it('maps multi-face blocks, chest, and custom asset path swaps accurately', () => {
    const grass = getBlockFaceTextures('grass_block');
    expect(grass.top).toBe('assets/minecraft/textures/block/grass_block_top.png');
    expect(grass.bottom).toBe('assets/minecraft/textures/block/dirt.png');
    expect(grass.sideOverlay).toBe('assets/minecraft/textures/block/grass_block_side_overlay.png');
    expect(grass.topTint).toBe('grass');
    expect(grass.overlayTint).toBe('grass');

    const log = getBlockFaceTextures('oak_log');
    expect(log.top).toBe('assets/minecraft/textures/block/oak_log_top.png');
    expect(log.north).toBe('assets/minecraft/textures/block/oak_log.png');

    const craft = getBlockFaceTextures('crafting_table');
    expect(craft.top).toBe('assets/minecraft/textures/block/crafting_table_top.png');
    expect(craft.bottom).toBe('assets/minecraft/textures/block/oak_planks.png');
    expect(craft.north).toBe('assets/minecraft/textures/block/crafting_table_front.png');
    expect(craft.east).toBe('assets/minecraft/textures/block/crafting_table_side.png');

    const chest = getBlockFaceTextures('chest');
    expect(chest.primaryPath).toBe('assets/minecraft/textures/entity/chest/normal.png');

    const custom = getBlockFaceTextures('assets/minecraft/textures/block/amethyst_block.png');
    expect(custom.primaryPath).toBe('assets/minecraft/textures/block/amethyst_block.png');
    expect(custom.top).toBe(custom.bottom);

    expect(resolveMobRigId('cow', 64, 32)).toBe('cow_32');
    expect(resolveMobRigId('cow', 64, 64)).toBe('cow_64');
  });
});
