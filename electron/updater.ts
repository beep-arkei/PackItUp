import { app } from 'electron';
import { autoUpdater } from 'electron-updater';
import { spawn } from 'node:child_process';
import { createWriteStream, existsSync, readFileSync } from 'node:fs';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { UpdaterBuildType, UpdaterStatus } from './types';
import {
  cleanReleaseNotes,
  extractVersionFromAssetName,
  isNewerVersion,
  parseSemver,
  resolveGitHubRepo,
} from './semver';

interface UpdaterSettings {
  autoUpdateEnabled: boolean;
}

interface GitHubReleaseAsset {
  name: string;
  size: number;
  browser_download_url: string;
}

interface GitHubReleasePayload {
  tag_name: string;
  body?: string | null;
  assets: GitHubReleaseAsset[];
}

const CHECK_DELAY_MS = 5000;
const CHECK_INTERVAL_MS = 4 * 60 * 60 * 1000; // 4 hours

function readPackageJson(): Record<string, unknown> {
  try {
    const pkgPath = path.join(__dirname, '../package.json');
    if (existsSync(pkgPath)) {
      return JSON.parse(readFileSync(pkgPath, 'utf8')) as Record<string, unknown>;
    }
  } catch {
    // ignore
  }
  return {};
}

function normalizeReleaseNotes(notes: unknown): string | null {
  return cleanReleaseNotes(notes);
}

export class PackItUpUpdater {
  private readonly portableExePath: string;
  private readonly buildType: UpdaterBuildType;
  private readonly repo: { owner: string; repo: string } | null;
  private readonly settingsPath: string;
  private readonly onStatus: (status: UpdaterStatus) => void;

  private status: UpdaterStatus;
  private pendingPortableAsset: GitHubReleaseAsset | null = null;
  private stagedPortablePath: string | null = null;
  private initialTimer: NodeJS.Timeout | null = null;
  private intervalTimer: NodeJS.Timeout | null = null;
  private isDownloading = false;

  constructor(onStatus: (status: UpdaterStatus) => void) {
    this.onStatus = onStatus;
    this.portableExePath = process.env.PORTABLE_EXECUTABLE_FILE || '';
    this.buildType = this.portableExePath ? 'portable' : 'installer';
    this.repo = resolveGitHubRepo(readPackageJson());
    this.settingsPath = path.join(app.getPath('userData'), 'settings.json');

    const persisted = this.loadSettings();
    this.status = {
      state: 'idle',
      currentVersion: app.getVersion(),
      latestVersion: null,
      releaseNotes: null,
      percent: 0,
      bytesPerSecond: 0,
      buildType: this.buildType,
      autoUpdateEnabled: persisted.autoUpdateEnabled,
      lastCheckedAt: null,
      errorMessage: null,
      isManualCheck: false,
    };

    if (this.buildType === 'installer') {
      this.configureNsisUpdater();
    }
  }

  private loadSettings(): UpdaterSettings {
    try {
      if (existsSync(this.settingsPath)) {
        const parsed = JSON.parse(readFileSync(this.settingsPath, 'utf8')) as Partial<UpdaterSettings>;
        return { autoUpdateEnabled: Boolean(parsed.autoUpdateEnabled) };
      }
    } catch {
      // ignore malformed settings
    }
    return { autoUpdateEnabled: false };
  }

  private async saveSettings(settings: UpdaterSettings): Promise<void> {
    try {
      await fs.mkdir(path.dirname(this.settingsPath), { recursive: true });
      let existing: Record<string, unknown> = {};
      if (existsSync(this.settingsPath)) {
        try {
          existing = JSON.parse(readFileSync(this.settingsPath, 'utf8')) as Record<string, unknown>;
        } catch {
          existing = {};
        }
      }
      await fs.writeFile(
        this.settingsPath,
        JSON.stringify({ ...existing, ...settings }, null, 2),
        'utf8'
      );
    } catch {
      // ignore persistence error
    }
  }

