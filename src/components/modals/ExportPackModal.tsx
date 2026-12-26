import React, { useMemo, useRef, useState } from 'react';
import {
  computeChangelogDiff,
  formatChangelog,
  readSnapshotFromArchive,
  type ChangelogFormat,
} from '../../core/changelogGenerator';
import { downloadBlob } from '../../core/fileAdapter';
import {
  formatBytes,
  type PngOptimizationSummary,
  type PngOptimizeProgress,
} from '../../core/pngOptimizer';
import { useProject } from '../../state/ProjectContext';
import { PixelIcon } from '../ui/PixelIcon';
import { ToggleSwitch } from '../ui/ToggleSwitch';
import { ToolButton } from '../ui/ToolButton';

interface ExportPackModalProps {
  initialTab?: 'export' | 'changelog';
}

export const ExportPackModal: React.FC<ExportPackModalProps> = ({ initialTab = 'export' }) => {
  const {
    activeProject,
    assets,
    editsMap,
    storageMode,
    minecraftDirHandle,
    nativeMinecraftPath,
    exportResourcePackWithOptions,
    setActiveModal,
    pushToast,
  } = useProject();

  const [tab, setTab] = useState<'export' | 'changelog'>(initialTab);

  // Export & Optimize state
  const [optimizePngs, setOptimizePngs] = useState(true);
  const [skipPbrPalette, setSkipPbrPalette] = useState(true);
  const canDirectSync =
    (storageMode === 'native-windows' && Boolean(nativeMinecraftPath)) ||
    (storageMode === 'chromium-fsa' && Boolean(minecraftDirHandle));
  const [outputTarget, setOutputTarget] = useState<'zip' | 'direct'>(canDirectSync ? 'direct' : 'zip');
  const [exporting, setExporting] = useState(false);
  const [optProgress, setOptProgress] = useState<PngOptimizeProgress | null>(null);
  const [optSummary, setOptSummary] = useState<PngOptimizationSummary | null>(null);
  const [lastExportMsg, setLastExportMsg] = useState<string | null>(null);

  // Changelog Generator state
  const [prevSnapshot, setPrevSnapshot] = useState<Map<string, string> | null>(null);
  const [prevSnapshotName, setPrevSnapshotName] = useState<string | null>(null);
  const [clFormat, setClFormat] = useState<ChangelogFormat>('modrinth');
  const [versionLabel, setVersionLabel] = useState('1.0.0');
  const [includeFilePaths, setIncludeFilePaths] = useState(false);
  const [groupPbrUnderParent, setGroupPbrUnderParent] = useState(true);
  const [includeMetadataHeader, setIncludeMetadataHeader] = useState(true);
  const [copiedCl, setCopiedCl] = useState(false);
  const snapshotInputRef = useRef<HTMLInputElement>(null);

  const vanillaPathSet = useMemo(() => {
    const s = new Set<string>();
    for (const a of assets) {
      if (a.source === 'vanilla') s.add(a.path);
    }
    return s;
  }, [assets]);

  const pngEditCount = useMemo(() => {
    let n = 0;
    for (const p of editsMap.keys()) {
      if (p.toLowerCase().endsWith('.png')) n++;
    }
    if (activeProject?.packIconBase64) n++;
    return n;
  }, [editsMap, activeProject?.packIconBase64]);

  const changelogDiff = useMemo(
    () => computeChangelogDiff(editsMap, vanillaPathSet, prevSnapshot),
    [editsMap, vanillaPathSet, prevSnapshot]
  );

  const changelogText = useMemo(() => {
    if (!activeProject) return '';
    return formatChangelog(changelogDiff, activeProject, {
      format: clFormat,
      versionLabel,
      includeFilePaths,
      groupPbrUnderParent,
      includeMetadataHeader,
    });
  }, [
    changelogDiff,
    activeProject,
    clFormat,
    versionLabel,
    includeFilePaths,
    groupPbrUnderParent,
    includeMetadataHeader,
  ]);

  if (!activeProject) return null;

  const handleRunExport = async () => {
    setExporting(true);
    setOptProgress(null);
    setLastExportMsg(null);
    try {
      const res = await exportResourcePackWithOptions({
        optimizePngs,
        skipPbrPalette,
        forceZipDownload: outputTarget === 'zip',
        onOptimizeProgress: (p) => setOptProgress(p),
      });
      if (res?.optimizationSummary) setOptSummary(res.optimizationSummary);
      if (res) {
        setLastExportMsg(`Exported ${res.fileCount} files → ${res.location}`);
      }
    } finally {
      setExporting(false);
      setOptProgress(null);
    }
  };

  const handlePickSnapshot = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    try {
      const snap = await readSnapshotFromArchive(f);
      setPrevSnapshot(snap);
      setPrevSnapshotName(f.name);
      pushToast(`Loaded previous snapshot (${snap.size} files) from ${f.name}.`, 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to read archive snapshot.', 'error');
    }
  };

  const handleCopyChangelog = () => {
    void navigator.clipboard?.writeText(changelogText);
    setCopiedCl(true);
    setTimeout(() => setCopiedCl(false), 1600);
  };

  const handleDownloadChangelog = () => {
    const ext = clFormat === 'curseforge-html' ? 'html' : clFormat === 'modrinth' ? 'md' : 'txt';
    const mime = clFormat === 'curseforge-html' ? 'text/html;charset=utf-8' : 'text/plain;charset=utf-8';
    downloadBlob(new Blob([changelogText], { type: mime }), `CHANGELOG.${ext}`);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75">
      <div className="w-[720px] max-w-[96vw] max-h-[90vh] bg-[#18181b] border border-[#2e2e33] rounded-[2px] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="h-10 px-4 shrink-0 flex items-center justify-between bg-[#121214] border-b border-[#2e2e33]">
          <h2 className="text-xs font-semibold text-[#f4f4f5]">Release Toolkit — Export &amp; Changelog</h2>
          <ToolButton variant="ghost" size="xs" onClick={() => setActiveModal(null)}>
            <PixelIcon name="close" size={16} />
          </ToolButton>
        </div>

        {/* Tab Strip */}
        <div className="h-8 shrink-0 flex items-center bg-[#141417] border-b border-[#2e2e33] px-2 gap-1">
          <button
            type="button"
            onClick={() => setTab('export')}
            className={`h-full px-3 text-[11px] font-medium border-b-2 cursor-pointer ${
              tab === 'export'
                ? 'border-[var(--accent)] text-[#f4f4f5]'
                : 'border-transparent text-[#a1a1aa] hover:text-[#f4f4f5]'
            }`}
          >
            Export &amp; Optimize
          </button>
          <button
            type="button"
            onClick={() => setTab('changelog')}
            className={`h-full px-3 text-[11px] font-medium border-b-2 cursor-pointer ${
              tab === 'changelog'
                ? 'border-[var(--accent)] text-[#f4f4f5]'
                : 'border-transparent text-[#a1a1aa] hover:text-[#f4f4f5]'
            }`}
          >
            Changelog Generator
          </button>
          <div className="ml-auto">
            <ToolButton
              size="xs"
              variant="ghost"
              onClick={() => setActiveModal('showcase-studio')}
            >
              <PixelIcon name="image" size={16} />
              Open Showcase Studio
            </ToolButton>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4 flex flex-col gap-4">
          {tab === 'export' ? (
            <>
              <div className="p-3 bg-[#121214] border border-[#2e2e33] rounded-[2px] grid grid-cols-3 gap-3 font-mono-tech text-[11px]">
                <div>
                  <div className="text-[9px] uppercase text-[#71717a]">Pack</div>
                  <div className="text-[#f4f4f5] truncate mt-0.5">{activeProject.name}</div>
                </div>
                <div>
                  <div className="text-[9px] uppercase text-[#71717a]">Target Version</div>
                  <div className="text-[#d99b38] mt-0.5">
                    MC {activeProject.versionName} (FMT {activeProject.packFormat})
                  </div>
                </div>
                <div>
                  <div className="text-[9px] uppercase text-[#71717a]">Export Files</div>
                  <div className="text-[#f4f4f5] mt-0.5">
                    {editsMap.size + 1} files ({pngEditCount} PNG)
                  </div>
                </div>
              </div>

              <div className="p-3 bg-[#222226] border border-[#2e2e33] rounded-[2px] flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <span className="inspector-heading">Output Target</span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setOutputTarget('zip')}
                    className={`p-2.5 text-left border rounded-[2px] cursor-pointer ${
                      outputTarget === 'zip'
                        ? 'bg-[var(--accent-muted)] border-[var(--accent)]'
                        : 'bg-[#18181b] border-[#2e2e33] hover:border-[#3f3f46]'
                    }`}
                  >
                    <div className="text-xs font-medium text-[#f4f4f5]">Download .zip Archive</div>
                    <div className="text-[10px] text-[#71717a] mt-0.5">
                      Ready for Modrinth, CurseForge, and sharing
                    </div>
                  </button>
                  <button
                    type="button"
                    disabled={!canDirectSync}
                    onClick={() => setOutputTarget('direct')}
                    className={`p-2.5 text-left border rounded-[2px] cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                      outputTarget === 'direct'
                        ? 'bg-[var(--accent-muted)] border-[var(--accent)]'
                        : 'bg-[#18181b] border-[#2e2e33] hover:border-[#3f3f46]'
                    }`}
                  >
                    <div className="text-xs font-medium text-[#f4f4f5]">Direct to resourcepacks/</div>
                    <div className="text-[10px] text-[#71717a] mt-0.5 truncate">
                      {canDirectSync
                        ? nativeMinecraftPath ?? minecraftDirHandle?.name ?? 'Connected'
                        : 'Requires Windows .exe or Chromium Sync'}
                    </div>
                  </button>
                </div>
              </div>

              <div className="p-3 bg-[#222226] border border-[#2e2e33] rounded-[2px] flex flex-col gap-2.5">
                <span className="inspector-heading">Lossless PNG Optimizer (Web Worker)</span>
                <ToggleSwitch
                  checked={optimizePngs}
                  onChange={setOptimizePngs}
                  label="Strip metadata & recompress PNGs losslessly before export"
                />
                {optimizePngs && (
                  <ToggleSwitch
                    checked={skipPbrPalette}
                    onChange={setSkipPbrPalette}
                    label="Skip _n / _s LabPBR maps from palette indexing (keeps truecolor RGBA)"
                  />
                )}
                <p className="text-[10px] text-[#71717a] leading-relaxed">
                  100% lossless: strips ancillary chunks (<span className="font-mono-tech">tEXt</span>, <span className="font-mono-tech">iTXt</span>, <span className="font-mono-tech">pHYs</span>, <span className="font-mono-tech">tIME</span>), selects the smallest exact color type (indexed <span className="font-mono-tech">PLTE</span>+<span className="font-mono-tech">tRNS</span>, grayscale, RGB, or RGBA), preserves straight-alpha <span className="font-mono-tech">alpha=0</span> RGB data, and skips any output that isn&apos;t smaller.
                </p>
              </div>

              {optProgress && (
                <div className="flex flex-col gap-1">
                  <div className="h-2 w-full bg-[#0e0e10] border border-[#2e2e33] overflow-hidden">
                    <div
                      className="h-full bg-[var(--accent)] transition-[width] duration-100"
                      style={{ width: `${Math.round((optProgress.done / Math.max(1, optProgress.total)) * 100)}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between font-mono-tech text-[10px] text-[#a1a1aa]">
                    <span className="truncate max-w-[440px]">Optimizing {optProgress.currentPath.split('/').pop()}...</span>
                    <span>
                      {optProgress.done}/{optProgress.total}
                    </span>
                  </div>
                </div>
              )}

              {optSummary && !exporting && (
                <div className="px-3 py-2 bg-[#142018] border border-[#3ea66b]/55 rounded-[2px] font-mono-tech text-[11px] text-[#86efac]">
                  Optimized {optSummary.count} PNG{optSummary.count === 1 ? '' : 's'} · {formatBytes(optSummary.originalBytes)} → {formatBytes(optSummary.optimizedBytes)} (-{optSummary.savedPercent}%)
                </div>
              )}

              {lastExportMsg && !exporting && (
                <div className="px-3 py-2 bg-[#121214] border border-[#2e2e33] rounded-[2px] font-mono-tech text-[10px] text-[#f4f4f5] break-all">
                  {lastExportMsg}
                </div>
              )}
            </>
          ) : (
            <>
              <input
                ref={snapshotInputRef}
                type="file"
                accept=".zip,.packitup"
                onChange={(e) => void handlePickSnapshot(e)}
                className="hidden"
              />

              <div className="grid grid-cols-2 gap-3">
                <label className="flex flex-col gap-1 text-[10px] font-mono-tech text-[#a1a1aa]">
                  <span>FORMAT</span>
                  <select
                    value={clFormat}
                    onChange={(e) => setClFormat(e.target.value as ChangelogFormat)}
                    className="h-7 px-2 text-xs font-sans bg-[#121214] border border-[#2e2e33] rounded-[2px]"
                  >
                    <option value="modrinth">Modrinth Markdown</option>
                    <option value="curseforge-html">CurseForge HTML</option>
                    <option value="curseforge-bbcode">CurseForge BBCode</option>
                    <option value="discord">Compact Plain Text (Discord)</option>
                  </select>
                </label>
                <label className="flex flex-col gap-1 text-[10px] font-mono-tech text-[#a1a1aa]">
                  <span>VERSION LABEL</span>
                  <input
                    type="text"
                    value={versionLabel}
                    onChange={(e) => setVersionLabel(e.target.value)}
                    placeholder="1.0.0"
                    className="h-7 px-2 font-mono-tech text-xs bg-[#121214] border border-[#2e2e33] rounded-[2px]"
                  />
                </label>
              </div>

              <div className="p-2.5 bg-[#121214] border border-[#2e2e33] rounded-[2px] flex flex-wrap items-center justify-between gap-2">
                <div className="text-[11px] text-[#a1a1aa] min-w-0 truncate">
                  {prevSnapshotName ? (
                    <span>
                      Comparing against <span className="font-mono-tech text-[#d99b38]">{prevSnapshotName}</span> ({changelogDiff.added.length} added, {changelogDiff.modified.length} modified, {changelogDiff.removed.length} removed)
                    </span>
                  ) : (
                    <span>
                      Comparing against Vanilla ({changelogDiff.totalCount} total changes)
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {prevSnapshot && (
                    <ToolButton
                      size="xs"
                      variant="ghost"
                      onClick={() => {
                        setPrevSnapshot(null);
                        setPrevSnapshotName(null);
                      }}
                    >
                      Clear
                    </ToolButton>
                  )}
                  <ToolButton size="xs" onClick={() => snapshotInputRef.current?.click()}>
                    <PixelIcon name="upload" size={16} />
                    Compare Previous .zip / .packitup
                  </ToolButton>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-4">
                <ToggleSwitch
                  checked={groupPbrUnderParent}
                  onChange={setGroupPbrUnderParent}
                  label="Group PBR Maps under parent texture"
                />
                <ToggleSwitch
                  checked={includeFilePaths}
                  onChange={setIncludeFilePaths}
                  label="Include file paths"
                />
                <ToggleSwitch
                  checked={includeMetadataHeader}
                  onChange={setIncludeMetadataHeader}
                  label="Include pack metadata header"
                />
              </div>

              <textarea
                readOnly
                value={changelogText}
                className="w-full h-[260px] p-3 font-mono-tech text-[11px] bg-[#0e0e10] border border-[#2e2e33] rounded-[2px] text-[#f4f4f5] resize-y outline-none leading-relaxed"
              />
            </>
          )}
        </div>

        {/* Footer */}
        <div className="h-12 px-4 shrink-0 flex items-center justify-between gap-2 bg-[#121214] border-t border-[#2e2e33]">
          <ToolButton size="md" variant="ghost" onClick={() => setActiveModal(null)}>
            Close
          </ToolButton>

          {tab === 'export' ? (
            <ToolButton
              size="md"
              variant="primary"
              disabled={exporting}
              onClick={() => void handleRunExport()}
            >
              <PixelIcon name="export" size={16} />
              {exporting ? 'Exporting...' : outputTarget === 'zip' ? 'Export Optimized .zip' : 'Export to resourcepacks/'}
            </ToolButton>
          ) : (
            <div className="flex items-center gap-2">
              <ToolButton size="md" onClick={handleDownloadChangelog}>
                <PixelIcon name="download" size={16} />
                Download CHANGELOG.{clFormat === 'curseforge-html' ? 'html' : clFormat === 'modrinth' ? 'md' : 'txt'}
              </ToolButton>
              <ToolButton size="md" variant="primary" onClick={handleCopyChangelog}>
                <PixelIcon name={copiedCl ? 'check' : 'copy'} size={16} />
                {copiedCl ? 'Copied' : 'Copy Changelog'}
              </ToolButton>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
