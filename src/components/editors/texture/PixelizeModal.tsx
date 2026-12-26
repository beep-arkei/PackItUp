import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  DEFAULT_PIXELIZE_OPTIONS,
  computeRecommendedDimensions,
  computeSourceRect,
  pixelizeImageData,
  type DitherMode,
  type DownsampleAlgo,
  type FramingMode,
  type PixelizeOptions,
} from '../../../core/pixelize';
import { ToolButton } from '../../ui/ToolButton';
import { PixelIcon } from '../../ui/PixelIcon';
import { PrecisionSlider } from '../../ui/PrecisionSlider';
import { ToggleSwitch } from '../../ui/ToggleSwitch';

interface PixelizeModalProps {
  sourceCanvas: HTMLCanvasElement;
  existingCanvas?: HTMLCanvasElement | null;
  vanillaDims: { width: number; height: number } | null;
  currentDims: { width: number; height: number };
  lockedTargetDims?: { width: number; height: number } | null;
  packResolution: number;
  isFromImport: boolean;
  onReplace: (imageData: ImageData) => void;
  onAddAsLayer: (imageData: ImageData) => void;
  onImportRaw?: () => void;
  onClose: () => void;
}

interface PanDragState {
  mode: 'crop-box' | 'pan-image';
  startX: number;
  startY: number;
  origPanX: number;
  origPanY: number;
  scaleX: number;
  scaleY: number;
  maxOffsetX: number;
  maxOffsetY: number;
}

function drawBeforeWithCropFrame(
  target: HTMLCanvasElement | null,
  sourceCanvas: HTMLCanvasElement,
  cropRect: ReturnType<typeof computeSourceRect>,
  isCover: boolean,
  existingCanvas: HTMLCanvasElement | null | undefined,
  showOverlay: boolean,
  overlayOpacity: number
): void {
  if (!target) return;
  const sw = sourceCanvas.width;
  const sh = sourceCanvas.height;
  target.width = sw;
  target.height = sh;
  const ctx = target.getContext('2d')!;
  ctx.clearRect(0, 0, sw, sh);
  ctx.drawImage(sourceCanvas, 0, 0);

  if (!isCover) return;

  const { sx, sy, sWidth, sHeight } = cropRect;

  // Dim exterior outside crop box using even-odd fill
  ctx.save();
  ctx.fillStyle = 'rgba(0, 0, 0, 0.58)';
  ctx.beginPath();
  ctx.rect(0, 0, sw, sh);
  ctx.rect(sx, sy, sWidth, sHeight);
  ctx.fill('evenodd');
  ctx.restore();

  // Translucent existing texture overlay inside the crop frame
  if (showOverlay && existingCanvas) {
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.globalAlpha = overlayOpacity / 100;
    ctx.drawImage(existingCanvas, sx, sy, sWidth, sHeight);
    ctx.restore();
  }

  // Crisp accent crop frame border & corner brackets scaled to source resolution
  const accent =
    getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#d99b38';
  const stroke = Math.max(2, Math.round(Math.max(sw, sh) / 220));
  const corner = Math.max(stroke * 5, Math.min(sWidth, sHeight) * 0.14);

  ctx.save();
  ctx.strokeStyle = accent;
  ctx.lineWidth = stroke;
  ctx.strokeRect(sx + stroke / 2, sy + stroke / 2, Math.max(0, sWidth - stroke), Math.max(0, sHeight - stroke));

  // Subtle center crosshair
  const cx = sx + sWidth / 2;
  const cy = sy + sHeight / 2;
  const arm = Math.max(stroke * 3, Math.min(sWidth, sHeight) * 0.045);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
  ctx.lineWidth = Math.max(1, Math.round(stroke * 0.6));
  ctx.beginPath();
  ctx.moveTo(cx - arm, cy);
  ctx.lineTo(cx + arm, cy);
  ctx.moveTo(cx, cy - arm);
  ctx.lineTo(cx, cy + arm);
  ctx.stroke();

  // Bold corner brackets
  ctx.strokeStyle = accent;
  ctx.lineWidth = Math.max(2, Math.round(stroke * 1.6));
  ctx.beginPath();
  // TL
  ctx.moveTo(sx, sy + corner);
  ctx.lineTo(sx, sy);
  ctx.lineTo(sx + corner, sy);
  // TR
  ctx.moveTo(sx + sWidth - corner, sy);
  ctx.lineTo(sx + sWidth, sy);
  ctx.lineTo(sx + sWidth, sy + corner);
  // BR
  ctx.moveTo(sx + sWidth, sy + sHeight - corner);
  ctx.lineTo(sx + sWidth, sy + sHeight);
  ctx.lineTo(sx + sWidth - corner, sy + sHeight);
  // BL
  ctx.moveTo(sx + corner, sy + sHeight);
  ctx.lineTo(sx, sy + sHeight);
  ctx.lineTo(sx, sy + sHeight - corner);
  ctx.stroke();
  ctx.restore();
}