  private emit(patch: Partial<UpdaterStatus>): void {
    this.status = { ...this.status, ...patch };
    this.onStatus(this.getStatus());
  }

  public getStatus(): UpdaterStatus {
    return { ...this.status };
  }

  private isUpdateNetworkAllowed(): boolean {
    return app.isPackaged || process.env.PACKITUP_MOCK_UPDATE === '1';
  }

  private configureNsisUpdater(): void {
    autoUpdater.autoDownload = this.status.autoUpdateEnabled;
    autoUpdater.autoInstallOnAppQuit = false;
    autoUpdater.allowPrerelease = false;

    autoUpdater.on('checking-for-update', () => {
      this.emit({ state: 'checking', errorMessage: null });
    });

    autoUpdater.on('update-available', (info) => {
      this.emit({
        state: 'available',
        latestVersion: info.version,
        releaseNotes: normalizeReleaseNotes(info.releaseNotes),
        percent: 0,
        bytesPerSecond: 0,
        lastCheckedAt: Date.now(),
        errorMessage: null,
      });
    });

    autoUpdater.on('update-not-available', () => {
      this.emit({
        state: 'up-to-date',
        latestVersion: app.getVersion(),
        percent: 0,
        bytesPerSecond: 0,
        lastCheckedAt: Date.now(),
        errorMessage: null,
      });
    });

    autoUpdater.on('download-progress', (prog) => {
      this.emit({
        state: 'downloading',
        percent: Math.max(0, Math.min(100, Math.round(prog.percent))),
        bytesPerSecond: Math.max(0, Math.round(prog.bytesPerSecond)),
        errorMessage: null,
      });
    });

    autoUpdater.on('update-downloaded', (info) => {
      this.isDownloading = false;
      this.emit({
        state: 'downloaded',
        latestVersion: info.version ?? this.status.latestVersion,
        releaseNotes: normalizeReleaseNotes(info.releaseNotes) ?? this.status.releaseNotes,
        percent: 100,
        bytesPerSecond: 0,
        errorMessage: null,
      });
    });

    autoUpdater.on('error', (err) => {
      this.isDownloading = false;
      if (this.status.isManualCheck) {
        this.emit({
          state: 'error',
          errorMessage: err instanceof Error ? err.message : 'Update check failed.',
          lastCheckedAt: Date.now(),
        });
      } else {
        // Silently swallow offline/network errors on background checks
        this.emit({ state: 'idle', bytesPerSecond: 0 });
      }
    });
  }

  public startSchedule(): void {
    if (!this.isUpdateNetworkAllowed()) return;
    this.stopSchedule();
    this.initialTimer = setTimeout(() => {
      void this.checkForUpdates(false);
    }, CHECK_DELAY_MS);
    this.intervalTimer = setInterval(() => {
      void this.checkForUpdates(false);
    }, CHECK_INTERVAL_MS);
  }

  public stopSchedule(): void {
    if (this.initialTimer) {
      clearTimeout(this.initialTimer);
      this.initialTimer = null;
    }
    if (this.intervalTimer) {
      clearInterval(this.intervalTimer);
      this.intervalTimer = null;
    }
  }

