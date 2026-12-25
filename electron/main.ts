import { app, BrowserWindow, dialog, ipcMain, session, shell } from 'electron';
import { existsSync } from 'node:fs';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type {
  NativeDeltaSyncOptions,
  NativeDeltaSyncResult,
  NativeEnvironmentInfo,
  NativeExportOptions,
  NativeJarEntry,
} from './types';
import { reloadMinecraftWindow } from './minecraftReload';

const isDev = process.argv.includes('--dev') || process.env.PACKITUP_DEV === '1';

let mainWindow: BrowserWindow | null = null;

function getDefaultMinecraftDir(): string {
  if (process.platform === 'win32') {
    const appData = process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming');
    return path.join(appData, '.minecraft');
  }
  if (process.platform === 'darwin') {
    return path.join(os.homedir(), 'Library', 'Application Support', 'minecraft');
  }
  return path.join(os.homedir(), '.minecraft');
}

function createWindow(): void {
  const iconPath = path.join(__dirname, '../build/icon.ico');

  mainWindow = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 1100,
    minHeight: 700,
    backgroundColor: '#121214',
    ...(existsSync(iconPath) ? { icon: iconPath } : {}),
    titleBarStyle: 'hidden',
    titleBarOverlay: {
      color: '#121214',
      symbolColor: '#a1a1aa',
      height: 28,
    },
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
    show: true,
  });

  mainWindow.once('ready-to-show', () => {
    mainWindow?.show();
    mainWindow?.focus();
  });

  mainWindow.webContents.on('did-fail-load', (_event, errorCode, errorDescription) => {
    console.error('[PackItUp] did-fail-load:', errorCode, errorDescription);
    mainWindow?.show();
  });

  // Open external links in OS default browser
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://') || url.startsWith('http://')) {
      void shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  if (isDev) {
    void mainWindow.loadURL('http://localhost:5173');
  } else {
    void mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

async function scanJarsInDir(dirPath: string): Promise<NativeJarEntry[]> {
  const results: NativeJarEntry[] = [];
  if (!dirPath || !existsSync(dirPath)) return results;

  const versionsDir = path.join(dirPath, 'versions');
  if (existsSync(versionsDir)) {
    try {
      const entries = await fs.readdir(versionsDir, { withFileTypes: true });
      for (const entry of entries) {
        if (!entry.isDirectory()) continue;
        const subDir = path.join(versionsDir, entry.name);
        try {
          const files = await fs.readdir(subDir, { withFileTypes: true });
          for (const f of files) {
            if (f.isFile() && f.name.toLowerCase().endsWith('.jar')) {
              const fullPath = path.join(subDir, f.name);
              const stat = await fs.stat(fullPath);
              results.push({
                versionDirName: entry.name,
                fileName: f.name,
                fullPath,
                sizeBytes: stat.size,
              });
            }
          }
        } catch {
          // Skip unreadable subdirectories
        }
      }
    } catch {
      // Ignore if versions directory cannot be read
    }
  }

  // Also check direct .jar files if user picked a custom launcher or version folder
  if (results.length === 0) {
    try {
      const entries = await fs.readdir(dirPath, { withFileTypes: true });
      for (const entry of entries) {
        if (entry.isFile() && entry.name.toLowerCase().endsWith('.jar')) {
          const fullPath = path.join(dirPath, entry.name);
          const stat = await fs.stat(fullPath);
          results.push({
            versionDirName: path.basename(dirPath),
            fileName: entry.name,
            fullPath,
            sizeBytes: stat.size,
          });
        }
      }
    } catch {
      // Ignore
    }
  }

  return results.sort((a, b) => b.versionDirName.localeCompare(a.versionDirName, undefined, { numeric: true }));
}

function registerIpcHandlers(): void {
  ipcMain.handle('packitup:get-env', (): NativeEnvironmentInfo => {
    const defaultPath = getDefaultMinecraftDir();
    return {
      isDesktop: true,
      platform: process.platform,
      defaultMinecraftPath: defaultPath,
      defaultMinecraftExists: existsSync(defaultPath),
      appVersion: app.getVersion(),
    };
  });

  ipcMain.handle('packitup:browse-mc-dir', async () => {
    const win = mainWindow ?? undefined;
    const res = await dialog.showOpenDialog(win!, {
      title: 'Select .minecraft or Launcher Directory',
      properties: ['openDirectory'],
      defaultPath: existsSync(getDefaultMinecraftDir()) ? getDefaultMinecraftDir() : os.homedir(),
    });
    if (res.canceled || res.filePaths.length === 0) return null;
    return res.filePaths[0];
  });

  ipcMain.handle('packitup:scan-jars', async (_evt, dirPath: string) => {
    return scanJarsInDir(dirPath);
  });

  ipcMain.handle('packitup:read-file', async (_evt, filePath: string) => {
    const buf = await fs.readFile(filePath);
    return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
  });

  ipcMain.handle('packitup:save-packitup', async (_evt, defaultName: string, bytes: Uint8Array) => {
    const win = mainWindow ?? undefined;
    const res = await dialog.showSaveDialog(win!, {
      title: 'Save PackItUp Delta Project',
      defaultPath: defaultName.endsWith('.packitup') ? defaultName : `${defaultName}.packitup`,
      filters: [{ name: 'PackItUp Project', extensions: ['packitup'] }],
    });
    if (res.canceled || !res.filePath) return null;
    await fs.writeFile(res.filePath, Buffer.from(bytes));
    return res.filePath;
  });

  ipcMain.handle('packitup:open-packitup', async () => {
    const win = mainWindow ?? undefined;
    const res = await dialog.showOpenDialog(win!, {
      title: 'Open PackItUp Delta Project',
      properties: ['openFile'],
      filters: [{ name: 'PackItUp Project', extensions: ['packitup', 'zip'] }],
    });
    if (res.canceled || res.filePaths.length === 0) return null;
    const filePath = res.filePaths[0];
    const buf = await fs.readFile(filePath);
    return {
      filePath,
      name: path.basename(filePath),
      data: new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength),
    };
  });

  ipcMain.handle('packitup:export-pack', async (_evt, opts: NativeExportOptions) => {
    const safeName = opts.packName.replace(/[<>:"/\\|?*]/g, '_').trim() || 'PackItUp_Pack';
    const baseDir =
      path.basename(opts.minecraftDir).toLowerCase() === 'resourcepacks'
        ? opts.minecraftDir
        : path.join(opts.minecraftDir, 'resourcepacks');

    await fs.mkdir(baseDir, { recursive: true });

    if (opts.format === 'zip') {
      const zipPath = path.join(baseDir, `${safeName}.zip`);
      const single = opts.files[0];
      if (single && typeof single.data !== 'string') {
        await fs.writeFile(zipPath, Buffer.from(single.data));
      }
      return { location: zipPath, fileCount: 1 };
    }

    const packDir = path.join(baseDir, safeName);
    await fs.mkdir(packDir, { recursive: true });

    for (const file of opts.files) {
      const normalizedRel = file.relativePath.replace(/^[/\\]+/, '');
      const fullPath = path.join(packDir, normalizedRel);
      await fs.mkdir(path.dirname(fullPath), { recursive: true });
      if (typeof file.data === 'string') {
        await fs.writeFile(fullPath, file.data, 'utf8');
      } else {
        await fs.writeFile(fullPath, Buffer.from(file.data));
      }
    }

    return { location: packDir, fileCount: opts.files.length };
  });

  ipcMain.handle('packitup:sync-delta', async (_evt, opts: NativeDeltaSyncOptions): Promise<NativeDeltaSyncResult> => {
    const safeName = opts.packName.replace(/[<>:"/\\|?*]/g, '_').trim() || 'PackItUp_Pack';
    const baseDir =
      path.basename(opts.minecraftDir).toLowerCase() === 'resourcepacks'
        ? opts.minecraftDir
        : path.join(opts.minecraftDir, 'resourcepacks');
    const packDir = path.join(baseDir, safeName);
    const resolvedPackDir = path.resolve(packDir);

    const mcmetaExists = existsSync(path.join(packDir, 'pack.mcmeta'));
    const includesMcmeta = opts.toWrite.some(
      (f) => f.relativePath.replace(/^[/\\]+/, '').toLowerCase() === 'pack.mcmeta'
    );

    if (!mcmetaExists && !includesMcmeta) {
      return {
        location: packDir,
        writtenCount: 0,
        deletedCount: 0,
        needsFullSync: true,
      };
    }

    await fs.mkdir(packDir, { recursive: true });

    let writtenCount = 0;
    for (const file of opts.toWrite) {
      const normalizedRel = file.relativePath.replace(/^[/\\]+/, '');
      const fullPath = path.resolve(packDir, normalizedRel);
      if (!fullPath.startsWith(resolvedPackDir + path.sep)) continue;
      await fs.mkdir(path.dirname(fullPath), { recursive: true });
      if (typeof file.data === 'string') {
        await fs.writeFile(fullPath, file.data, 'utf8');
      } else {
        await fs.writeFile(fullPath, Buffer.from(file.data));
      }
      writtenCount++;
    }

    let deletedCount = 0;
    for (const rel of opts.toDelete) {
      const normalizedRel = rel.replace(/^[/\\]+/, '');
      const fullPath = path.resolve(packDir, normalizedRel);
      if (!fullPath.startsWith(resolvedPackDir + path.sep)) continue;
      try {
        await fs.unlink(fullPath);
        deletedCount++;
      } catch {
        // already removed
      }
    }

    return {
      location: packDir,
      writtenCount,
      deletedCount,
      needsFullSync: false,
    };
  });

  ipcMain.handle('packitup:reload-minecraft', async () => {
    return reloadMinecraftWindow();
  });

  ipcMain.handle('packitup:focus-self', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
  });

  ipcMain.handle('packitup:open-resourcepacks', async (_evt, minecraftDir: string) => {
    const rpDir =
      path.basename(minecraftDir).toLowerCase() === 'resourcepacks'
        ? minecraftDir
        : path.join(minecraftDir, 'resourcepacks');
    await fs.mkdir(rpDir, { recursive: true });
    await shell.openPath(rpDir);
  });

  ipcMain.handle('packitup:set-titlebar-theme', (_evt, bgHex: string, symbolHex: string) => {
    if (mainWindow && process.platform === 'win32') {
      mainWindow.setTitleBarOverlay({
        color: bgHex,
        symbolColor: symbolHex,
        height: 28,
      });
    }
  });
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
  });

  app.whenReady().then(() => {
    session.defaultSession.setPermissionRequestHandler((_webContents, permission, callback) => {
      if (permission === 'media') {
        callback(true);
        return;
      }
      callback(false);
    });

    registerIpcHandlers();
    createWindow();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });
}

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
