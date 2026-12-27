import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useProject } from '../../../state/ProjectContext';
import { useMediaBin } from '../../../state/MediaBinContext';
import { hasMediaBinDrag, parseMediaBinDrag } from '../../../core/mediaBin';
import { useEditorDirtyGuard } from '../../../core/useEditorDirtyGuard';
import { useResizableSplit } from '../../../core/useResizableSplit';
import {
  allocateNextPuaCodepoint,
  allocatePuaBlock,
  buildGridCharsRows,
  buildTellrawCommand,
  collectUsedCodepoints,
  extractBitmapGlyphEntries,
  formatCodepointEscape,
  formatCodepointHex,
  isBitmapProvider,
  isSpaceProvider,
  isTtfProvider,
  parseHexCodepoint,
  resolveFontTextureAssetPath,
  resolveFontTtfAssetPath,
  sanitizeFontFileSlug,
  validateFontJson,
  type BitmapFontProvider,
  type BitmapGlyphEntry,
  type FontProvider,
  type MinecraftFontJson,
  type SpaceFontProvider,
  type TtfFontProvider,
} from '../../../core/fontStudio';
import { MC_COLOR_CODES, MC_FORMAT_CODES, parseMinecraftText } from '../../../core/minecraftText';
import { decodePngRgba, encodePngRgba } from '../../../core/pngCodec';
import { PixelIcon } from '../../ui/PixelIcon';
import { ToolButton } from '../../ui/ToolButton';
import { PrecisionSlider } from '../../ui/PrecisionSlider';
import { PixelizeModal } from '../texture/PixelizeModal';

type StudioTab = 'bitmap' | 'ttf-space' | 'raw';
type SandboxContext = 'chat' | 'tooltip' | 'sign' | 'actionbar';

const NEGATIVE_SPACE_PRESETS = [-1, -2, -4, -8, -16, -32];

interface LoadedFontBitmap {
  url: string;
  width: number;
  height: number;
  canvas: HTMLCanvasElement;
}

function makeCanvasFromImage(img: HTMLImageElement | ImageBitmap): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = Math.max(1, img.width);
  c.height = Math.max(1, img.height);
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(img, 0, 0);
  return c;
}

function canvasToPngBuffer(canvas: HTMLCanvasElement): Promise<ArrayBuffer> {
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
  return encodePngRgba(canvas.width, canvas.height, img.data);
}

function cropCellDataUrl(
  bitmap: LoadedFontBitmap,
  row: number,
  col: number,
  rows: number,
  cols: number
): string {
  if (rows <= 1 && cols <= 1) return bitmap.url;
  const cw = Math.max(1, Math.floor(bitmap.width / Math.max(1, cols)));
  const ch = Math.max(1, Math.floor(bitmap.height / Math.max(1, rows)));
  const c = document.createElement('canvas');
  c.width = cw;
  c.height = ch;
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(bitmap.canvas, col * cw, row * ch, cw, ch, 0, 0, cw, ch);
  return c.toDataURL('image/png');
}

function extractFirstCodepoint(rowStr: string | undefined, col = 0): number | null {
  if (!rowStr) return null;
  const chars = Array.from(rowStr);
  const ch = chars[col];
  if (!ch) return null;
  const cp = ch.codePointAt(0);
  return cp !== undefined ? cp : null;
}

