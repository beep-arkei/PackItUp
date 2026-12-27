import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useMediaBin } from '../../state/MediaBinContext';
import { useProject } from '../../state/ProjectContext';
import { getDesktopBridge } from '../../core/desktopBridge';
import {
  MEDIA_BIN_ACCEPT,
  clampSliceRange,
  formatBytesCompact,
  formatMediaDuration,
  setMediaBinDragData,
  type MediaBinItem,
  type MediaBinKind,
} from '../../core/mediaBin';
import { PixelIcon } from '../ui/PixelIcon';
import { ContextMenu, type ContextMenuItem } from '../ui/ContextMenu';

type FilterKind = 'all' | MediaBinKind;

const MiniWaveform: React.FC<{ peaks?: number[]; active?: boolean; className?: string }> = ({
  peaks,
  active = false,
  className = '',
}) => {
  const bars = peaks && peaks.length > 0 ? peaks : [];
  if (bars.length === 0) {
    return (
      <div className={`flex items-center justify-center text-[#71717a] ${className}`}>
        <PixelIcon name="waveform" size={16} />
      </div>
    );
  }
  const step = Math.max(1, Math.floor(bars.length / 28));
  const sampled: number[] = [];
  for (let i = 0; i < bars.length; i += step) {
    sampled.push(bars[i]);
  }
  return (
    <div className={`flex items-center justify-center gap-[1px] px-1 ${className}`}>
      {sampled.map((v, idx) => (
        <span
          key={idx}
          className={`w-[2px] rounded-[1px] ${active ? 'bg-[#d99b38]' : 'bg-[#71717a]'}`}
          style={{ height: `${Math.max(14, Math.round(v * 92))}%` }}
        />
      ))}
    </div>
  );
};

