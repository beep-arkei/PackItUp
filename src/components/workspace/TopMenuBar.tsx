import React, { useEffect, useRef, useState } from 'react';
import { useProject } from '../../state/ProjectContext';
import type { NavViewMode } from '../../core/types';
import { loadResourcePackZip } from '../../core/jarLoader';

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
    exportResourcePack,
    openPackItUpFile,
    openPackItUpNative,
    openResourcePacksInExplorer,
    openExternalPackAsProject,
    closeToLauncher,
    setActiveModal,
    importJar,
    navMode,
    setNavMode,
    preferences,
    updatePreferences,
    selectedPaths,
    resetAssetToVanilla,
    triggerUndo,
    triggerRedo,
    jars,
    pushToast,
    setActivePath,
  } = useProject();

  const [openMenu, setOpenMenu] = useState<string | null>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const jarInputRef = useRef<HTMLInputElement>(null);
  const packitupInputRef = useRef<HTMLInputElement>(null);
  const zipPackInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (barRef.current && !barRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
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
      { label: 'Export Resource Pack', action: () => void exportResourcePack(), disabled: !activeProject },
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
        label: 'Separate Edited & Saved',
        checked: preferences.separateEdited,
        action: () => updatePreferences({ separateEdited: !preferences.separateEdited }),
      },
      {
        label: 'Status Highlight Borders',
        checked: preferences.showStatusHighlights,
        action: () => updatePreferences({ showStatusHighlights: !preferences.showStatusHighlights }),
      },
    ],
    Project: [
      { label: 'Edit pack.mcmeta', action: () => setActivePath('pack.mcmeta'), disabled: !activeProject },
      { label: 'Project Settings & Scope...', action: () => setActiveModal('project-settings'), disabled: !activeProject },
      { divider: true },
      { label: 'Load Version .jar...', action: () => jarInputRef.current?.click() },
    ],
    Preferences: [
      { label: 'Themes & Accent Color...', action: () => setActiveModal('preferences') },
    ],
    Help: [
      ...(!isDesktop
        ? [{ label: 'Download Windows App (.exe)...', action: () => setActiveModal('windows-download') }, { divider: true }]
        : []),
      { label: 'Keyboard Shortcuts...', action: () => setActiveModal('shortcuts') },
      { label: 'Roadmap...', action: () => setActiveModal('roadmap') },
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
        <span className="px-2 text-[11px] font-semibold text-[var(--accent)] tracking-tight">
          PackItUp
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

      {/* Right Project Name & Overall Progress */}
      {activeProject && (
        <div className="flex items-center gap-3 pr-2">
          <span className="text-[11px] text-[var(--text-secondary)] truncate max-w-[180px]">
            {activeProject.name}
          </span>
          <div className="flex items-center gap-1.5" title={`${progressStats.completed} completed, ${progressStats.wip} WIP, ${progressStats.ignored} ignored`}>
            <div className="w-24 h-2 bg-[var(--bg-canvas)] border border-[var(--border)] overflow-hidden flex">
              <div
                className="h-full bg-[var(--status-completed)] transition-[width] duration-150"
                style={{ width: `${(progressStats.completed / Math.max(1, progressStats.total)) * 100}%` }}
              />
              <div
                className="h-full bg-[var(--status-wip)] transition-[width] duration-150"
                style={{ width: `${(progressStats.wip / Math.max(1, progressStats.total)) * 100}%` }}
              />
            </div>
            <span className="font-mono-tech text-[10px] text-[var(--text-muted)] w-8 text-right">
              {progressStats.percent}%
            </span>
          </div>
        </div>
      )}
    </div>
  );
};
