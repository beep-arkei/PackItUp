import React from 'react';
import { ProjectProvider, useProject } from './state/ProjectContext';
import { WorkspaceLayoutProvider } from './state/WorkspaceLayoutContext';
import { MediaBinProvider } from './state/MediaBinContext';
import { WebLandingPage } from './components/home/WebLandingPage';
import { DesktopHomeHub } from './components/home/DesktopHomeHub';
import { LauncherScreen } from './components/launcher/LauncherScreen';
import { WorkspaceShell } from './components/workspace/WorkspaceShell';
import { NewProjectWizard } from './components/launcher/NewProjectWizard';
import { ProjectSettingsModal } from './components/modals/ProjectSettingsModal';
import { PreferencesModal } from './components/modals/PreferencesModal';
import { CreditsModal } from './components/modals/CreditsModal';
import { WindowsDownloadModal } from './components/modals/WindowsDownloadModal';
import { ShortcutsModal } from './components/modals/ShortcutsModal';
import { LiveReloadGuideModal } from './components/modals/LiveReloadGuideModal';
import { HelpCenterModal } from './components/modals/HelpCenterModal';
import { UnsavedChangesModal } from './components/modals/UnsavedChangesModal';
import { PackMergerModal } from './components/modals/PackMergerModal';
import { VersionUpgraderModal } from './components/modals/VersionUpgraderModal';
import { QuickTweaksModal } from './components/modals/QuickTweaksModal';
import { ExportPackModal } from './components/modals/ExportPackModal';
import { ShowcaseStudioModal } from './components/modals/ShowcaseStudioModal';
import { PixelIcon } from './components/ui/PixelIcon';
import { ErrorBoundary } from './components/ui/ErrorBoundary';
import { RestartUpdateModal } from './components/ui/UpdateControls';

const AppContent: React.FC = () => {
  const { screen, webRoute, activeModal, isDesktop, toasts, dismissToast } = useProject();

  const renderRoot = () => {
    if (isDesktop) {
      return screen === 'launcher' ? <DesktopHomeHub /> : <WorkspaceShell />;
    }
    if (webRoute === 'landing') {
      return <WebLandingPage />;
    }
    return screen === 'launcher' ? <LauncherScreen /> : <WorkspaceShell />;
  };

  return (
    <>
      {renderRoot()}

      {activeModal === 'new-wizard' && <NewProjectWizard />}
      {activeModal === 'project-settings' && <ProjectSettingsModal />}
      {activeModal === 'preferences' && <PreferencesModal />}
      {activeModal === 'credits' && <CreditsModal />}
      {activeModal === 'shortcuts' && <ShortcutsModal />}
      {activeModal === 'live-reload-guide' && <LiveReloadGuideModal />}
      {activeModal === 'help-center' && <HelpCenterModal />}
      {activeModal === 'pack-merger' && <PackMergerModal />}
      {activeModal === 'version-upgrader' && <VersionUpgraderModal />}
      {activeModal === 'quick-tweaks' && <QuickTweaksModal />}
      {activeModal === 'export-pack' && <ExportPackModal initialTab="export" />}
      {activeModal === 'changelog' && <ExportPackModal initialTab="changelog" />}
      {activeModal === 'showcase-studio' && <ShowcaseStudioModal />}
      {!isDesktop && activeModal === 'windows-download' && <WindowsDownloadModal />}
      {isDesktop && <RestartUpdateModal />}
      <UnsavedChangesModal />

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
    <ErrorBoundary>
      <ProjectProvider>
        <WorkspaceLayoutProvider>
          <MediaBinProvider>
            <AppContent />
          </MediaBinProvider>
        </WorkspaceLayoutProvider>
      </ProjectProvider>
    </ErrorBoundary>
  );
}
