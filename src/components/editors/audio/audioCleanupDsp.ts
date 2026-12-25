export interface NoiseProfile {
  magnitudes: Float32Array;
  startSec: number;
  endSec: number;
  rmsDb: number;
  fftSize: number;
}

export interface NoiseCleanupSettings {
  spectralEnabled: boolean;
  spectralStrength: number; // 0..100
  gateEnabled: boolean;
  gateThresholdDb: number; // -80..-10
  gateReleaseMs: number; // 20..500
  highPassEnabled: boolean;
  highPassHz: number; // 20..250
  lowPassEnabled: boolean;
  lowPassHz: number; // 4000..20000
  normalizePeak: boolean; // -1 dB peak
}

export const DEFAULT_CLEANUP_SETTINGS: NoiseCleanupSettings = {
  spectralEnabled: true,
  spectralStrength: 45,
  gateEnabled: false,
  gateThresholdDb: -48,
  gateReleaseMs: 120,
  highPassEnabled: true,
  highPassHz: 80,
  lowPassEnabled: false,
  lowPassHz: 14000,
  normalizePeak: false,
};

export const FFT_SIZE = 1024;
const HOP_SIZE = 256;

const HANN_WINDOW = (() => {
  const w = new Float32Array(FFT_SIZE);
  for (let i = 0; i < FFT_SIZE; i++) {
    w[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (FFT_SIZE - 1)));
  }
  return w;
})();

/**
 * In-place iterative Radix-2 Cooley-Tukey FFT. Length of re and im must be a power of 2.
 */
export function fftRadix2(re: Float32Array, im: Float32Array, inverse = false): void {
  const n = re.length;
  if (n <= 1) return;

  // Bit-reversal permutation
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) {
      j ^= bit;
    }
    j ^= bit;
    if (i < j) {
      const tr = re[i]; re[i] = re[j]; re[j] = tr;
      const ti = im[i]; im[i] = im[j]; im[j] = ti;
    }
  }

  for (let len = 2; len <= n; len <<= 1) {
    const half = len >> 1;
    const angle = ((inverse ? 2 : -2) * Math.PI) / len;
    const wLenR = Math.cos(angle);
    const wLenI = Math.sin(angle);
    for (let i = 0; i < n; i += len) {
      let wR = 1;
      let wI = 0;
      for (let j = 0; j < half; j++) {
        const uR = re[i + j];
        const uI = im[i + j];
        const vR = re[i + j + half] * wR - im[i + j + half] * wI;
        const vI = re[i + j + half] * wI + im[i + j + half] * wR;
        re[i + j] = uR + vR;
        im[i + j] = uI + vI;
        re[i + j + half] = uR - vR;
        im[i + j + half] = uI - vI;
        const nextWR = wR * wLenR - wI * wLenI;
        wI = wR * wLenI + wI * wLenR;
        wR = nextWR;
      }
    }
  }

  if (inverse) {
    for (let i = 0; i < n; i++) {
      re[i] /= n;
      im[i] /= n;
    }
  }
}

export function computeRmsDb(samples: Float32Array, start: number, end: number): number {
  const s = Math.max(0, start);
  const e = Math.min(samples.length, end);
  if (e <= s) return -100;
  let sum = 0;
  for (let i = s; i < e; i++) sum += samples[i] * samples[i];
  const rms = Math.sqrt(sum / (e - s));
  if (rms <= 1e-6) return -100;
  return Math.max(-100, 20 * Math.log10(rms));
}

export function findQuietestWindow(
  buffer: AudioBuffer,
  windowMs = 250
): { startSec: number; endSec: number; rmsDb: number } {
  const data = buffer.getChannelData(0);
  const sr = buffer.sampleRate;
  const winLen = Math.max(FFT_SIZE, Math.min(data.length, Math.round((windowMs / 1000) * sr)));
  if (data.length <= winLen) {
    return {
      startSec: 0,
      endSec: buffer.duration,
      rmsDb: computeRmsDb(data, 0, data.length),
    };
  }

  const step = Math.max(128, Math.floor(winLen / 4));
  let bestStart = 0;
  let bestDb = Infinity;
  for (let pos = 0; pos + winLen <= data.length; pos += step) {
    const db = computeRmsDb(data, pos, pos + winLen);
    if (db < bestDb) {
      bestDb = db;
      bestStart = pos;
    }
  }

  return {
    startSec: bestStart / sr,
    endSec: (bestStart + winLen) / sr,
    rmsDb: Number.isFinite(bestDb) ? bestDb : -100,
  };
}

