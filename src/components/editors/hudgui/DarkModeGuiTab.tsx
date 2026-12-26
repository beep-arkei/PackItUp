import React, { useEffect, useMemo, useState } from 'react';
import { useResizableSplit } from '../../../core/useResizableSplit';
import {
  DARK_MODE_PRESETS,
  applyDarkModeGuiRgba,
  matchesDarkModeScope,
  type DarkModeOptions,
  type DarkModePresetId,
  type DarkModeScope,
} from '../../../core/darkModeGui';
import { decodePngRgba, encodePngRgba } from '../../../core/pngCodec';
import { useProject } from '../../../state/ProjectContext';
import { ToolButton } from '../../ui/ToolButton';
import { PixelIcon } from '../../ui/PixelIcon';
import { RotaryDial } from '../../ui/RotaryDial';
import { ToggleSwitch } from '../../ui/ToggleSwitch';

interface DarkModeGuiTabProps {
  onApplied: () => void;
}

interface PreviewSample {
  path: string;
  label: string;
  beforeUrl: string;
  afterUrl: string;
}

const PREFERRED_SAMPLES = [
  'assets/minecraft/textures/gui/container/inventory.png',
  'assets/minecraft/textures/gui/container/furnace.png',
  'assets/minecraft/textures/gui/sprites/hud/hotbar.png',
  'assets/minecraft/textures/gui/sprites/widget/button.png',
  'assets/minecraft/textures/gui/widgets.png',
];

async function rgbaToUrl(w: number, h: number, data: Uint8ClampedArray): Promise<string> {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.putImageData(new ImageData(new Uint8ClampedArray(data), w, h), 0, 0);
  const blob = await new Promise<Blob | null>((res) => c.toBlob(res, 'image/png'));
  if (!blob) throw new Error('Failed to encode preview PNG');
  return URL.createObjectURL(blob);
}

