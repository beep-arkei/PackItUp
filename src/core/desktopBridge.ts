import type { PackItUpDesktopBridge } from '../../electron/types';

export type {
  ExternalPackChangedFile,
  ExternalPackScanResult,
  ExternalPackWatchPayload,
  ExtractAudioResult,
  NativeEnvironmentInfo,
  NativeExportFile,
  NativeExportOptions,
  NativeJarEntry,
  NativeSoundIndexEntry,
  NativeSoundIndexResult,
  OpenInPaintResult,
  PackItUpDesktopBridge,
  PackItUpUpdaterBridge,
  PaintUpdatedPayload,
  RevealFileResult,
  UpdaterBuildType,
  UpdaterPhase,
  UpdaterStatus,
} from '../../electron/types';

declare global {
  interface Window {
    packitupDesktop?: PackItUpDesktopBridge;
  }
}

export function getDesktopBridge(): PackItUpDesktopBridge | null {
  if (typeof window === 'undefined') return null;
  return window.packitupDesktop ?? null;
}

export function isDesktopApp(): boolean {
  return getDesktopBridge() !== null;
}
