import { contextBridge, ipcRenderer } from 'electron';
import type { NativeDeltaSyncOptions, NativeExportOptions, PackItUpDesktopBridge } from './types';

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
};

contextBridge.exposeInMainWorld('packitupDesktop', bridge);
