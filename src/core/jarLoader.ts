import JSZip from 'jszip';
import type { JarRecord, StoredBinary } from './types';
import { parseVersionJson, inferFormatFromVersion } from './minecraftVersions';
import { putJarAssetsBatch, putJarRecord } from './db';

export interface LoadProgress {
  current: number;
  total: number;
  currentPath: string;
  phase: 'reading' | 'extracting' | 'complete';
}

const IGNORED_FOLDER_SEGMENTS = ['/saves/', '/logs/', '/mods/', '/libraries/', '/assets/objects/'];

export function mimeFromPath(path: string): string {
  const lower = path.toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.ogg')) return 'audio/ogg';
  if (lower.endsWith('.wav')) return 'audio/wav';
  if (lower.endsWith('.mp3')) return 'audio/mpeg';
  if (lower.endsWith('.flac')) return 'audio/flac';
  if (lower.endsWith('.json') || lower.endsWith('.mcmeta')) return 'application/json';
  if (lower.endsWith('.txt') || lower.endsWith('.fsh') || lower.endsWith('.vsh') || lower.endsWith('.properties')) return 'text/plain';
  if (lower.endsWith('.ttf')) return 'font/ttf';
  if (lower.endsWith('.otf')) return 'font/otf';
  return 'application/octet-stream';
}

/**
 * Lightweight PNG header parser (IHDR width/height) to avoid decoding every texture on import.
 */
export function readPngDimensions(buffer: ArrayBuffer): { width: number; height: number } | null {
  if (buffer.byteLength < 24) return null;
  const view = new DataView(buffer);
  // Check PNG signature 89 50 4E 47 0D 0A 1A 0A
  if (
    view.getUint32(0, false) !== 0x89504e47 ||
    view.getUint32(4, false) !== 0x0d0a1a0a
  ) {
    return null;
  }
  const width = view.getUint32(16, false);
  const height = view.getUint32(20, false);
  if (width > 0 && height > 0) return { width, height };
  return null;
}

export async function loadJarFile(
  file: File,
  onProgress?: (p: LoadProgress) => void
): Promise<JarRecord> {
  onProgress?.({ current: 0, total: 1, currentPath: `Opening ${file.name}...`, phase: 'reading' });

  const zip = await JSZip.loadAsync(file);

  // Parse version.json if present
  let versionName = file.name.replace(/\.jar$/i, '');
  let packFormat = inferFormatFromVersion(versionName);
  let minFormat: [number, number] | number | undefined;
  let maxFormat: [number, number] | number | undefined;

  const versionFile = zip.file('version.json');
  if (versionFile) {
    const raw = await versionFile.async('string');
    const parsed = parseVersionJson(raw, file.name);
    versionName = parsed.versionName;
    packFormat = parsed.packFormat;
    minFormat = parsed.minFormat;
    maxFormat = parsed.maxFormat;
  }

  const assetEntries: { path: string; zipObj: JSZip.JSZipObject }[] = [];
  zip.forEach((relPath, zipObj) => {
    if (zipObj.dir) return;
    const normalized = relPath.replace(/\\/g, '/');
    if (normalized.startsWith('assets/minecraft/')) {
      assetEntries.push({ path: normalized, zipObj });
    }
  });

  if (assetEntries.length === 0) {
    throw new Error(`No assets/minecraft/ files found inside ${file.name}.`);
  }

  const jarId = `jar_${versionName.replace(/[^a-zA-Z0-9._-]/g, '_')}_${Date.now()}`;
  const total = assetEntries.length;
  const CHUNK_SIZE = 100;
  let batch: StoredBinary[] = [];
  const now = Date.now();

  for (let i = 0; i < total; i++) {
    const { path, zipObj } = assetEntries[i];
    const data = await zipObj.async('arraybuffer');
    const isPng = path.toLowerCase().endsWith('.png');
    const dims = isPng ? readPngDimensions(data) : null;

    batch.push({
      key: `${jarId}::${path}`,
      ownerId: jarId,
      path,
      data,
      mimeType: mimeFromPath(path),
      width: dims?.width,
      height: dims?.height,
      updatedAt: now,
    });

    if (batch.length >= CHUNK_SIZE || i === total - 1) {
      await putJarAssetsBatch(batch);
      batch = [];
      onProgress?.({
        current: i + 1,
        total,
        currentPath: path,
        phase: i === total - 1 ? 'complete' : 'extracting',
      });
    }
  }

  const record: JarRecord = {
    id: jarId,
    fileName: file.name,
    versionName,
    packFormat,
    minFormat,
    maxFormat,
    assetCount: total,
    sizeBytes: file.size,
    importedAt: now,
  };

  await putJarRecord(record);
  return record;
}

export interface ScannedFolderResult {
  jarFiles: File[];
  packFiles: { file: File; normalizedPath: string }[];
  packMcmetaFile: File | null;
  packIconFile: File | null;
  ignoredCount: number;
}

