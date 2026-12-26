import React, { useEffect, useRef, useState } from 'react';
import { useResizableSplit } from '../../../core/useResizableSplit';
import { PrecisionSlider } from '../../ui/PrecisionSlider';
import { RotaryDial } from '../../ui/RotaryDial';
import { ToolButton } from '../../ui/ToolButton';

export interface GradeParams {
  brightness: number; // -100..100
  contrast: number; // -100..100
  saturation: number; // -100..100
  hueRotate: number; // -180..180
  tintColor: string;
  tintStrength: number; // 0..100
  resizeScale: number; // 0 (keep) or 16..512
  resizeMode: 'nearest' | 'bilinear';
}

export const DEFAULT_GRADE: GradeParams = {
  brightness: 0,
  contrast: 0,
  saturation: 0,
  hueRotate: 0,
  tintColor: '#d99b38',
  tintStrength: 0,
  resizeScale: 0,
  resizeMode: 'nearest',
};

function applyGradingToCanvas(source: HTMLCanvasElement, params: GradeParams): HTMLCanvasElement {
  const targetW = params.resizeScale > 0 ? params.resizeScale : source.width;
  const targetH =
    params.resizeScale > 0
      ? Math.max(1, Math.round((source.height / source.width) * params.resizeScale))
      : source.height;

  const out = document.createElement('canvas');
  out.width = targetW;
  out.height = targetH;
  const ctx = out.getContext('2d')!;
  ctx.imageSmoothingEnabled = params.resizeMode === 'bilinear';
  ctx.imageSmoothingQuality = params.resizeMode === 'bilinear' ? 'high' : 'low';

  const b = 100 + params.brightness;
  const c = 100 + params.contrast;
  const s = 100 + params.saturation;
  ctx.filter = `brightness(${b}%) contrast(${c}%) saturate(${s}%) hue-rotate(${params.hueRotate}deg)`;
  ctx.drawImage(source, 0, 0, targetW, targetH);
  ctx.filter = 'none';

  if (params.tintStrength > 0) {
    const img = ctx.getImageData(0, 0, targetW, targetH);
    const d = img.data;
    const clean = params.tintColor.replace('#', '');
    const tr = parseInt(clean.slice(0, 2), 16) || 0;
    const tg = parseInt(clean.slice(2, 4), 16) || 0;
    const tb = parseInt(clean.slice(4, 6), 16) || 0;
    const amt = params.tintStrength / 100;
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] === 0) continue;
      d[i] = Math.round(d[i] * (1 - amt) + tr * amt);
      d[i + 1] = Math.round(d[i + 1] * (1 - amt) + tg * amt);
      d[i + 2] = Math.round(d[i + 2] * (1 - amt) + tb * amt);
    }
    ctx.putImageData(img, 0, 0);
  }

  return out;
}

export async function canvasToPngBuffer(canvas: HTMLCanvasElement): Promise<ArrayBuffer> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) return reject(new Error('Failed to encode PNG'));
      blob.arrayBuffer().then(resolve).catch(reject);
    }, 'image/png');
  });
}

interface ColorGradingPanelProps {
  sources: { path: string; canvas: HTMLCanvasElement }[];
  isBatch: boolean;
  onApply: (results: { path: string; buffer: ArrayBuffer }[]) => Promise<void>;
  onCancel?: () => void;
}

