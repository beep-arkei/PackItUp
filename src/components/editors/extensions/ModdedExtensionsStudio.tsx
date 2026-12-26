import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useProject } from '../../../state/ProjectContext';
import {
  CTM_47_LABELS,
  CTM_COMPACT_LABELS,
  CTM_HV_LABELS,
  DEFAULT_EMISSIVE_PROPERTIES,
  EMISSIVE_PROPERTIES_PATH,
  compose47TileRgbaFromCompact5,
  evaluateCompactQuadrantSources,
  evaluateCtm47TileIndex,
  evaluateHorizontalTileIndex,
  evaluateVerticalTileIndex,
  extractBrightestPixelsRgba,
  generateCtmProperties,
  generateRandomMobProperties,
  getEmissiveOverlayPath,
  getExpectedTileCount,
  getMobRandomPaths,
  parseCtmProperties,
  parseRandomMobProperties,
  type CtmConfig,
  type CtmConnectMode,
  type CtmMethod,
  type MobVariantRule,
  type NametagMatchMode,
  type NeighborFlags,
} from '../../../core/moddedExtensions';
import { decodePngRgba, encodePngRgba } from '../../../core/pngCodec';
import { PixelIcon } from '../../ui/PixelIcon';
import { ToolButton } from '../../ui/ToolButton';
import { ToggleSwitch } from '../../ui/ToggleSwitch';
import { Emissive3DPreview } from './Emissive3DPreview';

type ExtensionTab = 'ctm' | 'mobs' | 'emissive';

interface RgbaCanvasEntry {
  width: number;
  height: number;
  data: Uint8ClampedArray;
  canvas: HTMLCanvasElement;
  url: string;
}

const DEFAULT_CTM_GRID: boolean[][] = [
  [true, true, true, false, false],
  [true, false, true, false, true],
  [true, true, true, true, true],
  [false, false, true, true, true],
  [false, false, false, false, true],
];

function makeRgbaEntry(width: number, height: number, data: Uint8ClampedArray): RgbaCanvasEntry {
  const safeData = new Uint8ClampedArray(data);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, width);
  canvas.height = Math.max(1, height);
  const ctx = canvas.getContext('2d')!;
  ctx.putImageData(new ImageData(safeData, canvas.width, canvas.height), 0, 0);
  return {
    width: canvas.width,
    height: canvas.height,
    data: safeData,
    canvas,
    url: canvas.toDataURL('image/png'),
  };
}

/**
 * Pure geometric SVG diagram showing connected edges/corners on empty CTM compact slots.
 * Strictly zero hardcoded Minecraft textures.
 */