export function scanFolderFiles(fileList: FileList | File[]): ScannedFolderResult {
  const jarFiles: File[] = [];
  const packFiles: { file: File; normalizedPath: string }[] = [];
  let packMcmetaFile: File | null = null;
  let packIconFile: File | null = null;
  let ignoredCount = 0;

  const files = Array.from(fileList);
  for (const file of files) {
    const rawPath = (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name;
    const norm = '/' + rawPath.replace(/\\/g, '/').replace(/^\/+/, '');
    const lower = norm.toLowerCase();

    if (IGNORED_FOLDER_SEGMENTS.some((seg) => lower.includes(seg))) {
      ignoredCount++;
      continue;
    }

    // Match versions/<ver>/<ver>.jar or standalone *.jar
    if (lower.endsWith('.jar') && (lower.includes('/versions/') || norm.split('/').length <= 3)) {
      jarFiles.push(file);
      continue;
    }

    // Match assets/minecraft/...
    const assetsIdx = lower.indexOf('assets/minecraft/');
    if (assetsIdx >= 0) {
      packFiles.push({
        file,
        normalizedPath: norm.slice(assetsIdx + 1 - 1), // keep "assets/minecraft/..."
      });
      continue;
    }

    const baseName = lower.split('/').pop();
    if (baseName === 'pack.mcmeta') {
      packMcmetaFile = file;
    } else if (baseName === 'pack.png') {
      packIconFile = file;
    }
  }

  return { jarFiles, packFiles, packMcmetaFile, packIconFile, ignoredCount };
}

export interface LoadedPackData {
  name: string;
  mcmetaRaw?: string;
  packIconBase64?: string | null;
  files: { path: string; data: ArrayBuffer; mimeType: string; width?: number; height?: number }[];
}

export function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 8192;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

export function base64ToArrayBuffer(b64: string): ArrayBuffer {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

export async function loadResourcePackZip(
  file: File,
  onProgress?: (p: LoadProgress) => void
): Promise<LoadedPackData> {
  onProgress?.({ current: 0, total: 1, currentPath: `Reading ${file.name}...`, phase: 'reading' });
  const zip = await JSZip.loadAsync(file);
  const entries: { path: string; zipObj: JSZip.JSZipObject }[] = [];
  let mcmetaRaw: string | undefined;
  let packIconBase64: string | null = null;

  zip.forEach((relPath, zipObj) => {
    if (zipObj.dir) return;
    const norm = relPath.replace(/\\/g, '/').replace(/^\/+/, '');
    if (norm === 'pack.mcmeta' || norm.endsWith('/pack.mcmeta')) {
      entries.push({ path: 'pack.mcmeta', zipObj });
    } else if (norm === 'pack.png' || norm.endsWith('/pack.png')) {
      entries.push({ path: 'pack.png', zipObj });
    } else if (norm.includes('assets/')) {
      const idx = norm.indexOf('assets/');
      entries.push({ path: norm.slice(idx), zipObj });
    }
  });

  const files: LoadedPackData['files'] = [];
  for (let i = 0; i < entries.length; i++) {
    const { path, zipObj } = entries[i];
    if (path === 'pack.mcmeta') {
      mcmetaRaw = await zipObj.async('string');
      continue;
    }
    const data = await zipObj.async('arraybuffer');
    if (path === 'pack.png') {
      packIconBase64 = `data:image/png;base64,${arrayBufferToBase64(data)}`;
      continue;
    }
    const dims = path.toLowerCase().endsWith('.png') ? readPngDimensions(data) : null;
    files.push({
      path,
      data,
      mimeType: mimeFromPath(path),
      width: dims?.width,
      height: dims?.height,
    });
    if (i % 25 === 0 || i === entries.length - 1) {
      onProgress?.({
        current: i + 1,
        total: entries.length,
        currentPath: path,
        phase: i === entries.length - 1 ? 'complete' : 'extracting',
      });
    }
  }

  return {
    name: file.name.replace(/\.zip$/i, ''),
    mcmetaRaw,
    packIconBase64,
    files,
  };
}

export async function loadUncompressedPack(
  scanned: ScannedFolderResult,
  name: string,
  onProgress?: (p: LoadProgress) => void
): Promise<LoadedPackData> {
  let mcmetaRaw: string | undefined;
  let packIconBase64: string | null = null;
  if (scanned.packMcmetaFile) {
    mcmetaRaw = await scanned.packMcmetaFile.text();
  }
  if (scanned.packIconFile) {
    const buf = await scanned.packIconFile.arrayBuffer();
    packIconBase64 = `data:image/png;base64,${arrayBufferToBase64(buf)}`;
  }

  const files: LoadedPackData['files'] = [];
  const total = scanned.packFiles.length;
  for (let i = 0; i < total; i++) {
    const item = scanned.packFiles[i];
    const data = await item.file.arrayBuffer();
    const cleanPath = item.normalizedPath.replace(/^\/+/, '');
    const dims = cleanPath.toLowerCase().endsWith('.png') ? readPngDimensions(data) : null;
    files.push({
      path: cleanPath,
      data,
      mimeType: mimeFromPath(cleanPath),
      width: dims?.width,
      height: dims?.height,
    });
    if (i % 25 === 0 || i === total - 1) {
      onProgress?.({
        current: i + 1,
        total,
        currentPath: cleanPath,
        phase: i === total - 1 ? 'complete' : 'extracting',
      });
    }
  }

  return { name, mcmetaRaw, packIconBase64, files };
}