  public async checkForUpdates(manual = true): Promise<UpdaterStatus> {
    if (!this.isUpdateNetworkAllowed()) {
      this.emit({
        state: manual ? 'up-to-date' : 'idle',
        latestVersion: app.getVersion(),
        lastCheckedAt: Date.now(),
        errorMessage: null,
        isManualCheck: manual,
      });
      return this.getStatus();
    }

    if (this.status.state === 'downloading' || this.status.state === 'downloaded') {
      return this.getStatus();
    }

    this.emit({ state: 'checking', errorMessage: null, isManualCheck: manual });

    if (this.buildType === 'installer') {
      try {
        autoUpdater.autoDownload = this.status.autoUpdateEnabled;
        await autoUpdater.checkForUpdates();
      } catch (err) {
        if (manual) {
          this.emit({
            state: 'error',
            errorMessage: err instanceof Error ? err.message : 'Could not check for updates.',
            lastCheckedAt: Date.now(),
          });
        } else {
          this.emit({ state: 'idle' });
        }
      }
      return this.getStatus();
    }

    // Mode B — Standalone Portable .exe via GitHub Releases API
    if (!this.repo) {
      this.emit({
        state: manual ? 'error' : 'idle',
        errorMessage: manual ? 'GitHub repository metadata missing in package.json.' : null,
        lastCheckedAt: Date.now(),
      });
      return this.getStatus();
    }

    try {
      const apiUrl = `https://api.github.com/repos/${this.repo.owner}/${this.repo.repo}/releases/latest`;
      const res = await fetch(apiUrl, {
        headers: {
          Accept: 'application/vnd.github+json',
          'User-Agent': 'PackItUp-Updater',
        },
      });
      if (!res.ok) {
        throw new Error(
          res.status === 404
            ? 'No published release found.'
            : res.status === 403
              ? 'GitHub API rate limit reached.'
              : `GitHub API returned HTTP ${res.status}.`
        );
      }

      const release = (await res.json()) as GitHubReleasePayload;
      const latestTag = release.tag_name ?? '';
      const portableAsset = release.assets.find(
        (a) => /portable/i.test(a.name) && a.name.toLowerCase().endsWith('.exe')
      );

      const candidateVersion = parseSemver(latestTag)
        ? latestTag.replace(/^v/i, '')
        : portableAsset
          ? extractVersionFromAssetName(portableAsset.name)
          : null;

      if (!candidateVersion || !isNewerVersion(candidateVersion, app.getVersion())) {
        this.pendingPortableAsset = null;
        this.emit({
          state: 'up-to-date',
          latestVersion: app.getVersion(),
          lastCheckedAt: Date.now(),
          errorMessage: null,
        });
        return this.getStatus();
      }

      if (!portableAsset) {
        throw new Error(`Release ${latestTag} does not include a Portable .exe asset.`);
      }

      this.pendingPortableAsset = portableAsset;
      this.emit({
        state: 'available',
        latestVersion: candidateVersion,
        releaseNotes: normalizeReleaseNotes(release.body),
        percent: 0,
        bytesPerSecond: 0,
        lastCheckedAt: Date.now(),
        errorMessage: null,
      });

      if (this.status.autoUpdateEnabled) {
        void this.downloadUpdate();
      }
    } catch (err) {
      if (manual) {
        this.emit({
          state: 'error',
          errorMessage: err instanceof Error ? err.message : 'Unable to check GitHub Releases.',
          lastCheckedAt: Date.now(),
        });
      } else {
        this.emit({ state: 'idle' });
      }
    }

    return this.getStatus();
  }

