import type { AssetEntry, StoredBinary } from './types';
import { getPbrCompanionPaths } from './labPbr';
import {
  normalizeModelRef,
  resolveModelChain,
  resolveTextureVariable,
  type MinecraftModelJson,
} from './minecraftModelResolver';

export type RelatedFileGroup = 'textures' | 'models' | 'audio' | 'other';

export interface RelatedFileItem {
  entry: AssetEntry;
  group: RelatedFileGroup;
  relation: string;
  priority: number;
}

export interface DirectJsonRefs {
  models: string[];
  textures: string[];
  parents: string[];
}

const PART_SUFFIXES: { suffix: string; label: string }[] = [
  { suffix: '_front_on', label: 'Front (On)' },
  { suffix: '_bottom', label: 'Bottom Part' },
  { suffix: '_top', label: 'Top Part' },
  { suffix: '_lower', label: 'Lower Part' },
  { suffix: '_upper', label: 'Upper Part' },
  { suffix: '_left', label: 'Left Part' },
  { suffix: '_right', label: 'Right Part' },
  { suffix: '_hinge', label: 'Hinge Variant' },
  { suffix: '_inventory', label: 'Inventory Model' },
  { suffix: '_side', label: 'Side Texture' },
  { suffix: '_front', label: 'Front Texture' },
  { suffix: '_back', label: 'Back Texture' },
  { suffix: '_end', label: 'End Texture' },
  { suffix: '_inner', label: 'Inner Variant' },
  { suffix: '_outer', label: 'Outer Variant' },
  { suffix: '_post', label: 'Post Model' },
  { suffix: '_open', label: 'Open State' },
  { suffix: '_closed', label: 'Closed State' },
  { suffix: '_lit', label: 'Lit State' },
  { suffix: '_unlit', label: 'Unlit State' },
  { suffix: '_on', label: 'On State' },
  { suffix: '_off', label: 'Off State' },
  { suffix: '_eyes', label: 'Emissive Eyes' },
  { suffix: '_fur', label: 'Wool / Fur' },
  { suffix: '_wool', label: 'Wool Layer' },
  { suffix: '_collar', label: 'Collar Layer' },
  { suffix: '_overlay', label: 'Overlay' },
  { suffix: '_layer_1', label: 'Armor Layer 1' },
  { suffix: '_layer_2', label: 'Armor Layer 2' },
];

const MOB_ALIASES: Record<string, string[]> = {
  enderman: ['enderman', 'endermen'],
  endermen: ['enderman', 'endermen'],
  iron_golem: ['iron_golem', 'irongolem'],
  irongolem: ['iron_golem', 'irongolem'],
  magma_cube: ['magma_cube', 'magmacube'],
  magmacube: ['magma_cube', 'magmacube'],
  ender_dragon: ['ender_dragon', 'enderdragon'],
  enderdragon: ['ender_dragon', 'enderdragon'],
  snow_golem: ['snow_golem', 'snowgolem'],
  snowgolem: ['snow_golem', 'snowgolem'],
  zombified_piglin: ['zombified_piglin', 'zombie_pigman', 'zombiepig', 'pigzombie'],
  skeleton_horse: ['skeleton_horse', 'skeletonhorse'],
  zombie_horse: ['zombie_horse', 'zombiehorse'],
  wither_skeleton: ['wither_skeleton', 'witherskeleton'],
  elder_guardian: ['elder_guardian', 'elderguardian'],
  zombie_villager: ['zombie_villager', 'zombievillager'],
  wandering_trader: ['wandering_trader', 'wanderingtrader'],
  polar_bear: ['polar_bear', 'polarbear'],
  tropical_fish: ['tropical_fish', 'tropicalfish'],
  glow_squid: ['glow_squid', 'glowsquid'],
  cave_spider: ['cave_spider', 'spider'],
  cow: ['cow'],
  mooshroom: ['mooshroom', 'cow'],
};

