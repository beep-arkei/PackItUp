import type { AssetCategory, AssetEntry, AssetMetadataTags, MediaType, TreeTagKey } from './types';

const SUFFIX_VARIANTS = [
  '_top',
  '_bottom',
  '_side',
  '_front_on',
  '_front',
  '_back',
  '_inner',
  '_outer',
  '_overlay',
  '_stage0',
  '_stage1',
  '_stage2',
  '_stage3',
  '_stage4',
  '_stage5',
  '_stage6',
  '_stage7',
  '_on',
  '_off',
  '_open',
  '_closed',
  '_lit',
  '_unlit',
  '_inventory',
  '_active',
  '_inactive',
  '_angry',
  '_tame',
  '_sleeping',
  '_wet',
  '_dry',
];

function stripExtension(fileName: string): string {
  if (fileName.endsWith('.png.mcmeta')) return fileName.slice(0, -11);
  const dot = fileName.lastIndexOf('.');
  return dot >= 0 ? fileName.slice(0, dot) : fileName;
}

function splitSubjectAndVariant(rawBase: string): { subject: string; variant: string } {
  // Strip trailing numeric variation e.g. stone1, step2
  const numStripped = rawBase.replace(/\d+$/, '');
  const base = numStripped || rawBase;

  for (const suffix of SUFFIX_VARIANTS) {
    if (base.endsWith(suffix) && base.length > suffix.length) {
      return {
        subject: base.slice(0, -suffix.length),
        variant: suffix.slice(1),
      };
    }
  }

  const trailingNum = rawBase.match(/(\d+)$/);
  if (trailingNum && numStripped.length > 0) {
    return {
      subject: numStripped,
      variant: `var_${trailingNum[1]}`,
    };
  }

  return { subject: rawBase, variant: 'base' };
}

