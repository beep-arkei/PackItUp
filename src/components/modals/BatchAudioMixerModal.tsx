import React, { useEffect, useRef, useState } from 'react';
import { useProject } from '../../state/ProjectContext';
import { decodeMediaToAudioBuffer } from '../../core/mediaAudioExtractor';
import { AUDIO_FX_PRESETS, findSilenceTrimBounds, type AudioFxPresetId } from '../../core/audioEditOps';
import { renderMultiTrackAndEncodeOgg } from '../editors/audio/oggEncoder';
import {
  createDefaultFxRack,
  shouldDefaultMonoForPath,
  type ChannelExportMode,
  type FxModuleState,
} from '../editors/audio/studioTypes';
import { ToolButton } from '../ui/ToolButton';
import { ToggleSwitch } from '../ui/ToggleSwitch';
import { PixelIcon } from '../ui/PixelIcon';

interface BatchAudioMixerModalProps {
  paths: string[];
  onClose: () => void;
}

interface MixerTrackState {
  path: string;
  fileName: string;
  buffer: AudioBuffer | null;
  error: string | null;
  trimDb: number;
  muted: boolean;
  solo: boolean;
}

function dbToLinear(db: number): number {
  return Math.pow(10, db / 20);
}

function buildFxRackFromPreset(presetId: string): FxModuleState[] {
  const base = createDefaultFxRack();
  if (!presetId || presetId === 'none') return base;
  const preset = AUDIO_FX_PRESETS.find((p) => p.id === (presetId as AudioFxPresetId));
  return preset ? preset.apply() : base;
}

