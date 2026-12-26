import React, { useEffect, useRef, useState } from 'react';
import { useProject } from '../../state/ProjectContext';
import { useEditorDirtyGuard } from '../../core/useEditorDirtyGuard';
import { ToolButton } from '../ui/ToolButton';
import { PixelIcon } from '../ui/PixelIcon';
import { EmptyState } from '../ui/EmptyState';
import { CloneAssetModal, type CloneSelectionPayload } from '../modals/CloneAssetModal';
import {
  TITLE_SCREEN_STUDIO_PATH,
  getTitleScreenTabForPath,
  isTitleScreenAssetPath,
  setPendingTitleScreenTab,
} from '../../core/titleScreen';

export const TextsEditor: React.FC<{ path: string }> = ({ path }) => {
  const { readAssetData, saveAssetEdit, setActivePath, pushToast } = useProject();
  const [lines, setLines] = useState<string[]>([]);
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [newLine, setNewLine] = useState('');
  const [showCloneModal, setShowCloneModal] = useState(false);
  const [missing, setMissing] = useState(false);
  const savedTextRef = useRef('');

  const isSplashes = path.toLowerCase().endsWith('splashes.txt');

  useEffect(() => {
    void readAssetData(path).then((bin) => {
      if (!bin) {
        setMissing(true);
        return;
      }
      const text = new TextDecoder().decode(bin.data);
      const split = text.split(/\r?\n/);
      savedTextRef.current = split.join('\n');
      setLines(split);
      setSelectedIdx(0);
    });
  }, [path, readAssetData]);

  const handleCloneApply = async (payload: CloneSelectionPayload) => {
    const text = new TextDecoder().decode(payload.data);
    setLines(text.split(/\r?\n/));
    setSelectedIdx(0);
    if (payload.action === 'save-now') {
      await saveAssetEdit(path, text, { markStatus: 'completed', mimeType: 'text/plain' });
      savedTextRef.current = text.split(/\r?\n/).join('\n');
    }
    pushToast(`Cloned ${payload.sourcePath.split('/').pop()}.`, 'success');
  };

  const handleSave = async (): Promise<boolean> => {
    const out = lines.join('\n');
    await saveAssetEdit(path, out, { mimeType: 'text/plain' });
    savedTextRef.current = out;
    pushToast(`Saved ${path.split('/').pop()}.`, 'success');
    return true;
  };

  useEditorDirtyGuard(path, !missing && lines.join('\n') !== savedTextRef.current, handleSave);

  if (missing) {
    return <EmptyState title="Text file not loaded" message={`Missing file: ${path}`} />;
  }

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-[var(--bg-app)]">
      <div className="h-9 px-2.5 shrink-0 flex items-center justify-between bg-[var(--bg-panel)] border-b border-[var(--border)]">
        <span className="font-mono-tech text-[11px] text-[var(--text-secondary)]">
          {path} — {lines.length} lines
        </span>
        <div className="flex items-center gap-1.5 shrink-0">
          {isTitleScreenAssetPath(path) && (
            <ToolButton
              size="xs"
              title="Open in Title Screen Studio live preview"
              onClick={() => {
                setPendingTitleScreenTab(getTitleScreenTabForPath(path));
                setActivePath(TITLE_SCREEN_STUDIO_PATH);
              }}
            >
              <PixelIcon name="image" size={16} />
              Open in Title Screen Studio
            </ToolButton>
          )}
          <ToolButton size="xs" variant="ghost" onClick={() => setShowCloneModal(true)}>
            <PixelIcon name="copy" size={16} />
            Clone From...
          </ToolButton>
          <ToolButton size="xs" variant="primary" onClick={() => void handleSave()}>
            <PixelIcon name="save" size={16} />
            Save Text
          </ToolButton>
        </div>
      </div>

      {/* Live tilted yellow splash preview */}
      {isSplashes && (
        <div className="h-28 shrink-0 bg-[#18181b] border-b border-[var(--border)] flex items-center justify-center overflow-hidden">
          <div className="relative px-10 py-4 text-center">
            <span className="font-mc-preview text-2xl tracking-wider text-[#999999] opacity-35">
              MINECRAFT
            </span>
            <span
              className="mc-splash-bob font-mc-preview absolute -right-4 bottom-1 text-sm text-[#ffff00] whitespace-nowrap"
              style={{ textShadow: '2px 2px 0 #3f3f00' }}
            >
              {lines[selectedIdx] || 'Edit a splash line'}
            </span>
          </div>
        </div>
      )}

      {/* Add new line */}
      <div className="p-2 shrink-0 flex gap-2 border-b border-[var(--border)] bg-[var(--bg-panel)]">
        <input
          type="text"
          value={newLine}
          onChange={(e) => setNewLine(e.target.value)}
          placeholder="Add new line..."
          onKeyDown={(e) => {
            if (e.key === 'Enter' && newLine.trim()) {
              setLines((prev) => [newLine, ...prev]);
              setNewLine('');
              setSelectedIdx(0);
            }
          }}
          className="flex-1 h-7 px-2 text-xs bg-[var(--bg-canvas)] border border-[var(--border)] rounded-[2px] outline-none focus:border-[var(--accent)]"
        />
        <ToolButton
          size="sm"
          onClick={() => {
            if (!newLine.trim()) return;
            setLines((prev) => [newLine, ...prev]);
            setNewLine('');
            setSelectedIdx(0);
          }}
        >
          <PixelIcon name="plus" size={16} />
          Add
        </ToolButton>
      </div>

      <div className="flex-1 min-h-0 overflow-auto divide-y divide-[var(--border)] bg-[var(--bg-canvas)]">
        {lines.slice(0, 400).map((line, idx) => (
          <div
            key={idx}
            onClick={() => setSelectedIdx(idx)}
            className={`px-2 py-1 flex items-center gap-2 ${
              selectedIdx === idx ? 'bg-[var(--accent-muted)]' : 'hover:bg-[var(--bg-hover)]'
            }`}
          >
            <span className="font-mono-tech text-[10px] text-[var(--text-muted)] w-8 text-right shrink-0">
              {idx + 1}
            </span>
            <input
              type="text"
              value={line}
              onFocus={() => setSelectedIdx(idx)}
              onChange={(e) =>
                setLines((prev) => prev.map((l, i) => (i === idx ? e.target.value : l)))
              }
              className="flex-1 h-7 px-2 text-xs bg-[var(--bg-elevated)] border border-[var(--border)] rounded-[2px] outline-none focus:border-[var(--accent)]"
            />
            <ToolButton
              size="xs"
              variant="ghost"
              onClick={() => setLines((prev) => prev.filter((_, i) => i !== idx))}
            >
              <PixelIcon name="trash" size={16} />
            </ToolButton>
          </div>
        ))}
      </div>
      {showCloneModal && (
        <CloneAssetModal targetPath={path} onApply={handleCloneApply} onClose={() => setShowCloneModal(false)} />
      )}
    </div>
  );
};
