import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useProject } from '../../../state/ProjectContext';
import type { AssetStatus } from '../../../core/types';
import { renderAndEncodeOgg, type AudioSegment } from './oggEncoder';
import {
  DEFAULT_CLEANUP_SETTINGS,
  captureNoiseProfile,
  findQuietestWindow,
  renderCleanedAudioBuffer,
  spliceAudioBuffers,
  type NoiseCleanupSettings,
  type NoiseProfile,
} from './audioCleanupDsp';
import { MicRecorderDock, type RecordInsertMode } from './MicRecorderDock';
import { NoiseCleanupPanel } from './NoiseCleanupPanel';
import { RotaryDial } from '../../ui/RotaryDial';
import { PrecisionSlider } from '../../ui/PrecisionSlider';
import { ToolButton } from '../../ui/ToolButton';
import { PixelIcon } from '../../ui/PixelIcon';
import { EmptyState } from '../../ui/EmptyState';

interface AudioHistorySnapshot {
  buffer: AudioBuffer;
  segments: AudioSegment[];
}

export const AudioEditor: React.FC<{ path: string }> = ({ path }) => {
  const {
    assets,
    readAssetData,
    saveAssetEdit,
    resetAssetToVanilla,
    setAssetStatuses,
    preferences,
    updatePreferences,
    registerUndoRedo,
    pushToast,
  } = useProject();

  const [audioBuffer, setAudioBuffer] = useState<AudioBuffer | null>(null);
  const [loading, setLoading] = useState(true);
  const [missing, setMissing] = useState(false);

  const [segments, setSegments] = useState<AudioSegment[]>([]);
  const [selectedSegId, setSelectedSegId] = useState<string | null>(null);
  const [playhead, setPlayhead] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [loop, setLoop] = useState(false);
  const [zoom, setZoom] = useState(1);

  const [fadeInSec, setFadeInSec] = useState(0);
  const [fadeOutSec, setFadeOutSec] = useState(0);
  const [speed, setSpeed] = useState(1.0);
  const [pitch, setPitch] = useState(0);
  const [gain, setGain] = useState(100);
  const [rendering, setRendering] = useState(false);

  // Mic Recorder & Noise Cleanup states
  const [showRecorder, setShowRecorder] = useState(false);
  const [showCleanup, setShowCleanup] = useState(false);
  const [cleanupSettings, setCleanupSettings] = useState<NoiseCleanupSettings>(
    DEFAULT_CLEANUP_SETTINGS
  );
  const [noiseProfile, setNoiseProfile] = useState<NoiseProfile | null>(null);
  const [noiseSelection, setNoiseSelection] = useState<{ startSec: number; endSec: number } | null>(null);
  const [bypassCleanup, setBypassCleanup] = useState(false);
  const [cleanedPreview, setCleanedPreview] = useState<AudioBuffer | null>(null);
  const [cleaningBusy, setCleaningBusy] = useState(false);

  // Audio Undo / Redo stacks
  const [undoStack, setUndoStack] = useState<AudioHistorySnapshot[]>([]);
  const [redoStack, setRedoStack] = useState<AudioHistorySnapshot[]>([]);

  const audioCtxRef = useRef<AudioContext | null>(null);
  const sourceNodeRef = useRef<AudioBufferSourceNode | null>(null);
  const startWallRef = useRef(0);
  const startOffsetRef = useRef(0);
  const rafRef = useRef(0);
  const waveformCanvasRef = useRef<HTMLCanvasElement>(null);
  const replaceInputRef = useRef<HTMLInputElement>(null);
  const selDragStartRef = useRef<number | null>(null);

  const assetEntry = assets.find((a) => a.path === path);

  const stopPlayback = useCallback(() => {
    cancelAnimationFrame(rafRef.current);
    if (sourceNodeRef.current) {
      try {
        sourceNodeRef.current.stop();
      } catch {
        // already stopped
      }
      sourceNodeRef.current.disconnect();
      sourceNodeRef.current = null;
    }
    setPlaying(false);
  }, []);

  const pushHistory = useCallback(() => {
    if (!audioBuffer) return;
    setUndoStack((prev) => [
      ...prev.slice(-19),
      { buffer: audioBuffer, segments: segments.map((s) => ({ ...s })) },
    ]);
    setRedoStack([]);
  }, [audioBuffer, segments]);

  const applyNewBuffer = useCallback(
    (decoded: AudioBuffer, recordUndo = false) => {
      if (recordUndo && audioBuffer) {
        pushHistory();
      }
      setAudioBuffer(decoded);
      const seg: AudioSegment = { id: `seg_${Date.now()}`, startSec: 0, endSec: decoded.duration };
      setSegments([seg]);
      setSelectedSegId(seg.id);
      setPlayhead(0);
      setFadeInSec(0);
      setFadeOutSec(0);
      setNoiseSelection(null);
      setCleanedPreview(null);
      setMissing(false);
    },
    [audioBuffer, pushHistory]
  );

  const decodeAudioBytes = useCallback(
    async (buf: ArrayBuffer) => {
      const ctx = audioCtxRef.current ?? new AudioContext();
      audioCtxRef.current = ctx;
      const decoded = await ctx.decodeAudioData(buf.slice(0));
      applyNewBuffer(decoded, false);
      setUndoStack([]);
      setRedoStack([]);
      setNoiseProfile(null);
      setSpeed(1);
      setPitch(0);
      setGain(100);
    },
    [applyNewBuffer]
  );

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setMissing(false);
    stopPlayback();

    void readAssetData(path).then(async (bin) => {
      if (cancelled) return;
      if (!bin) {
        setMissing(true);
        setAudioBuffer(null);
        setLoading(false);
        return;
      }
      try {
        await decodeAudioBytes(bin.data);
      } catch {
        setMissing(true);
      } finally {
        if (!cancelled) setLoading(false);
      }
    });

    return () => {
      cancelled = true;
      stopPlayback();
    };
  }, [path, readAssetData, decodeAudioBytes, stopPlayback]);

  // Debounced live cleanup preview buffer for A/B auditioning
  useEffect(() => {
    if (!showCleanup || !audioBuffer || bypassCleanup) {
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void renderCleanedAudioBuffer(audioBuffer, cleanupSettings, noiseProfile)
        .then((buf) => {
          if (!cancelled) setCleanedPreview(buf);
        })
        .catch(() => {
          if (!cancelled) setCleanedPreview(null);
        });
    }, 200);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [showCleanup, audioBuffer, cleanupSettings, noiseProfile, bypassCleanup]);

  const undo = useCallback(() => {
    setUndoStack((prev) => {
      if (prev.length === 0 || !audioBuffer) return prev;
      const last = prev[prev.length - 1];
      setRedoStack((r) => [
        ...r,
        { buffer: audioBuffer, segments: segments.map((s) => ({ ...s })) },
      ]);
      setAudioBuffer(last.buffer);
      setSegments(last.segments);
      setSelectedSegId(last.segments[0]?.id ?? null);
      setCleanedPreview(null);
      return prev.slice(0, -1);
    });
  }, [audioBuffer, segments]);

  const redo = useCallback(() => {
    setRedoStack((prev) => {
      if (prev.length === 0 || !audioBuffer) return prev;
      const last = prev[prev.length - 1];
      setUndoStack((u) => [
        ...u,
        { buffer: audioBuffer, segments: segments.map((s) => ({ ...s })) },
      ]);
      setAudioBuffer(last.buffer);
      setSegments(last.segments);
      setSelectedSegId(last.segments[0]?.id ?? null);
      setCleanedPreview(null);
      return prev.slice(0, -1);
    });
  }, [audioBuffer, segments]);

  useEffect(() => {
    registerUndoRedo({ undo, redo });
    return () => registerUndoRedo({});
  }, [undo, redo, registerUndoRedo]);

  const playbackBuffer =
    showCleanup && !bypassCleanup && cleanedPreview ? cleanedPreview : audioBuffer;

  const togglePlay = useCallback(() => {
    if (!playbackBuffer) return;
    if (playing) {
      stopPlayback();
      return;
    }
    const ctx = audioCtxRef.current ?? new AudioContext();
    audioCtxRef.current = ctx;
    if (ctx.state === 'suspended') void ctx.resume();

    const src = ctx.createBufferSource();
    src.buffer = playbackBuffer;
    src.playbackRate.value = speed;
    src.detune.value = pitch * 100;
    src.loop = loop;

    const gainNode = ctx.createGain();
    gainNode.gain.value = gain / 100;
    src.connect(gainNode);
    gainNode.connect(ctx.destination);

    const offset = playhead >= playbackBuffer.duration - 0.02 ? 0 : playhead;
    startOffsetRef.current = offset;
    startWallRef.current = ctx.currentTime;
    sourceNodeRef.current = src;

    src.onended = () => {
      if (!loop) stopPlayback();
    };

    src.start(0, offset);
    setPlaying(true);

    const tick = () => {
      if (!sourceNodeRef.current || !audioCtxRef.current) return;
      const elapsed = (audioCtxRef.current.currentTime - startWallRef.current) * speed;
      let nextPos = startOffsetRef.current + elapsed;
      if (loop && playbackBuffer.duration > 0) nextPos %= playbackBuffer.duration;
      else if (nextPos >= playbackBuffer.duration) nextPos = playbackBuffer.duration;
      setPlayhead(nextPos);
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
  }, [playbackBuffer, playing, speed, pitch, loop, gain, playhead, stopPlayback]);

  const splitAtPlayhead = useCallback(() => {
    if (!audioBuffer) return;
    setSegments((prev) => {
      const idx = prev.findIndex((s) => playhead > s.startSec + 0.02 && playhead < s.endSec - 0.02);
      if (idx === -1) return prev;
      pushHistory();
      const target = prev[idx];
      const left: AudioSegment = { id: `${target.id}_L_${Date.now()}`, startSec: target.startSec, endSec: playhead };
      const right: AudioSegment = { id: `${target.id}_R_${Date.now()}`, startSec: playhead, endSec: target.endSec };
      const next = [...prev];
      next.splice(idx, 1, left, right);
      return next;
    });
  }, [audioBuffer, playhead, pushHistory]);

  const deleteSelectedSegment = () => {
    if (!selectedSegId || segments.length <= 1) return;
    pushHistory();
    setSegments((prev) => prev.filter((s) => s.id !== selectedSegId));
    setSelectedSegId(null);
  };

  // Shortcuts: Space play/pause, S split, Ctrl+Z / Ctrl+Y undo/redo
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (document.activeElement?.tagName === 'INPUT' || document.activeElement?.tagName === 'TEXTAREA') return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        e.preventDefault();
        undo();
      } else if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === 'y' || (e.key.toLowerCase() === 'z' && e.shiftKey))) {
        e.preventDefault();
        redo();
      } else if (e.code === 'Space') {
        e.preventDefault();
        togglePlay();
      } else if (e.key.toLowerCase() === 's' && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        splitAtPlayhead();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [togglePlay, splitAtPlayhead, undo, redo]);

  // Draw High-DPI waveform canvas
  useEffect(() => {
    const canvas = waveformCanvasRef.current;
    const displayBuffer = playbackBuffer ?? audioBuffer;
    if (!canvas || !displayBuffer) return;
    const dpr = window.devicePixelRatio || 1;
    const w = canvas.clientWidth || 640;
    const h = canvas.clientHeight || 160;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    const ctx = canvas.getContext('2d')!;
    ctx.scale(dpr, dpr);

    ctx.fillStyle = '#0e0e10';
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = '#2e2e33';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, h / 2);
    ctx.lineTo(w, h / 2);
    ctx.stroke();

    const data = displayBuffer.getChannelData(0);
    const duration = displayBuffer.duration || 1;

    // Active segments
    for (const seg of segments) {
      const sx = (seg.startSec / duration) * w;
      const ex = (seg.endSec / duration) * w;
      const isSel = seg.id === selectedSegId;
      ctx.fillStyle = isSel ? 'rgba(217, 155, 56, 0.14)' : 'rgba(255, 255, 255, 0.04)';
      ctx.fillRect(sx, 0, Math.max(1, ex - sx), h);
      ctx.strokeStyle = isSel ? '#d99b38' : '#3f3f46';
      ctx.strokeRect(sx + 0.5, 0.5, Math.max(1, ex - sx - 1), h - 1);
    }

    // Shift+drag noise selection highlight
    if (noiseSelection && noiseSelection.endSec > noiseSelection.startSec) {
      const nx = (noiseSelection.startSec / duration) * w;
      const nw = ((noiseSelection.endSec - noiseSelection.startSec) / duration) * w;
      ctx.fillStyle = 'rgba(83, 155, 245, 0.2)';
      ctx.fillRect(nx, 0, Math.max(2, nw), h);
      ctx.strokeStyle = '#539bf5';
      ctx.strokeRect(nx + 0.5, 0.5, Math.max(1, nw - 1), h - 1);
    }

    // Waveform bars
    const samplesPerPx = Math.max(1, Math.floor(data.length / w));
    for (let x = 0; x < w; x++) {
      const start = Math.floor((x / w) * data.length);
      let min = 1, max = -1;
      for (let i = 0; i < samplesPerPx; i++) {
        const s = data[start + i] ?? 0;
        if (s < min) min = s;
        if (s > max) max = s;
      }
      const sec = (x / w) * duration;
      const inSeg = segments.some((s) => sec >= s.startSec && sec <= s.endSec);
      ctx.fillStyle = inSeg
        ? showCleanup && !bypassCleanup && cleanedPreview
          ? '#3ea66b'
          : '#d99b38'
        : '#3f3f46';
      const yTop = ((1 - max) / 2) * h;
      const yBot = ((1 - min) / 2) * h;
      ctx.fillRect(x, yTop, 1, Math.max(1, yBot - yTop));
    }

    // Fade in / out curve overlays
    if (fadeInSec > 0) {
      const fx = Math.min(w, (fadeInSec / duration) * w);
      ctx.fillStyle = 'rgba(0,0,0,0.5)';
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
    if (fadeOutSec > 0) {
      const fx = Math.max(0, w - (fadeOutSec / duration) * w);
      ctx.fillStyle = 'rgba(0,0,0,0.5)';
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

    // Playhead
    const px = (playhead / duration) * w;
    ctx.strokeStyle = '#f4f4f5';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(px, 0);
    ctx.lineTo(px, h);
    ctx.stroke();
  }, [
    audioBuffer,
    playbackBuffer,
    cleanedPreview,
    showCleanup,
    bypassCleanup,
    segments,
    selectedSegId,
    noiseSelection,
    playhead,
    fadeInSec,
    fadeOutSec,
    zoom,
  ]);

  const timeFromPointer = (e: React.PointerEvent<HTMLCanvasElement>): number => {
    if (!audioBuffer) return 0;
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    return ratio * audioBuffer.duration;
  };

  const handleWaveformDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!audioBuffer) return;
    const sec = timeFromPointer(e);
    if (e.shiftKey) {
      selDragStartRef.current = sec;
      setNoiseSelection({ startSec: sec, endSec: sec });
      e.currentTarget.setPointerCapture(e.pointerId);
      return;
    }
    setPlayhead(sec);
    const hit = segments.find((s) => sec >= s.startSec && sec <= s.endSec);
    if (hit) setSelectedSegId(hit.id);
  };

  const handleWaveformMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (selDragStartRef.current === null) return;
    const sec = timeFromPointer(e);
    const a = selDragStartRef.current;
    setNoiseSelection({ startSec: Math.min(a, sec), endSec: Math.max(a, sec) });
  };

  const handleWaveformUp = () => {
    if (selDragStartRef.current !== null) {
      selDragStartRef.current = null;
      setNoiseSelection((prev) =>
        prev && prev.endSec - prev.startSec >= 0.04 ? prev : null
      );
    }
  };

  const handleReplaceTrack = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const buf = await file.arrayBuffer();
      const ctx = audioCtxRef.current ?? new AudioContext();
      audioCtxRef.current = ctx;
      const decoded = await ctx.decodeAudioData(buf.slice(0));
      applyNewBuffer(decoded, Boolean(audioBuffer));
      pushToast(`Loaded ${file.name}. Click Render & Save .ogg to encode.`, 'info');
    } catch {
      pushToast('Browser could not decode this audio file.', 'error');
    }
  };

  const handleMicCapture = (captured: AudioBuffer, mode: RecordInsertMode) => {
    if (mode === 'insert' && audioBuffer) {
      const merged = spliceAudioBuffers(audioBuffer, captured, playhead);
      applyNewBuffer(merged, true);
      pushToast(`Inserted ${captured.duration.toFixed(1)}s mic clip at ${playhead.toFixed(2)}s.`, 'success');
    } else {
      applyNewBuffer(captured, Boolean(audioBuffer));
      pushToast(`Recorded ${captured.duration.toFixed(1)}s from microphone.`, 'success');
    }
    setShowCleanup(true);
  };

  const handleCaptureNoisePrint = () => {
    if (!audioBuffer) return;
    const win =
      noiseSelection && noiseSelection.endSec - noiseSelection.startSec >= 0.04
        ? noiseSelection
        : findQuietestWindow(audioBuffer, 250);
    const profile = captureNoiseProfile(audioBuffer, win.startSec, win.endSec);
    setNoiseProfile(profile);
    setCleanupSettings((prev) => ({ ...prev, spectralEnabled: true }));
    setBypassCleanup(false);
    pushToast(
      `Captured noise profile (${profile.startSec.toFixed(2)}s–${profile.endSec.toFixed(2)}s, ${profile.rmsDb.toFixed(1)} dB).`,
      'info'
    );
  };

  const handleApplyCleanup = async () => {
    if (!audioBuffer) return;
    setCleaningBusy(true);
    stopPlayback();
    try {
      const cleaned = await renderCleanedAudioBuffer(audioBuffer, cleanupSettings, noiseProfile);
      pushHistory();
      setAudioBuffer(cleaned);
      setCleanedPreview(null);
      setBypassCleanup(true);
      pushToast('Applied noise cleanup to timeline (Ctrl+Z to undo).', 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Noise cleanup failed', 'error');
    } finally {
      setCleaningBusy(false);
    }
  };

  const handleRenderAndSave = async () => {
    if (!audioBuffer) return;
    setRendering(true);
    try {
      const oggBuffer = await renderAndEncodeOgg(audioBuffer, {
        segments,
        fadeInSec,
        fadeOutSec,
        speed,
        pitchSemitones: pitch,
        gainPercent: gain,
      });
      await saveAssetEdit(path, oggBuffer, {
        markStatus: assetEntry?.status === 'completed' ? 'completed' : 'wip',
        mimeType: 'audio/ogg',
      });
      pushToast(`Encoded & saved ${path.split('/').pop()} (${(oggBuffer.byteLength / 1024).toFixed(1)} KB Vorbis).`, 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Ogg/Vorbis encoding failed', 'error');
    } finally {
      setRendering(false);
    }
  };

  if (loading) {
    return (
      <div className="flex-1 flex items-center justify-center text-xs font-mono-tech text-[var(--text-muted)]">
        Decoding audio...
      </div>
    );
  }

  if (missing || !audioBuffer) {
    return (
      <div className="flex-1 min-h-0 flex flex-col bg-[var(--bg-app)]">
        <input
          ref={replaceInputRef}
          type="file"
          accept=".ogg,.mp3,.wav,.flac,audio/*"
          onChange={handleReplaceTrack}
          className="hidden"
        />
        {showRecorder && (
          <MicRecorderDock
            hasExistingTrack={false}
            onCaptureComplete={handleMicCapture}
            onClose={() => setShowRecorder(false)}
          />
        )}
        <EmptyState
          title="Audio asset not loaded"
          message={`Could not decode ${path}. Import an .ogg, .mp3, .wav, or .flac file, or record directly from your microphone.`}
          actions={[
            { label: 'Import Audio', icon: 'upload', variant: 'primary', onClick: () => replaceInputRef.current?.click() },
            { label: 'Record Mic', icon: 'mic', onClick: () => setShowRecorder(true) },
          ]}
        />
      </div>
    );
  }

  const currentStatus: AssetStatus = assetEntry?.status ?? 'vanilla';
  const activeSeg = segments.find((s) => s.id === selectedSegId);

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-[var(--bg-app)]">
      <input
        ref={replaceInputRef}
        type="file"
        accept=".ogg,.mp3,.wav,.flac,audio/*"
        onChange={handleReplaceTrack}
        className="hidden"
      />

      {/* Dismissible Vorbis Banner */}
      {!preferences.dismissedOggBanner && (
        <div className="px-3 py-1.5 shrink-0 flex items-center justify-between gap-3 bg-[var(--accent-muted)] border-b border-[var(--accent)]/40 text-[11px] text-[var(--text-primary)]">
          <span>
            Minecraft: Java Edition requires <span className="font-mono-tech">.ogg</span> (Vorbis). PackItUp converts imported or edited audio automatically when you save.
          </span>
          <ToolButton
            size="xs"
            variant="ghost"
            onClick={() => updatePreferences({ dismissedOggBanner: true })}
          >
            <PixelIcon name="close" size={16} />
          </ToolButton>
        </div>
      )}

      {/* Top Transport Bar */}
      <div className="h-9 px-2.5 shrink-0 flex items-center justify-between gap-2 bg-[var(--bg-panel)] border-b border-[var(--border)] overflow-x-auto">
        <div className="flex items-center gap-1.5">
          <ToolButton size="xs" active={playing} onClick={togglePlay} title="Play/Pause (Space)">
            <PixelIcon name={playing ? 'pause' : 'play'} size={16} />
            {playing ? 'Pause' : 'Play'}
          </ToolButton>
          <ToolButton size="xs" active={loop} onClick={() => setLoop((v) => !v)} title="Loop">
            <PixelIcon name="loop" size={16} />
          </ToolButton>
          <ToolButton size="xs" onClick={splitAtPlayhead} title="Split at Playhead (S)">
            <PixelIcon name="scissors" size={16} />
            Split
          </ToolButton>
          <ToolButton
            size="xs"
            variant="danger"
            disabled={!selectedSegId || segments.length <= 1}
            onClick={deleteSelectedSegment}
          >
            <PixelIcon name="trash" size={16} />
            Delete Clip
          </ToolButton>
          <ToolButton size="xs" variant="ghost" disabled={undoStack.length === 0} onClick={undo} title="Undo (Ctrl+Z)">
            <PixelIcon name="undo" size={16} />
          </ToolButton>
          <ToolButton size="xs" variant="ghost" disabled={redoStack.length === 0} onClick={redo} title="Redo (Ctrl+Y)">
            <PixelIcon name="redo" size={16} />
          </ToolButton>
          <span className="font-mono-tech text-[11px] text-[var(--text-secondary)] ml-1 whitespace-nowrap">
            {playhead.toFixed(2)}s / {audioBuffer.duration.toFixed(2)}s
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <ToolButton size="xs" active={showRecorder} onClick={() => setShowRecorder((v) => !v)}>
            <PixelIcon name="mic" size={16} />
            Record Mic
          </ToolButton>
          <ToolButton size="xs" active={showCleanup} onClick={() => setShowCleanup((v) => !v)}>
            <PixelIcon name="waveform" size={16} />
            Noise Cleanup
          </ToolButton>
          <ToolButton size="xs" variant="ghost" onClick={() => replaceInputRef.current?.click()}>
            <PixelIcon name="upload" size={16} />
            Replace
          </ToolButton>
          <select
            value={currentStatus}
            onChange={(e) => void setAssetStatuses([path], e.target.value as AssetStatus)}
            className="h-6 px-1.5 text-[11px] bg-[var(--bg-elevated)] border border-[var(--border)] rounded-[2px]"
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
            {rendering ? 'Encoding...' : 'Save .ogg'}
          </ToolButton>
        </div>
      </div>

      {/* Collapsible Mic Recorder Dock */}
      {showRecorder && (
        <MicRecorderDock
          hasExistingTrack={Boolean(audioBuffer)}
          onCaptureComplete={handleMicCapture}
          onClose={() => setShowRecorder(false)}
        />
      )}

      {/* Middle Split: Waveform Timeline + Optional Noise Cleanup Inspector */}
      <div className="flex-1 min-h-0 flex">
        <div className="flex-1 min-w-0 min-h-0 overflow-x-auto bg-[var(--bg-canvas)] p-4 flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <span className="inspector-heading">
              Waveform Timeline {noiseSelection ? `(Noise selection: ${noiseSelection.startSec.toFixed(2)}–${noiseSelection.endSec.toFixed(2)}s)` : '(Shift+drag to select noise)'}
            </span>
            <div className="flex items-center gap-2">
              <span className="font-mono-tech text-[10px] text-[var(--text-muted)]">ZOOM</span>
              <input
                type="range"
                min={1}
                max={6}
                step={0.5}
                value={zoom}
                onChange={(e) => setZoom(Number(e.target.value))}
                className="studio-slider w-24"
              />
              <span className="font-mono-tech text-[10px] text-[var(--text-secondary)] w-8">{zoom}x</span>
            </div>
          </div>

          <div className="border border-[var(--border-strong)] bg-[#0e0e10] overflow-x-auto">
            <canvas
              ref={waveformCanvasRef}
              onPointerDown={handleWaveformDown}
              onPointerMove={handleWaveformMove}
              onPointerUp={handleWaveformUp}
              className="h-[190px] block cursor-pointer"
              style={{ width: `${Math.round(zoom * 100)}%`, minWidth: '100%' }}
            />
          </div>

          {/* Selected Segment Trim Sliders */}
          {activeSeg && (
            <div className="p-3 bg-[var(--bg-panel)] border border-[var(--border)] grid grid-cols-2 gap-4">
              <PrecisionSlider
                label="Trim Start"
                value={Number(activeSeg.startSec.toFixed(2))}
                min={0}
                max={Math.max(0, Number((activeSeg.endSec - 0.05).toFixed(2)))}
                step={0.01}
                unit="s"
                onChange={(v) =>
                  setSegments((prev) =>
                    prev.map((s) => (s.id === activeSeg.id ? { ...s, startSec: v } : s))
                  )
                }
              />
              <PrecisionSlider
                label="Trim End"
                value={Number(activeSeg.endSec.toFixed(2))}
                min={Number((activeSeg.startSec + 0.05).toFixed(2))}
                max={Number(audioBuffer.duration.toFixed(2))}
                step={0.01}
                unit="s"
                onChange={(v) =>
                  setSegments((prev) =>
                    prev.map((s) => (s.id === activeSeg.id ? { ...s, endSec: v } : s))
                  )
                }
              />
            </div>
          )}
        </div>

        {showCleanup && (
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
            onReset={() => {
              setCleanupSettings(DEFAULT_CLEANUP_SETTINGS);
              setCleanedPreview(null);
            }}
          />
        )}
      </div>

      {/* Bottom Hardware DSP Rack */}
      <div className="h-[136px] shrink-0 bg-[var(--bg-panel)] border-t border-[var(--border)] px-6 py-3 flex items-center justify-between gap-6">
        <div className="flex items-center gap-8">
          <RotaryDial
            label="Speed"
            value={speed}
            min={0.25}
            max={3.0}
            step={0.05}
            defaultValue={1.0}
            unit="x"
            size={50}
            onChange={setSpeed}
          />
          <RotaryDial
            label="Pitch"
            value={pitch}
            min={-12}
            max={12}
            step={1}
            defaultValue={0}
            unit="st"
            size={50}
            onChange={setPitch}
          />
          <RotaryDial
            label="Gain"
            value={gain}
            min={0}
            max={200}
            step={5}
            defaultValue={100}
            unit="%"
            size={50}
            onChange={setGain}
          />
        </div>

        <div className="w-[280px] flex flex-col gap-2">
          <span className="inspector-heading">Envelope Fades</span>
          <PrecisionSlider
            label="Fade In"
            value={fadeInSec}
            min={0}
            max={Math.min(5, Number((audioBuffer.duration * 0.5).toFixed(2)))}
            step={0.05}
            unit="s"
            onChange={setFadeInSec}
          />
          <PrecisionSlider
            label="Fade Out"
            value={fadeOutSec}
            min={0}
            max={Math.min(5, Number((audioBuffer.duration * 0.5).toFixed(2)))}
            step={0.05}
            unit="s"
            onChange={setFadeOutSec}
          />
        </div>
      </div>
    </div>
  );
};
