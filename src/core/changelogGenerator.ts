import JSZip from 'jszip';
import { getPbrCompanionPaths } from './labPbr';
import type { ProjectConfig, StoredBinary } from './types';

export type ChangelogFormat =
  | 'modrinth'
  | 'curseforge-html'
  | 'curseforge-bbcode'
  | 'discord';

export type ChangelogDomain =
  | 'Blocks'
  | 'Items'
  | 'Mobs & Entities'
  | 'GUI & HUD'
  | 'Title Screen'
  | 'Paintings'
  | 'Sounds & Music'
  | 'Models & Item Definitions'
  | 'PBR Maps'
  | 'Language & Misc';

export const CHANGELOG_DOMAIN_ORDER: ChangelogDomain[] = [
  'Blocks',
  'Items',
  'Mobs & Entities',
  'GUI & HUD',
  'Title Screen',
  'Paintings',
  'Sounds & Music',
  'Models & Item Definitions',
  'PBR Maps',
  'Language & Misc',
];

export interface ChangelogOptions {
  format: ChangelogFormat;
  versionLabel: string;
  includeFilePaths: boolean;
  groupPbrUnderParent: boolean;
  includeMetadataHeader: boolean;
}

export interface ChangelogEntry {
  path: string;
  label: string;
  domain: ChangelogDomain;
  change: 'added' | 'modified' | 'removed';
  pbrCompanions: ('_n' | '_s')[];
}

export interface ChangelogDiffResult {
  hasPreviousSnapshot: boolean;
  added: ChangelogEntry[];
  modified: ChangelogEntry[];
  removed: ChangelogEntry[];
  totalCount: number;
}

/**
 * Fast deterministic FNV-1a 32-bit hash combined with byte length.
 */