export function captureNoiseProfile(
  buffer: AudioBuffer,
  startSec: number,
  endSec: number
): NoiseProfile {
  const sr = buffer.sampleRate;
  const data = buffer.getChannelData(0);
  const start = Math.max(0, Math.floor(Math.min(startSec, endSec) * sr));
  const end = Math.min(data.length, Math.ceil(Math.max(startSec, endSec) * sr));
  const halfBins = FFT_SIZE / 2 + 1;
  const magnitudes = new Float32Array(halfBins);
  const re = new Float32Array(FFT_SIZE);
  const im = new Float32Array(FFT_SIZE);

  let frames = 0;
  if (end - start >= FFT_SIZE) {
    for (let pos = start; pos + FFT_SIZE <= end; pos += HOP_SIZE) {
      for (let i = 0; i < FFT_SIZE; i++) {
        re[i] = (data[pos + i] ?? 0) * HANN_WINDOW[i];
        im[i] = 0;
      }
      fftRadix2(re, im, false);
      for (let k = 0; k < halfBins; k++) {
        magnitudes[k] += Math.hypot(re[k], im[k]);
      }
      frames++;
    }
  } else {
    for (let i = 0; i < FFT_SIZE; i++) {
      const idx = start + i;
      re[i] = (idx < end ? data[idx] : 0) * HANN_WINDOW[i];
      im[i] = 0;
    }
    fftRadix2(re, im, false);
    for (let k = 0; k < halfBins; k++) {
      magnitudes[k] = Math.hypot(re[k], im[k]);
    }
    frames = 1;
  }

  for (let k = 0; k < halfBins; k++) {
    magnitudes[k] /= Math.max(1, frames);
  }

  return {
    magnitudes,
    startSec: start / sr,
    endSec: end / sr,
    rmsDb: computeRmsDb(data, start, end),
    fftSize: FFT_SIZE,
  };
}

/**
 * Overlap-Add STFT spectral subtraction with smooth floor (0.08) to avoid hollow/musical artifacts.
 */
export function applySpectralNoiseReduction(
  samples: Float32Array,
  noiseMag: Float32Array,
  strengthPct: number
): Float32Array {
  const n = samples.length;
  const strength = Math.max(0, Math.min(1, strengthPct / 100));
  if (strength <= 0.001 || n < FFT_SIZE) {
    return new Float32Array(samples);
  }

  const out = new Float32Array(n);
  const weight = new Float32Array(n);
  const re = new Float32Array(FFT_SIZE);
  const im = new Float32Array(FFT_SIZE);
  const halfBins = FFT_SIZE / 2 + 1;
  const alpha = 1.0 + strength * 2.2; // over-subtraction factor
  const spectralFloor = 0.08;

  for (let pos = 0; pos < n; pos += HOP_SIZE) {
    for (let i = 0; i < FFT_SIZE; i++) {
      const idx = pos + i;
      re[i] = (idx < n ? samples[idx] : 0) * HANN_WINDOW[i];
      im[i] = 0;
    }

    fftRadix2(re, im, false);

    for (let k = 0; k < halfBins; k++) {
      const mag = Math.hypot(re[k], im[k]);
      const noise = noiseMag[k] ?? 0;
      const attenuated = Math.max(mag * spectralFloor, mag - alpha * noise);
      const gain = mag > 1e-8 ? attenuated / mag : 1;
      re[k] *= gain;
      im[k] *= gain;
      if (k > 0 && k < FFT_SIZE / 2) {
        const mirror = FFT_SIZE - k;
        re[mirror] *= gain;
        im[mirror] *= gain;
      }
    }

    fftRadix2(re, im, true);

    for (let i = 0; i < FFT_SIZE; i++) {
      const idx = pos + i;
      if (idx >= n) break;
      const w = HANN_WINDOW[i];
      out[idx] += re[i] * w;
      weight[idx] += w * w;
    }
  }

  for (let i = 0; i < n; i++) {
    const val = weight[i] > 1e-5 ? out[i] / weight[i] : samples[i];
    out[i] = Number.isFinite(val) ? val : samples[i];
  }
  return out;
}

/**
 * Adaptive envelope noise gate with 4ms attack and configurable release (20–500ms).
 */
export function applyAdaptiveNoiseGate(
  samples: Float32Array,
  sampleRate: number,
  thresholdDb: number,
  releaseMs: number
): Float32Array {
  const n = samples.length;
  const out = new Float32Array(n);
  const thresholdLin = Math.pow(10, thresholdDb / 20);
  const attackCoeff = Math.exp(-1 / Math.max(1, (0.004 * sampleRate)));
  const releaseCoeff = Math.exp(-1 / Math.max(1, (Math.max(20, releaseMs) / 1000) * sampleRate));
  const detectCoeff = Math.exp(-1 / Math.max(1, 0.008 * sampleRate));

  let env = 0;
  let gain = 1;
  for (let i = 0; i < n; i++) {
    const abs = Math.abs(samples[i]);
    env = abs > env ? abs : detectCoeff * env + (1 - detectCoeff) * abs;
    const targetGain = env >= thresholdLin ? 1.0 : 0.0;
    const coeff = targetGain > gain ? attackCoeff : releaseCoeff;
    gain = coeff * gain + (1 - coeff) * targetGain;
    out[i] = samples[i] * gain;
  }
  return out;
}

