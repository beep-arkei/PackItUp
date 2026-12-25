import React from 'react';
import { ProjectProvider, useProject } from './state/ProjectContext';
import { LauncherScreen } from './components/launcher/LauncherScreen';
import { WorkspaceShell } from './components/workspace/WorkspaceShell';
import { NewProjectWizard } from './components/launcher/NewProjectWizard';
import { ProjectSettingsModal } from './components/modals/ProjectSettingsModal';
import { PreferencesModal } from './components/modals/PreferencesModal';
import { RoadmapModal } from './components/modals/RoadmapModal';
import { CreditsModal } from './components/modals/CreditsModal';
import { WindowsDownloadModal } from './components/modals/WindowsDownloadModal';
import { PixelIcon } from './components/ui/PixelIcon';

const AppContent: React.FC = () => {
  const { screen, activeModal, isDesktop, toasts, dismissToast } = useProject();

  return (
    <>
      {screen === 'launcher' ? <LauncherScreen /> : <WorkspaceShell />}

      {activeModal === 'new-wizard' && <NewProjectWizard />}
      {activeModal === 'project-settings' && <ProjectSettingsModal />}
      {activeModal === 'preferences' && <PreferencesModal />}
      {activeModal === 'roadmap' && <RoadmapModal />}
      {activeModal === 'credits' && <CreditsModal />}
      {!isDesktop && activeModal === 'windows-download' && <WindowsDownloadModal />}

      {/* Toast Notifications */}
      {toasts.length > 0 && (
        <div className="fixed bottom-8 right-3 z-[60] flex flex-col gap-1.5 max-w-sm">
          {toasts.map((t) => (
            <div
              key={t.id}
              className="px-3 py-2 flex items-start gap-2 bg-[var(--bg-elevated)] border rounded-[2px] text-[11px] text-[var(--text-primary)]"
              style={{
                borderColor:
                  t.kind === 'error'
                    ? 'var(--danger)'
                    : t.kind === 'success'
                      ? 'var(--status-completed)'
                      : t.kind === 'warning'
                        ? 'var(--warning)'
                        : 'var(--border-strong)',
              }}
            >
              <span className="flex-1 leading-snug">{t.text}</span>
              <button
                type="button"
                onClick={() => dismissToast(t.id)}
                className="text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer shrink-0"
              >
                <PixelIcon name="close" size={16} className="scale-75" />
              </button>
            </div>
          ))}
        </div>
      )}
    </>
  );
};

export default function App() {
  return (
    <ProjectProvider>
      <AppContent />
    </ProjectProvider>
  );
}
