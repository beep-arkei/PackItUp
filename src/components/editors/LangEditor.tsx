import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useProject } from '../../state/ProjectContext';
import { useEditorDirtyGuard } from '../../core/useEditorDirtyGuard';
import { MC_COLOR_CODES, MC_FORMAT_CODES } from '../../core/minecraftText';
import { MinecraftTextPreview } from '../ui/MinecraftTextPreview';
import { ToolButton } from '../ui/ToolButton';
import { PixelIcon } from '../ui/PixelIcon';
import { EmptyState } from '../ui/EmptyState';
import { CloneAssetModal, type CloneSelectionPayload } from '../modals/CloneAssetModal';

export const LangEditor: React.FC<{ path: string }> = ({ path }) => {
  const { readAssetData, readVanillaAssetData, saveAssetEdit, pushToast } = useProject();
  const [vanillaMap, setVanillaMap] = useState<Record<string, string>>({});
  const [customMap, setCustomMap] = useState<Record<string, string>>({});
  const [search, setSearch] = useState('');
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [onlyEdited, setOnlyEdited] = useState(false);
  const [showCloneModal, setShowCloneModal] = useState(false);
  const [pageSize, setPageSize] = useState(120);
  const [missing, setMissing] = useState(false);
  const savedJsonRef = useRef('');

  useEffect(() => {
    void Promise.all([readVanillaAssetData(path), readAssetData(path)]).then(([vBin, cBin]) => {
      if (!vBin && !cBin) {
        setMissing(true);
        return;
      }
      const decoder = new TextDecoder();
      let vObj: Record<string, string> = {};
      let cObj: Record<string, string> = {};
      if (vBin) {
        try { vObj = JSON.parse(decoder.decode(vBin.data)); } catch { /* ignore */ }
      }
      if (cBin) {
        try { cObj = JSON.parse(decoder.decode(cBin.data)); } catch { /* ignore */ }
      }
      setVanillaMap(vObj);
      setCustomMap(cObj);
      savedJsonRef.current = JSON.stringify(cObj, null, 2);
      const first = Object.keys(cObj)[0] ?? Object.keys(vObj)[0] ?? null;
      setSelectedKey(first);
    });
  }, [path, readAssetData, readVanillaAssetData]);

  const allKeys = useMemo(() => {
    const set = new Set([...Object.keys(vanillaMap), ...Object.keys(customMap)]);
    const q = search.trim().toLowerCase();
    return Array.from(set)
      .filter((k) => {
        if (onlyEdited && customMap[k] === vanillaMap[k]) return false;
        if (!q) return true;
        return (
          k.toLowerCase().includes(q) ||
          (vanillaMap[k] ?? '').toLowerCase().includes(q) ||
          (customMap[k] ?? '').toLowerCase().includes(q)
        );
      })
      .sort();
  }, [vanillaMap, customMap, search, onlyEdited]);

  const handleCloneApply = async (payload: CloneSelectionPayload) => {
    const text = new TextDecoder().decode(payload.data);
    try {
      const parsed = JSON.parse(text) as Record<string, string>;
      setCustomMap(parsed);
      if (payload.action === 'save-now') {
        const out = JSON.stringify(parsed, null, 2);
        await saveAssetEdit(path, out, { markStatus: 'completed', mimeType: 'application/json' });
        savedJsonRef.current = out;
      }
      pushToast(`Cloned ${payload.sourcePath.split('/').pop()}.`, 'success');
    } catch {
      pushToast('Cloned file is not valid language JSON.', 'error');
    }
  };

  const handleSave = async (): Promise<boolean> => {
    const out = JSON.stringify(customMap, null, 2);
    await saveAssetEdit(path, out, { mimeType: 'application/json' });
    savedJsonRef.current = out;
    pushToast(`Saved ${path.split('/').pop()}.`, 'success');
    return true;
  };

  useEditorDirtyGuard(path, !missing && JSON.stringify(customMap, null, 2) !== savedJsonRef.current, handleSave);

  const appendCode = (code: string) => {
    if (!selectedKey) return;
    setCustomMap((prev) => ({
      ...prev,
      [selectedKey]: `${prev[selectedKey] ?? vanillaMap[selectedKey] ?? ''}§${code}`,
    }));
  };

  if (missing) {
    return <EmptyState title="Language file not loaded" message={`Missing file: ${path}`} />;
  }

  const activeText = selectedKey ? (customMap[selectedKey] ?? vanillaMap[selectedKey] ?? '') : '';

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-[var(--bg-app)]">
      {/* Toolbar */}
      <div className="h-9 px-2.5 shrink-0 flex items-center justify-between gap-2 bg-[var(--bg-panel)] border-b border-[var(--border)]">
        <div className="flex items-center gap-2">
          <input
            type="text"
            placeholder="Search key or translation..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-60 h-7 px-2 text-xs bg-[var(--bg-canvas)] border border-[var(--border)] rounded-[2px] outline-none focus:border-[var(--accent)]"
          />
          <ToolButton size="xs" active={onlyEdited} onClick={() => setOnlyEdited((v) => !v)}>
            Edited Only
          </ToolButton>
          <span className="font-mono-tech text-[10px] text-[var(--text-muted)]">
            {allKeys.length} keys
          </span>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <ToolButton size="xs" variant="ghost" onClick={() => setShowCloneModal(true)}>
            <PixelIcon name="copy" size={16} />
            Clone From...
          </ToolButton>
          <ToolButton size="xs" variant="primary" onClick={() => void handleSave()}>
            <PixelIcon name="save" size={16} />
            Save Language
          </ToolButton>
        </div>
      </div>

      {/* § Formatting Toolbar + Live Dark-Purple Tooltip Preview */}
      <div className="p-2.5 shrink-0 bg-[var(--bg-panel)] border-b border-[var(--border)] flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1">
          {MC_COLOR_CODES.map((c) => (
            <button
              key={c.code}
              type="button"
              title={`§${c.code} ${c.name}`}
              onClick={() => appendCode(c.code)}
              className="w-4 h-4 border border-black/60 cursor-pointer"
              style={{ backgroundColor: c.hex }}
            />
          ))}
          <span className="w-px h-4 bg-[var(--border)] mx-1" />
          {MC_FORMAT_CODES.map((f) => (
            <button
              key={f.code}
              type="button"
              title={`§${f.code} ${f.name}`}
              onClick={() => appendCode(f.code)}
              className="px-1.5 h-4 text-[10px] font-mono-tech bg-[var(--bg-elevated)] border border-[var(--border)] hover:border-[var(--accent)] cursor-pointer"
            >
              {f.label}
            </button>
          ))}
        </div>

        {/* Authentic dark-purple Minecraft tooltip preview */}
        <div
          className="px-2.5 py-1.5 min-w-[200px] border-2"
          style={{
            backgroundColor: 'rgba(16, 0, 16, 0.94)',
            borderColor: '#5000ff',
            boxShadow: 'inset 0 0 0 1px #28007f',
          }}
        >
          <MinecraftTextPreview text={activeText || 'Select a row'} defaultColor="#ffffff" className="text-xs" />
        </div>
      </div>

      {/* Side-by-side Table */}
      <div className="flex-1 min-h-0 overflow-auto bg-[var(--bg-canvas)]">
        <table className="w-full border-collapse text-[11px]">
          <thead className="sticky top-0 bg-[var(--bg-panel)] border-b border-[var(--border)] text-left text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
            <tr>
              <th className="p-2 w-[30%]">Key</th>
              <th className="p-2 w-[33%]">Vanilla</th>
              <th className="p-2 w-[37%]">Custom</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border)]">
            {allKeys.slice(0, pageSize).map((key) => {
              const vVal = vanillaMap[key] ?? '';
              const cVal = customMap[key] ?? vVal;
              const modified = customMap[key] !== undefined && customMap[key] !== vVal;
              return (
                <tr
                  key={key}
                  onClick={() => setSelectedKey(key)}
                  className={selectedKey === key ? 'bg-[var(--accent-muted)]' : 'hover:bg-[var(--bg-hover)]'}
                >
                  <td className="p-1.5 font-mono-tech text-[10px] text-[var(--text-muted)] truncate max-w-[240px]" title={key}>
                    {key}
                  </td>
                  <td className="p-1.5 text-[var(--text-secondary)]">{vVal}</td>
                  <td className="p-1">
                    <input
                      type="text"
                      value={cVal}
                      onFocus={() => setSelectedKey(key)}
                      onChange={(e) => setCustomMap((prev) => ({ ...prev, [key]: e.target.value }))}
                      className={`w-full h-7 px-2 text-xs font-mono-tech bg-[var(--bg-elevated)] border rounded-[2px] outline-none focus:border-[var(--accent)] ${
                        modified ? 'border-[var(--status-completed)]' : 'border-[var(--border)]'
                      }`}
                    />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {allKeys.length > pageSize && (
          <button
            type="button"
            onClick={() => setPageSize((n) => n + 200)}
            className="w-full h-8 text-xs text-[var(--accent)] hover:bg-[var(--bg-hover)] cursor-pointer"
          >
            Load more ({allKeys.length - pageSize} remaining)
          </button>
        )}
      </div>
      {showCloneModal && (
        <CloneAssetModal targetPath={path} onApply={handleCloneApply} onClose={() => setShowCloneModal(false)} />
      )}
    </div>
  );
};
