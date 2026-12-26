import JSZip from 'jszip';
import type { AssetCategory, MediaType, StoredBinary } from './types';
import { classifyAssetPath } from './assetMeta';
import {
  loadResourcePackZip,
  loadUncompressedPack,
  mimeFromPath,
  readPngDimensions,
  scanFolderFiles,
} from './jarLoader';

export interface MergeFileEntry {
  path: string;
  data: ArrayBuffer;
  mimeType: string;
  width?: number;
  height?: number;
  category: AssetCategory;
}

export interface MergePackLayer {
  id: string;
  name: string;
  sourceKind: 'current-project' | 'zip' | 'folder' | 'packitup';
  files: Map<string, MergeFileEntry>;
  enabledCategories: Set<AssetCategory>;
}

export type MergeConflictResolution =
  | { mode: 'pick'; layerId: string }
  | { mode: 'smart-merge' };

export interface MergeConflictCandidate {
  layerId: string;
  layerName: string;
  entry: MergeFileEntry;
}

export interface MergeConflict {
  path: string;
  mediaType: MediaType;
  canSmartMerge: boolean;
  candidates: MergeConflictCandidate[];
}

export interface MergeAnalysis {
  conflicts: MergeConflict[];
  nonConflictingCount: number;
  totalUniquePaths: number;
}

export interface MergeCompileResult {
  files: Map<string, MergeFileEntry>;
  stats: {
    total: number;
    added: number;
    overwritten: number;
    deepMerged: number;
  };
}

const ALL_CATS: AssetCategory[] = [
  'blocks',
  'items',
  'entities',
  'particles',
  'gui',
  'environment',
  'sounds',
  'music',
  'models',
  'lang',
];

