import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  DEFAULT_QUICK_TWEAK_PARAMS,
  QUICK_TWEAKS_CATALOG,
  QUICK_TWEAK_CATEGORIES,
  applyTextureQuickTweak,
  resolveQuickTweakTargets,
  shouldForceMonoForTweak,
  transformLowerShieldModelJson,
  type QuickTweakCategory,
  type QuickTweakDef,
  type QuickTweakId,
  type QuickTweakParams,
} from '../../core/quickTweaks';
import { decodePngRgba, encodePngRgba } from '../../core/pngCodec';
import type { RgbaImage } from '../../core/panoramaSlicer';
import { renderAudioGainToOggVorbis } from '../editors/audio/oggEncoder';
import { useProject } from '../../state/ProjectContext';
import { ToolButton } from '../ui/ToolButton';
import { PixelIcon } from '../ui/PixelIcon';
import { PrecisionSlider } from '../ui/PrecisionSlider';
import { RotaryDial } from '../ui/RotaryDial';
import { ToggleSwitch } from '../ui/ToggleSwitch';

function drawFirstFrameToCanvas(canvas: HTMLCanvasElement | null, img: RgbaImage): void {
  if (!canvas) return;
  const frameW = img.width;
  const frameH = img.height >= img.width ? img.width : img.height;
  canvas.width = frameW;
  canvas.height = frameH;
  const ctx = canvas.getContext('2d')!;
  const slice = new Uint8ClampedArray(frameW * frameH * 4);
  slice.set(img.data.subarray(0, frameW * frameH * 4));
  ctx.putImageData(new ImageData(slice, frameW, frameH), 0, 0);
}

const TexturePreviewPair: React.FC<{
  tweakId: QuickTweakId;
  samplePath: string | null;
  params: QuickTweakParams;
}> = ({ tweakId, samplePath, params }) => {
  const { readVanillaAssetData, readAssetData } = useProject();
  const [srcRgba, setSrcRgba] = useState<RgbaImage | null>(null);
  const beforeRef = useRef<HTMLCanvasElement>(null);
  const afterRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (!samplePath) {
      setSrcRgba(null);
      return;
    }
    let cancelled = false;
    void (async () => {
      const bin = (await readVanillaAssetData(samplePath)) ?? (await readAssetData(samplePath));
      if (!bin || cancelled) return;
      const dec = await decodePngRgba(bin.data);
      if (!dec || cancelled) return;
      setSrcRgba({ width: dec.width, height: dec.height, data: dec.data });
    })();
    return () => {
      cancelled = true;
    };
  }, [samplePath, readVanillaAssetData, readAssetData]);

  useEffect(() => {
    if (!srcRgba) return;
    drawFirstFrameToCanvas(beforeRef.current, srcRgba);
    const transformed = applyTextureQuickTweak(tweakId, srcRgba, params, samplePath ?? undefined);
    drawFirstFrameToCanvas(afterRef.current, transformed);
  }, [srcRgba, tweakId, params, samplePath]);

  if (!srcRgba) {
    return (
      <div className="h-[68px] px-3 flex items-center justify-center bg-[#0e0e10] border border-[#222226] font-mono-tech text-[9px] text-[#52525b]">
        No loaded vanilla preview
      </div>
    );
  }

  return (
    <div className="flex items-center gap-2 shrink-0">
      <div className="flex flex-col items-center gap-0.5">
        <div
          className="w-16 h-16 border border-[#2e2e33] flex items-center justify-center overflow-hidden"
          style={{
            backgroundColor: '#1a1a1d',
            backgroundImage:
              'linear-gradient(45deg, #242428 25%, transparent 25%), linear-gradient(-45deg, #242428 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #242428 75%), linear-gradient(-45deg, transparent 75%, #242428 75%)',
            backgroundSize: '10px 10px',
            backgroundPosition: '0 0, 0 5px, 5px -5px, -5px 0px',
          }}
        >
          <canvas ref={beforeRef} className="w-full h-full pixelated block" />
        </div>
        <span className="font-mono-tech text-[8px] uppercase text-[#71717a]">Before</span>
      </div>
      <span className="text-[#d99b38] font-mono-tech text-xs">→</span>
      <div className="flex flex-col items-center gap-0.5">
        <div
          className="w-16 h-16 border border-[#d99b38]/60 flex items-center justify-center overflow-hidden"
          style={{
            backgroundColor: '#1a1a1d',
            backgroundImage:
              'linear-gradient(45deg, #242428 25%, transparent 25%), linear-gradient(-45deg, #242428 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #242428 75%), linear-gradient(-45deg, transparent 75%, #242428 75%)',
            backgroundSize: '10px 10px',
            backgroundPosition: '0 0, 0 5px, 5px -5px, -5px 0px',
          }}
        >
          <canvas ref={afterRef} className="w-full h-full pixelated block" />
        </div>
        <span className="font-mono-tech text-[8px] uppercase text-[#d99b38]">After</span>
      </div>
    </div>
  );
};

