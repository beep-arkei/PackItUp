import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useProject } from '../../../state/ProjectContext';
import type { AssetStatus } from '../../../core/types';
import { PixelArtCanvas, type PixelArtCanvasHandle } from './PixelArtCanvas';
import { ColorGradingPanel, canvasToPngBuffer } from './ColorGradingPanel';
import { McmetaTimeline } from './McmetaTimeline';
import { Texture3DPreview } from './Texture3DPreview';
import { PixelizeModal } from './PixelizeModal';
import { computeRecommendedDimensions } from '../../../core/pixelize';
import { ToolButton } from '../../ui/ToolButton';
import { PixelIcon } from '../../ui/PixelIcon';
import { EmptyState } from '../../ui/EmptyState';

type TextureMode = 'pixel' | 'grading' | 'animation';

async function decodeImageBufferToCanvas(buffer: ArrayBuffer, mimeType = 'image/png'): Promise<HTMLCanvasElement> {
  const url = URL.createObjectURL(new Blob([buffer], { type: mimeType }));
  try {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('Failed to decode image'));
      img.src = url;
    });
    const canvas = document.createElement('canvas');
    canvas.width = img.naturalWidth || 16;
    canvas.height = img.naturalHeight || 16;
    canvas.getContext('2d')!.drawImage(img, 0, 0);
    return canvas;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export const TextureEditor: React.FC<{ path: string }> = ({ path }) => {
  const {
    activeProject,
    assets,
    readAssetData,
    readVanillaAssetData,
    saveAssetEdit,
    resetAssetToVanilla,
    setAssetStatuses,
    updateTelemetry,
    registerUndoRedo,
    pushToast,
  } = useProject();

  const [mode, setMode] = useState<TextureMode>('pixel');
  const [show3D, setShow3D] = useState(false); // Collapsed by default to save GPU resources
  const [loading, setLoading] = useState(true);
  const [imageData, setImageData] = useState<ImageData | null>(null);
  const [dims, setDims] = useState({ width: 16, height: 16 });
  const [vanillaDims, setVanillaDims] = useState<{ width: number; height: number } | null>(null);
  const [mcmetaRaw, setMcmetaRaw] = useState<string | null>(null);
  const [missing, setMissing] = useState(false);

  // Pixelize modal state
  const [pixelizeState, setPixelizeState] = useState<{
    sourceCanvas: HTMLCanvasElement;
    isFromImport: boolean;
  } | null>(null);

  const pixelCanvasRef = useRef<PixelArtCanvasHandle | null>(null);
  const liveCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [liveCanvasSnapshot, setLiveCanvasSnapshot] = useState<HTMLCanvasElement | null>(null);
  const importInputRef = useRef<HTMLInputElement>(null);

  const assetEntry = assets.find((a) => a.path === path);

  const applyRawCanvas = useCallback((canvas: HTMLCanvasElement, notice?: string) => {
    setDims({ width: canvas.width, height: canvas.height });
    setImageData(canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height));
    liveCanvasRef.current = canvas;
    setLiveCanvasSnapshot(canvas);
    if (notice) pushToast(notice, 'info');
  }, [pushToast]);

  const handleIncomingCanvas = useCallback(
    (canvas: HTMLCanvasElement, sourceLabel: string) => {
      const packRes = activeProject?.targetResolution ?? 16;
      const expected = computeRecommendedDimensions(vanillaDims, dims, packRes);
      if (canvas.width !== expected.width || canvas.height !== expected.height) {
        setPixelizeState({ sourceCanvas: canvas, isFromImport: true });
      } else {
        applyRawCanvas(canvas, `Imported ${sourceLabel}. Click Save Edit to store.`);
      }
    },
    [activeProject?.targetResolution, vanillaDims, dims, applyRawCanvas]
  );

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setMissing(false);
    setPixelizeState(null);

    void Promise.all([
      readAssetData(path),
      readAssetData(`${path}.mcmeta`),
      readVanillaAssetData(path),
    ]).then(
      async ([bin, mcmetaBin, vanillaBin]) => {
        if (cancelled) return;
        if (vanillaBin?.width && vanillaBin?.height) {
          setVanillaDims({ width: vanillaBin.width, height: vanillaBin.height });
        } else {
          setVanillaDims(null);
        }
        if (!bin) {
          setMissing(true);
          setImageData(null);
          setLoading(false);
          return;
        }
        try {
          const canvas = await decodeImageBufferToCanvas(bin.data, bin.mimeType);
          if (cancelled) return;
          const ctx = canvas.getContext('2d')!;
          setDims({ width: canvas.width, height: canvas.height });
          setImageData(ctx.getImageData(0, 0, canvas.width, canvas.height));
          if (!vanillaBin?.width && !vanillaBin?.height) {
            setVanillaDims({ width: canvas.width, height: canvas.height });
          }
          liveCanvasRef.current = canvas;
          setLiveCanvasSnapshot(canvas);
          if (mcmetaBin) {
            setMcmetaRaw(new TextDecoder().decode(mcmetaBin.data));
          } else {
            setMcmetaRaw(null);
          }
        } catch {
          setMissing(true);
        } finally {
          if (!cancelled) setLoading(false);
        }
      }
    );

    return () => {
      cancelled = true;
    };
  }, [path, readAssetData, readVanillaAssetData]);

  // Clipboard paste (Ctrl+V) image import
  useEffect(() => {
    const onPaste = async (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of items) {
        if (item.type.startsWith('image/')) {
          const blob = item.getAsFile();
          if (!blob) continue;
          const buf = await blob.arrayBuffer();
          const canvas = await decodeImageBufferToCanvas(buf, blob.type);
          handleIncomingCanvas(canvas, 'clipboard image');
          break;
        }
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [handleIncomingCanvas]);

  const handleCompositeChange = useCallback((canvas: HTMLCanvasElement) => {
    liveCanvasRef.current = canvas;
    if (show3D || mode !== 'pixel') {
      setLiveCanvasSnapshot(canvas);
    }
  }, [show3D, mode]);

  const handleSave = async () => {
    if (!liveCanvasRef.current) return;
    const buf = await canvasToPngBuffer(liveCanvasRef.current);
    await saveAssetEdit(path, buf, { markStatus: assetEntry?.status === 'completed' ? 'completed' : 'wip', mimeType: 'image/png' });
    pushToast(`Saved ${path.split('/').pop()}.`, 'success');
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const buf = await file.arrayBuffer();
    const canvas = await decodeImageBufferToCanvas(buf, file.type || 'image/png');
    handleIncomingCanvas(canvas, file.name);
  };

  const handleImportUrl = async () => {
    const url = window.prompt('Enter image URL (must allow CORS):');
    if (!url) return;
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const buf = await res.arrayBuffer();
      const canvas = await decodeImageBufferToCanvas(buf, res.headers.get('content-type') || 'image/png');
      handleIncomingCanvas(canvas, 'URL image');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to fetch image URL', 'error');
    }
  };

  const openPixelizeForCurrent = () => {
    const src = pixelCanvasRef.current?.getActiveLayerCanvas() ?? liveCanvasRef.current;
    if (!src) return;
    setPixelizeState({ sourceCanvas: src, isFromImport: false });
  };

  const resolveSiblingTexture = useCallback(
    async (siblingPath: string): Promise<HTMLCanvasElement | null> => {
      const bin = await readAssetData(siblingPath);
      if (!bin) return null;
      try {
        return await decodeImageBufferToCanvas(bin.data, bin.mimeType);
      } catch {
        return null;
      }
    },
    [readAssetData]
  );

  if (loading) {
    return (
      <div className="flex-1 flex items-center justify-center text-xs text-[var(--text-muted)] font-mono-tech">
        Loading {path.split('/').pop()}...
      </div>
    );
  }

  if (missing || !activeProject) {
    return (
      <EmptyState
        title="Texture not loaded"
        message={`No binary data found for ${path}. Load the matching Minecraft .jar or import a PNG image to begin editing.`}
        actions={[
          { label: 'Import PNG', icon: 'upload', variant: 'primary', onClick: () => importInputRef.current?.click() },
        ]}
      />
    );
  }

  const currentStatus: AssetStatus = assetEntry?.status ?? 'vanilla';

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-[var(--bg-app)]">
      <input ref={importInputRef} type="file" accept="image/*" onChange={handleImportFile} className="hidden" />

      {/* Editor Sub-Toolbar */}
      <div className="h-9 px-2.5 shrink-0 flex items-center justify-between gap-2 bg-[var(--bg-panel)] border-b border-[var(--border)]">
        <div className="flex items-center gap-1">
          <ToolButton size="xs" active={mode === 'pixel'} onClick={() => setMode('pixel')}>
            <PixelIcon name="pencil" size={16} />
            Pixel Art
          </ToolButton>
          <ToolButton
            size="xs"
            active={mode === 'grading'}
            onClick={() => {
              if (liveCanvasRef.current) setLiveCanvasSnapshot(liveCanvasRef.current);
              setMode('grading');
            }}
          >
            <PixelIcon name="sliders" size={16} />
            Values
          </ToolButton>
          <ToolButton
            size="xs"
            active={mode === 'animation'}
            onClick={() => {
              if (liveCanvasRef.current) setLiveCanvasSnapshot(liveCanvasRef.current);
              setMode('animation');
            }}
          >
            <PixelIcon name="film" size={16} />
            .mcmeta
          </ToolButton>
          <span className="w-px h-4 bg-[var(--border)] mx-1" />
          <ToolButton
            size="xs"
            title="Convert image or layer into crisp Minecraft pixel art"
            onClick={openPixelizeForCurrent}
          >
            <PixelIcon name="pixelize" size={16} />
            Pixelize
          </ToolButton>
          <ToolButton
            size="xs"
            active={show3D}
            onClick={() => {
              if (liveCanvasRef.current) setLiveCanvasSnapshot(liveCanvasRef.current);
              setShow3D((v) => !v);
            }}
          >
            <PixelIcon name="cube" size={16} />
            {show3D ? 'Hide 3D' : 'Preview in 3D'}
          </ToolButton>
        </div>

        <div className="flex items-center gap-1.5">
          <ToolButton size="xs" variant="ghost" title="Import image from PC" onClick={() => importInputRef.current?.click()}>
            <PixelIcon name="upload" size={16} />
            Import
          </ToolButton>
          <ToolButton size="xs" variant="ghost" title="Import image from URL" onClick={() => void handleImportUrl()}>
            <PixelIcon name="external" size={16} />
            URL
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
          <ToolButton size="xs" variant="primary" onClick={() => void handleSave()}>
            <PixelIcon name="save" size={16} />
            Save Edit
          </ToolButton>
        </div>
      </div>

      {/* Main Editor Mode */}
      <div className="flex-1 min-h-0 flex flex-col">
        {mode === 'pixel' && (
          <PixelArtCanvas
            ref={pixelCanvasRef}
            width={dims.width}
            height={dims.height}
            initialImageData={imageData}
            onCompositeChange={handleCompositeChange}
            onTelemetry={updateTelemetry}
            onRegisterUndoRedo={registerUndoRedo}
          />
        )}

        {mode === 'grading' && liveCanvasSnapshot && (
          <ColorGradingPanel
            sources={[{ path, canvas: liveCanvasSnapshot }]}
            isBatch={false}
            onApply={async (results) => {
              const r = results[0];
              if (!r) return;
              await saveAssetEdit(r.path, r.buffer, { mimeType: 'image/png' });
              const c = await decodeImageBufferToCanvas(r.buffer, 'image/png');
              setDims({ width: c.width, height: c.height });
              setImageData(c.getContext('2d')!.getImageData(0, 0, c.width, c.height));
              liveCanvasRef.current = c;
              setLiveCanvasSnapshot(c);
              pushToast('Applied color grading.', 'success');
            }}
          />
        )}

        {mode === 'animation' && liveCanvasSnapshot && (
          <McmetaTimeline
            texturePath={path}
            sourceCanvas={liveCanvasSnapshot}
            initialMcmetaRaw={mcmetaRaw}
            onSaveMcmeta={async (json) => {
              await saveAssetEdit(`${path}.mcmeta`, json, { mimeType: 'application/json' });
              setMcmetaRaw(json);
              pushToast(`Saved ${path.split('/').pop()}.mcmeta.`, 'success');
            }}
          />
        )}

        {show3D && (
          <Texture3DPreview
            texturePath={path}
            liveCanvas={liveCanvasSnapshot}
            resolveSiblingTexture={resolveSiblingTexture}
          />
        )}
      </div>

      {pixelizeState && (
        <PixelizeModal
          sourceCanvas={pixelizeState.sourceCanvas}
          vanillaDims={vanillaDims}
          currentDims={dims}
          packResolution={activeProject.targetResolution}
          isFromImport={pixelizeState.isFromImport}
          onClose={() => setPixelizeState(null)}
          onImportRaw={() => {
            applyRawCanvas(pixelizeState.sourceCanvas, 'Imported raw image. Click Save Edit to store.');
            setPixelizeState(null);
          }}
          onReplace={(imgData) => {
            if (imgData.width === dims.width && imgData.height === dims.height && pixelCanvasRef.current && mode === 'pixel') {
              pixelCanvasRef.current.replaceAllWithUndo(imgData);
              pushToast('Replaced texture with pixelized result (Ctrl+Z to undo).', 'success');
            } else {
              const c = document.createElement('canvas');
              c.width = imgData.width;
              c.height = imgData.height;
              c.getContext('2d')!.putImageData(imgData, 0, 0);
              applyRawCanvas(c, `Pixelized to ${imgData.width}×${imgData.height}. Click Save Edit to store.`);
            }
            setPixelizeState(null);
          }}
          onAddAsLayer={(imgData) => {
            if (pixelCanvasRef.current && mode === 'pixel') {
              pixelCanvasRef.current.addLayerWithUndo(imgData, 'Pixelized');
              pushToast('Added pixelized image as new layer (Ctrl+Z to undo).', 'success');
            } else {
              const c = document.createElement('canvas');
              c.width = imgData.width;
              c.height = imgData.height;
              c.getContext('2d')!.putImageData(imgData, 0, 0);
              applyRawCanvas(c, `Pixelized to ${imgData.width}×${imgData.height}.`);
            }
            setPixelizeState(null);
          }}
        />
      )}
    </div>
  );
};

