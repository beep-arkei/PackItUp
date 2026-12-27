import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  TITLE_MENU_LANG_KEYS,
  TITLE_SCREEN_PATHS,
  TITLE_SCREEN_STUDIO_PATH,
  consumePendingTitleScreenTab,
  type TitleScreenTab,
} from '../../../core/titleScreen';
import { smartFitLogoRgba, type RgbaImage } from '../../../core/panoramaSlicer';
import { decodePngRgba, encodePngRgba } from '../../../core/pngCodec';
import { MC_COLOR_CODES, MC_FORMAT_CODES } from '../../../core/minecraftText';
import { useEditorDirtyGuard } from '../../../core/useEditorDirtyGuard';
import { useResizableSplit } from '../../../core/useResizableSplit';
import { useProject } from '../../../state/ProjectContext';
import { useMediaBin } from '../../../state/MediaBinContext';
import { hasMediaBinDrag, parseMediaBinDrag } from '../../../core/mediaBin';
import { ToolButton } from '../../ui/ToolButton';
import { PixelIcon } from '../../ui/PixelIcon';
import { ToggleSwitch } from '../../ui/ToggleSwitch';
import { CloneAssetModal, type CloneSelectionPayload } from '../../modals/CloneAssetModal';
import { PixelizeModal } from '../texture/PixelizeModal';
import { TitleScreenPreview } from './TitleScreenPreview';
import { PanoramaInspector } from './PanoramaInspector';

