import { describe, expect, it } from 'vitest';
import {
  applyDodgeBurnColor,
  blendChannel,
  cleanPixelPerfectStroke,
  createFullSelection,
  createMagicWandSelection,
  createRectSelection,
  flipRgbaHorizontal,
  flipRgbaVertical,
  generateAutoOutline,
  getEllipsePixels,
  invertSelectionMask,
  replaceColorInBuffer,
  rotateRgba90CCW,
  wrapOffsetRgba,
} from '../pixelOps';

describe('pixelOps', () => {
  it('computes all 5 layer blend modes accurately', () => {
    expect(blendChannel(100, 200, 'normal')).toBe(200);
    expect(blendChannel(255, 128, 'multiply')).toBe(128);
    expect(blendChannel(0, 200, 'screen')).toBe(200);
    expect(blendChannel(200, 100, 'add')).toBe(255);
    expect(blendChannel(64, 128, 'overlay')).toBe(64);
  });

  it('builds, inverts, and wand-selects pixel masks', () => {
    const rect = createRectSelection(4, 4, 1, 1, 2, 2);
    expect(rect[5]).toBe(1);
    expect(rect[10]).toBe(1);
    expect(rect[0]).toBe(0);

    const inv = invertSelectionMask(rect);
    expect(inv[5]).toBe(0);
    expect(inv[0]).toBe(1);

    const full = createFullSelection(2, 2);
    expect(Array.from(full)).toEqual([1, 1, 1, 1]);

    const rgba = new Uint8ClampedArray(4 * 4 * 4);
    rgba[(1 * 4 + 1) * 4] = 200; rgba[(1 * 4 + 1) * 4 + 3] = 255;
    rgba[(1 * 4 + 2) * 4] = 200; rgba[(1 * 4 + 2) * 4 + 3] = 255;
    const wand = createMagicWandSelection(rgba, 4, 4, 1, 1, 10, true);
    expect(wand[5]).toBe(1);
    expect(wand[6]).toBe(1);
    expect(wand[0]).toBe(0);
  });

  it('removes L-shaped corner doubles in pixel-perfect strokes and rasterizes ellipses', () => {
    const cleaned = cleanPixelPerfectStroke([
      [0, 0],
      [1, 0],
      [1, 1],
      [2, 1],
    ]);
    expect(cleaned).toEqual([
      [0, 0],
      [1, 1],
      [2, 1],
    ]);
    const outline = getEllipsePixels(0, 0, 6, 6, false);
    const filled = getEllipsePixels(0, 0, 6, 6, true);
    expect(filled.length).toBeGreaterThan(outline.length);
  });

  it('applies dodge/burn and color replacement honoring alpha lock', () => {
    expect(applyDodgeBurnColor(100, 100, 100, false, 20)).toEqual([120, 120, 120]);
    expect(applyDodgeBurnColor(10, 10, 10, true, 20)).toEqual([0, 0, 0]);

    const buf = new Uint8ClampedArray([
      255, 0, 0, 255,
      255, 0, 0, 0,
    ]);
    const replaced = replaceColorInBuffer(buf, 2, 1, 0, 0, [0, 255, 0, 255], 5, null, true);
    expect(Array.from(replaced.subarray(0, 4))).toEqual([0, 255, 0, 255]);
    expect(Array.from(replaced.subarray(4, 8))).toEqual([255, 0, 0, 0]);
  });

  it('performs flip, CCW rotate, wrap shift, and outer/inner 1px auto-outline', () => {
    const img = new Uint8ClampedArray([
      10, 20, 30, 255, 40, 50, 60, 255,
      70, 80, 90, 255, 100, 110, 120, 255,
    ]);
    expect(Array.from(flipRgbaHorizontal(img, 2, 2).subarray(0, 4))).toEqual([40, 50, 60, 255]);
    expect(Array.from(flipRgbaVertical(img, 2, 2).subarray(0, 4))).toEqual([70, 80, 90, 255]);
    expect(Array.from(rotateRgba90CCW(img, 2, 2).data.subarray(0, 4))).toEqual([40, 50, 60, 255]);
    expect(Array.from(wrapOffsetRgba(img, 2, 2, 1, 1).subarray(0, 4))).toEqual([100, 110, 120, 255]);

    const dot = new Uint8ClampedArray(3 * 3 * 4);
    dot[(1 * 3 + 1) * 4 + 3] = 255;
    const outer = generateAutoOutline(dot, 3, 3, [255, 0, 0, 255], 'outer');
    expect(outer[(0 * 3 + 1) * 4 + 3]).toBe(255); // top neighbor outlined
    expect(outer[(0 * 3 + 0) * 4 + 3]).toBe(0);   // diagonal untouched (4-neighbor)

    const inner = generateAutoOutline(dot, 3, 3, [0, 0, 255, 255], 'inner');
    expect(Array.from(inner.subarray((1 * 3 + 1) * 4, (1 * 3 + 1) * 4 + 4))).toEqual([0, 0, 255, 255]);
  });
});