export const QuickTweaksModal: React.FC = () => {
  const {
    assets,
    editsMap,
    readVanillaAssetData,
    readAssetData,
    applyBatchEdits,
    setActiveModal,
    pushToast,
  } = useProject();

  const [category, setCategory] = useState<'all' | QuickTweakCategory>('all');
  const [query, setQuery] = useState('');
  const [selectedIds, setSelectedIds] = useState<Set<QuickTweakId>>(new Set());
  const [params, setParams] = useState<QuickTweakParams>(() => ({
    ...DEFAULT_QUICK_TWEAK_PARAMS,
  }));
  const [expandedId, setExpandedId] = useState<QuickTweakId | null>(null);
  const [overwriteExisting, setOverwriteExisting] = useState(false);
  const [applying, setApplying] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number; label: string } | null>(null);

  // Audio audition state
  const [playingKey, setPlayingKey] = useState<string | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const audioSrcRef = useRef<AudioBufferSourceNode | null>(null);

  const stopAudio = () => {
    try {
      audioSrcRef.current?.stop();
    } catch {
      // already stopped
    }
    audioSrcRef.current = null;
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    setPlayingKey(null);
  };

  useEffect(() => () => stopAudio(), []);

  const allPaths = useMemo(() => assets.map((a) => a.path), [assets]);

  const targetsById = useMemo(() => {
    const map: Record<QuickTweakId, string[]> = {} as Record<QuickTweakId, string[]>;
    for (const def of QUICK_TWEAKS_CATALOG) {
      map[def.id] = resolveQuickTweakTargets(def.id, allPaths);
    }
    return map;
  }, [allPaths]);

  const filteredDefs = useMemo(() => {
    const q = query.trim().toLowerCase();
    return QUICK_TWEAKS_CATALOG.filter((def) => {
      if (category !== 'all' && def.category !== category) return false;
      if (
        q &&
        !def.title.toLowerCase().includes(q) &&
        !def.description.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [category, query]);

  const toggleSelected = (id: QuickTweakId) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const auditionAudio = async (tweakId: QuickTweakId, samplePath: string, gainDb: number) => {
    const key = `${tweakId}:${gainDb === 0 ? 'orig' : 'mod'}`;
    if (playingKey === key) {
      stopAudio();
      return;
    }
    stopAudio();
    try {
      const bin = (await readVanillaAssetData(samplePath)) ?? (await readAssetData(samplePath));
      if (!bin) {
        pushToast('Vanilla sound could not be loaded.', 'error');
        return;
      }
      const ctx = new AudioContext();
      audioCtxRef.current = ctx;
      const decoded = await ctx.decodeAudioData(bin.data.slice(0));
      const src = ctx.createBufferSource();
      src.buffer = decoded;
      const gain = ctx.createGain();
      gain.gain.value = Math.pow(10, gainDb / 20);
      src.connect(gain);
      gain.connect(ctx.destination);
      src.onended = () => {
        if (audioSrcRef.current === src) stopAudio();
      };
      audioSrcRef.current = src;
      setPlayingKey(key);
      src.start(0);
    } catch (err) {
      stopAudio();
      pushToast(err instanceof Error ? err.message : 'Failed to preview audio.', 'error');
    }
  };

  // Compute exact write vs skip counts before running
  const planSummary = useMemo(() => {
    let toWrite = 0;
    let skipped = 0;
    for (const id of selectedIds) {
      for (const p of targetsById[id]) {
        if (editsMap.has(p) && !overwriteExisting) skipped++;
        else toWrite++;
      }
    }
    return { toWrite, skipped };
  }, [selectedIds, targetsById, editsMap, overwriteExisting]);

  const handleApplySelected = async () => {
    if (selectedIds.size === 0 || planSummary.toWrite === 0) return;
    stopAudio();
    setApplying(true);

    const queue: { def: QuickTweakDef; path: string }[] = [];
    for (const def of QUICK_TWEAKS_CATALOG) {
      if (!selectedIds.has(def.id)) continue;
      for (const p of targetsById[def.id]) {
        if (editsMap.has(p) && !overwriteExisting) continue;
        queue.push({ def, path: p });
      }
    }

    const updates: { path: string; data: ArrayBuffer | string; mimeType?: string; markStatus?: 'completed' }[] = [];
    let failed = 0;
    setProgress({ done: 0, total: queue.length, label: 'Preparing...' });

    try {
      for (let i = 0; i < queue.length; i++) {
        const { def, path } = queue[i];
        setProgress({ done: i, total: queue.length, label: path.split('/').pop() ?? path });
        try {
          const bin = (await readVanillaAssetData(path)) ?? (await readAssetData(path));
          if (!bin) {
            failed++;
            continue;
          }

          if (def.kind === 'texture') {
            const dec = await decodePngRgba(bin.data);
            if (!dec) {
              failed++;
              continue;
            }
            const out = applyTextureQuickTweak(
              def.id,
              { width: dec.width, height: dec.height, data: dec.data },
              params,
              path
            );
            const pngBuf = await encodePngRgba(out.width, out.height, out.data);
            updates.push({ path, data: pngBuf, mimeType: 'image/png', markStatus: 'completed' });
          } else if (def.kind === 'model-json') {
            const raw = new TextDecoder().decode(bin.data);
            const nextJson = transformLowerShieldModelJson(raw, params['lower-shield'].yOffset);
            updates.push({ path, data: nextJson, mimeType: 'application/json', markStatus: 'completed' });
          } else if (def.kind === 'audio') {
            const gainDb = (params[def.id] as { gainDb: number }).gainDb;
            const oggBuf = await renderAudioGainToOggVorbis(
              bin.data,
              gainDb,
              shouldForceMonoForTweak(path)
            );
            updates.push({ path, data: oggBuf, mimeType: 'audio/ogg', markStatus: 'completed' });
          }
        } catch {
          failed++;
        }
        setProgress({ done: i + 1, total: queue.length, label: path.split('/').pop() ?? path });
      }

      if (updates.length > 0) {
        await applyBatchEdits(updates, [], 'Quick Tweaks');
        pushToast(
          `Applied Quick Tweaks to ${updates.length} file${updates.length === 1 ? '' : 's'}${
            planSummary.skipped > 0 ? ` (${planSummary.skipped} skipped)` : ''
          }${failed > 0 ? ` (${failed} failed)` : ''}.`,
          failed > 0 ? 'warning' : 'success'
        );
      } else {
        pushToast('No files were modified.', 'info');
      }
      setActiveModal(null);
    } finally {
      setApplying(false);
      setProgress(null);
    }
  };

  const renderControls = (def: QuickTweakDef, samplePath: string | null) => {
    switch (def.id) {
      case 'lower-fire':
        return (
          <div className="w-56">
            <PrecisionSlider
              label="Reduce"
              value={params['lower-fire'].heightReductionPct}
              min={25}
              max={65}
              unit="%"
              labelWidth="w-14"
              onChange={(v) => setParams((p) => ({ ...p, 'lower-fire': { heightReductionPct: v } }))}
            />
          </div>
        );
      case 'shorter-swords':
        return (
          <div className="w-56">
            <PrecisionSlider
              label="Shorten"
              value={params['shorter-swords'].shortenPx}
              min={2}
              max={5}
              unit="px"
              labelWidth="w-14"
              onChange={(v) => setParams((p) => ({ ...p, 'shorter-swords': { shortenPx: v } }))}
            />
          </div>
        );
      case 'transparent-pumpkin':
        return (
          <div className="w-56">
            <PrecisionSlider
              label="Opacity"
              value={params['transparent-pumpkin'].opacityPct}
              min={0}
              max={50}
              unit="%"
              labelWidth="w-14"
              onChange={(v) => setParams((p) => ({ ...p, 'transparent-pumpkin': { opacityPct: v } }))}
            />
          </div>
        );
      case 'subtle-weather':
        return (
          <div className="w-56">
            <PrecisionSlider
              label="Opacity"
              value={params['subtle-weather'].opacityPct}
              min={20}
              max={80}
              unit="%"
              labelWidth="w-14"
              onChange={(v) => setParams((p) => ({ ...p, 'subtle-weather': { opacityPct: v } }))}
            />
          </div>
        );
      case 'clearer-water':
        return (
          <div className="w-56">
            <PrecisionSlider
              label="Opacity"
              value={params['clearer-water'].opacityPct}
              min={10}
              max={60}
              unit="%"
              labelWidth="w-14"
              onChange={(v) => setParams((p) => ({ ...p, 'clearer-water': { opacityPct: v } }))}
            />
          </div>
        );
      case 'clean-glass':
        return (
          <ToggleSwitch
            checked={params['clean-glass'].keepOuterRim}
            onChange={(v) => setParams((p) => ({ ...p, 'clean-glass': { keepOuterRim: v } }))}
            label="Keep Subtle Outer Rim"
          />
        );
      case 'outlined-ores':
        return (
          <div className="flex flex-wrap items-center gap-3">
            <ToggleSwitch
              checked={params['outlined-ores'].autoColorMatch}
              onChange={(v) =>
                setParams((p) => ({ ...p, 'outlined-ores': { ...p['outlined-ores'], autoColorMatch: v } }))
              }
              label="Auto-Color Match"
            />
            {!params['outlined-ores'].autoColorMatch && (
              <input
                type="color"
                value={params['outlined-ores'].customColorHex}
                onChange={(e) =>
                  setParams((p) => ({
                    ...p,
                    'outlined-ores': { ...p['outlined-ores'], customColorHex: e.target.value },
                  }))
                }
                className="w-7 h-5 bg-transparent border border-[#2e2e33] cursor-pointer"
              />
            )}
            <div className="w-40">
              <PrecisionSlider
                label="Width"
                value={params['outlined-ores'].thicknessPx}
                min={1}
                max={2}
                unit="px"
                labelWidth="w-11"
                onChange={(v) =>
                  setParams((p) => ({ ...p, 'outlined-ores': { ...p['outlined-ores'], thicknessPx: v } }))
                }
              />
            </div>
          </div>
        );
      case 'lower-shield':
        return (
          <div className="w-56">
            <PrecisionSlider
              label="Y Offset"
              value={params['lower-shield'].yOffset}
              min={-6}
              max={-3}
              step={0.5}
              labelWidth="w-14"
              onChange={(v) => setParams((p) => ({ ...p, 'lower-shield': { yOffset: v } }))}
            />
          </div>
        );
      default: {
        const gainDb = (params[def.id] as { gainDb: number }).gainDb;
        return (
          <div className="flex items-center gap-3">
            <RotaryDial
              label="Gain"
              value={gainDb}
              min={-24}
              max={-3}
              step={1}
              defaultValue={gainDb}
              unit=" dB"
              size={38}
              onChange={(v) =>
                setParams((p) => ({ ...p, [def.id]: { gainDb: v } }))
              }
            />
            {samplePath && (
              <div className="flex items-center gap-1.5">
                <ToolButton
                  size="xs"
                  active={playingKey === `${def.id}:orig`}
                  onClick={() => void auditionAudio(def.id, samplePath, 0)}
                >
                  <PixelIcon name={playingKey === `${def.id}:orig` ? 'pause' : 'play'} size={16} />
                  Orig
                </ToolButton>
                <ToolButton
                  size="xs"
                  active={playingKey === `${def.id}:mod`}
                  onClick={() => void auditionAudio(def.id, samplePath, gainDb)}
                >
                  <PixelIcon name={playingKey === `${def.id}:mod` ? 'pause' : 'play'} size={16} />
                  {gainDb} dB
                </ToolButton>
              </div>
            )}
          </div>
        );
      }
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75">
      <div className="w-[1060px] max-w-[96vw] h-[720px] max-h-[92vh] flex flex-col bg-[#18181b] border border-[#2e2e33] rounded-[2px] overflow-hidden">
        {/* Header */}
        <header className="h-10 px-4 shrink-0 flex items-center justify-between bg-[#121214] border-b border-[#2e2e33]">
          <div className="flex items-center gap-2.5">
            <h2 className="text-xs font-semibold text-[#f4f4f5]">Quick Tweaks</h2>
            <span className="font-mono-tech text-[10px] text-[#71717a]">
              1-click procedural generators on your loaded vanilla assets
            </span>
          </div>
          <ToolButton size="xs" variant="ghost" onClick={() => { stopAudio(); setActiveModal(null); }}>
            <PixelIcon name="close" size={16} />
          </ToolButton>
        </header>

        {/* Body */}
        <div className="flex-1 min-h-0 flex overflow-hidden">
          {/* Left Category Sidebar */}
          <aside className="w-[215px] shrink-0 bg-[#141417] border-r border-[#2e2e33] p-2.5 flex flex-col gap-2">
            <div className="flex items-center h-7 px-2 gap-1.5 bg-[#0e0e10] border border-[#2e2e33] rounded-[2px] focus-within:border-[#d99b38]">
              <PixelIcon name="search" size={16} className="text-[#71717a] scale-90" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Filter tweaks..."
                className="flex-1 min-w-0 bg-transparent text-[11px] text-[#f4f4f5] placeholder:text-[#52525b] outline-none"
              />
            </div>

            <div className="flex flex-col gap-0.5">
              <button
                type="button"
                onClick={() => setCategory('all')}
                className={`h-7 px-2.5 flex items-center justify-between text-[11px] rounded-[2px] cursor-pointer ${
                  category === 'all'
                    ? 'bg-[var(--accent-muted)] text-[#f4f4f5]'
                    : 'text-[#a1a1aa] hover:bg-[#1e1e22]'
                }`}
              >
                <span>All Tweaks</span>
                <span className="font-mono-tech text-[10px] text-[#71717a]">
                  {QUICK_TWEAKS_CATALOG.length}
                </span>
              </button>
              {QUICK_TWEAK_CATEGORIES.map((c) => {
                const count = QUICK_TWEAKS_CATALOG.filter((t) => t.category === c.id).length;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setCategory(c.id)}
                    className={`h-7 px-2.5 flex items-center justify-between text-[11px] rounded-[2px] cursor-pointer ${
                      category === c.id
                        ? 'bg-[var(--accent-muted)] text-[#f4f4f5]'
                        : 'text-[#a1a1aa] hover:bg-[#1e1e22]'
                    }`}
                  >
                    <span>{c.label}</span>
                    <span className="font-mono-tech text-[10px] text-[#71717a]">{count}</span>
                  </button>
                );
              })}
            </div>

            <div className="mt-auto pt-2 border-t border-[#2e2e33] flex flex-col gap-1.5">
              <span className="font-mono-tech text-[10px] text-[#a1a1aa]">
                {selectedIds.size} selected
              </span>
              <ToolButton
                size="xs"
                disabled={selectedIds.size === 0}
                onClick={() => setSelectedIds(new Set())}
                className="justify-center"
              >
                Clear Selection
              </ToolButton>
            </div>
          </aside>

          {/* Right Tweak Cards */}
          <div className="flex-1 min-w-0 p-3 overflow-auto flex flex-col gap-2.5 bg-[#0e0e10]">
            {filteredDefs.map((def) => {
              const targets = targetsById[def.id];
              const available = targets.length > 0;
              const checked = selectedIds.has(def.id);
              const editedTargets = targets.filter((p) => editsMap.has(p));
              const isExpanded = expandedId === def.id;
              const samplePath = targets[0] ?? null;

              return (
                <div
                  key={def.id}
                  className={`p-3 border rounded-[2px] bg-[#18181b] flex flex-col gap-2.5 ${
                    !available
                      ? 'border-[#222226] opacity-60'
                      : checked
                        ? 'border-[#d99b38]'
                        : 'border-[#2e2e33]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-2.5 min-w-0 flex-1">
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={!available}
                        onChange={() => toggleSelected(def.id)}
                        className="mt-0.5 accent-[var(--accent)] cursor-pointer disabled:cursor-not-allowed"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-semibold text-[#f4f4f5]">{def.title}</span>
                          <span className="px-1.5 py-px bg-[#121214] border border-[#2e2e33] font-mono-tech text-[9px] text-[#a1a1aa]">
                            {targets.length} file{targets.length === 1 ? '' : 's'}
                          </span>
                          {editedTargets.length > 0 && (
                            <span className="px-1.5 py-px bg-[#d99b38]/15 border border-[#d99b38]/60 font-mono-tech text-[9px] text-[#d99b38]">
                              Already Edited ({editedTargets.length})
                            </span>
                          )}
                          {!available && (
                            <span className="font-mono-tech text-[9px] text-[#71717a]">
                              {def.requiresLabel}
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-[#a1a1aa] mt-0.5 leading-snug">
                          {def.description}
                        </p>

                        <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                          {renderControls(def, samplePath)}
                          {available && (
                            <button
                              type="button"
                              onClick={() => setExpandedId(isExpanded ? null : def.id)}
                              className="font-mono-tech text-[9px] text-[#71717a] hover:text-[#f4f4f5] cursor-pointer"
                            >
                              {isExpanded ? 'Hide Files' : `Show Files (${targets.length})`}
                            </button>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Live Preview */}
                    {def.kind === 'texture' && (
                      <TexturePreviewPair tweakId={def.id} samplePath={samplePath} params={params} />
                    )}
                    {def.kind === 'model-json' && (
                      <div className="w-[144px] h-[68px] shrink-0 bg-[#0e0e10] border border-[#2e2e33] flex flex-col items-center justify-center p-1.5">
                        <div className="relative w-full h-10 bg-[#141417] border border-[#222226] overflow-hidden">
                          <div className="absolute right-3 top-1 w-6 h-8 border border-dashed border-[#52525b]" />
                          <div
                            className="absolute right-3 w-6 h-8 bg-[#d99b38]/25 border border-[#d99b38]"
                            style={{
                              top: `${Math.min(24, Math.max(4, 4 + Math.abs(params['lower-shield'].yOffset) * 2.5))}px`,
                            }}
                          />
                        </div>
                        <span className="font-mono-tech text-[8px] text-[#d99b38] mt-1">
                          Y: 0 → {params['lower-shield'].yOffset}
                        </span>
                      </div>
                    )}
                  </div>

                  {isExpanded && available && (
                    <div className="pt-2 border-t border-[#222226] max-h-[120px] overflow-auto flex flex-col gap-0.5">
                      {targets.map((p) => {
                        const isEd = editsMap.has(p);
                        return (
                          <div
                            key={p}
                            className={`font-mono-tech text-[10px] truncate ${
                              isEd ? 'text-[#d99b38]' : 'text-[#71717a]'
                            }`}
                          >
                            {p}
                            {isEd ? ' [edited]' : ''}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Footer */}
        <footer className="px-4 py-2.5 shrink-0 flex flex-wrap items-center justify-between gap-3 bg-[#121214] border-t border-[#2e2e33]">
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-2 text-[11px] text-[#f4f4f5] cursor-pointer">
              <input
                type="checkbox"
                checked={overwriteExisting}
                onChange={(e) => setOverwriteExisting(e.target.checked)}
                className="accent-[var(--accent)]"
              />
              Overwrite My Existing Edits
            </label>
            <span className="font-mono-tech text-[10px] text-[#a1a1aa]">
              {planSummary.toWrite} to write
              {planSummary.skipped > 0 ? ` · ${planSummary.skipped} skipped` : ''}
            </span>
          </div>

          <div className="flex items-center gap-2">
            {progress && (
              <div className="flex items-center gap-2">
                <div className="w-32 h-2 bg-[#0e0e10] border border-[#2e2e33] overflow-hidden">
                  <div
                    className="h-full bg-[#d99b38]"
                    style={{
                      width: `${progress.total > 0 ? Math.round((progress.done / progress.total) * 100) : 0}%`,
                    }}
                  />
                </div>
                <span className="font-mono-tech text-[10px] text-[#a1a1aa] max-w-[140px] truncate">
                  {progress.done}/{progress.total} {progress.label}
                </span>
              </div>
            )}
            <ToolButton size="xs" variant="ghost" onClick={() => { stopAudio(); setActiveModal(null); }}>
              Cancel
            </ToolButton>
            <ToolButton
              size="xs"
              variant="primary"
              disabled={applying || selectedIds.size === 0 || planSummary.toWrite === 0}
              onClick={() => void handleApplySelected()}
            >
              <PixelIcon name="sparkles" size={16} />
              {applying ? 'Applying...' : `Apply Selected Tweaks (${planSummary.toWrite})`}
            </ToolButton>
          </div>
        </footer>
      </div>
    </div>
  );
};
