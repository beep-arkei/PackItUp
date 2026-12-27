import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useProject } from '../../state/ProjectContext';
import { useMediaBin } from '../../state/MediaBinContext';
import { hasMediaBinDrag, parseMediaBinDrag } from '../../core/mediaBin';
import { buildDynamicTree, buildSubjectGroups, type VirtualTreeNode } from '../../core/assetMeta';
import { TITLE_SCREEN_STUDIO_PATH } from '../../core/titleScreen';
import { HUD_GUI_STUDIO_PATH } from '../../core/hudGui';
import { PAINTING_STUDIO_PATH } from '../../core/paintings';
import { FONT_STUDIO_PATH } from '../../core/fontStudio';
import { EXTENSIONS_STUDIO_PATH } from '../../core/moddedExtensions';
import { getPbrCompanionPaths, isPbrCompanionOfExisting } from '../../core/labPbr';
import type { AssetEntry, AssetStatus, NavViewMode, TreeTagKey } from '../../core/types';
import { PixelIcon, type PixelIconName } from '../ui/PixelIcon';
import { ToolButton } from '../ui/ToolButton';
import { ContextMenu } from '../ui/ContextMenu';
import { AssetPreviewChip } from './AssetPreviewChip';
import { CloneAssetModal, type CloneSelectionPayload } from '../modals/CloneAssetModal';
import { BatchAudioMixerModal } from '../modals/BatchAudioMixerModal';
import { DirectoryDropModal } from '../modals/DirectoryDropModal';
import { encodePngRgba } from '../../core/pngCodec';
import { resampleRgbaNearest } from '../../core/pngCodec';
import { decodePngRgba } from '../../core/pngCodec';

const STATUS_COLOR: Record<AssetStatus, string> = {
  vanilla: 'var(--status-vanilla)',
  wip: 'var(--status-wip)',
  completed: 'var(--status-completed)',
  ignored: 'var(--status-ignored)',
};

const TAG_LABELS: Record<TreeTagKey, string> = {
  mediaType: 'MediaType',
  domain: 'Domain',
  subject: 'Subject',
  variant: 'Variant',
};

const VIEW_MODES: { id: NavViewMode; icon: PixelIconName; title: string }[] = [
  { id: 'explorer', icon: 'folder', title: 'File Explorer View' },
  { id: 'plain', icon: 'list', title: 'Plain List View' },
  { id: 'tree', icon: 'tree', title: 'Dynamic Tag Tree View' },
  { id: 'subjects', icon: 'group', title: 'Subject Grouping View' },
  { id: 'grid', icon: 'grid', title: 'Contact Sheet / Grid View' },
  { id: 'issues', icon: 'alert', title: 'Issues & Validation View' },
];

interface FolderNode {
  name: string;
  fullPath: string;
  folders: Map<string, FolderNode>;
  assets: AssetEntry[];
}

function buildFolderTree(assets: AssetEntry[]): FolderNode {
  const root: FolderNode = { name: 'root', fullPath: '', folders: new Map(), assets: [] };
  for (const a of assets) {
    const parts = a.path.split('/');
    const fileName = parts.pop()!;
    let current = root;
    let built = '';
    for (const part of parts) {
      built = built ? `${built}/${part}` : part;
      let next = current.folders.get(part);
      if (!next) {
        next = { name: part, fullPath: built, folders: new Map(), assets: [] };
        current.folders.set(part, next);
      }
      current = next;
    }
    void fileName;
    current.assets.push(a);
  }
  return root;
}

