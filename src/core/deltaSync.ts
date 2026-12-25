export interface DeltaSyncFile {
  relativePath: string;
  data: ArrayBuffer | string;
}

export interface DeltaSyncPlan {
  toWrite: DeltaSyncFile[];
  toDelete: string[];
  nextSnapshot: Record<string, string>;
  unchangedCount: number;
}

/**
 * Fast deterministic FNV-1a 32-bit hash paired with byte length.
 * Used exclusively to skip unchanged files during uncompressed folder sync.
 */
export function hashContent(data: ArrayBuffer | Uint8Array | string): string {
  const bytes =
    typeof data === 'string'
      ? new TextEncoder().encode(data)
      : data instanceof Uint8Array
        ? data
        : new Uint8Array(data);

  let hash = 0x811c9dc5;
  for (let i = 0; i < bytes.length; i++) {
    hash ^= bytes[i];
    hash = Math.imul(hash, 0x01000193);
  }
  return `${(hash >>> 0).toString(16).padStart(8, '0')}:${bytes.length}`;
}

export function computeDeltaSyncPlan(
  currentFiles: Map<string, ArrayBuffer | string>,
  prevSnapshot: Record<string, string>,
  forceFull = false
): DeltaSyncPlan {
  const toWrite: DeltaSyncFile[] = [];
  const toDelete: string[] = [];
  const nextSnapshot: Record<string, string> = {};
  let unchangedCount = 0;

  for (const [rawPath, content] of currentFiles.entries()) {
    const relativePath = rawPath.replace(/\\/g, '/').replace(/^\/+/, '');
    const sig = hashContent(content);
    nextSnapshot[relativePath] = sig;

    if (!forceFull && prevSnapshot[relativePath] === sig) {
      unchangedCount++;
    } else {
      toWrite.push({ relativePath, data: content });
    }
  }

  for (const prevPath of Object.keys(prevSnapshot)) {
    if (!(prevPath in nextSnapshot)) {
      toDelete.push(prevPath);
    }
  }

  return { toWrite, toDelete, nextSnapshot, unchangedCount };
}

function snapshotKey(projectId: string, packName: string): string {
  const safe = packName.replace(/[^a-zA-Z0-9._-]/g, '_');
  return `packitup_push_snap::${projectId}::${safe}`;
}

export function loadPushSnapshot(projectId: string, packName: string): Record<string, string> {
  try {
    const raw = localStorage.getItem(snapshotKey(projectId, packName));
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, string>;
    }
    return {};
  } catch {
    return {};
  }
}

export function savePushSnapshot(
  projectId: string,
  packName: string,
  snapshot: Record<string, string>
): void {
  try {
    localStorage.setItem(snapshotKey(projectId, packName), JSON.stringify(snapshot));
  } catch {
    // ignore quota errors
  }
}
