import React, { useEffect, useRef, useState } from 'react';
import { UI_SCALE_STEPS, type UiFontSize } from '../../core/types';
import { useProject } from '../../state/ProjectContext';

const FONT_SIZE_OPTIONS: { id: UiFontSize; short: string; label: string }[] = [
  { id: 'compact', short: 'S', label: 'Compact' },
  { id: 'default', short: 'M', label: 'Default' },
  { id: 'large', short: 'L', label: 'Large' },
  { id: 'xlarge', short: 'XL', label: 'Extra Large' },
];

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
    preferences,
    updatePreferences,
    setNavMode,
  } = useProject();

  const [scaleOpen, setScaleOpen] = useState(false);
  const popRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!scaleOpen) return;
    const onDown = (e: MouseEvent) => {
      if (popRef.current && !popRef.current.contains(e.target as Node)) {
        setScaleOpen(false);
      }
    };
    window.addEventListener('mousedown', onDown);
    return () => window.removeEventListener('mousedown', onDown);
  }, [scaleOpen]);

  const errorCount = issues.filter((i) => i.severity === 'error').length;
  const warnCount = issues.filter((i) => i.severity === 'warning').length;

  const stepScale = (dir: -1 | 1) => {
    const cur = preferences.uiScale || 100;
    const next =
      dir === 1
        ? UI_SCALE_STEPS.find((s) => s > cur) ?? 150
        : [...UI_SCALE_STEPS].reverse().find((s) => s < cur) ?? 80;
    updatePreferences({ uiScale: next });
  };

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

        {/* Quick UI Scale & Font Size Popover */}
        <div ref={popRef} className="relative flex items-center">
          <button
            type="button"
            onClick={() => setScaleOpen((v) => !v)}
            title="Adjust UI Scale & Font Size (Ctrl+Alt+= / - / 0)"
            className={`px-1.5 h-4 flex items-center rounded-[2px] border cursor-pointer ${
              scaleOpen
                ? 'bg-[var(--accent-muted)] border-[var(--accent)] text-[var(--accent)]'
                : 'bg-[var(--bg-elevated)] border-[var(--border)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            UI {preferences.uiScale}%
          </button>

          {scaleOpen && (
            <div className="absolute right-0 bottom-full mb-1 w-[248px] p-2.5 bg-[#18181b] border border-[#3f3f46] rounded-[2px] shadow-[0_12px_28px_rgba(0,0,0,0.65)] z-[80] flex flex-col gap-2.5 font-sans">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono-tech text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                  UI Scale
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => stepScale(-1)}
                    className="w-6 h-5 flex items-center justify-center bg-[var(--bg-elevated)] border border-[var(--border)] hover:border-[var(--border-strong)] rounded-[2px] font-mono-tech text-[11px] text-[var(--text-primary)] cursor-pointer"
                    title="Zoom Out (Ctrl+Alt+-)"
                  >
                    -
                  </button>
                  <button
                    type="button"
                    onClick={() => updatePreferences({ uiScale: 100 })}
                    className="h-5 px-1.5 flex items-center justify-center bg-[var(--bg-elevated)] border border-[var(--border)] hover:border-[var(--border-strong)] rounded-[2px] font-mono-tech text-[10px] text-[var(--accent)] cursor-pointer"
                    title="Reset to 100% (Ctrl+Alt+0)"
                  >
                    {preferences.uiScale}%
                  </button>
                  <button
                    type="button"
                    onClick={() => stepScale(1)}
                    className="w-6 h-5 flex items-center justify-center bg-[var(--bg-elevated)] border border-[var(--border)] hover:border-[var(--border-strong)] rounded-[2px] font-mono-tech text-[11px] text-[var(--text-primary)] cursor-pointer"
                    title="Zoom In (Ctrl+Alt+=)"
                  >
                    +
                  </button>
                </div>
              </div>

              <input
                type="range"
                min={80}
                max={150}
                step={5}
                value={preferences.uiScale}
                onChange={(e) => updatePreferences({ uiScale: Number(e.target.value) })}
                className="studio-slider w-full"
              />

              <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-[var(--border)]">
                <span className="font-mono-tech text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                  Font Size
                </span>
                <div className="flex items-center gap-0.5">
                  {FONT_SIZE_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      title={opt.label}
                      onClick={() => updatePreferences({ fontSize: opt.id })}
                      className={`h-5 w-7 flex items-center justify-center font-mono-tech text-[10px] border rounded-[2px] cursor-pointer ${
                        preferences.fontSize === opt.id
                          ? 'bg-[var(--accent-muted)] border-[var(--accent)] text-[var(--accent)]'
                          : 'bg-[var(--bg-elevated)] border-[var(--border)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {opt.short}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>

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
