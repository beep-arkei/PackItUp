import { createOggEncoder } from 'wasm-media-encoders';
import {
  applyBitcrusherSamples,
  buildFxChain,
  downmixChannelsToMono,
  normalizeChannelsPeak,
  reverseAudioBuffer,
} from './fxEngine';
import {
  getClipOutputDuration,
  type AudioTrack,
  type BitcrusherParams,
  type FxModuleState,
} from './studioTypes';

export interface AudioSegment {
  id: string;
  startSec: number;
  endSec: number;
}

export interface AudioRenderOptions {
  segments: AudioSegment[];
  fadeInSec: number;
  fadeOutSec: number;
  speed: number; // 0.25..3.0
  pitchSemitones: number; // -12..+12
  gainPercent: number; // 0..200
  vbrQuality?: number; // -1..10 (default 5)
}

export interface MultiTrackExportOptions {
  fxRack: FxModuleState[];
  masterVolumePercent: number; // 0..150
  outputChannels: 1 | 2;
  normalizePeak: boolean;
  autoCrossfade: boolean;
  vbrQuality?: number; // -1..10 (default 5)
}

async function encodeFloatChannelsToOggVorbis(
  channels: Float32Array[],
  sampleRate: number,
  vbrQuality = 5
): Promise<ArrayBuffer> {
  const chCount: 1 | 2 = channels.length >= 2 ? 2 : 1;
  const encoder = await createOggEncoder();
  encoder.configure({
    channels: chCount,
    sampleRate,
    vbrQuality,
  });

  const encodedChunks: Uint8Array[] = [];
  const blockSize = 4096;
  const totalSamples = channels[0]?.length ?? 0;
  for (let offset = 0; offset < totalSamples; offset += blockSize) {
    const end = Math.min(totalSamples, offset + blockSize);
    const slice = channels.slice(0, chCount).map((ch) => ch.subarray(offset, end));
    const chunk = encoder.encode(slice);
    if (chunk.length > 0) encodedChunks.push(chunk.slice());
  }
  const tail = encoder.finalize();
  if (tail.length > 0) encodedChunks.push(tail.slice());

  const totalBytes = encodedChunks.reduce((sum, c) => sum + c.byteLength, 0);
  const out = new Uint8Array(totalBytes);
  let pos = 0;
  for (const c of encodedChunks) {
    out.set(c, pos);
    pos += c.byteLength;
  }
  return out.buffer;
}

/**
 * Legacy single-buffer Ogg/Vorbis renderer kept for backwards compatibility.
 */
export async function renderAndEncodeOgg(
  sourceBuffer: AudioBuffer,
  opts: AudioRenderOptions
): Promise<ArrayBuffer> {
  const activeSegments = opts.segments.filter((s) => s.endSec > s.startSec);
  if (activeSegments.length === 0) {
    throw new Error('No audio segments left to render.');
  }

  const totalSourceDuration = activeSegments.reduce((acc, s) => acc + (s.endSec - s.startSec), 0);
  const speed = Math.max(0.25, Math.min(3.0, opts.speed));
  const outputDuration = Math.max(0.05, totalSourceDuration / speed);
  const sampleRate = sourceBuffer.sampleRate;
  const channels: 1 | 2 = sourceBuffer.numberOfChannels >= 2 ? 2 : 1;
  const frameCount = Math.ceil(outputDuration * sampleRate);

  const offline = new OfflineAudioContext(channels, frameCount, sampleRate);
  const masterGain = offline.createGain();
  const gainLinear = Math.max(0, Math.min(2, opts.gainPercent / 100));

  const fadeIn = Math.min(outputDuration * 0.5, Math.max(0, opts.fadeInSec));
  const fadeOut = Math.min(outputDuration * 0.5, Math.max(0, opts.fadeOutSec));
  if (fadeIn > 0.001) {
    masterGain.gain.setValueAtTime(0.0001, 0);
    masterGain.gain.linearRampToValueAtTime(gainLinear, fadeIn);
  } else {
    masterGain.gain.setValueAtTime(gainLinear, 0);
  }
  if (fadeOut > 0.001) {
    const startFadeOut = Math.max(fadeIn, outputDuration - fadeOut);
    masterGain.gain.setValueAtTime(gainLinear, startFadeOut);
    masterGain.gain.linearRampToValueAtTime(0.0001, outputDuration);
  }
  masterGain.connect(offline.destination);

  let cursor = 0;
  for (const seg of activeSegments) {
    const src = offline.createBufferSource();
    src.buffer = sourceBuffer;
    src.playbackRate.value = speed;
    src.detune.value = opts.pitchSemitones * 100;
    const segDur = seg.endSec - seg.startSec;
    src.connect(masterGain);
    src.start(cursor, seg.startSec, segDur);
    cursor += segDur / speed;
  }

  const rendered = await offline.startRendering();
  const channelData: Float32Array[] = [];
  for (let c = 0; c < channels; c++) {
    channelData.push(rendered.getChannelData(c));
  }
  return encodeFloatChannelsToOggVorbis(channelData, rendered.sampleRate, opts.vbrQuality ?? 5);
}

