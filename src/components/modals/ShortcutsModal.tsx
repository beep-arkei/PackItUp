import React from 'react';
import { useProject } from '../../state/ProjectContext';
import { ToolButton } from '../ui/ToolButton';
import { PixelIcon } from '../ui/PixelIcon';

const SHORTCUTS: { keys: string; action: string; scope: string }[] = [
  { keys: 'Ctrl + S', action: 'Save delta .packitup project', scope: 'Global' },
  { keys: 'Ctrl + Shift + P', action: 'Push to Game & Live Reload', scope: 'Global' },
  { keys: 'Ctrl + Z', action: 'Undo stroke / layer operation', scope: 'Pixel Art' },
  { keys: 'Ctrl + Y', action: 'Redo stroke / layer operation', scope: 'Pixel Art' },
  { keys: 'Ctrl + V', action: 'Paste clipboard image into texture', scope: 'Texture' },
  { keys: 'Alt + Click', action: 'Eyedropper sample pixel color', scope: 'Pixel Art' },
  { keys: 'Space (hold)', action: 'Pan pixel canvas viewport', scope: 'Pixel Art' },
  { keys: 'Space', action: 'Play / Pause waveform', scope: 'Audio' },
  { keys: 'S', action: 'Split audio segment at playhead', scope: 'Audio' },
  { keys: 'Shift + Drag', action: 'Fine precision rotary dial adjustment', scope: 'Dials' },
  { keys: 'Double-Click', action: 'Reset rotary dial to default', scope: 'Dials' },
];

export const ShortcutsModal: React.FC = () => {
  const { setActiveModal } = useProject();

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70">
      <div className="w-[500px] max-w-[95vw] bg-[var(--bg-panel)] border border-[var(--border-strong)] rounded-[2px] flex flex-col">
        <div className="h-10 px-4 flex items-center justify-between bg-[var(--bg-app)] border-b border-[var(--border)]">
          <h2 className="text-xs font-semibold text-[var(--text-primary)]">
            Keyboard Shortcuts
          </h2>
          <ToolButton variant="ghost" size="xs" onClick={() => setActiveModal(null)}>
            <PixelIcon name="close" size={16} />
          </ToolButton>
        </div>

        <div className="p-4 max-h-[70vh] overflow-auto">
          <div className="border border-[var(--border)] divide-y divide-[var(--border)] bg-[var(--bg-canvas)]">
            {SHORTCUTS.map((s) => (
              <div
                key={`${s.keys}-${s.action}`}
                className="px-3 py-2 flex items-center justify-between gap-3 text-[11px]"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span className="font-mono-tech text-[10px] px-1.5 py-0.5 bg-[var(--bg-elevated)] border border-[var(--border-strong)] text-[var(--accent)] shrink-0">
                    {s.keys}
                  </span>
                  <span className="text-[var(--text-primary)] truncate">{s.action}</span>
                </div>
                <span className="font-mono-tech text-[9px] uppercase text-[var(--text-muted)] shrink-0">
                  {s.scope}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="h-11 px-4 flex items-center justify-end bg-[var(--bg-app)] border-t border-[var(--border)]">
          <ToolButton size="sm" onClick={() => setActiveModal(null)}>
            Close
          </ToolButton>
        </div>
      </div>
    </div>
  );
};