export const PixelizeModal: React.FC<PixelizeModalProps> = ({
  sourceCanvas,
  existingCanvas = null,
  vanillaDims,
  currentDims,
  lockedTargetDims = null,
  packResolution,
  isFromImport,
  onReplace,
  onAddAsLayer,
  onImportRaw,
  onClose,
}) => {
  const recommended = useMemo(
    () => computeRecommendedDimensions(vanillaDims, currentDims, packResolution),
    [vanillaDims, currentDims, packResolution]
  );

  const initialTarget = lockedTargetDims ?? recommended;

  const [opts, setOpts] = useState<PixelizeOptions>({
    ...DEFAULT_PIXELIZE_OPTIONS,
    targetWidth: initialTarget.width,
    targetHeight: initialTarget.height,
  });
  const [aspectLocked, setAspectLocked] = useState(true);
  const [viewMode, setViewMode] = useState<'side-by-side' | 'split'>('side-by-side');
  const [splitPct, setSplitPct] = useState(50);
  const [previewZoom, setPreviewZoom] = useState(1);

  // Comparison overlay state (shows current existing texture translucently over preview)
  const [showOverlay, setShowOverlay] = useState(false);
  const [overlayOpacity, setOverlayOpacity] = useState(40);

  const beforeCanvasRef = useRef<HTMLCanvasElement>(null);
  const afterCanvasRef = useRef<HTMLCanvasElement>(null);
  const overlayAfterRef = useRef<HTMLCanvasElement>(null);
  const splitBeforeRef = useRef<HTMLCanvasElement>(null);
  const splitAfterRef = useRef<HTMLCanvasElement>(null);
  const splitOverlayRef = useRef<HTMLCanvasElement>(null);

  const panDragRef = useRef<PanDragState | null>(null);
  const panRafRef = useRef<number | null>(null);
  const pendingPanRef = useRef<{ panX: number; panY: number } | null>(null);
  const splitDragRef = useRef(false);

  const baseAspect = recommended.width / Math.max(1, recommended.height);

  const sourceImageData = useMemo(() => {
    const ctx = sourceCanvas.getContext('2d')!;
    return ctx.getImageData(0, 0, sourceCanvas.width, sourceCanvas.height);
  }, [sourceCanvas]);

  const cropRect = useMemo(
    () =>
      computeSourceRect(
        sourceCanvas.width,
        sourceCanvas.height,
        opts.targetWidth,
        opts.targetHeight,
        opts.framing,
        opts.cropZoom,
        opts.panX,
        opts.panY
      ),
    [
      sourceCanvas.width,
      sourceCanvas.height,
      opts.targetWidth,
      opts.targetHeight,
      opts.framing,
      opts.cropZoom,
      opts.panX,
      opts.panY,
    ]
  );

  const pixelizedResult = useMemo(() => {
    const raw = pixelizeImageData(sourceImageData, opts);
    return new ImageData(raw.data.slice(), raw.width, raw.height);
  }, [sourceImageData, opts]);

  // Draw BEFORE & AFTER canvases
  useEffect(() => {
    const isCover = opts.framing === 'cover';
    const paintResult = (c: HTMLCanvasElement | null, src: ImageData) => {
      if (!c) return;
      c.width = src.width;
      c.height = src.height;
      c.getContext('2d')!.putImageData(src, 0, 0);
    };

    if (viewMode === 'side-by-side') {
      drawBeforeWithCropFrame(
        beforeCanvasRef.current,
        sourceCanvas,
        cropRect,
        isCover,
        existingCanvas,
        showOverlay,
        overlayOpacity
      );
      paintResult(afterCanvasRef.current, pixelizedResult);
    } else {
      drawBeforeWithCropFrame(
        splitBeforeRef.current,
        sourceCanvas,
        cropRect,
        isCover,
        existingCanvas,
        showOverlay,
        overlayOpacity
      );
      paintResult(splitAfterRef.current, pixelizedResult);
    }
  }, [
    sourceCanvas,
    pixelizedResult,
    viewMode,
    cropRect,
    opts.framing,
    existingCanvas,
    showOverlay,
    overlayOpacity,
  ]);

  // Paint existing texture onto dedicated overlay canvases (opacity updates purely via CSS for 60 FPS)
  useEffect(() => {
    const paintExisting = (c: HTMLCanvasElement | null) => {
      if (!c || !existingCanvas) return;
      c.width = existingCanvas.width;
      c.height = existingCanvas.height;
      const ctx = c.getContext('2d')!;
      ctx.imageSmoothingEnabled = false;
      ctx.clearRect(0, 0, c.width, c.height);
      ctx.drawImage(existingCanvas, 0, 0);
    };
    if (!showOverlay || !existingCanvas) return;
    if (viewMode === 'side-by-side') paintExisting(overlayAfterRef.current);
    else paintExisting(splitOverlayRef.current);
  }, [existingCanvas, showOverlay, viewMode]);

  // Cleanup any queued rAF on unmount
  useEffect(() => {
    return () => {
      if (panRafRef.current !== null) {
        cancelAnimationFrame(panRafRef.current);
        panRafRef.current = null;
      }
    };
  }, []);

  const setWidth = (w: number) => {
    const clamped = Math.max(1, Math.min(2048, Math.round(w) || 1));
    setOpts((prev) => ({
      ...prev,
      targetWidth: clamped,
      targetHeight: aspectLocked
        ? Math.max(1, Math.min(2048, Math.round(clamped / baseAspect)))
        : prev.targetHeight,
    }));
  };

  const setHeight = (h: number) => {
    const clamped = Math.max(1, Math.min(2048, Math.round(h) || 1));
    setOpts((prev) => ({
      ...prev,
      targetHeight: clamped,
      targetWidth: aspectLocked
        ? Math.max(1, Math.min(2048, Math.round(clamped * baseAspect)))
        : prev.targetWidth,
    }));
  };

  const applySquarePreset = (size: number) => {
    setOpts((prev) => ({
      ...prev,
      targetWidth: size,
      targetHeight: aspectLocked
        ? Math.max(1, Math.min(2048, Math.round(size / baseAspect)))
        : size,
    }));
  };

  const flushPendingPan = useCallback(() => {
    panRafRef.current = null;
    const pending = pendingPanRef.current;
    if (!pending) return;
    pendingPanRef.current = null;
    setOpts((prev) => ({
      ...prev,
      panX: pending.panX,
      panY: pending.panY,
    }));
  }, []);

  const startCropDrag = (
    e: React.PointerEvent<HTMLElement>,
    mode: 'crop-box' | 'pan-image',
    measureEl: HTMLCanvasElement | null
  ) => {
    if (opts.framing !== 'cover') return;
    if (e.button !== 0) return;

    const maxOffsetX = Math.max(0, (sourceCanvas.width - cropRect.sWidth) / 2);
    const maxOffsetY = Math.max(0, (sourceCanvas.height - cropRect.sHeight) / 2);
    if (maxOffsetX <= 0.001 && maxOffsetY <= 0.001) return;

    const rect = measureEl?.getBoundingClientRect() ?? e.currentTarget.getBoundingClientRect();
    const dispW = Math.max(1, rect.width);
    const dispH = Math.max(1, rect.height);
    const refW = mode === 'crop-box' ? sourceCanvas.width : cropRect.sWidth;
    const refH = mode === 'crop-box' ? sourceCanvas.height : cropRect.sHeight;

    panDragRef.current = {
      mode,
      startX: e.clientX,
      startY: e.clientY,
      origPanX: opts.panX,
      origPanY: opts.panY,
      scaleX: refW / dispW,
      scaleY: refH / dispH,
      maxOffsetX,
      maxOffsetY,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handleCropMove = (e: React.PointerEvent<HTMLElement>) => {
    const drag = panDragRef.current;
    if (!drag) return;

    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    const sign = drag.mode === 'crop-box' ? 1 : -1;

    const nextPanX =
      drag.maxOffsetX > 0.001
        ? Math.max(-1, Math.min(1, drag.origPanX + (sign * dx * drag.scaleX) / drag.maxOffsetX))
        : drag.origPanX;
    const nextPanY =
      drag.maxOffsetY > 0.001
        ? Math.max(-1, Math.min(1, drag.origPanY + (sign * dy * drag.scaleY) / drag.maxOffsetY))
        : drag.origPanY;

    pendingPanRef.current = { panX: nextPanX, panY: nextPanY };
    if (panRafRef.current === null) {
      panRafRef.current = requestAnimationFrame(flushPendingPan);
    }
  };

  const handleCropEnd = () => {
    panDragRef.current = null;
    if (panRafRef.current !== null) {
      cancelAnimationFrame(panRafRef.current);
      panRafRef.current = null;
    }
    if (pendingPanRef.current) {
      const pending = pendingPanRef.current;
      pendingPanRef.current = null;
      setOpts((prev) => ({ ...prev, panX: pending.panX, panY: pending.panY }));
    }
  };

  const handleCoverWheel = (e: React.WheelEvent) => {
    if (opts.framing !== 'cover') return;
    e.preventDefault();
    const delta = e.deltaY < 0 ? 0.12 : -0.12;
    setOpts((p) => ({
      ...p,
      cropZoom: Math.max(1, Math.min(4, Number((p.cropZoom + delta).toFixed(2)))),
    }));
  };

  const canPan =
    opts.framing === 'cover' &&
    (Math.max(0, (sourceCanvas.width - cropRect.sWidth) / 2) > 0.001 ||
      Math.max(0, (sourceCanvas.height - cropRect.sHeight) / 2) > 0.001);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75">
      <div className="w-[1000px] max-w-[96vw] h-[700px] max-h-[92vh] flex flex-col bg-[var(--bg-panel)] border border-[var(--border-strong)] rounded-[2px]">
        {/* Header */}
        <div className="h-10 px-4 shrink-0 flex items-center justify-between bg-[var(--bg-app)] border-b border-[var(--border)]">
          <div className="flex items-center gap-3">
            <h2 className="text-xs font-semibold text-[var(--text-primary)]">
              Pixelize Texture
            </h2>
            <span className="font-mono-tech text-[10px] text-[var(--text-muted)]">
              {sourceCanvas.width}×{sourceCanvas.height} → {opts.targetWidth}×{opts.targetHeight}
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <ToolButton
              size="xs"
              active={viewMode === 'side-by-side'}
              onClick={() => setViewMode('side-by-side')}
            >
              Side-by-Side
            </ToolButton>
            <ToolButton
              size="xs"
              active={viewMode === 'split'}
              onClick={() => setViewMode('split')}
            >
              Split
            </ToolButton>
            <ToolButton size="xs" variant="ghost" onClick={onClose}>
              <PixelIcon name="close" size={16} />
            </ToolButton>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 flex">
          {/* Live Before / After Viewport */}
          <div className="flex-1 min-w-0 min-h-0 flex flex-col bg-[var(--bg-canvas)]">
            <div className="flex-1 min-h-0 p-4 flex items-center justify-center overflow-auto">
              {viewMode === 'side-by-side' ? (
                <div className="w-full h-full grid grid-cols-2 gap-3 min-h-[300px]">
                  {/* BEFORE Pane (drag crop frame) */}
                  <div className="flex flex-col gap-1.5 min-h-0">
                    <div
                      onPointerDown={(e) => startCropDrag(e, 'crop-box', beforeCanvasRef.current)}
                      onPointerMove={handleCropMove}
                      onPointerUp={handleCropEnd}
                      onPointerCancel={handleCropEnd}
                      onWheel={handleCoverWheel}
                      className={`flex-1 min-h-0 checkerboard border border-[var(--border-strong)] flex items-center justify-center overflow-hidden p-2 select-none touch-none ${
                        canPan ? 'cursor-grab active:cursor-grabbing' : ''
                      }`}
                    >
                      <canvas
                        ref={beforeCanvasRef}
                        className="max-w-full max-h-full object-contain pointer-events-none"
                        style={{ transform: `scale(${previewZoom})` }}
                      />
                    </div>
                    <div className="flex items-center justify-between font-mono-tech text-[10px] text-[var(--text-muted)]">
                      <span>BEFORE ({sourceCanvas.width}×{sourceCanvas.height})</span>
                      {opts.framing === 'cover' && <span>{canPan ? 'Drag crop frame' : 'Zoom to pan'}</span>}
                    </div>
                  </div>

                  {/* AFTER Pane (drag image to pan + aligned translucent overlay) */}
                  <div className="flex flex-col gap-1.5 min-h-0">
                    <div
                      onPointerDown={(e) => startCropDrag(e, 'pan-image', afterCanvasRef.current)}
                      onPointerMove={handleCropMove}
                      onPointerUp={handleCropEnd}
                      onPointerCancel={handleCropEnd}
                      onWheel={handleCoverWheel}
                      className={`flex-1 min-h-0 checkerboard border border-[var(--accent)]/60 flex items-center justify-center overflow-hidden p-2 select-none touch-none ${
                        canPan ? 'cursor-grab active:cursor-grabbing' : ''
                      }`}
                    >
                      <div
                        className="relative max-w-full max-h-full flex items-center justify-center"
                        style={{
                          aspectRatio: `${opts.targetWidth} / ${opts.targetHeight}`,
                          width: opts.targetWidth >= opts.targetHeight ? '100%' : 'auto',
                          height: opts.targetHeight > opts.targetWidth ? '100%' : 'auto',
                          transform: `scale(${previewZoom})`,
                        }}
                      >
                        <canvas
                          ref={afterCanvasRef}
                          className="w-full h-full pixelated block pointer-events-none"
                        />
                        {showOverlay && existingCanvas && (
                          <canvas
                            ref={overlayAfterRef}
                            className="absolute inset-0 w-full h-full pixelated pointer-events-none"
                            style={{ opacity: overlayOpacity / 100 }}
                          />
                        )}
                      </div>
                    </div>
                    <div className="flex items-center justify-between font-mono-tech text-[10px] text-[var(--accent)]">
                      <span>AFTER ({pixelizedResult.width}×{pixelizedResult.height})</span>
                      {opts.framing === 'cover' && (
                        <span className="text-[var(--text-muted)]">
                          {canPan ? 'Drag image to crop' : 'Scroll to zoom'}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              ) : (
                <div
                  className={`relative w-full h-full min-h-[320px] checkerboard border border-[var(--border-strong)] overflow-hidden select-none touch-none ${
                    canPan ? 'cursor-grab active:cursor-grabbing' : ''
                  }`}
                  onPointerDown={(e) => {
                    if (splitDragRef.current) return;
                    startCropDrag(e, 'pan-image', splitBeforeRef.current);
                  }}
                  onPointerMove={(e) => {
                    if (splitDragRef.current) {
                      const rect = e.currentTarget.getBoundingClientRect();
                      setSplitPct(Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100)));
                      return;
                    }
                    handleCropMove(e);
                  }}
                  onPointerUp={() => {
                    splitDragRef.current = false;
                    handleCropEnd();
                  }}
                  onPointerCancel={() => {
                    splitDragRef.current = false;
                    handleCropEnd();
                  }}
                  onWheel={handleCoverWheel}
                >
                  <canvas
                    ref={splitBeforeRef}
                    className="absolute inset-0 w-full h-full object-contain p-4 pointer-events-none"
                    style={{ transform: `scale(${previewZoom})` }}
                  />
                  <div
                    className="absolute inset-0 flex items-center justify-center p-4 pointer-events-none"
                    style={{ clipPath: `inset(0 0 0 ${splitPct}%)` }}
                  >
                    <div
                      className="relative max-w-full max-h-full"
                      style={{
                        aspectRatio: `${opts.targetWidth} / ${opts.targetHeight}`,
                        width: opts.targetWidth >= opts.targetHeight ? '100%' : 'auto',
                        height: opts.targetHeight > opts.targetWidth ? '100%' : 'auto',
                        transform: `scale(${previewZoom})`,
                      }}
                    >
                      <canvas ref={splitAfterRef} className="w-full h-full pixelated block" />
                      {showOverlay && existingCanvas && (
                        <canvas
                          ref={splitOverlayRef}
                          className="absolute inset-0 w-full h-full pixelated"
                          style={{ opacity: overlayOpacity / 100 }}
                        />
                      )}
                    </div>
                  </div>

                  {/* Dedicated draggable divider hit target */}
                  <div
                    className="absolute top-0 bottom-0 w-4 -ml-2 z-10 cursor-ew-resize flex items-center justify-center"
                    style={{ left: `${splitPct}%` }}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      splitDragRef.current = true;
                      e.currentTarget.setPointerCapture(e.pointerId);
                    }}
                    onPointerMove={(e) => {
                      if (!splitDragRef.current) return;
                      e.stopPropagation();
                      const parent = e.currentTarget.parentElement;
                      if (!parent) return;
                      const rect = parent.getBoundingClientRect();
                      setSplitPct(Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100)));
                    }}
                    onPointerUp={(e) => {
                      e.stopPropagation();
                      splitDragRef.current = false;
                    }}
                  >
                    <span className="w-[2px] h-full bg-[var(--accent)] block" />
                    <span className="absolute w-3.5 h-7 bg-[var(--bg-panel)] border border-[var(--accent)] rounded-[2px] flex items-center justify-center">
                      <span className="w-px h-3 bg-[var(--accent)]" />
                    </span>
                  </div>

                  <span className="pointer-events-none absolute top-2 left-2 font-mono-tech text-[10px] px-1.5 py-0.5 bg-black/75 border border-[var(--border)]">
                    BEFORE
                  </span>
                  <span className="pointer-events-none absolute top-2 right-2 font-mono-tech text-[10px] px-1.5 py-0.5 bg-black/75 border border-[var(--accent)]/60 text-[var(--accent)]">
                    AFTER
                  </span>
                </div>
              )}
            </div>

            {/* Bottom Zoom Strip */}
            <div className="h-8 px-3 shrink-0 flex items-center justify-between border-t border-[var(--border)] bg-[var(--bg-app)]">
              <span className="font-mono-tech text-[10px] text-[var(--text-muted)]">
                Pack: {packResolution}x{vanillaDims ? ` · Vanilla: ${vanillaDims.width}×${vanillaDims.height}` : ''}
                {opts.framing === 'cover' ? ' · Scroll preview to zoom crop' : ''}
              </span>
              <div className="flex items-center gap-2">
                <span className="font-mono-tech text-[10px] text-[var(--text-muted)]">VIEW</span>
                <input
                  type="range"
                  min={1}
                  max={4}
                  step={0.25}
                  value={previewZoom}
                  onChange={(e) => setPreviewZoom(Number(e.target.value))}
                  className="studio-slider w-20"
                />
                <span className="font-mono-tech text-[10px] text-[var(--text-primary)] w-10 text-right">
                  {Math.round(previewZoom * 100)}%
                </span>
              </div>
            </div>
          </div>

          {/* Controls Panel */}
          <aside className="w-[316px] shrink-0 h-full overflow-auto bg-[var(--bg-panel)] border-l border-[var(--border)] p-3 flex flex-col gap-3 divide-y divide-[var(--border)]">
            {/* Target Dimensions */}
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <span className="inspector-heading">Target Size</span>
                <ToolButton
                  size="xs"
                  active={aspectLocked}
                  title="Lock aspect ratio"
                  onClick={() => setAspectLocked((v) => !v)}
                >
                  <PixelIcon name={aspectLocked ? 'lock' : 'unlock'} size={16} />
                </ToolButton>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <label className="flex flex-col gap-0.5">
                  <span className="text-[10px] font-mono-tech text-[var(--text-muted)]">WIDTH</span>
                  <input
                    type="number"
                    min={1}
                    max={2048}
                    value={opts.targetWidth}
                    onChange={(e) => setWidth(Number(e.target.value))}
                    className="h-7 px-2 font-mono-tech text-xs bg-[var(--bg-canvas)] border border-[var(--border)] rounded-[2px]"
                  />
                </label>
                <label className="flex flex-col gap-0.5">
                  <span className="text-[10px] font-mono-tech text-[var(--text-muted)]">HEIGHT</span>
                  <input
                    type="number"
                    min={1}
                    max={2048}
                    value={opts.targetHeight}
                    onChange={(e) => setHeight(Number(e.target.value))}
                    className="h-7 px-2 font-mono-tech text-xs bg-[var(--bg-canvas)] border border-[var(--border)] rounded-[2px]"
                  />
                </label>
              </div>
              <div className="flex flex-wrap gap-1">
                {lockedTargetDims && (
                  <ToolButton
                    size="xs"
                    active={
                      opts.targetWidth === lockedTargetDims.width &&
                      opts.targetHeight === lockedTargetDims.height
                    }
                    onClick={() => {
                      setAspectLocked(true);
                      setOpts((p) => ({
                        ...p,
                        targetWidth: lockedTargetDims.width,
                        targetHeight: lockedTargetDims.height,
                      }));
                    }}
                  >
                    Painting Target
                  </ToolButton>
                )}
                <ToolButton
                  size="xs"
                  onClick={() =>
                    setOpts((p) => ({
                      ...p,
                      targetWidth: recommended.width,
                      targetHeight: recommended.height,
                    }))
                  }
                >
                  Pack Target
                </ToolButton>
                {vanillaDims && (
                  <ToolButton
                    size="xs"
                    onClick={() =>
                      setOpts((p) => ({
                        ...p,
                        targetWidth: vanillaDims.width,
                        targetHeight: vanillaDims.height,
                      }))
                    }
                  >
                    Vanilla
                  </ToolButton>
                )}
                {[16, 32, 64, 128].map((sz) => (
                  <ToolButton key={sz} size="xs" onClick={() => applySquarePreset(sz)}>
                    {sz}px
                  </ToolButton>
                ))}
              </div>
            </div>

            {/* Framing & Crop */}
            <div className="pt-3 flex flex-col gap-2">
              <span className="inspector-heading">Framing</span>
              <div className="grid grid-cols-3 gap-1">
                {(['cover', 'contain', 'stretch'] as FramingMode[]).map((f) => (
                  <ToolButton
                    key={f}
                    size="xs"
                    active={opts.framing === f}
                    onClick={() => setOpts((p) => ({ ...p, framing: f }))}
                    className="capitalize"
                  >
                    {f}
                  </ToolButton>
                ))}
              </div>
              {opts.framing === 'cover' && (
                <>
                  <PrecisionSlider
                    label="Crop Zoom"
                    value={opts.cropZoom}
                    min={1}
                    max={4}
                    step={0.05}
                    unit="x"
                    labelWidth="w-[74px]"
                    onChange={(v) => setOpts((p) => ({ ...p, cropZoom: v }))}
                  />
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono-tech text-[10px] text-[var(--text-muted)]">
                      PAN X:{Math.round(opts.panX * 100)}% Y:{Math.round(opts.panY * 100)}%
                    </span>
                    <ToolButton
                      size="xs"
                      variant="ghost"
                      disabled={opts.cropZoom === 1 && opts.panX === 0 && opts.panY === 0}
                      onClick={() => setOpts((p) => ({ ...p, cropZoom: 1, panX: 0, panY: 0 }))}
                    >
                      Reset Crop
                    </ToolButton>
                  </div>
                </>
              )}
            </div>

            {/* Comparison Overlay */}
            <div className="pt-3 flex flex-col gap-2">
              <span className="inspector-heading">Comparison</span>
              <ToggleSwitch
                checked={showOverlay && Boolean(existingCanvas)}
                disabled={!existingCanvas}
                onChange={setShowOverlay}
                label="Existing Texture Overlay"
              />
              <PrecisionSlider
                label="Opacity"
                value={overlayOpacity}
                min={5}
                max={95}
                step={5}
                unit="%"
                labelWidth="w-[74px]"
                disabled={!showOverlay || !existingCanvas}
                onChange={setOverlayOpacity}
              />
            </div>

            {/* Downsampling Algorithm */}
            <div className="pt-3 flex flex-col gap-2">
              <span className="inspector-heading">Downsampling</span>
              <div className="grid grid-cols-3 gap-1">
                {(
                  [
                    ['area', 'Area Avg'],
                    ['nearest', 'Nearest'],
                    ['center', 'Center'],
                  ] as [DownsampleAlgo, string][]
                ).map(([id, label]) => (
                  <ToolButton
                    key={id}
                    size="xs"
                    active={opts.algorithm === id}
                    onClick={() => setOpts((p) => ({ ...p, algorithm: id }))}
                  >
                    {label}
                  </ToolButton>
                ))}
              </div>
            </div>

            {/* Palette Quantization & Dithering */}
            <div className="pt-3 flex flex-col gap-2">
              <ToggleSwitch
                checked={opts.quantizeEnabled}
                onChange={(v) => setOpts((p) => ({ ...p, quantizeEnabled: v }))}
                label="Quantize Palette (Median-Cut)"
              />
              {opts.quantizeEnabled && (
                <>
                  <PrecisionSlider
                    label="Max Colors"
                    value={opts.maxColors}
                    min={4}
                    max={256}
                    step={2}
                    labelWidth="w-[74px]"
                    onChange={(v) => setOpts((p) => ({ ...p, maxColors: v }))}
                  />
                  <select
                    value={opts.ditherMode}
                    onChange={(e) => setOpts((p) => ({ ...p, ditherMode: e.target.value as DitherMode }))}
                    className="h-7 px-2 text-xs bg-[var(--bg-canvas)] border border-[var(--border)] rounded-[2px]"
                  >
                    <option value="none">Dither: None</option>
                    <option value="bayer2">Dither: Bayer 2×2</option>
                    <option value="bayer4">Dither: Bayer 4×4</option>
                    <option value="floyd-steinberg">Dither: Floyd-Steinberg</option>
                  </select>
                  <PrecisionSlider
                    label="Strength"
                    value={opts.ditherStrength}
                    min={0}
                    max={100}
                    unit="%"
                    labelWidth="w-[74px]"
                    disabled={opts.ditherMode === 'none'}
                    onChange={(v) => setOpts((p) => ({ ...p, ditherStrength: v }))}
                  />
                </>
              )}
            </div>

            {/* Alpha Cutoff */}
            <div className="pt-3 flex flex-col gap-2">
              <ToggleSwitch
                checked={opts.alphaCutoffEnabled}
                onChange={(v) => setOpts((p) => ({ ...p, alphaCutoffEnabled: v }))}
                label="Crisp Alpha Cutoff (Cutout Fix)"
              />
              <PrecisionSlider
                label="Threshold"
                value={opts.alphaThreshold}
                min={0}
                max={100}
                unit="%"
                labelWidth="w-[74px]"
                disabled={!opts.alphaCutoffEnabled}
                onChange={(v) => setOpts((p) => ({ ...p, alphaThreshold: v }))}
              />
            </div>
          </aside>
        </div>

        {/* Footer Actions */}
        <div className="h-12 px-4 shrink-0 flex items-center justify-between bg-[var(--bg-app)] border-t border-[var(--border)]">
          <div className="flex items-center gap-2">
            <ToolButton size="md" variant="ghost" onClick={onClose}>
              Cancel
            </ToolButton>
            {isFromImport && onImportRaw && (
              <ToolButton size="md" onClick={onImportRaw}>
                Import Raw (Bypass)
              </ToolButton>
            )}
          </div>
          <div className="flex items-center gap-2">
            <ToolButton
              size="md"
              onClick={() => onAddAsLayer(pixelizedResult)}
            >
              <PixelIcon name="layers" size={16} />
              Add as New Layer
            </ToolButton>
            <ToolButton
              size="md"
              variant="primary"
              onClick={() => onReplace(pixelizedResult)}
            >
              <PixelIcon name="check" size={16} />
              Replace Texture
            </ToolButton>
          </div>
        </div>
      </div>
    </div>
  );
};
