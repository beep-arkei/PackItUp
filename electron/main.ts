import { app, BrowserWindow, dialog, ipcMain, session, shell } from 'electron';
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import { existsSync, watch, type FSWatcher } from 'node:fs';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type {
  ExternalPackChangedFile,
  ExternalPackScanResult,
  ExtractAudioResult,
  NativeDeltaSyncOptions,
  NativeDeltaSyncResult,
  NativeEnvironmentInfo,
  NativeExportOptions,
  NativeJarEntry,
  NativeMediaFilePick,
  NativeSoundIndexEntry,
  NativeSoundIndexResult,
  OpenInPaintResult,
  RevealFileResult,
} from './types';
import { reloadMinecraftWindow } from './minecraftReload';
import { PackItUpUpdater } from './updater';

let appUpdater: PackItUpUpdater | null = null;

interface PaintWatchSession {
  dir: string;
  filePath: string;
  watcher: FSWatcher;
  timer?: NodeJS.Timeout;
  lastHash: string;
}

const paintSessions = new Map<string, PaintWatchSession>();
const recentSelfWrites = new Map<string, number>();
let packFolderWatcher: FSWatcher | null = null;
let packFolderWatchDir: string | null = null;
let packFolderWatchName: string | null = null;
let packWatchTimer: NodeJS.Timeout | null = null;
const packWatchPendingPaths = new Set<string>();

const PACK_SCAN_EXTS = new Set([
  '.png',
  '.ogg',
  '.json',
  '.mcmeta',
  '.txt',
  '.properties',
  '.fsh',
  '.vsh',
  '.glsl',
  '.ttf',
  '.otf',
]);

function resolvePackDir(minecraftDir: string, packName: string): { safeName: string; packDir: string; resolvedPackDir: string } {
  const safeName = packName.replace(/[<>:"/\\|?*]/g, '_').trim() || 'PackItUp_Pack';
  const baseDir =
    path.basename(minecraftDir).toLowerCase() === 'resourcepacks'
      ? minecraftDir
      : path.join(minecraftDir, 'resourcepacks');
  const packDir = path.join(baseDir, safeName);
  return { safeName, packDir, resolvedPackDir: path.resolve(packDir) };
}

function recordSelfWrite(fullPath: string): void {
  recentSelfWrites.set(path.resolve(fullPath).toLowerCase(), Date.now());
  if (recentSelfWrites.size > 600) {
    const cutoff = Date.now() - 5000;
    for (const [k, ts] of recentSelfWrites.entries()) {
      if (ts < cutoff) recentSelfWrites.delete(k);
    }
  }
}

function isRecentSelfWrite(fullPath: string): boolean {
  const ts = recentSelfWrites.get(path.resolve(fullPath).toLowerCase());
  return ts !== undefined && Date.now() - ts < 1400;
}

function stopActivePackWatcher(): void {
  if (packWatchTimer) {
    clearTimeout(packWatchTimer);
    packWatchTimer = null;
  }
  packWatchPendingPaths.clear();
  if (packFolderWatcher) {
    try {
      packFolderWatcher.close();
    } catch {
      // ignore
    }
    packFolderWatcher = null;
  }
  packFolderWatchDir = null;
  packFolderWatchName = null;
}

async function collectPackFilesRecursive(
  rootDir: string,
  curDir: string,
  knownHashes: Record<string, string>,
  out: ExternalPackChangedFile[]
): Promise<void> {
  let entries;
  try {
    entries = await fs.readdir(curDir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    const full = path.join(curDir, entry.name);
    if (entry.isDirectory()) {
      await collectPackFilesRecursive(rootDir, full, knownHashes, out);
      continue;
    }
    if (!entry.isFile()) continue;
    const ext = path.extname(entry.name).toLowerCase();
    if (!PACK_SCAN_EXTS.has(ext)) continue;
    try {
      const buf = await fs.readFile(full);
      const hash = crypto.createHash('sha256').update(buf).digest('hex');
      const rel = path.relative(rootDir, full).replace(/\\/g, '/');
      const prevHash = knownHashes[rel] ?? knownHashes[rel.toLowerCase()];
      if (prevHash === hash) continue;
      out.push({
        relativePath: rel,
        data: new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength),
        hash,
        isNew: prevHash === undefined,
      });
    } catch {
      // Skip locked or transient files
    }
  }
}

function isValidPngBuffer(buf: Buffer): boolean {
  return (
    buf.length >= 24 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  );
}

async function cleanupPaintSession(sessionId: string): Promise<void> {
  const s = paintSessions.get(sessionId);
  if (!s) return;
  paintSessions.delete(sessionId);
  if (s.timer) clearTimeout(s.timer);
  try {
    s.watcher.close();
  } catch {
    // ignore
  }
  try {
    await fs.rm(s.dir, { recursive: true, force: true });
  } catch {
    // Paint may still hold a handle; safe to leave in OS temp dir
  }
}

const isDev = process.argv.includes('--dev') || process.env.PACKITUP_DEV === '1';

let mainWindow: BrowserWindow | null = null;
let splashWindow: BrowserWindow | null = null;
let allowWindowClose = false;
let splashStartTime = 0;
let mainReadyToShow = false;
let rendererAppReady = false;
let splashDismissed = false;
let splashFailsafeTimer: NodeJS.Timeout | null = null;

function dismissSplashAndShowMain(): void {
  if (splashDismissed) return;
  splashDismissed = true;
  if (splashFailsafeTimer) {
    clearTimeout(splashFailsafeTimer);
    splashFailsafeTimer = null;
  }

  const elapsed = Date.now() - splashStartTime;
  const waitMs = Math.max(0, 350 - elapsed);

  setTimeout(() => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.show();
      mainWindow.focus();
    }
    if (splashWindow && !splashWindow.isDestroyed()) {
      void splashWindow.webContents
        .executeJavaScript('document.body.classList.add("fade-out")')
        .catch(() => {});
      const ref = splashWindow;
      splashWindow = null;
      setTimeout(() => {
        if (!ref.isDestroyed()) ref.destroy();
      }, 210);
    }
  }, waitMs);
}

