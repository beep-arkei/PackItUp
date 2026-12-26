import { describe, expect, it } from 'vitest';
import {
  AUDIO_FX_PRESETS,
  applySilenceRangeToSamples,
  computeMcPitchJitterRate,
  findSilenceTrimBounds,
  normalizeChannelsPeakDb,
} from '../audioEditOps';

describe('audioEditOps', () => {
  it('detects leading and trailing silence bounds accurately', () => {
    const ch = new Float32Array(100);
    ch[40] = 0.5;
    ch[55] = -0.4;
    const bounds = findSilenceTrimBounds([ch], 1000, -40, 2);
    expect(bounds.startSample).toBe(38);
    expect(bounds.endSample).toBe(58);
  });

  it('silences a sample range with short edge tapering', () => {
    const ch = new Float32Array(20).fill(1.0);
    const out = applySilenceRangeToSamples([ch], 5, 15, 0);
    expect(out[0][4]).toBe(1.0);
    expect(out[0][5]).toBe(0);
    expect(out[0][14]).toBe(0);
    expect(out[0][15]).toBe(1.0);
  });

  it('normalizes peak amplitude to target dB', () => {
    const ch = new Float32Array([0, 0.25, -0.5, 0.1]);
    const out = normalizeChannelsPeakDb([ch], -1);
    const peak = Math.max(...Array.from(out[0]).map(Math.abs));
    expect(peak).toBeCloseTo(Math.pow(10, -1 / 20), 4);
  });

  it('computes Minecraft pitch jitter within 0.85x to 1.15x', () => {
    expect(computeMcPitchJitterRate(0)).toBe(0.85);
    expect(computeMcPitchJitterRate(0.5)).toBe(1);
    expect(computeMcPitchJitterRate(1)).toBe(1.15);
  });

  it('provides all 7 Minecraft FX presets with valid module states', () => {
    expect(AUDIO_FX_PRESETS).toHaveLength(7);
    for (const p of AUDIO_FX_PRESETS) {
      const rack = p.apply();
      expect(rack.length).toBe(7);
      if (p.id === 'reset') {
        expect(rack.every((m) => !m.enabled)).toBe(true);
      } else {
        expect(rack.some((m) => m.enabled)).toBe(true);
      }
    }
  });
});
