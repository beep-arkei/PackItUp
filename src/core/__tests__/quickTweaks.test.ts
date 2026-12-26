import { describe, expect, it } from 'vitest';
import {
  QUICK_TWEAKS_CATALOG,
  resolveQuickTweakTargets,
  shouldForceMonoForTweak,
  transformCleanGlassRgba,
  transformLowerFireRgba,
  transformLowerShieldModelJson,
  transformOpacityRgba,
  transformOutlinedOreRgba,
  transformShorterSwordRgba,
} from '../quickTweaks';

describe('quickTweaks transforms', () => {
  it('shifts each fire animation frame down independently without bleeding into adjacent frames', () => {
    const w = 16;
    const h = 32; // 2 frames
    const data = new Uint8ClampedArray(w * h * 4);
    // Frame 0 top row (y=0) painted orange
    data[0] = 255; data[1] = 120; data[2] = 0; data[3] = 255;
    // Frame 1 top row (y=16) painted blue (soul fire marker)
    const f1 = 16 * w * 4;
    data[f1] = 0; data[f1 + 1] = 200; data[f1 + 2] = 255; data[f1 + 3] = 255;

    const out = transformLowerFireRgba({ width: w, height: h, data }, 50); // shift = 8
    // Frame 0 row 0 cleared
    expect(out.data[3]).toBe(0);
    // Frame 0 marker landed at y=8
    const m0 = 8 * w * 4;
    expect(Array.from(out.data.subarray(m0, m0 + 4))).toEqual([255, 120, 0, 255]);
    // Frame 1 row 16 cleared (no bleed from Frame 0)
    expect(out.data[f1 + 3]).toBe(0);
    // Frame 1 marker landed at y=24
    const m1 = 24 * w * 4;
    expect(Array.from(out.data.subarray(m1, m1 + 4))).toEqual([0, 200, 255, 255]);
  });

  it('shortens sword blade while preserving lower-left hilt pixels', () => {
    const w = 16;
    const h = 16;
    const data = new Uint8ClampedArray(w * h * 4);
    // Hilt pixel at (2, 13)
    const hilt = (13 * w + 2) * 4;
    data[hilt] = 100; data[hilt + 1] = 60; data[hilt + 2] = 30; data[hilt + 3] = 255;
    // Tip pixel at (15, 0)
    const tip = (0 * w + 15) * 4;
    data[tip] = 80; data[tip + 1] = 230; data[tip + 2] = 230; data[tip + 3] = 255;

    const out = transformShorterSwordRgba({ width: w, height: h, data }, 3);
    // Hilt preserved verbatim
    expect(Array.from(out.data.subarray(hilt, hilt + 4))).toEqual([100, 60, 30, 255]);
    // Original tip cleared
    expect(out.data[tip + 3]).toBe(0);
    // Tip moved inward to (12, 3)
    const newTip = (3 * w + 12) * 4;
    expect(Array.from(out.data.subarray(newTip, newTip + 4))).toEqual([80, 230, 230, 255]);
  });

  it('scales opacity cleanly and clears fully at 0%', () => {
    const src = {
      width: 1,
      height: 1,
      data: new Uint8ClampedArray([200, 100, 50, 200]),
    };
    expect(transformOpacityRgba(src, 50).data[3]).toBe(100);
    expect(Array.from(transformOpacityRgba(src, 0).data)).toEqual([0, 0, 0, 0]);
  });

  it('cleans clear glass interior glare and respects keepOuterRim', () => {
    const w = 16;
    const h = 16;
    const data = new Uint8ClampedArray(w * h * 4);
    // Outer rim opaque white
    for (let i = 0; i < w; i++) {
      data[(0 * w + i) * 4] = 255; data[(0 * w + i) * 4 + 3] = 255;
      data[((h - 1) * w + i) * 4] = 255; data[((h - 1) * w + i) * 4 + 3] = 255;
    }
    // Single interior glare pixel at (5,5)
    data[(5 * w + 5) * 4] = 255; data[(5 * w + 5) * 4 + 3] = 255;

    const keepRim = transformCleanGlassRgba({ width: w, height: h, data }, true);
    expect(keepRim.data[(0 * w + 0) * 4 + 3]).toBe(255);
    expect(keepRim.data[(5 * w + 5) * 4 + 3]).toBe(0);

    const noRim = transformCleanGlassRgba({ width: w, height: h, data }, false);
    expect(noRim.data[(0 * w + 0) * 4 + 3]).toBe(0);
    expect(noRim.data[(5 * w + 5) * 4 + 3]).toBe(0);
  });

  it('extracts dominant mineral color and outlines ore blocks', () => {
    const w = 16;
    const h = 16;
    const data = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < data.length; i += 4) {
      data[i] = 128; data[i + 1] = 128; data[i + 2] = 128; data[i + 3] = 255;
    }
    // Diamond cyan ore pixels
    for (let x = 5; x <= 7; x++) {
      const idx = (6 * w + x) * 4;
      data[idx] = 40; data[idx + 1] = 220; data[idx + 2] = 230; data[idx + 3] = 255;
    }
    const out = transformOutlinedOreRgba(
      { width: w, height: h, data },
      1,
      true,
      '#000000',
      'assets/minecraft/textures/block/diamond_ore.png'
    );
    // Border pixel (0,0) should match cyan (blue & green much higher than red)
    expect(out.data[2]).toBeGreaterThan(out.data[0] + 100);
    expect(out.data[1]).toBeGreaterThan(out.data[0] + 100);
    // Interior stone pixel (2,2) untouched
    const stone = (2 * w + 2) * 4;
    expect(Array.from(out.data.subarray(stone, stone + 4))).toEqual([128, 128, 128, 255]);
  });

  it('lowers both firstperson right and left shield translations', () => {
    const raw = JSON.stringify({
      display: {
        firstperson_righthand: { rotation: [0, 180, 5], translation: [-10, 2, -10] },
      },
    });
    const out = JSON.parse(transformLowerShieldModelJson(raw, -4.5));
    expect(out.display.firstperson_righthand.translation).toEqual([-10, -4.5, -10]);
    expect(out.display.firstperson_righthand.rotation).toEqual([0, 180, 5]);
    expect(out.display.firstperson_lefthand.translation).toEqual([0, -4.5, 0]);
  });

  it('resolves target paths across all 14 quick tweaks and respects mono SFX rules', () => {
    expect(QUICK_TWEAKS_CATALOG).toHaveLength(14);
    const samplePaths = [
      'assets/minecraft/textures/block/fire_0.png',
      'assets/minecraft/textures/block/soul_fire_1.png',
      'assets/minecraft/textures/item/diamond_sword.png',
      'assets/minecraft/textures/misc/pumpkinblur.png',
      'assets/minecraft/textures/block/glass.png',
      'assets/minecraft/textures/block/red_stained_glass.png',
      'assets/minecraft/textures/block/deepslate_diamond_ore.png',
      'assets/minecraft/textures/environment/rain.png',
      'assets/minecraft/models/item/shield.json',
      'assets/minecraft/textures/misc/underwater.png',
      'assets/minecraft/sounds/ambient/weather/rain1.ogg',
      'assets/minecraft/sounds/portal/portal.ogg',
      'assets/minecraft/sounds/mob/villager/idle1.ogg',
      'assets/minecraft/sounds/mob/ghast/scream1.ogg',
      'assets/minecraft/sounds/tile/piston/in.ogg',
      'assets/minecraft/sounds/ambient/weather/thunder1.ogg',
    ];
    for (const def of QUICK_TWEAKS_CATALOG) {
      expect(resolveQuickTweakTargets(def.id, samplePaths).length).toBeGreaterThanOrEqual(1);
    }
    expect(shouldForceMonoForTweak('assets/minecraft/sounds/mob/villager/idle1.ogg')).toBe(true);
    expect(shouldForceMonoForTweak('assets/minecraft/sounds/ambient/weather/rain1.ogg')).toBe(false);
  });
});
