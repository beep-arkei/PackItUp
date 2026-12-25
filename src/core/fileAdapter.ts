import type { StorageMode } from './types';
import { isDesktopApp } from './desktopBridge';
import {
  parseMinecraftAssetIndexJson,
  pickPreferredIndexId,
  type SoundIndexSummary,
} from './assetIndexLoader';

export interface DirectoryPickerWindow extends Window {
  showDirectoryPicker?: (options?: {
    mode?: 'read' | 'readwrite';
    id?: string;
  }) => Promise<FileSystemDirectoryHandle>;
}

export function detectStorageMode(): StorageMode {
  if (isDesktopApp()) {
    return 'native-windows';
  }
  if (typeof window !== 'undefined' && typeof (window as DirectoryPickerWindow).showDirectoryPicker === 'function') {
    return 'chromium-fsa';
  }
  return 'universal';
}

export async function pickMinecraftDirectory(): Promise<FileSystemDirectoryHandle | null> {
  const win = window as DirectoryPickerWindow;
  if (!win.showDirectoryPicker) return null;
  try {
    return await win.showDirectoryPicker({ mode: 'readwrite', id: 'packitup-minecraft' });
  } catch {
    return null;
  }
}

export async function scanDirectoryHandleForJars(
  rootHandle: FileSystemDirectoryHandle
): Promise<File[]> {
  const jars: File[] = [];
  try {
    const versionsDir = await rootHandle.getDirectoryHandle('versions');
    for await (const [, entry] of (versionsDir as unknown as {
      entries: () => AsyncIterable<[string, FileSystemHandle]>;
    }).entries()) {
      if (entry.kind !== 'directory') continue;
      const subDir = entry as FileSystemDirectoryHandle;
      for await (const [fileName, fileEntry] of (subDir as unknown as {
        entries: () => AsyncIterable<[string, FileSystemHandle]>;
      }).entries()) {
        if (fileEntry.kind === 'file' && fileName.toLowerCase().endsWith('.jar')) {
          const f = await (fileEntry as FileSystemFileHandle).getFile();
          jars.push(f);
        }
      }
    }
  } catch {
    // Also check if user directly picked a version directory or folder containing .jar files
    for await (const [fileName, entry] of (rootHandle as unknown as {
      entries: () => AsyncIterable<[string, FileSystemHandle]>;
    }).entries()) {
      if (entry.kind === 'file' && fileName.toLowerCase().endsWith('.jar')) {
        const f = await (entry as FileSystemFileHandle).getFile();
        jars.push(f);
      }
    }
  }
  return jars;
}