  public async downloadUpdate(): Promise<void> {
    if (this.isDownloading || this.status.state === 'downloaded') return;
    if (!this.isUpdateNetworkAllowed()) return;

    if (this.buildType === 'installer') {
      this.isDownloading = true;
      this.emit({ state: 'downloading', percent: 0, bytesPerSecond: 0, errorMessage: null });
      try {
        await autoUpdater.downloadUpdate();
      } catch (err) {
        this.isDownloading = false;
        this.emit({
          state: 'error',
          errorMessage: err instanceof Error ? err.message : 'Download failed.',
        });
      }
      return;
    }

    // Mode B — Stream-download Portable .exe and verify byte size
    const asset = this.pendingPortableAsset;
    if (!asset || !this.portableExePath) {
      this.emit({ state: 'error', errorMessage: 'No portable update asset available.' });
      return;
    }

    const stagingPath = `${this.portableExePath}.update`;
    this.isDownloading = true;
    this.emit({ state: 'downloading', percent: 0, bytesPerSecond: 0, errorMessage: null });

    try {
      const res = await fetch(asset.browser_download_url, {
        redirect: 'follow',
        headers: { 'User-Agent': 'PackItUp-Updater' },
      });
      if (!res.ok || !res.body) {
        throw new Error(`Download failed with HTTP ${res.status}.`);
      }

      const fileStream = createWriteStream(stagingPath);
      const reader = res.body.getReader();
      let received = 0;
      const expected = asset.size;
      const startMs = Date.now();
      let lastEmitMs = 0;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (!value) continue;
        received += value.byteLength;
        await new Promise<void>((resolve, reject) => {
          fileStream.write(Buffer.from(value), (err) => (err ? reject(err) : resolve()));
        });

        const now = Date.now();
        if (now - lastEmitMs >= 120 || received === expected) {
          lastEmitMs = now;
          const elapsedSec = Math.max(0.1, (now - startMs) / 1000);
          const pct = expected > 0 ? Math.min(99, Math.round((received / expected) * 100)) : 0;
          this.emit({
            state: 'downloading',
            percent: pct,
            bytesPerSecond: Math.round(received / elapsedSec),
          });
        }
      }

      await new Promise<void>((resolve, reject) => {
        fileStream.end((err: Error | null | undefined) => (err ? reject(err) : resolve()));
      });

      const stat = await fs.stat(stagingPath);
      if (expected > 0 && stat.size !== expected) {
        await fs.unlink(stagingPath).catch(() => undefined);
        throw new Error(`Downloaded size mismatch (${stat.size} vs expected ${expected} bytes).`);
      }

      this.stagedPortablePath = stagingPath;
      this.isDownloading = false;
      this.emit({
        state: 'downloaded',
        percent: 100,
        bytesPerSecond: 0,
        errorMessage: null,
      });
    } catch (err) {
      this.isDownloading = false;
      await fs.unlink(stagingPath).catch(() => undefined);
      this.emit({
        state: 'error',
        errorMessage: err instanceof Error ? err.message : 'Portable update download failed.',
      });
    }
  }

  public async setAutoUpdate(enabled: boolean): Promise<UpdaterStatus> {
    await this.saveSettings({ autoUpdateEnabled: enabled });
    if (this.buildType === 'installer') {
      autoUpdater.autoDownload = enabled;
    }
    this.emit({ autoUpdateEnabled: enabled });
    if (enabled && this.status.state === 'available') {
      void this.downloadUpdate();
    }
    return this.getStatus();
  }

  public async restartAndApply(): Promise<void> {
    if (this.status.state !== 'downloaded') return;

    if (this.buildType === 'installer') {
      autoUpdater.quitAndInstall(false, true);
      return;
    }

    // Mode B — Minimal PID-wait swap & relaunch script in %TEMP%
    if (!this.stagedPortablePath || !this.portableExePath || !existsSync(this.stagedPortablePath)) {
      this.emit({ state: 'error', errorMessage: 'Staged update file not found.' });
      return;
    }

    const scriptPath = path.join(os.tmpdir(), `packitup-swap-${process.pid}.cmd`);
    const pid = process.pid;
    const staged = this.stagedPortablePath.replace(/"/g, '');
    const target = this.portableExePath.replace(/"/g, '');

    const bat = [
      '@echo off',
      'setlocal',
      `set "PID=${pid}"`,
      `set "SRC=${staged}"`,
      `set "DST=${target}"`,
      ':waitloop',
      'tasklist /FI "PID eq %PID%" 2>NUL | find /I "%PID%" >NUL',
      'if not errorlevel 1 (',
      '  timeout /t 1 /nobreak >NUL',
      '  goto waitloop',
      ')',
      'timeout /t 1 /nobreak >NUL',
      'move /Y "%SRC%" "%DST%" >NUL',
      'start "" "%DST%"',
      'del "%~f0"',
      '',
    ].join('\r\n');

    await fs.writeFile(scriptPath, bat, 'utf8');

    const child = spawn('cmd.exe', ['/c', scriptPath], {
      detached: true,
      stdio: 'ignore',
      windowsHide: true,
    });
    child.unref();
    app.quit();
  }
}
