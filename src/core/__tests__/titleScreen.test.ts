import { describe, expect, it } from 'vitest';
import {
  rotateRgba90CW,
  sliceEquirectangularToCubemap,
  sliceWidePhotoToCubemap,
  smartFitLogoRgba,
  type RgbaImage,
} from '../panoramaSlicer';
import {
  TITLE_SCREEN_PATHS,
  getTitleScreenTabForPath,
  isTitleScreenAssetPath,
} from '../titleScreen';

function makeGradientEquirect(width: number, height: number): RgbaImage {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      data[i] = Math.round((x / (width - 1)) * 255);
      data[i + 1] = Math.round((y / (height - 1)) * 255);
      data[i + 2] = 128;
      data[i + 3] = 255;
    }
  }
  return { width, height, data };
}

function makeSkyGroundPhoto(width: number, height: number): RgbaImage {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    const isTop = y < height / 2;
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      data[i] = isTop ? 60 : 90;
      data[i + 1] = isTop ? 140 : 70;
      data[i + 2] = isTop ? 230 : 40;
      data[i + 3] = 255;
    }
  }
  return { width, height, data };
}

describe('panoramaSlicer', () => {
  it('slices equirectangular source into 6 faces with yaw rotation and seamless edges', () => {
    const src = makeGradientEquirect(64, 32);
    const baseFaces = sliceEquirectangularToCubemap(src, {
      mode: 'equirectangular',
      faceSize: 16,
      yawDeg: 0,
      mirrorEdges: false,
      blurRadius: 0,
      vignetteStrength: 0,
    });
    expect(baseFaces).toHaveLength(6);
    for (const f of baseFaces) {
      expect(f.width).toBe(16);
      expect(f.height).toBe(16);
      expect(f.data.length).toBe(16 * 16 * 4);
    }

    // Face 0 right edge matches Face 1 left edge across the shared cube seam
    const midY = 8;
    const f0RightIdx = (midY * 16 + 15) * 4;
    const f1LeftIdx = (midY * 16 + 0) * 4;
    expect(Math.abs(baseFaces[0].data[f0RightIdx] - baseFaces[1].data[f1LeftIdx])).toBeLessThan(12);
    expect(Math.abs(baseFaces[0].data[f0RightIdx + 1] - baseFaces[1].data[f1LeftIdx + 1])).toBeLessThan(12);

    // Yaw rotation shifts the sampled pixels on Face 0
    const rotatedFaces = sliceEquirectangularToCubemap(src, {
      mode: 'equirectangular',
      faceSize: 16,
      yawDeg: 90,
      mirrorEdges: false,
      blurRadius: 0,
      vignetteStrength: 0,
    });
    const centerIdx = (8 * 16 + 8) * 4;
    expect(rotatedFaces[0].data[centerIdx]).not.toBe(baseFaces[0].data[centerIdx]);
  });

  it('slices wide photo with color-matched sky/ground caps and mirrored seams', () => {
    const src = makeSkyGroundPhoto(64, 32);
    const faces = sliceWidePhotoToCubemap(src, {
      mode: 'wide-photo',
      faceSize: 16,
      yawDeg: 0,
      mirrorEdges: true,
      blurRadius: 0,
      vignetteStrength: 0,
    });
    expect(faces).toHaveLength(6);
    // Face 4 (top) is blue-dominant sky, Face 5 (bottom) is brown-dominant ground
    const centerIdx = (8 * 16 + 8) * 4;
    expect(faces[4].data[centerIdx + 2]).toBeGreaterThan(faces[4].data[centerIdx]);
    expect(faces[5].data[centerIdx]).toBeGreaterThan(faces[5].data[centerIdx + 2]);
  });

  it('rotates RGBA 90 degrees clockwise while preserving straight alpha', () => {
    const src: RgbaImage = {
      width: 2,
      height: 2,
      data: new Uint8ClampedArray([
        204, 0, 250, 0,   // (0,0) hidden alpha=0 RGB
        10, 20, 30, 255,  // (1,0)
        40, 50, 60, 255,  // (0,1)
        70, 80, 90, 255,  // (1,1)
      ]),
    };
    const rot = rotateRgba90CW(src);
    expect(rot.width).toBe(2);
    expect(rot.height).toBe(2);
    // (0,0) moves to (1,0)
    expect(Array.from(rot.data.subarray(4, 8))).toEqual([204, 0, 250, 0]);
    // (0,1) moves to (0,0)
    expect(Array.from(rot.data.subarray(0, 4))).toEqual([40, 50, 60, 255]);
  });

  it('smart-fits custom logos onto transparent canvas matching target aspect ratio', () => {
    const sq: RgbaImage = {
      width: 64,
      height: 64,
      data: new Uint8ClampedArray(64 * 64 * 4).fill(255),
    };
    const fitted = smartFitLogoRgba(sq, 4, 256, 10);
    expect(fitted.width).toBe(320);
    expect(fitted.height).toBe(80);
    expect(fitted.width / fitted.height).toBe(4);
    // Outer left corner should be transparent padding
    expect(fitted.data[3]).toBe(0);
    // Center pixel should be opaque logo content
    const center = (40 * 320 + 160) * 4;
    expect(fitted.data[center + 3]).toBe(255);
  });
});

describe('titleScreen helpers', () => {
  it('identifies title screen asset paths and maps them to matching tabs', () => {
    expect(isTitleScreenAssetPath(TITLE_SCREEN_PATHS.panoramaFaces[0])).toBe(true);
    expect(getTitleScreenTabForPath(TITLE_SCREEN_PATHS.panoramaFaces[3])).toBe('panorama');
    expect(isTitleScreenAssetPath(TITLE_SCREEN_PATHS.logo)).toBe(true);
    expect(getTitleScreenTabForPath(TITLE_SCREEN_PATHS.edition)).toBe('logo');
    expect(isTitleScreenAssetPath(TITLE_SCREEN_PATHS.loadingLogo)).toBe(true);
    expect(getTitleScreenTabForPath(TITLE_SCREEN_PATHS.loadingLogo)).toBe('loading');
    expect(isTitleScreenAssetPath(TITLE_SCREEN_PATHS.splashes)).toBe(true);
    expect(getTitleScreenTabForPath(TITLE_SCREEN_PATHS.splashes)).toBe('splashes');
    expect(isTitleScreenAssetPath(TITLE_SCREEN_PATHS.modernButtons.normal)).toBe(true);
    expect(getTitleScreenTabForPath(TITLE_SCREEN_PATHS.legacyWidgets)).toBe('buttons');
    expect(isTitleScreenAssetPath('assets/minecraft/textures/block/stone.png')).toBe(false);
  });
});