export async function writePackToResourcePacksDir(
  minecraftDirHandle: FileSystemDirectoryHandle,
  folderName: string,
  files: Map<string, ArrayBuffer | string>
): Promise<string> {
  const safeName = folderName.replace(/[<>:"/\\|?*]/g, '_').trim() || 'PackItUp_Pack';

  let targetRoot = minecraftDirHandle;
  if (minecraftDirHandle.name.toLowerCase() !== 'resourcepacks') {
    targetRoot = await minecraftDirHandle.getDirectoryHandle('resourcepacks', { create: true });
  }

  const packDir = await targetRoot.getDirectoryHandle(safeName, { create: true });

  for (const [relPath, content] of files.entries()) {
    const parts = relPath.split('/').filter(Boolean);
    const fileName = parts.pop();
    if (!fileName) continue;

    let current = packDir;
    for (const part of parts) {
      current = await current.getDirectoryHandle(part, { create: true });
    }

    const fileHandle = await current.getFileHandle(fileName, { create: true });
    const writable = await fileHandle.createWritable();
    if (typeof content === 'string') {
      await writable.write(content);
    } else {
      await writable.write(new Blob([content]));
    }
    await writable.close();
  }

  return `${targetRoot.name}/${safeName}`;
}

export async function syncDeltaToResourcePacksDir(
  minecraftDirHandle: FileSystemDirectoryHandle,
  folderName: string,
  toWrite: { relativePath: string; data: ArrayBuffer | string }[],
  toDelete: string[]
): Promise<{ location: string; writtenCount: number; deletedCount: number }> {
  const safeName = folderName.replace(/[<>:"/\\|?*]/g, '_').trim() || 'PackItUp_Pack';

  let targetRoot = minecraftDirHandle;
  if (minecraftDirHandle.name.toLowerCase() !== 'resourcepacks') {
    targetRoot = await minecraftDirHandle.getDirectoryHandle('resourcepacks', { create: true });
  }

  const packDir = await targetRoot.getDirectoryHandle(safeName, { create: true });

  let writtenCount = 0;
  for (const item of toWrite) {
    const parts = item.relativePath.split('/').filter(Boolean);
    const fileName = parts.pop();
    if (!fileName) continue;
    let current = packDir;
    for (const part of parts) {
      current = await current.getDirectoryHandle(part, { create: true });
    }
    const fileHandle = await current.getFileHandle(fileName, { create: true });
    const writable = await fileHandle.createWritable();
    if (typeof item.data === 'string') {
      await writable.write(item.data);
    } else {
      await writable.write(new Blob([item.data]));
    }
    await writable.close();
    writtenCount++;
  }

  let deletedCount = 0;
  for (const rel of toDelete) {
    const parts = rel.split('/').filter(Boolean);
    const fileName = parts.pop();
    if (!fileName) continue;
    try {
      let current = packDir;
      for (const part of parts) {
        current = await current.getDirectoryHandle(part);
      }
      await current.removeEntry(fileName);
      deletedCount++;
    } catch {
      // already absent
    }
  }

  return { location: `${targetRoot.name}/${safeName}`, writtenCount, deletedCount };
}

export async function loadAssetIndexFromDirHandle(
  rootHandle: FileSystemDirectoryHandle,
  versionName?: string,
  explicitIndexId?: string
): Promise<SoundIndexSummary | null> {
  try {
    const assetsDir = await rootHandle.getDirectoryHandle('assets');
    const indexesDir = await assetsDir.getDirectoryHandle('indexes');
    const availableIndexes: string[] = [];
    for await (const [name, entry] of (indexesDir as unknown as {
      entries: () => AsyncIterable<[string, FileSystemHandle]>;
    }).entries()) {
      if (entry.kind === 'file' && name.toLowerCase().endsWith('.json')) {
        availableIndexes.push(name.replace(/\.json$/i, ''));
      }
    }
    availableIndexes.sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));
    if (availableIndexes.length === 0) return null;

    let preferredId = explicitIndexId;
    if (!preferredId && versionName) {
      try {
        const versionsDir = await rootHandle.getDirectoryHandle('versions');
        const verDir = await versionsDir.getDirectoryHandle(versionName);
        const verFileHandle = await verDir.getFileHandle(`${versionName}.json`);
        const rawVer = JSON.parse(await (await verFileHandle.getFile()).text()) as {
          assetIndex?: { id?: string };
          assets?: string;
        };
        preferredId = rawVer.assetIndex?.id ?? rawVer.assets;
      } catch {
        // fallback to newest index
      }
    }

    const chosenId = pickPreferredIndexId(availableIndexes, preferredId);
    if (!chosenId) return null;

    const idxHandle = await indexesDir.getFileHandle(`${chosenId}.json`);
    const rawJson = await (await idxHandle.getFile()).text();
    const entries = parseMinecraftAssetIndexJson(rawJson);

    return {
      indexId: chosenId,
      sourceLabel: `assets/indexes/${chosenId}.json`,
      entries,
      availableIndexes,
    };
  } catch {
    return null;
  }
}

export async function readAssetObjectFromDirHandle(
  rootHandle: FileSystemDirectoryHandle,
  hash: string
): Promise<ArrayBuffer | null> {
  if (!/^[a-f0-9]{40}$/i.test(hash)) return null;
  const cleanHash = hash.toLowerCase();
  try {
    const assetsDir = await rootHandle.getDirectoryHandle('assets');
    const objectsDir = await assetsDir.getDirectoryHandle('objects');
    const bucketDir = await objectsDir.getDirectoryHandle(cleanHash.slice(0, 2));
    const fileHandle = await bucketDir.getFileHandle(cleanHash);
    const file = await fileHandle.getFile();
    return await file.arrayBuffer();
  } catch {
    return null;
  }
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}