/**
 * Full cleanup pipeline:
 * Spectral Subtraction -> Adaptive Gate -> OfflineAudioContext High-Pass / Low-Pass -> optional Peak Normalize (-1 dB).
 */
export async function renderCleanedAudioBuffer(
  source: AudioBuffer,
  settings: NoiseCleanupSettings,
  noiseProfile: NoiseProfile | null
): Promise<AudioBuffer> {
  const sr = source.sampleRate;
  const channels = source.numberOfChannels;
  const length = source.length;

  // Stage 1 & 2: Spectral noise reduction + adaptive gate
  const offline = new OfflineAudioContext(channels, length, sr);
  const working = offline.createBuffer(channels, length, sr);

  for (let c = 0; c < channels; c++) {
    let chData: Float32Array = new Float32Array(source.getChannelData(c));
    if (settings.spectralEnabled && noiseProfile && settings.spectralStrength > 0) {
      chData = applySpectralNoiseReduction(chData, noiseProfile.magnitudes, settings.spectralStrength);
    }
    if (settings.gateEnabled) {
      chData = applyAdaptiveNoiseGate(chData, sr, settings.gateThresholdDb, settings.gateReleaseMs);
    }
    working.copyToChannel(chData.slice(), c);
  }

  // Stage 3: High-Pass / Low-Pass biquad filters via OfflineAudioContext
  const srcNode = offline.createBufferSource();
  srcNode.buffer = working;
  let tail: AudioNode = srcNode;

  if (settings.highPassEnabled) {
    const hp = offline.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = Math.max(20, Math.min(250, settings.highPassHz));
    hp.Q.value = 0.707;
    tail.connect(hp);
    tail = hp;
  }

  if (settings.lowPassEnabled) {
    const lp = offline.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = Math.max(4000, Math.min(20000, settings.lowPassHz));
    lp.Q.value = 0.707;
    tail.connect(lp);
    tail = lp;
  }

  tail.connect(offline.destination);
  srcNode.start(0);
  const filtered = await offline.startRendering();

  // Stage 4: Optional Auto-Normalize Peak (-1 dB = 0.89125)
  if (settings.normalizePeak) {
    let peak = 0;
    for (let c = 0; c < filtered.numberOfChannels; c++) {
      const d = filtered.getChannelData(c);
      for (let i = 0; i < d.length; i++) {
        const a = Math.abs(d[i]);
        if (a > peak) peak = a;
      }
    }
    if (peak > 1e-5) {
      const gain = 0.89125 / peak;
      for (let c = 0; c < filtered.numberOfChannels; c++) {
        const d = filtered.getChannelData(c);
        for (let i = 0; i < d.length; i++) {
          d[i] = Math.max(-1, Math.min(1, d[i] * gain));
        }
      }
    }
  }

  return filtered;
}

/**
 * Inserts an AudioBuffer into another at insertAtSec, creating a new AudioBuffer.
 */
export function spliceAudioBuffers(
  base: AudioBuffer,
  insert: AudioBuffer,
  insertAtSec: number
): AudioBuffer {
  const sr = base.sampleRate;
  const channels = Math.max(base.numberOfChannels, insert.numberOfChannels);
  const insertFrame = Math.max(0, Math.min(base.length, Math.round(insertAtSec * sr)));

  // Resample insert linearly if sample rates differ
  const ratio = insert.sampleRate / sr;
  const resampledLen = Math.max(1, Math.round(insert.length / ratio));
  const totalLen = base.length + resampledLen;

  const ctx = new OfflineAudioContext(channels, totalLen, sr);
  const out = ctx.createBuffer(channels, totalLen, sr);

  for (let c = 0; c < channels; c++) {
    const outData = out.getChannelData(c);
    const baseData = base.getChannelData(Math.min(c, base.numberOfChannels - 1));
    const insData = insert.getChannelData(Math.min(c, insert.numberOfChannels - 1));

    outData.set(baseData.subarray(0, insertFrame), 0);
    for (let i = 0; i < resampledLen; i++) {
      const srcIdx = i * ratio;
      const idx0 = Math.floor(srcIdx);
      const idx1 = Math.min(insData.length - 1, idx0 + 1);
      const frac = srcIdx - idx0;
      outData[insertFrame + i] = insData[idx0] * (1 - frac) + insData[idx1] * frac;
    }
    outData.set(baseData.subarray(insertFrame), insertFrame + resampledLen);
  }

  return out;
}
