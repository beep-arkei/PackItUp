import type {
  BitcrusherParams,
  CompressorParams,
  DelayParams,
  DistortionParams,
  Eq3Params,
  FilterParams,
  FxModuleState,
  ReverbParams,
} from './studioTypes';

/**
 * Generates a synthetic stereo exponential-decay impulse response for `ConvolverNode`
 * (pure mathematical white-noise envelope — zero external audio files).
 */
function createReverbImpulse(
  ctx: BaseAudioContext,
  roomSize: number,
  decaySec: number
): AudioBuffer {
  const sr = ctx.sampleRate;
  const duration = Math.max(0.2, Math.min(5.0, decaySec * (0.4 + roomSize * 0.9)));
  const len = Math.max(1, Math.floor(sr * duration));
  const buffer = ctx.createBuffer(2, len, sr);
  const exponent = 1.5 + (1 - roomSize) * 2.5;
  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch);
    for (let i = 0; i < len; i++) {
      const env = Math.pow(1 - i / len, exponent);
      data[i] = (Math.random() * 2 - 1) * env;
    }
  }
  return buffer;
}

function makeDistortionCurve(drive: number): Float32Array<ArrayBuffer> {
  const k = Math.max(0, drive) * 2.4;
  const n = 2048;
  const curve = new Float32Array(new ArrayBuffer(n * 4));
  if (k < 0.01) {
    for (let i = 0; i < n; i++) curve[i] = (i * 2) / n - 1;
    return curve;
  }
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / n - 1;
    curve[i] = ((3 + k) * x * 20 * (Math.PI / 180)) / (Math.PI + k * Math.abs(x));
  }
  return curve;
}

function makeBitcrushCurve(bits: number): Float32Array<ArrayBuffer> {
  const safeBits = Math.max(2, Math.min(16, Math.round(bits)));
  const steps = Math.pow(2, safeBits - 1);
  const n = 2048;
  const curve = new Float32Array(new ArrayBuffer(n * 4));
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / n - 1;
    curve[i] = Math.round(x * steps) / steps;
  }
  return curve;
}

/**
 * Connects an ordered list of modular FX rack modules between `input` and `output`
 * on either a live `AudioContext` or an `OfflineAudioContext`.
 */
export function buildFxChain(
  ctx: BaseAudioContext,
  modules: FxModuleState[],
  input: AudioNode,
  output: AudioNode
): void {
  let current: AudioNode = input;

  for (const mod of modules) {
    if (!mod.enabled || mod.mix <= 0) continue;
    const wetAmount = Math.max(0, Math.min(1, mod.mix / 100));
    const dryAmount = 1 - wetAmount;

    const moduleIn = ctx.createGain();
    const moduleOut = ctx.createGain();
    current.connect(moduleIn);

    const dryGain = ctx.createGain();
    dryGain.gain.value = dryAmount;
    const wetGain = ctx.createGain();
    wetGain.gain.value = wetAmount;
    moduleIn.connect(dryGain);
    dryGain.connect(moduleOut);
    wetGain.connect(moduleOut);

    if (mod.type === 'eq3') {
      const p = mod.params as Eq3Params;
      const low = ctx.createBiquadFilter();
      low.type = 'lowshelf';
      low.frequency.value = p.lowFreqHz;
      low.gain.value = p.lowGainDb;

      const mid = ctx.createBiquadFilter();
      mid.type = 'peaking';
      mid.frequency.value = p.midFreqHz;
      mid.Q.value = 1.0;
      mid.gain.value = p.midGainDb;

      const high = ctx.createBiquadFilter();
      high.type = 'highshelf';
      high.frequency.value = p.highFreqHz;
      high.gain.value = p.highGainDb;

      moduleIn.connect(low);
      low.connect(mid);
      mid.connect(high);
      high.connect(wetGain);
    } else if (mod.type === 'filter') {
      const p = mod.params as FilterParams;
      const f = ctx.createBiquadFilter();
      f.type = p.mode;
      f.frequency.value = Math.max(40, Math.min(ctx.sampleRate / 2 - 100, p.freqHz));
      f.Q.value = Math.max(0.1, Math.min(18, p.q));
      moduleIn.connect(f);
      f.connect(wetGain);
    } else if (mod.type === 'reverb') {
      const p = mod.params as ReverbParams;
      const conv = ctx.createConvolver();
      conv.buffer = createReverbImpulse(ctx, p.roomSize, p.decaySec);
      moduleIn.connect(conv);
      conv.connect(wetGain);
    } else if (mod.type === 'delay') {
      const p = mod.params as DelayParams;
      const delay = ctx.createDelay(2.0);
      delay.delayTime.value = Math.max(0.02, Math.min(1.0, p.timeMs / 1000));
      const fb = ctx.createGain();
      fb.gain.value = Math.max(0, Math.min(0.85, p.feedback / 100));
      moduleIn.connect(delay);
      delay.connect(fb);
      fb.connect(delay);
      delay.connect(wetGain);
    } else if (mod.type === 'compressor') {
      const p = mod.params as CompressorParams;
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = p.thresholdDb;
      comp.ratio.value = Math.max(1, Math.min(20, p.ratio));
      comp.attack.value = Math.max(0.001, p.attackMs / 1000);
      comp.release.value = Math.max(0.02, p.releaseMs / 1000);
      moduleIn.connect(comp);
      comp.connect(wetGain);
    } else if (mod.type === 'distortion') {
      const p = mod.params as DistortionParams;
      const shaper = ctx.createWaveShaper();
      shaper.curve = makeDistortionCurve(p.drive);
      shaper.oversample = '2x';
      moduleIn.connect(shaper);
      shaper.connect(wetGain);
    } else if (mod.type === 'bitcrusher') {
      const p = mod.params as BitcrusherParams;
      const shaper = ctx.createWaveShaper();
      shaper.curve = makeBitcrushCurve(p.bits);
      moduleIn.connect(shaper);
      shaper.connect(wetGain);
    }

    current = moduleOut;
  }

  current.connect(output);
}

