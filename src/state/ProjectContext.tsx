import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type {
  AssetCategory,
  AssetEntry,
  AssetStatus,
  JarRecord,
  NavViewMode,
  PreferencesState,
  ProjectConfig,
  StatusBarTelemetry,
  StorageMode,
  StoredBinary,
  TreeTagKey,
  ValidationIssue,
} from '../core/types';
import { DEFAULT_PREFERENCES } from '../core/types';
import {
  deleteJar as dbDeleteJar,
  deleteProject as dbDeleteProject,
  deleteProjectEdit as dbDeleteProjectEdit,
  getAllJars,
  getAllProjects,
  getJarAsset,
  getJarAssetIndex,
  getPreferences,
  getProjectEdits,
  putProject,
  putProjectEdit,
  putProjectEditsBatch,
  savePreferences,
  type AssetIndexEntry,
} from '../core/db';
import {
  detectStorageMode,
  loadAssetIndexFromDirHandle,
  pickMinecraftDirectory,
  readAssetObjectFromDirHandle,
  scanDirectoryHandleForJars,
  syncDeltaToResourcePacksDir,
} from '../core/fileAdapter';
import {
  loadSoundIndexFromFileList,
  parseMinecraftAssetIndexJson,
  type SoundIndexEntry,
  type SoundIndexSummary,
} from '../core/assetIndexLoader';
import { getDesktopBridge, type NativeJarEntry, type UpdaterStatus } from '../core/desktopBridge';
import { loadJarFile, base64ToArrayBuffer, mimeFromPath, readPngDimensions, type LoadProgress, type LoadedPackData } from '../core/jarLoader';
import { buildPackMcmeta } from '../core/minecraftVersions';
import { computeDeltaSyncPlan, loadPushSnapshot, savePushSnapshot } from '../core/deltaSync';
import { classifyAssetPath } from '../core/assetMeta';
import { assetPathToSoundId, inspectOggBuffer, isSoundReferencedInSoundsJson } from '../core/oggInspector';
import { decodeMediaToAudioBuffer } from '../core/mediaAudioExtractor';
import { renderMultiTrackAndEncodeOgg } from '../components/editors/audio/oggEncoder';
import { createDefaultFxRack, shouldDefaultMonoForPath } from '../components/editors/audio/studioTypes';
import type { HelpSectionId } from '../core/helpData';
import { validateAssets } from '../core/validation';
import {
  exportMinecraftResourcePack,
  loadPackItUpDelta,
  savePackItUpDelta,
  type ExportPackOptions,
} from '../core/projectArchive';
import type { PngOptimizationSummary } from '../core/pngOptimizer';

export type ModalId =
  | null
  | 'new-wizard'
  | 'project-settings'
  | 'preferences'
  | 'roadmap'
  | 'credits'
  | 'windows-download'
  | 'shortcuts'
  | 'live-reload-guide'
  | 'help-center'
  | 'pack-merger'
  | 'version-upgrader'
  | 'quick-tweaks'
  | 'export-pack'
  | 'changelog'
  | 'showcase-studio';

export interface BatchEditUpdate {
  path: string;
  data: ArrayBuffer | string;
  mimeType?: string;
  markStatus?: AssetStatus;
}

export interface LastBatchUndoInfo {
  label: string;
  count: number;
}

export interface ActiveEditorGuard {
  path: string;
  isDirty: boolean;
  save: () => Promise<boolean>;
}

export interface PendingUnsavedPrompt {
  filePath: string;
  targetLabel: string;
  isWindowClose: boolean;
}

export interface ToastMessage {
  id: string;
  text: string;
  kind: 'info' | 'success' | 'error' | 'warning';
}

interface ProjectContextValue {
  // Environment
  storageMode: StorageMode;
  isDesktop: boolean;
  appVersion: string;
  webRoute: 'landing' | 'app';
  navigateToApp: () => void;
  navigateToLanding: () => void;
  minecraftDirHandle: FileSystemDirectoryHandle | null;
  connectMinecraftFolder: () => Promise<File[]>;
  nativeMinecraftPath: string | null;
  nativeMinecraftExists: boolean;
  nativeDetectedJars: NativeJarEntry[];
  browseNativeMinecraftDir: () => Promise<void>;
  importNativeJar: (jar: NativeJarEntry) => Promise<JarRecord | null>;
  openPackItUpNative: () => Promise<void>;
  openResourcePacksInExplorer: () => Promise<void>;

  // Desktop Auto-Updater (strictly null in browser mode)
  updaterStatus: UpdaterStatus | null;
  showRestartPrompt: boolean;
  dismissRestartPrompt: () => void;
  openRestartPrompt: () => void;
  checkForUpdates: () => Promise<void>;
  downloadUpdate: () => Promise<void>;
  restartToApplyUpdate: () => Promise<void>;
  setAutoUpdateEnabled: (enabled: boolean) => Promise<void>;
  hasUnsavedChanges: boolean;

  // Cached JARs & projects
  jars: JarRecord[];
  projects: ProjectConfig[];
  refreshLibrary: () => Promise<void>;
  importJar: (file: File) => Promise<JarRecord | null>;
  removeJar: (jarId: string) => Promise<void>;
  jarLoadProgress: LoadProgress | null;
  clearJarProgress: () => void;

  // Lazy Minecraft Asset Index sounds (outside .jar)
  soundIndexSummary: SoundIndexSummary | null;
  loadVanillaSoundsFromFolder: (files: FileList | File[], explicitIndexId?: string) => Promise<number>;
  selectVanillaSoundIndex: (indexId: string) => Promise<void>;
  refreshNativeSounds: (versionName?: string, explicitIndexId?: string) => Promise<void>;

  // Active session
  screen: 'launcher' | 'workspace';
  activeProject: ProjectConfig | null;
  assets: AssetEntry[];
  allAssetsCount: number;
  editsMap: Map<string, StoredBinary>;
  activePath: string | null;
  setActivePath: (path: string | null) => void;
  selectedPaths: Set<string>;
  toggleSelectPath: (path: string, additive?: boolean) => void;
  setSelectedPaths: (paths: Set<string>) => void;
  clearSelection: () => void;
  batchGradingActive: boolean;
  setBatchGradingActive: (active: boolean) => void;

  // Navigation & UI
  navMode: NavViewMode;
  setNavMode: (mode: NavViewMode) => void;
  activeModal: ModalId;
  setActiveModal: (modal: ModalId) => void;
  helpSection: HelpSectionId;
  setHelpSection: (section: HelpSectionId) => void;
  openHelpCenter: (section?: HelpSectionId) => void;
  preferences: PreferencesState;
  updatePreferences: (patch: Partial<PreferencesState>) => void;
  setTreeTagOrder: (order: TreeTagKey[]) => void;

  // Status telemetry & toasts
  telemetry: StatusBarTelemetry;
  updateTelemetry: (patch: Partial<StatusBarTelemetry>) => void;
  toasts: ToastMessage[];
  pushToast: (text: string, kind?: ToastMessage['kind']) => void;
  dismissToast: (id: string) => void;

  // Project CRUD
  createProject: (config: ProjectConfig, initialPack?: LoadedPackData | null) => Promise<void>;
  openProject: (projectId: string) => Promise<void>;
  duplicateProject: (projectId: string) => Promise<void>;
  removeProject: (projectId: string) => Promise<void>;
  updateActiveProject: (patch: Partial<ProjectConfig>) => Promise<void>;
  closeToLauncher: () => void;

  // Asset read/write/status
  readAssetData: (path: string) => Promise<StoredBinary | null>;
  readVanillaAssetData: (path: string) => Promise<StoredBinary | null>;
  saveAssetEdit: (path: string, data: ArrayBuffer | string, options?: { markStatus?: AssetStatus; mimeType?: string }) => Promise<void>;
  applyBatchEdits: (
    updates: BatchEditUpdate[],
    deletions?: string[],
    label?: string
  ) => Promise<{ added: number; overwritten: number; deleted: number }>;
  lastBatchUndo: LastBatchUndoInfo | null;
  undoLastBatchEdit: () => Promise<void>;
  resetAssetToVanilla: (paths: string[]) => Promise<void>;
  setAssetStatuses: (paths: string[], status: AssetStatus) => Promise<void>;

  // Archive, Export & Live Reload
  openPackItUpFile: (file: File) => Promise<void>;
  saveDeltaProject: () => Promise<void>;
  exportResourcePack: () => Promise<void>;
  exportResourcePackWithOptions: (options?: ExportPackOptions) => Promise<{
    method: 'native' | 'fsa' | 'download';
    location: string;
    fileCount: number;
    optimizationSummary?: PngOptimizationSummary;
  } | null>;
  pushToGame: (options?: { forceFull?: boolean }) => Promise<void>;
  pushingToGame: boolean;
  lastPushSummary: string | null;
  reloadVersion: number;
  externalChangedPaths: string[];
  dismissExternalChanges: () => void;
  revealAssetInExplorer: (assetPath: string) => Promise<void>;
  reloadFromDisk: (singlePath?: string) => Promise<void>;
  fixAndReencodeOgg: (assetPath: string) => Promise<boolean>;
  linkSoundInSoundsJson: (assetPath: string, eventName: string, replaceVanilla?: boolean) => Promise<boolean>;
  openExternalPackAsProject: (pack: LoadedPackData, mode: 'existing-overwrite' | 'existing-copy', jarId: string | null) => Promise<void>;

  // Validation & progress
  issues: ValidationIssue[];
  setMigrationIssues: (issues: ValidationIssue[]) => void;
  progressStats: { total: number; completed: number; wip: number; ignored: number; vanilla: number; percent: number };
  refreshTextValidation: (path: string, raw: string) => void;

  // Global undo/redo & unsaved-changes guard registered by active editor
  registerUndoRedo: (handlers: { undo?: () => void; redo?: () => void }) => void;
  triggerUndo: () => void;
  triggerRedo: () => void;
  registerActiveEditorGuard: (guard: ActiveEditorGuard | null) => void;
  hasActiveEditorDirty: boolean;
  pendingUnsavedPrompt: PendingUnsavedPrompt | null;
  unsavedPromptSaving: boolean;
  resolveUnsavedPrompt: (choice: 'save' | 'discard' | 'cancel') => Promise<void>;
}

const ProjectContext = createContext<ProjectContextValue | null>(null);