async function decodeBufferToCanvas(buf: ArrayBuffer, mimeType = 'image/png'): Promise<HTMLCanvasElement> {
  const url = URL.createObjectURL(new Blob([buf], { type: mimeType }));
  try {
    const img = new Image();
    await new Promise<void>((res, rej) => {
      img.onload = () => res();
      img.onerror = () => rej(new Error('Failed to decode image'));
      img.src = url;
    });
    const c = document.createElement('canvas');
    c.width = img.naturalWidth || 16;
    c.height = img.naturalHeight || 16;
    c.getContext('2d')!.drawImage(img, 0, 0);
    return c;
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function decodeBufferToRgba(buf: ArrayBuffer, mimeType = 'image/png'): Promise<RgbaImage> {
  if (mimeType === 'image/png') {
    const decoded = await decodePngRgba(buf);
    if (decoded) return { width: decoded.width, height: decoded.height, data: decoded.data };
  }
  const c = await decodeBufferToCanvas(buf, mimeType);
  const id = c.getContext('2d')!.getImageData(0, 0, c.width, c.height);
  return { width: c.width, height: c.height, data: new Uint8ClampedArray(id.data) };
}

async function sliceLegacyWidgetButtonUrl(
  widgetsBuf: ArrayBuffer,
  sy: number
): Promise<string | null> {
  try {
    const full = await decodeBufferToCanvas(widgetsBuf, 'image/png');
    if (full.width < 200 || full.height < sy + 20) return null;
    const out = document.createElement('canvas');
    out.width = 200;
    out.height = 20;
    const ctx = out.getContext('2d')!;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(full, 0, sy, 200, 20, 0, 0, 200, 20);
    const blob = await new Promise<Blob | null>((res) => out.toBlob(res, 'image/png'));
    return blob ? URL.createObjectURL(blob) : null;
  } catch {
    return null;
  }
}

const INSPECTOR_TABS: { id: TitleScreenTab; label: string }[] = [
  { id: 'panorama', label: 'Panorama' },
  { id: 'logo', label: 'Logo' },
  { id: 'loading', label: 'Loading' },
  { id: 'splashes', label: 'Splashes' },
  { id: 'buttons', label: 'Buttons' },
];

interface LoadedMedia {
  url: string | null;
  dims: { width: number; height: number } | null;
}

export const TitleScreenStudio: React.FC = () => {
  const {
    activeProject,
    assets,
    readAssetData,
    readVanillaAssetData,
    saveAssetEdit,
    resetAssetToVanilla,
    setActivePath,
    importJar,
    updateActiveProject,
    pushToast,
  } = useProject();

  const [tab, setTab] = useState<TitleScreenTab>('panorama');
  const inspectorSplit = useResizableSplit({
    initial: 380,
    min: 280,
    max: 640,
    axis: 'x',
    invert: true,
    storageKey: 'packitup:split:title-inspector',
  });
  const [previewLoadingScreen, setPreviewLoadingScreen] = useState(false);
  const [monochromeLoading, setMonochromeLoading] = useState(false);
  const [showSafeZones, setShowSafeZones] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [reloadTick, setReloadTick] = useState(0);
  const [smartFitOnUpload, setSmartFitOnUpload] = useState(true);

  // Loaded media URLs (strictly from real JAR / project edits)
  const urlsRef = useRef<string[]>([]);
  const [panoramaUrls, setPanoramaUrls] = useState<(string | null)[]>([null, null, null, null, null, null]);
  const [panoramaDims, setPanoramaDims] = useState<({ width: number; height: number } | null)[]>([null, null, null, null, null, null]);
  const [panoramaOverlayUrl, setPanoramaOverlayUrl] = useState<string | null>(null);
  const [logoMedia, setLogoMedia] = useState<LoadedMedia>({ url: null, dims: null });
  const [editionMedia, setEditionMedia] = useState<LoadedMedia>({ url: null, dims: null });
  const [loadingMedia, setLoadingMedia] = useState<LoadedMedia>({ url: null, dims: null });
  const [buttonTextures, setButtonTextures] = useState<{
    normalUrl: string | null;
    highlightedUrl: string | null;
    disabledUrl: string | null;
    isLegacy: boolean;
  }>({ normalUrl: null, highlightedUrl: null, disabledUrl: null, isLegacy: false });

  // Splashes state
  const [splashLines, setSplashLines] = useState<string[]>([]);
  const savedSplashesRef = useRef('');
  const [splashSearch, setSplashSearch] = useState('');
  const [newSplash, setNewSplash] = useState('');
  const [selectedSplashIdx, setSelectedSplashIdx] = useState(0);
  const [splashesLoaded, setSplashesLoaded] = useState(false);

  // Menu labels state (en_us.json)
  const [langMap, setLangMap] = useState<Record<string, string>>({});
  const [menuDraft, setMenuDraft] = useState<Record<string, string>>({});
  const savedMenuRef = useRef('');
  const [activeLangKey, setActiveLangKey] = useState('menu.singleplayer');
  const [langLoaded, setLangLoaded] = useState(false);

  // Modals & pickers
  const [cloneTargetPath, setCloneTargetPath] = useState<string | null>(null);
  const [pixelizeTarget, setPixelizeTarget] = useState<{
    path: string;
    sourceCanvas: HTMLCanvasElement;
    existingCanvas: HTMLCanvasElement | null;
    vanillaDims: { width: number; height: number } | null;
  } | null>(null);

  const logoUploadRef = useRef<HTMLInputElement>(null);
  const jarUploadRef = useRef<HTMLInputElement>(null);
  const pendingUploadTargetRef = useRef<{ path: string; aspect: number; minWidth: number } | null>(null);

  // Consume optional pending tab handoff when jumping from raw Texture/Texts editor
  useEffect(() => {
    const handoff = consumePendingTitleScreenTab();
    if (!handoff) return;
    setTab(handoff.tab);
    if (handoff.previewLoading) setPreviewLoadingScreen(true);
  }, []);

  const refreshAllMedia = useCallback(() => {
    setReloadTick((n) => n + 1);
  }, []);

  // Load all real title screen assets from active project
  useEffect(() => {
    let cancelled = false;
    const createdUrls: string[] = [];
    const trackUrl = (buf: ArrayBuffer, mime = 'image/png') => {
      const u = URL.createObjectURL(new Blob([buf], { type: mime }));
      createdUrls.push(u);
      return u;
    };

    const loadImg = async (p: string): Promise<LoadedMedia> => {
      const bin = await readAssetData(p);
      if (!bin) return { url: null, dims: null };
      const url = trackUrl(bin.data, bin.mimeType || 'image/png');
      let dims = bin.width && bin.height ? { width: bin.width, height: bin.height } : null;
      if (!dims && p.toLowerCase().endsWith('.png')) {
        const dec = await decodePngRgba(bin.data);
        if (dec) dims = { width: dec.width, height: dec.height };
      }
      return { url, dims };
    };

    void (async () => {
      const [faces, overlay, logo, edition, loading, modNorm, modHi, modDis, legacyW, splashBin, langBin, langVanBin] =
        await Promise.all([
          Promise.all(TITLE_SCREEN_PATHS.panoramaFaces.map(loadImg)),
          loadImg(TITLE_SCREEN_PATHS.panoramaOverlay),
          loadImg(TITLE_SCREEN_PATHS.logo),
          loadImg(TITLE_SCREEN_PATHS.edition),
          loadImg(TITLE_SCREEN_PATHS.loadingLogo),
          readAssetData(TITLE_SCREEN_PATHS.modernButtons.normal),
          readAssetData(TITLE_SCREEN_PATHS.modernButtons.highlighted),
          readAssetData(TITLE_SCREEN_PATHS.modernButtons.disabled),
          readAssetData(TITLE_SCREEN_PATHS.legacyWidgets),
          readAssetData(TITLE_SCREEN_PATHS.splashes),
          readAssetData(TITLE_SCREEN_PATHS.langEnUs),
          readVanillaAssetData(TITLE_SCREEN_PATHS.langEnUs),
        ]);

      let nextButtons = {
        normalUrl: null as string | null,
        highlightedUrl: null as string | null,
        disabledUrl: null as string | null,
        isLegacy: false,
      };

      if (modNorm || modHi || modDis) {
        nextButtons = {
          normalUrl: modNorm ? trackUrl(modNorm.data, 'image/png') : null,
          highlightedUrl: modHi ? trackUrl(modHi.data, 'image/png') : null,
          disabledUrl: modDis ? trackUrl(modDis.data, 'image/png') : null,
          isLegacy: false,
        };
      } else if (legacyW) {
        const normUrl = await sliceLegacyWidgetButtonUrl(legacyW.data, 66);
        const hiUrl = await sliceLegacyWidgetButtonUrl(legacyW.data, 86);
        const disUrl = await sliceLegacyWidgetButtonUrl(legacyW.data, 46);
        if (normUrl) createdUrls.push(normUrl);
        if (hiUrl) createdUrls.push(hiUrl);
        if (disUrl) createdUrls.push(disUrl);
        nextButtons = {
          normalUrl: normUrl,
          highlightedUrl: hiUrl,
          disabledUrl: disUrl,
          isLegacy: true,
        };
      }

      if (cancelled) {
        createdUrls.forEach((u) => URL.revokeObjectURL(u));
        return;
      }

      // Revoke old URLs only after new ones are ready
      urlsRef.current.forEach((u) => URL.revokeObjectURL(u));
      urlsRef.current = createdUrls;

      setPanoramaUrls(faces.map((f) => f.url));
      setPanoramaDims(faces.map((f) => f.dims));
      setPanoramaOverlayUrl(overlay.url);
      setLogoMedia(logo);
      setEditionMedia(edition);
      setLoadingMedia(loading);
      setButtonTextures(nextButtons);

      if (splashBin) {
        const text = new TextDecoder().decode(splashBin.data);
        const lines = text.split(/\r?\n/).filter((l) => l.length > 0);
        setSplashLines(lines);
        savedSplashesRef.current = lines.join('\n');
        setSplashesLoaded(true);
        setSelectedSplashIdx((prev) => (prev >= lines.length ? 0 : prev));
      } else {
        setSplashLines([]);
        savedSplashesRef.current = '';
        setSplashesLoaded(false);
      }

      const decoder = new TextDecoder();
      let parsedLang: Record<string, string> = {};
      if (langVanBin) {
        try {
          parsedLang = { ...(JSON.parse(decoder.decode(langVanBin.data)) as Record<string, string>) };
        } catch {
          // ignore
        }
      }
      if (langBin) {
        try {
          parsedLang = { ...parsedLang, ...(JSON.parse(decoder.decode(langBin.data)) as Record<string, string>) };
        } catch {
          // ignore
        }
      }
      setLangMap(parsedLang);
      setLangLoaded(Boolean(langBin || langVanBin));
      const initialDraft: Record<string, string> = {};
      for (const k of TITLE_MENU_LANG_KEYS) {
        initialDraft[k.key] = parsedLang[k.key] ?? '';
      }
      setMenuDraft(initialDraft);
      savedMenuRef.current = JSON.stringify(initialDraft);
    })();

    return () => {
      cancelled = true;
    };
  }, [readAssetData, readVanillaAssetData, reloadTick, activeProject?.id]);

  // Revoke object URLs on unmount
  useEffect(() => {
    return () => {
      urlsRef.current.forEach((u) => URL.revokeObjectURL(u));
      urlsRef.current = [];
    };
  }, []);

  const splashesDirty = splashesLoaded && splashLines.join('\n') !== savedSplashesRef.current;
  const labelsDirty = langLoaded && JSON.stringify(menuDraft) !== savedMenuRef.current;

  const handleSaveSplashes = async (): Promise<boolean> => {
    const out = splashLines.join('\n');
    await saveAssetEdit(TITLE_SCREEN_PATHS.splashes, out, {
      markStatus: 'completed',
      mimeType: 'text/plain',
    });
    savedSplashesRef.current = out;
    pushToast(`Saved splashes.txt (${splashLines.length} lines).`, 'success');
    return true;
  };

  const handleSaveMenuLabels = async (): Promise<boolean> => {
    const merged: Record<string, string> = { ...langMap };
    for (const k of TITLE_MENU_LANG_KEYS) {
      if (menuDraft[k.key] !== undefined && menuDraft[k.key] !== '') {
        merged[k.key] = menuDraft[k.key];
      }
    }
    await saveAssetEdit(TITLE_SCREEN_PATHS.langEnUs, JSON.stringify(merged, null, 2), {
      markStatus: 'completed',
      mimeType: 'application/json',
    });
    setLangMap(merged);
    savedMenuRef.current = JSON.stringify(menuDraft);
    pushToast('Saved menu labels to lang/en_us.json.', 'success');
    return true;
  };

  const saveAllDirty = async (): Promise<boolean> => {
    if (splashesDirty) {
      const ok = await handleSaveSplashes();
      if (!ok) return false;
    }
    if (labelsDirty) {
      const ok = await handleSaveMenuLabels();
      if (!ok) return false;
    }
    return true;
  };

  useEditorDirtyGuard(TITLE_SCREEN_STUDIO_PATH, splashesDirty || labelsDirty, saveAllDirty);

  const handleNextRandomSplash = useCallback(() => {
    if (splashLines.length <= 1) return;
    setSelectedSplashIdx((prev) => {
      let next = Math.floor(Math.random() * splashLines.length);
      if (next === prev) next = (prev + 1) % splashLines.length;
      return next;
    });
  }, [splashLines.length]);

  const applyLogoRgba = async (
    targetPath: string,
    rgba: RgbaImage,
    targetAspect: number,
    minWidth: number,
    fit: boolean
  ) => {
    const finalRgba = fit ? smartFitLogoRgba(rgba, targetAspect, minWidth, 6) : rgba;
    const pngBuf = await encodePngRgba(finalRgba.width, finalRgba.height, finalRgba.data);
    await saveAssetEdit(targetPath, pngBuf, { markStatus: 'completed', mimeType: 'image/png' });
    refreshAllMedia();
    pushToast(
      `Saved ${targetPath.split('/').pop()} (${finalRgba.width}×${finalRgba.height}${fit ? ' · smart-fit' : ''}).`,
      'success'
    );
  };

  const handleLogoFileSelected = async (file: File) => {
    const target = pendingUploadTargetRef.current;
    pendingUploadTargetRef.current = null;
    if (!target) return;
    try {
      const buf = await file.arrayBuffer();
      const rgba = await decodeBufferToRgba(buf, file.type || 'image/png');
      await applyLogoRgba(target.path, rgba, target.aspect, target.minWidth, smartFitOnUpload);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to import image', 'error');
    }
  };

  // Clipboard paste support on Logo & Loading tabs
  useEffect(() => {
    if (tab !== 'logo' && tab !== 'loading') return;
    const onPaste = async (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of items) {
        if (!item.type.startsWith('image/')) continue;
        const blob = item.getAsFile();
        if (!blob) continue;
        const buf = await blob.arrayBuffer();
        const rgba = await decodeBufferToRgba(buf, blob.type || 'image/png');
        if (tab === 'loading') {
          await applyLogoRgba(TITLE_SCREEN_PATHS.loadingLogo, rgba, 1, 512, smartFitOnUpload);
        } else {
          await applyLogoRgba(TITLE_SCREEN_PATHS.logo, rgba, 4, 512, smartFitOnUpload);
        }
        break;
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [tab, smartFitOnUpload]);

  const handleSmartFitCurrent = async (targetPath: string, aspect: number, minWidth: number) => {
    const bin = await readAssetData(targetPath);
    if (!bin) return;
    const rgba = await decodeBufferToRgba(bin.data, 'image/png');
    await applyLogoRgba(targetPath, rgba, aspect, minWidth, true);
  };

  const openPixelizeForPath = async (targetPath: string) => {
    const [bin, vanBin] = await Promise.all([
      readAssetData(targetPath),
      readVanillaAssetData(targetPath),
    ]);
    if (!bin) {
      pushToast(`${targetPath.split('/').pop()} is not loaded.`, 'warning');
      return;
    }
    const canvas = await decodeBufferToCanvas(bin.data, bin.mimeType || 'image/png');
    setPixelizeTarget({
      path: targetPath,
      sourceCanvas: canvas,
      existingCanvas: canvas,
      vanillaDims: vanBin?.width && vanBin?.height ? { width: vanBin.width, height: vanBin.height } : null,
    });
  };

  const handleCloneApply = async (payload: CloneSelectionPayload) => {
    if (!cloneTargetPath) return;
    await saveAssetEdit(cloneTargetPath, payload.data, {
      markStatus: payload.action === 'save-now' ? 'completed' : 'wip',
      mimeType: payload.mimeType || 'image/png',
    });
    refreshAllMedia();
    pushToast(`Cloned ${payload.sourcePath.split('/').pop()} → ${cloneTargetPath.split('/').pop()}.`, 'success');
  };

  const filteredSplashes = useMemo(() => {
    const q = splashSearch.trim().toLowerCase();
    return splashLines
      .map((line, idx) => ({ line, idx }))
      .filter(({ line }) => !q || line.toLowerCase().includes(q));
  }, [splashLines, splashSearch]);

  const insertLangCode = (code: string) => {
    setMenuDraft((prev) => ({
      ...prev,
      [activeLangKey]: `${prev[activeLangKey] ?? ''}§${code}`,
    }));
  };

  const loadingLogoIsSquare = Boolean(
    loadingMedia.dims && Math.abs(loadingMedia.dims.width - loadingMedia.dims.height) <= 2
  );

  const renderAssetCard = (
    title: string,
    targetPath: string,
    media: LoadedMedia,
    aspect: number,
    minWidth: number
  ) => {
    const entry = assets.find((a) => a.path === targetPath);
    return (
      <div className="p-2.5 bg-[var(--bg-canvas)] border border-[var(--border)] rounded-[2px] flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-medium text-[var(--text-primary)]">{title}</span>
          <span className="font-mono-tech text-[10px] text-[var(--text-muted)]">
            {media.dims ? `${media.dims.width}×${media.dims.height}` : 'missing'}
          </span>
        </div>

        <div className="h-20 checkerboard border border-[var(--border)] flex items-center justify-center p-2 overflow-hidden">
          {media.url ? (
            <img src={media.url} alt={title} className="max-w-full max-h-full object-contain pixelated" />
          ) : (
            <span className="font-mono-tech text-[10px] text-[var(--text-muted)]">
              Not loaded
            </span>
          )}
        </div>

        <div className="flex flex-wrap gap-1">
          <ToolButton
            size="xs"
            variant="primary"
            onClick={() => {
              pendingUploadTargetRef.current = { path: targetPath, aspect, minWidth };
              logoUploadRef.current?.click();
            }}
          >
            <PixelIcon name="upload" size={16} />
            Upload PNG
          </ToolButton>
          <ToolButton
            size="xs"
            disabled={!media.url}
            onClick={() => void handleSmartFitCurrent(targetPath, aspect, minWidth)}
            title={`Center & pad to ${aspect}:1 aspect ratio`}
          >
            Smart Fit
          </ToolButton>
          <ToolButton size="xs" variant="ghost" onClick={() => setActivePath(targetPath)}>
            <PixelIcon name="pencil" size={16} />
            Pixel Studio
          </ToolButton>
          <ToolButton size="xs" variant="ghost" disabled={!media.url} onClick={() => void openPixelizeForPath(targetPath)}>
            <PixelIcon name="pixelize" size={16} />
            Pixelize
          </ToolButton>
          <ToolButton size="xs" variant="ghost" onClick={() => setCloneTargetPath(targetPath)}>
            <PixelIcon name="copy" size={16} />
            Clone
          </ToolButton>
          {entry?.edited && (
            <ToolButton
              size="xs"
              variant="ghost"
              onClick={() => void resetAssetToVanilla([targetPath]).then(() => refreshAllMedia())}
            >
              <PixelIcon name="refresh" size={16} />
              Vanilla
            </ToolButton>
          )}
        </div>
      </div>
    );
  };

  const buttonTextureSlots = buttonTextures.isLegacy
    ? [
        {
          label: 'Legacy Widgets Sheet',
          path: TITLE_SCREEN_PATHS.legacyWidgets,
          url: buttonTextures.normalUrl,
        },
      ]
    : [
        {
          label: 'Normal Button',
          path: TITLE_SCREEN_PATHS.modernButtons.normal,
          url: buttonTextures.normalUrl,
        },
        {
          label: 'Highlighted (Hover)',
          path: TITLE_SCREEN_PATHS.modernButtons.highlighted,
          url: buttonTextures.highlightedUrl,
        },
        {
          label: 'Disabled Button',
          path: TITLE_SCREEN_PATHS.modernButtons.disabled,
          url: buttonTextures.disabledUrl,
        },
      ];

  const { getItemById, resolveItemBytes, pendingEditorAction, consumeEditorAction } = useMediaBin();
  const [stageDragOver, setStageDragOver] = useState(false);

  const applyMediaBinImageToTitle = useCallback(
    async (itemId: string) => {
      const item = getItemById(itemId);
      if (!item || item.kind !== 'image') {
        if (item) pushToast('Drop an image from Media Bin onto the Title Screen Studio.', 'warning');
        return;
      }
      const bytes = await resolveItemBytes(item);
      if (!bytes) return;
      try {
        const targetPath =
          tab === 'loading'
            ? TITLE_SCREEN_PATHS.loadingLogo
            : tab === 'logo'
              ? TITLE_SCREEN_PATHS.logo
              : TITLE_SCREEN_PATHS.logo;
        const canvas = await decodeBufferToCanvas(bytes, item.mimeType || 'image/png');
        const vanBin = await readVanillaAssetData(targetPath);
        setPixelizeTarget({
          path: targetPath,
          sourceCanvas: canvas,
          existingCanvas: null,
          vanillaDims:
            vanBin?.width && vanBin?.height
              ? { width: vanBin.width, height: vanBin.height }
              : null,
        });
      } catch {
        pushToast(`Could not decode "${item.name}".`, 'error');
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [getItemById, resolveItemBytes, tab, readVanillaAssetData, pushToast]
  );

  useEffect(() => {
    if (!pendingEditorAction) return;
    const item = getItemById(pendingEditorAction.itemId);
    if (!item || item.kind !== 'image') return;
    const act = pendingEditorAction;
    consumeEditorAction(act.seq);
    void applyMediaBinImageToTitle(act.itemId);
  }, [pendingEditorAction, getItemById, consumeEditorAction, applyMediaBinImageToTitle]);

  return (
    <div
      className={`relative flex-1 min-h-0 flex flex-col bg-[var(--bg-app)] ${
        stageDragOver ? 'ring-2 ring-inset ring-[var(--accent)]' : ''
      }`}
      onDragOver={(e) => {
        if (!hasMediaBinDrag(e.dataTransfer)) return;
        e.preventDefault();
        setStageDragOver(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
        setStageDragOver(false);
      }}
      onDrop={(e) => {
        const payload = parseMediaBinDrag(e.dataTransfer);
        if (!payload) return;
        e.preventDefault();
        setStageDragOver(false);
        void applyMediaBinImageToTitle(payload.itemId);
      }}
    >
      <input
        ref={logoUploadRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) void handleLogoFileSelected(f);
        }}
      />
      <input
        ref={jarUploadRef}
        type="file"
        accept=".jar"
        className="hidden"
        onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (!f) return;
          const rec = await importJar(f);
          if (rec) {
            await updateActiveProject({
              jarId: rec.id,
              versionName: rec.versionName,
              packFormat: rec.packFormat,
            });
            refreshAllMedia();
          }
        }}
      />

      {/* Top Studio Header Bar (zero decorative icons beside heading) */}
      <div className="min-h-9 py-1 px-3 shrink-0 flex flex-wrap items-center justify-between gap-2 bg-[var(--bg-panel)] border-b border-[var(--border)]">
        <div className="flex items-center gap-2">
          <h2 className="text-xs font-semibold text-[var(--text-primary)] tracking-tight">
            Title Screen Studio
          </h2>
          <span className="font-mono-tech text-[10px] px-1.5 py-0.5 bg-[var(--bg-elevated)] border border-[var(--border)] rounded-[2px] text-[var(--text-muted)]">
            {buttonTextures.isLegacy ? 'Legacy widgets.png' : '1.20.2+ Sprites'}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <ToolButton
            size="xs"
            active={previewLoadingScreen}
            onClick={() => setPreviewLoadingScreen((v) => !v)}
          >
            Preview Loading Screen
          </ToolButton>
          <ToolButton
            size="xs"
            active={showSafeZones}
            onClick={() => setShowSafeZones((v) => !v)}
          >
            Safe-Zone Guides
          </ToolButton>
          <ToolButton size="xs" variant="ghost" onClick={handleNextRandomSplash}>
            <PixelIcon name="shuffle" size={16} />
            Next Random Splash
          </ToolButton>
          <ToolButton
            size="xs"
            variant="ghost"
            active={expanded}
            onClick={() => setExpanded((v) => !v)}
          >
            {expanded ? 'Show Inspector' : 'Fullscreen Preview'}
          </ToolButton>
        </div>
      </div>

      {/* Main Docked Split Layout */}
      <div className="flex-1 min-h-0 flex">
        <TitleScreenPreview
          panoramaUrls={panoramaUrls}
          panoramaOverlayUrl={panoramaOverlayUrl}
          logoUrl={logoMedia.url}
          editionUrl={editionMedia.url}
          loadingLogoUrl={loadingMedia.url}
          loadingLogoIsSquare={loadingLogoIsSquare}
          buttonTextures={buttonTextures}
          splashText={splashLines[selectedSplashIdx] ?? null}
          menuLabels={menuDraft}
          activeTab={tab}
          onSelectTab={(nextTab) => {
            setTab(nextTab);
            if (nextTab === 'loading') setPreviewLoadingScreen(true);
            else setPreviewLoadingScreen(false);
          }}
          previewLoadingScreen={previewLoadingScreen}
          monochromeLoading={monochromeLoading}
          showSafeZones={showSafeZones}
          expanded={expanded}
          onToggleExpanded={() => setExpanded((v) => !v)}
          onNextSplash={handleNextRandomSplash}
          onOpenJarPicker={() => jarUploadRef.current?.click()}
        />

        {/* Right Docked Inspector */}
        {!expanded && (
          <>
          <div
            onPointerDown={inspectorSplit.handlePointerDown}
            data-dragging={inspectorSplit.dragging}
            className="dock-splitter-col"
          />
          <aside
            style={{ width: inspectorSplit.size }}
            className="shrink-0 h-full flex flex-col bg-[var(--bg-panel)] border-l border-[var(--border)] min-h-0"
          >
            {/* Flush Bottom-Bordered Tab Strip */}
            <div className="h-8 shrink-0 flex border-b border-[var(--border)] bg-[var(--bg-app)]">
              {INSPECTOR_TABS.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    setTab(t.id);
                    if (t.id === 'loading') setPreviewLoadingScreen(true);
                    else if (previewLoadingScreen) setPreviewLoadingScreen(false);
                  }}
                  className={`flex-1 h-full text-[11px] font-medium cursor-pointer border-b-2 transition-colors ${
                    tab === t.id
                      ? 'border-[var(--accent)] text-[var(--text-primary)] bg-[var(--bg-panel)]'
                      : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {tab === 'panorama' && (
              <PanoramaInspector
                panoramaUrls={panoramaUrls}
                panoramaDims={panoramaDims}
                onAssetsUpdated={refreshAllMedia}
                onOpenCloneModal={(p) => setCloneTargetPath(p)}
              />
            )}

            {tab === 'logo' && (
              <div className="flex-1 min-h-0 overflow-auto p-3 flex flex-col gap-3">
                <div className="flex items-center justify-between px-2 py-1.5 bg-[var(--bg-canvas)] border border-[var(--border)] rounded-[2px]">
                  <ToggleSwitch
                    checked={smartFitOnUpload}
                    onChange={setSmartFitOnUpload}
                    label="Smart Fit & Pad on Upload"
                  />
                  <span className="font-mono-tech text-[9px] text-[var(--text-muted)]">Ctrl+V</span>
                </div>
                {renderAssetCard('Minecraft Logo (minecraft.png)', TITLE_SCREEN_PATHS.logo, logoMedia, 4, 512)}
                {renderAssetCard('Edition Subtitle (edition.png)', TITLE_SCREEN_PATHS.edition, editionMedia, 8, 512)}
              </div>
            )}

            {tab === 'loading' && (
              <div className="flex-1 min-h-0 overflow-auto p-3 flex flex-col gap-3">
                <div className="p-2.5 bg-[var(--bg-canvas)] border border-[var(--border)] rounded-[2px] flex flex-col gap-2">
                  <ToggleSwitch
                    checked={previewLoadingScreen}
                    onChange={setPreviewLoadingScreen}
                    label="Preview Loading Screen"
                  />
                  <ToggleSwitch
                    checked={monochromeLoading}
                    onChange={setMonochromeLoading}
                    label="Monochrome Dark (#121214)"
                  />
                </div>
                <div className="flex items-center justify-between px-2 py-1.5 bg-[var(--bg-canvas)] border border-[var(--border)] rounded-[2px]">
                  <ToggleSwitch
                    checked={smartFitOnUpload}
                    onChange={setSmartFitOnUpload}
                    label="Smart Fit & Pad on Upload"
                  />
                </div>
                {renderAssetCard(
                  'Mojang Studios Logo (mojangstudios.png)',
                  TITLE_SCREEN_PATHS.loadingLogo,
                  loadingMedia,
                  1,
                  512
                )}
              </div>
            )}

            {tab === 'splashes' && (
              <div className="flex-1 min-h-0 flex flex-col">
                <div className="p-2.5 shrink-0 border-b border-[var(--border)] flex flex-col gap-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inspector-heading">Splashes ({splashLines.length})</span>
                    <div className="flex items-center gap-1">
                      <ToolButton
                        size="xs"
                        variant="ghost"
                        onClick={() => setCloneTargetPath(TITLE_SCREEN_PATHS.splashes)}
                      >
                        <PixelIcon name="copy" size={16} />
                        Clone
                      </ToolButton>
                      <ToolButton
                        size="xs"
                        variant="primary"
                        onClick={() => void handleSaveSplashes()}
                      >
                        <PixelIcon name="save" size={16} />
                        {splashesDirty ? 'Save Splashes *' : 'Save Splashes'}
                      </ToolButton>
                    </div>
                  </div>
                  <input
                    type="text"
                    value={splashSearch}
                    onChange={(e) => setSplashSearch(e.target.value)}
                    placeholder="Filter splash lines..."
                    className="h-7 px-2 text-xs bg-[var(--bg-canvas)] border border-[var(--border)] rounded-[2px] outline-none focus:border-[var(--accent)]"
                  />
                  <div className="flex gap-1">
                    <input
                      type="text"
                      value={newSplash}
                      onChange={(e) => setNewSplash(e.target.value)}
                      placeholder="Add new splash..."
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && newSplash.trim()) {
                          setSplashLines((prev) => [newSplash.trim(), ...prev]);
                          setNewSplash('');
                          setSelectedSplashIdx(0);
                        }
                      }}
                      className="flex-1 h-7 px-2 text-xs bg-[var(--bg-canvas)] border border-[var(--border)] rounded-[2px] outline-none focus:border-[var(--accent)]"
                    />
                    <ToolButton
                      size="xs"
                      onClick={() => {
                        if (!newSplash.trim()) return;
                        setSplashLines((prev) => [newSplash.trim(), ...prev]);
                        setNewSplash('');
                        setSelectedSplashIdx(0);
                      }}
                    >
                      <PixelIcon name="plus" size={16} />
                      Add
                    </ToolButton>
                  </div>
                </div>

                <div className="flex-1 min-h-0 overflow-auto divide-y divide-[var(--border)] bg-[var(--bg-canvas)]">
                  {filteredSplashes.slice(0, 300).map(({ line, idx }) => (
                    <div
                      key={idx}
                      className={`px-2 py-1 flex items-center gap-1 ${
                        selectedSplashIdx === idx ? 'bg-[var(--accent-muted)]' : ''
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => setSelectedSplashIdx(idx)}
                        title="Preview this splash on the title screen"
                        className={`w-5 h-5 shrink-0 flex items-center justify-center rounded-[2px] cursor-pointer ${
                          selectedSplashIdx === idx
                            ? 'text-[var(--accent)]'
                            : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        <PixelIcon name="pin" size={16} className="scale-75" />
                      </button>
                      <input
                        type="text"
                        value={line}
                        onChange={(e) => {
                          const val = e.target.value;
                          setSplashLines((prev) => prev.map((l, i) => (i === idx ? val : l)));
                        }}
                        className="flex-1 min-w-0 h-6 px-1.5 text-[11px] bg-transparent border border-transparent focus:border-[var(--accent)] focus:bg-[var(--bg-panel)] rounded-[2px] outline-none"
                      />
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => {
                          setSplashLines((prev) => {
                            const next = [...prev];
                            [next[idx - 1], next[idx]] = [next[idx], next[idx - 1]];
                            return next;
                          });
                        }}
                        className="text-[var(--text-muted)] hover:text-[var(--text-primary)] disabled:opacity-25 cursor-pointer"
                        title="Move up"
                      >
                        <PixelIcon name="arrow-up" size={16} className="scale-75" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === splashLines.length - 1}
                        onClick={() => {
                          setSplashLines((prev) => {
                            const next = [...prev];
                            [next[idx + 1], next[idx]] = [next[idx], next[idx + 1]];
                            return next;
                          });
                        }}
                        className="text-[var(--text-muted)] hover:text-[var(--text-primary)] disabled:opacity-25 cursor-pointer"
                        title="Move down"
                      >
                        <PixelIcon name="arrow-down" size={16} className="scale-75" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setSplashLines((prev) => prev.filter((_, i) => i !== idx))}
                        className="text-[var(--text-muted)] hover:text-[var(--danger)] cursor-pointer"
                        title="Delete line"
                      >
                        <PixelIcon name="trash" size={16} className="scale-75" />
                      </button>
                    </div>
                  ))}
                  {!splashesLoaded && (
                    <div className="p-4 text-[11px] text-[var(--text-muted)] text-center font-mono-tech">
                      texts/splashes.txt not loaded
                    </div>
                  )}
                </div>
              </div>
            )}

            {tab === 'buttons' && (
              <div className="flex-1 min-h-0 overflow-auto p-3 flex flex-col gap-4">
                {/* Menu Language Labels */}
                <section className="flex flex-col gap-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inspector-heading">Menu Labels (en_us.json)</span>
                    <ToolButton
                      size="xs"
                      variant="primary"
                      onClick={() => void handleSaveMenuLabels()}
                    >
                      <PixelIcon name="save" size={16} />
                      {labelsDirty ? 'Save Labels *' : 'Save Labels'}
                    </ToolButton>
                  </div>

                  {/* § Formatting Code Strip */}
                  <div className="flex flex-wrap gap-1 p-1.5 bg-[var(--bg-canvas)] border border-[var(--border)] rounded-[2px]">
                    {MC_COLOR_CODES.map((c) => (
                      <button
                        key={c.code}
                        type="button"
                        title={`§${c.code} ${c.name}`}
                        onClick={() => insertLangCode(c.code)}
                        className="w-4 h-4 border border-black/60 cursor-pointer"
                        style={{ backgroundColor: c.hex }}
                      />
                    ))}
                    <span className="w-px h-4 bg-[var(--border)] mx-0.5" />
                    {MC_FORMAT_CODES.map((f) => (
                      <button
                        key={f.code}
                        type="button"
                        title={`§${f.code} ${f.name}`}
                        onClick={() => insertLangCode(f.code)}
                        className="h-4 px-1 text-[9px] font-mono-tech bg-[var(--bg-elevated)] border border-[var(--border)] hover:border-[var(--accent)] cursor-pointer"
                      >
                        §{f.code}
                      </button>
                    ))}
                  </div>

                  <div className="flex flex-col gap-2">
                    {TITLE_MENU_LANG_KEYS.map((item) => (
                      <label key={item.key} className="flex flex-col gap-1">
                        <span className="flex items-center justify-between text-[10px] font-mono-tech text-[var(--text-muted)]">
                          <span>{item.label}</span>
                          <span>{item.key}</span>
                        </span>
                        <input
                          type="text"
                          value={menuDraft[item.key] ?? ''}
                          placeholder={item.fallback}
                          onFocus={() => setActiveLangKey(item.key)}
                          onChange={(e) =>
                            setMenuDraft((prev) => ({ ...prev, [item.key]: e.target.value }))
                          }
                          className={`h-7 px-2 text-xs bg-[var(--bg-canvas)] border rounded-[2px] outline-none ${
                            activeLangKey === item.key
                              ? 'border-[var(--accent)]'
                              : 'border-[var(--border)]'
                          }`}
                        />
                      </label>
                    ))}
                  </div>
                </section>

                <div className="h-px bg-[var(--border)]" />

                {/* Button Texture Slots */}
                <section className="flex flex-col gap-2">
                  <span className="inspector-heading">Button Textures</span>
                  {buttonTextureSlots.map((slot) => {
                    const entry = assets.find((a) => a.path === slot.path);
                    return (
                      <div
                        key={slot.path}
                        className="p-2 bg-[var(--bg-canvas)] border border-[var(--border)] rounded-[2px] flex flex-col gap-1.5"
                      >
                        <div className="flex items-center justify-between text-[10px]">
                          <span className="font-medium text-[var(--text-primary)]">{slot.label}</span>
                          <span className="font-mono-tech text-[var(--text-muted)] truncate max-w-[160px]">
                            {slot.path.split('/').pop()}
                          </span>
                        </div>
                        <div className="h-8 checkerboard border border-[var(--border)] flex items-center justify-center px-2 overflow-hidden">
                          {slot.url ? (
                            <img
                              src={slot.url}
                              alt={slot.label}
                              className="w-full h-6 object-fill pixelated"
                            />
                          ) : (
                            <span className="font-mono-tech text-[9px] text-[var(--text-muted)]">
                              not loaded
                            </span>
                          )}
                        </div>
                        <div className="flex flex-wrap gap-1">
                          <ToolButton size="xs" variant="ghost" onClick={() => setActivePath(slot.path)}>
                            <PixelIcon name="pencil" size={16} />
                            Pixel Studio
                          </ToolButton>
                          <ToolButton size="xs" variant="ghost" onClick={() => setCloneTargetPath(slot.path)}>
                            <PixelIcon name="copy" size={16} />
                            Clone
                          </ToolButton>
                          {entry?.edited && (
                            <ToolButton
                              size="xs"
                              variant="ghost"
                              onClick={() => void resetAssetToVanilla([slot.path]).then(() => refreshAllMedia())}
                            >
                              <PixelIcon name="refresh" size={16} />
                              Vanilla
                            </ToolButton>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </section>
              </div>
            )}
          </aside>
          </>
        )}
      </div>

      {cloneTargetPath && (
        <CloneAssetModal
          targetPath={cloneTargetPath}
          onApply={handleCloneApply}
          onClose={() => setCloneTargetPath(null)}
        />
      )}

      {pixelizeTarget && (
        <PixelizeModal
          sourceCanvas={pixelizeTarget.sourceCanvas}
          existingCanvas={pixelizeTarget.existingCanvas}
          vanillaDims={pixelizeTarget.vanillaDims}
          currentDims={{
            width: pixelizeTarget.sourceCanvas.width,
            height: pixelizeTarget.sourceCanvas.height,
          }}
          packResolution={activeProject?.targetResolution ?? 16}
          isFromImport={false}
          onClose={() => setPixelizeTarget(null)}
          onReplace={async (imgData) => {
            const buf = await encodePngRgba(imgData.width, imgData.height, imgData.data);
            await saveAssetEdit(pixelizeTarget.path, buf, {
              markStatus: 'completed',
              mimeType: 'image/png',
            });
            setPixelizeTarget(null);
            refreshAllMedia();
            pushToast(`Pixelized ${pixelizeTarget.path.split('/').pop()}.`, 'success');
          }}
          onAddAsLayer={async (imgData) => {
            const buf = await encodePngRgba(imgData.width, imgData.height, imgData.data);
            await saveAssetEdit(pixelizeTarget.path, buf, {
              markStatus: 'completed',
              mimeType: 'image/png',
            });
            setPixelizeTarget(null);
            refreshAllMedia();
            pushToast(`Saved pixelized ${pixelizeTarget.path.split('/').pop()}.`, 'success');
          }}
        />
      )}
    </div>
  );
};