function stripAssetExt(fileName: string): string {
  if (fileName.endsWith('.png.mcmeta')) return fileName.slice(0, -11);
  const idx = fileName.lastIndexOf('.');
  return idx >= 0 ? fileName.slice(0, idx) : fileName;
}

function getBaseStemAndSuffix(fileBase: string): { stem: string; suffixLabel: string | null } {
  let clean = fileBase.toLowerCase();
  for (const { suffix, label } of PART_SUFFIXES) {
    if (clean.endsWith(suffix) && clean.length > suffix.length) {
      return { stem: clean.slice(0, -suffix.length), suffixLabel: label };
    }
  }
  const stageMatch = clean.match(/^(.*?)_stage_?\d+$/);
  if (stageMatch && stageMatch[1].length > 0) {
    return { stem: stageMatch[1], suffixLabel: 'Growth Stage' };
  }
  const numMatch = clean.match(/^(.*?)_?\d+$/);
  if (numMatch && numMatch[1].length > 1) {
    return { stem: numMatch[1], suffixLabel: 'Variant' };
  }
  return { stem: clean, suffixLabel: null };
}

function toAssetGroup(entry: AssetEntry): RelatedFileGroup {
  const lower = entry.path.toLowerCase();
  if (entry.tags.mediaType === 'texture' || lower.endsWith('.png')) return 'textures';
  if (
    entry.tags.mediaType === 'model' ||
    entry.tags.mediaType === 'blockstate' ||
    lower.includes('/models/') ||
    lower.includes('/blockstates/') ||
    lower.includes('/items/')
  ) {
    return 'models';
  }
  if (
    entry.tags.mediaType === 'audio' ||
    lower.endsWith('.ogg') ||
    lower.endsWith('.wav') ||
    lower.endsWith('.mp3') ||
    lower.endsWith('.flac')
  ) {
    return 'audio';
  }
  return 'other';
}

function textureRefToPath(ref: string): string | null {
  const trimmed = ref.trim();
  if (!trimmed || trimmed.startsWith('#')) return null;
  const noNs = trimmed.includes(':') ? trimmed.split(':').slice(1).join(':') : trimmed;
  if (!noNs) return null;
  const clean = noNs.replace(/^\/+/, '').replace(/\.png$/i, '');
  return `assets/minecraft/textures/${clean}.png`;
}

function walkItemDefNode(node: unknown, modelsOut: Set<string>, texturesOut: Set<string>): void {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) {
    node.forEach((child) => walkItemDefNode(child, modelsOut, texturesOut));
    return;
  }
  const rec = node as Record<string, unknown>;
  if (typeof rec.model === 'string') {
    const norm = normalizeModelRef(rec.model);
    if (!norm.startsWith('builtin/')) modelsOut.add(norm);
  }
  if (typeof rec.texture === 'string') {
    const texPath = textureRefToPath(rec.texture);
    if (texPath) texturesOut.add(texPath);
  }
  for (const val of Object.values(rec)) {
    if (val && typeof val === 'object') {
      walkItemDefNode(val, modelsOut, texturesOut);
    }
  }
}

/**
 * Parses an active model/item-definition/blockstate JSON to gather exact
 * referenced models, parent models, and texture paths.
 */
