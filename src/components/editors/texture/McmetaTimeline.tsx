import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useResizableSplit } from '../../../core/useResizableSplit';
import { PrecisionSlider } from '../../ui/PrecisionSlider';
import { ToggleSwitch } from '../../ui/ToggleSwitch';
import { ToolButton } from '../../ui/ToolButton';
import { PixelIcon } from '../../ui/PixelIcon';

interface McmetaTimelineProps {
  texturePath: string;
  sourceCanvas: HTMLCanvasElement;
  initialMcmetaRaw: string | null;
  onSaveMcmeta: (json: string) => Promise<void>;
}

export const McmetaTimeline: React.FC<McmetaTimelineProps> = ({
  texturePath,
  sourceCanvas,
  initialMcmetaRaw,
  onSaveMcmeta,
}) => {
  const frameSize = sourceCanvas.width;
  const isVerticalStrip =
    sourceCanvas.height > sourceCanvas.width && sourceCanvas.height % sourceCanvas.width === 0;
  const naturalFrameCount = isVerticalStrip ? Math.floor(sourceCanvas.height / frameSize) : 1;

  const [frametime, setFrametime] = useState(2);
  const [interpolate, setInterpolate] = useState(false);
  const [frameOrder, setFrameOrder] = useState<number[]>(() =>
    Array.from({ length: naturalFrameCount }, (_, i) => i)
  );
  const [playing, setPlaying] = useState(true);
  const [playIdx, setPlayIdx] = useState(0);
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const sideSplit = useResizableSplit({
    initial: 260,
    min: 200,
    max: 460,
    axis: 'x',
    invert: true,
    storageKey: 'packitup:split:mcmeta-side',
  });
  const timelineSplit = useResizableSplit({
    initial: 116,
    min: 84,
    max: 320,
    axis: 'y',
    invert: true,
    storageKey: 'packitup:split:mcmeta-timeline',
  });

  const previewRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const defaultOrder = Array.from({ length: naturalFrameCount }, (_, i) => i);
    if (!initialMcmetaRaw) {
      setFrametime(2);
      setInterpolate(false);
      setFrameOrder(defaultOrder);
      return;
    }
    try {
      const parsed = JSON.parse(initialMcmetaRaw) as {
        animation?: { frametime?: number; interpolate?: boolean; frames?: (number | { index: number })[] };
      };
      const anim = parsed.animation;
      if (anim) {
        if (typeof anim.frametime === 'number') setFrametime(anim.frametime);
        setInterpolate(Boolean(anim.interpolate));
        if (Array.isArray(anim.frames) && anim.frames.length > 0) {
          setFrameOrder(
            anim.frames.map((f) => (typeof f === 'number' ? f : f.index)).filter((i) => i >= 0 && i < naturalFrameCount)
          );
        } else {
          setFrameOrder(defaultOrder);
        }
      }
    } catch {
      setFrameOrder(defaultOrder);
    }
  }, [initialMcmetaRaw, naturalFrameCount]);

  // Frame preview animation loop
  useEffect(() => {
    if (!playing || frameOrder.length === 0) return;
    const ms = Math.max(50, frametime * 50); // 1 MC tick = 50ms
    const timer = window.setInterval(() => {
      setPlayIdx((i) => (i + 1) % frameOrder.length);
    }, ms);
    return () => window.clearInterval(timer);
  }, [playing, frametime, frameOrder.length]);

  useEffect(() => {
    const canvas = previewRef.current;
    if (!canvas) return;
    canvas.width = frameSize;
    canvas.height = frameSize;
    const ctx = canvas.getContext('2d')!;
    ctx.clearRect(0, 0, frameSize, frameSize);
    const frameNum = frameOrder[playIdx % Math.max(1, frameOrder.length)] ?? 0;
    ctx.drawImage(sourceCanvas, 0, frameNum * frameSize, frameSize, frameSize, 0, 0, frameSize, frameSize);
  }, [playIdx, frameOrder, frameSize, sourceCanvas]);

  const frameDataUrls = useMemo(() => {
    const urls: string[] = [];
    const tmp = document.createElement('canvas');
    tmp.width = frameSize;
    tmp.height = frameSize;
    const ctx = tmp.getContext('2d')!;
    for (let i = 0; i < naturalFrameCount; i++) {
      ctx.clearRect(0, 0, frameSize, frameSize);
      ctx.drawImage(sourceCanvas, 0, i * frameSize, frameSize, frameSize, 0, 0, frameSize, frameSize);
      urls.push(tmp.toDataURL('image/png'));
    }
    return urls;
  }, [sourceCanvas, frameSize, naturalFrameCount]);

  const handleDrop = (targetIdx: number) => {
    if (dragIdx === null || dragIdx === targetIdx) return;
    const next = [...frameOrder];
    const [m] = next.splice(dragIdx, 1);
    next.splice(targetIdx, 0, m);
    setFrameOrder(next);
    setDragIdx(null);
  };

  const handleSave = async () => {
    const isSequential =
      frameOrder.length === naturalFrameCount &&
      frameOrder.every((v, i) => v === i);
    const json = JSON.stringify(
      {
        animation: {
          frametime,
          interpolate,
          ...(isSequential ? {} : { frames: frameOrder }),
        },
      },
      null,
      2
    );
    await onSaveMcmeta(json);
  };

  const fps = (20 / Math.max(1, frametime)).toFixed(1);

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-[var(--bg-canvas)]">
      {!isVerticalStrip && (
        <div className="px-4 py-2 bg-[var(--accent-muted)] border-b border-[var(--accent)]/40 text-[11px] text-[var(--text-primary)]">
          Texture dimensions ({sourceCanvas.width}x{sourceCanvas.height}) are not a vertical spritesheet strip. Minecraft requires height to be a multiple of width for multi-frame animations.
        </div>
      )}

      <div className="flex-1 min-h-0 flex">
        {/* Live Animated Preview */}
        <div className="flex-1 flex flex-col items-center justify-center gap-3 p-6">
          <div className="w-48 h-48 checkerboard border border-[var(--border-strong)] flex items-center justify-center">
            <canvas ref={previewRef} className="w-44 h-44 pixelated" />
          </div>
          <div className="flex items-center gap-2">
            <ToolButton size="sm" onClick={() => setPlaying((p) => !p)}>
              <PixelIcon name={playing ? 'pause' : 'play'} size={16} />
              {playing ? 'Pause' : 'Play'}
            </ToolButton>
            <span className="font-mono-tech text-[11px] text-[var(--text-muted)]">
              Frame {(frameOrder[playIdx % Math.max(1, frameOrder.length)] ?? 0) + 1}/{naturalFrameCount} — {fps} FPS
            </span>
          </div>
        </div>

        <div
          onPointerDown={sideSplit.handlePointerDown}
          data-dragging={sideSplit.dragging}
          className="dock-splitter-col"
        />
        {/* Settings Inspector */}
        <aside
          style={{ width: sideSplit.size }}
          className="shrink-0 bg-[var(--bg-panel)] border-l border-[var(--border)] p-3 flex flex-col gap-4 overflow-auto"
        >
          <div className="inspector-heading">Animation (.mcmeta)</div>
          <div className="font-mono-tech text-[10px] text-[var(--text-muted)] truncate">
            {texturePath}.mcmeta
          </div>
          <PrecisionSlider
            label="Frametime"
            value={frametime}
            min={1}
            max={40}
            unit="t"
            onChange={setFrametime}
          />
          <div className="font-mono-tech text-[10px] text-[var(--text-secondary)]">
            {frametime * 50}ms per frame ({fps} FPS at 20 TPS)
          </div>
          <ToggleSwitch
            checked={interpolate}
            onChange={setInterpolate}
            label="Interpolate between frames"
          />
          <ToolButton
            size="xs"
            onClick={() => setFrameOrder(Array.from({ length: naturalFrameCount }, (_, i) => i))}
          >
            Reset Frame Order
          </ToolButton>
          <ToolButton variant="primary" size="md" className="mt-auto w-full" onClick={() => void handleSave()}>
            <PixelIcon name="save" size={16} />
            Save .mcmeta
          </ToolButton>
        </aside>
      </div>

      <div
        onPointerDown={timelineSplit.handlePointerDown}
        data-dragging={timelineSplit.dragging}
        className="dock-splitter-row"
      />
      {/* Horizontal Frame Timeline */}
      <div
        style={{ height: timelineSplit.size }}
        className="shrink-0 bg-[var(--bg-panel)] border-t border-[var(--border)] p-2 flex flex-col gap-1.5"
      >
        <div className="flex items-center justify-between">
          <span className="inspector-heading">Frames ({frameOrder.length}) — Drag to Reorder</span>
        </div>
        <div className="flex-1 flex items-center gap-2 overflow-x-auto pb-1">
          {frameOrder.map((frameIndex, orderIdx) => {
            const isCurrent = orderIdx === playIdx % Math.max(1, frameOrder.length);
            return (
              <div
                key={`${orderIdx}-${frameIndex}`}
                draggable
                onDragStart={() => setDragIdx(orderIdx)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => handleDrop(orderIdx)}
                onClick={() => setPlayIdx(orderIdx)}
                className={`shrink-0 p-1 flex flex-col items-center gap-0.5 border rounded-[2px] cursor-grab active:cursor-grabbing ${
                  isCurrent
                    ? 'bg-[var(--accent-muted)] border-[var(--accent)]'
                    : 'bg-[var(--bg-elevated)] border-[var(--border)]'
                }`}
              >
                <img
                  src={frameDataUrls[frameIndex]}
                  alt={`Frame ${frameIndex}`}
                  className="w-12 h-12 pixelated checkerboard"
                />
                <span className="font-mono-tech text-[9px] text-[var(--text-muted)]">#{frameIndex}</span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