/**
 * Renders the full BandLab-style multi-track timeline (Mute/Solo, Volume, Pan, Trims,
 * Fades, Automatic Overlap Crossfade, Speed/Pitch/Cents, Reversed Clips, Modular FX Rack,
 * Optional -1 dB Normalize, and Mono/Stereo Channel Mode) into a **true Ogg Vorbis** file
 * compatible with Minecraft: Java Edition's OpenAL sound engine.
 */
export async function renderMultiTrackAndEncodeOgg(
  tracks: AudioTrack[],
  opts: MultiTrackExportOptions
): Promise<ArrayBuffer> {
  const hasSolo = tracks.some((t) => t.solo);
  const activeTracks = tracks.filter((t) => (hasSolo ? t.solo : !t.muted) && t.clips.length > 0);
  if (activeTracks.length === 0) {
    throw new Error('No audible tracks or clips to render.');
  }

  let sampleRate = 44100;
  let totalDuration = 0.05;
  for (const track of activeTracks) {
    for (const clip of track.clips) {
      sampleRate = Math.max(sampleRate, clip.buffer.sampleRate);
      const end = clip.startSec + getClipOutputDuration(clip);
      if (end > totalDuration) totalDuration = end;
    }
  }
  // Keep valid Vorbis sample rate (typically 44100 or 48000)
  sampleRate = sampleRate >= 46000 ? 48000 : 44100;

  // Tail space for active reverb/delay
  const hasTailFx = opts.fxRack.some((m) => m.enabled && (m.type === 'reverb' || m.type === 'delay'));
  if (hasTailFx) totalDuration += 1.25;

  const frameCount = Math.ceil(totalDuration * sampleRate);
  const offline = new OfflineAudioContext(2, frameCount, sampleRate);

  const fxBusIn = offline.createGain();
  const masterGain = offline.createGain();
  masterGain.gain.value = Math.max(0, Math.min(1.5, opts.masterVolumePercent / 100));

  // Filter out bitcrusher here so exact DSP sample-hold runs post-render
  const webAudioModules = opts.fxRack.filter((m) => m.type !== 'bitcrusher');
  buildFxChain(offline, webAudioModules, fxBusIn, masterGain);
  masterGain.connect(offline.destination);

  for (const track of activeTracks) {
    const trackGain = offline.createGain();
    trackGain.gain.value = Math.max(0, Math.min(1.5, track.volume / 100));

    const panner = offline.createStereoPanner();
    panner.pan.value = Math.max(-1, Math.min(1, track.pan / 100));
    trackGain.connect(panner);
    panner.connect(fxBusIn);

    const sortedClips = [...track.clips].filter((c) => !c.muted).sort((a, b) => a.startSec - b.startSec);

    for (let i = 0; i < sortedClips.length; i++) {
      const clip = sortedClips[i];
      const outDur = getClipOutputDuration(clip);
      const srcBuf = clip.reversed ? reverseAudioBuffer(offline, clip.buffer) : clip.buffer;

      const src = offline.createBufferSource();
      src.buffer = srcBuf;
      src.playbackRate.value = Math.max(0.25, Math.min(3.0, clip.speed));
      src.detune.value = clip.pitchSemitones * 100 + clip.pitchCents;

      const clipGain = offline.createGain();
      const targetG = Math.max(0, Math.min(2.0, clip.gainPercent / 100));

      let fadeIn = Math.min(outDur * 0.5, Math.max(0, clip.fadeInSec));
      let fadeOut = Math.min(outDur * 0.5, Math.max(0, clip.fadeOutSec));

      // Automatic overlap crossfade between adjacent clips on the same track
      if (opts.autoCrossfade) {
        const prev = sortedClips[i - 1];
        if (prev) {
          const prevEnd = prev.startSec + getClipOutputDuration(prev);
          const overlap = prevEnd - clip.startSec;
          if (overlap > 0.01) fadeIn = Math.max(fadeIn, Math.min(outDur * 0.5, overlap));
        }
        const next = sortedClips[i + 1];
        if (next) {
          const curEnd = clip.startSec + outDur;
          const overlap = curEnd - next.startSec;
          if (overlap > 0.01) fadeOut = Math.max(fadeOut, Math.min(outDur * 0.5, overlap));
        }
      }

      const startAt = Math.max(0, clip.startSec);
      clipGain.gain.setValueAtTime(fadeIn > 0.002 ? 0.0001 : targetG, startAt);
      if (fadeIn > 0.002) {
        clipGain.gain.linearRampToValueAtTime(targetG, startAt + fadeIn);
      }
      if (fadeOut > 0.002) {
        const fadeStart = Math.max(startAt + fadeIn, startAt + outDur - fadeOut);
        clipGain.gain.setValueAtTime(targetG, fadeStart);
        clipGain.gain.linearRampToValueAtTime(0.0001, startAt + outDur);
      }

      src.connect(clipGain);
      clipGain.connect(trackGain);

      const offset = Math.max(0, Math.min(srcBuf.duration - 0.01, clip.trimStartSec));
      const playDur = Math.max(0.01, Math.min(srcBuf.duration - offset, clip.trimDurationSec));
      src.start(startAt, offset, playDur);
    }
  }

  const rendered = await offline.startRendering();
  let channels: Float32Array[] = [
    new Float32Array(rendered.getChannelData(0)),
    new Float32Array(rendered.getChannelData(1)),
  ];

  // Exact offline Bitcrusher DSP (bit depth + sample-rate decimation)
  const crusher = opts.fxRack.find((m) => m.type === 'bitcrusher' && m.enabled && m.mix > 0);
  if (crusher) {
    const p = crusher.params as BitcrusherParams;
    channels = channels.map((c) => applyBitcrusherSamples(c, p.bits, p.downsample, crusher.mix));
  }

  // Mono downmix for positional 3D Minecraft SFX
  if (opts.outputChannels === 1) {
    channels = [downmixChannelsToMono(channels)];
  }

  // Optional peak normalization to -1 dB
  if (opts.normalizePeak) {
    channels = normalizeChannelsPeak(channels, -1);
  }

  return encodeFloatChannelsToOggVorbis(channels, rendered.sampleRate, opts.vbrQuality ?? 5);
}