export async function collectDirectJsonReferences(
  activePath: string,
  readAssetData: (path: string) => Promise<StoredBinary | null>
): Promise<DirectJsonRefs> {
  const lower = activePath.toLowerCase();
  const models = new Set<string>();
  const textures = new Set<string>();
  const parents = new Set<string>();

  const readJson = async (p: string): Promise<MinecraftModelJson | null> => {
    const bin = await readAssetData(p);
    if (!bin) return null;
    try {
      return JSON.parse(new TextDecoder().decode(bin.data)) as MinecraftModelJson;
    } catch {
      return null;
    }
  };

  if (lower.includes('/models/') && lower.endsWith('.json')) {
    const resolved = await resolveModelChain(activePath, readJson);
    resolved.parentChain.slice(1).forEach((p) => parents.add(p));
    for (const val of Object.values(resolved.textures)) {
      const tp = resolveTextureVariable(val, resolved.textures);
      if (tp) textures.add(tp);
    }
    for (const layer of resolved.layerTextures) {
      if (layer.assetPath) textures.add(layer.assetPath);
    }
    for (const el of resolved.elements) {
      for (const face of Object.values(el.faces ?? {})) {
        if (!face?.texture) continue;
        const tp = resolveTextureVariable(face.texture, resolved.textures);
        if (tp) textures.add(tp);
      }
    }
  } else if (lower.includes('/items/') && lower.endsWith('.json')) {
    const bin = await readAssetData(activePath);
    if (bin) {
      try {
        const parsed = JSON.parse(new TextDecoder().decode(bin.data)) as unknown;
        walkItemDefNode(parsed, models, textures);
        // Also resolve referenced models once to pull in their direct textures
        for (const modelPath of Array.from(models).slice(0, 10)) {
          const resolved = await resolveModelChain(modelPath, readJson);
          resolved.parentChain.slice(1).forEach((p) => parents.add(p));
          for (const val of Object.values(resolved.textures)) {
            const tp = resolveTextureVariable(val, resolved.textures);
            if (tp) textures.add(tp);
          }
        }
      } catch {
        // ignore invalid JSON
      }
    }
  } else if (lower.includes('/blockstates/') && lower.endsWith('.json')) {
    const bin = await readAssetData(activePath);
    if (bin) {
      try {
        const parsed = JSON.parse(new TextDecoder().decode(bin.data)) as unknown;
        walkItemDefNode(parsed, models, textures);
        for (const modelPath of Array.from(models).slice(0, 12)) {
          const resolved = await resolveModelChain(modelPath, readJson);
          resolved.parentChain.slice(1).forEach((p) => parents.add(p));
          for (const val of Object.values(resolved.textures)) {
            const tp = resolveTextureVariable(val, resolved.textures);
            if (tp) textures.add(tp);
          }
        }
      } catch {
        // ignore invalid JSON
      }
    }
  }

  return {
    models: Array.from(models),
    textures: Array.from(textures),
    parents: Array.from(parents),
  };
}

