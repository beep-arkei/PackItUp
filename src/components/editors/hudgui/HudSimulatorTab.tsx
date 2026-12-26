import React, { useEffect, useMemo, useState } from 'react';
import { useResizableSplit } from '../../../core/useResizableSplit';
import {
  BOSS_BAR_COLORS,
  BOSS_BAR_NOTCHES,
  HEART_VARIANTS,
  LEGACY_ATLAS_PATHS,
  LEGACY_ATLAS_SLICES,
  MODERN_HUD_SPRITES,
  getBossBarPaths,
  getHeartPaths,
  getLegacyBossBarSlice,
  scaleAtlasRect,
  sliceRgbaRegion,
  type BossBarColor,
  type BossBarNotch,
  type HeartVariant,
  type HudElementGroup,
} from '../../../core/hudGui';
import type { RgbaImage } from '../../../core/panoramaSlicer';
import { decodePngRgba } from '../../../core/pngCodec';
import { useProject } from '../../../state/ProjectContext';
import { ToolButton } from '../../ui/ToolButton';
import { PixelIcon } from '../../ui/PixelIcon';
import { PrecisionSlider } from '../../ui/PrecisionSlider';
import { ToggleSwitch } from '../../ui/ToggleSwitch';
import { ContextMenu, type ContextMenuItem } from '../../ui/ContextMenu';

interface SpriteEntry {
  url: string;
  editPath: string;
  width: number;
  height: number;
  isLegacySlice: boolean;
}

interface HudSimulatorTabProps {
  isLegacy: boolean;
  reloadTick: number;
  onOpenSpriteInEditor: (path: string) => void;
  onRequestClone: (path: string) => void;
  onRequestPixelize: (path: string) => void;
  onResetSprite: (path: string) => Promise<void>;
}

const GROUP_LABELS: Record<HudElementGroup, string> = {
  hotbar: 'Hotbar & Slots',
  hearts: 'Health Hearts',
  armor: 'Armor Bar',
  hunger: 'Hunger Bar',
  air: 'Air Bubbles',
  xp: 'Experience Bar',
  crosshair: 'Crosshair',
  bossbar: 'Boss Bar',
};

async function rgbaToObjectUrl(img: RgbaImage): Promise<string> {
  const c = document.createElement('canvas');
  c.width = img.width;
  c.height = img.height;
  const ctx = c.getContext('2d')!;
  const id = new ImageData(new Uint8ClampedArray(img.data), img.width, img.height);
  ctx.putImageData(id, 0, 0);
  const blob = await new Promise<Blob | null>((res) => c.toBlob(res, 'image/png'));
  if (!blob) throw new Error('Failed to encode preview slice');
  return URL.createObjectURL(blob);
}

