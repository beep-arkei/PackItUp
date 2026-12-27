import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useProject } from '../../../state/ProjectContext';
import { useMediaBin } from '../../../state/MediaBinContext';
import {
  hasMediaBinDrag,
  parseMediaBinDrag,
  sliceAudioBufferRange,
  type MediaBinDragPayload,
} from '../../../core/mediaBin';
import { useEditorDirtyGuard } from '../../../core/useEditorDirtyGuard';
import type { AssetStatus } from '../../../core/types';
import { renderMultiTrackAndEncodeOgg } from './oggEncoder';
import { buildFxChain, reverseAudioBuffer } from './fxEngine';
import {
  DEFAULT_CLEANUP_SETTINGS,
  captureNoiseProfile,
  findQuietestWindow,
  renderCleanedAudioBuffer,
  spliceAudioBuffers,
  type NoiseCleanupSettings,
  type NoiseProfile,
} from './audioCleanupDsp';
import {
  createDefaultFxRack,
  formatTimecode,
  getClipOutputDuration,
  shouldDefaultMonoForPath,
  type AudioClip,
  type AudioTrack,
  type ChannelExportMode,
  type FxModuleState,
  type SnapGridSec,
} from './studioTypes';
import { MicRecorderDock, type RecordInsertMode } from './MicRecorderDock';
import { NoiseCleanupPanel } from './NoiseCleanupPanel';
import { FxRackPanel } from './FxRackPanel';
import { DockablePanel } from '../../workspace/DockablePanel';
import {
  AUDIO_FX_PRESETS,
  applySilenceRangeToSamples,
  computeMcPitchJitterRate,
  findSilenceTrimBounds,
  normalizeChannelsPeakDb,
  type AudioFxPresetId,
} from '../../../core/audioEditOps';
import { ContextMenu, type ContextMenuItem } from '../../ui/ContextMenu';
import { CloneAssetModal, type CloneSelectionPayload } from '../../modals/CloneAssetModal';
import { SUPPORTED_AUDIO_VIDEO_ACCEPT, decodeMediaToAudioBuffer, isVideoFileName } from '../../../core/mediaAudioExtractor';
import { inspectOggBuffer, isSoundReferencedInSoundsJson, type OggInspectionResult } from '../../../core/oggInspector';
import { VIDEO_DROP_EXTS, AUDIO_DROP_EXTS, getFileExtLower } from '../../../core/dropMatcher';
import { RotaryDial } from '../../ui/RotaryDial';
import { PrecisionSlider } from '../../ui/PrecisionSlider';
import { ToggleSwitch } from '../../ui/ToggleSwitch';
import { ToolButton } from '../../ui/ToolButton';
import { PixelIcon } from '../../ui/PixelIcon';
import { EmptyState } from '../../ui/EmptyState';

interface StudioHistorySnapshot {
  tracks: AudioTrack[];
  fxRack: FxModuleState[];
}

function cloneTracks(tracks: AudioTrack[]): AudioTrack[] {
  return tracks.map((t) => ({
    ...t,
    clips: t.clips.map((c) => ({ ...c })),
  }));
}

function makeClipId(): string {
  return `clip_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
}

function makeTrackId(): string {
  return `trk_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
}

function snapValue(sec: number, grid: SnapGridSec): number {
  if (grid <= 0) return Math.max(0, sec);
  return Math.max(0, Math.round(sec / grid) * grid);
}

const TRACK_HEADER_W = 212;
const TRACK_HEIGHT = 76;

const ClipWaveformCanvas: React.FC<{
  buffer: AudioBuffer;
  trimStartSec: number;
  trimDurationSec: number;
  fadeInSec: number;
  fadeOutSec: number;
  outDuration: number;
  reversed: boolean;
  selected: boolean;
  noiseSelection: { startSec: number; endSec: number } | null;
}> = ({
  buffer,
  trimStartSec,
  trimDurationSec,
  fadeInSec,
  fadeOutSec,
  outDuration,
  reversed,
  selected,
  noiseSelection,
}) => {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    const w = Math.max(10, canvas.clientWidth || 120);
    const h = Math.max(20, canvas.clientHeight || 56);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    const ctx = canvas.getContext('2d')!;
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, w, h);

    // Center line
    ctx.strokeStyle = 'rgba(255,255,255,0.08)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, h / 2);
    ctx.lineTo(w, h / 2);
    ctx.stroke();

    const ch = buffer.getChannelData(0);
    const sr = buffer.sampleRate;
    const startIdx = Math.max(0, Math.floor(trimStartSec * sr));
    const totalSamples = Math.max(1, Math.min(ch.length - startIdx, Math.floor(trimDurationSec * sr)));
    const spp = Math.max(1, Math.floor(totalSamples / w));

    ctx.fillStyle = selected ? '#d99b38' : '#a1a1aa';
    for (let x = 0; x < w; x++) {
      const rel = reversed ? 1 - x / w : x / w;
      const offset = startIdx + Math.floor(rel * totalSamples);
      let min = 1;
      let max = -1;
      for (let i = 0; i < spp; i++) {
        const s = ch[Math.min(ch.length - 1, offset + i)] ?? 0;
        if (s < min) min = s;
        if (s > max) max = s;
      }
      const yTop = ((1 - max) / 2) * h;
      const yBot = ((1 - min) / 2) * h;
      ctx.fillRect(x, yTop, 1, Math.max(1, yBot - yTop));
    }

    // Fade in / out overlays
    if (fadeInSec > 0 && outDuration > 0) {
      const fx = Math.min(w, (fadeInSec / outDuration) * w);
      ctx.fillStyle = 'rgba(0,0,0,0.48)';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(fx, 0);
      ctx.lineTo(0, h);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#3ea66b';
      ctx.beginPath();
      ctx.moveTo(0, h);
      ctx.lineTo(fx, 0);
      ctx.stroke();
    }
    if (fadeOutSec > 0 && outDuration > 0) {
      const fx = Math.max(0, w - (fadeOutSec / outDuration) * w);
      ctx.fillStyle = 'rgba(0,0,0,0.48)';
      ctx.beginPath();
      ctx.moveTo(fx, 0);
      ctx.lineTo(w, 0);
      ctx.lineTo(w, h);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#3ea66b';
      ctx.beginPath();
      ctx.moveTo(fx, 0);
      ctx.lineTo(w, h);
      ctx.stroke();
    }

    // Shift+drag noise selection region
    if (noiseSelection && noiseSelection.endSec > noiseSelection.startSec && outDuration > 0) {
      const nx = (noiseSelection.startSec / trimDurationSec) * w;
      const nw = ((noiseSelection.endSec - noiseSelection.startSec) / trimDurationSec) * w;
      ctx.fillStyle = 'rgba(83,155,245,0.22)';
      ctx.fillRect(nx, 0, Math.max(2, nw), h);
      ctx.strokeStyle = '#539bf5';
      ctx.strokeRect(nx + 0.5, 0.5, Math.max(1, nw - 1), h - 1);
    }
  }, [buffer, trimStartSec, trimDurationSec, fadeInSec, fadeOutSec, outDuration, reversed, selected, noiseSelection]);

  return <canvas ref={ref} className="w-full h-full block pointer-events-none" />;
};

type ClipDragKind = 'move' | 'trim-l' | 'trim-r' | 'fade-in' | 'fade-out';

interface ClipDragState {
  kind: ClipDragKind;
  trackIdx: number;
  clipId: string;
  startClientX: number;
  startClientY: number;
  origStartSec: number;
  origTrimStart: number;
  origTrimDur: number;
  origFadeIn: number;
  origFadeOut: number;
  speed: number;
  bufDuration: number;
}

