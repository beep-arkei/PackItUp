import { createOggEncoder } from 'wasm-media-encoders';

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

/**
 * Renders edited segments through OfflineAudioContext (trim, splice, fades, speed, pitch, gain)
 * and encodes the result as a real Ogg/Vorbis ArrayBuffer via wasm-media-encoders.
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

  // Fade envelope on master gain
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

  const encoder = await createOggEncoder();
  encoder.configure({
    channels,
    sampleRate: rendered.sampleRate,
    vbrQuality: opts.vbrQuality ?? 5,
  });

  const channelData: Float32Array[] = [];
  for (let c = 0; c < channels; c++) {
    channelData.push(rendered.getChannelData(c));
  }

  const encodedChunks: Uint8Array[] = [];
  const blockSize = 4096;
  const totalSamples = rendered.length;
  for (let offset = 0; offset < totalSamples; offset += blockSize) {
    const end = Math.min(totalSamples, offset + blockSize);
    const slice = channelData.map((ch) => ch.subarray(offset, end));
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
