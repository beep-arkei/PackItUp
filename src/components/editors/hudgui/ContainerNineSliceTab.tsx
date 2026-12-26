import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CONTAINER_SCREENS,
  NINE_SLICE_SPRITES,
  buildNineSliceMcmeta,
  parseNineSliceMcmeta,
  type NineSliceConfig,
} from '../../../core/hudGui';
import { decodePngRgba } from '../../../core/pngCodec';
import { useProject } from '../../../state/ProjectContext';
import { ToolButton } from '../../ui/ToolButton';
import { PixelIcon } from '../../ui/PixelIcon';
import { PrecisionSlider } from '../../ui/PrecisionSlider';
import { ToggleSwitch } from '../../ui/ToggleSwitch';
import { ContextMenu, type ContextMenuItem } from '../../ui/ContextMenu';

interface ContainerNineSliceTabProps {
  reloadTick: number;
  onOpenSpriteInEditor: (path: string) => void;
  onRequestClone: (path: string) => void;
  onRequestPixelize: (path: string) => void;
  onResetSprite: (path: string) => Promise<void>;
}

type BorderSide = 'left' | 'top' | 'right' | 'bottom';

export const ContainerNineSliceTab: React.FC<ContainerNineSliceTabProps> = ({
  reloadTick,
  onOpenSpriteInEditor,
  onRequestClone,
  onRequestPixelize,
  onResetSprite,
}) => {
  const { readAssetData, saveAssetEdit, assets, pushToast } = useProject();

  const [mode, setMode] = useState<'containers' | 'nine-slice'>('containers');
  const [selectedContainerId, setSelectedContainerId] = useState(CONTAINER_SCREENS[0].id);
  const [showSafeZones, setShowSafeZones] = useState(true);
  const [containerZoom, setContainerZoom] = useState(2);
  const [containerUrl, setContainerUrl] = useState<string | null>(null);
  const [containerDims, setContainerDims] = useState<{ width: number; height: number } | null>(null);

  // 9-Slice state
  const [selectedSpritePath, setSelectedSpritePath] = useState(NINE_SLICE_SPRITES[0].path);
  const [spriteUrl, setSpriteUrl] = useState<string | null>(null);
  const [spriteDims, setSpriteDims] = useState<{ width: number; height: number }>({ width: 200, height: 20 });
  const [rawMcmeta, setRawMcmeta] = useState<string | null>(null);
  const [nineSlice, setNineSlice] = useState<NineSliceConfig>({
    width: 200,
    height: 20,
    border: { left: 4, top: 4, right: 4, bottom: 4 },
    stretchInner: false,
  });
  const [mcmetaDirty, setMcmetaDirty] = useState(false);
  const [previewW, setPreviewW] = useState(260);
  const [previewH, setPreviewH] = useState(44);
  const [dragSide, setDragSide] = useState<BorderSide | null>(null);
  const sliceStageRef = useRef<HTMLDivElement>(null);

  const [ctxMenu, setCtxMenu] = useState<{ x: number; y: number; path: string } | null>(null);

  const editedSet = useMemo(() => {
    const s = new Set<string>();
    for (const a of assets) if (a.edited) s.add(a.path);
    return s;
  }, [assets]);

  const activeContainer =
    CONTAINER_SCREENS.find((c) => c.id === selectedContainerId) ?? CONTAINER_SCREENS[0];

  // Load container image
  useEffect(() => {
    let cancelled = false;
    let objUrl: string | null = null;
    void (async () => {
      const bin = await readAssetData(activeContainer.path);
      if (cancelled) return;
      if (!bin) {
        setContainerUrl(null);
        setContainerDims(null);
        return;
      }
      objUrl = URL.createObjectURL(new Blob([bin.data], { type: 'image/png' }));
      const dec = await decodePngRgba(bin.data);
      if (cancelled) {
        URL.revokeObjectURL(objUrl);
        return;
      }
      setContainerUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return objUrl;
      });
      setContainerDims(
        dec
          ? { width: dec.width, height: dec.height }
          : { width: bin.width ?? 256, height: bin.height ?? 256 }
      );
    })();
    return () => {
      cancelled = true;
      if (objUrl) URL.revokeObjectURL(objUrl);
    };
  }, [activeContainer.path, reloadTick, readAssetData]);

  // Load 9-slice sprite & .png.mcmeta
  useEffect(() => {
    let cancelled = false;
    let objUrl: string | null = null;
    void (async () => {
      const [imgBin, metaBin] = await Promise.all([
        readAssetData(selectedSpritePath),
        readAssetData(`${selectedSpritePath}.mcmeta`),
      ]);
      if (cancelled) return;
      const metaText = metaBin ? new TextDecoder().decode(metaBin.data) : null;
      setRawMcmeta(metaText);

      if (!imgBin) {
        setSpriteUrl(null);
        setNineSlice(parseNineSliceMcmeta(metaText, 200, 20));
        setMcmetaDirty(false);
        return;
      }

      objUrl = URL.createObjectURL(new Blob([imgBin.data], { type: 'image/png' }));
      const dec = await decodePngRgba(imgBin.data);
      const w = dec?.width ?? imgBin.width ?? 200;
      const h = dec?.height ?? imgBin.height ?? 20;
      if (cancelled) {
        URL.revokeObjectURL(objUrl);
        return;
      }
      setSpriteUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return objUrl;
      });
      setSpriteDims({ width: w, height: h });
      const parsed = parseNineSliceMcmeta(metaText, w, h);
      setNineSlice(parsed);
      setPreviewW(Math.min(420, Math.max(80, Math.round(parsed.width * 1.4))));
      setPreviewH(Math.min(180, Math.max(28, Math.round(parsed.height * 2))));
      setMcmetaDirty(false);
    })();
    return () => {
      cancelled = true;
      if (objUrl) URL.revokeObjectURL(objUrl);
    };
  }, [selectedSpritePath, reloadTick, readAssetData]);

  // Pointer drag for 9-slice borders
  useEffect(() => {
    if (!dragSide) return;
    const onMove = (ev: PointerEvent) => {
      const el = sliceStageRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const nx = Math.max(0, Math.min(1, (ev.clientX - rect.left) / rect.width));
      const ny = Math.max(0, Math.min(1, (ev.clientY - rect.top) / rect.height));
      setNineSlice((prev) => {
        const b = { ...prev.border };
        if (dragSide === 'left') b.left = Math.max(0, Math.min(prev.width - b.right - 1, Math.round(nx * prev.width)));
        if (dragSide === 'right') b.right = Math.max(0, Math.min(prev.width - b.left - 1, Math.round((1 - nx) * prev.width)));
        if (dragSide === 'top') b.top = Math.max(0, Math.min(prev.height - b.bottom - 1, Math.round(ny * prev.height)));
        if (dragSide === 'bottom') b.bottom = Math.max(0, Math.min(prev.height - b.top - 1, Math.round((1 - ny) * prev.height)));
        return { ...prev, border: b };
      });
      setMcmetaDirty(true);
    };
    const onUp = () => setDragSide(null);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, [dragSide]);

  const handleSaveMcmeta = async () => {
    const mcmetaPath = `${selectedSpritePath}.mcmeta`;
    const json = buildNineSliceMcmeta(rawMcmeta, nineSlice);
    const bytes = new TextEncoder().encode(json);
    await saveAssetEdit(mcmetaPath, bytes.buffer, {
      markStatus: 'completed',
      mimeType: 'application/json',
    });
    setRawMcmeta(json);
    setMcmetaDirty(false);
    pushToast(`Saved 9-slice metadata for ${selectedSpritePath.split('/').pop()}.`, 'success');
  };

  const ctxItems: ContextMenuItem[] = ctxMenu
    ? [
        { label: 'Open in Pixel Studio', icon: 'pencil', action: () => onOpenSpriteInEditor(ctxMenu.path) },
        { label: 'Pixelize...', icon: 'pixelize', action: () => onRequestPixelize(ctxMenu.path) },
        { label: 'Clone From Another File...', icon: 'copy', action: () => onRequestClone(ctxMenu.path) },
        { divider: true },
        {
          label: 'Reset to Vanilla',
          icon: 'refresh',
          disabled: !editedSet.has(ctxMenu.path),
          disabledReason: 'Unedited',
          action: () => void onResetSprite(ctxMenu.path),
        },
      ]
    : [];

  // Crop scale for container sheet (vanilla containers are usually 256×256 sheet with active UI top-left)
  const sheetW = containerDims?.width ?? 256;
  const sheetH = containerDims?.height ?? 256;
  const unitScale = sheetW / 256;
  const cropDisplayW = activeContainer.width * containerZoom;
  const cropDisplayH = activeContainer.height * containerZoom;

  const setBorderVal = (side: BorderSide, val: number) => {
    setNineSlice((prev) => ({
      ...prev,
      border: { ...prev.border, [side]: Math.max(0, Math.round(val)) },
    }));
    setMcmetaDirty(true);
  };

  const sliceScale = Math.max(
    1,
    Math.min(
      spriteDims.width > 100 ? 3 : 8,
      Math.floor(420 / Math.max(1, spriteDims.width))
    )
  );
  const stageW = spriteDims.width * sliceScale;
  const stageH = spriteDims.height * sliceScale;
  const borderPctL = (nineSlice.border.left / Math.max(1, nineSlice.width)) * 100;
  const borderPctR = (nineSlice.border.right / Math.max(1, nineSlice.width)) * 100;
  const borderPctT = (nineSlice.border.top / Math.max(1, nineSlice.height)) * 100;
  const borderPctB = (nineSlice.border.bottom / Math.max(1, nineSlice.height)) * 100;

  return (
    <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
      {/* Sub-mode switcher */}
      <div className="h-9 px-3 shrink-0 flex items-center justify-between gap-3 bg-[#121214] border-b border-[#2e2e33]">
        <div className="flex items-center gap-1">
          <ToolButton size="xs" active={mode === 'containers'} onClick={() => setMode('containers')}>
            <PixelIcon name="grid" size={16} />
            Container Screens (11)
          </ToolButton>
          <ToolButton size="xs" active={mode === 'nine-slice'} onClick={() => setMode('nine-slice')}>
            <PixelIcon name="split" size={16} />
            9-Slice .mcmeta Editor
          </ToolButton>
        </div>

        {mode === 'containers' ? (
          <div className="flex items-center gap-3">
            <ToggleSwitch checked={showSafeZones} onChange={setShowSafeZones} label="Slot Safe Zones" />
            <div className="flex items-center gap-1">
              {[1, 2, 3].map((z) => (
                <ToolButton
                  key={z}
                  size="xs"
                  active={containerZoom === z}
                  onClick={() => setContainerZoom(z)}
                >
                  {z}×
                </ToolButton>
              ))}
            </div>
          </div>
        ) : (
          <div className="flex items-center gap-2">
            {mcmetaDirty && (
              <span className="font-mono-tech text-[10px] text-[#d99b38]">Unsaved</span>
            )}
            <ToolButton size="xs" variant="primary" onClick={() => void handleSaveMcmeta()}>
              <PixelIcon name="save" size={16} />
              Save .mcmeta
            </ToolButton>
          </div>
        )}
      </div>

      {mode === 'containers' ? (
        <div className="flex-1 min-h-0 flex overflow-hidden">
          {/* Left Container List */}
          <div className="w-52 shrink-0 border-r border-[#2e2e33] bg-[#18181b] overflow-auto">
            {CONTAINER_SCREENS.map((c) => {
              const active = c.id === activeContainer.id;
              const isEdited = editedSet.has(c.path);
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setSelectedContainerId(c.id)}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    setCtxMenu({ x: e.clientX, y: e.clientY, path: c.path });
                  }}
                  className={`w-full px-3 py-2 flex items-center justify-between gap-2 text-left text-[11px] border-b border-[#222226] cursor-pointer ${
                    active
                      ? 'bg-[var(--accent-muted)] text-[#f4f4f5]'
                      : 'text-[#a1a1aa] hover:bg-[#1e1e22] hover:text-[#f4f4f5]'
                  }`}
                >
                  <span className="truncate">{c.label}</span>
                  {isEdited && (
                    <span className="w-1.5 h-1.5 bg-[#d99b38] shrink-0" title="Edited" />
                  )}
                </button>
              );
            })}
          </div>

          {/* Center Container Viewport */}
          <div className="flex-1 min-w-0 flex flex-col bg-[#0e0e10] overflow-auto">
            <div className="px-3 py-2 border-b border-[#2e2e33] bg-[#141417] flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-xs font-semibold text-[#f4f4f5]">{activeContainer.label}</div>
                <div className="font-mono-tech text-[10px] text-[#71717a] truncate">
                  {activeContainer.path} · {activeContainer.width}×{activeContainer.height}px active area
                  {containerDims ? ` (sheet ${containerDims.width}×${containerDims.height})` : ''}
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <ToolButton size="xs" onClick={() => onOpenSpriteInEditor(activeContainer.path)}>
                  <PixelIcon name="pencil" size={16} />
                  Pixel Studio
                </ToolButton>
                <ToolButton size="xs" onClick={() => onRequestPixelize(activeContainer.path)}>
                  <PixelIcon name="pixelize" size={16} />
                  Pixelize
                </ToolButton>
                <ToolButton size="xs" onClick={() => onRequestClone(activeContainer.path)}>
                  <PixelIcon name="copy" size={16} />
                  Clone
                </ToolButton>
                <ToolButton
                  size="xs"
                  disabled={!editedSet.has(activeContainer.path)}
                  onClick={() => void onResetSprite(activeContainer.path)}
                  title="Reset to Vanilla"
                >
                  <PixelIcon name="refresh" size={16} />
                </ToolButton>
              </div>
            </div>

            <div className="flex-1 p-5 flex items-center justify-center overflow-auto">
              {!containerUrl ? (
                <div className="text-center px-6">
                  <p className="text-xs font-medium text-[#f4f4f5]">Container texture not loaded</p>
                  <p className="text-[11px] text-[#71717a] mt-1 font-mono-tech">{activeContainer.path}</p>
                </div>
              ) : (
                <div
                  onContextMenu={(e) => {
                    e.preventDefault();
                    setCtxMenu({ x: e.clientX, y: e.clientY, path: activeContainer.path });
                  }}
                  className="relative border border-[#2e2e33] overflow-hidden select-none"
                  style={{
                    width: cropDisplayW,
                    height: cropDisplayH,
                    backgroundColor: '#1a1a1d',
                    backgroundImage:
                      'linear-gradient(45deg, #222226 25%, transparent 25%), linear-gradient(-45deg, #222226 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #222226 75%), linear-gradient(-45deg, transparent 75%, #222226 75%)',
                    backgroundSize: '12px 12px',
                    backgroundPosition: '0 0, 0 6px, 6px -6px, -6px 0px',
                  }}
                >
                  <img
                    src={containerUrl}
                    alt={activeContainer.label}
                    style={{
                      width: (sheetW / unitScale) * containerZoom,
                      height: (sheetH / unitScale) * containerZoom,
                      maxWidth: 'none',
                      imageRendering: 'pixelated',
                    }}
                  />
                  {showSafeZones &&
                    activeContainer.zones.map((z, idx) => {
                      const strokeColor =
                        z.kind === 'slot'
                          ? 'rgba(217, 155, 56, 0.72)'
                          : z.kind === 'label'
                            ? 'rgba(83, 155, 245, 0.8)'
                            : 'rgba(62, 166, 107, 0.8)';
                      return (
                        <div
                          key={idx}
                          className="absolute pointer-events-none"
                          style={{
                            left: z.x * containerZoom,
                            top: z.y * containerZoom,
                            width: z.w * containerZoom,
                            height: z.h * containerZoom,
                            border: `1px dashed ${strokeColor}`,
                          }}
                        >
                          {z.label && containerZoom >= 2 && (
                            <span
                              className="absolute -top-3.5 left-0 px-0.5 text-[8px] font-mono-tech whitespace-nowrap bg-[#121214]/90"
                              style={{ color: strokeColor }}
                            >
                              {z.label}
                            </span>
                          )}
                        </div>
                      );
                    })}
                </div>
              )}
            </div>

            {showSafeZones && (
              <div className="px-3 py-1.5 border-t border-[#2e2e33] bg-[#141417] flex items-center gap-4 text-[10px] font-mono-tech text-[#a1a1aa]">
                <span className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 border border-dashed border-[#d99b38]" />
                  18×18px Item Slot
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 border border-dashed border-[#539bf5]" />
                  Text Label Zone
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 border border-dashed border-[#3ea66b]" />
                  Progress / Arrow / Control
                </span>
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="flex-1 min-h-0 flex overflow-hidden">
          {/* Left 9-Slice Sprite Picker */}
          <div className="w-56 shrink-0 border-r border-[#2e2e33] bg-[#18181b] overflow-auto">
            {NINE_SLICE_SPRITES.map((s) => {
              const active = s.path === selectedSpritePath;
              const isEdited = editedSet.has(`${s.path}.mcmeta`);
              return (
                <button
                  key={s.path}
                  type="button"
                  onClick={() => setSelectedSpritePath(s.path)}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    setCtxMenu({ x: e.clientX, y: e.clientY, path: s.path });
                  }}
                  className={`w-full px-3 py-2 flex items-center justify-between gap-2 text-left text-[11px] border-b border-[#222226] cursor-pointer ${
                    active
                      ? 'bg-[var(--accent-muted)] text-[#f4f4f5]'
                      : 'text-[#a1a1aa] hover:bg-[#1e1e22] hover:text-[#f4f4f5]'
                  }`}
                >
                  <span className="truncate">{s.label}</span>
                  {isEdited && <span className="w-1.5 h-1.5 bg-[#d99b38] shrink-0" />}
                </button>
              );
            })}
          </div>

          {/* Center 9-Slice Editor */}
          <div className="flex-1 min-w-0 p-4 flex flex-col gap-4 overflow-auto bg-[#0e0e10]">
            {!spriteUrl ? (
              <div className="flex-1 flex flex-col items-center justify-center text-center px-6">
                <p className="text-xs font-medium text-[#f4f4f5]">9-Slice sprite not found</p>
                <p className="text-[11px] text-[#71717a] mt-1 font-mono-tech">
                  {selectedSpritePath} (requires Minecraft 1.20.2+ / pack_format &ge; 18)
                </p>
              </div>
            ) : (
              <>
                <div className="p-3 bg-[#18181b] border border-[#2e2e33] rounded-[2px] flex flex-col gap-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono-tech text-[10px] uppercase text-[#a1a1aa]">
                      Drag guide lines to adjust borders ({selectedSpritePath.split('/').pop()})
                    </span>
                    <div className="flex items-center gap-1.5">
                      <ToolButton size="xs" onClick={() => onOpenSpriteInEditor(selectedSpritePath)}>
                        <PixelIcon name="pencil" size={16} />
                        Pixel Studio
                      </ToolButton>
                      <ToolButton size="xs" onClick={() => onRequestClone(selectedSpritePath)}>
                        <PixelIcon name="copy" size={16} />
                        Clone
                      </ToolButton>
                    </div>
                  </div>

                  <div className="flex items-center justify-center p-4 bg-[#0e0e10] border border-[#2e2e33] overflow-auto">
                    <div
                      ref={sliceStageRef}
                      className="relative select-none"
                      style={{ width: stageW, height: stageH }}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        setCtxMenu({ x: e.clientX, y: e.clientY, path: selectedSpritePath });
                      }}
                    >
                      <img
                        src={spriteUrl}
                        alt="9-slice source"
                        className="w-full h-full pointer-events-none"
                        style={{ imageRendering: 'pixelated' }}
                      />
                      {/* Left guide */}
                      <div
                        onPointerDown={() => setDragSide('left')}
                        className="absolute inset-y-0 w-1.5 -ml-[3px] cursor-ew-resize group flex justify-center"
                        style={{ left: `${borderPctL}%` }}
                        title={`Left border: ${nineSlice.border.left}px`}
                      >
                        <div className="w-px h-full bg-[#d99b38]" />
                      </div>
                      {/* Right guide */}
                      <div
                        onPointerDown={() => setDragSide('right')}
                        className="absolute inset-y-0 w-1.5 -mr-[3px] cursor-ew-resize flex justify-center"
                        style={{ right: `${borderPctR}%` }}
                        title={`Right border: ${nineSlice.border.right}px`}
                      >
                        <div className="w-px h-full bg-[#d99b38]" />
                      </div>
                      {/* Top guide */}
                      <div
                        onPointerDown={() => setDragSide('top')}
                        className="absolute inset-x-0 h-1.5 -mt-[3px] cursor-ns-resize flex items-center"
                        style={{ top: `${borderPctT}%` }}
                        title={`Top border: ${nineSlice.border.top}px`}
                      >
                        <div className="h-px w-full bg-[#539bf5]" />
                      </div>
                      {/* Bottom guide */}
                      <div
                        onPointerDown={() => setDragSide('bottom')}
                        className="absolute inset-x-0 h-1.5 -mb-[3px] cursor-ns-resize flex items-center"
                        style={{ bottom: `${borderPctB}%` }}
                        title={`Bottom border: ${nineSlice.border.bottom}px`}
                      >
                        <div className="h-px w-full bg-[#539bf5]" />
                      </div>
                    </div>
                  </div>

                  {/* Numeric Border Controls */}
                  <div className="grid grid-cols-2 sm:grid-cols-6 gap-2 items-center">
                    <label className="flex flex-col gap-0.5 text-[10px] font-mono-tech text-[#71717a]">
                      Width
                      <input
                        type="number"
                        min={1}
                        value={nineSlice.width}
                        onChange={(e) => {
                          setNineSlice((p) => ({ ...p, width: Math.max(1, Number(e.target.value) || 1) }));
                          setMcmetaDirty(true);
                        }}
                        className="h-6 px-1.5 bg-[#0e0e10] border border-[#2e2e33] text-[#f4f4f5] text-[11px]"
                      />
                    </label>
                    <label className="flex flex-col gap-0.5 text-[10px] font-mono-tech text-[#71717a]">
                      Height
                      <input
                        type="number"
                        min={1}
                        value={nineSlice.height}
                        onChange={(e) => {
                          setNineSlice((p) => ({ ...p, height: Math.max(1, Number(e.target.value) || 1) }));
                          setMcmetaDirty(true);
                        }}
                        className="h-6 px-1.5 bg-[#0e0e10] border border-[#2e2e33] text-[#f4f4f5] text-[11px]"
                      />
                    </label>
                    {(['left', 'right', 'top', 'bottom'] as BorderSide[]).map((side) => (
                      <label key={side} className="flex flex-col gap-0.5 text-[10px] font-mono-tech text-[#71717a] capitalize">
                        {side}
                        <input
                          type="number"
                          min={0}
                          value={nineSlice.border[side]}
                          onChange={(e) => setBorderVal(side, Number(e.target.value) || 0)}
                          className="h-6 px-1.5 bg-[#0e0e10] border border-[#2e2e33] text-[#f4f4f5] text-[11px]"
                        />
                      </label>
                    ))}
                  </div>
                  <div className="flex items-center justify-between pt-1">
                    <ToggleSwitch
                      checked={Boolean(nineSlice.stretchInner)}
                      onChange={(v) => {
                        setNineSlice((p) => ({ ...p, stretchInner: v }));
                        setMcmetaDirty(true);
                      }}
                      label="stretch_inner"
                    />
                    <span className="font-mono-tech text-[10px] text-[#71717a]">
                      Writes {selectedSpritePath.split('/').pop()}.mcmeta
                    </span>
                  </div>
                </div>

                {/* Live Stretched Preview */}
                <div className="p-3 bg-[#18181b] border border-[#2e2e33] rounded-[2px] flex flex-col gap-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <span className="font-mono-tech text-[10px] uppercase text-[#a1a1aa]">
                      Live Stretched 9-Slice Preview
                    </span>
                    <div className="flex items-center gap-3">
                      <div className="w-40">
                        <PrecisionSlider label="Width" value={previewW} min={32} max={460} unit="px" onChange={setPreviewW} labelWidth="w-11" />
                      </div>
                      <div className="w-40">
                        <PrecisionSlider label="Height" value={previewH} min={16} max={180} unit="px" onChange={setPreviewH} labelWidth="w-11" />
                      </div>
                    </div>
                  </div>
                  <div className="min-h-[120px] flex items-center justify-center bg-[#0e0e10] border border-[#2e2e33] p-4">
                    <div
                      style={{
                        width: previewW,
                        height: previewH,
                        boxSizing: 'border-box',
                        borderStyle: 'solid',
                        borderTopWidth: Math.max(1, nineSlice.border.top * 2),
                        borderRightWidth: Math.max(1, nineSlice.border.right * 2),
                        borderBottomWidth: Math.max(1, nineSlice.border.bottom * 2),
                        borderLeftWidth: Math.max(1, nineSlice.border.left * 2),
                        borderImageSource: `url(${spriteUrl})`,
                        borderImageSlice: `${nineSlice.border.top} ${nineSlice.border.right} ${nineSlice.border.bottom} ${nineSlice.border.left} fill`,
                        borderImageRepeat: nineSlice.stretchInner ? 'stretch' : 'repeat',
                        imageRendering: 'pixelated',
                      }}
                    />
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {ctxMenu && (
        <ContextMenu
          x={ctxMenu.x}
          y={ctxMenu.y}
          items={ctxItems}
          onClose={() => setCtxMenu(null)}
        />
      )}
    </div>
  );
};