export const MediaBinPanel: React.FC = () => {
  const { isDesktop, pushToast } = useProject();
  const {
    scope,
    setScope,
    scopedItems,
    importing,
    totalBytesInScope,
    hasNativeRefsInScope,
    importFiles,
    importFromNativeDialog,
    resolveItemBlob,
    relinkItem,
    createSubClip,
    updateItemMarkers,
    renameItem,
    removeItem,
    clearCurrentScope,
    dispatchToActiveEditor,
    verifyNativeFiles,
  } = useMediaBin();

  const [filterKind, setFilterKind] = useState<FilterKind>('all');
  const [search, setSearch] = useState('');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [ctxMenu, setCtxMenu] = useState<{ x: number; y: number; item: MediaBinItem } | null>(null);

  // Inline mini-player state for selected audio / video item
  const [mediaUrl, setMediaUrl] = useState<string | null>(null);
  const [mediaLoading, setMediaLoading] = useState(false);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playheadSec, setPlayheadSec] = useState(0);
  const [durationSec, setDurationSec] = useState(0);
  const [inSec, setInSec] = useState(0);
  const [outSec, setOutSec] = useState(0);
  const [draggingHandle, setDraggingHandle] = useState<'in' | 'out' | 'seek' | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const mediaElRef = useRef<HTMLMediaElement | null>(null);
  const scrubberRef = useRef<HTMLDivElement>(null);
  const renameInputRef = useRef<HTMLInputElement>(null);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return scopedItems.filter((item) => {
      if (filterKind !== 'all' && item.kind !== filterKind) return false;
      if (q && !item.name.toLowerCase().includes(q) && !item.originalFileName.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [scopedItems, filterKind, search]);

  const selectedItem = useMemo(
    () => scopedItems.find((i) => i.id === selectedId) ?? null,
    [scopedItems, selectedId]
  );

  // Focus rename input when triggered
  useEffect(() => {
    if (renamingId) {
      renameInputRef.current?.focus();
      renameInputRef.current?.select();
    }
  }, [renamingId]);

  // Clear selection if item was deleted or scope changed
  useEffect(() => {
    if (selectedId && !scopedItems.some((i) => i.id === selectedId)) {
      setSelectedId(null);
    }
  }, [scopedItems, selectedId]);

  // Load object URL for selected audio/video item inside inline mini-player
  useEffect(() => {
    setIsPlaying(false);
    setMediaError(null);
    setPlayheadSec(0);

    if (!selectedItem || (selectedItem.kind !== 'audio' && selectedItem.kind !== 'video') || selectedItem.missing) {
      setMediaUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return null;
      });
      setDurationSec(0);
      setInSec(0);
      setOutSec(0);
      return;
    }

    let cancelled = false;
    let createdUrl: string | null = null;
    setMediaLoading(true);
    const knownDur = selectedItem.durationSec ?? 0;
    setDurationSec(knownDur);
    setInSec(selectedItem.inSec ?? 0);
    setOutSec(selectedItem.outSec ?? knownDur);

    void resolveItemBlob(selectedItem)
      .then((blob) => {
        if (cancelled) return;
        if (!blob) {
          setMediaError('Could not load media preview.');
          setMediaUrl((prev) => {
            if (prev) URL.revokeObjectURL(prev);
            return null;
          });
          return;
        }
        createdUrl = URL.createObjectURL(blob);
        setMediaUrl((prev) => {
          if (prev) URL.revokeObjectURL(prev);
          return createdUrl;
        });
      })
      .catch(() => {
        if (!cancelled) setMediaError('Unsupported codec for inline preview (drop to extract via FFmpeg).');
      })
      .finally(() => {
        if (!cancelled) setMediaLoading(false);
      });

    return () => {
      cancelled = true;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [selectedItem?.id, selectedItem?.missing, selectedItem?.nativePath]); // eslint-disable-line react-hooks/exhaustive-deps

  const commitMarkers = useCallback(
    (item: MediaBinItem, nextIn: number, nextOut: number, dur: number) => {
      if (dur <= 0) return;
      const clamped = clampSliceRange(nextIn, nextOut, dur);
      setInSec(clamped.inSec);
      setOutSec(clamped.outSec);
      const isTrimmed = clamped.inSec > 0.01 || clamped.outSec < dur - 0.01;
      void updateItemMarkers(
        item.id,
        isTrimmed ? clamped.inSec : undefined,
        isTrimmed ? clamped.outSec : undefined
      );
    },
    [updateItemMarkers]
  );

  // Scrubber drag tracking
  useEffect(() => {
    if (!draggingHandle || !selectedItem) return;
    const onMove = (ev: PointerEvent) => {
      const rect = scrubberRef.current?.getBoundingClientRect();
      if (!rect || rect.width <= 0 || durationSec <= 0) return;
      const ratio = Math.max(0, Math.min(1, (ev.clientX - rect.left) / rect.width));
      const t = ratio * durationSec;
      if (draggingHandle === 'seek') {
        setPlayheadSec(t);
        if (mediaElRef.current) mediaElRef.current.currentTime = t;
      } else if (draggingHandle === 'in') {
        const clamped = clampSliceRange(t, outSec || durationSec, durationSec);
        setInSec(clamped.inSec);
        setOutSec(clamped.outSec);
      } else if (draggingHandle === 'out') {
        const clamped = clampSliceRange(inSec, t, durationSec);
        setInSec(clamped.inSec);
        setOutSec(clamped.outSec);
      }
    };
    const onUp = () => {
      if (draggingHandle === 'in' || draggingHandle === 'out') {
        commitMarkers(selectedItem, inSec, outSec || durationSec, durationSec);
      }
      setDraggingHandle(null);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, [draggingHandle, selectedItem, durationSec, inSec, outSec, commitMarkers]);

  const togglePlay = useCallback(() => {
    const el = mediaElRef.current;
    if (!el || !mediaUrl) return;
    if (el.paused) {
      const effIn = selectedItem?.parentId ? 0 : inSec;
      const effOut = selectedItem?.parentId ? durationSec : outSec || durationSec;
      if (el.currentTime < effIn || el.currentTime >= effOut - 0.03) {
        el.currentTime = effIn;
        setPlayheadSec(effIn);
      }
      void el.play().catch(() => {
        setMediaError('Codec not playable inline — drag to Audio Studio to extract.');
      });
    } else {
      el.pause();
    }
  }, [mediaUrl, inSec, outSec, durationSec, selectedItem?.parentId]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;

    if (e.code === 'Space' && selectedItem && (selectedItem.kind === 'audio' || selectedItem.kind === 'video')) {
      e.preventDefault();
      togglePlay();
      return;
    }
    if ((e.key === 'i' || e.key === 'I') && selectedItem && durationSec > 0 && !selectedItem.parentId) {
      e.preventDefault();
      commitMarkers(selectedItem, playheadSec, Math.max(playheadSec + 0.05, outSec || durationSec), durationSec);
      return;
    }
    if ((e.key === 'o' || e.key === 'O') && selectedItem && durationSec > 0 && !selectedItem.parentId) {
      e.preventDefault();
      commitMarkers(selectedItem, Math.min(inSec, Math.max(0, playheadSec - 0.05)), playheadSec, durationSec);
      return;
    }
    if (e.key === 'Delete' && selectedItem) {
      e.preventDefault();
      void removeItem(selectedItem.id);
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
    const files: File[] = [];
    for (const item of Array.from(e.clipboardData.items)) {
      if (item.kind === 'file') {
        const f = item.getAsFile();
        if (f) files.push(f);
      }
    }
    if (files.length > 0) {
      e.preventDefault();
      void importFiles(files);
    }
  };

  const triggerImport = () => {
    if (isDesktop && getDesktopBridge()?.pickMediaFilesDialog) {
      void importFromNativeDialog();
    } else {
      fileInputRef.current?.click();
    }
  };

  const commitRename = () => {
    if (renamingId && renameDraft.trim()) {
      void renameItem(renamingId, renameDraft.trim());
    }
    setRenamingId(null);
    setRenameDraft('');
  };

  const buildContextMenuItems = (item: MediaBinItem): ContextMenuItem[] => {
    const isMedia = item.kind === 'audio' || item.kind === 'video';
    const isImage = item.kind === 'image';
    const hasTrim =
      isMedia &&
      (item.inSec !== undefined || item.outSec !== undefined);
    const items: ContextMenuItem[] = [
      {
        label: 'Send to Active Editor',
        icon: 'arrow-right',
        disabled: Boolean(item.missing),
        disabledReason: item.missing ? 'File missing on disk' : undefined,
        action: () =>
          dispatchToActiveEditor(item.id, {
            mode: hasTrim ? 'slice' : 'default',
            inSec: item.inSec,
            outSec: item.outSec,
          }),
      },
      ...(isMedia
        ? [
            {
              label: hasTrim ? 'Send Marked Slice to Audio Studio' : 'Send Audio to Audio Studio',
              icon: 'scissors' as const,
              disabled: Boolean(item.missing),
              action: () =>
                dispatchToActiveEditor(item.id, {
                  mode: 'slice',
                  inSec: item.id === selectedId && !item.parentId ? inSec : item.inSec,
                  outSec: item.id === selectedId && !item.parentId ? outSec || durationSec : item.outSec,
                }),
            },
          ]
        : []),
      ...(isImage
        ? [
            {
              label: 'Open in Pixelize',
              icon: 'pixelize' as const,
              disabled: Boolean(item.missing),
              action: () => dispatchToActiveEditor(item.id, { mode: 'pixelize' }),
            },
          ]
        : []),
      { divider: true as const },
      {
        label: 'Rename',
        icon: 'pencil',
        action: () => {
          setRenamingId(item.id);
          setRenameDraft(item.name);
        },
      },
      ...(isDesktop && item.nativePath
        ? [
            {
              label: item.missing ? 'Relink File...' : 'Reveal in Explorer',
              icon: item.missing ? ('link' as const) : ('folder-open' as const),
              action: () => {
                if (item.missing) {
                  void relinkItem(item.id);
                } else if (item.nativePath) {
                  void getDesktopBridge()?.revealAbsolutePath(item.nativePath).then((ok) => {
                    if (!ok) {
                      pushToast('Original file could not be found on disk.', 'warning');
                      void verifyNativeFiles();
                    }
                  });
                }
              },
            },
          ]
        : []),
      { divider: true as const },
      {
        label: 'Remove from Bin',
        icon: 'trash',
        danger: true,
        action: () => void removeItem(item.id),
      },
      {
        label: `Clear All Temp Media (${scope === 'global' ? 'Global' : 'Project'})`,
        icon: 'close',
        danger: true,
        disabled: scopedItems.length === 0,
        action: () => void clearCurrentScope(),
      },
    ];
    return items;
  };

  const renderItemCard = (item: MediaBinItem) => {
    const isSelected = item.id === selectedId;
    const isAudio = item.kind === 'audio';
    const isVideo = item.kind === 'video';
    const isImage = item.kind === 'image';
    const hasCustomTrim =
      !item.parentId &&
      item.durationSec &&
      ((item.inSec !== undefined && item.inSec > 0.01) ||
        (item.outSec !== undefined && item.outSec < item.durationSec - 0.01));

    const handleDragStart = (e: React.DragEvent) => {
      const useActiveTrim = item.id === selectedId && !item.parentId && durationSec > 0;
      const effIn = useActiveTrim ? inSec : item.inSec;
      const effOut = useActiveTrim ? outSec : item.outSec;
      const trimmed =
        isAudio || isVideo
          ? item.parentId !== undefined ||
            (effIn !== undefined && effIn > 0.01) ||
            (effOut !== undefined && (item.durationSec ?? durationSec) > 0 && effOut < (item.durationSec ?? durationSec) - 0.01)
          : false;
      setMediaBinDragData(e.dataTransfer, {
        itemId: item.id,
        inSec: effIn,
        outSec: effOut,
        useSlice: trimmed,
      });
    };

    const badgeText = isImage
      ? item.width && item.height
        ? `${item.width}×${item.height}`
        : 'IMG'
      : item.durationSec
        ? formatMediaDuration(item.durationSec)
        : isVideo
          ? 'VID'
          : 'AUD';

    if (viewMode === 'list') {
      return (
        <div
          key={item.id}
          draggable={!item.missing && renamingId !== item.id}
          onDragStart={handleDragStart}
          onClick={() => setSelectedId(item.id)}
          onDoubleClick={() => {
            if (!item.missing) {
              dispatchToActiveEditor(item.id, {
                mode: isImage ? 'default' : 'slice',
                inSec: item.inSec,
                outSec: item.outSec,
              });
            }
          }}
          onContextMenu={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setSelectedId(item.id);
            setCtxMenu({ x: e.clientX, y: e.clientY, item });
          }}
          className={`group flex items-center gap-2 px-1.5 py-1 border rounded-[2px] cursor-pointer select-none ${
            item.missing
              ? 'border-[#d99b38]/60 bg-[#221d14]'
              : isSelected
                ? 'border-[#d99b38] bg-[#d99b38]/10'
                : 'border-[#2e2e33] bg-[#141417] hover:bg-[#1e1e22]'
          }`}
        >
          <div className="w-8 h-6 shrink-0 bg-[#121214] border border-[#2e2e33] overflow-hidden flex items-center justify-center">
            {item.thumbnailDataUrl ? (
              <img
                src={item.thumbnailDataUrl}
                alt={item.name}
                className="w-full h-full object-contain"
                draggable={false}
              />
            ) : (
              <PixelIcon
                name={isVideo ? 'film' : isAudio ? 'music' : 'image'}
                size={16}
                className="text-[#71717a] scale-75"
              />
            )}
          </div>
          <div className="min-w-0 flex-1">
            {renamingId === item.id ? (
              <input
                ref={renameInputRef}
                value={renameDraft}
                onChange={(e) => setRenameDraft(e.target.value)}
                onBlur={commitRename}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') commitRename();
                  if (e.key === 'Escape') setRenamingId(null);
                }}
                onClick={(e) => e.stopPropagation()}
                className="w-full h-4 px-1 bg-[#121214] border border-[#d99b38] text-[10px] text-[#f4f4f5] outline-none"
              />
            ) : (
              <div className="text-[11px] text-[#f4f4f5] truncate leading-tight">
                {item.name}
              </div>
            )}
            <div className="flex items-center gap-1.5 font-mono-tech text-[9px] text-[#71717a]">
              <span>{badgeText}</span>
              {isVideo && <span className="text-[#d99b38]">VID→SFX</span>}
              {item.parentId && <span className="text-[#3ea66b]">CLIP</span>}
              {hasCustomTrim && <span className="text-[#d99b38]">TRIM</span>}
              {item.missing && <span className="text-[#d99b38]">MISSING</span>}
            </div>
          </div>
          {item.missing ? (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                void relinkItem(item.id);
              }}
              className="h-5 px-1.5 bg-[#d99b38] text-[#121214] font-mono-tech text-[9px] font-semibold rounded-[2px] cursor-pointer shrink-0"
            >
              Relink
            </button>
          ) : (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                void removeItem(item.id);
              }}
              title="Remove from bin"
              className="opacity-0 group-hover:opacity-100 w-4 h-4 flex items-center justify-center text-[#71717a] hover:text-[#f87171] cursor-pointer shrink-0"
            >
              <PixelIcon name="close" size={16} className="scale-75" />
            </button>
          )}
        </div>
      );
    }

    return (
      <div
        key={item.id}
        draggable={!item.missing && renamingId !== item.id}
        onDragStart={handleDragStart}
        onClick={() => setSelectedId(item.id)}
        onDoubleClick={() => {
          if (!item.missing) {
            dispatchToActiveEditor(item.id, {
              mode: isImage ? 'default' : 'slice',
              inSec: item.inSec,
              outSec: item.outSec,
            });
          }
        }}
        onContextMenu={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setSelectedId(item.id);
          setCtxMenu({ x: e.clientX, y: e.clientY, item });
        }}
        className={`group flex flex-col border rounded-[2px] overflow-hidden cursor-pointer select-none ${
          item.missing
            ? 'border-[#d99b38]/60 bg-[#221d14]'
            : isSelected
              ? 'border-[#d99b38] bg-[#d99b38]/10'
              : 'border-[#2e2e33] bg-[#141417] hover:border-[#3f3f46]'
        }`}
      >
        {/* Thumbnail / Waveform Area */}
        <div className="relative h-16 w-full bg-[#121214] border-b border-[#222226] flex items-center justify-center overflow-hidden">
          {item.thumbnailDataUrl ? (
            <img
              src={item.thumbnailDataUrl}
              alt={item.name}
              className={`w-full h-full ${isImage ? 'object-contain' : 'object-cover'}`}
              style={isImage && (item.width ?? 999) <= 64 ? { imageRendering: 'pixelated' } : undefined}
              draggable={false}
            />
          ) : isAudio ? (
            <MiniWaveform peaks={item.waveformPeaks} active={isSelected} className="w-full h-full" />
          ) : (
            <div className="flex flex-col items-center justify-center gap-0.5 text-[#71717a]">
              <PixelIcon name={isVideo ? 'film' : 'image'} size={16} />
              {isVideo && <span className="font-mono-tech text-[8px] uppercase">No Thumb</span>}
            </div>
          )}

          {/* Top-left Kind / Video→SFX / Clip badge */}
          <div className="absolute left-1 top-1 flex items-center gap-1">
            {isVideo && (
              <span className="px-1 py-[1px] bg-[#121214]/90 border border-[#d99b38]/60 font-mono-tech text-[8px] font-semibold text-[#d99b38] rounded-[2px]">
                VID→SFX
              </span>
            )}
            {item.parentId && (
              <span className="px-1 py-[1px] bg-[#121214]/90 border border-[#3ea66b]/60 font-mono-tech text-[8px] font-semibold text-[#3ea66b] rounded-[2px]">
                CLIP
              </span>
            )}
            {hasCustomTrim && (
              <span className="px-1 py-[1px] bg-[#121214]/90 border border-[#d99b38]/60 font-mono-tech text-[8px] text-[#d99b38] rounded-[2px]">
                TRIM
              </span>
            )}
          </div>

          {/* Bottom-right Dimensions / Duration */}
          <span className="absolute right-1 bottom-1 px-1 py-[1px] bg-[#121214]/90 border border-[#2e2e33] font-mono-tech text-[8px] text-[#e4e4e7] rounded-[2px]">
            {badgeText}
          </span>

          {/* Missing File Overlay */}
          {item.missing && (
            <div className="absolute inset-0 bg-[#121214]/80 flex flex-col items-center justify-center gap-1 p-1">
              <span className="font-mono-tech text-[8px] uppercase text-[#d99b38]">Missing File</span>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  void relinkItem(item.id);
                }}
                className="h-4 px-1.5 bg-[#d99b38] text-[#121214] font-mono-tech text-[8px] font-semibold rounded-[2px] cursor-pointer"
              >
                Relink
              </button>
            </div>
          )}
        </div>

        {/* Name Footer */}
        <div className="px-1.5 py-1 min-w-0">
          {renamingId === item.id ? (
            <input
              ref={renameInputRef}
              value={renameDraft}
              onChange={(e) => setRenameDraft(e.target.value)}
              onBlur={commitRename}
              onKeyDown={(e) => {
                if (e.key === 'Enter') commitRename();
                if (e.key === 'Escape') setRenamingId(null);
              }}
              onClick={(e) => e.stopPropagation()}
              className="w-full h-4 px-1 bg-[#121214] border border-[#d99b38] text-[10px] text-[#f4f4f5] outline-none"
            />
          ) : (
            <div className="text-[10px] text-[#f4f4f5] truncate leading-tight" title={item.originalFileName}>
              {item.name}
            </div>
          )}
        </div>
      </div>
    );
  };

  const showMiniPlayer =
    selectedItem !== null &&
    (selectedItem.kind === 'audio' || selectedItem.kind === 'video') &&
    !selectedItem.missing;

  const effTotalDur = Math.max(0.01, durationSec || selectedItem?.durationSec || 0.01);
  const inPct = Math.max(0, Math.min(100, (inSec / effTotalDur) * 100));
  const outPct = Math.max(inPct, Math.min(100, ((outSec || effTotalDur) / effTotalDur) * 100));
  const headPct = Math.max(0, Math.min(100, (playheadSec / effTotalDur) * 100));
  const sliceLen = Math.max(0, (outSec || durationSec) - inSec);

  const handleScrubberPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = scrubberRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0 || durationSec <= 0) return;
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const t = ratio * durationSec;
    setPlayheadSec(t);
    if (mediaElRef.current) mediaElRef.current.currentTime = t;
    setDraggingHandle('seek');
  };

  return (
    <div
      ref={rootRef}
      tabIndex={0}
      onKeyDown={handleKeyDown}
      onPaste={handlePaste}
      onContextMenu={(e) => {
        if (e.target === e.currentTarget) e.preventDefault();
      }}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes('Files')) return;
        e.preventDefault();
        e.stopPropagation();
        setDragOver(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
        setDragOver(false);
      }}
      onDrop={(e) => {
        if (!e.dataTransfer.files || e.dataTransfer.files.length === 0) return;
        e.preventDefault();
        e.stopPropagation();
        setDragOver(false);
        void importFiles(Array.from(e.dataTransfer.files));
      }}
      className="relative flex-1 min-h-0 flex flex-col bg-[#18181b] outline-none"
    >
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept={MEDIA_BIN_ACCEPT}
        className="hidden"
        onChange={(e) => {
          const files = e.target.files ? Array.from(e.target.files) : [];
          e.target.value = '';
          if (files.length > 0) void importFiles(files);
        }}
      />

      {dragOver && (
        <div className="pointer-events-none absolute inset-1.5 z-40 border border-dashed border-[#d99b38] bg-[#121214]/88 flex flex-col items-center justify-center gap-1 text-center px-3">
          <PixelIcon name="upload" size={16} className="text-[#d99b38]" />
          <span className="font-mono-tech text-[10px] text-[#d99b38]">
            Drop images, audio, or video into {scope === 'global' ? 'Global' : 'Project'} Bin
          </span>
        </div>
      )}

      {/* Top Scope & Import Controls */}
      <div className="px-2 py-1.5 shrink-0 flex items-center justify-between gap-1.5 border-b border-[#2e2e33] bg-[#141417]">
        <div className="flex items-center border border-[#2e2e33] rounded-[2px] overflow-hidden shrink-0">
          <button
            type="button"
            onClick={() => setScope('project')}
            className={`h-5 px-1.5 font-mono-tech text-[9px] uppercase cursor-pointer ${
              scope === 'project'
                ? 'bg-[#222226] text-[#d99b38]'
                : 'bg-[#121214] text-[#71717a] hover:text-[#f4f4f5]'
            }`}
            title="Temporary media scoped to the current project"
          >
            Project
          </button>
          <button
            type="button"
            onClick={() => setScope('global')}
            className={`h-5 px-1.5 font-mono-tech text-[9px] uppercase border-l border-[#2e2e33] cursor-pointer ${
              scope === 'global'
                ? 'bg-[#222226] text-[#d99b38]'
                : 'bg-[#121214] text-[#71717a] hover:text-[#f4f4f5]'
            }`}
            title="Reusable temp media shared across all projects"
          >
            Global
          </button>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            disabled={importing}
            onClick={triggerImport}
            className="h-5 px-1.5 inline-flex items-center gap-1 bg-[#d99b38] hover:bg-[#e5aa49] text-[#121214] font-semibold text-[10px] rounded-[2px] cursor-pointer disabled:opacity-60"
            title="Import temporary images, audio, or video (never exported)"
          >
            <PixelIcon name="plus" size={16} className="scale-75" />
            {importing ? 'Adding...' : 'Import'}
          </button>
          <button
            type="button"
            onClick={() => setViewMode((v) => (v === 'grid' ? 'list' : 'grid'))}
            title={viewMode === 'grid' ? 'Switch to List View' : 'Switch to Grid View'}
            className="h-5 w-5 flex items-center justify-center bg-[#222226] border border-[#2e2e33] text-[#a1a1aa] hover:text-[#f4f4f5] rounded-[2px] cursor-pointer"
          >
            <PixelIcon name={viewMode === 'grid' ? 'list' : 'grid'} size={16} className="scale-75" />
          </button>
          <button
            type="button"
            disabled={scopedItems.length === 0}
            onClick={() => void clearCurrentScope()}
            title="Clear current bin"
            className="h-5 w-5 flex items-center justify-center bg-[#222226] border border-[#2e2e33] text-[#71717a] hover:text-[#f87171] rounded-[2px] cursor-pointer disabled:opacity-40"
          >
            <PixelIcon name="trash" size={16} className="scale-75" />
          </button>
        </div>
      </div>

      {/* Filter Pills + Search */}
      <div className="px-2 py-1.5 shrink-0 flex flex-col gap-1.5 border-b border-[#2e2e33] bg-[#18181b]">
        <div className="flex items-center gap-1">
          {(['all', 'audio', 'video', 'image'] as FilterKind[]).map((k) => {
            const label = k === 'all' ? 'All' : k === 'image' ? 'Images' : k === 'audio' ? 'Audio' : 'Video';
            const active = filterKind === k;
            return (
              <button
                key={k}
                type="button"
                onClick={() => setFilterKind(k)}
                className={`h-5 px-1.5 font-mono-tech text-[9px] rounded-[2px] border cursor-pointer ${
                  active
                    ? 'bg-[#d99b38]/15 border-[#d99b38] text-[#d99b38]'
                    : 'bg-[#121214] border-[#2e2e33] text-[#a1a1aa] hover:text-[#f4f4f5]'
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>

        <div className="relative flex items-center">
          <PixelIcon
            name="search"
            size={16}
            className="absolute left-1.5 text-[#71717a] pointer-events-none scale-75"
          />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter temp media..."
            className="w-full h-6 pl-6 pr-6 bg-[#121214] border border-[#2e2e33] focus:border-[#d99b38] rounded-[2px] text-[10px] text-[#f4f4f5] placeholder-[#71717a] outline-none"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              className="absolute right-1 text-[#71717a] hover:text-[#f4f4f5] cursor-pointer"
            >
              <PixelIcon name="close" size={16} className="scale-75" />
            </button>
          )}
        </div>
      </div>

      {/* Scrollable Items Grid / List */}
      <div className="flex-1 min-h-0 overflow-auto p-2">
        {filteredItems.length === 0 ? (
          <div className="h-full min-h-[140px] flex flex-col items-center justify-center text-center px-3 gap-2">
            <div className="w-8 h-8 border border-[#2e2e33] bg-[#141417] flex items-center justify-center text-[#71717a]">
              <PixelIcon name="film" size={16} />
            </div>
            <div className="text-[11px] font-medium text-[#e4e4e7]">
              {scopedItems.length === 0 ? 'Media Bin is empty' : 'No matching clips'}
            </div>
            <p className="text-[10px] text-[#71717a] leading-snug max-w-[210px]">
              {scopedItems.length === 0
                ? 'Drop, paste (Ctrl+V), or import temp images, audio, or video. Bin items are never exported to your resource pack.'
                : 'Clear your search or switch the filter pill to see other items.'}
            </p>
            {scopedItems.length === 0 && (
              <button
                type="button"
                onClick={triggerImport}
                className="h-6 px-2.5 bg-[#222226] hover:bg-[#2e2e33] border border-[#3f3f46] text-[10px] font-medium text-[#f4f4f5] rounded-[2px] cursor-pointer"
              >
                Import Media
              </button>
            )}
          </div>
        ) : (
          <div className={viewMode === 'grid' ? 'grid grid-cols-2 gap-1.5' : 'flex flex-col gap-1'}>
            {filteredItems.map(renderItemCard)}
          </div>
        )}
      </div>

      {/* Docked Inline Mini-Player & [I]/[O] Sub-Clipper */}
      {showMiniPlayer && selectedItem && (
        <div className="shrink-0 border-t border-[#2e2e33] bg-[#141417] p-2 flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-2 min-w-0">
            <span className="text-[10px] font-medium text-[#f4f4f5] truncate">
              {selectedItem.name}
            </span>
            <span className="font-mono-tech text-[9px] text-[#a1a1aa] shrink-0">
              {formatMediaDuration(playheadSec)} / {formatMediaDuration(durationSec)}
            </span>
          </div>

          {/* Native Video Preview or Hidden Audio Element */}
          {selectedItem.kind === 'video' && mediaUrl ? (
            <video
              ref={(el) => {
                mediaElRef.current = el;
              }}
              src={mediaUrl}
              playsInline
              onLoadedMetadata={(e) => {
                const dur = e.currentTarget.duration;
                if (Number.isFinite(dur) && dur > 0) {
                  setDurationSec(dur);
                  setOutSec((prev) => (prev > 0 && prev <= dur ? prev : selectedItem.outSec ?? dur));
                }
              }}
              onTimeUpdate={(e) => {
                const cur = e.currentTarget.currentTime;
                setPlayheadSec(cur);
                const effOut = selectedItem.parentId ? durationSec : outSec || durationSec;
                if (effOut > 0 && cur >= effOut) {
                  e.currentTarget.pause();
                  e.currentTarget.currentTime = selectedItem.parentId ? 0 : inSec;
                }
              }}
              onPlay={() => setIsPlaying(true)}
              onPause={() => setIsPlaying(false)}
              onError={() => setMediaError('Codec not playable inline — drag to Audio Studio to extract.')}
              className="w-full max-h-[84px] bg-[#0b0b0d] border border-[#2e2e33] object-contain"
            />
          ) : selectedItem.kind === 'audio' && mediaUrl ? (
            <audio
              ref={(el) => {
                mediaElRef.current = el;
              }}
              src={mediaUrl}
              onLoadedMetadata={(e) => {
                const dur = e.currentTarget.duration;
                if (Number.isFinite(dur) && dur > 0) {
                  setDurationSec(dur);
                  setOutSec((prev) => (prev > 0 && prev <= dur ? prev : selectedItem.outSec ?? dur));
                }
              }}
              onTimeUpdate={(e) => {
                const cur = e.currentTarget.currentTime;
                setPlayheadSec(cur);
                const effOut = selectedItem.parentId ? durationSec : outSec || durationSec;
                if (effOut > 0 && cur >= effOut) {
                  e.currentTarget.pause();
                  e.currentTarget.currentTime = selectedItem.parentId ? 0 : inSec;
                }
              }}
              onPlay={() => setIsPlaying(true)}
              onPause={() => setIsPlaying(false)}
              onError={() => setMediaError('Could not play audio preview.')}
              className="hidden"
            />
          ) : null}

          {mediaLoading && (
            <div className="font-mono-tech text-[9px] text-[#71717a]">Loading preview...</div>
          )}
          {mediaError && (
            <div className="font-mono-tech text-[9px] text-[#d99b38] leading-snug">{mediaError}</div>
          )}

          {/* Scrubber + [I]/[O] Handles */}
          <div
            ref={scrubberRef}
            onPointerDown={handleScrubberPointerDown}
            className="relative h-7 bg-[#121214] border border-[#2e2e33] cursor-pointer overflow-hidden select-none"
            title="Click/drag to scrub · Drag orange brackets to set In/Out trim"
          >
            <MiniWaveform peaks={selectedItem.waveformPeaks} active={false} className="w-full h-full opacity-55" />

            {/* Selected Range Highlight */}
            {!selectedItem.parentId && durationSec > 0 && (
              <>
                <div
                  className="pointer-events-none absolute top-0 bottom-0 left-0 bg-[#0b0b0d]/65"
                  style={{ width: `${inPct}%` }}
                />
                <div
                  className="pointer-events-none absolute top-0 bottom-0 right-0 bg-[#0b0b0d]/65"
                  style={{ width: `${100 - outPct}%` }}
                />
                <div
                  className="pointer-events-none absolute top-0 bottom-0 border-y border-[#d99b38]/70 bg-[#d99b38]/12"
                  style={{ left: `${inPct}%`, width: `${Math.max(0.5, outPct - inPct)}%` }}
                />
                {/* [I] In Handle */}
                <div
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    setDraggingHandle('in');
                  }}
                  title={`Mark In: ${formatMediaDuration(inSec)}`}
                  style={{ left: `${inPct}%` }}
                  className="absolute top-0 bottom-0 w-2 -ml-1 bg-[#d99b38] cursor-ew-resize flex items-center justify-center z-10"
                >
                  <span className="w-[1px] h-3 bg-[#121214]" />
                </div>
                {/* [O] Out Handle */}
                <div
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    setDraggingHandle('out');
                  }}
                  title={`Mark Out: ${formatMediaDuration(outSec)}`}
                  style={{ left: `${outPct}%` }}
                  className="absolute top-0 bottom-0 w-2 -ml-1 bg-[#d99b38] cursor-ew-resize flex items-center justify-center z-10"
                >
                  <span className="w-[1px] h-3 bg-[#121214]" />
                </div>
              </>
            )}

            {/* Playhead */}
            <div
              className="pointer-events-none absolute top-0 bottom-0 w-[1.5px] bg-[#f4f4f5] z-20"
              style={{ left: `${headPct}%` }}
            />
          </div>

          {/* Transport + Mark In/Out */}
          <div className="flex items-center justify-between gap-1">
            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={!mediaUrl}
                onClick={togglePlay}
                title="Play / Pause (Space)"
                className="h-5 w-6 flex items-center justify-center bg-[#222226] hover:bg-[#2e2e33] border border-[#3f3f46] text-[#f4f4f5] rounded-[2px] cursor-pointer disabled:opacity-40"
              >
                <PixelIcon name={isPlaying ? 'pause' : 'play'} size={16} className="scale-75" />
              </button>
              {!selectedItem.parentId && (
                <>
                  <button
                    type="button"
                    disabled={durationSec <= 0}
                    onClick={() =>
                      commitMarkers(
                        selectedItem,
                        playheadSec,
                        Math.max(playheadSec + 0.05, outSec || durationSec),
                        durationSec
                      )
                    }
                    title="Set In point at playhead (I)"
                    className="h-5 px-1.5 bg-[#222226] hover:border-[#d99b38] border border-[#2e2e33] font-mono-tech text-[9px] text-[#d99b38] rounded-[2px] cursor-pointer disabled:opacity-40"
                  >
                    [I]
                  </button>
                  <button
                    type="button"
                    disabled={durationSec <= 0}
                    onClick={() =>
                      commitMarkers(
                        selectedItem,
                        Math.min(inSec, Math.max(0, playheadSec - 0.05)),
                        playheadSec,
                        durationSec
                      )
                    }
                    title="Set Out point at playhead (O)"
                    className="h-5 px-1.5 bg-[#222226] hover:border-[#d99b38] border border-[#2e2e33] font-mono-tech text-[9px] text-[#d99b38] rounded-[2px] cursor-pointer disabled:opacity-40"
                  >
                    [O]
                  </button>
                  {(inSec > 0.01 || (durationSec > 0 && outSec < durationSec - 0.01)) && (
                    <button
                      type="button"
                      onClick={() => commitMarkers(selectedItem, 0, durationSec, durationSec)}
                      title="Reset trim range"
                      className="h-5 px-1 text-[9px] font-mono-tech text-[#71717a] hover:text-[#f4f4f5] cursor-pointer"
                    >
                      Reset
                    </button>
                  )}
                </>
              )}
            </div>

            <span className="font-mono-tech text-[9px] text-[#d99b38]">
              {selectedItem.parentId
                ? formatMediaDuration(selectedItem.durationSec ?? durationSec)
                : formatMediaDuration(sliceLen)}
            </span>
          </div>

          {/* Slice Actions: Drag Slice, Send Slice, Save Sub-Clip */}
          <div className="flex flex-wrap items-center gap-1 pt-0.5">
            <div
              draggable
              onDragStart={(e) => {
                setMediaBinDragData(e.dataTransfer, {
                  itemId: selectedItem.id,
                  inSec: selectedItem.parentId ? selectedItem.inSec : inSec,
                  outSec: selectedItem.parentId ? selectedItem.outSec : outSec || durationSec,
                  useSlice: true,
                });
              }}
              title="Drag this exact slice directly onto the Audio Studio timeline"
              className="h-5 px-1.5 inline-flex items-center gap-1 bg-[#18181b] border border-dashed border-[#d99b38]/70 font-mono-tech text-[9px] text-[#d99b38] rounded-[2px] cursor-grab active:cursor-grabbing"
            >
              <PixelIcon name="drag" size={16} className="scale-75" />
              Drag Slice
            </div>
            <button
              type="button"
              onClick={() =>
                dispatchToActiveEditor(selectedItem.id, {
                  mode: 'slice',
                  inSec: selectedItem.parentId ? selectedItem.inSec : inSec,
                  outSec: selectedItem.parentId ? selectedItem.outSec : outSec || durationSec,
                })
              }
              className="h-5 px-1.5 bg-[#d99b38] hover:bg-[#e5aa49] text-[#121214] font-semibold text-[9px] rounded-[2px] cursor-pointer"
            >
              Send Slice to SFX
            </button>
            {!selectedItem.parentId && durationSec > 0 && (
              <button
                type="button"
                onClick={() => void createSubClip(selectedItem.id, inSec, outSec || durationSec)}
                className="h-5 px-1.5 bg-[#222226] hover:bg-[#2e2e33] border border-[#3f3f46] text-[#f4f4f5] text-[9px] rounded-[2px] cursor-pointer"
              >
                Save Sub-Clip
              </button>
            )}
          </div>
        </div>
      )}

      {/* Footer Storage Readout */}
      <div className="h-5 px-2 shrink-0 flex items-center justify-between border-t border-[#2e2e33] bg-[#121214] font-mono-tech text-[9px] text-[#71717a]">
        <span>{scopedItems.length} item{scopedItems.length === 1 ? '' : 's'} · Never exported</span>
        <span>
          {hasNativeRefsInScope
            ? 'Disk Refs · 0 MB RAM'
            : `IDB · ${formatBytesCompact(totalBytesInScope)}`}
        </span>
      </div>

      {ctxMenu && (
        <ContextMenu
          x={ctxMenu.x}
          y={ctxMenu.y}
          items={buildContextMenuItems(ctxMenu.item)}
          onClose={() => setCtxMenu(null)}
        />
      )}
    </div>
  );
};
