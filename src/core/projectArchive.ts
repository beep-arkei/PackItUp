import JSZip from 'jszip';
import type { ProjectConfig, StorageMode, StoredBinary } from './types';
import { buildPackMcmeta } from './minecraftVersions';
import { downloadBlob, writePackToResourcePacksDir } from './fileAdapter';
import { base64ToArrayBuffer, mimeFromPath, readPngDimensions } from './jarLoader';
import { getDesktopBridge } from './desktopBridge';
import {
  optimizePngBatch,
  type PngOptimizationSummary,
  type PngOptimizeProgress,
} from './pngOptimizer';

export interface ExportPackOptions {
  optimizePngs?: boolean;
  skipPbrPalette?: boolean;
  forceZipDownload?: boolean;
  onOptimizeProgress?: (p: PngOptimizeProgress) => void;
}

export interface PackItUpManifest {
  format: 'packitup';
  schemaVersion: 1;
  project: ProjectConfig;
  editCount: number;
  exportedAt: number;
}

/**
 * Delta .packitup (.zip) archive:
 * Contains ONLY project.json + modified/imported files inside edits/.
 * Untouched vanilla assets remain referenced from the user's local IndexedDB JAR cache.
 */
export async function buildPackItUpDeltaBlob(
  project: ProjectConfig,
  edits: Map<string, StoredBinary>
): Promise<Blob> {
  const zip = new JSZip();
  const manifest: PackItUpManifest = {
    format: 'packitup',
    schemaVersion: 1,
    project: {
      ...project,
      updatedAt: Date.now(),
    },
    editCount: edits.size,
    exportedAt: Date.now(),
  };

  zip.file('project.json', JSON.stringify(manifest, null, 2));

  const editsFolder = zip.folder('edits');
  if (editsFolder) {
    for (const [path, entry] of edits.entries()) {
      const cleanPath = path.replace(/^\/+/, '');
      editsFolder.file(cleanPath, entry.data);
    }
  }

  return zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
}

export async function savePackItUpDelta(
  project: ProjectConfig,
  edits: Map<string, StoredBinary>
): Promise<string | null> {
  const blob = await buildPackItUpDeltaBlob(project, edits);
  const safeName = project.name.replace(/[<>:"/\\|?*]/g, '_').trim() || 'project';
  const bridge = getDesktopBridge();
  if (bridge) {
    const bytes = new Uint8Array(await blob.arrayBuffer());
    return bridge.savePackItUpDialog(`${safeName}.packitup`, bytes);
  }
  downloadBlob(blob, `${safeName}.packitup`);
  return `${safeName}.packitup`;
}

export async function loadPackItUpDelta(
  file: File
): Promise<{ project: ProjectConfig; edits: StoredBinary[] }> {
  const zip = await JSZip.loadAsync(file);
  const manifestFile = zip.file('project.json');
  if (!manifestFile) {
    throw new Error('Invalid .packitup archive: missing project.json');
  }
  const raw = await manifestFile.async('string');
  const parsed = JSON.parse(raw) as PackItUpManifest;
  if (!parsed || parsed.format !== 'packitup' || !parsed.project) {
    throw new Error('Invalid .packitup manifest format');
  }

  const project = parsed.project;
  const edits: StoredBinary[] = [];
  const entries: { path: string; zipObj: JSZip.JSZipObject }[] = [];

  zip.forEach((relPath, zipObj) => {
    if (zipObj.dir) return;
    if (relPath.startsWith('edits/')) {
      entries.push({ path: relPath.slice('edits/'.length), zipObj });
    }
  });

  const now = Date.now();
  for (const { path, zipObj } of entries) {
    const data = await zipObj.async('arraybuffer');
    const dims = path.toLowerCase().endsWith('.png') ? readPngDimensions(data) : null;
    edits.push({
      key: `${project.id}::${path}`,
      ownerId: project.id,
      path,
      data,
      mimeType: mimeFromPath(path),
      width: dims?.width,
      height: dims?.height,
      updatedAt: now,
    });
  }

  return { project, edits };
}

export async function exportMinecraftResourcePack(
  project: ProjectConfig,
  edits: Map<string, StoredBinary>,
  mode: StorageMode,
  minecraftDirHandle?: FileSystemDirectoryHandle | null,
  nativeMinecraftPath?: string | null,
  options: ExportPackOptions = {}
): Promise<{
  method: 'native' | 'fsa' | 'download';
  location: string;
  fileCount: number;
  optimizationSummary?: PngOptimizationSummary;
}> {
  const output = new Map<string, ArrayBuffer | string>();

  // pack.mcmeta (use edited pack.mcmeta if user edited it directly, else build from project metadata)
  const editedMcmeta = edits.get('pack.mcmeta');
  if (editedMcmeta) {
    output.set('pack.mcmeta', editedMcmeta.data);
  } else {
    output.set('pack.mcmeta', buildPackMcmeta(project));
  }

  // Optional user-uploaded pack.png (never fabricated)
  if (project.packIconBase64) {
    const commaIdx = project.packIconBase64.indexOf(',');
    const b64 = commaIdx >= 0 ? project.packIconBase64.slice(commaIdx + 1) : project.packIconBase64;
    output.set('pack.png', base64ToArrayBuffer(b64));
  }

  // Include all edited/custom files
  for (const [path, entry] of edits.entries()) {
    if (path === 'pack.mcmeta' || path === 'pack.png') continue;
    output.set(path.replace(/^\/+/, ''), entry.data);
  }

  let optimizationSummary: PngOptimizationSummary | undefined;
  if (options.optimizePngs) {
    const pngItems: { path: string; buffer: ArrayBuffer }[] = [];
    for (const [path, content] of output.entries()) {
      if (path.toLowerCase().endsWith('.png') && content instanceof ArrayBuffer) {
        pngItems.push({ path, buffer: content });
      }
    }
    if (pngItems.length > 0) {
      const optRes = await optimizePngBatch(
        pngItems,
        { skipPbrPalette: options.skipPbrPalette ?? true },
        options.onOptimizeProgress
      );
      for (const [p, buf] of optRes.results.entries()) {
        output.set(p, buf);
      }
      optimizationSummary = optRes.summary;
    }
  }

  const safeName = project.name.replace(/[<>:"/\\|?*]/g, '_').trim() || 'PackItUp_Pack';

  const bridge = getDesktopBridge();
  if (!options.forceZipDownload && mode === 'native-windows' && bridge && nativeMinecraftPath) {
    const nativeFiles = Array.from(output.entries()).map(([relativePath, content]) => ({
      relativePath,
      data: typeof content === 'string' ? content : new Uint8Array(content),
    }));
    const res = await bridge.exportResourcePack({
      minecraftDir: nativeMinecraftPath,
      packName: safeName,
      format: 'folder',
      files: nativeFiles,
    });
    return { method: 'native', location: res.location, fileCount: res.fileCount, optimizationSummary };
  }

  if (!options.forceZipDownload && mode === 'chromium-fsa' && minecraftDirHandle) {
    const location = await writePackToResourcePacksDir(minecraftDirHandle, safeName, output);
    return { method: 'fsa', location, fileCount: output.size, optimizationSummary };
  }

  const zip = new JSZip();
  for (const [path, content] of output.entries()) {
    zip.file(path, content);
  }
  const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
  const zipName = `${safeName}.zip`;
  downloadBlob(blob, zipName);
  return { method: 'download', location: zipName, fileCount: output.size, optimizationSummary };
}
