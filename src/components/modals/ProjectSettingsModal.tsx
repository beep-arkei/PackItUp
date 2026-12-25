import React, { useRef, useState } from 'react';
import { useProject } from '../../state/ProjectContext';
import { ALL_CATEGORIES, RESOLUTION_OPTIONS, type AssetCategory } from '../../core/types';
import { ToolButton } from '../ui/ToolButton';
import { PixelIcon } from '../ui/PixelIcon';

export const ProjectSettingsModal: React.FC = () => {
  const {
    activeProject,
    updateActiveProject,
    jars,
    setActiveModal,
    pushToast,
    soundIndexSummary,
    loadVanillaSoundsFromFolder,
    selectVanillaSoundIndex,
  } = useProject();
  const [name, setName] = useState(activeProject?.name ?? '');
  const [targetResolution, setTargetResolution] = useState(activeProject?.targetResolution ?? 16);
  const [enabledCategories, setEnabledCategories] = useState<AssetCategory[]>(
    activeProject?.enabledCategories ?? ALL_CATEGORIES.map((c) => c.id)
  );
  const [jarId, setJarId] = useState<string | null>(activeProject?.jarId ?? null);
  const [packIconBase64, setPackIconBase64] = useState<string | null>(
    activeProject?.packIconBase64 ?? null
  );
  const iconRef = useRef<HTMLInputElement>(null);
  const assetsRef = useRef<HTMLInputElement>(null);

  if (!activeProject) return null;

  const toggleCat = (id: AssetCategory) => {
    setEnabledCategories((prev) =>
      prev.includes(id) ? prev.filter((c) => c !== id) : [...prev, id]
    );
  };

  const handleSave = async () => {
    const jar = jars.find((j) => j.id === jarId);
    await updateActiveProject({
      name: name.trim() || activeProject.name,
      targetResolution,
      enabledCategories: enabledCategories.length > 0 ? enabledCategories : ['blocks'],
      jarId,
      versionName: jar?.versionName ?? activeProject.versionName,
      packFormat: jar?.packFormat ?? activeProject.packFormat,
      packIconBase64,
    });
    pushToast('Updated project settings.', 'success');
    setActiveModal(null);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70">
      <div className="w-[580px] max-w-[95vw] max-h-[88vh] flex flex-col bg-[var(--bg-panel)] border border-[var(--border-strong)] rounded-[2px]">
        <div className="h-10 px-4 flex items-center justify-between bg-[var(--bg-app)] border-b border-[var(--border)]">
          <h2 className="text-xs font-semibold text-[var(--text-primary)]">Project Settings</h2>
          <ToolButton variant="ghost" size="xs" onClick={() => setActiveModal(null)}>
            <PixelIcon name="close" size={16} />
          </ToolButton>
        </div>

        <div className="flex-1 overflow-auto p-5 flex flex-col gap-4">
          <div className="grid grid-cols-[1fr_auto] gap-4">
            <div className="flex flex-col gap-3">
              <label className="flex flex-col gap-1">
                <span className="inspector-heading">Pack Name</span>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="h-8 px-2 text-xs bg-[var(--bg-elevated)] border border-[var(--border)] rounded-[2px]"
                />
              </label>

              <label className="flex flex-col gap-1">
                <span className="inspector-heading">Base Vanilla JAR</span>
                <select
                  value={jarId ?? ''}
                  onChange={(e) => setJarId(e.target.value || null)}
                  className="h-8 px-2 font-mono-tech text-xs bg-[var(--bg-elevated)] border border-[var(--border)] rounded-[2px]"
                >
                  <option value="">None (blank)</option>
                  {jars.map((j) => (
                    <option key={j.id} value={j.id}>
                      {j.versionName} (fmt {j.packFormat})
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="flex flex-col gap-1 items-center">
              <span className="inspector-heading">pack.png</span>
              <button
                type="button"
                onClick={() => iconRef.current?.click()}
                className="w-16 h-16 checkerboard border border-[var(--border-strong)] flex items-center justify-center overflow-hidden cursor-pointer"
              >
                {packIconBase64 ? (
                  <img src={packIconBase64} alt="" className="w-full h-full object-contain pixelated" />
                ) : (
                  <span className="text-[10px] text-[var(--text-muted)]">Upload</span>
                )}
              </button>
              <input
                ref={iconRef}
                type="file"
                accept="image/png"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = '';
                  if (!f) return;
                  const reader = new FileReader();
                  reader.onload = () => {
                    if (typeof reader.result === 'string') setPackIconBase64(reader.result);
                  };
                  reader.readAsDataURL(f);
                }}
              />
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <span className="inspector-heading">Vanilla Sounds Index (.minecraft/assets/)</span>
            <div className="p-2.5 bg-[var(--bg-elevated)] border border-[var(--border)] flex flex-wrap items-center justify-between gap-2">
              <div className="font-mono-tech text-[11px] text-[var(--text-secondary)]">
                {soundIndexSummary
                  ? `${soundIndexSummary.entries.length} sounds via ${soundIndexSummary.sourceLabel}`
                  : 'No vanilla sound index loaded yet'}
              </div>
              <div className="flex items-center gap-1.5">
                {soundIndexSummary && soundIndexSummary.availableIndexes.length > 1 && (
                  <select
                    value={soundIndexSummary.indexId}
                    onChange={(e) => void selectVanillaSoundIndex(e.target.value)}
                    className="h-7 px-1.5 font-mono-tech text-[11px] bg-[var(--bg-canvas)] border border-[var(--border)] rounded-[2px]"
                  >
                    {soundIndexSummary.availableIndexes.map((id) => (
                      <option key={id} value={id}>
                        {id}.json
                      </option>
                    ))}
                  </select>
                )}
                <ToolButton size="xs" onClick={() => assetsRef.current?.click()}>
                  <PixelIcon name="volume" size={16} />
                  Load assets/
                </ToolButton>
                <input
                  ref={assetsRef}
                  type="file"
                  webkitdirectory=""
                  multiple
                  className="hidden"
                  onChange={async (e) => {
                    const files = e.target.files;
                    if (files && files.length > 0) await loadVanillaSoundsFromFolder(files);
                    e.target.value = '';
                  }}
                />
              </div>
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <span className="inspector-heading">Target Texture Resolution</span>
            <div className="flex gap-1.5 flex-wrap">
              {RESOLUTION_OPTIONS.map((r) => (
                <ToolButton
                  key={r}
                  size="xs"
                  active={targetResolution === r}
                  onClick={() => setTargetResolution(r)}
                >
                  <span className="font-mono-tech">{r}x{r}</span>
                </ToolButton>
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <span className="inspector-heading">Enabled Categories</span>
            <div className="grid grid-cols-2 gap-1.5">
              {ALL_CATEGORIES.map((c) => {
                const active = enabledCategories.includes(c.id);
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => toggleCat(c.id)}
                    className={`h-8 px-2.5 flex items-center justify-between text-xs border rounded-[2px] cursor-pointer ${
                      active
                        ? 'bg-[var(--accent-muted)] border-[var(--accent)] text-[var(--text-primary)]'
                        : 'bg-[var(--bg-elevated)] border-[var(--border)] text-[var(--text-secondary)]'
                    }`}
                  >
                    <span>{c.label}</span>
                    {active && <PixelIcon name="check" size={16} />}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div className="h-12 px-4 flex items-center justify-end gap-2 bg-[var(--bg-app)] border-t border-[var(--border)]">
          <ToolButton size="md" variant="ghost" onClick={() => setActiveModal(null)}>
            Cancel
          </ToolButton>
          <ToolButton size="md" variant="primary" onClick={() => void handleSave()}>
            Save Settings
          </ToolButton>
        </div>
      </div>
    </div>
  );
};