export const FontEmojiStudio: React.FC<{ initialFontPath?: string }> = ({ initialFontPath }) => {
  const { assets, readAssetData, saveAssetEdit, setActivePath, pushToast } = useProject();

  const fontFiles = useMemo(() => {
    const found = assets
      .filter((a) => a.path.replace(/\\/g, '/').toLowerCase().includes('/font/') && a.path.toLowerCase().endsWith('.json'))
      .map((a) => a.path);
    const set = new Set(found);
    set.add('assets/minecraft/font/default.json');
    if (initialFontPath) set.add(initialFontPath);
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [assets, initialFontPath]);

  const assetPathSet = useMemo(
    () => new Set(assets.map((a) => a.path.replace(/\\/g, '/').toLowerCase())),
    [assets]
  );

  const availableTextures = useMemo(
    () =>
      assets
        .filter((a) => a.tags.mediaType === 'texture' && a.path.includes('/textures/'))
        .map((a) => `minecraft:${a.path.replace(/^assets\/minecraft\/textures\//, '')}`),
    [assets]
  );

  const [fontPath, setFontPath] = useState<string>(
    initialFontPath ?? 'assets/minecraft/font/default.json'
  );
  const [fontData, setFontData] = useState<MinecraftFontJson>({ providers: [] });
  const [rawText, setRawText] = useState('{\n  "providers": []\n}');
  const [tab, setTab] = useState<StudioTab>('bitmap');
  const [selectedProviderIdx, setSelectedProviderIdx] = useState<number>(-1);
  const [selectedGridCell, setSelectedGridCell] = useState<{ row: number; col: number }>({
    row: 0,
    col: 0,
  });
  const [manualHexInput, setManualHexInput] = useState('');
  const [newFontName, setNewFontName] = useState('');
  const [showNewFontForm, setShowNewFontForm] = useState(false);
  const [blankGlyphSize, setBlankGlyphSize] = useState<16 | 32>(16);

  // Bitmap image cache for live preview & alignment overlay
  const [bitmapCache, setBitmapCache] = useState<Record<string, LoadedFontBitmap>>({});
  const loadedUrlsRef = useRef<string[]>([]);

  // Live TTF FontFace registry
  const [ttfFontFamilies, setTtfFontFamilies] = useState<Record<number, string>>({});
  const [ttfSpecimen, setTtfSpecimen] = useState('The quick brown fox jumps over 1234567890');
  const [ttfDragging, setTtfDragging] = useState(false);

  // Pixelize modal state
  const [pixelizeSource, setPixelizeSource] = useState<{
    canvas: HTMLCanvasElement;
    targetPath: string;
    suggestedSize: number;
  } | null>(null);

  // Live Sandbox state
  const [sandboxCtx, setSandboxCtx] = useState<SandboxContext>('chat');
  const [sandboxText, setSandboxText] = useState('§6[VIP] §fWelcome to §aPackItUp§f!');
  const [sandboxTitle, setSandboxTitle] = useState('§eVictory!');
  const [sandboxSubtitle, setSandboxSubtitle] = useState('§fCheck your new font');
  const [showValidationPopover, setShowValidationPopover] = useState(false);

  const savedSnapRef = useRef<string>('{\n  "providers": []\n}');
  const imageInputRef = useRef<HTMLInputElement>(null);
  const ttfInputRef = useRef<HTMLInputElement>(null);

  const sandboxSplit = useResizableSplit({
    initial: 224,
    min: 140,
    max: 380,
    axis: 'y',
    invert: true,
    storageKey: 'packitup:split:font-sandbox',
  });

  // Sync if caller switches initialFontPath
  useEffect(() => {
    if (initialFontPath && initialFontPath !== fontPath) {
      setFontPath(initialFontPath);
    }
  }, [initialFontPath]);

  // Load selected font JSON
  useEffect(() => {
    let cancelled = false;
    void readAssetData(fontPath).then((bin) => {
      if (cancelled) return;
      if (!bin) {
        const empty: MinecraftFontJson = { providers: [] };
        const pretty = JSON.stringify(empty, null, 2);
        setFontData(empty);
        setRawText(pretty);
        savedSnapRef.current = pretty;
        setSelectedProviderIdx(-1);
        return;
      }
      const text = new TextDecoder().decode(bin.data);
      setRawText(text);
      try {
        const parsed = JSON.parse(text) as MinecraftFontJson;
        const normalized: MinecraftFontJson = {
          providers: Array.isArray(parsed.providers) ? parsed.providers : [],
        };
        const pretty = JSON.stringify(normalized, null, 2);
        savedSnapRef.current = pretty;
        setFontData(normalized);
        const firstBitmap = normalized.providers.findIndex((p) => p.type === 'bitmap');
        setSelectedProviderIdx(firstBitmap >= 0 ? firstBitmap : normalized.providers.length > 0 ? 0 : -1);
      } catch {
        savedSnapRef.current = text;
        setTab('raw');
      }
    });
    return () => {
      cancelled = true;
    };
  }, [fontPath, readAssetData]);

  // Load referenced bitmap PNG textures into offscreen canvases & object URLs
  useEffect(() => {
    const texPaths = new Set<string>();
    for (const p of fontData.providers) {
      if (isBitmapProvider(p) && p.file) {
        texPaths.add(resolveFontTextureAssetPath(p.file));
      }
    }

    let cancelled = false;
    const loadMissing = async () => {
      const additions: Record<string, LoadedFontBitmap> = {};
      for (const texPath of texPaths) {
        if (!texPath || bitmapCache[texPath]) continue;
        const bin = await readAssetData(texPath);
        if (!bin || cancelled) continue;
        const dec = await decodePngRgba(bin.data);
        if (!dec || cancelled) continue;
        const c = document.createElement('canvas');
        c.width = dec.width;
        c.height = dec.height;
        const ctx = c.getContext('2d')!;
        ctx.putImageData(new ImageData(new Uint8ClampedArray(dec.data), dec.width, dec.height), 0, 0);
        const url = URL.createObjectURL(new Blob([bin.data], { type: 'image/png' }));
        loadedUrlsRef.current.push(url);
        additions[texPath] = { url, width: dec.width, height: dec.height, canvas: c };
      }
      if (!cancelled && Object.keys(additions).length > 0) {
        setBitmapCache((prev) => ({ ...prev, ...additions }));
      }
    };
    void loadMissing();

    return () => {
      cancelled = true;
    };
  }, [fontData.providers, readAssetData]);

  useEffect(() => {
    return () => {
      for (const u of loadedUrlsRef.current) URL.revokeObjectURL(u);
      loadedUrlsRef.current = [];
    };
  }, []);

  // Load live browser FontFace instances for TTF/OTF providers
  useEffect(() => {
    const faces: FontFace[] = [];
    let cancelled = false;

    const loadFaces = async () => {
      const mapping: Record<number, string> = {};
      for (let i = 0; i < fontData.providers.length; i++) {
        const p = fontData.providers[i];
        if (!isTtfProvider(p) || !p.file) continue;
        const ttfAssetPath = resolveFontTtfAssetPath(p.file);
        const bin = await readAssetData(ttfAssetPath);
        if (!bin || cancelled) continue;
        try {
          const family = `packitup-ttf-${i}-${Date.now()}`;
          const face = new FontFace(family, bin.data.slice(0));
          await face.load();
          if (cancelled) return;
          document.fonts.add(face);
          faces.push(face);
          mapping[i] = family;
        } catch {
          // Invalid or unsupported font binary; validation surfaces error cleanly
        }
      }
      if (!cancelled) setTtfFontFamilies(mapping);
    };
    void loadFaces();

    return () => {
      cancelled = true;
      for (const f of faces) {
        try {
          document.fonts.delete(f);
        } catch {
          /* ignore */
        }
      }
    };
  }, [fontData.providers, readAssetData]);

  const providers = fontData.providers ?? [];
  const bitmapEntries = useMemo(() => extractBitmapGlyphEntries(providers), [providers]);

  const spaceAdvanceMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of providers) {
      if (isSpaceProvider(p) && p.advances) {
        for (const [ch, adv] of Object.entries(p.advances)) {
          if (typeof adv === 'number' && Number.isFinite(adv)) {
            map.set(ch, adv);
          }
        }
      }
    }
    return map;
  }, [providers]);

  const activeTtfFamily = useMemo(() => {
    const first = Object.values(ttfFontFamilies)[0];
    return first ? `"${first}", monospace` : undefined;
  }, [ttfFontFamilies]);

  const bitmapGlyphByChar = useMemo(() => {
    const map = new Map<string, BitmapGlyphEntry>();
    for (const e of bitmapEntries) {
      if (!map.has(e.char)) map.set(e.char, e);
    }
    return map;
  }, [bitmapEntries]);

  const cellDataUrlCache = useMemo(() => {
    const cache = new Map<string, string>();
    for (const e of bitmapEntries) {
      const bm = bitmapCache[e.texturePath];
      if (!bm) continue;
      const key = `${e.texturePath}:${e.rows}x${e.cols}:${e.row},${e.col}`;
      if (!cache.has(key)) {
        cache.set(key, cropCellDataUrl(bm, e.row, e.col, e.rows, e.cols));
      }
    }
    return cache;
  }, [bitmapEntries, bitmapCache]);

  const currentJsonText = useMemo(
    () => (tab === 'raw' ? rawText : JSON.stringify(fontData, null, 2)),
    [tab, rawText, fontData]
  );

  const liveIssues = useMemo(
    () => validateFontJson(fontPath, currentJsonText, assetPathSet),
    [fontPath, currentJsonText, assetPathSet]
  );

  const handleSave = useCallback(async (): Promise<boolean> => {
    const out = tab === 'raw' ? rawText : JSON.stringify(fontData, null, 2);
    try {
      const parsed = JSON.parse(out) as MinecraftFontJson;
      if (!Array.isArray(parsed.providers)) {
        pushToast('Font JSON must have a top-level "providers" array.', 'error');
        return false;
      }
      const pretty = JSON.stringify(parsed, null, 2);
      await saveAssetEdit(fontPath, pretty, { mimeType: 'application/json' });
      savedSnapRef.current = pretty;
      setRawText(pretty);
      if (tab === 'raw') setFontData(parsed);
      pushToast(`Saved ${fontPath.split('/').pop()}.`, 'success');
      return true;
    } catch {
      pushToast('Invalid JSON syntax.', 'error');
      return false;
    }
  }, [tab, rawText, fontData, fontPath, saveAssetEdit, pushToast]);

  const isDirty = currentJsonText !== savedSnapRef.current;
  useEditorDirtyGuard(fontPath, isDirty, handleSave);

  const updateProvider = useCallback((idx: number, patch: Partial<FontProvider>) => {
    setFontData((prev) => ({
      providers: prev.providers.map((p, i) => (i === idx ? ({ ...p, ...patch } as FontProvider) : p)),
    }));
  }, []);

  const removeProvider = useCallback((idx: number) => {
    setFontData((prev) => {
      const next = prev.providers.filter((_, i) => i !== idx);
      setSelectedProviderIdx(next.length > 0 ? Math.min(idx, next.length - 1) : -1);
      return { providers: next };
    });
  }, []);

  const addBitmapGlyph = useCallback((cols = 1, rows = 1) => {
    setFontData((prev) => {
      const used = collectUsedCodepoints(prev);
      const cps = allocatePuaBlock(used, cols * rows);
      const chars = buildGridCharsRows(cols, rows, cps);
      const slug = cols > 1 || rows > 1 ? `sheet_${cols}x${rows}_${cps[0]?.toString(16) ?? 'e000'}` : `glyph_${cps[0]?.toString(16) ?? 'e000'}`;
      const newProv: BitmapFontProvider = {
        type: 'bitmap',
        file: `minecraft:font/custom/${slug}.png`,
        ascent: 7,
        height: 8,
        chars,
      };
      const next = [...prev.providers, newProv];
      setSelectedProviderIdx(next.length - 1);
      setSelectedGridCell({ row: 0, col: 0 });
      return { providers: next };
    });
  }, []);

  const copyToClipboard = useCallback(
    async (text: string, label: string) => {
      try {
        await navigator.clipboard.writeText(text);
        pushToast(`Copied ${label}.`, 'success');
      } catch {
        pushToast(`Failed to copy ${label}.`, 'error');
      }
    },
    [pushToast]
  );

  const activeProvider = selectedProviderIdx >= 0 ? providers[selectedProviderIdx] : undefined;
  const activeBitmap = activeProvider && isBitmapProvider(activeProvider) ? activeProvider : null;
  const activeBitmapTexPath = activeBitmap ? resolveFontTextureAssetPath(activeBitmap.file) : '';
  const activeBitmapLoaded = activeBitmapTexPath ? bitmapCache[activeBitmapTexPath] : undefined;

  const activeRows = activeBitmap?.chars?.length ?? 1;
  const activeCols = activeBitmap?.chars?.[0] ? Array.from(activeBitmap.chars[0]).length : 1;
  const clampedRow = Math.max(0, Math.min(Math.max(0, activeRows - 1), selectedGridCell.row));
  const clampedCol = Math.max(0, Math.min(Math.max(0, activeCols - 1), selectedGridCell.col));
  const activeCellCodepoint = activeBitmap
    ? extractFirstCodepoint(activeBitmap.chars?.[clampedRow], clampedCol)
    : null;

  useEffect(() => {
    if (activeCellCodepoint !== null) {
      setManualHexInput(formatCodepointHex(activeCellCodepoint));
    } else {
      setManualHexInput('');
    }
  }, [activeCellCodepoint, selectedProviderIdx, clampedRow, clampedCol]);

  const storeGlyphCanvas = useCallback(
    async (targetAssetPath: string, canvas: HTMLCanvasElement, mcFileRef: string) => {
      const buf = await canvasToPngBuffer(canvas);
      await saveAssetEdit(targetAssetPath, buf, { mimeType: 'image/png' });
      const url = URL.createObjectURL(new Blob([buf], { type: 'image/png' }));
      loadedUrlsRef.current.push(url);
      setBitmapCache((prev) => ({
        ...prev,
        [targetAssetPath]: { url, width: canvas.width, height: canvas.height, canvas },
      }));
      if (selectedProviderIdx >= 0 && activeBitmap) {
        updateProvider(selectedProviderIdx, { file: mcFileRef });
      }
      pushToast(`Saved glyph ${targetAssetPath.split('/').pop()}.`, 'success');
    },
    [saveAssetEdit, selectedProviderIdx, activeBitmap, updateProvider, pushToast]
  );

  const handleGlyphImageFile = useCallback(
    async (file: File) => {
      if (!activeBitmap) return;
      const slug = sanitizeFontFileSlug(file.name.replace(/\.[^.]+$/, ''));
      const targetTexPath =
        activeBitmap.file && activeBitmap.file.includes('/custom/')
          ? resolveFontTextureAssetPath(activeBitmap.file)
          : `assets/minecraft/textures/font/custom/${slug}.png`;
      const mcRef = `minecraft:${targetTexPath.replace(/^assets\/minecraft\/textures\//, '')}`;

      const bmp = await createImageBitmap(file);
      const canvas = makeCanvasFromImage(bmp);
      bmp.close();

      if (canvas.width > 32 || canvas.height > 32) {
        setPixelizeSource({ canvas, targetPath: targetTexPath, suggestedSize: 16 });
        if (activeBitmap.file !== mcRef) {
          updateProvider(selectedProviderIdx, { file: mcRef });
        }
        return;
      }

      await storeGlyphCanvas(targetTexPath, canvas, mcRef);
    },
    [activeBitmap, selectedProviderIdx, updateProvider, storeGlyphCanvas]
  );

  const handlePaste = useCallback(
    (e: React.ClipboardEvent) => {
      if (tab !== 'bitmap' || !activeBitmap) return;
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of Array.from(items)) {
        if (item.type.startsWith('image/')) {
          const f = item.getAsFile();
          if (f) {
            e.preventDefault();
            void handleGlyphImageFile(f);
            return;
          }
        }
      }
    },
    [tab, activeBitmap, handleGlyphImageFile]
  );

  const handleDrawInPixelStudio = useCallback(async () => {
    if (!activeBitmap) return;
    const texPath = resolveFontTextureAssetPath(activeBitmap.file || `minecraft:font/custom/glyph_${Date.now()}.png`);
    const existing = await readAssetData(texPath);
    if (!existing) {
      const blank = new Uint8ClampedArray(blankGlyphSize * blankGlyphSize * 4);
      const buf = await encodePngRgba(blankGlyphSize, blankGlyphSize, blank);
      await saveAssetEdit(texPath, buf, { mimeType: 'image/png' });
    }
    const saved = await handleSave();
    if (saved) {
      setActivePath(texPath);
    }
  }, [activeBitmap, blankGlyphSize, readAssetData, saveAssetEdit, handleSave, setActivePath]);

  const handleApplyManualCodepoint = () => {
    if (!activeBitmap || selectedProviderIdx < 0) return;
    const cp = parseHexCodepoint(manualHexInput);
    if (cp === null) {
      pushToast('Enter a valid Unicode hex (e.g. E000 or U+E000) or single character.', 'error');
      return;
    }
    const nextRows = [...(activeBitmap.chars ?? ['\uE000'])];
    const rowChars = Array.from(nextRows[clampedRow] ?? '');
    rowChars[clampedCol] = String.fromCodePoint(cp);
    nextRows[clampedRow] = rowChars.join('');
    updateProvider(selectedProviderIdx, { chars: nextRows });
  };

  const handleNextFreePua = () => {
    if (!activeBitmap || selectedProviderIdx < 0) return;
    const used = collectUsedCodepoints(fontData);
    const next = allocateNextPuaCodepoint(used);
    if (next === null) {
      pushToast('No free PUA codepoints left in U+E000..U+F8FF.', 'error');
      return;
    }
    const nextRows = [...(activeBitmap.chars ?? [''])];
    const rowChars = Array.from(nextRows[clampedRow] ?? '');
    rowChars[clampedCol] = String.fromCodePoint(next);
    nextRows[clampedRow] = rowChars.join('');
    updateProvider(selectedProviderIdx, { chars: nextRows });
  };

  const { getItemById, resolveItemBlob, pendingEditorAction, consumeEditorAction } = useMediaBin();
  const [fontDropActive, setFontDropActive] = useState(false);

  // Consume Media Bin image dispatches into the Font & Emoji Studio bitmap glyph builder
  useEffect(() => {
    if (!pendingEditorAction) return;
    const item = getItemById(pendingEditorAction.itemId);
    if (!item || item.kind !== 'image') return;
    const act = pendingEditorAction;
    consumeEditorAction(act.seq);
    void (async () => {
      if (tab !== 'bitmap' || !activeBitmap) {
        pushToast('Switch to the Bitmap Glyphs tab and select a provider first.', 'warning');
        return;
      }
      const blob = await resolveItemBlob(item);
      if (!blob) return;
      const file = new File([blob], item.originalFileName, { type: item.mimeType || 'image/png' });
      await handleGlyphImageFile(file);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingEditorAction, getItemById, resolveItemBlob, consumeEditorAction, tab]);

  const handleResizeGrid = (newCols: number, newRows: number) => {
    if (!activeBitmap || selectedProviderIdx < 0) return;
    const safeC = Math.max(1, Math.min(16, newCols));
    const safeR = Math.max(1, Math.min(16, newRows));
    const existingCps: number[] = [];
    for (const r of activeBitmap.chars ?? []) {
      for (const ch of Array.from(r)) {
        const cp = ch.codePointAt(0);
        if (cp !== undefined && cp !== 0) existingCps.push(cp);
      }
    }
    const needed = safeC * safeR;
    const used = collectUsedCodepoints(fontData);
    if (existingCps.length < needed) {
      const extra = allocatePuaBlock(used, needed - existingCps.length);
      existingCps.push(...extra);
    }
    updateProvider(selectedProviderIdx, {
      chars: buildGridCharsRows(safeC, safeR, existingCps.slice(0, needed)),
    });
    setSelectedGridCell({ row: 0, col: 0 });
  };

  const handleReallocateGridPua = () => {
    if (!activeBitmap || selectedProviderIdx < 0) return;
    // Exclude this provider's own current codepoints so re-allocation stays clean
    const otherProviders = fontData.providers.filter((_, i) => i !== selectedProviderIdx);
    const used = collectUsedCodepoints({ providers: otherProviders });
    const cps = allocatePuaBlock(used, activeCols * activeRows);
    updateProvider(selectedProviderIdx, { chars: buildGridCharsRows(activeCols, activeRows, cps) });
    pushToast(`Assigned ${cps.length} collision-free PUA codepoints.`, 'success');
  };

  const handleImportTtfFile = useCallback(
    async (file: File) => {
      const lower = file.name.toLowerCase();
      if (!lower.endsWith('.ttf') && !lower.endsWith('.otf')) {
        pushToast('Please select a .ttf or .otf font file.', 'error');
        return;
      }
      const slug = sanitizeFontFileSlug(file.name);
      const assetPath = `assets/minecraft/font/${slug}`;
      const buf = await file.arrayBuffer();
      await saveAssetEdit(assetPath, buf, {
        mimeType: lower.endsWith('.otf') ? 'font/otf' : 'font/ttf',
      });
      const newProv: TtfFontProvider = {
        type: 'ttf',
        file: `minecraft:${slug}`,
        size: 11,
        oversample: 2,
        shift: [0, 0],
        skip: '',
      };
      setFontData((prev) => ({ providers: [...prev.providers, newProv] }));
      pushToast(`Imported ${slug} and added TTF provider.`, 'success');
    },
    [saveAssetEdit, pushToast]
  );

  const ensureSpaceProviderIdx = (): number => {
    const existing = providers.findIndex((p) => isSpaceProvider(p));
    if (existing >= 0) return existing;
    return -1;
  };

  const handleAddSpaceGlyph = (advanceValue: number) => {
    setFontData((prev) => {
      const used = collectUsedCodepoints(prev);
      const cp = allocateNextPuaCodepoint(used);
      if (cp === null) return prev;
      const ch = String.fromCodePoint(cp);
      const idx = prev.providers.findIndex((p) => isSpaceProvider(p));
      if (idx < 0) {
        const sp: SpaceFontProvider = { type: 'space', advances: { [ch]: advanceValue } };
        return { providers: [...prev.providers, sp] };
      }
      const next = prev.providers.map((p, i) => {
        if (i !== idx || !isSpaceProvider(p)) return p;
        return { ...p, advances: { ...(p.advances ?? {}), [ch]: advanceValue } };
      });
      return { providers: next };
    });
  };

  const handleAddNegativeSpacePresets = () => {
    setFontData((prev) => {
      const used = collectUsedCodepoints(prev);
      const cps = allocatePuaBlock(used, NEGATIVE_SPACE_PRESETS.length);
      const additions: Record<string, number> = {};
      cps.forEach((cp, i) => {
        additions[String.fromCodePoint(cp)] = NEGATIVE_SPACE_PRESETS[i];
      });
      const idx = prev.providers.findIndex((p) => isSpaceProvider(p));
      if (idx < 0) {
        return { providers: [...prev.providers, { type: 'space', advances: additions }] };
      }
      return {
        providers: prev.providers.map((p, i) =>
          i === idx && isSpaceProvider(p)
            ? { ...p, advances: { ...(p.advances ?? {}), ...additions } }
            : p
        ),
      };
    });
    pushToast('Added negative space glyphs (-1, -2, -4, -8, -16, -32 px).', 'success');
  };

  const handleCreateNewFont = async () => {
    const raw = newFontName.trim().replace(/\.json$/i, '');
    if (!raw) return;
    const slug = sanitizeFontFileSlug(raw);
    const nextPath = `assets/minecraft/font/${slug}.json`;
    const initial = JSON.stringify({ providers: [] }, null, 2);
    await saveAssetEdit(nextPath, initial, { mimeType: 'application/json' });
    setFontPath(nextPath);
    setNewFontName('');
    setShowNewFontForm(false);
    pushToast(`Created ${slug}.json.`, 'success');
  };

  const insertIntoSandbox = (ch: string) => {
    setSandboxText((prev) => prev + ch);
  };

  // Render a single line of Minecraft text with § codes, custom bitmap glyph PNGs, space offsets, and TTF FontFace
  const renderRichMcLine = (line: string, scale = 2, defaultColor = '#ffffff') => {
    const spans = parseMinecraftText(line, defaultColor);
    if (spans.length === 0) return <span>&nbsp;</span>;
    return spans.map((span, sIdx) => {
      const chars = Array.from(span.text);
      return (
        <span
          key={sIdx}
          className={span.obfuscated ? 'mc-obfuscated' : undefined}
          style={{
            color: span.color,
            fontWeight: span.bold ? 700 : 400,
            fontStyle: span.italic ? 'italic' : 'normal',
            textDecoration:
              span.underline && span.strikethrough
                ? 'underline line-through'
                : span.underline
                  ? 'underline'
                  : span.strikethrough
                    ? 'line-through'
                    : 'none',
            textShadow: '1px 1px 0 rgba(0,0,0,0.65)',
            fontFamily: activeTtfFamily,
          }}
        >
          {chars.map((ch, cIdx) => {
            const spaceAdv = spaceAdvanceMap.get(ch);
            if (spaceAdv !== undefined) {
              return (
                <span
                  key={cIdx}
                  style={{
                    display: 'inline-block',
                    marginLeft: spaceAdv < 0 ? `${spaceAdv * scale}px` : undefined,
                    width: spaceAdv > 0 ? `${spaceAdv * scale}px` : 0,
                  }}
                />
              );
            }
            const glyph = bitmapGlyphByChar.get(ch);
            if (glyph) {
              const key = `${glyph.texturePath}:${glyph.rows}x${glyph.cols}:${glyph.row},${glyph.col}`;
              const dataUrl = cellDataUrlCache.get(key);
              if (dataUrl) {
                const drawH = Math.max(4, glyph.height * scale);
                const baselineShift = (glyph.ascent - 7) * scale;
                return (
                  <img
                    key={cIdx}
                    src={dataUrl}
                    alt={formatCodepointHex(glyph.codepoint)}
                    className="pixelated inline-block align-baseline"
                    style={{
                      height: `${drawH}px`,
                      width: 'auto',
                      transform: `translateY(${-baselineShift}px)`,
                      marginRight: '1px',
                    }}
                  />
                );
              }
            }
            return ch;
          })}
        </span>
      );
    });
  };

  const errorCount = liveIssues.filter((i) => i.severity === 'error').length;
  const warnCount = liveIssues.filter((i) => i.severity === 'warning').length;
  const spaceIdx = ensureSpaceProviderIdx();
  const spaceProvider = spaceIdx >= 0 ? (providers[spaceIdx] as SpaceFontProvider) : null;
  const ttfEntries = providers
    .map((p, idx) => ({ p, idx }))
    .filter((x): x is { p: TtfFontProvider; idx: number } => isTtfProvider(x.p));

  const bitmapProviderList = providers
    .map((p, idx) => ({ p, idx }))
    .filter((x): x is { p: BitmapFontProvider; idx: number } => isBitmapProvider(x.p));

  const signLines = sandboxText.split('\n').slice(0, 4);

  return (
    <div
      className={`flex-1 min-h-0 flex flex-col bg-[var(--bg-app)] ${
        fontDropActive ? 'ring-2 ring-inset ring-[var(--accent)]' : ''
      }`}
      onPaste={handlePaste}
      onDragOver={(e) => {
        if (!hasMediaBinDrag(e.dataTransfer)) return;
        e.preventDefault();
        setFontDropActive(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
        setFontDropActive(false);
      }}
      onDrop={async (e) => {
        const payload = parseMediaBinDrag(e.dataTransfer);
        if (!payload) return;
        e.preventDefault();
        setFontDropActive(false);
        const item = getItemById(payload.itemId);
        if (!item || item.kind !== 'image') {
          if (item) pushToast('Drop an image from Media Bin to import a bitmap glyph.', 'warning');
          return;
        }
        if (tab !== 'bitmap' || !activeBitmap) {
          pushToast('Switch to the Bitmap Glyphs tab and select a provider first.', 'warning');
          return;
        }
        const blob = await resolveItemBlob(item);
        if (!blob) return;
        const file = new File([blob], item.originalFileName, { type: item.mimeType || 'image/png' });
        await handleGlyphImageFile(file);
      }}
    >
      {/* Hidden File Inputs */}
      <input
        ref={imageInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) void handleGlyphImageFile(f);
        }}
      />
      <input
        ref={ttfInputRef}
        type="file"
        accept=".ttf,.otf"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) void handleImportTtfFile(f);
        }}
      />

      {/* Header Toolbar */}
      <div className="h-9 shrink-0 px-2.5 flex items-center justify-between gap-2 bg-[var(--bg-panel)] border-b border-[var(--border)]">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="text-[11px] font-semibold text-[var(--text-primary)] mr-1">
            Font &amp; Emoji Studio
          </span>
          <select
            value={fontPath}
            onChange={(e) => setFontPath(e.target.value)}
            className="h-6 px-2 font-mono-tech text-[10px] bg-[var(--bg-elevated)] border border-[var(--border)] rounded-[2px] text-[var(--text-primary)] max-w-[220px]"
          >
            {fontFiles.map((f) => (
              <option key={f} value={f}>
                {f.replace('assets/minecraft/font/', '')}
              </option>
            ))}
          </select>
          <ToolButton size="xs" onClick={() => setShowNewFontForm((v) => !v)}>
            <PixelIcon name="plus" size={16} />
            New Font
          </ToolButton>

          <span className="w-px h-4 bg-[var(--border)] mx-0.5" />

          <div className="flex items-center gap-1">
            <ToolButton size="xs" active={tab === 'bitmap'} onClick={() => setTab('bitmap')}>
              Bitmap Glyphs
            </ToolButton>
            <ToolButton size="xs" active={tab === 'ttf-space'} onClick={() => setTab('ttf-space')}>
              TTF / Space
            </ToolButton>
            <ToolButton
              size="xs"
              active={tab === 'raw'}
              onClick={() => {
                if (tab !== 'raw') setRawText(JSON.stringify(fontData, null, 2));
                else {
                  try {
                    setFontData(JSON.parse(rawText));
                  } catch {
                    pushToast('Fix JSON syntax before switching back.', 'error');
                    return;
                  }
                }
                setTab('raw');
              }}
            >
              <PixelIcon name="code" size={16} />
              Raw JSON
            </ToolButton>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0 relative">
          <button
            type="button"
            onClick={() => setShowValidationPopover((v) => !v)}
            className={`h-6 px-2 font-mono-tech text-[10px] border rounded-[2px] cursor-pointer ${
              errorCount > 0
                ? 'border-[var(--danger)]/60 bg-[var(--danger-muted)] text-[var(--danger)]'
                : warnCount > 0
                  ? 'border-[var(--accent)]/60 bg-[var(--accent-muted)] text-[var(--accent)]'
                  : 'border-[var(--border)] bg-[var(--bg-elevated)] text-[var(--status-completed)]'
            }`}
          >
            {errorCount > 0
              ? `${errorCount} ERR${warnCount > 0 ? ` · ${warnCount} WARN` : ''}`
              : warnCount > 0
                ? `${warnCount} WARN`
                : 'VALID'}
          </button>

          {showValidationPopover && liveIssues.length > 0 && (
            <div className="absolute right-0 top-8 z-30 w-80 max-h-60 overflow-y-auto bg-[#18181b] border border-[#2e2e33] p-2 flex flex-col gap-1.5">
              <div className="flex items-center justify-between">
                <span className="inspector-heading">Font Validation</span>
                <button
                  type="button"
                  onClick={() => setShowValidationPopover(false)}
                  className="text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  <PixelIcon name="close" size={16} />
                </button>
              </div>
              {liveIssues.map((iss) => (
                <div
                  key={iss.id}
                  className={`p-1.5 text-[10px] border ${
                    iss.severity === 'error'
                      ? 'border-[var(--danger)]/50 bg-[var(--danger-muted)] text-[var(--danger)]'
                      : 'border-[var(--accent)]/50 bg-[var(--accent-muted)] text-[var(--accent)]'
                  }`}
                >
                  {iss.message}
                </div>
              ))}
            </div>
          )}

          <ToolButton size="xs" variant="primary" onClick={() => void handleSave()}>
            <PixelIcon name="save" size={16} />
            {isDirty ? 'Save Font *' : 'Save Font'}
          </ToolButton>
        </div>
      </div>

      {/* Inline Create Font JSON Bar */}
      {showNewFontForm && (
        <div className="px-3 py-1.5 shrink-0 bg-[var(--bg-elevated)] border-b border-[var(--border)] flex items-center gap-2 text-[11px]">
          <span className="font-mono-tech text-[var(--text-muted)]">assets/minecraft/font/</span>
          <input
            type="text"
            value={newFontName}
            onChange={(e) => setNewFontName(e.target.value)}
            placeholder="custom_icons"
            className="h-6 px-2 font-mono-tech text-[11px] bg-[var(--bg-canvas)] border border-[var(--border)] rounded-[2px] outline-none focus:border-[var(--accent)]"
          />
          <span className="font-mono-tech text-[var(--text-muted)]">.json</span>
          <ToolButton size="xs" variant="primary" onClick={() => void handleCreateNewFont()}>
            Create
          </ToolButton>
          <ToolButton size="xs" onClick={() => setShowNewFontForm(false)}>
            Cancel
          </ToolButton>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
        {tab === 'raw' ? (
          <textarea
            value={rawText}
            onChange={(e) => setRawText(e.target.value)}
            spellCheck={false}
            className="flex-1 w-full p-3 font-mono-tech text-xs bg-[var(--bg-canvas)] outline-none resize-none"
          />
        ) : tab === 'bitmap' ? (
          <div className="flex-1 min-h-0 flex overflow-hidden">
            {/* Left Provider List */}
            <aside className="w-[236px] shrink-0 bg-[var(--bg-panel)] border-r border-[var(--border)] flex flex-col">
              <div className="p-2 border-b border-[var(--border)] flex items-center justify-between gap-1">
                <span className="inspector-heading">Bitmap ({bitmapProviderList.length})</span>
                <div className="flex items-center gap-1">
                  <ToolButton size="xs" onClick={() => addBitmapGlyph(1, 1)} title="Add single 1×1 PUA glyph">
                    <PixelIcon name="plus" size={16} />
                    Glyph
                  </ToolButton>
                  <ToolButton size="xs" onClick={() => addBitmapGlyph(4, 4)} title="Add 4×4 sprite-sheet grid">
                    Sheet
                  </ToolButton>
                </div>
              </div>
              <div className="flex-1 overflow-y-auto divide-y divide-[var(--border)]">
                {bitmapProviderList.length === 0 ? (
                  <div className="p-3 text-[11px] text-[var(--text-muted)]">
                    No bitmap providers in <span className="font-mono-tech">{fontPath.split('/').pop()}</span>. Click <strong>+ Glyph</strong> or <strong>Sheet</strong> to create custom emojis and icons.
                  </div>
                ) : (
                  bitmapProviderList.map(({ p, idx }) => {
                    const tp = resolveFontTextureAssetPath(p.file);
                    const bm = bitmapCache[tp];
                    const rCount = p.chars?.length ?? 0;
                    const cCount = p.chars?.[0] ? Array.from(p.chars[0]).length : 0;
                    const firstCp = extractFirstCodepoint(p.chars?.[0], 0);
                    const isCrash = (p.ascent ?? 0) > (p.height ?? 8);
                    return (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => {
                          setSelectedProviderIdx(idx);
                          setSelectedGridCell({ row: 0, col: 0 });
                        }}
                        className={`w-full px-2 py-2 flex items-center gap-2 text-left cursor-pointer ${
                          idx === selectedProviderIdx
                            ? 'bg-[var(--accent-muted)] text-[var(--text-primary)]'
                            : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                        }`}
                      >
                        <div className="w-7 h-7 shrink-0 bg-[#0e0e10] border border-[var(--border)] flex items-center justify-center overflow-hidden">
                          {bm ? (
                            <img src={bm.url} alt="" className="max-w-full max-h-full pixelated" />
                          ) : (
                            <span className="font-mono-tech text-[9px] text-[var(--danger)]">?</span>
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="font-mono-tech text-[10px] truncate">
                            {p.file.split('/').pop() || `provider_${idx}`}
                          </div>
                          <div className="font-mono-tech text-[9px] text-[var(--text-muted)] flex items-center gap-1.5">
                            <span>
                              {rCount > 1 || cCount > 1
                                ? `${cCount}×${rCount}`
                                : firstCp !== null
                                  ? formatCodepointHex(firstCp)
                                  : 'Empty'}
                            </span>
                            {isCrash && <span className="text-[var(--danger)]">ascent&gt;height</span>}
                          </div>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </aside>

            {/* Right Visual Glyph Builder */}
            <div className="flex-1 min-w-0 overflow-y-auto p-4 bg-[var(--bg-canvas)]">
              {!activeBitmap ? (
                <div className="h-full flex items-center justify-center">
                  <div className="max-w-sm text-center p-4 bg-[var(--bg-panel)] border border-[var(--border)]">
                    <div className="text-xs font-semibold text-[var(--text-primary)]">
                      No bitmap glyph selected
                    </div>
                    <p className="mt-1 text-[11px] text-[var(--text-muted)]">
                      Create a new PUA emoji icon or sprite-sheet grid from the left rail, or select an existing bitmap provider.
                    </p>
                    <div className="mt-3 flex items-center justify-center gap-2">
                      <ToolButton size="xs" variant="primary" onClick={() => addBitmapGlyph(1, 1)}>
                        <PixelIcon name="plus" size={16} />
                        New Emoji Glyph
                      </ToolButton>
                      <ToolButton size="xs" onClick={() => addBitmapGlyph(4, 4)}>
                        New 4×4 Sheet
                      </ToolButton>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="max-w-3xl flex flex-col gap-4">
                  {/* Header + Remove */}
                  <div className="flex items-center justify-between gap-2 pb-2 border-b border-[var(--border)]">
                    <div className="flex items-center gap-2">
                      <span className="inspector-heading">Bitmap Glyph Builder</span>
                      <span className="font-mono-tech text-[10px] text-[var(--text-muted)]">
                        Provider #{selectedProviderIdx + 1}
                      </span>
                    </div>
                    <ToolButton size="xs" variant="danger" onClick={() => removeProvider(selectedProviderIdx)}>
                      <PixelIcon name="trash" size={16} />
                      Remove
                    </ToolButton>
                  </div>

                  {/* ascent > height Crash Alert */}
                  {(activeBitmap.ascent ?? 0) > (activeBitmap.height ?? 8) && (
                    <div className="p-2.5 flex items-center justify-between gap-2 bg-[var(--danger-muted)] border border-[var(--danger)]/60 text-[11px] text-[var(--danger)]">
                      <span>
                        <strong>Minecraft crash / rejection:</strong> ascent ({activeBitmap.ascent}) cannot exceed height ({activeBitmap.height ?? 8}).
                      </span>
                      <ToolButton
                        size="xs"
                        variant="primary"
                        onClick={() =>
                          updateProvider(selectedProviderIdx, {
                            ascent: Math.max(-16, (activeBitmap.height ?? 8) - 1),
                          })
                        }
                      >
                        Fix (ascent = {(activeBitmap.height ?? 8) - 1})
                      </ToolButton>
                    </div>
                  )}

                  {/* Texture Source Strip */}
                  <section className="p-3 bg-[var(--bg-panel)] border border-[var(--border)] flex flex-col gap-2.5">
                    <label className="flex flex-col gap-1">
                      <span className="inspector-heading">Glyph Texture File</span>
                      <input
                        list="packitup-font-studio-tex"
                        value={activeBitmap.file}
                        onChange={(e) => updateProvider(selectedProviderIdx, { file: e.target.value })}
                        className="h-7 px-2 font-mono-tech text-xs bg-[var(--bg-elevated)] border border-[var(--border)] rounded-[2px]"
                      />
                      <datalist id="packitup-font-studio-tex">
                        {availableTextures.slice(0, 500).map((t) => (
                          <option key={t} value={t} />
                        ))}
                      </datalist>
                    </label>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <ToolButton size="xs" variant="primary" onClick={() => imageInputRef.current?.click()}>
                        <PixelIcon name="upload" size={16} />
                        Upload PNG
                      </ToolButton>
                      <ToolButton
                        size="xs"
                        onClick={() => {
                          if (activeBitmapLoaded) {
                            setPixelizeSource({
                              canvas: activeBitmapLoaded.canvas,
                              targetPath: activeBitmapTexPath,
                              suggestedSize: 16,
                            });
                          } else {
                            imageInputRef.current?.click();
                          }
                        }}
                      >
                        <PixelIcon name="pixelize" size={16} />
                        Pixelize
                      </ToolButton>
                      <span className="w-px h-4 bg-[var(--border)] mx-0.5" />
                      <select
                        value={blankGlyphSize}
                        onChange={(e) => setBlankGlyphSize(Number(e.target.value) as 16 | 32)}
                        className="h-6 px-1.5 font-mono-tech text-[10px] bg-[var(--bg-elevated)] border border-[var(--border)] rounded-[2px]"
                        title="Canvas size for new blank glyph"
                      >
                        <option value={16}>16×16</option>
                        <option value={32}>32×32</option>
                      </select>
                      <ToolButton size="xs" onClick={() => void handleDrawInPixelStudio()}>
                        <PixelIcon name="pencil" size={16} />
                        Draw in Pixel Studio
                      </ToolButton>
                      <span className="ml-auto font-mono-tech text-[9px] text-[var(--text-muted)]">
                        Tip: Ctrl+V pastes an image directly
                      </span>
                    </div>
                  </section>

                  {/* Codepoint & Grid Mode */}
                  <section className="p-3 bg-[var(--bg-panel)] border border-[var(--border)] flex flex-col gap-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inspector-heading">Unicode Codepoint &amp; Grid Mapping</span>
                      <div className="flex items-center gap-1">
                        <ToolButton
                          size="xs"
                          active={activeCols === 1 && activeRows === 1}
                          onClick={() => handleResizeGrid(1, 1)}
                        >
                          Single (1×1)
                        </ToolButton>
                        <ToolButton
                          size="xs"
                          active={activeCols > 1 || activeRows > 1}
                          onClick={() => handleResizeGrid(Math.max(2, activeCols), Math.max(2, activeRows))}
                        >
                          Sprite Sheet
                        </ToolButton>
                      </div>
                    </div>

                    {(activeCols > 1 || activeRows > 1) && (
                      <div className="flex flex-wrap items-center gap-3">
                        <label className="flex items-center gap-1.5 text-[10px] font-mono-tech text-[var(--text-secondary)]">
                          COLS
                          <input
                            type="number"
                            min={1}
                            max={16}
                            value={activeCols}
                            onChange={(e) => handleResizeGrid(Number(e.target.value), activeRows)}
                            className="w-12 h-6 px-1.5 bg-[var(--bg-elevated)] border border-[var(--border)] rounded-[2px]"
                          />
                        </label>
                        <label className="flex items-center gap-1.5 text-[10px] font-mono-tech text-[var(--text-secondary)]">
                          ROWS
                          <input
                            type="number"
                            min={1}
                            max={16}
                            value={activeRows}
                            onChange={(e) => handleResizeGrid(activeCols, Number(e.target.value))}
                            className="w-12 h-6 px-1.5 bg-[var(--bg-elevated)] border border-[var(--border)] rounded-[2px]"
                          />
                        </label>
                        <ToolButton size="xs" onClick={handleReallocateGridPua}>
                          Auto-Assign Free PUA Block
                        </ToolButton>
                      </div>
                    )}

                    {/* Interactive Sprite-Sheet Cell Selector */}
                    {(activeCols > 1 || activeRows > 1) && (
                      <div className="relative inline-block self-start border border-[var(--border)] bg-[#0e0e10]">
                        {activeBitmapLoaded ? (
                          <img
                            src={activeBitmapLoaded.url}
                            alt=""
                            className="pixelated block"
                            style={{ width: `${Math.min(320, activeCols * 44)}px`, height: 'auto' }}
                          />
                        ) : (
                          <div
                            className="flex items-center justify-center text-[10px] text-[var(--text-muted)]"
                            style={{ width: activeCols * 36, height: activeRows * 36 }}
                          >
                            No texture loaded
                          </div>
                        )}
                        <div
                          className="absolute inset-0 grid"
                          style={{
                            gridTemplateColumns: `repeat(${activeCols}, 1fr)`,
                            gridTemplateRows: `repeat(${activeRows}, 1fr)`,
                          }}
                        >
                          {Array.from({ length: activeRows * activeCols }).map((_, i) => {
                            const r = Math.floor(i / activeCols);
                            const c = i % activeCols;
                            const sel = r === clampedRow && c === clampedCol;
                            const cellCp = extractFirstCodepoint(activeBitmap.chars?.[r], c);
                            return (
                              <button
                                key={i}
                                type="button"
                                onClick={() => setSelectedGridCell({ row: r, col: c })}
                                title={cellCp !== null ? `${formatCodepointHex(cellCp)} (${r},${c})` : `Cell (${r},${c})`}
                                className={`border cursor-pointer flex items-end justify-end p-0.5 ${
                                  sel
                                    ? 'border-[var(--accent)] bg-[var(--accent)]/20'
                                    : 'border-white/15 hover:border-white/50'
                                }`}
                              >
                                {cellCp !== null && cellCp !== 0 && (
                                  <span className="font-mono-tech text-[8px] px-0.5 bg-black/75 text-[#f4f4f5]">
                                    {cellCp.toString(16).toUpperCase()}
                                  </span>
                                )}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* Selected Cell Codepoint Input + 1-Click Copy Strip */}
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="flex items-center gap-1">
                        <input
                          type="text"
                          value={manualHexInput}
                          onChange={(e) => setManualHexInput(e.target.value)}
                          placeholder="U+E000"
                          className="w-28 h-7 px-2 font-mono-tech text-xs bg-[var(--bg-elevated)] border border-[var(--border)] rounded-[2px]"
                        />
                        <ToolButton size="xs" onClick={handleApplyManualCodepoint}>
                          Set
                        </ToolButton>
                        <ToolButton size="xs" onClick={handleNextFreePua}>
                          Next Free PUA
                        </ToolButton>
                      </div>

                      {activeCellCodepoint !== null && activeCellCodepoint !== 0 && (
                        <div className="flex flex-wrap items-center gap-1.5 ml-auto">
                          <ToolButton
                            size="xs"
                            onClick={() => void copyToClipboard(String.fromCodePoint(activeCellCodepoint), 'character')}
                          >
                            <PixelIcon name="copy" size={16} />
                            Copy Char
                          </ToolButton>
                          <ToolButton
                            size="xs"
                            onClick={() =>
                              void copyToClipboard(formatCodepointEscape(activeCellCodepoint), formatCodepointEscape(activeCellCodepoint))
                            }
                          >
                            {formatCodepointEscape(activeCellCodepoint)}
                          </ToolButton>
                          <ToolButton
                            size="xs"
                            onClick={() =>
                              void copyToClipboard(buildTellrawCommand(activeCellCodepoint, fontPath), '/tellraw command')
                            }
                          >
                            Copy /tellraw
                          </ToolButton>
                          <ToolButton
                            size="xs"
                            variant="primary"
                            onClick={() => insertIntoSandbox(String.fromCodePoint(activeCellCodepoint))}
                          >
                            Insert in Sandbox
                          </ToolButton>
                        </div>
                      )}
                    </div>
                  </section>

                  {/* Ascent / Height Sliders + Live Baseline Alignment Overlay */}
                  <section className="p-3 bg-[var(--bg-panel)] border border-[var(--border)] flex flex-col gap-3">
                    <span className="inspector-heading">Baseline Alignment (Ascent &amp; Height)</span>
                    <div className="grid grid-cols-2 gap-4">
                      <PrecisionSlider
                        label="Height (px)"
                        value={activeBitmap.height ?? 8}
                        min={1}
                        max={64}
                        onChange={(v) => updateProvider(selectedProviderIdx, { height: v })}
                      />
                      <PrecisionSlider
                        label="Ascent (px)"
                        value={activeBitmap.ascent ?? 7}
                        min={-32}
                        max={64}
                        onChange={(v) => updateProvider(selectedProviderIdx, { ascent: v })}
                      />
                    </div>

                    {/* Zoomed 4× Baseline Alignment Schematic */}
                    <div className="relative h-28 bg-[#0e0e10] border border-[var(--border)] overflow-hidden flex items-center justify-center px-6">
                      {/* Cap-height guide (8px * 4 = 32px above baseline) */}
                      <div
                        className="absolute left-0 right-0 border-t border-dashed border-[#52525b]/70"
                        style={{ top: 'calc(68% - 32px)' }}
                      >
                        <span className="absolute left-2 -top-3.5 font-mono-tech text-[9px] text-[#71717a]">
                          CAP HEIGHT (8px)
                        </span>
                      </div>
                      {/* Baseline guide (y = 0) */}
                      <div
                        className="absolute left-0 right-0 border-t border-[var(--accent)]/80"
                        style={{ top: '68%' }}
                      >
                        <span className="absolute left-2 top-0.5 font-mono-tech text-[9px] text-[var(--accent)]">
                          BASELINE (0px)
                        </span>
                      </div>

                      <div
                        className="relative flex items-end gap-2 font-mc-preview text-white leading-none"
                        style={{ fontSize: '32px', marginTop: 'calc(36% - 32px)' }}
                      >
                        <span className="opacity-70">Ag</span>
                        {activeBitmapLoaded && activeCellCodepoint !== null ? (
                          <img
                            src={
                              cellDataUrlCache.get(
                                `${activeBitmapTexPath}:${activeRows}x${activeCols}:${clampedRow},${clampedCol}`
                              ) ?? activeBitmapLoaded.url
                            }
                            alt=""
                            className="pixelated border border-[var(--accent)]/50 bg-[var(--accent)]/10"
                            style={{
                              height: `${Math.max(4, (activeBitmap.height ?? 8) * 4)}px`,
                              width: 'auto',
                              transform: `translateY(${-((activeBitmap.ascent ?? 7) - 7) * 4}px)`,
                            }}
                          />
                        ) : (
                          <span className="px-2 py-1 border border-dashed border-[#52525b] font-mono-tech text-[10px] text-[#71717a]">
                            No PNG
                          </span>
                        )}
                        <span className="opacity-70">text</span>
                      </div>
                    </div>
                  </section>
                </div>
              )}
            </div>
          </div>
        ) : (
          /* Tab 2: TTF / OTF Importer & Space Provider */
          <div className="flex-1 min-h-0 overflow-y-auto p-4 bg-[var(--bg-canvas)] flex flex-col gap-5">
            {/* TTF / OTF Section */}
            <section className="max-w-3xl flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <span className="inspector-heading">TrueType / OpenType Fonts (.ttf / .otf)</span>
                <ToolButton size="xs" variant="primary" onClick={() => ttfInputRef.current?.click()}>
                  <PixelIcon name="upload" size={16} />
                  Import .ttf / .otf
                </ToolButton>
              </div>

              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setTtfDragging(true);
                }}
                onDragLeave={() => setTtfDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setTtfDragging(false);
                  const f = e.dataTransfer.files?.[0];
                  if (f) void handleImportTtfFile(f);
                }}
                className={`p-4 border border-dashed text-center text-[11px] transition-colors ${
                  ttfDragging
                    ? 'border-[var(--accent)] bg-[var(--accent-muted)] text-[var(--text-primary)]'
                    : 'border-[var(--border-strong)] bg-[var(--bg-panel)] text-[var(--text-muted)]'
                }`}
              >
                Drop a <span className="font-mono-tech">.ttf</span> or <span className="font-mono-tech">.otf</span> font file here to store it under{' '}
                <span className="font-mono-tech">assets/minecraft/font/</span> and preview live via browser <span className="font-mono-tech">FontFace</span>.
              </div>

              {ttfEntries.map(({ p, idx }) => {
                const family = ttfFontFamilies[idx];
                const shiftX = p.shift?.[0] ?? 0;
                const shiftY = p.shift?.[1] ?? 0;
                return (
                  <div
                    key={idx}
                    className="p-3 bg-[var(--bg-panel)] border border-[var(--border)] flex flex-col gap-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono-tech text-xs text-[var(--text-primary)]">
                        {p.file}
                      </span>
                      <ToolButton size="xs" variant="danger" onClick={() => removeProvider(idx)}>
                        <PixelIcon name="trash" size={16} />
                        Remove
                      </ToolButton>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                      <PrecisionSlider
                        label="Size"
                        value={p.size ?? 11}
                        min={4}
                        max={32}
                        step={0.5}
                        onChange={(v) => updateProvider(idx, { size: v })}
                      />
                      <PrecisionSlider
                        label="Oversample"
                        value={p.oversample ?? 2}
                        min={1}
                        max={8}
                        step={0.5}
                        onChange={(v) => updateProvider(idx, { oversample: v })}
                      />
                      <PrecisionSlider
                        label="Shift X"
                        value={shiftX}
                        min={-16}
                        max={16}
                        step={0.5}
                        onChange={(v) => updateProvider(idx, { shift: [v, shiftY] })}
                      />
                      <PrecisionSlider
                        label="Shift Y"
                        value={shiftY}
                        min={-16}
                        max={16}
                        step={0.5}
                        onChange={(v) => updateProvider(idx, { shift: [shiftX, v] })}
                      />
                    </div>

                    <label className="flex flex-col gap-1">
                      <span className="inspector-heading">Skip Characters</span>
                      <input
                        type="text"
                        value={Array.isArray(p.skip) ? p.skip.join('') : (p.skip ?? '')}
                        onChange={(e) => updateProvider(idx, { skip: e.target.value })}
                        placeholder="Characters to skip and fall back to bitmap..."
                        className="h-7 px-2 font-mono-tech text-xs bg-[var(--bg-elevated)] border border-[var(--border)] rounded-[2px]"
                      />
                    </label>

                    <div className="flex flex-col gap-1">
                      <input
                        type="text"
                        value={ttfSpecimen}
                        onChange={(e) => setTtfSpecimen(e.target.value)}
                        className="h-6 px-2 text-[10px] bg-[var(--bg-elevated)] border border-[var(--border)] rounded-[2px]"
                      />
                      <div
                        className="p-2.5 bg-[#0e0e10] border border-[var(--border)] text-white"
                        style={{
                          fontFamily: family ? `"${family}", sans-serif` : undefined,
                          fontSize: `${Math.max(10, (p.size ?? 11) * 1.4)}px`,
                          transform: `translate(${shiftX}px, ${shiftY}px)`,
                        }}
                      >
                        {family ? ttfSpecimen : 'Font file not yet loaded in browser FontFace.'}
                      </div>
                    </div>
                  </div>
                );
              })}
            </section>

            {/* Space Provider Section */}
            <section className="max-w-3xl pt-4 border-t border-[var(--border)] flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inspector-heading">Space Provider (HUD Negative / Positive Offsets)</span>
                <div className="flex items-center gap-1.5">
                  <ToolButton size="xs" onClick={() => handleAddSpaceGlyph(4)}>
                    <PixelIcon name="plus" size={16} />
                    Add Space Glyph
                  </ToolButton>
                  <ToolButton size="xs" variant="primary" onClick={handleAddNegativeSpacePresets}>
                    + HUD Negative Presets
                  </ToolButton>
                </div>
              </div>

              {!spaceProvider || Object.keys(spaceProvider.advances ?? {}).length === 0 ? (
                <div className="p-3 bg-[var(--bg-panel)] border border-[var(--border)] text-[11px] text-[var(--text-muted)]">
                  No spacing glyphs yet. Use <strong>+ HUD Negative Presets</strong> to create <span className="font-mono-tech">-1, -2, -4, -8, -16, -32px</span> PUA offset characters for custom server HUDs.
                </div>
              ) : (
                <div className="border border-[var(--border)] bg-[var(--bg-panel)] overflow-hidden">
                  <table className="w-full text-[11px] border-collapse">
                    <thead className="bg-[var(--bg-elevated)] border-b border-[var(--border)] text-left text-[10px] font-mono-tech text-[var(--text-muted)]">
                      <tr>
                        <th className="p-2">Codepoint</th>
                        <th className="p-2">JSON Escape</th>
                        <th className="p-2">Advance (px)</th>
                        <th className="p-2 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border)]">
                      {Object.entries(spaceProvider.advances).map(([ch, adv]) => {
                        const cp = Array.from(ch)[0]?.codePointAt(0) ?? 0;
                        return (
                          <tr key={ch} className="hover:bg-[var(--bg-hover)]">
                            <td className="p-1.5 px-2 font-mono-tech text-[var(--text-primary)]">
                              {formatCodepointHex(cp)}
                            </td>
                            <td className="p-1.5 px-2 font-mono-tech text-[var(--text-secondary)]">
                              {formatCodepointEscape(cp)}
                            </td>
                            <td className="p-1.5 px-2">
                              <input
                                type="number"
                                min={-256}
                                max={256}
                                value={adv}
                                onChange={(e) => {
                                  const nextAdv = Number(e.target.value);
                                  updateProvider(spaceIdx, {
                                    advances: { ...spaceProvider.advances, [ch]: nextAdv },
                                  });
                                }}
                                className="w-20 h-6 px-1.5 font-mono-tech text-[11px] bg-[var(--bg-elevated)] border border-[var(--border)] rounded-[2px]"
                              />
                            </td>
                            <td className="p-1.5 px-2 text-right">
                              <div className="inline-flex items-center gap-1">
                                <ToolButton size="xs" onClick={() => void copyToClipboard(ch, 'space char')}>
                                  Char
                                </ToolButton>
                                <ToolButton size="xs" onClick={() => void copyToClipboard(formatCodepointEscape(cp), 'escape')}>
                                  \u
                                </ToolButton>
                                <ToolButton size="xs" onClick={() => insertIntoSandbox(ch)}>
                                  Insert
                                </ToolButton>
                                <ToolButton
                                  size="xs"
                                  variant="danger"
                                  onClick={() => {
                                    const next = { ...spaceProvider.advances };
                                    delete next[ch];
                                    updateProvider(spaceIdx, { advances: next });
                                  }}
                                >
                                  <PixelIcon name="close" size={16} />
                                </ToolButton>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </div>
        )}
      </div>

      {/* Resizable Docked Live Minecraft Text & Tooltip Sandbox */}
      <div
        onPointerDown={sandboxSplit.handlePointerDown}
        data-dragging={sandboxSplit.dragging}
        className="dock-splitter-row"
      />
      <section
        style={{ height: sandboxSplit.size }}
        className="shrink-0 bg-[var(--bg-panel)] border-t border-[var(--border)] flex flex-col overflow-hidden"
      >
        <div className="h-8 px-2.5 shrink-0 flex items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--bg-app)]">
          <div className="flex items-center gap-1">
            <span className="inspector-heading mr-2">Live Sandbox</span>
            {(
              [
                ['chat', 'Chat Box'],
                ['tooltip', 'Item Tooltip'],
                ['sign', 'Wooden Sign'],
                ['actionbar', 'Actionbar / Title'],
              ] as [SandboxContext, string][]
            ).map(([id, label]) => (
              <ToolButton
                key={id}
                size="xs"
                active={sandboxCtx === id}
                onClick={() => setSandboxCtx(id)}
              >
                {label}
              </ToolButton>
            ))}
          </div>
          <div className="flex items-center gap-1 overflow-x-auto max-w-[45%]">
            {MC_COLOR_CODES.map((c) => (
              <button
                key={c.code}
                type="button"
                title={`§${c.code} ${c.name}`}
                onClick={() => insertIntoSandbox(`§${c.code}`)}
                className="w-3.5 h-3.5 shrink-0 border border-black/60 cursor-pointer"
                style={{ backgroundColor: c.hex }}
              />
            ))}
            <span className="w-px h-3.5 bg-[var(--border)] mx-0.5" />
            {MC_FORMAT_CODES.map((f) => (
              <button
                key={f.code}
                type="button"
                title={`§${f.code} ${f.name}`}
                onClick={() => insertIntoSandbox(`§${f.code}`)}
                className="px-1 h-4 text-[9px] font-mono-tech bg-[var(--bg-elevated)] border border-[var(--border)] hover:border-[var(--accent)] cursor-pointer"
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex-1 min-h-0 flex overflow-hidden">
          {/* Left: Input + Clickable Emoji Palette */}
          <div className="w-[340px] shrink-0 p-2 border-r border-[var(--border)] flex flex-col gap-2 overflow-hidden">
            {sandboxCtx === 'actionbar' ? (
              <div className="flex flex-col gap-1">
                <input
                  type="text"
                  value={sandboxTitle}
                  onChange={(e) => setSandboxTitle(e.target.value)}
                  placeholder="Title..."
                  className="h-6 px-2 font-mono-tech text-[11px] bg-[var(--bg-canvas)] border border-[var(--border)] rounded-[2px]"
                />
                <input
                  type="text"
                  value={sandboxSubtitle}
                  onChange={(e) => setSandboxSubtitle(e.target.value)}
                  placeholder="Subtitle..."
                  className="h-6 px-2 font-mono-tech text-[11px] bg-[var(--bg-canvas)] border border-[var(--border)] rounded-[2px]"
                />
                <input
                  type="text"
                  value={sandboxText}
                  onChange={(e) => setSandboxText(e.target.value)}
                  placeholder="Actionbar..."
                  className="h-6 px-2 font-mono-tech text-[11px] bg-[var(--bg-canvas)] border border-[var(--border)] rounded-[2px]"
                />
              </div>
            ) : (
              <textarea
                rows={3}
                value={sandboxText}
                onChange={(e) => setSandboxText(e.target.value)}
                placeholder="Type text, § codes, or click an emoji below..."
                className="flex-1 min-h-[48px] p-1.5 font-mono-tech text-[11px] bg-[var(--bg-canvas)] border border-[var(--border)] rounded-[2px] resize-none outline-none focus:border-[var(--accent)]"
              />
            )}

            <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
              <span className="font-mono-tech text-[9px] text-[var(--text-muted)] shrink-0 mr-1">
                EMOJIS:
              </span>
              {bitmapEntries.length === 0 ? (
                <span className="text-[10px] text-[var(--text-muted)]">None loaded</span>
              ) : (
                bitmapEntries.slice(0, 48).map((g, i) => {
                  const key = `${g.texturePath}:${g.rows}x${g.cols}:${g.row},${g.col}`;
                  const url = cellDataUrlCache.get(key);
                  return (
                    <button
                      key={`${g.providerIndex}-${g.codepoint}-${i}`}
                      type="button"
                      onClick={() => insertIntoSandbox(g.char)}
                      title={`Insert ${formatCodepointHex(g.codepoint)} (${formatCodepointEscape(g.codepoint)})`}
                      className="w-6 h-6 shrink-0 bg-[#0e0e10] border border-[var(--border)] hover:border-[var(--accent)] flex items-center justify-center cursor-pointer"
                    >
                      {url ? (
                        <img src={url} alt="" className="max-w-4 max-h-4 pixelated" />
                      ) : (
                        <span className="font-mono-tech text-[8px] text-[var(--text-muted)]">
                          {g.codepoint.toString(16).slice(-2)}
                        </span>
                      )}
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* Right: Live Context Preview */}
          <div className="flex-1 min-w-0 p-3 bg-[#0e0e10] flex items-center justify-center overflow-auto">
            {sandboxCtx === 'chat' && (
              <div className="w-full max-w-xl bg-black/70 border border-white/10 px-3 py-2 font-mc-preview text-[16px] leading-snug">
                {sandboxText.split('\n').map((line, i) => (
                  <div key={i} className="min-h-[1.25em]">
                    {renderRichMcLine(line, 2)}
                  </div>
                ))}
              </div>
            )}

            {sandboxCtx === 'tooltip' && (
              <div
                className="px-3 py-2 min-w-[240px] max-w-md border-2 font-mc-preview text-[16px] leading-snug"
                style={{
                  backgroundColor: 'rgba(16, 0, 16, 0.94)',
                  borderColor: '#5000ff',
                  boxShadow: 'inset 0 0 0 1px #28007f',
                }}
              >
                {sandboxText.split('\n').map((line, i) => (
                  <div key={i} className="min-h-[1.25em]">
                    {renderRichMcLine(line, 2, i === 0 ? '#ffffff' : '#aaaaaa')}
                  </div>
                ))}
              </div>
            )}

            {sandboxCtx === 'sign' && (
              <div className="w-[290px] px-3 py-3 border-2 border-[#6e5232] bg-[#3f2f1e] text-center font-mc-preview text-[15px] leading-tight">
                {[0, 1, 2, 3].map((idx) => {
                  const line = signLines[idx] ?? '';
                  const plainLen = line.replace(/§./g, '').length;
                  const tooWide = plainLen > 16;
                  return (
                    <div
                      key={idx}
                      className={`min-h-[22px] truncate ${tooWide ? 'ring-1 ring-[var(--danger)]' : ''}`}
                      title={tooWide ? 'Line may exceed Minecraft wooden sign width (~90px)' : undefined}
                    >
                      {renderRichMcLine(line, 1.5, '#1b140d')}
                    </div>
                  );
                })}
              </div>
            )}

            {sandboxCtx === 'actionbar' && (
              <div className="w-full max-w-xl h-full flex flex-col items-center justify-between py-2">
                <div className="text-center font-mc-preview">
                  <div className="text-[28px] leading-tight">{renderRichMcLine(sandboxTitle, 3)}</div>
                  <div className="text-[16px] mt-1">{renderRichMcLine(sandboxSubtitle, 2)}</div>
                </div>
                <div className="px-3 py-1 bg-black/55 font-mc-preview text-[15px]">
                  {renderRichMcLine(sandboxText, 2)}
                </div>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Pixelize Modal for oversized uploaded/pasted glyph images */}
      {pixelizeSource && (
        <PixelizeModal
          sourceCanvas={pixelizeSource.canvas}
          vanillaDims={{ width: 16, height: 16 }}
          currentDims={{ width: pixelizeSource.suggestedSize, height: pixelizeSource.suggestedSize }}
          packResolution={16}
          isFromImport
          onClose={() => setPixelizeSource(null)}
          onImportRaw={() => {
            const mcRef = `minecraft:${pixelizeSource.targetPath.replace(/^assets\/minecraft\/textures\//, '')}`;
            void storeGlyphCanvas(pixelizeSource.targetPath, pixelizeSource.canvas, mcRef);
            setPixelizeSource(null);
          }}
          onReplace={(imgData) => {
            const c = document.createElement('canvas');
            c.width = imgData.width;
            c.height = imgData.height;
            c.getContext('2d')!.putImageData(imgData, 0, 0);
            const mcRef = `minecraft:${pixelizeSource.targetPath.replace(/^assets\/minecraft\/textures\//, '')}`;
            void storeGlyphCanvas(pixelizeSource.targetPath, c, mcRef);
            setPixelizeSource(null);
          }}
          onAddAsLayer={(imgData) => {
            const c = document.createElement('canvas');
            c.width = imgData.width;
            c.height = imgData.height;
            c.getContext('2d')!.putImageData(imgData, 0, 0);
            const mcRef = `minecraft:${pixelizeSource.targetPath.replace(/^assets\/minecraft\/textures\//, '')}`;
            void storeGlyphCanvas(pixelizeSource.targetPath, c, mcRef);
            setPixelizeSource(null);
          }}
        />
      )}
    </div>
  );
};
