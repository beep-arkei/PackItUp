import type { PackItUpDesktopBridge } from '../../electron/types';

export type {
  NativeEnvironmentInfo,
  NativeExportFile,
  NativeExportOptions,
  NativeJarEntry,
  OpenInPaintResult,
  PackItUpDesktopBridge,
  PaintUpdatedPayload,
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