const CompactDiagramOverlay: React.FC<{ index: number }> = ({ index }) => {
  const stroke = '#d99b38';
  const dim = '#52525b';
  if (index === 0) {
    return (
      <svg viewBox="0 0 16 16" className="w-full h-full p-1 opacity-75">
        <rect x="1.5" y="1.5" width="13" height="13" fill="none" stroke={stroke} strokeWidth="1.5" />
      </svg>
    );
  }
  if (index === 1) {
    return (
      <svg viewBox="0 0 16 16" className="w-full h-full p-1 opacity-45">
        <rect x="1.5" y="1.5" width="13" height="13" fill="none" stroke={dim} strokeDasharray="2 2" strokeWidth="1" />
      </svg>
    );
  }
  if (index === 2) {
    return (
      <svg viewBox="0 0 16 16" className="w-full h-full p-1 opacity-75">
        <line x1="1.5" y1="0" x2="1.5" y2="16" stroke={stroke} strokeWidth="1.5" />
        <line x1="14.5" y1="0" x2="14.5" y2="16" stroke={stroke} strokeWidth="1.5" />
      </svg>
    );
  }
  if (index === 3) {
    return (
      <svg viewBox="0 0 16 16" className="w-full h-full p-1 opacity-75">
        <line x1="0" y1="1.5" x2="16" y2="1.5" stroke={stroke} strokeWidth="1.5" />
        <line x1="0" y1="14.5" x2="16" y2="14.5" stroke={stroke} strokeWidth="1.5" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 16 16" className="w-full h-full p-1 opacity-75">
      <rect x="0.5" y="0.5" width="3" height="3" fill={stroke} />
      <rect x="12.5" y="0.5" width="3" height="3" fill={stroke} />
      <rect x="0.5" y="12.5" width="3" height="3" fill={stroke} />
      <rect x="12.5" y="12.5" width="3" height="3" fill={stroke} />
    </svg>
  );
};

export const ModdedExtensionsStudio: React.FC = () => {
  const { assets, readAssetData, saveAssetEdit, applyBatchEdits, setActivePath, pushToast } = useProject();

  const [tab, setTab] = useState<ExtensionTab>('ctm');
  const [showPropsPane, setShowPropsPane] = useState(false);

  const assetPathSet = useMemo(
    () => new Set(assets.map((a) => a.path.replace(/\\/g, '/').toLowerCase())),
    [assets]
  );

  // Asset lists
  const blockTextures = useMemo(
    () =>
      assets
        .filter(
          (a) =>
            a.path.startsWith('assets/minecraft/textures/block/') &&
            a.path.endsWith('.png') &&
            !a.path.endsWith('_n.png') &&
            !a.path.endsWith('_s.png') &&
            !a.path.endsWith('_e.png')
        )
        .map((a) => a.path)
        .sort(),
    [assets]
  );

  const entityTextures = useMemo(
    () =>
      assets
        .filter(
          (a) =>
            a.path.startsWith('assets/minecraft/textures/entity/') &&
            a.path.endsWith('.png') &&
            !a.path.endsWith('_e.png')
        )
        .map((a) => a.path)
        .sort(),
    [assets]
  );

  const allPaintableTextures = useMemo(
    () =>
      assets
        .filter(
          (a) =>
            a.path.startsWith('assets/minecraft/textures/') &&
            (a.path.includes('/block/') || a.path.includes('/item/') || a.path.includes('/entity/')) &&
            a.path.endsWith('.png') &&
            !a.path.endsWith('_n.png') &&
            !a.path.endsWith('_s.png') &&
            !a.path.endsWith('_e.png')
        )
        .map((a) => a.path)
        .sort(),
    [assets]
  );

  // ---------------- TAB 1: CTM ----------------
  const [ctmBlockSearch, setCtmBlockSearch] = useState('');
  const [ctmConfig, setCtmConfig] = useState<CtmConfig>({
    blockId: 'glass',
    method: 'ctm_compact',
    connect: 'block',
    tileCount: 5,
    weights: [1, 1, 1, 1],
    repeatWidth: 2,
    repeatHeight: 2,
    biomes: '',
    heights: '',
  });
  const [ctmBaseEntry, setCtmBaseEntry] = useState<RgbaCanvasEntry | null>(null);
  const [ctmTiles, setCtmTiles] = useState<Record<number, RgbaCanvasEntry>>({});
  const [selectedTileIdx, setSelectedTileIdx] = useState(0);
  const [ctmGrid, setCtmGrid] = useState<boolean[][]>(DEFAULT_CTM_GRID);
  const tileUploadRef = useRef<HTMLInputElement>(null);
  const gridCanvasRef = useRef<HTMLCanvasElement>(null);

  const filteredCtmBlocks = useMemo(() => {
    const q = ctmBlockSearch.trim().toLowerCase();
    const list = q ? blockTextures.filter((p) => p.toLowerCase().includes(q)) : blockTextures;
    return list.slice(0, 120);
  }, [blockTextures, ctmBlockSearch]);

  const ctmDir = `assets/minecraft/optifine/ctm/${ctmConfig.blockId}`;
  const ctmPropsPath = `${ctmDir}/${ctmConfig.blockId}.properties`;
  const ctmExpectedCount = getExpectedTileCount(ctmConfig);
  const ctmPropsText = useMemo(() => generateCtmProperties(ctmConfig), [ctmConfig]);

  // Select first available block on initial load if `glass` isn't present
  useEffect(() => {
    if (blockTextures.length === 0) return;
    const hasGlass = blockTextures.some((p) => p.endsWith('/glass.png'));
    if (!hasGlass && ctmConfig.blockId === 'glass') {
      const first = blockTextures[0].split('/').pop()!.replace(/\.png$/i, '');
      setCtmConfig((prev) => ({ ...prev, blockId: first }));
    }
  }, [blockTextures]);

  // Load base block + existing CTM properties & tile PNGs
  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      const baseBin = await readAssetData(`assets/minecraft/textures/block/${ctmConfig.blockId}.png`);
      if (cancelled) return;
      if (baseBin) {
        const dec = await decodePngRgba(baseBin.data);
        if (!cancelled && dec) setCtmBaseEntry(makeRgbaEntry(dec.width, dec.height, dec.data));
        else if (!cancelled) setCtmBaseEntry(null);
      } else {
        setCtmBaseEntry(null);
      }

      const propsBin = await readAssetData(ctmPropsPath);
      if (!cancelled && propsBin) {
        const parsed = parseCtmProperties(new TextDecoder().decode(propsBin.data), ctmConfig.blockId);
        setCtmConfig((prev) => ({ ...prev, ...parsed }));
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [ctmConfig.blockId, ctmPropsPath, readAssetData]);

  // Load existing CTM tile PNGs for current block/count
  useEffect(() => {
    let cancelled = false;
    const loadTiles = async () => {
      const next: Record<number, RgbaCanvasEntry> = {};
      for (let i = 0; i < ctmExpectedCount; i++) {
        const p = `${ctmDir}/${i}.png`;
        if (!assetPathSet.has(p.toLowerCase())) continue;
        const bin = await readAssetData(p);
        if (!bin || cancelled) continue;
        const dec = await decodePngRgba(bin.data);
        if (dec && !cancelled) next[i] = makeRgbaEntry(dec.width, dec.height, dec.data);
      }
      if (!cancelled) setCtmTiles(next);
    };
    void loadTiles();
    return () => {
      cancelled = true;
    };
  }, [ctmDir, ctmExpectedCount, assetPathSet, readAssetData]);

  // Draw live 5×5 CTM Grid Tester
  useEffect(() => {
    const canvas = gridCanvasRef.current;
    if (!canvas) return;
    const cell = 44;
    canvas.width = cell * 5;
    canvas.height = cell * 5;
    const ctx = canvas.getContext('2d')!;
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = '#0e0e10';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    const has = (x: number, y: number) =>
      x >= 0 && x < 5 && y >= 0 && y < 5 && ctmGrid[y][x];

    for (let y = 0; y < 5; y++) {
      for (let x = 0; x < 5; x++) {
        const px = x * cell;
        const py = y * cell;
        if (!ctmGrid[y][x]) {
          ctx.strokeStyle = '#222226';
          ctx.lineWidth = 1;
          ctx.strokeRect(px + 0.5, py + 0.5, cell - 1, cell - 1);
          continue;
        }

        const nb: NeighborFlags = {
          n: has(x, y - 1),
          ne: has(x + 1, y - 1),
          e: has(x + 1, y),
          se: has(x + 1, y + 1),
          s: has(x, y + 1),
          sw: has(x - 1, y + 1),
          w: has(x - 1, y),
          nw: has(x - 1, y - 1),
        };

        if (ctmConfig.method === 'ctm_compact') {
          const quads = evaluateCompactQuadrantSources(nb);
          const half = cell / 2;
          const drawQuad = (tileIdx: number, qx: number, qy: number, sxFrac: number, syFrac: number) => {
            const tile = ctmTiles[tileIdx] ?? ctmBaseEntry;
            if (!tile) {
              ctx.fillStyle = tileIdx === 1 ? '#2e2e33' : tileIdx === 4 ? '#3f2f1e' : '#27272a';
              ctx.fillRect(px + qx, py + qy, half, half);
              ctx.fillStyle = '#a1a1aa';
              ctx.font = '9px monospace';
              ctx.fillText(String(tileIdx), px + qx + 4, py + qy + 12);
              return;
            }
            const sw = tile.width / 2;
            const sh = tile.height / 2;
            ctx.drawImage(tile.canvas, sxFrac * sw, syFrac * sh, sw, sh, px + qx, py + qy, half, half);
          };
          drawQuad(quads.tl, 0, 0, 0, 0);
          drawQuad(quads.tr, half, 0, 1, 0);
          drawQuad(quads.bl, 0, half, 0, 1);
          drawQuad(quads.br, half, half, 1, 1);
        } else {
          let idx = 0;
          if (ctmConfig.method === 'ctm') idx = evaluateCtm47TileIndex(nb);
          else if (ctmConfig.method === 'horizontal') idx = evaluateHorizontalTileIndex(nb.w, nb.e);
          else if (ctmConfig.method === 'vertical') idx = evaluateVerticalTileIndex(nb.n, nb.s);
          else if (ctmConfig.method === 'repeat') {
            const rw = Math.max(1, ctmConfig.repeatWidth ?? 2);
            const rh = Math.max(1, ctmConfig.repeatHeight ?? 2);
            idx = (y % rh) * rw + (x % rw);
          } else {
            idx = ((x * 7 + y * 13) % Math.max(1, ctmExpectedCount));
          }
          const tile = ctmTiles[idx] ?? ctmBaseEntry;
          if (tile) {
            ctx.drawImage(tile.canvas, px, py, cell, cell);
          } else {
            ctx.fillStyle = '#27272a';
            ctx.fillRect(px + 1, py + 1, cell - 2, cell - 2);
            ctx.fillStyle = '#d99b38';
            ctx.font = '10px monospace';
            ctx.fillText(`#${idx}`, px + 6, py + 16);
          }
        }
      }
    }
  }, [ctmGrid, ctmConfig, ctmTiles, ctmBaseEntry, ctmExpectedCount]);

  const handleSaveCtmProperties = async () => {
    await saveAssetEdit(ctmPropsPath, ctmPropsText, { mimeType: 'text/plain' });
    pushToast(`Saved ${ctmConfig.blockId}.properties.`, 'success');
  };

  const handleAutoDeriveFromBase = async () => {
    if (!ctmBaseEntry) {
      pushToast(`Base block texture ${ctmConfig.blockId}.png is not loaded.`, 'error');
      return;
    }
    const buf = await encodePngRgba(ctmBaseEntry.width, ctmBaseEntry.height, ctmBaseEntry.data);
    const updates = [];
    const nextTiles: Record<number, RgbaCanvasEntry> = {};
    for (let i = 0; i < ctmExpectedCount; i++) {
      updates.push({
        path: `${ctmDir}/${i}.png`,
        data: buf.slice(0),
        mimeType: 'image/png',
      });
      nextTiles[i] = ctmBaseEntry;
    }
    updates.push({
      path: ctmPropsPath,
      data: ctmPropsText,
      mimeType: 'text/plain',
    });
    await applyBatchEdits(updates, [], `Auto-Derive ${ctmExpectedCount} CTM Tiles`);
    setCtmTiles(nextTiles);
    pushToast(`Derived ${ctmExpectedCount} tiles from ${ctmConfig.blockId}.png.`, 'success');
  };

  const handleGenerate47FromCompact5 = async () => {
    const compact: Uint8ClampedArray[] = [];
    let w = 0;
    let h = 0;
    for (let i = 0; i < 5; i++) {
      let entry = ctmTiles[i];
      if (!entry) {
        const bin = await readAssetData(`${ctmDir}/${i}.png`);
        if (bin) {
          const dec = await decodePngRgba(bin.data);
          if (dec) entry = makeRgbaEntry(dec.width, dec.height, dec.data);
        }
      }
      if (!entry) {
        pushToast(`Missing compact tile ${i}.png in ${ctmDir}/.`, 'error');
        return;
      }
      if (i === 0) {
        w = entry.width;
        h = entry.height;
      } else if (entry.width !== w || entry.height !== h) {
        pushToast('All 5 compact tiles (0.png–4.png) must share the same dimensions.', 'error');
        return;
      }
      compact.push(entry.data);
    }

    const generated = compose47TileRgbaFromCompact5(compact, w, h);
    const updates = [];
    const nextTiles: Record<number, RgbaCanvasEntry> = {};
    for (let i = 0; i < 47; i++) {
      const buf = await encodePngRgba(w, h, generated[i]);
      updates.push({ path: `${ctmDir}/${i}.png`, data: buf, mimeType: 'image/png' });
      nextTiles[i] = makeRgbaEntry(w, h, generated[i]);
    }
    const fullCfg: CtmConfig = { ...ctmConfig, method: 'ctm', tileCount: 47 };
    updates.push({
      path: ctmPropsPath,
      data: generateCtmProperties(fullCfg),
      mimeType: 'text/plain',
    });
    await applyBatchEdits(updates, [], 'Generate 47 CTM Tiles from 5 Compact');
    setCtmConfig(fullCfg);
    setCtmTiles(nextTiles);
    pushToast('Generated all 47 CTM tiles (0.png–46.png) from compact 5-tile set.', 'success');
  };

  const handleCloneSingleTile = async (tileIdx: number) => {
    if (!ctmBaseEntry) {
      pushToast('Base block texture is not loaded.', 'error');
      return;
    }
    const buf = await encodePngRgba(ctmBaseEntry.width, ctmBaseEntry.height, ctmBaseEntry.data);
    await saveAssetEdit(`${ctmDir}/${tileIdx}.png`, buf, { mimeType: 'image/png' });
    setCtmTiles((prev) => ({ ...prev, [tileIdx]: ctmBaseEntry }));
    pushToast(`Cloned base block → ${tileIdx}.png.`, 'success');
  };

  const handleImportTileFile = async (file: File) => {
    const bmp = await createImageBitmap(file);
    const c = document.createElement('canvas');
    c.width = bmp.width;
    c.height = bmp.height;
    const ctx = c.getContext('2d')!;
    ctx.drawImage(bmp, 0, 0);
    bmp.close();
    const img = ctx.getImageData(0, 0, c.width, c.height);
    const buf = await encodePngRgba(c.width, c.height, img.data);
    await saveAssetEdit(`${ctmDir}/${selectedTileIdx}.png`, buf, { mimeType: 'image/png' });
    setCtmTiles((prev) => ({ ...prev, [selectedTileIdx]: makeRgbaEntry(c.width, c.height, img.data) }));
    pushToast(`Imported ${selectedTileIdx}.png.`, 'success');
  };

  const handleOpenTileInPixelStudio = async (tileIdx: number) => {
    const p = `${ctmDir}/${tileIdx}.png`;
    if (!ctmTiles[tileIdx] && ctmBaseEntry) {
      await handleCloneSingleTile(tileIdx);
    } else if (!ctmTiles[tileIdx]) {
      const blank = new Uint8ClampedArray(16 * 16 * 4);
      await saveAssetEdit(p, await encodePngRgba(16, 16, blank), { mimeType: 'image/png' });
    }
    setActivePath(p);
  };

  // ---------------- TAB 2: RANDOM & NAMETAG MOBS ----------------
  const [mobSearch, setMobSearch] = useState('');
  const [selectedMobPath, setSelectedMobPath] = useState<string>('');
  const [mobRules, setMobRules] = useState<MobVariantRule[]>([]);
  const [mirrorLegacyMob, setMirrorLegacyMob] = useState(false);
  const [mobBaseEntry, setMobBaseEntry] = useState<RgbaCanvasEntry | null>(null);
  const [mobVariantUrls, setMobVariantUrls] = useState<Record<number, string>>({});
  const mobUploadRef = useRef<HTMLInputElement>(null);
  const [mobUploadTargetIdx, setMobUploadTargetIdx] = useState<number>(2);

  useEffect(() => {
    if (!selectedMobPath && entityTextures.length > 0) {
      const preferred =
        entityTextures.find((p) => p.endsWith('/creeper/creeper.png')) ?? entityTextures[0];
      setSelectedMobPath(preferred);
    }
  }, [entityTextures, selectedMobPath]);

  const filteredMobs = useMemo(() => {
    const q = mobSearch.trim().toLowerCase();
    const list = q ? entityTextures.filter((p) => p.toLowerCase().includes(q)) : entityTextures;
    return list.slice(0, 120);
  }, [entityTextures, mobSearch]);

  const mobPaths = useMemo(
    () => (selectedMobPath ? getMobRandomPaths(selectedMobPath, mirrorLegacyMob) : null),
    [selectedMobPath, mirrorLegacyMob]
  );
  const mobPropsText = useMemo(() => generateRandomMobProperties(mobRules), [mobRules]);

  useEffect(() => {
    if (!selectedMobPath || !mobPaths) return;
    let cancelled = false;
    const loadMob = async () => {
      const baseBin = await readAssetData(selectedMobPath);
      if (baseBin && !cancelled) {
        const dec = await decodePngRgba(baseBin.data);
        if (dec && !cancelled) setMobBaseEntry(makeRgbaEntry(dec.width, dec.height, dec.data));
      } else if (!cancelled) {
        setMobBaseEntry(null);
      }

      const propsBin = await readAssetData(mobPaths.modernPropsPath);
      if (propsBin && !cancelled) {
        const parsed = parseRandomMobProperties(new TextDecoder().decode(propsBin.data));
        setMobRules(parsed);
        const urls: Record<number, string> = {};
        for (const r of parsed) {
          const vp = `${mobPaths.modernDir}/${mobPaths.stem}${r.textureIndex}.png`;
          const vBin = await readAssetData(vp);
          if (vBin && !cancelled) {
            const d = await decodePngRgba(vBin.data);
            if (d) urls[r.textureIndex] = makeRgbaEntry(d.width, d.height, d.data).url;
          }
        }
        if (!cancelled) setMobVariantUrls(urls);
      } else if (!cancelled) {
        setMobRules([]);
        setMobVariantUrls({});
      }
    };
    void loadMob();
    return () => {
      cancelled = true;
    };
  }, [selectedMobPath, mobPaths?.modernPropsPath, mobPaths?.modernDir, mobPaths?.stem, readAssetData]);

  const handleAddMobVariant = async () => {
    if (!mobPaths) return;
    const maxIdx = mobRules.reduce((m, r) => Math.max(m, r.textureIndex), 1);
    const nextIdx = maxIdx + 1;
    if (mobBaseEntry) {
      const buf = await encodePngRgba(mobBaseEntry.width, mobBaseEntry.height, mobBaseEntry.data);
      const vp = `${mobPaths.modernDir}/${mobPaths.stem}${nextIdx}.png`;
      await saveAssetEdit(vp, buf, { mimeType: 'image/png' });
      if (mobPaths.legacyDir) {
        await saveAssetEdit(`${mobPaths.legacyDir}/${mobPaths.stem}${nextIdx}.png`, buf.slice(0), { mimeType: 'image/png' });
      }
      setMobVariantUrls((prev) => ({ ...prev, [nextIdx]: mobBaseEntry.url }));
    }
    setMobRules((prev) => [
      ...prev,
      {
        id: `rule-${Date.now()}`,
        textureIndex: nextIdx,
        weight: 1,
        namePattern: '',
        nameMode: 'exact',
        biomes: '',
        minY: '',
        maxY: '',
        baby: 'any',
      },
    ]);
  };

  const handleSaveMobVariants = async () => {
    if (!mobPaths) return;
    const updates = [{ path: mobPaths.modernPropsPath, data: mobPropsText, mimeType: 'text/plain' }];
    if (mobPaths.legacyPropsPath) {
      updates.push({ path: mobPaths.legacyPropsPath, data: mobPropsText, mimeType: 'text/plain' });
    }
    await applyBatchEdits(updates, [], `Save ${mobPaths.stem} random mob rules`);
    pushToast(`Saved ${mobPaths.stem}.properties.`, 'success');
  };

  const handleImportMobVariantFile = async (file: File) => {
    if (!mobPaths) return;
    const bmp = await createImageBitmap(file);
    const c = document.createElement('canvas');
    c.width = bmp.width;
    c.height = bmp.height;
    const ctx = c.getContext('2d')!;
    ctx.drawImage(bmp, 0, 0);
    bmp.close();
    const img = ctx.getImageData(0, 0, c.width, c.height);
    const buf = await encodePngRgba(c.width, c.height, img.data);
    await saveAssetEdit(`${mobPaths.modernDir}/${mobPaths.stem}${mobUploadTargetIdx}.png`, buf, {
      mimeType: 'image/png',
    });
    if (mobPaths.legacyDir) {
      await saveAssetEdit(`${mobPaths.legacyDir}/${mobPaths.stem}${mobUploadTargetIdx}.png`, buf.slice(0), {
        mimeType: 'image/png',
      });
    }
    setMobVariantUrls((prev) => ({
      ...prev,
      [mobUploadTargetIdx]: makeRgbaEntry(c.width, c.height, img.data).url,
    }));
    pushToast(`Imported ${mobPaths.stem}${mobUploadTargetIdx}.png.`, 'success');
  };

  const totalMobWeight = mobRules.reduce((sum, r) => sum + Math.max(0, r.weight), 0) || 1;

  // ---------------- TAB 3: STANDALONE EMISSIVE (_e.png) ----------------
  const [emSearch, setEmSearch] = useState('');
  const [emTargetPath, setEmTargetPath] = useState('');
  const [emBaseEntry, setEmBaseEntry] = useState<RgbaCanvasEntry | null>(null);
  const [emRgba, setEmRgba] = useState<Uint8ClampedArray | null>(null);
  const [emCanvasSnap, setEmCanvasSnap] = useState<HTMLCanvasElement | null>(null);
  const [emTool, setEmTool] = useState<'brush' | 'eraser' | 'pick'>('brush');
  const [emColor, setEmColor] = useState('#ffaa33');
  const [emBrushSize, setEmBrushSize] = useState<1 | 2 | 3>(1);
  const [emThreshold, setEmThreshold] = useState(72);
  const [emBaseDim, setEmBaseDim] = useState(35);
  const [emUndoStack, setEmUndoStack] = useState<Uint8ClampedArray[]>([]);
  const emCanvasRef = useRef<HTMLCanvasElement>(null);
  const emPaintingRef = useRef(false);

  const hasEmissiveProps = assetPathSet.has(EMISSIVE_PROPERTIES_PATH.toLowerCase());

  useEffect(() => {
    if (!emTargetPath && allPaintableTextures.length > 0) {
      const preferred =
        allPaintableTextures.find((p) => p.endsWith('/diamond_ore.png')) ??
        allPaintableTextures[0];
      setEmTargetPath(preferred);
    }
  }, [allPaintableTextures, emTargetPath]);

  const filteredEmTextures = useMemo(() => {
    const q = emSearch.trim().toLowerCase();
    const list = q
      ? allPaintableTextures.filter((p) => p.toLowerCase().includes(q))
      : allPaintableTextures;
    return list.slice(0, 120);
  }, [allPaintableTextures, emSearch]);

  const emOverlayPath = emTargetPath ? getEmissiveOverlayPath(emTargetPath) : '';

  useEffect(() => {
    if (!emTargetPath) return;
    let cancelled = false;
    const load = async () => {
      const bin = await readAssetData(emTargetPath);
      if (!bin || cancelled) {
        if (!cancelled) {
          setEmBaseEntry(null);
          setEmRgba(null);
        }
        return;
      }
      const dec = await decodePngRgba(bin.data);
      if (!dec || cancelled) return;
      const base = makeRgbaEntry(dec.width, dec.height, dec.data);
      setEmBaseEntry(base);

      const ovBin = await readAssetData(getEmissiveOverlayPath(emTargetPath));
      if (ovBin && !cancelled) {
        const ovDec = await decodePngRgba(ovBin.data);
        if (ovDec && ovDec.width === base.width && ovDec.height === base.height) {
          setEmRgba(new Uint8ClampedArray(ovDec.data));
          setEmUndoStack([]);
          return;
        }
      }
      if (!cancelled) {
        setEmRgba(new Uint8ClampedArray(base.width * base.height * 4));
        setEmUndoStack([]);
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [emTargetPath, readAssetData]);

  // Repaint emissive 2D canvas & update 3D overlay snapshot
  useEffect(() => {
    if (!emBaseEntry || !emRgba) {
      setEmCanvasSnap(null);
      return;
    }
    const c = emCanvasRef.current;
    if (c) {
      c.width = emBaseEntry.width;
      c.height = emBaseEntry.height;
      const ctx = c.getContext('2d')!;
      ctx.putImageData(
        new ImageData(new Uint8ClampedArray(emRgba), emBaseEntry.width, emBaseEntry.height),
        0,
        0
      );
    }
    const snap = document.createElement('canvas');
    snap.width = emBaseEntry.width;
    snap.height = emBaseEntry.height;
    snap
      .getContext('2d')!
      .putImageData(new ImageData(new Uint8ClampedArray(emRgba), emBaseEntry.width, emBaseEntry.height), 0, 0);
    setEmCanvasSnap(snap);
  }, [emBaseEntry, emRgba]);

  const applyEmissiveDab = (px: number, py: number) => {
    if (!emBaseEntry || !emRgba) return;
    if (emTool === 'pick') {
      if (px < 0 || py < 0 || px >= emBaseEntry.width || py >= emBaseEntry.height) return;
      const o = (py * emBaseEntry.width + px) * 4;
      const hex = `#${emBaseEntry.data[o].toString(16).padStart(2, '0')}${emBaseEntry.data[o + 1].toString(16).padStart(2, '0')}${emBaseEntry.data[o + 2].toString(16).padStart(2, '0')}`;
      setEmColor(hex);
      setEmTool('brush');
      return;
    }

    const r = parseInt(emColor.slice(1, 3), 16);
    const g = parseInt(emColor.slice(3, 5), 16);
    const b = parseInt(emColor.slice(5, 7), 16);
    const next = new Uint8ClampedArray(emRgba);
    const half = Math.floor(emBrushSize / 2);
    for (let dy = -half; dy < emBrushSize - half; dy++) {
      for (let dx = -half; dx < emBrushSize - half; dx++) {
        const tx = px + dx;
        const ty = py + dy;
        if (tx < 0 || ty < 0 || tx >= emBaseEntry.width || ty >= emBaseEntry.height) continue;
        const o = (ty * emBaseEntry.width + tx) * 4;
        if (emTool === 'eraser') {
          next[o] = 0;
          next[o + 1] = 0;
          next[o + 2] = 0;
          next[o + 3] = 0;
        } else {
          next[o] = r;
          next[o + 1] = g;
          next[o + 2] = b;
          next[o + 3] = 255;
        }
      }
    }
    setEmRgba(next);
  };

  const handleEmPointer = (e: React.PointerEvent<HTMLCanvasElement>, isStart: boolean) => {
    const c = emCanvasRef.current;
    if (!c || !emBaseEntry || !emRgba) return;
    const rect = c.getBoundingClientRect();
    const px = Math.floor(((e.clientX - rect.left) / Math.max(1, rect.width)) * emBaseEntry.width);
    const py = Math.floor(((e.clientY - rect.top) / Math.max(1, rect.height)) * emBaseEntry.height);
    if (isStart) {
      if (emTool !== 'pick') {
        setEmUndoStack((prev) => [...prev.slice(-19), new Uint8ClampedArray(emRgba)]);
      }
      emPaintingRef.current = true;
      e.currentTarget.setPointerCapture(e.pointerId);
    }
    if (emPaintingRef.current) applyEmissiveDab(px, py);
  };

  const handleAutoExtractEmissive = () => {
    if (!emBaseEntry || !emRgba) return;
    setEmUndoStack((prev) => [...prev.slice(-19), new Uint8ClampedArray(emRgba)]);
    setEmRgba(
      extractBrightestPixelsRgba(emBaseEntry.data, emBaseEntry.width, emBaseEntry.height, emThreshold)
    );
    pushToast(`Extracted brightest pixels >= ${emThreshold}% luminance.`, 'success');
  };

  const handleSaveEmissive = async () => {
    if (!emBaseEntry || !emRgba || !emOverlayPath) return;
    const buf = await encodePngRgba(emBaseEntry.width, emBaseEntry.height, emRgba);
    const updates: { path: string; data: ArrayBuffer | string; mimeType: string }[] = [
      { path: emOverlayPath, data: buf, mimeType: 'image/png' },
    ];
    if (!hasEmissiveProps) {
      updates.push({
        path: EMISSIVE_PROPERTIES_PATH,
        data: DEFAULT_EMISSIVE_PROPERTIES,
        mimeType: 'text/plain',
      });
    }
    await applyBatchEdits(updates, [], `Save Emissive Overlay ${emOverlayPath.split('/').pop()}`);
    pushToast(`Saved ${emOverlayPath.split('/').pop()}${!hasEmissiveProps ? ' + emissive.properties' : ''}.`, 'success');
  };

  const activePropsDisplay =
    tab === 'ctm'
      ? { path: ctmPropsPath, content: ctmPropsText }
      : tab === 'mobs'
        ? { path: mobPaths?.modernPropsPath ?? 'assets/minecraft/optifine/random/entity/...', content: mobPropsText }
        : { path: EMISSIVE_PROPERTIES_PATH, content: DEFAULT_EMISSIVE_PROPERTIES };

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-[var(--bg-app)]">
      {/* Hidden File Inputs */}
      <input
        ref={tileUploadRef}
        type="file"
        accept="image/png"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) void handleImportTileFile(f);
        }}
      />
      <input
        ref={mobUploadRef}
        type="file"
        accept="image/png"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) void handleImportMobVariantFile(f);
        }}
      />

      {/* Header Toolbar */}
      <div className="h-9 shrink-0 px-2.5 flex items-center justify-between gap-2 bg-[var(--bg-panel)] border-b border-[var(--border)]">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-[11px] font-semibold text-[var(--text-primary)]">
            CTM &amp; Extensions
          </span>
          <span className="hidden md:inline-flex px-1.5 py-0.5 border border-[var(--border)] bg-[var(--bg-elevated)] font-mono-tech text-[9px] text-[var(--text-muted)]">
            Continuity · ETF · OptiFine
          </span>
          <span className="w-px h-4 bg-[var(--border)]" />
          <div className="flex items-center gap-1">
            <ToolButton size="xs" active={tab === 'ctm'} onClick={() => setTab('ctm')}>
              Connected Textures
            </ToolButton>
            <ToolButton size="xs" active={tab === 'mobs'} onClick={() => setTab('mobs')}>
              Random &amp; Nametag Mobs
            </ToolButton>
            <ToolButton size="xs" active={tab === 'emissive'} onClick={() => setTab('emissive')}>
              Emissive (_e.png)
            </ToolButton>
          </div>
        </div>

        <ToolButton size="xs" active={showPropsPane} onClick={() => setShowPropsPane((v) => !v)}>
          <PixelIcon name="code" size={16} />
          .properties
        </ToolButton>
      </div>

      {/* Main Split (+ optional live .properties pane) */}
      <div className="flex-1 min-h-0 flex overflow-hidden">
        <div className="flex-1 min-w-0 min-h-0 flex overflow-hidden">
          {/* ---------------- TAB 1: CTM ---------------- */}
          {tab === 'ctm' && (
            <div className="flex-1 min-h-0 flex overflow-hidden">
              {/* Left Block Picker */}
              <aside className="w-[216px] shrink-0 bg-[var(--bg-panel)] border-r border-[var(--border)] flex flex-col">
                <div className="p-2 border-b border-[var(--border)]">
                  <input
                    type="text"
                    value={ctmBlockSearch}
                    onChange={(e) => setCtmBlockSearch(e.target.value)}
                    placeholder="Filter blocks..."
                    className="w-full h-6 px-2 text-[10px] bg-[var(--bg-canvas)] border border-[var(--border)] rounded-[2px] outline-none focus:border-[var(--accent)]"
                  />
                </div>
                <div className="flex-1 overflow-y-auto divide-y divide-[var(--border)]/40">
                  {filteredCtmBlocks.length === 0 ? (
                    <div className="p-3 text-[10px] text-[var(--text-muted)]">
                      No block textures loaded. Load a Minecraft <span className="font-mono-tech">.jar</span> first.
                    </div>
                  ) : (
                    filteredCtmBlocks.map((p) => {
                      const id = p.split('/').pop()!.replace(/\.png$/i, '');
                      const active = ctmConfig.blockId === id;
                      return (
                        <button
                          key={p}
                          type="button"
                          onClick={() => {
                            setCtmConfig((prev) => ({ ...prev, blockId: id }));
                            setSelectedTileIdx(0);
                          }}
                          className={`w-full px-2.5 py-1.5 text-left font-mono-tech text-[10px] truncate cursor-pointer ${
                            active
                              ? 'bg-[var(--accent-muted)] text-[var(--accent)]'
                              : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                          }`}
                        >
                          {id}
                        </button>
                      );
                    })
                  )}
                </div>
              </aside>

              {/* Center CTM Builder */}
              <div className="flex-1 min-w-0 overflow-y-auto p-4 bg-[var(--bg-canvas)] flex flex-col gap-4">
                {/* Method & Filters */}
                <section className="p-3 bg-[var(--bg-panel)] border border-[var(--border)] flex flex-wrap items-end gap-3">
                  <label className="flex flex-col gap-1">
                    <span className="inspector-heading">CTM Method</span>
                    <select
                      value={ctmConfig.method}
                      onChange={(e) => {
                        const method = e.target.value as CtmMethod;
                        const count = method === 'ctm' ? 47 : method === 'ctm_compact' ? 5 : 4;
                        setCtmConfig((prev) => ({ ...prev, method, tileCount: count }));
                        setSelectedTileIdx(0);
                      }}
                      className="h-7 px-2 text-[11px] bg-[var(--bg-elevated)] border border-[var(--border)] rounded-[2px]"
                    >
                      <option value="ctm_compact">Compact Connected (5 Tiles)</option>
                      <option value="ctm">Full Connected (47 Tiles)</option>
                      <option value="horizontal">Horizontal (4 Tiles)</option>
                      <option value="vertical">Vertical (4 Tiles)</option>
                      <option value="random">Random / Weighted</option>
                      <option value="repeat">Repeating Pattern (W×H)</option>
                    </select>
                  </label>

                  <label className="flex flex-col gap-1">
                    <span className="inspector-heading">Connect</span>
                    <select
                      value={ctmConfig.connect}
                      onChange={(e) =>
                        setCtmConfig((prev) => ({ ...prev, connect: e.target.value as CtmConnectMode }))
                      }
                      className="h-7 px-2 text-[11px] bg-[var(--bg-elevated)] border border-[var(--border)] rounded-[2px]"
                    >
                      <option value="block">block</option>
                      <option value="tile">tile</option>
                      <option value="material">material</option>
                    </select>
                  </label>

                  {ctmConfig.method === 'random' && (
                    <label className="flex flex-col gap-1">
                      <span className="inspector-heading">Tiles</span>
                      <input
                        type="number"
                        min={2}
                        max={16}
                        value={ctmConfig.tileCount}
                        onChange={(e) =>
                          setCtmConfig((prev) => ({ ...prev, tileCount: Math.max(2, Math.min(16, Number(e.target.value))) }))
                        }
                        className="w-16 h-7 px-2 font-mono-tech text-xs bg-[var(--bg-elevated)] border border-[var(--border)] rounded-[2px]"
                      />
                    </label>
                  )}

                  {ctmConfig.method === 'repeat' && (
                    <>
                      <label className="flex flex-col gap-1">
                        <span className="inspector-heading">Width</span>
                        <input
                          type="number"
                          min={1}
                          max={8}
                          value={ctmConfig.repeatWidth ?? 2}
                          onChange={(e) =>
                            setCtmConfig((prev) => ({ ...prev, repeatWidth: Math.max(1, Math.min(8, Number(e.target.value))) }))
                          }
                          className="w-14 h-7 px-2 font-mono-tech text-xs bg-[var(--bg-elevated)] border border-[var(--border)] rounded-[2px]"
                        />
                      </label>
                      <label className="flex flex-col gap-1">
                        <span className="inspector-heading">Height</span>
                        <input
                          type="number"
                          min={1}
                          max={8}
                          value={ctmConfig.repeatHeight ?? 2}
                          onChange={(e) =>
                            setCtmConfig((prev) => ({ ...prev, repeatHeight: Math.max(1, Math.min(8, Number(e.target.value))) }))
                          }
                          className="w-14 h-7 px-2 font-mono-tech text-xs bg-[var(--bg-elevated)] border border-[var(--border)] rounded-[2px]"
                        />
                      </label>
                    </>
                  )}

                  <label className="flex flex-col gap-1 flex-1 min-w-[120px]">
                    <span className="inspector-heading">Biomes (optional)</span>
                    <input
                      type="text"
                      value={ctmConfig.biomes ?? ''}
                      onChange={(e) => setCtmConfig((prev) => ({ ...prev, biomes: e.target.value }))}
                      placeholder="plains forest"
                      className="h-7 px-2 font-mono-tech text-[11px] bg-[var(--bg-elevated)] border border-[var(--border)] rounded-[2px]"
                    />
                  </label>

                  <div className="flex items-center gap-1.5 ml-auto">
                    <ToolButton size="xs" onClick={() => void handleAutoDeriveFromBase()}>
                      Auto-Derive All from Base
                    </ToolButton>
                    <ToolButton size="xs" variant="primary" onClick={() => void handleSaveCtmProperties()}>
                      <PixelIcon name="save" size={16} />
                      Save .properties
                    </ToolButton>
                  </div>
                </section>

                {/* Auto-Generate 47 from Compact 5 Helper */}
                {(ctmConfig.method === 'ctm' || ctmConfig.method === 'ctm_compact') && (
                  <div className="px-3 py-2 bg-[var(--bg-panel)] border border-[var(--border)] flex flex-wrap items-center justify-between gap-2 text-[10px]">
                    <span className="text-[var(--text-secondary)]">
                      Paint 5 compact tiles (<span className="font-mono-tech">0.png–4.png</span>), then expand cleanly into all 47 OptiFine/Continuity tiles in one click.
                    </span>
                    <ToolButton size="xs" variant="primary" onClick={() => void handleGenerate47FromCompact5()}>
                      <PixelIcon name="sparkles" size={16} />
                      Auto-Generate 47 from 5 Compact
                    </ToolButton>
                  </div>
                )}

                {/* Tile Slot Grid + Live 5×5 Tester */}
                <div className="grid grid-cols-1 xl:grid-cols-[1fr_260px] gap-4">
                  <section className="p-3 bg-[var(--bg-panel)] border border-[var(--border)] flex flex-col gap-3">
                    <div className="flex items-center justify-between">
                      <span className="inspector-heading">
                        Tile Slots ({ctmExpectedCount}) — Selected: #{selectedTileIdx}
                      </span>
                      <div className="flex items-center gap-1">
                        <ToolButton size="xs" onClick={() => void handleOpenTileInPixelStudio(selectedTileIdx)}>
                          <PixelIcon name="pencil" size={16} />
                          Pixel Studio
                        </ToolButton>
                        <ToolButton size="xs" onClick={() => tileUploadRef.current?.click()}>
                          <PixelIcon name="upload" size={16} />
                          Import PNG
                        </ToolButton>
                        <ToolButton size="xs" onClick={() => void handleCloneSingleTile(selectedTileIdx)}>
                          Clone Base
                        </ToolButton>
                      </div>
                    </div>

                    <div
                      className={`grid gap-1.5 ${
                        ctmConfig.method === 'ctm'
                          ? 'grid-cols-6 sm:grid-cols-8 md:grid-cols-12'
                          : ctmConfig.method === 'ctm_compact'
                            ? 'grid-cols-5'
                            : 'grid-cols-4'
                      }`}
                    >
                      {Array.from({ length: ctmExpectedCount }).map((_, idx) => {
                        const tile = ctmTiles[idx];
                        const isSel = selectedTileIdx === idx;
                        const label =
                          ctmConfig.method === 'ctm_compact'
                            ? CTM_COMPACT_LABELS[idx]?.label ?? `${idx}`
                            : ctmConfig.method === 'ctm'
                              ? `#${idx}: ${CTM_47_LABELS[idx] ?? ''}`
                              : ctmConfig.method === 'horizontal' || ctmConfig.method === 'vertical'
                                ? CTM_HV_LABELS[ctmConfig.method][idx] ?? `${idx}`
                                : `Tile #${idx}`;
                        return (
                          <button
                            key={idx}
                            type="button"
                            onClick={() => setSelectedTileIdx(idx)}
                            title={label}
                            className={`aspect-square relative border bg-[#0e0e10] flex items-center justify-center overflow-hidden cursor-pointer ${
                              isSel
                                ? 'border-[var(--accent)] ring-1 ring-[var(--accent)]'
                                : 'border-[var(--border)] hover:border-[var(--border-strong)]'
                            }`}
                          >
                            {tile ? (
                              <img src={tile.url} alt="" className="w-full h-full pixelated" />
                            ) : ctmConfig.method === 'ctm_compact' ? (
                              <CompactDiagramOverlay index={idx} />
                            ) : (
                              <span className="font-mono-tech text-[9px] text-[var(--text-muted)]">
                                {idx}
                              </span>
                            )}
                            <span className="absolute bottom-0 right-0 px-0.5 bg-black/75 font-mono-tech text-[8px] text-[#f4f4f5]">
                              {idx}
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    {ctmConfig.method === 'ctm_compact' && CTM_COMPACT_LABELS[selectedTileIdx] && (
                      <div className="text-[10px] text-[var(--text-muted)]">
                        <strong>{CTM_COMPACT_LABELS[selectedTileIdx].label}:</strong>{' '}
                        {CTM_COMPACT_LABELS[selectedTileIdx].description}
                      </div>
                    )}

                    {ctmConfig.method === 'random' && (
                      <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[var(--border)]">
                        <span className="font-mono-tech text-[9px] text-[var(--text-muted)]">WEIGHTS:</span>
                        {Array.from({ length: ctmExpectedCount }).map((_, idx) => (
                          <label key={idx} className="flex items-center gap-1 text-[10px] font-mono-tech">
                            #{idx}
                            <input
                              type="number"
                              min={1}
                              value={ctmConfig.weights?.[idx] ?? 1}
                              onChange={(e) => {
                                const next = Array.from({ length: ctmExpectedCount }, (_, k) =>
                                  k === idx ? Math.max(1, Number(e.target.value)) : (ctmConfig.weights?.[k] ?? 1)
                                );
                                setCtmConfig((prev) => ({ ...prev, weights: next }));
                              }}
                              className="w-11 h-5 px-1 bg-[var(--bg-elevated)] border border-[var(--border)] rounded-[2px]"
                            />
                          </label>
                        ))}
                      </div>
                    )}
                  </section>

                  {/* Live 5×5 Interactive CTM Grid Tester */}
                  <section className="p-3 bg-[var(--bg-panel)] border border-[var(--border)] flex flex-col gap-2.5 self-start">
                    <span className="inspector-heading">5×5 Live CTM Tester</span>
                    <canvas
                      ref={gridCanvasRef}
                      onContextMenu={(e) => e.preventDefault()}
                      onMouseDown={(e) => {
                        const rect = e.currentTarget.getBoundingClientRect();
                        const x = Math.floor(((e.clientX - rect.left) / rect.width) * 5);
                        const y = Math.floor(((e.clientY - rect.top) / rect.height) * 5);
                        if (x < 0 || x >= 5 || y < 0 || y >= 5) return;
                        const place = e.button !== 2;
                        setCtmGrid((prev) =>
                          prev.map((row, ry) =>
                            ry === y ? row.map((v, rx) => (rx === x ? place : v)) : row
                          )
                        );
                      }}
                      className="w-full aspect-square border border-[var(--border)] pixelated cursor-pointer"
                    />
                    <div className="text-[9px] font-mono-tech text-[var(--text-muted)]">
                      Left-click: Place · Right-click: Remove
                    </div>
                    <div className="grid grid-cols-2 gap-1">
                      <ToolButton
                        size="xs"
                        onClick={() =>
                          setCtmGrid([
                            [true, true, true, true, true],
                            [true, false, false, false, true],
                            [true, false, true, false, true],
                            [true, false, false, false, true],
                            [true, true, true, true, true],
                          ])
                        }
                      >
                        Hollow
                      </ToolButton>
                      <ToolButton
                        size="xs"
                        onClick={() =>
                          setCtmGrid([
                            [false, false, true, false, false],
                            [false, false, true, false, false],
                            [true, true, true, true, true],
                            [false, false, true, false, false],
                            [false, false, true, false, false],
                          ])
                        }
                      >
                        Plus
                      </ToolButton>
                      <ToolButton
                        size="xs"
                        onClick={() => setCtmGrid(Array.from({ length: 5 }, () => Array(5).fill(true)))}
                      >
                        Full 5×5
                      </ToolButton>
                      <ToolButton
                        size="xs"
                        onClick={() => setCtmGrid(Array.from({ length: 5 }, () => Array(5).fill(false)))}
                      >
                        Clear
                      </ToolButton>
                    </div>
                  </section>
                </div>
              </div>
            </div>
          )}

          {/* ---------------- TAB 2: RANDOM & NAMETAG MOBS ---------------- */}
          {tab === 'mobs' && (
            <div className="flex-1 min-h-0 flex overflow-hidden">
              <aside className="w-[236px] shrink-0 bg-[var(--bg-panel)] border-r border-[var(--border)] flex flex-col">
                <div className="p-2 border-b border-[var(--border)]">
                  <input
                    type="text"
                    value={mobSearch}
                    onChange={(e) => setMobSearch(e.target.value)}
                    placeholder="Filter entity textures..."
                    className="w-full h-6 px-2 text-[10px] bg-[var(--bg-canvas)] border border-[var(--border)] rounded-[2px] outline-none focus:border-[var(--accent)]"
                  />
                </div>
                <div className="flex-1 overflow-y-auto divide-y divide-[var(--border)]/40">
                  {filteredMobs.length === 0 ? (
                    <div className="p-3 text-[10px] text-[var(--text-muted)]">
                      No entity textures loaded.
                    </div>
                  ) : (
                    filteredMobs.map((p) => {
                      const label = p.replace('assets/minecraft/textures/entity/', '').replace(/\.png$/i, '');
                      return (
                        <button
                          key={p}
                          type="button"
                          onClick={() => setSelectedMobPath(p)}
                          className={`w-full px-2.5 py-1.5 text-left font-mono-tech text-[10px] truncate cursor-pointer ${
                            selectedMobPath === p
                              ? 'bg-[var(--accent-muted)] text-[var(--accent)]'
                              : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                          }`}
                        >
                          {label}
                        </button>
                      );
                    })
                  )}
                </div>
              </aside>

              <div className="flex-1 min-w-0 overflow-y-auto p-4 bg-[var(--bg-canvas)] flex flex-col gap-3">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[var(--border)]">
                  <div>
                    <div className="text-xs font-semibold text-[var(--text-primary)] font-mono-tech">
                      {selectedMobPath || 'Select an entity'}
                    </div>
                    {mobPaths && (
                      <div className="text-[10px] font-mono-tech text-[var(--text-muted)]">
                        Output: {mobPaths.modernPropsPath}
                      </div>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <ToggleSwitch
                      checked={mirrorLegacyMob}
                      onChange={setMirrorLegacyMob}
                      label="Mirror optifine/mob/"
                    />
                    <ToolButton size="xs" onClick={() => void handleAddMobVariant()} disabled={!mobPaths}>
                      <PixelIcon name="plus" size={16} />
                      Add Variant
                    </ToolButton>
                    <ToolButton size="xs" variant="primary" onClick={() => void handleSaveMobVariants()} disabled={!mobPaths}>
                      <PixelIcon name="save" size={16} />
                      Save Rules
                    </ToolButton>
                  </div>
                </div>

                {mobRules.length === 0 ? (
                  <div className="p-4 bg-[var(--bg-panel)] border border-[var(--border)] text-[11px] text-[var(--text-muted)]">
                    No variant rules yet for this mob. Click <strong>+ Add Variant</strong> to duplicate the base texture as{' '}
                    <span className="font-mono-tech">{mobPaths?.stem}2.png</span> and configure spawn weights or nametag triggers (e.g. <span className="font-mono-tech">Toast</span>).
                  </div>
                ) : (
                  mobRules.map((rule, idx) => {
                    const pct = Math.round((Math.max(0, rule.weight) / totalMobWeight) * 100);
                    const vp = mobPaths ? `${mobPaths.modernDir}/${mobPaths.stem}${rule.textureIndex}.png` : '';
                    const thumb = mobVariantUrls[rule.textureIndex];
                    return (
                      <div
                        key={rule.id}
                        className="p-3 bg-[var(--bg-panel)] border border-[var(--border)] flex flex-col gap-3"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <div className="w-10 h-10 bg-[#0e0e10] border border-[var(--border)] flex items-center justify-center overflow-hidden">
                              {thumb ? (
                                <img src={thumb} alt="" className="max-w-full max-h-full pixelated" />
                              ) : (
                                <span className="font-mono-tech text-[9px] text-[var(--text-muted)]">
                                  #{rule.textureIndex}
                                </span>
                              )}
                            </div>
                            <div>
                              <div className="font-mono-tech text-[11px] font-semibold text-[var(--text-primary)]">
                                Rule #{idx + 1} → {mobPaths?.stem}{rule.textureIndex}.png
                              </div>
                              <div className="flex items-center gap-2 mt-0.5">
                                <div className="w-24 h-1.5 bg-[var(--bg-elevated)] overflow-hidden">
                                  <div
                                    className="h-full bg-[var(--accent)]"
                                    style={{ width: `${pct}%` }}
                                  />
                                </div>
                                <span className="font-mono-tech text-[9px] text-[var(--text-muted)]">
                                  {pct}% weight
                                </span>
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-1">
                            <ToolButton
                              size="xs"
                              onClick={() => {
                                setMobUploadTargetIdx(rule.textureIndex);
                                mobUploadRef.current?.click();
                              }}
                            >
                              Import PNG
                            </ToolButton>
                            {vp && (
                              <ToolButton size="xs" onClick={() => setActivePath(vp)}>
                                <PixelIcon name="pencil" size={16} />
                                Pixel Studio
                              </ToolButton>
                            )}
                            <ToolButton
                              size="xs"
                              variant="danger"
                              onClick={() => setMobRules((prev) => prev.filter((_, i) => i !== idx))}
                            >
                              <PixelIcon name="trash" size={16} />
                            </ToolButton>
                          </div>
                        </div>

                        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                          <label className="flex flex-col gap-1">
                            <span className="inspector-heading">Weight</span>
                            <input
                              type="number"
                              min={1}
                              value={rule.weight}
                              onChange={(e) =>
                                setMobRules((prev) =>
                                  prev.map((r, i) =>
                                    i === idx ? { ...r, weight: Math.max(1, Number(e.target.value)) } : r
                                  )
                                )
                              }
                              className="h-6 px-2 font-mono-tech text-[11px] bg-[var(--bg-elevated)] border border-[var(--border)] rounded-[2px]"
                            />
                          </label>

                          <label className="flex flex-col gap-1">
                            <span className="inspector-heading">Nametag Match</span>
                            <select
                              value={rule.nameMode}
                              onChange={(e) =>
                                setMobRules((prev) =>
                                  prev.map((r, i) =>
                                    i === idx ? { ...r, nameMode: e.target.value as NametagMatchMode } : r
                                  )
                                )
                              }
                              className="h-6 px-1.5 text-[10px] bg-[var(--bg-elevated)] border border-[var(--border)] rounded-[2px]"
                            >
                              <option value="exact">Exact</option>
                              <option value="contains">Contains</option>
                              <option value="regex">Regex</option>
                            </select>
                          </label>

                          <label className="flex flex-col gap-1 col-span-2 sm:col-span-2">
                            <span className="inspector-heading">Nametag (name)</span>
                            <input
                              type="text"
                              value={rule.namePattern}
                              onChange={(e) =>
                                setMobRules((prev) =>
                                  prev.map((r, i) => (i === idx ? { ...r, namePattern: e.target.value } : r))
                                )
                              }
                              placeholder="Toast, Charged..."
                              className="h-6 px-2 font-mono-tech text-[11px] bg-[var(--bg-elevated)] border border-[var(--border)] rounded-[2px]"
                            />
                          </label>

                          <label className="flex flex-col gap-1">
                            <span className="inspector-heading">Age</span>
                            <select
                              value={rule.baby}
                              onChange={(e) =>
                                setMobRules((prev) =>
                                  prev.map((r, i) =>
                                    i === idx ? { ...r, baby: e.target.value as 'any' | 'adult' | 'baby' } : r
                                  )
                                )
                              }
                              className="h-6 px-1.5 text-[10px] bg-[var(--bg-elevated)] border border-[var(--border)] rounded-[2px]"
                            >
                              <option value="any">Any</option>
                              <option value="adult">Adult Only</option>
                              <option value="baby">Baby Only</option>
                            </select>
                          </label>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                          <label className="flex flex-col gap-1">
                            <span className="inspector-heading">Biomes</span>
                            <input
                              type="text"
                              value={rule.biomes}
                              onChange={(e) =>
                                setMobRules((prev) =>
                                  prev.map((r, i) => (i === idx ? { ...r, biomes: e.target.value } : r))
                                )
                              }
                              placeholder="taiga snowy_plains"
                              className="h-6 px-2 font-mono-tech text-[11px] bg-[var(--bg-elevated)] border border-[var(--border)] rounded-[2px]"
                            />
                          </label>
                          <label className="flex flex-col gap-1">
                            <span className="inspector-heading">Min Y</span>
                            <input
                              type="number"
                              value={rule.minY}
                              onChange={(e) =>
                                setMobRules((prev) =>
                                  prev.map((r, i) => (i === idx ? { ...r, minY: e.target.value } : r))
                                )
                              }
                              placeholder="-64"
                              className="h-6 px-2 font-mono-tech text-[11px] bg-[var(--bg-elevated)] border border-[var(--border)] rounded-[2px]"
                            />
                          </label>
                          <label className="flex flex-col gap-1">
                            <span className="inspector-heading">Max Y</span>
                            <input
                              type="number"
                              value={rule.maxY}
                              onChange={(e) =>
                                setMobRules((prev) =>
                                  prev.map((r, i) => (i === idx ? { ...r, maxY: e.target.value } : r))
                                )
                              }
                              placeholder="320"
                              className="h-6 px-2 font-mono-tech text-[11px] bg-[var(--bg-elevated)] border border-[var(--border)] rounded-[2px]"
                            />
                          </label>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}

          {/* ---------------- TAB 3: STANDALONE EMISSIVE (_e.png) ---------------- */}
          {tab === 'emissive' && (
            <div className="flex-1 min-h-0 flex overflow-hidden">
              <aside className="w-[216px] shrink-0 bg-[var(--bg-panel)] border-r border-[var(--border)] flex flex-col">
                <div className="p-2 border-b border-[var(--border)]">
                  <input
                    type="text"
                    value={emSearch}
                    onChange={(e) => setEmSearch(e.target.value)}
                    placeholder="Filter block/item/mob..."
                    className="w-full h-6 px-2 text-[10px] bg-[var(--bg-canvas)] border border-[var(--border)] rounded-[2px] outline-none focus:border-[var(--accent)]"
                  />
                </div>
                <div className="flex-1 overflow-y-auto divide-y divide-[var(--border)]/40">
                  {filteredEmTextures.map((p) => {
                    const label = p.replace('assets/minecraft/textures/', '').replace(/\.png$/i, '');
                    return (
                      <button
                        key={p}
                        type="button"
                        onClick={() => setEmTargetPath(p)}
                        className={`w-full px-2.5 py-1.5 text-left font-mono-tech text-[10px] truncate cursor-pointer ${
                          emTargetPath === p
                            ? 'bg-[var(--accent-muted)] text-[var(--accent)]'
                            : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                        }`}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
              </aside>

              <div className="flex-1 min-w-0 flex flex-col overflow-hidden bg-[var(--bg-canvas)]">
                {/* emissive.properties strip */}
                <div className="px-3 py-1.5 shrink-0 flex items-center justify-between gap-2 bg-[var(--bg-panel)] border-b border-[var(--border)] text-[10px]">
                  <span className="font-mono-tech text-[var(--text-secondary)]">
                    {hasEmissiveProps
                      ? 'emissive.properties ready (suffix.emissive=_e)'
                      : 'emissive.properties missing — will auto-create on Save'}
                  </span>
                  {!hasEmissiveProps && (
                    <ToolButton
                      size="xs"
                      onClick={async () => {
                        await saveAssetEdit(EMISSIVE_PROPERTIES_PATH, DEFAULT_EMISSIVE_PROPERTIES, {
                          mimeType: 'text/plain',
                        });
                        pushToast('Created assets/minecraft/optifine/emissive.properties.', 'success');
                      }}
                    >
                      Auto-Create Now
                    </ToolButton>
                  )}
                </div>

                {/* Painting Toolbar */}
                <div className="px-3 py-1.5 shrink-0 flex flex-wrap items-center gap-1.5 bg-[var(--bg-elevated)] border-b border-[var(--border)]">
                  <ToolButton size="xs" active={emTool === 'brush'} onClick={() => setEmTool('brush')}>
                    <PixelIcon name="pencil" size={16} />
                    Brush
                  </ToolButton>
                  <ToolButton size="xs" active={emTool === 'eraser'} onClick={() => setEmTool('eraser')}>
                    <PixelIcon name="eraser" size={16} />
                    Eraser
                  </ToolButton>
                  <ToolButton size="xs" active={emTool === 'pick'} onClick={() => setEmTool('pick')}>
                    <PixelIcon name="pipette" size={16} />
                    Pick Base
                  </ToolButton>
                  <input
                    type="color"
                    value={emColor}
                    onChange={(e) => setEmColor(e.target.value)}
                    className="w-6 h-6 bg-transparent border border-[var(--border)] rounded-[2px] cursor-pointer"
                  />
                  <select
                    value={emBrushSize}
                    onChange={(e) => setEmBrushSize(Number(e.target.value) as 1 | 2 | 3)}
                    className="h-6 px-1 font-mono-tech text-[10px] bg-[var(--bg-panel)] border border-[var(--border)] rounded-[2px]"
                  >
                    <option value={1}>1px</option>
                    <option value={2}>2px</option>
                    <option value={3}>3px</option>
                  </select>
                  <span className="w-px h-4 bg-[var(--border)] mx-0.5" />
                  <span className="font-mono-tech text-[9px] text-[var(--text-muted)]">LUM≥{emThreshold}%</span>
                  <input
                    type="range"
                    min={10}
                    max={98}
                    value={emThreshold}
                    onChange={(e) => setEmThreshold(Number(e.target.value))}
                    className="studio-slider w-20"
                  />
                  <ToolButton size="xs" onClick={handleAutoExtractEmissive}>
                    Auto-Extract Brightest
                  </ToolButton>
                  <div className="ml-auto flex items-center gap-1">
                    <ToolButton
                      size="xs"
                      disabled={emUndoStack.length === 0}
                      onClick={() => {
                        const prev = emUndoStack[emUndoStack.length - 1];
                        if (!prev) return;
                        setEmRgba(prev);
                        setEmUndoStack((s) => s.slice(0, -1));
                      }}
                    >
                      <PixelIcon name="undo" size={16} />
                    </ToolButton>
                    <ToolButton
                      size="xs"
                      onClick={() => {
                        if (!emBaseEntry || !emRgba) return;
                        setEmUndoStack((prev) => [...prev.slice(-19), new Uint8ClampedArray(emRgba)]);
                        setEmRgba(new Uint8ClampedArray(emBaseEntry.width * emBaseEntry.height * 4));
                      }}
                    >
                      Clear
                    </ToolButton>
                    <ToolButton size="xs" variant="primary" onClick={() => void handleSaveEmissive()}>
                      <PixelIcon name="save" size={16} />
                      Save _e.png
                    </ToolButton>
                  </div>
                </div>

                {/* Split: 2D Dimmed Base + Emissive Canvas | Pitch-Black 3D Preview */}
                <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-[1fr_280px] gap-3 p-3 overflow-hidden">
                  <div className="flex flex-col items-center justify-center bg-[#0b0b0d] border border-[var(--border)] p-3 gap-2 overflow-auto">
                    {!emBaseEntry ? (
                      <div className="text-xs text-[var(--text-muted)]">
                        Select a loaded texture to paint its standalone <span className="font-mono-tech">_e.png</span> emissive overlay.
                      </div>
                    ) : (
                      <>
                        <div
                          className="relative border border-[var(--border-strong)] bg-[#050507]"
                          style={{
                            width: 'min(360px, 100%)',
                            aspectRatio: `${emBaseEntry.width} / ${emBaseEntry.height}`,
                          }}
                        >
                          <img
                            src={emBaseEntry.url}
                            alt=""
                            className="absolute inset-0 w-full h-full pixelated pointer-events-none"
                            style={{ opacity: emBaseDim / 100 }}
                          />
                          <canvas
                            ref={emCanvasRef}
                            onPointerDown={(e) => handleEmPointer(e, true)}
                            onPointerMove={(e) => handleEmPointer(e, false)}
                            onPointerUp={() => {
                              emPaintingRef.current = false;
                            }}
                            onPointerCancel={() => {
                              emPaintingRef.current = false;
                            }}
                            className="absolute inset-0 w-full h-full pixelated cursor-crosshair"
                          />
                        </div>
                        <div className="flex items-center gap-2 text-[10px] font-mono-tech text-[var(--text-muted)]">
                          <span>BASE DIM</span>
                          <input
                            type="range"
                            min={0}
                            max={100}
                            value={emBaseDim}
                            onChange={(e) => setEmBaseDim(Number(e.target.value))}
                            className="studio-slider w-24"
                          />
                          <span>{emBaseDim}%</span>
                        </div>
                      </>
                    )}
                  </div>

                  <Emissive3DPreview
                    assetPath={emTargetPath}
                    baseCanvas={emBaseEntry?.canvas ?? null}
                    emissiveCanvas={emCanvasSnap}
                  />
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Live Side-by-Side .properties Inspector */}
        {showPropsPane && (
          <aside className="w-[290px] shrink-0 bg-[var(--bg-panel)] border-l border-[var(--border)] flex flex-col">
            <div className="h-8 px-2.5 border-b border-[var(--border)] flex items-center justify-between gap-1">
              <span className="font-mono-tech text-[10px] text-[var(--text-secondary)] truncate">
                {activePropsDisplay.path.split('/').pop()}
              </span>
              <ToolButton
                size="xs"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(activePropsDisplay.content);
                    pushToast('Copied .properties content.', 'success');
                  } catch {
                    pushToast('Failed to copy .properties.', 'error');
                  }
                }}
              >
                <PixelIcon name="copy" size={16} />
                Copy
              </ToolButton>
            </div>
            <pre className="flex-1 overflow-auto p-3 font-mono-tech text-[11px] leading-relaxed text-[var(--text-primary)] whitespace-pre-wrap break-all">
              {activePropsDisplay.content || '# Add a rule or tile to generate .properties'}
            </pre>
          </aside>
        )}
      </div>
    </div>
  );
};
