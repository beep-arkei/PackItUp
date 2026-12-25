import React from 'react';
import { useProject } from '../../state/ProjectContext';
import type { ThemeId } from '../../core/types';
import { ToolButton } from '../ui/ToolButton';
import { ToggleSwitch } from '../ui/ToggleSwitch';
import { PixelIcon } from '../ui/PixelIcon';

const THEMES: { id: ThemeId; label: string; bg: string; panel: string; accent: string }[] = [
  { id: 'midnight-studio', label: 'Midnight Studio', bg: '#121214', panel: '#18181b', accent: '#d99b38' },
  { id: 'obsidian-slate', label: 'Obsidian Slate', bg: '#0f1115', panel: '#151921', accent: '#5b9bd5' },
  { id: 'creeper-moss', label: 'Creeper Moss Dark', bg: '#101411', panel: '#161c18', accent: '#4ca96e' },
  { id: 'high-contrast-light', label: 'High-Contrast Light', bg: '#e7e7ea', panel: '#f4f4f6', accent: '#b36b00' },
];

export const PreferencesModal: React.FC = () => {
  const {
    isDesktop,
    appVersion,
    preferences,
    updatePreferences,
    setActiveModal,
    updaterStatus,
    checkForUpdates,
    downloadUpdate,
    openRestartPrompt,
    setAutoUpdateEnabled,
  } = useProject();

  const renderUpdateStatusText = () => {
    if (!updaterStatus) return 'Idle';
    switch (updaterStatus.state) {
      case 'checking':
        return 'Checking...';
      case 'up-to-date':
        return 'Up to date';
      case 'available':
        return `Update available (v${updaterStatus.latestVersion})`;
      case 'downloading':
        return `Downloading (${updaterStatus.percent}%)`;
      case 'downloaded':
        return `Ready to install (v${updaterStatus.latestVersion})`;
      case 'error':
        return updaterStatus.errorMessage || 'Check failed';
      default:
        return 'Ready';
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70">
      <div className="w-[480px] max-w-[95vw] max-h-[90vh] bg-[var(--bg-panel)] border border-[var(--border-strong)] rounded-[2px] flex flex-col">
        <div className="h-10 px-4 shrink-0 flex items-center justify-between bg-[var(--bg-app)] border-b border-[var(--border)]">
          <h2 className="text-xs font-semibold text-[var(--text-primary)]">Preferences</h2>
          <ToolButton variant="ghost" size="xs" onClick={() => setActiveModal(null)}>
            <PixelIcon name="close" size={16} />
          </ToolButton>
        </div>

        <div className="p-5 overflow-auto flex flex-col gap-5">
          <div className="flex flex-col gap-2">
            <span className="inspector-heading">Theme</span>
            <div className="grid grid-cols-2 gap-2">
              {THEMES.map((t) => {
                const active = preferences.theme === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => updatePreferences({ theme: t.id, customAccent: null })}
                    className={`p-2.5 flex items-center gap-2.5 border rounded-[2px] cursor-pointer text-left ${
                      active
                        ? 'bg-[var(--accent-muted)] border-[var(--accent)]'
                        : 'bg-[var(--bg-elevated)] border-[var(--border)] hover:border-[var(--border-strong)]'
                    }`}
                  >
                    <span
                      className="w-7 h-7 shrink-0 border border-black/40 flex items-end justify-end p-0.5"
                      style={{ backgroundColor: t.bg }}
                    >
                      <span className="w-2.5 h-2.5" style={{ backgroundColor: t.accent }} />
                    </span>
                    <span className="text-xs font-medium text-[var(--text-primary)]">{t.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <span className="inspector-heading">Custom Accent Color</span>
            <div className="flex items-center gap-2">
              <input
                type="color"
                value={preferences.customAccent ?? '#d99b38'}
                onChange={(e) => updatePreferences({ customAccent: e.target.value })}
                className="w-10 h-8 bg-transparent border border-[var(--border)] cursor-pointer"
              />
              <span className="font-mono-tech text-xs text-[var(--text-secondary)]">
                {preferences.customAccent ?? 'Theme Default'}
              </span>
              {preferences.customAccent && (
                <ToolButton
                  size="xs"
                  variant="ghost"
                  className="ml-auto"
                  onClick={() => updatePreferences({ customAccent: null })}
                >
                  Reset
                </ToolButton>
              )}
            </div>
          </div>

          {isDesktop && updaterStatus && (
            <div className="pt-4 border-t border-[var(--border)] flex flex-col gap-3">
              <span className="inspector-heading">Updates</span>

              <div className="p-3 bg-[var(--bg-elevated)] border border-[var(--border)] rounded-[2px] flex flex-col gap-2.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-[var(--text-muted)]">Current Version</span>
                  <span className="font-mono-tech text-[var(--text-primary)]">
                    v{updaterStatus.currentVersion || appVersion}
                  </span>
                </div>
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-[var(--text-muted)]">Build Mode</span>
                  <span className="font-mono-tech text-[var(--text-secondary)]">
                    {updaterStatus.buildType === 'portable'
                      ? 'Standalone Portable'
                      : 'NSIS Installer'}
                  </span>
                </div>
                <div className="pt-1 border-t border-[var(--border)]">
                  <ToggleSwitch
                    checked={updaterStatus.autoUpdateEnabled}
                    onChange={(v) => void setAutoUpdateEnabled(v)}
                    label="Allow automatic updates"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0 flex flex-col gap-0.5">
                  <span
                    className={`font-mono-tech text-[11px] truncate ${
                      updaterStatus.state === 'error'
                        ? 'text-[var(--danger)]'
                        : updaterStatus.state === 'available' || updaterStatus.state === 'downloaded'
                          ? 'text-[var(--accent)]'
                          : 'text-[var(--text-secondary)]'
                    }`}
                  >
                    {renderUpdateStatusText()}
                  </span>
                  {updaterStatus.lastCheckedAt && (
                    <span className="font-mono-tech text-[9px] text-[var(--text-muted)]">
                      Last checked: {new Date(updaterStatus.lastCheckedAt).toLocaleTimeString()}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {updaterStatus.state === 'available' && (
                    <ToolButton size="xs" variant="primary" onClick={() => void downloadUpdate()}>
                      Download
                    </ToolButton>
                  )}
                  {updaterStatus.state === 'downloaded' && (
                    <ToolButton size="xs" variant="primary" onClick={openRestartPrompt}>
                      Restart
                    </ToolButton>
                  )}
                  <ToolButton
                    size="xs"
                    disabled={updaterStatus.state === 'checking' || updaterStatus.state === 'downloading'}
                    onClick={() => void checkForUpdates()}
                  >
                    <PixelIcon name="refresh" size={16} />
                    Check for Updates
                  </ToolButton>
                </div>
              </div>
            </div>
          )}
        </div>

        <div className="h-12 px-4 shrink-0 flex items-center justify-end bg-[var(--bg-app)] border-t border-[var(--border)]">
          <ToolButton size="md" variant="primary" onClick={() => setActiveModal(null)}>
            Done
          </ToolButton>
        </div>
      </div>
    </div>
  );
};
