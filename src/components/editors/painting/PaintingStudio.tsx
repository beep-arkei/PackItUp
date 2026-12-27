import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  PAINTING_BACK_PATH,
  WALL_BACKDROP_TEXTURES,
  comparePaintingSizes,
  computePaintingBlockSize,
  computePaintingTargetDims,
  consumePendingPaintingPath,
  formatPaintingName,
  isPaintingAssetPath,
} from '../../../core/paintings';
import type { AssetStatus } from '../../../core/types';
import { decodePngRgba, encodePngRgba } from '../../../core/pngCodec';
import { useProject } from '../../../state/ProjectContext';
import { useMediaBin } from '../../../state/MediaBinContext';
import { hasMediaBinDrag, parseMediaBinDrag } from '../../../core/mediaBin';
import { useResizableSplit } from '../../../core/useResizableSplit';
import { ToolButton } from '../../ui/ToolButton';
import { PixelIcon } from '../../ui/PixelIcon';
import { ContextMenu, type ContextMenuItem } from '../../ui/ContextMenu';
import { CloneAssetModal, type CloneSelectionPayload } from '../../modals/CloneAssetModal';
import { PixelizeModal } from '../texture/PixelizeModal';

type WallBackdropMode = 'grid' | 'oak_planks' | 'stone_bricks';

interface PaintingInfo {
  path: string;
  name: string;
  isBack: boolean;
  url: string | null;
  vanillaW: number;
  vanillaH: number;
  blocksW: number;
  blocksH: number;
  sizeKey: string;
  edited: boolean;
  status: AssetStatus;
}

