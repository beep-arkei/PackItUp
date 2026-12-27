import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useProject } from '../../../state/ProjectContext';
import { useResizableSplit } from '../../../core/useResizableSplit';
import { useEditorDirtyGuard } from '../../../core/useEditorDirtyGuard';
import type { AssetStatus } from '../../../core/types';
import { renderMultiTrackAndEncodeOgg } from './oggEncoder';
import { createDefaultFxRack } from './studioTypes';
import { SoundBrowserModal, type SoundAssignMode } from './SoundBrowserModal';
import { SUPPORTED_AUDIO_VIDEO_ACCEPT, decodeMediaToAudioBuffer } from '../../../core/mediaAudioExtractor';
import { suggestForkSoundId } from '../../../core/oggInspector';
import { ToolButton } from '../../ui/ToolButton';
import { PixelIcon } from '../../ui/PixelIcon';
import { PrecisionSlider } from '../../ui/PrecisionSlider';
import { ToggleSwitch } from '../../ui/ToggleSwitch';
import { EmptyState } from '../../ui/EmptyState';

interface SoundEntry {
  name: string;
  volume?: number;
  pitch?: number;
  weight?: number;
  stream?: boolean;
}

interface SoundEventDef {
  replace?: boolean;
  subtitle?: string;
  sounds: (string | SoundEntry)[];
}

