import { describe, expect, it } from 'vitest';
import {
  DEFAULT_NORMAL_PARAMS,
  LABPBR_METAL_PRESETS,
  autoMaskEmissiveSpecular,
  createDefaultNormalMap,
  createDefaultSpecularMap,
  decodeLabPbrForThreeJs,
  emissiveByteToPercent,
  emissivePercentToByte,
  generateLabPbrNormalMap,
  getPbrCompanionPaths,
  isPbrCompanionOfExisting,
  recomputeNormalsFromHeight,
} from '../labPbr';

describe('labPbr 1.3 engine', () => {
  it('resolves companion paths and detects _n/_s only when parent diffuse exists', () => {
    const info = getPbrCompanionPaths('assets/minecraft/textures/block/diamond_ore.png');
    expect(info.diffusePath).toBe('assets/minecraft/textures/block/diamond_ore.png');
    expect(info.normalPath).toBe('assets/minecraft/textures/block/diamond_ore_n.png');
    expect(info.specularPath).toBe('assets/minecraft/textures/block/diamond_ore_s.png');
    expect(info.companionKind).toBeNull();

    const set = new Set([
      'assets/minecraft/textures/block/diamond_ore.png',
      'assets/minecraft/textures/block/diamond_ore_n.png',
      'assets/minecraft/textures/block/diamond_ore_s.png',
      'assets/minecraft/textures/block/orphan_n.png',
    ]);
    expect(isPbrCompanionOfExisting('assets/minecraft/textures/block/diamond_ore_n.png', set)).toBe('normal');
    expect(isPbrCompanionOfExisting('assets/minecraft/textures/block/diamond_ore_s.png', set)).toBe('specular');
    expect(isPbrCompanionOfExisting('assets/minecraft/textures/block/orphan_n.png', set)).toBeNull();
    expect(isPbrCompanionOfExisting('assets/minecraft/textures/block/diamond_ore.png', set)).toBeNull();
  });

  it('includes all 8 hardcoded LabPBR metal presets (230..237)', () => {
    expect(LABPBR_METAL_PRESETS.map((m) => m.byte)).toEqual([230, 231, 232, 233, 234, 235, 236, 237]);
  });

  it('converts emissive percentages cleanly (0% -> 255 off, 1..254 glowing)', () => {
    expect(emissivePercentToByte(0)).toBe(255);
    expect(emissivePercentToByte(100)).toBe(254);
    expect(emissivePercentToByte(50)).toBe(127);
    expect(emissiveByteToPercent(255)).toBe(0);
    expect(emissiveByteToPercent(0)).toBe(0);
    expect(emissiveByteToPercent(254)).toBe(100);
    expect(emissiveByteToPercent(127)).toBe(50);
  });

  it('generates flat normals for uniform diffuse and bumped normals for edges, respecting invertHeight', () => {
    const flat = new Uint8ClampedArray(8 * 8 * 4);
    for (let i = 0; i < flat.length; i += 4) {
      flat[i] = 128;
      flat[i + 1] = 128;
      flat[i + 2] = 128;
      flat[i + 3] = 255;
    }
    const flatNorm = generateLabPbrNormalMap(flat, 8, 8, DEFAULT_NORMAL_PARAMS);
    expect(flatNorm[0]).toBe(128);
    expect(flatNorm[1]).toBe(128);
    expect(flatNorm[2]).toBe(255);
    expect(flatNorm[3]).toBeGreaterThanOrEqual(1);

    const step = new Uint8ClampedArray(8 * 8 * 4);
    for (let y = 0; y < 8; y++) {
      for (let x = 0; x < 8; x++) {
        const i = (y * 8 + x) * 4;
        const c = x >= 4 ? 240 : 20;
        step[i] = c;
        step[i + 1] = c;
        step[i + 2] = c;
        step[i + 3] = 255;
      }
    }
    const bump = generateLabPbrNormalMap(step, 8, 8, { ...DEFAULT_NORMAL_PARAMS, invertHeight: false });
    const inv = generateLabPbrNormalMap(step, 8, 8, { ...DEFAULT_NORMAL_PARAMS, invertHeight: true });
    // Pixel on edge (x=3, y=4) must have non-flat R normal and opposite sign when inverted
    const edgeOff = (4 * 8 + 3) * 4;
    expect(bump[edgeOff]).not.toBe(128);
    expect(Math.sign(bump[edgeOff] - 128)).toBe(-Math.sign(inv[edgeOff] - 128));
    // Seamless wrap causes border x=0 to react to x=7 bright edge
    expect(bump[(4 * 8 + 0) * 4]).not.toBe(128);
  });

  it('recomputes normals from painted height while preserving AO (B) and Height (A)', () => {
    const n = createDefaultNormalMap(6, 6);
    const center = (3 * 6 + 3) * 4;
    n[center + 2] = 90; // custom AO
    n[center + 3] = 60; // painted recessed height
    const out = recomputeNormalsFromHeight(n, 6, 6, 4, 1, true);
    expect(out[center + 2]).toBe(90);
    expect(out[center + 3]).toBe(60);
    // Neighbor right of recess should tilt toward it
    expect(out[(3 * 6 + 4) * 4]).not.toBe(128);
  });

  it('auto-masks bright/ore emissive pixels while keeping background at 255 (off)', () => {
    const diff = new Uint8ClampedArray(6 * 6 * 4);
    for (let i = 0; i < 36; i++) {
      const o = i * 4;
      // Stone gray background
      diff[o] = 110;
      diff[o + 1] = 110;
      diff[o + 2] = 110;
      diff[o + 3] = 255;
    }
    // Bright cyan diamond ore vein pixel
    const vein = (2 * 6 + 2) * 4;
    diff[vein] = 75;
    diff[vein + 1] = 240;
    diff[vein + 2] = 235;
    diff[vein + 3] = 255;

    const spec = createDefaultSpecularMap(6, 6);
    const masked = autoMaskEmissiveSpecular(diff, spec, 6, 6, {
      threshold: 75,
      glowByte: 220,
      detectOreVeins: true,
    });
    expect(masked[vein + 3]).toBe(220);
    expect(masked[3]).toBe(255); // background pixel remains non-emissive
  });

  it('decodes LabPBR maps into exact Three.js PBR buffers', () => {
    const diff = new Uint8ClampedArray([200, 100, 50, 255, 200, 100, 50, 255]);
    const norm = new Uint8ClampedArray([128, 128, 180, 255, 255, 128, 255, 255]);
    const spec = new Uint8ClampedArray([255, 231, 0, 254, 0, 10, 0, 255]);

    const dec = decodeLabPbrForThreeJs(diff, norm, spec, 2, 1);
    // Pixel 0: flat normal Z~255, mirror smooth -> roughness 0, gold (231) -> metal 255, max emissive (254)
    expect(dec.normalRgba[2]).toBeGreaterThanOrEqual(254);
    expect(dec.roughnessRgba[0]).toBe(0);
    expect(dec.metalnessRgba[0]).toBe(255);
    expect(dec.emissiveRgba[0]).toBe(200);
    expect(dec.aoRgba[0]).toBe(180);

    // Pixel 1: matte -> roughness 255, dielectric (10) -> metal 0, non-emissive (255) -> black
    expect(dec.roughnessRgba[4]).toBe(255);
    expect(dec.metalnessRgba[4]).toBe(0);
    expect(dec.emissiveRgba[4]).toBe(0);
    expect(dec.emissiveRgba[5]).toBe(0);
    expect(dec.emissiveRgba[6]).toBe(0);
  });
});
