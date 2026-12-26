import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ALL_CATEGORIES, type AssetCategory, type ProjectConfig } from '../../core/types';
import {
  analyzeMergeStack,
  buildMergeLayerFromCurrentProject,
  compileMergedStack,
  computeLineDiff,
  loadMergeLayerFromArchive,
  loadMergeLayerFromFolder,
  smartMergeEntries,
  type MergeConflict,
  type MergeConflictResolution,
  type MergePackLayer,
} from '../../core/packMerger';
import type { LoadedPackData } from '../../core/jarLoader';
import { useProject } from '../../state/ProjectContext';
import { ToolButton } from '../ui/ToolButton';
import { PixelIcon } from '../ui/PixelIcon';

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const PackMergerModal: React.FC = () => {
  const {
    activeProject,
    editsMap,
    jars,
    applyBatchEdits,
    createProject,
    setActiveModal,
    pushToast,
  } = useProject();

  const [layers, setLayers] = useState<MergePackLayer[]>(() =>
    activeProject ? [buildMergeLayerFromCurrentProject(activeProject.name, editsMap)] : []
  );
  const [expandedLayerId, setExpandedLayerId] = useState<string | null>(null);
  const [resolutions, setResolutions] = useState<Record<string, MergeConflictResolution>>({});
  const [selectedConflictPath, setSelectedConflictPath] = useState<string | null>(null);
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [loadingPack, setLoadingPack] = useState(false);
  const [committing, setCommitting] = useState(false);

  const [previewUrls, setPreviewUrls] = useState<Record<string, string>>({});
  const [audioDurations, setAudioDurations] = useState<Record<string, number>>({});
  const [playingId, setPlayingId] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const archiveInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);

  const analysis = useMemo(() => analyzeMergeStack(layers), [layers]);

  const existingPaths = useMemo(
    () => (activeProject ? new Set(editsMap.keys()) : undefined),
    [activeProject, editsMap]
  );

  const compiled = useMemo(
    () => compileMergedStack(layers, resolutions, existingPaths),
    [layers, resolutions, existingPaths]
  );

  const activeConflict: MergeConflict | null = useMemo(() => {
    if (analysis.conflicts.length === 0) return null;
    if (selectedConflictPath) {
      const hit = analysis.conflicts.find((c) => c.path === selectedConflictPath);
      if (hit) return hit;
    }
    return analysis.conflicts[0];
  }, [analysis.conflicts, selectedConflictPath]);

  // Create & revoke preview Object URLs for the selected conflict
  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
    setPlayingId(null);

    const created: string[] = [];
    const nextUrls: Record<string, string> = {};
    if (
      activeConflict &&
      (activeConflict.mediaType === 'texture' || activeConflict.mediaType === 'audio')
    ) {
      for (const c of activeConflict.candidates) {
        const u = URL.createObjectURL(
          new Blob([c.entry.data], { type: c.entry.mimeType })
        );
        created.push(u);
        nextUrls[c.layerId] = u;
      }
    }
    setPreviewUrls(nextUrls);
    setAudioDurations({});

    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
      created.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [activeConflict]);

  const handleAddArchive = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    e.target.value = '';
    if (!fileList || fileList.length === 0) return;
    setLoadingPack(true);
    try {
      const added: MergePackLayer[] = [];
      for (const f of Array.from(fileList)) {
        const layer = await loadMergeLayerFromArchive(f);
        added.push(layer);
      }
      setLayers((prev) => [...prev, ...added]);
      pushToast(`Added ${added.length} pack${added.length === 1 ? '' : 's'} to merge stack.`, 'info');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to load pack archive.', 'error');
    } finally {
      setLoadingPack(false);
    }
  };

  const handleAddFolder = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    e.target.value = '';
    if (!fileList || fileList.length === 0) return;
    setLoadingPack(true);
    try {
      const layer = await loadMergeLayerFromFolder(fileList);
      setLayers((prev) => [...prev, layer]);
      pushToast(`Added folder pack "${layer.name}" (${layer.files.size} files).`, 'info');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to scan folder pack.', 'error');
    } finally {
      setLoadingPack(false);
    }
  };

  const moveLayer = (from: number, to: number) => {
    if (to < 0 || to >= layers.length || from === to) return;
    setLayers((prev) => {
      const next = [...prev];
      const [moved] = next.splice(from, 1);
      next.splice(to, 0, moved);
      return next;
    });
  };

  const removeLayer = (id: string) => {
    setLayers((prev) => prev.filter((l) => l.id !== id));
  };

  const toggleLayerCategory = (layerId: string, cat: AssetCategory) => {
    setLayers((prev) =>
      prev.map((l) => {
        if (l.id !== layerId) return l;
        const next = new Set(l.enabledCategories);
        if (next.has(cat)) next.delete(cat);
        else next.add(cat);
        return { ...l, enabledCategories: next };
      })
    );
  };

  const applyGlobalResolution = (mode: 'topmost' | 'current' | 'smart-json') => {
    setResolutions((prev) => {
      const next = { ...prev };
      for (const c of analysis.conflicts) {
        if (mode === 'topmost') {
          next[c.path] = { mode: 'pick', layerId: c.candidates[0].layerId };
        } else if (mode === 'current') {
          const cur = c.candidates.find((x) => x.layerId === 'current-project');
          next[c.path] = {
            mode: 'pick',
            layerId: cur ? cur.layerId : c.candidates[0].layerId,
          };
        } else if (mode === 'smart-json' && c.canSmartMerge) {
          next[c.path] = { mode: 'smart-merge' };
        }
      }
      return next;
    });
  };

  const handleToggleAudio = (layerId: string, url: string) => {
    if (playingId === layerId && audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
      setPlayingId(null);
      return;
    }
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
    const audio = new Audio(url);
    audio.onloadedmetadata = () => {
      if (Number.isFinite(audio.duration)) {
        setAudioDurations((d) => ({ ...d, [layerId]: audio.duration }));
      }
    };
    audio.onended = () => {
      setPlayingId(null);
      audioRef.current = null;
    };
    audioRef.current = audio;
    setPlayingId(layerId);
    void audio.play().catch(() => setPlayingId(null));
  };

  const handleMergeIntoCurrent = async () => {
    if (!activeProject || compiled.files.size === 0) return;
    setCommitting(true);
    try {
      const updates = Array.from(compiled.files.values()).map((f) => ({
        path: f.path,
        data: f.data,
        mimeType: f.mimeType,
        markStatus: 'completed' as const,
      }));
      const res = await applyBatchEdits(updates, [], 'Pack Merge');
      pushToast(
        `Merged ${updates.length} files (${res.added} added, ${res.overwritten} overwritten, ${compiled.stats.deepMerged} deep-merged).`,
        'success'
      );
      setActiveModal(null);
    } finally {
      setCommitting(false);
    }
  };

  const handleCreateNewMergedProject = async () => {
    if (compiled.files.size === 0) return;
    setCommitting(true);
    try {
      const decoder = new TextDecoder();
      const mcmetaEntry = compiled.files.get('pack.mcmeta');
      const mcmetaRaw = mcmetaEntry ? decoder.decode(mcmetaEntry.data) : undefined;
      const files = Array.from(compiled.files.values())
        .filter((f) => f.path !== 'pack.mcmeta' && f.path !== 'pack.png')
        .map((f) => ({
          path: f.path,
          data: f.data,
          mimeType: f.mimeType,
          width: f.width,
          height: f.height,
        }));

      const loaded: LoadedPackData = {
        name: `Merged_${layers.length}_Packs`,
        mcmetaRaw,
        packIconBase64: activeProject?.packIconBase64 ?? null,
        files,
      };
      const jar = activeProject?.jarId ? jars.find((j) => j.id === activeProject.jarId) : jars[0];
      const cfg: ProjectConfig = {
        id: `proj_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name: loaded.name,
        description: `Merged from: ${layers.map((l) => l.name).join(', ')}`.slice(0, 140),
        versionName: jar?.versionName ?? activeProject?.versionName ?? '1.21.4',
        packFormat: jar?.packFormat ?? activeProject?.packFormat ?? 46,
        minFormat: jar?.minFormat,
        maxFormat: jar?.maxFormat,
        targetResolution: activeProject?.targetResolution ?? 16,
        enabledCategories: ALL_CATEGORIES.map((c) => c.id),
        baseMode: 'existing-copy',
        jarId: jar?.id ?? null,
        packIconBase64: loaded.packIconBase64 ?? null,
        statuses: {},
        customPaths: [],
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
      await createProject(cfg, loaded);
      setActiveModal(null);
    } finally {
      setCommitting(false);
    }
  };

  const activeResolution: MergeConflictResolution | null = activeConflict
    ? resolutions[activeConflict.path] ?? { mode: 'pick', layerId: activeConflict.candidates[0].layerId }
    : null;

  const textDiffData = useMemo(() => {
    if (!activeConflict || !activeConflict.canSmartMerge) return null;
    const dec = new TextDecoder();
    const topTxt = dec.decode(activeConflict.candidates[0].entry.data);
    const botTxt = dec.decode(activeConflict.candidates[1].entry.data);
    const diff = computeLineDiff(botTxt, topTxt);
    const mergedEntry = smartMergeEntries(activeConflict.candidates, activeConflict.path);
    const mergedTxt = dec.decode(mergedEntry.data);
    return { diff, mergedTxt };
  }, [activeConflict]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75">
      <input
        ref={archiveInputRef}
        type="file"
        accept=".zip,.packitup"
        multiple
        className="hidden"
        onChange={(e) => void handleAddArchive(e)}
      />
      <input
        ref={folderInputRef}
        type="file"
        multiple
        className="hidden"
        {...({ webkitdirectory: '', directory: '' } as React.InputHTMLAttributes<HTMLInputElement>)}
        onChange={(e) => void handleAddFolder(e)}
      />

      <div className="w-[1060px] max-w-[96vw] h-[720px] max-h-[92vh] flex flex-col bg-[#18181b] border border-[#2e2e33] rounded-[2px] overflow-hidden">
        {/* Header */}
        <header className="h-10 px-4 shrink-0 flex items-center justify-between bg-[#121214] border-b border-[#2e2e33]">
          <div className="flex items-center gap-2.5">
            <h2 className="text-xs font-semibold text-[#f4f4f5]">Pack Merger</h2>
            <span className="font-mono-tech text-[10px] text-[#71717a]">
              Top Pack = Highest Priority
            </span>
          </div>
          <ToolButton size="xs" variant="ghost" onClick={() => setActiveModal(null)}>
            <PixelIcon name="close" size={16} />
          </ToolButton>
        </header>

        {/* Body */}
        <div className="flex-1 min-h-0 flex overflow-hidden">
          {/* Left Priority Stack */}
          <div className="w-[330px] shrink-0 flex flex-col bg-[#141417] border-r border-[#2e2e33] min-h-0">
            <div className="p-2.5 border-b border-[#2e2e33] flex items-center gap-1.5">
              <ToolButton
                size="xs"
                variant="primary"
                disabled={loadingPack}
                onClick={() => archiveInputRef.current?.click()}
                className="flex-1 justify-center"
              >
                <PixelIcon name="plus" size={16} />
                Add .zip / .packitup
              </ToolButton>
              <ToolButton
                size="xs"
                disabled={loadingPack}
                onClick={() => folderInputRef.current?.click()}
              >
                <PixelIcon name="folder" size={16} />
                Folder
              </ToolButton>
            </div>

            <div className="flex-1 min-h-0 overflow-auto p-2 flex flex-col gap-1.5">
              {layers.length === 0 ? (
                <div className="p-4 text-center text-[11px] text-[#71717a]">
                  Add 2 or more resource packs (.zip, folder, or .packitup) to stack and combine.
                </div>
              ) : (
                layers.map((layer, idx) => {
                  const isExpanded = expandedLayerId === layer.id;
                  let enabledFileCount = 0;
                  for (const f of layer.files.values()) {
                    if (layer.enabledCategories.has(f.category) || f.path === 'pack.mcmeta') {
                      enabledFileCount++;
                    }
                  }
                  return (
                    <div
                      key={layer.id}
                      draggable
                      onDragStart={() => setDragIdx(idx)}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={() => {
                        if (dragIdx !== null) moveLayer(dragIdx, idx);
                        setDragIdx(null);
                      }}
                      className="bg-[#18181b] border border-[#2e2e33] rounded-[2px] overflow-hidden"
                    >
                      <div className="p-2 flex items-center gap-2">
                        <span
                          className="w-5 h-5 shrink-0 flex items-center justify-center bg-[#121214] border border-[#2e2e33] font-mono-tech text-[10px] text-[#d99b38]"
                          title="Priority (1 = highest)"
                        >
                          {idx + 1}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <span className="text-[11px] font-medium text-[#f4f4f5] truncate">
                              {layer.name}
                            </span>
                            {layer.sourceKind === 'current-project' && (
                              <span className="px-1 py-px bg-[#d99b38]/20 text-[#d99b38] font-mono-tech text-[8px] uppercase">
                                Current
                              </span>
                            )}
                          </div>
                          <div className="font-mono-tech text-[9px] text-[#71717a]">
                            {enabledFileCount}/{layer.files.size} files active · {layer.sourceKind}
                          </div>
                        </div>
                        <div className="flex items-center gap-0.5 shrink-0">
                          <ToolButton
                            size="xs"
                            variant="ghost"
                            disabled={idx === 0}
                            onClick={() => moveLayer(idx, idx - 1)}
                            title="Move up (higher priority)"
                            className="w-5 px-0"
                          >
                            <PixelIcon name="arrow-up" size={16} className="scale-75" />
                          </ToolButton>
                          <ToolButton
                            size="xs"
                            variant="ghost"
                            disabled={idx === layers.length - 1}
                            onClick={() => moveLayer(idx, idx + 1)}
                            title="Move down"
                            className="w-5 px-0"
                          >
                            <PixelIcon name="arrow-down" size={16} className="scale-75" />
                          </ToolButton>
                          <ToolButton
                            size="xs"
                            variant="ghost"
                            active={isExpanded}
                            onClick={() => setExpandedLayerId(isExpanded ? null : layer.id)}
                            title="Filter categories"
                            className="w-5 px-0"
                          >
                            <PixelIcon name="filter" size={16} className="scale-75" />
                          </ToolButton>
                          <ToolButton
                            size="xs"
                            variant="ghost"
                            onClick={() => removeLayer(layer.id)}
                            title="Remove pack"
                            className="w-5 px-0"
                          >
                            <PixelIcon name="close" size={16} className="scale-75" />
                          </ToolButton>
                        </div>
                      </div>

                      {isExpanded && (
                        <div className="px-2 pb-2 pt-1.5 border-t border-[#222226] bg-[#121214] flex flex-wrap gap-1">
                          {ALL_CATEGORIES.map((c) => {
                            const on = layer.enabledCategories.has(c.id);
                            return (
                              <button
                                key={c.id}
                                type="button"
                                onClick={() => toggleLayerCategory(layer.id, c.id)}
                                className={`px-1.5 py-0.5 text-[9px] font-mono-tech border rounded-[2px] cursor-pointer ${
                                  on
                                    ? 'bg-[var(--accent-muted)] border-[var(--accent)] text-[#f4f4f5]'
                                    : 'bg-[#18181b] border-[#2e2e33] text-[#52525b]'
                                }`}
                              >
                                {c.shortLabel}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Right Conflict Detector & Side-by-Side Diff Resolver */}
          <div className="flex-1 min-w-0 flex flex-col bg-[#0e0e10] overflow-hidden">
            {/* Global Resolution Bar */}
            <div className="min-h-9 px-3 py-1.5 shrink-0 flex flex-wrap items-center justify-between gap-2 bg-[#121214] border-b border-[#2e2e33]">
              <span className="font-mono-tech text-[10px] text-[#f4f4f5]">
                <span className={analysis.conflicts.length > 0 ? 'text-[#d99b38]' : 'text-[#3ea66b]'}>
                  {analysis.conflicts.length} conflict{analysis.conflicts.length === 1 ? '' : 's'} detected
                </span>{' '}
                <span className="text-[#71717a]">
                  · {analysis.nonConflictingCount} unique
                </span>
              </span>
              {analysis.conflicts.length > 0 && (
                <div className="flex flex-wrap items-center gap-1">
                  <ToolButton size="xs" onClick={() => applyGlobalResolution('topmost')}>
                    Topmost for All
                  </ToolButton>
                  {layers.some((l) => l.sourceKind === 'current-project') && (
                    <ToolButton size="xs" onClick={() => applyGlobalResolution('current')}>
                      Keep Current for All
                    </ToolButton>
                  )}
                  <ToolButton size="xs" onClick={() => applyGlobalResolution('smart-json')}>
                    Smart Merge JSON/Text
                  </ToolButton>
                </div>
              )}
            </div>

            {analysis.conflicts.length === 0 ? (
              <div className="flex-1 flex flex-col items-center justify-center p-6 text-center">
                <p className="text-xs font-medium text-[#f4f4f5]">
                  {layers.length < 2
                    ? 'Add at least two packs to detect conflicts'
                    : 'No file conflicts detected'}
                </p>
                <p className="text-[11px] text-[#71717a] mt-1">
                  {analysis.totalUniquePaths} unique files ready to merge cleanly.
                </p>
              </div>
            ) : (
              <div className="flex-1 min-h-0 flex overflow-hidden">
                {/* Conflict Path List */}
                <div className="w-[235px] shrink-0 border-r border-[#2e2e33] bg-[#141417] overflow-auto divide-y divide-[#222226]">
                  {analysis.conflicts.map((c) => {
                    const isActive = activeConflict?.path === c.path;
                    const res = resolutions[c.path];
                    const badge =
                      res?.mode === 'smart-merge'
                        ? 'MERGED'
                        : res?.mode === 'pick'
                          ? 'PICKED'
                          : 'TOP';
                    return (
                      <button
                        key={c.path}
                        type="button"
                        onClick={() => setSelectedConflictPath(c.path)}
                        className={`w-full px-2.5 py-2 text-left cursor-pointer ${
                          isActive ? 'bg-[var(--accent-muted)]' : 'hover:bg-[#1e1e22]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="font-mono-tech text-[10px] text-[#f4f4f5] truncate">
                            {c.path.split('/').pop()}
                          </span>
                          <span
                            className={`font-mono-tech text-[8px] px-1 py-px border ${
                              badge === 'MERGED'
                                ? 'border-[#3ea66b] text-[#3ea66b]'
                                : 'border-[#d99b38]/60 text-[#d99b38]'
                            }`}
                          >
                            {badge}
                          </span>
                        </div>
                        <div className="font-mono-tech text-[9px] text-[#71717a] truncate mt-0.5">
                          {c.candidates.length} versions · {c.mediaType}
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Side-by-Side Conflict Inspector */}
                {activeConflict && (
                  <div className="flex-1 min-w-0 p-3 overflow-auto flex flex-col gap-3">
                    <div>
                      <div className="font-mono-tech text-[11px] text-[#f4f4f5] break-all">
                        {activeConflict.path}
                      </div>
                      <div className="text-[10px] text-[#71717a] mt-0.5">
                        Select which version to keep in the final merged pack.
                      </div>
                    </div>

                    {/* Competing Candidates Grid */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                      {activeConflict.candidates.map((cand, cIdx) => {
                        const isChosen =
                          activeResolution?.mode === 'pick' &&
                          activeResolution.layerId === cand.layerId;
                        const url = previewUrls[cand.layerId];
                        return (
                          <button
                            key={cand.layerId}
                            type="button"
                            onClick={() =>
                              setResolutions((p) => ({
                                ...p,
                                [activeConflict.path]: { mode: 'pick', layerId: cand.layerId },
                              }))
                            }
                            className={`p-2.5 text-left border rounded-[2px] flex flex-col gap-2 cursor-pointer ${
                              isChosen
                                ? 'bg-[var(--accent-muted)] border-[var(--accent)]'
                                : 'bg-[#18181b] border-[#2e2e33] hover:border-[#3f3f46]'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[11px] font-medium text-[#f4f4f5] truncate">
                                #{cIdx + 1} · {cand.layerName}
                              </span>
                              <span
                                className={`w-3 h-3 rounded-full border shrink-0 ${
                                  isChosen
                                    ? 'bg-[#d99b38] border-[#d99b38]'
                                    : 'border-[#52525b]'
                                }`}
                              />
                            </div>

                            {activeConflict.mediaType === 'texture' && url && (
                              <div className="h-32 flex items-center justify-center bg-[#0e0e10] border border-[#222226] p-2">
                                <img
                                  src={url}
                                  alt={cand.layerName}
                                  className="max-w-full max-h-full"
                                  style={{ imageRendering: 'pixelated' }}
                                />
                              </div>
                            )}

                            {activeConflict.mediaType === 'audio' && url && (
                              <div className="flex items-center justify-between gap-2 p-2 bg-[#0e0e10] border border-[#222226]">
                                <span
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleToggleAudio(cand.layerId, url);
                                  }}
                                  className="px-2 py-1 bg-[#222226] hover:bg-[#2e2e33] border border-[#3f3f46] rounded-[2px] inline-flex items-center gap-1 text-[10px] font-mono-tech text-[#f4f4f5]"
                                >
                                  <PixelIcon
                                    name={playingId === cand.layerId ? 'pause' : 'play'}
                                    size={16}
                                    className="scale-75"
                                  />
                                  {playingId === cand.layerId ? 'Stop' : 'Play'}
                                </span>
                                <span className="font-mono-tech text-[10px] text-[#a1a1aa]">
                                  {audioDurations[cand.layerId] !== undefined
                                    ? `${audioDurations[cand.layerId].toFixed(2)}s`
                                    : formatBytes(cand.entry.data.byteLength)}
                                </span>
                              </div>
                            )}

                            <div className="font-mono-tech text-[9px] text-[#71717a] flex items-center justify-between">
                              <span>
                                {cand.entry.width && cand.entry.height
                                  ? `${cand.entry.width}×${cand.entry.height}px`
                                  : cand.entry.mimeType}
                              </span>
                              <span>{formatBytes(cand.entry.data.byteLength)}</span>
                            </div>
                          </button>
                        );
                      })}
                    </div>

                    {/* Smart JSON / Text Deep-Merge Card & Diff View */}
                    {activeConflict.canSmartMerge && textDiffData && (
                      <div className="flex flex-col gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            setResolutions((p) => ({
                              ...p,
                              [activeConflict.path]: { mode: 'smart-merge' },
                            }))
                          }
                          className={`p-2.5 text-left border rounded-[2px] flex items-center justify-between gap-2 cursor-pointer ${
                            activeResolution?.mode === 'smart-merge'
                              ? 'bg-[#3ea66b]/15 border-[#3ea66b]'
                              : 'bg-[#18181b] border-[#2e2e33] hover:border-[#3f3f46]'
                          }`}
                        >
                          <div>
                            <div className="text-[11px] font-semibold text-[#f4f4f5]">
                              Smart Deep-Merge (Combine Both Packs)
                            </div>
                            <div className="text-[10px] text-[#a1a1aa]">
                              Preserves non-overlapping keys/events/lines from all packs; highest priority wins collisions.
                            </div>
                          </div>
                          <span
                            className={`px-2 py-0.5 font-mono-tech text-[9px] border rounded-[2px] ${
                              activeResolution?.mode === 'smart-merge'
                                ? 'border-[#3ea66b] text-[#3ea66b]'
                                : 'border-[#3f3f46] text-[#a1a1aa]'
                            }`}
                          >
                            {activeResolution?.mode === 'smart-merge' ? 'ACTIVE' : 'SELECT'}
                          </span>
                        </button>

                        <div className="border border-[#2e2e33] bg-[#121214] rounded-[2px] overflow-hidden">
                          <div className="px-2.5 py-1 bg-[#18181b] border-b border-[#2e2e33] font-mono-tech text-[9px] uppercase text-[#a1a1aa]">
                            {activeResolution?.mode === 'smart-merge'
                              ? 'Merged Output Preview'
                              : 'Line Diff (#2 → #1)'}
                          </div>
                          <pre className="p-2 max-h-[210px] overflow-auto font-mono-tech text-[10px] leading-relaxed">
                            {activeResolution?.mode === 'smart-merge' ? (
                              <code className="text-[#a1a1aa]">{textDiffData.mergedTxt}</code>
                            ) : (
                              textDiffData.diff.map((line, i) => (
                                <div
                                  key={i}
                                  className={
                                    line.kind === 'add'
                                      ? 'bg-[#3ea66b]/15 text-[#7ee2a8]'
                                      : line.kind === 'remove'
                                        ? 'bg-[#e5534b]/15 text-[#f49590]'
                                        : 'text-[#71717a]'
                                  }
                                >
                                  {line.kind === 'add' ? '+ ' : line.kind === 'remove' ? '- ' : '  '}
                                  {line.text}
                                </div>
                              ))
                            )}
                          </pre>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <footer className="px-4 py-2.5 shrink-0 flex flex-wrap items-center justify-between gap-2 bg-[#121214] border-t border-[#2e2e33]">
          <div className="font-mono-tech text-[10px] text-[#a1a1aa]">
            Result: <span className="text-[#f4f4f5]">{compiled.stats.total} files</span>
            {' · '}
            <span className="text-[#3ea66b]">{compiled.stats.added} added</span>
            {existingPaths && (
              <>
                {' · '}
                <span className="text-[#d99b38]">{compiled.stats.overwritten} overwritten</span>
              </>
            )}
            {' · '}
            <span className="text-[#539bf5]">{compiled.stats.deepMerged} deep-merged</span>
          </div>

          <div className="flex items-center gap-2">
            <ToolButton size="xs" variant="ghost" onClick={() => setActiveModal(null)}>
              Cancel
            </ToolButton>
            <ToolButton
              size="xs"
              disabled={committing || compiled.files.size === 0}
              onClick={() => void handleCreateNewMergedProject()}
            >
              Create New .packitup Project
            </ToolButton>
            {activeProject && (
              <ToolButton
                size="xs"
                variant="primary"
                disabled={committing || compiled.files.size === 0}
                onClick={() => void handleMergeIntoCurrent()}
              >
                <PixelIcon name="merge" size={16} />
                Merge into Current Project
              </ToolButton>
            )}
          </div>
        </footer>
      </div>
    </div>
  );
};