export const SoundsJsonEditor: React.FC<{ path: string }> = ({ path }) => {
  const {
    assets,
    readAssetData,
    saveAssetEdit,
    resetAssetToVanilla,
    setAssetStatuses,
    setActivePath,
    refreshTextValidation,
    pushToast,
  } = useProject();

  const [registry, setRegistry] = useState<Record<string, SoundEventDef>>({});
  const [rawMode, setRawMode] = useState(false);
  const [rawText, setRawText] = useState('{}');
  const [search, setSearch] = useState('');
  const [selectedEvent, setSelectedEvent] = useState<string | null>(null);
  const [newEventName, setNewEventName] = useState('');
  const [missing, setMissing] = useState(false);
  const [uploadingCustom, setUploadingCustom] = useState(false);
  const [showSoundBrowser, setShowSoundBrowser] = useState(false);
  const [browserInitialId, setBrowserInitialId] = useState<string | undefined>(undefined);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const customOggInputRef = useRef<HTMLInputElement>(null);
  const savedSnapRef = useRef<{ raw: string; pretty: string }>({ raw: '{}', pretty: '{}' });

  const assetEntry = assets.find((a) => a.path === path);
  const currentStatus: AssetStatus = assetEntry?.status ?? 'vanilla';
  const eventListSplit = useResizableSplit({
    initial: 270,
    min: 180,
    max: 520,
    axis: 'x',
    storageKey: 'packitup:split:sounds-list',
  });

  const availableOggs = useMemo(
    () =>
      assets
        .filter((a) => a.tags.mediaType === 'audio')
        .map((a) =>
          a.path
            .replace(/^assets\/minecraft\/sounds\//, '')
            .replace(/\.ogg$/i, '')
        ),
    [assets]
  );

  useEffect(() => {
    let cancelled = false;
    setMissing(false);
    void readAssetData(path).then((bin) => {
      if (cancelled) return;
      if (!bin) {
        setMissing(true);
        return;
      }
      const text = new TextDecoder().decode(bin.data);
      setRawText(text);
      try {
        const parsed = JSON.parse(text) as Record<string, SoundEventDef>;
        savedSnapRef.current = { raw: text, pretty: JSON.stringify(parsed, null, 2) };
        setRegistry(parsed);
        const first = Object.keys(parsed).sort()[0] ?? null;
        setSelectedEvent(first);
      } catch {
        savedSnapRef.current = { raw: text, pretty: '{}' };
        setRawMode(true);
      }
    });
    return () => {
      cancelled = true;
      audioRef.current?.pause();
    };
  }, [path, readAssetData]);

  const filteredEvents = useMemo(() => {
    const q = search.toLowerCase().trim();
    return Object.keys(registry)
      .filter((k) => !q || k.toLowerCase().includes(q))
      .sort();
  }, [registry, search]);

  const handleSave = async (): Promise<boolean> => {
    const out = rawMode ? rawText : JSON.stringify(registry, null, 2);
    try {
      const parsed = JSON.parse(out) as Record<string, SoundEventDef>;
      savedSnapRef.current = { raw: out, pretty: JSON.stringify(parsed, null, 2) };
    } catch {
      pushToast('Invalid JSON syntax — fix errors before saving.', 'error');
      return false;
    }
    await saveAssetEdit(path, out, { mimeType: 'application/json' });
    refreshTextValidation(path, out);
    setRawText(out);
    pushToast('Saved sounds.json.', 'success');
    return true;
  };

  const isDirty = !missing && (rawMode ? rawText !== savedSnapRef.current.raw : JSON.stringify(registry, null, 2) !== savedSnapRef.current.pretty);
  useEditorDirtyGuard(path, isDirty, handleSave);

  const previewSound = async (soundId: string) => {
    const fullPath = `assets/minecraft/sounds/${soundId.replace(/^minecraft:/, '')}.ogg`;
    const bin = await readAssetData(fullPath);
    if (!bin) {
      pushToast(`Sound file not loaded: ${fullPath}`, 'warning');
      return;
    }
    audioRef.current?.pause();
    const url = URL.createObjectURL(new Blob([bin.data.slice()], { type: 'audio/ogg' }));
    const a = new Audio(url);
    audioRef.current = a;
    a.onended = () => URL.revokeObjectURL(url);
    await a.play().catch(() => undefined);
  };

  const handleUploadCustomVariation = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !selectedEvent) return;
    setUploadingCustom(true);
    try {
      const safeStem =
        file.name.replace(/\.[^.]+$/, '').toLowerCase().replace(/[^a-z0-9_]+/g, '_') || 'custom';
      const relId = `custom/${safeStem}_${Date.now().toString().slice(-4)}`;
      const fullPath = `assets/minecraft/sounds/${relId}.ogg`;

      let oggBytes: ArrayBuffer;
      if (file.name.toLowerCase().endsWith('.ogg')) {
        oggBytes = await file.arrayBuffer();
      } else {
        const decoded = await decodeMediaToAudioBuffer(await file.arrayBuffer(), file.name);
        oggBytes = await renderMultiTrackAndEncodeOgg(
          [
            {
              id: 't1',
              name: 'Custom',
              muted: false,
              solo: false,
              volume: 100,
              pan: 0,
              clips: [
                {
                  id: 'c1',
                  name: file.name,
                  buffer: decoded,
                  startSec: 0,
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
                },
              ],
            },
          ],
          {
            fxRack: createDefaultFxRack(),
            masterVolumePercent: 100,
            outputChannels: 1,
            normalizePeak: false,
            autoCrossfade: false,
          }
        );
      }

      await saveAssetEdit(fullPath, oggBytes, { markStatus: 'completed', mimeType: 'audio/ogg' });
      const currentDef = registry[selectedEvent];
      if (currentDef) {
        setRegistry((prev) => ({
          ...prev,
          [selectedEvent]: {
            ...currentDef,
            sounds: [...currentDef.sounds, { name: relId, volume: 1, pitch: 1, weight: 1 }],
          },
        }));
      }
      pushToast(`Added custom Ogg Vorbis variation "${relId}". Click Save to update sounds.json.`, 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to encode custom audio', 'error');
    } finally {
      setUploadingCustom(false);
    }
  };

  const handleBrowserAssign = async (payload: {
    mode: SoundAssignMode;
    soundId: string;
    sourceAssetPath: string;
    replaceVanilla: boolean;
    openInStudio: boolean;
  }) => {
    if (!selectedEvent) return;
    const def = registry[selectedEvent];
    if (!def) return;

    if (payload.mode === 'link') {
      setRegistry((prev) => ({
        ...prev,
        [selectedEvent]: {
          ...prev[selectedEvent],
          sounds: [...prev[selectedEvent].sounds, { name: payload.soundId, volume: 1, pitch: 1, weight: 1 }],
        },
      }));
      pushToast(`Linked "${payload.soundId}". Click Save to persist sounds.json.`, 'success');
      return;
    }

    const srcBin = await readAssetData(payload.sourceAssetPath);
    if (!srcBin) {
      pushToast(`Source sound not loaded: ${payload.sourceAssetPath}`, 'error');
      return;
    }
    const targetPath = `assets/minecraft/sounds/${payload.soundId.replace(/^minecraft:/, '')}.ogg`;
    await saveAssetEdit(targetPath, srcBin.data.slice(0), { mimeType: 'audio/ogg', markStatus: 'wip' });

    const nextRegistry: Record<string, SoundEventDef> = {
      ...registry,
      [selectedEvent]: {
        ...def,
        ...(payload.replaceVanilla ? { replace: true } : {}),
        sounds: [...def.sounds, { name: payload.soundId, volume: 1, pitch: 1, weight: 1 }],
      },
    };
    setRegistry(nextRegistry);
    const out = JSON.stringify(nextRegistry, null, 2);
    await saveAssetEdit(path, out, { mimeType: 'application/json' });
    savedSnapRef.current = { raw: out, pretty: out };
    setRawText(out);
    refreshTextValidation(path, out);
    pushToast(`Copied to isolated sound "${payload.soundId}".`, 'success');
    if (payload.openInStudio) {
      setActivePath(targetPath);
    }
  };

  const handleQuickForkEntry = async (entryName: string) => {
    if (!selectedEvent) return;
    const srcPath = `assets/minecraft/sounds/${entryName.replace(/^minecraft:/, '')}.ogg`;
    const bin = await readAssetData(srcPath);
    if (!bin) {
      pushToast(`Source sound not loaded: ${srcPath}`, 'warning');
      return;
    }
    const forkId = suggestForkSoundId(selectedEvent, entryName);
    const targetPath = `assets/minecraft/sounds/${forkId}.ogg`;
    await saveAssetEdit(targetPath, bin.data.slice(0), { mimeType: 'audio/ogg', markStatus: 'wip' });
    const current = registry[selectedEvent];
    if (current) {
      const nextSounds = current.sounds.map((s) => {
        const sObj: SoundEntry = typeof s === 'string' ? { name: s } : s;
        return sObj.name === entryName ? { ...sObj, name: forkId } : s;
      });
      const nextRegistry = { ...registry, [selectedEvent]: { ...current, sounds: nextSounds } };
      setRegistry(nextRegistry);
      const out = JSON.stringify(nextRegistry, null, 2);
      await saveAssetEdit(path, out, { mimeType: 'application/json' });
      savedSnapRef.current = { raw: out, pretty: out };
      setRawText(out);
      pushToast(`Forked "${entryName}" → "${forkId}". Original left untouched.`, 'success');
    }
  };

  if (missing && Object.keys(registry).length === 0) {
    return (
      <EmptyState
        title="sounds.json not loaded"
        message="Load your .minecraft/assets/ folder to browse vanilla sound events, or create an empty sounds.json override."
        actions={[
          {
            label: 'Create Empty sounds.json',
            variant: 'primary',
            onClick: () => {
              setMissing(false);
              setRegistry({});
              setRawText('{}');
            },
          },
        ]}
      />
    );
  }

  const currentDef = selectedEvent ? registry[selectedEvent] : null;
  const isSilenced = Boolean(currentDef && currentDef.replace && currentDef.sounds.length === 0);

  const updateCurrentDef = (patch: Partial<SoundEventDef>) => {
    if (!selectedEvent) return;
    setRegistry((prev) => ({
      ...prev,
      [selectedEvent]: { ...prev[selectedEvent], ...patch },
    }));
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-[var(--bg-app)]">
      <input
        ref={customOggInputRef}
        type="file"
        accept={SUPPORTED_AUDIO_VIDEO_ACCEPT}
        className="hidden"
        onChange={handleUploadCustomVariation}
      />

      <div className="h-9 px-2.5 shrink-0 flex items-center justify-between gap-2 bg-[var(--bg-panel)] border-b border-[var(--border)]">
        <span className="font-mono-tech text-[11px] text-[var(--text-secondary)]">
          sounds.json — {Object.keys(registry).length} events
        </span>
        <div className="flex items-center gap-1.5 shrink-0">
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
          <ToolButton
            size="xs"
            active={rawMode}
            onClick={() => {
              if (!rawMode) setRawText(JSON.stringify(registry, null, 2));
              else {
                try {
                  setRegistry(JSON.parse(rawText));
                } catch {
                  pushToast('Invalid JSON — stay in Raw mode to fix.', 'error');
                  return;
                }
              }
              setRawMode((v) => !v);
            }}
          >
            <PixelIcon name="code" size={16} />
            Raw JSON
          </ToolButton>
          <ToolButton size="xs" variant="primary" onClick={() => void handleSave()}>
            <PixelIcon name="save" size={16} />
            Save
          </ToolButton>
        </div>
      </div>

      {rawMode ? (
        <textarea
          value={rawText}
          onChange={(e) => setRawText(e.target.value)}
          spellCheck={false}
          className="flex-1 w-full p-3 font-mono-tech text-xs bg-[var(--bg-canvas)] text-[var(--text-primary)] outline-none resize-none"
        />
      ) : (
        <div className="flex-1 min-h-0 flex">
          {/* Event List */}
          <div
            style={{ width: eventListSplit.size }}
            className="shrink-0 border-r border-[var(--border)] bg-[var(--bg-panel)] flex flex-col"
          >
            <div className="p-2 border-b border-[var(--border)] flex flex-col gap-1.5">
              <input
                type="text"
                placeholder="Search sound event..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="h-7 px-2 text-[11px] bg-[var(--bg-canvas)] border border-[var(--border)] rounded-[2px] outline-none"
              />
              <div className="flex gap-1">
                <input
                  type="text"
                  placeholder="new.event.name"
                  value={newEventName}
                  onChange={(e) => setNewEventName(e.target.value)}
                  className="flex-1 min-w-0 h-6 px-1.5 font-mono-tech text-[10px] bg-[var(--bg-canvas)] border border-[var(--border)] rounded-[2px] outline-none"
                />
                <ToolButton
                  size="xs"
                  onClick={() => {
                    const name = newEventName.trim();
                    if (!name) return;
                    setRegistry((prev) => ({ ...prev, [name]: { sounds: [] } }));
                    setSelectedEvent(name);
                    setNewEventName('');
                  }}
                >
                  <PixelIcon name="plus" size={16} />
                </ToolButton>
              </div>
            </div>
            <div className="flex-1 overflow-auto divide-y divide-[var(--border)]">
              {filteredEvents.slice(0, 400).map((key) => {
                const def = registry[key];
                const muted = Boolean(def?.replace && def?.sounds?.length === 0);
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setSelectedEvent(key)}
                    className={`w-full px-2.5 py-1.5 flex items-center justify-between gap-2 text-left font-mono-tech text-[11px] cursor-pointer ${
                      selectedEvent === key
                        ? 'bg-[var(--accent-muted)] text-[var(--accent)]'
                        : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                    }`}
                  >
                    <span className="truncate">{key}</span>
                    {muted ? (
                      <span className="text-[9px] text-[var(--danger)] shrink-0">MUTED</span>
                    ) : (
                      <span className="text-[9px] text-[var(--text-muted)] shrink-0">
                        {def?.sounds?.length ?? 0}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          <div
            onPointerDown={eventListSplit.handlePointerDown}
            data-dragging={eventListSplit.dragging}
            className="dock-splitter-col"
          />

          {/* Event Detail */}
          <div className="flex-1 min-w-0 overflow-auto p-4 bg-[var(--bg-canvas)]">
            {!selectedEvent || !currentDef ? (
              <div className="text-xs text-[var(--text-muted)]">Select a sound event.</div>
            ) : (
              <div className="max-w-2xl flex flex-col gap-4">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] pb-2">
                  <span className="font-mono-tech text-sm font-semibold text-[var(--text-primary)]">
                    {selectedEvent}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <ToolButton
                      size="xs"
                      active={isSilenced}
                      onClick={() => updateCurrentDef({ replace: true, sounds: [] })}
                      title="Replace vanilla sounds with silence"
                    >
                      Mute / Silence Event
                    </ToolButton>
                    <ToolButton
                      size="xs"
                      variant="danger"
                      onClick={() => {
                        setRegistry((prev) => {
                          const next = { ...prev };
                          delete next[selectedEvent];
                          return next;
                        });
                        setSelectedEvent(null);
                      }}
                    >
                      Delete Event
                    </ToolButton>
                  </div>
                </div>

                <label className="flex flex-col gap-1">
                  <span className="inspector-heading">Subtitle Key</span>
                  <input
                    type="text"
                    value={currentDef.subtitle ?? ''}
                    onChange={(e) => updateCurrentDef({ subtitle: e.target.value || undefined })}
                    placeholder="subtitles.entity.creeper.primed"
                    className="h-7 px-2 font-mono-tech text-xs bg-[var(--bg-elevated)] border border-[var(--border)] rounded-[2px]"
                  />
                </label>

                <ToggleSwitch
                  checked={Boolean(currentDef.replace)}
                  onChange={(v) => updateCurrentDef({ replace: v })}
                  label='Replace all vanilla variations ("replace": true)'
                />

                <div className="flex flex-col gap-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inspector-heading">Variations ({currentDef.sounds.length})</span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <ToolButton
                        size="xs"
                        variant="primary"
                        onClick={() => {
                          setBrowserInitialId(undefined);
                          setShowSoundBrowser(true);
                        }}
                      >
                        <PixelIcon name="search" size={16} />
                        Browse Minecraft Sounds
                      </ToolButton>
                      <ToolButton
                        size="xs"
                        disabled={uploadingCustom}
                        onClick={() => customOggInputRef.current?.click()}
                      >
                        <PixelIcon name="upload" size={16} />
                        {uploadingCustom ? 'Encoding...' : 'Add Audio / Video'}
                      </ToolButton>
                      <ToolButton
                        size="xs"
                        onClick={() => {
                          const fallbackName = availableOggs[0] ?? 'custom/sound';
                          updateCurrentDef({
                            sounds: [...currentDef.sounds, { name: fallbackName, volume: 1, pitch: 1, weight: 1 }],
                          });
                        }}
                      >
                        <PixelIcon name="plus" size={16} />
                        Blank Entry
                      </ToolButton>
                    </div>
                  </div>

                  {isSilenced && (
                    <div className="p-3 bg-[var(--bg-panel)] border border-[var(--danger)]/40 text-[11px] text-[var(--text-secondary)]">
                      This event is silenced (<span className="font-mono-tech">replace: true, sounds: []</span>). Click Save to mute it in-game.
                    </div>
                  )}

                  {currentDef.sounds.map((raw, idx) => {
                    const entry: SoundEntry = typeof raw === 'string' ? { name: raw } : raw;
                    const patchEntry = (p: Partial<SoundEntry>) => {
                      const next = [...currentDef.sounds];
                      next[idx] = { ...entry, ...p };
                      updateCurrentDef({ sounds: next });
                    };
                    const assetPath = `assets/minecraft/sounds/${entry.name.replace(/^minecraft:/, '')}.ogg`;
                    const isCustomFork = entry.name.includes('_custom') || entry.name.startsWith('custom/');
                    return (
                      <div key={idx} className="p-3 bg-[var(--bg-panel)] border border-[var(--border)] flex flex-col gap-2">
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`px-1 py-0.5 font-mono-tech text-[9px] border shrink-0 ${
                              isCustomFork
                                ? 'border-[var(--accent)]/50 text-[var(--accent)] bg-[var(--accent-muted)]'
                                : 'border-[var(--border)] text-[var(--text-muted)] bg-[var(--bg-elevated)]'
                            }`}
                            title={
                              isCustomFork
                                ? 'Isolated custom sound copy'
                                : 'Shared link to existing Minecraft sound'
                            }
                          >
                            {isCustomFork ? 'Copy' : 'Linked'}
                          </span>
                          <input
                            list="packitup-ogg-list"
                            value={entry.name}
                            onChange={(e) => patchEntry({ name: e.target.value })}
                            className="flex-1 min-w-0 h-7 px-2 font-mono-tech text-xs bg-[var(--bg-canvas)] border border-[var(--border)] rounded-[2px]"
                          />
                          <ToolButton size="xs" title="Play preview" onClick={() => void previewSound(entry.name)}>
                            <PixelIcon name="play" size={16} />
                          </ToolButton>
                          {!isCustomFork && (
                            <ToolButton
                              size="xs"
                              variant="ghost"
                              title="Fork as separate copy for this mob/event only"
                              onClick={() => void handleQuickForkEntry(entry.name)}
                            >
                              <PixelIcon name="copy" size={16} />
                            </ToolButton>
                          )}
                          <ToolButton
                            size="xs"
                            variant="ghost"
                            title={`Open ${assetPath} in Audio Studio`}
                            onClick={() => setActivePath(assetPath)}
                          >
                            <PixelIcon name="external" size={16} />
                          </ToolButton>
                          <ToolButton
                            size="xs"
                            variant="ghost"
                            onClick={() => {
                              const next = currentDef.sounds.filter((_, i) => i !== idx);
                              updateCurrentDef({ sounds: next });
                            }}
                          >
                            <PixelIcon name="trash" size={16} />
                          </ToolButton>
                        </div>
                        <div className="grid grid-cols-3 gap-3">
                          <PrecisionSlider label="Vol" value={entry.volume ?? 1} min={0} max={2} step={0.05} labelWidth="w-8" onChange={(v) => patchEntry({ volume: v })} />
                          <PrecisionSlider label="Pitch" value={entry.pitch ?? 1} min={0.5} max={2} step={0.05} labelWidth="w-9" onChange={(v) => patchEntry({ pitch: v })} />
                          <PrecisionSlider label="Weight" value={entry.weight ?? 1} min={1} max={10} step={1} labelWidth="w-11" onChange={(v) => patchEntry({ weight: v })} />
                        </div>
                      </div>
                    );
                  })}
                  <datalist id="packitup-ogg-list">
                    {availableOggs.slice(0, 500).map((o) => (
                      <option key={o} value={o} />
                    ))}
                  </datalist>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
      {showSoundBrowser && selectedEvent && (
        <SoundBrowserModal
          eventName={selectedEvent}
          initialSoundId={browserInitialId}
          onAssign={handleBrowserAssign}
          onClose={() => setShowSoundBrowser(false)}
        />
      )}
    </div>
  );
};
