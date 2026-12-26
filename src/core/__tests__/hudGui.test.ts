import { describe, expect, it } from 'vitest';
import {
  CONTAINER_SCREENS,
  LEGACY_ATLAS_SLICES,
  MODERN_HUD_SPRITES,
  buildNineSliceMcmeta,
  getHudGuiTabForPath,
  isHudGuiAssetPath,
  parseNineSliceMcmeta,
  scaleAtlasRect,
  sliceRgbaRegion,
  writeRgbaRegion,
} from '../hudGui';
import {
  DARK_MODE_PRESETS,
  applyDarkModeGuiRgba,
  matchesDarkModeScope,
} from '../darkModeGui';

describe('hudGui core helpers', () => {
  it('defines all 11 container screens with valid paths and zones', () => {
    expect(CONTAINER_SCREENS).toHaveLength(11);
    const ids = new Set(CONTAINER_SCREENS.map((c) => c.id));
    for (const req of [
      'inventory',
      'crafting_table',
      'generic_54',
      'furnace',
      'blast_furnace',
      'anvil',
      'enchanting_table',
      'brewing_stand',
      'beacon',
      'hopper',
      'shulker_box',
    ]) {
      expect(ids.has(req)).toBe(true);
    }
  });

  it('scales legacy atlas slice coordinates proportionally for HD packs', () => {
    const hotbar = LEGACY_ATLAS_SLICES[MODERN_HUD_SPRITES.hotbar];
    const scaled = scaleAtlasRect(hotbar, 512);
    expect(scaled).toEqual({ x: 0, y: 0, w: 364, h: 44 });
  });

  it('slices and writes back RGBA regions preserving straight alpha', () => {
    const atlas = {
      width: 4,
      height: 4,
      data: new Uint8ClampedArray(4 * 4 * 4),
    };
    // Put zero-alpha RGB pixel at (2, 1)
    const idx = (1 * 4 + 2) * 4;
    atlas.data[idx] = 200;
    atlas.data[idx + 1] = 10;
    atlas.data[idx + 2] = 250;
    atlas.data[idx + 3] = 0;

    const patch = sliceRgbaRegion(atlas, 1, 1, 2, 2);
    expect(patch.width).toBe(2);
    expect(patch.height).toBe(2);
    // (2,1) in atlas is (1,0) in patch
    expect(Array.from(patch.data.subarray(4, 8))).toEqual([200, 10, 250, 0]);

    const modified = {
      width: 2,
      height: 2,
      data: new Uint8ClampedArray([
        10, 20, 30, 255,
        200, 10, 250, 0,
        40, 50, 60, 255,
        70, 80, 90, 128,
      ]),
    };
    const written = writeRgbaRegion(atlas, modified, 1, 1);
    // Verify original untouched and target updated
    expect(atlas.data[(1 * 4 + 1) * 4 + 3]).toBe(0);
    expect(Array.from(written.data.subarray((1 * 4 + 1) * 4, (1 * 4 + 1) * 4 + 4))).toEqual([
      10, 20, 30, 255,
    ]);
    expect(Array.from(written.data.subarray((2 * 4 + 2) * 4, (2 * 4 + 2) * 4 + 4))).toEqual([
      70, 80, 90, 128,
    ]);
  });

  it('parses and builds uniform and asymmetric 9-slice mcmeta JSON', () => {
    const raw = JSON.stringify({
      animation: { frametime: 2 },
      gui: { scaling: { type: 'nine_slice', width: 200, height: 20, border: 3 } },
    });
    const parsed = parseNineSliceMcmeta(raw);
    expect(parsed.border).toEqual({ left: 3, top: 3, right: 3, bottom: 3 });

    const updatedJson = buildNineSliceMcmeta(raw, {
      width: 200,
      height: 20,
      border: { left: 4, top: 2, right: 5, bottom: 3 },
      stretchInner: true,
    });
    const updated = JSON.parse(updatedJson);
    expect(updated.animation).toEqual({ frametime: 2 });
    expect(updated.gui.scaling).toEqual({
      type: 'nine_slice',
      width: 200,
      height: 20,
      border: { left: 4, top: 2, right: 5, bottom: 3 },
      stretch_inner: true,
    });

    const uniformJson = buildNineSliceMcmeta(null, {
      width: 18,
      height: 18,
      border: { left: 2, top: 2, right: 2, bottom: 2 },
    });
    expect(JSON.parse(uniformJson).gui.scaling.border).toBe(2);
  });

  it('routes HUD/GUI asset paths cleanly and excludes title screen assets', () => {
    expect(isHudGuiAssetPath('assets/minecraft/textures/gui/sprites/hud/hotbar.png')).toBe(true);
    expect(isHudGuiAssetPath('assets/minecraft/textures/gui/container/inventory.png')).toBe(true);
    expect(isHudGuiAssetPath('assets/minecraft/textures/gui/icons.png')).toBe(true);
    expect(isHudGuiAssetPath('assets/minecraft/textures/gui/title/minecraft.png')).toBe(false);
    expect(getHudGuiTabForPath('assets/minecraft/textures/gui/container/furnace.png')).toBe('containers');
    expect(getHudGuiTabForPath('assets/minecraft/textures/gui/sprites/widget/button.png')).toBe('containers');
    expect(getHudGuiTabForPath('assets/minecraft/textures/gui/sprites/hud/crosshair.png')).toBe('hud');
  });
});

describe('darkModeGui', () => {
  it('darkens neutral panel and slot grays while preserving saturated colored icons', () => {
    const src = {
      width: 4,
      height: 1,
      data: new Uint8ClampedArray([
        198, 198, 198, 255, // #C6C6C6 neutral panel
        139, 139, 139, 255, // #8B8B8B slot interior
        255, 80, 20, 255,   // saturated orange flame icon
        0, 0, 0, 0,         // transparent
      ]),
    };

    const out = applyDarkModeGuiRgba(src, DARK_MODE_PRESETS.obsidian.options);
    const panelLuma = out.data[0] * 0.2126 + out.data[1] * 0.7152 + out.data[2] * 0.0722;
    const slotLuma = out.data[4] * 0.2126 + out.data[5] * 0.7152 + out.data[6] * 0.0722;

    expect(panelLuma).toBeLessThan(80);
    expect(slotLuma).toBeLessThan(panelLuma);
    // Saturated orange icon preserved verbatim
    expect(Array.from(out.data.subarray(8, 12))).toEqual([255, 80, 20, 255]);
    // Transparent pixel preserved
    expect(out.data[15]).toBe(0);
  });

  it('filters Dark Mode scopes accurately and excludes title/boss_bar', () => {
    expect(
      matchesDarkModeScope('assets/minecraft/textures/gui/container/inventory.png', {
        containers: true,
        widgets: false,
        tooltips: false,
      })
    ).toBe(true);
    expect(
      matchesDarkModeScope('assets/minecraft/textures/gui/sprites/hud/hotbar.png', {
        containers: false,
        widgets: true,
        tooltips: false,
      })
    ).toBe(true);
    expect(
      matchesDarkModeScope('assets/minecraft/textures/gui/sprites/tooltip/background.png', {
        containers: false,
        widgets: false,
        tooltips: true,
      })
    ).toBe(true);
    expect(
      matchesDarkModeScope('assets/minecraft/textures/gui/title/minecraft.png', {
        containers: true,
        widgets: true,
        tooltips: true,
      })
    ).toBe(false);
    expect(
      matchesDarkModeScope('assets/minecraft/textures/gui/sprites/boss_bar/red_progress.png', {
        containers: true,
        widgets: true,
        tooltips: true,
      })
    ).toBe(false);
  });
});