function getSoundMaterialMatchers(stem: string, pathLower: string): {
  label: string;
  test: (soundPathLower: string) => boolean;
}[] {
  const matchers: { label: string; test: (p: string) => boolean }[] = [];

  // Music disc
  const discMatch = stem.match(/^music_disc_(.+)$/);
  if (discMatch) {
    const track = discMatch[1];
    matchers.push({
      label: 'Disc Audio',
      test: (p) => p.includes(`/records/${track}.ogg`),
    });
    return matchers;
  }

  // Doors, trapdoors, fence gates
  if (stem.includes('door')) {
    const isIron = stem.includes('iron');
    const isCopper = stem.includes('copper');
    const isBamboo = stem.includes('bamboo');
    const isCherry = stem.includes('cherry');
    const isTrap = stem.includes('trapdoor');
    matchers.push({
      label: 'Door Sound',
      test: (p) => {
        if (isIron) return p.includes('/iron_door/') || p.includes('/iron_trapdoor/') || p.includes('/door/open') || p.includes('/door/close');
        if (isCopper) return p.includes('/copper_door/') || p.includes('/copper_trapdoor/');
        if (isBamboo) return p.includes('/bamboo_wood_door/') || p.includes('/bamboo_wood_trapdoor/');
        if (isCherry) return p.includes('/cherry_wood_door/') || p.includes('/cherry_wood_trapdoor/');
        if (isTrap) return p.includes('/wooden_trapdoor/') || p.includes('/trapdoor/');
        return p.includes('/wooden_door/') || p.includes('/random/door_open') || p.includes('/random/door_close');
      },
    });
  }
  if (stem.includes('fence_gate')) {
    matchers.push({
      label: 'Gate Sound',
      test: (p) => p.includes('/fence_gate/') || p.includes('/wooden_door/'),
    });
  }

  // Wood / planks / log / fence / stairs / slab
  if (
    /(oak|spruce|birch|jungle|acacia|dark_oak|mangrove|cherry|bamboo|crimson|warped|pale_oak|planks|log|wood|fence|stairs|slab)/.test(stem)
  ) {
    matchers.push({
      label: 'Wood Sound',
      test: (p) =>
        p.includes('/dig/wood') ||
        p.includes('/step/wood') ||
        (stem.includes('bamboo') && p.includes('/bamboo_wood/')) ||
        (stem.includes('cherry') && p.includes('/cherry_wood/')),
    });
  }

  // Stone / bricks / wall / cobble / mineral blocks
  if (
    /(stone|andesite|granite|diorite|deepslate|tuff|cobble|brick|basalt|blackstone|wall|calcite|slate|quartz)/.test(stem)
  ) {
    matchers.push({
      label: 'Stone Sound',
      test: (p) =>
        p.includes('/dig/stone') ||
        p.includes('/step/stone') ||
        (stem.includes('deepslate') && p.includes('/deepslate/')) ||
        (stem.includes('tuff') && p.includes('/tuff/')),
    });
  }

  if (stem.includes('glass')) {
    matchers.push({ label: 'Glass Sound', test: (p) => p.includes('/dig/glass') || p.includes('/random/glass') });
  }
  if (stem.includes('wool') || stem.includes('carpet')) {
    matchers.push({ label: 'Cloth Sound', test: (p) => p.includes('/dig/cloth') || p.includes('/step/cloth') });
  }
  if (stem.includes('sand')) {
    matchers.push({ label: 'Sand Sound', test: (p) => p.includes('/dig/sand') || p.includes('/step/sand') });
  }
  if (stem.includes('gravel')) {
    matchers.push({ label: 'Gravel Sound', test: (p) => p.includes('/dig/gravel') || p.includes('/step/gravel') });
  }
  if (stem.includes('dirt') || stem.includes('grass') || stem.includes('podzol') || stem.includes('mud')) {
    matchers.push({ label: 'Grass / Dirt Sound', test: (p) => p.includes('/dig/grass') || p.includes('/step/grass') });
  }
  if (stem.includes('snow') || stem.includes('ice')) {
    matchers.push({ label: 'Snow Sound', test: (p) => p.includes('/dig/snow') || p.includes('/step/snow') });
  }
  if (stem.includes('amethyst')) {
    matchers.push({ label: 'Amethyst Sound', test: (p) => p.includes('/amethyst/') });
  }
  if (stem.includes('chest') || stem.includes('barrel')) {
    matchers.push({
      label: 'Container Sound',
      test: (p) => p.includes('/chest/') || p.includes('/barrel/') || p.includes('/random/chestopen') || p.includes('/random/chestclosed'),
    });
  }
  if (stem.includes('anvil')) {
    matchers.push({ label: 'Anvil Sound', test: (p) => p.includes('/random/anvil_') });
  }
  if (stem.includes('bell')) {
    matchers.push({ label: 'Bell Sound', test: (p) => p.includes('/block/bell/') });
  }
  if (stem.includes('piston')) {
    matchers.push({ label: 'Piston Sound', test: (p) => p.includes('/piston/') });
  }
  if (stem.includes('tnt')) {
    matchers.push({ label: 'Explosion Sound', test: (p) => p.includes('/random/explode') || p.includes('/random/fuse') });
  }
  if (stem.includes('water') || stem.includes('bucket')) {
    matchers.push({ label: 'Water Sound', test: (p) => p.includes('/liquid/') || p.includes('/item/bucket/') });
  }
  if (stem.includes('lava')) {
    matchers.push({ label: 'Lava Sound', test: (p) => p.includes('/liquid/lava') });
  }
  if (stem.includes('bow') && !stem.includes('bowl')) {
    matchers.push({ label: 'Bow Sound', test: (p) => p.includes('/random/bow') || p.includes('/crossbow/') });
  }
  if (stem.includes('shield')) {
    matchers.push({ label: 'Shield Sound', test: (p) => p.includes('/item/shield/') });
  }
  if (stem.includes('trident')) {
    matchers.push({ label: 'Trident Sound', test: (p) => p.includes('/item/trident/') });
  }
  if (stem.includes('elytra')) {
    matchers.push({ label: 'Elytra Sound', test: (p) => p.includes('/item/elytra/') });
  }
  if (pathLower.includes('/environment/') && (stem.includes('rain') || stem.includes('snow'))) {
    matchers.push({ label: 'Weather Sound', test: (p) => p.includes('/ambient/weather/') });
  }

  return matchers;
}

