import { describe, expect, it } from 'vitest';
import {
  clampSliceRange,
  classifyMediaKind,
  computeWaveformPeaks,
  formatBytesCompact,
  formatMediaDuration,
  guessMediaMimeType,
  sliceWaveformPeaks,
  stripFileExtension,
} from '../mediaBin';

describe('mediaBin pure utilities', () => {
  it('classifies supported image, audio, and video files cleanly', () => {
    expect(classifyMediaKind('grass.png')).toBe('image');
    expect(classifyMediaKind('banner.WEBP')).toBe('image');
    expect(classifyMediaKind('explosion.wav')).toBe('audio');
    expect(classifyMediaKind('theme.mp3')).toBe('audio');
    expect(classifyMediaKind('clip.ogg')).toBe('audio');
    expect(classifyMediaKind('meme.mp4')).toBe('video');
    expect(classifyMediaKind('stream.mkv')).toBe('video');
    expect(classifyMediaKind('screen.mov')).toBe('video');
    expect(classifyMediaKind('notes.txt')).toBeNull();
    expect(classifyMediaKind('mystery', 'video/webm')).toBe('video');
    expect(guessMediaMimeType('hit.wav')).toBe('audio/wav');
    expect(guessMediaMimeType('cut.mkv')).toBe('video/x-matroska');
  });

  it('formats durations, byte sizes, and base names accurately', () => {
    expect(formatMediaDuration(0)).toBe('00:00.0');
    expect(formatMediaDuration(74.29)).toBe('01:14.2');
    expect(formatMediaDuration(-5)).toBe('00:00.0');
    expect(formatMediaDuration(Number.NaN)).toBe('00:00.0');

    expect(formatBytesCompact(0)).toBe('0 B');
    expect(formatBytesCompact(512)).toBe('512 B');
    expect(formatBytesCompact(2048)).toBe('2 KB');
    expect(formatBytesCompact(3.5 * 1024 * 1024)).toBe('3.5 MB');

    expect(stripFileExtension('creeper_boom.mp4')).toBe('creeper_boom');
    expect(stripFileExtension('noext')).toBe('noext');
  });

  it('clamps In/Out slice ranges safely within clip duration', () => {
    expect(clampSliceRange(1.5, 4.2, 10)).toEqual({ inSec: 1.5, outSec: 4.2 });
    expect(clampSliceRange(-2, 15, 8)).toEqual({ inSec: 0, outSec: 8 });
    expect(clampSliceRange(5, 5, 10)).toEqual({ inSec: 5, outSec: 5.05 });
    expect(clampSliceRange(9.99, 10, 10)).toEqual({ inSec: 9.95, outSec: 10 });
    expect(clampSliceRange(0, 1, 0)).toEqual({ inSec: 0, outSec: 0 });
  });

  it('computes normalized waveform peaks and slices sub-clip peaks', () => {
    const samples = new Float32Array(256);
    for (let i = 0; i < 64; i++) samples[i] = 0.25;
    for (let i = 64; i < 128; i++) samples[i] = 0.5;
    for (let i = 128; i < 256; i++) samples[i] = -0.1;

    const peaks = computeWaveformPeaks(samples, 16);
    expect(peaks.length).toBe(16);
    expect(Math.max(...peaks)).toBe(1);
    expect(peaks[0]).toBeCloseTo(0.5, 2);
    expect(peaks[15]).toBeCloseTo(0.2, 2);

    const sliced = sliceWaveformPeaks(peaks, 10, 2.5, 5.0);
    expect(sliced && sliced.length).toBe(4);
    expect(sliced?.[0]).toBe(1);
  });
});
