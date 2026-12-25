import type { AssetEntry } from './types';

export type CloneCompatibilityGroup =
  | 'audio'
  | 'texture'
  | 'model'
  | 'blockstate'
  | 'item_def'
  | 'lang'
  | 'text'
  | 'json';

export function getCloneCompatibilityGroup(path: string): CloneCompatibilityGroup {
  const lower = path.replace(/\\/g, '/').toLowerCase();
  if (lower.endsWith('.ogg') || lower.endsWith('.wav') || lower.endsWith('.mp3') || lower.endsWith('.flac')) {
    return 'audio';
  }
  if (lower.endsWith('.png')) return 'texture';
  if (lower.includes('/models/') && lower.endsWith('.json')) return 'model';
  if (lower.includes('/blockstates/') && lower.endsWith('.json')) return 'blockstate';
  if (lower.includes('/items/') && lower.endsWith('.json')) return 'item_def';
  if (lower.includes('/lang/') && lower.endsWith('.json')) return 'lang';
  if (lower.endsWith('.json') || lower.endsWith('.mcmeta')) return 'json';
  return 'text';
}

function getFileStemTokens(path: string): string[] {
  const base = (path.split('/').pop() ?? path)
    .replace(/\.(png\.mcmeta|png|ogg|wav|mp3|flac|json|txt|mcmeta)$/i, '')
    .toLowerCase();
  return base
    .replace(/\d+$/g, '')
    .split(/[_-]+/)
    .filter((t) => t.length >= 2);
}

function getStemWithoutNumber(path: string): string {
  const base = (path.split('/').pop() ?? path)
    .replace(/\.(png\.mcmeta|png|ogg|wav|mp3|flac|json|txt|mcmeta)$/i, '')
    .toLowerCase();
  return base.replace(/\d+$/g, '');
}

function getParentDir(path: string): string {
  const idx = path.lastIndexOf('/');
  return idx >= 0 ? path.slice(0, idx) : '';
}

/**
 * Filters `allAssets` to compatible clone candidates for `targetPath` and ranks
 * related/similar files (e.g. `rain2.ogg`–`rain4.ogg` for `rain1.ogg`, `*_log.png`
 * and `oak_*.png` for `oak_log.png`) at the top.
 */
export function rankSimilarAssets(
  targetPath: string,
  allAssets: AssetEntry[],
  maxRelated = 8
): { group: CloneCompatibilityGroup; related: AssetEntry[]; compatible: AssetEntry[] } {
  const group = getCloneCompatibilityGroup(targetPath);
  const targetEntry = allAssets.find((a) => a.path === targetPath);
  const targetStem = getStemWithoutNumber(targetPath);
  const targetTokens = new Set(getFileStemTokens(targetPath));
  const targetDir = getParentDir(targetPath);
  const targetSubject = targetEntry?.tags.subject ?? '';
  const targetDomain = targetEntry?.tags.domain ?? '';

  const scored: { entry: AssetEntry; score: number }[] = [];

  for (const entry of allAssets) {
    if (entry.path === targetPath) continue;
    if (getCloneCompatibilityGroup(entry.path) !== group) continue;

    let score = 0;
    const candStem = getStemWithoutNumber(entry.path);
    const candTokens = getFileStemTokens(entry.path);
    const candDir = getParentDir(entry.path);

    if (targetStem && candStem === targetStem) score += 100;
    if (targetSubject && entry.tags.subject === targetSubject) score += 60;
    if (targetDir && candDir === targetDir) score += 20;
    if (targetDomain && entry.tags.domain === targetDomain) score += 10;

    let shared = 0;
    for (const t of candTokens) {
      if (targetTokens.has(t)) shared++;
    }
    score += shared * 25;

    // Slight boost if candidate has already been customized by the user
    if (entry.edited) score += 3;

    scored.push({ entry, score });
  }

  scored.sort((a, b) => b.score - a.score || a.entry.path.localeCompare(b.entry.path));

  const related = scored
    .filter((s) => s.score >= 25)
    .slice(0, maxRelated)
    .map((s) => s.entry);

  return {
    group,
    related,
    compatible: scored.map((s) => s.entry),
  };
}
