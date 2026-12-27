import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useProject } from '../../../state/ProjectContext';
import { useMediaBin } from '../../../state/MediaBinContext';
import { hasMediaBinDrag, parseMediaBinDrag } from '../../../core/mediaBin';
import { RESOLUTION_OPTIONS, type AssetStatus } from '../../../core/types';
import { PixelArtCanvas, type PixelArtCanvasHandle } from './PixelArtCanvas';
import { ColorGradingPanel, canvasToPngBuffer } from './ColorGradingPanel';
import { McmetaTimeline } from './McmetaTimeline';
import { PbrMapStudio, type LivePbrMaps, type PbrMapStudioHandle } from './PbrMapStudio';
import { Texture3DPreview } from './Texture3DPreview';
import { getPbrCompanionPaths } from '../../../core/labPbr';
import { Equipment3DPreview } from './Equipment3DPreview';
import { DockablePanel } from '../../workspace/DockablePanel';
import { PixelizeModal } from './PixelizeModal';
import { ImageDropModal, type ImageDropAction } from '../../modals/ImageDropModal';
import { CloneAssetModal, type CloneSelectionPayload } from '../../modals/CloneAssetModal';
import { computeTextureCanvasDimensions } from '../../../core/pixelize';
import { decodePngRgba, encodePngRgba, hasZeroAlphaRgbPixels, isCompletelyBlankRgba, resampleRgbaNearest } from '../../../core/pngCodec';
import {
  detectEquipmentAsset,
  getEquipmentSheetForKind,
  isEquipmentTexturePath,
  type UvRegionMeta,
} from '../../../core/equipmentRigs';
import {
  PAINTING_STUDIO_PATH,
  isPaintingAssetPath,
  setPendingPaintingPath,
} from '../../../core/paintings';
import {
  TITLE_SCREEN_STUDIO_PATH,
  getTitleScreenTabForPath,
  isTitleScreenAssetPath,
  setPendingTitleScreenTab,
} from '../../../core/titleScreen';
import {
  HUD_GUI_STUDIO_PATH,
  getHudGuiTabForPath,
  isHudGuiAssetPath,
  setPendingHudGuiTab,
} from '../../../core/hudGui';
import { useEditorDirtyGuard } from '../../../core/useEditorDirtyGuard';
import { getDesktopBridge, isDesktopApp } from '../../../core/desktopBridge';
import { ToolButton } from '../../ui/ToolButton';
import { PixelIcon } from '../../ui/PixelIcon';
import { EmptyState } from '../../ui/EmptyState';

