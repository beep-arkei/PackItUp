/**
 * Pure filename & extension matching helpers for smart Drag-and-Drop onto
 * the Left Directory Tree and Pixel Art Canvas.
 * Zero React/DOM dependencies.
 */

export const IMAGE_DROP_EXTS = ['.png', '.jpg', '.jpeg', '.webp', '.bmp', '.gif'];
export const AUDIO_DROP_EXTS = ['.ogg', '.mp3', '.wav', '.flac', '.m4a'];
export const VIDEO_DROP_EXTS = ['.mp4', '.webm', '.mov', '.m4v', '.mkv'];

export type DroppedFileKind = 'image' | 'audio' | 'video' | 'json' | 'text' | 'other';
export type DroppedConversionKind = 'none' | 'image-to-png' | 'audio-to-ogg' | 'video-to-ogg';

export function getFileExtLower(fileName: string): string {
  const base = fileName.replace(/\\/g, '/').split('/').pop() ?? fileName;
  const dot = base.lastIndexOf('.');
  return dot >= 0 ? base.slice(dot).toLowerCase() : '';
}

export function getFileStem(fileName: string): string {
  const base = fileName.replace(/\\/g, '/').split('/').pop() ?? fileName;
  const dot = base.lastIndexOf('.');
  return dot >= 0 ? base.slice(0, dot) : base;
}

export function sanitizeDropStem(raw: string): string {
  return (
    raw
      .toLowerCase()
      .replace(/[^a-z0-9_.-]+/g, '_')
      .replace(/^_+|_+$/g, '') || 'custom'
  );
}

export function classifyDroppedExtension(fileName: string): DroppedFileKind {
  const ext = getFileExtLower(fileName);
  if (IMAGE_DROP_EXTS.includes(ext)) return 'image';
  if (AUDIO_DROP_EXTS.includes(ext)) return 'audio';
  if (VIDEO_DROP_EXTS.includes(ext)) return 'video';
  if (ext === '.json' || ext === '.mcmeta') return 'json';
  if (ext === '.txt' || ext === '.properties' || ext === '.fsh' || ext === '.vsh' || ext === '.glsl') {
    return 'text';
  }
  return 'other';
}

export interface FolderDropMatch {
  matchedPath: string | null;
  conversion: DroppedConversionKind;
  suggestedNewName: string;
}

/**
 * Matches a dropped OS filename against existing files directly inside a target folder.
 * Supports exact matches and smart convertible matches (e.g. `rain1.mp3`/`rain1.mp4` -> `rain1.ogg`,
 * `stone.jpg` -> `stone.png`).
 */
export function matchDroppedFileToFolder(
  fileName: string,
  folderPath: string,
  existingPathsInFolder: string[]
): FolderDropMatch {
  const base = fileName.replace(/\\/g, '/').split('/').pop() ?? fileName;
  const baseLower = base.toLowerCase();
  const ext = getFileExtLower(base);
  const stemLower = getFileStem(base).toLowerCase();
  const kind = classifyDroppedExtension(base);
  const cleanFolder = folderPath.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();

  // Only inspect files directly in target folder (or fallback to exact basename inside folder subtree)
  const directByName = new Map<string, string>();
  for (const p of existingPathsInFolder) {
    const norm = p.replace(/\\/g, '/');
    const dir = norm.includes('/') ? norm.slice(0, norm.lastIndexOf('/')) : '';
    if (cleanFolder && dir.toLowerCase() !== cleanFolder) continue;
    const fName = norm.split('/').pop() ?? norm;
    directByName.set(fName.toLowerCase(), norm);
  }

  // 1. Exact match
  const exact = directByName.get(baseLower);
  if (exact) {
    return {
      matchedPath: exact,
      conversion: 'none',
      suggestedNewName: exact.split('/').pop() ?? base,
    };
  }

  // 2. Smart convertible match
  if (kind === 'image' && ext !== '.png') {
    const targetName = `${stemLower}.png`;
    return {
      matchedPath: directByName.get(targetName) ?? null,
      conversion: 'image-to-png',
      suggestedNewName: `${sanitizeDropStem(stemLower)}.png`,
    };
  }
  if (kind === 'audio' && ext !== '.ogg') {
    const targetName = `${stemLower}.ogg`;
    return {
      matchedPath: directByName.get(targetName) ?? null,
      conversion: 'audio-to-ogg',
      suggestedNewName: `${sanitizeDropStem(stemLower)}.ogg`,
    };
  }
  if (kind === 'video') {
    const targetName = `${stemLower}.ogg`;
    return {
      matchedPath: directByName.get(targetName) ?? null,
      conversion: 'video-to-ogg',
      suggestedNewName: `${sanitizeDropStem(stemLower)}.ogg`,
    };
  }

  return {
    matchedPath: null,
    conversion: 'none',
    suggestedNewName: sanitizeDropStem(getFileStem(base)) + (ext || ''),
  };
}
