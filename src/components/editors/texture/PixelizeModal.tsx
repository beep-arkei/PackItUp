import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  DEFAULT_PIXELIZE_OPTIONS,
  computeRecommendedDimensions,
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
  vanillaDims: { width: number; height: number } | null;
  currentDims: { width: number; height: number };
  packResolution: number;
  isFromImport: boolean;
  onReplace: (imageData: ImageData) => void;
  onAddAsLayer: (imageData: ImageData) => void;
  onImportRaw?: () => void;
  onClose: () => void;
}

export const PixelizeModal: React.FC<PixelizeModalProps> = ({
  sourceCanvas,
  vanillaDims,
  currentDims,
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

  const [opts, setOpts] = useState<PixelizeOptions>({
    ...DEFAULT_PIXELIZE_OPTIONS,
    targetWidth: recommended.width,
    targetHeight: recommended.height,
  });
  const [aspectLocked, setAspectLocked] = useState(true);
  const [viewMode, setViewMode] = useState<'side-by-side' | 'split'>('side-by-side');
  const [splitPct, setSplitPct] = useState(50);
  const [previewZoom, setPreviewZoom] = useState(1);

  const beforeCanvasRef = useRef<HTMLCanvasElement>(null);
  const afterCanvasRef = useRef<HTMLCanvasElement>(null);
  const splitBeforeRef = useRef<HTMLCanvasElement>(null);
  const splitAfterRef = useRef<HTMLCanvasElement>(null);
  const panDragRef = useRef<{ x: number; y: number; origX: number; origY: number } | null>(null);
  const splitDragRef = useRef(false);

  const baseAspect = recommended.width / Math.max(1, recommended.height);

  const sourceImageData = useMemo(() => {
    const ctx = sourceCanvas.getContext('2d')!;
    return ctx.getImageData(0, 0, sourceCanvas.width, sourceCanvas.height);
  }, [sourceCanvas]);

  const pixelizedResult = useMemo(() => {
    const raw = pixelizeImageData(sourceImageData, opts);
    return new ImageData(raw.data.slice(), raw.width, raw.height);
  }, [sourceImageData, opts]);

  // Draw canvases
  useEffect(() => {
    const paint = (c: HTMLCanvasElement | null, src: HTMLCanvasElement | ImageData) => {
      if (!c) return;
      if (src instanceof HTMLCanvasElement) {
        c.width = src.width;
        c.height = src.height;
        const ctx = c.getContext('2d')!;
        ctx.clearRect(0, 0, src.width, src.height);
        ctx.drawImage(src, 0, 0);
      } else {
        c.width = src.width;
        c.height = src.height;
        const ctx = c.getContext('2d')!;
        ctx.putImageData(src, 0, 0);
      }
    };
    if (viewMode === 'side-by-side') {
      paint(beforeCanvasRef.current, sourceCanvas);
      paint(afterCanvasRef.current, pixelizedResult);
    } else {
      paint(splitBeforeRef.current, sourceCanvas);
      paint(splitAfterRef.current, pixelizedResult);
    }
  }, [sourceCanvas, pixelizedResult, viewMode]);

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

  const handlePanStart = (e: React.PointerEvent) => {
    if (opts.framing !== 'cover') return;
    panDragRef.current = { x: e.clientX, y: e.clientY, origX: opts.panX, origY: opts.panY };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };

  const handlePanMove = (e: React.PointerEvent) => {
    if (!panDragRef.current) return;
    const dx = (panDragRef.current.x - e.clientX) / 120;
    const dy = (panDragRef.current.y - e.clientY) / 120;
    setOpts((prev) => ({
      ...prev,
      panX: Math.max(-1, Math.min(1, panDragRef.current!.origX + dx)),
      panY: Math.max(-1, Math.min(1, panDragRef.current!.origY + dy)),
    }));
  };

  const handlePanEnd = () => {
    panDragRef.current = null;
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75">
      <div className="w-[980px] max-w-[96vw] h-[680px] max-h-[92vh] flex flex-col bg-[var(--bg-panel)] border border-[var(--border-strong)] rounded-[2px]">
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
          <div
            className="flex-1 min-w-0 min-h-0 flex flex-col bg-[var(--bg-canvas)]"
            onWheel={(e) => {
              if (opts.framing === 'cover' && e.ctrlKey) {
                e.preventDefault();
                setOpts((p) => ({
                  ...p,
                  cropZoom: Math.max(1, Math.min(4, Number((p.cropZoom + (e.deltaY < 0 ? 0.15 : -0.15)).toFixed(2)))),
                }));
              }
            }}
          >
            <div className="flex-1 min-h-0 p-4 flex items-center justify-center overflow-auto">
              {viewMode === 'side-by-side' ? (
                <div className="w-full h-full grid grid-cols-2 gap-3 min-h-[300px]">
                  <div className="flex flex-col gap-1.5 min-h-0">
                    <div
                      onPointerDown={handlePanStart}
                      onPointerMove={handlePanMove}
                      onPointerUp={handlePanEnd}
                      className={`flex-1 min-h-0 checkerboard border border-[var(--border-strong)] flex items-center justify-center overflow-hidden p-2 ${
                        opts.framing === 'cover' ? 'cursor-grab active:cursor-grabbing' : ''
                      }`}
                    >
                      <canvas
                        ref={beforeCanvasRef}
                        className="max-w-full max-h-full object-contain"
                        style={{ transform: `scale(${previewZoom})` }}
                      />
                    </div>
                    <div className="flex items-center justify-between font-mono-tech text-[10px] text-[var(--text-muted)]">
                      <span>BEFORE ({sourceCanvas.width}×{sourceCanvas.height})</span>
                      {opts.framing === 'cover' && <span>Drag to pan crop</span>}
                    </div>
                  </div>
                  <div className="flex flex-col gap-1.5 min-h-0">
                    <div className="flex-1 min-h-0 checkerboard border border-[var(--accent)]/60 flex items-center justify-center overflow-hidden p-2">
                      <canvas
                        ref={afterCanvasRef}
                        className="w-full h-full object-contain pixelated"
                        style={{ transform: `scale(${previewZoom})` }}
                      />
                    </div>
                    <div className="font-mono-tech text-[10px] text-[var(--accent)]">
                      AFTER ({pixelizedResult.width}×{pixelizedResult.height})
                    </div>
                  </div>
                </div>
              ) : (
                <div
                  className="relative w-full h-full min-h-[320px] checkerboard border border-[var(--border-strong)] overflow-hidden select-none cursor-ew-resize"
                  onPointerDown={(e) => {
                    splitDragRef.current = true;
                    const rect = e.currentTarget.getBoundingClientRect();
                    setSplitPct(Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100)));
                    e.currentTarget.setPointerCapture(e.pointerId);
                  }}
                  onPointerMove={(e) => {
                    if (!splitDragRef.current) return;
                    const rect = e.currentTarget.getBoundingClientRect();
                    setSplitPct(Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100)));
                  }}
                  onPointerUp={() => { splitDragRef.current = false; }}
                >
                  <canvas
                    ref={splitBeforeRef}
                    className="absolute inset-0 w-full h-full object-contain p-4"
                    style={{ transform: `scale(${previewZoom})` }}
                  />
                  <div
                    className="absolute inset-0"
                    style={{ clipPath: `inset(0 0 0 ${splitPct}%)` }}
                  >
                    <canvas
                      ref={splitAfterRef}
                      className="w-full h-full object-contain pixelated p-4"
                      style={{ transform: `scale(${previewZoom})` }}
                    />
                  </div>
                  <span
                    className="pointer-events-none absolute top-0 bottom-0 w-[2px] bg-[var(--accent)]"
                    style={{ left: `${splitPct}%` }}
                  />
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
              </span>
              <div className="flex items-center gap-2">
                <span className="font-mono-tech text-[10px] text-[var(--text-muted)]">ZOOM</span>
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
          <aside className="w-[300px] shrink-0 h-full overflow-auto bg-[var(--bg-panel)] border-l border-[var(--border)] p-3 flex flex-col gap-3 divide-y divide-[var(--border)]">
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
                <PrecisionSlider
                  label="Crop Zoom"
                  value={opts.cropZoom}
                  min={1}
                  max={4}
                  step={0.05}
                  unit="x"
                  labelWidth="w-16"
                  onChange={(v) => setOpts((p) => ({ ...p, cropZoom: v }))}
                />
              )}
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
                    labelWidth="w-16"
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
                    labelWidth="w-16"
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
                labelWidth="w-16"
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
