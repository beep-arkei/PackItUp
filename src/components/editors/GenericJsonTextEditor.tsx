import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useProject } from '../../state/ProjectContext';
import { useEditorDirtyGuard } from '../../core/useEditorDirtyGuard';
import type { AssetStatus } from '../../core/types';
import { ToolButton } from '../ui/ToolButton';
import { PixelIcon } from '../ui/PixelIcon';
import { EmptyState } from '../ui/EmptyState';
import { CloneAssetModal, type CloneSelectionPayload } from '../modals/CloneAssetModal';

export const GenericJsonTextEditor: React.FC<{ path: string }> = ({ path }) => {
  const {
    assets,
    readAssetData,
    readVanillaAssetData,
    saveAssetEdit,
    resetAssetToVanilla,
    setAssetStatuses,
    refreshTextValidation,
    pushToast,
  } = useProject();

  const [text, setText] = useState('');
  const [vanillaText, setVanillaText] = useState<string | null>(null);
  const [showCompare, setShowCompare] = useState(false);
  const [showCloneModal, setShowCloneModal] = useState(false);
  const [missing, setMissing] = useState(false);
  const savedTextRef = useRef('');

  const isJson = path.toLowerCase().endsWith('.json') || path.toLowerCase().endsWith('.mcmeta');
  const assetEntry = assets.find((a) => a.path === path);
  const currentStatus: AssetStatus = assetEntry?.status ?? 'vanilla';

  useEffect(() => {
    let cancelled = false;
    setMissing(false);
    setShowCompare(false);
    void Promise.all([readAssetData(path), readVanillaAssetData(path)]).then(([bin, vanBin]) => {
      if (cancelled) return;
      if (!bin) {
        setMissing(true);
        return;
      }
      const decoder = new TextDecoder();
      const loaded = decoder.decode(bin.data);
      savedTextRef.current = loaded;
      setText(loaded);
      setVanillaText(vanBin ? decoder.decode(vanBin.data) : null);
    });
    return () => {
      cancelled = true;
    };
  }, [path, readAssetData, readVanillaAssetData]);

  const jsonError = useMemo<string | null>(() => {
    if (!isJson) return null;
    try {
      JSON.parse(text);
      return null;
    } catch (err) {
      return err instanceof Error ? err.message : 'Invalid JSON syntax';
    }
  }, [isJson, text]);

  const handleFormat = () => {
    if (!isJson) return;
    try {
      setText(JSON.stringify(JSON.parse(text), null, 2));
    } catch {
      pushToast('Fix JSON syntax errors before formatting.', 'error');
    }
  };

  const handleCloneApply = async (payload: CloneSelectionPayload) => {
    const nextText = new TextDecoder().decode(payload.data);
    setText(nextText);
    if (payload.action === 'save-now') {
      await saveAssetEdit(path, nextText, {
        markStatus: 'completed',
        mimeType: isJson ? 'application/json' : 'text/plain',
      });
      savedTextRef.current = nextText;
      refreshTextValidation(path, nextText);
    }
    pushToast(`Cloned ${payload.sourcePath.split('/').pop()}.`, 'success');
  };

  const handleSave = async (): Promise<boolean> => {
    if (isJson && jsonError) {
      pushToast(`Invalid JSON: ${jsonError}`, 'error');
      return false;
    }
    await saveAssetEdit(path, text, {
      mimeType: isJson ? 'application/json' : 'text/plain',
    });
    savedTextRef.current = text;
    refreshTextValidation(path, text);
    pushToast(`Saved ${path.split('/').pop()}.`, 'success');
    return true;
  };

  useEditorDirtyGuard(path, !missing && text !== savedTextRef.current, handleSave);

  if (missing) {
    return (
      <EmptyState
        title="File not loaded"
        message={`No file content found at ${path}.`}
      />
    );
  }

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-[var(--bg-app)]">
      <div className="h-9 px-2.5 shrink-0 flex items-center justify-between gap-2 bg-[var(--bg-panel)] border-b border-[var(--border)]">
        <div className="min-w-0 flex items-center gap-2 overflow-hidden">
          <span className="font-mono-tech text-[10px] px-1.5 py-0.5 bg-[var(--bg-elevated)] border border-[var(--border)] text-[var(--text-secondary)] rounded-[2px] shrink-0 uppercase">
            {isJson ? 'JSON' : path.split('.').pop() || 'TEXT'}
          </span>
          <span className="font-mono-tech text-[11px] text-[var(--text-secondary)] truncate">
            {path}
          </span>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <ToolButton size="xs" variant="ghost" onClick={() => setShowCloneModal(true)}>
            <PixelIcon name="copy" size={16} />
            Clone From...
          </ToolButton>
          {isJson && (
            <ToolButton size="xs" variant="ghost" onClick={handleFormat}>
              Format JSON
            </ToolButton>
          )}
          {vanillaText !== null && (
            <ToolButton
              size="xs"
              variant="ghost"
              active={showCompare}
              onClick={() => setShowCompare((v) => !v)}
            >
              Compare Vanilla
            </ToolButton>
          )}
          <select
            value={currentStatus}
            onChange={(e) => void setAssetStatuses([path], e.target.value as AssetStatus)}
            className="h-6 px-1.5 text-[11px] bg-[var(--bg-elevated)] border border-[var(--border)] rounded-[2px]"
          >
            <option value="vanilla">Vanilla</option>
            <option value="wip">WIP</option>
            <option value="completed">Completed</option>
            <option value="ignored">Ignored</option>
          </select>
          {assetEntry?.edited && (
            <ToolButton size="xs" variant="ghost" onClick={() => void resetAssetToVanilla([path])}>
              Reset
            </ToolButton>
          )}
          <ToolButton size="xs" variant="primary" disabled={Boolean(jsonError)} onClick={() => void handleSave()}>
            <PixelIcon name="save" size={16} />
            Save
          </ToolButton>
        </div>
      </div>

      {isJson && jsonError && (
        <div className="px-3 py-1.5 shrink-0 bg-[#2a1515] border-b border-[var(--danger)]/60 font-mono-tech text-[11px] text-[var(--danger)]">
          JSON Error: {jsonError}
        </div>
      )}

      <div className="flex-1 min-h-0 flex">
        {showCompare && vanillaText !== null && (
          <div className="w-1/2 min-w-0 flex flex-col border-r border-[var(--border)]">
            <div className="h-6 px-2.5 flex items-center bg-[var(--bg-elevated)] border-b border-[var(--border)] font-mono-tech text-[10px] text-[var(--text-muted)]">
              VANILLA (READ-ONLY)
            </div>
            <textarea
              readOnly
              value={vanillaText}
              spellCheck={false}
              className="flex-1 w-full p-3 font-mono-tech text-xs bg-[var(--bg-app)] text-[var(--text-muted)] outline-none resize-none"
            />
          </div>
        )}
        <div className="flex-1 min-w-0 flex flex-col">
          {showCompare && (
            <div className="h-6 px-2.5 flex items-center bg-[var(--bg-elevated)] border-b border-[var(--border)] font-mono-tech text-[10px] text-[var(--accent)]">
              EDITED
            </div>
          )}
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            spellCheck={false}
            className="flex-1 w-full p-3 font-mono-tech text-xs bg-[var(--bg-canvas)] text-[var(--text-primary)] outline-none resize-none"
          />
        </div>
      </div>
      {showCloneModal && (
        <CloneAssetModal targetPath={path} onApply={handleCloneApply} onClose={() => setShowCloneModal(false)} />
      )}
    </div>
  );
};
