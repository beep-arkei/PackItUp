import React, { useRef, useState } from 'react';
import { useProject } from '../../state/ProjectContext';
import { useEditorDirtyGuard } from '../../core/useEditorDirtyGuard';
import { KNOWN_PACK_FORMATS, buildPackMcmeta } from '../../core/minecraftVersions';
import { MC_COLOR_CODES, MC_FORMAT_CODES } from '../../core/minecraftText';
import { MinecraftTextPreview } from '../ui/MinecraftTextPreview';
import { ToolButton } from '../ui/ToolButton';
import { PixelIcon } from '../ui/PixelIcon';

export const PackMcmetaEditor: React.FC = () => {
  const { activeProject, updateActiveProject, saveAssetEdit, pushToast } = useProject();
  const descRef = useRef<HTMLTextAreaElement>(null);
  const [packFormat, setPackFormat] = useState(activeProject?.packFormat ?? 46);
  const [description, setDescription] = useState(activeProject?.description ?? '');

  if (!activeProject) return null;

  const insertCode = (code: string) => {
    const el = descRef.current;
    const token = `§${code}`;
    if (!el) {
      setDescription((prev) => prev + token);
      return;
    }
    const s = el.selectionStart;
    const e = el.selectionEnd;
    setDescription(description.slice(0, s) + token + description.slice(e));
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(s + 2, s + 2);
    });
  };

  const jsonPreview = buildPackMcmeta({
    description,
    packFormat,
    minFormat: packFormat >= 65 ? [packFormat, 0] : undefined,
    maxFormat: packFormat >= 65 ? [packFormat, 0] : undefined,
  });

  const handleSave = async (): Promise<boolean> => {
    await updateActiveProject({
      description,
      packFormat,
      minFormat: packFormat >= 65 ? [packFormat, 0] : undefined,
      maxFormat: packFormat >= 65 ? [packFormat, 0] : undefined,
    });
    await saveAssetEdit('pack.mcmeta', jsonPreview, { markStatus: 'completed', mimeType: 'application/json' });
    pushToast('Saved pack.mcmeta.', 'success');
    return true;
  };

  const isDirty = Boolean(
    activeProject && (description !== activeProject.description || packFormat !== activeProject.packFormat)
  );
  useEditorDirtyGuard('pack.mcmeta', isDirty, handleSave);

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-[var(--bg-app)]">
      <div className="h-9 px-2.5 shrink-0 flex items-center justify-between bg-[var(--bg-panel)] border-b border-[var(--border)]">
        <span className="font-mono-tech text-[11px] text-[var(--text-secondary)]">pack.mcmeta</span>
        <ToolButton size="xs" variant="primary" onClick={() => void handleSave()}>
          <PixelIcon name="save" size={16} />
          Save pack.mcmeta
        </ToolButton>
      </div>

      <div className="flex-1 overflow-auto p-6 bg-[var(--bg-canvas)]">
        <div className="max-w-2xl mx-auto flex flex-col gap-5">
          <div className="flex flex-col gap-1.5">
            <span className="inspector-heading">Minecraft Version / pack_format</span>
            <div className="flex gap-2">
              <select
                value={packFormat}
                onChange={(e) => setPackFormat(Number(e.target.value))}
                className="flex-1 h-8 px-2 font-mono-tech text-xs bg-[var(--bg-elevated)] border border-[var(--border)] rounded-[2px]"
              >
                {KNOWN_PACK_FORMATS.map((k) => (
                  <option key={k.packFormat} value={k.packFormat}>
                    {k.label} — pack_format {k.packFormat}
                    {k.isRangeFormat ? ' (min_format/max_format)' : ''}
                  </option>
                ))}
              </select>
              <input
                type="number"
                value={packFormat}
                onChange={(e) => setPackFormat(Math.max(1, Number(e.target.value) || 1))}
                className="w-20 h-8 px-2 font-mono-tech text-xs bg-[var(--bg-elevated)] border border-[var(--border)] rounded-[2px]"
              />
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <span className="inspector-heading">2-Line MOTD Description</span>
            <div className="flex flex-wrap gap-1 p-1.5 bg-[var(--bg-panel)] border border-[var(--border)]">
              {MC_COLOR_CODES.map((c) => (
                <button
                  key={c.code}
                  type="button"
                  title={`§${c.code} ${c.name}`}
                  onClick={() => insertCode(c.code)}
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
                  onClick={() => insertCode(f.code)}
                  className="px-1.5 h-4 text-[10px] font-mono-tech bg-[var(--bg-elevated)] border border-[var(--border)] hover:border-[var(--accent)] cursor-pointer"
                >
                  {f.label}
                </button>
              ))}
            </div>
            <textarea
              ref={descRef}
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="p-2 font-mono-tech text-xs bg-[var(--bg-elevated)] border border-[var(--border)] rounded-[2px] resize-none outline-none focus:border-[var(--accent)]"
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <span className="inspector-heading">Resource Pack Menu Row Preview</span>
            <div className="p-2.5 flex items-center gap-3 bg-[#1e1e1e] border border-[#555]">
              <div className="w-14 h-14 shrink-0 bg-[#111] border border-[#333] flex items-center justify-center overflow-hidden">
                {activeProject.packIconBase64 ? (
                  <img src={activeProject.packIconBase64} alt="" className="w-full h-full object-contain pixelated" />
                ) : (
                  <span className="font-mc-preview text-[8px] text-[#777]">NONE</span>
                )}
              </div>
              <div className="min-w-0 flex-1">
                <div className="font-mc-preview text-sm text-white truncate">{activeProject.name}</div>
                <MinecraftTextPreview text={description} defaultColor="#808080" className="text-xs" />
              </div>
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <span className="inspector-heading">Generated JSON</span>
            <pre className="p-3 font-mono-tech text-[11px] bg-[var(--bg-panel)] border border-[var(--border)] overflow-x-auto text-[var(--text-secondary)]">
              {jsonPreview}
            </pre>
          </div>
        </div>
      </div>
    </div>
  );
};
