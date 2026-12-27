import React, { useEffect, useRef, useState } from 'react';
import { useProject } from '../../state/ProjectContext';
import type { NavViewMode } from '../../core/types';
import { loadResourcePackZip } from '../../core/jarLoader';
import { TITLE_SCREEN_STUDIO_PATH } from '../../core/titleScreen';
import { HUD_GUI_STUDIO_PATH } from '../../core/hudGui';
import { PAINTING_STUDIO_PATH } from '../../core/paintings';
import { BIOME_DIORAMA_STUDIO_PATH } from '../../core/biomeDiorama';
import { FONT_STUDIO_PATH } from '../../core/fontStudio';
import { EXTENSIONS_STUDIO_PATH } from '../../core/moddedExtensions';
import { PackItUpLogo } from '../ui/PackItUpLogo';
import { UpdateTopBarPill } from '../ui/UpdateControls';
import { useWorkspaceLayout } from '../../state/WorkspaceLayoutContext';

interface MenuItem {
  label?: string;
  shortcut?: string;
  action?: () => void;
  divider?: boolean;
  disabled?: boolean;
  checked?: boolean;
}

export const TopMenuBar: React.FC = () => {
  const {
    isDesktop,
    navigateToLanding,
    activeProject,
    progressStats,
    saveDeltaProject,
    pushToGame,
    pushingToGame,
    lastPushSummary,
    openPackItUpFile,
    openPackItUpNative,
    openResourcePacksInExplorer,
    openExternalPackAsProject,
    closeToLauncher,
    setActiveModal,
    openHelpCenter,
    importJar,
    loadVanillaSoundsFromFolder,
    soundIndexSummary,
    navMode,
    setNavMode,
    preferences,
    updatePreferences,
    selectedPaths,
    resetAssetToVanilla,
    triggerUndo,
    triggerRedo,
    lastBatchUndo,
    undoLastBatchEdit,
    jars,
    pushToast,
    activePath,
    setActivePath,
  } = useProject();

  const { applyPreset, resetLayout, isPanelVisible, togglePanelVisible } = useWorkspaceLayout();

  const [openMenu, setOpenMenu] = useState<string | null>(null);
  const [pushMenuOpen, setPushMenuOpen] = useState(false);
  const barRef = useRef<HTMLDivElement>(null);
  const jarInputRef = useRef<HTMLInputElement>(null);
  const assetsInputRef = useRef<HTMLInputElement>(null);
  const packitupInputRef = useRef<HTMLInputElement>(null);
  const zipPackInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (barRef.current && !barRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
        setPushMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', close);
    return () => window.removeEventListener('mousedown', close);
  }, []);

  const menus: Record<string, MenuItem[]> = {
    File: [
      { label: 'New Resource Pack...', action: () => setActiveModal('new-wizard') },
      {
        label: 'Open .packitup...',
        action: () => (isDesktop ? void openPackItUpNative() : packitupInputRef.current?.click()),
      },
      { label: 'Open Pack (.zip)...', action: () => zipPackInputRef.current?.click() },
      { divider: true },
      { label: 'Save .packitup (Delta)', shortcut: 'Ctrl+S', action: () => void saveDeltaProject(), disabled: !activeProject },
      { label: 'Push to Game', shortcut: 'Ctrl+Shift+P', action: () => void pushToGame(), disabled: !activeProject },
      { label: 'Export Resource Pack...', action: () => setActiveModal('export-pack'), disabled: !activeProject },
      ...(isDesktop
        ? [
            { label: 'Home', action: closeToLauncher },
            { label: 'Open resourcepacks Folder', action: () => void openResourcePacksInExplorer() },
          ]
        : [
            { label: 'Windows App (.exe)...', action: () => setActiveModal('windows-download') },
            { label: 'Back to Home (/)', action: navigateToLanding },
          ]),
      { divider: true },
      { label: 'Close to Launcher', action: closeToLauncher },
    ],
    Edit: [
      { label: 'Undo', shortcut: 'Ctrl+Z', action: triggerUndo },
      { label: 'Redo', shortcut: 'Ctrl+Y', action: triggerRedo },
      ...(lastBatchUndo
        ? [{ label: `Undo ${lastBatchUndo.label} (${lastBatchUndo.count})`, action: () => void undoLastBatchEdit() }]
        : []),
      { divider: true },
      {
        label: `Reset Selected to Vanilla (${selectedPaths.size})`,
        disabled: selectedPaths.size === 0,
        action: () => void resetAssetToVanilla(Array.from(selectedPaths)),
      },
    ],
    View: [
      ...(
        [
          ['explorer', 'File Explorer'],
          ['plain', 'Plain View'],
          ['tree', 'Tag Tree View'],
          ['subjects', 'Subject Grouping'],
          ['grid', 'Contact Sheet / Grid'],
          ['issues', 'Issues & Validation'],
        ] as [NavViewMode, string][]
      ).map(([mode, label]) => ({
        label,
        checked: navMode === mode,
        action: () => setNavMode(mode),
      })),
      { divider: true },
      {
        label: 'Title Screen Studio',
        checked: activePath === TITLE_SCREEN_STUDIO_PATH,
        disabled: !activeProject,
        action: () => setActivePath(TITLE_SCREEN_STUDIO_PATH),
      },
      {
        label: 'HUD & GUI Studio',
        checked: activePath === HUD_GUI_STUDIO_PATH,
        disabled: !activeProject,
        action: () => setActivePath(HUD_GUI_STUDIO_PATH),
      },
      {
        label: 'Painting Studio',
        checked: activePath === PAINTING_STUDIO_PATH,
        disabled: !activeProject,
        action: () => setActivePath(PAINTING_STUDIO_PATH),
      },
      {
        label: 'Biome Diorama',
        checked: activePath === BIOME_DIORAMA_STUDIO_PATH,
        disabled: !activeProject,
        action: () => setActivePath(BIOME_DIORAMA_STUDIO_PATH),
      },
      {
        label: 'Font & Emoji Studio',
        checked: activePath === FONT_STUDIO_PATH,
        disabled: !activeProject,
        action: () => setActivePath(FONT_STUDIO_PATH),
      },
      {
        label: 'CTM & Extensions Studio',
        checked: activePath === EXTENSIONS_STUDIO_PATH,
        disabled: !activeProject,
        action: () => setActivePath(EXTENSIONS_STUDIO_PATH),
      },
      { divider: true },
      {
        label: 'Separate Edited & Saved',
        checked: preferences.separateEdited,
        action: () => updatePreferences({ separateEdited: !preferences.separateEdited }),
      },
      {
        label: 'Status Highlight Borders',
        checked: preferences.showStatusHighlights,
        action: () => updatePreferences({ showStatusHighlights: !preferences.showStatusHighlights }),
      },
      { divider: true },
      {
        label: 'Panel: Media Bin',
        checked: isPanelVisible('media-bin'),
        disabled: !activeProject,
        action: () => togglePanelVisible('media-bin'),
      },
      {
        label: 'Panel: Related Files',
        checked: isPanelVisible('related-files'),
        disabled: !activeProject,
        action: () => togglePanelVisible('related-files'),
      },
      { divider: true },
      { label: 'Layout: Default Studio', action: () => applyPreset('default') },
      { label: 'Layout: Wide Canvas', action: () => applyPreset('wide-canvas') },
      { label: 'Layout: 3D Focus', action: () => applyPreset('3d-focus') },
      { label: 'Reset Layout to Default', action: resetLayout },
    ],
    Project: [
      { label: 'Edit pack.mcmeta', action: () => setActivePath('pack.mcmeta'), disabled: !activeProject },
      { label: 'Project Settings & Scope...', action: () => setActiveModal('project-settings'), disabled: !activeProject },
      { divider: true },
      { label: 'Merge Another Pack...', action: () => setActiveModal('pack-merger'), disabled: !activeProject },
      { label: 'Upgrade / Port Pack Version...', action: () => setActiveModal('version-upgrader'), disabled: !activeProject },
      { label: 'Quick Tweaks...', action: () => setActiveModal('quick-tweaks'), disabled: !activeProject },
      { label: 'Extensions Studio (CTM / ETF / Emissives)...', action: () => setActivePath(EXTENSIONS_STUDIO_PATH), disabled: !activeProject },
      { divider: true },
      { label: 'Release: Export & Optimize...', action: () => setActiveModal('export-pack'), disabled: !activeProject },
      { label: 'Release: Changelog Generator...', action: () => setActiveModal('changelog'), disabled: !activeProject },
      { label: 'Release: Showcase & 3D Turntable...', action: () => setActiveModal('showcase-studio'), disabled: !activeProject },
      { divider: true },
      { label: 'Load Version .jar...', action: () => jarInputRef.current?.click() },
      {
        label: soundIndexSummary
          ? `Reload Vanilla Sounds (${soundIndexSummary.entries.length})`
          : 'Load Vanilla Sounds (assets/ folder)...',
        action: () => assetsInputRef.current?.click(),
      },
    ],
    Preferences: [
      { label: 'Themes & Accent Color...', action: () => setActiveModal('preferences') },
    ],
    Help: [
      { label: 'Help Center', shortcut: 'F1', action: () => openHelpCenter('quick-start') },
      { label: 'Live Reload Setup', action: () => openHelpCenter('live-reload') },
      { label: 'Keyboard Shortcuts', action: () => openHelpCenter('shortcuts') },
      { label: 'FAQs', action: () => openHelpCenter('faqs') },
      { divider: true },
      ...(!isDesktop
        ? [{ label: 'Download Windows App (.exe)...', action: () => setActiveModal('windows-download') }, { divider: true }]
        : []),
      { label: 'Credits...', action: () => setActiveModal('credits') },
    ],
  };

  return (
    <div
      ref={barRef}
      className={`app-drag h-7 shrink-0 flex items-center justify-between bg-[var(--bg-app)] border-b border-[var(--border)] px-1.5 select-none z-40 ${
        isDesktop ? 'pr-[144px]' : ''
      }`}
    >
      <input
        ref={jarInputRef}
        type="file"
        accept=".jar"
        className="hidden"
        onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) {
            const rec = await importJar(f);
            if (rec && activeProject && !activeProject.jarId) {
              pushToast(`Loaded ${rec.versionName}. Link it in Project Settings to view vanilla files.`, 'info');
            }
          }
        }}
      />
      <input
        ref={assetsInputRef}
        type="file"
        webkitdirectory=""
        multiple
        className="hidden"
        onChange={async (e) => {
          const files = e.target.files;
          if (files && files.length > 0) {
            await loadVanillaSoundsFromFolder(files);
          }
          e.target.value = '';
        }}
      />
      <input
        ref={packitupInputRef}
        type="file"
        accept=".packitup,.zip"
        className="hidden"
        onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) await openPackItUpFile(f);
        }}
      />
      <input
        ref={zipPackInputRef}
        type="file"
        accept=".zip"
        className="hidden"
        onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) {
            try {
              const loaded = await loadResourcePackZip(f);
              await openExternalPackAsProject(loaded, 'existing-copy', jars[0]?.id ?? null);
            } catch (err) {
              pushToast(err instanceof Error ? err.message : 'Failed to open .zip', 'error');
            }
          }
        }}
      />

      {/* Left Menus */}
      <div className="app-no-drag flex items-center gap-0.5">
        <span className="px-2 inline-flex items-center gap-1.5 text-[11px] font-semibold text-[var(--accent)] tracking-tight">
          <PackItUpLogo size={16} />
          <span className="text-[var(--text-primary)]">PackIt</span>
          <span>Up</span>
        </span>
        {Object.entries(menus).map(([menuName, items]) => (
          <div key={menuName} className="relative">
            <button
              type="button"
              onClick={() => setOpenMenu((prev) => (prev === menuName ? null : menuName))}
              onMouseEnter={() => {
                if (openMenu) setOpenMenu(menuName);
              }}
              className={`h-6 px-2 text-[11px] rounded-[2px] cursor-pointer ${
                openMenu === menuName
                  ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)]'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
              }`}
            >
              {menuName}
            </button>
            {openMenu === menuName && (
              <div className="absolute left-0 top-full mt-0.5 min-w-[220px] py-1 bg-[var(--bg-elevated)] border border-[var(--border-strong)] rounded-[2px] z-50">
                {items.map((item, idx) =>
                  item.divider ? (
                    <div key={idx} className="my-1 h-px bg-[var(--border)]" />
                  ) : (
                    <button
                      key={idx}
                      type="button"
                      disabled={item.disabled}
                      onClick={() => {
                        setOpenMenu(null);
                        item.action?.();
                      }}
                      className="w-full h-7 px-3 flex items-center justify-between gap-4 text-[11px] text-left text-[var(--text-primary)] hover:bg-[var(--accent-muted)] hover:text-[var(--accent)] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                    >
                      <span className="flex items-center gap-2">
                        <span className="w-3 inline-block text-center font-mono-tech text-[10px]">
                          {item.checked ? '×' : ''}
                        </span>
                        {item.label}
                      </span>
                      {item.shortcut && (
                        <span className="font-mono-tech text-[10px] text-[var(--text-muted)]">
                          {item.shortcut}
                        </span>
                      )}
                    </button>
                  )
                )}
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Right Push to Game Split Button + Progress + Desktop Updater Pill */}
      <div className="app-no-drag flex items-center gap-2 pr-1">
        <UpdateTopBarPill />
        {activeProject && (
          <>
          {/* Push to Game Split Button + ? Infographic Trigger */}
          <div className="relative flex items-center">
            <button
              type="button"
              disabled={pushingToGame}
              onClick={() => void pushToGame()}
              title={
                lastPushSummary ??
                (isDesktop
                  ? 'Delta sync to resourcepacks/ and reload Minecraft (Ctrl+Shift+P)'
                  : 'Sync to resourcepacks/ folder (auto F3+T reload requires Windows .exe)')
              }
              className="h-5 px-2 flex items-center gap-1 text-[10px] font-medium bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-text)] border border-[var(--accent)] rounded-l-[2px] btn-bevel cursor-pointer disabled:opacity-60"
            >
              <span>{pushingToGame ? 'Pushing...' : 'Push to Game'}</span>
              <span className="hidden lg:inline font-mono-tech text-[9px] opacity-80">
                Ctrl+Shift+P
              </span>
            </button>
            <button
              type="button"
              onClick={() => {
                setOpenMenu(null);
                setPushMenuOpen((v) => !v);
              }}
              title="Push & Live Reload Settings"
              className="h-5 w-4 flex items-center justify-center text-[10px] bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-text)] border border-l-black/25 border-[var(--accent)] rounded-r-[2px] btn-bevel cursor-pointer"
            >
              ▾
            </button>
            <button
              type="button"
              onClick={() => {
                setPushMenuOpen(false);
                setActiveModal('live-reload-guide');
              }}
              title="How to Use Live Reload"
              className="ml-1 h-5 w-5 flex items-center justify-center font-mono-tech text-[10px] font-semibold bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] border border-[var(--border)] rounded-[2px] cursor-pointer"
            >
              ?
            </button>

            {pushMenuOpen && (
              <div className="absolute right-0 top-full mt-0.5 w-[260px] py-1.5 bg-[var(--bg-elevated)] border border-[var(--border-strong)] rounded-[2px] z-50 text-[11px]">
                <div className="px-3 py-1 font-mono-tech text-[9px] uppercase tracking-wider text-[var(--text-muted)]">
                  Push Mode
                </div>
                <button
                  type="button"
                  onClick={() => {
                    updatePreferences({ pushMode: 'auto-reload' });
                    setPushMenuOpen(false);
                  }}
                  className="w-full h-7 px-3 flex items-center gap-2 text-left text-[var(--text-primary)] hover:bg-[var(--accent-muted)] hover:text-[var(--accent)] cursor-pointer"
                >
                  <span className="w-3 font-mono-tech text-[10px]">
                    {preferences.pushMode === 'auto-reload' ? '×' : ''}
                  </span>
                  Vanilla Auto-Reload (F3 + T)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    updatePreferences({ pushMode: 'silent' });
                    setPushMenuOpen(false);
                  }}
                  className="w-full h-7 px-3 flex items-center gap-2 text-left text-[var(--text-primary)] hover:bg-[var(--accent-muted)] hover:text-[var(--accent)] cursor-pointer"
                >
                  <span className="w-3 font-mono-tech text-[10px]">
                    {preferences.pushMode === 'silent' ? '×' : ''}
                  </span>
                  Silent Folder Sync Only
                </button>

                <div className="my-1 h-px bg-[var(--border)]" />
                <div className="px-3 py-1 font-mono-tech text-[9px] uppercase tracking-wider text-[var(--text-muted)]">
                  Focus Behavior
                </div>
                <button
                  type="button"
                  onClick={() => updatePreferences({ pushReturnFocus: false })}
                  className="w-full h-7 px-3 flex items-center gap-2 text-left text-[var(--text-primary)] hover:bg-[var(--accent-muted)] hover:text-[var(--accent)] cursor-pointer"
                >
                  <span className="w-3 font-mono-tech text-[10px]">
                    {!preferences.pushReturnFocus ? '×' : ''}
                  </span>
                  Keep Minecraft Focused
                </button>
                <button
                  type="button"
                  onClick={() => updatePreferences({ pushReturnFocus: true })}
                  className="w-full h-7 px-3 flex items-center gap-2 text-left text-[var(--text-primary)] hover:bg-[var(--accent-muted)] hover:text-[var(--accent)] cursor-pointer"
                >
                  <span className="w-3 font-mono-tech text-[10px]">
                    {preferences.pushReturnFocus ? '×' : ''}
                  </span>
                  Return Focus to PackItUp
                </button>

                {!isDesktop && (
                  <div className="mx-2 my-1.5 px-2 py-1.5 bg-[var(--bg-canvas)] border border-[var(--border)] text-[10px] text-[var(--text-muted)] leading-snug">
                    Automatic <span className="font-mono-tech text-[var(--accent)]">F3 + T</span> reloading requires the Windows <span className="font-mono-tech">.exe</span> app.
                  </div>
                )}

                <div className="my-1 h-px bg-[var(--border)]" />
                <button
                  type="button"
                  onClick={() => {
                    setPushMenuOpen(false);
                    void pushToGame({ forceFull: true });
                  }}
                  className="w-full h-7 px-3 text-left text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  Force Full Re-Sync
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPushMenuOpen(false);
                    setActiveModal('live-reload-guide');
                  }}
                  className="w-full h-7 px-3 text-left text-[var(--accent)] hover:bg-[var(--accent-muted)] cursor-pointer"
                >
                  How to Use Live Reload...
                </button>
              </div>
            )}
          </div>

          <span className="text-[11px] text-[var(--text-secondary)] truncate max-w-[130px] hidden xl:inline">
            {activeProject.name}
          </span>
          <div className="flex items-center gap-1.5" title={`${progressStats.completed} completed, ${progressStats.wip} WIP, ${progressStats.ignored} ignored`}>
            <div className="w-20 h-2 bg-[var(--bg-canvas)] border border-[var(--border)] overflow-hidden flex">
              <div
                className="h-full bg-[var(--status-completed)] transition-[width] duration-150"
                style={{ width: `${(progressStats.completed / Math.max(1, progressStats.total)) * 100}%` }}
              />
              <div
                className="h-full bg-[var(--status-wip)] transition-[width] duration-150"
                style={{ width: `${(progressStats.wip / Math.max(1, progressStats.total)) * 100}%` }}
              />
            </div>
            <span className="font-mono-tech text-[10px] text-[var(--text-muted)] w-7 text-right">
              {progressStats.percent}%
            </span>
          </div>
          </>
        )}
      </div>
    </div>
  );
};