type TextureMode = 'pixel' | 'grading' | 'animation' | 'pbr';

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
    isDesktop,
    activeProject,
    assets,
    readAssetData,
    readVanillaAssetData,
    saveAssetEdit,
    applyBatchEdits,
    resetAssetToVanilla,
    setAssetStatuses,
    setActivePath,
    updateActiveProject,
    updateTelemetry,
    registerUndoRedo,
    revealAssetInExplorer,
    reloadFromDisk,
    reloadVersion,
    pushToast,
  } = useProject();
  const { getItemById, resolveItemBlob, pendingEditorAction, consumeEditorAction } = useMediaBin();

  const overrideRes = activeProject?.resolutionOverrides?.[path] ?? null;
  const effectivePackRes = overrideRes ?? (activeProject?.targetResolution ?? 16);
  const overrideResRef = useRef<number | null>(overrideRes);
  overrideResRef.current = overrideRes;
  const effectivePackResRef = useRef<number>(effectivePackRes);
  effectivePackResRef.current = effectivePackRes;
  const isCurrentUneditedRef = useRef(false);
  const vanillaRgbaRef = useRef<{ width: number; height: number; data: Uint8ClampedArray } | null>(null);
  const prevProjectTargetResRef = useRef<number | null>(activeProject?.targetResolution ?? null);

  const [mode, setMode] = useState<TextureMode>('pixel');
  const [show3D, setShow3D] = useState(false); // Collapsed by default to save GPU resources
  const [forceGeneric3D, setForceGeneric3D] = useState(false);
  const [hoveredPixel, setHoveredPixel] = useState<{ x: number; y: number } | null>(null);
  const [hoveredUvRegion, setHoveredUvRegion] = useState<UvRegionMeta | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setForceGeneric3D(false);
    setHoveredPixel(null);
    setHoveredUvRegion(null);
  }, [path]);
  const [imageData, setImageData] = useState<ImageData | null>(null);
  const [hasZeroAlphaRgb, setHasZeroAlphaRgb] = useState(false);
  const [isDamagedBlank, setIsDamagedBlank] = useState(false);
  const [dims, setDims] = useState({ width: 16, height: 16 });
  const [vanillaDims, setVanillaDims] = useState<{ width: number; height: number } | null>(null);
  const [vanillaOverlayData, setVanillaOverlayData] = useState<ImageData | null>(null);
  const [mcmetaRaw, setMcmetaRaw] = useState<string | null>(null);
  const [missing, setMissing] = useState(false);
  const [canvasDirty, setCanvasDirty] = useState(false);
  const [externalDirty, setExternalDirty] = useState(false);
  const [pbrDirty, setPbrDirty] = useState(false);
  const [initialPbrMaps, setInitialPbrMaps] = useState<{
    normalRgba: Uint8ClampedArray | null;
    specularRgba: Uint8ClampedArray | null;
  }>({ normalRgba: null, specularRgba: null });
  const [livePbrMaps, setLivePbrMaps] = useState<LivePbrMaps | null>(null);
  const pbrStudioRef = useRef<PbrMapStudioHandle | null>(null);

  const companionInfo = getPbrCompanionPaths(path);
  const parentDiffuseExists = Boolean(
    companionInfo.companionKind && assets.some((a) => a.path === companionInfo.diffusePath)
  );
  const hasSavedPbr =
    !companionInfo.companionKind &&
    (assets.some((a) => a.path === companionInfo.normalPath) ||
      assets.some((a) => a.path === companionInfo.specularPath));

  // Clear live PBR buffers when switching textures & load saved companion _n/_s maps
  useEffect(() => {
    let cancelled = false;
    setPbrDirty(false);
    setLivePbrMaps(null);
    if (companionInfo.companionKind) {
      setInitialPbrMaps({ normalRgba: null, specularRgba: null });
      return;
    }
    void Promise.all([
      readAssetData(companionInfo.normalPath),
      readAssetData(companionInfo.specularPath),
    ]).then(async ([nBin, sBin]) => {
      if (cancelled) return;
      const nDec = nBin ? await decodePngRgba(nBin.data) : null;
      const sDec = sBin ? await decodePngRgba(sBin.data) : null;
      if (cancelled) return;
      setInitialPbrMaps({
        normalRgba: nDec ? nDec.data : null,
        specularRgba: sDec ? sDec.data : null,
      });
    });
    return () => {
      cancelled = true;
    };
  }, [path, companionInfo.companionKind, companionInfo.normalPath, companionInfo.specularPath, readAssetData]);

  // Honor pending jump from a raw _n/_s companion into parent's PBR tab
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const key = 'packitup:pending-pbr-open';
    const pending = window.sessionStorage.getItem(key);
    if (pending === path) {
      window.sessionStorage.removeItem(key);
      setMode('pbr');
      setShow3D(true);
    }
  }, [path]);

  // Pixelize & Smart Image Drop modal state
  const [pixelizeState, setPixelizeState] = useState<{
    sourceCanvas: HTMLCanvasElement;
    existingCanvas: HTMLCanvasElement | null;
    isFromImport: boolean;
  } | null>(null);
  const [canvasDragOver, setCanvasDragOver] = useState(false);
  const [droppedImage, setDroppedImage] = useState<{
    fileName: string;
    canvas: HTMLCanvasElement;
    previewUrl: string;
  } | null>(null);

  const cloneCanvasSnapshot = (src: HTMLCanvasElement | null): HTMLCanvasElement | null => {
    if (!src || src.width <= 0 || src.height <= 0) return null;
    const copy = document.createElement('canvas');
    copy.width = src.width;
    copy.height = src.height;
    copy.getContext('2d')!.drawImage(src, 0, 0);
    return copy;
  };

  const [showCloneModal, setShowCloneModal] = useState(false);

  // Open in Paint live-sync session
  const [paintSessionId, setPaintSessionId] = useState<string | null>(null);
  const paintSessionRef = useRef<string | null>(null);
  paintSessionRef.current = paintSessionId;
  const desktopAvailable = isDesktopApp();

  const pixelCanvasRef = useRef<PixelArtCanvasHandle | null>(null);
  const liveCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const modeRef = useRef<TextureMode>(mode);
  modeRef.current = mode;
  const dimsRef = useRef(dims);
  dimsRef.current = dims;
  const [liveCanvasSnapshot, setLiveCanvasSnapshot] = useState<HTMLCanvasElement | null>(null);
  const importInputRef = useRef<HTMLInputElement>(null);

  const assetEntry = assets.find((a) => a.path === path);

  const applyRawCanvas = useCallback((canvas: HTMLCanvasElement, notice?: string) => {
    setDims({ width: canvas.width, height: canvas.height });
    setImageData(canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height));
    liveCanvasRef.current = canvas;
    setLiveCanvasSnapshot(canvas);
    setExternalDirty(true);
    if (notice) pushToast(notice, 'info');
  }, [pushToast]);

  const handleIncomingCanvas = useCallback(
    (canvas: HTMLCanvasElement, sourceLabel: string) => {
      const expected = computeTextureCanvasDimensions(
        vanillaDims,
        dims,
        effectivePackRes,
        overrideRes !== null
      );
      if (canvas.width !== expected.width || canvas.height !== expected.height) {
        setPixelizeState({
          sourceCanvas: canvas,
          existingCanvas: cloneCanvasSnapshot(liveCanvasRef.current),
          isFromImport: true,
        });
      } else {
        applyRawCanvas(canvas, `Imported ${sourceLabel}. Click Save Edit to store.`);
      }
    },
    [effectivePackRes, overrideRes, vanillaDims, dims, applyRawCanvas]
  );

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setMissing(false);
    setPixelizeState(null);
    setCanvasDirty(false);
    setExternalDirty(false);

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
          isCurrentUneditedRef.current = false;
          vanillaRgbaRef.current = null;
          setMissing(true);
          setImageData(null);
          setLoading(false);
          return;
        }
        try {
          const isUnedited = vanillaBin ? bin.ownerId === vanillaBin.ownerId : false;
          isCurrentUneditedRef.current = isUnedited;

          // Prefer exact straight-alpha PNG decode so alpha=0 RGB pixels (enderman_eyes.png) are preserved
          const decodedPng = bin.path.toLowerCase().endsWith('.png')
            ? await decodePngRgba(bin.data)
            : null;

          if (cancelled) return;

          const curOverride = overrideResRef.current;
          const curEffectivePackRes = effectivePackResRef.current;

          if (decodedPng) {
            const baseVanillaDims =
              vanillaBin?.width && vanillaBin?.height
                ? { width: vanillaBin.width, height: vanillaBin.height }
                : { width: decodedPng.width, height: decodedPng.height };

            vanillaRgbaRef.current = isUnedited
              ? {
                  width: decodedPng.width,
                  height: decodedPng.height,
                  data: new Uint8ClampedArray(decodedPng.data),
                }
              : null;

            const shouldAutoScale = isUnedited || curOverride !== null;
            const target = shouldAutoScale
              ? computeTextureCanvasDimensions(
                  baseVanillaDims,
                  { width: decodedPng.width, height: decodedPng.height },
                  curEffectivePackRes,
                  curOverride !== null
                )
              : { width: decodedPng.width, height: decodedPng.height };

            const workingRgba =
              target.width !== decodedPng.width || target.height !== decodedPng.height
                ? resampleRgbaNearest(
                    decodedPng.data,
                    decodedPng.width,
                    decodedPng.height,
                    target.width,
                    target.height
                  )
                : decodedPng.data;

            const imgData = new ImageData(
              new Uint8ClampedArray(workingRgba.buffer as ArrayBuffer),
              target.width,
              target.height
            );
            const canvas = document.createElement('canvas');
            canvas.width = target.width;
            canvas.height = target.height;
            canvas.getContext('2d')!.putImageData(imgData, 0, 0);

            setDims(target);
            setImageData(imgData);
            setHasZeroAlphaRgb(decodedPng.hasZeroAlphaRgb);
            if (!vanillaBin?.width && !vanillaBin?.height) {
              setVanillaDims({ width: decodedPng.width, height: decodedPng.height });
            }

            // Detect edited textures that were wiped blank while vanilla has real pixels
            let damaged = false;
            if (vanillaBin) {
              const vanDecoded = await decodePngRgba(vanillaBin.data);
              if (vanDecoded) {
                const vanScaled =
                  vanDecoded.width !== target.width || vanDecoded.height !== target.height
                    ? resampleRgbaNearest(
                        vanDecoded.data,
                        vanDecoded.width,
                        vanDecoded.height,
                        target.width,
                        target.height
                      )
                    : vanDecoded.data;
                setVanillaOverlayData(
                  new ImageData(
                    new Uint8ClampedArray(vanScaled.buffer as ArrayBuffer),
                    target.width,
                    target.height
                  )
                );
                if (
                  isCompletelyBlankRgba(decodedPng.data) &&
                  bin.ownerId !== vanillaBin.ownerId &&
                  !isCompletelyBlankRgba(vanDecoded.data)
                ) {
                  damaged = true;
                }
              } else {
                setVanillaOverlayData(null);
              }
            } else {
              setVanillaOverlayData(null);
            }
            setIsDamagedBlank(damaged);

            liveCanvasRef.current = canvas;
            setLiveCanvasSnapshot(canvas);
          } else {
            const rawCanvas = await decodeImageBufferToCanvas(bin.data, bin.mimeType);
            if (cancelled) return;
            const rawImg = rawCanvas.getContext('2d')!.getImageData(0, 0, rawCanvas.width, rawCanvas.height);
            const baseVanillaDims =
              vanillaBin?.width && vanillaBin?.height
                ? { width: vanillaBin.width, height: vanillaBin.height }
                : { width: rawCanvas.width, height: rawCanvas.height };

            vanillaRgbaRef.current = isUnedited
              ? {
                  width: rawCanvas.width,
                  height: rawCanvas.height,
                  data: new Uint8ClampedArray(rawImg.data),
                }
              : null;

            const shouldAutoScale = isUnedited || curOverride !== null;
            const target = shouldAutoScale
              ? computeTextureCanvasDimensions(
                  baseVanillaDims,
                  { width: rawCanvas.width, height: rawCanvas.height },
                  curEffectivePackRes,
                  curOverride !== null
                )
              : { width: rawCanvas.width, height: rawCanvas.height };

            let canvas = rawCanvas;
            let imgData = rawImg;
            if (target.width !== rawCanvas.width || target.height !== rawCanvas.height) {
              const resampled = resampleRgbaNearest(
                rawImg.data,
                rawCanvas.width,
                rawCanvas.height,
                target.width,
                target.height
              );
              imgData = new ImageData(
                new Uint8ClampedArray(resampled.buffer as ArrayBuffer),
                target.width,
                target.height
              );
              canvas = document.createElement('canvas');
              canvas.width = target.width;
              canvas.height = target.height;
              canvas.getContext('2d')!.putImageData(imgData, 0, 0);
            }

            setDims(target);
            setImageData(imgData);
            setHasZeroAlphaRgb(hasZeroAlphaRgbPixels(imgData.data));
            setIsDamagedBlank(false);
            if (!vanillaBin?.width && !vanillaBin?.height) {
              setVanillaDims({ width: rawCanvas.width, height: rawCanvas.height });
            }
            liveCanvasRef.current = canvas;
            setLiveCanvasSnapshot(canvas);
          }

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
  }, [path, readAssetData, readVanillaAssetData, reloadVersion]);

  // Live-update unedited texture grid if Project Settings targetResolution changes
  useEffect(() => {
    const nextRes = activeProject?.targetResolution ?? null;
    const prevRes = prevProjectTargetResRef.current;
    prevProjectTargetResRef.current = nextRes;
    if (!nextRes || prevRes === null || nextRes === prevRes) return;
    if (loading || overrideRes !== null || !isCurrentUneditedRef.current) return;
    const base = vanillaRgbaRef.current;
    if (!base) return;

    const target = computeTextureCanvasDimensions(
      { width: base.width, height: base.height },
      { width: base.width, height: base.height },
      nextRes,
      false
    );
    if (target.width === dimsRef.current.width && target.height === dimsRef.current.height) return;

    const resampled = resampleRgbaNearest(base.data, base.width, base.height, target.width, target.height);
    const nextImgData = new ImageData(
      new Uint8ClampedArray(resampled.buffer as ArrayBuffer),
      target.width,
      target.height
    );
    const c = document.createElement('canvas');
    c.width = target.width;
    c.height = target.height;
    c.getContext('2d')!.putImageData(nextImgData, 0, 0);
    setDims(target);
    setImageData(nextImgData);
    setHasZeroAlphaRgb(hasZeroAlphaRgbPixels(resampled));
    liveCanvasRef.current = c;
    setLiveCanvasSnapshot(c);
  }, [activeProject?.targetResolution, loading, overrideRes]);

  const handleResolutionOverrideChange = async (rawValue: string) => {
    if (!activeProject) return;
    const nextOverride = rawValue === '' ? null : Number(rawValue);
    const nextOverrides = { ...(activeProject.resolutionOverrides ?? {}) };
    if (nextOverride === null) {
      delete nextOverrides[path];
    } else {
      nextOverrides[path] = nextOverride;
    }
    await updateActiveProject({ resolutionOverrides: nextOverrides });

    const nextPackRes = nextOverride ?? activeProject.targetResolution;
    const target = computeTextureCanvasDimensions(
      vanillaDims,
      dims,
      nextPackRes,
      nextOverride !== null
    );

    if (target.width !== dims.width || target.height !== dims.height) {
      const currentImg = pixelCanvasRef.current?.getCompositeImageData() ?? imageData;
      if (currentImg) {
        const resampled = resampleRgbaNearest(
          currentImg.data,
          currentImg.width,
          currentImg.height,
          target.width,
          target.height
        );
        const nextImgData = new ImageData(
          new Uint8ClampedArray(resampled.buffer as ArrayBuffer),
          target.width,
          target.height
        );
        const c = document.createElement('canvas');
        c.width = target.width;
        c.height = target.height;
        c.getContext('2d')!.putImageData(nextImgData, 0, 0);
        setDims(target);
        setImageData(nextImgData);
        setHasZeroAlphaRgb(hasZeroAlphaRgbPixels(resampled));
        liveCanvasRef.current = c;
        setLiveCanvasSnapshot(c);
        setExternalDirty(true);
      }
    }

    if (nextOverride === null) {
      pushToast(`Grid reset to project default (${activeProject.targetResolution}x → ${target.width}×${target.height}).`, 'info');
    } else {
      pushToast(`Grid overridden to ${nextOverride}x (${target.width}×${target.height}).`, 'info');
    }
  };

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

  // Stop active Paint watcher when switching textures or unmounting
  useEffect(() => {
    return () => {
      const id = paintSessionRef.current;
      if (id) {
        void getDesktopBridge()?.stopPaintWatch(id);
        paintSessionRef.current = null;
      }
      setPaintSessionId(null);
    };
  }, [path]);

  // Listen for live PNG updates from Microsoft Paint
  useEffect(() => {
    const bridge = getDesktopBridge();
    if (!bridge) return;
    const unsubscribe = bridge.onPaintFileUpdated(({ sessionId, data }) => {
      if (!paintSessionRef.current || sessionId !== paintSessionRef.current) return;
      void (async () => {
        try {
          const buf = data.slice().buffer;
          const canvas = await decodeImageBufferToCanvas(buf, 'image/png');
          const curDims = dimsRef.current;
          if (
            canvas.width === curDims.width &&
            canvas.height === curDims.height &&
            pixelCanvasRef.current &&
            modeRef.current === 'pixel'
          ) {
            const imgData = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height);
            pixelCanvasRef.current.replaceAllWithUndo(imgData);
          } else {
            applyRawCanvas(canvas);
          }
          pushToast('Synced from Paint — click Save Edit to save.', 'success');
        } catch {
          pushToast('Could not decode updated PNG from Paint.', 'error');
        }
      })();
    });
    return unsubscribe;
  }, [applyRawCanvas, pushToast]);

  const handleOpenInPaint = async () => {
    const bridge = getDesktopBridge();
    if (!bridge) {
      pushToast('Open in Paint requires the PackItUp Windows (.exe) app.', 'info');
      return;
    }
    const src = liveCanvasRef.current;
    if (!src) return;
    try {
      if (paintSessionRef.current) {
        await bridge.stopPaintWatch(paintSessionRef.current);
        setPaintSessionId(null);
      }
      const pngBuf = await canvasToPngBuffer(src);
      const fileName = path.split('/').pop() ?? 'texture.png';
      const result = await bridge.openInPaint(fileName, new Uint8Array(pngBuf));
      if ('error' in result) {
        pushToast(result.error, 'error');
        return;
      }
      setPaintSessionId(result.sessionId);
      pushToast(`Opened ${fileName} in Paint. Save (Ctrl+S) in Paint to live-sync.`, 'info');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to open image in Paint.', 'error');
    }
  };

  const handleStopPaintSync = async () => {
    const id = paintSessionRef.current;
    if (!id) return;
    await getDesktopBridge()?.stopPaintWatch(id);
    setPaintSessionId(null);
    pushToast('Stopped Paint live sync.', 'info');
  };

  const handleCompositeChange = useCallback((canvas: HTMLCanvasElement) => {
    liveCanvasRef.current = canvas;
    if (show3D || mode !== 'pixel') {
      setLiveCanvasSnapshot(canvas);
    }
  }, [show3D, mode]);

  const handleSave = async (): Promise<boolean> => {
    if (mode === 'pbr' && pbrStudioRef.current) {
      return pbrStudioRef.current.save();
    }
    // Use lossless straight-alpha PNG encoder when saving from Pixel Art mode
    let buf: ArrayBuffer;
    const straightImg = mode === 'pixel' ? pixelCanvasRef.current?.getCompositeImageData() : null;
    if (straightImg) {
      buf = await encodePngRgba(straightImg.width, straightImg.height, straightImg.data);
      setHasZeroAlphaRgb(hasZeroAlphaRgbPixels(straightImg.data));
      setIsDamagedBlank(false);
    } else if (liveCanvasRef.current) {
      buf = await canvasToPngBuffer(liveCanvasRef.current);
    } else {
      return false;
    }
    await saveAssetEdit(path, buf, { markStatus: assetEntry?.status === 'completed' ? 'completed' : 'wip', mimeType: 'image/png' });
    setCanvasDirty(false);
    setExternalDirty(false);
    pushToast(`Saved ${path.split('/').pop()} (straight-alpha lossless PNG).`, 'success');
    return true;
  };

  useEditorDirtyGuard(
    path,
    !loading && !missing && (mode === 'pbr' ? pbrDirty : canvasDirty || externalDirty),
    handleSave
  );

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

  const handleCloneApply = async (payload: CloneSelectionPayload) => {
    const fileName = payload.sourcePath.split('/').pop() ?? 'cloned.png';
    if (payload.action === 'save-now') {
      await saveAssetEdit(path, payload.data, { markStatus: 'completed', mimeType: 'image/png' });
      const c = await decodeImageBufferToCanvas(payload.data, 'image/png');
      applyRawCanvas(c, `Cloned & saved ${fileName} → ${path.split('/').pop()}.`);
      setCanvasDirty(false);
      setExternalDirty(false);
      return;
    }
    const c = await decodeImageBufferToCanvas(payload.data, payload.mimeType || 'image/png');
    if (payload.action === 'insert-layer') {
      const imgData = c.getContext('2d')!.getImageData(0, 0, c.width, c.height);
      if (pixelCanvasRef.current && mode === 'pixel') {
        pixelCanvasRef.current.addLayerWithUndo(imgData, fileName.replace(/\.png$/i, ''));
        pushToast(`Added ${fileName} as new layer (Ctrl+Z to undo).`, 'success');
      } else {
        applyRawCanvas(c, `Cloned ${fileName}. Click Save Edit to store.`);
      }
      return;
    }
    handleIncomingCanvas(c, fileName);
  };

  const openPixelizeForCurrent = () => {
    const src = pixelCanvasRef.current?.getActiveLayerCanvas() ?? liveCanvasRef.current;
    if (!src) return;
    setPixelizeState({
      sourceCanvas: src,
      existingCanvas: cloneCanvasSnapshot(liveCanvasRef.current),
      isFromImport: false,
    });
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

  const handleMediaBinImageImport = useCallback(
    async (itemId: string, openPixelizeDirectly = false) => {
      const item = getItemById(itemId);
      if (!item || item.kind !== 'image') {
        if (item) {
          pushToast(`"${item.name}" is ${item.kind} — drop it on a sound file instead.`, 'warning');
        }
        return;
      }
      const blob = await resolveItemBlob(item);
      if (!blob) return;
      try {
        const buf = await blob.arrayBuffer();
        const canvas = await decodeImageBufferToCanvas(buf, item.mimeType || 'image/png');
        if (openPixelizeDirectly) {
          setPixelizeState({
            sourceCanvas: canvas,
            existingCanvas: cloneCanvasSnapshot(liveCanvasRef.current),
            isFromImport: true,
          });
          return;
        }
        const previewUrl = URL.createObjectURL(blob);
        setDroppedImage({ fileName: item.originalFileName, canvas, previewUrl });
      } catch {
        pushToast(`Could not decode image "${item.name}".`, 'error');
      }
    },
    [getItemById, resolveItemBlob, pushToast]
  );

  // Consume "Send to Active Editor" / "Open in Pixelize" / Explorer drop actions targeting this texture
  useEffect(() => {
    if (loading || missing || !activeProject) return;
    if (!pendingEditorAction) return;
    if (pendingEditorAction.targetPath && pendingEditorAction.targetPath !== path) return;
    const item = getItemById(pendingEditorAction.itemId);
    if (!item || item.kind !== 'image') return;
    const act = pendingEditorAction;
    consumeEditorAction(act.seq);
    void handleMediaBinImageImport(act.itemId, act.mode === 'pixelize');
  }, [
    loading,
    missing,
    activeProject,
    pendingEditorAction,
    path,
    getItemById,
    consumeEditorAction,
    handleMediaBinImageImport,
  ]);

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

  const handleImageDropAction = (action: ImageDropAction) => {
    if (!droppedImage) return;
    const { canvas, fileName, previewUrl } = droppedImage;
    URL.revokeObjectURL(previewUrl);
    setDroppedImage(null);

    if (action.kind === 'pixelize') {
      setPixelizeState({
        sourceCanvas: canvas,
        existingCanvas: cloneCanvasSnapshot(liveCanvasRef.current),
        isFromImport: true,
      });
      return;
    }
    if (action.kind === 'replace-resize') {
      applyRawCanvas(canvas, `Replaced & resized canvas to ${canvas.width}×${canvas.height}. Click Save Edit to store.`);
      return;
    }
    const targetW = dims.width;
    const targetH = dims.height;
    const out = document.createElement('canvas');
    out.width = targetW;
    out.height = targetH;
    const ctx = out.getContext('2d')!;
    ctx.imageSmoothingEnabled = false;
    if (action.kind === 'layer' && action.mode === 'center') {
      const dx = Math.round((targetW - canvas.width) / 2);
      const dy = Math.round((targetH - canvas.height) / 2);
      ctx.drawImage(canvas, dx, dy);
    } else {
      ctx.drawImage(canvas, 0, 0, targetW, targetH);
    }
    const imgData = ctx.getImageData(0, 0, targetW, targetH);
    if (action.kind === 'layer' && pixelCanvasRef.current && mode === 'pixel') {
      pixelCanvasRef.current.addLayerWithUndo(imgData, fileName.replace(/\.[^.]+$/, ''));
      pushToast(`Added ${fileName} as new layer (Ctrl+Z to undo).`, 'success');
    } else if (pixelCanvasRef.current && mode === 'pixel') {
      pixelCanvasRef.current.replaceAllWithUndo(imgData);
      pushToast(`Replaced texture with ${fileName} (Ctrl+Z to undo).`, 'success');
    } else {
      applyRawCanvas(out, `Replaced with ${fileName}. Click Save Edit to store.`);
    }
  };

  return (
    <div
      className="relative flex-1 min-h-0 flex flex-col bg-[var(--bg-app)]"
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes('Files') && !hasMediaBinDrag(e.dataTransfer)) return;
        e.preventDefault();
        setCanvasDragOver(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
        setCanvasDragOver(false);
      }}
      onDrop={async (e) => {
        const binPayload = parseMediaBinDrag(e.dataTransfer);
        if (binPayload) {
          e.preventDefault();
          setCanvasDragOver(false);
          await handleMediaBinImageImport(binPayload.itemId, false);
          return;
        }
        if (!e.dataTransfer.files || e.dataTransfer.files.length === 0) return;
        e.preventDefault();
        setCanvasDragOver(false);
        const f = e.dataTransfer.files[0];
        if (!f || !/\.(png|jpe?g|webp|bmp|gif)$/i.test(f.name)) return;
        try {
          const buf = await f.arrayBuffer();
          const canvas = await decodeImageBufferToCanvas(buf, f.type || 'image/png');
          const previewUrl = URL.createObjectURL(f);
          setDroppedImage({ fileName: f.name, canvas, previewUrl });
        } catch {
          pushToast(`Could not decode dropped image ${f.name}.`, 'error');
        }
      }}
    >
      {canvasDragOver && (
        <div className="pointer-events-none absolute inset-2 z-40 border border-dashed border-[var(--accent)] bg-[#121214]/80 flex items-center justify-center">
          <span className="px-3 py-1.5 bg-[#18181b] border border-[var(--accent)] font-mono-tech text-xs text-[var(--accent)]">
            Drop image to import into {path.split('/').pop()}
          </span>
        </div>
      )}
      <input ref={importInputRef} type="file" accept="image/*" onChange={handleImportFile} className="hidden" />

      {/* Editor Sub-Toolbar */}
      <div className="min-h-9 py-1 px-2.5 shrink-0 flex flex-wrap items-center justify-between gap-2 bg-[var(--bg-panel)] border-b border-[var(--border)]">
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
          {!companionInfo.companionKind && (
            <ToolButton
              size="xs"
              active={mode === 'pbr'}
              title="Open LabPBR 1.3 Shader Map Studio (_n.png / _s.png)"
              onClick={() => {
                if (liveCanvasRef.current) setLiveCanvasSnapshot(liveCanvasRef.current);
                setMode('pbr');
                setShow3D(true);
              }}
            >
              <PixelIcon name="sparkles" size={16} />
              PBR (LabPBR)
              {hasSavedPbr && (
                <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent)] ml-0.5" />
              )}
            </ToolButton>
          )}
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
          {paintSessionId && (
            <div
              className="h-6 px-1.5 flex items-center gap-1 bg-[var(--bg-elevated)] border border-[var(--accent)]/60 rounded-[2px] text-[10px] font-mono-tech text-[var(--accent)]"
              title="Watching temporary PNG for saves from Microsoft Paint"
            >
              <span className="w-1.5 h-1.5 bg-[var(--accent)] rounded-full" />
              <span>Paint Sync</span>
              <button
                type="button"
                onClick={() => void handleStopPaintSync()}
                className="ml-0.5 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                aria-label="Stop Paint sync"
                title="Stop watching Paint file"
              >
                <PixelIcon name="close" size={16} className="w-3 h-3" />
              </button>
            </div>
          )}
          <ToolButton
            size="xs"
            variant="ghost"
            disabled={!desktopAvailable}
            title={
              desktopAvailable
                ? 'Open current texture in Microsoft Paint with live auto-sync'
                : 'Open in Paint requires the PackItUp Windows (.exe) app'
            }
            onClick={() => void handleOpenInPaint()}
          >
            <PixelIcon name="palette" size={16} />
            Open in Paint
          </ToolButton>
          {isTitleScreenAssetPath(path) && (
            <ToolButton
              size="xs"
              title="Open in Title Screen Studio live preview"
              onClick={() => {
                const targetTab = getTitleScreenTabForPath(path);
                setPendingTitleScreenTab(targetTab, targetTab === 'loading');
                setActivePath(TITLE_SCREEN_STUDIO_PATH);
              }}
            >
              <PixelIcon name="image" size={16} />
              Open in Title Screen Studio
            </ToolButton>
          )}
          {!isTitleScreenAssetPath(path) && isHudGuiAssetPath(path) && (
            <ToolButton
              size="xs"
              title="Open in HUD & GUI Studio live preview"
              onClick={() => {
                setPendingHudGuiTab(getHudGuiTabForPath(path));
                setActivePath(HUD_GUI_STUDIO_PATH);
              }}
            >
              <PixelIcon name="grid" size={16} />
              Open in HUD &amp; GUI Studio
            </ToolButton>
          )}
          {isPaintingAssetPath(path) && (
            <ToolButton
              size="xs"
              title="Open in Painting Wall Studio"
              onClick={() => {
                setPendingPaintingPath(path);
                setActivePath(PAINTING_STUDIO_PATH);
              }}
            >
              <PixelIcon name="image" size={16} />
              Open in Painting Studio
            </ToolButton>
          )}
          <ToolButton size="xs" variant="ghost" title="Clone from another Minecraft texture" onClick={() => setShowCloneModal(true)}>
            <PixelIcon name="copy" size={16} />
            Clone From...
          </ToolButton>
          <ToolButton size="xs" variant="ghost" title="Import image from PC" onClick={() => importInputRef.current?.click()}>
            <PixelIcon name="upload" size={16} />
            Import
          </ToolButton>
          <ToolButton size="xs" variant="ghost" title="Import image from URL" onClick={() => void handleImportUrl()}>
            <PixelIcon name="external" size={16} />
            URL
          </ToolButton>
          {isDesktop && (
            <>
              <ToolButton size="xs" variant="ghost" title="Open file in Windows Explorer" onClick={() => void revealAssetInExplorer(path)}>
                <PixelIcon name="folder" size={16} />
              </ToolButton>
              <ToolButton size="xs" variant="ghost" title="Reload this file from disk" onClick={() => void reloadFromDisk(path)}>
                <PixelIcon name="refresh" size={16} />
              </ToolButton>
            </>
          )}

          <select
            value={overrideRes !== null ? String(overrideRes) : ''}
            onChange={(e) => void handleResolutionOverrideChange(e.target.value)}
            title={
              overrideRes !== null
                ? `Per-texture grid override (${overrideRes}x → ${dims.width}×${dims.height}). Select Project default to clear.`
                : `Editing grid matches project resolution (${activeProject.targetResolution}x → ${dims.width}×${dims.height})`
            }
            className={`h-6 px-1.5 text-[11px] font-mono-tech bg-[var(--bg-elevated)] border rounded-[2px] ${
              overrideRes !== null
                ? 'border-[var(--accent)] text-[var(--accent)]'
                : 'border-[var(--border)] text-[var(--text-primary)]'
            }`}
          >
            <option value="">Grid: Project ({activeProject.targetResolution}x)</option>
            {RESOLUTION_OPTIONS.map((res) => (
              <option key={res} value={String(res)}>
                Grid: {res}x
              </option>
            ))}
          </select>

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
            <ToolButton
              size="xs"
              variant="ghost"
              title="Repair texture by restoring its untouched vanilla version"
              onClick={() => void resetAssetToVanilla([path])}
            >
              <PixelIcon name="refresh" size={16} />
              Repair (Vanilla)
            </ToolButton>
          )}
          <ToolButton size="xs" variant="primary" onClick={() => void handleSave()}>
            <PixelIcon name="save" size={16} />
            {(canvasDirty || externalDirty) ? 'Save Edit *' : 'Save Edit'}
          </ToolButton>
        </div>
      </div>

      {/* Raw LabPBR companion shortcut banner */}
      {parentDiffuseExists && companionInfo.companionKind && (
        <div className="px-3 py-1.5 shrink-0 flex items-center justify-between gap-2 bg-[var(--accent-muted)] border-b border-[var(--accent)]/40 text-[10px] text-[var(--text-primary)]">
          <span>
            Viewing raw LabPBR <span className="font-mono-tech">{companionInfo.companionKind === 'normal' ? '_n.png' : '_s.png'}</span> companion map for{' '}
            <span className="font-mono-tech">{companionInfo.diffusePath.split('/').pop()}</span>.
          </span>
          <ToolButton
            size="xs"
            variant="primary"
            onClick={() => {
              window.sessionStorage.setItem('packitup:pending-pbr-open', companionInfo.diffusePath);
              setActivePath(companionInfo.diffusePath);
            }}
          >
            <PixelIcon name="sparkles" size={16} />
            Open Parent in PBR Studio
          </ToolButton>
        </div>
      )}

      {/* Emissive straight-alpha notice & damaged texture repair strip */}
      {isDamagedBlank && assetEntry?.edited && (
        <div className="px-3 py-1.5 shrink-0 flex items-center justify-between gap-2 bg-[var(--danger-muted)] border-b border-[var(--danger)]/50 text-[11px] text-[var(--danger)]">
          <span>
            This edited texture is completely blank while vanilla has pixel data. Click Repair to restore it.
          </span>
          <ToolButton size="xs" variant="primary" onClick={() => void resetAssetToVanilla([path])}>
            <PixelIcon name="refresh" size={16} />
            Repair (Restore Vanilla)
          </ToolButton>
        </div>
      )}
      {!isDamagedBlank && (hasZeroAlphaRgb || path.toLowerCase().includes('_eyes.png')) && (
        <div className="px-3 py-1 shrink-0 flex items-center justify-between gap-2 bg-[var(--accent-muted)] border-b border-[var(--accent)]/40 text-[10px] text-[var(--text-primary)]">
          <span>
            Straight-alpha preservation active: Minecraft emissive textures (like <span className="font-mono-tech">enderman_eyes.png</span>) store glowing RGB at <span className="font-mono-tech">alpha = 0</span>. PackItUp preserves those pixels losslessly on load &amp; save.
          </span>
        </div>
      )}

      {/* Main Editor Mode */}
      <div className="flex-1 min-h-0 flex flex-col">
        {mode === 'pixel' && (
          <PixelArtCanvas
            key={`${path}:${dims.width}x${dims.height}`}
            ref={pixelCanvasRef}
            width={dims.width}
            height={dims.height}
            initialImageData={imageData}
            vanillaImageData={vanillaOverlayData}
            initialHasZeroAlphaRgb={hasZeroAlphaRgb}
            isEmissiveEyes={path.toLowerCase().includes('_eyes.png')}
            onOpenPixelize={openPixelizeForCurrent}
            onOpenClone={() => setShowCloneModal(true)}
            onResetVanilla={assetEntry?.edited ? () => void resetAssetToVanilla([path]) : undefined}
            highlightUvRect={(() => {
              if (!show3D || forceGeneric3D || !hoveredUvRegion) return null;
              const det = detectEquipmentAsset(path);
              if (!det) return null;
              if (getEquipmentSheetForKind(det.kind) !== hoveredUvRegion.sheet) return null;
              const sx = dims.width / hoveredUvRegion.texW;
              const sy = dims.height / hoveredUvRegion.texH;
              return {
                x: hoveredUvRegion.u * sx,
                y: hoveredUvRegion.v * sy,
                w: hoveredUvRegion.w * sx,
                h: hoveredUvRegion.h * sy,
                label: hoveredUvRegion.label,
              };
            })()}
            onHoverPixel={show3D && !forceGeneric3D && isEquipmentTexturePath(path) ? setHoveredPixel : undefined}
            onCompositeChange={handleCompositeChange}
            onDirtyChange={setCanvasDirty}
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
              setCanvasDirty(false);
              setExternalDirty(false);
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

        {mode === 'pbr' && imageData && !companionInfo.companionKind && (
          <PbrMapStudio
            ref={pbrStudioRef}
            diffusePath={path}
            normalPath={companionInfo.normalPath}
            specularPath={companionInfo.specularPath}
            diffuseWidth={dims.width}
            diffuseHeight={dims.height}
            diffuseRgba={imageData.data}
            initialNormalRgba={initialPbrMaps.normalRgba}
            initialSpecularRgba={initialPbrMaps.specularRgba}
            hasSavedCompanions={hasSavedPbr}
            onLivePbrChange={setLivePbrMaps}
            onSavePbrMaps={async (maps) => {
              const [nBuf, sBuf] = await Promise.all([
                encodePngRgba(maps.width, maps.height, maps.normalRgba),
                encodePngRgba(maps.width, maps.height, maps.specularRgba),
              ]);
              await applyBatchEdits(
                [
                  { path: companionInfo.normalPath, data: nBuf, mimeType: 'image/png', markStatus: 'completed' },
                  { path: companionInfo.specularPath, data: sBuf, mimeType: 'image/png', markStatus: 'completed' },
                ],
                [],
                'Save LabPBR Maps'
              );
              setInitialPbrMaps({
                normalRgba: new Uint8ClampedArray(maps.normalRgba),
                specularRgba: new Uint8ClampedArray(maps.specularRgba),
              });
              pushToast(`Saved ${companionInfo.normalPath.split('/').pop()} & ${companionInfo.specularPath.split('/').pop()}.`, 'success');
            }}
            onClearPbrMaps={async () => {
              const toRemove = [companionInfo.normalPath, companionInfo.specularPath].filter((p) =>
                assets.some((a) => a.path === p)
              );
              if (toRemove.length > 0) {
                await resetAssetToVanilla(toRemove);
              }
              setInitialPbrMaps({ normalRgba: null, specularRgba: null });
              pushToast('Cleared LabPBR companion maps.', 'info');
            }}
            onDirtyChange={setPbrDirty}
            onRegisterUndoRedo={registerUndoRedo}
          />
        )}

        {show3D && (
          <DockablePanel id="preview3d" title="3D Preview">
            {isEquipmentTexturePath(path) && !forceGeneric3D ? (
              <Equipment3DPreview
                texturePath={path}
                liveCanvas={liveCanvasSnapshot}
                hoveredPixel={hoveredPixel}
                onHoverUvRegion={setHoveredUvRegion}
                onRequestCanvasRefresh={() => {
                  if (liveCanvasRef.current) {
                    const copy = cloneCanvasSnapshot(liveCanvasRef.current);
                    if (copy) setLiveCanvasSnapshot(copy);
                  }
                }}
                onSwitchToGeneric3D={() => setForceGeneric3D(true)}
              />
            ) : (
              <Texture3DPreview
                texturePath={path}
                liveCanvas={liveCanvasSnapshot}
                resolveSiblingTexture={resolveSiblingTexture}
                livePbrMaps={mode === 'pbr' ? livePbrMaps : null}
                preferPbrLit={mode === 'pbr'}
              />
            )}
          </DockablePanel>
        )}
      </div>

      {pixelizeState && (
        <PixelizeModal
          sourceCanvas={pixelizeState.sourceCanvas}
          existingCanvas={pixelizeState.existingCanvas}
          vanillaDims={vanillaDims}
          currentDims={dims}
          packResolution={effectivePackRes}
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
      {showCloneModal && (
        <CloneAssetModal
          targetPath={path}
          onApply={handleCloneApply}
          onClose={() => setShowCloneModal(false)}
        />
      )}
      {droppedImage && (
        <ImageDropModal
          fileName={droppedImage.fileName}
          targetName={path.split('/').pop() ?? path}
          sourceWidth={droppedImage.canvas.width}
          sourceHeight={droppedImage.canvas.height}
          canvasWidth={dims.width}
          canvasHeight={dims.height}
          previewUrl={droppedImage.previewUrl}
          onSelect={handleImageDropAction}
          onClose={() => {
            URL.revokeObjectURL(droppedImage.previewUrl);
            setDroppedImage(null);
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
