import React, { useRef } from 'react';
import { useProject } from '../../state/ProjectContext';
import { loadResourcePackZip } from '../../core/jarLoader';
import { BrandEmblem } from '../ui/BrandEmblem';
import { PixelIcon } from '../ui/PixelIcon';
import { ToolButton } from '../ui/ToolButton';
import { UpdateTopBarPill } from '../ui/UpdateControls';

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatRelativeDate(ts: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  const days = Math.floor(diffSec / 86400);
  if (days < 30) return `${days}d ago`;
  return new Date(ts).toLocaleDateString();
}

export const DesktopHomeHub: React.FC = () => {
  const {
    appVersion,
    jars,
    projects,
    nativeMinecraftPath,
    nativeMinecraftExists,
    nativeDetectedJars,
    browseNativeMinecraftDir,
    importNativeJar,
    importJar,
    removeJar,
    jarLoadProgress,
    openPackItUpNative,
    openResourcePacksInExplorer,
    openExternalPackAsProject,
    openProject,
    removeProject,
    setActiveModal,
    openHelpCenter,
    pushToast,
  } = useProject();

  const jarInputRef = useRef<HTMLInputElement>(null);
  const zipInputRef = useRef<HTMLInputElement>(null);

  const handleZipImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const loaded = await loadResourcePackZip(file);
      await openExternalPackAsProject(loaded, 'existing-copy', jars[0]?.id ?? null);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to import pack .zip', 'error');
    }
  };

  return (
    <div className="h-screen w-screen overflow-hidden flex flex-col bg-[var(--bg-app)] text-[var(--text-primary)] select-none">
      <input
        ref={jarInputRef}
        type="file"
        accept=".jar"
        className="hidden"
        onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) await importJar(f);
        }}
      />
      <input
        ref={zipInputRef}
        type="file"
        accept=".zip"
        className="hidden"
        onChange={handleZipImport}
      />

      {/* Integrated 28px Native Windows Titlebar */}
      <header className="app-drag h-7 shrink-0 pl-3 pr-[144px] flex items-center justify-between bg-[var(--bg-app)] border-b border-[var(--border)]">
        <div className="flex items-center gap-2.5 min-w-0">
          <BrandEmblem size={16} />
          <span className="text-xs font-semibold tracking-tight text-[var(--text-primary)]">
            PackItUp
          </span>
          <span className="font-mono-tech text-[10px] text-[var(--text-muted)]">
            v{appVersion}
          </span>
        </div>

        {/* Live .minecraft Connection Pill + Desktop Updater Pill */}
        <div className="app-no-drag flex items-center gap-1.5 min-w-0">
          <UpdateTopBarPill />
          <div
            className="h-5 px-2 flex items-center gap-1.5 bg-[var(--bg-elevated)] border border-[var(--border)] rounded-[2px] font-mono-tech text-[10px] max-w-[360px]"
            title={nativeMinecraftPath ?? 'Not connected'}
          >
            <span
              className="w-1.5 h-1.5 shrink-0"
              style={{
                backgroundColor: nativeMinecraftExists
                  ? 'var(--status-completed)'
                  : 'var(--warning)',
              }}
            />
            <span className="truncate text-[var(--text-secondary)]">
              {nativeMinecraftExists ? nativeMinecraftPath : '.minecraft not detected'}
            </span>
            <span className="text-[var(--text-muted)] shrink-0">
              · {nativeDetectedJars.length} JAR{nativeDetectedJars.length === 1 ? '' : 's'}
            </span>
          </div>
          <ToolButton size="xs" variant="ghost" onClick={() => void browseNativeMinecraftDir()}>
            Change Path
          </ToolButton>
          {nativeMinecraftExists && (
            <ToolButton size="xs" variant="ghost" onClick={() => void openResourcePacksInExplorer()}>
              Open Packs
            </ToolButton>
          )}
        </div>
      </header>

      {/* Primary Action Strip */}
      <div className="px-5 py-4 shrink-0 bg-[var(--bg-panel)] border-b border-[var(--border)] flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={() => setActiveModal('new-wizard')}
          className="h-12 px-5 flex items-center gap-3 bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-text)] border border-[var(--accent)] rounded-[2px] btn-bevel cursor-pointer"
        >
          <PixelIcon name="plus" size={20} />
          <div className="text-left">
            <div className="text-xs font-semibold leading-tight">New Resource Pack</div>
            <div className="font-mono-tech text-[10px] opacity-80">3-step wizard</div>
          </div>
        </button>

        <button
          type="button"
          onClick={() => void openPackItUpNative()}
          className="h-12 px-5 flex items-center gap-3 bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-[var(--text-primary)] border border-[var(--border-strong)] rounded-[2px] btn-bevel cursor-pointer"
        >
          <PixelIcon name="folder-open" size={20} className="text-[var(--accent)]" />
          <div className="text-left">
            <div className="text-xs font-semibold leading-tight">Open .packitup Project</div>
            <div className="font-mono-tech text-[10px] text-[var(--text-muted)]">Native dialog</div>
          </div>
        </button>

        <button
          type="button"
          onClick={() => zipInputRef.current?.click()}
          className="h-12 px-5 flex items-center gap-3 bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-[var(--text-primary)] border border-[var(--border-strong)] rounded-[2px] btn-bevel cursor-pointer"
        >
          <PixelIcon name="upload" size={20} className="text-[var(--text-secondary)]" />
          <div className="text-left">
            <div className="text-xs font-semibold leading-tight">Import Existing Pack</div>
            <div className="font-mono-tech text-[10px] text-[var(--text-muted)]">.zip archive</div>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setActiveModal('pack-merger')}
          className="h-12 px-5 flex items-center gap-3 bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-[var(--text-primary)] border border-[var(--border-strong)] rounded-[2px] btn-bevel cursor-pointer"
        >
          <PixelIcon name="merge" size={20} className="text-[var(--accent)]" />
          <div className="text-left">
            <div className="text-xs font-semibold leading-tight">Merge Resource Packs</div>
            <div className="font-mono-tech text-[10px] text-[var(--text-muted)]">Stack combiner</div>
          </div>
        </button>

        {jarLoadProgress && (
          <div className="ml-auto w-[260px] p-2 bg-[var(--bg-canvas)] border border-[var(--border)] rounded-[2px]">
            <div className="flex items-center justify-between text-[10px] font-mono-tech">
              <span className="text-[var(--accent)]">
                {jarLoadProgress.phase === 'complete' ? 'CACHED' : 'EXTRACTING'}
              </span>
              <span className="text-[var(--text-secondary)]">
                {jarLoadProgress.current}/{jarLoadProgress.total}
              </span>
            </div>
            <div className="mt-1 h-1.5 bg-[var(--bg-elevated)] overflow-hidden">
              <div
                className="h-full bg-[var(--accent)] transition-[width] duration-100"
                style={{
                  width: `${Math.round((jarLoadProgress.current / Math.max(1, jarLoadProgress.total)) * 100)}%`,
                }}
              />
            </div>
          </div>
        )}
      </div>

      {/* Main Split Hub */}
      <div className="flex-1 min-h-0 flex">
        {/* Left/Center: Recent Projects Grid */}
        <main className="flex-1 min-w-0 min-h-0 flex flex-col bg-[var(--bg-canvas)] bg-pixel-grid border-r border-[var(--border)]">
          <div className="h-9 px-5 shrink-0 flex items-center justify-between bg-[var(--bg-panel)] border-b border-[var(--border)]">
            <span className="inspector-heading">Recent Projects</span>
            <span className="font-mono-tech text-[11px] text-[var(--text-muted)]">
              {projects.length}
            </span>
          </div>

          <div className="flex-1 min-h-0 overflow-auto p-5">
            {projects.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center gap-2 border border-dashed border-[var(--border)] p-8">
                <div className="text-xs font-semibold text-[var(--text-secondary)]">
                  No projects yet
                </div>
                <div className="text-[11px] text-[var(--text-muted)] max-w-sm">
                  PackItUp bundles zero default textures. Create a resource pack or extract a detected Minecraft version .jar on the right.
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                {projects.map((p) => {
                  const vals = Object.values(p.statuses);
                  const completed = vals.filter((s) => s === 'completed').length;
                  const wip = vals.filter((s) => s === 'wip').length;
                  const total = Math.max(1, vals.length);
                  const donePct = Math.round((completed / total) * 100);
                  const wipPct = Math.round((wip / total) * 100);

                  return (
                    <div
                      key={p.id}
                      onClick={() => void openProject(p.id)}
                      className="p-3.5 bg-[var(--bg-panel)] hover:bg-[var(--bg-elevated)] border border-[var(--border)] hover:border-[var(--accent)] rounded-[2px] cursor-pointer flex gap-3 transition-colors duration-100"
                    >
                      <div className="w-12 h-12 shrink-0 bg-[var(--bg-canvas)] border border-[var(--border)] flex items-center justify-center overflow-hidden">
                        {p.packIconBase64 ? (
                          <img
                            src={p.packIconBase64}
                            alt=""
                            className="w-full h-full object-contain pixelated"
                          />
                        ) : (
                          <PixelIcon name="cube" size={20} className="text-[var(--text-muted)]" />
                        )}
                      </div>

                      <div className="flex-1 min-w-0 flex flex-col justify-between gap-1.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-[var(--text-primary)] truncate">
                              {p.name}
                            </div>
                            <div className="mt-0.5 flex flex-wrap items-center gap-1.5 font-mono-tech text-[10px] text-[var(--text-muted)]">
                              <span className="px-1 bg-[var(--bg-canvas)] border border-[var(--border)] text-[var(--text-secondary)]">
                                {p.versionName}
                              </span>
                              <span>fmt {p.packFormat}</span>
                              <span>{p.targetResolution}x</span>
                              <span>· {formatRelativeDate(p.updatedAt)}</span>
                            </div>
                          </div>
                          <ToolButton
                            size="xs"
                            variant="ghost"
                            title="Delete project"
                            onClick={(e) => {
                              e.stopPropagation();
                              void removeProject(p.id);
                            }}
                          >
                            <PixelIcon name="trash" size={16} />
                          </ToolButton>
                        </div>

                        <div className="flex items-center gap-2">
                          <div className="flex-1 h-2 bg-[var(--bg-canvas)] border border-[var(--border)] flex overflow-hidden">
                            <span
                              className="h-full bg-[var(--status-completed)]"
                              style={{ width: `${donePct}%` }}
                            />
                            <span
                              className="h-full bg-[var(--status-wip)]"
                              style={{ width: `${wipPct}%` }}
                            />
                          </div>
                          <span className="font-mono-tech text-[10px] text-[var(--text-muted)] shrink-0">
                            {completed}/{vals.length}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </main>

        {/* Right Panel: Detected & Cached Minecraft Versions */}
        <aside className="w-[320px] shrink-0 h-full flex flex-col bg-[var(--bg-panel)]">
          {/* Cached Vanilla JARs */}
          <div className="flex-1 min-h-0 flex flex-col border-b border-[var(--border)]">
            <div className="h-9 px-4 shrink-0 flex items-center justify-between border-b border-[var(--border)]">
              <span className="inspector-heading">Cached Versions</span>
              <span className="font-mono-tech text-[10px] text-[var(--text-muted)]">
                {jars.length}
              </span>
            </div>
            <div className="flex-1 min-h-0 overflow-auto divide-y divide-[var(--border)]">
              {jars.length === 0 ? (
                <div className="p-4 text-[11px] text-[var(--text-muted)] text-center">
                  No extracted JAR caches yet.
                </div>
              ) : (
                jars.map((jar) => (
                  <div
                    key={jar.id}
                    className="px-4 py-2.5 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono-tech text-xs font-medium text-[var(--text-primary)]">
                          {jar.versionName}
                        </span>
                        <span className="font-mono-tech text-[9px] px-1 bg-[var(--accent-muted)] border border-[var(--accent)]/40 text-[var(--accent)]">
                          fmt {jar.packFormat}
                        </span>
                      </div>
                      <div className="font-mono-tech text-[10px] text-[var(--text-muted)] truncate">
                        {jar.assetCount} assets · {formatBytes(jar.sizeBytes)}
                      </div>
                    </div>
                    <ToolButton
                      size="xs"
                      variant="ghost"
                      title="Clear cache"
                      onClick={() => void removeJar(jar.id)}
                    >
                      <PixelIcon name="trash" size={16} />
                    </ToolButton>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Detected Local .jar Files */}
          <div className="flex-1 min-h-0 flex flex-col">
            <div className="h-9 px-4 shrink-0 flex items-center justify-between border-b border-[var(--border)]">
              <span className="inspector-heading">Detected .minecraft JARs</span>
              <ToolButton size="xs" variant="ghost" onClick={() => jarInputRef.current?.click()}>
                Browse
              </ToolButton>
            </div>
            <div className="flex-1 min-h-0 overflow-auto divide-y divide-[var(--border)]">
              {nativeDetectedJars.length === 0 ? (
                <div className="p-4 text-[11px] text-[var(--text-muted)] text-center">
                  No local version JARs detected.
                </div>
              ) : (
                nativeDetectedJars.map((jar) => (
                  <div
                    key={jar.fullPath}
                    className="px-4 py-2 flex items-center justify-between gap-2 hover:bg-[var(--bg-hover)]"
                  >
                    <div className="min-w-0">
                      <div className="font-mono-tech text-[11px] text-[var(--text-primary)] truncate">
                        {jar.versionDirName}
                      </div>
                      <div className="font-mono-tech text-[9px] text-[var(--text-muted)] truncate">
                        {formatBytes(jar.sizeBytes)}
                      </div>
                    </div>
                    <ToolButton
                      size="xs"
                      onClick={() => void importNativeJar(jar)}
                    >
                      Extract
                    </ToolButton>
                  </div>
                ))
              )}
            </div>
          </div>
        </aside>
      </div>

      {/* Compact Utility Footer */}
      <div className="h-8 px-4 shrink-0 flex items-center justify-between bg-[var(--bg-panel)] border-t border-[var(--border)]">
        <div className="flex items-center gap-1">
          <ToolButton variant="ghost" size="xs" onClick={() => openHelpCenter('quick-start')}>
            Help &amp; Guides
          </ToolButton>
          <ToolButton variant="ghost" size="xs" onClick={() => openHelpCenter('shortcuts')}>
            Shortcuts
          </ToolButton>
          <ToolButton variant="ghost" size="xs" onClick={() => setActiveModal('preferences')}>
            Theme
          </ToolButton>
          <ToolButton variant="ghost" size="xs" onClick={() => setActiveModal('roadmap')}>
            Roadmap
          </ToolButton>
          <ToolButton variant="ghost" size="xs" onClick={() => setActiveModal('credits')}>
            Credits
          </ToolButton>
        </div>
        <span className="font-mono-tech text-[10px] text-[var(--text-muted)]">
          bepsteak · PackItUp Desktop
        </span>
      </div>

      {/* 24px Status Bar */}
      <footer className="h-6 shrink-0 px-3 flex items-center justify-between bg-[var(--bg-app)] border-t border-[var(--border)] font-mono-tech text-[10px] text-[var(--text-muted)]">
        <div className="flex items-center gap-3">
          <span>JARS: {jars.length}</span>
          <span>PROJECTS: {projects.length}</span>
        </div>
        <div className="flex items-center gap-2">
          <span
            className="inline-block w-1.5 h-1.5 rounded-[1px]"
            style={{ backgroundColor: 'var(--status-completed)' }}
          />
          <span>Native Windows Mode</span>
        </div>
      </footer>
    </div>
  );
};
