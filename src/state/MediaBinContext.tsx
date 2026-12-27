import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  clearMediaBinRecords,
  deleteMediaBinRecord,
  getAllMediaBinRecords,
  putMediaBinRecord,
  type StoredMediaBinRecord,
} from '../core/db';
import { getDesktopBridge } from '../core/desktopBridge';
import {
  MEDIA_BIN_SCOPE_KEY,
  clampSliceRange,
  classifyMediaKind,
  extractMediaMetadata,
  guessMediaMimeType,
  sliceWaveformPeaks,
  stripFileExtension,
  type MediaBinEditorAction,
  type MediaBinItem,
  type MediaBinScope,
} from '../core/mediaBin';
import { useProject } from './ProjectContext';
import { useWorkspaceLayout } from './WorkspaceLayoutContext';

interface DispatchOptions {
  mode?: 'default' | 'slice' | 'pixelize';
  inSec?: number;
  outSec?: number;
  targetPath?: string;
}

interface MediaBinContextValue {
  scope: MediaBinScope;
  setScope: (scope: MediaBinScope) => void;
  allItems: MediaBinItem[];
  scopedItems: MediaBinItem[];
  importing: boolean;
  totalBytesInScope: number;
  hasNativeRefsInScope: boolean;
  pendingEditorAction: MediaBinEditorAction | null;
  getItemById: (id: string) => MediaBinItem | undefined;
  importFiles: (files: File[], overrideScope?: MediaBinScope) => Promise<MediaBinItem[]>;
  importFromNativeDialog: () => Promise<MediaBinItem[]>;
  resolveItemBytes: (item: MediaBinItem) => Promise<ArrayBuffer | null>;
  resolveItemBlob: (item: MediaBinItem) => Promise<Blob | null>;
  relinkItem: (id: string) => Promise<void>;
  createSubClip: (
    parentId: string,
    inSec: number,
    outSec: number,
    name?: string
  ) => Promise<MediaBinItem | null>;
  updateItemMarkers: (
    id: string,
    inSec: number | undefined,
    outSec: number | undefined
  ) => Promise<void>;
  renameItem: (id: string, nextName: string) => Promise<void>;
  removeItem: (id: string) => Promise<void>;
  clearCurrentScope: () => Promise<void>;
  dispatchToActiveEditor: (itemId: string, opts?: DispatchOptions) => void;
  consumeEditorAction: (seq: number) => void;
  verifyNativeFiles: () => Promise<void>;
}

const MediaBinContext = createContext<MediaBinContextValue | null>(null);