/**
 * Pure PCM helper: reverses channel samples in place onto a new Float32Array.
 */
export function reverseSamples(samples: Float32Array): Float32Array {
  const out = new Float32Array(samples.length);
  for (let i = 0; i < samples.length; i++) {
    out[i] = samples[samples.length - 1 - i];
  }
  return out;
}

/**
 * Returns a reversed copy of an `AudioBuffer`.
 */
export function reverseAudioBuffer(ctx: BaseAudioContext, source: AudioBuffer): AudioBuffer {
  const out = ctx.createBuffer(source.numberOfChannels, source.length, source.sampleRate);
  for (let ch = 0; ch < source.numberOfChannels; ch++) {
    out.getChannelData(ch).set(reverseSamples(source.getChannelData(ch)));
  }
  return out;
}

/**
 * Pure PCM helper: normalizes channel data arrays so absolute peak reaches target dBFS (default -1 dB).
 */
export function normalizeChannelsPeak(channels: Float32Array[], targetDb = -1): Float32Array[] {
  let peak = 0;
  for (const ch of channels) {
    for (let i = 0; i < ch.length; i++) {
      const a = Math.abs(ch[i]);
      if (a > peak) peak = a;
    }
  }
  if (peak < 0.0001) return channels.map((c) => new Float32Array(c));
  const targetLin = Math.pow(10, targetDb / 20);
  const gain = targetLin / peak;
  return channels.map((ch) => {
    const out = new Float32Array(ch.length);
    for (let i = 0; i < ch.length; i++) {
      out[i] = Math.max(-1, Math.min(1, ch[i] * gain));
    }
    return out;
  });
}

/**
 * Pure PCM helper: downmixes stereo/multi-channel arrays cleanly to mono.
 */
export function downmixChannelsToMono(channels: Float32Array[]): Float32Array {
  if (channels.length === 0) return new Float32Array(0);
  if (channels.length === 1) return new Float32Array(channels[0]);
  const len = channels[0].length;
  const out = new Float32Array(len);
  const inv = 1 / channels.length;
  for (let c = 0; c < channels.length; c++) {
    const src = channels[c];
    for (let i = 0; i < len; i++) {
      out[i] += src[i] * inv;
    }
  }
  return out;
}

/**
 * Pure PCM helper: applies bit-depth quantization + sample-rate hold downsampling
 * for authentic retro/8-bit Minecraft SFX during offline export.
 */
export function applyBitcrusherSamples(
  samples: Float32Array,
  bits: number,
  downsample: number,
  mixPct = 100
): Float32Array {
  const safeBits = Math.max(2, Math.min(16, Math.round(bits)));
  const stepCount = Math.pow(2, safeBits - 1);
  const holdLen = Math.max(1, Math.min(24, Math.round(downsample)));
  const wet = Math.max(0, Math.min(1, mixPct / 100));
  const out = new Float32Array(samples.length);
  let held = 0;
  for (let i = 0; i < samples.length; i++) {
    if (i % holdLen === 0) {
      held = Math.round(samples[i] * stepCount) / stepCount;
    }
    out[i] = samples[i] * (1 - wet) + held * wet;
  }
  return out;
}
