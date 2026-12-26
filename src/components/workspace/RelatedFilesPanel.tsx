import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useProject } from '../../state/ProjectContext';
import {
  collectDirectJsonReferences,
  findRelatedAssets,
  type DirectJsonRefs,
  type RelatedFileGroup,
  type RelatedFileItem,
} from '../../core/relatedAssets';
import { PixelIcon } from '../ui/PixelIcon';

type FilterTab = 'all' | RelatedFileGroup;

const GROUP_LABELS: Record<RelatedFileGroup, string> = {
  textures: 'Textures',
  models: 'Models & Blockstates',
  audio: 'Audio & Sounds',
  other: 'Metadata & Other',
};

const STATUS_DOT: Record<string, string> = {
  completed: 'var(--status-completed)',
  wip: 'var(--status-wip)',
  ignored: 'var(--status-ignored)',
  vanilla: 'var(--status-vanilla)',
};

const RelatedTextureThumb: React.FC<{ path: string }> = ({ path }) => {
  const { readAssetData } = useProject();
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    let objUrl: string | null = null;
    void readAssetData(path).then((bin) => {
      if (!active || !bin) return;
      objUrl = URL.createObjectURL(new Blob([bin.data.slice()], { type: bin.mimeType || 'image/png' }));
      setUrl(objUrl);
    });
    return () => {
      active = false;
      if (objUrl) URL.revokeObjectURL(objUrl);
    };
  }, [path, readAssetData]);

  return (
    <span className="w-5 h-5 shrink-0 flex items-center justify-center checkerboard border border-[var(--border)] rounded-[2px] overflow-hidden">
      {url ? (
        <img src={url} alt="" className="w-full h-full object-contain pixelated" />
      ) : (
        <PixelIcon name="image" size={16} className="scale-75 text-[var(--text-muted)]" />
      )}
    </span>
  );
};

