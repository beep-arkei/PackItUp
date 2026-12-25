export type FaceDir = 'north' | 'south' | 'east' | 'west' | 'up' | 'down';

export type DisplaySlot =
  | 'firstperson_righthand'
  | 'firstperson_lefthand'
  | 'thirdperson_righthand'
  | 'thirdperson_lefthand'
  | 'gui'
  | 'head'
  | 'ground'
  | 'fixed';

export interface DisplayTransform {
  rotation?: [number, number, number];
  translation?: [number, number, number];
  scale?: [number, number, number];
}

export interface ModelFace {
  uv?: [number, number, number, number];
  texture?: string;
  cullface?: string;
  rotation?: number;
  tintindex?: number;
}

export interface ModelElementRotation {
  origin: [number, number, number];
  axis: 'x' | 'y' | 'z';
  angle: number;
  rescale?: boolean;
}

export interface ModelElement {
  from: [number, number, number];
  to: [number, number, number];
  rotation?: ModelElementRotation;
  shade?: boolean;
  faces?: Partial<Record<FaceDir, ModelFace>>;
}

export interface MinecraftModelJson {
  parent?: string;
  ambientocclusion?: boolean;
  gui_light?: 'front' | 'side';
  textures?: Record<string, string>;
  elements?: ModelElement[];
  display?: Partial<Record<DisplaySlot, DisplayTransform>>;
}

export interface ResolvedMinecraftModel {
  path: string;
  parentChain: string[];
  textures: Record<string, string>;
  ownTextures: Record<string, string>;
  elements: ModelElement[];
  elementsSource: string | null;
  display: Partial<Record<DisplaySlot, DisplayTransform>>;
  isGeneratedItem: boolean;
  isBuiltinEntity: boolean;
  layerTextures: { key: string; ref: string; assetPath: string | null }[];
  missingParents: string[];
}

export const ALL_FACE_DIRS: FaceDir[] = ['north', 'south', 'east', 'west', 'up', 'down'];

/**
 * Normalizes a Minecraft model reference (e.g. `minecraft:block/fence_side`)
 * into a resource pack asset path (`assets/minecraft/models/block/fence_side.json`).
 * Preserves `builtin/*` identifiers untouched.
 */
export function normalizeModelRef(ref: string): string {
  const clean = ref.trim().replace(/^minecraft:/, '').replace(/\\/g, '/');
  if (!clean) return '';
  if (clean.startsWith('builtin/')) return clean;
  if (clean.startsWith('assets/')) return clean.endsWith('.json') ? clean : `${clean}.json`;
  return `assets/minecraft/models/${clean.replace(/\.json$/i, '')}.json`;
}

/**
 * Converts a model asset path back to a concise Minecraft model reference.
 */
export function assetPathToModelRef(assetPath: string): string {
  const clean = assetPath.replace(/\\/g, '/');
  if (clean.startsWith('builtin/')) return clean;
  const match = clean.match(/^assets\/minecraft\/models\/(.+)\.json$/i);
  return match ? `minecraft:${match[1]}` : clean;
}

/**
 * Converts a concrete texture reference (e.g. `minecraft:block/birch_planks`)
 * to `assets/minecraft/textures/block/birch_planks.png`.
 * Returns `null` if empty or still a `#variable`.
 */
export function textureRefToAssetPath(ref: string): string | null {
  const clean = ref.trim();
  if (!clean || clean.startsWith('#')) return null;
  const noNs = clean.replace(/^minecraft:/, '').replace(/\\/g, '/');
  if (noNs.startsWith('assets/')) return noNs.endsWith('.png') ? noNs : `${noNs}.png`;
  return `assets/minecraft/textures/${noNs.replace(/\.png$/i, '')}.png`;
}

/**
 * Resolves chained `#var` references in a merged texture map with cycle protection.
 */
export function resolveTextureVariable(
  ref: string | undefined,
  textures: Record<string, string>
): string | null {
  if (!ref) return null;
  let current = ref.trim();
  const seen = new Set<string>();
  for (let i = 0; i < 16; i++) {
    if (!current) return null;
    if (!current.startsWith('#')) {
      return textureRefToAssetPath(current);
    }
    const key = current.slice(1);
    if (seen.has(key)) return null;
    seen.add(key);
    const next = textures[key];
    if (!next) return null;
    current = next.trim();
  }
  return null;
}

/**
 * Resolves the concrete texture string (e.g. `minecraft:block/birch_planks`) for UI display.
 */
export function resolveTextureConcreteRef(
  ref: string | undefined,
  textures: Record<string, string>
): string | null {
  if (!ref) return null;
  let current = ref.trim();
  const seen = new Set<string>();
  for (let i = 0; i < 16; i++) {
    if (!current) return null;
    if (!current.startsWith('#')) return current;
    const key = current.slice(1);
    if (seen.has(key)) return null;
    seen.add(key);
    const next = textures[key];
    if (!next) return null;
    current = next.trim();
  }
  return null;
}

/**
 * Recursively resolves a Minecraft model's `parent` chain, merging textures,
 * inheriting elements, merging display transforms, and detecting builtin item/entity types.
 */
