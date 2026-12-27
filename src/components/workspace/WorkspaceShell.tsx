import React, { useRef, useState } from 'react';
import { useProject } from '../../state/ProjectContext';
import { TopMenuBar } from './TopMenuBar';
import { StatusBar } from './StatusBar';
import { NavigationPane } from './NavigationPane';
import { MediaBinPanel } from './MediaBinPanel';
import { DockablePanel } from './DockablePanel';
import { DockZoneContainer, FloatingDockLayer } from './DockZoneContainer';
import { RelatedFilesPanel } from './RelatedFilesPanel';
import { useWorkspaceLayout } from '../../state/WorkspaceLayoutContext';
import { EmptyState } from '../ui/EmptyState';
import { TextureEditor, BatchColorGradingView } from '../editors/texture/TextureEditor';
import { AudioEditor } from '../editors/audio/AudioEditor';
import { SoundsJsonEditor } from '../editors/audio/SoundsJsonEditor';
import { Model3DEditor } from '../editors/Model3DEditor';
import { BlockstateEditor } from '../editors/BlockstateEditor';
import { ItemDefinitionEditor } from '../editors/ItemDefinitionEditor';
import { GenericJsonTextEditor } from '../editors/GenericJsonTextEditor';
import { LangEditor } from '../editors/LangEditor';
import { TextsEditor } from '../editors/TextsEditor';
import { PackMcmetaEditor } from '../editors/PackMcmetaEditor';
import { ColormapEditor } from '../editors/ColormapEditor';
import { FontEmojiStudio } from '../editors/font/FontEmojiStudio';
import { ModdedExtensionsStudio } from '../editors/extensions/ModdedExtensionsStudio';
import { TitleScreenStudio } from '../editors/titlescreen/TitleScreenStudio';
import { HudGuiStudio } from '../editors/hudgui/HudGuiStudio';
import { PaintingStudio } from '../editors/painting/PaintingStudio';
import { BiomeDioramaView } from '../editors/diorama/BiomeDioramaView';
import { TITLE_SCREEN_STUDIO_PATH } from '../../core/titleScreen';
import { HUD_GUI_STUDIO_PATH } from '../../core/hudGui';
import { PAINTING_STUDIO_PATH } from '../../core/paintings';
import { BIOME_DIORAMA_STUDIO_PATH } from '../../core/biomeDiorama';
import { FONT_STUDIO_PATH } from '../../core/fontStudio';
import { EXTENSIONS_STUDIO_PATH } from '../../core/moddedExtensions';

