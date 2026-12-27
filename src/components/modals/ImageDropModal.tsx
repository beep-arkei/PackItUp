import React, { useState } from 'react';
import { ToolButton } from '../ui/ToolButton';
import { PixelIcon } from '../ui/PixelIcon';

export type ImageDropAction =
  | { kind: 'layer'; mode: 'center' | 'fit' }
  | { kind: 'replace-keep-size' }
  | { kind: 'replace-resize' }
  | { kind: 'pixelize' };

interface ImageDropModalProps {
  fileName: string;
  targetName: string;
  sourceWidth: number;
  sourceHeight: number;
  canvasWidth: number;
  canvasHeight: number;
  previewUrl: string;
  onSelect: (action: ImageDropAction) => void;
  onClose: () => void;
}

export const ImageDropModal: React.FC<ImageDropModalProps> = ({
  fileName,
  targetName,
  sourceWidth,
  sourceHeight,
  canvasWidth,
  canvasHeight,
  previewUrl,
  onSelect,
  onClose,
}) => {
  const [layerMode, setLayerMode] = useState<'center' | 'fit'>('fit');

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
      <div className="w-[460px] max-w-full bg-[var(--bg-panel)] border border-[var(--border-strong)] rounded-[2px] flex flex-col overflow-hidden">
        <div className="h-10 px-4 shrink-0 flex items-center justify-between bg-[var(--bg-app)] border-b border-[var(--border)]">
          <h2 className="text-xs font-semibold text-[var(--text-primary)]">Import Dropped Image</h2>
          <ToolButton variant="ghost" size="xs" onClick={onClose}>
            <PixelIcon name="close" size={16} />
          </ToolButton>
        </div>

        <div className="p-4 flex flex-col gap-3">
          <div className="flex items-center gap-3 p-2.5 bg-[var(--bg-elevated)] border border-[var(--border)]">
            <img
              src={previewUrl}
              alt=""
              className="w-12 h-12 shrink-0 pixelated checkerboard border border-[var(--border)] object-contain"
            />
            <div className="min-w-0 flex-1">
              <div className="font-mono-tech text-[11px] text-[var(--text-primary)] truncate">
                {fileName} → {targetName}
              </div>
              <div className="font-mono-tech text-[10px] text-[var(--text-muted)] mt-0.5">
                Source: <span className="text-[var(--text-primary)]">{sourceWidth}×{sourceHeight}</span>
                {' · '}
                Canvas: <span className="text-[var(--accent)]">{canvasWidth}×{canvasHeight}</span>
              </div>
            </div>
          </div>

          {/* 1. Add as New Layer */}
          <div className="p-2.5 border border-[var(--border)] bg-[var(--bg-app)] flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="text-[11px] font-semibold text-[var(--text-primary)]">1. Add as New Layer</div>
                <div className="text-[10px] text-[var(--text-muted)]">Keeps current canvas size ({canvasWidth}×{canvasHeight}).</div>
              </div>
              <ToolButton
                size="xs"
                variant="primary"
                onClick={() => onSelect({ kind: 'layer', mode: layerMode })}
              >
                Add Layer
              </ToolButton>
            </div>
            <div className="flex items-center gap-1.5">
              <ToolButton size="xs" active={layerMode === 'fit'} onClick={() => setLayerMode('fit')}>
                Fit to Canvas
              </ToolButton>
              <ToolButton size="xs" active={layerMode === 'center'} onClick={() => setLayerMode('center')}>
                Center / Original Size
              </ToolButton>
            </div>
          </div>

          {/* 2. Replace Entire Texture (Keep Canvas Size) */}
          <button
            type="button"
            onClick={() => onSelect({ kind: 'replace-keep-size' })}
            className="p-2.5 text-left border border-[var(--border)] bg-[var(--bg-app)] hover:border-[var(--accent)] cursor-pointer"
          >
            <div className="text-[11px] font-semibold text-[var(--text-primary)]">
              2. Replace Entire Texture (Keep {canvasWidth}×{canvasHeight})
            </div>
            <div className="text-[10px] text-[var(--text-muted)]">
              Scales the dropped image cleanly into the current canvas dimensions.
            </div>
          </button>

          {/* 3. Replace & Resize Canvas */}
          <button
            type="button"
            onClick={() => onSelect({ kind: 'replace-resize' })}
            className="p-2.5 text-left border border-[var(--border)] bg-[var(--bg-app)] hover:border-[var(--accent)] cursor-pointer"
          >
            <div className="text-[11px] font-semibold text-[var(--text-primary)]">
              3. Replace &amp; Resize Canvas to {sourceWidth}×{sourceHeight}
            </div>
            <div className="text-[10px] text-[var(--text-muted)]">
              Updates this texture&apos;s dimensions to match the dropped image natively.
            </div>
          </button>

          {/* 4. Open in Pixelize Studio */}
          <button
            type="button"
            onClick={() => onSelect({ kind: 'pixelize' })}
            className="p-2.5 text-left border border-[var(--border)] bg-[var(--bg-app)] hover:border-[var(--accent)] cursor-pointer"
          >
            <div className="text-[11px] font-semibold text-[var(--accent)]">
              4. Open in Pixelize Studio
            </div>
            <div className="text-[10px] text-[var(--text-muted)]">
              Crop, dither, and quantize into crisp Minecraft pixel art for your pack resolution.
            </div>
          </button>
        </div>
      </div>
    </div>
  );
};
