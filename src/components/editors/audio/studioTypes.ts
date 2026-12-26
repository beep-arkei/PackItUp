export type FxModuleType =
  | 'eq3'
  | 'filter'
  | 'reverb'
  | 'delay'
  | 'compressor'
  | 'distortion'
  | 'bitcrusher';

export interface Eq3Params {
  lowGainDb: number; // -18..18
  lowFreqHz: number; // 60..500
  midGainDb: number; // -18..18
  midFreqHz: number; // 400..4000
  highGainDb: number; // -18..18
  highFreqHz: number; // 2500..12000
}

export interface FilterParams {
  mode: 'lowpass' | 'highpass' | 'bandpass';
  freqHz: number; // 60..18000
  q: number; // 0.1..18
}

export interface ReverbParams {
  roomSize: number; // 0.1..1.0
  decaySec: number; // 0.2..5.0
}

export interface DelayParams {
  timeMs: number; // 20..1000
  feedback: number; // 0..85 (%)
}

export interface CompressorParams {
  thresholdDb: number; // -60..0
  ratio: number; // 1..20
  attackMs: number; // 1..200
  releaseMs: number; // 20..800
}

export interface DistortionParams {
  drive: number; // 0..100
}

export interface BitcrusherParams {
  bits: number; // 2..16
  downsample: number; // 1..24
}

export type FxParamsMap = {
  eq3: Eq3Params;
  filter: FilterParams;
  reverb: ReverbParams;
  delay: DelayParams;
  compressor: CompressorParams;
  distortion: DistortionParams;
  bitcrusher: BitcrusherParams;
};

export interface FxModuleState<T extends FxModuleType = FxModuleType> {
  id: string;
  type: T;
  label: string;
  enabled: boolean;
  mix: number; // 0..100 (%)
  params: FxParamsMap[T];
}

export interface AudioClip {
  id: string;
  name: string;
  buffer: AudioBuffer;
  /** Timeline start position in seconds */
  startSec: number;
  /** Offset into the source buffer in seconds */
  trimStartSec: number;
  /** Duration taken from the source buffer in seconds */
  trimDurationSec: number;
  /** Fade in duration in output seconds */
  fadeInSec: number;
  /** Fade out duration in output seconds */
  fadeOutSec: number;
  /** Playback rate (0.25..3.0) */
  speed: number;
  /** Pitch shift in semitones (-12..12) */
  pitchSemitones: number;
  /** Fine pitch tune in cents (-50..50) */
  pitchCents: number;
  /** When true, speed changes pitch together; when false, detune compensates/separates */
  linkPitchSpeed: boolean;
  /** Clip gain (0..200%) */
  gainPercent: number;
  /** Play buffer backwards */
  reversed: boolean;
  /** Mute individual clip without muting entire track */
  muted?: boolean;
}

export interface AudioTrack {
  id: string;
  name: string;
  muted: boolean;
  solo: boolean;
  /** 0..150 (%) */
  volume: number;
  /** -100 (L) .. 0 (C) .. +100 (R) */
  pan: number;
  clips: AudioClip[];
}

export type ChannelExportMode = 'auto' | 'mono' | 'stereo';
export type SnapGridSec = 0 | 0.05 | 0.1 | 0.25;

export function createDefaultFxRack(): FxModuleState[] {
  return [
    {
      id: 'fx_eq3',
      type: 'eq3',
      label: '3-Band EQ',
      enabled: false,
      mix: 100,
      params: {
        lowGainDb: 0,
        lowFreqHz: 200,
        midGainDb: 0,
        midFreqHz: 1200,
        highGainDb: 0,
        highFreqHz: 5000,
      },
    },
    {
      id: 'fx_filter',
      type: 'filter',
      label: 'Filter (LP / HP / BP)',
      enabled: false,
      mix: 100,
      params: {
        mode: 'lowpass',
        freqHz: 2400,
        q: 1.2,
      },
    },
    {
      id: 'fx_reverb',
      type: 'reverb',
      label: 'Reverb (Convolver)',
      enabled: false,
      mix: 28,
      params: {
        roomSize: 0.55,
        decaySec: 1.8,
      },
    },
    {
      id: 'fx_delay',
      type: 'delay',
      label: 'Delay / Echo',
      enabled: false,
      mix: 25,
      params: {
        timeMs: 220,
        feedback: 38,
      },
    },
    {
      id: 'fx_comp',
      type: 'compressor',
      label: 'Compressor',
      enabled: false,
      mix: 100,
      params: {
        thresholdDb: -18,
        ratio: 4,
        attackMs: 12,
        releaseMs: 160,
      },
    },
    {
      id: 'fx_dist',
      type: 'distortion',
      label: 'Distortion / Overdrive',
      enabled: false,
      mix: 40,
      params: {
        drive: 35,
      },
    },
    {
      id: 'fx_crush',
      type: 'bitcrusher',
      label: 'Retro Bitcrusher',
      enabled: false,
      mix: 100,
      params: {
        bits: 8,
        downsample: 4,
      },
    },
  ];
}

/**
 * Minecraft's OpenAL engine applies 3D positional distance attenuation ONLY to Mono
 * sound effects. Music, discs, and UI sounds should remain Stereo.
 */
export function shouldDefaultMonoForPath(assetPath: string): boolean {
  const lower = assetPath.replace(/\\/g, '/').toLowerCase();
  if (
    lower.includes('/sounds/music/') ||
    lower.includes('/sounds/records/') ||
    lower.includes('/sounds/ui/')
  ) {
    return false;
  }
  return true;
}

export function getClipOutputDuration(clip: AudioClip): number {
  return Math.max(0.02, clip.trimDurationSec / Math.max(0.25, Math.min(3.0, clip.speed)));
}

export function formatTimecode(sec: number): string {
  const clamped = Math.max(0, sec);
  const mins = Math.floor(clamped / 60);
  const rem = clamped - mins * 60;
  const whole = Math.floor(rem);
  const ms = Math.floor((rem - whole) * 1000);
  return `${String(mins).padStart(2, '0')}:${String(whole).padStart(2, '0')}.${String(ms).padStart(3, '0')}`;
}