export const HudSimulatorTab: React.FC<HudSimulatorTabProps> = ({
  isLegacy,
  reloadTick,
  onOpenSpriteInEditor,
  onRequestClone,
  onRequestPixelize,
  onResetSprite,
}) => {
  const { readAssetData, assets } = useProject();

  const [selectedGroup, setSelectedGroup] = useState<HudElementGroup>('hotbar');
  const sideSplit = useResizableSplit({
    initial: 300,
    min: 220,
    max: 520,
    axis: 'x',
    invert: true,
    storageKey: 'packitup:split:hud-inspector',
  });
  const [darkBackdrop, setDarkBackdrop] = useState(true);
  const [activeSlot, setActiveSlot] = useState(0);
  const [showOffhand, setShowOffhand] = useState(true);
  const [hp, setHp] = useState(17);
  const [heartVariant, setHeartVariant] = useState<HeartVariant>('normal');
  const [armor, setArmor] = useState(15);
  const [hunger, setHunger] = useState(18);
  const [hungerEffect, setHungerEffect] = useState(false);
  const [air, setAir] = useState(8);
  const [xpLevel, setXpLevel] = useState(30);
  const [xpProgress, setXpProgress] = useState(64);
  const [bossColor, setBossColor] = useState<BossBarColor>('purple');
  const [bossNotch, setBossNotch] = useState<BossBarNotch>('notched_10');
  const [bossFill, setBossFill] = useState(72);
  const [showBossBar, setShowBossBar] = useState(true);

  const [sprites, setSprites] = useState<Record<string, SpriteEntry>>({});
  const [loading, setLoading] = useState(true);
  const [ctxMenu, setCtxMenu] = useState<{ x: number; y: number; path: string } | null>(null);

  const editedSet = useMemo(() => {
    const s = new Set<string>();
    for (const a of assets) if (a.edited) s.add(a.path);
    return s;
  }, [assets]);

  useEffect(() => {
    let cancelled = false;
    const createdUrls: string[] = [];

    const load = async () => {
      setLoading(true);
      const next: Record<string, SpriteEntry> = {};

      const heartPaths = getHeartPaths(heartVariant);
      const bossPaths = getBossBarPaths(bossColor, bossNotch);
      const requiredKeys = [
        MODERN_HUD_SPRITES.hotbar,
        MODERN_HUD_SPRITES.hotbarSelection,
        MODERN_HUD_SPRITES.hotbarOffhandLeft,
        MODERN_HUD_SPRITES.crosshair,
        MODERN_HUD_SPRITES.armorEmpty,
        MODERN_HUD_SPRITES.armorHalf,
        MODERN_HUD_SPRITES.armorFull,
        heartPaths.container,
        heartPaths.full,
        heartPaths.half,
        hungerEffect ? MODERN_HUD_SPRITES.foodEmptyHunger : MODERN_HUD_SPRITES.foodEmpty,
        hungerEffect ? MODERN_HUD_SPRITES.foodHalfHunger : MODERN_HUD_SPRITES.foodHalf,
        hungerEffect ? MODERN_HUD_SPRITES.foodFullHunger : MODERN_HUD_SPRITES.foodFull,
        MODERN_HUD_SPRITES.air,
        MODERN_HUD_SPRITES.airBursting,
        MODERN_HUD_SPRITES.xpBackground,
        MODERN_HUD_SPRITES.xpProgress,
      ];

      if (!isLegacy) {
        const allPaths = [
          ...requiredKeys,
          bossPaths.bg,
          bossPaths.progress,
          ...(bossPaths.notchBg ? [bossPaths.notchBg] : []),
          ...(bossPaths.notchProgress ? [bossPaths.notchProgress] : []),
        ];
        await Promise.all(
          Array.from(new Set(allPaths)).map(async (p) => {
            const bin = await readAssetData(p);
            if (!bin) return;
            const url = URL.createObjectURL(new Blob([bin.data], { type: 'image/png' }));
            createdUrls.push(url);
            let w = bin.width ?? 16;
            let h = bin.height ?? 16;
            if (!bin.width || !bin.height) {
              const dec = await decodePngRgba(bin.data);
              if (dec) {
                w = dec.width;
                h = dec.height;
              }
            }
            next[p] = { url, editPath: p, width: w, height: h, isLegacySlice: false };
          })
        );
      } else {
        const [iconsBin, widgetsBin, barsBin] = await Promise.all([
          readAssetData(LEGACY_ATLAS_PATHS.icons),
          readAssetData(LEGACY_ATLAS_PATHS.widgets),
          readAssetData(LEGACY_ATLAS_PATHS.bars),
        ]);
        const atlases: Record<'icons' | 'widgets' | 'bars', RgbaImage | null> = {
          icons: iconsBin ? await decodePngRgba(iconsBin.data) : null,
          widgets: widgetsBin ? await decodePngRgba(widgetsBin.data) : null,
          bars: barsBin ? await decodePngRgba(barsBin.data) : null,
        };

        for (const p of requiredKeys) {
          const slice = LEGACY_ATLAS_SLICES[p];
          if (!slice) continue;
          const atlas = atlases[slice.atlas];
          if (!atlas) continue;
          const scaled = scaleAtlasRect(slice, atlas.width);
          const sub = sliceRgbaRegion(atlas, scaled.x, scaled.y, scaled.w, scaled.h);
          const url = await rgbaToObjectUrl(sub);
          createdUrls.push(url);
          next[p] = {
            url,
            editPath: LEGACY_ATLAS_PATHS[slice.atlas],
            width: sub.width,
            height: sub.height,
            isLegacySlice: true,
          };
        }

        if (atlases.bars) {
          const bSlices = getLegacyBossBarSlice(bossColor, bossNotch);
          const pairs: [string, typeof bSlices.bg][] = [
            [bossPaths.bg, bSlices.bg],
            [bossPaths.progress, bSlices.progress],
          ];
          if (bossPaths.notchBg && bSlices.notchBg) pairs.push([bossPaths.notchBg, bSlices.notchBg]);
          if (bossPaths.notchProgress && bSlices.notchProgress) {
            pairs.push([bossPaths.notchProgress, bSlices.notchProgress]);
          }
          for (const [key, rect] of pairs) {
            const scaled = scaleAtlasRect(rect, atlases.bars.width);
            const sub = sliceRgbaRegion(atlases.bars, scaled.x, scaled.y, scaled.w, scaled.h);
            const url = await rgbaToObjectUrl(sub);
            createdUrls.push(url);
            next[key] = {
              url,
              editPath: LEGACY_ATLAS_PATHS.bars,
              width: sub.width,
              height: sub.height,
              isLegacySlice: true,
            };
          }
        }
      }

      if (cancelled) {
        createdUrls.forEach((u) => URL.revokeObjectURL(u));
        return;
      }
      setSprites((prev) => {
        Object.values(prev).forEach((s) => URL.revokeObjectURL(s.url));
        return next;
      });
      setLoading(false);
    };

    void load();
    return () => {
      cancelled = true;
      createdUrls.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [isLegacy, reloadTick, heartVariant, hungerEffect, bossColor, bossNotch, readAssetData]);

  const activeSpritePaths = useMemo(() => {
    const h = getHeartPaths(heartVariant);
    const b = getBossBarPaths(bossColor, bossNotch);
    switch (selectedGroup) {
      case 'hotbar':
        return [
          MODERN_HUD_SPRITES.hotbar,
          MODERN_HUD_SPRITES.hotbarSelection,
          MODERN_HUD_SPRITES.hotbarOffhandLeft,
        ];
      case 'hearts':
        return [h.container, h.full, h.half];
      case 'armor':
        return [MODERN_HUD_SPRITES.armorEmpty, MODERN_HUD_SPRITES.armorHalf, MODERN_HUD_SPRITES.armorFull];
      case 'hunger':
        return hungerEffect
          ? [MODERN_HUD_SPRITES.foodEmptyHunger, MODERN_HUD_SPRITES.foodHalfHunger, MODERN_HUD_SPRITES.foodFullHunger]
          : [MODERN_HUD_SPRITES.foodEmpty, MODERN_HUD_SPRITES.foodHalf, MODERN_HUD_SPRITES.foodFull];
      case 'air':
        return [MODERN_HUD_SPRITES.air, MODERN_HUD_SPRITES.airBursting];
      case 'xp':
        return [MODERN_HUD_SPRITES.xpBackground, MODERN_HUD_SPRITES.xpProgress];
      case 'crosshair':
        return [MODERN_HUD_SPRITES.crosshair];
      case 'bossbar':
        return [
          b.bg,
          b.progress,
          ...(b.notchBg ? [b.notchBg] : []),
          ...(b.notchProgress ? [b.notchProgress] : []),
        ];
    }
  }, [selectedGroup, heartVariant, hungerEffect, bossColor, bossNotch]);

  const openSpriteCtx = (e: React.MouseEvent, pathKey: string) => {
    e.preventDefault();
    e.stopPropagation();
    const editPath = sprites[pathKey]?.editPath ?? pathKey;
    setCtxMenu({ x: e.clientX, y: e.clientY, path: editPath });
  };

  const heartPaths = getHeartPaths(heartVariant);
  const bossPaths = getBossBarPaths(bossColor, bossNotch);
  const foodEmptyPath = hungerEffect ? MODERN_HUD_SPRITES.foodEmptyHunger : MODERN_HUD_SPRITES.foodEmpty;
  const foodHalfPath = hungerEffect ? MODERN_HUD_SPRITES.foodHalfHunger : MODERN_HUD_SPRITES.foodHalf;
  const foodFullPath = hungerEffect ? MODERN_HUD_SPRITES.foodFullHunger : MODERN_HUD_SPRITES.foodFull;

  const hasAnySprite = Object.keys(sprites).length > 0;
  const SCALE = 2;

  const ringClass = (g: HudElementGroup) =>
    selectedGroup === g
      ? 'ring-1 ring-[#d99b38] ring-offset-1 ring-offset-transparent'
      : 'hover:ring-1 hover:ring-[#52525b]';

  const ctxItems: ContextMenuItem[] = ctxMenu
    ? [
        {
          label: 'Open in Pixel Studio',
          icon: 'pencil',
          action: () => onOpenSpriteInEditor(ctxMenu.path),
        },
        {
          label: 'Pixelize...',
          icon: 'pixelize',
          action: () => onRequestPixelize(ctxMenu.path),
        },
        {
          label: 'Clone From Another File...',
          icon: 'copy',
          action: () => onRequestClone(ctxMenu.path),
        },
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

  return (
    <div className="flex-1 min-h-0 flex overflow-hidden">
      {/* Left 16:9 Live HUD Viewport */}
      <div className="flex-1 min-w-0 flex flex-col p-3 gap-2.5 overflow-auto bg-[#0e0e10]">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="font-mono-tech text-[10px] uppercase text-[#a1a1aa]">
              Live HUD Preview (16:9)
            </span>
            <span className="font-mono-tech text-[10px] text-[#71717a]">
              Click any element to inspect
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <ToolButton
              size="xs"
              active={darkBackdrop}
              onClick={() => setDarkBackdrop(true)}
            >
              Dark Backdrop
            </ToolButton>
            <ToolButton
              size="xs"
              active={!darkBackdrop}
              onClick={() => setDarkBackdrop(false)}
            >
              Light Backdrop
            </ToolButton>
          </div>
        </div>

        <div
          className={`relative w-full aspect-video max-h-[520px] border border-[#2e2e33] rounded-[2px] overflow-hidden select-none flex items-center justify-center ${
            darkBackdrop ? 'bg-[#141418]' : 'bg-[#d4d8dc]'
          }`}
          style={{
            backgroundImage: darkBackdrop
              ? 'radial-gradient(rgba(255,255,255,0.045) 1px, transparent 1px)'
              : 'radial-gradient(rgba(0,0,0,0.08) 1px, transparent 1px)',
            backgroundSize: '16px 16px',
          }}
        >
          {loading ? (
            <span className="font-mono-tech text-xs text-[#71717a]">Loading HUD sprites...</span>
          ) : !hasAnySprite ? (
            <div className="text-center px-6">
              <p className="text-xs font-medium text-[#f4f4f5]">No HUD sprites loaded</p>
              <p className="text-[11px] text-[#71717a] mt-1">
                Load a Minecraft client .jar in Project Settings to preview real HUD textures.
              </p>
            </div>
          ) : (
            <>
              {/* Boss Bar (Top Center) */}
              {showBossBar && sprites[bossPaths.bg] && (
                <div
                  onClick={() => setSelectedGroup('bossbar')}
                  onContextMenu={(e) => openSpriteCtx(e, bossPaths.bg)}
                  className={`absolute top-5 left-1/2 -translate-x-1/2 flex flex-col items-center gap-1 cursor-pointer p-0.5 rounded-[2px] ${ringClass('bossbar')}`}
                  title="Boss Bar (click to inspect, right-click for actions)"
                >
                  <span
                    className={`font-mono-tech text-[11px] font-semibold tracking-wide ${
                      darkBackdrop ? 'text-[#f4f4f5]' : 'text-[#18181b]'
                    }`}
                    style={{ textShadow: darkBackdrop ? '1px 1px 0 #000' : '1px 1px 0 rgba(255,255,255,0.6)' }}
                  >
                    Boss Bar Preview
                  </span>
                  <div className="relative" style={{ width: 182 * SCALE, height: 5 * SCALE }}>
                    <img
                      src={sprites[bossPaths.bg].url}
                      alt="Boss bar bg"
                      className="absolute inset-0 w-full h-full"
                      style={{ imageRendering: 'pixelated' }}
                    />
                    {bossPaths.notchBg && sprites[bossPaths.notchBg] && (
                      <img
                        src={sprites[bossPaths.notchBg].url}
                        alt="Boss bar notch bg"
                        className="absolute inset-0 w-full h-full"
                        style={{ imageRendering: 'pixelated' }}
                      />
                    )}
                    {sprites[bossPaths.progress] && (
                      <div
                        className="absolute inset-y-0 left-0 overflow-hidden"
                        style={{ width: `${bossFill}%` }}
                      >
                        <img
                          src={sprites[bossPaths.progress].url}
                          alt="Boss bar fill"
                          style={{ width: 182 * SCALE, height: 5 * SCALE, maxWidth: 'none', imageRendering: 'pixelated' }}
                        />
                        {bossPaths.notchProgress && sprites[bossPaths.notchProgress] && (
                          <img
                            src={sprites[bossPaths.notchProgress].url}
                            alt="Boss bar notch fill"
                            className="absolute inset-0"
                            style={{ width: 182 * SCALE, height: 5 * SCALE, maxWidth: 'none', imageRendering: 'pixelated' }}
                          />
                        )}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Crosshair (Center) */}
              {sprites[MODERN_HUD_SPRITES.crosshair] && (
                <button
                  type="button"
                  onClick={() => setSelectedGroup('crosshair')}
                  onContextMenu={(e) => openSpriteCtx(e, MODERN_HUD_SPRITES.crosshair)}
                  className={`absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 p-1 cursor-pointer rounded-[2px] ${ringClass('crosshair')}`}
                  title="Crosshair (click to inspect)"
                >
                  <img
                    src={sprites[MODERN_HUD_SPRITES.crosshair].url}
                    alt="Crosshair"
                    style={{
                      width: 15 * SCALE,
                      height: 15 * SCALE,
                      imageRendering: 'pixelated',
                    }}
                  />
                </button>
              )}

              {/* Bottom HUD Cluster */}
              <div className="absolute bottom-4 left-1/2 -translate-x-1/2 flex flex-col items-center">
                {/* Status Bars Row */}
                <div
                  className="flex items-end justify-between mb-1.5"
                  style={{ width: 182 * SCALE }}
                >
                  {/* Left: Armor + Hearts */}
                  <div className="flex flex-col gap-1">
                    {sprites[MODERN_HUD_SPRITES.armorEmpty] && (
                      <div
                        onClick={() => setSelectedGroup('armor')}
                        onContextMenu={(e) => openSpriteCtx(e, MODERN_HUD_SPRITES.armorFull)}
                        className={`flex items-center cursor-pointer rounded-[2px] ${ringClass('armor')}`}
                        style={{ gap: -2 }}
                        title="Armor Bar (click to inspect)"
                      >
                        {Array.from({ length: 10 }).map((_, idx) => {
                          const val = armor - idx * 2;
                          const tex =
                            val >= 2
                              ? sprites[MODERN_HUD_SPRITES.armorFull]
                              : val === 1
                                ? sprites[MODERN_HUD_SPRITES.armorHalf]
                                : sprites[MODERN_HUD_SPRITES.armorEmpty];
                          return (
                            <img
                              key={idx}
                              src={tex?.url ?? sprites[MODERN_HUD_SPRITES.armorEmpty].url}
                              alt=""
                              style={{
                                width: 9 * SCALE,
                                height: 9 * SCALE,
                                marginLeft: idx === 0 ? 0 : -SCALE,
                                imageRendering: 'pixelated',
                              }}
                            />
                          );
                        })}
                      </div>
                    )}
                    {sprites[heartPaths.container] && (
                      <div
                        onClick={() => setSelectedGroup('hearts')}
                        onContextMenu={(e) => openSpriteCtx(e, heartPaths.full)}
                        className={`flex items-center cursor-pointer rounded-[2px] ${ringClass('hearts')}`}
                        title="Health Hearts (click to inspect)"
                      >
                        {Array.from({ length: 10 }).map((_, idx) => {
                          const val = hp - idx * 2;
                          const overlay =
                            val >= 2
                              ? sprites[heartPaths.full]
                              : val === 1
                                ? sprites[heartPaths.half]
                                : null;
                          return (
                            <div
                              key={idx}
                              className="relative"
                              style={{
                                width: 9 * SCALE,
                                height: 9 * SCALE,
                                marginLeft: idx === 0 ? 0 : -SCALE,
                              }}
                            >
                              <img
                                src={sprites[heartPaths.container].url}
                                alt=""
                                className="absolute inset-0 w-full h-full"
                                style={{ imageRendering: 'pixelated' }}
                              />
                              {overlay && (
                                <img
                                  src={overlay.url}
                                  alt=""
                                  className="absolute inset-0 w-full h-full"
                                  style={{ imageRendering: 'pixelated' }}
                                />
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Right: Air + Hunger */}
                  <div className="flex flex-col items-end gap-1">
                    {sprites[MODERN_HUD_SPRITES.air] && air < 10 && (
                      <div
                        onClick={() => setSelectedGroup('air')}
                        onContextMenu={(e) => openSpriteCtx(e, MODERN_HUD_SPRITES.air)}
                        className={`flex items-center flex-row-reverse cursor-pointer rounded-[2px] ${ringClass('air')}`}
                        title="Air Bubbles (click to inspect)"
                      >
                        {Array.from({ length: 10 }).map((_, idx) => {
                          if (idx >= air + 1) return null;
                          const isBursting = idx === air && air > 0;
                          const tex = isBursting
                            ? sprites[MODERN_HUD_SPRITES.airBursting]
                            : sprites[MODERN_HUD_SPRITES.air];
                          if (!tex) return null;
                          return (
                            <img
                              key={idx}
                              src={tex.url}
                              alt=""
                              style={{
                                width: 9 * SCALE,
                                height: 9 * SCALE,
                                marginRight: idx === 0 ? 0 : -SCALE,
                                imageRendering: 'pixelated',
                              }}
                            />
                          );
                        })}
                      </div>
                    )}
                    {sprites[foodEmptyPath] && (
                      <div
                        onClick={() => setSelectedGroup('hunger')}
                        onContextMenu={(e) => openSpriteCtx(e, foodFullPath)}
                        className={`flex items-center flex-row-reverse cursor-pointer rounded-[2px] ${ringClass('hunger')}`}
                        title="Hunger Bar (click to inspect)"
                      >
                        {Array.from({ length: 10 }).map((_, idx) => {
                          const val = hunger - idx * 2;
                          const overlay =
                            val >= 2
                              ? sprites[foodFullPath]
                              : val === 1
                                ? sprites[foodHalfPath]
                                : null;
                          return (
                            <div
                              key={idx}
                              className="relative"
                              style={{
                                width: 9 * SCALE,
                                height: 9 * SCALE,
                                marginRight: idx === 0 ? 0 : -SCALE,
                              }}
                            >
                              <img
                                src={sprites[foodEmptyPath].url}
                                alt=""
                                className="absolute inset-0 w-full h-full"
                                style={{ imageRendering: 'pixelated' }}
                              />
                              {overlay && (
                                <img
                                  src={overlay.url}
                                  alt=""
                                  className="absolute inset-0 w-full h-full"
                                  style={{ imageRendering: 'pixelated' }}
                                />
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>

                {/* XP Bar */}
                {sprites[MODERN_HUD_SPRITES.xpBackground] && (
                  <div
                    onClick={() => setSelectedGroup('xp')}
                    onContextMenu={(e) => openSpriteCtx(e, MODERN_HUD_SPRITES.xpProgress)}
                    className={`relative mb-1 cursor-pointer rounded-[2px] ${ringClass('xp')}`}
                    style={{ width: 182 * SCALE, height: 5 * SCALE }}
                    title="XP Bar (click to inspect)"
                  >
                    <img
                      src={sprites[MODERN_HUD_SPRITES.xpBackground].url}
                      alt=""
                      className="absolute inset-0 w-full h-full"
                      style={{ imageRendering: 'pixelated' }}
                    />
                    {sprites[MODERN_HUD_SPRITES.xpProgress] && (
                      <div
                        className="absolute inset-y-0 left-0 overflow-hidden"
                        style={{ width: `${xpProgress}%` }}
                      >
                        <img
                          src={sprites[MODERN_HUD_SPRITES.xpProgress].url}
                          alt=""
                          style={{
                            width: 182 * SCALE,
                            height: 5 * SCALE,
                            maxWidth: 'none',
                            imageRendering: 'pixelated',
                          }}
                        />
                      </div>
                    )}
                    {xpLevel > 0 && (
                      <span
                        className="absolute left-1/2 -translate-x-1/2 -top-3.5 font-mono-tech text-[13px] font-bold text-[#80ff20]"
                        style={{ textShadow: '1px 1px 0 #000, -1px -1px 0 #000, 1px -1px 0 #000, -1px 1px 0 #000' }}
                      >
                        {xpLevel}
                      </span>
                    )}
                  </div>
                )}

                {/* Hotbar + Offhand */}
                {sprites[MODERN_HUD_SPRITES.hotbar] && (
                  <div
                    className={`relative flex items-center cursor-pointer rounded-[2px] ${ringClass('hotbar')}`}
                    onContextMenu={(e) => openSpriteCtx(e, MODERN_HUD_SPRITES.hotbar)}
                  >
                    {showOffhand && sprites[MODERN_HUD_SPRITES.hotbarOffhandLeft] && (
                      <img
                        src={sprites[MODERN_HUD_SPRITES.hotbarOffhandLeft].url}
                        alt="Offhand slot"
                        onClick={() => setSelectedGroup('hotbar')}
                        onContextMenu={(e) => openSpriteCtx(e, MODERN_HUD_SPRITES.hotbarOffhandLeft)}
                        style={{
                          position: 'absolute',
                          left: -29 * SCALE,
                          top: -1 * SCALE,
                          width: 29 * SCALE,
                          height: 24 * SCALE,
                          imageRendering: 'pixelated',
                        }}
                      />
                    )}
                    <div
                      className="relative"
                      style={{ width: 182 * SCALE, height: 22 * SCALE }}
                    >
                      <img
                        src={sprites[MODERN_HUD_SPRITES.hotbar].url}
                        alt="Hotbar"
                        className="w-full h-full"
                        style={{ imageRendering: 'pixelated' }}
                      />
                      {/* Clickable hotbar slot targets */}
                      <div className="absolute inset-0 flex">
                        {Array.from({ length: 9 }).map((_, idx) => (
                          <button
                            key={idx}
                            type="button"
                            onClick={() => {
                              setActiveSlot(idx);
                              setSelectedGroup('hotbar');
                            }}
                            title={`Slot ${idx + 1}`}
                            className="h-full cursor-pointer"
                            style={{ width: 20 * SCALE, marginLeft: idx === 0 ? 1 * SCALE : 0 }}
                          />
                        ))}
                      </div>
                      {sprites[MODERN_HUD_SPRITES.hotbarSelection] && (
                        <img
                          src={sprites[MODERN_HUD_SPRITES.hotbarSelection].url}
                          alt="Selection frame"
                          className="pointer-events-none"
                          style={{
                            position: 'absolute',
                            left: (activeSlot * 20 - 1) * SCALE,
                            top: -1 * SCALE,
                            width: 24 * SCALE,
                            height: 24 * SCALE,
                            imageRendering: 'pixelated',
                          }}
                        />
                      )}
                    </div>
                  </div>
                )}
              </div>
            </>
          )}
        </div>

        {/* Interactive Simulation Sliders Strip */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5 p-3 bg-[#18181b] border border-[#2e2e33] rounded-[2px]">
          <div className="flex flex-col gap-1.5">
            <PrecisionSlider label="Health" value={hp} min={0} max={20} unit=" HP" onChange={setHp} labelWidth="w-16" />
            <div className="flex items-center gap-2">
              <span className="w-16 text-[11px] text-[var(--text-secondary)] shrink-0">Heart Type</span>
              <select
                value={heartVariant}
                onChange={(e) => setHeartVariant(e.target.value as HeartVariant)}
                className="flex-1 h-6 px-1.5 bg-[#0e0e10] border border-[#2e2e33] text-[11px] font-mono-tech text-[#f4f4f5] rounded-[2px]"
              >
                {HEART_VARIANTS.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <PrecisionSlider label="Armor" value={armor} min={0} max={20} onChange={setArmor} labelWidth="w-16" />
            <PrecisionSlider label="Hunger" value={hunger} min={0} max={20} onChange={setHunger} labelWidth="w-16" />
            <div className="flex items-center justify-between gap-2 pt-0.5">
              <ToggleSwitch checked={hungerEffect} onChange={setHungerEffect} label="Hunger Effect" />
              <ToggleSwitch checked={showOffhand} onChange={setShowOffhand} label="Offhand" />
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <PrecisionSlider label="Air" value={air} min={0} max={10} onChange={setAir} labelWidth="w-16" />
            <PrecisionSlider label="XP Level" value={xpLevel} min={0} max={999} onChange={setXpLevel} labelWidth="w-16" />
            <PrecisionSlider label="XP Fill" value={xpProgress} min={0} max={100} unit="%" onChange={setXpProgress} labelWidth="w-16" />
          </div>

          <div className="md:col-span-2 lg:col-span-3 pt-2 border-t border-[#2e2e33] flex flex-wrap items-center gap-3">
            <ToggleSwitch checked={showBossBar} onChange={setShowBossBar} label="Boss Bar" />
            <select
              value={bossColor}
              disabled={!showBossBar}
              onChange={(e) => setBossColor(e.target.value as BossBarColor)}
              className="h-6 px-1.5 bg-[#0e0e10] border border-[#2e2e33] text-[11px] font-mono-tech text-[#f4f4f5] rounded-[2px] disabled:opacity-45"
            >
              {BOSS_BAR_COLORS.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
            <select
              value={bossNotch}
              disabled={!showBossBar}
              onChange={(e) => setBossNotch(e.target.value as BossBarNotch)}
              className="h-6 px-1.5 bg-[#0e0e10] border border-[#2e2e33] text-[11px] font-mono-tech text-[#f4f4f5] rounded-[2px] disabled:opacity-45"
            >
              {BOSS_BAR_NOTCHES.map((n) => (
                <option key={n.id} value={n.id}>
                  {n.label}
                </option>
              ))}
            </select>
            <div className="w-48">
              <PrecisionSlider
                label="Boss Fill"
                value={bossFill}
                min={0}
                max={100}
                unit="%"
                disabled={!showBossBar}
                onChange={setBossFill}
                labelWidth="w-16"
              />
            </div>
          </div>
        </div>
      </div>

      <div
        onPointerDown={sideSplit.handlePointerDown}
        data-dragging={sideSplit.dragging}
        className="dock-splitter-col"
      />
      {/* Right Element Sprite Inspector */}
      <div
        style={{ width: sideSplit.size }}
        className="shrink-0 flex flex-col bg-[#18181b] border-l border-[#2e2e33] min-h-0"
      >
        <div className="p-2.5 border-b border-[#2e2e33] bg-[#121214]">
          <div className="font-mono-tech text-[10px] uppercase text-[#71717a]">Selected Element</div>
          <div className="text-xs font-semibold text-[#f4f4f5] mt-0.5">{GROUP_LABELS[selectedGroup]}</div>
          <div className="flex flex-wrap gap-1 mt-2">
            {(Object.keys(GROUP_LABELS) as HudElementGroup[]).map((g) => (
              <ToolButton
                key={g}
                size="xs"
                active={selectedGroup === g}
                onClick={() => setSelectedGroup(g)}
              >
                {g}
              </ToolButton>
            ))}
          </div>
        </div>

        <div className="flex-1 min-h-0 overflow-auto p-2.5 flex flex-col gap-2">
          {isLegacy && (
            <div className="px-2.5 py-2 bg-[#222226] border border-[#2e2e33] text-[10px] text-[#a1a1aa] leading-relaxed">
              Legacy atlas mode detected. Actions open or modify the parent sheet (
              <span className="font-mono-tech text-[#d99b38]">icons.png</span> /{' '}
              <span className="font-mono-tech text-[#d99b38]">widgets.png</span> /{' '}
              <span className="font-mono-tech text-[#d99b38]">bars.png</span>).
            </div>
          )}
          {activeSpritePaths.map((spriteKey) => {
            const entry = sprites[spriteKey];
            const targetPath = entry?.editPath ?? spriteKey;
            const fileName = spriteKey.split('/').pop() ?? spriteKey;
            const isEdited = editedSet.has(targetPath);

            return (
              <div
                key={spriteKey}
                onContextMenu={(e) => openSpriteCtx(e, spriteKey)}
                className="p-2 bg-[#121214] border border-[#2e2e33] rounded-[2px] flex flex-col gap-2"
              >
                <div className="flex items-center gap-2.5">
                  <div className="w-12 h-12 shrink-0 flex items-center justify-center bg-[#0e0e10] border border-[#2e2e33] p-1">
                    {entry ? (
                      <img
                        src={entry.url}
                        alt={fileName}
                        className="max-w-full max-h-full"
                        style={{ imageRendering: 'pixelated' }}
                      />
                    ) : (
                      <span className="font-mono-tech text-[9px] text-[#52525b]">N/A</span>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="font-mono-tech text-[10px] text-[#f4f4f5] truncate" title={targetPath}>
                      {fileName}
                    </div>
                    <div className="font-mono-tech text-[9px] text-[#71717a] mt-0.5">
                      {entry ? `${entry.width}×${entry.height}px` : 'Missing in pack'}
                      {entry?.isLegacySlice ? ` · ${targetPath.split('/').pop()}` : ''}
                    </div>
                    {isEdited && (
                      <span className="inline-block mt-1 px-1 py-px bg-[#d99b38]/20 text-[#d99b38] font-mono-tech text-[9px] uppercase">
                        Edited
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap gap-1">
                  <ToolButton size="xs" onClick={() => onOpenSpriteInEditor(targetPath)}>
                    <PixelIcon name="pencil" size={16} />
                    Pixel Studio
                  </ToolButton>
                  <ToolButton size="xs" onClick={() => onRequestPixelize(targetPath)}>
                    <PixelIcon name="pixelize" size={16} />
                    Pixelize
                  </ToolButton>
                  <ToolButton size="xs" onClick={() => onRequestClone(targetPath)}>
                    <PixelIcon name="copy" size={16} />
                    Clone
                  </ToolButton>
                  <ToolButton
                    size="xs"
                    disabled={!isEdited}
                    onClick={() => void onResetSprite(targetPath)}
                    title="Reset to Vanilla"
                  >
                    <PixelIcon name="refresh" size={16} />
                  </ToolButton>
                </div>
              </div>
            );
          })}
        </div>
      </div>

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