export const BatchAudioMixerModal: React.FC<BatchAudioMixerModalProps> = ({ paths, onClose }) => {
  const { readAssetData, applyBatchEdits, pushToast } = useProject();
  const [tracks, setTracks] = useState<MixerTrackState[]>(() =>
    paths.map((p) => ({
      path: p,
      fileName: p.split('/').pop() ?? p,
      buffer: null,
      error: null,
      trimDb: 0,
      muted: false,
      solo: false,
    }))
  );
  const [loading, setLoading] = useState(true);
  const [masterGainDb, setMasterGainDb] = useState(0);
  const [pitchSemitones, setPitchSemitones] = useState(0);
  const [speed, setSpeed] = useState(1);
  const [autoNormalize, setAutoNormalize] = useState(false);
  const [autoTrim, setAutoTrim] = useState(false);
  const [channelMode, setChannelMode] = useState<ChannelExportMode>('auto');
  const [fxPreset, setFxPreset] = useState<string>('none');
  const [playingPath, setPlayingPath] = useState<string | null>(null);
  const [rendering, setRendering] = useState(false);
  const [progress, setProgress] = useState({ current: 0, total: paths.length });

  const playCtxRef = useRef<AudioContext | null>(null);
  const playSrcRef = useRef<AudioBufferSourceNode | null>(null);

  useEffect(() => {
    let cancelled = false;
    const loadAll = async () => {
      const ctx = new AudioContext();
      try {
        const next: MixerTrackState[] = [];
        for (const p of paths) {
          const bin = await readAssetData(p);
          if (!bin) {
            next.push({
              path: p,
              fileName: p.split('/').pop() ?? p,
              buffer: null,
              error: 'Missing file',
              trimDb: 0,
              muted: false,
              solo: false,
            });
            continue;
          }
          try {
            const buf = await decodeMediaToAudioBuffer(bin.data, p, ctx);
            next.push({
              path: p,
              fileName: p.split('/').pop() ?? p,
              buffer: buf,
              error: null,
              trimDb: 0,
              muted: false,
              solo: false,
            });
          } catch (err) {
            next.push({
              path: p,
              fileName: p.split('/').pop() ?? p,
              buffer: null,
              error: err instanceof Error ? err.message : 'Decode failed',
              trimDb: 0,
              muted: false,
              solo: false,
            });
          }
        }
        if (!cancelled) setTracks(next);
      } finally {
        void ctx.close().catch(() => undefined);
        if (!cancelled) setLoading(false);
      }
    };
    void loadAll();
    return () => {
      cancelled = true;
      playSrcRef.current?.stop();
      void playCtxRef.current?.close().catch(() => undefined);
    };
  }, [paths, readAssetData]);

  const stopPreview = () => {
    try {
      playSrcRef.current?.stop();
    } catch {
      // ignore
    }
    playSrcRef.current = null;
    setPlayingPath(null);
  };

  const togglePlayTrack = (t: MixerTrackState) => {
    if (!t.buffer) return;
    if (playingPath === t.path) {
      stopPreview();
      return;
    }
    stopPreview();
    const ctx = playCtxRef.current ?? new AudioContext();
    playCtxRef.current = ctx;
    const src = ctx.createBufferSource();
    src.buffer = t.buffer;
    src.playbackRate.value = Math.max(0.25, Math.min(3, speed));
    src.detune.value = pitchSemitones * 100;
    const g = ctx.createGain();
    g.gain.value = Math.max(0, Math.min(4, dbToLinear(masterGainDb + t.trimDb)));
    src.connect(g);
    g.connect(ctx.destination);
    src.onended = () => setPlayingPath((p) => (p === t.path ? null : p));
    playSrcRef.current = src;
    setPlayingPath(t.path);
    src.start(0);
  };

  const hasSolo = tracks.some((t) => t.solo);

  const handleBatchRender = async () => {
    const eligible = tracks.filter(
      (t) => t.buffer && !t.muted && (!hasSolo || t.solo)
    );
    if (eligible.length === 0) {
      pushToast('No unmuted audio tracks available to render.', 'warning');
      return;
    }
    stopPreview();
    setRendering(true);
    setProgress({ current: 0, total: eligible.length });

    try {
      const fxRack = buildFxRackFromPreset(fxPreset);
      const updates: { path: string; data: ArrayBuffer; mimeType: string; markStatus: 'completed' }[] = [];

      for (let i = 0; i < eligible.length; i++) {
        const t = eligible[i];
        const buf = t.buffer!;
        let trimStartSec = 0;
        let trimDurSec = buf.duration;

        if (autoTrim) {
          const chs = Array.from({ length: buf.numberOfChannels }, (_, c) => buf.getChannelData(c));
          const bounds = findSilenceTrimBounds(chs, buf.sampleRate, -45, 0.015);
          if (bounds.endSample > bounds.startSample) {
            trimStartSec = bounds.startSample / buf.sampleRate;
            trimDurSec = Math.max(0.05, (bounds.endSample - bounds.startSample) / buf.sampleRate);
          }
        }

        const outChannels: 1 | 2 =
          channelMode === 'mono'
            ? 1
            : channelMode === 'stereo'
              ? 2
              : shouldDefaultMonoForPath(t.path)
                ? 1
                : Math.min(2, buf.numberOfChannels) === 1
                  ? 1
                  : 2;

        const gainPct = Math.max(5, Math.min(400, Math.round(dbToLinear(t.trimDb) * 100)));
        const masterPct = Math.max(5, Math.min(400, Math.round(dbToLinear(masterGainDb) * 100)));

        const oggBytes = await renderMultiTrackAndEncodeOgg(
          [
            {
              id: 'b-t1',
              name: t.fileName,
              muted: false,
              solo: false,
              volume: 100,
              pan: 0,
              clips: [
                {
                  id: 'b-c1',
                  name: t.fileName,
                  buffer: buf,
                  startSec: 0,
                  trimStartSec,
                  trimDurationSec: trimDurSec,
                  fadeInSec: 0,
                  fadeOutSec: 0,
                  speed,
                  pitchSemitones,
                  pitchCents: 0,
                  linkPitchSpeed: false,
                  gainPercent: gainPct,
                  reversed: false,
                },
              ],
            },
          ],
          {
            fxRack,
            masterVolumePercent: masterPct,
            outputChannels: outChannels,
            normalizePeak: autoNormalize,
            autoCrossfade: false,
          }
        );

        updates.push({
          path: t.path,
          data: oggBytes,
          mimeType: 'audio/ogg',
          markStatus: 'completed',
        });
        setProgress({ current: i + 1, total: eligible.length });
      }

      await applyBatchEdits(updates, [], `Batch Mix ${updates.length} Audio File(s)`);
      pushToast(`Batch-rendered ${updates.length} Ogg Vorbis audio file(s).`, 'success');
      onClose();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Batch audio render failed.', 'error');
    } finally {
      setRendering(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
      <div className="w-[780px] max-w-full max-h-[88vh] bg-[var(--bg-panel)] border border-[var(--border-strong)] rounded-[2px] flex flex-col overflow-hidden">
        <div className="h-10 px-4 shrink-0 flex items-center justify-between bg-[var(--bg-app)] border-b border-[var(--border)]">
          <div className="flex items-center gap-2">
            <h2 className="text-xs font-semibold text-[var(--text-primary)]">Batch Audio Mixer</h2>
            <span className="font-mono-tech text-[10px] text-[var(--text-muted)]">
              {paths.length} tracks
            </span>
          </div>
          <ToolButton variant="ghost" size="xs" onClick={onClose} disabled={rendering}>
            <PixelIcon name="close" size={16} />
          </ToolButton>
        </div>

        {/* Master Controls */}
        <div className="p-3 shrink-0 bg-[var(--bg-elevated)] border-b border-[var(--border)] grid grid-cols-2 sm:grid-cols-4 gap-3">
          <label className="flex flex-col gap-1">
            <span className="font-mono-tech text-[9px] text-[var(--text-muted)]">
              MASTER GAIN ({masterGainDb > 0 ? `+${masterGainDb}` : masterGainDb} dB)
            </span>
            <input
              type="range"
              min={-24}
              max={12}
              step={1}
              value={masterGainDb}
              onChange={(e) => setMasterGainDb(Number(e.target.value))}
              className="studio-slider"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-mono-tech text-[9px] text-[var(--text-muted)]">
              PITCH ({pitchSemitones > 0 ? `+${pitchSemitones}` : pitchSemitones} st)
            </span>
            <input
              type="range"
              min={-12}
              max={12}
              step={1}
              value={pitchSemitones}
              onChange={(e) => setPitchSemitones(Number(e.target.value))}
              className="studio-slider"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-mono-tech text-[9px] text-[var(--text-muted)]">
              SPEED ({speed.toFixed(2)}×)
            </span>
            <input
              type="range"
              min={0.25}
              max={3}
              step={0.05}
              value={speed}
              onChange={(e) => setSpeed(Number(e.target.value))}
              className="studio-slider"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-mono-tech text-[9px] text-[var(--text-muted)]">CHANNELS</span>
            <select
              value={channelMode}
              onChange={(e) => setChannelMode(e.target.value as ChannelExportMode)}
              className="h-6 px-1.5 text-[10px] bg-[var(--bg-canvas)] border border-[var(--border)] rounded-[2px]"
            >
              <option value="auto">Auto Mono / Stereo</option>
              <option value="mono">Force Mono (3D SFX)</option>
              <option value="stereo">Force Stereo</option>
            </select>
          </label>

          <label className="flex flex-col gap-1 col-span-2 sm:col-span-2">
            <span className="font-mono-tech text-[9px] text-[var(--text-muted)]">QUICK FX PRESET</span>
            <select
              value={fxPreset}
              onChange={(e) => setFxPreset(e.target.value)}
              className="h-6 px-1.5 text-[10px] bg-[var(--bg-canvas)] border border-[var(--border)] rounded-[2px]"
            >
              <option value="none">None (Dry)</option>
              {AUDIO_FX_PRESETS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>
          </label>

          <div className="col-span-2 flex flex-wrap items-center gap-4 pt-2">
            <ToggleSwitch checked={autoNormalize} onChange={setAutoNormalize} label="Auto-Normalize (-1 dB)" />
            <ToggleSwitch checked={autoTrim} onChange={setAutoTrim} label="Auto-Trim Silence" />
          </div>
        </div>

        {/* Per-Track Mini Mixer Strips */}
        <div className="flex-1 min-h-[200px] overflow-y-auto divide-y divide-[var(--border)] bg-[var(--bg-canvas)]">
          {loading ? (
            <div className="p-6 text-center text-xs font-mono-tech text-[var(--text-muted)]">
              Decoding selected audio tracks...
            </div>
          ) : (
            tracks.map((t, idx) => {
              const isPlaying = playingPath === t.path;
              const isEffectivelyMuted = t.muted || (hasSolo && !t.solo);
              return (
                <div
                  key={t.path}
                  className={`px-3 py-2 flex items-center gap-3 ${isEffectivelyMuted ? 'opacity-50' : ''}`}
                >
                  <button
                    type="button"
                    disabled={!t.buffer}
                    onClick={() => togglePlayTrack(t)}
                    className="w-7 h-7 shrink-0 flex items-center justify-center border border-[var(--border)] bg-[var(--bg-panel)] hover:border-[var(--accent)] disabled:opacity-40 cursor-pointer"
                  >
                    <PixelIcon name={isPlaying ? 'pause' : 'play'} size={16} />
                  </button>
                  <div className="min-w-0 w-44">
                    <div className="font-mono-tech text-[11px] text-[var(--text-primary)] truncate" title={t.path}>
                      {t.fileName}
                    </div>
                    <div className="font-mono-tech text-[9px] text-[var(--text-muted)]">
                      {t.error ? (
                        <span className="text-[var(--danger)]">{t.error}</span>
                      ) : t.buffer ? (
                        `${t.buffer.duration.toFixed(2)}s · ${t.buffer.numberOfChannels}ch`
                      ) : (
                        '—'
                      )}
                    </div>
                  </div>
                  <div className="flex-1 flex items-center gap-2">
                    <input
                      type="range"
                      min={-24}
                      max={12}
                      step={1}
                      value={t.trimDb}
                      onChange={(e) =>
                        setTracks((prev) =>
                          prev.map((row, i) => (i === idx ? { ...row, trimDb: Number(e.target.value) } : row))
                        )
                      }
                      className="studio-slider flex-1"
                    />
                    <span className="font-mono-tech text-[10px] text-[var(--text-secondary)] w-12 text-right">
                      {t.trimDb > 0 ? `+${t.trimDb}` : t.trimDb} dB
                    </span>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <ToolButton
                      size="xs"
                      active={t.muted}
                      onClick={() =>
                        setTracks((prev) =>
                          prev.map((row, i) => (i === idx ? { ...row, muted: !row.muted } : row))
                        )
                      }
                      title="Mute track"
                    >
                      M
                    </ToolButton>
                    <ToolButton
                      size="xs"
                      active={t.solo}
                      onClick={() =>
                        setTracks((prev) =>
                          prev.map((row, i) => (i === idx ? { ...row, solo: !row.solo } : row))
                        )
                      }
                      title="Solo track"
                    >
                      S
                    </ToolButton>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div className="h-12 px-4 shrink-0 flex items-center justify-between gap-3 bg-[var(--bg-app)] border-t border-[var(--border)]">
          <div className="flex-1 flex items-center gap-2">
            {rendering && (
              <>
                <div className="w-40 h-1.5 bg-[var(--bg-elevated)] overflow-hidden">
                  <div
                    className="h-full bg-[var(--accent)]"
                    style={{ width: `${(progress.current / Math.max(1, progress.total)) * 100}%` }}
                  />
                </div>
                <span className="font-mono-tech text-[10px] text-[var(--text-muted)]">
                  Encoding {progress.current}/{progress.total}...
                </span>
              </>
            )}
          </div>
          <div className="flex items-center gap-1.5">
            <ToolButton size="sm" variant="ghost" onClick={onClose} disabled={rendering}>
              Cancel
            </ToolButton>
            <ToolButton
              size="sm"
              variant="primary"
              disabled={loading || rendering}
              onClick={() => void handleBatchRender()}
            >
              <PixelIcon name="save" size={16} />
              {rendering ? 'Rendering...' : 'Batch Render Ogg Vorbis'}
            </ToolButton>
          </div>
        </div>
      </div>
    </div>
  );
};
