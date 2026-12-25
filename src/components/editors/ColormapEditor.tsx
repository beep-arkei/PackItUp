import React, { useEffect, useRef, useState } from 'react';
import { useProject } from '../../state/ProjectContext';
import { ToolButton } from '../ui/ToolButton';
import { PixelIcon } from '../ui/PixelIcon';
import { EmptyState } from '../ui/EmptyState';

// Standard Minecraft climate coordinates mapped onto the 256x256 triangular colormap
const BIOME_PINS: { name: string; temp: number; rain: number }[] = [
  { name: 'Plains', temp: 0.8, rain: 0.4 },
  { name: 'Forest', temp: 0.7, rain: 0.8 },
  { name: 'Jungle', temp: 0.95, rain: 0.9 },
  { name: 'Swamp', temp: 0.8, rain: 0.9 },
  { name: 'Desert', temp: 2.0, rain: 0.0 },
  { name: 'Taiga', temp: 0.25, rain: 0.8 },
  { name: 'Savanna', temp: 2.0, rain: 0.0 },
  { name: 'Badlands', temp: 2.0, rain: 0.0 },
  { name: 'Meadow', temp: 0.5, rain: 0.8 },
  { name: 'Cherry Grove', temp: 0.5, rain: 0.8 },
  { name: 'Snowy Plains', temp: 0.0, rain: 0.5 },
];

function tempRainToCoords(temp: number, rain: number): { x: number; y: number } {
  const t = Math.max(0, Math.min(1, temp));
  const r = Math.max(0, Math.min(1, rain)) * t;
  return {
    x: Math.round((1 - t) * 255),
    y: Math.round((1 - r) * 255),
  };
}

export const ColormapEditor: React.FC<{ path: string; onSwitchToPixel: () => void }> = ({
  path,
  onSwitchToPixel,
}) => {
  const { readAssetData } = useProject();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [missing, setMissing] = useState(false);
  const [selectedBiome, setSelectedBiome] = useState('Plains');
  const [sampleCoords, setSampleCoords] = useState(() => tempRainToCoords(0.8, 0.4));
  const [sampleHex, setSampleHex] = useState<string>('');
  const [sampleRgb, setSampleRgb] = useState<string>('');

  const readPixelAt = (x: number, y: number) => {
    const c = canvasRef.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    const cx = Math.max(0, Math.min(c.width - 1, x));
    const cy = Math.max(0, Math.min(c.height - 1, y));
    const d = ctx.getImageData(cx, cy, 1, 1).data;
    const hex = `#${[d[0], d[1], d[2]].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
    setSampleCoords({ x: cx, y: cy });
    setSampleHex(hex);
    setSampleRgb(`${d[0]}, ${d[1]}, ${d[2]}`);
  };

  useEffect(() => {
    void readAssetData(path).then(async (bin) => {
      if (!bin) {
        setMissing(true);
        return;
      }
      const url = URL.createObjectURL(new Blob([bin.data], { type: 'image/png' }));
      try {
        const img = new Image();
        await new Promise<void>((res, rej) => {
          img.onload = () => res();
          img.onerror = () => rej();
          img.src = url;
        });
        const c = canvasRef.current;
        if (!c) return;
        c.width = img.naturalWidth || 256;
        c.height = img.naturalHeight || 256;
        c.getContext('2d')!.drawImage(img, 0, 0);
        readPixelAt(sampleCoords.x, sampleCoords.y);
      } catch {
        setMissing(true);
      } finally {
        URL.revokeObjectURL(url);
      }
    });
  }, [path, readAssetData]);

  if (missing) {
    return (
      <EmptyState
        title="Colormap not loaded"
        message={`No texture found at ${path}. Load a Minecraft .jar to inspect biome tint coordinates.`}
      />
    );
  }

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-[var(--bg-app)]">
      <div className="h-9 px-2.5 shrink-0 flex items-center justify-between bg-[var(--bg-panel)] border-b border-[var(--border)]">
        <span className="font-mono-tech text-[11px] text-[var(--text-secondary)]">
          Biome Colormap — {path}
        </span>
        <ToolButton size="xs" onClick={onSwitchToPixel}>
          <PixelIcon name="pencil" size={16} />
          Edit Pixels / Color Grade
        </ToolButton>
      </div>

      <div className="flex-1 min-h-0 flex">
        <div className="flex-1 min-w-0 p-6 bg-[var(--bg-canvas)] flex items-center justify-center">
          <div className="relative w-[320px] h-[320px] border border-[var(--border-strong)] bg-black">
            <canvas
              ref={canvasRef}
              onClick={(e) => {
                const rect = e.currentTarget.getBoundingClientRect();
                const x = Math.round(((e.clientX - rect.left) / rect.width) * e.currentTarget.width);
                const y = Math.round(((e.clientY - rect.top) / rect.height) * e.currentTarget.height);
                setSelectedBiome('Custom Coordinate');
                readPixelAt(x, y);
              }}
              className="w-full h-full pixelated cursor-crosshair block"
            />
            {/* Selected pin */}
            <span
              className="pointer-events-none absolute w-3 h-3 -ml-1.5 -mt-1.5 border border-white rounded-[1px]"
              style={{
                left: `${(sampleCoords.x / 255) * 100}%`,
                top: `${(sampleCoords.y / 255) * 100}%`,
                boxShadow: '0 0 0 1px #000',
              }}
            />
          </div>
        </div>

        <aside className="w-[260px] shrink-0 overflow-auto bg-[var(--bg-panel)] border-l border-[var(--border)] p-3 flex flex-col gap-3">
          <div className="inspector-heading">Sampled Tint</div>
          <div className="p-2.5 bg-[var(--bg-elevated)] border border-[var(--border)] flex items-center gap-3">
            <span
              className="w-10 h-10 shrink-0 border border-[var(--border-strong)]"
              style={{ backgroundColor: sampleHex || 'transparent' }}
            />
            <div className="font-mono-tech text-[11px] leading-snug">
              <div className="text-[var(--text-primary)]">{selectedBiome}</div>
              <div className="text-[var(--accent)]">{sampleHex || '—'}</div>
              <div className="text-[10px] text-[var(--text-muted)]">
                RGB({sampleRgb || '—'}) @ {sampleCoords.x},{sampleCoords.y}
              </div>
            </div>
          </div>

          <div className="inspector-heading mt-1">Biome Pins</div>
          <div className="flex flex-col gap-1">
            {BIOME_PINS.map((b) => {
              const coords = tempRainToCoords(b.temp, b.rain);
              return (
                <button
                  key={b.name}
                  type="button"
                  onClick={() => {
                    setSelectedBiome(b.name);
                    readPixelAt(coords.x, coords.y);
                  }}
                  className={`h-7 px-2 flex items-center justify-between text-[11px] border rounded-[2px] cursor-pointer ${
                    selectedBiome === b.name
                      ? 'bg-[var(--accent-muted)] border-[var(--accent)] text-[var(--text-primary)]'
                      : 'bg-[var(--bg-elevated)] border-[var(--border)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
                  }`}
                >
                  <span>{b.name}</span>
                  <span className="font-mono-tech text-[10px] text-[var(--text-muted)]">
                    {coords.x},{coords.y}
                  </span>
                </button>
              );
            })}
          </div>
        </aside>
      </div>
    </div>
  );
};