export const ProjectProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [storageMode] = useState<StorageMode>(() => detectStorageMode());
  const isDesktop = storageMode === 'native-windows';
  const [appVersion, setAppVersion] = useState('1.1.6');
  const [webRoute, setWebRoute] = useState<'landing' | 'app'>(() => {
    if (typeof window === 'undefined') return 'landing';
    if (detectStorageMode() === 'native-windows') return 'app';
    return window.location.pathname.startsWith('/app') ? 'app' : 'landing';
  });
  const [minecraftDirHandle, setMinecraftDirHandle] = useState<FileSystemDirectoryHandle | null>(null);
  const [nativeMinecraftPath, setNativeMinecraftPath] = useState<string | null>(null);
  const [nativeMinecraftExists, setNativeMinecraftExists] = useState(false);
  const [nativeDetectedJars, setNativeDetectedJars] = useState<NativeJarEntry[]>([]);

  const [jars, setJars] = useState<JarRecord[]>([]);
  const [projects, setProjects] = useState<ProjectConfig[]>([]);
  const [jarLoadProgress, setJarLoadProgress] = useState<LoadProgress | null>(null);

  const [screen, setScreen] = useState<'launcher' | 'workspace'>('launcher');
  const [activeProject, setActiveProject] = useState<ProjectConfig | null>(null);
  const [jarIndex, setJarIndex] = useState<AssetIndexEntry[]>([]);
  const [soundIndexSummary, setSoundIndexSummary] = useState<SoundIndexSummary | null>(null);
  const universalSoundFilesRef = useRef<Map<string, File>>(new Map());
  const universalIndexFilesRef = useRef<Map<string, File>>(new Map());
  const soundObjectCacheRef = useRef<Map<string, ArrayBuffer>>(new Map());
  const [editsMap, setEditsMap] = useState<Map<string, StoredBinary>>(new Map());
  const [textCache, setTextCache] = useState<Map<string, string>>(new Map());

  const [activePath, setActivePathRaw] = useState<string | null>(null);
  const activePathRef = useRef<string | null>(null);
  activePathRef.current = activePath;
  const [selectedPaths, setSelectedPaths] = useState<Set<string>>(new Set());
  const [batchGradingActive, setBatchGradingActive] = useState(false);
  const [migrationIssues, setMigrationIssues] = useState<ValidationIssue[]>([]);
  const [lastBatchUndo, setLastBatchUndo] = useState<LastBatchUndoInfo | null>(null);
  const lastBatchUndoFnRef = useRef<(() => Promise<void>) | null>(null);

  const [navMode, setNavMode] = useState<NavViewMode>('explorer');
  const [activeModal, setActiveModal] = useState<ModalId>(null);
  const [helpSection, setHelpSection] = useState<HelpSectionId>('quick-start');
  const openHelpCenter = useCallback((section?: HelpSectionId) => {
    if (section) setHelpSection(section);
    setActiveModal('help-center');
  }, []);
  const [preferences, setPreferences] = useState<PreferencesState>(() => {
    try {
      const raw = typeof window !== 'undefined' ? window.localStorage.getItem('packitup:ui-display:v1') : null;
      if (!raw) return DEFAULT_PREFERENCES;
      const parsed = JSON.parse(raw) as Partial<PreferencesState>;
      const uiScale =
        typeof parsed.uiScale === 'number' && Number.isFinite(parsed.uiScale)
          ? Math.max(80, Math.min(150, Math.round(parsed.uiScale)))
          : DEFAULT_PREFERENCES.uiScale;
      const fontSize =
        parsed.fontSize === 'compact' ||
        parsed.fontSize === 'default' ||
        parsed.fontSize === 'large' ||
        parsed.fontSize === 'xlarge'
          ? parsed.fontSize
          : DEFAULT_PREFERENCES.fontSize;
      return { ...DEFAULT_PREFERENCES, uiScale, fontSize };
    } catch {
      return DEFAULT_PREFERENCES;
    }
  });

  const [telemetry, setTelemetry] = useState<StatusBarTelemetry>({
    cursorX: null,
    cursorY: null,
    zoom: null,
    resolution: null,
  });
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [pushingToGame, setPushingToGame] = useState(false);
  const [lastPushSummary, setLastPushSummary] = useState<string | null>(null);
  const [reloadVersion, setReloadVersion] = useState(0);
  const [externalChangedPaths, setExternalChangedPaths] = useState<string[]>([]);
  const reloadFromDiskRef = useRef<(() => Promise<void>) | null>(null);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [updaterStatus, setUpdaterStatus] = useState<UpdaterStatus | null>(null);
  const [showRestartPrompt, setShowRestartPrompt] = useState(false);
  const prevUpdaterStateRef = useRef<string | null>(null);

  const undoRedoRef = useRef<{ undo?: () => void; redo?: () => void }>({});
  const pendingDeletesRef = useRef<Set<string>>(new Set());
  const activeEditorGuardRef = useRef<ActiveEditorGuard | null>(null);
  const [hasActiveEditorDirty, setHasActiveEditorDirty] = useState(false);
  const [pendingUnsavedPrompt, setPendingUnsavedPrompt] = useState<PendingUnsavedPrompt | null>(null);
  const [unsavedPromptSaving, setUnsavedPromptSaving] = useState(false);
  const pendingNavRef = useRef<{
    guard: ActiveEditorGuard;
    onProceed: () => void | Promise<void>;
    onCancel?: () => void;
  } | null>(null);

  const registerActiveEditorGuard = useCallback((guard: ActiveEditorGuard | null) => {
    activeEditorGuardRef.current = guard;
    const dirty = Boolean(guard?.isDirty);
    setHasActiveEditorDirty((prev) => (prev === dirty ? prev : dirty));
  }, []);

  const requestSafeNavigation = useCallback(
    (
      targetLabel: string,
      onProceed: () => void | Promise<void>,
      options?: { isWindowClose?: boolean; onCancel?: () => void }
    ) => {
      const guard = activeEditorGuardRef.current;
      if (!guard || !guard.isDirty) {
        void onProceed();
        return;
      }
      pendingNavRef.current = {
        guard,
        onProceed,
        onCancel: options?.onCancel,
      };
      setPendingUnsavedPrompt({
        filePath: guard.path,
        targetLabel,
        isWindowClose: Boolean(options?.isWindowClose),
      });
    },
    []
  );

  const resolveUnsavedPrompt = useCallback(
    async (choice: 'save' | 'discard' | 'cancel') => {
      const pending = pendingNavRef.current;
      if (!pending) {
        setPendingUnsavedPrompt(null);
        return;
      }

      if (choice === 'cancel') {
        pendingNavRef.current = null;
        setPendingUnsavedPrompt(null);
        pending.onCancel?.();
        return;
      }

      if (choice === 'discard') {
        pendingNavRef.current = null;
        activeEditorGuardRef.current = null;
        setHasActiveEditorDirty(false);
        setPendingUnsavedPrompt(null);
        await pending.onProceed();
        return;
      }

      setUnsavedPromptSaving(true);
      try {
        const saved = await pending.guard.save();
        if (!saved) {
          setUnsavedPromptSaving(false);
          return;
        }
        pendingNavRef.current = null;
        activeEditorGuardRef.current = null;
        setHasActiveEditorDirty(false);
        setPendingUnsavedPrompt(null);
        await pending.onProceed();
      } finally {
        setUnsavedPromptSaving(false);
      }
    },
    []
  );

  const setActivePath = useCallback(
    (nextPath: string | null) => {
      if (nextPath === activePathRef.current) return;
      requestSafeNavigation(nextPath ? 'switch files' : 'close this file', () => {
        setActivePathRaw(nextPath);
      });
    },
    [requestSafeNavigation]
  );

  // Warn browser tab close / reload when active editor has unsaved changes
  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (activeEditorGuardRef.current?.isDirty) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, []);

  // Intercept Electron native window close when active editor has unsaved changes
  useEffect(() => {
    const bridge = getDesktopBridge();
    if (!bridge?.onConfirmClose) return;
    return bridge.onConfirmClose(() => {
      if (!activeEditorGuardRef.current?.isDirty) {
        void bridge.respondConfirmClose(true);
        return;
      }
      requestSafeNavigation(
        'exit PackItUp',
        () => bridge.respondConfirmClose(true),
        {
          isWindowClose: true,
          onCancel: () => void bridge.respondConfirmClose(false),
        }
      );
    });
  }, [requestSafeNavigation]);

  const pushToast = useCallback((text: string, kind: ToastMessage['kind'] = 'info') => {
    const id = `t_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev.slice(-3), { id, text, kind }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3600);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  // Apply theme & custom accent (+ sync Electron Windows titlebar overlay)
  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute('data-theme', preferences.theme);
    if (preferences.customAccent) {
      root.style.setProperty('--accent', preferences.customAccent);
      root.style.setProperty('--accent-hover', preferences.customAccent);
      root.style.setProperty('--accent-muted', `${preferences.customAccent}29`);
    } else {
      root.style.removeProperty('--accent');
      root.style.removeProperty('--accent-hover');
      root.style.removeProperty('--accent-muted');
    }

    const bridge = getDesktopBridge();
    if (bridge) {
      const themeChrome: Record<string, { bg: string; sym: string }> = {
        'midnight-studio': { bg: '#121214', sym: '#a1a1aa' },
        'obsidian-slate': { bg: '#0f1115', sym: '#9aa6b8' },
        'creeper-moss': { bg: '#101411', sym: '#9fb0a3' },
        'high-contrast-light': { bg: '#e7e7ea', sym: '#111114' },
      };
      const c = themeChrome[preferences.theme] ?? themeChrome['midnight-studio'];
      void bridge.setTitleBarTheme(c.bg, c.sym);
    }
  }, [preferences.theme, preferences.customAccent]);

  // Apply independent UI Scale (Electron zoomFactor / Web rem scaling) & Font Size
  useEffect(() => {
    const root = document.documentElement;
    const clampedScale = Math.max(80, Math.min(150, Math.round(preferences.uiScale || 100)));
    root.setAttribute('data-font-size', preferences.fontSize || 'default');
    const bridge = getDesktopBridge();
    if (bridge?.setZoomFactor) {
      bridge.setZoomFactor(clampedScale / 100);
      root.style.fontSize = '';
    } else {
      root.style.fontSize = `${(16 * clampedScale) / 100}px`;
    }
    try {
      window.localStorage.setItem(
        'packitup:ui-display:v1',
        JSON.stringify({ uiScale: clampedScale, fontSize: preferences.fontSize || 'default' })
      );
    } catch {
      // ignore storage quota errors
    }
  }, [preferences.uiScale, preferences.fontSize]);

  // Sync browser popstate routing (/ vs /app)
  useEffect(() => {
    if (isDesktop) return;
    const onPop = () => {
      setWebRoute(window.location.pathname.startsWith('/app') ? 'app' : 'landing');
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [isDesktop]);

  const navigateToApp = useCallback(() => {
    if (isDesktop) return;
    setWebRoute('app');
    if (typeof window !== 'undefined' && !window.location.pathname.startsWith('/app')) {
      window.history.pushState({}, '', '/app');
    }
    window.scrollTo(0, 0);
  }, [isDesktop]);

  const navigateToLanding = useCallback(() => {
    if (isDesktop) return;
    requestSafeNavigation('leave the workspace', () => {
      setActiveProject(null);
      setActivePathRaw(null);
      setScreen('launcher');
      setWebRoute('landing');
      if (typeof window !== 'undefined' && window.location.pathname !== '/') {
        window.history.pushState({}, '', '/');
      }
      window.scrollTo(0, 0);
    });
  }, [isDesktop, requestSafeNavigation]);

  // Auto-detect %APPDATA%\.minecraft and scan version JARs in Native Windows Mode
  useEffect(() => {
    const bridge = getDesktopBridge();
    if (!bridge) return;
    let cancelled = false;
    void (async () => {
      try {
        void bridge.setSplashStatus?.('Checking .minecraft & sound indexes...');
        const env = await bridge.getEnvironment();
        if (cancelled) return;
        setAppVersion(env.appVersion || '1.1.2');
        setNativeMinecraftPath(env.defaultMinecraftPath);
        setNativeMinecraftExists(env.defaultMinecraftExists);
        if (env.defaultMinecraftExists) {
          const found = await bridge.scanVersionJars(env.defaultMinecraftPath);
          if (!cancelled) setNativeDetectedJars(found);
        }
        void bridge.setSplashStatus?.('Loading workspace layout & IndexedDB...');
        await refreshLibrary();
        if (cancelled) return;
        void bridge.setSplashStatus?.('Ready');
      } finally {
        if (!cancelled) void bridge.notifyAppReady?.();
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Subscribe to Electron dual-target auto-updater events (desktop-only)
  useEffect(() => {
    const bridge = getDesktopBridge();
    if (!bridge?.updater) return;
    let cancelled = false;

    const handleStatus = (status: UpdaterStatus) => {
      if (cancelled) return;
      const prevState = prevUpdaterStateRef.current;
      prevUpdaterStateRef.current = status.state;
      setUpdaterStatus(status);
      // Surface non-intrusive restart confirmation once when download completes (never auto-restart)
      if (status.state === 'downloaded' && prevState !== 'downloaded') {
        setShowRestartPrompt(true);
      }
    };

    void bridge.updater.getStatus().then(handleStatus);
    const unsub = bridge.updater.onStatusChange(handleStatus);
    return () => {
      cancelled = true;
      unsub();
    };
  }, []);

  const checkForUpdates = useCallback(async () => {
    const bridge = getDesktopBridge();
    if (!bridge?.updater) return;
    const status = await bridge.updater.checkForUpdates();
    setUpdaterStatus(status);
  }, []);

  const downloadUpdate = useCallback(async () => {
    const bridge = getDesktopBridge();
    if (!bridge?.updater) return;
    await bridge.updater.downloadUpdate();
  }, []);

  const restartToApplyUpdate = useCallback(async () => {
    const bridge = getDesktopBridge();
    if (!bridge?.updater) return;
    await bridge.updater.restartAndApply();
  }, []);

  const setAutoUpdateEnabled = useCallback(async (enabled: boolean) => {
    const bridge = getDesktopBridge();
    if (!bridge?.updater) return;
    const status = await bridge.updater.setAutoUpdate(enabled);
    setUpdaterStatus(status);
  }, []);

  const dismissRestartPrompt = useCallback(() => setShowRestartPrompt(false), []);
  const openRestartPrompt = useCallback(() => setShowRestartPrompt(true), []);

  const refreshLibrary = useCallback(async () => {
    try {
      const [loadedJars, loadedProjects, loadedPrefs] = await Promise.all([
        getAllJars(),
        getAllProjects(),
        getPreferences(),
      ]);
      const bridge = getDesktopBridge();
      const uiSettings = bridge?.readUiSettings ? await bridge.readUiSettings().catch(() => null) : null;
      const mergedPrefs: PreferencesState = { ...loadedPrefs };
      if (uiSettings) {
        if (typeof uiSettings.uiScale === 'number' && Number.isFinite(uiSettings.uiScale)) {
          mergedPrefs.uiScale = Math.max(80, Math.min(150, Math.round(uiSettings.uiScale)));
        }
        if (
          uiSettings.fontSize === 'compact' ||
          uiSettings.fontSize === 'default' ||
          uiSettings.fontSize === 'large' ||
          uiSettings.fontSize === 'xlarge'
        ) {
          mergedPrefs.fontSize = uiSettings.fontSize;
        }
      }
      setJars(loadedJars);
      setProjects(loadedProjects);
      setPreferences(mergedPrefs);
    } catch (err) {
      console.error('Failed loading IndexedDB library', err);
    }
  }, []);

  useEffect(() => {
    void refreshLibrary();
  }, [refreshLibrary]);

  const updatePreferences = useCallback((patch: Partial<PreferencesState>) => {
    setPreferences((prev) => {
      const next = { ...prev, ...patch };
      if (typeof next.uiScale === 'number') {
        next.uiScale = Math.max(80, Math.min(150, Math.round(next.uiScale)));
      }
      void savePreferences(next);
      if (patch.uiScale !== undefined || patch.fontSize !== undefined) {
        const bridge = getDesktopBridge();
        if (bridge?.writeUiSettings) {
          void bridge.writeUiSettings({ uiScale: next.uiScale, fontSize: next.fontSize });
        }
      }
      return next;
    });
  }, []);

  const setTreeTagOrder = useCallback(
    (order: TreeTagKey[]) => {
      updatePreferences({ treeTagOrder: order });
    },
    [updatePreferences]
  );

  const refreshNativeSounds = useCallback(
    async (versionName?: string, explicitIndexId?: string) => {
      const bridge = getDesktopBridge();
      if (!bridge || !nativeMinecraftPath) return;
      const res = await bridge.resolveAssetIndex(nativeMinecraftPath, versionName, explicitIndexId);
      if (!res) return;
      soundObjectCacheRef.current.clear();
      setSoundIndexSummary({
        indexId: res.indexId,
        sourceLabel: `assets/indexes/${res.indexId}.json`,
        entries: res.entries,
        availableIndexes: res.availableIndexes,
      });
    },
    [nativeMinecraftPath]
  );

  const loadVanillaSoundsFromFolder = useCallback(
    async (files: FileList | File[], explicitIndexId?: string): Promise<number> => {
      const res = await loadSoundIndexFromFileList(files, explicitIndexId);
      if (!res) {
        pushToast('No Minecraft assets/indexes/*.json found in the selected folder.', 'warning');
        return 0;
      }
      universalSoundFilesRef.current = res.fileByHash;
      universalIndexFilesRef.current = res.indexFiles;
      soundObjectCacheRef.current.clear();
      setSoundIndexSummary(res.summary);
      pushToast(
        `Indexed ${res.summary.entries.length} vanilla sounds from ${res.summary.sourceLabel} (lazy-loaded on demand).`,
        'success'
      );
      return res.summary.entries.length;
    },
    [pushToast]
  );

  const selectVanillaSoundIndex = useCallback(
    async (indexId: string) => {
      if (isDesktop) {
        await refreshNativeSounds(activeProject?.versionName, indexId);
        pushToast(`Switched sound index to ${indexId}.json.`, 'info');
        return;
      }
      if (storageMode === 'chromium-fsa' && minecraftDirHandle) {
        const res = await loadAssetIndexFromDirHandle(
          minecraftDirHandle,
          activeProject?.versionName,
          indexId
        );
        if (res) {
          soundObjectCacheRef.current.clear();
          setSoundIndexSummary(res);
          pushToast(`Switched sound index to ${indexId}.json (${res.entries.length} sounds).`, 'info');
        }
        return;
      }
      const idxFile = universalIndexFilesRef.current.get(indexId);
      if (!idxFile) return;
      const entries = parseMinecraftAssetIndexJson(await idxFile.text());
      soundObjectCacheRef.current.clear();
      setSoundIndexSummary({
        indexId,
        sourceLabel: `assets/indexes/${indexId}.json`,
        entries,
        availableIndexes: Array.from(universalIndexFilesRef.current.keys()).sort((a, b) =>
          b.localeCompare(a, undefined, { numeric: true })
        ),
      });
      pushToast(`Switched sound index to ${indexId}.json (${entries.length} sounds).`, 'info');
    },
    [isDesktop, storageMode, minecraftDirHandle, activeProject?.versionName, refreshNativeSounds, pushToast]
  );

  const connectMinecraftFolder = useCallback(async (): Promise<File[]> => {
    const handle = await pickMinecraftDirectory();
    if (!handle) return [];
    setMinecraftDirHandle(handle);
    const found = await scanDirectoryHandleForJars(handle);
    const idx = await loadAssetIndexFromDirHandle(handle, activeProject?.versionName);
    if (idx) {
      soundObjectCacheRef.current.clear();
      setSoundIndexSummary(idx);
    }
    pushToast(
      `Connected folder "${handle.name}" (${found.length} JAR${found.length === 1 ? '' : 's'}${idx ? `, ${idx.entries.length} sounds` : ''}).`,
      'success'
    );
    return found;
  }, [activeProject?.versionName, pushToast]);

  const browseNativeMinecraftDir = useCallback(async () => {
    const bridge = getDesktopBridge();
    if (!bridge) return;
    const picked = await bridge.browseMinecraftDir();
    if (!picked) return;
    setNativeMinecraftPath(picked);
    setNativeMinecraftExists(true);
    const found = await bridge.scanVersionJars(picked);
    setNativeDetectedJars(found);
    pushToast(`Connected "${picked}" (${found.length} JAR${found.length === 1 ? '' : 's'} found).`, 'success');
  }, [pushToast]);

  const importNativeJar = useCallback(
    async (jar: NativeJarEntry): Promise<JarRecord | null> => {
      const bridge = getDesktopBridge();
      if (!bridge) return null;
      try {
        const bytes = await bridge.readFileBytes(jar.fullPath);
        const file = new File([bytes.slice()], jar.fileName, { type: 'application/java-archive' });
        const record = await loadJarFile(file, (p) => setJarLoadProgress(p));
        const all = await getAllJars();
        setJars(all);
        pushToast(`Cached Minecraft ${record.versionName} (pack_format ${record.packFormat}) — ${record.assetCount} assets.`, 'success');
        setTimeout(() => setJarLoadProgress(null), 1200);
        return record;
      } catch (err) {
        setJarLoadProgress(null);
        pushToast(err instanceof Error ? err.message : 'Failed to load local .jar', 'error');
        return null;
      }
    },
    [pushToast]
  );

  const openResourcePacksInExplorer = useCallback(async () => {
    const bridge = getDesktopBridge();
    if (!bridge || !nativeMinecraftPath) return;
    await bridge.openResourcePacksFolder(nativeMinecraftPath);
  }, [nativeMinecraftPath]);

  const importJar = useCallback(
    async (file: File): Promise<JarRecord | null> => {
      try {
        const record = await loadJarFile(file, (p) => setJarLoadProgress(p));
        const all = await getAllJars();
        setJars(all);
        pushToast(`Cached Minecraft ${record.versionName} (pack_format ${record.packFormat}) — ${record.assetCount} assets.`, 'success');
        setTimeout(() => setJarLoadProgress(null), 1200);
        return record;
      } catch (err) {
        setJarLoadProgress(null);
        pushToast(err instanceof Error ? err.message : 'Failed to load .jar file', 'error');
        return null;
      }
    },
    [pushToast]
  );

  const clearJarProgress = useCallback(() => setJarLoadProgress(null), []);

  const removeJar = useCallback(
    async (jarId: string) => {
      await dbDeleteJar(jarId);
      setJars((prev) => prev.filter((j) => j.id !== jarId));
      pushToast('Removed cached JAR from IndexedDB.', 'info');
    },
    [pushToast]
  );

  const loadWorkspaceForProject = useCallback(async (proj: ProjectConfig) => {
    const [indexRows, storedEdits] = await Promise.all([
      proj.jarId ? getJarAssetIndex(proj.jarId) : Promise.resolve([]),
      getProjectEdits(proj.id),
    ]);
    const editMap = new Map<string, StoredBinary>();
    const newTextCache = new Map<string, string>();
    const decoder = new TextDecoder();

    for (const e of storedEdits) {
      editMap.set(e.path, e);
      if (e.path.endsWith('.json') || e.path.endsWith('.mcmeta') || e.path.endsWith('.txt')) {
        try {
          newTextCache.set(e.path, decoder.decode(e.data));
        } catch {
          // ignore decode error
        }
      }
    }

    setActiveProject(proj);
    setJarIndex(indexRows);
    setEditsMap(editMap);
    setTextCache(newTextCache);
    setActivePathRaw(null);
    setSelectedPaths(new Set());
    setBatchGradingActive(false);
    setMigrationIssues([]);
    setLastBatchUndo(null);
    lastBatchUndoFnRef.current = null;
    setHasUnsavedChanges(false);
    setScreen('workspace');

    // Auto-resolve Minecraft asset index for lazy-loaded .ogg sounds & sounds.json
    if (isDesktop && nativeMinecraftPath) {
      const bridge = getDesktopBridge();
      if (bridge) {
        void bridge.resolveAssetIndex(nativeMinecraftPath, proj.versionName).then((res) => {
          if (res) {
            soundObjectCacheRef.current.clear();
            setSoundIndexSummary({
              indexId: res.indexId,
              sourceLabel: `assets/indexes/${res.indexId}.json`,
              entries: res.entries,
              availableIndexes: res.availableIndexes,
            });
          }
        });
      }
    } else if (storageMode === 'chromium-fsa' && minecraftDirHandle) {
      void loadAssetIndexFromDirHandle(minecraftDirHandle, proj.versionName).then((res) => {
        if (res) {
          soundObjectCacheRef.current.clear();
          setSoundIndexSummary(res);
        }
      });
    }
  }, [isDesktop, nativeMinecraftPath, storageMode, minecraftDirHandle]);

  const createProject = useCallback(
    async (config: ProjectConfig, initialPack?: LoadedPackData | null) => {
      const now = Date.now();
      const customPaths = [...config.customPaths];
      const statuses = { ...config.statuses };
      const newEdits: StoredBinary[] = [];

      if (initialPack) {
        for (const f of initialPack.files) {
          const cleanPath = f.path.replace(/^\/+/, '');
          if (!customPaths.includes(cleanPath)) customPaths.push(cleanPath);
          statuses[cleanPath] = 'completed';
          newEdits.push({
            key: `${config.id}::${cleanPath}`,
            ownerId: config.id,
            path: cleanPath,
            data: f.data,
            mimeType: f.mimeType,
            width: f.width,
            height: f.height,
            updatedAt: now,
          });
        }
      }

      const finalConfig: ProjectConfig = {
        ...config,
        customPaths,
        statuses,
        createdAt: now,
        updatedAt: now,
      };

      await putProject(finalConfig);
      if (newEdits.length > 0) {
        await putProjectEditsBatch(newEdits);
      }

      setProjects((prev) => [finalConfig, ...prev.filter((p) => p.id !== finalConfig.id)]);
      setActiveModal(null);
      await loadWorkspaceForProject(finalConfig);
      pushToast(`Created "${finalConfig.name}".`, 'success');
    },
    [loadWorkspaceForProject, pushToast]
  );

  const openProject = useCallback(
    async (projectId: string) => {
      const proj = projects.find((p) => p.id === projectId);
      if (!proj) return;
      requestSafeNavigation('open another project', () => loadWorkspaceForProject(proj));
    },
    [projects, loadWorkspaceForProject, requestSafeNavigation]
  );

  const duplicateProject = useCallback(
    async (projectId: string) => {
      const src = projects.find((p) => p.id === projectId);
      if (!src) return;
      const now = Date.now();
      const newId = `proj_${now}_${Math.random().toString(36).slice(2, 6)}`;
      const cloned: ProjectConfig = {
        ...src,
        id: newId,
        name: `${src.name} (Copy)`,
        createdAt: now,
        updatedAt: now,
        statuses: { ...src.statuses },
        customPaths: [...src.customPaths],
        enabledCategories: [...src.enabledCategories],
      };
      const srcEdits = await getProjectEdits(src.id);
      const copiedEdits: StoredBinary[] = srcEdits.map((e) => ({
        ...e,
        key: `${newId}::${e.path}`,
        ownerId: newId,
        data: e.data.slice(0),
      }));
      await putProject(cloned);
      if (copiedEdits.length > 0) await putProjectEditsBatch(copiedEdits);
      setProjects((prev) => [cloned, ...prev]);
      pushToast(`Duplicated "${src.name}".`, 'success');
    },
    [projects, pushToast]
  );

  const removeProject = useCallback(
    async (projectId: string) => {
      await dbDeleteProject(projectId);
      setProjects((prev) => prev.filter((p) => p.id !== projectId));
      if (activeProject?.id === projectId) {
        setActiveProject(null);
        setScreen('launcher');
      }
      pushToast('Deleted project from IndexedDB.', 'info');
    },
    [activeProject, pushToast]
  );

  const updateActiveProject = useCallback(
    async (patch: Partial<ProjectConfig>) => {
      setActiveProject((prev) => {
        if (!prev) return null;
        const next: ProjectConfig = { ...prev, ...patch, updatedAt: Date.now() };
        void putProject(next);
        setProjects((list) => [next, ...list.filter((p) => p.id !== next.id)]);
        return next;
      });
    },
    []
  );

  const closeToLauncher = useCallback(() => {
    requestSafeNavigation('return to Home', () => {
      setActiveProject(null);
      setActivePathRaw(null);
      setSelectedPaths(new Set());
      setBatchGradingActive(false);
      setMigrationIssues([]);
      setLastBatchUndo(null);
      lastBatchUndoFnRef.current = null;
      setHasUnsavedChanges(false);
      setScreen('launcher');
      void refreshLibrary();
    });
  }, [refreshLibrary, requestSafeNavigation]);

  // Build unified filtered asset list
  const { assets, allAssetsCount } = useMemo(() => {
    if (!activeProject) return { assets: [] as AssetEntry[], allAssetsCount: 0 };
    const enabledSet = new Set<AssetCategory>(activeProject.enabledCategories);
    const map = new Map<string, AssetEntry>();

    // Base vanilla assets from JAR
    for (const entry of jarIndex) {
      const tags = classifyAssetPath(entry.path);
      const edit = editsMap.get(entry.path);
      const status = activeProject.statuses[entry.path] ?? (edit ? 'wip' : 'vanilla');
      const hasMcmeta =
        entry.path.endsWith('.png') &&
        (editsMap.has(`${entry.path}.mcmeta`) ||
          jarIndex.some((j) => j.path === `${entry.path}.mcmeta`));

      map.set(entry.path, {
        path: entry.path,
        tags,
        status,
        edited: Boolean(edit),
        source: edit ? 'edit' : 'vanilla',
        width: edit?.width ?? entry.width,
        height: edit?.height ?? entry.height,
        sizeBytes: edit?.data.byteLength ?? entry.sizeBytes,
        hasMcmeta,
      });
    }

    // Lazy-indexed vanilla sounds & sounds.json from .minecraft/assets/
    if (soundIndexSummary) {
      for (const sEntry of soundIndexSummary.entries) {
        if (map.has(sEntry.path)) continue;
        const tags = classifyAssetPath(sEntry.path);
        const edit = editsMap.get(sEntry.path);
        const status = activeProject.statuses[sEntry.path] ?? (edit ? 'wip' : 'vanilla');
        map.set(sEntry.path, {
          path: sEntry.path,
          tags,
          status,
          edited: Boolean(edit),
          source: edit ? 'edit' : 'vanilla',
          sizeBytes: edit?.data.byteLength ?? sEntry.sizeBytes,
        });
      }
    }

    // Custom/edited paths not in JAR or sound index
    for (const [path, edit] of editsMap.entries()) {
      if (map.has(path)) continue;
      const tags = classifyAssetPath(path);
      const status = activeProject.statuses[path] ?? 'wip';
      map.set(path, {
        path,
        tags,
        status,
        edited: true,
        source: 'custom',
        width: edit.width,
        height: edit.height,
        sizeBytes: edit.data.byteLength,
        hasMcmeta: path.endsWith('.png') && editsMap.has(`${path}.mcmeta`),
      });
    }

    // Ensure pack.mcmeta is always accessible as a virtual entry
    if (!map.has('pack.mcmeta')) {
      const edit = editsMap.get('pack.mcmeta');
      map.set('pack.mcmeta', {
        path: 'pack.mcmeta',
        tags: classifyAssetPath('pack.mcmeta'),
        status: activeProject.statuses['pack.mcmeta'] ?? (edit ? 'completed' : 'vanilla'),
        edited: Boolean(edit),
        source: edit ? 'edit' : 'custom',
        sizeBytes: edit?.data.byteLength ?? 0,
      });
    }

    const all = Array.from(map.values());
    const filtered = all.filter(
      (a) => a.path === 'pack.mcmeta' || enabledSet.has(a.tags.category) || a.edited
    );
    filtered.sort((a, b) => a.path.localeCompare(b.path));
    return { assets: filtered, allAssetsCount: all.length };
  }, [activeProject, jarIndex, editsMap, soundIndexSummary]);

  const issues = useMemo<ValidationIssue[]>(() => {
    if (!activeProject) return [];
    const base = validateAssets(
      assets,
      activeProject.targetResolution,
      textCache,
      activeProject.resolutionOverrides
    );
    return migrationIssues.length > 0 ? [...base, ...migrationIssues] : base;
  }, [activeProject, assets, textCache, migrationIssues]);

  const progressStats = useMemo(() => {
    let completed = 0;
    let wip = 0;
    let ignored = 0;
    let vanilla = 0;
    for (const a of assets) {
      if (a.status === 'completed') completed++;
      else if (a.status === 'wip') wip++;
      else if (a.status === 'ignored') ignored++;
      else vanilla++;
    }
    const denominator = Math.max(1, assets.length - ignored);
    const percent = assets.length === 0 ? 0 : Math.round((completed / denominator) * 100);
    return { total: assets.length, completed, wip, ignored, vanilla, percent };
  }, [assets]);

  const soundIndexMap = useMemo(() => {
    const map = new Map<string, SoundIndexEntry>();
    if (soundIndexSummary) {
      for (const e of soundIndexSummary.entries) map.set(e.path, e);
    }
    return map;
  }, [soundIndexSummary]);

  const readVanillaAssetData = useCallback(
    async (path: string): Promise<StoredBinary | null> => {
      if (activeProject?.jarId) {
        const item = await getJarAsset(activeProject.jarId, path);
        if (item) return item;
      }

      const soundEntry = soundIndexMap.get(path);
      if (!soundEntry) return null;

      // Check bounded LRU memory cache
      const cached = soundObjectCacheRef.current.get(soundEntry.hash);
      if (cached) {
        return {
          key: `sound::${path}`,
          ownerId: soundIndexSummary?.indexId ?? 'assets',
          path,
          data: cached.slice(0),
          mimeType: mimeFromPath(path),
          updatedAt: Date.now(),
        };
      }

      let data: ArrayBuffer | null = null;
      if (isDesktop && nativeMinecraftPath) {
        const bridge = getDesktopBridge();
        const bytes = await bridge?.readAssetObject(nativeMinecraftPath, soundEntry.hash);
        if (bytes) data = bytes.slice().buffer;
      } else if (storageMode === 'chromium-fsa' && minecraftDirHandle) {
        data = await readAssetObjectFromDirHandle(minecraftDirHandle, soundEntry.hash);
      } else {
        const f = universalSoundFilesRef.current.get(soundEntry.hash);
        if (f) data = await f.arrayBuffer();
      }

      if (!data) return null;

      // LRU cap at 40 entries
      const cache = soundObjectCacheRef.current;
      if (cache.size >= 40) {
        const firstKey = cache.keys().next().value;
        if (firstKey) cache.delete(firstKey);
      }
      cache.set(soundEntry.hash, data);

      return {
        key: `sound::${path}`,
        ownerId: soundIndexSummary?.indexId ?? 'assets',
        path,
        data: data.slice(0),
        mimeType: mimeFromPath(path),
        updatedAt: Date.now(),
      };
    },
    [activeProject, soundIndexMap, soundIndexSummary, isDesktop, nativeMinecraftPath, storageMode, minecraftDirHandle]
  );

  const readAssetData = useCallback(
    async (path: string): Promise<StoredBinary | null> => {
      const edit = editsMap.get(path);
      if (edit) return edit;
      return readVanillaAssetData(path);
    },
    [editsMap, readVanillaAssetData]
  );

  const refreshTextValidation = useCallback((path: string, raw: string) => {
    setTextCache((prev) => {
      const next = new Map(prev);
      next.set(path, raw);
      return next;
    });
  }, []);

  const saveAssetEdit = useCallback(
    async (
      path: string,
      data: ArrayBuffer | string,
      options?: { markStatus?: AssetStatus; mimeType?: string }
    ) => {
      if (!activeProject) return;
      const buf = typeof data === 'string' ? new TextEncoder().encode(data).buffer : data;
      const mimeType = options?.mimeType ?? mimeFromPath(path);
      const dims = path.toLowerCase().endsWith('.png') ? readPngDimensions(buf) : null;

      const record: StoredBinary = {
        key: `${activeProject.id}::${path}`,
        ownerId: activeProject.id,
        path,
        data: buf,
        mimeType,
        width: dims?.width,
        height: dims?.height,
        updatedAt: Date.now(),
      };

      await putProjectEdit(record);

      setEditsMap((prev) => {
        const next = new Map(prev);
        next.set(path, record);
        return next;
      });

      if (typeof data === 'string') {
        refreshTextValidation(path, data);
      }

      const nextStatus = options?.markStatus ?? activeProject.statuses[path] ?? 'wip';
      const customPaths = activeProject.customPaths.includes(path)
        ? activeProject.customPaths
        : [...activeProject.customPaths, path];

      await updateActiveProject({
        customPaths,
        statuses: { ...activeProject.statuses, [path]: nextStatus },
      });
      setHasUnsavedChanges(true);
    },
    [activeProject, updateActiveProject, refreshTextValidation]
  );

  const setAssetStatuses = useCallback(
    async (paths: string[], status: AssetStatus) => {
      if (!activeProject || paths.length === 0) return;
      const nextStatuses = { ...activeProject.statuses };
      for (const p of paths) {
        if (status === 'vanilla') delete nextStatuses[p];
        else nextStatuses[p] = status;
      }
      await updateActiveProject({ statuses: nextStatuses });
      setHasUnsavedChanges(true);
    },
    [activeProject, updateActiveProject]
  );

  const resetAssetToVanilla = useCallback(
    async (paths: string[]) => {
      if (!activeProject || paths.length === 0) return;
      const nextStatuses = { ...activeProject.statuses };
      const nextCustom = activeProject.customPaths.filter((p) => !paths.includes(p));

      for (const p of paths) {
        await dbDeleteProjectEdit(activeProject.id, p);
        delete nextStatuses[p];
        pendingDeletesRef.current.add(p.replace(/\\/g, '/').replace(/^\/+/, ''));
      }

      setEditsMap((prev) => {
        const next = new Map(prev);
        for (const p of paths) next.delete(p);
        return next;
      });
      setTextCache((prev) => {
        const next = new Map(prev);
        for (const p of paths) next.delete(p);
        return next;
      });

      await updateActiveProject({ statuses: nextStatuses, customPaths: nextCustom });
      setHasUnsavedChanges(true);
      pushToast(`Repaired ${paths.length} asset${paths.length === 1 ? '' : 's'} back to Vanilla. Push to Game to update Minecraft.`, 'info');
    },
    [activeProject, updateActiveProject, pushToast]
  );

  const applyBatchEdits = useCallback(
    async (
      updates: BatchEditUpdate[],
      deletions: string[] = [],
      label = 'Batch Edit'
    ): Promise<{ added: number; overwritten: number; deleted: number }> => {
      if (!activeProject) return { added: 0, overwritten: 0, deleted: 0 };
      const now = Date.now();
      const encoder = new TextEncoder();
      const decoder = new TextDecoder();

      const normDeletions = Array.from(new Set(deletions.map((p) => p.replace(/^\/+/, ''))));
      const touchedPaths = new Set<string>();
      for (const u of updates) touchedPaths.add(u.path.replace(/^\/+/, ''));
      for (const d of normDeletions) touchedPaths.add(d);

      // Snapshot previous state for single-step batch undo
      const prevEditsSnap = new Map<string, StoredBinary | null>();
      for (const p of touchedPaths) {
        prevEditsSnap.set(p, editsMap.get(p) ?? null);
      }
      const prevStatusesSnap = { ...activeProject.statuses };
      const prevCustomSnap = [...activeProject.customPaths];
      const prevProjectMeta = {
        packFormat: activeProject.packFormat,
        versionName: activeProject.versionName,
        minFormat: activeProject.minFormat,
        maxFormat: activeProject.maxFormat,
      };

      const toWrite: StoredBinary[] = [];
      const nextTextEntries = new Map<string, string>();
      const nextStatuses = { ...activeProject.statuses };
      const nextCustom = new Set(activeProject.customPaths);
      let added = 0;
      let overwritten = 0;

      for (const u of updates) {
        const cleanPath = u.path.replace(/^\/+/, '');
        const isExisting = editsMap.has(cleanPath);
        if (isExisting) overwritten++;
        else added++;

        const buf = typeof u.data === 'string' ? encoder.encode(u.data).buffer : u.data;
        const mimeType = u.mimeType ?? mimeFromPath(cleanPath);
        const dims = cleanPath.toLowerCase().endsWith('.png') ? readPngDimensions(buf) : null;
        toWrite.push({
          key: `${activeProject.id}::${cleanPath}`,
          ownerId: activeProject.id,
          path: cleanPath,
          data: buf,
          mimeType,
          width: dims?.width,
          height: dims?.height,
          updatedAt: now,
        });
        if (cleanPath.endsWith('.json') || cleanPath.endsWith('.mcmeta') || cleanPath.endsWith('.txt')) {
          try {
            nextTextEntries.set(cleanPath, typeof u.data === 'string' ? u.data : decoder.decode(buf));
          } catch {
            // ignore
          }
        }
        nextStatuses[cleanPath] = u.markStatus ?? 'completed';
        nextCustom.add(cleanPath);
        pendingDeletesRef.current.delete(cleanPath);
      }

      if (toWrite.length > 0) await putProjectEditsBatch(toWrite);
      for (const d of normDeletions) {
        await dbDeleteProjectEdit(activeProject.id, d);
        delete nextStatuses[d];
        nextCustom.delete(d);
        pendingDeletesRef.current.add(d);
      }

      setEditsMap((prev) => {
        const next = new Map(prev);
        for (const row of toWrite) next.set(row.path, row);
        for (const d of normDeletions) next.delete(d);
        return next;
      });
      setTextCache((prev) => {
        const next = new Map(prev);
        for (const [k, v] of nextTextEntries.entries()) next.set(k, v);
        for (const d of normDeletions) next.delete(d);
        return next;
      });

      await updateActiveProject({ statuses: nextStatuses, customPaths: Array.from(nextCustom) });
      setHasUnsavedChanges(true);

      const projId = activeProject.id;
      lastBatchUndoFnRef.current = async () => {
        const restoreWrites: StoredBinary[] = [];
        const restoreDeletes: string[] = [];
        const restoreTexts = new Map<string, string | null>();

        for (const [p, oldBin] of prevEditsSnap.entries()) {
          if (oldBin) {
            restoreWrites.push(oldBin);
            if (p.endsWith('.json') || p.endsWith('.mcmeta') || p.endsWith('.txt')) {
              try {
                restoreTexts.set(p, decoder.decode(oldBin.data));
              } catch {
                restoreTexts.set(p, null);
              }
            }
          } else {
            restoreDeletes.push(p);
            restoreTexts.set(p, null);
          }
        }

        if (restoreWrites.length > 0) await putProjectEditsBatch(restoreWrites);
        for (const p of restoreDeletes) await dbDeleteProjectEdit(projId, p);

        setEditsMap((prev) => {
          const next = new Map(prev);
          for (const row of restoreWrites) next.set(row.path, row);
          for (const p of restoreDeletes) next.delete(p);
          return next;
        });
        setTextCache((prev) => {
          const next = new Map(prev);
          for (const [p, txt] of restoreTexts.entries()) {
            if (txt === null) next.delete(p);
            else next.set(p, txt);
          }
          return next;
        });
        await updateActiveProject({
          statuses: prevStatusesSnap,
          customPaths: prevCustomSnap,
          ...prevProjectMeta,
        });
        setMigrationIssues([]);
        setLastBatchUndo(null);
        lastBatchUndoFnRef.current = null;
        pushToast(`Undid ${label}.`, 'info');
      };

      setLastBatchUndo({ label, count: updates.length + normDeletions.length });
      return { added, overwritten, deleted: normDeletions.length };
    },
    [activeProject, editsMap, updateActiveProject, pushToast]
  );

  const undoLastBatchEdit = useCallback(async () => {
    if (!lastBatchUndoFnRef.current) return;
    await lastBatchUndoFnRef.current();
  }, []);

  const toggleSelectPath = useCallback((path: string, additive = false) => {
    setSelectedPaths((prev) => {
      const next = new Set(additive ? prev : []);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  }, []);

  const clearSelection = useCallback(() => setSelectedPaths(new Set()), []);

  const updateTelemetry = useCallback((patch: Partial<StatusBarTelemetry>) => {
    setTelemetry((prev) => ({ ...prev, ...patch }));
  }, []);

  const openPackItUpFile = useCallback(
    async (file: File) => {
      try {
        const { project, edits } = await loadPackItUpDelta(file);
        await putProject(project);
        if (edits.length > 0) await putProjectEditsBatch(edits);
        setProjects((prev) => [project, ...prev.filter((p) => p.id !== project.id)]);
        await loadWorkspaceForProject(project);
        const hasJar = project.jarId ? jars.some((j) => j.id === project.jarId) : true;
        if (!hasJar) {
          pushToast(`Opened "${project.name}". Base JAR not found locally — load Minecraft ${project.versionName} .jar to view untouched vanilla assets.`, 'warning');
        } else {
          pushToast(`Opened "${project.name}" (${edits.length} edited files).`, 'success');
        }
      } catch (err) {
        pushToast(err instanceof Error ? err.message : 'Failed to open .packitup archive', 'error');
      }
    },
    [jars, loadWorkspaceForProject, pushToast]
  );

  const openExternalPackAsProject = useCallback(
    async (
      pack: LoadedPackData,
      mode: 'existing-overwrite' | 'existing-copy',
      jarId: string | null
    ) => {
      const jar = jars.find((j) => j.id === jarId);
      let importedFormat: number | undefined;
      let importedMinFormat: [number, number] | number | undefined;
      let importedMaxFormat: [number, number] | number | undefined;
      let importedDescription = 'Imported resource pack';
      if (pack.mcmetaRaw) {
        try {
          const parsedMeta = JSON.parse(pack.mcmetaRaw) as {
            pack?: {
              pack_format?: number;
              min_format?: [number, number] | number;
              max_format?: [number, number] | number;
              description?: unknown;
            };
          };
          if (typeof parsedMeta?.pack?.pack_format === 'number') {
            importedFormat = parsedMeta.pack.pack_format;
          }
          if (parsedMeta?.pack?.min_format !== undefined) importedMinFormat = parsedMeta.pack.min_format;
          if (parsedMeta?.pack?.max_format !== undefined) importedMaxFormat = parsedMeta.pack.max_format;
          if (typeof parsedMeta?.pack?.description === 'string') {
            importedDescription = parsedMeta.pack.description;
          }
        } catch {
          // ignore malformed pack.mcmeta on import
        }
      }

      const id = `proj_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const config: ProjectConfig = {
        id,
        name: mode === 'existing-copy' ? `${pack.name} (Copy)` : pack.name,
        description: importedDescription,
        versionName: jar?.versionName ?? '1.21.4',
        packFormat: importedFormat ?? jar?.packFormat ?? 46,
        minFormat: importedMinFormat ?? (importedFormat !== undefined ? undefined : jar?.minFormat),
        maxFormat: importedMaxFormat ?? (importedFormat !== undefined ? undefined : jar?.maxFormat),
        targetResolution: 16,
        enabledCategories: ['blocks', 'items', 'entities', 'particles', 'gui', 'environment', 'sounds', 'music', 'models', 'lang'],
        baseMode: mode,
        jarId,
        packIconBase64: pack.packIconBase64 ?? null,
        statuses: {},
        customPaths: [],
        createdAt: Date.now(),
        updatedAt: Date.now(),
        sourcePackName: pack.name,
      };
      await createProject(config, pack);
    },
    [jars, createProject]
  );

  const openPackItUpNative = useCallback(async () => {
    const bridge = getDesktopBridge();
    if (!bridge) return;
    const picked = await bridge.openPackItUpDialog();
    if (!picked) return;
    const file = new File([picked.data.slice()], picked.name, { type: 'application/zip' });
    await openPackItUpFile(file);
  }, [openPackItUpFile]);

  const saveDeltaProject = useCallback(async () => {
    if (!activeProject) return;
    try {
      const savedTo = await savePackItUpDelta(activeProject, editsMap);
      if (savedTo) {
        setHasUnsavedChanges(false);
        pushToast(`Saved ${savedTo} (${editsMap.size} delta files).`, 'success');
      }
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to save .packitup', 'error');
    }
  }, [activeProject, editsMap, pushToast]);

  const exportResourcePackWithOptions = useCallback(
    async (options: ExportPackOptions = {}) => {
      if (!activeProject) return null;
      try {
        const res = await exportMinecraftResourcePack(
          activeProject,
          editsMap,
          storageMode,
          minecraftDirHandle,
          nativeMinecraftPath,
          options
        );
        const optNote = res.optimizationSummary
          ? ` (PNGs: -${res.optimizationSummary.savedPercent}%)`
          : '';
        if (res.method === 'native') {
          pushToast(`Exported ${res.fileCount} files to ${res.location}.${optNote}`, 'success');
        } else if (res.method === 'fsa') {
          pushToast(`Exported ${res.fileCount} files directly to ${res.location}.${optNote}`, 'success');
        } else {
          pushToast(`Downloaded ${res.location} (${res.fileCount} files).${optNote}`, 'success');
        }
        return res;
      } catch (err) {
        pushToast(err instanceof Error ? err.message : 'Failed to export resource pack', 'error');
        return null;
      }
    },
    [activeProject, editsMap, storageMode, minecraftDirHandle, nativeMinecraftPath, pushToast]
  );

  const exportResourcePack = useCallback(async () => {
    setActiveModal('export-pack');
  }, []);

  const pushToGame = useCallback(
    async (options?: { forceFull?: boolean }) => {
      if (!activeProject || pushingToGame) return;
      setPushingToGame(true);

      try {
        const output = new Map<string, ArrayBuffer | string>();
        const editedMcmeta = editsMap.get('pack.mcmeta');
        if (editedMcmeta) {
          output.set('pack.mcmeta', editedMcmeta.data);
        } else {
          output.set('pack.mcmeta', buildPackMcmeta(activeProject));
        }

        if (activeProject.packIconBase64) {
          const commaIdx = activeProject.packIconBase64.indexOf(',');
          const b64 =
            commaIdx >= 0
              ? activeProject.packIconBase64.slice(commaIdx + 1)
              : activeProject.packIconBase64;
          output.set('pack.png', base64ToArrayBuffer(b64));
        }

        for (const [p, entry] of editsMap.entries()) {
          if (p === 'pack.mcmeta' || p === 'pack.png') continue;
          output.set(p.replace(/^\/+/, ''), entry.data);
        }

        const safeName =
          activeProject.name.replace(/[<>:"/\\|?*]/g, '_').trim() || 'PackItUp_Pack';
        const prevSnap = options?.forceFull ? {} : loadPushSnapshot(activeProject.id, safeName);
        let plan = computeDeltaSyncPlan(output, prevSnap, Boolean(options?.forceFull));

        // Guarantee any recently repaired (reset to Vanilla) files are removed from resourcepacks/
        const forcedDeletes = Array.from(pendingDeletesRef.current).filter((p) => !output.has(p));
        if (forcedDeletes.length > 0) {
          const deleteSet = new Set([...plan.toDelete, ...forcedDeletes]);
          plan = { ...plan, toDelete: Array.from(deleteSet) };
        }

        const bridge = getDesktopBridge();

        // 1. Native Windows Desktop Mode (uncompressed delta sync + optional Win32 F3 + T reload)
        if (storageMode === 'native-windows' && bridge) {
          let mcDir = nativeMinecraftPath;
          if (!mcDir || !nativeMinecraftExists) {
            const picked = await bridge.browseMinecraftDir();
            if (!picked) {
              setPushingToGame(false);
              return;
            }
            mcDir = picked;
            setNativeMinecraftPath(picked);
            setNativeMinecraftExists(true);
            const found = await bridge.scanVersionJars(picked);
            setNativeDetectedJars(found);
          }

          let syncRes = await bridge.syncResourcePackDelta({
            minecraftDir: mcDir,
            packName: safeName,
            toWrite: plan.toWrite.map((f) => ({
              relativePath: f.relativePath,
              data: typeof f.data === 'string' ? f.data : new Uint8Array(f.data),
            })),
            toDelete: plan.toDelete,
          });

          if (syncRes.needsFullSync) {
            plan = computeDeltaSyncPlan(output, {}, true);
            syncRes = await bridge.syncResourcePackDelta({
              minecraftDir: mcDir,
              packName: safeName,
              toWrite: plan.toWrite.map((f) => ({
                relativePath: f.relativePath,
                data: typeof f.data === 'string' ? f.data : new Uint8Array(f.data),
              })),
              toDelete: [],
            });
          }

          savePushSnapshot(activeProject.id, safeName, plan.nextSnapshot);
          pendingDeletesRef.current.clear();
          const changedTotal = syncRes.writtenCount + syncRes.deletedCount;
          const fileWord = changedTotal === 1 ? 'file' : 'files';

          if (preferences.pushMode === 'silent') {
            const msg = `Synced ${changedTotal} ${fileWord} to resourcepacks/ (silent)`;
            setLastPushSummary(msg);
            pushToast(msg, 'success');
            return;
          }

          pushToast(`Pushed ${changedTotal} ${fileWord} · Reloading Minecraft...`, 'info');
          const reloadRes = await bridge.reloadMinecraftWindow();

          if (reloadRes.status === 'reloaded') {
            const msg = `Pushed ${changedTotal} ${fileWord} · Reloaded Minecraft`;
            setLastPushSummary(msg);
            pushToast(msg, 'success');
            if (preferences.pushReturnFocus) {
              setTimeout(() => {
                void bridge.focusPackItUpWindow();
              }, 250);
            }
          } else if (reloadRes.status === 'not-running') {
            const msg = `Synced ${changedTotal} ${fileWord} (Minecraft not running)`;
            setLastPushSummary(msg);
            pushToast(msg, 'info');
          } else if (reloadRes.status === 'admin-blocked') {
            const msg = 'Files synced — press F3 + T in Minecraft (Admin window detected)';
            setLastPushSummary(msg);
            pushToast(msg, 'warning');
          } else {
            const msg = `Synced ${changedTotal} ${fileWord} — focus Minecraft and press F3 + T`;
            setLastPushSummary(msg);
            pushToast(msg, 'warning');
          }
          return;
        }

        // 2. Chromium Direct Sync Mode (browser folder sync, manual F3 + T)
        if (storageMode === 'chromium-fsa') {
          let handle = minecraftDirHandle;
          if (!handle) {
            handle = await pickMinecraftDirectory();
            if (!handle) {
              setPushingToGame(false);
              return;
            }
            setMinecraftDirHandle(handle);
          }
          const syncRes = await syncDeltaToResourcePacksDir(
            handle,
            safeName,
            plan.toWrite,
            plan.toDelete
          );
          savePushSnapshot(activeProject.id, safeName, plan.nextSnapshot);
          pendingDeletesRef.current.clear();
          const changedTotal = syncRes.writtenCount + syncRes.deletedCount;
          const fileWord = changedTotal === 1 ? 'file' : 'files';
          const msg = `Synced ${changedTotal} ${fileWord} — press F3 + T in Minecraft`;
          setLastPushSummary(msg);
          pushToast(`${msg} (auto-reload requires Windows .exe)`, 'success');
          return;
        }

        // 3. Universal / Firefox fallback
        pushToast(
          'Direct folder sync requires Chromium or the Windows .exe. Use Export Resource Pack to download a .zip.',
          'warning'
        );
      } catch (err) {
        pushToast(err instanceof Error ? err.message : 'Push to Game failed', 'error');
      } finally {
        setPushingToGame(false);
      }
    },
    [
      activeProject,
      pushingToGame,
      editsMap,
      storageMode,
      nativeMinecraftPath,
      nativeMinecraftExists,
      minecraftDirHandle,
      preferences.pushMode,
      preferences.pushReturnFocus,
      pushToast,
    ]
  );

  // Global keyboard shortcuts: F1 (Help Center), Esc (close Help), Ctrl+S (save .packitup delta), Ctrl+Shift+P (push to game)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'F1') {
        e.preventDefault();
        setActiveModal((prev) => (prev === 'help-center' ? null : 'help-center'));
        return;
      }
      if (e.key === 'Escape' && activeModal === 'help-center') {
        e.preventDefault();
        setActiveModal(null);
        return;
      }
      // UI Scale shortcuts: Ctrl+Alt+= / - / 0 always active; Ctrl+= / - / 0 when outside Pixel Canvas
      if (e.ctrlKey || e.metaKey) {
        const targetEl = e.target as HTMLElement | null;
        const inPixelCanvas = Boolean(
          targetEl?.closest?.('[data-pixel-canvas]') ||
            document.activeElement?.closest?.('[data-pixel-canvas]')
        );
        const allowPlain = !e.shiftKey && !e.altKey && !inPixelCanvas;
        const allowAlt = !e.shiftKey && e.altKey;
        if (allowPlain || allowAlt) {
          const steps = [80, 90, 100, 110, 125, 140, 150];
          if (e.key === '=' || e.key === '+') {
            e.preventDefault();
            setPreferences((prev) => {
              const cur = prev.uiScale || 100;
              const nextVal = steps.find((s) => s > cur) ?? 150;
              const next = { ...prev, uiScale: nextVal };
              void savePreferences(next);
              void getDesktopBridge()?.writeUiSettings?.({ uiScale: nextVal, fontSize: next.fontSize });
              return next;
            });
            return;
          }
          if (e.key === '-' || e.key === '_') {
            e.preventDefault();
            setPreferences((prev) => {
              const cur = prev.uiScale || 100;
              const nextVal = [...steps].reverse().find((s) => s < cur) ?? 80;
              const next = { ...prev, uiScale: nextVal };
              void savePreferences(next);
              void getDesktopBridge()?.writeUiSettings?.({ uiScale: nextVal, fontSize: next.fontSize });
              return next;
            });
            return;
          }
          if (e.key === '0') {
            e.preventDefault();
            updatePreferences({ uiScale: 100 });
            return;
          }
        }
      }
      if (screen !== 'workspace' || !activeProject) return;
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'p') {
        e.preventDefault();
        void pushToGame();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 's') {
        e.preventDefault();
        void saveDeltaProject();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'r' && isDesktop) {
        e.preventDefault();
        void reloadFromDiskRef.current?.();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [screen, activeProject, activeModal, saveDeltaProject, pushToGame, isDesktop]);

  const dismissExternalChanges = useCallback(() => {
    setExternalChangedPaths([]);
  }, []);

  const revealAssetInExplorer = useCallback(
    async (assetPath: string) => {
      const bridge = getDesktopBridge();
      if (!bridge || !isDesktop) {
        pushToast('Open in Explorer is available in the PackItUp Windows desktop app.', 'info');
        return;
      }
      if (!activeProject || !nativeMinecraftPath) {
        pushToast('Connect your .minecraft folder first.', 'warning');
        return;
      }
      let materializeBytes: Uint8Array | undefined;
      const bin = await readAssetData(assetPath);
      if (bin) {
        materializeBytes = new Uint8Array(bin.data.slice(0));
      }
      const res = await bridge.revealFileInExplorer(
        nativeMinecraftPath,
        activeProject.name,
        assetPath,
        materializeBytes
      );
      if ('error' in res) {
        pushToast(res.error, 'error');
      } else if (res.materialized) {
        pushToast(`Extracted ${assetPath.split('/').pop()} to pack folder and opened Explorer.`, 'success');
      }
    },
    [isDesktop, activeProject, nativeMinecraftPath, readAssetData, pushToast]
  );

  const reloadFromDisk = useCallback(
    async (singlePath?: string) => {
      const bridge = getDesktopBridge();
      if (!bridge || !isDesktop || !activeProject || !nativeMinecraftPath) {
        pushToast('Reload from Disk requires Windows Desktop mode with a connected .minecraft folder.', 'info');
        return;
      }

      const sha256Hex = async (buf: ArrayBuffer): Promise<string> => {
        const digest = await crypto.subtle.digest('SHA-256', buf);
        return Array.from(new Uint8Array(digest))
          .map((b) => b.toString(16).padStart(2, '0'))
          .join('');
      };

      const checkReloadedOgg = (oggPath: string, data: ArrayBuffer, soundsRaw: string | null) => {
        const insp = inspectOggBuffer(data);
        if (!insp.valid) {
          pushToast(`${oggPath.split('/').pop()}: ${insp.label}. Open it to auto-repair.`, 'warning');
          return;
        }
        const isVanillaKnown = jarIndex.some((j) => j.path === oggPath) || (soundIndexSummary?.entries.some((s) => s.path === oggPath) ?? false);
        if (!isVanillaKnown && soundsRaw && !isSoundReferencedInSoundsJson(oggPath, soundsRaw)) {
          pushToast(`Custom sound ${oggPath.split('/').pop()} is not yet linked in sounds.json.`, 'warning');
        }
      };

      const soundsBin = await readAssetData('assets/minecraft/sounds.json');
      const soundsRaw = soundsBin ? new TextDecoder().decode(soundsBin.data) : null;

      if (singlePath) {
        const res = await bridge.readPackFileFromDisk(nativeMinecraftPath, activeProject.name, singlePath);
        if (!res) {
          pushToast(`File not found on disk: ${singlePath.split('/').pop()}`, 'warning');
          return;
        }
        const ab = res.data.buffer.slice(res.data.byteOffset, res.data.byteOffset + res.data.byteLength) as ArrayBuffer;
        await saveAssetEdit(singlePath, ab, { mimeType: mimeFromPath(singlePath) });
        if (singlePath.toLowerCase().endsWith('.ogg')) {
          checkReloadedOgg(singlePath, ab, soundsRaw);
        } else {
          pushToast(`Reloaded ${singlePath.split('/').pop()} from disk.`, 'success');
        }
        setExternalChangedPaths((prev) => prev.filter((p) => p !== singlePath));
        setReloadVersion((v) => v + 1);
        return;
      }

      const knownHashes: Record<string, string> = {};
      for (const [p, entry] of editsMap.entries()) {
        knownHashes[p] = await sha256Hex(entry.data);
      }

      const scan = await bridge.scanExternalPackChanges(nativeMinecraftPath, activeProject.name, knownHashes);
      if (!scan.exists) {
        pushToast('Pack folder not pushed yet. Click "Push to Game" first.', 'info');
        return;
      }
      if (scan.changed.length === 0) {
        setExternalChangedPaths([]);
        pushToast('No external disk changes detected.', 'info');
        return;
      }

      const updates: BatchEditUpdate[] = [];
      let badOggCount = 0;
      for (const f of scan.changed) {
        const ab = f.data.buffer.slice(f.data.byteOffset, f.data.byteOffset + f.data.byteLength) as ArrayBuffer;
        updates.push({
          path: f.relativePath,
          data: ab,
          mimeType: mimeFromPath(f.relativePath),
          markStatus: 'wip',
        });
        if (f.relativePath.toLowerCase().endsWith('.ogg')) {
          const insp = inspectOggBuffer(ab);
          if (!insp.valid) badOggCount++;
        }
      }
      await applyBatchEdits(updates, [], `Reload ${updates.length} External File(s)`);
      setExternalChangedPaths([]);
      setReloadVersion((v) => v + 1);

      for (const f of scan.changed) {
        if (f.relativePath.toLowerCase().endsWith('.ogg')) {
          const ab = f.data.buffer.slice(f.data.byteOffset, f.data.byteOffset + f.data.byteLength) as ArrayBuffer;
          checkReloadedOgg(f.relativePath, ab, soundsRaw);
        }
      }

      pushToast(
        `Reloaded ${updates.length} file(s) from disk${badOggCount > 0 ? ` (${badOggCount} non-Vorbis .ogg flagged)` : ''}.`,
        badOggCount > 0 ? 'warning' : 'success'
      );
    },
    [
      isDesktop,
      activeProject,
      nativeMinecraftPath,
      editsMap,
      jarIndex,
      soundIndexSummary,
      readAssetData,
      saveAssetEdit,
      applyBatchEdits,
      pushToast,
    ]
  );

  reloadFromDiskRef.current = () => reloadFromDisk();

  const fixAndReencodeOgg = useCallback(
    async (assetPath: string): Promise<boolean> => {
      try {
        const bin = await readAssetData(assetPath);
        if (!bin) {
          pushToast(`Missing audio file: ${assetPath}`, 'error');
          return false;
        }
        const decoded = await decodeMediaToAudioBuffer(bin.data, assetPath);
        const oggBytes = await renderMultiTrackAndEncodeOgg(
          [
            {
              id: 'repair-t1',
              name: 'Repaired',
              muted: false,
              solo: false,
              volume: 100,
              pan: 0,
              clips: [
                {
                  id: 'repair-c1',
                  name: assetPath.split('/').pop() ?? 'audio',
                  buffer: decoded,
                  startSec: 0,
                  trimStartSec: 0,
                  trimDurationSec: decoded.duration,
                  fadeInSec: 0,
                  fadeOutSec: 0,
                  speed: 1,
                  pitchSemitones: 0,
                  pitchCents: 0,
                  linkPitchSpeed: false,
                  gainPercent: 100,
                  reversed: false,
                },
              ],
            },
          ],
          {
            fxRack: createDefaultFxRack(),
            masterVolumePercent: 100,
            outputChannels: shouldDefaultMonoForPath(assetPath) ? 1 : 2,
            normalizePeak: false,
            autoCrossfade: false,
          }
        );
        await saveAssetEdit(assetPath, oggBytes, { mimeType: 'audio/ogg', markStatus: 'completed' });
        setReloadVersion((v) => v + 1);
        pushToast(`Re-encoded ${assetPath.split('/').pop()} to valid Minecraft Ogg Vorbis.`, 'success');
        return true;
      } catch (err) {
        pushToast(err instanceof Error ? err.message : 'Failed to repair audio file.', 'error');
        return false;
      }
    },
    [readAssetData, saveAssetEdit, pushToast]
  );

  const linkSoundInSoundsJson = useCallback(
    async (assetPath: string, eventName: string, replaceVanilla = false): Promise<boolean> => {
      const cleanEvent = eventName.trim();
      if (!cleanEvent) {
        pushToast('Enter a valid sound event name (e.g. entity.creeper.hurt).', 'warning');
        return false;
      }
      const soundId = assetPathToSoundId(assetPath);
      const bin = await readAssetData('assets/minecraft/sounds.json');
      let registry: Record<string, { replace?: boolean; subtitle?: string; sounds: unknown[] }> = {};
      if (bin) {
        try {
          registry = JSON.parse(new TextDecoder().decode(bin.data));
        } catch {
          registry = {};
        }
      }
      const existing = registry[cleanEvent] ?? { sounds: [] };
      const alreadyHas = existing.sounds.some((s) => {
        const n = typeof s === 'string' ? s : (s as { name?: string })?.name;
        return n?.replace(/^minecraft:/i, '').toLowerCase() === soundId;
      });
      if (!alreadyHas) {
        existing.sounds = [...existing.sounds, { name: soundId, volume: 1, pitch: 1, weight: 1 }];
      }
      if (replaceVanilla) existing.replace = true;
      registry[cleanEvent] = existing;
      const pretty = JSON.stringify(registry, null, 2);
      await saveAssetEdit('assets/minecraft/sounds.json', pretty, { mimeType: 'application/json' });
      pushToast(`Linked "${soundId}" under ${cleanEvent} in sounds.json.`, 'success');
      return true;
    },
    [readAssetData, saveAssetEdit, pushToast]
  );

  // Manage optional background fs.watch for external edits in the pushed pack folder
  useEffect(() => {
    const bridge = getDesktopBridge();
    if (!bridge || !isDesktop) return;
    if (!preferences.watchExternalPackChanges || !activeProject || !nativeMinecraftPath) {
      void bridge.stopPackFolderWatch();
      return;
    }
    void bridge.startPackFolderWatch(nativeMinecraftPath, activeProject.name);
    const unsub = bridge.onExternalPackChanged((payload) => {
      setExternalChangedPaths((prev) => {
        const next = new Set(prev);
        for (const p of payload.changedPaths) next.add(p);
        return Array.from(next);
      });
    });
    return () => {
      unsub();
      void bridge.stopPackFolderWatch();
    };
  }, [isDesktop, preferences.watchExternalPackChanges, activeProject?.name, nativeMinecraftPath]);

  const registerUndoRedo = useCallback((handlers: { undo?: () => void; redo?: () => void }) => {
    undoRedoRef.current = handlers;
  }, []);

  const triggerUndo = useCallback(() => undoRedoRef.current.undo?.(), []);
  const triggerRedo = useCallback(() => undoRedoRef.current.redo?.(), []);

  return (
    <ProjectContext.Provider
      value={{
        storageMode,
        isDesktop,
        appVersion,
        webRoute,
        navigateToApp,
        navigateToLanding,
        minecraftDirHandle,
        connectMinecraftFolder,
        nativeMinecraftPath,
        nativeMinecraftExists,
        nativeDetectedJars,
        browseNativeMinecraftDir,
        importNativeJar,
        openPackItUpNative,
        openResourcePacksInExplorer,
        updaterStatus,
        showRestartPrompt,
        dismissRestartPrompt,
        openRestartPrompt,
        checkForUpdates,
        downloadUpdate,
        restartToApplyUpdate,
        setAutoUpdateEnabled,
        hasUnsavedChanges,
        jars,
        projects,
        refreshLibrary,
        importJar,
        removeJar,
        jarLoadProgress,
        clearJarProgress,
        soundIndexSummary,
        loadVanillaSoundsFromFolder,
        selectVanillaSoundIndex,
        refreshNativeSounds,
        screen,
        activeProject,
        assets,
        allAssetsCount,
        editsMap,
        activePath,
        setActivePath,
        selectedPaths,
        toggleSelectPath,
        setSelectedPaths,
        clearSelection,
        batchGradingActive,
        setBatchGradingActive,
        navMode,
        setNavMode,
        activeModal,
        setActiveModal,
        helpSection,
        setHelpSection,
        openHelpCenter,
        preferences,
        updatePreferences,
        setTreeTagOrder,
        telemetry,
        updateTelemetry,
        toasts,
        pushToast,
        dismissToast,
        createProject,
        openProject,
        duplicateProject,
        removeProject,
        updateActiveProject,
        closeToLauncher,
        readAssetData,
        readVanillaAssetData,
        saveAssetEdit,
        applyBatchEdits,
        lastBatchUndo,
        undoLastBatchEdit,
        resetAssetToVanilla,
        setAssetStatuses,
        openPackItUpFile,
        saveDeltaProject,
        exportResourcePack,
        exportResourcePackWithOptions,
        pushToGame,
        pushingToGame,
        lastPushSummary,
        reloadVersion,
        externalChangedPaths,
        dismissExternalChanges,
        revealAssetInExplorer,
        reloadFromDisk,
        fixAndReencodeOgg,
        linkSoundInSoundsJson,
        openExternalPackAsProject,
        issues,
        setMigrationIssues,
        progressStats,
        refreshTextValidation,
        registerUndoRedo,
        triggerUndo,
        triggerRedo,
        registerActiveEditorGuard,
        hasActiveEditorDirty,
        pendingUnsavedPrompt,
        unsavedPromptSaving,
        resolveUnsavedPrompt,
      }}
    >
      {children}
    </ProjectContext.Provider>
  );
};

export function useProject(): ProjectContextValue {
  const ctx = useContext(ProjectContext);
  if (!ctx) throw new Error('useProject must be used inside ProjectProvider');
  return ctx;
}