export async function resolveModelChain(
  startPath: string,
  readJson: (assetPath: string) => Promise<MinecraftModelJson | null>,
  selfOverride?: MinecraftModelJson
): Promise<ResolvedMinecraftModel> {
  const normalizedStart = normalizeModelRef(startPath);
  const visited = new Set<string>();
  const chain: { path: string; json: MinecraftModelJson }[] = [];
  const missingParents: string[] = [];
  let isGeneratedItem = false;
  let isBuiltinEntity = false;

  let curPath = normalizedStart;
  for (let depth = 0; depth < 16 && curPath; depth++) {
    if (curPath === 'builtin/generated' || curPath === 'item/generated' || curPath === 'item/handheld') {
      isGeneratedItem = true;
      if (curPath === 'builtin/generated') break;
    }
    if (curPath === 'builtin/entity') {
      isBuiltinEntity = true;
      break;
    }
    if (curPath.startsWith('builtin/')) {
      break;
    }
    if (visited.has(curPath)) break;
    visited.add(curPath);

    const json = depth === 0 && selfOverride ? selfOverride : await readJson(curPath);
    if (!json) {
      missingParents.push(curPath);
      break;
    }

    chain.push({ path: curPath, json });

    if (!json.parent) break;
    const nextRef = json.parent.trim().replace(/^minecraft:/, '');
    if (nextRef === 'builtin/generated' || nextRef === 'item/generated' || nextRef === 'item/handheld') {
      isGeneratedItem = true;
    }
    if (nextRef === 'builtin/entity') {
      isBuiltinEntity = true;
    }
    curPath = normalizeModelRef(json.parent);
  }

  // Merge from root ancestor down to child so child overrides parent
  const textures: Record<string, string> = {};
  const display: Partial<Record<DisplaySlot, DisplayTransform>> = {};
  let elements: ModelElement[] = [];
  let elementsSource: string | null = null;

  for (let i = chain.length - 1; i >= 0; i--) {
    const entry = chain[i];
    if (entry.json.textures) {
      Object.assign(textures, entry.json.textures);
    }
    if (entry.json.display) {
      for (const [slotKey, tf] of Object.entries(entry.json.display)) {
        if (!tf) continue;
        const slot = slotKey as DisplaySlot;
        display[slot] = {
          rotation: tf.rotation ?? display[slot]?.rotation,
          translation: tf.translation ?? display[slot]?.translation,
          scale: tf.scale ?? display[slot]?.scale,
        };
      }
    }
    if (Array.isArray(entry.json.elements) && entry.json.elements.length > 0) {
      elements = entry.json.elements;
      elementsSource = entry.path;
    }
  }

  // Check layer0..layerN for generated items
  const layerTextures: { key: string; ref: string; assetPath: string | null }[] = [];
  if (elements.length === 0 && isGeneratedItem) {
    const layerKeys = Object.keys(textures)
      .filter((k) => /^layer\d+$/.test(k))
      .sort((a, b) => Number(a.slice(5)) - Number(b.slice(5)));
    for (const key of layerKeys) {
      const ref = textures[key];
      layerTextures.push({
        key,
        ref,
        assetPath: resolveTextureVariable(ref, textures),
      });
    }
  }

  const ownTextures = chain[0]?.json.textures ?? {};
  const parentChain = chain.map((c) => c.path);

  return {
    path: normalizedStart,
    parentChain,
    textures,
    ownTextures,
    elements,
    elementsSource,
    display,
    isGeneratedItem: elements.length === 0 && isGeneratedItem,
    isBuiltinEntity: elements.length === 0 && isBuiltinEntity,
    layerTextures,
    missingParents,
  };
}

/**
 * Computes exact Minecraft UV coordinates `[u1, v1, u2, v2]` (in `0..16` space)
 * and clockwise rotation (`0 | 90 | 180 | 270`) for a model element face.
 */
export function computeFaceUv(
  el: ModelElement,
  faceDir: FaceDir,
  faceDef?: ModelFace
): { uv: [number, number, number, number]; rotation: 0 | 90 | 180 | 270 } {
  const rawRot = faceDef?.rotation ?? 0;
  const normRot = (((Math.round(rawRot / 90) * 90) % 360) + 360) % 360;
  const rotation = (normRot === 90 || normRot === 180 || normRot === 270 ? normRot : 0) as
    | 0
    | 90
    | 180
    | 270;

  if (faceDef?.uv && faceDef.uv.length === 4) {
    return {
      uv: [faceDef.uv[0], faceDef.uv[1], faceDef.uv[2], faceDef.uv[3]],
      rotation,
    };
  }

  const [fx, fy, fz] = el.from;
  const [tx, ty, tz] = el.to;

  switch (faceDir) {
    case 'north':
      return { uv: [16 - tx, 16 - ty, 16 - fx, 16 - fy], rotation };
    case 'south':
      return { uv: [fx, 16 - ty, tx, 16 - fy], rotation };
    case 'east':
      return { uv: [16 - tz, 16 - ty, 16 - fz, 16 - fy], rotation };
    case 'west':
      return { uv: [fz, 16 - ty, tz, 16 - fy], rotation };
    case 'up':
      return { uv: [fx, fz, tx, tz], rotation };
    case 'down':
      return { uv: [fx, 16 - tz, tx, 16 - fz], rotation };
  }
}
