import { describe, expect, it } from 'vitest';
import {
  decodePngRgba,
  encodePngRgba,
  hasZeroAlphaRgbPixels,
  isCompletelyBlankRgba,
  resampleRgbaNearest,
} from '../pngCodec';
import { computeTextureCanvasDimensions } from '../pixelize';
import { validateAssets } from '../validation';
import type { AssetEntry } from '../types';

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

describe('resampleRgbaNearest', () => {
  it('upscales 16x16 to 128x128 with exact block replication and preserves alpha=0 RGB', () => {
    const srcW = 16;
    const srcH = 16;
    const src = new Uint8ClampedArray(srcW * srcH * 4);
    // Top-left pixel (0,0): Enderman emissive purple stored at alpha=0
    src[0] = 204; src[1] = 0; src[2] = 250; src[3] = 0;
    // Pixel (1,0): opaque green
    src[4] = 40; src[5] = 220; src[6] = 60; src[7] = 255;

    const dst = resampleRgbaNearest(src, srcW, srcH, 128, 128);
    expect(dst.length).toBe(128 * 128 * 4);

    // Every pixel in the 8x8 block for (0,0) preserves exact (204, 0, 250, 0)
    for (let y = 0; y < 8; y++) {
      for (let x = 0; x < 8; x++) {
        const i = (y * 128 + x) * 4;
        expect([dst[i], dst[i + 1], dst[i + 2], dst[i + 3]]).toEqual([204, 0, 250, 0]);
      }
    }
    // Block for (1,0) starts at x=8
    const b1 = 8 * 4;
    expect([dst[b1], dst[b1 + 1], dst[b1 + 2], dst[b1 + 3]]).toEqual([40, 220, 60, 255]);
    // Unchanged dims returns a fresh copy
    const same = resampleRgbaNearest(src, srcW, srcH, srcW, srcH);
    expect(same).not.toBe(src);
    expect(Array.from(same)).toEqual(Array.from(src));
  });
});

describe('computeTextureCanvasDimensions', () => {
  it('scales standard textures to project resolution and respects overrides & atlas guardrails', () => {
    expect(computeTextureCanvasDimensions({ width: 16, height: 16 }, { width: 16, height: 16 }, 128, false))
      .toEqual({ width: 128, height: 128 });
    expect(computeTextureCanvasDimensions({ width: 64, height: 32 }, { width: 64, height: 32 }, 32, false))
      .toEqual({ width: 128, height: 64 });
    expect(computeTextureCanvasDimensions({ width: 16, height: 16 }, { width: 16, height: 16 }, 32, true))
      .toEqual({ width: 32, height: 32 });
    // Oversized atlases and tall animated strips stay native unless explicitly overridden
    expect(computeTextureCanvasDimensions({ width: 256, height: 256 }, { width: 256, height: 256 }, 128, false))
      .toEqual({ width: 256, height: 256 });
    expect(computeTextureCanvasDimensions({ width: 16, height: 256 }, { width: 16, height: 256 }, 128, false))
      .toEqual({ width: 16, height: 256 });
    // Explicit override bypasses atlas guardrail
    expect(computeTextureCanvasDimensions({ width: 256, height: 256 }, { width: 256, height: 256 }, 32, true))
      .toEqual({ width: 512, height: 512 });
    // Automatic upscaling caps proportionally at 1024px max
    expect(computeTextureCanvasDimensions({ width: 64, height: 32 }, { width: 64, height: 32 }, 512, false))
      .toEqual({ width: 1024, height: 512 });
  });
});

describe('validateAssets with resolutionOverrides', () => {
  it('validates overridden textures against their per-texture target instead of project default', () => {
    const makeAsset = (path: string, width: number, height: number): AssetEntry => ({
      path,
      tags: {
        mediaType: 'texture',
        domain: 'Blocks',
        subject: 'test',
        variant: 'base',
        category: 'blocks',
        checkResolution: true,
      },
      status: 'wip',
      edited: true,
      source: 'edit',
      width,
      height,
      sizeBytes: 100,
    });

    const overriddenOk = makeAsset('assets/minecraft/textures/block/stone.png', 32, 32);
    const overriddenBad = makeAsset('assets/minecraft/textures/block/dirt.png', 16, 16);
    const normalBad = makeAsset('assets/minecraft/textures/block/sand.png', 16, 16);

    const issues = validateAssets(
      [overriddenOk, overriddenBad, normalBad],
      128,
      undefined,
      {
        [overriddenOk.path]: 32,
        [overriddenBad.path]: 32,
      }
    );

    expect(issues.map((i) => i.path)).toEqual([overriddenBad.path, normalBad.path]);
    expect(issues[0].message).toContain('override target 32x32');
    expect(issues[1].message).toContain('project target 128x128');
  });
});