export function formatLabel(raw: string): string {
  return raw
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export function classifyAssetPath(path: string): AssetMetadataTags {
  const norm = path.replace(/\\/g, '/').toLowerCase();
  const fileName = norm.split('/').pop() ?? norm;
  const base = stripExtension(fileName);

  // MediaType
  let mediaType: MediaType = 'data';
  if (norm.endsWith('.png.mcmeta')) mediaType = 'mcmeta';
  else if (norm.endsWith('.png')) mediaType = 'texture';
  else if (norm.endsWith('.ogg') || norm.endsWith('.wav') || norm.endsWith('.mp3') || norm.endsWith('.flac')) {
    mediaType = 'audio';
  } else if (norm.includes('/models/') && norm.endsWith('.json')) mediaType = 'model';
  else if (norm.includes('/items/') && norm.endsWith('.json')) mediaType = 'model';
  else if (norm.includes('/blockstates/') && norm.endsWith('.json')) mediaType = 'blockstate';
  else if (
    norm.includes('/lang/') ||
    norm.includes('/texts/') ||
    norm.endsWith('.txt') ||
    norm === 'pack.mcmeta' ||
    norm.endsWith('.fsh') ||
    norm.endsWith('.vsh') ||
    norm.endsWith('.glsl')
  ) {
    mediaType = 'text';
  }

  // Category & Domain
  let category: AssetCategory = 'blocks';
  let domain = 'misc';
  let checkResolution = false;

  if (norm === 'pack.mcmeta' || norm.includes('/lang/') || norm.includes('/texts/') || norm.includes('/font/')) {
    category = 'lang';
    domain = norm.includes('/font/') ? 'font' : norm.includes('/texts/') ? 'texts' : norm === 'pack.mcmeta' ? 'meta' : 'lang';
  } else if (norm.includes('/textures/block/')) {
    category = 'blocks';
    domain = 'block';
    checkResolution = mediaType === 'texture';
  } else if (norm.includes('/textures/item/')) {
    category = 'items';
    domain = 'item';
    checkResolution = mediaType === 'texture';
  } else if (norm.includes('/textures/entity/')) {
    category = 'entities';
    domain = 'entity';
  } else if (norm.includes('/textures/particle/')) {
    category = 'particles';
    domain = 'particle';
  } else if (norm.includes('/textures/gui/')) {
    category = 'gui';
    domain = 'gui';
  } else if (
    norm.includes('/textures/colormap/') ||
    norm.includes('/textures/environment/') ||
    norm.includes('/textures/map/') ||
    norm.includes('/textures/misc/')
  ) {
    category = 'environment';
    domain = norm.includes('/colormap/') ? 'colormap' : norm.includes('/environment/') ? 'environment' : 'misc';
  } else if (norm.includes('/sounds/music/') || norm.includes('/sounds/records/')) {
    category = 'music';
    domain = norm.includes('/records/') ? 'records' : 'music';
  } else if (norm.includes('/sounds/') || norm.endsWith('sounds.json')) {
    category = 'sounds';
    const parts = norm.split('/sounds/');
    if (parts[1]) {
      const subParts = parts[1].split('/');
      domain = subParts.length > 1 ? subParts[0] : 'sfx';
    } else {
      domain = 'registry';
    }
  } else if (norm.includes('/models/') || norm.includes('/blockstates/') || norm.includes('/items/')) {
    category = 'models';
    domain = norm.includes('/blockstates/')
      ? 'blockstate'
      : norm.includes('/items/')
        ? 'item_def'
        : norm.includes('/models/item/')
          ? 'item_model'
          : 'block_model';
  } else if (norm.includes('/atlases/') || norm.includes('/equipment/') || norm.includes('/waypoint_style/')) {
    category = 'models';
    domain = norm.includes('/atlases/') ? 'atlas' : norm.includes('/equipment/') ? 'equipment' : 'waypoint';
  } else if (norm.includes('/particles/') && norm.endsWith('.json')) {
    category = 'particles';
    domain = 'particle_def';
  } else if (norm.includes('/shaders/') || norm.includes('/post_effect/')) {
    category = 'environment';
    domain = norm.includes('/post_effect/') ? 'post_effect' : 'shader';
  } else if (norm.includes('/textures/')) {
    category = 'environment';
    domain = 'texture';
  }

  // Subject extraction
  let { subject, variant } = splitSubjectAndVariant(base);

  // Better subject grouping for entity/mob textures and sounds (e.g. sounds/mob/creeper/say1.ogg -> creeper)
  const mobSoundMatch = norm.match(/\/sounds\/(?:mob|entity)\/([^/]+)\//);
  if (mobSoundMatch) {
    subject = mobSoundMatch[1];
    variant = base;
  } else {
    const entityTexMatch = norm.match(/\/textures\/entity\/([^/]+)\//);
    if (entityTexMatch) {
      subject = entityTexMatch[1];
      variant = base;
    }
  }

  return { mediaType, domain, subject, variant, category, checkResolution };
}

export interface VirtualTreeNode {
  id: string;
  label: string;
  depth: number;
  children: Map<string, VirtualTreeNode>;
  assets: AssetEntry[];
  totalCount: number;
  completedCount: number;
  wipCount: number;
}

export function buildDynamicTree(
  assets: AssetEntry[],
  priorityOrder: TreeTagKey[]
): VirtualTreeNode {
  const root: VirtualTreeNode = {
    id: 'root',
    label: 'Root',
    depth: -1,
    children: new Map(),
    assets: [],
    totalCount: 0,
    completedCount: 0,
    wipCount: 0,
  };

  for (const asset of assets) {
    root.totalCount++;
    if (asset.status === 'completed') root.completedCount++;
    if (asset.status === 'wip') root.wipCount++;

    let current = root;
    for (let i = 0; i < priorityOrder.length; i++) {
      const key = priorityOrder[i];
      const rawVal = asset.tags[key] || 'other';
      const nodeId = `${current.id}/${key}:${rawVal}`;
      let child = current.children.get(rawVal);
      if (!child) {
        child = {
          id: nodeId,
          label: rawVal,
          depth: i,
          children: new Map(),
          assets: [],
          totalCount: 0,
          completedCount: 0,
          wipCount: 0,
        };
        current.children.set(rawVal, child);
      }
      child.totalCount++;
      if (asset.status === 'completed') child.completedCount++;
      if (asset.status === 'wip') child.wipCount++;
      current = child;
    }
    current.assets.push(asset);
  }

  return root;
}

export interface SubjectGroup {
  subject: string;
  label: string;
  assets: AssetEntry[];
  completedCount: number;
  wipCount: number;
  totalCount: number;
}

export function buildSubjectGroups(assets: AssetEntry[]): SubjectGroup[] {
  const map = new Map<string, SubjectGroup>();
  for (const asset of assets) {
    const key = asset.tags.subject || 'misc';
    let group = map.get(key);
    if (!group) {
      group = {
        subject: key,
        label: formatLabel(key),
        assets: [],
        completedCount: 0,
        wipCount: 0,
        totalCount: 0,
      };
      map.set(key, group);
    }
    group.assets.push(asset);
    group.totalCount++;
    if (asset.status === 'completed') group.completedCount++;
    if (asset.status === 'wip') group.wipCount++;
  }
  return Array.from(map.values()).sort((a, b) => b.totalCount - a.totalCount || a.label.localeCompare(b.label));
}