function makeId(): string {
  return `layer_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

export function buildMergeLayerFromCurrentProject(
  projectName: string,
  editsMap: Map<string, StoredBinary>
): MergePackLayer {
  const files = new Map<string, MergeFileEntry>();
  for (const [rawPath, bin] of editsMap.entries()) {
    const clean = rawPath.replace(/^\/+/, '');
    if (clean === 'pack.png') continue;
    const tags = classifyAssetPath(clean);
    files.set(clean, {
      path: clean,
      data: bin.data.slice(0),
      mimeType: bin.mimeType || mimeFromPath(clean),
      width: bin.width,
      height: bin.height,
      category: tags.category,
    });
  }
  return {
    id: 'current-project',
    name: `${projectName} (Current)`,
    sourceKind: 'current-project',
    files,
    enabledCategories: new Set(ALL_CATS),
  };
}

export async function loadMergeLayerFromArchive(file: File): Promise<MergePackLayer> {
  const zip = await JSZip.loadAsync(file);
  const projectJsonObj = zip.file('project.json');

  // Detect `.packitup` delta project archive
  if (projectJsonObj) {
    let name = file.name.replace(/\.(packitup|zip)$/i, '');
    try {
      const parsed = JSON.parse(await projectJsonObj.async('string')) as { name?: string };
      if (parsed.name) name = parsed.name;
    } catch {
      // keep filename fallback
    }

    const files = new Map<string, MergeFileEntry>();
    const entries: { targetPath: string; obj: JSZip.JSZipObject }[] = [];
    zip.forEach((relPath, obj) => {
      if (obj.dir) return;
      const norm = relPath.replace(/\\/g, '/').replace(/^\/+/, '');
      if (!norm.startsWith('edits/')) return;
      const targetPath = norm.slice('edits/'.length);
      if (targetPath) entries.push({ targetPath, obj });
    });

    for (const { targetPath, obj } of entries) {
      const data = await obj.async('arraybuffer');
      const dims = targetPath.toLowerCase().endsWith('.png') ? readPngDimensions(data) : null;
      files.set(targetPath, {
        path: targetPath,
        data,
        mimeType: mimeFromPath(targetPath),
        width: dims?.width,
        height: dims?.height,
        category: classifyAssetPath(targetPath).category,
      });
    }

    return {
      id: makeId(),
      name,
      sourceKind: 'packitup',
      files,
      enabledCategories: new Set(ALL_CATS),
    };
  }

  // Standard resource pack .zip
  const pack = await loadResourcePackZip(file);
  const files = new Map<string, MergeFileEntry>();
  if (pack.mcmetaRaw) {
    const enc = new TextEncoder().encode(pack.mcmetaRaw).buffer;
    files.set('pack.mcmeta', {
      path: 'pack.mcmeta',
      data: enc,
      mimeType: 'application/json',
      category: 'lang',
    });
  }
  for (const f of pack.files) {
    const clean = f.path.replace(/^\/+/, '');
    files.set(clean, {
      path: clean,
      data: f.data,
      mimeType: f.mimeType || mimeFromPath(clean),
      width: f.width,
      height: f.height,
      category: classifyAssetPath(clean).category,
    });
  }
  return {
    id: makeId(),
    name: pack.name,
    sourceKind: 'zip',
    files,
    enabledCategories: new Set(ALL_CATS),
  };
}

export async function loadMergeLayerFromFolder(
  fileList: FileList | File[]
): Promise<MergePackLayer> {
  const scanned = scanFolderFiles(fileList);
  const first = Array.from(fileList)[0] as (File & { webkitRelativePath?: string }) | undefined;
  const folderName = first?.webkitRelativePath?.split('/')[0] || 'Folder Pack';
  const pack = await loadUncompressedPack(scanned, folderName);
  const files = new Map<string, MergeFileEntry>();
  if (pack.mcmetaRaw) {
    const enc = new TextEncoder().encode(pack.mcmetaRaw).buffer;
    files.set('pack.mcmeta', {
      path: 'pack.mcmeta',
      data: enc,
      mimeType: 'application/json',
      category: 'lang',
    });
  }
  for (const f of pack.files) {
    const clean = f.path.replace(/^\/+/, '');
    files.set(clean, {
      path: clean,
      data: f.data,
      mimeType: f.mimeType || mimeFromPath(clean),
      width: f.width,
      height: f.height,
      category: classifyAssetPath(clean).category,
    });
  }
  return {
    id: makeId(),
    name: pack.name,
    sourceKind: 'folder',
    files,
    enabledCategories: new Set(ALL_CATS),
  };
}

export function isSmartMergeablePath(path: string): boolean {
  const lower = path.replace(/\\/g, '/').toLowerCase();
  if (lower === 'pack.mcmeta') return false;
  if (lower.endsWith('sounds.json')) return true;
  if (lower.includes('/lang/') && lower.endsWith('.json')) return true;
  if (lower.includes('/texts/') && lower.endsWith('.txt')) return true;
  if (lower.endsWith('.txt')) return true;
  return lower.endsWith('.json');
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
}

function deepMergeObjects(
  base: Record<string, unknown>,
  override: Record<string, unknown>
): Record<string, unknown> {
  const out: Record<string, unknown> = { ...base };
  for (const [k, v] of Object.entries(override)) {
    const prev = out[k];
    if (isPlainObject(prev) && isPlainObject(v)) {
      out[k] = deepMergeObjects(prev, v);
    } else {
      out[k] = v;
    }
  }
  return out;
}

/**
 * Merges competing text or JSON entries. `candidates` must be ordered
 * highest-priority first (`candidates[0]` wins colliding keys).
 */
export function smartMergeEntries(
  candidates: { layerId: string; entry: MergeFileEntry }[],
  path: string
): MergeFileEntry {
  const decoder = new TextDecoder();
  const encoder = new TextEncoder();
  const lower = path.toLowerCase();

  if (lower.endsWith('.txt')) {
    const seen = new Set<string>();
    const lines: string[] = [];
    for (const c of candidates) {
      const txt = decoder.decode(c.entry.data);
      for (const rawLine of txt.split(/\r?\n/)) {
        const line = rawLine.trimEnd();
        if (!line.trim()) continue;
        if (!seen.has(line)) {
          seen.add(line);
          lines.push(line);
        }
      }
    }
    const mergedBuf = encoder.encode(lines.join('\n')).buffer;
    return {
      path,
      data: mergedBuf,
      mimeType: 'text/plain',
      category: candidates[0].entry.category,
    };
  }

  // JSON deep-merge: apply lowest priority → highest priority so top pack wins collisions
  let merged: Record<string, unknown> = {};
  let validJsonCount = 0;
  for (let i = candidates.length - 1; i >= 0; i--) {
    try {
      const parsed = JSON.parse(decoder.decode(candidates[i].entry.data));
      if (isPlainObject(parsed)) {
        merged = deepMergeObjects(merged, parsed);
        validJsonCount++;
      }
    } catch {
      // skip invalid JSON candidate
    }
  }

  if (validJsonCount === 0) {
    return candidates[0].entry;
  }

  const mergedBuf = encoder.encode(JSON.stringify(merged, null, 2)).buffer;
  return {
    path,
    data: mergedBuf,
    mimeType: 'application/json',
    category: candidates[0].entry.category,
  };
}

export function analyzeMergeStack(layers: MergePackLayer[]): MergeAnalysis {
  const buckets = new Map<string, MergeConflictCandidate[]>();

  // Top layer (index 0) = highest priority
  for (const layer of layers) {
    for (const [path, entry] of layer.files.entries()) {
      if (!layer.enabledCategories.has(entry.category) && path !== 'pack.mcmeta') continue;
      let list = buckets.get(path);
      if (!list) {
        list = [];
        buckets.set(path, list);
      }
      list.push({ layerId: layer.id, layerName: layer.name, entry });
    }
  }

  const conflicts: MergeConflict[] = [];
  let nonConflictingCount = 0;
  for (const [path, candidates] of buckets.entries()) {
    if (candidates.length >= 2) {
      conflicts.push({
        path,
        mediaType: classifyAssetPath(path).mediaType,
        canSmartMerge: isSmartMergeablePath(path),
        candidates,
      });
    } else {
      nonConflictingCount++;
    }
  }

  conflicts.sort((a, b) => a.path.localeCompare(b.path));
  return {
    conflicts,
    nonConflictingCount,
    totalUniquePaths: buckets.size,
  };
}

export function compileMergedStack(
  layers: MergePackLayer[],
  resolutions: Record<string, MergeConflictResolution>,
  existingPaths?: Set<string>
): MergeCompileResult {
  const analysis = analyzeMergeStack(layers);
  const files = new Map<string, MergeFileEntry>();

  // Non-conflicting entries
  const conflictSet = new Set(analysis.conflicts.map((c) => c.path));
  for (const layer of layers) {
    for (const [path, entry] of layer.files.entries()) {
      if (conflictSet.has(path)) continue;
      if (!layer.enabledCategories.has(entry.category) && path !== 'pack.mcmeta') continue;
      if (!files.has(path)) files.set(path, entry);
    }
  }

  let deepMerged = 0;
  for (const conflict of analysis.conflicts) {
    const res = resolutions[conflict.path];
    if (res?.mode === 'smart-merge' && conflict.canSmartMerge) {
      files.set(conflict.path, smartMergeEntries(conflict.candidates, conflict.path));
      deepMerged++;
    } else if (res?.mode === 'pick') {
      const hit = conflict.candidates.find((c) => c.layerId === res.layerId);
      files.set(conflict.path, (hit ?? conflict.candidates[0]).entry);
    } else {
      files.set(conflict.path, conflict.candidates[0].entry);
    }
  }

  let added = 0;
  let overwritten = 0;
  if (existingPaths) {
    for (const path of files.keys()) {
      if (existingPaths.has(path)) overwritten++;
      else added++;
    }
  } else {
    added = files.size;
  }

  return {
    files,
    stats: {
      total: files.size,
      added,
      overwritten,
      deepMerged,
    },
  };
}

export interface DiffLine {
  kind: 'same' | 'remove' | 'add';
  text: string;
}

export function computeLineDiff(leftText: string, rightText: string, maxLines = 260): DiffLine[] {
  const a = leftText.split(/\r?\n/);
  const b = rightText.split(/\r?\n/);

  const aSlice = a.slice(0, maxLines);
  const bSlice = b.slice(0, maxLines);
  const m = aSlice.length;
  const n = bSlice.length;

  // Compact LCS DP
  const dp: Uint16Array[] = Array.from({ length: m + 1 }, () => new Uint16Array(n + 1));
  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      if (aSlice[i] === bSlice[j]) dp[i][j] = dp[i + 1][j + 1] + 1;
      else dp[i][j] = dp[i + 1][j] >= dp[i][j + 1] ? dp[i + 1][j] : dp[i][j + 1];
    }
  }

  const out: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (aSlice[i] === bSlice[j]) {
      out.push({ kind: 'same', text: aSlice[i] });
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      out.push({ kind: 'remove', text: aSlice[i] });
      i++;
    } else {
      out.push({ kind: 'add', text: bSlice[j] });
      j++;
    }
  }
  while (i < m) out.push({ kind: 'remove', text: aSlice[i++] });
  while (j < n) out.push({ kind: 'add', text: bSlice[j++] });

  if (a.length > maxLines || b.length > maxLines) {
    out.push({
      kind: 'same',
      text: `... (truncated diff at ${maxLines} lines per side)`,
    });
  }
  return out;
}
