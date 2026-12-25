import React, { useRef, useState } from 'react';
import { useProject } from '../../state/ProjectContext';
import {
  ALL_CATEGORIES,
  RESOLUTION_OPTIONS,
  type AssetCategory,
  type BaseMode,
  type ProjectConfig,
} from '../../core/types';
import { MC_COLOR_CODES, MC_FORMAT_CODES } from '../../core/minecraftText';
import { KNOWN_PACK_FORMATS, parsePackMcmeta } from '../../core/minecraftVersions';
import { loadResourcePackZip, type LoadedPackData } from '../../core/jarLoader';
import { ToolButton } from '../ui/ToolButton';
import { PixelIcon } from '../ui/PixelIcon';
import { MinecraftTextPreview } from '../ui/MinecraftTextPreview';

type WizardStep = 1 | 2 | 3;

export const NewProjectWizard: React.FC = () => {
  const { jars, importJar, createProject, setActiveModal, pushToast, soundIndexSummary, loadVanillaSoundsFromFolder, isDesktop } = useProject();

  const [step, setStep] = useState<WizardStep>(1);
  const [selectedJarId, setSelectedJarId] = useState<string | null>(jars[0]?.id ?? null);
  const [manualFormat, setManualFormat] = useState(46);
  const [manualVersion, setManualVersion] = useState('1.21.4');
  const [baseMode, setBaseMode] = useState<BaseMode>(jars.length > 0 ? 'vanilla' : 'blank');
  const [existingPack, setExistingPack] = useState<LoadedPackData | null>(null);
  const [existingMode, setExistingMode] = useState<'existing-overwrite' | 'existing-copy'>('existing-copy');

  const [enabledCategories, setEnabledCategories] = useState<AssetCategory[]>(
    ALL_CATEGORIES.map((c) => c.id)
  );

  const [packName, setPackName] = useState('My Resource Pack');
  const [description, setDescription] = useState('§6Custom Pack\n§7Made with PackItUp');
  const [targetResolution, setTargetResolution] = useState(16);
  const [packIconBase64, setPackIconBase64] = useState<string | null>(null);

  const jarInputRef = useRef<HTMLInputElement>(null);
  const assetsInputRef = useRef<HTMLInputElement>(null);
  const packInputRef = useRef<HTMLInputElement>(null);
  const iconInputRef = useRef<HTMLInputElement>(null);
  const descRef = useRef<HTMLTextAreaElement>(null);

  const selectedJar = jars.find((j) => j.id === selectedJarId) ?? null;

  const toggleCategory = (cat: AssetCategory) => {
    setEnabledCategories((prev) =>
      prev.includes(cat) ? prev.filter((c) => c !== cat) : [...prev, cat]
    );
  };

  const insertFormatCode = (code: string) => {
    const el = descRef.current;
    const token = `§${code}`;
    if (!el) {
      setDescription((prev) => prev + token);
      return;
    }
    const start = el.selectionStart;
    const end = el.selectionEnd;
    const next = description.slice(0, start) + token + description.slice(end);
    setDescription(next);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + 2, start + 2);
    });
  };

  const handleLoadJar = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const rec = await importJar(file);
    if (rec) {
      setSelectedJarId(rec.id);
      setManualVersion(rec.versionName);
      setManualFormat(rec.packFormat);
      setBaseMode('vanilla');
    }
  };

  const handleLoadExistingPack = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const loaded = await loadResourcePackZip(file);
      setExistingPack(loaded);
      setPackName(existingMode === 'existing-copy' ? `${loaded.name} (Copy)` : loaded.name);
      if (loaded.packIconBase64) setPackIconBase64(loaded.packIconBase64);
      if (loaded.mcmetaRaw) {
        const parsed = parsePackMcmeta(loaded.mcmetaRaw);
        if (parsed) {
          setDescription(parsed.description);
          setManualFormat(parsed.packFormat);
        }
      }
      pushToast(`Loaded ${loaded.files.length} files from ${loaded.name}.`, 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to load resource pack .zip', 'error');
    }
  };

  const handleIconUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') setPackIconBase64(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const handleFinish = async () => {
    if (!packName.trim()) {
      pushToast('Enter a pack name.', 'warning');
      return;
    }
    const id = `proj_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const config: ProjectConfig = {
      id,
      name: packName.trim(),
      description,
      versionName: selectedJar?.versionName ?? manualVersion,
      packFormat: selectedJar?.packFormat ?? manualFormat,
      minFormat: selectedJar?.minFormat,
      maxFormat: selectedJar?.maxFormat,
      targetResolution,
      enabledCategories: enabledCategories.length > 0 ? enabledCategories : ['blocks'],
      baseMode:
        baseMode === 'existing-copy' || baseMode === 'existing-overwrite'
          ? existingMode
          : baseMode,
      jarId: baseMode === 'blank' ? null : selectedJarId,
      packIconBase64,
      statuses: {},
      customPaths: [],
      createdAt: Date.now(),
      updatedAt: Date.now(),
      sourcePackName: existingPack?.name,
    };
    await createProject(
      config,
      baseMode === 'existing-copy' || baseMode === 'existing-overwrite' ? existingPack : null
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70">
      <div className="w-[680px] max-w-[95vw] max-h-[90vh] flex flex-col bg-[var(--bg-panel)] border border-[var(--border-strong)] rounded-[2px]">
        {/* Header */}
        <div className="h-10 px-4 shrink-0 flex items-center justify-between border-b border-[var(--border)] bg-[var(--bg-app)]">
          <h2 className="text-xs font-semibold text-[var(--text-primary)]">
            New Resource Pack
          </h2>
          <ToolButton variant="ghost" size="xs" onClick={() => setActiveModal(null)}>
            <PixelIcon name="close" size={16} />
          </ToolButton>
        </div>

        {/* Flush bottom-bordered tab strip */}
        <div className="flex border-b border-[var(--border)] bg-[var(--bg-app)]">
          {(
            [
              { n: 1 as WizardStep, label: '01. Base & Version' },
              { n: 2 as WizardStep, label: '02. Categories' },
              { n: 3 as WizardStep, label: '03. Metadata' },
            ]
          ).map((t) => (
            <button
              key={t.n}
              type="button"
              onClick={() => setStep(t.n)}
              className={`relative flex-1 h-9 text-xs font-medium cursor-pointer transition-colors duration-100 ${
                step === t.n
                  ? 'text-[var(--text-primary)] bg-[var(--bg-panel)]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-secondary)]'
              }`}
            >
              <span className="font-mono-tech">{t.label}</span>
              {step === t.n && (
                <span className="absolute bottom-0 left-0 right-0 h-[2px] bg-[var(--accent)]" />
              )}
            </button>
          ))}
        </div>

        {/* Step Body */}
        <div className="flex-1 min-h-0 overflow-auto p-5">
          {step === 1 && (
            <div className="flex flex-col gap-5">
              <div>
                <div className="inspector-heading mb-2">Minecraft Version</div>
                <div className="flex gap-2">
                  <select
                    value={selectedJarId ?? ''}
                    onChange={(e) => {
                      const id = e.target.value || null;
                      setSelectedJarId(id);
                      const j = jars.find((x) => x.id === id);
                      if (j) {
                        setManualVersion(j.versionName);
                        setManualFormat(j.packFormat);
                      }
                    }}
                    className="flex-1 h-8 px-2 text-xs font-mono-tech bg-[var(--bg-elevated)] border border-[var(--border)] rounded-[2px]"
                  >
                    {jars.length === 0 ? (
                      <option value="">No cached JARs</option>
                    ) : (
                      jars.map((j) => (
                        <option key={j.id} value={j.id}>
                          {j.versionName} (pack_format {j.packFormat} — {j.assetCount} assets)
                        </option>
                      ))
                    )}
                  </select>
                  <ToolButton size="md" onClick={() => jarInputRef.current?.click()}>
                    <PixelIcon name="cube" size={16} />
                    Load .jar
                  </ToolButton>
                  <input ref={jarInputRef} type="file" accept=".jar" onChange={handleLoadJar} className="hidden" />
                </div>

                {/* Vanilla Sounds Index Loader (.minecraft/assets/) */}
                <div className="mt-2.5 p-2.5 bg-[var(--bg-elevated)] border border-[var(--border)] flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[11px] font-medium text-[var(--text-primary)]">
                      Vanilla Sounds &amp; Music
                    </div>
                    <div className="font-mono-tech text-[10px] text-[var(--text-muted)] truncate">
                      {soundIndexSummary
                        ? `${soundIndexSummary.entries.length} sounds indexed (${soundIndexSummary.sourceLabel})`
                        : isDesktop
                          ? 'Auto-detected from .minecraft/assets/ on project open'
                          : 'Stored outside .jar inside .minecraft/assets/'}
                    </div>
                  </div>
                  <ToolButton size="xs" onClick={() => assetsInputRef.current?.click()}>
                    <PixelIcon name="volume" size={16} />
                    Load assets/
                  </ToolButton>
                  <input
                    ref={assetsInputRef}
                    type="file"
                    webkitdirectory=""
                    multiple
                    className="hidden"
                    onChange={async (e) => {
                      const files = e.target.files;
                      if (files && files.length > 0) {
                        await loadVanillaSoundsFromFolder(files);
                      }
                      e.target.value = '';
                    }}
                  />
                </div>

                {!selectedJar && (
                  <div className="mt-2 flex gap-2 items-center">
                    <span className="text-[11px] text-[var(--text-muted)]">Target Format:</span>
                    <select
                      value={manualFormat}
                      onChange={(e) => {
                        const fmt = Number(e.target.value);
                        setManualFormat(fmt);
                        const match = KNOWN_PACK_FORMATS.find((k) => k.packFormat === fmt);
                        if (match) setManualVersion(match.label);
                      }}
                      className="h-7 px-2 text-xs font-mono-tech bg-[var(--bg-elevated)] border border-[var(--border)] rounded-[2px]"
                    >
                      {KNOWN_PACK_FORMATS.map((k) => (
                        <option key={k.packFormat} value={k.packFormat}>
                          {k.label} (fmt {k.packFormat})
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              <div>
                <div className="inspector-heading mb-2">Starting Base</div>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'vanilla' as BaseMode, label: 'Vanilla Default', note: 'Reference loaded JAR' },
                      { id: 'existing-copy' as BaseMode, label: 'Existing Pack', note: 'Import .zip pack' },
                      { id: 'blank' as BaseMode, label: 'Completely Blank', note: 'Empty workspace' },
                    ]
                  ).map((opt) => {
                    const active =
                      baseMode === opt.id ||
                      (opt.id === 'existing-copy' && baseMode === 'existing-overwrite');
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setBaseMode(opt.id)}
                        className={`p-3 text-left border rounded-[2px] cursor-pointer btn-press ${
                          active
                            ? 'bg-[var(--accent-muted)] border-[var(--accent)] text-[var(--text-primary)]'
                            : 'bg-[var(--bg-elevated)] border-[var(--border)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
                        }`}
                      >
                        <div className="text-xs font-medium">{opt.label}</div>
                        <div className="text-[10px] text-[var(--text-muted)] mt-0.5">{opt.note}</div>
                      </button>
                    );
                  })}
                </div>

                {(baseMode === 'existing-copy' || baseMode === 'existing-overwrite') && (
                  <div className="mt-3 p-3 bg-[var(--bg-elevated)] border border-[var(--border)] flex flex-col gap-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs text-[var(--text-secondary)]">
                        {existingPack ? `${existingPack.name} (${existingPack.files.length} files)` : 'No pack .zip selected'}
                      </span>
                      <ToolButton size="sm" onClick={() => packInputRef.current?.click()}>
                        <PixelIcon name="upload" size={16} />
                        Choose .zip
                      </ToolButton>
                      <input ref={packInputRef} type="file" accept=".zip" onChange={handleLoadExistingPack} className="hidden" />
                    </div>
                    <div className="flex gap-2">
                      <ToolButton
                        size="xs"
                        active={existingMode === 'existing-copy'}
                        onClick={() => setExistingMode('existing-copy')}
                      >
                        Make a Copy
                      </ToolButton>
                      <ToolButton
                        size="xs"
                        active={existingMode === 'existing-overwrite'}
                        onClick={() => setExistingMode('existing-overwrite')}
                      >
                        Edit & Overwrite
                      </ToolButton>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <span className="inspector-heading">Enabled Categories</span>
                <div className="flex gap-1.5">
                  <ToolButton size="xs" onClick={() => setEnabledCategories(ALL_CATEGORIES.map((c) => c.id))}>
                    All
                  </ToolButton>
                  <ToolButton size="xs" onClick={() => setEnabledCategories([])}>
                    None
                  </ToolButton>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {ALL_CATEGORIES.map((cat) => {
                  const checked = enabledCategories.includes(cat.id);
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => toggleCategory(cat.id)}
                      className={`p-2.5 flex items-center justify-between text-left border rounded-[2px] cursor-pointer btn-press ${
                        checked
                          ? 'bg-[var(--accent-muted)] border-[var(--accent)] text-[var(--text-primary)]'
                          : 'bg-[var(--bg-elevated)] border-[var(--border)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-medium truncate">{cat.label}</div>
                        <div className="font-mono-tech text-[10px] text-[var(--text-muted)] truncate">
                          {cat.pathHint}
                        </div>
                      </div>
                      <span
                        className="w-4 h-4 shrink-0 border flex items-center justify-center"
                        style={{
                          borderColor: checked ? 'var(--accent)' : 'var(--border-strong)',
                          backgroundColor: checked ? 'var(--accent)' : 'var(--bg-canvas)',
                          color: 'var(--accent-text)',
                        }}
                      >
                        {checked && <PixelIcon name="check" size={16} />}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="flex flex-col gap-4">
              <div className="grid grid-cols-[1fr_auto] gap-4 items-start">
                <div className="flex flex-col gap-3">
                  <label className="flex flex-col gap-1">
                    <span className="inspector-heading">Pack Name</span>
                    <input
                      type="text"
                      value={packName}
                      onChange={(e) => setPackName(e.target.value)}
                      className="h-8 px-2.5 text-xs bg-[var(--bg-elevated)] border border-[var(--border)] rounded-[2px] focus:border-[var(--accent)] outline-none"
                    />
                  </label>

                  <label className="flex flex-col gap-1">
                    <span className="inspector-heading">Target Resolution</span>
                    <div className="flex gap-1.5 flex-wrap">
                      {RESOLUTION_OPTIONS.map((res) => (
                        <ToolButton
                          key={res}
                          size="xs"
                          active={targetResolution === res}
                          onClick={() => setTargetResolution(res)}
                        >
                          <span className="font-mono-tech">{res}x{res}</span>
                        </ToolButton>
                      ))}
                    </div>
                  </label>
                </div>

                {/* pack.png icon upload */}
                <div className="flex flex-col gap-1 items-center">
                  <span className="inspector-heading">pack.png</span>
                  <button
                    type="button"
                    onClick={() => iconInputRef.current?.click()}
                    className="w-20 h-20 checkerboard border border-[var(--border-strong)] flex items-center justify-center overflow-hidden cursor-pointer hover:border-[var(--accent)]"
                  >
                    {packIconBase64 ? (
                      <img src={packIconBase64} alt="pack icon" className="w-full h-full object-contain pixelated" />
                    ) : (
                      <span className="text-[10px] text-[var(--text-muted)]">Upload</span>
                    )}
                  </button>
                  <input ref={iconInputRef} type="file" accept="image/png" onChange={handleIconUpload} className="hidden" />
                </div>
              </div>

              {/* 2-line MOTD */}
              <div className="flex flex-col gap-1.5">
                <span className="inspector-heading">Description (2-line MOTD)</span>
                <div className="flex flex-wrap gap-1 p-1.5 bg-[var(--bg-app)] border border-[var(--border)]">
                  {MC_COLOR_CODES.map((c) => (
                    <button
                      key={c.code}
                      type="button"
                      title={`§${c.code} ${c.name}`}
                      onClick={() => insertFormatCode(c.code)}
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
                      onClick={() => insertFormatCode(f.code)}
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
                  className="p-2 text-xs font-mono-tech bg-[var(--bg-elevated)] border border-[var(--border)] rounded-[2px] resize-none outline-none focus:border-[var(--accent)]"
                />
              </div>

              {/* Live Minecraft Resource Pack Row Preview */}
              <div>
                <div className="inspector-heading mb-1.5">In-Game Row Preview</div>
                <div className="p-2 flex items-center gap-3 bg-[#1e1e1e] border border-[#555555]">
                  <div className="w-12 h-12 shrink-0 bg-[#111] border border-[#333] flex items-center justify-center overflow-hidden">
                    {packIconBase64 ? (
                      <img src={packIconBase64} alt="" className="w-full h-full object-contain pixelated" />
                    ) : (
                      <span className="font-mc-preview text-[8px] text-[#777]">NONE</span>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="font-mc-preview text-sm text-white truncate">{packName || 'Untitled'}</div>
                    <MinecraftTextPreview text={description} defaultColor="#808080" className="text-[11px]" />
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="h-12 px-4 shrink-0 flex items-center justify-between border-t border-[var(--border)] bg-[var(--bg-app)]">
          <ToolButton variant="ghost" size="md" onClick={() => setActiveModal(null)}>
            Cancel
          </ToolButton>
          <div className="flex gap-2">
            {step > 1 && (
              <ToolButton size="md" onClick={() => setStep((step - 1) as WizardStep)}>
                Back
              </ToolButton>
            )}
            {step < 3 ? (
              <ToolButton variant="primary" size="md" onClick={() => setStep((step + 1) as WizardStep)}>
                Next
              </ToolButton>
            ) : (
              <ToolButton variant="primary" size="md" onClick={() => void handleFinish()}>
                <PixelIcon name="check" size={16} />
                Create Project
              </ToolButton>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