export function hashArrayBuffer(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let hash = 0x811c9dc5;
  for (let i = 0; i < bytes.length; i++) {
    hash ^= bytes[i];
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return `${bytes.length.toString(16)}_${hash.toString(16).padStart(8, '0')}`;
}

/**
 * Reads a previous `.zip` resource pack or `.packitup` delta archive into a
 * normalized `path -> hash` snapshot map for diffing.
 */
export async function readSnapshotFromArchive(file: File): Promise<Map<string, string>> {
  const zip = await JSZip.loadAsync(file);
  const map = new Map<string, string>();
  const isPackItUp = Boolean(zip.file('project.json'));

  const jobs: Promise<void>[] = [];
  zip.forEach((relPath, zipObj) => {
    if (zipObj.dir) return;
    let norm = relPath.replace(/\\/g, '/').replace(/^\/+/, '');
    if (isPackItUp) {
      if (!norm.startsWith('edits/')) return;
      norm = norm.slice('edits/'.length);
    }
    if (!norm || norm === 'pack.mcmeta') return;
    jobs.push(
      zipObj.async('arraybuffer').then((buf) => {
        map.set(norm, hashArrayBuffer(buf));
      })
    );
  });

  await Promise.all(jobs);
  return map;
}

function formatAssetTitle(path: string): string {
  const fileName = path.split('/').pop() ?? path;
  const stem = fileName
    .replace(/\.png\.mcmeta$/i, '')
    .replace(/\.(png|ogg|wav|mp3|flac|json|txt|mcmeta|fsh|vsh|glsl)$/i, '');
  return stem
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export function classifyChangelogDomain(path: string): ChangelogDomain {
  const lower = path.replace(/\\/g, '/').toLowerCase();
  if (lower.endsWith('_n.png') || lower.endsWith('_s.png')) return 'PBR Maps';
  if (lower.includes('/textures/gui/title/') || lower.endsWith('splashes.txt')) return 'Title Screen';
  if (lower.includes('/textures/gui/')) return 'GUI & HUD';
  if (lower.includes('/textures/painting/')) return 'Paintings';
  if (lower.includes('/textures/block/')) return 'Blocks';
  if (lower.includes('/textures/item/')) return 'Items';
  if (
    lower.includes('/textures/entity/') ||
    lower.includes('/textures/models/armor/') ||
    lower.includes('/textures/trims/models/armor/')
  ) {
    return 'Mobs & Entities';
  }
  if (
    lower.includes('/sounds/') ||
    lower.endsWith('sounds.json') ||
    lower.endsWith('.ogg') ||
    lower.endsWith('.wav') ||
    lower.endsWith('.mp3')
  ) {
    return 'Sounds & Music';
  }
  if (lower.includes('/models/') || lower.includes('/blockstates/') || lower.includes('/items/')) {
    return 'Models & Item Definitions';
  }
  return 'Language & Misc';
}

/**
 * Computes added/modified/removed changelog entries from the active project's delta edits.
 * If `previousSnapshot` is provided, diffs directly against the previous release archive.
 */
export function computeChangelogDiff(
  editsMap: Map<string, StoredBinary>,
  vanillaPathSet: Set<string>,
  previousSnapshot?: Map<string, string> | null
): ChangelogDiffResult {
  const hasPreviousSnapshot = Boolean(previousSnapshot && previousSnapshot.size > 0);
  const added: ChangelogEntry[] = [];
  const modified: ChangelogEntry[] = [];
  const removed: ChangelogEntry[] = [];

  for (const [path, bin] of editsMap.entries()) {
    const clean = path.replace(/\\/g, '/').replace(/^\/+/, '');
    if (clean === 'pack.mcmeta') continue;

    const entryBase: Omit<ChangelogEntry, 'change'> = {
      path: clean,
      label: formatAssetTitle(clean),
      domain: classifyChangelogDomain(clean),
      pbrCompanions: [],
    };

    if (hasPreviousSnapshot && previousSnapshot) {
      const prevHash = previousSnapshot.get(clean);
      if (!prevHash) {
        added.push({ ...entryBase, change: 'added' });
      } else if (prevHash !== hashArrayBuffer(bin.data)) {
        modified.push({ ...entryBase, change: 'modified' });
      }
    } else {
      if (vanillaPathSet.has(clean)) {
        modified.push({ ...entryBase, change: 'modified' });
      } else {
        added.push({ ...entryBase, change: 'added' });
      }
    }
  }

  if (hasPreviousSnapshot && previousSnapshot) {
    for (const prevPath of previousSnapshot.keys()) {
      const clean = prevPath.replace(/\\/g, '/').replace(/^\/+/, '');
      if (clean === 'pack.mcmeta' || editsMap.has(clean)) continue;
      removed.push({
        path: clean,
        label: formatAssetTitle(clean),
        domain: classifyChangelogDomain(clean),
        change: 'removed',
        pbrCompanions: [],
      });
    }
  }

  const sortEntries = (list: ChangelogEntry[]) =>
    list.sort((a, b) => a.domain.localeCompare(b.domain) || a.path.localeCompare(b.path));

  sortEntries(added);
  sortEntries(modified);
  sortEntries(removed);

  return {
    hasPreviousSnapshot,
    added,
    modified,
    removed,
    totalCount: added.length + modified.length + removed.length,
  };
}

function groupAndFoldPbr(
  entries: ChangelogEntry[],
  groupPbrUnderParent: boolean
): Map<ChangelogDomain, ChangelogEntry[]> {
  const cloned = entries.map((e) => ({ ...e, pbrCompanions: [...e.pbrCompanions] }));
  const byPath = new Map<string, ChangelogEntry>();
  for (const e of cloned) byPath.set(e.path, e);

  const folded = new Set<string>();
  if (groupPbrUnderParent) {
    for (const e of cloned) {
      const info = getPbrCompanionPaths(e.path);
      if (!info.companionKind) continue;
      const parent = byPath.get(info.diffusePath);
      if (parent) {
        const tag = info.companionKind === 'normal' ? '_n' : '_s';
        if (!parent.pbrCompanions.includes(tag)) parent.pbrCompanions.push(tag);
        folded.add(e.path);
      }
    }
  }

  const map = new Map<ChangelogDomain, ChangelogEntry[]>();
  for (const e of cloned) {
    if (folded.has(e.path)) continue;
    const list = map.get(e.domain) ?? [];
    list.push(e);
    map.set(e.domain, list);
  }
  return map;
}

function formatLineLabel(entry: ChangelogEntry, includePaths: boolean): string {
  const pbrSuffix =
    entry.pbrCompanions.length > 0
      ? ` (+ LabPBR ${entry.pbrCompanions.sort().join(', ')})`
      : '';
  const pathSuffix = includePaths ? ` — ${entry.path}` : '';
  return `${entry.label}${pbrSuffix}${pathSuffix}`;
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function formatChangelog(
  diff: ChangelogDiffResult,
  project: ProjectConfig,
  options: ChangelogOptions
): string {
  const version = options.versionLabel.trim() || '1.0.0';
  const metaText = `Minecraft ${project.versionName} · pack_format ${project.packFormat} · ${project.targetResolution}x`;
  const lines: string[] = [];

  const sections: { heading: string; entries: ChangelogEntry[] }[] = diff.hasPreviousSnapshot
    ? [
        { heading: 'Added', entries: diff.added },
        { heading: 'Modified', entries: diff.modified },
        { heading: 'Removed', entries: diff.removed },
      ].filter((s) => s.entries.length > 0)
    : [{ heading: 'Added & Edited', entries: [...diff.added, ...diff.modified] }].filter(
        (s) => s.entries.length > 0
      );

  if (options.format === 'modrinth') {
    lines.push(`## ${project.name} — v${version}`);
    if (options.includeMetadataHeader) {
      lines.push('');
      lines.push(`> **Target:** ${metaText}`);
    }
    if (sections.length === 0) {
      lines.push('');
      lines.push('_No asset changes detected._');
      return lines.join('\n');
    }
    for (const sec of sections) {
      const grouped = groupAndFoldPbr(sec.entries, options.groupPbrUnderParent);
      if (diff.hasPreviousSnapshot) {
        lines.push('');
        lines.push(`### ${sec.heading}`);
      }
      for (const dom of CHANGELOG_DOMAIN_ORDER) {
        const items = grouped.get(dom);
        if (!items || items.length === 0) continue;
        lines.push('');
        lines.push(`#### ${dom} (${items.length})`);
        for (const it of items) {
          const pathCode = options.includeFilePaths ? ` (\`${it.path}\`)` : '';
          const pbrNote =
            it.pbrCompanions.length > 0
              ? ` _(+ LabPBR ${it.pbrCompanions.sort().join(', ')})_`
              : '';
          lines.push(`- ${it.label}${pbrNote}${pathCode}`);
        }
      }
    }
    return lines.join('\n');
  }

  if (options.format === 'curseforge-html') {
    lines.push(`<h2>${escapeHtml(project.name)} — v${escapeHtml(version)}</h2>`);
    if (options.includeMetadataHeader) {
      lines.push(`<p><strong>Target:</strong> ${escapeHtml(metaText)}</p>`);
    }
    if (sections.length === 0) {
      lines.push('<p><em>No asset changes detected.</em></p>');
      return lines.join('\n');
    }
    for (const sec of sections) {
      const grouped = groupAndFoldPbr(sec.entries, options.groupPbrUnderParent);
      if (diff.hasPreviousSnapshot) {
        lines.push(`<h3>${escapeHtml(sec.heading)}</h3>`);
      }
      for (const dom of CHANGELOG_DOMAIN_ORDER) {
        const items = grouped.get(dom);
        if (!items || items.length === 0) continue;
        lines.push(`<h4>${escapeHtml(dom)} (${items.length})</h4>`);
        lines.push('<ul>');
        for (const it of items) {
          const pbrNote =
            it.pbrCompanions.length > 0
              ? ` <em>(+ LabPBR ${it.pbrCompanions.sort().join(', ')})</em>`
              : '';
          const pathCode = options.includeFilePaths ? ` <code>${escapeHtml(it.path)}</code>` : '';
          lines.push(`  <li>${escapeHtml(it.label)}${pbrNote}${pathCode}</li>`);
        }
        lines.push('</ul>');
      }
    }
    return lines.join('\n');
  }

  if (options.format === 'curseforge-bbcode') {
    lines.push(`[b][size=4]${project.name} — v${version}[/size][/b]`);
    if (options.includeMetadataHeader) {
      lines.push(`[i]Target: ${metaText}[/i]`);
    }
    if (sections.length === 0) {
      lines.push('');
      lines.push('[i]No asset changes detected.[/i]');
      return lines.join('\n');
    }
    for (const sec of sections) {
      const grouped = groupAndFoldPbr(sec.entries, options.groupPbrUnderParent);
      if (diff.hasPreviousSnapshot) {
        lines.push('');
        lines.push(`[b]${sec.heading}[/b]`);
      }
      for (const dom of CHANGELOG_DOMAIN_ORDER) {
        const items = grouped.get(dom);
        if (!items || items.length === 0) continue;
        lines.push('');
        lines.push(`[b]${dom} (${items.length})[/b]`);
        lines.push('[list]');
        for (const it of items) {
          lines.push(`[*]${formatLineLabel(it, options.includeFilePaths)}`);
        }
        lines.push('[/list]');
      }
    }
    return lines.join('\n');
  }

  // Discord / Compact Plain Text
  lines.push(`**${project.name} v${version}**`);
  if (options.includeMetadataHeader) {
    lines.push(metaText);
  }
  if (sections.length === 0) {
    lines.push('No asset changes detected.');
    return lines.join('\n');
  }
  for (const sec of sections) {
    const grouped = groupAndFoldPbr(sec.entries, options.groupPbrUnderParent);
    if (diff.hasPreviousSnapshot) {
      lines.push('');
      lines.push(`[${sec.heading}]`);
    }
    for (const dom of CHANGELOG_DOMAIN_ORDER) {
      const items = grouped.get(dom);
      if (!items || items.length === 0) continue;
      lines.push('');
      lines.push(`${dom} (${items.length}):`);
      for (const it of items) {
        lines.push(`- ${formatLineLabel(it, options.includeFilePaths)}`);
      }
    }
  }
  return lines.join('\n');
}
