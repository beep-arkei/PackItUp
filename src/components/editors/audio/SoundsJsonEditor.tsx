import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useProject } from '../../../state/ProjectContext';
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
  const { assets, readAssetData, saveAssetEdit, pushToast } = useProject();
  const [registry, setRegistry] = useState<Record<string, SoundEventDef>>({});
  const [rawMode, setRawMode] = useState(false);
  const [rawText, setRawText] = useState('{}');
  const [search, setSearch] = useState('');
  const [selectedEvent, setSelectedEvent] = useState<string | null>(null);
  const [newEventName, setNewEventName] = useState('');
  const [missing, setMissing] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);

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
    void readAssetData(path).then((bin) => {
      if (!bin) {
        setMissing(true);
        return;
      }
      const text = new TextDecoder().decode(bin.data);
      setRawText(text);
      try {
        const parsed = JSON.parse(text) as Record<string, SoundEventDef>;
        setRegistry(parsed);
        const first = Object.keys(parsed)[0] ?? null;
        setSelectedEvent(first);
      } catch {
        setRawMode(true);
      }
    });
  }, [path, readAssetData]);

  const filteredEvents = useMemo(() => {
    const q = search.toLowerCase().trim();
    return Object.keys(registry)
      .filter((k) => !q || k.toLowerCase().includes(q))
      .sort();
  }, [registry, search]);

  const handleSave = async () => {
    const out = rawMode ? rawText : JSON.stringify(registry, null, 2);
    try {
      JSON.parse(out);
    } catch {
      pushToast('Invalid JSON syntax — fix errors before saving.', 'error');
      return;
    }
    await saveAssetEdit(path, out, { mimeType: 'application/json' });
    setRawText(out);
    pushToast('Saved sounds.json.', 'success');
  };

  const previewSound = async (soundId: string) => {
    const fullPath = `assets/minecraft/sounds/${soundId.replace(/^minecraft:/, '')}.ogg`;
    const bin = await readAssetData(fullPath);
    if (!bin) {
      pushToast(`Sound file not loaded: ${fullPath}`, 'warning');
      return;
    }
    audioRef.current?.pause();
    const url = URL.createObjectURL(new Blob([bin.data], { type: 'audio/ogg' }));
    const a = new Audio(url);
    audioRef.current = a;
    a.onended = () => URL.revokeObjectURL(url);
    await a.play().catch(() => undefined);
  };

  if (missing && Object.keys(registry).length === 0) {
    return (
      <EmptyState
        title="sounds.json not loaded"
        message="Load a Minecraft .jar or create an empty sounds.json registry."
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

  const updateCurrentDef = (patch: Partial<SoundEventDef>) => {
    if (!selectedEvent) return;
    setRegistry((prev) => ({
      ...prev,
      [selectedEvent]: { ...prev[selectedEvent], ...patch },
    }));
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-[var(--bg-app)]">
      <div className="h-9 px-2.5 shrink-0 flex items-center justify-between bg-[var(--bg-panel)] border-b border-[var(--border)]">
        <span className="font-mono-tech text-[11px] text-[var(--text-secondary)]">
          sounds.json — {Object.keys(registry).length} events
        </span>
        <div className="flex items-center gap-1.5">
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
          <div className="w-[260px] shrink-0 border-r border-[var(--border)] bg-[var(--bg-panel)] flex flex-col">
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
              {filteredEvents.slice(0, 250).map((key) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setSelectedEvent(key)}
                  className={`w-full px-2.5 py-1.5 text-left font-mono-tech text-[11px] truncate cursor-pointer ${
                    selectedEvent === key
                      ? 'bg-[var(--accent-muted)] text-[var(--accent)]'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                  }`}
                >
                  {key}
                </button>
              ))}
            </div>
          </div>

          {/* Event Detail */}
          <div className="flex-1 min-w-0 overflow-auto p-4 bg-[var(--bg-canvas)]">
            {!selectedEvent || !currentDef ? (
              <div className="text-xs text-[var(--text-muted)]">Select a sound event.</div>
            ) : (
              <div className="max-w-2xl flex flex-col gap-4">
                <div className="flex items-center justify-between border-b border-[var(--border)] pb-2">
                  <span className="font-mono-tech text-sm font-semibold text-[var(--text-primary)]">
                    {selectedEvent}
                  </span>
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
                  label="Replace vanilla sound variations"
                />

                <div className="flex flex-col gap-2">
                  <div className="flex items-center justify-between">
                    <span className="inspector-heading">Variations ({currentDef.sounds.length})</span>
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
                      Add Variation
                    </ToolButton>
                  </div>

                  {currentDef.sounds.map((raw, idx) => {
                    const entry: SoundEntry = typeof raw === 'string' ? { name: raw } : raw;
                    const patchEntry = (p: Partial<SoundEntry>) => {
                      const next = [...currentDef.sounds];
                      next[idx] = { ...entry, ...p };
                      updateCurrentDef({ sounds: next });
                    };
                    return (
                      <div key={idx} className="p-3 bg-[var(--bg-panel)] border border-[var(--border)] flex flex-col gap-2">
                        <div className="flex items-center gap-2">
                          <input
                            list="packitup-ogg-list"
                            value={entry.name}
                            onChange={(e) => patchEntry({ name: e.target.value })}
                            className="flex-1 h-7 px-2 font-mono-tech text-xs bg-[var(--bg-canvas)] border border-[var(--border)] rounded-[2px]"
                          />
                          <ToolButton size="xs" onClick={() => void previewSound(entry.name)}>
                            <PixelIcon name="play" size={16} />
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
                    {availableOggs.slice(0, 400).map((o) => (
                      <option key={o} value={o} />
                    ))}
                  </datalist>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