/**
 * Discovers real, existing assets related to `activePath` strictly from `allAssets`.
 * Zero fabricated or hardcoded paths are ever returned.
 */
export function findRelatedAssets(
  activePath: string,
  allAssets: AssetEntry[],
  parsedRefs?: Partial<DirectJsonRefs>
): RelatedFileItem[] {
  const byPath = new Map<string, AssetEntry>();
  for (const a of allAssets) byPath.set(a.path, a);

  const results = new Map<string, RelatedFileItem>();
  const add = (entry: AssetEntry | undefined, relation: string, priority: number) => {
    if (!entry || entry.path === activePath) return;
    const prev = results.get(entry.path);
    if (!prev || priority < prev.priority) {
      results.set(entry.path, {
        entry,
        group: toAssetGroup(entry),
        relation,
        priority,
      });
    }
  };

  const lower = activePath.toLowerCase();
  const fileName = lower.split('/').pop() ?? lower;
  const fileBase = stripAssetExt(fileName);
  const { stem } = getBaseStemAndSuffix(fileBase);

  // 1. Direct JSON references (from model chain, item definition, or blockstate)
  for (const p of parsedRefs?.parents ?? []) {
    add(byPath.get(p), 'Parent Model', 1);
  }
  for (const m of parsedRefs?.models ?? []) {
    add(byPath.get(m), 'Referenced Model', 2);
  }
  for (const t of parsedRefs?.textures ?? []) {
    add(byPath.get(t), 'Used by Model', 3);
  }

  // 2. Companion .png.mcmeta & LabPBR 1.3 (_n.png / _s.png)
  if (lower.endsWith('.png')) {
    add(byPath.get(`${activePath}.mcmeta`), 'Animation Metadata', 4);
    const pbr = getPbrCompanionPaths(activePath);
    if (pbr.companionKind) {
      add(byPath.get(pbr.diffusePath), 'Diffuse Base Texture', 3);
      add(
        byPath.get(pbr.companionKind === 'normal' ? pbr.specularPath : pbr.normalPath),
        pbr.companionKind === 'normal' ? 'LabPBR Specular' : 'LabPBR Normal / POM',
        5
      );
    } else {
      add(byPath.get(pbr.normalPath), 'LabPBR Normal / POM', 5);
      add(byPath.get(pbr.specularPath), 'LabPBR Specular', 6);
    }
  } else if (lower.endsWith('.png.mcmeta')) {
    add(byPath.get(activePath.slice(0, -'.mcmeta'.length)), 'Texture Image', 4);
  }

  // 3. Entity mob folder sibling textures + mob sounds
  const entityTexMatch = lower.match(/\/textures\/entity\/([^/]+)\//);
  const mobSoundMatch = lower.match(/\/sounds\/(?:mob|entity)\/([^/]+)\//);
  const mobKey = entityTexMatch?.[1] ?? mobSoundMatch?.[1] ?? null;
  const mobAliases = mobKey ? new Set(MOB_ALIASES[mobKey] ?? [mobKey]) : null;

  if (mobAliases) {
    for (const entry of allAssets) {
      if (entry.path === activePath) continue;
      const el = entry.path.toLowerCase();
      const eTex = el.match(/\/textures\/entity\/([^/]+)\//);
      if (eTex && mobAliases.has(eTex[1])) {
        const eb = stripAssetExt(el.split('/').pop() ?? '');
        const { suffixLabel } = getBaseStemAndSuffix(eb);
        add(entry, suffixLabel ?? 'Entity Variant', 12);
      }
      const eSnd = el.match(/\/sounds\/(?:mob|entity)\/([^/]+)\//);
      if (eSnd && mobAliases.has(eSnd[1]) && toAssetGroup(entry) === 'audio') {
        add(entry, 'Mob Sound', 25);
      }
    }
  }

  // 4. Multi-part / canonical subject matching (e.g. acacia_door_top <-> acacia_door_bottom, model, blockstate, item icon)
  const soundMatchers = getSoundMaterialMatchers(stem, lower);
  const isAudioActive = toAssetGroup({
    path: activePath,
    tags: { mediaType: 'data', domain: '', subject: '', variant: '', category: 'blocks', checkResolution: false },
    status: 'vanilla',
    edited: false,
    source: 'vanilla',
    sizeBytes: 0,
  }) === 'audio';

  if (stem.length >= 2) {
    const audioMatchesPerLabel = new Map<string, number>();

    for (const entry of allAssets) {
      if (entry.path === activePath) continue;
      const el = entry.path.toLowerCase();
      const ef = el.split('/').pop() ?? el;
      const eBase = stripAssetExt(ef);
      const { stem: eStem, suffixLabel } = getBaseStemAndSuffix(eBase);
      const grp = toAssetGroup(entry);

      if (grp === 'audio') {
        if (isAudioActive && eStem === stem) {
          add(entry, 'Sound Variant', 14);
        }
        for (const matcher of soundMatchers) {
          const count = audioMatchesPerLabel.get(matcher.label) ?? 0;
          if (count < 6 && matcher.test(el)) {
            audioMatchesPerLabel.set(matcher.label, count + 1);
            add(entry, matcher.label, 30);
            break;
          }
        }
        continue;
      }

      // Skip matching unrelated generic stems across folders if audio is already handled by mobAliases
      if (eStem === stem || eBase === stem) {
        if (el.includes('/blockstates/')) {
          add(entry, 'Blockstate', 10);
        } else if (el.includes('/items/') && el.endsWith('.json')) {
          add(entry, 'Item Definition', 11);
        } else if (el.includes('/models/block/')) {
          add(entry, suffixLabel ?? 'Block Model', 13);
        } else if (el.includes('/models/item/')) {
          add(entry, suffixLabel ?? 'Item Model', 14);
        } else if (el.includes('/textures/item/')) {
          add(entry, 'Item Icon', 15);
        } else if (el.includes('/textures/block/')) {
          add(entry, suffixLabel ?? 'Block Texture', 16);
        } else if (el.includes('/textures/entity/') && !mobAliases) {
          add(entry, suffixLabel ?? 'Entity Texture', 17);
        } else if (el.includes('/textures/models/armor/') || el.includes('/textures/entity/equipment/')) {
          add(entry, suffixLabel ?? 'Armor Layer', 18);
        }
      } else if (
        el.startsWith('assets/minecraft/') &&
        eBase.startsWith(`${stem}_`) &&
        (el.includes('/textures/block/') ||
          el.includes('/models/block/') ||
          el.includes('/textures/item/') ||
          el.includes('/models/item/'))
      ) {
        // Guard against over-broad matches (e.g. `stone` matching `stone_bricks` too aggressively — cap priority low)
        const remainder = eBase.slice(stem.length + 1);
        const isDirectPart = /^(top|bottom|upper|lower|left|right|hinge|front|back|side|end|post|inventory|open|closed|lit|on|off|inner|outer|stage\d+|overlay|bottom_left|bottom_right|top_left|top_right)(_[a-z]+)?$/.test(
          remainder
        );
        if (isDirectPart) {
          const { suffixLabel: partLabel } = getBaseStemAndSuffix(eBase);
          add(entry, partLabel ?? 'Related Part', 19);
        }
      }
    }
  }

  return Array.from(results.values())
    .sort((a, b) => a.priority - b.priority || a.entry.path.localeCompare(b.entry.path))
    .slice(0, 60);
}
