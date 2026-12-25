import React from 'react';
import { useProject } from '../../state/ProjectContext';

export const StatusBar: React.FC = () => {
  const {
    activeProject,
    activePath,
    assets,
    editsMap,
    issues,
    telemetry,
    storageMode,
    minecraftDirHandle,
    setNavMode,
  } = useProject();

  const errorCount = issues.filter((i) => i.severity === 'error').length;
  const warnCount = issues.filter((i) => i.severity === 'warning').length;

  return (
    <footer className="h-6 shrink-0 px-2.5 flex items-center justify-between bg-[var(--bg-app)] border-t border-[var(--border)] font-mono-tech text-[10px] text-[var(--text-muted)] select-none">
      <div className="flex items-center gap-3 min-w-0">
        {telemetry.cursorX !== null && telemetry.cursorY !== null && (
          <span>
            X:{telemetry.cursorX} Y:{telemetry.cursorY}
          </span>
        )}
        {telemetry.resolution && <span>{telemetry.resolution}</span>}
        {telemetry.zoom !== null && <span>{Math.round(telemetry.zoom)}%</span>}
        {activeProject && (
          <span>
            EDITS:{editsMap.size}/{assets.length}
          </span>
        )}
        {(errorCount > 0 || warnCount > 0) && (
          <button
            type="button"
            onClick={() => setNavMode('issues')}
            className="hover:underline cursor-pointer"
            style={{ color: errorCount > 0 ? 'var(--danger)' : 'var(--warning)' }}
          >
            ISSUES:{errorCount}E/{warnCount}W
          </button>
        )}
        {activePath && (
          <span className="truncate max-w-[320px] text-[var(--text-secondary)]">
            {activePath}
          </span>
        )}
      </div>

      <div className="flex items-center gap-2 shrink-0">
        {activeProject && (
          <span>
            MC {activeProject.versionName} (FMT {activeProject.packFormat})
          </span>
        )}
        <span className="text-[var(--border-strong)]">|</span>
        <span className="flex items-center gap-1.5">
          <span
            className="inline-block w-1.5 h-1.5 rounded-[1px]"
            style={{
              backgroundColor:
                storageMode === 'native-windows' || storageMode === 'chromium-fsa'
                  ? 'var(--status-completed)'
                  : 'var(--warning)',
            }}
          />
          {storageMode === 'native-windows'
            ? 'Native Windows Mode'
            : storageMode === 'chromium-fsa'
              ? minecraftDirHandle
                ? `Direct Sync: ${minecraftDirHandle.name}`
                : 'Chromium Direct Sync'
              : 'Universal / Firefox Mode'}
        </span>
      </div>
    </footer>
  );
};