/**
 * Decodes an Ogg/audio file, applies a precise gain adjustment in dB through
 * `OfflineAudioContext`, optionally downmixes positional 3D SFX to mono, and
 * re-encodes back to valid Minecraft-compatible Ogg Vorbis.
 */
export async function renderAudioGainToOggVorbis(
  rawOggBuffer: ArrayBuffer,
  gainDb: number,
  forceMono: boolean
): Promise<ArrayBuffer> {
  const decodeCtx = new AudioContext();
  let srcBuf: AudioBuffer;
  try {
    srcBuf = await decodeCtx.decodeAudioData(rawOggBuffer.slice(0));
  } finally {
    await decodeCtx.close().catch(() => {});
  }

  const gainLinear = Math.pow(10, gainDb / 20);
  const offline = new OfflineAudioContext(
    srcBuf.numberOfChannels,
    Math.max(1, srcBuf.length),
    srcBuf.sampleRate
  );
  const src = offline.createBufferSource();
  src.buffer = srcBuf;
  const gain = offline.createGain();
  gain.gain.value = gainLinear;
  src.connect(gain);
  gain.connect(offline.destination);
  src.start(0);

  const rendered = await offline.startRendering();
  const rawChannels: Float32Array[] = [];
  for (let ch = 0; ch < rendered.numberOfChannels; ch++) {
    rawChannels.push(new Float32Array(rendered.getChannelData(ch)));
  }

  const finalChannels =
    forceMono && rawChannels.length > 1
      ? [downmixChannelsToMono(rawChannels)]
      : rawChannels;

  return encodeFloatChannelsToOggVorbis(finalChannels, rendered.sampleRate, 5);
}
