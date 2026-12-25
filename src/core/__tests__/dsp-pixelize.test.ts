import { describe, expect, it } from 'vitest';
import {
  computeRecommendedDimensions,
  pixelizeImageData,
} from '../pixelize';
import {
  FFT_SIZE,
  applyAdaptiveNoiseGate,
  applySpectralNoiseReduction,
  fftRadix2,
} from '../../components/editors/audio/audioCleanupDsp';

describe('pixelize engine', () => {
  it('computes texture-aware recommended dimensions proportionally', () => {
    expect(
      computeRecommendedDimensions({ width: 16, height: 16 }, { width: 16, height: 16 }, 32)
    ).toEqual({ width: 32, height: 32 });

    expect(
      computeRecommendedDimensions({ width: 64, height: 32 }, { width: 64, height: 32 }, 32)
    ).toEqual({ width: 128, height: 64 });

    expect(
      computeRecommendedDimensions({ width: 16, height: 256 }, { width: 16, height: 256 }, 32)
    ).toEqual({ width: 32, height: 512 });
  });

  it('downsamples cleanly with area, nearest, and center algorithms', () => {
    const sw = 4;
    const sh = 4;
    const data = new Uint8ClampedArray(sw * sh * 4);
    for (let y = 0; y < sh; y++) {
      for (let x = 0; x < sw; x++) {
        const i = (y * sw + x) * 4;
        data[i] = x < 2 ? 200 : 40;
        data[i + 1] = y < 2 ? 120 : 20;
        data[i + 2] = 60;
        data[i + 3] = 255;
      }
    }

    for (const algorithm of ['area', 'nearest', 'center'] as const) {
      const out = pixelizeImageData(
        { width: sw, height: sh, data },
        {
          targetWidth: 2,
          targetHeight: 2,
          framing: 'stretch',
          cropZoom: 1,
          panX: 0,
          panY: 0,
          algorithm,
          quantizeEnabled: false,
          maxColors: 16,
          ditherMode: 'none',
          ditherStrength: 0,
          alphaCutoffEnabled: false,
          alphaThreshold: 50,
        }
      );
      expect(out.width).toBe(2);
      expect(out.height).toBe(2);
      expect(out.data[0]).toBe(200);
      expect(out.data[4]).toBe(40);
    }
  });

  it('enforces crisp binary alpha cutoff and Median-Cut color limit', () => {
    const sw = 8;
    const sh = 8;
    const data = new Uint8ClampedArray(sw * sh * 4);
    for (let i = 0; i < sw * sh; i++) {
      data[i * 4] = (i * 17) % 256;
      data[i * 4 + 1] = (i * 31) % 256;
      data[i * 4 + 2] = (i * 53) % 256;
      data[i * 4 + 3] = i % 2 === 0 ? 100 : 200; // below and above 50% (127.5)
    }

    const out = pixelizeImageData(
      { width: sw, height: sh, data },
      {
        targetWidth: 8,
        targetHeight: 8,
        framing: 'stretch',
        cropZoom: 1,
        panX: 0,
        panY: 0,
        algorithm: 'nearest',
        quantizeEnabled: true,
        maxColors: 6,
        ditherMode: 'bayer4',
        ditherStrength: 30,
        alphaCutoffEnabled: true,
        alphaThreshold: 50,
      }
    );

    const uniqueColors = new Set<string>();
    for (let i = 0; i < out.data.length; i += 4) {
      const a = out.data[i + 3];
      expect(a === 0 || a === 255).toBe(true);
      if (a === 255) {
        uniqueColors.add(`${out.data[i]},${out.data[i + 1]},${out.data[i + 2]}`);
      }
    }
    expect(uniqueColors.size).toBeLessThanOrEqual(6);
  });

  it('supports Floyd-Steinberg dithering without NaN or out-of-range values', () => {
    const data = new Uint8ClampedArray(4 * 4 * 4);
    for (let i = 0; i < 16; i++) {
      data[i * 4] = i * 16;
      data[i * 4 + 1] = 255 - i * 12;
      data[i * 4 + 2] = 128;
      data[i * 4 + 3] = 255;
    }
    const out = pixelizeImageData(
      { width: 4, height: 4, data },
      {
        targetWidth: 4,
        targetHeight: 4,
        framing: 'stretch',
        cropZoom: 1,
        panX: 0,
        panY: 0,
        algorithm: 'nearest',
        quantizeEnabled: true,
        maxColors: 4,
        ditherMode: 'floyd-steinberg',
        ditherStrength: 80,
        alphaCutoffEnabled: true,
        alphaThreshold: 50,
      }
    );
    expect(out.data.length).toBe(64);
    for (const v of out.data) {
      expect(Number.isFinite(v)).toBe(true);
    }
  });
});

describe('audio cleanup DSP', () => {
  it('round-trips forward and inverse Radix-2 FFT accurately', () => {
    const n = 64;
    const orig = new Float32Array(n);
    const re = new Float32Array(n);
    const im = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      orig[i] = Math.sin((2 * Math.PI * 5 * i) / n) + 0.3 * Math.cos((2 * Math.PI * 11 * i) / n);
      re[i] = orig[i];
    }
    fftRadix2(re, im, false);
    fftRadix2(re, im, true);
    for (let i = 0; i < n; i++) {
      expect(Math.abs(re[i] - orig[i])).toBeLessThan(1e-5);
      expect(Math.abs(im[i])).toBeLessThan(1e-5);
    }
  });

  it('attenuates quiet samples with the adaptive noise gate', () => {
    const sr = 16000;
    const len = 4000;
    const samples = new Float32Array(len).fill(0.001); // ~ -60 dB
    const gated = applyAdaptiveNoiseGate(samples, sr, -30, 50);
    const tailAmp = Math.abs(gated[len - 1]);
    expect(tailAmp).toBeLessThan(0.0005);
  });

  it('reduces stationary noise cleanly with STFT spectral subtraction', () => {
    const len = FFT_SIZE * 4;
    const samples = new Float32Array(len);
    for (let i = 0; i < len; i++) {
      samples[i] = 0.05 * Math.sin((2 * Math.PI * 40 * i) / FFT_SIZE);
    }
    const noiseMag = new Float32Array(FFT_SIZE / 2 + 1).fill(10);
    const cleaned = applySpectralNoiseReduction(samples, noiseMag, 80);
    expect(cleaned.length).toBe(len);
    let origRms = 0;
    let cleanRms = 0;
    for (let i = 0; i < len; i++) {
      expect(Number.isFinite(cleaned[i])).toBe(true);
      origRms += samples[i] * samples[i];
      cleanRms += cleaned[i] * cleaned[i];
    }
    expect(cleanRms).toBeLessThan(origRms);
  });
});