async function decodeBufferToCanvas(buf: ArrayBuffer, mimeType = 'image/png'): Promise<HTMLCanvasElement> {
  const url = URL.createObjectURL(new Blob([buf], { type: mimeType }));
  try {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    await new Promise<void>((res, rej) => {
      img.onload = () => res();
      img.onerror = () => rej(new Error('Failed to decode image'));
      img.src = url;
    });
    const c = document.createElement('canvas');
    c.width = img.naturalWidth || 16;
    c.height = img.naturalHeight || 16;
    c.getContext('2d')!.drawImage(img, 0, 0);
    return c;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export const PaintingStudio: React.FC = () => {
  const {
    activeProject,
    assets,
    readAssetData,
    readVanillaAssetData,
    saveAssetEdit,
    resetAssetToVanilla,
    setAssetStatuses,
    setActivePath,
    pushToast,
  } = useProject();

  const [paintings, setPaintings] = useState<PaintingInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedPath, setSelectedPath] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const gallerySplit = useResizableSplit({
    initial: 270,
    min: 200,
    max: 480,
    axis: 'x',
    storageKey: 'packitup:split:painting-gallery',
  });
  const inspectorSplit = useResizableSplit({
    initial: 280,
    min: 220,
    max: 520,
    axis: 'x',
    invert: true,
    storageKey: 'packitup:split:painting-inspector',
  });
  const [sizeFilter, setSizeFilter] = useState<string>('all');
  const [backdrop, setBackdrop] = useState<WallBackdropMode>('grid');
  const [wallZoom, setWallZoom] = useState(3);
  const [reloadTick, setReloadTick] = useState(0);

  const [oakUrl, setOakUrl] = useState<string | null>(null);
  const [stoneUrl, setStoneUrl] = useState<string | null>(null);

  const [ctxMenu, setCtxMenu] = useState<{ x: number; y: number; path: string } | null>(null);
  const [cloneTargetPath, setCloneTargetPath] = useState<string | null>(null);
  const [pixelizeState, setPixelizeState] = useState<{
    targetPath: string;
    sourceCanvas: HTMLCanvasElement;
    existingCanvas: HTMLCanvasElement | null;
    vanillaDims: { width: number; height: number };
    lockedTargetDims: { width: number; height: number };
  } | null>(null);

  const { getItemById, resolveItemBytes, pendingEditorAction, consumeEditorAction } = useMediaBin();
  const [stageDragOver, setStageDragOver] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const pendingUploadTargetRef = useRef<string | null>(null);
  const createdUrlsRef = useRef<string[]>([]);

  const packResolution = activeProject?.targetResolution ?? 16;

  // Consume optional pending painting handoff from TextureEditor
  useEffect(() => {
    const pending = consumePendingPaintingPath();
    if (pending) setSelectedPath(pending);
  }, []);

  const paintingAssets = useMemo(
    () =>
      assets
        .filter((a) => isPaintingAssetPath(a.path))
        .sort((a, b) => a.path.localeCompare(b.path)),
    [assets]
  );

  const bumpReload = useCallback(() => setReloadTick((n) => n + 1), []);

  // Load real wall backdrop textures (oak_planks / stone_bricks) strictly from user's pack
  useEffect(() => {
    let cancelled = false;
    const urls: string[] = [];
    void (async () => {
      const [oakBin, stoneBin] = await Promise.all([
        readAssetData(WALL_BACKDROP_TEXTURES.oakPlanks),
        readAssetData(WALL_BACKDROP_TEXTURES.stoneBricks),
      ]);
      if (cancelled) return;
      if (oakBin) {
        const u = URL.createObjectURL(new Blob([oakBin.data], { type: 'image/png' }));
        urls.push(u);
        setOakUrl((prev) => {
          if (prev) URL.revokeObjectURL(prev);
          return u;
        });
      } else {
        setOakUrl((prev) => {
          if (prev) URL.revokeObjectURL(prev);
          return null;
        });
      }
      if (stoneBin) {
        const u = URL.createObjectURL(new Blob([stoneBin.data], { type: 'image/png' }));
        urls.push(u);
        setStoneUrl((prev) => {
          if (prev) URL.revokeObjectURL(prev);
          return u;
        });
      } else {
        setStoneUrl((prev) => {
          if (prev) URL.revokeObjectURL(prev);
          return null;
        });
      }
    })();
    return () => {
      cancelled = true;
      urls.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [readAssetData, reloadTick]);

  // Load all painting thumbnails & native vanilla dimensions
  useEffect(() => {
    let cancelled = false;
    const nextUrls: string[] = [];

    void (async () => {
      setLoading(true);
      const list: PaintingInfo[] = [];

      for (const a of paintingAssets) {
        const [curBin, vanBin] = await Promise.all([
          readAssetData(a.path),
          readVanillaAssetData(a.path),
        ]);
        const bin = curBin ?? vanBin;
        let url: string | null = null;
        let vanillaW = a.width ?? 16;
        let vanillaH = a.height ?? 16;

        if (vanBin) {
          const dec = await decodePngRgba(vanBin.data);
          if (dec) {
            vanillaW = dec.width;
            vanillaH = dec.height;
          } else if (vanBin.width && vanBin.height) {
            vanillaW = vanBin.width;
            vanillaH = vanBin.height;
          }
        } else if (curBin) {
          const dec = await decodePngRgba(curBin.data);
          if (dec) {
            vanillaW = dec.width;
            vanillaH = dec.height;
          } else if (curBin.width && curBin.height) {
            vanillaW = curBin.width;
            vanillaH = curBin.height;
          }
        }

        if (bin) {
          url = URL.createObjectURL(new Blob([bin.data], { type: 'image/png' }));
          nextUrls.push(url);
        }

        const { blocksW, blocksH, sizeKey } = computePaintingBlockSize(vanillaW, vanillaH);
        list.push({
          path: a.path,
          name: formatPaintingName(a.path),
          isBack: a.path.replace(/\\/g, '/').toLowerCase() === PAINTING_BACK_PATH,
          url,
          vanillaW,
          vanillaH,
          blocksW,
          blocksH,
          sizeKey,
          edited: a.edited,
          status: a.status,
        });
      }

      if (cancelled) {
        nextUrls.forEach((u) => URL.revokeObjectURL(u));
        return;
      }

      createdUrlsRef.current.forEach((u) => URL.revokeObjectURL(u));
      createdUrlsRef.current = nextUrls;
      setPaintings(list);
      setSelectedPath((prev) => {
        if (prev && list.some((p) => p.path === prev)) return prev;
        return list.find((p) => !p.isBack)?.path ?? list[0]?.path ?? null;
      });
      setLoading(false);
    })();

    return () => {
      cancelled = true;
    };
  }, [paintingAssets, readAssetData, readVanillaAssetData, reloadTick]);

  // Revoke painting URLs on unmount
  useEffect(() => {
    return () => {
      createdUrlsRef.current.forEach((u) => URL.revokeObjectURL(u));
      createdUrlsRef.current = [];
    };
  }, []);

  const availableSizes = useMemo(() => {
    const set = new Set<string>();
    for (const p of paintings) {
      if (!p.isBack) set.add(p.sizeKey);
    }
    return Array.from(set).sort(comparePaintingSizes);
  }, [paintings]);

  const filteredPaintings = useMemo(() => {
    const q = query.trim().toLowerCase();
    return paintings.filter((p) => {
      if (sizeFilter === 'back' && !p.isBack) return false;
      if (sizeFilter !== 'all' && sizeFilter !== 'back' && (p.isBack || p.sizeKey !== sizeFilter)) {
        return false;
      }
      if (q && !p.name.toLowerCase().includes(q) && !p.path.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [paintings, query, sizeFilter]);

  const selected = useMemo(
    () => paintings.find((p) => p.path === selectedPath) ?? null,
    [paintings, selectedPath]
  );

  const hasBack = useMemo(
    () => paintings.some((p) => p.isBack),
    [paintings]
  );

  const openPixelizeWithCanvas = useCallback(
    async (targetPath: string, sourceCanvas: HTMLCanvasElement) => {
      const info = paintings.find((p) => p.path === targetPath);
      if (!info) return;
      const existingBin = await readAssetData(targetPath);
      const existingCanvas = existingBin
        ? await decodeBufferToCanvas(existingBin.data, existingBin.mimeType || 'image/png').catch(() => null)
        : null;
      const lockedTargetDims = computePaintingTargetDims(info.blocksW, info.blocksH, packResolution);
      setPixelizeState({
        targetPath,
        sourceCanvas,
        existingCanvas,
        vanillaDims: { width: info.vanillaW, height: info.vanillaH },
        lockedTargetDims,
      });
    },
    [paintings, packResolution, readAssetData]
  );

  const triggerImportForPainting = useCallback((targetPath: string) => {
    pendingUploadTargetRef.current = targetPath;
    fileInputRef.current?.click();
  }, []);

  // Consume Media Bin image dispatches while Painting Studio is active
  useEffect(() => {
    if (!pendingEditorAction || !selectedPath) return;
    const item = getItemById(pendingEditorAction.itemId);
    if (!item || item.kind !== 'image') return;
    const act = pendingEditorAction;
    consumeEditorAction(act.seq);
    void (async () => {
      const bytes = await resolveItemBytes(item);
      if (!bytes) return;
      try {
        const canvas = await decodeBufferToCanvas(bytes, item.mimeType || 'image/png');
        await openPixelizeWithCanvas(selectedPath, canvas);
      } catch {
        pushToast(`Could not decode image "${item.name}".`, 'error');
      }
    })();
  }, [pendingEditorAction, selectedPath, getItemById, resolveItemBytes, consumeEditorAction, openPixelizeWithCanvas, pushToast]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    const targetPath = pendingUploadTargetRef.current ?? selectedPath;
    pendingUploadTargetRef.current = null;
    if (!file || !targetPath) return;
    try {
      const buf = await file.arrayBuffer();
      const canvas = await decodeBufferToCanvas(buf, file.type || 'image/png');
      await openPixelizeWithCanvas(targetPath, canvas);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to load image.', 'error');
    }
  };

  const handleImportUrl = async () => {
    if (!selected) return;
    const url = window.prompt('Enter image URL (must allow CORS):');
    if (!url) return;
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const buf = await res.arrayBuffer();
      const canvas = await decodeBufferToCanvas(buf, res.headers.get('content-type') || 'image/png');
      await openPixelizeWithCanvas(selected.path, canvas);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to fetch image URL.', 'error');
    }
  };

  const handlePasteFromClipboard = useCallback(async () => {
    if (!selected) return;
    try {
      const items = await navigator.clipboard.read();
      for (const item of items) {
        const imgType = item.types.find((t) => t.startsWith('image/'));
        if (!imgType) continue;
        const blob = await item.getType(imgType);
        const buf = await blob.arrayBuffer();
        const canvas = await decodeBufferToCanvas(buf, imgType);
        await openPixelizeWithCanvas(selected.path, canvas);
        return;
      }
      pushToast('No image found on clipboard.', 'info');
    } catch {
      pushToast('Clipboard image paste denied — try pressing Ctrl+V directly.', 'info');
    }
  }, [selected, openPixelizeWithCanvas, pushToast]);

  // Global Ctrl+V listener while Painting Studio is open
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if (!selected || pixelizeState || cloneTargetPath) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of Array.from(items)) {
        if (item.type.startsWith('image/')) {
          const blob = item.getAsFile();
          if (!blob) continue;
          e.preventDefault();
          void blob.arrayBuffer().then(async (buf) => {
            const canvas = await decodeBufferToCanvas(buf, blob.type || 'image/png');
            await openPixelizeWithCanvas(selected.path, canvas);
          });
          return;
        }
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [selected, pixelizeState, cloneTargetPath, openPixelizeWithCanvas]);

  const handlePixelizeCommit = async (imgData: ImageData) => {
    if (!pixelizeState) return;
    const pngBuf = await encodePngRgba(imgData.width, imgData.height, imgData.data);
    await saveAssetEdit(pixelizeState.targetPath, pngBuf, {
      markStatus: 'completed',
      mimeType: 'image/png',
    });
    const label = formatPaintingName(pixelizeState.targetPath);
    setPixelizeState(null);
    bumpReload();
    pushToast(`Saved ${label} (${imgData.width}×${imgData.height}px).`, 'success');
  };

  const handleCloneApply = async (payload: CloneSelectionPayload) => {
    if (!cloneTargetPath) return;
    await saveAssetEdit(cloneTargetPath, payload.data, {
      markStatus: 'completed',
      mimeType: payload.mimeType || 'image/png',
    });
    setCloneTargetPath(null);
    bumpReload();
    pushToast(`Cloned ${formatPaintingName(payload.sourcePath)} → ${formatPaintingName(cloneTargetPath)}.`, 'success');
  };

  const handleReset = async (targetPath: string) => {
    await resetAssetToVanilla([targetPath]);
    bumpReload();
    pushToast(`Restored vanilla ${formatPaintingName(targetPath)}.`, 'info');
  };

  const ctxItems: ContextMenuItem[] = ctxMenu
    ? (() => {
        const info = paintings.find((p) => p.path === ctxMenu.path);
        return [
          {
            label: 'Open in Pixel Studio',
            icon: 'pencil',
            action: () => setActivePath(ctxMenu.path),
          },
          {
            label: 'Import & Pixelize...',
            icon: 'pixelize',
            action: () => triggerImportForPainting(ctxMenu.path),
          },
          {
            label: 'Clone From Another File...',
            icon: 'copy',
            action: () => setCloneTargetPath(ctxMenu.path),
          },
          { divider: true },
          {
            label: 'Reset to Vanilla',
            icon: 'refresh',
            disabled: !info?.edited,
            disabledReason: 'Unedited',
            action: () => void handleReset(ctxMenu.path),
          },
        ];
      })()
    : [];

  const targetDims = selected
    ? computePaintingTargetDims(selected.blocksW, selected.blocksH, packResolution)
    : { width: packResolution, height: packResolution };

  const activeWallBgStyle: React.CSSProperties =
    backdrop === 'oak_planks' && oakUrl
      ? {
          backgroundImage: `url(${oakUrl})`,
          backgroundSize: `${16 * wallZoom}px ${16 * wallZoom}px`,
          backgroundRepeat: 'repeat',
          imageRendering: 'pixelated',
        }
      : backdrop === 'stone_bricks' && stoneUrl
        ? {
            backgroundImage: `url(${stoneUrl})`,
            backgroundSize: `${16 * wallZoom}px ${16 * wallZoom}px`,
            backgroundRepeat: 'repeat',
            imageRendering: 'pixelated',
          }
        : {
            backgroundColor: '#141418',
            backgroundImage:
              'linear-gradient(to right, rgba(255,255,255,0.05) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.05) 1px, transparent 1px)',
            backgroundSize: `${16 * wallZoom}px ${16 * wallZoom}px`,
          };

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-[#121214] overflow-hidden">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => void handleFileChange(e)}
      />

      {/* Header */}
      <header className="h-10 px-3 shrink-0 flex items-center justify-between gap-3 bg-[#18181b] border-b border-[#2e2e33]">
        <div className="flex items-center gap-2.5 min-w-0">
          <h1 className="text-xs font-semibold text-[#f4f4f5] whitespace-nowrap">
            Painting Studio
          </h1>
          <span className="px-1.5 py-0.5 bg-[#222226] border border-[#2e2e33] font-mono-tech text-[9px] uppercase text-[#a1a1aa]">
            {paintings.length} paintings
          </span>
          <span className="px-1.5 py-0.5 bg-[#222226] border border-[#2e2e33] font-mono-tech text-[9px] uppercase text-[#d99b38]">
            Pack {packResolution}x
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          {hasBack && (
            <ToolButton
              size="xs"
              title="Open painting back texture (back.png) in Pixel Studio"
              onClick={() => setActivePath(PAINTING_BACK_PATH)}
            >
              <PixelIcon name="pencil" size={16} />
              Edit Painting Back (back.png)
            </ToolButton>
          )}
          <ToolButton size="xs" variant="ghost" onClick={bumpReload} title="Refresh gallery">
            <PixelIcon name="refresh" size={16} />
          </ToolButton>
        </div>
      </header>

      {loading ? (
        <div className="flex-1 flex items-center justify-center font-mono-tech text-xs text-[#71717a]">
          Scanning paintings...
        </div>
      ) : paintings.length === 0 ? (
        <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
          <p className="text-sm font-medium text-[#f4f4f5]">No painting textures loaded</p>
          <p className="text-xs text-[#71717a] mt-1.5 max-w-md">
            Load a Minecraft: Java Edition client <span className="font-mono-tech">.jar</span> to browse and replace real vanilla paintings under{' '}
            <span className="font-mono-tech">assets/minecraft/textures/painting/</span>.
          </p>
        </div>
      ) : (
        <div className="flex-1 min-h-0 flex overflow-hidden">
          {/* Left Gallery Pane */}
          <div
            style={{ width: gallerySplit.size }}
            className="shrink-0 flex flex-col bg-[#18181b] border-r border-[#2e2e33] min-h-0"
          >
            <div className="p-2.5 border-b border-[#2e2e33] flex flex-col gap-2 bg-[#141417]">
              <div className="flex items-center h-7 px-2 gap-1.5 bg-[#0e0e10] border border-[#2e2e33] rounded-[2px] focus-within:border-[#d99b38]">
                <PixelIcon name="search" size={16} className="text-[#71717a] scale-90" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Filter paintings..."
                  className="flex-1 min-w-0 bg-transparent text-[11px] text-[#f4f4f5] placeholder:text-[#52525b] outline-none"
                />
              </div>

              <div className="flex flex-wrap gap-1">
                <button
                  type="button"
                  onClick={() => setSizeFilter('all')}
                  className={`px-1.5 py-0.5 font-mono-tech text-[10px] border rounded-[2px] cursor-pointer ${
                    sizeFilter === 'all'
                      ? 'bg-[var(--accent-muted)] border-[var(--accent)] text-[#f4f4f5]'
                      : 'bg-[#121214] border-[#2e2e33] text-[#a1a1aa] hover:border-[#3f3f46]'
                  }`}
                >
                  All
                </button>
                {availableSizes.map((sz) => (
                  <button
                    key={sz}
                    type="button"
                    onClick={() => setSizeFilter(sz)}
                    className={`px-1.5 py-0.5 font-mono-tech text-[10px] border rounded-[2px] cursor-pointer ${
                      sizeFilter === sz
                        ? 'bg-[var(--accent-muted)] border-[var(--accent)] text-[#f4f4f5]'
                        : 'bg-[#121214] border-[#2e2e33] text-[#a1a1aa] hover:border-[#3f3f46]'
                    }`}
                  >
                    {sz}
                  </button>
                ))}
                {hasBack && (
                  <button
                    type="button"
                    onClick={() => setSizeFilter('back')}
                    className={`px-1.5 py-0.5 font-mono-tech text-[10px] border rounded-[2px] cursor-pointer ${
                      sizeFilter === 'back'
                        ? 'bg-[var(--accent-muted)] border-[var(--accent)] text-[#f4f4f5]'
                        : 'bg-[#121214] border-[#2e2e33] text-[#a1a1aa] hover:border-[#3f3f46]'
                    }`}
                  >
                    Back
                  </button>
                )}
              </div>
            </div>

            <div className="flex-1 min-h-0 overflow-auto p-2 grid grid-cols-2 gap-1.5 content-start">
              {filteredPaintings.map((p) => {
                const isSelected = p.path === selectedPath;
                return (
                  <button
                    key={p.path}
                    type="button"
                    onClick={() => setSelectedPath(p.path)}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      setSelectedPath(p.path);
                      setCtxMenu({ x: e.clientX, y: e.clientY, path: p.path });
                    }}
                    className={`p-1.5 flex flex-col gap-1.5 border rounded-[2px] text-left cursor-pointer ${
                      isSelected
                        ? 'bg-[var(--accent-muted)] border-[var(--accent)]'
                        : 'bg-[#121214] border-[#2e2e33] hover:border-[#3f3f46]'
                    }`}
                  >
                    <div className="w-full h-16 flex items-center justify-center bg-[#0e0e10] border border-[#222226] overflow-hidden p-1">
                      {p.url ? (
                        <img
                          src={p.url}
                          alt={p.name}
                          className="max-w-full max-h-full"
                          style={{ imageRendering: 'pixelated' }}
                        />
                      ) : (
                        <span className="font-mono-tech text-[9px] text-[#52525b]">N/A</span>
                      )}
                    </div>
                    <div className="flex items-center justify-between gap-1 min-w-0">
                      <span className="text-[10px] text-[#f4f4f5] truncate font-medium">{p.name}</span>
                      {p.edited && <span className="w-1.5 h-1.5 bg-[#d99b38] shrink-0" title="Edited" />}
                    </div>
                    <span className="font-mono-tech text-[9px] text-[#71717a]">
                      {p.isBack ? 'Back Frame' : p.sizeKey}
                    </span>
                  </button>
                );
              })}
              {filteredPaintings.length === 0 && (
                <div className="col-span-2 py-8 text-center text-[11px] text-[#71717a]">
                  No matching paintings.
                </div>
              )}
            </div>
          </div>

          <div
            onPointerDown={gallerySplit.handlePointerDown}
            data-dragging={gallerySplit.dragging}
            className="dock-splitter-col"
          />

          {/* Center Virtual Minecraft Wall Preview */}
          <div className="flex-1 min-w-0 flex flex-col bg-[#0e0e10] overflow-hidden">
            <div className="h-9 px-3 shrink-0 flex items-center justify-between gap-2 bg-[#141417] border-b border-[#2e2e33]">
              <div className="flex items-center gap-1">
                <span className="font-mono-tech text-[10px] uppercase text-[#71717a] mr-1">Wall</span>
                <ToolButton size="xs" active={backdrop === 'grid'} onClick={() => setBackdrop('grid')}>
                  Neutral Grid
                </ToolButton>
                <ToolButton
                  size="xs"
                  active={backdrop === 'oak_planks'}
                  disabled={!oakUrl}
                  title={oakUrl ? 'Tile pack oak_planks.png behind painting' : 'oak_planks.png not loaded'}
                  onClick={() => setBackdrop('oak_planks')}
                >
                  Oak Planks
                </ToolButton>
                <ToolButton
                  size="xs"
                  active={backdrop === 'stone_bricks'}
                  disabled={!stoneUrl}
                  title={stoneUrl ? 'Tile pack stone_bricks.png behind painting' : 'stone_bricks.png not loaded'}
                  onClick={() => setBackdrop('stone_bricks')}
                >
                  Stone Bricks
                </ToolButton>
              </div>
              <div className="flex items-center gap-1">
                <span className="font-mono-tech text-[10px] uppercase text-[#71717a] mr-1">Zoom</span>
                {[1, 2, 3, 4].map((z) => (
                  <ToolButton key={z} size="xs" active={wallZoom === z} onClick={() => setWallZoom(z)}>
                    {z}×
                  </ToolButton>
                ))}
              </div>
            </div>

            <div
              onDragOver={(e) => {
                if (!selectedPath || !hasMediaBinDrag(e.dataTransfer)) return;
                e.preventDefault();
                setStageDragOver(true);
              }}
              onDragLeave={() => setStageDragOver(false)}
              onDrop={async (e) => {
                const payload = parseMediaBinDrag(e.dataTransfer);
                if (!payload || !selectedPath) return;
                e.preventDefault();
                setStageDragOver(false);
                const item = getItemById(payload.itemId);
                if (!item || item.kind !== 'image') {
                  if (item) pushToast(`Drop an image from Media Bin onto a painting.`, 'warning');
                  return;
                }
                const bytes = await resolveItemBytes(item);
                if (!bytes) return;
                try {
                  const canvas = await decodeBufferToCanvas(bytes, item.mimeType || 'image/png');
                  await openPixelizeWithCanvas(selectedPath, canvas);
                } catch {
                  pushToast(`Could not decode "${item.name}".`, 'error');
                }
              }}
              className={`relative flex-1 min-h-0 overflow-auto flex items-center justify-center p-8 ${
                stageDragOver ? 'ring-2 ring-inset ring-[var(--accent)]' : ''
              }`}
              style={activeWallBgStyle}
            >
              {selected ? (
                <div className="flex flex-col items-center gap-2.5">
                  {/* Block Width Dimension Bar */}
                  <div className="flex items-center gap-2 px-2 py-0.5 bg-[#121214]/90 border border-[#2e2e33] font-mono-tech text-[10px] text-[#d99b38]">
                    <span>{selected.blocksW}×{selected.blocksH} blocks</span>
                    <span className="text-[#52525b]">·</span>
                    <span className="text-[#f4f4f5]">
                      {selected.vanillaW}×{selected.vanillaH}px vanilla
                    </span>
                    <span className="text-[#52525b]">→</span>
                    <span className="text-[#3ea66b]">
                      {targetDims.width}×{targetDims.height}px at {packResolution}x
                    </span>
                  </div>

                  {/* Framed Painting */}
                  <div
                    onContextMenu={(e) => {
                      e.preventDefault();
                      setCtxMenu({ x: e.clientX, y: e.clientY, path: selected.path });
                    }}
                    className="p-2 bg-[#1e1a16] border-2 border-[#3f362c] cursor-context-menu"
                    style={{
                      boxShadow: '0 8px 24px rgba(0, 0, 0, 0.55)',
                    }}
                    title="Right-click for actions"
                  >
                    {selected.url ? (
                      <img
                        src={selected.url}
                        alt={selected.name}
                        className="block"
                        style={{
                          width: selected.blocksW * 16 * wallZoom,
                          height: selected.blocksH * 16 * wallZoom,
                          imageRendering: 'pixelated',
                        }}
                      />
                    ) : (
                      <div
                        className="flex items-center justify-center bg-[#0e0e10] text-[10px] font-mono-tech text-[#52525b]"
                        style={{
                          width: selected.blocksW * 16 * wallZoom,
                          height: selected.blocksH * 16 * wallZoom,
                        }}
                      >
                        Not loaded
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <span className="font-mono-tech text-xs text-[#71717a]">Select a painting from the gallery.</span>
              )}
            </div>
          </div>

          <div
            onPointerDown={inspectorSplit.handlePointerDown}
            data-dragging={inspectorSplit.dragging}
            className="dock-splitter-col"
          />
          {/* Right Inspector Panel */}
          <aside
            style={{ width: inspectorSplit.size }}
            className="shrink-0 flex flex-col bg-[#18181b] border-l border-[#2e2e33] p-3 gap-3 overflow-auto"
          >
            {selected ? (
              <>
                <div className="pb-2.5 border-b border-[#2e2e33]">
                  <div className="text-xs font-semibold text-[#f4f4f5]">{selected.name}</div>
                  <div className="font-mono-tech text-[10px] text-[#71717a] mt-0.5 break-all">
                    {selected.path}
                  </div>
                  <div className="mt-2 grid grid-cols-2 gap-1.5 font-mono-tech text-[10px]">
                    <div className="p-1.5 bg-[#121214] border border-[#2e2e33]">
                      <div className="text-[9px] uppercase text-[#71717a]">Block Size</div>
                      <div className="text-[#f4f4f5] mt-0.5">{selected.blocksW}×{selected.blocksH}</div>
                    </div>
                    <div className="p-1.5 bg-[#121214] border border-[#2e2e33]">
                      <div className="text-[9px] uppercase text-[#71717a]">Target ({packResolution}x)</div>
                      <div className="text-[#d99b38] mt-0.5">{targetDims.width}×{targetDims.height}</div>
                    </div>
                  </div>
                </div>

                <div className="flex flex-col gap-1.5">
                  <ToolButton
                    size="sm"
                    variant="primary"
                    onClick={() => triggerImportForPainting(selected.path)}
                    className="w-full justify-center"
                  >
                    <PixelIcon name="pixelize" size={16} />
                    Import &amp; Pixelize for This Painting
                  </ToolButton>
                  <div className="grid grid-cols-2 gap-1.5">
                    <ToolButton size="xs" onClick={() => void handlePasteFromClipboard()} className="justify-center">
                      <PixelIcon name="clipboard" size={16} />
                      Paste (Ctrl+V)
                    </ToolButton>
                    <ToolButton size="xs" onClick={() => void handleImportUrl()} className="justify-center">
                      <PixelIcon name="external" size={16} />
                      From URL
                    </ToolButton>
                  </div>
                  <p className="text-[10px] text-[#71717a] leading-relaxed">
                    Opens the Pixelize Modal pre-locked to{' '}
                    <span className="font-mono-tech text-[#a1a1aa]">
                      {targetDims.width}×{targetDims.height}px
                    </span>{' '}
                    so custom artwork matches this painting&apos;s exact block ratio without stretching.
                  </p>
                </div>

                <div className="pt-2.5 border-t border-[#2e2e33] flex flex-col gap-1.5">
                  <div className="font-mono-tech text-[10px] uppercase text-[#71717a]">Actions</div>
                  <ToolButton
                    size="xs"
                    onClick={() => setActivePath(selected.path)}
                    className="w-full justify-start"
                  >
                    <PixelIcon name="pencil" size={16} />
                    Open in Pixel Art Studio
                  </ToolButton>
                  <ToolButton
                    size="xs"
                    onClick={() => setCloneTargetPath(selected.path)}
                    className="w-full justify-start"
                  >
                    <PixelIcon name="copy" size={16} />
                    Clone From Another File...
                  </ToolButton>
                  {hasBack && !selected.isBack && (
                    <ToolButton
                      size="xs"
                      onClick={() => setActivePath(PAINTING_BACK_PATH)}
                      className="w-full justify-start"
                    >
                      <PixelIcon name="image" size={16} />
                      Edit Painting Back (back.png)
                    </ToolButton>
                  )}
                  <ToolButton
                    size="xs"
                    disabled={!selected.edited}
                    onClick={() => void handleReset(selected.path)}
                    className="w-full justify-start"
                  >
                    <PixelIcon name="refresh" size={16} />
                    Reset to Vanilla
                  </ToolButton>
                </div>

                <div className="pt-2.5 border-t border-[#2e2e33] flex flex-col gap-1.5">
                  <span className="font-mono-tech text-[10px] uppercase text-[#71717a]">Progress Status</span>
                  <select
                    value={selected.status}
                    onChange={(e) => {
                      const nextStatus = e.target.value as AssetStatus;
                      void setAssetStatuses([selected.path], nextStatus).then(bumpReload);
                    }}
                    className="h-7 px-2 text-[11px] bg-[#121214] border border-[#2e2e33] rounded-[2px] text-[#f4f4f5]"
                  >
                    <option value="vanilla">Vanilla</option>
                    <option value="wip">WIP</option>
                    <option value="completed">Completed</option>
                    <option value="ignored">Ignored</option>
                  </select>
                </div>
              </>
            ) : (
              <div className="text-[11px] text-[#71717a]">Select a painting to inspect.</div>
            )}
          </aside>
        </div>
      )}

      {ctxMenu && (
        <ContextMenu
          x={ctxMenu.x}
          y={ctxMenu.y}
          items={ctxItems}
          onClose={() => setCtxMenu(null)}
        />
      )}

      {cloneTargetPath && (
        <CloneAssetModal
          targetPath={cloneTargetPath}
          onApply={handleCloneApply}
          onClose={() => setCloneTargetPath(null)}
        />
      )}

      {pixelizeState && (
        <PixelizeModal
          sourceCanvas={pixelizeState.sourceCanvas}
          existingCanvas={pixelizeState.existingCanvas}
          vanillaDims={pixelizeState.vanillaDims}
          currentDims={pixelizeState.lockedTargetDims}
          lockedTargetDims={pixelizeState.lockedTargetDims}
          packResolution={packResolution}
          isFromImport
          onReplace={(imgData) => void handlePixelizeCommit(imgData)}
          onAddAsLayer={(imgData) => void handlePixelizeCommit(imgData)}
          onClose={() => setPixelizeState(null)}
        />
      )}
    </div>
  );
};
