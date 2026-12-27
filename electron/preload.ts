import { contextBridge, ipcRenderer, webFrame, webUtils, type IpcRendererEvent } from 'electron';
import type {
  ExternalPackWatchPayload,
  NativeDeltaSyncOptions,
  NativeExportOptions,
  PackItUpDesktopBridge,
  PaintUpdatedPayload,
  UpdaterStatus,
} from './types';

const bridge: PackItUpDesktopBridge = {
  getEnvironment: () => ipcRenderer.invoke('packitup:get-env'),
  browseMinecraftDir: () => ipcRenderer.invoke('packitup:browse-mc-dir'),
  scanVersionJars: (dirPath: string) => ipcRenderer.invoke('packitup:scan-jars', dirPath),
  readFileBytes: (filePath: string) => ipcRenderer.invoke('packitup:read-file', filePath),
  savePackItUpDialog: (defaultName: string, bytes: Uint8Array) =>
    ipcRenderer.invoke('packitup:save-packitup', defaultName, bytes),
  openPackItUpDialog: () => ipcRenderer.invoke('packitup:open-packitup'),
  exportResourcePack: (opts: NativeExportOptions) =>
    ipcRenderer.invoke('packitup:export-pack', opts),
  syncResourcePackDelta: (opts: NativeDeltaSyncOptions) =>
    ipcRenderer.invoke('packitup:sync-delta', opts),
  reloadMinecraftWindow: () => ipcRenderer.invoke('packitup:reload-minecraft'),
  focusPackItUpWindow: () => ipcRenderer.invoke('packitup:focus-self'),
  openResourcePacksFolder: (minecraftDir: string) =>
    ipcRenderer.invoke('packitup:open-resourcepacks', minecraftDir),
  setTitleBarTheme: (bgHex: string, symbolHex: string) =>
    ipcRenderer.invoke('packitup:set-titlebar-theme', bgHex, symbolHex),
  openInPaint: (suggestedName: string, pngBytes: Uint8Array) =>
    ipcRenderer.invoke('packitup:open-in-paint', suggestedName, pngBytes),
  stopPaintWatch: (sessionId: string) =>
    ipcRenderer.invoke('packitup:stop-paint-watch', sessionId),
  onPaintFileUpdated: (cb: (payload: PaintUpdatedPayload) => void) => {
    const listener = (_event: IpcRendererEvent, payload: PaintUpdatedPayload) => {
      cb(payload);
    };
    ipcRenderer.on('packitup:paint-updated', listener);
    return () => {
      ipcRenderer.removeListener('packitup:paint-updated', listener);
    };
  },
  onConfirmClose: (cb: () => void) => {
    const listener = () => {
      cb();
    };
    ipcRenderer.on('packitup:confirm-close', listener);
    return () => {
      ipcRenderer.removeListener('packitup:confirm-close', listener);
    };
  },
  respondConfirmClose: (shouldClose: boolean) =>
    ipcRenderer.invoke('packitup:confirm-close-response', shouldClose),
  setSplashStatus: (status: string) =>
    ipcRenderer.invoke('packitup:splash-status', status),
  notifyAppReady: () =>
    ipcRenderer.invoke('packitup:app-ready'),
  resolveAssetIndex: (minecraftDir: string, versionName?: string, explicitIndexId?: string) =>
    ipcRenderer.invoke('packitup:resolve-asset-index', minecraftDir, versionName, explicitIndexId),
  readAssetObject: (minecraftDir: string, hash: string) =>
    ipcRenderer.invoke('packitup:read-asset-object', minecraftDir, hash),
  revealFileInExplorer: (
    minecraftDir: string,
    packName: string,
    relativePackPath: string,
    materializeBytes?: Uint8Array
  ) =>
    ipcRenderer.invoke('packitup:reveal-file', minecraftDir, packName, relativePackPath, materializeBytes),
  scanExternalPackChanges: (
    minecraftDir: string,
    packName: string,
    knownHashes: Record<string, string>
  ) => ipcRenderer.invoke('packitup:scan-external-pack', minecraftDir, packName, knownHashes),
  readPackFileFromDisk: (minecraftDir: string, packName: string, relativePackPath: string) =>
    ipcRenderer.invoke('packitup:read-pack-file', minecraftDir, packName, relativePackPath),
  startPackFolderWatch: (minecraftDir: string, packName: string) =>
    ipcRenderer.invoke('packitup:start-pack-watch', minecraftDir, packName),
  stopPackFolderWatch: () => ipcRenderer.invoke('packitup:stop-pack-watch'),
  onExternalPackChanged: (cb: (payload: ExternalPackWatchPayload) => void) => {
    const listener = (_event: IpcRendererEvent, payload: ExternalPackWatchPayload) => {
      cb(payload);
    };
    ipcRenderer.on('packitup:external-pack-changed', listener);
    return () => {
      ipcRenderer.removeListener('packitup:external-pack-changed', listener);
    };
  },
  extractAudioWithFfmpeg: (fileName: string, bytes: Uint8Array) =>
    ipcRenderer.invoke('packitup:extract-audio-ffmpeg', fileName, bytes),
  getPathForFile: (file: File) => {
    try {
      return webUtils.getPathForFile(file) || '';
    } catch {
      return '';
    }
  },
  pickMediaFilesDialog: () => ipcRenderer.invoke('packitup:pick-media-files'),
  relinkMediaFileDialog: (defaultName?: string) =>
    ipcRenderer.invoke('packitup:relink-media-file', defaultName),
  statFile: (fullPath: string) => ipcRenderer.invoke('packitup:stat-file', fullPath),
  revealAbsolutePath: (fullPath: string) => ipcRenderer.invoke('packitup:reveal-abs-path', fullPath),
  setZoomFactor: (factor: number) => {
    const clamped = Math.max(0.8, Math.min(1.5, Number.isFinite(factor) ? factor : 1));
    webFrame.setZoomFactor(clamped);
  },
  getZoomFactor: () => webFrame.getZoomFactor(),
  readUiSettings: () => ipcRenderer.invoke('packitup:read-ui-settings'),
  writeUiSettings: (patch: { uiScale?: number; fontSize?: string }) =>
    ipcRenderer.invoke('packitup:write-ui-settings', patch),
  updater: {
    getStatus: () => ipcRenderer.invoke('packitup:updater-status'),
    checkForUpdates: () => ipcRenderer.invoke('packitup:updater-check'),
    downloadUpdate: () => ipcRenderer.invoke('packitup:updater-download'),
    restartAndApply: () => ipcRenderer.invoke('packitup:updater-restart'),
    setAutoUpdate: (enabled: boolean) => ipcRenderer.invoke('packitup:updater-set-auto', enabled),
    onStatusChange: (cb: (status: UpdaterStatus) => void) => {
      const listener = (_event: IpcRendererEvent, status: UpdaterStatus) => {
        cb(status);
      };
      ipcRenderer.on('packitup:updater-changed', listener);
      return () => {
        ipcRenderer.removeListener('packitup:updater-changed', listener);
      };
    },
  },
};

contextBridge.exposeInMainWorld('packitupDesktop', bridge);