export const BatchColorGradingView: React.FC = () => {
  const { selectedPaths, readAssetData, saveAssetEdit, setBatchGradingActive, pushToast } = useProject();
  const [sources, setSources] = useState<{ path: string; canvas: HTMLCanvasElement }[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const pngPaths = Array.from(selectedPaths).filter((p) => p.toLowerCase().endsWith('.png'));
    let cancelled = false;
    setLoading(true);
    void Promise.all(
      pngPaths.map(async (p) => {
        const bin = await readAssetData(p);
        if (!bin) return null;
        try {
          const canvas = await decodeImageBufferToCanvas(bin.data, bin.mimeType);
          return { path: p, canvas };
        } catch {
          return null;
        }
      })
    ).then((items) => {
      if (cancelled) return;
      setSources(items.filter(Boolean) as { path: string; canvas: HTMLCanvasElement }[]);
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [selectedPaths, readAssetData]);

  if (loading) {
    return (
      <div className="flex-1 flex items-center justify-center text-xs text-[var(--text-muted)] font-mono-tech">
        Preparing batch textures...
      </div>
    );
  }

  return (
    <ColorGradingPanel
      sources={sources}
      isBatch
      onCancel={() => setBatchGradingActive(false)}
      onApply={async (results) => {
        for (const r of results) {
          await saveAssetEdit(r.path, r.buffer, { mimeType: 'image/png' });
        }
        pushToast(`Batch graded ${results.length} textures.`, 'success');
        setBatchGradingActive(false);
      }}
    />
  );
};
