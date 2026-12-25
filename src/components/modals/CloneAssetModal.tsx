import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useProject } from '../../state/ProjectContext';
import { rankSimilarAssets } from '../../core/cloneMatch';
import type { AssetEntry } from '../../core/types';
import { ToolButton } from '../ui/ToolButton';
import { PixelIcon } from '../ui/PixelIcon';

export type CloneActionKind = 'replace' | 'save-now' | 'insert-layer';

export interface CloneSelectionPayload {
  sourcePath: string;
  sourceVersion: 'edited' | 'vanilla';
  data: ArrayBuffer;
  mimeType: string;
  width?: number;
  height?: number;
  action: CloneActionKind;
}

interface CloneAssetModalProps {
  targetPath: string;
  onApply: (payload: CloneSelectionPayload) => Promise<void> | void;
  onClose: () => void;
}

const thumbCache = new Map<string, string>();

const TexturePreviewThumb: React.FC<{ path: string; sourceVersion: 'edited' | 'vanilla'; size?: number }> = ({
  path,
  sourceVersion,
  size = 24,
}) => {
  const { readAssetData, readVanillaAssetData, activeProject } = useProject();
  const [url, setUrl] = useState<string | null>(null);
  const key = `${activeProject?.id ?? ''}::${sourceVersion}::${path}`;

  useEffect(() => {
    const existing = thumbCache.get(key);
    if (existing) {
      setUrl(existing);
      return;
    }
    let cancelled = false;
    const reader = sourceVersion === 'vanilla' ? readVanillaAssetData : readAssetData;
    void reader(path).then((bin) => {
      if (cancelled || !bin) return;
      const u = URL.createObjectURL(new Blob([bin.data.slice()], { type: bin.mimeType || 'image/png' }));
      thumbCache.set(key, u);
      setUrl(u);
    });
    return () => {
      cancelled = true;
    };
  }, [key, path, sourceVersion, readAssetData, readVanillaAssetData]);

  if (!url) {
    return (
      <span
        className="inline-flex items-center justify-center shrink-0 bg-[var(--bg-canvas)] border border-[var(--border)] text-[var(--text-muted)]"
        style={{ width: size, height: size }}
      >
        <PixelIcon name="image" size={16} className="scale-75" />
      </span>
    );
  }
  return (
    <img
      src={url}
      alt=""
      className="shrink-0 pixelated checkerboard border border-[var(--border)] object-contain"
      style={{ width: size, height: size }}
    />
  );
};

