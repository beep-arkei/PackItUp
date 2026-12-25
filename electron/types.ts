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

export interface PackItUpDesktopBridge {
  getEnvironment: () => Promise<NativeEnvironmentInfo>;
  browseMinecraftDir: () => Promise<string | null>;
  scanVersionJars: (dirPath: string) => Promise<NativeJarEntry[]>;
  readFileBytes: (filePath: string) => Promise<Uint8Array>;
  savePackItUpDialog: (defaultName: string, bytes: Uint8Array) => Promise<string | null>;
  openPackItUpDialog: () => Promise<{ filePath: string; name: string; data: Uint8Array } | null>;
  exportResourcePack: (opts: NativeExportOptions) => Promise<{ location: string; fileCount: number }>;
  openResourcePacksFolder: (minecraftDir: string) => Promise<void>;
  setTitleBarTheme: (bgHex: string, symbolHex: string) => Promise<void>;
}