export const RelatedFilesPanel: React.FC<{ activePath: string }> = ({ activePath }) => {
  const { assets, readAssetData, setActivePath, pushToast } = useProject();
  const [refs, setRefs] = useState<DirectJsonRefs | undefined>(undefined);
  const [filter, setFilter] = useState<FilterTab>('all');
  const [playingPath, setPlayingPath] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioUrlRef = useRef<string | null>(null);

  // Stop any playing sound on unmount or asset change
  useEffect(() => {
    return () => {
      audioRef.current?.pause();
      if (audioUrlRef.current) {
        URL.revokeObjectURL(audioUrlRef.current);
        audioUrlRef.current = null;
      }
      setPlayingPath(null);
    };
  }, [activePath]);

  // Parse direct JSON references for models, item definitions, and blockstates
  useEffect(() => {
    let cancelled = false;
    const lower = activePath.toLowerCase();
    if (
      (lower.includes('/models/') || lower.includes('/items/') || lower.includes('/blockstates/')) &&
      lower.endsWith('.json')
    ) {
      setRefs(undefined);
      void collectDirectJsonReferences(activePath, readAssetData).then((res) => {
        if (!cancelled) setRefs(res);
      });
    } else {
      setRefs(undefined);
    }
    return () => {
      cancelled = true;
    };
  }, [activePath, readAssetData]);

  const related = useMemo<RelatedFileItem[]>(
    () => findRelatedAssets(activePath, assets, refs),
    [activePath, assets, refs]
  );

  const counts = useMemo(() => {
    const c = { all: related.length, textures: 0, models: 0, audio: 0, other: 0 };
    for (const item of related) c[item.group]++;
    return c;
  }, [related]);

  const filtered = useMemo(
    () => (filter === 'all' ? related : related.filter((r) => r.group === filter)),
    [related, filter]
  );

  const grouped = useMemo(() => {
    const order: RelatedFileGroup[] = ['textures', 'models', 'audio', 'other'];
    return order
      .map((grp) => ({ grp, items: filtered.filter((i) => i.group === grp) }))
      .filter((g) => g.items.length > 0);
  }, [filtered]);

  const togglePlayAudio = async (e: React.MouseEvent, soundPath: string) => {
    e.stopPropagation();
    if (playingPath === soundPath) {
      audioRef.current?.pause();
      setPlayingPath(null);
      return;
    }

    audioRef.current?.pause();
    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current);
      audioUrlRef.current = null;
    }

    const bin = await readAssetData(soundPath);
    if (!bin) {
      pushToast('Sound file could not be loaded (check .minecraft/assets/).', 'warning');
      return;
    }
    const url = URL.createObjectURL(
      new Blob([bin.data.slice()], { type: bin.mimeType || 'audio/ogg' })
    );
    audioUrlRef.current = url;
    const audio = new Audio(url);
    audioRef.current = audio;
    audio.onended = () => setPlayingPath(null);
    audio.onerror = () => {
      setPlayingPath(null);
      pushToast('Could not play this audio file.', 'error');
    };
    setPlayingPath(soundPath);
    void audio.play().catch(() => {
      setPlayingPath(null);
    });
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-[var(--bg-panel)]">
      {/* Filter Pills */}
      <div className="px-2 py-1.5 shrink-0 flex flex-wrap items-center gap-1 border-b border-[var(--border)] bg-[#141417]">
        {(
          [
            ['all', `All ${counts.all}`],
            ['textures', `Tex ${counts.textures}`],
            ['models', `Model ${counts.models}`],
            ['audio', `Audio ${counts.audio}`],
          ] as [FilterTab, string][]
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setFilter(id)}
            className={`h-5 px-1.5 font-mono-tech text-[9px] uppercase rounded-[2px] border cursor-pointer ${
              filter === id
                ? 'bg-[var(--accent-muted)] border-[var(--accent)] text-[var(--accent)]'
                : 'bg-[var(--bg-elevated)] border-[var(--border)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Grouped List */}
      <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden p-1.5 flex flex-col gap-2">
        {grouped.length === 0 ? (
          <div className="p-3 text-center text-[11px] text-[var(--text-muted)]">
            {related.length === 0
              ? 'No related textures, models, or sounds found in the loaded pack.'
              : 'No related files match this filter.'}
          </div>
        ) : (
          grouped.map(({ grp, items }) => (
            <div key={grp} className="flex flex-col gap-0.5">
              <div className="px-1 py-0.5 flex items-center justify-between text-[9px] font-mono-tech uppercase tracking-wider text-[var(--text-muted)]">
                <span>{GROUP_LABELS[grp]}</span>
                <span>{items.length}</span>
              </div>
              {items.map((item) => {
                const fileName = item.entry.path.split('/').pop() ?? item.entry.path;
                const isPlaying = playingPath === item.entry.path;
                return (
                  <button
                    key={item.entry.path}
                    type="button"
                    onClick={() => setActivePath(item.entry.path)}
                    title={item.entry.path}
                    className="w-full px-1.5 py-1 flex items-center gap-1.5 text-left rounded-[2px] hover:bg-[var(--bg-hover)] border border-transparent hover:border-[var(--border)] cursor-pointer group min-w-0"
                  >
                    {grp === 'textures' ? (
                      <RelatedTextureThumb path={item.entry.path} />
                    ) : grp === 'audio' ? (
                      <span
                        role="button"
                        tabIndex={0}
                        onClick={(e) => void togglePlayAudio(e, item.entry.path)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            void togglePlayAudio(e as unknown as React.MouseEvent, item.entry.path);
                          }
                        }}
                        title={isPlaying ? 'Stop preview' : 'Play preview'}
                        className={`w-5 h-5 shrink-0 flex items-center justify-center rounded-[2px] border ${
                          isPlaying
                            ? 'bg-[var(--accent)] text-[var(--accent-text)] border-[var(--accent)]'
                            : 'bg-[var(--bg-elevated)] text-[var(--text-secondary)] border-[var(--border)] hover:text-[var(--accent)]'
                        }`}
                      >
                        <PixelIcon name={isPlaying ? 'pause' : 'play'} size={16} className="scale-75" />
                      </span>
                    ) : (
                      <span className="w-5 h-5 shrink-0 flex items-center justify-center bg-[var(--bg-elevated)] border border-[var(--border)] rounded-[2px] text-[var(--text-muted)]">
                        <PixelIcon
                          name={grp === 'models' ? 'cube' : 'file'}
                          size={16}
                          className="scale-75"
                        />
                      </span>
                    )}

                    <div className="flex-1 min-w-0 flex flex-col">
                      <span className="font-mono-tech text-[10px] text-[var(--text-primary)] truncate group-hover:text-[var(--accent)]">
                        {fileName}
                      </span>
                      <span className="text-[9px] text-[var(--text-muted)] truncate">
                        {item.relation}
                      </span>
                    </div>

                    <span
                      className="w-1.5 h-1.5 rounded-[1px] shrink-0"
                      style={{ backgroundColor: STATUS_DOT[item.entry.status] ?? 'var(--status-vanilla)' }}
                      title={item.entry.status}
                    />
                  </button>
                );
              })}
            </div>
          ))
        )}
      </div>
    </div>
  );
};
