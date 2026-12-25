import { describe, expect, it } from 'vitest';
import {
  detectDominantBorderColor,
  perceptualColorDistance,
  removeBorderBackground,
  removeColorAtPoint,
} from '../backgroundRemover';

function makeImage(
  w: number,
  h: number,
  fill: [number, number, number, number]
): Uint8ClampedArray {
  const buf = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    buf[i * 4] = fill[0];
    buf[i * 4 + 1] = fill[1];
    buf[i * 4 + 2] = fill[2];
    buf[i * 4 + 3] = fill[3];
  }
  return buf;
}

function setPx(
  buf: Uint8ClampedArray,
  w: number,
  x: number,
  y: number,
  rgba: [number, number, number, number]
): void {
  const i = (y * w + x) * 4;
  buf[i] = rgba[0];
  buf[i + 1] = rgba[1];
  buf[i + 2] = rgba[2];
  buf[i + 3] = rgba[3];
}

function getA(buf: Uint8ClampedArray, w: number, x: number, y: number): number {
  return buf[(y * w + x) * 4 + 3];
}

describe('backgroundRemover', () => {
  it('computes perceptual color distance normalized to 0..255', () => {
    expect(perceptualColorDistance(0, 0, 0, 0, 0, 0)).toBe(0);
    expect(perceptualColorDistance(255, 255, 255, 0, 0, 0)).toBeCloseTo(255, 0);
    expect(perceptualColorDistance(240, 240, 240, 250, 250, 250)).toBeLessThan(12);
  });

  it('detects dominant border backdrop even when a subject touches one edge', () => {
    const w = 12;
    const h = 12;
    const img = makeImage(w, h, [245, 245, 245, 255]);
    // Dark subject touching bottom edge
    for (let y = 6; y < 12; y++) {
      for (let x = 4; x < 8; x++) {
        setPx(img, w, x, y, [80, 20, 30, 255]);
      }
    }
    const bg = detectDominantBorderColor(img, w, h);
    expect(bg).not.toBeNull();
    expect(bg![0]).toBeGreaterThan(235);
    expect(bg![1]).toBeGreaterThan(235);
    expect(bg![2]).toBeGreaterThan(235);
  });

  it('removes outer border backdrop, preserves enclosed pocket unless includeInterior is true, and defringes halo', () => {
    const w = 9;
    const h = 9;
    const img = makeImage(w, h, [255, 255, 255, 255]);
    // Ring of dark red subject enclosing a white interior pixel at (4,4)
    for (let y = 2; y <= 6; y++) {
      for (let x = 2; x <= 6; x++) {
        setPx(img, w, x, y, [140, 20, 20, 255]);
      }
    }
    setPx(img, w, 4, 4, [255, 255, 255, 255]);
    // Faint off-white anti-aliased halo on outer top edge of subject (4,2)
    setPx(img, w, 4, 2, [235, 232, 232, 255]);

    const noInterior = removeBorderBackground(img, w, h, {
      tolerance: 18,
      includeInterior: false,
      defringe: 1,
    });
    expect(getA(noInterior.data, w, 0, 0)).toBe(0);
    expect(getA(noInterior.data, w, 3, 3)).toBe(255); // solid subject kept
    expect(getA(noInterior.data, w, 4, 4)).toBe(255); // enclosed pocket kept
    expect(getA(noInterior.data, w, 4, 2)).toBe(0); // halo defringed

    const withInterior = removeBorderBackground(img, w, h, {
      tolerance: 18,
      includeInterior: true,
      defringe: 0,
    });
    expect(getA(withInterior.data, w, 4, 4)).toBe(0); // enclosed pocket removed
    expect(getA(withInterior.data, w, 3, 3)).toBe(255);
  });

  it('removes color at clicked point contiguously or globally', () => {
    const w = 6;
    const h = 6;
    const img = makeImage(w, h, [250, 250, 250, 255]);
    // Vertical wall dividing left and right white regions
    for (let y = 0; y < h; y++) {
      setPx(img, w, 3, y, [30, 30, 30, 255]);
    }

    const contig = removeColorAtPoint(img, w, h, 0, 0, {
      tolerance: 10,
      contiguous: true,
      defringe: 0,
    });
    expect(getA(contig.data, w, 1, 1)).toBe(0); // left side cleared
    expect(getA(contig.data, w, 5, 5)).toBe(255); // right side untouched

    const global = removeColorAtPoint(img, w, h, 0, 0, {
      tolerance: 10,
      contiguous: false,
      defringe: 0,
    });
    expect(getA(global.data, w, 1, 1)).toBe(0);
    expect(getA(global.data, w, 5, 5)).toBe(0); // both sides cleared
    expect(getA(global.data, w, 3, 3)).toBe(255); // dark wall kept
  });
});
