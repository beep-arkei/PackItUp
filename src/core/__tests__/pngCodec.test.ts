import { describe, expect, it } from 'vitest';
import { decodePngRgba, encodePngRgba, hasZeroAlphaRgbPixels, isCompletelyBlankRgba } from '../pngCodec';

describe('pngCodec (straight-alpha preservation)', () => {
  it('round-trips Enderman-style alpha=0 RGB pixels without wiping them', async () => {
    const width = 4;
    const height = 2;
    const rgba = new Uint8ClampedArray(width * height * 4);
    // Pixel (0,0): Enderman emissive purple eye stored with alpha = 0!
    rgba[0] = 204; rgba[1] = 0; rgba[2] = 250; rgba[3] = 0;
    // Pixel (1,0): Bright magenta pupil stored with alpha = 0!
    rgba[4] = 224; rgba[5] = 121; rgba[6] = 250; rgba[7] = 0;
    // Pixel (2,0): Standard opaque pixel
    rgba[8] = 25; rgba[9] = 30; rgba[10] = 35; rgba[11] = 255;
    // Pixel (3,0): Semi-transparent pixel
    rgba[12] = 100; rgba[13] = 200; rgba[14] = 50; rgba[15] = 128;

    expect(hasZeroAlphaRgbPixels(rgba)).toBe(true);
    expect(isCompletelyBlankRgba(rgba)).toBe(false);

    const pngBuf = await encodePngRgba(width, height, rgba);
    const decoded = await decodePngRgba(pngBuf);

    expect(decoded).not.toBeNull();
    expect(decoded!.width).toBe(width);
    expect(decoded!.height).toBe(height);
    expect(decoded!.hasZeroAlphaRgb).toBe(true);
    // Exact byte-for-byte preservation — alpha=0 RGB NOT wiped!
    expect(Array.from(decoded!.data)).toEqual(Array.from(rgba));
  });

  it('detects completely blank RGBA buffers and returns null for invalid bytes', async () => {
    const blank = new Uint8ClampedArray(4 * 4 * 4);
    expect(isCompletelyBlankRgba(blank)).toBe(true);
    expect(hasZeroAlphaRgbPixels(blank)).toBe(false);

    const bad = new Uint8Array([1, 2, 3, 4, 5]).buffer;
    expect(await decodePngRgba(bad)).toBeNull();
  });
});
