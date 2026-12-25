export interface SoundIndexEntry {
  /** Virtual resource pack path, e.g. `assets/minecraft/sounds/ambient/weather/rain1.ogg`. */
  path: string;
  /** Lowercase 40-char SHA-1 object hash stored under `.minecraft/assets/objects/<hh>/<hash>`. */
  hash: string;
  sizeBytes: number;
}

export interface SoundIndexSummary {
  indexId: string;
  sourceLabel: string;
  entries: SoundIndexEntry[];
  availableIndexes: string[];
}

interface RawAssetIndex {
  objects?: Record<string, { hash?: string; size?: number }>;
}

const SHA1_RE = /^[a-f0-9]{40}$/i;
const IGNORED_SEGMENTS = ['/saves/', '/logs/', '/mods/', '/libraries/'];

/**
 * Parses a Minecraft `.minecraft/assets/indexes/<id>.json` file and extracts
 * every `.ogg` sound effect/music entry plus `sounds.json`, mapped to `assets/minecraft/...`.
 */
export function parseMinecraftAssetIndexJson(rawJson: string): SoundIndexEntry[] {
  let parsed: RawAssetIndex;
  try {
    parsed = JSON.parse(rawJson) as RawAssetIndex;
  } catch {
    return [];
  }
  const objects = parsed?.objects;
  if (!objects || typeof objects !== 'object') return [];

  const out: SoundIndexEntry[] = [];
  for (const [key, meta] of Object.entries(objects)) {
    const cleanKey = key.replace(/\\/g, '/').replace(/^\/+/, '');
    const lower = cleanKey.toLowerCase();
    const isSound = lower.startsWith('minecraft/sounds/') && lower.endsWith('.ogg');
    const isRegistry = lower === 'minecraft/sounds.json';
    if (!isSound && !isRegistry) continue;
    const hash = typeof meta?.hash === 'string' ? meta.hash.trim().toLowerCase() : '';
    if (!SHA1_RE.test(hash)) continue;
    out.push({
      path: `assets/${cleanKey}`,
      hash,
      sizeBytes: typeof meta?.size === 'number' && meta.size >= 0 ? meta.size : 0,
    });
  }

  return out.sort((a, b) => a.path.localeCompare(b.path));
}

/**
 * Selects the preferred index ID if available, otherwise picks the highest numeric/newest index.
 */
export function pickPreferredIndexId(
  availableIds: string[],
  preferredId?: string | null
): string | null {
  if (availableIds.length === 0) return null;
  if (preferredId && availableIds.includes(preferredId)) return preferredId;
  const sorted = [...availableIds].sort((a, b) =>
    b.localeCompare(a, undefined, { numeric: true })
  );
  return sorted[0] ?? null;
}

/**
 * Scans a Firefox / Universal `<input type="file" webkitdirectory>` selection of `.minecraft/assets/`
 * (or `.minecraft/`), indexing `indexes/*.json` and mapping `objects/<hh>/<hash>` File references
 * lazily in memory without reading any audio bytes upfront.
 */
export async function loadSoundIndexFromFileList(
  fileList: FileList | File[],
  preferredIndexId?: string | null
): Promise<{ summary: SoundIndexSummary; fileByHash: Map<string, File>; indexFiles: Map<string, File> } | null> {
  const files = Array.from(fileList);
  const indexFiles = new Map<string, File>();
  const fileByHash = new Map<string, File>();

  for (const file of files) {
    const rawPath = (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name;
    const norm = '/' + rawPath.replace(/\\/g, '/').replace(/^\/+/, '');
    const lower = norm.toLowerCase();

    if (IGNORED_SEGMENTS.some((seg) => lower.includes(seg))) continue;

    // Match indexes/<id>.json
    const idxMatch = lower.match(/\/indexes\/([^/]+)\.json$/);
    if (idxMatch) {
      const originalName = norm.split('/').pop()!.replace(/\.json$/i, '');
      indexFiles.set(originalName, file);
      continue;
    }

    // Match objects/<hh>/<40-hex-hash>
    const objMatch = lower.match(/\/objects\/[a-f0-9]{2}\/([a-f0-9]{40})$/);
    if (objMatch) {
      fileByHash.set(objMatch[1], file);
    }
  }

  const availableIndexes = Array.from(indexFiles.keys()).sort((a, b) =>
    b.localeCompare(a, undefined, { numeric: true })
  );
  const chosenId = pickPreferredIndexId(availableIndexes, preferredIndexId);
  if (!chosenId) return null;

  const indexFile = indexFiles.get(chosenId)!;
  const rawJson = await indexFile.text();
  const entries = parseMinecraftAssetIndexJson(rawJson);

  return {
    summary: {
      indexId: chosenId,
      sourceLabel: `assets/indexes/${chosenId}.json`,
      entries,
      availableIndexes,
    },
    fileByHash,
    indexFiles,
  };
}
