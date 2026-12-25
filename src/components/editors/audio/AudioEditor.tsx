import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useProject } from '../../../state/ProjectContext';
import type { AssetStatus } from '../../../core/types';
import { renderAndEncodeOgg, type AudioSegment } from './oggEncoder';
import { RotaryDial } from '../../ui/RotaryDial';
import { PrecisionSlider } from '../../ui/PrecisionSlider';
import { ToolButton } from '../../ui/ToolButton';
import { PixelIcon } from '../../ui/PixelIcon';
import { EmptyState } from '../../ui/EmptyState';

export const AudioEditor: React.FC<{ path: string }> = ({ path }) => {
  const {
    assets,
    readAssetData,
    saveAssetEdit,
    resetAssetToVanilla,
    setAssetStatuses,
    preferences,
    updatePreferences,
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

  const audioCtxRef = useRef<AudioContext | null>(null);
  const sourceNodeRef = useRef<AudioBufferSourceNode | null>(null);
  const startWallRef = useRef(0);
  const startOffsetRef = useRef(0);
  const rafRef = useRef(0);
  const waveformCanvasRef = useRef<HTMLCanvasElement>(null);
  const replaceInputRef = useRef<HTMLInputElement>(null);

  const assetEntry = assets.find((a) => a.path === path);

  const decodeAudioBytes = useCallback(async (buf: ArrayBuffer) => {
    const ctx = audioCtxRef.current ?? new AudioContext();
    audioCtxRef.current = ctx;
    const copy = buf.slice(0);
    const decoded = await ctx.decodeAudioData(copy);
    setAudioBuffer(decoded);
    const seg: AudioSegment = { id: `seg_${Date.now()}`, startSec: 0, endSec: decoded.duration };
    setSegments([seg]);
    setSelectedSegId(seg.id);
    setPlayhead(0);
    setFadeInSec(0);
    setFadeOutSec(0);
    setSpeed(1);
    setPitch(0);
    setGain(100);
  }, []);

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
  }, [path, readAssetData, decodeAudioBytes]);

  const stopPlayback = () => {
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
  };

  const togglePlay = useCallback(() => {
    if (!audioBuffer) return;
    if (playing) {
      stopPlayback();
      return;
    }
    const ctx = audioCtxRef.current ?? new AudioContext();
    audioCtxRef.current = ctx;
    if (ctx.state === 'suspended') void ctx.resume();

    const src = ctx.createBufferSource();
    src.buffer = audioBuffer;
    src.playbackRate.value = speed;
    src.detune.value = pitch * 100;
    src.loop = loop;

    const gainNode = ctx.createGain();
    gainNode.gain.value = gain / 100;
    src.connect(gainNode);
    gainNode.connect(ctx.destination);

    const offset = playhead >= audioBuffer.duration - 0.02 ? 0 : playhead;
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
      if (loop && audioBuffer.duration > 0) nextPos %= audioBuffer.duration;
      else if (nextPos >= audioBuffer.duration) nextPos = audioBuffer.duration;
      setPlayhead(nextPos);
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
  }, [audioBuffer, playing, speed, pitch, loop, gain, playhead]);

  const splitAtPlayhead = useCallback(() => {
    setSegments((prev) => {
      const idx = prev.findIndex((s) => playhead > s.startSec + 0.02 && playhead < s.endSec - 0.02);
      if (idx === -1) return prev;
      const target = prev[idx];
      const left: AudioSegment = { id: `${target.id}_L_${Date.now()}`, startSec: target.startSec, endSec: playhead };
      const right: AudioSegment = { id: `${target.id}_R_${Date.now()}`, startSec: playhead, endSec: target.endSec };
      const next = [...prev];
      next.splice(idx, 1, left, right);
      return next;
    });
  }, [playhead]);

  const deleteSelectedSegment = () => {
    if (!selectedSegId || segments.length <= 1) return;
    setSegments((prev) => prev.filter((s) => s.id !== selectedSegId));
    setSelectedSegId(null);
  };

  // Shortcuts: Space play/pause, S split
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (document.activeElement?.tagName === 'INPUT' || document.activeElement?.tagName === 'TEXTAREA') return;
      if (e.code === 'Space') {
        e.preventDefault();
        togglePlay();
      } else if (e.key.toLowerCase() === 's' && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        splitAtPlayhead();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [togglePlay, splitAtPlayhead]);

  // Draw High-DPI waveform canvas
  useEffect(() => {
    const canvas = waveformCanvasRef.current;
    if (!canvas || !audioBuffer) return;
    const dpr = window.devicePixelRatio || 1;
    const w = canvas.clientWidth || 640;
    const h = canvas.clientHeight || 160;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    const ctx = canvas.getContext('2d')!;
    ctx.scale(dpr, dpr);

    // Background
    ctx.fillStyle = '#0e0e10';
    ctx.fillRect(0, 0, w, h);

    // Center zero line
    ctx.strokeStyle = '#2e2e33';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, h / 2);
    ctx.lineTo(w, h / 2);
    ctx.stroke();

    const data = audioBuffer.getChannelData(0);
    const duration = audioBuffer.duration || 1;

    // Highlight active segments
    for (const seg of segments) {
      const sx = (seg.startSec / duration) * w;
      const ex = (seg.endSec / duration) * w;
      const isSel = seg.id === selectedSegId;
      ctx.fillStyle = isSel ? 'rgba(217, 155, 56, 0.14)' : 'rgba(255, 255, 255, 0.04)';
      ctx.fillRect(sx, 0, Math.max(1, ex - sx), h);
      ctx.strokeStyle = isSel ? '#d99b38' : '#3f3f46';
      ctx.strokeRect(sx + 0.5, 0.5, Math.max(1, ex - sx - 1), h - 1);
    }

    // Draw waveform bars
    const samplesPerPx = Math.max(1, Math.floor(data.length / w));
    ctx.fillStyle = '#a1a1aa';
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
      ctx.fillStyle = inSeg ? '#d99b38' : '#3f3f46';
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
  }, [audioBuffer, segments, selectedSegId, playhead, fadeInSec, fadeOutSec, zoom]);

  const handleWaveformClick = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!audioBuffer) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const sec = ratio * audioBuffer.duration;
    setPlayhead(sec);
    const hit = segments.find((s) => sec >= s.startSec && sec <= s.endSec);
    if (hit) setSelectedSegId(hit.id);
  };

  const handleReplaceTrack = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const buf = await file.arrayBuffer();
      await decodeAudioBytes(buf);
      pushToast(`Loaded ${file.name}. Click Render & Save .ogg to encode.`, 'info');
    } catch {
      pushToast('Browser could not decode this audio file.', 'error');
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
      <EmptyState
        title="Audio asset not loaded"
        message={`Could not decode ${path}. Import an .ogg, .mp3, .wav, or .flac file to replace this track.`}
        actions={[
          { label: 'Import Audio', icon: 'upload', variant: 'primary', onClick: () => replaceInputRef.current?.click() },
        ]}
      />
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
      <div className="h-9 px-2.5 shrink-0 flex items-center justify-between gap-2 bg-[var(--bg-panel)] border-b border-[var(--border)]">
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
          <span className="font-mono-tech text-[11px] text-[var(--text-secondary)] ml-2">
            {playhead.toFixed(2)}s / {audioBuffer.duration.toFixed(2)}s ({audioBuffer.sampleRate} Hz, {audioBuffer.numberOfChannels}ch)
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <ToolButton size="xs" variant="ghost" onClick={() => replaceInputRef.current?.click()}>
            <PixelIcon name="upload" size={16} />
            Replace Track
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
            {rendering ? 'Encoding...' : 'Render & Save .ogg'}
          </ToolButton>
        </div>
      </div>

      {/* Waveform Timeline */}
      <div className="flex-1 min-h-0 overflow-x-auto bg-[var(--bg-canvas)] p-4 flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <span className="inspector-heading">Waveform Timeline</span>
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
            onPointerDown={handleWaveformClick}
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