export const NavigationPane: React.FC<{ width?: number }> = ({ width }) => {
  const {
    isDesktop,
    activeProject,
    assets,
    activePath,
    setActivePath,
    selectedPaths,
    toggleSelectPath,
    setSelectedPaths,
    clearSelection,
    setBatchGradingActive,
    navMode,
    setNavMode,
    setActiveModal,
    preferences,
    updatePreferences,
    setTreeTagOrder,
    setAssetStatuses,
    resetAssetToVanilla,
    saveAssetEdit,
    applyBatchEdits,
    revealAssetInExplorer,
    reloadFromDisk,
    soundIndexSummary,
    loadVanillaSoundsFromFolder,
    pushToast,
    issues,
  } = useProject();

  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<AssetStatus | 'all'>('all');
  const [onlyMismatch, setOnlyMismatch] = useState(false);
  const [onlyAnimated, setOnlyAnimated] = useState(false);
  const [showRawPbr, setShowRawPbr] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set(['assets', 'assets/minecraft', 'assets/minecraft/textures', 'assets/minecraft/textures/block', 'root/mediaType:texture']));
  const [dragTagIdx, setDragTagIdx] = useState<number | null>(null);
  const [renderLimit, setRenderLimit] = useState(180);
  const [ctxMenu, setCtxMenu] = useState<{ x: number; y: number; asset: AssetEntry } | null>(null);
  const [cloneTargetPath, setCloneTargetPath] = useState<string | null>(null);
  const [batchCloneTargets, setBatchCloneTargets] = useState<string[] | null>(null);
  const [showBatchMixer, setShowBatchMixer] = useState(false);
  const [dragOverFolder, setDragOverFolder] = useState<string | null>(null);
  const [dirDropState, setDirDropState] = useState<{ folderPath: string; files: File[] } | null>(null);
  const { getItemById, dispatchToActiveEditor } = useMediaBin();
  const [dragOverFile, setDragOverFile] = useState<string | null>(null);
  const lastAnchorPathRef = useRef<string | null>(null);
  const assetsFolderRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && selectedPaths.size > 0) {
        clearSelection();
      }
    };
    window.addEventListener('keydown', onEsc);
    return () => window.removeEventListener('keydown', onEsc);
  }, [selectedPaths.size, clearSelection]);

  useEffect(() => {
    if (!ctxMenu) return;
    const close = () => setCtxMenu(null);
    window.addEventListener('click', close);
    window.addEventListener('contextmenu', close);
    return () => {
      window.removeEventListener('click', close);
      window.removeEventListener('contextmenu', close);
    };
  }, [ctxMenu]);

  const handleNavCloneApply = async (payload: CloneSelectionPayload) => {
    if (batchCloneTargets && batchCloneTargets.length > 0) {
      const updates: { path: string; data: ArrayBuffer; mimeType: string; markStatus: 'completed' | 'wip' }[] = [];
      const isPng = payload.mimeType === 'image/png' || payload.sourcePath.toLowerCase().endsWith('.png');
      const srcPng = isPng ? await decodePngRgba(payload.data) : null;
      for (const target of batchCloneTargets) {
        let outData = payload.data.slice(0);
        if (srcPng) {
          const targetEntry = assets.find((a) => a.path === target);
          if (targetEntry?.width && targetEntry?.height && (targetEntry.width !== srcPng.width || targetEntry.height !== srcPng.height)) {
            const resized = resampleRgbaNearest(srcPng.data, srcPng.width, srcPng.height, targetEntry.width, targetEntry.height);
            outData = await encodePngRgba(targetEntry.width, targetEntry.height, resized);
          }
        }
        updates.push({
          path: target,
          data: outData,
          mimeType: payload.mimeType,
          markStatus: payload.action === 'save-now' ? 'completed' : 'wip',
        });
      }
      await applyBatchEdits(updates, [], `Batch Clone ${updates.length} File(s)`);
      pushToast(`Cloned ${payload.sourcePath.split('/').pop()} → ${updates.length} selected file(s).`, 'success');
      setBatchCloneTargets(null);
      return;
    }
    if (!cloneTargetPath) return;
    await saveAssetEdit(cloneTargetPath, payload.data, {
      markStatus: payload.action === 'save-now' ? 'completed' : 'wip',
      mimeType: payload.mimeType,
    });
    pushToast(`Cloned ${payload.sourcePath.split('/').pop()} → ${cloneTargetPath.split('/').pop()}.`, 'success');
    setActivePath(cloneTargetPath);
  };

  const mismatchSet = useMemo(() => {
    const s = new Set<string>();
    for (const i of issues) {
      if (i.code === 'resolution-mismatch') s.add(i.path);
    }
    return s;
  }, [issues]);

  const assetPathSet = useMemo(() => new Set(assets.map((a) => a.path)), [assets]);

  const pbrParentsMap = useMemo(() => {
    const map = new Map<string, { hasN: boolean; hasS: boolean }>();
    for (const a of assets) {
      const kind = isPbrCompanionOfExisting(a.path, assetPathSet);
      if (!kind) continue;
      const info = getPbrCompanionPaths(a.path);
      const prev = map.get(info.diffusePath) ?? { hasN: false, hasS: false };
      if (kind === 'normal') prev.hasN = true;
      else prev.hasS = true;
      map.set(info.diffusePath, prev);
    }
    return map;
  }, [assets, assetPathSet]);

  const filteredAssets = useMemo(() => {
    const q = query.trim().toLowerCase();
    const explicitRawSearch = q.includes('_n') || q.includes('_s');
    return assets.filter((a) => {
      if (!showRawPbr && !explicitRawSearch && isPbrCompanionOfExisting(a.path, assetPathSet)) {
        return false;
      }
      if (q && !a.path.toLowerCase().includes(q) && !a.tags.subject.toLowerCase().includes(q)) {
        return false;
      }
      if (statusFilter !== 'all' && a.status !== statusFilter) return false;
      if (onlyMismatch && !mismatchSet.has(a.path)) return false;
      if (onlyAnimated && !a.hasMcmeta) return false;
      return true;
    });
  }, [assets, assetPathSet, query, statusFilter, onlyMismatch, onlyAnimated, showRawPbr, mismatchSet]);

  const editedAssets = useMemo(
    () => filteredAssets.filter((a) => a.edited || a.status === 'wip' || a.status === 'completed'),
    [filteredAssets]
  );
  const remainingAssets = useMemo(
    () => filteredAssets.filter((a) => !a.edited && a.status !== 'wip' && a.status !== 'completed'),
    [filteredAssets]
  );

  const toggleExpand = (id: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const renderAssetRow = (asset: AssetEntry, indent = 0) => {
    const isActive = activePath === asset.path;
    const isSelected = selectedPaths.has(asset.path);
    const fileName = asset.path.split('/').pop() ?? asset.path;

    return (
      <div
        key={asset.path}
        onClick={(e) => {
          setBatchGradingActive(false);
          if (e.shiftKey && lastAnchorPathRef.current) {
            const list = filteredAssets.map((a) => a.path);
            const aIdx = list.indexOf(lastAnchorPathRef.current);
            const bIdx = list.indexOf(asset.path);
            if (aIdx >= 0 && bIdx >= 0) {
              const lo = Math.min(aIdx, bIdx);
              const hi = Math.max(aIdx, bIdx);
              const next = new Set(selectedPaths);
              for (let i = lo; i <= hi; i++) next.add(list[i]);
              setSelectedPaths(next);
              return;
            }
          }
          if (e.ctrlKey || e.metaKey) {
            lastAnchorPathRef.current = asset.path;
            toggleSelectPath(asset.path, true);
            return;
          }
          lastAnchorPathRef.current = asset.path;
          setActivePath(asset.path);
        }}
        onContextMenu={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setCtxMenu({ x: Math.min(e.clientX, window.innerWidth - 200), y: Math.min(e.clientY, window.innerHeight - 210), asset });
        }}
        onDragOver={(e) => {
          if (!hasMediaBinDrag(e.dataTransfer)) return;
          const lower = asset.path.toLowerCase();
          if (
            !lower.endsWith('.png') &&
            !lower.endsWith('.ogg') &&
            !lower.endsWith('.wav') &&
            !lower.endsWith('.mp3') &&
            !lower.endsWith('.flac')
          ) {
            return;
          }
          e.preventDefault();
          e.stopPropagation();
          if (dragOverFile !== asset.path) setDragOverFile(asset.path);
        }}
        onDragLeave={() => {
          if (dragOverFile === asset.path) setDragOverFile(null);
        }}
        onDrop={(e) => {
          const payload = parseMediaBinDrag(e.dataTransfer);
          if (!payload) return;
          e.preventDefault();
          e.stopPropagation();
          setDragOverFile(null);
          const item = getItemById(payload.itemId);
          if (!item) return;
          const lower = asset.path.toLowerCase();
          const isTargetPng = lower.endsWith('.png');
          const isTargetAudio =
            lower.endsWith('.ogg') ||
            lower.endsWith('.wav') ||
            lower.endsWith('.mp3') ||
            lower.endsWith('.flac');
          if (isTargetPng && item.kind === 'image') {
            setActivePath(asset.path);
            dispatchToActiveEditor(item.id, { mode: 'default', targetPath: asset.path });
          } else if (isTargetAudio && (item.kind === 'audio' || item.kind === 'video')) {
            setActivePath(asset.path);
            dispatchToActiveEditor(item.id, {
              mode: payload.useSlice ? 'slice' : 'default',
              inSec: payload.inSec,
              outSec: payload.outSec,
              targetPath: asset.path,
            });
          } else {
            pushToast(
              `Cannot map ${item.kind} "${item.name}" onto ${fileName}.`,
              'warning'
            );
          }
        }}
        className={`h-7 pr-2 flex items-center gap-1.5 text-[11px] cursor-pointer select-none transition-colors duration-75 ${
          dragOverFile === asset.path
            ? 'bg-[var(--accent-muted)] text-[var(--accent)] ring-1 ring-inset ring-[var(--accent)]'
            : isActive
              ? 'bg-[var(--accent-muted)] text-[var(--text-primary)]'
              : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
        }`}
        style={{
          paddingLeft: `${8 + indent * 12}px`,
          borderLeft: preferences.showStatusHighlights
            ? `2px solid ${STATUS_COLOR[asset.status]}`
            : '2px solid transparent',
        }}
        title={`${asset.path} [${asset.status}]`}
      >
        <input
          type="checkbox"
          checked={isSelected}
          onClick={(e) => e.stopPropagation()}
          onChange={() => toggleSelectPath(asset.path, true)}
          className="w-3 h-3 shrink-0 accent-[var(--accent)] cursor-pointer"
        />
        <AssetPreviewChip asset={asset} size={16} />
        <span className="flex-1 min-w-0 truncate">{fileName}</span>
        {(() => {
          const pbr = pbrParentsMap.get(asset.path);
          if (!pbr) return null;
          const label = [pbr.hasN ? '_n.png' : '', pbr.hasS ? '_s.png' : ''].filter(Boolean).join(' + ');
          return (
            <span
              className="font-mono-tech text-[9px] text-[var(--info)] px-0.5 border border-[var(--info)]/45 shrink-0"
              title={`LabPBR companion maps: ${label}`}
            >
              PBR
            </span>
          );
        })()}
        {asset.hasMcmeta && (
          <span className="font-mono-tech text-[9px] text-[var(--accent)] px-0.5 border border-[var(--accent)]/40">
            A
          </span>
        )}
        {preferences.showStatusHighlights && asset.status !== 'vanilla' && (
          <span
            className="w-1.5 h-1.5 shrink-0 rounded-[1px]"
            style={{ backgroundColor: STATUS_COLOR[asset.status] }}
          />
        )}
      </div>
    );
  };

  const renderTitleScreenRow = (indent = 0, compact = false) => {
    const isActive = activePath === TITLE_SCREEN_STUDIO_PATH;
    return (
      <div
        key={TITLE_SCREEN_STUDIO_PATH}
        onClick={() => {
          setBatchGradingActive(false);
          setActivePath(TITLE_SCREEN_STUDIO_PATH);
        }}
        className={`h-7 pr-2 flex items-center gap-1.5 text-[11px] cursor-pointer select-none transition-colors duration-75 ${
          compact ? 'border-b border-[var(--border)] bg-[var(--bg-app)]' : ''
        } ${
          isActive
            ? 'bg-[var(--accent-muted)] text-[var(--text-primary)]'
            : 'text-[var(--accent)] hover:bg-[var(--bg-hover)]'
        }`}
        style={{
          paddingLeft: `${8 + indent * 12}px`,
          borderLeft: isActive ? '2px solid var(--accent)' : '2px solid transparent',
        }}
        title="Open Title Screen Studio (Panorama, Logo, Splash, Buttons & Loading Screen)"
      >
        <PixelIcon name="image" size={16} className="shrink-0" />
        <span className="flex-1 min-w-0 truncate font-medium">Title Screen Studio</span>
        <span className="font-mono-tech text-[9px] text-[var(--text-muted)] uppercase">Studio</span>
      </div>
    );
  };

  const renderHudGuiRow = (indent = 0, compact = false) => {
    const isActive = activePath === HUD_GUI_STUDIO_PATH;
    return (
      <div
        key={HUD_GUI_STUDIO_PATH}
        onClick={() => {
          setBatchGradingActive(false);
          setActivePath(HUD_GUI_STUDIO_PATH);
        }}
        className={`h-7 pr-2 flex items-center gap-1.5 text-[11px] cursor-pointer select-none transition-colors duration-75 ${
          compact ? 'border-b border-[var(--border)] bg-[var(--bg-app)]' : ''
        } ${
          isActive
            ? 'bg-[var(--accent-muted)] text-[var(--text-primary)]'
            : 'text-[var(--accent)] hover:bg-[var(--bg-hover)]'
        }`}
        style={{
          paddingLeft: `${8 + indent * 12}px`,
          borderLeft: isActive ? '2px solid var(--accent)' : '2px solid transparent',
        }}
        title="Open HUD & GUI Studio (Live HUD, Containers, 9-Slice & Dark Mode Generator)"
      >
        <PixelIcon name="grid" size={16} className="shrink-0" />
        <span className="flex-1 min-w-0 truncate font-medium">HUD &amp; GUI Studio</span>
        <span className="font-mono-tech text-[9px] text-[var(--text-muted)] uppercase">Studio</span>
      </div>
    );
  };

  const renderPaintingStudioRow = (indent = 0, compact = false) => {
    const isActive = activePath === PAINTING_STUDIO_PATH;
    return (
      <div
        key={PAINTING_STUDIO_PATH}
        onClick={() => {
          setBatchGradingActive(false);
          setActivePath(PAINTING_STUDIO_PATH);
        }}
        className={`h-7 pr-2 flex items-center gap-1.5 text-[11px] cursor-pointer select-none transition-colors duration-75 ${
          compact ? 'border-b border-[var(--border)] bg-[var(--bg-app)]' : ''
        } ${
          isActive
            ? 'bg-[var(--accent-muted)] text-[var(--text-primary)]'
            : 'text-[var(--accent)] hover:bg-[var(--bg-hover)]'
        }`}
        style={{
          paddingLeft: `${8 + indent * 12}px`,
          borderLeft: isActive ? '2px solid var(--accent)' : '2px solid transparent',
        }}
        title="Open Painting Wall Studio (Block-Size Gallery & Aspect-Locked Pixelize)"
      >
        <PixelIcon name="palette" size={16} className="shrink-0" />
        <span className="flex-1 min-w-0 truncate font-medium">Painting Studio</span>
        <span className="font-mono-tech text-[9px] text-[var(--text-muted)] uppercase">Studio</span>
      </div>
    );
  };

  const renderFontStudioRow = (indent = 0, compact = false) => {
    const isActive = activePath === FONT_STUDIO_PATH;
    return (
      <div
        key={FONT_STUDIO_PATH}
        onClick={() => {
          setBatchGradingActive(false);
          setActivePath(FONT_STUDIO_PATH);
        }}
        className={`h-7 pr-2 flex items-center gap-1.5 text-[11px] cursor-pointer select-none transition-colors duration-75 ${
          compact ? 'border-b border-[var(--border)] bg-[var(--bg-app)]' : ''
        } ${
          isActive
            ? 'bg-[var(--accent-muted)] text-[var(--text-primary)]'
            : 'text-[var(--accent)] hover:bg-[var(--bg-hover)]'
        }`}
        style={{
          paddingLeft: `${8 + indent * 12}px`,
          borderLeft: isActive ? '2px solid var(--accent)' : '2px solid transparent',
        }}
        title="Open Font & Emoji Studio (PUA Bitmap Glyphs, TTF/OTF Importer & Space Providers)"
      >
        <PixelIcon name="font" size={16} className="shrink-0" />
        <span className="flex-1 min-w-0 truncate font-medium">Font &amp; Emoji Studio</span>
        <span className="font-mono-tech text-[9px] text-[var(--text-muted)] uppercase">Studio</span>
      </div>
    );
  };

  const renderExtensionsStudioRow = (indent = 0, compact = false) => {
    const isActive = activePath === EXTENSIONS_STUDIO_PATH;
    return (
      <div
        key={EXTENSIONS_STUDIO_PATH}
        onClick={() => {
          setBatchGradingActive(false);
          setActivePath(EXTENSIONS_STUDIO_PATH);
        }}
        className={`h-7 pr-2 flex items-center gap-1.5 text-[11px] cursor-pointer select-none transition-colors duration-75 ${
          compact ? 'border-b border-[var(--border)] bg-[var(--bg-app)]' : ''
        } ${
          isActive
            ? 'bg-[var(--accent-muted)] text-[var(--text-primary)]'
            : 'text-[var(--accent)] hover:bg-[var(--bg-hover)]'
        }`}
        style={{
          paddingLeft: `${8 + indent * 12}px`,
          borderLeft: isActive ? '2px solid var(--accent)' : '2px solid transparent',
        }}
        title="Open CTM & Extensions Studio (Continuity, ETF & OptiFine)"
      >
        <PixelIcon name="sparkles" size={16} className="shrink-0" />
        <span className="flex-1 min-w-0 truncate font-medium">CTM &amp; Extensions</span>
        <span className="font-mono-tech text-[9px] text-[var(--text-muted)] uppercase">Studio</span>
      </div>
    );
  };

  const renderFolderTree = (node: FolderNode, depth = 0): React.ReactNode => {
    const folders = Array.from(node.folders.values()).sort((a, b) => a.name.localeCompare(b.name));
    const files = node.assets;

    return (
      <>
        {node.fullPath === 'assets/minecraft/textures/gui' && (
          <>
            {renderTitleScreenRow(depth)}
            {renderHudGuiRow(depth)}
            {renderFontStudioRow(depth)}
          </>
        )}
        {(node.fullPath === 'assets/minecraft' || node.fullPath === 'assets/minecraft/optifine') &&
          renderExtensionsStudioRow(depth)}
        {node.fullPath === 'assets/minecraft/font' && renderFontStudioRow(depth)}
        {node.fullPath === 'assets/minecraft/textures/painting' && renderPaintingStudioRow(depth)}
        {folders.map((folder) => {
          const isOpen = expanded.has(folder.fullPath);
          return (
            <div key={folder.fullPath}>
              <div
                onClick={() => toggleExpand(folder.fullPath)}
                onDragOver={(e) => {
                  if (!e.dataTransfer.types.includes('Files')) return;
                  e.preventDefault();
                  e.stopPropagation();
                  if (dragOverFolder !== folder.fullPath) setDragOverFolder(folder.fullPath);
                }}
                onDragLeave={() => {
                  if (dragOverFolder === folder.fullPath) setDragOverFolder(null);
                }}
                onDrop={(e) => {
                  if (!e.dataTransfer.files || e.dataTransfer.files.length === 0) return;
                  e.preventDefault();
                  e.stopPropagation();
                  setDragOverFolder(null);
                  setDirDropState({
                    folderPath: folder.fullPath,
                    files: Array.from(e.dataTransfer.files),
                  });
                }}
                className={`h-6 pr-2 flex items-center gap-1 text-[11px] cursor-pointer ${
                  dragOverFolder === folder.fullPath
                    ? 'bg-[var(--accent-muted)] text-[var(--accent)] ring-1 ring-inset ring-[var(--accent)]'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                }`}
                style={{ paddingLeft: `${8 + depth * 12}px` }}
              >
                <PixelIcon
                  name={isOpen ? 'chevron-down' : 'chevron-right'}
                  size={16}
                  className="scale-75 text-[var(--text-muted)]"
                />
                <PixelIcon
                  name={isOpen ? 'folder-open' : 'folder'}
                  size={16}
                  className="scale-90 text-[var(--text-muted)]"
                />
                <span className="truncate font-mono-tech">{folder.name}</span>
              </div>
              {isOpen && renderFolderTree(folder, depth + 1)}
            </div>
          );
        })}
        {files.slice(0, 160).map((f) => renderAssetRow(f, depth))}
      </>
    );
  };

  const renderVirtualTree = (node: VirtualTreeNode): React.ReactNode => {
    const children = Array.from(node.children.values()).sort((a, b) =>
      a.label.localeCompare(b.label)
    );
    return (
      <>
        {children.map((child) => {
          const isOpen = expanded.has(child.id);
          return (
            <div key={child.id}>
              <div
                onClick={() => toggleExpand(child.id)}
                className="h-6 pr-2 flex items-center justify-between gap-1 text-[11px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] cursor-pointer"
                style={{ paddingLeft: `${8 + child.depth * 12}px` }}
              >
                <span className="flex items-center gap-1 min-w-0">
                  <PixelIcon
                    name={isOpen ? 'chevron-down' : 'chevron-right'}
                    size={16}
                    className="scale-75 text-[var(--text-muted)]"
                  />
                  <span className="truncate capitalize">{child.label}</span>
                </span>
                <span className="font-mono-tech text-[9px] text-[var(--text-muted)] shrink-0">
                  {child.completedCount}/{child.totalCount}
                </span>
              </div>
              {isOpen && (
                <>
                  {child.label.toLowerCase() === 'gui' && (
                    <>
                      {renderTitleScreenRow(child.depth + 1)}
                      {renderHudGuiRow(child.depth + 1)}
                      {renderFontStudioRow(child.depth + 1)}
                    </>
                  )}
                  {child.label.toLowerCase() === 'font' && renderFontStudioRow(child.depth + 1)}
                  {child.label.toLowerCase() === 'optifine' && renderExtensionsStudioRow(child.depth + 1)}
                  {(child.label.toLowerCase() === 'painting' || child.label.toLowerCase() === 'block') &&
                    renderPaintingStudioRow(child.depth + 1)}
                  {renderVirtualTree(child)}
                  {child.assets.slice(0, 120).map((a) => renderAssetRow(a, child.depth + 1))}
                </>
              )}
            </div>
          );
        })}
      </>
    );
  };

  const handleTagDrop = (targetIdx: number) => {
    if (dragTagIdx === null || dragTagIdx === targetIdx) return;
    const next = [...preferences.treeTagOrder];
    const [moved] = next.splice(dragTagIdx, 1);
    next.splice(targetIdx, 0, moved);
    setTreeTagOrder(next);
    setDragTagIdx(null);
  };

  const selectedTextures = Array.from(selectedPaths).filter((p) => p.toLowerCase().endsWith('.png'));
  const selectedAudio = Array.from(selectedPaths).filter((p) => p.toLowerCase().endsWith('.ogg'));
  const allSameCloneType =
    selectedPaths.size >= 2 &&
    (selectedTextures.length === selectedPaths.size || selectedAudio.length === selectedPaths.size);
  const allSelectedAudio = selectedPaths.size >= 2 && selectedAudio.length === selectedPaths.size;

  const renderListBody = (list: AssetEntry[]) => {
    if (navMode === 'explorer') {
      return renderFolderTree(buildFolderTree(list));
    }
    if (navMode === 'plain') {
      return (
        <>
          {list.slice(0, renderLimit).map((a) => renderAssetRow(a, 0))}
          {list.length > renderLimit && (
            <button
              type="button"
              onClick={() => setRenderLimit((n) => n + 200)}
              className="w-full h-7 text-[11px] text-[var(--accent)] hover:bg-[var(--bg-hover)] cursor-pointer"
            >
              Show more ({list.length - renderLimit} remaining)
            </button>
          )}
        </>
      );
    }
    if (navMode === 'tree') {
      return renderVirtualTree(buildDynamicTree(list, preferences.treeTagOrder));
    }
    if (navMode === 'subjects') {
      const groups = buildSubjectGroups(list);
      return (
        <>
          {groups.slice(0, renderLimit).map((g) => {
            const key = `subj:${g.subject}`;
            const isOpen = expanded.has(key);
            return (
              <div key={g.subject}>
                <div
                  onClick={() => toggleExpand(key)}
                  className="h-7 px-2 flex items-center justify-between gap-2 text-[11px] hover:bg-[var(--bg-hover)] cursor-pointer"
                >
                  <span className="flex items-center gap-1 min-w-0">
                    <PixelIcon
                      name={isOpen ? 'chevron-down' : 'chevron-right'}
                      size={16}
                      className="scale-75 text-[var(--text-muted)]"
                    />
                    <span className="truncate font-medium text-[var(--text-primary)]">{g.label}</span>
                  </span>
                  <span className="font-mono-tech text-[10px] text-[var(--text-muted)] shrink-0">
                    {g.completedCount}/{g.totalCount}
                  </span>
                </div>
                {isOpen && g.assets.map((a) => renderAssetRow(a, 1))}
              </div>
            );
          })}
        </>
      );
    }
    if (navMode === 'grid') {
      const texList = list.filter((a) => a.tags.mediaType === 'texture');
      const sz = preferences.gridSize;
      return (
        <div
          className="p-2 grid gap-1.5"
          style={{ gridTemplateColumns: `repeat(auto-fill, minmax(${sz + 10}px, 1fr))` }}
        >
          {texList.slice(0, renderLimit).map((a) => {
            const isActive = activePath === a.path;
            const fileName = a.path.split('/').pop()?.replace(/\.png$/i, '') ?? a.path;
            return (
              <button
                key={a.path}
                type="button"
                onClick={() => {
                  setBatchGradingActive(false);
                  setActivePath(a.path);
                }}
                title={a.path}
                className={`p-1 flex flex-col items-center gap-1 border rounded-[2px] cursor-pointer ${
                  isActive
                    ? 'bg-[var(--accent-muted)] border-[var(--accent)]'
                    : 'bg-[var(--bg-elevated)] border-[var(--border)] hover:border-[var(--border-strong)]'
                }`}
                style={{
                  borderLeftWidth: preferences.showStatusHighlights ? 2 : 1,
                  borderLeftColor: preferences.showStatusHighlights && !isActive ? STATUS_COLOR[a.status] : undefined,
                }}
              >
                <AssetPreviewChip asset={a} size={sz} />
                <span className="w-full truncate text-[9px] font-mono-tech text-[var(--text-muted)] text-center">
                  {fileName}
                </span>
              </button>
            );
          })}
        </div>
      );
    }
    return null;
  };

  return (
    <aside
      onContextMenu={(e) => e.preventDefault()}
      className="shrink-0 w-full h-full flex flex-col bg-[var(--bg-panel)] min-h-0"
      style={width ? { width } : undefined}
    >
      {/* 6 View Modes Strip */}
      <div className="h-8 px-1.5 shrink-0 flex items-center justify-between border-b border-[var(--border)] bg-[var(--bg-app)]">
        <div className="flex items-center gap-0.5">
          {VIEW_MODES.map((m) => (
            <ToolButton
              key={m.id}
              size="xs"
              variant="ghost"
              active={navMode === m.id}
              title={m.title}
              onClick={() => setNavMode(m.id)}
              className="w-6 px-0"
            >
              <PixelIcon name={m.icon} size={16} />
            </ToolButton>
          ))}
        </div>
        <div className="flex items-center gap-0.5">
          <ToolButton
            size="xs"
            variant="ghost"
            active={preferences.separateEdited}
            title="Separate Edited & Saved Resources"
            onClick={() => updatePreferences({ separateEdited: !preferences.separateEdited })}
            className="w-6 px-0"
          >
            <PixelIcon name="split" size={16} />
          </ToolButton>
          <ToolButton
            size="xs"
            variant="ghost"
            active={preferences.showStatusHighlights}
            title="Toggle Status Highlights"
            onClick={() => updatePreferences({ showStatusHighlights: !preferences.showStatusHighlights })}
            className="w-6 px-0"
          >
            <PixelIcon name="pin" size={16} />
          </ToolButton>
          <ToolButton
            size="xs"
            variant="ghost"
            active={showFilters}
            title="Filters"
            onClick={() => setShowFilters((v) => !v)}
            className="w-6 px-0"
          >
            <PixelIcon name="filter" size={16} />
          </ToolButton>
          {isDesktop && (
            <ToolButton
              size="xs"
              variant="ghost"
              title="Reload External Changes from Disk (Ctrl+R)"
              onClick={() => void reloadFromDisk()}
              className="w-6 px-0"
            >
              <PixelIcon name="refresh" size={16} />
            </ToolButton>
          )}
          <ToolButton
            size="xs"
            variant="ghost"
            title="Quick Tweaks — 1-Click Procedural Generators"
            onClick={() => setActiveModal('quick-tweaks')}
            className="w-6 px-0 text-[var(--accent)]"
          >
            <PixelIcon name="sparkles" size={16} />
          </ToolButton>
        </div>
      </div>

      {/* Search bar */}
      <div className="p-1.5 shrink-0 border-b border-[var(--border)] flex items-center gap-1">
        <div className="flex-1 flex items-center h-7 px-2 gap-1.5 bg-[var(--bg-canvas)] border border-[var(--border)] rounded-[2px] focus-within:border-[var(--accent)]">
          <PixelIcon name="search" size={16} className="text-[var(--text-muted)] scale-90" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter path or subject..."
            className="flex-1 min-w-0 bg-transparent text-[11px] outline-none placeholder:text-[var(--text-muted)]"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <PixelIcon name="close" size={16} className="scale-75" />
            </button>
          )}
        </div>
      </div>

      {/* Filter Drawer */}
      {showFilters && (
        <div className="p-2 shrink-0 border-b border-[var(--border)] bg-[var(--bg-elevated)] flex flex-col gap-2">
          <div className="flex items-center gap-1 flex-wrap">
            {(['all', 'vanilla', 'wip', 'completed', 'ignored'] as const).map((s) => (
              <ToolButton
                key={s}
                size="xs"
                active={statusFilter === s}
                onClick={() => setStatusFilter(s)}
              >
                {s}
              </ToolButton>
            ))}
          </div>
          <div className="flex items-center flex-wrap gap-3 text-[11px]">
            <label className="flex items-center gap-1 cursor-pointer text-[var(--text-secondary)]">
              <input
                type="checkbox"
                checked={onlyMismatch}
                onChange={(e) => setOnlyMismatch(e.target.checked)}
                className="accent-[var(--accent)]"
              />
              Res mismatch
            </label>
            <label className="flex items-center gap-1 cursor-pointer text-[var(--text-secondary)]">
              <input
                type="checkbox"
                checked={onlyAnimated}
                onChange={(e) => setOnlyAnimated(e.target.checked)}
                className="accent-[var(--accent)]"
              />
              Animated
            </label>
            <label className="flex items-center gap-1 cursor-pointer text-[var(--text-secondary)]">
              <input
                type="checkbox"
                checked={showRawPbr}
                onChange={(e) => setShowRawPbr(e.target.checked)}
                className="accent-[var(--accent)]"
              />
              Show raw _n/_s
            </label>
          </div>
        </div>
      )}

      {/* Draggable Priority Pills for Dynamic Tree View */}
      {navMode === 'tree' && (
        <div className="p-1.5 shrink-0 border-b border-[var(--border)] bg-[var(--bg-app)] flex items-center gap-1 flex-wrap">
          {preferences.treeTagOrder.map((tag, idx) => (
            <button
              key={tag}
              type="button"
              draggable
              onDragStart={() => setDragTagIdx(idx)}
              onDragOver={(e) => e.preventDefault()}
              onDrop={() => handleTagDrop(idx)}
              className="h-5 px-1.5 flex items-center gap-1 text-[10px] font-mono-tech bg-[var(--bg-elevated)] border border-[var(--border-strong)] rounded-[2px] cursor-grab active:cursor-grabbing hover:border-[var(--accent)]"
            >
              <PixelIcon name="drag" size={16} className="scale-75 text-[var(--text-muted)]" />
              {TAG_LABELS[tag]}
            </button>
          ))}
        </div>
      )}

      {/* Thumbnail size slider for Grid View */}
      {navMode === 'grid' && (
        <div className="px-2 py-1.5 shrink-0 border-b border-[var(--border)] bg-[var(--bg-app)] flex items-center gap-2">
          <span className="text-[10px] font-mono-tech text-[var(--text-muted)]">SIZE</span>
          <input
            type="range"
            min={32}
            max={128}
            step={8}
            value={preferences.gridSize}
            onChange={(e) => updatePreferences({ gridSize: Number(e.target.value) })}
            className="studio-slider flex-1"
          />
          <span className="font-mono-tech text-[10px] text-[var(--text-secondary)] w-8 text-right">
            {preferences.gridSize}px
          </span>
        </div>
      )}

      {/* Multi-select batch action bar */}
      {selectedPaths.size > 0 && (
        <div className="p-1.5 shrink-0 border-b border-[var(--border)] bg-[var(--accent-muted)] flex flex-col gap-1.5">
          <div className="flex items-center justify-between text-[10px] font-mono-tech">
            <span className="text-[var(--accent)] font-semibold">{selectedPaths.size} SELECTED</span>
            <button
              type="button"
              onClick={clearSelection}
              className="text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              Clear
            </button>
          </div>
          <div className="flex flex-wrap gap-1">
            <ToolButton
              size="xs"
              onClick={() => void setAssetStatuses(Array.from(selectedPaths), 'completed')}
            >
              Completed
            </ToolButton>
            <ToolButton
              size="xs"
              onClick={() => void setAssetStatuses(Array.from(selectedPaths), 'ignored')}
            >
              Ignore
            </ToolButton>
            <ToolButton
              size="xs"
              onClick={() => void resetAssetToVanilla(Array.from(selectedPaths))}
              title="Repair selected assets by restoring their untouched vanilla versions"
            >
              <PixelIcon name="refresh" size={16} />
              Repair (Vanilla)
            </ToolButton>
            {selectedTextures.length >= 2 && (
              <ToolButton
                size="xs"
                variant="primary"
                onClick={() => setBatchGradingActive(true)}
              >
                Batch Values
              </ToolButton>
            )}
            {allSameCloneType && (
              <ToolButton
                size="xs"
                onClick={() => setBatchCloneTargets(Array.from(selectedPaths))}
                title="Clone a single source file onto all selected files"
              >
                <PixelIcon name="copy" size={16} />
                Batch Clone...
              </ToolButton>
            )}
            {allSelectedAudio && (
              <ToolButton
                size="xs"
                variant="primary"
                onClick={() => setShowBatchMixer(true)}
                title="Mix gain, pitch, speed, FX & normalize across all selected audio files"
              >
                <PixelIcon name="sliders" size={16} />
                Batch Mixer
              </ToolButton>
            )}
          </div>
        </div>
      )}

      {/* Body */}
      <input
        ref={assetsFolderRef}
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
      {!soundIndexSummary && (
        <div className="px-2.5 py-2 shrink-0 bg-[var(--bg-elevated)] border-b border-[var(--border)] flex items-center justify-between gap-2">
          <span className="text-[10px] text-[var(--text-muted)] leading-tight">
            Vanilla sounds live in <span className="font-mono-tech">.minecraft/assets/</span>.
          </span>
          <ToolButton size="xs" onClick={() => assetsFolderRef.current?.click()} className="shrink-0">
            <PixelIcon name="volume" size={16} />
            Load
          </ToolButton>
        </div>
      )}
      <div className="flex-1 min-h-0 overflow-auto">
        {navMode !== 'issues' &&
          activeProject?.enabledCategories.includes('gui') &&
          (!query.trim() ||
            'title screen studio panorama logo splash buttons loading'.includes(
              query.trim().toLowerCase()
            )) &&
          renderTitleScreenRow(0, true)}
        {navMode !== 'issues' &&
          activeProject?.enabledCategories.includes('gui') &&
          (!query.trim() ||
            'hud gui studio hotbar hearts armor hunger xp boss bar container 9-slice dark mode'.includes(
              query.trim().toLowerCase()
            )) &&
          renderHudGuiRow(0, true)}
        {navMode !== 'issues' &&
          activeProject?.enabledCategories.includes('blocks') &&
          (!query.trim() ||
            'painting studio wall gallery back'.includes(query.trim().toLowerCase())) &&
          renderPaintingStudioRow(0, true)}
        {navMode === 'issues' ? (
          issues.length === 0 ? (
            <div className="p-4 text-center text-[11px] text-[var(--text-muted)]">
              No validation issues found.
            </div>
          ) : (
            <div className="divide-y divide-[var(--border)]">
              {issues.map((issue) => (
                <button
                  key={issue.id}
                  type="button"
                  onClick={() => {
                    setBatchGradingActive(false);
                    setActivePath(issue.path);
                  }}
                  className="w-full p-2 text-left hover:bg-[var(--bg-hover)] cursor-pointer"
                  style={{
                    borderLeft: `2px solid ${issue.severity === 'error' ? 'var(--danger)' : 'var(--warning)'}`,
                  }}
                >
                  <div className="font-mono-tech text-[10px] text-[var(--text-primary)] truncate">
                    {issue.path.split('/').pop()}
                  </div>
                  <div className="text-[10px] text-[var(--text-muted)] mt-0.5 leading-snug">
                    {issue.message}
                  </div>
                </button>
              ))}
            </div>
          )
        ) : filteredAssets.length === 0 ? (
          <div className="p-4 text-center text-[11px] text-[var(--text-muted)]">
            {assets.length === 0 ? 'No assets loaded.' : 'No matching assets.'}
          </div>
        ) : preferences.separateEdited ? (
          <div className="flex flex-col">
            <div className="sticky top-0 z-10 h-6 px-2 flex items-center justify-between bg-[var(--bg-elevated)] border-b border-[var(--border)] text-[10px] font-mono-tech uppercase text-[var(--accent)]">
              <span>Edited & Saved</span>
              <span>{editedAssets.length}</span>
            </div>
            {editedAssets.length > 0 ? (
              renderListBody(editedAssets)
            ) : (
              <div className="px-3 py-2 text-[10px] text-[var(--text-muted)]">No edited assets yet.</div>
            )}
            <div className="sticky top-0 z-10 h-6 px-2 flex items-center justify-between bg-[var(--bg-elevated)] border-y border-[var(--border)] text-[10px] font-mono-tech uppercase text-[var(--text-muted)]">
              <span>Vanilla / Remaining</span>
              <span>{remainingAssets.length}</span>
            </div>
            {renderListBody(remainingAssets)}
          </div>
        ) : (
          renderListBody(filteredAssets)
        )}
      </div>

      {/* Right-Click Context Menu */}
      {ctxMenu && (
        <ContextMenu
          x={ctxMenu.x}
          y={ctxMenu.y}
          onClose={() => setCtxMenu(null)}
          items={[
            {
              label: 'Open',
              icon: 'folder-open',
              action: () => {
                setBatchGradingActive(false);
                setActivePath(ctxMenu.asset.path);
              },
            },
            {
              label: 'Clone From Another File...',
              icon: 'copy',
              action: () => setCloneTargetPath(ctxMenu.asset.path),
            },
            ...(allSameCloneType && selectedPaths.has(ctxMenu.asset.path)
              ? [
                  {
                    label: `Batch Clone onto ${selectedPaths.size} Selected...`,
                    icon: 'copy' as const,
                    action: () => setBatchCloneTargets(Array.from(selectedPaths)),
                  },
                ]
              : []),
            ...(allSelectedAudio && selectedPaths.has(ctxMenu.asset.path)
              ? [
                  {
                    label: `Open Batch Audio Mixer (${selectedPaths.size})`,
                    icon: 'sliders' as const,
                    action: () => setShowBatchMixer(true),
                  },
                ]
              : []),
            ...(isDesktop
              ? [
                  { divider: true as const },
                  {
                    label: 'Open in Explorer',
                    icon: 'folder' as const,
                    action: () => void revealAssetInExplorer(ctxMenu.asset.path),
                  },
                  {
                    label: 'Reload from Disk',
                    icon: 'refresh' as const,
                    action: () => void reloadFromDisk(ctxMenu.asset.path),
                  },
                ]
              : []),
            { divider: true as const },
            {
              label: 'Mark Completed',
              icon: 'check',
              checked: ctxMenu.asset.status === 'completed',
              action: () => void setAssetStatuses([ctxMenu.asset.path], 'completed'),
            },
            {
              label: 'Mark WIP',
              checked: ctxMenu.asset.status === 'wip',
              action: () => void setAssetStatuses([ctxMenu.asset.path], 'wip'),
            },
            {
              label: 'Mark Ignored',
              checked: ctxMenu.asset.status === 'ignored',
              action: () => void setAssetStatuses([ctxMenu.asset.path], 'ignored'),
            },
            { divider: true as const },
            {
              label:
                ctxMenu.asset.tags.mediaType === 'texture'
                  ? 'Repair Texture (Restore Vanilla)'
                  : 'Restore Vanilla',
              icon: 'refresh',
              disabled: !ctxMenu.asset.edited,
              disabledReason: !ctxMenu.asset.edited ? 'Unedited' : undefined,
              action: () => void resetAssetToVanilla([ctxMenu.asset.path]),
            },
          ]}
        />
      )}

      {(cloneTargetPath || batchCloneTargets) && (
        <CloneAssetModal
          targetPath={batchCloneTargets ? batchCloneTargets[0] : cloneTargetPath!}
          onApply={handleNavCloneApply}
          onClose={() => {
            setCloneTargetPath(null);
            setBatchCloneTargets(null);
          }}
        />
      )}

      {showBatchMixer && (
        <BatchAudioMixerModal
          paths={Array.from(selectedPaths)}
          onClose={() => setShowBatchMixer(false)}
        />
      )}

      {dirDropState && (
        <DirectoryDropModal
          folderPath={dirDropState.folderPath}
          files={dirDropState.files}
          folderAssets={assets
            .map((a) => a.path)
            .filter((p) => {
              const dir = p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '';
              return dir.toLowerCase() === dirDropState.folderPath.toLowerCase();
            })}
          onClose={() => setDirDropState(null)}
        />
      )}
    </aside>
  );
};
