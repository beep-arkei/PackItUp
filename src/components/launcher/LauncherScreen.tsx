import React, { useRef } from 'react';
import { useProject } from '../../state/ProjectContext';
import { PixelIcon } from '../ui/PixelIcon';
import { ToolButton } from '../ui/ToolButton';
import { loadResourcePackZip, loadUncompressedPack, scanFolderFiles } from '../../core/jarLoader';

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const LauncherScreen: React.FC = () => {
  const {
    jars,
    projects,
    storageMode,
    isDesktop,
    navigateToLanding,
    minecraftDirHandle,
    connectMinecraftFolder,
    nativeMinecraftPath,
    nativeMinecraftExists,
    nativeDetectedJars,
    browseNativeMinecraftDir,
    importNativeJar,
    openPackItUpNative,
    openResourcePacksInExplorer,
    importJar,
    removeJar,
    jarLoadProgress,
    openProject,
    removeProject,
    openPackItUpFile,
    openExternalPackAsProject,
    setActiveModal,
    openHelpCenter,
    pushToast,
  } = useProject();

  const jarInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);
  const packitupInputRef = useRef<HTMLInputElement>(null);
  const zipPackInputRef = useRef<HTMLInputElement>(null);

  const handleJarChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await importJar(file);
  };

  const handleFolderChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    e.target.value = '';
    if (!files || files.length === 0) return;

    const scanned = scanFolderFiles(files);
    if (scanned.jarFiles.length > 0) {
      pushToast(
        `Found ${scanned.jarFiles.length} JAR file${scanned.jarFiles.length === 1 ? '' : 's'} (ignored ${scanned.ignoredCount} non-asset files). Loading first JAR.`,
        'info'
      );
      await importJar(scanned.jarFiles[0]);
      return;
    }

    if (scanned.packFiles.length > 0) {
      const folderName =
        (files[0] as File & { webkitRelativePath?: string }).webkitRelativePath?.split('/')[0] ||
        'Imported_Pack';
      const loaded = await loadUncompressedPack(scanned, folderName);
      await openExternalPackAsProject(loaded, 'existing-copy', jars[0]?.id ?? null);
      return;
    }

    pushToast('No Minecraft .jar or assets/minecraft/ directory found in selected folder.', 'warning');
  };

  const handlePackItUpChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await openPackItUpFile(file);
  };

  const handleZipPackChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const loaded = await loadResourcePackZip(file);
      await openExternalPackAsProject(loaded, 'existing-copy', jars[0]?.id ?? null);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to open resource pack .zip', 'error');
    }
  };

  const handleConnectFsa = async () => {
    const foundJars = await connectMinecraftFolder();
    if (foundJars.length > 0 && jars.length === 0) {
      await importJar(foundJars[0]);
    }
  };

  return (
    <div className="h-screen w-screen overflow-hidden flex flex-col bg-[var(--bg-app)] text-[var(--text-primary)]">
      {/* Hidden file inputs */}
      <input ref={jarInputRef} type="file" accept=".jar" onChange={handleJarChange} className="hidden" />
      <input
        ref={folderInputRef}
        type="file"
        onChange={handleFolderChange}
        className="hidden"
        {...({ webkitdirectory: '', directory: '' } as React.InputHTMLAttributes<HTMLInputElement>)}
      />
      <input ref={packitupInputRef} type="file" accept=".packitup,.zip" onChange={handlePackItUpChange} className="hidden" />
      <input ref={zipPackInputRef} type="file" accept=".zip" onChange={handleZipPackChange} className="hidden" />

      {/* Top 28px bar */}
      <header
        className={`app-drag h-7 shrink-0 px-3 flex items-center justify-between bg-[var(--bg-app)] border-b border-[var(--border)] ${
          isDesktop ? 'pr-[144px]' : ''
        }`}
      >
        <div className="app-no-drag flex items-center gap-3">
          {!isDesktop && (
            <ToolButton
              variant="ghost"
              size="xs"
              onClick={navigateToLanding}
              title="Back to Home"
            >
              <PixelIcon name="home" size={16} />
              Home
            </ToolButton>
          )}
          <span className="text-xs font-semibold tracking-tight text-[var(--text-primary)]">
            PackItUp
          </span>
          <span className="font-mono-tech text-[10px] text-[var(--text-muted)] hidden sm:inline">
            WEB STUDIO
          </span>
        </div>
        <div className="app-no-drag flex items-center gap-1">
          {!isDesktop && (
            <ToolButton
              variant="ghost"
              size="xs"
              onClick={() => setActiveModal('windows-download')}
              className="text-[var(--accent)]"
            >
              <PixelIcon name="download" size={16} />
              Windows App (.exe)
            </ToolButton>
          )}
          <ToolButton variant="ghost" size="xs" onClick={() => openHelpCenter('quick-start')}>
            Help &amp; Guides
          </ToolButton>
          <ToolButton variant="ghost" size="xs" onClick={() => setActiveModal('preferences')}>
            Preferences
          </ToolButton>
          <ToolButton variant="ghost" size="xs" onClick={() => setActiveModal('roadmap')}>
            Roadmap
          </ToolButton>
          <ToolButton variant="ghost" size="xs" onClick={() => setActiveModal('credits')}>
            Credits
          </ToolButton>
        </div>
      </header>

      {/* Mobile viewport hint */}
      {!isDesktop && (
        <div className="md:hidden px-3 py-1.5 bg-[var(--accent-muted)] border-b border-[var(--accent)]/40 text-[11px] text-[var(--text-primary)] text-center">
          PackItUp Studio is optimized for desktop screens.
        </div>
      )}

      {/* Main docked split */}
      <div className="flex-1 min-h-0 flex">
        {/* Left Action Column */}
        <aside className="w-[300px] shrink-0 bg-[var(--bg-panel)] border-r border-[var(--border)] flex flex-col">
          <div className="p-5 border-b border-[var(--border)]">
            <h1 className="text-lg font-semibold tracking-tight text-[var(--text-primary)]">
              PackItUp
            </h1>
            <div className="mt-4 flex flex-col gap-2">
              <ToolButton
                variant="primary"
                size="md"
                className="w-full justify-start"
                onClick={() => setActiveModal('new-wizard')}
              >
                <PixelIcon name="plus" size={16} />
                New Resource Pack
              </ToolButton>
              <ToolButton
                size="md"
                className="w-full justify-start"
                onClick={() =>
                  isDesktop ? void openPackItUpNative() : packitupInputRef.current?.click()
                }
              >
                <PixelIcon name="folder-open" size={16} />
                Open .packitup Project
              </ToolButton>
              <ToolButton
                size="md"
                className="w-full justify-start"
                onClick={() => zipPackInputRef.current?.click()}
              >
                <PixelIcon name="upload" size={16} />
                Open Existing Pack (.zip)
              </ToolButton>
              <ToolButton
                size="md"
                className="w-full justify-start"
                onClick={() => setActiveModal('pack-merger')}
              >
                <PixelIcon name="merge" size={16} />
                Merge Resource Packs
              </ToolButton>
            </div>
          </div>

          <div className="p-4 flex flex-col gap-2 border-b border-[var(--border)]">
            <div className="inspector-heading">Asset Sources</div>
            <ToolButton
              size="md"
              className="w-full justify-start"
              onClick={() => jarInputRef.current?.click()}
            >
              <PixelIcon name="cube" size={16} />
              Select Version .jar File
            </ToolButton>
            <ToolButton
              size="md"
              className="w-full justify-start"
              onClick={() => folderInputRef.current?.click()}
            >
              <PixelIcon name="folder" size={16} />
              Select .minecraft / Pack Folder
            </ToolButton>
            {isDesktop && (
              <div className="flex flex-col gap-1.5 pt-1 border-t border-[var(--border)]">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono-tech text-[10px] text-[var(--text-secondary)] truncate" title={nativeMinecraftPath ?? ''}>
                    {nativeMinecraftExists ? nativeMinecraftPath : '.minecraft not found'}
                  </span>
                </div>
                <div className="flex gap-1.5">
                  <ToolButton size="xs" className="flex-1" onClick={() => void browseNativeMinecraftDir()}>
                    Browse Launcher
                  </ToolButton>
                  {nativeMinecraftExists && (
                    <ToolButton size="xs" variant="ghost" onClick={() => void openResourcePacksInExplorer()}>
                      Open Packs
                    </ToolButton>
                  )}
                </div>
                {nativeDetectedJars.length > 0 && (
                  <div className="max-h-[112px] overflow-auto border border-[var(--border)] divide-y divide-[var(--border)] bg-[var(--bg-canvas)]">
                    {nativeDetectedJars.slice(0, 12).map((j) => (
                      <button
                        key={j.fullPath}
                        type="button"
                        onClick={() => void importNativeJar(j)}
                        className="w-full px-2 py-1 flex items-center justify-between text-left hover:bg-[var(--bg-hover)] cursor-pointer"
                        title={`Load ${j.fullPath}`}
                      >
                        <span className="font-mono-tech text-[10px] text-[var(--text-primary)] truncate">
                          {j.versionDirName}
                        </span>
                        <span className="font-mono-tech text-[9px] text-[var(--accent)] shrink-0 ml-2">
                          Load
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
            {!isDesktop && storageMode === 'chromium-fsa' && (
              <ToolButton
                size="md"
                className="w-full justify-start"
                active={Boolean(minecraftDirHandle)}
                onClick={handleConnectFsa}
              >
                <PixelIcon name="link" size={16} />
                {minecraftDirHandle ? `Synced: ${minecraftDirHandle.name}` : 'Connect .minecraft (Direct Sync)'}
              </ToolButton>
            )}
          </div>

          {/* Live JAR extraction progress bar */}
          {jarLoadProgress && (
            <div className="p-4 border-b border-[var(--border)] bg-[var(--bg-elevated)]">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-medium text-[var(--text-primary)]">
                  {jarLoadProgress.phase === 'reading'
                    ? 'Reading JAR'
                    : jarLoadProgress.phase === 'complete'
                      ? 'Cached'
                      : 'Extracting assets'}
                </span>
                <span className="font-mono-tech text-[var(--text-secondary)]">
                  {jarLoadProgress.current}/{jarLoadProgress.total}
                </span>
              </div>
              <div className="mt-1.5 h-2 w-full bg-[var(--bg-canvas)] border border-[var(--border)] overflow-hidden">
                <div
                  className="h-full bg-[var(--accent)] transition-[width] duration-100"
                  style={{
                    width: `${Math.round((jarLoadProgress.current / Math.max(1, jarLoadProgress.total)) * 100)}%`,
                  }}
                />
              </div>
              <div className="mt-1 font-mono-tech text-[10px] text-[var(--text-muted)] truncate">
                {jarLoadProgress.currentPath}
              </div>
            </div>
          )}

          <div className="mt-auto p-4 flex items-center justify-between text-[11px] text-[var(--text-muted)]">
            <span className="font-mono-tech">v1.0.0</span>
            <span>bepsteak</span>
          </div>
        </aside>

        {/* Right Content Panes */}
        <main className="flex-1 min-w-0 flex flex-col bg-[var(--bg-app)]">
          {/* Recent Projects */}
          <section className="flex-1 min-h-0 flex flex-col border-b border-[var(--border)]">
            <div className="h-9 px-4 shrink-0 flex items-center justify-between bg-[var(--bg-panel)] border-b border-[var(--border)]">
              <span className="inspector-heading">Recent Projects</span>
              <span className="font-mono-tech text-[11px] text-[var(--text-muted)]">
                {projects.length}
              </span>
            </div>
            <div className="flex-1 min-h-0 overflow-auto">
              {projects.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center p-6 text-center gap-2">
                  <div className="text-xs font-medium text-[var(--text-secondary)]">
                    No projects yet
                  </div>
                  <div className="text-[11px] text-[var(--text-muted)]">
                    No textures or demo packs are built in. Create a project or open a .packitup archive.
                  </div>
                </div>
              ) : (
                <div className="divide-y divide-[var(--border)]">
                  {projects.map((p) => {
                    const values = Object.values(p.statuses);
                    const done = values.filter((s) => s === 'completed').length;
                    const wip = values.filter((s) => s === 'wip').length;
                    const pct = values.length > 0 ? Math.min(100, Math.round((done / Math.max(1, done + wip)) * 100)) : 0;

                    return (
                      <div
                        key={p.id}
                        className="px-4 py-2.5 flex items-center gap-3 hover:bg-[var(--bg-hover)] cursor-pointer transition-colors duration-100"
                        onClick={() => openProject(p.id)}
                      >
                        <div className="w-8 h-8 shrink-0 bg-[var(--bg-canvas)] border border-[var(--border)] flex items-center justify-center overflow-hidden">
                          {p.packIconBase64 ? (
                            <img src={p.packIconBase64} alt="" className="w-full h-full object-contain pixelated" />
                          ) : (
                            <PixelIcon name="cube" size={16} className="text-[var(--text-muted)]" />
                          )}
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-medium text-[var(--text-primary)] truncate">
                              {p.name}
                            </span>
                            <span className="font-mono-tech text-[10px] text-[var(--text-muted)] px-1 bg-[var(--bg-elevated)] border border-[var(--border)]">
                              {p.versionName}
                            </span>
                            <span className="font-mono-tech text-[10px] text-[var(--text-muted)]">
                              fmt {p.packFormat}
                            </span>
                            <span className="font-mono-tech text-[10px] text-[var(--text-muted)]">
                              {p.targetResolution}x
                            </span>
                          </div>
                          <div className="mt-1 flex items-center gap-2">
                            <div className="w-32 h-1.5 bg-[var(--bg-canvas)] border border-[var(--border)] overflow-hidden">
                              <div
                                className="h-full bg-[var(--status-completed)]"
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                            <span className="font-mono-tech text-[10px] text-[var(--text-muted)]">
                              {done} done / {wip} wip
                            </span>
                          </div>
                        </div>
                        <ToolButton
                          variant="ghost"
                          size="xs"
                          title="Delete project"
                          onClick={(e) => {
                            e.stopPropagation();
                            void removeProject(p.id);
                          }}
                        >
                          <PixelIcon name="trash" size={16} />
                        </ToolButton>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </section>

          {/* Cached Vanilla JARs */}
          <section className="h-[220px] shrink-0 flex flex-col">
            <div className="h-9 px-4 shrink-0 flex items-center justify-between bg-[var(--bg-panel)] border-b border-[var(--border)]">
              <span className="inspector-heading">Cached Minecraft Versions (IndexedDB)</span>
              <span className="font-mono-tech text-[11px] text-[var(--text-muted)]">
                {jars.length}
              </span>
            </div>
            <div className="flex-1 min-h-0 overflow-auto">
              {jars.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center p-4 gap-2 text-center">
                  <div className="text-xs font-medium text-[var(--text-secondary)]">
                    No textures loaded
                  </div>
                  <div className="text-[11px] text-[var(--text-muted)]">
                    Select a local client .jar (e.g. .minecraft/versions/1.21.4/1.21.4.jar) to populate vanilla assets.
                  </div>
                  <ToolButton size="sm" onClick={() => jarInputRef.current?.click()}>
                    <PixelIcon name="cube" size={16} />
                    Select Version .jar File
                  </ToolButton>
                </div>
              ) : (
                <div className="divide-y divide-[var(--border)]">
                  {jars.map((jar) => (
                    <div
                      key={jar.id}
                      className="px-4 py-2 flex items-center justify-between gap-3 hover:bg-[var(--bg-hover)]"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-mono-tech text-xs font-medium text-[var(--text-primary)]">
                            {jar.versionName}
                          </span>
                          <span className="font-mono-tech text-[10px] text-[var(--accent)] px-1 bg-[var(--accent-muted)] border border-[var(--accent)]/40">
                            pack_format {jar.packFormat}
                          </span>
                        </div>
                        <div className="font-mono-tech text-[10px] text-[var(--text-muted)] truncate">
                          {jar.fileName} — {jar.assetCount} assets — {formatBytes(jar.sizeBytes)}
                        </div>
                      </div>
                      <ToolButton
                        variant="ghost"
                        size="xs"
                        title="Remove cached JAR"
                        onClick={() => void removeJar(jar.id)}
                      >
                        <PixelIcon name="trash" size={16} />
                      </ToolButton>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>
        </main>
      </div>

      {/* Bottom 24px Status Bar */}
      <footer className="h-6 shrink-0 px-3 flex items-center justify-between bg-[var(--bg-app)] border-t border-[var(--border)] font-mono-tech text-[10px] text-[var(--text-muted)]">
        <div className="flex items-center gap-3">
          <span>JARS: {jars.length}</span>
          <span>PROJECTS: {projects.length}</span>
        </div>
        <div className="flex items-center gap-2">
          <span
            className="inline-block w-1.5 h-1.5 rounded-[1px]"
            style={{
              backgroundColor:
                storageMode === 'native-windows' || storageMode === 'chromium-fsa'
                  ? 'var(--status-completed)'
                  : 'var(--warning)',
            }}
          />
          <span>
            {storageMode === 'native-windows'
              ? 'Native Windows Mode'
              : storageMode === 'chromium-fsa'
                ? minecraftDirHandle
                  ? `Chromium Direct Sync (${minecraftDirHandle.name})`
                  : 'Chromium Direct Sync Ready'
                : 'Universal / Firefox Mode (JSZip)'}
          </span>
        </div>
      </footer>
    </div>
  );
};