export const WorkspaceShell: React.FC = () => {
  const {
    activeProject,
    activePath,
    batchGradingActive,
    assets,
    jars,
    importJar,
    setActiveModal,
    updateActiveProject,
    externalChangedPaths,
    reloadFromDisk,
    dismissExternalChanges,
  } = useProject();

  const {
    layout,
    mountedPanels,
    draggingPanelId,
    setLeftWidth,
    setRightWidth,
    setBottomHeight,
  } = useWorkspaceLayout();

  const [forcePixelForColormap, setForcePixelForColormap] = useState(false);
  const [dismissedUpgradeBannerFor, setDismissedUpgradeBannerFor] = useState<string | null>(null);
  const [dragAxis, setDragAxis] = useState<'left' | 'right' | 'bottom' | null>(null);
  const jarInputRef = useRef<HTMLInputElement>(null);

  const hasZonePanels = (z: 'left' | 'right' | 'bottom') =>
    Array.from(mountedPanels).some(
      (id) => layout.panels[id].zone === z && !layout.hiddenPanels.includes(id)
    );

  const showLeftDock = hasZonePanels('left') || draggingPanelId !== null;
  const showRightDock = hasZonePanels('right') || draggingPanelId !== null;
  const showBottomDock = hasZonePanels('bottom') || draggingPanelId !== null;

  const startResizeLeft = (e: React.PointerEvent) => {
    e.preventDefault();
    setDragAxis('left');
    const onMove = (ev: PointerEvent) => setLeftWidth(ev.clientX);
    const onUp = () => {
      setDragAxis(null);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const startResizeRight = (e: React.PointerEvent) => {
    e.preventDefault();
    setDragAxis('right');
    const onMove = (ev: PointerEvent) => setRightWidth(window.innerWidth - ev.clientX);
    const onUp = () => {
      setDragAxis(null);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const startResizeBottom = (e: React.PointerEvent) => {
    e.preventDefault();
    setDragAxis('bottom');
    const startY = e.clientY;
    const origH = layout.bottomHeight;
    const onMove = (ev: PointerEvent) => setBottomHeight(origH + (startY - ev.clientY));
    const onUp = () => {
      setDragAxis(null);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const linkedJar = activeProject?.jarId ? jars.find((j) => j.id === activeProject.jarId) : undefined;
  const newestJarFormat = jars.reduce((max, j) => (j.packFormat > max ? j.packFormat : max), 0);
  const targetCompareFormat = linkedJar?.packFormat ?? (newestJarFormat > 0 ? newestJarFormat : 46);
  const showOutdatedBanner = Boolean(
    activeProject &&
      activeProject.packFormat < targetCompareFormat &&
      dismissedUpgradeBannerFor !== `${activeProject.id}:${activeProject.packFormat}`
  );

  const renderCenterEditor = () => {
    if (batchGradingActive) {
      return <BatchColorGradingView />;
    }

    if (!activePath) {
      if (!activeProject?.jarId && assets.length <= 1) {
        return (
          <EmptyState
            title="No textures loaded"
            message="Load a local Minecraft client .jar file (e.g. 1.21.4.jar) to browse and edit real vanilla textures, sounds, models, and language files."
            actions={[
              {
                label: 'Select Version .jar File',
                icon: 'cube',
                variant: 'primary',
                onClick: () => jarInputRef.current?.click(),
              },
              {
                label: 'Project Settings',
                icon: 'settings',
                onClick: () => setActiveModal('project-settings'),
              },
            ]}
          />
        );
      }

      return (
        <EmptyState
          title="Select an asset to edit"
          message="Choose a texture, sound, model, blockstate, language file, or pack.mcmeta from the navigation pane."
        />
      );
    }

    const lower = activePath.toLowerCase();

    if (activePath === TITLE_SCREEN_STUDIO_PATH) return <TitleScreenStudio />;
    if (activePath === HUD_GUI_STUDIO_PATH) return <HudGuiStudio />;
    if (activePath === PAINTING_STUDIO_PATH) return <PaintingStudio />;
    if (activePath === BIOME_DIORAMA_STUDIO_PATH) return <BiomeDioramaView />;
    if (activePath === FONT_STUDIO_PATH) return <FontEmojiStudio />;
    if (activePath === EXTENSIONS_STUDIO_PATH) return <ModdedExtensionsStudio />;
    if (lower === 'pack.mcmeta') return <PackMcmetaEditor />;
    if (lower.includes('/colormap/') && lower.endsWith('.png') && !forcePixelForColormap) {
      return <ColormapEditor path={activePath} onSwitchToPixel={() => setForcePixelForColormap(true)} />;
    }
    if (lower.endsWith('.png')) return <TextureEditor path={activePath} />;
    if (lower.endsWith('.png.mcmeta')) {
      return <TextureEditor path={activePath.slice(0, -'.mcmeta'.length)} />;
    }
    if (lower.endsWith('.ogg') || lower.endsWith('.wav') || lower.endsWith('.mp3') || lower.endsWith('.flac')) {
      return <AudioEditor path={activePath} />;
    }
    if (lower.endsWith('sounds.json')) return <SoundsJsonEditor path={activePath} />;
    if (lower.includes('/models/') && lower.endsWith('.json')) return <Model3DEditor path={activePath} />;
    if (lower.includes('/items/') && lower.endsWith('.json')) return <ItemDefinitionEditor path={activePath} />;
    if (lower.includes('/blockstates/') && lower.endsWith('.json')) return <BlockstateEditor path={activePath} />;
    if (lower.includes('/lang/') && lower.endsWith('.json')) return <LangEditor path={activePath} />;
    if (lower.includes('/font/') && lower.endsWith('.json')) return <FontEmojiStudio initialFontPath={activePath} />;
    if (lower.endsWith('.txt')) return <TextsEditor path={activePath} />;
    if (
      lower.endsWith('.json') ||
      lower.endsWith('.mcmeta') ||
      lower.endsWith('.fsh') ||
      lower.endsWith('.vsh') ||
      lower.endsWith('.glsl') ||
      lower.endsWith('.properties') ||
      lower.endsWith('.cfg')
    ) {
      return <GenericJsonTextEditor path={activePath} />;
    }

    return (
      <EmptyState
        title="Unsupported asset format"
        message={`PackItUp does not yet include a dedicated editor for ${activePath}.`}
      />
    );
  };

  return (
    <div className="h-screen w-screen overflow-hidden flex flex-col bg-[var(--bg-app)] text-[var(--text-primary)]">
      <input
        ref={jarInputRef}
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
          }
        }}
      />

      <TopMenuBar />

      {/* Register Asset Explorer & Media Bin as live dockable panels (default left tab group) */}
      <DockablePanel id="explorer" title="Asset Explorer">
        <NavigationPane />
      </DockablePanel>
      <DockablePanel id="media-bin" title="Media Bin">
        <MediaBinPanel />
      </DockablePanel>

      {/* Register Related Files panel (default bottom-right) for real project assets */}
      {activePath &&
        activePath !== TITLE_SCREEN_STUDIO_PATH &&
        activePath !== HUD_GUI_STUDIO_PATH &&
        activePath !== PAINTING_STUDIO_PATH &&
        activePath !== BIOME_DIORAMA_STUDIO_PATH &&
        activePath !== FONT_STUDIO_PATH &&
        activePath !== EXTENSIONS_STUDIO_PATH && (
          <DockablePanel id="related-files" title="Related Files">
            <RelatedFilesPanel activePath={activePath} />
          </DockablePanel>
        )}

      <div className="flex-1 min-h-0 flex relative overflow-hidden">
        {showLeftDock && (
          <>
            <DockZoneContainer
              zone="left"
              style={{ width: hasZonePanels('left') ? layout.leftWidth : 120 }}
              className="border-r border-[var(--border)]"
            />
            {hasZonePanels('left') && (
              <div
                onPointerDown={startResizeLeft}
                data-dragging={dragAxis === 'left'}
                className="dock-splitter-col"
              />
            )}
          </>
        )}

        {/* Center Main Column + Bottom Dock */}
        <div className="flex-1 min-w-0 min-h-0 flex flex-col">
          <main className="flex-1 min-w-0 min-h-0 flex flex-col bg-[var(--bg-canvas)]">
            {externalChangedPaths.length > 0 && (
              <div className="px-3 py-1.5 shrink-0 flex items-center justify-between gap-2 bg-[#1a221d] border-b border-[#3ea66b]/50 text-[11px] text-[#f4f4f5]">
                <span className="truncate">
                  External changes detected in pack folder (<span className="font-mono-tech text-[#3ea66b]">{externalChangedPaths.length}</span> file{externalChangedPaths.length === 1 ? '' : 's'}).
                </span>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => void reloadFromDisk()}
                    className="h-5 px-2 bg-[#3ea66b] hover:bg-[#49b879] text-[#121214] font-semibold text-[10px] rounded-[2px] cursor-pointer"
                  >
                    Reload from Disk
                  </button>
                  <button
                    type="button"
                    onClick={dismissExternalChanges}
                    className="text-[10px] font-mono-tech text-[#a1a1aa] hover:text-[#f4f4f5] cursor-pointer px-1"
                  >
                    Dismiss
                  </button>
                </div>
              </div>
            )}
            {showOutdatedBanner && activeProject && (
              <div className="px-3 py-1.5 shrink-0 flex items-center justify-between gap-2 bg-[#221d14] border-b border-[#d99b38]/50 text-[11px] text-[#f4f4f5]">
                <span className="truncate">
                  This pack targets older <span className="font-mono-tech text-[#d99b38]">pack_format {activeProject.packFormat}</span>
                  {linkedJar
                    ? ` (linked JAR ${linkedJar.versionName} uses fmt ${linkedJar.packFormat}).`
                    : ` (newer target fmt ${targetCompareFormat} available).`}
                </span>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setActiveModal('version-upgrader')}
                    className="h-5 px-2 bg-[#d99b38] hover:bg-[#e5aa49] text-[#121214] font-semibold text-[10px] rounded-[2px] cursor-pointer"
                  >
                    Upgrade / Port Version...
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setDismissedUpgradeBannerFor(`${activeProject.id}:${activeProject.packFormat}`)
                    }
                    className="text-[10px] font-mono-tech text-[#a1a1aa] hover:text-[#f4f4f5] cursor-pointer px-1"
                  >
                    Dismiss
                  </button>
                </div>
              </div>
            )}
            {renderCenterEditor()}
          </main>

          {showBottomDock && (
            <>
              {hasZonePanels('bottom') && (
                <div
                  onPointerDown={startResizeBottom}
                  data-dragging={dragAxis === 'bottom'}
                  className="dock-splitter-row"
                />
              )}
              <DockZoneContainer
                zone="bottom"
                style={{ height: hasZonePanels('bottom') ? layout.bottomHeight : 88 }}
                className="border-t border-[var(--border)]"
              />
            </>
          )}
        </div>

        {showRightDock && (
          <>
            {hasZonePanels('right') && (
              <div
                onPointerDown={startResizeRight}
                data-dragging={dragAxis === 'right'}
                className="dock-splitter-col"
              />
            )}
            <DockZoneContainer
              zone="right"
              style={{ width: hasZonePanels('right') ? layout.rightWidth : 120 }}
              className="border-l border-[var(--border)]"
            />
          </>
        )}
      </div>

      <FloatingDockLayer />

      <StatusBar />
    </div>
  );
};
