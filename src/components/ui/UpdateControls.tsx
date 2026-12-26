import React, { useEffect, useRef, useState } from 'react';
import { cleanReleaseNotes } from '../../../electron/semver';
import { useProject } from '../../state/ProjectContext';
import { PackItUpLogo } from './PackItUpLogo';
import { PixelIcon } from './PixelIcon';
import { ToolButton } from './ToolButton';
import { ToggleSwitch } from './ToggleSwitch';

const GITHUB_RELEASES_URL = 'https://github.com/beep-arkei/PackItUp/releases';

function renderInlineCode(text: string): React.ReactNode[] {
  const parts = text.split(/(`[^`]+`)/g);
  return parts.map((part, idx) => {
    if (part.length >= 2 && part.startsWith('`') && part.endsWith('`')) {
      return (
        <code
          key={idx}
          className="font-mono-tech text-[10px] px-1 py-0.5 bg-[#18181b] border border-[#2e2e33] text-[var(--text-primary)] rounded-[2px] break-all"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

const ReleaseNotesView: React.FC<{ notes: string | null }> = ({ notes }) => {
  const cleaned = cleanReleaseNotes(notes);
  if (!cleaned) {
    return (
      <div className="p-2.5 bg-[#0e0e10] border border-[#2e2e33] rounded-[2px] text-[11px] text-[var(--text-muted)]">
        Release notes are available on GitHub Releases.
      </div>
    );
  }

  const lines = cleaned.split('\n');
  return (
    <div className="max-h-48 overflow-y-auto overflow-x-hidden p-2.5 bg-[#0e0e10] border border-[#2e2e33] rounded-[2px] flex flex-col gap-1.5 text-[11px] text-[var(--text-secondary)] leading-relaxed">
      {lines.map((line, idx) => {
        const trimmed = line.trim();
        if (!trimmed) return null;

        const headingMatch = trimmed.match(/^#{1,6}\s+(.*)/);
        if (headingMatch) {
          return (
            <div
              key={idx}
              className="text-[11px] font-semibold text-[var(--text-primary)] break-words pt-0.5 first:pt-0"
            >
              {renderInlineCode(headingMatch[1])}
            </div>
          );
        }

        const bulletMatch = trimmed.match(/^[-*•]\s+(.*)/);
        if (bulletMatch) {
          return (
            <div key={idx} className="flex items-start gap-2 min-w-0">
              <span className="shrink-0 mt-[6px] w-1 h-1 bg-[var(--accent)]" aria-hidden="true" />
              <span className="min-w-0 break-words">{renderInlineCode(bulletMatch[1])}</span>
            </div>
          );
        }

        return (
          <p key={idx} className="min-w-0 break-words">
            {renderInlineCode(trimmed)}
          </p>
        );
      })}
    </div>
  );
};

function formatSpeed(bytesPerSec: number): string {
  if (bytesPerSec <= 0) return '—';
  const mb = bytesPerSec / (1024 * 1024);
  if (mb >= 1) return `${mb.toFixed(1)} MB/s`;
  return `${Math.round(bytesPerSec / 1024)} KB/s`;
}

export const UpdateTopBarPill: React.FC = () => {
  const {
    isDesktop,
    updaterStatus,
    downloadUpdate,
    restartToApplyUpdate,
    setAutoUpdateEnabled,
    openRestartPrompt,
  } = useProject();

  const [popoverOpen, setPopoverOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!popoverOpen) return;
    const onDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setPopoverOpen(false);
      }
    };
    window.addEventListener('mousedown', onDown);
    return () => window.removeEventListener('mousedown', onDown);
  }, [popoverOpen]);

  if (!isDesktop || !updaterStatus) return null;

  const { state, currentVersion, latestVersion, releaseNotes, percent, bytesPerSecond, buildType, autoUpdateEnabled } =
    updaterStatus;

  // Hidden when idle / up-to-date / checking / error
  if (state !== 'available' && state !== 'downloading' && state !== 'downloaded') {
    return null;
  }

  return (
    <div ref={wrapRef} className="app-no-drag relative flex items-center">
      {state === 'available' && (
        <button
          type="button"
          onClick={() => setPopoverOpen((v) => !v)}
          className="h-5 px-2 flex items-center gap-1 text-[10px] font-medium bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-text)] border border-[var(--accent)] rounded-[2px] btn-bevel cursor-pointer whitespace-nowrap"
          title={`PackItUp v${latestVersion} is available`}
        >
          <PixelIcon name="download" size={16} className="scale-90" />
          <span>Update Available</span>
        </button>
      )}

      {state === 'downloading' && (
        <button
          type="button"
          onClick={() => setPopoverOpen((v) => !v)}
          className="relative overflow-hidden h-5 px-2.5 flex items-center gap-1.5 text-[10px] font-mono-tech font-medium bg-[#18181b] text-[var(--accent)] border border-[var(--accent)]/80 rounded-[2px] cursor-pointer whitespace-nowrap"
          title="Downloading update..."
        >
          <span
            className="pointer-events-none absolute inset-y-0 left-0 bg-[var(--accent)]/25 transition-[width] duration-150"
            style={{ width: `${percent}%` }}
          />
          <span className="relative">Updating {percent}%</span>
        </button>
      )}

      {state === 'downloaded' && (
        <button
          type="button"
          onClick={() => {
            setPopoverOpen(false);
            openRestartPrompt();
          }}
          className="h-5 px-2 flex items-center gap-1 text-[10px] font-medium bg-[#3ea66b] hover:bg-[#49b879] text-[#09170f] border border-[#3ea66b] rounded-[2px] btn-bevel cursor-pointer whitespace-nowrap"
          title="Update ready — click to restart and apply"
        >
          <PixelIcon name="refresh" size={16} className="scale-90" />
          <span>Restart to Update</span>
        </button>
      )}

      {/* Anchored Update Popover */}
      {popoverOpen && (
        <div className="absolute right-0 top-full mt-1 w-[380px] max-w-[calc(100vw-24px)] bg-[#18181b] border border-[#3f3f46] rounded-[2px] shadow-[0_12px_32px_rgba(0,0,0,0.65)] z-[80] flex flex-col">
          <div className="px-3 py-2.5 bg-[#121214] border-b border-[#2e2e33] flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <PackItUpLogo size={16} />
              <div className="flex flex-col gap-0.5 min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold text-[var(--text-primary)]">
                    PackItUp Update
                  </span>
                  <span className="font-mono-tech text-[9px] uppercase px-1.5 py-0.5 bg-[#222226] border border-[#2e2e33] text-[var(--text-secondary)] rounded-[2px]">
                    {buildType === 'portable' ? 'Portable' : 'Installer'}
                  </span>
                </div>
                <span className="font-mono-tech text-[10px] text-[var(--accent)]">
                  v{currentVersion} → v{latestVersion ?? '?'}
                </span>
              </div>
            </div>
            <ToolButton size="xs" variant="ghost" onClick={() => setPopoverOpen(false)}>
              <PixelIcon name="close" size={16} />
            </ToolButton>
          </div>

          <div className="p-3 flex flex-col gap-3">
            <ReleaseNotesView notes={releaseNotes} />

            <ToggleSwitch
              checked={autoUpdateEnabled}
              onChange={(v) => void setAutoUpdateEnabled(v)}
              label="Allow automatic updates"
            />

            {state === 'downloading' && (
              <div className="flex flex-col gap-1">
                <div className="h-2 w-full bg-[#0e0e10] border border-[#2e2e33] overflow-hidden">
                  <div
                    className="h-full bg-[var(--accent)] transition-[width] duration-150"
                    style={{ width: `${percent}%` }}
                  />
                </div>
                <div className="flex items-center justify-between font-mono-tech text-[10px] text-[var(--text-muted)]">
                  <span>Downloading...</span>
                  <span>
                    {percent}% · {formatSpeed(bytesPerSecond)}
                  </span>
                </div>
              </div>
            )}

            <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#2e2e33]">
              <a
                href={GITHUB_RELEASES_URL}
                target="_blank"
                rel="noreferrer"
                className="text-[11px] text-[var(--text-muted)] hover:text-[var(--text-primary)] underline underline-offset-2 whitespace-nowrap"
              >
                GitHub Releases
              </a>
              <div className="flex items-center gap-2">
                <ToolButton size="xs" variant="ghost" onClick={() => setPopoverOpen(false)}>
                  Close
                </ToolButton>
                {state === 'available' && (
                  <ToolButton
                    size="xs"
                    variant="primary"
                    onClick={() => void downloadUpdate()}
                  >
                    <PixelIcon name="download" size={16} />
                    Download Update
                  </ToolButton>
                )}
                {state === 'downloaded' && (
                  <ToolButton
                    size="xs"
                    variant="primary"
                    onClick={() => void restartToApplyUpdate()}
                  >
                    <PixelIcon name="refresh" size={16} />
                    Restart to Update
                  </ToolButton>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export const RestartUpdateModal: React.FC = () => {
  const {
    isDesktop,
    updaterStatus,
    showRestartPrompt,
    dismissRestartPrompt,
    restartToApplyUpdate,
    activeProject,
    hasUnsavedChanges,
    saveDeltaProject,
  } = useProject();

  const [saving, setSaving] = useState(false);

  if (!isDesktop || !showRestartPrompt || updaterStatus?.state !== 'downloaded') {
    return null;
  }

  const showUnsavedWarning = Boolean(activeProject && hasUnsavedChanges);

  const handleSaveAndRestart = async () => {
    setSaving(true);
    try {
      await saveDeltaProject();
      await restartToApplyUpdate();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/75">
      <div className="w-[460px] max-w-[94vw] bg-[#18181b] border border-[#2e2e33] rounded-[2px] flex flex-col">
        <div className="h-10 px-4 flex items-center justify-between bg-[#121214] border-b border-[#2e2e33]">
          <h2 className="text-xs font-semibold text-[var(--text-primary)]">
            Update installed. Restart now to apply?
          </h2>
          <ToolButton size="xs" variant="ghost" onClick={dismissRestartPrompt}>
            <PixelIcon name="close" size={16} />
          </ToolButton>
        </div>

        <div className="p-4 flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2 font-mono-tech text-[11px]">
            <span className="text-[var(--accent)]">
              v{updaterStatus.currentVersion} → v{updaterStatus.latestVersion}
            </span>
            <span className="text-[10px] uppercase px-1.5 py-0.5 bg-[#222226] border border-[#2e2e33] text-[var(--text-secondary)] rounded-[2px]">
              {updaterStatus.buildType === 'portable' ? 'Portable' : 'Installer'}
            </span>
          </div>

          <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
            The update has finished downloading and is ready to install. PackItUp will close and reopen on the new version.
          </p>

          {showUnsavedWarning && (
            <div className="px-3 py-2 bg-[var(--accent-muted)] border border-[var(--accent)]/60 rounded-[2px] text-[11px] text-[var(--accent)] leading-snug">
              You have unsaved changes. Save your <span className="font-mono-tech">.packitup</span> project before restarting.
            </div>
          )}
        </div>

        <div className="h-12 px-4 flex items-center justify-end gap-2 bg-[#121214] border-t border-[#2e2e33]">
          <ToolButton size="md" variant="ghost" onClick={dismissRestartPrompt}>
            Later
          </ToolButton>
          {showUnsavedWarning && (
            <ToolButton
              size="md"
              disabled={saving}
              onClick={() => void handleSaveAndRestart()}
            >
              <PixelIcon name="save" size={16} />
              {saving ? 'Saving...' : 'Save & Restart'}
            </ToolButton>
          )}
          <ToolButton
            size="md"
            variant="primary"
            disabled={saving}
            onClick={() => void restartToApplyUpdate()}
          >
            <PixelIcon name="refresh" size={16} />
            Restart Now
          </ToolButton>
        </div>
      </div>
    </div>
  );
};