export const ColorGradingPanel: React.FC<ColorGradingPanelProps> = ({
  sources,
  isBatch,
  onApply,
  onCancel,
}) => {
  const sideSplit = useResizableSplit({
    initial: 260,
    min: 200,
    max: 480,
    axis: 'x',
    invert: true,
    storageKey: 'packitup:split:color-grade',
  });
  const [params, setParams] = useState<GradeParams>(DEFAULT_GRADE);
  const [applying, setApplying] = useState(false);

  const handleApply = async () => {
    setApplying(true);
    try {
      const results: { path: string; buffer: ArrayBuffer }[] = [];
      for (const s of sources) {
        const graded = applyGradingToCanvas(s.canvas, params);
        results.push({ path: s.path, buffer: await canvasToPngBuffer(graded) });
      }
      await onApply(results);
    } finally {
      setApplying(false);
    }
  };

  return (
    <div className="flex-1 min-h-0 flex">
      {/* Before / After Preview Area */}
      <div className="flex-1 min-w-0 min-h-0 overflow-auto p-4 bg-[var(--bg-canvas)]">
        {isBatch && (
          <div className="mb-3 flex items-center justify-between">
            <span className="inspector-heading">
              Batch Color Grading — {sources.length} Textures
            </span>
            {onCancel && (
              <ToolButton size="xs" variant="ghost" onClick={onCancel}>
                Close Batch
              </ToolButton>
            )}
          </div>
        )}
        <div
          className={`grid gap-3 ${isBatch ? 'grid-cols-2 md:grid-cols-3 lg:grid-cols-4' : 'grid-cols-1 max-w-xl mx-auto'}`}
        >
          {sources.map((s) => (
            <BeforeAfterCard
              key={s.path}
              path={s.path}
              source={s.canvas}
              params={params}
              compact={isBatch}
            />
          ))}
        </div>
      </div>

      <div
        onPointerDown={sideSplit.handlePointerDown}
        data-dragging={sideSplit.dragging}
        className="dock-splitter-col"
      />
      {/* Controls Sidebar */}
      <aside
        style={{ width: sideSplit.size }}
        className="shrink-0 h-full overflow-auto bg-[var(--bg-panel)] border-l border-[var(--border)] p-3 flex flex-col gap-4"
      >
        <div className="flex items-center justify-between">
          <span className="inspector-heading">Adjustments</span>
          <ToolButton size="xs" variant="ghost" onClick={() => setParams(DEFAULT_GRADE)}>
            Reset
          </ToolButton>
        </div>

        <div className="flex justify-center py-1 border-y border-[var(--border)]">
          <RotaryDial
            label="Hue Rotate"
            value={params.hueRotate}
            min={-180}
            max={180}
            step={1}
            defaultValue={0}
            unit="°"
            size={56}
            onChange={(v) => setParams((p) => ({ ...p, hueRotate: v }))}
          />
        </div>

        <div className="flex flex-col gap-2">
          <PrecisionSlider
            label="Brightness"
            value={params.brightness}
            min={-100}
            max={100}
            unit="%"
            onChange={(v) => setParams((p) => ({ ...p, brightness: v }))}
          />
          <PrecisionSlider
            label="Contrast"
            value={params.contrast}
            min={-100}
            max={100}
            unit="%"
            onChange={(v) => setParams((p) => ({ ...p, contrast: v }))}
          />
          <PrecisionSlider
            label="Saturation"
            value={params.saturation}
            min={-100}
            max={100}
            unit="%"
            onChange={(v) => setParams((p) => ({ ...p, saturation: v }))}
          />
        </div>

        <div className="flex flex-col gap-2 pt-2 border-t border-[var(--border)]">
          <span className="inspector-heading">Tint Overlay</span>
          <div className="flex items-center gap-2">
            <input
              type="color"
              value={params.tintColor}
              onChange={(e) => setParams((p) => ({ ...p, tintColor: e.target.value }))}
              className="w-8 h-7 bg-transparent border border-[var(--border)] cursor-pointer"
            />
            <span className="font-mono-tech text-[11px] text-[var(--text-secondary)]">
              {params.tintColor}
            </span>
          </div>
          <PrecisionSlider
            label="Strength"
            value={params.tintStrength}
            min={0}
            max={100}
            unit="%"
            onChange={(v) => setParams((p) => ({ ...p, tintStrength: v }))}
          />
        </div>

        <div className="flex flex-col gap-2 pt-2 border-t border-[var(--border)]">
          <span className="inspector-heading">Resize</span>
          <select
            value={params.resizeScale}
            onChange={(e) => setParams((p) => ({ ...p, resizeScale: Number(e.target.value) }))}
            className="h-7 px-2 text-xs font-mono-tech bg-[var(--bg-elevated)] border border-[var(--border)] rounded-[2px]"
          >
            <option value={0}>Keep original width</option>
            <option value={16}>16px</option>
            <option value={32}>32px</option>
            <option value={64}>64px</option>
            <option value={128}>128px</option>
            <option value={256}>256px</option>
            <option value={512}>512px</option>
          </select>
          <div className="flex gap-1.5">
            <ToolButton
              size="xs"
              className="flex-1"
              active={params.resizeMode === 'nearest'}
              onClick={() => setParams((p) => ({ ...p, resizeMode: 'nearest' }))}
            >
              Nearest
            </ToolButton>
            <ToolButton
              size="xs"
              className="flex-1"
              active={params.resizeMode === 'bilinear'}
              onClick={() => setParams((p) => ({ ...p, resizeMode: 'bilinear' }))}
            >
              Bilinear
            </ToolButton>
          </div>
        </div>

        <ToolButton
          variant="primary"
          size="md"
          disabled={applying || sources.length === 0}
          onClick={() => void handleApply()}
          className="mt-auto w-full"
        >
          {applying ? 'Applying...' : isBatch ? `Apply to ${sources.length} Textures` : 'Apply & Save Edit'}
        </ToolButton>
      </aside>
    </div>
  );
};

const BeforeAfterCard: React.FC<{
  path: string;
  source: HTMLCanvasElement;
  params: GradeParams;
  compact: boolean;
}> = ({ path, source, params, compact }) => {
  const beforeRef = useRef<HTMLCanvasElement>(null);
  const afterRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (beforeRef.current) {
      beforeRef.current.width = source.width;
      beforeRef.current.height = source.height;
      const ctx = beforeRef.current.getContext('2d')!;
      ctx.clearRect(0, 0, source.width, source.height);
      ctx.drawImage(source, 0, 0);
    }
    if (afterRef.current) {
      const graded = applyGradingToCanvas(source, params);
      afterRef.current.width = graded.width;
      afterRef.current.height = graded.height;
      const ctx = afterRef.current.getContext('2d')!;
      ctx.clearRect(0, 0, graded.width, graded.height);
      ctx.drawImage(graded, 0, 0);
    }
  }, [source, params]);

  const boxSize = compact ? 'h-20' : 'h-48';

  return (
    <div className="p-2 bg-[var(--bg-panel)] border border-[var(--border)] rounded-[2px] flex flex-col gap-1.5">
      <div className="font-mono-tech text-[10px] text-[var(--text-secondary)] truncate" title={path}>
        {path.split('/').pop()}
      </div>
      <div className="grid grid-cols-2 gap-1.5">
        <div className="flex flex-col gap-0.5">
          <div className={`${boxSize} checkerboard border border-[var(--border)] flex items-center justify-center p-1`}>
            <canvas ref={beforeRef} className="max-w-full max-h-full pixelated object-contain" />
          </div>
          <span className="text-[9px] font-mono-tech text-[var(--text-muted)] text-center">BEFORE</span>
        </div>
        <div className="flex flex-col gap-0.5">
          <div className={`${boxSize} checkerboard border border-[var(--border)] flex items-center justify-center p-1`}>
            <canvas ref={afterRef} className="max-w-full max-h-full pixelated object-contain" />
          </div>
          <span className="text-[9px] font-mono-tech text-[var(--accent)] text-center">AFTER</span>
        </div>
      </div>
    </div>
  );
};
