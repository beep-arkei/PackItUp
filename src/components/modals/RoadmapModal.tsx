import React from 'react';
import { useProject } from '../../state/ProjectContext';
import { ToolButton } from '../ui/ToolButton';
import { PixelIcon } from '../ui/PixelIcon';

export const RoadmapModal: React.FC = () => {
  const { setActiveModal } = useProject();
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70">
      <div className="w-[500px] max-w-[95vw] bg-[var(--bg-panel)] border border-[var(--border-strong)] rounded-[2px] flex flex-col">
        <div className="h-10 px-4 flex items-center justify-between bg-[var(--bg-app)] border-b border-[var(--border)]">
          <h2 className="text-xs font-semibold text-[var(--text-primary)]">Roadmap</h2>
          <ToolButton variant="ghost" size="xs" onClick={() => setActiveModal(null)}>
            <PixelIcon name="close" size={16} />
          </ToolButton>
        </div>

        <div className="p-5 flex flex-col gap-4">
          <div className="p-3 bg-[var(--bg-elevated)] border border-[var(--border)]">
            <div className="font-mono-tech text-[10px] text-[var(--accent)]">MILESTONE 01</div>
            <div className="text-xs font-semibold text-[var(--text-primary)] mt-1">
              OptiFine & Entity Model Features (.jem) 3D Custom Mob Model Editor
            </div>
            <div className="text-[11px] text-[var(--text-muted)] mt-1 leading-relaxed">
              Parse, edit, and preview .jem/.jpm bone hierarchies, pivot points, and UV boxes with direct export to assets/minecraft/optifine/cem/.
            </div>
          </div>

          <div className="p-3 bg-[var(--bg-elevated)] border border-[var(--status-completed)]/50">
            <div className="flex items-center justify-between">
              <span className="font-mono-tech text-[10px] text-[var(--status-completed)]">MILESTONE 02 — COMPLETED</span>
              <span className="font-mono-tech text-[9px] px-1.5 py-0.5 bg-[var(--status-completed)]/15 text-[var(--status-completed)] border border-[var(--status-completed)]/40">
                SHIPPED
              </span>
            </div>
            <div className="text-xs font-semibold text-[var(--text-primary)] mt-1">
              Electron Standalone Desktop (.exe) Packaging
            </div>
            <div className="text-[11px] text-[var(--text-muted)] mt-1 leading-relaxed">
              Packaged Windows NSIS installer and portable executable with automatic %APPDATA%\.minecraft detection, direct JAR scanning, native save/open dialogs, and direct resourcepacks/ export.
            </div>
          </div>
        </div>

        <div className="h-12 px-4 flex items-center justify-end bg-[var(--bg-app)] border-t border-[var(--border)]">
          <ToolButton size="md" onClick={() => setActiveModal(null)}>
            Close
          </ToolButton>
        </div>
      </div>
    </div>
  );
};
