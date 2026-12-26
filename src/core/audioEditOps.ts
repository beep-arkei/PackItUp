import { createDefaultFxRack, type FxModuleState } from '../components/editors/audio/studioTypes';

export interface TrimBounds {
  startSample: number;
  endSample: number;
}

/**
 * Finds leading and trailing silence bounds below `thresholdDb` across all channels,
 * keeping a tiny safety pad (`padMs`) so attacks and tails aren't clipped harshly.
 */
export function findSilenceTrimBounds(
  channels: Float32Array[],
  sampleRate: number,
  thresholdDb = -45,
  padMs = 8
): TrimBounds {
  const len = channels[0]?.length ?? 0;
  if (len === 0) return { startSample: 0, endSample: 0 };
  const thresholdAmp = Math.pow(10, thresholdDb / 20);
  const padSamples = Math.max(0, Math.round((padMs / 1000) * sampleRate));

  let start = -1;
  for (let i = 0; i < len; i++) {
    let peak = 0;
    for (let ch = 0; ch < channels.length; ch++) {
      const a = Math.abs(channels[ch][i]);
      if (a > peak) peak = a;
    }
    if (peak >= thresholdAmp) {
      start = i;
      break;
    }
  }
  if (start === -1) return { startSample: 0, endSample: len };

  let end = len;
  for (let i = len - 1; i >= start; i--) {
    let peak = 0;
    for (let ch = 0; ch < channels.length; ch++) {
      const a = Math.abs(channels[ch][i]);
      if (a > peak) peak = a;
    }
    if (peak >= thresholdAmp) {
      end = i + 1;
      break;
    }
  }

  return {
    startSample: Math.max(0, start - padSamples),
    endSample: Math.min(len, end + padSamples),
  };
}

/**
 * Zeroes out a sample range `[startSample, endSample)` with optional short linear edge
 * taper to avoid click/pop artifacts.
 */
export function applySilenceRangeToSamples(
  channels: Float32Array[],
  startSample: number,
  endSample: number,
  taperSamples = 64
): Float32Array[] {
  const len = channels[0]?.length ?? 0;
  const s = Math.max(0, Math.min(len, Math.floor(startSample)));
  const e = Math.max(s, Math.min(len, Math.floor(endSample)));
  const taper = Math.max(0, Math.min(taperSamples, Math.floor((e - s) / 2)));

  return channels.map((ch) => {
    const out = new Float32Array(ch);
    for (let i = s; i < e; i++) {
      let gain = 0;
      if (taper > 0) {
        if (i - s < taper) gain = 1 - (i - s) / taper;
        else if (e - 1 - i < taper) gain = 1 - (e - 1 - i) / taper;
      }
      out[i] *= gain;
    }
    return out;
  });
}

/**
 * Normalizes multi-channel peak amplitude to `targetDb` (default `-1 dB`).
 */
export function normalizeChannelsPeakDb(
  channels: Float32Array[],
  targetDb = -1
): Float32Array[] {
  let maxPeak = 0;
  for (const ch of channels) {
    for (let i = 0; i < ch.length; i++) {
      const a = Math.abs(ch[i]);
      if (a > maxPeak) maxPeak = a;
    }
  }
  if (maxPeak < 1e-6) return channels.map((ch) => new Float32Array(ch));
  const targetAmp = Math.pow(10, targetDb / 20);
  const gain = targetAmp / maxPeak;
  return channels.map((ch) => {
    const out = new Float32Array(ch.length);
    for (let i = 0; i < ch.length; i++) {
      out[i] = Math.max(-1, Math.min(1, ch[i] * gain));
    }
    return out;
  });
}

/**
 * Minecraft's authentic random sound playback pitch variation (`0.85x` to `1.15x`).
 */
export function computeMcPitchJitterRate(rand = Math.random()): number {
  const clamped = Math.max(0, Math.min(1, rand));
  return Number((0.85 + clamped * 0.3).toFixed(3));
}