export const AudioEditor: React.FC<{ path: string }> = ({ path }) => {
  const {
    isDesktop,
    assets,
    readAssetData,
    saveAssetEdit,
    resetAssetToVanilla,
    setAssetStatuses,
    preferences,
    updatePreferences,
    soundIndexSummary,
    loadVanillaSoundsFromFolder,
    registerUndoRedo,
    revealAssetInExplorer,
    reloadFromDisk,
    reloadVersion,
    fixAndReencodeOgg,
    linkSoundInSoundsJson,
    pushToast,
  } = useProject();
  const {
    getItemById,
    resolveItemBytes,
    pendingEditorAction,
    consumeEditorAction,
  } = useMediaBin();

  const [tracks, setTracks] = useState<AudioTrack[]>([]);
  const [selectedTrackId, setSelectedTrackId] = useState<string | null>(null);
  const [selectedClipId, setSelectedClipId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [missing, setMissing] = useState(false);
  const [oggWarning, setOggWarning] = useState<OggInspectionResult | null>(null);
  const [unlinkedCustomSound, setUnlinkedCustomSound] = useState(false);
  const [linkEventDraft, setLinkEventDraft] = useState('');
  const [repairingOgg, setRepairingOgg] = useState(false);

  const [playhead, setPlayhead] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [loopEnabled, setLoopEnabled] = useState(false);
  const [loopStart, setLoopStart] = useState(0);
  const [loopEnd, setLoopEnd] = useState(2);

  const [pxPerSec, setPxPerSec] = useState(140);
  const [snapGrid, setSnapGrid] = useState<SnapGridSec>(0.05);
  const [autoCrossfade, setAutoCrossfade] = useState(true);
  const [masterVolume, setMasterVolume] = useState(100);
  const [masterPeak, setMasterPeak] = useState(0);
  const [normalizePeak, setNormalizePeak] = useState(false);
  const [channelMode, setChannelMode] = useState<ChannelExportMode>('auto');
  const [rendering, setRendering] = useState(false);

  const [showRecorder, setShowRecorder] = useState(false);
  const [showCleanup, setShowCleanup] = useState(false);
  const [showFxRack, setShowFxRack] = useState(false);
  const [showCloneModal, setShowCloneModal] = useState(false);
  const [pendingImport, setPendingImport] = useState<{ name: string; buffer: AudioBuffer } | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);

  const [fxRack, setFxRack] = useState<FxModuleState[]>(() => createDefaultFxRack());
  const [cleanupSettings, setCleanupSettings] = useState<NoiseCleanupSettings>(DEFAULT_CLEANUP_SETTINGS);
  const [noiseProfile, setNoiseProfile] = useState<NoiseProfile | null>(null);
  const [noiseSelection, setNoiseSelection] = useState<{ startSec: number; endSec: number } | null>(null);
  const [bypassCleanup, setBypassCleanup] = useState(false);
  const [cleaningBusy, setCleaningBusy] = useState(false);

  const [undoStack, setUndoStack] = useState<StudioHistorySnapshot[]>([]);
  const [redoStack, setRedoStack] = useState<StudioHistorySnapshot[]>([]);
  const [isDirty, setIsDirty] = useState(false);

  // Expanded Studio Edit Mode, Clipboard, Range Selection, Jitter & Context Menu
  const [editTool, setEditTool] = useState<'move' | 'range'>('move');
  const [rangeSel, setRangeSel] = useState<{ trackId: string; startSec: number; endSec: number } | null>(null);
  const rangeDragRef = useRef<{ trackId: string; anchorSec: number } | null>(null);
  const [clipClipboard, setClipClipboard] = useState<AudioClip | null>(null);
  const [lastJitterRate, setLastJitterRate] = useState<number | null>(null);
  const [ctxMenu, setCtxMenu] = useState<{ x: number; y: number; items: ContextMenuItem[] } | null>(null);
  const [insertSilenceBar, setInsertSilenceBar] = useState<{ trackId: string; atSec: number; ms: number } | null>(null);
  const [renamingTrackId, setRenamingTrackId] = useState<string | null>(null);
  const [renameTrackDraft, setRenameTrackDraft] = useState('');

  const audioCtxRef = useRef<AudioContext | null>(null);
  const activeNodesRef = useRef<AudioBufferSourceNode[]>([]);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const startWallRef = useRef(0);
  const startOffsetRef = useRef(0);
  const rafRef = useRef(0);
  const dragRef = useRef<ClipDragState | null>(null);
  const rulerDragRef = useRef<'scrub' | 'loop-l' | 'loop-r' | null>(null);
  const importInputRef = useRef<HTMLInputElement>(null);
  const assetsFolderRef = useRef<HTMLInputElement>(null);

  const assetEntry = assets.find((a) => a.path === path);
  const currentStatus: AssetStatus = assetEntry?.status ?? 'vanilla';
  const defaultMono = shouldDefaultMonoForPath(path);
  const effectiveChannels: 1 | 2 =
    channelMode === 'mono' ? 1 : channelMode === 'stereo' ? 2 : defaultMono ? 1 : 2;

  const getAudioCtx = () => {
    const ctx = audioCtxRef.current ?? new AudioContext();
    audioCtxRef.current = ctx;
    return ctx;
  };

  const stopPlayback = useCallback(() => {
    cancelAnimationFrame(rafRef.current);
    for (const node of activeNodesRef.current) {
      try {
        node.stop();
      } catch {
        // already stopped
      }
      node.disconnect();
    }
    activeNodesRef.current = [];
    analyserRef.current = null;
    setMasterPeak(0);
    setPlaying(false);
  }, []);

  const pushHistory = useCallback(() => {
    setUndoStack((prev) => [
      ...prev.slice(-24),
      { tracks: cloneTracks(tracks), fxRack: JSON.parse(JSON.stringify(fxRack)) as FxModuleState[] },
    ]);
    setRedoStack([]);
    setIsDirty(true);
  }, [tracks, fxRack]);

  const timelineDuration = useMemo(() => {
    let maxEnd = 2;
    for (const t of tracks) {
      for (const c of t.clips) {
        const end = c.startSec + getClipOutputDuration(c);
        if (end > maxEnd) maxEnd = end;
      }
    }
    return Math.max(2, maxEnd + 1);
  }, [tracks]);

  const selectedTrack = tracks.find((t) => t.id === selectedTrackId) ?? tracks[0] ?? null;
  const selectedClip = useMemo(() => {
    for (const t of tracks) {
      const found = t.clips.find((c) => c.id === selectedClipId);
      if (found) return { track: t, clip: found };
    }
    return null;
  }, [tracks, selectedClipId]);

  const initSingleTrack = useCallback((name: string, buffer: AudioBuffer) => {
    const clipId = makeClipId();
    const trkId = makeTrackId();
    const clip: AudioClip = {
      id: clipId,
      name,
      buffer,
      startSec: 0,
      trimStartSec: 0,
      trimDurationSec: buffer.duration,
      fadeInSec: 0,
      fadeOutSec: 0,
      speed: 1,
      pitchSemitones: 0,
      pitchCents: 0,
      linkPitchSpeed: false,
      gainPercent: 100,
      reversed: false,
    };
    const track: AudioTrack = {
      id: trkId,
      name: 'Track 1',
      muted: false,
      solo: false,
      volume: 100,
      pan: 0,
      clips: [clip],
    };
    setTracks([track]);
    setSelectedTrackId(trkId);
    setSelectedClipId(clipId);
    setPlayhead(0);
    setLoopStart(0);
    setLoopEnd(Math.max(0.5, Number(buffer.duration.toFixed(2))));
    setUndoStack([]);
    setRedoStack([]);
    setNoiseSelection(null);
    setNoiseProfile(null);
    setMissing(false);
    // Fit nicely inside viewport (~750px wide)
    setPxPerSec(Math.max(40, Math.min(480, Math.round(700 / Math.max(0.5, buffer.duration)))));
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setMissing(false);
    setIsDirty(false);
    stopPlayback();
    setFxRack(createDefaultFxRack());
    setChannelMode('auto');

    void readAssetData(path).then(async (bin) => {
      if (cancelled) return;
      if (!bin) {
        setOggWarning(null);
        setMissing(true);
        setTracks([]);
        setLoading(false);
        return;
      }
      if (path.toLowerCase().endsWith('.ogg')) {
        const insp = inspectOggBuffer(bin.data);
        setOggWarning(insp.valid ? null : insp);
      } else {
        setOggWarning(null);
      }
      const entry = assets.find((a) => a.path === path);
      if (entry?.source === 'custom' && path.toLowerCase().includes('/sounds/')) {
        const soundsBin = await readAssetData('assets/minecraft/sounds.json');
        const rawSounds = soundsBin ? new TextDecoder().decode(soundsBin.data) : null;
        const linked = isSoundReferencedInSoundsJson(path, rawSounds);
        setUnlinkedCustomSound(!linked);
        if (!linked) {
          const stem = (path.split('/').pop() ?? 'sound').replace(/\.ogg$/i, '');
          setLinkEventDraft(`custom.${stem}`);
        }
      } else {
        setUnlinkedCustomSound(false);
      }
      try {
        const ctx = getAudioCtx();
        const decoded = await decodeMediaToAudioBuffer(bin.data, path, ctx);
        if (cancelled) return;
        initSingleTrack(path.split('/').pop() ?? 'audio.ogg', decoded);
      } catch {
        if (!cancelled) setMissing(true);
      } finally {
        if (!cancelled) setLoading(false);
      }
    });

    return () => {
      cancelled = true;
      stopPlayback();
    };
  }, [path, readAssetData, initSingleTrack, stopPlayback, reloadVersion]);

  const undo = useCallback(() => {
    setUndoStack((prev) => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1];
      setRedoStack((r) => [
        ...r,
        { tracks: cloneTracks(tracks), fxRack: JSON.parse(JSON.stringify(fxRack)) as FxModuleState[] },
      ]);
      setTracks(cloneTracks(last.tracks));
      setFxRack(last.fxRack);
      return prev.slice(0, -1);
    });
  }, [tracks, fxRack]);

  const redo = useCallback(() => {
    setRedoStack((prev) => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1];
      setUndoStack((u) => [
        ...u,
        { tracks: cloneTracks(tracks), fxRack: JSON.parse(JSON.stringify(fxRack)) as FxModuleState[] },
      ]);
      setTracks(cloneTracks(last.tracks));
      setFxRack(last.fxRack);
      return prev.slice(0, -1);
    });
  }, [tracks, fxRack]);

  useEffect(() => {
    registerUndoRedo({ undo, redo });
    return () => registerUndoRedo({});
  }, [undo, redo, registerUndoRedo]);

  const startPlaybackFrom = useCallback(
    (fromSec: number, jitterRate = 1) => {
      const hasSolo = tracks.some((t) => t.solo);
      const audible = tracks.filter((t) => (hasSolo ? t.solo : !t.muted) && t.clips.length > 0);
      if (audible.length === 0) return;

      const ctx = getAudioCtx();
      if (ctx.state === 'suspended') void ctx.resume();

      const fxIn = ctx.createGain();
      const masterGain = ctx.createGain();
      masterGain.gain.value = Math.max(0, Math.min(1.5, masterVolume / 100));
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      analyserRef.current = analyser;

      buildFxChain(ctx, fxRack, fxIn, masterGain);
      masterGain.connect(analyser);
      analyser.connect(ctx.destination);

      const now = ctx.currentTime;
      const nodes: AudioBufferSourceNode[] = [];
      let contentEnd = 0.05;

      for (const track of audible) {
        const tGain = ctx.createGain();
        tGain.gain.value = Math.max(0, Math.min(1.5, track.volume / 100));
        const panner = ctx.createStereoPanner();
        panner.pan.value = Math.max(-1, Math.min(1, track.pan / 100));
        tGain.connect(panner);
        panner.connect(fxIn);

        for (const clip of track.clips) {
          if (clip.muted) continue;
          const outDur = getClipOutputDuration(clip) / jitterRate;
          const clipEnd = clip.startSec + outDur;
          if (clipEnd > contentEnd) contentEnd = clipEnd;
          if (clipEnd <= fromSec) continue;

          const src = ctx.createBufferSource();
          src.buffer = clip.reversed ? reverseAudioBuffer(ctx, clip.buffer) : clip.buffer;
          src.playbackRate.value = Math.max(0.25, Math.min(3.0, clip.speed * jitterRate));
          src.detune.value = clip.pitchSemitones * 100 + clip.pitchCents;

          const cGain = ctx.createGain();
          const targetG = Math.max(0, Math.min(2.0, clip.gainPercent / 100));
          cGain.gain.value = targetG;
          src.connect(cGain);
          cGain.connect(tGain);

          const skipOut = Math.max(0, fromSec - clip.startSec);
          const delayStart = Math.max(0, clip.startSec - fromSec);
          const bufOffset = Math.max(
            0,
            Math.min(src.buffer.duration - 0.01, clip.trimStartSec + skipOut * clip.speed)
          );
          const playDur = Math.max(0.01, clip.trimDurationSec - skipOut * clip.speed);

          src.start(now + delayStart, bufOffset, playDur);
          nodes.push(src);
        }
      }

      activeNodesRef.current = nodes;
      startWallRef.current = now;
      startOffsetRef.current = fromSec;
      setPlaying(true);

      const meterData = new Uint8Array(analyser.fftSize);
      const tick = () => {
        if (!audioCtxRef.current) return;
        const elapsed = audioCtxRef.current.currentTime - startWallRef.current;
        const nextPos = startOffsetRef.current + elapsed;

        analyser.getByteTimeDomainData(meterData);
        let peak = 0;
        for (let i = 0; i < meterData.length; i++) {
          const a = Math.abs(meterData[i] - 128) / 128;
          if (a > peak) peak = a;
        }
        setMasterPeak(Math.min(1, peak * 1.4));

        if (loopEnabled && loopEnd > loopStart + 0.05 && nextPos >= loopEnd) {
          stopPlayback();
          setPlayhead(loopStart);
          startPlaybackFrom(loopStart);
          return;
        }
        if (nextPos >= contentEnd + 0.05) {
          if (loopEnabled) {
            stopPlayback();
            setPlayhead(loopStart);
            startPlaybackFrom(loopStart);
            return;
          }
          stopPlayback();
          setPlayhead(0);
          return;
        }
        setPlayhead(nextPos);
        rafRef.current = requestAnimationFrame(tick);
      };
      rafRef.current = requestAnimationFrame(tick);
    },
    [tracks, fxRack, masterVolume, loopEnabled, loopStart, loopEnd, stopPlayback]
  );

  const togglePlay = useCallback(() => {
    if (playing) {
      stopPlayback();
    } else {
      startPlaybackFrom(playhead);
    }
  }, [playing, playhead, stopPlayback, startPlaybackFrom]);

  const splitClipAtTime = useCallback(
    (trackId: string, clipId: string, atSec: number) => {
      const trk = tracks.find((t) => t.id === trackId);
      const clip = trk?.clips.find((c) => c.id === clipId);
      if (!trk || !clip) return;
      const outDur = getClipOutputDuration(clip);
      if (atSec <= clip.startSec + 0.02 || atSec >= clip.startSec + outDur - 0.02) {
        pushToast('Split position must be inside the clip.', 'info');
        return;
      }
      pushHistory();
      const relOut = atSec - clip.startSec;
      const leftTrimDur = relOut * clip.speed;
      const rightTrimDur = clip.trimDurationSec - leftTrimDur;
      const left: AudioClip = { ...clip, id: makeClipId(), trimDurationSec: leftTrimDur, fadeOutSec: 0 };
      const right: AudioClip = {
        ...clip,
        id: makeClipId(),
        startSec: atSec,
        trimStartSec: clip.trimStartSec + leftTrimDur,
        trimDurationSec: rightTrimDur,
        fadeInSec: 0,
      };
      setTracks((prev) =>
        prev.map((t) =>
          t.id === trackId
            ? { ...t, clips: t.clips.flatMap((c) => (c.id === clipId ? [left, right] : [c])) }
            : t
        )
      );
      setSelectedClipId(right.id);
    },
    [tracks, pushHistory, pushToast]
  );

  const splitAtPlayhead = useCallback(() => {
    if (!selectedClip) return;
    splitClipAtTime(selectedClip.track.id, selectedClip.clip.id, playhead);
  }, [selectedClip, playhead, splitClipAtTime]);

  const copySelectedClip = useCallback(() => {
    if (!selectedClip) return;
    setClipClipboard({ ...selectedClip.clip });
    pushToast(`Copied "${selectedClip.clip.name}".`, 'info');
  }, [selectedClip, pushToast]);

  const pasteClipAt = useCallback(
    (trackId: string, atSec: number) => {
      if (!clipClipboard) return;
      pushHistory();
      const pasted: AudioClip = { ...clipClipboard, id: makeClipId(), startSec: Math.max(0, atSec) };
      setTracks((prev) =>
        prev.map((t) => (t.id === trackId ? { ...t, clips: [...t.clips, pasted] } : t))
      );
      setSelectedTrackId(trackId);
      setSelectedClipId(pasted.id);
    },
    [clipClipboard, pushHistory]
  );

  const duplicateSelectedClip = useCallback(() => {
    if (!selectedClip) return;
    pushHistory();
    const { track, clip } = selectedClip;
    const copy: AudioClip = {
      ...clip,
      id: makeClipId(),
      startSec: clip.startSec + getClipOutputDuration(clip) + 0.05,
    };
    setTracks((prev) =>
      prev.map((t) => (t.id === track.id ? { ...t, clips: [...t.clips, copy] } : t))
    );
    setSelectedClipId(copy.id);
  }, [selectedClip, pushHistory]);

  const deleteSelectedClip = useCallback(() => {
    if (!selectedClip) return;
    pushHistory();
    const { track, clip } = selectedClip;
    setTracks((prev) =>
      prev.map((t) =>
        t.id === track.id ? { ...t, clips: t.clips.filter((c) => c.id !== clip.id) } : t
      )
    );
    setSelectedClipId(null);
  }, [selectedClip, pushHistory]);

  const rippleDeleteClip = useCallback(
    (trackId: string, clipId: string) => {
      const trk = tracks.find((t) => t.id === trackId);
      const clip = trk?.clips.find((c) => c.id === clipId);
      if (!trk || !clip) return;
      const shift = getClipOutputDuration(clip);
      const cutoff = clip.startSec;
      pushHistory();
      setTracks((prev) =>
        prev.map((t) => {
          if (t.id !== trackId) return t;
          return {
            ...t,
            clips: t.clips
              .filter((c) => c.id !== clipId)
              .map((c) =>
                c.startSec > cutoff ? { ...c, startSec: Math.max(0, c.startSec - shift) } : c
              ),
          };
        })
      );
      if (selectedClipId === clipId) setSelectedClipId(null);
    },
    [tracks, selectedClipId, pushHistory]
  );

  const cutSelectedClip = useCallback(() => {
    if (!selectedClip) return;
    setClipClipboard({ ...selectedClip.clip });
    deleteSelectedClip();
  }, [selectedClip, deleteSelectedClip]);

  const autoTrimSilenceClip = useCallback(
    (trackId: string, clipId: string) => {
      const trk = tracks.find((t) => t.id === trackId);
      const clip = trk?.clips.find((c) => c.id === clipId);
      if (!trk || !clip) return;
      const buf = clip.buffer;
      const startOff = Math.floor(clip.trimStartSec * buf.sampleRate);
      const durSamp = Math.max(1, Math.floor(clip.trimDurationSec * buf.sampleRate));
      const chs: Float32Array[] = [];
      for (let ch = 0; ch < buf.numberOfChannels; ch++) {
        chs.push(buf.getChannelData(ch).subarray(startOff, Math.min(buf.length, startOff + durSamp)));
      }
      const bounds = findSilenceTrimBounds(chs, buf.sampleRate, -45, 8);
      if (bounds.endSample <= bounds.startSample + 64) {
        pushToast('Clip is entirely below -45 dB silence threshold.', 'info');
        return;
      }
      const newTrimStart = clip.trimStartSec + bounds.startSample / buf.sampleRate;
      const newTrimDur = (bounds.endSample - bounds.startSample) / buf.sampleRate;
      pushHistory();
      setTracks((prev) =>
        prev.map((t) =>
          t.id === trackId
            ? {
                ...t,
                clips: t.clips.map((c) =>
                  c.id === clipId
                    ? { ...c, trimStartSec: newTrimStart, trimDurationSec: Math.max(0.02, newTrimDur) }
                    : c
                ),
              }
            : t
        )
      );
      pushToast(`Auto-trimmed silence (${newTrimDur.toFixed(2)}s remaining).`, 'success');
    },
    [tracks, pushHistory, pushToast]
  );

  const normalizeClipById = useCallback(
    (trackId: string, clipId: string) => {
      const trk = tracks.find((t) => t.id === trackId);
      const clip = trk?.clips.find((c) => c.id === clipId);
      if (!trk || !clip) return;
      const ctx = getAudioCtx();
      const buf = clip.buffer;
      const chs: Float32Array[] = [];
      for (let ch = 0; ch < buf.numberOfChannels; ch++) chs.push(buf.getChannelData(ch));
      const norm = normalizeChannelsPeakDb(chs, -1);
      const nextBuf = ctx.createBuffer(buf.numberOfChannels, buf.length, buf.sampleRate);
      norm.forEach((data, ch) => nextBuf.copyToChannel(new Float32Array(data), ch));
      pushHistory();
      setTracks((prev) =>
        prev.map((t) =>
          t.id === trackId
            ? { ...t, clips: t.clips.map((c) => (c.id === clipId ? { ...c, buffer: nextBuf } : c)) }
            : t
        )
      );
      pushToast('Normalized clip peak to -1 dB.', 'success');
    },
    [tracks, pushHistory, pushToast]
  );

  const insertSilenceAt = useCallback(
    (trackId: string, atSec: number, durationMs: number) => {
      const addSec = Math.max(0.02, durationMs / 1000);
      const trk = tracks.find((t) => t.id === trackId);
      if (!trk) return;
      pushHistory();
      setTracks((prev) =>
        prev.map((t) => {
          if (t.id !== trackId) return t;
          const nextClips: AudioClip[] = [];
          for (const c of t.clips) {
            const cEnd = c.startSec + getClipOutputDuration(c);
            if (c.startSec >= atSec) {
              nextClips.push({ ...c, startSec: c.startSec + addSec });
            } else if (cEnd > atSec + 0.02 && c.startSec < atSec - 0.02) {
              const leftTrim = (atSec - c.startSec) * c.speed;
              nextClips.push({ ...c, id: makeClipId(), trimDurationSec: leftTrim, fadeOutSec: 0 });
              nextClips.push({
                ...c,
                id: makeClipId(),
                startSec: atSec + addSec,
                trimStartSec: c.trimStartSec + leftTrim,
                trimDurationSec: c.trimDurationSec - leftTrim,
                fadeInSec: 0,
              });
            } else {
              nextClips.push(c);
            }
          }
          return { ...t, clips: nextClips };
        })
      );
      setInsertSilenceBar(null);
      pushToast(`Inserted ${durationMs}ms silence.`, 'info');
    },
    [tracks, pushHistory, pushToast]
  );

  const joinClipsOnTrack = useCallback(
    async (trackId: string, clipId?: string) => {
      const trk = tracks.find((t) => t.id === trackId);
      if (!trk || trk.clips.length < 2) {
        pushToast('Need at least 2 clips on the track to join.', 'info');
        return;
      }
      const sorted = [...trk.clips].sort((a, b) => a.startSec - b.startSec);
      let pair = sorted;
      if (clipId) {
        const idx = sorted.findIndex((c) => c.id === clipId);
        if (idx >= 0 && idx < sorted.length - 1) {
          pair = [sorted[idx], sorted[idx + 1]];
        }
      }
      const minStart = pair[0].startSec;
      const maxEnd = Math.max(...pair.map((c) => c.startSec + getClipOutputDuration(c)));
      const sr = pair[0].buffer.sampleRate;
      const totalFrames = Math.max(1, Math.ceil((maxEnd - minStart) * sr));
      const offline = new OfflineAudioContext(2, totalFrames, sr);

      for (const c of pair) {
        const src = offline.createBufferSource();
        src.buffer = c.reversed ? reverseAudioBuffer(offline, c.buffer) : c.buffer;
        src.playbackRate.value = c.speed;
        src.detune.value = c.pitchSemitones * 100 + c.pitchCents;
        const g = offline.createGain();
        g.gain.value = c.gainPercent / 100;
        src.connect(g);
        g.connect(offline.destination);
        src.start(Math.max(0, c.startSec - minStart), c.trimStartSec, c.trimDurationSec);
      }

      const rendered = await offline.startRendering();
      const mergedIds = new Set(pair.map((c) => c.id));
      const glued: AudioClip = {
        id: makeClipId(),
        name: `${pair[0].name} (Joined)`,
        buffer: rendered,
        startSec: minStart,
        trimStartSec: 0,
        trimDurationSec: rendered.duration,
        fadeInSec: 0,
        fadeOutSec: 0,
        speed: 1,
        pitchSemitones: 0,
        pitchCents: 0,
        linkPitchSpeed: false,
        gainPercent: 100,
        reversed: false,
      };
      pushHistory();
      setTracks((prev) =>
        prev.map((t) =>
          t.id === trackId
            ? { ...t, clips: [...t.clips.filter((c) => !mergedIds.has(c.id)), glued] }
            : t
        )
      );
      setSelectedClipId(glued.id);
      pushToast(`Joined ${pair.length} clips into "${glued.name}".`, 'success');
    },
    [tracks, pushHistory, pushToast]
  );

  const duplicateTrack = useCallback(
    (trackId: string) => {
      const trk = tracks.find((t) => t.id === trackId);
      if (!trk) return;
      pushHistory();
      const copy: AudioTrack = {
        ...trk,
        id: makeTrackId(),
        name: `${trk.name} Copy`,
        clips: trk.clips.map((c) => ({ ...c, id: makeClipId() })),
      };
      setTracks((prev) => [...prev, copy]);
      setSelectedTrackId(copy.id);
    },
    [tracks, pushHistory]
  );

  const bounceTrackWithFx = useCallback(
    async (trackId: string) => {
      const trk = tracks.find((t) => t.id === trackId);
      if (!trk || trk.clips.length === 0) return;
      const minStart = Math.min(...trk.clips.map((c) => c.startSec));
      const maxEnd = Math.max(...trk.clips.map((c) => c.startSec + getClipOutputDuration(c)));
      const tail = fxRack.some((m) => m.enabled && (m.type === 'reverb' || m.type === 'delay')) ? 1.0 : 0;
      const sr = trk.clips[0].buffer.sampleRate;
      const frames = Math.max(1, Math.ceil((maxEnd - minStart + tail) * sr));
      const offline = new OfflineAudioContext(2, frames, sr);
      const busIn = offline.createGain();
      buildFxChain(offline, fxRack.filter((m) => m.type !== 'bitcrusher'), busIn, offline.destination);
      for (const c of trk.clips) {
        if (c.muted) continue;
        const src = offline.createBufferSource();
        src.buffer = c.reversed ? reverseAudioBuffer(offline, c.buffer) : c.buffer;
        src.playbackRate.value = c.speed;
        src.detune.value = c.pitchSemitones * 100 + c.pitchCents;
        const g = offline.createGain();
        g.gain.value = (c.gainPercent / 100) * (trk.volume / 100);
        src.connect(g);
        g.connect(busIn);
        src.start(Math.max(0, c.startSec - minStart), c.trimStartSec, c.trimDurationSec);
      }
      const rendered = await offline.startRendering();
      const bounced: AudioClip = {
        id: makeClipId(),
        name: `${trk.name} (Frozen)`,
        buffer: rendered,
        startSec: minStart,
        trimStartSec: 0,
        trimDurationSec: rendered.duration,
        fadeInSec: 0,
        fadeOutSec: 0,
        speed: 1,
        pitchSemitones: 0,
        pitchCents: 0,
        linkPitchSpeed: false,
        gainPercent: 100,
        reversed: false,
      };
      pushHistory();
      setTracks((prev) =>
        prev.map((t) => (t.id === trackId ? { ...t, clips: [bounced] } : t))
      );
      setSelectedClipId(bounced.id);
      pushToast(`Bounced "${trk.name}" with FX.`, 'success');
    },
    [tracks, fxRack, pushHistory, pushToast]
  );

  // Range Selection operations (when Range Tool R is active)
  const silenceRangeSelection = useCallback(() => {
    if (!rangeSel) return;
    const trk = tracks.find((t) => t.id === rangeSel.trackId);
    if (!trk) return;
    const ctx = getAudioCtx();
    pushHistory();
    setTracks((prev) =>
      prev.map((t) => {
        if (t.id !== rangeSel.trackId) return t;
        return {
          ...t,
          clips: t.clips.map((c) => {
            const cEnd = c.startSec + getClipOutputDuration(c);
            if (rangeSel.endSec <= c.startSec || rangeSel.startSec >= cEnd) return c;
            const buf = c.buffer;
            const sSamp = Math.floor((c.trimStartSec + Math.max(0, rangeSel.startSec - c.startSec) * c.speed) * buf.sampleRate);
            const eSamp = Math.floor((c.trimStartSec + (Math.min(cEnd, rangeSel.endSec) - c.startSec) * c.speed) * buf.sampleRate);
            const chs: Float32Array[] = [];
            for (let ch = 0; ch < buf.numberOfChannels; ch++) chs.push(buf.getChannelData(ch));
            const nextChs = applySilenceRangeToSamples(chs, sSamp, eSamp, 64);
            const nextBuf = ctx.createBuffer(buf.numberOfChannels, buf.length, buf.sampleRate);
            nextChs.forEach((d, ch) => nextBuf.copyToChannel(new Float32Array(d), ch));
            return { ...c, buffer: nextBuf };
          }),
        };
      })
    );
    pushToast('Silenced selected range.', 'info');
  }, [rangeSel, tracks, pushHistory, pushToast]);

  const deleteRangeSelection = useCallback(
    (ripple: boolean) => {
      if (!rangeSel) return;
      const dur = rangeSel.endSec - rangeSel.startSec;
      if (dur <= 0.01) return;
      pushHistory();
      setTracks((prev) =>
        prev.map((t) => {
          if (t.id !== rangeSel.trackId) return t;
          const nextClips: AudioClip[] = [];
          for (const c of t.clips) {
            const cEnd = c.startSec + getClipOutputDuration(c);
            if (cEnd <= rangeSel.startSec) {
              nextClips.push(c);
            } else if (c.startSec >= rangeSel.endSec) {
              nextClips.push(ripple ? { ...c, startSec: Math.max(0, c.startSec - dur) } : c);
            } else {
              if (c.startSec < rangeSel.startSec - 0.02) {
                nextClips.push({
                  ...c,
                  id: makeClipId(),
                  trimDurationSec: (rangeSel.startSec - c.startSec) * c.speed,
                  fadeOutSec: 0,
                });
              }
              if (cEnd > rangeSel.endSec + 0.02) {
                const skip = (rangeSel.endSec - c.startSec) * c.speed;
                nextClips.push({
                  ...c,
                  id: makeClipId(),
                  startSec: ripple ? rangeSel.startSec : rangeSel.endSec,
                  trimStartSec: c.trimStartSec + skip,
                  trimDurationSec: c.trimDurationSec - skip,
                  fadeInSec: 0,
                });
              }
            }
          }
          return { ...t, clips: nextClips };
        })
      );
      setRangeSel(null);
      pushToast(ripple ? 'Ripple-deleted range.' : 'Deleted range.', 'info');
    },
    [rangeSel, pushHistory, pushToast]
  );

  const captureRangeAsNoisePrint = useCallback(() => {
    if (!rangeSel) return;
    const trk = tracks.find((t) => t.id === rangeSel.trackId);
    const clip = trk?.clips.find((c) => {
      const cEnd = c.startSec + getClipOutputDuration(c);
      return rangeSel.startSec < cEnd && rangeSel.endSec > c.startSec;
    });
    if (!clip) {
      pushToast('No audio clip overlaps the selected range.', 'warning');
      return;
    }
    const startOff = Math.max(0, clip.trimStartSec + (rangeSel.startSec - clip.startSec) * clip.speed);
    const endOff = Math.min(clip.buffer.duration, clip.trimStartSec + (rangeSel.endSec - clip.startSec) * clip.speed);
    const profile = captureNoiseProfile(clip.buffer, startOff, endOff);
    setNoiseProfile(profile);
    setShowCleanup(true);
    setShowFxRack(false);
    pushToast('Captured noise print from selected range.', 'success');
  }, [rangeSel, tracks, pushToast]);

  const handleTestMcJitter = useCallback(() => {
    const rate = computeMcPitchJitterRate();
    setLastJitterRate(rate);
    stopPlayback();
    startPlaybackFrom(0, rate);
  }, [stopPlayback, startPlaybackFrom]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      const lower = e.key.toLowerCase();
      const ctrl = e.ctrlKey || e.metaKey;
      if (ctrl && lower === 'z' && !e.shiftKey) {
        e.preventDefault();
        undo();
      } else if (ctrl && (lower === 'y' || (lower === 'z' && e.shiftKey))) {
        e.preventDefault();
        redo();
      } else if (ctrl && lower === 'd') {
        e.preventDefault();
        duplicateSelectedClip();
      } else if (ctrl && lower === 'c') {
        e.preventDefault();
        copySelectedClip();
      } else if (ctrl && lower === 'x') {
        e.preventDefault();
        cutSelectedClip();
      } else if (ctrl && lower === 'v' && clipClipboard && selectedTrack) {
        e.preventDefault();
        pasteClipAt(selectedTrack.id, playhead);
      } else if (e.code === 'Space') {
        e.preventDefault();
        togglePlay();
      } else if (lower === 's' && !ctrl) {
        e.preventDefault();
        splitAtPlayhead();
      } else if (lower === 'v' && !ctrl) {
        setEditTool('move');
      } else if (lower === 'r' && !ctrl) {
        setEditTool('range');
      } else if (lower === 'j' && !ctrl && selectedTrack) {
        e.preventDefault();
        void joinClipsOnTrack(selectedTrack.id, selectedClip?.clip.id);
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && selectedClip) {
        e.preventDefault();
        if (e.shiftKey) rippleDeleteClip(selectedClip.track.id, selectedClip.clip.id);
        else deleteSelectedClip();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [togglePlay, splitAtPlayhead, duplicateSelectedClip, deleteSelectedClip, selectedClipId, undo, redo]);

  const patchClip = (clipId: string, patch: Partial<AudioClip>) => {
    setTracks((prev) =>
      prev.map((t) => ({
        ...t,
        clips: t.clips.map((c) => (c.id === clipId ? { ...c, ...patch } : c)),
      }))
    );
  };

  const addTrackWithClip = (trackName: string, clipName: string, buffer: AudioBuffer, startSec = 0) => {
    pushHistory();
    const trkId = makeTrackId();
    const clipId = makeClipId();
    const newClip: AudioClip = {
      id: clipId,
      name: clipName,
      buffer,
      startSec: Math.max(0, startSec),
      trimStartSec: 0,
      trimDurationSec: buffer.duration,
      fadeInSec: 0,
      fadeOutSec: 0,
      speed: 1,
      pitchSemitones: 0,
      pitchCents: 0,
      linkPitchSpeed: false,
      gainPercent: 100,
      reversed: false,
    };
    setTracks((prev) => [
      ...prev,
      { id: trkId, name: trackName, muted: false, solo: false, volume: 100, pan: 0, clips: [newClip] },
    ]);
    setSelectedTrackId(trkId);
    setSelectedClipId(clipId);
  };

  const addEmptyTrack = () => {
    pushHistory();
    const trkId = makeTrackId();
    setTracks((prev) => [
      ...prev,
      { id: trkId, name: `Track ${prev.length + 1}`, muted: false, solo: false, volume: 100, pan: 0, clips: [] },
    ]);
    setSelectedTrackId(trkId);
  };

  const deleteTrack = (trackId: string) => {
    if (tracks.length <= 1) return;
    pushHistory();
    setTracks((prev) => prev.filter((t) => t.id !== trackId));
    if (selectedTrackId === trackId) setSelectedTrackId(null);
  };

  const handleImportFileObj = async (file: File) => {
    try {
      const buf = await file.arrayBuffer();
      const ctx = getAudioCtx();
      if (isVideoFileName(file.name)) {
        pushToast(`Extracting audio track from ${file.name}...`, 'info');
      }
      const decoded = await decodeMediaToAudioBuffer(buf, file.name, ctx);
      if (tracks.length === 0) {
        initSingleTrack(file.name, decoded);
      } else {
        setPendingImport({ name: file.name, buffer: decoded });
      }
    } catch (err) {
      pushToast(err instanceof Error ? err.message : `No audio track found in ${file.name}.`, 'error');
    }
  };

  const handleImportMediaBinItem = useCallback(
    async (payload: MediaBinDragPayload, dropTimeSec?: number) => {
      const item = getItemById(payload.itemId);
      if (!item || (item.kind !== 'audio' && item.kind !== 'video')) {
        if (item) {
          pushToast(`"${item.name}" is an image — drop it on a texture instead.`, 'warning');
        }
        return;
      }
      const bytes = await resolveItemBytes(item);
      if (!bytes) return;
      try {
        const ctx = getAudioCtx();
        if (item.kind === 'video') {
          pushToast(`Extracting audio from video "${item.name}"...`, 'info');
        }
        let decoded = await decodeMediaToAudioBuffer(bytes, item.originalFileName, ctx);
        const effIn = payload.inSec ?? item.inSec;
        const effOut = payload.outSec ?? item.outSec;
        if (
          (payload.useSlice || effIn !== undefined || effOut !== undefined) &&
          (effIn !== undefined || effOut !== undefined)
        ) {
          decoded = sliceAudioBufferRange(
            decoded,
            effIn ?? 0,
            effOut ?? decoded.duration
          );
        }

        const insertAt = Math.max(0, dropTimeSec ?? playhead);
        if (tracks.length === 0) {
          initSingleTrack(item.name, decoded);
        } else {
          const targetTrk = selectedTrack ?? tracks[0];
          pushHistory();
          const clipId = makeClipId();
          const newClip: AudioClip = {
            id: clipId,
            name: item.name,
            buffer: decoded,
            startSec: insertAt,
            trimStartSec: 0,
            trimDurationSec: decoded.duration,
            fadeInSec: 0,
            fadeOutSec: 0,
            speed: 1,
            pitchSemitones: 0,
            pitchCents: 0,
            linkPitchSpeed: false,
            gainPercent: 100,
            reversed: false,
          };
          setTracks((prev) =>
            prev.map((t) =>
              t.id === targetTrk.id ? { ...t, clips: [...t.clips, newClip] } : t
            )
          );
          setSelectedClipId(clipId);
          setIsDirty(true);
        }
        pushToast(
          `Inserted "${item.name}" (${decoded.duration.toFixed(2)}s). Click Save .ogg to encode.`,
          'success'
        );
      } catch (err) {
        pushToast(
          err instanceof Error ? err.message : `Could not decode audio from ${item.name}.`,
          'error'
        );
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [getItemById, resolveItemBytes, playhead, tracks, selectedTrack, pushToast]
  );

  // Consume "Send to Active Editor" / Explorer file-row drop dispatches targeting this sound
  useEffect(() => {
    if (!pendingEditorAction) return;
    if (pendingEditorAction.targetPath && pendingEditorAction.targetPath !== path) return;
    const item = getItemById(pendingEditorAction.itemId);
    if (!item || (item.kind !== 'audio' && item.kind !== 'video')) return;
    const act = pendingEditorAction;
    consumeEditorAction(act.seq);
    void handleImportMediaBinItem({
      itemId: act.itemId,
      inSec: act.inSec,
      outSec: act.outSec,
      useSlice: act.mode === 'slice',
    });
  }, [pendingEditorAction, path, getItemById, consumeEditorAction, handleImportMediaBinItem]);

  const applyPendingImport = (mode: 'insert' | 'new-track' | 'replace') => {
    if (!pendingImport) return;
    const { name, buffer } = pendingImport;
    setPendingImport(null);
    if (mode === 'replace') {
      pushHistory();
      initSingleTrack(name, buffer);
    } else if (mode === 'new-track') {
      addTrackWithClip(name.replace(/\.[^.]+$/, ''), name, buffer, playhead);
    } else {
      const targetTrk = selectedTrack ?? tracks[0];
      if (!targetTrk) {
        initSingleTrack(name, buffer);
        return;
      }
      pushHistory();
      const clipId = makeClipId();
      const newClip: AudioClip = {
        id: clipId,
        name,
        buffer,
        startSec: playhead,
        trimStartSec: 0,
        trimDurationSec: buffer.duration,
        fadeInSec: 0,
        fadeOutSec: 0,
        speed: 1,
        pitchSemitones: 0,
        pitchCents: 0,
        linkPitchSpeed: false,
        gainPercent: 100,
        reversed: false,
      };
      setTracks((prev) =>
        prev.map((t) => (t.id === targetTrk.id ? { ...t, clips: [...t.clips, newClip] } : t))
      );
      setSelectedClipId(clipId);
    }
    pushToast(`Imported ${name}. Click Save .ogg to encode.`, 'success');
  };

  const handleMicCapture = (captured: AudioBuffer, mode: RecordInsertMode) => {
    if (tracks.length === 0 || mode === 'replace') {
      pushHistory();
      initSingleTrack('Mic Recording', captured);
    } else if (mode === 'new-track') {
      addTrackWithClip('Mic Track', 'Mic Recording', captured, playhead);
    } else if (selectedClip) {
      pushHistory();
      const merged = spliceAudioBuffers(
        selectedClip.clip.buffer,
        captured,
        Math.max(0, playhead - selectedClip.clip.startSec)
      );
      patchClip(selectedClip.clip.id, { buffer: merged, trimDurationSec: merged.duration });
    } else {
      addTrackWithClip('Mic Track', 'Mic Recording', captured, playhead);
    }
    setShowCleanup(true);
    pushToast(`Captured ${captured.duration.toFixed(1)}s from microphone.`, 'success');
  };

  const handleCloneApply = async (payload: CloneSelectionPayload) => {
    const fileName = payload.sourcePath.split('/').pop() ?? 'cloned.ogg';
    if (payload.action === 'save-now') {
      await saveAssetEdit(path, payload.data, {
        markStatus: 'completed',
        mimeType: 'audio/ogg',
      });
      const ctx = getAudioCtx();
      const decoded = await ctx.decodeAudioData(payload.data.slice(0));
      initSingleTrack(fileName, decoded);
      setIsDirty(false);
      pushToast(`Cloned & saved ${fileName} → ${path.split('/').pop()}.`, 'success');
      return;
    }
    const ctx = getAudioCtx();
    const decoded = await ctx.decodeAudioData(payload.data.slice(0));
    if (payload.action === 'insert-layer' && tracks.length > 0) {
      addTrackWithClip(fileName.replace(/\.[^.]+$/, ''), fileName, decoded, playhead);
      pushToast(`Added cloned ${fileName} on new track.`, 'success');
    } else {
      pushHistory();
      initSingleTrack(fileName, decoded);
      pushToast(`Cloned ${fileName} into editor. Click Save .ogg to save.`, 'info');
    }
  };

  // Drag handlers for clip move/trim/fade
  const beginClipDrag = (
    e: React.PointerEvent,
    kind: ClipDragKind,
    trackIdx: number,
    clip: AudioClip
  ) => {
    e.stopPropagation();
    setSelectedTrackId(tracks[trackIdx]?.id ?? null);
    setSelectedClipId(clip.id);
    pushHistory();
    dragRef.current = {
      kind,
      trackIdx,
      clipId: clip.id,
      startClientX: e.clientX,
      startClientY: e.clientY,
      origStartSec: clip.startSec,
      origTrimStart: clip.trimStartSec,
      origTrimDur: clip.trimDurationSec,
      origFadeIn: clip.fadeInSec,
      origFadeOut: clip.fadeOutSec,
      speed: clip.speed,
      bufDuration: clip.buffer.duration,
    };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };

  const onClipPointerMove = (e: React.PointerEvent) => {
    const d = dragRef.current;
    if (!d) return;
    const dxSec = (e.clientX - d.startClientX) / pxPerSec;

    if (d.kind === 'move') {
      const nextStart = snapValue(d.origStartSec + dxSec, snapGrid);
      const trackDelta = Math.round((e.clientY - d.startClientY) / TRACK_HEIGHT);
      const targetIdx = Math.max(0, Math.min(tracks.length - 1, d.trackIdx + trackDelta));

      setTracks((prev) => {
        const srcTrack = prev[d.trackIdx];
        const movedClip = srcTrack?.clips.find((c) => c.id === d.clipId);
        if (!movedClip) {
          // Already moved across tracks during this drag
          return prev.map((t) => ({
            ...t,
            clips: t.clips.map((c) => (c.id === d.clipId ? { ...c, startSec: nextStart } : c)),
          }));
        }
        const updatedClip: AudioClip = { ...movedClip, startSec: nextStart };
        if (targetIdx === d.trackIdx) {
          return prev.map((t, i) =>
            i === d.trackIdx ? { ...t, clips: t.clips.map((c) => (c.id === d.clipId ? updatedClip : c)) } : t
          );
        }
        return prev.map((t, i) => {
          if (i === d.trackIdx) return { ...t, clips: t.clips.filter((c) => c.id !== d.clipId) };
          if (i === targetIdx) return { ...t, clips: [...t.clips, updatedClip] };
          return t;
        });
      });
      if (targetIdx !== d.trackIdx) {
        d.trackIdx = targetIdx;
        d.startClientY = e.clientY;
        setSelectedTrackId(tracks[targetIdx]?.id ?? null);
      }
    } else if (d.kind === 'trim-l') {
      const maxShift = d.origTrimDur / d.speed - 0.05;
      const clampedDx = Math.max(-d.origTrimStart / d.speed, Math.min(maxShift, dxSec));
      patchClip(d.clipId, {
        startSec: Math.max(0, d.origStartSec + clampedDx),
        trimStartSec: Math.max(0, d.origTrimStart + clampedDx * d.speed),
        trimDurationSec: Math.max(0.05, d.origTrimDur - clampedDx * d.speed),
      });
    } else if (d.kind === 'trim-r') {
      const maxDur = d.bufDuration - d.origTrimStart;
      patchClip(d.clipId, {
        trimDurationSec: Math.max(0.05, Math.min(maxDur, d.origTrimDur + dxSec * d.speed)),
      });
    } else if (d.kind === 'fade-in') {
      const maxFade = (d.origTrimDur / d.speed) * 0.5;
      patchClip(d.clipId, { fadeInSec: Math.max(0, Math.min(maxFade, d.origFadeIn + dxSec)) });
    } else if (d.kind === 'fade-out') {
      const maxFade = (d.origTrimDur / d.speed) * 0.5;
      patchClip(d.clipId, { fadeOutSec: Math.max(0, Math.min(maxFade, d.origFadeOut - dxSec)) });
    }
  };

  const endClipDrag = () => {
    dragRef.current = null;
  };

  const handleCaptureNoisePrint = () => {
    const clip = selectedClip?.clip;
    if (!clip) {
      pushToast('Select a clip first to capture a noise print.', 'info');
      return;
    }
    const win =
      noiseSelection && noiseSelection.endSec - noiseSelection.startSec >= 0.04
        ? noiseSelection
        : findQuietestWindow(clip.buffer, 250);
    const profile = captureNoiseProfile(clip.buffer, win.startSec, win.endSec);
    setNoiseProfile(profile);
    setCleanupSettings((prev) => ({ ...prev, spectralEnabled: true }));
    setBypassCleanup(false);
    pushToast(`Captured noise print (${profile.rmsDb.toFixed(1)} dB).`, 'info');
  };

  const handleApplyCleanup = async () => {
    const clip = selectedClip?.clip;
    if (!clip) return;
    setCleaningBusy(true);
    stopPlayback();
    try {
      const cleaned = await renderCleanedAudioBuffer(clip.buffer, cleanupSettings, noiseProfile);
      pushHistory();
      patchClip(clip.id, { buffer: cleaned });
      pushToast('Applied noise cleanup to selected clip (Ctrl+Z to undo).', 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Noise cleanup failed', 'error');
    } finally {
      setCleaningBusy(false);
    }
  };

  const handleRenderAndSave = async (): Promise<boolean> => {
    if (tracks.every((t) => t.clips.length === 0)) return false;
    setRendering(true);
    stopPlayback();
    try {
      const oggBuffer = await renderMultiTrackAndEncodeOgg(tracks, {
        fxRack,
        masterVolumePercent: masterVolume,
        outputChannels: effectiveChannels,
        normalizePeak,
        autoCrossfade,
      });
      await saveAssetEdit(path, oggBuffer, {
        markStatus: assetEntry?.status === 'completed' ? 'completed' : 'wip',
        mimeType: 'audio/ogg',
      });
      setIsDirty(false);
      pushToast(
        `Saved ${path.split('/').pop()} (${(oggBuffer.byteLength / 1024).toFixed(1)} KB Vorbis · ${effectiveChannels === 1 ? 'Mono' : 'Stereo'}).`,
        'success'
      );
      return true;
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Ogg Vorbis encoding failed', 'error');
      return false;
    } finally {
      setRendering(false);
    }
  };

  useEditorDirtyGuard(path, !loading && !missing && isDirty, handleRenderAndSave);

  if (loading) {
    return (
      <div className="flex-1 flex items-center justify-center text-xs font-mono-tech text-[var(--text-muted)]">
        Decoding audio...
      </div>
    );
  }

  if (missing || tracks.length === 0) {
    return (
      <div className="flex-1 min-h-0 flex flex-col bg-[var(--bg-app)]">
        <input ref={importInputRef} type="file" accept={SUPPORTED_AUDIO_VIDEO_ACCEPT} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void handleImportFileObj(f); }} className="hidden" />
        <input
          ref={assetsFolderRef}
          type="file"
          webkitdirectory=""
          multiple
          className="hidden"
          onChange={async (e) => {
            const files = e.target.files;
            if (files && files.length > 0) await loadVanillaSoundsFromFolder(files);
            e.target.value = '';
          }}
        />
        {showRecorder && (
          <MicRecorderDock hasExistingTrack={false} onCaptureComplete={handleMicCapture} onClose={() => setShowRecorder(false)} />
        )}
        <EmptyState
          title="Audio asset not loaded"
          message={
            soundIndexSummary
              ? `Could not decode ${path}. Import an audio file, record from mic, or clone another Minecraft sound.`
              : `Vanilla Minecraft .ogg sounds live outside the .jar inside .minecraft/assets/. Load your assets/ folder, import audio, or record from mic.`
          }
          actions={[
            ...(!soundIndexSummary
              ? [{ label: 'Load assets/ Folder', icon: 'volume' as const, variant: 'primary' as const, onClick: () => assetsFolderRef.current?.click() }]
              : []),
            { label: 'Import Audio', icon: 'upload', variant: soundIndexSummary ? 'primary' : 'default', onClick: () => importInputRef.current?.click() },
            { label: 'Record Mic', icon: 'mic', onClick: () => setShowRecorder(true) },
            { label: 'Clone From...', icon: 'copy', onClick: () => setShowCloneModal(true) },
          ]}
        />
        {showCloneModal && (
          <CloneAssetModal targetPath={path} onApply={handleCloneApply} onClose={() => setShowCloneModal(false)} />
        )}
      </div>
    );
  }

  const timelineWidthPx = Math.max(760, Math.ceil(timelineDuration * pxPerSec));
  const rulerStep = pxPerSec >= 220 ? 0.25 : pxPerSec >= 100 ? 0.5 : 1;
  const ticks: number[] = [];
  for (let s = 0; s <= timelineDuration; s += rulerStep) ticks.push(Number(s.toFixed(2)));

  return (
    <div
      className="flex-1 min-h-0 flex flex-col bg-[var(--bg-app)]"
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes('Files') && !hasMediaBinDrag(e.dataTransfer)) return;
        e.preventDefault();
        setIsDragOver(true);
      }}
      onDragLeave={() => setIsDragOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setIsDragOver(false);
        const binPayload = parseMediaBinDrag(e.dataTransfer);
        if (binPayload) {
          void handleImportMediaBinItem(binPayload, playhead);
          return;
        }
        const f = e.dataTransfer.files?.[0];
        if (!f) return;
        const ext = getFileExtLower(f.name);
        if (
          f.type.startsWith('audio/') ||
          f.type.startsWith('video/') ||
          AUDIO_DROP_EXTS.includes(ext) ||
          VIDEO_DROP_EXTS.includes(ext)
        ) {
          void handleImportFileObj(f);
        }
      }}
    >
      <input
        ref={importInputRef}
        type="file"
        accept={SUPPORTED_AUDIO_VIDEO_ACCEPT}
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) void handleImportFileObj(f);
        }}
        className="hidden"
      />

      {/* Non-Vorbis Ogg Validation Warning & 1-Click Auto-Repair */}
      {oggWarning && (
        <div className="px-3 py-1.5 shrink-0 flex items-center justify-between gap-2 bg-[var(--danger-muted)] border-b border-[var(--danger)]/50 text-[11px] text-[var(--danger)]">
          <span>
            <strong>Sound compatibility issue:</strong> {oggWarning.label}. This causes Minecraft&apos;s <span className="font-mono-tech">&quot;sound not loaded&quot;</span> error.
          </span>
          <ToolButton
            size="xs"
            variant="primary"
            disabled={repairingOgg}
            onClick={async () => {
              setRepairingOgg(true);
              try {
                const ok = await fixAndReencodeOgg(path);
                if (ok) setOggWarning(null);
              } finally {
                setRepairingOgg(false);
              }
            }}
          >
            {repairingOgg ? 'Encoding...' : 'Fix & Re-Encode to Ogg Vorbis'}
          </ToolButton>
        </div>
      )}

      {/* Unlinked Custom Sound Notice */}
      {unlinkedCustomSound && (
        <div className="px-3 py-1.5 shrink-0 flex flex-wrap items-center justify-between gap-2 bg-[var(--bg-elevated)] border-b border-[var(--accent)]/40 text-[10px]">
          <span className="text-[var(--text-secondary)]">
            Custom <span className="font-mono-tech">.ogg</span> is not yet registered in <span className="font-mono-tech">sounds.json</span>.
          </span>
          <div className="flex items-center gap-1.5">
            <input
              type="text"
              value={linkEventDraft}
              onChange={(e) => setLinkEventDraft(e.target.value)}
              placeholder="entity.creeper.hurt"
              className="h-5 px-1.5 font-mono-tech text-[10px] bg-[var(--bg-canvas)] border border-[var(--border)] rounded-[2px] w-44"
            />
            <ToolButton
              size="xs"
              variant="primary"
              onClick={async () => {
                const ok = await linkSoundInSoundsJson(path, linkEventDraft);
                if (ok) setUnlinkedCustomSound(false);
              }}
            >
              Link in sounds.json
            </ToolButton>
          </div>
        </div>
      )}

      {/* Dismissible Vorbis Banner */}
      {!preferences.dismissedOggBanner && (
        <div className="px-3 py-1 shrink-0 flex items-center justify-between gap-3 bg-[var(--accent-muted)] border-b border-[var(--accent)]/40 text-[11px] text-[var(--text-primary)]">
          <span>
            Minecraft: Java Edition requires <span className="font-mono-tech">.ogg</span> (Vorbis, not Opus). PackItUp encodes the full multi-track mix + FX automatically on save.
          </span>
          <ToolButton size="xs" variant="ghost" onClick={() => updatePreferences({ dismissedOggBanner: true })}>
            <PixelIcon name="close" size={16} />
          </ToolButton>
        </div>
      )}

      {/* Primary Transport & Studio Toolbar */}
      <div
        onContextMenu={(e) => e.preventDefault()}
        className="h-9 px-2 shrink-0 flex items-center justify-between gap-2 bg-[var(--bg-panel)] border-b border-[var(--border)] overflow-x-auto"
      >
        <div className="flex items-center gap-1 shrink-0">
          <ToolButton size="xs" variant="ghost" title="Return to Zero" onClick={() => { stopPlayback(); setPlayhead(0); }}>
            <PixelIcon name="arrow-left" size={16} />
          </ToolButton>
          <ToolButton size="xs" active={playing} onClick={togglePlay} title="Play/Pause (Space)">
            <PixelIcon name={playing ? 'pause' : 'play'} size={16} />
          </ToolButton>
          <ToolButton size="xs" variant="ghost" onClick={stopPlayback} title="Stop">
            <PixelIcon name="stop" size={16} />
          </ToolButton>
          <ToolButton size="xs" active={loopEnabled} onClick={() => setLoopEnabled((v) => !v)} title="Loop Region">
            <PixelIcon name="loop" size={16} />
          </ToolButton>
          <ToolButton
            size="xs"
            variant="ghost"
            onClick={handleTestMcJitter}
            title="Test with Minecraft's random 0.85x–1.15x pitch jitter"
          >
            <PixelIcon name="dice" size={16} />
            {lastJitterRate !== null ? `${lastJitterRate.toFixed(2)}x` : 'MC Pitch'}
          </ToolButton>
          <span className="font-mono-tech text-[11px] px-1.5 py-0.5 bg-[#0e0e10] border border-[var(--border)] text-[var(--text-primary)] rounded-[2px] w-[82px] text-center">
            {formatTimecode(playhead)}
          </span>
          <span className="w-px h-4 bg-[var(--border)] mx-0.5" />
          <ToolButton size="xs" active={editTool === 'move'} onClick={() => setEditTool('move')} title="Clip Move Tool (V)">
            <PixelIcon name="move" size={16} />
            Move
          </ToolButton>
          <ToolButton size="xs" active={editTool === 'range'} onClick={() => setEditTool('range')} title="Range Selection Tool (R)">
            <PixelIcon name="marquee" size={16} />
            Range
          </ToolButton>
          <span className="w-px h-4 bg-[var(--border)] mx-0.5" />
          <ToolButton size="xs" variant="ghost" disabled={undoStack.length === 0} onClick={undo} title="Undo (Ctrl+Z)">
            <PixelIcon name="undo" size={16} />
          </ToolButton>
          <ToolButton size="xs" variant="ghost" disabled={redoStack.length === 0} onClick={redo} title="Redo (Ctrl+Y)">
            <PixelIcon name="redo" size={16} />
          </ToolButton>
        </div>

        {/* Right Controls: Mic, Import, Clone, Cleanup, FX, Channel Mode, Save */}
        <div className="flex items-center gap-1 shrink-0">
          <ToolButton size="xs" active={showRecorder} onClick={() => setShowRecorder((v) => !v)} title="Direct Microphone Recording">
            <PixelIcon name="mic" size={16} />
            Mic
          </ToolButton>
          <ToolButton size="xs" variant="ghost" onClick={() => importInputRef.current?.click()} title="Import Audio or Video (.ogg/.mp3/.wav/.flac/.mp4/.webm/.mov/.mkv)">
            <PixelIcon name="upload" size={16} />
            Import
          </ToolButton>
          {isDesktop && (
            <>
              <ToolButton size="xs" variant="ghost" onClick={() => void revealAssetInExplorer(path)} title="Open file in Windows Explorer">
                <PixelIcon name="folder" size={16} />
              </ToolButton>
              <ToolButton size="xs" variant="ghost" onClick={() => void reloadFromDisk(path)} title="Reload this sound from disk">
                <PixelIcon name="refresh" size={16} />
              </ToolButton>
            </>
          )}
          <ToolButton size="xs" variant="ghost" onClick={() => setShowCloneModal(true)} title="Clone from another Minecraft sound">
            <PixelIcon name="copy" size={16} />
            Clone From...
          </ToolButton>
          <ToolButton size="xs" active={showCleanup} onClick={() => { setShowCleanup((v) => !v); setShowFxRack(false); }}>
            <PixelIcon name="waveform" size={16} />
            Cleanup
          </ToolButton>
          <ToolButton size="xs" active={showFxRack} onClick={() => { setShowFxRack((v) => !v); setShowCleanup(false); }}>
            <PixelIcon name="sliders" size={16} />
            FX Rack
          </ToolButton>
          <ToolButton
            size="xs"
            title="Minecraft OpenAL requires Mono for 3D positional SFX (mobs/blocks/weather). Music/records/UI stay Stereo."
            onClick={() =>
              setChannelMode((m) => (m === 'auto' ? (defaultMono ? 'stereo' : 'mono') : m === 'mono' ? 'stereo' : 'auto'))
            }
          >
            {channelMode === 'auto' ? `Auto: ${defaultMono ? 'Mono' : 'Stereo'}` : channelMode === 'mono' ? 'Mono' : 'Stereo'}
          </ToolButton>
          <select
            value={currentStatus}
            onChange={(e) => void setAssetStatuses([path], e.target.value as AssetStatus)}
            className="h-6 px-1 text-[10px] bg-[var(--bg-elevated)] border border-[var(--border)] rounded-[2px]"
          >
            <option value="vanilla">Vanilla</option>
            <option value="wip">WIP</option>
            <option value="completed">Completed</option>
            <option value="ignored">Ignored</option>
          </select>
          {assetEntry?.edited && (
            <ToolButton size="xs" variant="ghost" onClick={() => void resetAssetToVanilla([path])}>
              Reset
            </ToolButton>
          )}
          <ToolButton size="xs" variant="primary" disabled={rendering} onClick={() => void handleRenderAndSave()}>
            <PixelIcon name="save" size={16} />
            {rendering ? 'Encoding...' : isDirty ? 'Save .ogg *' : 'Save .ogg'}
          </ToolButton>
        </div>
      </div>

      {/* Expanded Direct Clip Action Strip (discoverable buttons for every shortcut) */}
      <div
        onContextMenu={(e) => e.preventDefault()}
        className="min-h-7 py-1 px-2 shrink-0 flex flex-wrap items-center gap-1 bg-[#141417] border-b border-[#2e2e33] text-[10px]"
      >
        <ToolButton size="xs" variant="ghost" onClick={splitAtPlayhead} disabled={!selectedClip} title="Split at Playhead (S)">
          <PixelIcon name="scissors" size={16} />
          Split
        </ToolButton>
        <ToolButton size="xs" variant="ghost" onClick={cutSelectedClip} disabled={!selectedClip} title="Cut Clip (Ctrl+X)">
          Cut
        </ToolButton>
        <ToolButton size="xs" variant="ghost" onClick={copySelectedClip} disabled={!selectedClip} title="Copy Clip (Ctrl+C)">
          <PixelIcon name="copy" size={16} />
          Copy
        </ToolButton>
        <ToolButton
          size="xs"
          variant="ghost"
          onClick={() => selectedTrack && pasteClipAt(selectedTrack.id, playhead)}
          disabled={!clipClipboard || !selectedTrack}
          title="Paste Clip at Playhead (Ctrl+V)"
        >
          Paste
        </ToolButton>
        <ToolButton size="xs" variant="ghost" onClick={duplicateSelectedClip} disabled={!selectedClip} title="Duplicate Clip (Ctrl+D)">
          Duplicate
        </ToolButton>
        <ToolButton size="xs" variant="ghost" onClick={deleteSelectedClip} disabled={!selectedClip} title="Delete Clip (Del)">
          Delete
        </ToolButton>
        <ToolButton
          size="xs"
          variant="ghost"
          onClick={() => selectedClip && rippleDeleteClip(selectedClip.track.id, selectedClip.clip.id)}
          disabled={!selectedClip}
          title="Ripple Delete (Shift+Del)"
        >
          Ripple Del
        </ToolButton>
        <span className="w-px h-4 bg-[#2e2e33] mx-0.5" />
        <ToolButton
          size="xs"
          variant="ghost"
          onClick={() => selectedTrack && void joinClipsOnTrack(selectedTrack.id, selectedClip?.clip.id)}
          disabled={!selectedTrack || selectedTrack.clips.length < 2}
          title="Join / Glue adjacent clips on track (J)"
        >
          <PixelIcon name="glue" size={16} />
          Join
        </ToolButton>
        <ToolButton
          size="xs"
          variant="ghost"
          onClick={() => selectedClip && autoTrimSilenceClip(selectedClip.track.id, selectedClip.clip.id)}
          disabled={!selectedClip}
          title="Auto-trim leading & trailing silence below -45 dB"
        >
          <PixelIcon name="silence" size={16} />
          Auto-Trim
        </ToolButton>
        <ToolButton
          size="xs"
          variant="ghost"
          onClick={() => selectedTrack && setInsertSilenceBar({ trackId: selectedTrack.id, atSec: playhead, ms: 250 })}
          disabled={!selectedTrack}
          title="Insert silence at playhead"
        >
          +Silence
        </ToolButton>
        <ToolButton
          size="xs"
          variant="ghost"
          onClick={() => selectedClip && patchClip(selectedClip.clip.id, { reversed: !selectedClip.clip.reversed })}
          disabled={!selectedClip}
          title="Reverse selected clip"
        >
          Reverse
        </ToolButton>
        <ToolButton
          size="xs"
          variant="ghost"
          onClick={() => selectedClip && normalizeClipById(selectedClip.track.id, selectedClip.clip.id)}
          disabled={!selectedClip}
          title="Normalize selected clip peak to -1 dB"
        >
          Norm -1dB
        </ToolButton>
      </div>

      {insertSilenceBar && (
        <div className="px-3 py-1.5 shrink-0 flex items-center gap-2 bg-[var(--bg-elevated)] border-b border-[var(--accent)]/60 text-[10px] font-mono-tech">
          <span className="text-[var(--text-primary)]">
            Insert silence at {insertSilenceBar.atSec.toFixed(2)}s:
          </span>
          <input
            type="number"
            min={20}
            max={10000}
            step={50}
            value={insertSilenceBar.ms}
            onChange={(e) =>
              setInsertSilenceBar((prev) => (prev ? { ...prev, ms: Math.max(20, Number(e.target.value) || 250) } : null))
            }
            className="w-16 h-5 px-1 bg-[var(--bg-canvas)] border border-[var(--border)] rounded-[2px]"
          />
          <span>ms</span>
          <ToolButton size="xs" variant="primary" onClick={() => insertSilenceAt(insertSilenceBar.trackId, insertSilenceBar.atSec, insertSilenceBar.ms)}>
            Apply
          </ToolButton>
          <ToolButton size="xs" variant="ghost" onClick={() => setInsertSilenceBar(null)}>Cancel</ToolButton>
        </div>
      )}

      {/* Sub-Bar: Snap, Zoom, Crossfade, Master Meter */}
      <div className="h-7 px-2.5 shrink-0 flex items-center justify-between gap-3 bg-[#121214] border-b border-[#2e2e33] text-[10px] font-mono-tech">
        <div className="flex items-center gap-3">
          <ToolButton size="xs" onClick={addEmptyTrack}>
            <PixelIcon name="plus" size={16} />
            Add Track
          </ToolButton>
          <label className="flex items-center gap-1 text-[var(--text-muted)]">
            <span>SNAP</span>
            <select
              value={snapGrid}
              onChange={(e) => setSnapGrid(Number(e.target.value) as SnapGridSec)}
              className="h-5 px-1 bg-[#18181b] border border-[#2e2e33] rounded-[2px] text-[var(--text-primary)]"
            >
              <option value={0}>Off</option>
              <option value={0.05}>0.05s</option>
              <option value={0.1}>0.10s</option>
              <option value={0.25}>0.25s</option>
            </select>
          </label>
          <ToggleSwitch checked={autoCrossfade} onChange={setAutoCrossfade} label="Auto Crossfade" />
          <div className="flex items-center gap-1">
            <ToolButton size="xs" variant="ghost" onClick={() => setPxPerSec((z) => Math.max(30, Math.round(z / 1.3)))}>
              <PixelIcon name="zoom-out" size={16} />
            </ToolButton>
            <span className="w-10 text-center text-[var(--text-secondary)]">{pxPerSec}px/s</span>
            <ToolButton size="xs" variant="ghost" onClick={() => setPxPerSec((z) => Math.min(800, Math.round(z * 1.3)))}>
              <PixelIcon name="zoom-in" size={16} />
            </ToolButton>
            <ToolButton size="xs" variant="ghost" onClick={() => setPxPerSec(Math.max(40, Math.min(600, Math.round(680 / Math.max(0.5, timelineDuration - 1)))))}>
              Fit
            </ToolButton>
          </div>
        </div>

        {/* Master Volume & Peak Meter */}
        <div className="flex items-center gap-2">
          <span className="text-[var(--text-muted)]">MASTER</span>
          <input
            type="range"
            min={0}
            max={150}
            value={masterVolume}
            onChange={(e) => setMasterVolume(Number(e.target.value))}
            className="studio-slider w-20"
          />
          <span className="w-8 text-right text-[var(--text-primary)]">{masterVolume}%</span>
          <div className="w-16 h-2.5 flex items-center gap-[1px] px-0.5 bg-[#0e0e10] border border-[#2e2e33]">
            {Array.from({ length: 10 }, (_, i) => {
              const lit = i < Math.round(masterPeak * 10);
              return (
                <span
                  key={i}
                  className="flex-1 h-1.5"
                  style={{
                    backgroundColor: !lit
                      ? '#222226'
                      : i >= 8
                        ? 'var(--danger)'
                        : i >= 6
                          ? 'var(--accent)'
                          : 'var(--status-completed)',
                  }}
                />
              );
            })}
          </div>
        </div>
      </div>

      {/* Collapsible Mic Recorder Dock */}
      {showRecorder && (
        <MicRecorderDock
          hasExistingTrack={tracks.length > 0}
          onCaptureComplete={handleMicCapture}
          onClose={() => setShowRecorder(false)}
        />
      )}

      {/* Pending Audio Import Mode Prompt */}
      {pendingImport && (
        <div className="px-3 py-2 shrink-0 flex items-center justify-between gap-2 bg-[var(--bg-elevated)] border-b border-[var(--accent)]/60 text-[11px]">
          <span className="font-mono-tech text-[var(--text-primary)]">
            Import "{pendingImport.name}" ({pendingImport.buffer.duration.toFixed(2)}s):
          </span>
          <div className="flex items-center gap-1.5">
            <ToolButton size="xs" onClick={() => applyPendingImport('insert')}>
              Insert at Playhead
            </ToolButton>
            <ToolButton size="xs" variant="primary" onClick={() => applyPendingImport('new-track')}>
              Add as New Track
            </ToolButton>
            <ToolButton size="xs" onClick={() => applyPendingImport('replace')}>
              Replace Entire Sound
            </ToolButton>
            <ToolButton size="xs" variant="ghost" onClick={() => setPendingImport(null)}>
              Cancel
            </ToolButton>
          </div>
        </div>
      )}

      {/* Multi-Track Arrangement + Optional Right Inspector */}
      <div className="flex-1 min-h-0 flex relative">
        {isDragOver && (
          <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center bg-[var(--accent)]/15 border-2 border-dashed border-[var(--accent)] font-mono-tech text-xs text-[var(--accent)]">
            Drop audio file (.mp3 / .wav / .flac / .ogg) to add to timeline
          </div>
        )}

        {/* Arrangement Area */}
        <div
          className="flex-1 min-w-0 min-h-0 flex flex-col overflow-auto bg-[#0e0e10]"
          onContextMenu={(e) => e.preventDefault()}
        >
          {/* Time Ruler */}
          <div className="flex shrink-0 sticky top-0 z-20 h-7 bg-[#18181b] border-b border-[#2e2e33]" style={{ minWidth: TRACK_HEADER_W + timelineWidthPx }}>
            <div className="shrink-0 px-2 flex items-center border-r border-[#2e2e33] font-mono-tech text-[9px] text-[var(--text-muted)]" style={{ width: TRACK_HEADER_W }}>
              {tracks.length} TRACK{tracks.length === 1 ? '' : 'S'} · {effectiveChannels === 1 ? 'MONO' : 'STEREO'}
            </div>
            <div
              className="relative flex-1 cursor-pointer select-none"
              style={{ width: timelineWidthPx }}
              onContextMenu={(e) => {
                e.preventDefault();
                e.stopPropagation();
                const rect = e.currentTarget.getBoundingClientRect();
                const cursorSec = Math.max(0, (e.clientX - rect.left) / pxPerSec);
                setCtxMenu({
                  x: e.clientX,
                  y: e.clientY,
                  items: [
                    { label: `Jump Playhead Here (${cursorSec.toFixed(2)}s)`, icon: 'play', action: () => setPlayhead(cursorSec) },
                    { divider: true },
                    {
                      label: 'Set Loop Start Here',
                      icon: 'loop',
                      action: () => {
                        setLoopStart(cursorSec);
                        setLoopEnd((end) => Math.max(end, cursorSec + 0.2));
                        setLoopEnabled(true);
                      },
                    },
                    {
                      label: 'Set Loop End Here',
                      icon: 'loop',
                      action: () => {
                        setLoopEnd(cursorSec);
                        setLoopStart((st) => Math.min(st, Math.max(0, cursorSec - 0.2)));
                        setLoopEnabled(true);
                      },
                    },
                    {
                      label: 'Clear Loop Region',
                      disabled: !loopEnabled,
                      action: () => setLoopEnabled(false),
                    },
                    { divider: true },
                    {
                      label: 'Zoom to Fit All Clips',
                      icon: 'zoom-out',
                      action: () => setPxPerSec(Math.max(40, Math.min(600, Math.round(680 / Math.max(0.5, timelineDuration - 1))))),
                    },
                  ],
                });
              }}
              onPointerDown={(e) => {
                const rect = e.currentTarget.getBoundingClientRect();
                const sec = Math.max(0, (e.clientX - rect.left) / pxPerSec);
                rulerDragRef.current = 'scrub';
                setPlayhead(sec);
                e.currentTarget.setPointerCapture(e.pointerId);
              }}
              onPointerMove={(e) => {
                if (rulerDragRef.current !== 'scrub') return;
                const rect = e.currentTarget.getBoundingClientRect();
                setPlayhead(Math.max(0, (e.clientX - rect.left) / pxPerSec));
              }}
              onPointerUp={() => { rulerDragRef.current = null; }}
            >
              {ticks.map((t) => (
                <div
                  key={t}
                  className="absolute top-0 bottom-0 border-l border-[#2e2e33] pl-1 text-[9px] font-mono-tech text-[var(--text-muted)] pointer-events-none"
                  style={{ left: t * pxPerSec }}
                >
                  {t.toFixed(rulerStep < 1 ? 2 : 0)}s
                </div>
              ))}
              {/* Loop Region Brace */}
              {loopEnabled && loopEnd > loopStart && (
                <div
                  className="absolute top-0 h-2 bg-[var(--accent)]/40 border-x-2 border-[var(--accent)]"
                  style={{ left: loopStart * pxPerSec, width: Math.max(6, (loopEnd - loopStart) * pxPerSec) }}
                />
              )}
            </div>
          </div>

          {/* Track Lanes */}
          <div className="relative flex-1" style={{ minWidth: TRACK_HEADER_W + timelineWidthPx }}>
            {tracks.map((track, tIdx) => {
              const isTrackSelected = track.id === selectedTrack?.id;
              return (
                <div
                  key={track.id}
                  onClick={() => setSelectedTrackId(track.id)}
                  className={`flex border-b border-[#2e2e33] ${isTrackSelected ? 'bg-[#141417]' : 'bg-[#0e0e10]'}`}
                  style={{ height: TRACK_HEIGHT }}
                >
                  {/* Track Header */}
                  <div
                    className="shrink-0 p-2 border-r border-[#2e2e33] bg-[#18181b] flex flex-col justify-between gap-1 sticky left-0 z-10"
                    style={{ width: TRACK_HEADER_W }}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setSelectedTrackId(track.id);
                      setCtxMenu({
                        x: e.clientX,
                        y: e.clientY,
                        items: [
                          {
                            label: 'Rename Track',
                            icon: 'pencil',
                            action: () => {
                              setRenamingTrackId(track.id);
                              setRenameTrackDraft(track.name);
                            },
                          },
                          {
                            label: track.muted ? 'Unmute Track' : 'Mute Track',
                            shortcut: 'M',
                            checked: track.muted,
                            action: () =>
                              setTracks((prev) => prev.map((t) => (t.id === track.id ? { ...t, muted: !t.muted } : t))),
                          },
                          {
                            label: track.solo ? 'Unsolo Track' : 'Solo Track',
                            shortcut: 'S',
                            checked: track.solo,
                            action: () =>
                              setTracks((prev) => prev.map((t) => (t.id === track.id ? { ...t, solo: !t.solo } : t))),
                          },
                          { divider: true },
                          { label: 'Duplicate Track', icon: 'copy', action: () => duplicateTrack(track.id) },
                          {
                            label: 'Bounce / Freeze Track with FX',
                            icon: 'waveform',
                            disabled: track.clips.length === 0,
                            action: () => void bounceTrackWithFx(track.id),
                          },
                          {
                            label: 'Clear All Clips on Track',
                            icon: 'eraser',
                            disabled: track.clips.length === 0,
                            action: () => {
                              pushHistory();
                              setTracks((prev) => prev.map((t) => (t.id === track.id ? { ...t, clips: [] } : t)));
                            },
                          },
                          {
                            label: 'Delete Track',
                            icon: 'trash',
                            danger: true,
                            disabled: tracks.length <= 1,
                            action: () => deleteTrack(track.id),
                          },
                        ],
                      });
                    }}
                  >
                    <div className="flex items-center gap-1">
                      {renamingTrackId === track.id ? (
                        <input
                          type="text"
                          autoFocus
                          value={renameTrackDraft}
                          onChange={(e) => setRenameTrackDraft(e.target.value)}
                          onBlur={() => {
                            setTracks((prev) =>
                              prev.map((t) => (t.id === track.id ? { ...t, name: renameTrackDraft.trim() || t.name } : t))
                            );
                            setRenamingTrackId(null);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              setTracks((prev) =>
                                prev.map((t) => (t.id === track.id ? { ...t, name: renameTrackDraft.trim() || t.name } : t))
                              );
                              setRenamingTrackId(null);
                            } else if (e.key === 'Escape') {
                              setRenamingTrackId(null);
                            }
                          }}
                          className="flex-1 min-w-0 h-5 px-1 text-[11px] font-medium bg-[#0e0e10] border border-[var(--accent)] rounded-[2px] outline-none"
                        />
                      ) : (
                        <input
                          type="text"
                          value={track.name}
                          onChange={(e) =>
                            setTracks((prev) =>
                              prev.map((t) => (t.id === track.id ? { ...t, name: e.target.value } : t))
                            )
                          }
                          className="flex-1 min-w-0 h-5 px-1 text-[11px] font-medium bg-transparent border border-transparent hover:border-[#2e2e33] focus:border-[var(--accent)] focus:bg-[#0e0e10] rounded-[2px] outline-none"
                        />
                      )}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setTracks((prev) =>
                            prev.map((t) => (t.id === track.id ? { ...t, muted: !t.muted } : t))
                          );
                        }}
                        className={`w-5 h-5 font-mono-tech text-[10px] font-bold border rounded-[2px] cursor-pointer ${
                          track.muted
                            ? 'bg-[var(--danger-muted)] border-[var(--danger)] text-[var(--danger)]'
                            : 'bg-[#222226] border-[#2e2e33] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                        }`}
                        title="Mute Track"
                      >
                        M
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setTracks((prev) =>
                            prev.map((t) => (t.id === track.id ? { ...t, solo: !t.solo } : t))
                          );
                        }}
                        className={`w-5 h-5 font-mono-tech text-[10px] font-bold border rounded-[2px] cursor-pointer ${
                          track.solo
                            ? 'bg-[var(--accent-muted)] border-[var(--accent)] text-[var(--accent)]'
                            : 'bg-[#222226] border-[#2e2e33] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                        }`}
                        title="Solo Track"
                      >
                        S
                      </button>
                      {tracks.length > 1 && (
                        <button
                          type="button"
                          onClick={(e) => { e.stopPropagation(); deleteTrack(track.id); }}
                          title="Delete Track"
                          className="w-4 h-5 text-[var(--text-muted)] hover:text-[var(--danger)] cursor-pointer"
                        >
                          <PixelIcon name="close" size={16} className="scale-75" />
                        </button>
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      <div className="flex-1 flex items-center gap-1 font-mono-tech text-[9px] text-[var(--text-muted)]">
                        <span>VOL</span>
                        <input
                          type="range"
                          min={0}
                          max={150}
                          value={track.volume}
                          onChange={(e) =>
                            setTracks((prev) =>
                              prev.map((t) => (t.id === track.id ? { ...t, volume: Number(e.target.value) } : t))
                            )
                          }
                          className="studio-slider flex-1"
                        />
                        <span className="w-7 text-right text-[var(--text-secondary)]">{track.volume}</span>
                      </div>
                      <RotaryDial
                        label="Pan"
                        value={track.pan}
                        min={-100}
                        max={100}
                        defaultValue={0}
                        size={26}
                        formatValue={(v) => (v === 0 ? 'C' : v < 0 ? `L${Math.abs(v)}` : `R${v}`)}
                        onChange={(v) =>
                          setTracks((prev) =>
                            prev.map((t) => (t.id === track.id ? { ...t, pan: v } : t))
                          )
                        }
                      />
                    </div>
                  </div>

                  {/* Track Clip Lane */}
                  <div
                    className={`relative flex-1 ${editTool === 'range' ? 'cursor-text' : ''}`}
                    style={{
                      width: timelineWidthPx,
                      backgroundImage:
                        snapGrid > 0
                          ? `linear-gradient(to right, rgba(255,255,255,0.03) 1px, transparent 1px)`
                          : undefined,
                      backgroundSize: snapGrid > 0 ? `${snapGrid * pxPerSec * 2}px 100%` : undefined,
                    }}
                    onPointerDown={(e) => {
                      if (editTool !== 'range' || e.button !== 0) return;
                      const rect = e.currentTarget.getBoundingClientRect();
                      const sec = Math.max(0, (e.clientX - rect.left) / pxPerSec);
                      rangeDragRef.current = { trackId: track.id, anchorSec: sec };
                      setRangeSel({ trackId: track.id, startSec: sec, endSec: sec });
                      e.currentTarget.setPointerCapture(e.pointerId);
                    }}
                    onPointerMove={(e) => {
                      const d = rangeDragRef.current;
                      if (!d || d.trackId !== track.id) return;
                      const rect = e.currentTarget.getBoundingClientRect();
                      const sec = Math.max(0, (e.clientX - rect.left) / pxPerSec);
                      setRangeSel({
                        trackId: track.id,
                        startSec: Math.min(d.anchorSec, sec),
                        endSec: Math.max(d.anchorSec, sec),
                      });
                    }}
                    onPointerUp={() => {
                      rangeDragRef.current = null;
                    }}
                    onClick={(e) => {
                      if (editTool === 'range') return;
                      const rect = e.currentTarget.getBoundingClientRect();
                      setPlayhead(Math.max(0, (e.clientX - rect.left) / pxPerSec));
                    }}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      const rect = e.currentTarget.getBoundingClientRect();
                      const cursorSec = Math.max(0, (e.clientX - rect.left) / pxPerSec);
                      setSelectedTrackId(track.id);
                      if (rangeSel && rangeSel.trackId === track.id && rangeSel.endSec > rangeSel.startSec + 0.01) {
                        setCtxMenu({
                          x: e.clientX,
                          y: e.clientY,
                          items: [
                            { label: 'Silence Selection', icon: 'silence', action: silenceRangeSelection },
                            { label: 'Delete Selection', icon: 'trash', action: () => deleteRangeSelection(false) },
                            { label: 'Ripple Delete Selection', icon: 'trash', action: () => deleteRangeSelection(true) },
                            { divider: true },
                            {
                              label: 'Loop Selection',
                              icon: 'loop',
                              action: () => {
                                setLoopStart(rangeSel.startSec);
                                setLoopEnd(rangeSel.endSec);
                                setLoopEnabled(true);
                              },
                            },
                            { label: 'Capture as Noise Print', icon: 'waveform', action: captureRangeAsNoisePrint },
                            { divider: true },
                            { label: 'Clear Range Selection', action: () => setRangeSel(null) },
                          ],
                        });
                        return;
                      }
                      setCtxMenu({
                        x: e.clientX,
                        y: e.clientY,
                        items: [
                          {
                            label: 'Paste Clip at Cursor',
                            icon: 'clipboard',
                            shortcut: 'Ctrl+V',
                            disabled: !clipClipboard,
                            disabledReason: !clipClipboard ? 'Empty' : undefined,
                            action: () => pasteClipAt(track.id, cursorSec),
                          },
                          { label: 'Import Audio File Here...', icon: 'upload', action: () => importInputRef.current?.click() },
                          { label: 'Record Mic Here', icon: 'mic', action: () => { setPlayhead(cursorSec); setShowRecorder(true); } },
                          { label: 'Clone Minecraft SFX Here...', icon: 'copy', action: () => setShowCloneModal(true) },
                          { label: 'Insert Silence Here...', icon: 'silence', action: () => setInsertSilenceBar({ trackId: track.id, atSec: cursorSec, ms: 250 }) },
                          { divider: true },
                          { label: 'Add New Track', icon: 'plus', action: addEmptyTrack },
                        ],
                      });
                    }}
                  >
                    {/* Range Selection Highlight Overlay */}
                    {rangeSel && rangeSel.trackId === track.id && rangeSel.endSec > rangeSel.startSec && (
                      <div
                        className="pointer-events-none absolute top-0 bottom-0 z-20 bg-[var(--accent)]/20 border-x border-[var(--accent)]"
                        style={{
                          left: rangeSel.startSec * pxPerSec,
                          width: Math.max(2, (rangeSel.endSec - rangeSel.startSec) * pxPerSec),
                        }}
                      />
                    )}
                    {track.clips.map((clip) => {
                      const outDur = getClipOutputDuration(clip);
                      const isSel = clip.id === selectedClipId;
                      return (
                        <div
                          key={clip.id}
                          onPointerDown={(e) => {
                            if (editTool === 'range' || e.shiftKey || e.button === 2) return;
                            beginClipDrag(e, 'move', tIdx, clip);
                          }}
                          onPointerMove={onClipPointerMove}
                          onPointerUp={endClipDrag}
                          onPointerCancel={endClipDrag}
                          onContextMenu={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            const laneRect = e.currentTarget.parentElement?.getBoundingClientRect();
                            const cursorSec = laneRect ? Math.max(0, (e.clientX - laneRect.left) / pxPerSec) : playhead;
                            setSelectedTrackId(track.id);
                            setSelectedClipId(clip.id);
                            setCtxMenu({
                              x: e.clientX,
                              y: e.clientY,
                              items: [
                                {
                                  label: `Split at Cursor (${cursorSec.toFixed(2)}s)`,
                                  icon: 'scissors',
                                  action: () => splitClipAtTime(track.id, clip.id, cursorSec),
                                },
                                {
                                  label: 'Split at Playhead',
                                  icon: 'scissors',
                                  shortcut: 'S',
                                  action: () => splitClipAtTime(track.id, clip.id, playhead),
                                },
                                { divider: true },
                                { label: 'Cut', shortcut: 'Ctrl+X', action: () => { pushHistory(); setClipClipboard({ ...clip }); setTracks((prev) => prev.map((t) => (t.id === track.id ? { ...t, clips: t.clips.filter((c) => c.id !== clip.id) } : t))); setSelectedClipId(null); } },
                                { label: 'Copy', icon: 'copy', shortcut: 'Ctrl+C', action: () => { setClipClipboard({ ...clip }); pushToast(`Copied "${clip.name}".`, 'info'); } },
                                { label: 'Duplicate', shortcut: 'Ctrl+D', action: () => { pushHistory(); const copy = { ...clip, id: makeClipId(), startSec: clip.startSec + outDur + 0.05 }; setTracks((prev) => prev.map((t) => (t.id === track.id ? { ...t, clips: [...t.clips, copy] } : t))); setSelectedClipId(copy.id); } },
                                { label: 'Delete', icon: 'trash', shortcut: 'Del', action: () => { pushHistory(); setTracks((prev) => prev.map((t) => (t.id === track.id ? { ...t, clips: t.clips.filter((c) => c.id !== clip.id) } : t))); setSelectedClipId(null); } },
                                { label: 'Ripple Delete', shortcut: 'Shift+Del', danger: true, action: () => rippleDeleteClip(track.id, clip.id) },
                                { divider: true },
                                { label: 'Auto-Trim Silence', icon: 'silence', action: () => autoTrimSilenceClip(track.id, clip.id) },
                                { label: 'Normalize Clip (-1 dB)', action: () => normalizeClipById(track.id, clip.id) },
                                { label: clip.reversed ? 'Un-Reverse Clip' : 'Reverse Clip', checked: clip.reversed, action: () => patchClip(clip.id, { reversed: !clip.reversed }) },
                                { label: clip.muted ? 'Unmute Clip' : 'Mute Clip', checked: Boolean(clip.muted), action: () => patchClip(clip.id, { muted: !clip.muted }) },
                                {
                                  label: 'Fades',
                                  submenu: [
                                    { label: 'Fade In (50ms)', action: () => patchClip(clip.id, { fadeInSec: 0.05 }) },
                                    { label: 'Fade In (200ms)', action: () => patchClip(clip.id, { fadeInSec: 0.2 }) },
                                    { label: 'Fade Out (50ms)', action: () => patchClip(clip.id, { fadeOutSec: 0.05 }) },
                                    { label: 'Fade Out (200ms)', action: () => patchClip(clip.id, { fadeOutSec: 0.2 }) },
                                    { divider: true },
                                    { label: 'Clear Fades', action: () => patchClip(clip.id, { fadeInSec: 0, fadeOutSec: 0 }) },
                                  ],
                                },
                                { divider: true },
                                {
                                  label: 'Join with Next Clip',
                                  icon: 'glue',
                                  shortcut: 'J',
                                  disabled: track.clips.length < 2,
                                  action: () => void joinClipsOnTrack(track.id, clip.id),
                                },
                                {
                                  label: 'Send to New Track',
                                  action: () => {
                                    pushHistory();
                                    const newT: AudioTrack = { id: makeTrackId(), name: `${clip.name} Track`, muted: false, solo: false, volume: 100, pan: 0, clips: [clip] };
                                    setTracks((prev) => [
                                      ...prev.map((t) => (t.id === track.id ? { ...t, clips: t.clips.filter((c) => c.id !== clip.id) } : t)),
                                      newT,
                                    ]);
                                    setSelectedTrackId(newT.id);
                                  },
                                },
                                {
                                  label: 'Reset Clip Pitch & Speed',
                                  action: () => patchClip(clip.id, { speed: 1, pitchSemitones: 0, pitchCents: 0 }),
                                },
                              ],
                            });
                          }}
                          className={`absolute top-1.5 bottom-1.5 rounded-[2px] border overflow-hidden select-none cursor-grab active:cursor-grabbing ${
                            clip.muted ? 'opacity-45' : ''
                          } ${
                            isSel
                              ? 'bg-[#222226] border-[var(--accent)]'
                              : 'bg-[#1a1a1e] border-[#3f3f46] hover:border-[#71717a]'
                          }`}
                          style={{
                            left: clip.startSec * pxPerSec,
                            width: Math.max(24, outDur * pxPerSec),
                          }}
                        >
                          {/* Clip Header Label */}
                          <div className="h-4 px-1.5 flex items-center justify-between bg-black/40 text-[9px] font-mono-tech text-[var(--text-primary)] truncate pointer-events-none">
                            <span className="truncate">{clip.name}</span>
                            <span className="flex items-center gap-1 ml-1 shrink-0">
                              {clip.muted && <span className="text-[var(--danger)]">MUTE</span>}
                              {clip.reversed && <span className="text-[var(--accent)]">REV</span>}
                            </span>
                          </div>

                          {/* Waveform */}
                          <div className="absolute inset-x-0 top-4 bottom-0">
                            <ClipWaveformCanvas
                              buffer={clip.buffer}
                              trimStartSec={clip.trimStartSec}
                              trimDurationSec={clip.trimDurationSec}
                              fadeInSec={clip.fadeInSec}
                              fadeOutSec={clip.fadeOutSec}
                              outDuration={outDur}
                              reversed={clip.reversed}
                              selected={isSel}
                              noiseSelection={isSel ? noiseSelection : null}
                            />
                          </div>

                          {/* Left/Right Trim Handles */}
                          <div
                            onPointerDown={(e) => beginClipDrag(e, 'trim-l', tIdx, clip)}
                            onPointerMove={onClipPointerMove}
                            onPointerUp={endClipDrag}
                            title="Drag to trim start"
                            className="absolute left-0 top-0 bottom-0 w-1.5 bg-[var(--accent)]/40 hover:bg-[var(--accent)] cursor-ew-resize"
                          />
                          <div
                            onPointerDown={(e) => beginClipDrag(e, 'trim-r', tIdx, clip)}
                            onPointerMove={onClipPointerMove}
                            onPointerUp={endClipDrag}
                            title="Drag to trim end"
                            className="absolute right-0 top-0 bottom-0 w-1.5 bg-[var(--accent)]/40 hover:bg-[var(--accent)] cursor-ew-resize"
                          />

                          {/* Upper-Corner Fade In / Out Handles */}
                          <div
                            onPointerDown={(e) => beginClipDrag(e, 'fade-in', tIdx, clip)}
                            onPointerMove={onClipPointerMove}
                            onPointerUp={endClipDrag}
                            title="Drag to adjust Fade In"
                            className="absolute left-1.5 top-0 w-2.5 h-2.5 bg-[#3ea66b] border border-black cursor-ew-resize"
                          />
                          <div
                            onPointerDown={(e) => beginClipDrag(e, 'fade-out', tIdx, clip)}
                            onPointerMove={onClipPointerMove}
                            onPointerUp={endClipDrag}
                            title="Drag to adjust Fade Out"
                            className="absolute right-1.5 top-0 w-2.5 h-2.5 bg-[#3ea66b] border border-black cursor-ew-resize"
                          />
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}

            {/* Continuous Playhead Line */}
            <div
              className="pointer-events-none absolute top-0 bottom-0 w-[1.5px] bg-[#f4f4f5] z-20"
              style={{ left: TRACK_HEADER_W + playhead * pxPerSec }}
            />
          </div>
        </div>

        {/* Dockable Noise Cleanup & FX Rack Panels */}
        {showCleanup && (
          <DockablePanel id="noise-cleanup" title="Noise Cleanup">
            <NoiseCleanupPanel
              settings={cleanupSettings}
              noiseProfile={noiseProfile}
              hasNoiseSelection={Boolean(noiseSelection)}
              bypassCleanup={bypassCleanup}
              rendering={cleaningBusy}
              onChange={(patch) => {
                setCleanupSettings((prev) => ({ ...prev, ...patch }));
                setBypassCleanup(false);
              }}
              onCaptureNoisePrint={handleCaptureNoisePrint}
              onToggleBypass={setBypassCleanup}
              onApply={() => void handleApplyCleanup()}
              onReset={() => setCleanupSettings(DEFAULT_CLEANUP_SETTINGS)}
            />
          </DockablePanel>
        )}
        {showFxRack && (
          <DockablePanel id="fx-rack" title="FX Rack">
            <FxRackPanel
              modules={fxRack}
              onChange={(next) => {
                setFxRack(next);
                setIsDirty(true);
              }}
              onReset={() => {
                setFxRack(createDefaultFxRack());
                setIsDirty(true);
              }}
              onApplyPreset={(presetId: AudioFxPresetId, suggestedPitch?: number) => {
                const preset = AUDIO_FX_PRESETS.find((p) => p.id === presetId);
                if (!preset) return;
                pushHistory();
                setFxRack(preset.apply());
                if (suggestedPitch !== undefined && selectedClip) {
                  patchClip(selectedClip.clip.id, { pitchSemitones: suggestedPitch });
                }
                pushToast(`Applied FX preset: ${preset.label}.`, 'info');
              }}
            />
          </DockablePanel>
        )}
      </div>

      {/* Bottom Selected Clip Pitch / Speed / Gain Console */}
      <div className="h-[88px] shrink-0 px-4 bg-[var(--bg-panel)] border-t border-[var(--border)] flex items-center justify-between gap-4 overflow-x-auto">
        {selectedClip ? (
          <>
            <div className="flex items-center gap-5 shrink-0">
              <RotaryDial
                label="Speed"
                value={selectedClip.clip.speed}
                min={0.25}
                max={3.0}
                step={0.05}
                defaultValue={1.0}
                unit="x"
                size={40}
                onChange={(v) => {
                  const patch: Partial<AudioClip> = { speed: v };
                  if (selectedClip.clip.linkPitchSpeed) {
                    patch.pitchSemitones = Math.max(-12, Math.min(12, Math.round(12 * Math.log2(v))));
                  }
                  patchClip(selectedClip.clip.id, patch);
                }}
              />
              <RotaryDial
                label="Pitch"
                value={selectedClip.clip.pitchSemitones}
                min={-12}
                max={12}
                step={1}
                defaultValue={0}
                unit="st"
                size={40}
                onChange={(v) => patchClip(selectedClip.clip.id, { pitchSemitones: v })}
              />
              <RotaryDial
                label="Fine"
                value={selectedClip.clip.pitchCents}
                min={-50}
                max={50}
                step={1}
                defaultValue={0}
                unit="ct"
                size={40}
                onChange={(v) => patchClip(selectedClip.clip.id, { pitchCents: v })}
              />
              <RotaryDial
                label="Gain"
                value={selectedClip.clip.gainPercent}
                min={0}
                max={200}
                step={1}
                defaultValue={100}
                unit="%"
                size={40}
                onChange={(v) => patchClip(selectedClip.clip.id, { gainPercent: v })}
              />
            </div>

            <div className="flex items-center gap-4 shrink-0">
              <ToggleSwitch
                checked={selectedClip.clip.linkPitchSpeed}
                onChange={(v) => patchClip(selectedClip.clip.id, { linkPitchSpeed: v })}
                label="Link Pitch/Speed"
              />
              <ToggleSwitch
                checked={selectedClip.clip.reversed}
                onChange={(v) => patchClip(selectedClip.clip.id, { reversed: v })}
                label="Reverse Clip"
              />
              <ToggleSwitch
                checked={normalizePeak}
                onChange={setNormalizePeak}
                label="Normalize (-1 dB)"
              />
            </div>

            <div className="w-[180px] shrink-0 flex flex-col gap-1">
              <PrecisionSlider
                label="Fade In"
                value={Number(selectedClip.clip.fadeInSec.toFixed(2))}
                min={0}
                max={Number((getClipOutputDuration(selectedClip.clip) * 0.5).toFixed(2))}
                step={0.01}
                unit="s"
                labelWidth="w-12"
                onChange={(v) => patchClip(selectedClip.clip.id, { fadeInSec: v })}
              />
              <PrecisionSlider
                label="Fade Out"
                value={Number(selectedClip.clip.fadeOutSec.toFixed(2))}
                min={0}
                max={Number((getClipOutputDuration(selectedClip.clip) * 0.5).toFixed(2))}
                step={0.01}
                unit="s"
                labelWidth="w-12"
                onChange={(v) => patchClip(selectedClip.clip.id, { fadeOutSec: v })}
              />
            </div>
          </>
        ) : (
          <div className="text-[11px] font-mono-tech text-[var(--text-muted)]">
            Select a clip on the timeline to adjust Speed, Pitch, Gain, Fade, and Reverse.
          </div>
        )}
      </div>

      {showCloneModal && (
        <CloneAssetModal
          targetPath={path}
          onApply={handleCloneApply}
          onClose={() => setShowCloneModal(false)}
        />
      )}

      {ctxMenu && (
        <ContextMenu x={ctxMenu.x} y={ctxMenu.y} items={ctxMenu.items} onClose={() => setCtxMenu(null)} />
      )}
    </div>
  );
};
