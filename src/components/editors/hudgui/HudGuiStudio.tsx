import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  consumePendingHudGuiTab,
  type HudStudioTab,
} from '../../../core/hudGui';
import { encodePngRgba } from '../../../core/pngCodec';
import { useProject } from '../../../state/ProjectContext';
import { ToolButton } from '../../ui/ToolButton';
import { PixelIcon } from '../../ui/PixelIcon';
import { CloneAssetModal, type CloneSelectionPayload } from '../../modals/CloneAssetModal';
import { PixelizeModal } from '../texture/PixelizeModal';
import { HudSimulatorTab } from './HudSimulatorTab';
import { ContainerNineSliceTab } from './ContainerNineSliceTab';
import { DarkModeGuiTab } from './DarkModeGuiTab';

async function decodeBufferToCanvas(buf: ArrayBuffer): Promise<HTMLCanvasElement> {
  const url = URL.createObjectURL(new Blob([buf], { type: 'image/png' }));
  try {
    const img = new Image();
    await new Promise<void>((res, rej) => {
      img.onload = () => res();
      img.onerror = () => rej(new Error('Failed to decode PNG'));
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

const STUDIO_TABS: { id: HudStudioTab; label: string }[] = [
  { id: 'hud', label: 'HUD Simulator' },
  { id: 'containers', label: 'Containers & 9-Slice' },
  { id: 'dark-mode', label: 'Dark Mode GUI' },
];

export const HudGuiStudio: React.FC = () => {
  const {
    activeProject,
    assets,
    readAssetData,
    saveAssetEdit,
    resetAssetToVanilla,
    setActivePath,
    pushToast,
  } = useProject();

  const [tab, setTab] = useState<HudStudioTab>('hud');
  const [reloadTick, setReloadTick] = useState(0);
  const [cloneTargetPath, setCloneTargetPath] = useState<string | null>(null);
  const [pixelizeState, setPixelizeState] = useState<{
    path: string;
    sourceCanvas: HTMLCanvasElement;
    vanillaDims: { width: number; height: number } | null;
  } | null>(null);

  useEffect(() => {
    const pending = consumePendingHudGuiTab();
    if (pending) setTab(pending);
  }, []);

  const isLegacy = useMemo(() => {
    if (!activeProject) return false;
    if (activeProject.packFormat > 0 && activeProject.packFormat < 18) return true;
    const hasModern = assets.some((a) =>
      a.path.includes('assets/minecraft/textures/gui/sprites/hud/')
    );
    const hasLegacy = assets.some(
      (a) => a.path === 'assets/minecraft/textures/gui/icons.png'
    );
    return !hasModern && hasLegacy;
  }, [activeProject, assets]);

  const bumpReload = useCallback(() => setReloadTick((n) => n + 1), []);

  const handleOpenSprite = useCallback(
    (path: string) => {
      setActivePath(path);
    },
    [setActivePath]
  );

  const handleRequestPixelize = useCallback(
    async (path: string) => {
      const bin = await readAssetData(path);
      if (!bin) {
        pushToast(`Cannot pixelize ${path.split('/').pop()} — asset not loaded.`, 'error');
        return;
      }
      const c = await decodeBufferToCanvas(bin.data);
      setPixelizeState({
        path,
        sourceCanvas: c,
        vanillaDims: { width: c.width, height: c.height },
      });
    },
    [readAssetData, pushToast]
  );

  const handleResetSprite = useCallback(
    async (path: string) => {
      await resetAssetToVanilla([path]);
      bumpReload();
      pushToast(`Restored vanilla ${path.split('/').pop()}.`, 'info');
    },
    [resetAssetToVanilla, bumpReload, pushToast]
  );

  const handleCloneApply = async (payload: CloneSelectionPayload) => {
    if (!cloneTargetPath) return;
    await saveAssetEdit(cloneTargetPath, payload.data, {
      markStatus: payload.action === 'save-now' ? 'completed' : 'wip',
      mimeType: payload.mimeType || 'image/png',
    });
    setCloneTargetPath(null);
    bumpReload();
    pushToast(
      `Cloned ${payload.sourcePath.split('/').pop()} → ${cloneTargetPath.split('/').pop()}.`,
      'success'
    );
  };

  const commitPixelized = async (imgData: ImageData) => {
    if (!pixelizeState) return;
    const pngBuf = await encodePngRgba(imgData.width, imgData.height, imgData.data);
    await saveAssetEdit(pixelizeState.path, pngBuf, {
      markStatus: 'wip',
      mimeType: 'image/png',
    });
    setPixelizeState(null);
    bumpReload();
    pushToast(`Saved pixelized ${pixelizeState.path.split('/').pop()}.`, 'success');
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-[#121214] overflow-hidden">
      {/* Header */}
      <header className="h-10 px-3 shrink-0 flex items-center justify-between gap-3 bg-[#18181b] border-b border-[#2e2e33]">
        <div className="flex items-center gap-2.5 min-w-0">
          <h1 className="text-xs font-semibold text-[#f4f4f5] whitespace-nowrap">
            HUD &amp; GUI Studio
          </h1>
          <span className="px-1.5 py-0.5 bg-[#222226] border border-[#2e2e33] font-mono-tech text-[9px] uppercase text-[#a1a1aa]">
            {isLegacy ? 'Legacy Atlas' : '1.20.2+ Sprites'}
          </span>
        </div>

        <div className="flex items-center gap-1">
          {STUDIO_TABS.map((t) => (
            <ToolButton
              key={t.id}
              size="xs"
              active={tab === t.id}
              onClick={() => setTab(t.id)}
            >
              {t.label}
            </ToolButton>
          ))}
          <span className="w-px h-4 bg-[#2e2e33] mx-1" />
          <ToolButton size="xs" variant="ghost" onClick={bumpReload} title="Reload previews">
            <PixelIcon name="refresh" size={16} />
          </ToolButton>
        </div>
      </header>

      {/* Active Tab Content */}
      {tab === 'hud' && (
        <HudSimulatorTab
          isLegacy={isLegacy}
          reloadTick={reloadTick}
          onOpenSpriteInEditor={handleOpenSprite}
          onRequestClone={(p) => setCloneTargetPath(p)}
          onRequestPixelize={(p) => void handleRequestPixelize(p)}
          onResetSprite={handleResetSprite}
        />
      )}
      {tab === 'containers' && (
        <ContainerNineSliceTab
          reloadTick={reloadTick}
          onOpenSpriteInEditor={handleOpenSprite}
          onRequestClone={(p) => setCloneTargetPath(p)}
          onRequestPixelize={(p) => void handleRequestPixelize(p)}
          onResetSprite={handleResetSprite}
        />
      )}
      {tab === 'dark-mode' && <DarkModeGuiTab onApplied={bumpReload} />}

      {cloneTargetPath && (
        <CloneAssetModal
          targetPath={cloneTargetPath}
          onApply={handleCloneApply}
          onClose={() => setCloneTargetPath(null)}
        />
      )}

      {pixelizeState && (
        <PixelizeModal
          sourceCanvas={pixelizeState.sourceCanvas}
          existingCanvas={pixelizeState.sourceCanvas}
          vanillaDims={pixelizeState.vanillaDims}
          currentDims={{
            width: pixelizeState.sourceCanvas.width,
            height: pixelizeState.sourceCanvas.height,
          }}
          packResolution={activeProject?.targetResolution ?? 16}
          isFromImport={false}
          onReplace={(imgData) => void commitPixelized(imgData)}
          onAddAsLayer={(imgData) => void commitPixelized(imgData)}
          onClose={() => setPixelizeState(null)}
        />
      )}
    </div>
  );
};
