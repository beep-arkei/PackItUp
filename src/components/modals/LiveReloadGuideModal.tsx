import React from 'react';
import { useProject } from '../../state/ProjectContext';
import { ToolButton } from '../ui/ToolButton';
import { PixelIcon } from '../ui/PixelIcon';
import { LiveReloadInfographicContent } from './LiveReloadInfographicContent';

export const LiveReloadGuideModal: React.FC = () => {
  const { setActiveModal, isDesktop } = useProject();

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75">
      <div className="w-[780px] max-w-[95vw] max-h-[90vh] flex flex-col bg-[#18181b] border border-[#2e2e33] rounded-[2px]">
        <div className="h-10 px-4 shrink-0 flex items-center justify-between bg-[#121214] border-b border-[#2e2e33]">
          <div className="flex items-center gap-3">
            <h2 className="text-xs font-semibold text-[#f4f4f5]">
              How to Use Live Reload
            </h2>
            {!isDesktop && (
              <span className="font-mono-tech text-[9px] px-1.5 py-0.5 bg-[var(--accent-muted)] border border-[var(--accent)]/40 text-[var(--accent)]">
                Auto F3+T requires Windows .exe
              </span>
            )}
          </div>
          <ToolButton variant="ghost" size="xs" onClick={() => setActiveModal(null)}>
            <PixelIcon name="close" size={16} />
          </ToolButton>
        </div>

        <div className="flex-1 min-h-0 overflow-auto p-5">
          <LiveReloadInfographicContent />
        </div>

        <div className="h-11 px-4 shrink-0 flex items-center justify-end bg-[#121214] border-t border-[#2e2e33]">
          <ToolButton size="sm" variant="primary" onClick={() => setActiveModal(null)}>
            Got It
          </ToolButton>
        </div>
      </div>
    </div>
  );
};