export const CloneAssetModal: React.FC<CloneAssetModalProps> = ({
  targetPath,
  onApply,
  onClose,
}) => {
  const { assets, readAssetData, readVanillaAssetData, pushToast } = useProject();
  const { group, related, compatible } = useMemo(
    () => rankSimilarAssets(targetPath, assets, 8),
    [targetPath, assets]
  );

  const [query, setQuery] = useState('');
  const [domainFilter, setDomainFilter] = useState<string>('all');
  const [selectedPath, setSelectedPath] = useState<string | null>(
    () => related[0]?.path ?? compatible[0]?.path ?? null
  );
  const [sourceVersion, setSourceVersion] = useState<'edited' | 'vanilla'>('edited');
  const [snippet, setSnippet] = useState<string>('');
  const [previewDims, setPreviewDims] = useState<{ w: number; h: number } | null>(null);
  const [playingPath, setPlayingPath] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    return () => {
      audioRef.current?.pause();
      audioRef.current = null;
    };
  }, []);

  const domains = useMemo(() => {
    const s = new Set<string>();
    for (const a of compatible) s.add(a.tags.domain);
    return Array.from(s).sort();
  }, [compatible]);

  const filteredList = useMemo(() => {
    const q = query.trim().toLowerCase();
    return compatible.filter((a) => {
      if (domainFilter !== 'all' && a.tags.domain !== domainFilter) return false;
      if (q && !a.path.toLowerCase().includes(q) && !a.tags.subject.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [compatible, domainFilter, query]);

  const selectedAsset = useMemo(
    () => compatible.find((a) => a.path === selectedPath) ?? null,
    [compatible, selectedPath]
  );

  useEffect(() => {
    if (!selectedAsset) {
      setSnippet('');
      setPreviewDims(null);
      return;
    }
    const ver = selectedAsset.edited ? sourceVersion : 'vanilla';
    const reader = ver === 'vanilla' ? readVanillaAssetData : readAssetData;
    let cancelled = false;

    if (group === 'texture') {
      setPreviewDims(
        selectedAsset.width && selectedAsset.height
          ? { w: selectedAsset.width, h: selectedAsset.height }
          : null
      );
      setSnippet('');
    } else if (group === 'audio') {
      setSnippet('');
      setPreviewDims(null);
    } else {
      void reader(selectedAsset.path).then((bin) => {
        if (cancelled || !bin) return;
        const text = new TextDecoder().decode(bin.data);
        setSnippet(text.slice(0, 1200));
      });
    }
    return () => {
      cancelled = true;
    };
  }, [selectedAsset, sourceVersion, group, readAssetData, readVanillaAssetData]);

  const auditionAudio = async (entry: AssetEntry, e?: React.MouseEvent) => {
    e?.stopPropagation();
    if (playingPath === entry.path) {
      audioRef.current?.pause();
      setPlayingPath(null);
      return;
    }
    audioRef.current?.pause();
    const ver = entry.edited ? sourceVersion : 'vanilla';
    const bin = ver === 'vanilla' ? await readVanillaAssetData(entry.path) : await readAssetData(entry.path);
    if (!bin) {
      pushToast(`Could not load audio bytes for ${entry.path.split('/').pop()}.`, 'warning');
      return;
    }
    const url = URL.createObjectURL(new Blob([bin.data.slice()], { type: bin.mimeType || 'audio/ogg' }));
    const audio = new Audio(url);
    audioRef.current = audio;
    setPlayingPath(entry.path);
    audio.onended = () => {
      setPlayingPath(null);
      URL.revokeObjectURL(url);
    };
    audio.onerror = () => {
      setPlayingPath(null);
      URL.revokeObjectURL(url);
    };
    await audio.play().catch(() => setPlayingPath(null));
  };

  const triggerClone = async (action: CloneActionKind) => {
    if (!selectedAsset) return;
    setBusy(true);
    try {
      const ver = selectedAsset.edited ? sourceVersion : 'vanilla';
      const bin =
        ver === 'vanilla'
          ? await readVanillaAssetData(selectedAsset.path)
          : await readAssetData(selectedAsset.path);
      if (!bin) {
        pushToast(`Source asset data unavailable: ${selectedAsset.path}`, 'error');
        return;
      }
      await onApply({
        sourcePath: selectedAsset.path,
        sourceVersion: ver,
        data: bin.data.slice(0),
        mimeType: bin.mimeType,
        width: bin.width ?? selectedAsset.width,
        height: bin.height ?? selectedAsset.height,
        action,
      });
      onClose();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Clone failed', 'error');
    } finally {
      setBusy(false);
    }
  };

  const renderRow = (entry: AssetEntry) => {
    const isSel = selectedPath === entry.path;
    const fileName = entry.path.split('/').pop() ?? entry.path;
    return (
      <div
        key={entry.path}
        onClick={() => setSelectedPath(entry.path)}
        className={`h-8 px-2.5 flex items-center gap-2 text-[11px] cursor-pointer border-b border-[var(--border)]/60 ${
          isSel
            ? 'bg-[var(--accent-muted)] text-[var(--text-primary)]'
            : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
        }`}
      >
        {group === 'texture' && (
          <TexturePreviewThumb
            path={entry.path}
            sourceVersion={entry.edited ? sourceVersion : 'vanilla'}
            size={20}
          />
        )}
        {group === 'audio' && (
          <button
            type="button"
            onClick={(e) => void auditionAudio(entry, e)}
            className="w-5 h-5 shrink-0 flex items-center justify-center bg-[var(--bg-elevated)] border border-[var(--border)] rounded-[2px] hover:border-[var(--accent)] hover:text-[var(--accent)] cursor-pointer"
          >
            <PixelIcon name={playingPath === entry.path ? 'pause' : 'play'} size={16} className="scale-75" />
          </button>
        )}
        <div className="flex-1 min-w-0 flex flex-col leading-tight">
          <span className="truncate font-mono-tech text-[11px]">{fileName}</span>
          <span className="truncate text-[9px] text-[var(--text-muted)]">{entry.tags.domain}</span>
        </div>
        {entry.edited && (
          <span className="font-mono-tech text-[9px] px-1 border border-[var(--accent)]/50 text-[var(--accent)] rounded-[2px]">
            EDITED
          </span>
        )}
        {entry.width && entry.height && (
          <span className="font-mono-tech text-[9px] text-[var(--text-muted)] shrink-0">
            {entry.width}×{entry.height}
          </span>
        )}
        {group === 'audio' && (
          <span className="font-mono-tech text-[9px] text-[var(--text-muted)] shrink-0">
            {(entry.sizeBytes / 1024).toFixed(0)} KB
          </span>
        )}
      </div>
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75">
      <div className="w-[840px] max-w-[95vw] h-[600px] max-h-[90vh] flex flex-col bg-[#18181b] border border-[#2e2e33] rounded-[2px]">
        {/* Header */}
        <div className="h-10 px-4 shrink-0 flex items-center justify-between bg-[#121214] border-b border-[#2e2e33]">
          <div className="flex items-center gap-2 min-w-0">
            <h2 className="text-xs font-semibold text-[var(--text-primary)]">
              Clone from Another Minecraft File
            </h2>
            <span className="font-mono-tech text-[10px] text-[var(--text-muted)] truncate">
              → {targetPath.split('/').pop()}
            </span>
          </div>
          <ToolButton size="xs" variant="ghost" onClick={onClose}>
            <PixelIcon name="close" size={16} />
          </ToolButton>
        </div>

        {/* Search & Domain Filter */}
        <div className="p-2.5 shrink-0 flex flex-col gap-2 border-b border-[#2e2e33] bg-[#121214]">
          <div className="flex items-center gap-2">
            <div className="flex-1 flex items-center h-7 px-2 gap-1.5 bg-[#0e0e10] border border-[#2e2e33] rounded-[2px] focus-within:border-[var(--accent)]">
              <PixelIcon name="search" size={16} className="text-[var(--text-muted)] scale-90" />
              <input
                type="text"
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={`Filter ${compatible.length} compatible ${group} files...`}
                className="flex-1 min-w-0 bg-transparent text-xs outline-none placeholder:text-[var(--text-muted)]"
              />
            </div>
            {selectedAsset?.edited && (
              <div className="flex items-center gap-1 shrink-0">
                <ToolButton
                  size="xs"
                  active={sourceVersion === 'edited'}
                  onClick={() => setSourceVersion('edited')}
                >
                  Edited Version
                </ToolButton>
                <ToolButton
                  size="xs"
                  active={sourceVersion === 'vanilla'}
                  onClick={() => setSourceVersion('vanilla')}
                >
                  Vanilla Original
                </ToolButton>
              </div>
            )}
          </div>
          {domains.length > 1 && (
            <div className="flex flex-wrap gap-1">
              <ToolButton size="xs" active={domainFilter === 'all'} onClick={() => setDomainFilter('all')}>
                All ({compatible.length})
              </ToolButton>
              {domains.slice(0, 8).map((d) => (
                <ToolButton
                  key={d}
                  size="xs"
                  active={domainFilter === d}
                  onClick={() => setDomainFilter(d)}
                >
                  {d}
                </ToolButton>
              ))}
            </div>
          )}
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 flex">
          <div className="flex-1 min-w-0 overflow-auto bg-[#0e0e10]">
            {!query && domainFilter === 'all' && related.length > 0 && (
              <>
                <div className="sticky top-0 z-10 h-6 px-2.5 flex items-center bg-[#222226] border-b border-[#2e2e33] font-mono-tech text-[10px] uppercase text-[var(--accent)]">
                  Related / Similar Files
                </div>
                {related.map(renderRow)}
                <div className="sticky top-0 z-10 h-6 px-2.5 flex items-center bg-[#222226] border-y border-[#2e2e33] font-mono-tech text-[10px] uppercase text-[var(--text-muted)]">
                  All Compatible Files ({filteredList.length})
                </div>
              </>
            )}
            {filteredList.length === 0 ? (
              <div className="p-6 text-center text-xs text-[var(--text-muted)]">
                No compatible files match your filter.
              </div>
            ) : (
              filteredList.slice(0, 300).map(renderRow)
            )}
          </div>

          {/* Preview Sidebar */}
          <aside className="w-[260px] shrink-0 p-3 bg-[#18181b] border-l border-[#2e2e33] flex flex-col gap-3">
            <span className="inspector-heading">Preview</span>
            {!selectedAsset ? (
              <div className="text-[11px] text-[var(--text-muted)]">Select a file to preview.</div>
            ) : (
              <>
                <div className="font-mono-tech text-[10px] text-[var(--text-primary)] break-all">
                  {selectedAsset.path}
                </div>
                {group === 'texture' && (
                  <div className="flex flex-col items-center gap-2">
                    <div className="w-44 h-44 checkerboard border border-[#2e2e33] flex items-center justify-center p-2">
                      <TexturePreviewThumb
                        path={selectedAsset.path}
                        sourceVersion={selectedAsset.edited ? sourceVersion : 'vanilla'}
                        size={160}
                      />
                    </div>
                    {previewDims && (
                      <span className="font-mono-tech text-[10px] text-[var(--text-muted)]">
                        {previewDims.w}×{previewDims.h}px
                      </span>
                    )}
                  </div>
                )}
                {group === 'audio' && (
                  <div className="p-3 bg-[#0e0e10] border border-[#2e2e33] flex flex-col items-center gap-2">
                    <ToolButton
                      size="md"
                      active={playingPath === selectedAsset.path}
                      onClick={() => void auditionAudio(selectedAsset)}
                      className="w-full"
                    >
                      <PixelIcon name={playingPath === selectedAsset.path ? 'pause' : 'play'} size={16} />
                      {playingPath === selectedAsset.path ? 'Stop Preview' : 'Play Preview'}
                    </ToolButton>
                    <span className="font-mono-tech text-[10px] text-[var(--text-muted)]">
                      {(selectedAsset.sizeBytes / 1024).toFixed(1)} KB
                    </span>
                  </div>
                )}
                {group !== 'texture' && group !== 'audio' && (
                  <pre className="flex-1 min-h-0 overflow-auto p-2 bg-[#0e0e10] border border-[#2e2e33] font-mono-tech text-[10px] text-[var(--text-secondary)] whitespace-pre-wrap break-all">
                    {snippet || 'Loading...'}
                  </pre>
                )}
              </>
            )}
          </aside>
        </div>

        {/* Footer Actions */}
        <div className="h-12 px-4 shrink-0 flex items-center justify-between bg-[#121214] border-t border-[#2e2e33]">
          <ToolButton size="md" variant="ghost" onClick={onClose}>
            Cancel
          </ToolButton>
          <div className="flex items-center gap-2">
            {group === 'audio' && (
              <>
                <ToolButton
                  size="md"
                  disabled={!selectedAsset || busy}
                  onClick={() => void triggerClone('insert-layer')}
                >
                  <PixelIcon name="layers" size={16} />
                  Insert as New Track
                </ToolButton>
                <ToolButton
                  size="md"
                  disabled={!selectedAsset || busy}
                  onClick={() => void triggerClone('save-now')}
                >
                  Clone & Save Now
                </ToolButton>
                <ToolButton
                  size="md"
                  variant="primary"
                  disabled={!selectedAsset || busy}
                  onClick={() => void triggerClone('replace')}
                >
                  <PixelIcon name="copy" size={16} />
                  Clone & Replace Track
                </ToolButton>
              </>
            )}
            {group === 'texture' && (
              <>
                <ToolButton
                  size="md"
                  disabled={!selectedAsset || busy}
                  onClick={() => void triggerClone('insert-layer')}
                >
                  <PixelIcon name="layers" size={16} />
                  Add as New Layer
                </ToolButton>
                <ToolButton
                  size="md"
                  disabled={!selectedAsset || busy}
                  onClick={() => void triggerClone('save-now')}
                >
                  Clone & Save Now
                </ToolButton>
                <ToolButton
                  size="md"
                  variant="primary"
                  disabled={!selectedAsset || busy}
                  onClick={() => void triggerClone('replace')}
                >
                  <PixelIcon name="copy" size={16} />
                  Clone & Replace
                </ToolButton>
              </>
            )}
            {group !== 'audio' && group !== 'texture' && (
              <>
                <ToolButton
                  size="md"
                  disabled={!selectedAsset || busy}
                  onClick={() => void triggerClone('save-now')}
                >
                  Clone & Save Now
                </ToolButton>
                <ToolButton
                  size="md"
                  variant="primary"
                  disabled={!selectedAsset || busy}
                  onClick={() => void triggerClone('replace')}
                >
                  <PixelIcon name="copy" size={16} />
                  Clone into Editor
                </ToolButton>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
