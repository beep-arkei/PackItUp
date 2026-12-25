import React, { useEffect } from 'react';
import { useProject } from '../../state/ProjectContext';
import { ToolButton } from '../ui/ToolButton';
import { PixelIcon } from '../ui/PixelIcon';

export const UnsavedChangesModal: React.FC = () => {
  const { pendingUnsavedPrompt, unsavedPromptSaving, resolveUnsavedPrompt } = useProject();

  useEffect(() => {
    if (!pendingUnsavedPrompt) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !unsavedPromptSaving) {
        e.preventDefault();
        void resolveUnsavedPrompt('cancel');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [pendingUnsavedPrompt, unsavedPromptSaving, resolveUnsavedPrompt]);

  if (!pendingUnsavedPrompt) return null;

  const fileName = pendingUnsavedPrompt.filePath.split('/').pop() ?? pendingUnsavedPrompt.filePath;
  const primaryLabel = pendingUnsavedPrompt.isWindowClose ? 'Save & Exit' : 'Save & Continue';

  return (
    <div className="fixed inset-0 z-[70] bg-black/75 flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-[var(--bg-panel)] border border-[var(--border-strong)] rounded-[2px] overflow-hidden flex flex-col">
        <div className="h-9 px-3 flex items-center justify-between border-b border-[var(--border)] bg-[var(--bg-app)]">
          <h2 className="text-xs font-semibold text-[var(--text-primary)]">
            Unsaved Changes
          </h2>
          <button
            type="button"
            disabled={unsavedPromptSaving}
            onClick={() => void resolveUnsavedPrompt('cancel')}
            className="text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer disabled:opacity-40"
            aria-label="Cancel"
          >
            <PixelIcon name="close" size={16} />
          </button>
        </div>

        <div className="p-4 flex flex-col gap-3">
          <p className="text-xs text-[var(--text-primary)] leading-relaxed">
            Save changes to <span className="font-mono-tech text-[var(--accent)]">{fileName}</span> before you{' '}
            {pendingUnsavedPrompt.targetLabel}?
          </p>
          <div className="px-2.5 py-1.5 bg-[var(--bg-canvas)] border border-[var(--border)] rounded-[2px] font-mono-tech text-[10px] text-[var(--text-muted)] truncate">
            {pendingUnsavedPrompt.filePath}
          </div>
        </div>

        <div className="px-4 py-2.5 border-t border-[var(--border)] bg-[var(--bg-app)] flex items-center justify-between gap-2">
          <ToolButton
            size="sm"
            variant="ghost"
            disabled={unsavedPromptSaving}
            onClick={() => void resolveUnsavedPrompt('discard')}
            className="text-[var(--danger)] hover:text-[var(--danger)]"
          >
            Discard Changes
          </ToolButton>
          <div className="flex items-center gap-2">
            <ToolButton
              size="sm"
              variant="ghost"
              disabled={unsavedPromptSaving}
              onClick={() => void resolveUnsavedPrompt('cancel')}
            >
              Cancel
            </ToolButton>
            <ToolButton
              size="sm"
              variant="primary"
              disabled={unsavedPromptSaving}
              onClick={() => void resolveUnsavedPrompt('save')}
            >
              <PixelIcon name="save" size={16} />
              {unsavedPromptSaving ? 'Saving...' : primaryLabel}
            </ToolButton>
          </div>
        </div>
      </div>
    </div>
  );
};