function makeId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `mb_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

function toStoredRecord(item: MediaBinItem): StoredMediaBinRecord {
  return {
    id: item.id,
    scope: item.scope,
    projectId: item.projectId,
    name: item.name,
    originalFileName: item.originalFileName,
    kind: item.kind,
    mimeType: item.mimeType,
    sizeBytes: item.sizeBytes,
    width: item.width,
    height: item.height,
    durationSec: item.durationSec,
    thumbnailDataUrl: item.thumbnailDataUrl,
    waveformPeaks: item.waveformPeaks,
    blob: item.nativePath ? undefined : item.blob,
    nativePath: item.nativePath,
    parentId: item.parentId,
    inSec: item.inSec,
    outSec: item.outSec,
    createdAt: item.createdAt,
  };
}

function loadInitialScope(): MediaBinScope {
  if (typeof window === 'undefined') return 'project';
  try {
    const raw = window.localStorage.getItem(MEDIA_BIN_SCOPE_KEY);
    return raw === 'global' ? 'global' : 'project';
  } catch {
    return 'project';
  }
}

export const MediaBinProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { activeProject, pushToast } = useProject();
  const { setPanelBadge } = useWorkspaceLayout();

  const [scope, setScopeState] = useState<MediaBinScope>(loadInitialScope);
  const [allItems, setAllItems] = useState<MediaBinItem[]>([]);
  const [importing, setImporting] = useState(false);
  const [pendingEditorAction, setPendingEditorAction] = useState<MediaBinEditorAction | null>(null);
  const seqRef = useRef(0);

  const setScope = useCallback((next: MediaBinScope) => {
    setScopeState(next);
    try {
      window.localStorage.setItem(MEDIA_BIN_SCOPE_KEY, next);
    } catch {
      // ignore storage quota errors
    }
  }, []);

  // Load persisted records from dedicated IDB store (completely isolated from project edits/exports)
  useEffect(() => {
    let cancelled = false;
    void getAllMediaBinRecords()
      .then((rows) => {
        if (cancelled) return;
        setAllItems(rows.map((r) => ({ ...r, missing: false })));
      })
      .catch(() => {
        // ignore IDB load errors silently
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const currentProjectId = activeProject?.id ?? null;

  const scopedItems = useMemo(() => {
    if (scope === 'global') {
      return allItems.filter((i) => i.scope === 'global');
    }
    return allItems.filter((i) => i.scope === 'project' && i.projectId === currentProjectId);
  }, [allItems, scope, currentProjectId]);

  // Keep left dock tab badge in sync
  useEffect(() => {
    setPanelBadge('media-bin', scopedItems.length);
  }, [scopedItems.length, setPanelBadge]);

  const verifyNativeFiles = useCallback(async () => {
    const bridge = getDesktopBridge();
    if (!bridge?.statFile) return;
    const targets = allItems.filter((i) => Boolean(i.nativePath));
    if (targets.length === 0) return;

    const updates = new Map<string, { missing: boolean; sizeBytes?: number }>();
    await Promise.all(
      targets.map(async (item) => {
        if (!item.nativePath) return;
        try {
          const st = await bridge.statFile(item.nativePath);
          if (!st.exists && !item.missing) {
            updates.set(item.id, { missing: true });
          } else if (st.exists && (item.missing || st.sizeBytes !== item.sizeBytes)) {
            updates.set(item.id, { missing: false, sizeBytes: st.sizeBytes });
          }
        } catch {
          if (!item.missing) updates.set(item.id, { missing: true });
        }
      })
    );

    if (updates.size > 0) {
      setAllItems((prev) =>
        prev.map((item) => {
          const u = updates.get(item.id);
          if (!u) return item;
          return {
            ...item,
            missing: u.missing,
            sizeBytes: u.sizeBytes ?? item.sizeBytes,
          };
        })
      );
    }
  }, [allItems]);

  // Check native file existence on scope or project switch (Electron only)
  useEffect(() => {
    const bridge = getDesktopBridge();
    if (!bridge?.statFile) return;
    const nativeTargets = scopedItems.filter((i) => Boolean(i.nativePath));
    if (nativeTargets.length === 0) return;
    let cancelled = false;
    void (async () => {
      const updates = new Map<string, boolean>();
      await Promise.all(
        nativeTargets.map(async (item) => {
          if (!item.nativePath) return;
          try {
            const st = await bridge.statFile(item.nativePath);
            if (!st.exists !== Boolean(item.missing)) {
              updates.set(item.id, !st.exists);
            }
          } catch {
            if (!item.missing) updates.set(item.id, true);
          }
        })
      );
      if (cancelled || updates.size === 0) return;
      setAllItems((prev) =>
        prev.map((it) => (updates.has(it.id) ? { ...it, missing: updates.get(it.id) } : it))
      );
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scope, currentProjectId]);

  const getItemById = useCallback(
    (id: string) => allItems.find((i) => i.id === id),
    [allItems]
  );

  const importFiles = useCallback(
    async (files: File[], overrideScope?: MediaBinScope): Promise<MediaBinItem[]> => {
      if (files.length === 0) return [];
      const targetScope = overrideScope ?? scope;
      const targetProjectId = targetScope === 'global' ? null : currentProjectId;
      const bridge = getDesktopBridge();

      setImporting(true);
      const added: MediaBinItem[] = [];
      let skipped = 0;

      try {
        for (const f of files) {
          const kind = classifyMediaKind(f.name, f.type);
          if (!kind) {
            skipped += 1;
            continue;
          }
          const nativePath = bridge?.getPathForFile ? bridge.getPathForFile(f) : '';
          const mimeType = f.type || guessMediaMimeType(f.name);
          const meta =
            kind === 'audio' && nativePath && f.size > 40 * 1024 * 1024
              ? {}
              : await extractMediaMetadata(f, f.name, kind);

          const item: MediaBinItem = {
            id: makeId(),
            scope: targetScope,
            projectId: targetProjectId,
            name: stripFileExtension(f.name) || f.name,
            originalFileName: f.name,
            kind,
            mimeType,
            sizeBytes: f.size,
            ...meta,
            blob: nativePath ? undefined : f,
            nativePath: nativePath || undefined,
            missing: false,
            createdAt: Date.now(),
          };
          await putMediaBinRecord(toStoredRecord(item));
          added.push(item);
        }

        if (added.length > 0) {
          setAllItems((prev) => [...added.reverse(), ...prev]);
          pushToast(
            added.length === 1
              ? `Added "${added[0].name}" to Media Bin.`
              : `Added ${added.length} files to Media Bin.`,
            'success'
          );
        }
        if (skipped > 0) {
          pushToast(`Skipped ${skipped} unsupported file${skipped === 1 ? '' : 's'}.`, 'warning');
        }
      } catch (err) {
        pushToast(
          err instanceof Error ? err.message : 'Failed to import media into Media Bin.',
          'error'
        );
      } finally {
        setImporting(false);
      }
      return added;
    },
    [scope, currentProjectId, pushToast]
  );

  const importFromNativeDialog = useCallback(async (): Promise<MediaBinItem[]> => {
    const bridge = getDesktopBridge();
    if (!bridge?.pickMediaFilesDialog) return [];
    const picks = await bridge.pickMediaFilesDialog();
    if (picks.length === 0) return [];

    const targetProjectId = scope === 'global' ? null : currentProjectId;
    setImporting(true);
    const added: MediaBinItem[] = [];

    try {
      for (const pick of picks) {
        const kind = classifyMediaKind(pick.name);
        if (!kind) continue;
        const mimeType = guessMediaMimeType(pick.name);
        let meta = {};
        // Transiently inspect bytes only when <= 30 MB to prevent RAM spikes on huge videos
        if (pick.sizeBytes <= 30 * 1024 * 1024) {
          try {
            const bytes = await bridge.readFileBytes(pick.fullPath);
            const tmpBlob = new Blob([bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer], {
              type: mimeType,
            });
            meta = await extractMediaMetadata(tmpBlob, pick.name, kind);
          } catch {
            meta = {};
          }
        }
        const item: MediaBinItem = {
          id: makeId(),
          scope,
          projectId: targetProjectId,
          name: stripFileExtension(pick.name) || pick.name,
          originalFileName: pick.name,
          kind,
          mimeType,
          sizeBytes: pick.sizeBytes,
          ...meta,
          nativePath: pick.fullPath,
          blob: undefined,
          missing: false,
          createdAt: Date.now(),
        };
        await putMediaBinRecord(toStoredRecord(item));
        added.push(item);
      }
      if (added.length > 0) {
        setAllItems((prev) => [...added.reverse(), ...prev]);
        pushToast(
          added.length === 1
            ? `Linked "${added[0].name}" in Media Bin.`
            : `Linked ${added.length} files in Media Bin.`,
          'success'
        );
      }
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : 'Failed to link native media files.',
        'error'
      );
    } finally {
      setImporting(false);
    }
    return added;
  }, [scope, currentProjectId, pushToast]);

  const resolveItemBytes = useCallback(
    async (item: MediaBinItem): Promise<ArrayBuffer | null> => {
      if (item.nativePath) {
        const bridge = getDesktopBridge();
        if (!bridge?.readFileBytes) {
          pushToast('Native file references require the Windows desktop app.', 'error');
          return null;
        }
        try {
          const u8 = await bridge.readFileBytes(item.nativePath);
          return u8.buffer.slice(u8.byteOffset, u8.byteOffset + u8.byteLength) as ArrayBuffer;
        } catch {
          setAllItems((prev) =>
            prev.map((i) => (i.id === item.id ? { ...i, missing: true } : i))
          );
          pushToast(`File not found on disk: ${item.originalFileName}. Use Relink to locate it.`, 'error');
          return null;
        }
      }
      if (item.blob) {
        return item.blob.arrayBuffer();
      }
      return null;
    },
    [pushToast]
  );

  const resolveItemBlob = useCallback(
    async (item: MediaBinItem): Promise<Blob | null> => {
      if (!item.nativePath && item.blob) return item.blob;
      const bytes = await resolveItemBytes(item);
      if (!bytes) return null;
      return new Blob([bytes], { type: item.mimeType || guessMediaMimeType(item.originalFileName) });
    },
    [resolveItemBytes]
  );

  const relinkItem = useCallback(
    async (id: string) => {
      const bridge = getDesktopBridge();
      const target = allItems.find((i) => i.id === id);
      if (!bridge?.relinkMediaFileDialog || !target) return;
      const picked = await bridge.relinkMediaFileDialog(target.originalFileName);
      if (!picked) return;
      const mimeType = guessMediaMimeType(picked.name);
      const kind = classifyMediaKind(picked.name) ?? target.kind;
      let meta = {};
      if (picked.sizeBytes <= 30 * 1024 * 1024) {
        try {
          const bytes = await bridge.readFileBytes(picked.fullPath);
          const tmpBlob = new Blob([bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer], {
            type: mimeType,
          });
          meta = await extractMediaMetadata(tmpBlob, picked.name, kind);
        } catch {
          meta = {};
        }
      }
      const updated: MediaBinItem = {
        ...target,
        originalFileName: picked.name,
        kind,
        mimeType,
        sizeBytes: picked.sizeBytes,
        nativePath: picked.fullPath,
        missing: false,
        ...meta,
      };
      await putMediaBinRecord(toStoredRecord(updated));
      setAllItems((prev) => prev.map((i) => (i.id === id ? updated : i)));
      pushToast(`Relinked "${updated.name}".`, 'success');
    },
    [allItems, pushToast]
  );

  const createSubClip = useCallback(
    async (
      parentId: string,
      inSec: number,
      outSec: number,
      customName?: string
    ): Promise<MediaBinItem | null> => {
      const parent = allItems.find((i) => i.id === parentId);
      if (!parent || (parent.kind !== 'audio' && parent.kind !== 'video')) return null;
      const total = parent.durationSec ?? outSec;
      const clamped = clampSliceRange(inSec, outSec, Math.max(total, outSec));
      const clipDuration = Math.max(0.05, Number((clamped.outSec - clamped.inSec).toFixed(3)));
      const childCount = allItems.filter((i) => i.parentId === parent.id).length;
      const child: MediaBinItem = {
        id: makeId(),
        scope: parent.scope,
        projectId: parent.projectId,
        name: customName?.trim() || `${parent.name} · Clip ${childCount + 1}`,
        originalFileName: parent.originalFileName,
        kind: parent.kind,
        mimeType: parent.mimeType,
        sizeBytes: parent.sizeBytes,
        width: parent.width,
        height: parent.height,
        durationSec: clipDuration,
        thumbnailDataUrl: parent.thumbnailDataUrl,
        waveformPeaks: sliceWaveformPeaks(parent.waveformPeaks, total, clamped.inSec, clamped.outSec),
        blob: parent.nativePath ? undefined : parent.blob,
        nativePath: parent.nativePath,
        missing: parent.missing,
        parentId: parent.parentId ?? parent.id,
        inSec: (parent.parentId ? parent.inSec ?? 0 : 0) + clamped.inSec,
        outSec: (parent.parentId ? parent.inSec ?? 0 : 0) + clamped.outSec,
        createdAt: Date.now(),
      };
      await putMediaBinRecord(toStoredRecord(child));
      setAllItems((prev) => [child, ...prev]);
      pushToast(`Saved sub-clip "${child.name}".`, 'success');
      return child;
    },
    [allItems, pushToast]
  );

  const updateItemMarkers = useCallback(
    async (id: string, inSec: number | undefined, outSec: number | undefined) => {
      let nextRec: MediaBinItem | null = null;
      setAllItems((prev) =>
        prev.map((item) => {
          if (item.id !== id) return item;
          nextRec = { ...item, inSec, outSec };
          return nextRec;
        })
      );
      if (nextRec) {
        await putMediaBinRecord(toStoredRecord(nextRec)).catch(() => undefined);
      }
    },
    []
  );

  const renameItem = useCallback(async (id: string, nextName: string) => {
    const trimmed = nextName.trim();
    if (!trimmed) return;
    let updated: MediaBinItem | null = null;
    setAllItems((prev) =>
      prev.map((item) => {
        if (item.id !== id) return item;
        updated = { ...item, name: trimmed };
        return updated;
      })
    );
    if (updated) {
      await putMediaBinRecord(toStoredRecord(updated)).catch(() => undefined);
    }
  }, []);

  const removeItem = useCallback(async (id: string) => {
    setAllItems((prev) => prev.filter((item) => item.id !== id));
    await deleteMediaBinRecord(id).catch(() => undefined);
  }, []);

  const clearCurrentScope = useCallback(async () => {
    await clearMediaBinRecords(scope, currentProjectId);
    setAllItems((prev) =>
      prev.filter((item) => {
        if (scope === 'global') return item.scope !== 'global';
        return !(item.scope === 'project' && item.projectId === currentProjectId);
      })
    );
    pushToast(
      scope === 'global' ? 'Cleared Global Media Bin.' : 'Cleared Project Media Bin.',
      'info'
    );
  }, [scope, currentProjectId, pushToast]);

  const dispatchToActiveEditor = useCallback((itemId: string, opts?: DispatchOptions) => {
    seqRef.current += 1;
    setPendingEditorAction({
      seq: seqRef.current,
      itemId,
      mode: opts?.mode ?? 'default',
      inSec: opts?.inSec,
      outSec: opts?.outSec,
      targetPath: opts?.targetPath,
    });
  }, []);

  const consumeEditorAction = useCallback((seq: number) => {
    setPendingEditorAction((prev) => (prev && prev.seq === seq ? null : prev));
  }, []);

  const totalBytesInScope = useMemo(
    () =>
      scopedItems.reduce((sum, item) => {
        if (item.parentId) return sum; // Don't double-count sub-clip parent references
        return sum + (item.nativePath ? 0 : item.sizeBytes);
      }, 0),
    [scopedItems]
  );

  const hasNativeRefsInScope = useMemo(
    () => scopedItems.some((item) => Boolean(item.nativePath)),
    [scopedItems]
  );

  const value = useMemo<MediaBinContextValue>(
    () => ({
      scope,
      setScope,
      allItems,
      scopedItems,
      importing,
      totalBytesInScope,
      hasNativeRefsInScope,
      pendingEditorAction,
      getItemById,
      importFiles,
      importFromNativeDialog,
      resolveItemBytes,
      resolveItemBlob,
      relinkItem,
      createSubClip,
      updateItemMarkers,
      renameItem,
      removeItem,
      clearCurrentScope,
      dispatchToActiveEditor,
      consumeEditorAction,
      verifyNativeFiles,
    }),
    [
      scope,
      setScope,
      allItems,
      scopedItems,
      importing,
      totalBytesInScope,
      hasNativeRefsInScope,
      pendingEditorAction,
      getItemById,
      importFiles,
      importFromNativeDialog,
      resolveItemBytes,
      resolveItemBlob,
      relinkItem,
      createSubClip,
      updateItemMarkers,
      renameItem,
      removeItem,
      clearCurrentScope,
      dispatchToActiveEditor,
      consumeEditorAction,
      verifyNativeFiles,
    ]
  );

  return <MediaBinContext.Provider value={value}>{children}</MediaBinContext.Provider>;
};

export function useMediaBin(): MediaBinContextValue {
  const ctx = useContext(MediaBinContext);
  if (!ctx) throw new Error('useMediaBin must be used inside MediaBinProvider');
  return ctx;
}
