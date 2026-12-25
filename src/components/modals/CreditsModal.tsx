import React from 'react';
import { useProject } from '../../state/ProjectContext';
import { ToolButton } from '../ui/ToolButton';
import { PixelIcon } from '../ui/PixelIcon';

const LIBRARIES = [
  { name: 'React & React DOM', license: 'MIT' },
  { name: 'TypeScript', license: 'Apache-2.0' },
  { name: 'Vite', license: 'MIT' },
  { name: 'Tailwind CSS', license: 'MIT' },
  { name: 'JSZip', license: 'MIT / GPL-3.0' },
  { name: 'Three.js', license: 'MIT' },
  { name: 'wasm-media-encoders', license: 'MIT' },
  { name: 'pixelarticons', license: 'MIT' },
];

export const CreditsModal: React.FC = () => {
  const { setActiveModal } = useProject();
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70">
      <div className="w-[440px] max-w-[95vw] bg-[var(--bg-panel)] border border-[var(--border-strong)] rounded-[2px] flex flex-col">
        <div className="h-10 px-4 flex items-center justify-between bg-[var(--bg-app)] border-b border-[var(--border)]">
          <h2 className="text-xs font-semibold text-[var(--text-primary)]">Credits</h2>
          <ToolButton variant="ghost" size="xs" onClick={() => setActiveModal(null)}>
            <PixelIcon name="close" size={16} />
          </ToolButton>
        </div>

        <div className="p-5 flex flex-col gap-4">
          <div className="p-3 bg-[var(--bg-elevated)] border border-[var(--border)]">
            <div className="text-sm font-semibold text-[var(--text-primary)]">PackItUp</div>
            <div className="text-xs text-[var(--accent)] mt-1">
              Developed by bepsteak — Built with Google Antigravity
            </div>
            <div className="font-mono-tech text-[10px] text-[var(--text-muted)] mt-1">
              MIT License — Zero bundled Minecraft assets
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <span className="inspector-heading">Open-Source Libraries</span>
            <div className="border border-[var(--border)] divide-y divide-[var(--border)] bg-[var(--bg-canvas)]">
              {LIBRARIES.map((lib) => (
                <div key={lib.name} className="px-3 py-1.5 flex items-center justify-between text-[11px]">
                  <span className="text-[var(--text-primary)]">{lib.name}</span>
                  <span className="font-mono-tech text-[10px] text-[var(--text-muted)]">{lib.license}</span>
                </div>
              ))}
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
