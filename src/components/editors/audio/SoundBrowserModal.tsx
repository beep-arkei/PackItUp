import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useProject } from '../../../state/ProjectContext';
import { assetPathToSoundId, suggestForkSoundId } from '../../../core/oggInspector';
import { PixelIcon } from '../../ui/PixelIcon';
import { ToolButton } from '../../ui/ToolButton';
import { ToggleSwitch } from '../../ui/ToggleSwitch';

export type SoundAssignMode = 'link' | 'fork';

interface SoundBrowserModalProps {
  eventName: string;
  initialSoundId?: string;
  onAssign: (payload: {
    mode: SoundAssignMode;
    soundId: string;
    sourceAssetPath: string;
    replaceVanilla: boolean;
    openInStudio: boolean;
  }) => Promise<void>;
  onClose: () => void;
}

const DOMAIN_FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'Mobs / Entities', label: 'Mobs' },
  { id: 'Environment / Weather', label: 'Weather' },
  { id: 'Blocks & World', label: 'Blocks' },
  { id: 'Items, Player & UI', label: 'UI / Player' },
  { id: 'Music & Discs', label: 'Music' },
];

export const SoundBrowserModal: React.FC<SoundBrowserModalProps> = ({
  eventName,
  initialSoundId,
  onAssign,
  onClose,
}) => {
  const { assets, readAssetData, pushToast } = useProject();
  const [search, setSearch] = useState('');
  const [domainFilter, setDomainFilter] = useState('all');
  const [assignMode, setAssignMode] = useState<SoundAssignMode>('link');
  const [forkTargetId, setForkTargetId] = useState('');
  const [replaceVanilla, setReplaceVanilla] = useState(false);
  const [playingPath, setPlayingPath] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const audioAssets = useMemo(
    () => assets.filter((a) => a.tags.mediaType === 'audio').sort((a, b) => a.path.localeCompare(b.path)),
    [assets]
  );

  const [selectedPath, setSelectedPath] = useState<string | null>(() => {
    if (initialSoundId) {
      const target = `assets/minecraft/sounds/${initialSoundId.replace(/^minecraft:/, '')}.ogg`;
      if (audioAssets.some((a) => a.path === target)) return target;
    }
    return audioAssets[0]?.path ?? null;
  });

  useEffect(() => {
    if (!selectedPath) return;
    setForkTargetId(suggestForkSoundId(eventName, assetPathToSoundId(selectedPath)));
  }, [selectedPath, eventName]);

  useEffect(() => {
    return () => {
      audioRef.current?.pause();
      audioRef.current = null;
    };
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return audioAssets
      .filter((a) => {
        if (domainFilter !== 'all' && a.tags.domain !== domainFilter) return false;
        if (q && !a.path.toLowerCase().includes(q) && !a.tags.subject.toLowerCase().includes(q)) {
          return false;
        }
        return true;
      })
      .slice(0, 200);
  }, [audioAssets, search, domainFilter]);

  const togglePlay = async (assetPath: string) => {
    if (playingPath === assetPath) {
      audioRef.current?.pause();
      setPlayingPath(null);
      return;
    }
    const bin = await readAssetData(assetPath);
    if (!bin) {
      pushToast(`Sound file not loaded: ${assetPath}`, 'warning');
      return;
    }
    audioRef.current?.pause();
    const url = URL.createObjectURL(new Blob([bin.data.slice()], { type: 'audio/ogg' }));
    const a = new Audio(url);
    audioRef.current = a;
    setPlayingPath(assetPath);
    a.onended = () => {
      URL.revokeObjectURL(url);
      setPlayingPath((p) => (p === assetPath ? null : p));
    };
    await a.play().catch(() => setPlayingPath(null));
  };

  const handleConfirm = async (openInStudio: boolean) => {
    if (!selectedPath) return;
    const chosenId = assignMode === 'fork' ? forkTargetId.trim().replace(/\.ogg$/i, '') : assetPathToSoundId(selectedPath);
    if (!chosenId) {
      pushToast('Enter a valid target sound ID.', 'warning');
      return;
    }
    setBusy(true);
    try {
      await onAssign({
        mode: assignMode,
        soundId: chosenId,
        sourceAssetPath: selectedPath,
        replaceVanilla,
        openInStudio,
      });
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
      <div className="w-[740px] max-w-full max-h-[88vh] bg-[var(--bg-panel)] border border-[var(--border-strong)] rounded-[2px] flex flex-col overflow-hidden">
        <div className="h-10 px-4 shrink-0 flex items-center justify-between bg-[var(--bg-app)] border-b border-[var(--border)]">
          <div className="flex items-center gap-2 min-w-0">
            <h2 className="text-xs font-semibold text-[var(--text-primary)]">Browse Minecraft Sounds</h2>
            <span className="font-mono-tech text-[10px] text-[var(--accent)] truncate">{eventName}</span>
          </div>
          <ToolButton variant="ghost" size="xs" onClick={onClose}>
            <PixelIcon name="close" size={16} />
          </ToolButton>
        </div>

        {/* Search + Domain Filters */}
        <div className="p-2.5 shrink-0 border-b border-[var(--border)] flex flex-wrap items-center gap-2 bg-[var(--bg-elevated)]">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search mob, weather, block, or sound name..."
            className="flex-1 min-w-[200px] h-7 px-2 text-xs bg-[var(--bg-canvas)] border border-[var(--border)] rounded-[2px] outline-none focus:border-[var(--accent)]"
          />
          <div className="flex flex-wrap items-center gap-1">
            {DOMAIN_FILTERS.map((d) => (
              <ToolButton
                key={d.id}
                size="xs"
                active={domainFilter === d.id}
                onClick={() => setDomainFilter(d.id)}
              >
                {d.label}
              </ToolButton>
            ))}
          </div>
        </div>

        {/* Scrollable Sound List */}
        <div className="flex-1 min-h-[220px] overflow-y-auto divide-y divide-[var(--border)]/60 bg-[var(--bg-canvas)]">
          {filtered.length === 0 ? (
            <div className="p-6 text-center text-xs text-[var(--text-muted)]">
              {audioAssets.length === 0
                ? 'No sounds loaded. Load your .minecraft/assets/ folder first.'
                : 'No matching sounds found.'}
            </div>
          ) : (
            filtered.map((a) => {
              const id = assetPathToSoundId(a.path);
              const isSel = selectedPath === a.path;
              const isPlaying = playingPath === a.path;
              return (
                <div
                  key={a.path}
                  onClick={() => setSelectedPath(a.path)}
                  className={`h-8 px-2.5 flex items-center gap-2 cursor-pointer text-[11px] ${
                    isSel
                      ? 'bg-[var(--accent-muted)] text-[var(--text-primary)]'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      void togglePlay(a.path);
                    }}
                    className="w-6 h-6 shrink-0 flex items-center justify-center border border-[var(--border)] bg-[var(--bg-panel)] hover:border-[var(--accent)] cursor-pointer"
                    title={isPlaying ? 'Pause' : 'Play preview'}
                  >
                    <PixelIcon name={isPlaying ? 'pause' : 'play'} size={16} />
                  </button>
                  <span className="flex-1 min-w-0 font-mono-tech truncate">{id}</span>
                  <span className="font-mono-tech text-[9px] text-[var(--text-muted)] shrink-0">
                    {a.tags.domain}
                  </span>
                </div>
              );
            })
          )}
        </div>

        {/* Explicit Two-Mode Assignment Panel */}
        <div className="p-3 shrink-0 bg-[var(--bg-panel)] border-t border-[var(--border)] flex flex-col gap-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setAssignMode('link')}
              className={`p-2.5 text-left border rounded-[2px] cursor-pointer ${
                assignMode === 'link'
                  ? 'border-[var(--accent)] bg-[var(--accent-muted)]'
                  : 'border-[var(--border)] bg-[var(--bg-elevated)] hover:border-[var(--border-strong)]'
              }`}
            >
              <div className="text-[11px] font-semibold text-[var(--text-primary)]">
                Link to Existing Sound (Shared)
              </div>
              <div className="text-[10px] text-[var(--text-muted)] mt-0.5">
                References the original file directly with zero duplication. Editing it affects every event using it.
              </div>
            </button>

            <button
              type="button"
              onClick={() => setAssignMode('fork')}
              className={`p-2.5 text-left border rounded-[2px] cursor-pointer ${
                assignMode === 'fork'
                  ? 'border-[var(--accent)] bg-[var(--accent-muted)]'
                  : 'border-[var(--border)] bg-[var(--bg-elevated)] hover:border-[var(--border-strong)]'
              }`}
            >
              <div className="text-[11px] font-semibold text-[var(--text-primary)]">
                Copy as Separate Sound (Fork)
              </div>
              <div className="text-[10px] text-[var(--text-muted)] mt-0.5">
                Duplicates the .ogg into an isolated file strictly for this mob/event so edits never alter the original.
              </div>
            </button>
          </div>

          {assignMode === 'fork' && (
            <div className="flex flex-wrap items-center gap-3">
              <label className="flex-1 min-w-[240px] flex items-center gap-1.5 text-[10px] font-mono-tech text-[var(--text-muted)]">
                <span>sounds/</span>
                <input
                  type="text"
                  value={forkTargetId}
                  onChange={(e) => setForkTargetId(e.target.value)}
                  className="flex-1 h-7 px-2 text-xs text-[var(--text-primary)] bg-[var(--bg-canvas)] border border-[var(--border)] rounded-[2px]"
                />
                <span>.ogg</span>
              </label>
              <ToggleSwitch
                checked={replaceVanilla}
                onChange={setReplaceVanilla}
                label='"replace": true'
              />
            </div>
          )}

          <div className="flex items-center justify-end gap-1.5">
            <ToolButton size="sm" variant="ghost" onClick={onClose}>
              Cancel
            </ToolButton>
            {assignMode === 'fork' && (
              <ToolButton
                size="sm"
                disabled={!selectedPath || busy}
                onClick={() => void handleConfirm(true)}
              >
                <PixelIcon name="waveform" size={16} />
                Copy &amp; Open in Audio Studio
              </ToolButton>
            )}
            <ToolButton
              size="sm"
              variant="primary"
              disabled={!selectedPath || busy}
              onClick={() => void handleConfirm(false)}
            >
              {assignMode === 'link' ? 'Link Sound' : 'Copy & Register'}
            </ToolButton>
          </div>
        </div>
      </div>
    </div>
  );
};
