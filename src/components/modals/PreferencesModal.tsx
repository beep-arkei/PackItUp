import React from 'react';
import { useProject } from '../../state/ProjectContext';
import type { ThemeId } from '../../core/types';
import { ToolButton } from '../ui/ToolButton';
import { PixelIcon } from '../ui/PixelIcon';

const THEMES: { id: ThemeId; label: string; bg: string; panel: string; accent: string }[] = [
  { id: 'midnight-studio', label: 'Midnight Studio', bg: '#121214', panel: '#18181b', accent: '#d99b38' },
  { id: 'obsidian-slate', label: 'Obsidian Slate', bg: '#0f1115', panel: '#151921', accent: '#5b9bd5' },
  { id: 'creeper-moss', label: 'Creeper Moss Dark', bg: '#101411', panel: '#161c18', accent: '#4ca96e' },
  { id: 'high-contrast-light', label: 'High-Contrast Light', bg: '#e7e7ea', panel: '#f4f4f6', accent: '#b36b00' },
];

export const PreferencesModal: React.FC = () => {
  const { preferences, updatePreferences, setActiveModal } = useProject();

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70">
      <div className="w-[460px] max-w-[95vw] bg-[var(--bg-panel)] border border-[var(--border-strong)] rounded-[2px] flex flex-col">
        <div className="h-10 px-4 flex items-center justify-between bg-[var(--bg-app)] border-b border-[var(--border)]">
          <h2 className="text-xs font-semibold text-[var(--text-primary)]">Preferences</h2>
          <ToolButton variant="ghost" size="xs" onClick={() => setActiveModal(null)}>
            <PixelIcon name="close" size={16} />
          </ToolButton>
        </div>

        <div className="p-5 flex flex-col gap-5">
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
        </div>

        <div className="h-12 px-4 flex items-center justify-end bg-[var(--bg-app)] border-t border-[var(--border)]">
          <ToolButton size="md" variant="primary" onClick={() => setActiveModal(null)}>
            Done
          </ToolButton>
        </div>
      </div>
    </div>
  );
};