export const DarkModeGuiTab: React.FC<DarkModeGuiTabProps> = ({ onApplied }) => {
  const { assets, readVanillaAssetData, readAssetData, saveAssetEdit, resetAssetToVanilla, pushToast } =
    useProject();

  const [options, setOptions] = useState<DarkModeOptions>(DARK_MODE_PRESETS.obsidian.options);
  const ctrlSplit = useResizableSplit({
    initial: 330,
    min: 240,
    max: 520,
    axis: 'x',
    storageKey: 'packitup:split:darkmode-gui',
  });
  const [scope, setScope] = useState<DarkModeScope>({
    containers: true,
    widgets: true,
    tooltips: true,
  });
  const [samples, setSamples] = useState<PreviewSample[]>([]);
  const [applying, setApplying] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [undoSnapshot, setUndoSnapshot] = useState<
    { path: string; prevData: ArrayBuffer | null }[] | null
  >(null);

  const matchedCounts = useMemo(() => {
    const all = assets.filter((a) => a.path.toLowerCase().endsWith('.png'));
    return {
      containers: all.filter((a) =>
        matchesDarkModeScope(a.path, { containers: true, widgets: false, tooltips: false })
      ).length,
      widgets: all.filter((a) =>
        matchesDarkModeScope(a.path, { containers: false, widgets: true, tooltips: false })
      ).length,
      tooltips: all.filter((a) =>
        matchesDarkModeScope(a.path, { containers: false, widgets: false, tooltips: true })
      ).length,
      total: all.filter((a) => matchesDarkModeScope(a.path, scope)).length,
    };
  }, [assets, scope]);

  const samplePaths = useMemo(() => {
    const assetSet = new Set(assets.map((a) => a.path));
    const chosen: string[] = [];
    for (const p of PREFERRED_SAMPLES) {
      if (assetSet.has(p) && chosen.length < 3) chosen.push(p);
    }
    if (chosen.length < 3) {
      for (const a of assets) {
        if (chosen.length >= 3) break;
        if (matchesDarkModeScope(a.path, scope) && !chosen.includes(a.path)) {
          chosen.push(a.path);
        }
      }
    }
    return chosen;
  }, [assets, scope]);

  // Live Before / After preview for up to 3 real loaded screens
  useEffect(() => {
    let cancelled = false;
    const created: string[] = [];
    const timer = window.setTimeout(() => {
      void (async () => {
        const next: PreviewSample[] = [];
        for (const p of samplePaths) {
          const bin = (await readVanillaAssetData(p)) ?? (await readAssetData(p));
          if (!bin) continue;
          const dec = await decodePngRgba(bin.data);
          if (!dec) continue;
          const beforeUrl = await rgbaToUrl(dec.width, dec.height, dec.data);
          created.push(beforeUrl);
          const transformed = applyDarkModeGuiRgba(
            { width: dec.width, height: dec.height, data: dec.data },
            options
          );
          const afterUrl = await rgbaToUrl(transformed.width, transformed.height, transformed.data);
          created.push(afterUrl);
          next.push({
            path: p,
            label: p.split('/').pop()?.replace(/\.png$/i, '') ?? p,
            beforeUrl,
            afterUrl,
          });
        }
        if (cancelled) {
          created.forEach((u) => URL.revokeObjectURL(u));
          return;
        }
        setSamples((prev) => {
          prev.forEach((s) => {
            URL.revokeObjectURL(s.beforeUrl);
            URL.revokeObjectURL(s.afterUrl);
          });
          return next;
        });
      })();
    }, 90);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      created.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [samplePaths, options, readVanillaAssetData, readAssetData]);

  const applyPreset = (id: DarkModePresetId) => {
    setOptions({ ...DARK_MODE_PRESETS[id].options });
  };

  const handleApplyBatch = async () => {
    const targets = assets.filter((a) => matchesDarkModeScope(a.path, scope));
    if (targets.length === 0) {
      pushToast('No GUI textures match the selected scope.', 'info');
      return;
    }
    setApplying(true);
    setProgress({ done: 0, total: targets.length });
    const snapshot: { path: string; prevData: ArrayBuffer | null }[] = [];
    let updatedCount = 0;

    try {
      for (let i = 0; i < targets.length; i++) {
        const asset = targets[i];
        const prevEdit = asset.edited ? await readAssetData(asset.path) : null;
        snapshot.push({ path: asset.path, prevData: prevEdit ? prevEdit.data.slice(0) : null });

        const baseBin = (await readVanillaAssetData(asset.path)) ?? prevEdit;
        if (baseBin) {
          const dec = await decodePngRgba(baseBin.data);
          if (dec) {
            const dark = applyDarkModeGuiRgba(
              { width: dec.width, height: dec.height, data: dec.data },
              options
            );
            const pngBuf = await encodePngRgba(dark.width, dark.height, dark.data);
            await saveAssetEdit(asset.path, pngBuf, {
              markStatus: 'completed',
              mimeType: 'image/png',
            });
            updatedCount++;
          }
        }
        setProgress({ done: i + 1, total: targets.length });
      }
      setUndoSnapshot(snapshot);
      onApplied();
      pushToast(`Applied Dark Mode GUI to ${updatedCount} texture${updatedCount === 1 ? '' : 's'}.`, 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Dark Mode batch failed.', 'error');
    } finally {
      setApplying(false);
      setProgress(null);
    }
  };

  const handleUndoBatch = async () => {
    if (!undoSnapshot) return;
    setApplying(true);
    try {
      const toReset: string[] = [];
      for (const item of undoSnapshot) {
        if (item.prevData) {
          await saveAssetEdit(item.path, item.prevData, {
            markStatus: 'wip',
            mimeType: 'image/png',
          });
        } else {
          toReset.push(item.path);
        }
      }
      if (toReset.length > 0) {
        await resetAssetToVanilla(toReset);
      }
      setUndoSnapshot(null);
      onApplied();
      pushToast('Reverted last Dark Mode GUI batch.', 'info');
    } finally {
      setApplying(false);
    }
  };

  return (
    <div className="flex-1 min-h-0 flex overflow-hidden">
      {/* Left Controls */}
      <div
        style={{ width: ctrlSplit.size }}
        className="shrink-0 p-3 flex flex-col gap-3.5 bg-[#18181b] border-r border-[#2e2e33] overflow-auto"
      >
        <div>
          <div className="font-mono-tech text-[10px] uppercase text-[#71717a] mb-1.5">Presets</div>
          <div className="grid grid-cols-2 gap-1.5">
            {(Object.keys(DARK_MODE_PRESETS) as DarkModePresetId[]).map((id) => (
              <ToolButton
                key={id}
                size="xs"
                active={options.preset === id}
                onClick={() => applyPreset(id)}
              >
                {DARK_MODE_PRESETS[id].label}
              </ToolButton>
            ))}
          </div>
        </div>

        <div className="pt-2.5 border-t border-[#2e2e33]">
          <div className="font-mono-tech text-[10px] uppercase text-[#71717a] mb-2">
            Recoloring Dials
          </div>
          <div className="grid grid-cols-2 gap-y-3 gap-x-2 justify-items-center">
            <RotaryDial
              label="Panel Dark"
              value={options.panelDarkness}
              min={20}
              max={98}
              defaultValue={78}
              unit="%"
              onChange={(v) => setOptions((o) => ({ ...o, panelDarkness: v }))}
            />
            <RotaryDial
              label="Slot Contrast"
              value={options.slotContrast}
              min={0}
              max={100}
              defaultValue={62}
              unit="%"
              onChange={(v) => setOptions((o) => ({ ...o, slotContrast: v }))}
            />
            <RotaryDial
              label="Bevel"
              value={options.bevelStrength}
              min={0}
              max={100}
              defaultValue={42}
              unit="%"
              onChange={(v) => setOptions((o) => ({ ...o, bevelStrength: v }))}
            />
            <RotaryDial
              label="Sat Protect"
              value={options.saturationThreshold}
              min={5}
              max={50}
              defaultValue={18}
              unit="%"
              onChange={(v) => setOptions((o) => ({ ...o, saturationThreshold: v }))}
            />
          </div>
        </div>

        <div className="pt-2.5 border-t border-[#2e2e33] flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] text-[var(--text-secondary)]">Neutral Tone Tint</span>
            <input
              type="color"
              value={options.tintHex}
              onChange={(e) => setOptions((o) => ({ ...o, tintHex: e.target.value }))}
              className="w-7 h-5 bg-transparent border border-[#2e2e33] cursor-pointer"
            />
          </div>
          <div className="flex items-center justify-between">
            <ToggleSwitch
              checked={options.accentBorderEnabled}
              onChange={(v) => setOptions((o) => ({ ...o, accentBorderEnabled: v }))}
              label="Accent Border Tint"
            />
            <input
              type="color"
              disabled={!options.accentBorderEnabled}
              value={options.accentBorderHex}
              onChange={(e) => setOptions((o) => ({ ...o, accentBorderHex: e.target.value }))}
              className="w-7 h-5 bg-transparent border border-[#2e2e33] cursor-pointer disabled:opacity-40"
            />
          </div>
        </div>

        <div className="pt-2.5 border-t border-[#2e2e33] flex flex-col gap-1.5">
          <div className="font-mono-tech text-[10px] uppercase text-[#71717a] mb-0.5">
            Target Scope
          </div>
          <label className="flex items-center justify-between text-[11px] text-[#f4f4f5] cursor-pointer">
            <span className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={scope.containers}
                onChange={(e) => setScope((s) => ({ ...s, containers: e.target.checked }))}
                className="accent-[var(--accent)]"
              />
              Containers
            </span>
            <span className="font-mono-tech text-[10px] text-[#71717a]">{matchedCounts.containers}</span>
          </label>
          <label className="flex items-center justify-between text-[11px] text-[#f4f4f5] cursor-pointer">
            <span className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={scope.widgets}
                onChange={(e) => setScope((s) => ({ ...s, widgets: e.target.checked }))}
                className="accent-[var(--accent)]"
              />
              Hotbar & Widgets
            </span>
            <span className="font-mono-tech text-[10px] text-[#71717a]">{matchedCounts.widgets}</span>
          </label>
          <label className="flex items-center justify-between text-[11px] text-[#f4f4f5] cursor-pointer">
            <span className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={scope.tooltips}
                onChange={(e) => setScope((s) => ({ ...s, tooltips: e.target.checked }))}
                className="accent-[var(--accent)]"
              />
              Tooltips & Toasts
            </span>
            <span className="font-mono-tech text-[10px] text-[#71717a]">{matchedCounts.tooltips}</span>
          </label>
        </div>

        <div className="mt-auto pt-3 border-t border-[#2e2e33] flex flex-col gap-2">
          <ToolButton
            size="sm"
            variant="primary"
            disabled={applying || matchedCounts.total === 0}
            onClick={() => void handleApplyBatch()}
            className="w-full justify-center"
          >
            <PixelIcon name="palette" size={16} />
            {applying && progress
              ? `Applying ${progress.done}/${progress.total}...`
              : `Apply Dark Mode to ${matchedCounts.total} GUI`}
          </ToolButton>
          {undoSnapshot && (
            <ToolButton
              size="xs"
              disabled={applying}
              onClick={() => void handleUndoBatch()}
              className="w-full justify-center"
            >
              <PixelIcon name="undo" size={16} />
              Undo Dark Mode Batch ({undoSnapshot.length})
            </ToolButton>
          )}
        </div>
      </div>

      <div
        onPointerDown={ctrlSplit.handlePointerDown}
        data-dragging={ctrlSplit.dragging}
        className="dock-splitter-col"
      />

      {/* Right Before / After Live Previews */}
      <div className="flex-1 min-w-0 p-4 bg-[#0e0e10] overflow-auto flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <span className="font-mono-tech text-[10px] uppercase text-[#a1a1aa]">
            Live Before / After Preview (Neutral-Gray Remap · Preserves Colored Icons)
          </span>
          <span className="font-mono-tech text-[10px] text-[#71717a]">
            Generated in-memory from loaded vanilla PNGs
          </span>
        </div>

        {samples.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center border border-[#2e2e33] bg-[#141417] text-center px-6">
            <p className="text-xs font-medium text-[#f4f4f5]">No GUI textures loaded</p>
            <p className="text-[11px] text-[#71717a] mt-1">
              Load a Minecraft client .jar in Project Settings to preview Dark Mode transformations.
            </p>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {samples.map((s) => (
              <div
                key={s.path}
                className="p-3 bg-[#18181b] border border-[#2e2e33] rounded-[2px] flex flex-col gap-2"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-[#f4f4f5] capitalize">
                    {s.label.replace(/_/g, ' ')}
                  </span>
                  <span className="font-mono-tech text-[10px] text-[#71717a]">{s.path}</span>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  <div className="p-2 bg-[#0e0e10] border border-[#2e2e33] flex flex-col gap-1.5">
                    <span className="font-mono-tech text-[9px] uppercase text-[#71717a]">Before</span>
                    <div className="flex items-center justify-center overflow-hidden max-h-[240px]">
                      <img
                        src={s.beforeUrl}
                        alt={`${s.label} before`}
                        className="max-w-full max-h-[220px]"
                        style={{ imageRendering: 'pixelated' }}
                      />
                    </div>
                  </div>
                  <div className="p-2 bg-[#0e0e10] border border-[#d99b38]/40 flex flex-col gap-1.5">
                    <span className="font-mono-tech text-[9px] uppercase text-[#d99b38]">After</span>
                    <div className="flex items-center justify-center overflow-hidden max-h-[240px]">
                      <img
                        src={s.afterUrl}
                        alt={`${s.label} after`}
                        className="max-w-full max-h-[220px]"
                        style={{ imageRendering: 'pixelated' }}
                      />
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
