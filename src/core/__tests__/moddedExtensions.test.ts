import { describe, expect, it } from 'vitest';
import {
  CTM_47_SPECS,
  EMISSIVE_PROPERTIES_PATH,
  EXTENSIONS_STUDIO_PATH,
  compose47TileRgbaFromCompact5,
  evaluateCompactQuadrantSources,
  evaluateCtm47TileIndex,
  evaluateHorizontalTileIndex,
  evaluateVerticalTileIndex,
  expandTileRangeSpec,
  extractBrightestPixelsRgba,
  generateCtmProperties,
  generateRandomMobProperties,
  getEmissiveOverlayPath,
  getMobRandomPaths,
  parseCtmProperties,
  parseRandomMobProperties,
  validateEmissiveAssets,
  validateOptifineProperties,
  type MobVariantRule,
} from '../moddedExtensions';
import type { AssetEntry } from '../types';

describe('moddedExtensions core', () => {
  it('maps all 47 valid masked 8-neighbor CTM combinations bijectively to indices 0..46', () => {
    expect(EXTENSIONS_STUDIO_PATH).toBe('__packitup__:extensions-studio');
    expect(CTM_47_SPECS).toHaveLength(47);

    const seen = new Set<number>();
    for (const spec of CTM_47_SPECS) {
      const idx = evaluateCtm47TileIndex(spec);
      expect(idx).toBe(spec.index);
      expect(seen.has(idx)).toBe(false);
      seen.add(idx);
    }
    expect(seen.size).toBe(47);

    // Corner bits must be ignored if either adjacent cardinal is absent
    expect(
      evaluateCtm47TileIndex({
        n: false,
        ne: true,
        e: false,
        se: true,
        s: false,
        sw: true,
        w: false,
        nw: true,
      })
    ).toBe(0);
  });

  it('evaluates compact quadrants, horizontal/vertical indices, and composes 47 tiles from 5 compact RGBA buffers', () => {
    expect(
      evaluateCompactQuadrantSources({
        n: false, ne: false, e: false, se: false, s: false, sw: false, w: false, nw: false,
      })
    ).toEqual({ tl: 0, tr: 0, bl: 0, br: 0 });

    expect(
      evaluateCompactQuadrantSources({
        n: true, ne: false, e: true, se: true, s: true, sw: true, w: true, nw: true,
      })
    ).toEqual({ tl: 1, tr: 4, bl: 1, br: 1 });

    expect(evaluateHorizontalTileIndex(false, false)).toBe(3);
    expect(evaluateHorizontalTileIndex(false, true)).toBe(0);
    expect(evaluateHorizontalTileIndex(true, true)).toBe(1);
    expect(evaluateHorizontalTileIndex(true, false)).toBe(2);

    expect(evaluateVerticalTileIndex(false, false)).toBe(3);
    expect(evaluateVerticalTileIndex(true, false)).toBe(0);
    expect(evaluateVerticalTileIndex(true, true)).toBe(1);
    expect(evaluateVerticalTileIndex(false, true)).toBe(2);

    // 5 solid color 4x4 tiles (0=red, 1=green, 2=blue, 3=yellow, 4=magenta)
    const mk = (r: number, g: number, b: number) => {
      const buf = new Uint8ClampedArray(4 * 4 * 4);
      for (let i = 0; i < 16; i++) {
        buf[i * 4] = r;
        buf[i * 4 + 1] = g;
        buf[i * 4 + 2] = b;
        buf[i * 4 + 3] = 255;
      }
      return buf;
    };
    const tiles47 = compose47TileRgbaFromCompact5(
      [mk(255, 0, 0), mk(0, 255, 0), mk(0, 0, 255), mk(255, 255, 0), mk(255, 0, 255)],
      4,
      4
    );
    expect(tiles47).toHaveLength(47);
    // Tile 0 (isolated): top-left pixel comes from compact 0 (red)
    expect(Array.from(tiles47[0].slice(0, 4))).toEqual([255, 0, 0, 255]);
    // Tile 26 (all connected): top-left pixel comes from compact 1 (green)
    expect(Array.from(tiles47[26].slice(0, 4))).toEqual([0, 255, 0, 255]);
    // Tile 20 (cross missing NE): top-right pixel at x=3,y=0 comes from compact 4 (magenta)
    expect(Array.from(tiles47[20].slice(3 * 4, 4 * 4))).toEqual([255, 0, 255, 255]);
  });

  it('round-trips CTM and Random Mob .properties generation and parsing', () => {
    expect(expandTileRangeSpec('0-2 5 7-8')).toEqual([0, 1, 2, 5, 7, 8]);

    const ctmText = generateCtmProperties({
      blockId: 'glass',
      method: 'ctm_compact',
      connect: 'block',
      tileCount: 5,
      biomes: 'plains',
      heights: '0-128',
    });
    expect(ctmText).toContain('matchBlocks=minecraft:glass');
    expect(ctmText).toContain('tiles=0-4');
    const parsedCtm = parseCtmProperties(ctmText, 'stone');
    expect(parsedCtm.blockId).toBe('glass');
    expect(parsedCtm.method).toBe('ctm_compact');
    expect(parsedCtm.tileCount).toBe(5);
    expect(parsedCtm.biomes).toBe('plains');

    const paths = getMobRandomPaths('assets/minecraft/textures/entity/wolf/wolf.png', true);
    expect(paths.modernPropsPath).toBe('assets/minecraft/optifine/random/entity/wolf/wolf/wolf.properties');
    expect(paths.legacyPropsPath).toBe('assets/minecraft/optifine/mob/wolf/wolf/wolf.properties');

    const rules: MobVariantRule[] = [
      { id: '1', textureIndex: 2, weight: 3, namePattern: 'Toast', nameMode: 'exact', biomes: 'taiga', minY: '0', maxY: '120', baby: 'adult' },
      { id: '2', textureIndex: 3, weight: 1, namePattern: 'boss', nameMode: 'contains', biomes: '', minY: '', maxY: '', baby: 'baby' },
      { id: '3', textureIndex: 4, weight: 2, namePattern: '^hero_\\d+$', nameMode: 'regex', biomes: '', minY: '', maxY: '', baby: 'any' },
    ];
    const mobText = generateRandomMobProperties(rules);
    const parsedRules = parseRandomMobProperties(mobText);
    expect(parsedRules).toHaveLength(3);
    expect(parsedRules[0]).toMatchObject({ textureIndex: 2, weight: 3, namePattern: 'Toast', nameMode: 'exact', minY: '0', maxY: '120', baby: 'adult' });
    expect(parsedRules[1]).toMatchObject({ textureIndex: 3, namePattern: 'boss', nameMode: 'contains', baby: 'baby' });
    expect(parsedRules[2]).toMatchObject({ textureIndex: 4, namePattern: '^hero_\\d+$', nameMode: 'regex' });
  });

  it('extracts brightest emissive pixels and validates .properties and emissive.properties', () => {
    expect(getEmissiveOverlayPath('assets/minecraft/textures/block/diamond_ore.png')).toBe(
      'assets/minecraft/textures/block/diamond_ore_e.png'
    );

    const src = new Uint8ClampedArray([
      20, 20, 20, 255, // dark
      250, 250, 250, 255, // bright
    ]);
    const extracted = extractBrightestPixelsRgba(src, 2, 1, 70);
    expect(Array.from(extracted.slice(0, 4))).toEqual([0, 0, 0, 0]);
    expect(Array.from(extracted.slice(4, 8))).toEqual([250, 250, 250, 255]);

    const known = new Set(['assets/minecraft/optifine/ctm/glass/0.png']);
    const ctmIssues = validateOptifineProperties(
      'assets/minecraft/optifine/ctm/glass/glass.properties',
      'badline_no_equals\nmatchBlocks=minecraft:glass\nmethod=ctm_compact\ntiles=0-2\n',
      known
    );
    expect(ctmIssues.some((i) => i.severity === 'error' && i.code === 'invalid-properties')).toBe(true);
    expect(ctmIssues.some((i) => i.message.includes('Missing CTM tile PNGs: 1, 2'))).toBe(true);

    const mobIssues = validateOptifineProperties(
      'assets/minecraft/optifine/random/entity/creeper/creeper.properties',
      'textures.1=2 3\nweights.1=5\n',
      new Set()
    );
    expect(mobIssues.some((i) => i.message.includes('weights.1 count'))).toBe(true);

    const fakeAssets: AssetEntry[] = [
      {
        path: 'assets/minecraft/textures/block/diamond_ore_e.png',
        tags: { mediaType: 'texture', domain: 'block', subject: 'diamond_ore', variant: 'base', category: 'blocks', checkResolution: false },
        status: 'wip',
        edited: true,
        source: 'custom',
        sizeBytes: 120,
      },
    ];
    const emIssues = validateEmissiveAssets(fakeAssets, new Set(['assets/minecraft/textures/block/diamond_ore_e.png']));
    expect(emIssues).toHaveLength(1);
    expect(emIssues[0].path).toBe(EMISSIVE_PROPERTIES_PATH);
  });
});