export type AudioFxPresetId =
  | 'clean-voice'
  | 'cave-echo'
  | 'underwater'
  | 'nether-monster'
  | 'retro-8bit'
  | 'radio'
  | 'reset';

export interface AudioFxPresetMeta {
  id: AudioFxPresetId;
  label: string;
  apply: () => FxModuleState[];
  suggestedPitchSemitones?: number;
}

function cloneRack(): FxModuleState[] {
  return createDefaultFxRack();
}

function updateMod(
  rack: FxModuleState[],
  type: FxModuleState['type'],
  patch: Partial<FxModuleState>,
  paramPatch?: Record<string, unknown>
): void {
  const idx = rack.findIndex((m) => m.type === type);
  if (idx === -1) return;
  const cur = rack[idx];
  rack[idx] = {
    ...cur,
    ...patch,
    params: paramPatch
      ? ({ ...(cur.params as unknown as Record<string, unknown>), ...paramPatch } as unknown as FxModuleState['params'])
      : cur.params,
  };
}

export const AUDIO_FX_PRESETS: AudioFxPresetMeta[] = [
  {
    id: 'clean-voice',
    label: 'Clean Voice',
    apply: () => {
      const r = cloneRack();
      updateMod(r, 'filter', { enabled: true, mix: 100 }, { mode: 'highpass', freqHz: 110, q: 0.7 });
      updateMod(r, 'eq3', { enabled: true, mix: 100 }, { lowGainDb: -1.5, midGainDb: 2.5, highGainDb: 2.0 });
      updateMod(r, 'compressor', { enabled: true, mix: 100 }, { thresholdDb: -20, ratio: 3.5, attackMs: 10, releaseMs: 140 });
      return r;
    },
  },
  {
    id: 'cave-echo',
    label: 'Cave / Echo',
    apply: () => {
      const r = cloneRack();
      updateMod(r, 'reverb', { enabled: true, mix: 58 }, { roomSize: 0.92, decaySec: 3.6 });
      updateMod(r, 'delay', { enabled: true, mix: 32 }, { timeMs: 310, feedback: 46 });
      return r;
    },
  },
  {
    id: 'underwater',
    label: 'Underwater Muffled',
    apply: () => {
      const r = cloneRack();
      updateMod(r, 'filter', { enabled: true, mix: 100 }, { mode: 'lowpass', freqHz: 650, q: 1.6 });
      updateMod(r, 'reverb', { enabled: true, mix: 35 }, { roomSize: 0.65, decaySec: 1.6 });
      return r;
    },
  },
  {
    id: 'nether-monster',
    label: 'Nether Deep Monster',
    suggestedPitchSemitones: -5,
    apply: () => {
      const r = cloneRack();
      updateMod(r, 'eq3', { enabled: true, mix: 100 }, { lowGainDb: 6, midGainDb: -2, highGainDb: -4 });
      updateMod(r, 'distortion', { enabled: true, mix: 45 }, { drive: 55 });
      updateMod(r, 'reverb', { enabled: true, mix: 48 }, { roomSize: 0.85, decaySec: 2.9 });
      return r;
    },
  },
  {
    id: 'retro-8bit',
    label: 'Retro 8-Bit',
    apply: () => {
      const r = cloneRack();
      updateMod(r, 'bitcrusher', { enabled: true, mix: 100 }, { bits: 6, downsample: 6 });
      return r;
    },
  },
  {
    id: 'radio',
    label: 'Radio / Walkie-Talkie',
    apply: () => {
      const r = cloneRack();
      updateMod(r, 'filter', { enabled: true, mix: 100 }, { mode: 'bandpass', freqHz: 1600, q: 2.2 });
      updateMod(r, 'distortion', { enabled: true, mix: 28 }, { drive: 32 });
      updateMod(r, 'compressor', { enabled: true, mix: 100 }, { thresholdDb: -24, ratio: 6, attackMs: 5, releaseMs: 120 });
      return r;
    },
  },
  {
    id: 'reset',
    label: 'Reset FX',
    apply: () => cloneRack(),
  },
];
