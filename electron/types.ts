export interface NativeEnvironmentInfo {
  isDesktop: true;
  platform: string;
  defaultMinecraftPath: string;
  defaultMinecraftExists: boolean;
  appVersion: string;
}

export interface NativeJarEntry {
  versionDirName: string;
  fileName: string;
  fullPath: string;
  sizeBytes: number;
}

export interface NativeExportFile {
  relativePath: string;
  data: Uint8Array | string;
}

export interface NativeExportOptions {
  minecraftDir: string;
  packName: string;
  format: 'folder' | 'zip';
  files: NativeExportFile[];
}

export interface NativeDeltaSyncOptions {
  minecraftDir: string;
  packName: string;
  toWrite: NativeExportFile[];
  toDelete: string[];
}

export interface NativeDeltaSyncResult {
  location: string;
  writtenCount: number;
  deletedCount: number;
  needsFullSync: boolean;
}

export interface MinecraftReloadResult {
  status: 'reloaded' | 'not-running' | 'focus-failed' | 'admin-blocked' | 'unsupported';
  windowTitle?: string;
  error?: string;
}

export type OpenInPaintResult =
  | { sessionId: string; tempPath: string }
  | { error: string };

export interface PaintUpdatedPayload {
  sessionId: string;
  data: Uint8Array;
}

export interface NativeSoundIndexEntry {
  path: string;
  hash: string;
  sizeBytes: number;
}

export interface NativeSoundIndexResult {
  indexId: string;
  availableIndexes: string[];
  entries: NativeSoundIndexEntry[];
}

export type RevealFileResult =
  | { fullPath: string; materialized: boolean }
  | { error: string };

export interface ExternalPackChangedFile {
  relativePath: string;
  data: Uint8Array;
  hash: string;
  isNew: boolean;
}

export interface ExternalPackScanResult {
  packDir: string;
  exists: boolean;
  changed: ExternalPackChangedFile[];
}

export interface ExternalPackWatchPayload {
  packName: string;
  changedPaths: string[];
}

export type ExtractAudioResult =
  | { wavBytes: Uint8Array }
  | { error: string };

export interface NativeMediaFilePick {
  fullPath: string;
  name: string;
  sizeBytes: number;
}

export type UpdaterPhase =
  | 'idle'
  | 'checking'
  | 'available'
  | 'downloading'
  | 'downloaded'
  | 'up-to-date'
  | 'error';

export type UpdaterBuildType = 'installer' | 'portable';

export interface UpdaterStatus {
  state: UpdaterPhase;
  currentVersion: string;
  latestVersion: string | null;
  releaseNotes: string | null;
  percent: number;
  bytesPerSecond: number;
  buildType: UpdaterBuildType;
  autoUpdateEnabled: boolean;
  lastCheckedAt: number | null;
  errorMessage: string | null;
  isManualCheck: boolean;
}

export interface PackItUpUpdaterBridge {
  getStatus: () => Promise<UpdaterStatus>;
  checkForUpdates: () => Promise<UpdaterStatus>;
  downloadUpdate: () => Promise<void>;
  restartAndApply: () => Promise<void>;
  setAutoUpdate: (enabled: boolean) => Promise<UpdaterStatus>;
  onStatusChange: (cb: (status: UpdaterStatus) => void) => () => void;
}

export interface PackItUpDesktopBridge {
  getEnvironment: () => Promise<NativeEnvironmentInfo>;
  browseMinecraftDir: () => Promise<string | null>;
  scanVersionJars: (dirPath: string) => Promise<NativeJarEntry[]>;
  readFileBytes: (filePath: string) => Promise<Uint8Array>;
  savePackItUpDialog: (defaultName: string, bytes: Uint8Array) => Promise<string | null>;
  openPackItUpDialog: () => Promise<{ filePath: string; name: string; data: Uint8Array } | null>;
  exportResourcePack: (opts: NativeExportOptions) => Promise<{ location: string; fileCount: number }>;
  syncResourcePackDelta: (opts: NativeDeltaSyncOptions) => Promise<NativeDeltaSyncResult>;
  reloadMinecraftWindow: () => Promise<MinecraftReloadResult>;
  focusPackItUpWindow: () => Promise<void>;
  openResourcePacksFolder: (minecraftDir: string) => Promise<void>;
  setTitleBarTheme: (bgHex: string, symbolHex: string) => Promise<void>;
  openInPaint: (suggestedName: string, pngBytes: Uint8Array) => Promise<OpenInPaintResult>;
  stopPaintWatch: (sessionId: string) => Promise<void>;
  onPaintFileUpdated: (cb: (payload: PaintUpdatedPayload) => void) => () => void;
  onConfirmClose: (cb: () => void) => () => void;
  respondConfirmClose: (shouldClose: boolean) => Promise<void>;
  setSplashStatus: (status: string) => Promise<void>;
  notifyAppReady: () => Promise<void>;
  resolveAssetIndex: (
    minecraftDir: string,
    versionName?: string,
    explicitIndexId?: string
  ) => Promise<NativeSoundIndexResult | null>;
  readAssetObject: (minecraftDir: string, hash: string) => Promise<Uint8Array | null>;
  revealFileInExplorer: (
    minecraftDir: string,
    packName: string,
    relativePackPath: string,
    materializeBytes?: Uint8Array
  ) => Promise<RevealFileResult>;
  scanExternalPackChanges: (
    minecraftDir: string,
    packName: string,
    knownHashes: Record<string, string>
  ) => Promise<ExternalPackScanResult>;
  readPackFileFromDisk: (
    minecraftDir: string,
    packName: string,
    relativePackPath: string
  ) => Promise<{ data: Uint8Array; hash: string } | null>;
  startPackFolderWatch: (minecraftDir: string, packName: string) => Promise<boolean>;
  stopPackFolderWatch: () => Promise<void>;
  onExternalPackChanged: (cb: (payload: ExternalPackWatchPayload) => void) => () => void;
  extractAudioWithFfmpeg: (fileName: string, bytes: Uint8Array) => Promise<ExtractAudioResult>;
  getPathForFile: (file: File) => string;
  pickMediaFilesDialog: () => Promise<NativeMediaFilePick[]>;
  relinkMediaFileDialog: (defaultName?: string) => Promise<NativeMediaFilePick | null>;
  statFile: (fullPath: string) => Promise<{ exists: boolean; sizeBytes: number }>;
  revealAbsolutePath: (fullPath: string) => Promise<boolean>;
  setZoomFactor: (factor: number) => void;
  getZoomFactor: () => number;
  readUiSettings: () => Promise<{ uiScale?: number; fontSize?: string } | null>;
  writeUiSettings: (patch: { uiScale?: number; fontSize?: string }) => Promise<void>;
  updater: PackItUpUpdaterBridge;
}