function maybeDismissSplash(): void {
  if (mainReadyToShow && rendererAppReady) {
    dismissSplashAndShowMain();
  }
}

function createSplashWindow(): void {
  splashStartTime = Date.now();
  splashDismissed = false;
  mainReadyToShow = false;
  rendererAppReady = false;

  const splashPath = path.join(__dirname, 'splash.html');
  if (!existsSync(splashPath)) return;

  const iconPath = path.join(__dirname, '../build/icon.ico');
  splashWindow = new BrowserWindow({
    width: 400,
    height: 250,
    frame: false,
    resizable: false,
    movable: false,
    center: true,
    backgroundColor: '#121214',
    ...(existsSync(iconPath) ? { icon: iconPath } : {}),
    alwaysOnTop: true,
    skipTaskbar: true,
    show: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  splashWindow.webContents.once('did-finish-load', () => {
    if (!splashWindow || splashWindow.isDestroyed()) return;
    const ver = JSON.stringify(`v${app.getVersion()}`);
    void splashWindow.webContents
      .executeJavaScript(
        `var el = document.getElementById('splash-version'); if (el) el.textContent = ${ver};`
      )
      .catch(() => {});
  });

  void splashWindow.loadFile(splashPath);

  // Failsafe so the main window always reveals even if renderer errors during boot
  splashFailsafeTimer = setTimeout(() => {
    dismissSplashAndShowMain();
  }, 5000);
}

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
    show: false,
  });

  mainWindow.once('ready-to-show', () => {
    mainReadyToShow = true;
    if (!splashWindow) {
      mainWindow?.show();
      mainWindow?.focus();
    } else {
      maybeDismissSplash();
    }
  });

  mainWindow.webContents.on('did-fail-load', (_event, errorCode, errorDescription) => {
    console.error('[PackItUp] did-fail-load:', errorCode, errorDescription);
    dismissSplashAndShowMain();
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

  mainWindow.on('close', (e) => {
    if (allowWindowClose || !mainWindow || mainWindow.isDestroyed()) return;
    e.preventDefault();
    mainWindow.webContents.send('packitup:confirm-close');
  });

  mainWindow.on('closed', () => {
    allowWindowClose = false;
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
      recordSelfWrite(fullPath);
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

  ipcMain.handle(
    'packitup:open-in-paint',
    async (_evt, suggestedName: string, pngBytes: Uint8Array): Promise<OpenInPaintResult> => {
      if (process.platform !== 'win32') {
        return { error: 'Open in Paint is only available on Windows.' };
      }

      const sessionId = crypto.randomUUID();
      const baseName = path.basename(suggestedName || 'texture.png').replace(/[<>:"/\\|?*]/g, '_');
      const fileName = baseName.toLowerCase().endsWith('.png') ? baseName : `${baseName}.png`;
      const sessionDir = path.join(os.tmpdir(), 'packitup-paint', sessionId);
      const filePath = path.join(sessionDir, fileName);

      try {
        await fs.mkdir(sessionDir, { recursive: true });
        const initialBuf = Buffer.from(pngBytes);
        await fs.writeFile(filePath, initialBuf);
        const lastHash = crypto.createHash('sha256').update(initialBuf).digest('hex');

        const watcher = watch(sessionDir, () => {
          const active = paintSessions.get(sessionId);
          if (!active) return;
          if (active.timer) clearTimeout(active.timer);
          active.timer = setTimeout(() => {
            void (async () => {
              const current = paintSessions.get(sessionId);
              if (!current || !mainWindow || mainWindow.isDestroyed()) return;
              try {
                const updated = await fs.readFile(current.filePath);
                if (!isValidPngBuffer(updated)) return;
                const nextHash = crypto.createHash('sha256').update(updated).digest('hex');
                if (nextHash === current.lastHash) return;
                current.lastHash = nextHash;
                mainWindow.webContents.send('packitup:paint-updated', {
                  sessionId,
                  data: new Uint8Array(updated.buffer, updated.byteOffset, updated.byteLength),
                });
              } catch {
                // Ignore transient locked/partial writes during atomic rename
              }
            })();
          }, 220);
        });

        paintSessions.set(sessionId, {
          dir: sessionDir,
          filePath,
          watcher,
          lastHash,
        });

        const spawnErr = await new Promise<string | null>((resolve) => {
          try {
            const child = spawn('mspaint.exe', [filePath], {
              detached: true,
              stdio: 'ignore',
            });
            child.once('error', (err) => resolve(err.message));
            child.once('spawn', () => {
              child.unref();
              resolve(null);
            });
          } catch (err) {
            resolve(err instanceof Error ? err.message : 'Failed to launch mspaint.exe');
          }
        });

        if (spawnErr) {
          await cleanupPaintSession(sessionId);
          return { error: `Could not launch Microsoft Paint: ${spawnErr}` };
        }

        return { sessionId, tempPath: filePath };
      } catch (err) {
        await cleanupPaintSession(sessionId);
        return { error: err instanceof Error ? err.message : 'Failed to open image in Paint.' };
      }
    }
  );

  ipcMain.handle('packitup:stop-paint-watch', async (_evt, sessionId: string) => {
    await cleanupPaintSession(sessionId);
  });

  ipcMain.handle(
    'packitup:resolve-asset-index',
    async (
      _evt,
      minecraftDir: string,
      versionName?: string,
      explicitIndexId?: string
    ): Promise<NativeSoundIndexResult | null> => {
      if (!minecraftDir || !existsSync(minecraftDir)) return null;
      const indexesDir = path.join(minecraftDir, 'assets', 'indexes');
      if (!existsSync(indexesDir)) return null;

      let availableIndexes: string[] = [];
      try {
        const files = await fs.readdir(indexesDir, { withFileTypes: true });
        availableIndexes = files
          .filter((f) => f.isFile() && f.name.toLowerCase().endsWith('.json'))
          .map((f) => f.name.replace(/\.json$/i, ''))
          .sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));
      } catch {
        return null;
      }
      if (availableIndexes.length === 0) return null;

      let preferredId = explicitIndexId;
      if (!preferredId && versionName) {
        const verJsonPath = path.join(minecraftDir, 'versions', versionName, `${versionName}.json`);
        if (existsSync(verJsonPath)) {
          try {
            const parsedVer = JSON.parse(await fs.readFile(verJsonPath, 'utf8')) as {
              assetIndex?: { id?: string };
              assets?: string;
            };
            preferredId = parsedVer.assetIndex?.id ?? parsedVer.assets;
          } catch {
            // ignore
          }
        }
      }

      const chosenId =
        preferredId && availableIndexes.includes(preferredId) ? preferredId : availableIndexes[0];
      const indexFilePath = path.join(indexesDir, `${chosenId}.json`);
      if (!existsSync(indexFilePath)) return null;

      try {
        const raw = JSON.parse(await fs.readFile(indexFilePath, 'utf8')) as {
          objects?: Record<string, { hash?: string; size?: number }>;
        };
        const entries: NativeSoundIndexEntry[] = [];
        for (const [key, meta] of Object.entries(raw.objects ?? {})) {
          const clean = key.replace(/\\/g, '/').replace(/^\/+/, '');
          const lower = clean.toLowerCase();
          if (
            !(lower.startsWith('minecraft/sounds/') && lower.endsWith('.ogg')) &&
            lower !== 'minecraft/sounds.json'
          ) {
            continue;
          }
          const hash = typeof meta?.hash === 'string' ? meta.hash.trim().toLowerCase() : '';
          if (!/^[a-f0-9]{40}$/.test(hash)) continue;
          entries.push({
            path: `assets/${clean}`,
            hash,
            sizeBytes: typeof meta?.size === 'number' ? meta.size : 0,
          });
        }
        entries.sort((a, b) => a.path.localeCompare(b.path));
        return { indexId: chosenId, availableIndexes, entries };
      } catch {
        return null;
      }
    }
  );

  ipcMain.handle(
    'packitup:read-asset-object',
    async (_evt, minecraftDir: string, hash: string): Promise<Uint8Array | null> => {
      if (!minecraftDir || !/^[a-f0-9]{40}$/i.test(hash)) return null;
      const cleanHash = hash.toLowerCase();
      const objPath = path.join(minecraftDir, 'assets', 'objects', cleanHash.slice(0, 2), cleanHash);
      if (!existsSync(objPath)) return null;
      try {
        const buf = await fs.readFile(objPath);
        return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
      } catch {
        return null;
      }
    }
  );

  ipcMain.handle('packitup:updater-status', () => {
    return appUpdater?.getStatus() ?? null;
  });

  ipcMain.handle('packitup:updater-check', async () => {
    return appUpdater?.checkForUpdates(true) ?? null;
  });

  ipcMain.handle('packitup:updater-download', async () => {
    await appUpdater?.downloadUpdate();
  });

  ipcMain.handle('packitup:updater-restart', async () => {
    await appUpdater?.restartAndApply();
  });

  ipcMain.handle('packitup:updater-set-auto', async (_evt, enabled: boolean) => {
    return appUpdater?.setAutoUpdate(Boolean(enabled)) ?? null;
  });

  ipcMain.handle('packitup:read-ui-settings', async () => {
    const settingsPath = path.join(app.getPath('userData'), 'settings.json');
    try {
      if (!existsSync(settingsPath)) return null;
      const raw = await fs.readFile(settingsPath, 'utf8');
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      return {
        uiScale: typeof parsed.uiScale === 'number' ? parsed.uiScale : undefined,
        fontSize: typeof parsed.fontSize === 'string' ? parsed.fontSize : undefined,
      };
    } catch {
      return null;
    }
  });

  ipcMain.handle(
    'packitup:write-ui-settings',
    async (_evt, patch: { uiScale?: number; fontSize?: string }) => {
      const settingsPath = path.join(app.getPath('userData'), 'settings.json');
      try {
        await fs.mkdir(path.dirname(settingsPath), { recursive: true });
        let existing: Record<string, unknown> = {};
        if (existsSync(settingsPath)) {
          try {
            existing = JSON.parse(await fs.readFile(settingsPath, 'utf8')) as Record<string, unknown>;
          } catch {
            existing = {};
          }
        }
        const next: Record<string, unknown> = { ...existing };
        if (typeof patch?.uiScale === 'number' && Number.isFinite(patch.uiScale)) {
          next.uiScale = Math.max(80, Math.min(150, Math.round(patch.uiScale)));
        }
        if (
          patch?.fontSize === 'compact' ||
          patch?.fontSize === 'default' ||
          patch?.fontSize === 'large' ||
          patch?.fontSize === 'xlarge'
        ) {
          next.fontSize = patch.fontSize;
        }
        await fs.writeFile(settingsPath, JSON.stringify(next, null, 2), 'utf8');
      } catch {
        // ignore persistence error
      }
    }
  );

  ipcMain.handle('packitup:confirm-close-response', (_evt, shouldClose: boolean) => {
    if (!shouldClose || !mainWindow || mainWindow.isDestroyed()) return;
    allowWindowClose = true;
    mainWindow.close();
  });

  ipcMain.handle('packitup:splash-status', (_evt, status: string) => {
    if (!splashWindow || splashWindow.isDestroyed()) return;
    const safe = JSON.stringify(String(status || '').slice(0, 80));
    void splashWindow.webContents
      .executeJavaScript(
        `var el = document.getElementById('splash-status'); if (el) el.textContent = ${safe};`
      )
      .catch(() => {});
  });

  ipcMain.handle('packitup:app-ready', () => {
    rendererAppReady = true;
    maybeDismissSplash();
  });

  ipcMain.handle(
    'packitup:reveal-file',
    async (
      _evt,
      minecraftDir: string,
      packName: string,
      relativePackPath: string,
      materializeBytes?: Uint8Array
    ): Promise<RevealFileResult> => {
      if (!minecraftDir || !packName || !relativePackPath) {
        return { error: 'Missing Minecraft folder, pack name, or relative path.' };
      }
      const { packDir, resolvedPackDir } = resolvePackDir(minecraftDir, packName);
      const cleanRel = relativePackPath.replace(/^[/\\]+/, '').replace(/\\/g, '/');
      const fullPath = path.resolve(packDir, cleanRel);
      if (!fullPath.startsWith(resolvedPackDir + path.sep)) {
        return { error: 'Invalid path outside resource pack folder.' };
      }

      let materialized = false;
      try {
        if (!existsSync(fullPath)) {
          if (!materializeBytes) {
            return { error: `File does not exist yet in ${packDir}.` };
          }
          await fs.mkdir(path.dirname(fullPath), { recursive: true });
          recordSelfWrite(fullPath);
          await fs.writeFile(fullPath, Buffer.from(materializeBytes));
          materialized = true;
        }
        shell.showItemInFolder(fullPath);
        return { fullPath, materialized };
      } catch (err) {
        return { error: err instanceof Error ? err.message : 'Failed to reveal file in Explorer.' };
      }
    }
  );

  ipcMain.handle(
    'packitup:scan-external-pack',
    async (
      _evt,
      minecraftDir: string,
      packName: string,
      knownHashes: Record<string, string>
    ): Promise<ExternalPackScanResult> => {
      const { packDir } = resolvePackDir(minecraftDir, packName);
      if (!existsSync(packDir)) {
        return { packDir, exists: false, changed: [] };
      }
      const changed: ExternalPackChangedFile[] = [];
      await collectPackFilesRecursive(packDir, packDir, knownHashes ?? {}, changed);
      return { packDir, exists: true, changed };
    }
  );

  ipcMain.handle(
    'packitup:read-pack-file',
    async (
      _evt,
      minecraftDir: string,
      packName: string,
      relativePackPath: string
    ): Promise<{ data: Uint8Array; hash: string } | null> => {
      const { packDir, resolvedPackDir } = resolvePackDir(minecraftDir, packName);
      const cleanRel = relativePackPath.replace(/^[/\\]+/, '').replace(/\\/g, '/');
      const fullPath = path.resolve(packDir, cleanRel);
      if (!fullPath.startsWith(resolvedPackDir + path.sep) || !existsSync(fullPath)) {
        return null;
      }
      try {
        const buf = await fs.readFile(fullPath);
        const hash = crypto.createHash('sha256').update(buf).digest('hex');
        return {
          data: new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength),
          hash,
        };
      } catch {
        return null;
      }
    }
  );

  ipcMain.handle(
    'packitup:start-pack-watch',
    async (_evt, minecraftDir: string, packName: string): Promise<boolean> => {
      stopActivePackWatcher();
      if (!minecraftDir || !packName) return false;
      const { safeName, packDir } = resolvePackDir(minecraftDir, packName);
      if (!existsSync(packDir)) return false;

      try {
        packFolderWatchDir = packDir;
        packFolderWatchName = safeName;
        packFolderWatcher = watch(packDir, { recursive: true }, (_eventType, filename) => {
          if (!filename || !mainWindow || mainWindow.isDestroyed()) return;
          const rel = String(filename).replace(/\\/g, '/');
          const ext = path.extname(rel).toLowerCase();
          if (!PACK_SCAN_EXTS.has(ext)) return;
          const full = path.join(packDir, rel);
          if (isRecentSelfWrite(full)) return;
          packWatchPendingPaths.add(rel);
          if (packWatchTimer) clearTimeout(packWatchTimer);
          packWatchTimer = setTimeout(() => {
            if (!mainWindow || mainWindow.isDestroyed() || packWatchPendingPaths.size === 0) return;
            const changedPaths = Array.from(packWatchPendingPaths);
            packWatchPendingPaths.clear();
            mainWindow.webContents.send('packitup:external-pack-changed', {
              packName: packFolderWatchName ?? safeName,
              changedPaths,
            });
          }, 400);
        });
        return Boolean(packFolderWatchDir);
      } catch {
        stopActivePackWatcher();
        return false;
      }
    }
  );

  ipcMain.handle('packitup:stop-pack-watch', () => {
    stopActivePackWatcher();
  });

  ipcMain.handle(
    'packitup:extract-audio-ffmpeg',
    async (_evt, fileName: string, bytes: Uint8Array): Promise<ExtractAudioResult> => {
      const tmpDir = path.join(os.tmpdir(), 'packitup-media', crypto.randomUUID());
      const ext = path.extname(fileName || '.mp4').replace(/[^a-zA-Z0-9.]/g, '') || '.mp4';
      const inPath = path.join(tmpDir, `input${ext}`);
      const outPath = path.join(tmpDir, 'output.wav');
      try {
        await fs.mkdir(tmpDir, { recursive: true });
        await fs.writeFile(inPath, Buffer.from(bytes));

        const errMsg = await new Promise<string | null>((resolve) => {
          let stderr = '';
          const child = spawn(
            'ffmpeg',
            ['-y', '-i', inPath, '-vn', '-acodec', 'pcm_s16le', '-ar', '44100', outPath],
            { stdio: ['ignore', 'ignore', 'pipe'] }
          );
          child.stderr?.on('data', (chunk: Buffer) => {
            stderr += chunk.toString('utf8');
          });
          child.once('error', () => {
            resolve('FFmpeg is not installed on PATH. Try converting the file to .mp4/.webm/.ogg.');
          });
          child.once('close', (code) => {
            if (code === 0 && existsSync(outPath)) {
              resolve(null);
            } else if (/does not contain any stream|output file.*empty|no audio/i.test(stderr)) {
              resolve(`No audio track found in ${fileName}.`);
            } else {
              resolve(`FFmpeg could not extract audio from ${fileName} (exit ${code ?? 'err'}).`);
            }
          });
        });

        if (errMsg) return { error: errMsg };
        const wavBuf = await fs.readFile(outPath);
        if (wavBuf.length <= 44) return { error: `No audio track found in ${fileName}.` };
        return { wavBytes: new Uint8Array(wavBuf.buffer, wavBuf.byteOffset, wavBuf.byteLength) };
      } catch (err) {
        return { error: err instanceof Error ? err.message : `Failed to extract audio from ${fileName}.` };
      } finally {
        await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => undefined);
      }
    }
  );

  // Media Bin native path references (zero RAM/copy bloat)
  const mediaDialogFilters = [
    {
      name: 'Media Files',
      extensions: [
        'png', 'jpg', 'jpeg', 'webp', 'bmp', 'gif',
        'mp3', 'wav', 'ogg', 'flac', 'm4a',
        'mp4', 'webm', 'mov', 'mkv', 'm4v',
      ],
    },
    { name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'webp', 'bmp', 'gif'] },
    { name: 'Audio', extensions: ['mp3', 'wav', 'ogg', 'flac', 'm4a'] },
    { name: 'Video', extensions: ['mp4', 'webm', 'mov', 'mkv', 'm4v'] },
  ];

  ipcMain.handle('packitup:pick-media-files', async (): Promise<NativeMediaFilePick[]> => {
    const res = await dialog.showOpenDialog(mainWindow!, {
      title: 'Import Media to Bin (Linked by Reference)',
      properties: ['openFile', 'multiSelections'],
      filters: mediaDialogFilters,
    });
    if (res.canceled || res.filePaths.length === 0) return [];
    const picks: NativeMediaFilePick[] = [];
    for (const fullPath of res.filePaths) {
      try {
        const st = await fs.stat(fullPath);
        if (st.isFile()) {
          picks.push({
            fullPath,
            name: path.basename(fullPath),
            sizeBytes: st.size,
          });
        }
      } catch {
        // skip unreadable entries
      }
    }
    return picks;
  });

  ipcMain.handle(
    'packitup:relink-media-file',
    async (_evt, defaultName?: string): Promise<NativeMediaFilePick | null> => {
      const res = await dialog.showOpenDialog(mainWindow!, {
        title: defaultName ? `Relink "${defaultName}"` : 'Relink Missing Media File',
        properties: ['openFile'],
        filters: mediaDialogFilters,
      });
      if (res.canceled || res.filePaths.length === 0) return null;
      const fullPath = res.filePaths[0];
      try {
        const st = await fs.stat(fullPath);
        if (!st.isFile()) return null;
        return { fullPath, name: path.basename(fullPath), sizeBytes: st.size };
      } catch {
        return null;
      }
    }
  );

  ipcMain.handle(
    'packitup:stat-file',
    async (_evt, fullPath: string): Promise<{ exists: boolean; sizeBytes: number }> => {
      if (!fullPath || typeof fullPath !== 'string') return { exists: false, sizeBytes: 0 };
      try {
        const st = await fs.stat(fullPath);
        return { exists: st.isFile(), sizeBytes: st.size };
      } catch {
        return { exists: false, sizeBytes: 0 };
      }
    }
  );

  ipcMain.handle('packitup:reveal-abs-path', async (_evt, fullPath: string): Promise<boolean> => {
    if (!fullPath || typeof fullPath !== 'string' || !existsSync(fullPath)) return false;
    shell.showItemInFolder(fullPath);
    return true;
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
    createSplashWindow();
    createWindow();

    appUpdater = new PackItUpUpdater((status) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('packitup:updater-changed', status);
      }
    });
    appUpdater.startSchedule();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });
}

app.on('before-quit', () => {
  allowWindowClose = true;
});

app.on('will-quit', () => {
  appUpdater?.stopSchedule();
  stopActivePackWatcher();
  for (const id of Array.from(paintSessions.keys())) {
    const s = paintSessions.get(id);
    if (!s) continue;
    if (s.timer) clearTimeout(s.timer);
    try {
      s.watcher.close();
    } catch {
      // ignore
    }
    paintSessions.delete(id);
  }
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
