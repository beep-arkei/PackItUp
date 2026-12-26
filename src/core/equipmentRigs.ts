import * as THREE from 'three';
import type { AssetEntry } from './types';

export type EquipmentKind =
  | 'armor-layer-1'
  | 'armor-layer-2'
  | 'armor-trim-layer-1'
  | 'armor-trim-layer-2'
  | 'elytra'
  | 'shield';

export type EquipmentPiece =
  | 'helmet'
  | 'chestplate'
  | 'leggings'
  | 'boots'
  | 'elytra'
  | 'shield';

export type EquipmentSheet = 'layer1' | 'layer2' | 'elytra' | 'shield';

export interface DetectedEquipment {
  kind: EquipmentKind;
  isModern: boolean;
  material?: string;
  layer1Path?: string;
  layer2Path?: string;
  elytraPath?: string;
  shieldPath?: string;
}

export interface UvRegionMeta {
  id: string;
  label: string;
  piece: EquipmentPiece;
  sheet: EquipmentSheet;
  u: number;
  v: number;
  w: number;
  h: number;
  texW: number;
  texH: number;
}

export interface ArmorTrimOption {
  id: string;
  label: string;
  layer1Path: string;
  layer2Path: string | null;
}

function normPath(path: string): string {
  return path.replace(/\\/g, '/').toLowerCase();
}

export function detectEquipmentAsset(path: string): DetectedEquipment | null {
  const norm = normPath(path);

  // Modern 1.21.2+ equipment humanoid (layer 1: helmet, chestplate, boots)
  const modL1 = norm.match(/^assets\/minecraft\/textures\/entity\/equipment\/humanoid\/([^/]+)\.png$/);
  if (modL1) {
    const mat = modL1[1];
    return {
      kind: 'armor-layer-1',
      isModern: true,
      material: mat,
      layer1Path: path.replace(/\\/g, '/'),
      layer2Path: `assets/minecraft/textures/entity/equipment/humanoid_leggings/${mat}.png`,
    };
  }

  // Modern 1.21.2+ equipment humanoid_leggings (layer 2: leggings)
  const modL2 = norm.match(/^assets\/minecraft\/textures\/entity\/equipment\/humanoid_leggings\/([^/]+)\.png$/);
  if (modL2) {
    const mat = modL2[1];
    return {
      kind: 'armor-layer-2',
      isModern: true,
      material: mat,
      layer1Path: `assets/minecraft/textures/entity/equipment/humanoid/${mat}.png`,
      layer2Path: path.replace(/\\/g, '/'),
    };
  }

  // Modern 1.21.2+ elytra
  if (norm === 'assets/minecraft/textures/entity/equipment/wings/elytra.png') {
    return {
      kind: 'elytra',
      isModern: true,
      elytraPath: path.replace(/\\/g, '/'),
    };
  }

  // Legacy (<1.21.2) armor layer 1 & layer 2
  const legL1 = norm.match(/^assets\/minecraft\/textures\/models\/armor\/([^/]+)_layer_1\.png$/);
  if (legL1) {
    const mat = legL1[1];
    return {
      kind: 'armor-layer-1',
      isModern: false,
      material: mat,
      layer1Path: path.replace(/\\/g, '/'),
      layer2Path: `assets/minecraft/textures/models/armor/${mat}_layer_2.png`,
    };
  }

  const legL2 = norm.match(/^assets\/minecraft\/textures\/models\/armor\/([^/]+)_layer_2\.png$/);
  if (legL2) {
    const mat = legL2[1];
    return {
      kind: 'armor-layer-2',
      isModern: false,
      material: mat,
      layer1Path: `assets/minecraft/textures/models/armor/${mat}_layer_1.png`,
      layer2Path: path.replace(/\\/g, '/'),
    };
  }

  // Legacy (<1.21.2) elytra
  if (norm === 'assets/minecraft/textures/entity/elytra.png') {
    return {
      kind: 'elytra',
      isModern: false,
      elytraPath: path.replace(/\\/g, '/'),
    };
  }

  // Armor trims (modern & legacy share textures/trims/models/armor/)
  const trimMatch = norm.match(/^assets\/minecraft\/textures\/trims\/models\/armor\/([^/]+)\.png$/);
  if (trimMatch) {
    const name = trimMatch[1];
    const cleanPath = path.replace(/\\/g, '/');
    if (name.includes('_leggings')) {
      const l1Name = name.replace('_leggings', '');
      return {
        kind: 'armor-trim-layer-2',
        isModern: true,
        material: l1Name,
        layer1Path: `assets/minecraft/textures/trims/models/armor/${l1Name}.png`,
        layer2Path: cleanPath,
      };
    }
    const baseName = name.replace(/\.png$/i, '');
    const withLeggings = baseName.includes('_')
      ? baseName.replace(/_([^_]+)$/, '_leggings_$1')
      : `${baseName}_leggings`;
    return {
      kind: 'armor-trim-layer-1',
      isModern: true,
      material: baseName,
      layer1Path: cleanPath,
      layer2Path: `assets/minecraft/textures/trims/models/armor/${withLeggings}.png`,
    };
  }

  // Shields
  if (
    norm === 'assets/minecraft/textures/entity/shield_base.png' ||
    norm === 'assets/minecraft/textures/entity/shield_base_nopattern.png'
  ) {
    return {
      kind: 'shield',
      isModern: true,
      shieldPath: path.replace(/\\/g, '/'),
    };
  }

  return null;
}

export function isEquipmentTexturePath(path: string): boolean {
  return detectEquipmentAsset(path) !== null;
}

export function getEquipmentSheetForKind(kind: EquipmentKind): EquipmentSheet {
  switch (kind) {
    case 'armor-layer-1':
    case 'armor-trim-layer-1':
      return 'layer1';
    case 'armor-layer-2':
    case 'armor-trim-layer-2':
      return 'layer2';
    case 'elytra':
      return 'elytra';
    case 'shield':
      return 'shield';
  }
}

const UV_REGIONS_BY_SHEET: Record<EquipmentSheet, UvRegionMeta[]> = {
  layer1: [
    { id: 'helmet', label: 'Helmet', piece: 'helmet', sheet: 'layer1', u: 0, v: 0, w: 32, h: 16, texW: 64, texH: 32 },
    { id: 'helmet-visor', label: 'Helmet Visor', piece: 'helmet', sheet: 'layer1', u: 32, v: 0, w: 32, h: 16, texW: 64, texH: 32 },
    { id: 'chestplate-torso', label: 'Chestplate Torso', piece: 'chestplate', sheet: 'layer1', u: 16, v: 16, w: 24, h: 16, texW: 64, texH: 32 },
    { id: 'chestplate-arms', label: 'Shoulders / Arms', piece: 'chestplate', sheet: 'layer1', u: 40, v: 16, w: 16, h: 16, texW: 64, texH: 32 },
    { id: 'boots', label: 'Boots', piece: 'boots', sheet: 'layer1', u: 0, v: 16, w: 16, h: 16, texW: 64, texH: 32 },
  ],
  layer2: [
    { id: 'leggings-waist', label: 'Leggings Waist', piece: 'leggings', sheet: 'layer2', u: 16, v: 16, w: 24, h: 16, texW: 64, texH: 32 },
    { id: 'leggings-legs', label: 'Leggings Legs', piece: 'leggings', sheet: 'layer2', u: 0, v: 16, w: 16, h: 16, texW: 64, texH: 32 },
  ],
  elytra: [
    { id: 'elytra-wing', label: 'Elytra Wing', piece: 'elytra', sheet: 'elytra', u: 22, v: 0, w: 24, h: 22, texW: 64, texH: 32 },
  ],
  shield: [
    { id: 'shield-plate', label: 'Shield Plate', piece: 'shield', sheet: 'shield', u: 0, v: 0, w: 26, h: 23, texW: 64, texH: 64 },
    { id: 'shield-handle', label: 'Shield Handle', piece: 'shield', sheet: 'shield', u: 26, v: 0, w: 16, h: 12, texW: 64, texH: 64 },
  ],
};

export function getUvRegionsForSheet(sheet: EquipmentSheet): UvRegionMeta[] {
  return UV_REGIONS_BY_SHEET[sheet];
}

export function findUvRegionAtPixel(
  sheet: EquipmentSheet,
  px: number,
  py: number,
  imgW: number,
  imgH: number
): UvRegionMeta | null {
  const regions = UV_REGIONS_BY_SHEET[sheet];
  if (!regions || regions.length === 0) return null;
  const ref = regions[0];
  const sx = (px / Math.max(1, imgW)) * ref.texW;
  const sy = (py / Math.max(1, imgH)) * ref.texH;
  for (const r of regions) {
    if (sx >= r.u && sx < r.u + r.w && sy >= r.v && sy < r.v + r.h) {
      return r;
    }
  }
  return null;
}

function titleFromStem(stem: string): string {
  return stem
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export function findArmorTrimOptions(assets: AssetEntry[]): ArmorTrimOption[] {
  const prefix = 'assets/minecraft/textures/trims/models/armor/';
  const byNorm = new Map<string, string>();
  for (const a of assets) {
    const n = normPath(a.path);
    if (n.startsWith(prefix) && n.endsWith('.png')) {
      byNorm.set(n, a.path.replace(/\\/g, '/'));
    }
  }

  const options: ArmorTrimOption[] = [];
  for (const [n, fullPath] of byNorm.entries()) {
    const file = n.slice(prefix.length, -4);
    if (file.includes('_leggings')) continue;
    // Try both `<pattern>_leggings_<material>.png` and `<pattern>_leggings.png`
    const legWithMat = file.includes('_')
      ? `${prefix}${file.replace(/_([^_]+)$/, '_leggings_$1')}.png`
      : `${prefix}${file}_leggings.png`;
    const legSimple = `${prefix}${file}_leggings.png`;
    const layer2Path = byNorm.get(legWithMat) ?? byNorm.get(legSimple) ?? null;
    options.push({
      id: file,
      label: titleFromStem(file),
      layer1Path: fullPath,
      layer2Path,
    });
  }
  return options.sort((a, b) => a.label.localeCompare(b.label));
}

// ---------------------------------------------------------------------------
// Three.js Box-UV Humanoid / Armor / Elytra / Shield Rig Builder
// Matches Minecraft Java coordinate convention from entityRigs.ts:
//   Java (x, y_down, z_back) -> Three.js (x, -y, -z)
// ---------------------------------------------------------------------------

interface JavaBox {
  origin: [number, number, number];
  size: [number, number, number];
  uv: [number, number];
  inflate?: number;
  mirror?: boolean;
}

function pushJavaQuad(
  positions: number[],
  uvs: number[],
  indices: number[],
  corners: [[number, number, number], [number, number, number], [number, number, number], [number, number, number]],
  u1: number,
  v1: number,
  u2: number,
  v2: number,
  texW: number,
  texH: number,
  mirror: boolean
): void {
  const base = positions.length / 3;
  for (const [x, y, z] of corners) {
    positions.push(x / 16, -y / 16, -z / 16);
  }
  const tu1 = (mirror ? u2 : u1) / texW;
  const tu2 = (mirror ? u1 : u2) / texW;
  const tv1 = 1 - v1 / texH;
  const tv2 = 1 - v2 / texH;
  uvs.push(tu1, tv2, tu2, tv2, tu2, tv1, tu1, tv1);
  indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
}

function buildBoxUvGeometry(box: JavaBox, texW: number, texH: number): THREE.BufferGeometry {
  const inf = box.inflate ?? 0;
  const [w, h, d] = box.size;
  const [u, v] = box.uv;
  const mirror = Boolean(box.mirror);

  const x0 = box.origin[0] - inf;
  const y0 = box.origin[1] - inf;
  const z0 = box.origin[2] - inf;
  const x1 = box.origin[0] + w + inf;
  const y1 = box.origin[1] + h + inf;
  const z1 = box.origin[2] + d + inf;

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  // Front
  pushJavaQuad(
    positions, uvs, indices,
    [[x0, y1, z0], [x1, y1, z0], [x1, y0, z0], [x0, y0, z0]],
    u + d, v + d, u + d + w, v + d + h,
    texW, texH, mirror
  );
  // Back
  pushJavaQuad(
    positions, uvs, indices,
    [[x1, y1, z1], [x0, y1, z1], [x0, y0, z1], [x1, y0, z1]],
    u + d + w + d, v + d, u + d + w + d + w, v + d + h,
    texW, texH, mirror
  );
  // Right
  const rU = mirror ? u + d + w : u;
  pushJavaQuad(
    positions, uvs, indices,
    [[x0, y1, z1], [x0, y1, z0], [x0, y0, z0], [x0, y0, z1]],
    rU, v + d, rU + d, v + d + h,
    texW, texH, mirror
  );
  // Left
  const lU = mirror ? u : u + d + w;
  pushJavaQuad(
    positions, uvs, indices,
    [[x1, y1, z0], [x1, y1, z1], [x1, y0, z1], [x1, y0, z0]],
    lU, v + d, lU + d, v + d + h,
    texW, texH, mirror
  );
  // Top
  pushJavaQuad(
    positions, uvs, indices,
    [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]],
    u + d, v, u + d + w, v + d,
    texW, texH, mirror
  );
  // Bottom
  pushJavaQuad(
    positions, uvs, indices,
    [[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]],
    u + d + w, v + d, u + d + w + w, v,
    texW, texH, mirror
  );

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export interface EquipmentPieceVisibility {
  helmet: boolean;
  chestplate: boolean;
  leggings: boolean;
  boots: boolean;
  elytra: boolean;
  shield: boolean;
}

export interface BuildEquipmentRigParams {
  layer1Tex: THREE.CanvasTexture | null;
  layer2Tex: THREE.CanvasTexture | null;
  trimLayer1Tex: THREE.CanvasTexture | null;
  trimLayer2Tex: THREE.CanvasTexture | null;
  elytraTex: THREE.CanvasTexture | null;
  shieldTex: THREE.CanvasTexture | null;
  visible: EquipmentPieceVisibility;
  shieldSolo: boolean;
  elytraSpread: number; // 0..1
  showWireframe: boolean;
}

export interface EquipmentRigBuildResult {
  root: THREE.Group;
  animParts: {
    head: THREE.Group;
    body: THREE.Group;
    rightArm: THREE.Group;
    leftArm: THREE.Group;
    rightLeg: THREE.Group;
    leftLeg: THREE.Group;
    leftWing: THREE.Group;
    rightWing: THREE.Group;
  };
  interactiveMeshes: THREE.Mesh[];
  wireframes: { mesh: THREE.Mesh; line: THREE.LineSegments; mat: THREE.LineBasicMaterial; region: UvRegionMeta }[];
  dispose: () => void;
}

const REGION_MAP = new Map<string, UvRegionMeta>();
for (const sheet of Object.keys(UV_REGIONS_BY_SHEET) as EquipmentSheet[]) {
  for (const r of UV_REGIONS_BY_SHEET[sheet]) REGION_MAP.set(r.id, r);
}

export function buildEquipmentRig(params: BuildEquipmentRigParams): EquipmentRigBuildResult {
  const {
    layer1Tex,
    layer2Tex,
    trimLayer1Tex,
    trimLayer2Tex,
    elytraTex,
    shieldTex,
    visible,
    shieldSolo,
    elytraSpread,
    showWireframe,
  } = params;

  const root = new THREE.Group();
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const interactiveMeshes: THREE.Mesh[] = [];
  const wireframes: EquipmentRigBuildResult['wireframes'] = [];

  const trackGeo = (g: THREE.BufferGeometry) => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  const makeEquipMat = (tex: THREE.CanvasTexture, isOverlay = false) =>
    trackMat(
      new THREE.MeshLambertMaterial({
        map: tex,
        transparent: true,
        alphaTest: 0.08,
        side: THREE.DoubleSide,
        ...(isOverlay
          ? { polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }
          : {}),
      })
    );

  const addEquipBox = (
    parent: THREE.Object3D,
    box: JavaBox,
    texW: number,
    texH: number,
    mat: THREE.Material,
    regionId: string,
    attachWireframe = true
  ) => {
    const geo = trackGeo(buildBoxUvGeometry(box, texW, texH));
    const mesh = new THREE.Mesh(geo, mat);
    const region = REGION_MAP.get(regionId);
    if (region) {
      mesh.userData.uvRegion = region;
      interactiveMeshes.push(mesh);
      if (attachWireframe) {
        const edgesGeo = trackGeo(new THREE.EdgesGeometry(geo));
        const wireMat = trackMat(
          new THREE.LineBasicMaterial({
            color: 0x52525b,
            transparent: true,
            opacity: 0.85,
          })
        );
        const line = new THREE.LineSegments(edgesGeo, wireMat);
        line.visible = showWireframe;
        line.scale.setScalar(1.006);
        mesh.add(line);
        wireframes.push({ mesh, line, mat: wireMat, region });
      }
    }
    parent.add(mesh);
  };

  // Neutral dark-charcoal mannequin stand (strictly zero skin texture)
  const mannequinMat = trackMat(
    new THREE.MeshLambertMaterial({ color: 0x27272a })
  );
  const addMannequinBox = (parent: THREE.Object3D, box: JavaBox) => {
    const geo = trackGeo(buildBoxUvGeometry(box, 64, 64));
    parent.add(new THREE.Mesh(geo, mannequinMat));
  };

  // Named pivot groups matching Minecraft Java humanoid model
  const head = new THREE.Group();
  head.position.set(0, 0, 0);
  const body = new THREE.Group();
  body.position.set(0, 0, 0);
  const rightArm = new THREE.Group();
  rightArm.position.set(-5 / 16, -2 / 16, 0);
  const leftArm = new THREE.Group();
  leftArm.position.set(5 / 16, -2 / 16, 0);
  const rightLeg = new THREE.Group();
  rightLeg.position.set(-1.9 / 16, -12 / 16, 0);
  const leftLeg = new THREE.Group();
  leftLeg.position.set(1.9 / 16, -12 / 16, 0);
  const leftWing = new THREE.Group();
  leftWing.position.set(5 / 16, -1 / 16, -2.5 / 16);
  const rightWing = new THREE.Group();
  rightWing.position.set(-5 / 16, -1 / 16, -2.5 / 16);

  const l1Mat = layer1Tex ? makeEquipMat(layer1Tex) : null;
  const l2Mat = layer2Tex ? makeEquipMat(layer2Tex) : null;
  const t1Mat = trimLayer1Tex ? makeEquipMat(trimLayer1Tex, true) : null;
  const t2Mat = trimLayer2Tex ? makeEquipMat(trimLayer2Tex, true) : null;
  const elyMat = elytraTex ? makeEquipMat(elytraTex) : null;
  const shdMat = shieldTex ? makeEquipMat(shieldTex) : null;

  if (!shieldSolo) {
    // Mannequin base geometry
    addMannequinBox(head, { origin: [-4, -8, -4], size: [8, 8, 8], uv: [0, 0] });
    addMannequinBox(body, { origin: [-4, 0, -2], size: [8, 12, 4], uv: [16, 16] });
    addMannequinBox(rightArm, { origin: [-3, -2, -2], size: [4, 12, 4], uv: [40, 16] });
    addMannequinBox(leftArm, { origin: [-1, -2, -2], size: [4, 12, 4], uv: [40, 16], mirror: true });
    addMannequinBox(rightLeg, { origin: [-2, 0, -2], size: [4, 12, 4], uv: [0, 16] });
    addMannequinBox(leftLeg, { origin: [-2, 0, -2], size: [4, 12, 4], uv: [0, 16], mirror: true });

    // Helmet (Layer 1 + visor)
    if (visible.helmet) {
      if (l1Mat) {
        addEquipBox(head, { origin: [-4, -8, -4], size: [8, 8, 8], uv: [0, 0], inflate: 1.0 }, 64, 32, l1Mat, 'helmet');
        addEquipBox(head, { origin: [-4, -8, -4], size: [8, 8, 8], uv: [32, 0], inflate: 1.5 }, 64, 32, l1Mat, 'helmet-visor');
      }
      if (t1Mat) {
        addEquipBox(head, { origin: [-4, -8, -4], size: [8, 8, 8], uv: [0, 0], inflate: 1.08 }, 64, 32, t1Mat, 'helmet', false);
        addEquipBox(head, { origin: [-4, -8, -4], size: [8, 8, 8], uv: [32, 0], inflate: 1.58 }, 64, 32, t1Mat, 'helmet-visor', false);
      }
    }

    // Chestplate (Layer 1 torso + shoulders/arms)
    if (visible.chestplate) {
      if (l1Mat) {
        addEquipBox(body, { origin: [-4, 0, -2], size: [8, 12, 4], uv: [16, 16], inflate: 1.01 }, 64, 32, l1Mat, 'chestplate-torso');
        addEquipBox(rightArm, { origin: [-3, -2, -2], size: [4, 12, 4], uv: [40, 16], inflate: 1.0 }, 64, 32, l1Mat, 'chestplate-arms');
        addEquipBox(leftArm, { origin: [-1, -2, -2], size: [4, 12, 4], uv: [40, 16], inflate: 1.0, mirror: true }, 64, 32, l1Mat, 'chestplate-arms');
      }
      if (t1Mat) {
        addEquipBox(body, { origin: [-4, 0, -2], size: [8, 12, 4], uv: [16, 16], inflate: 1.09 }, 64, 32, t1Mat, 'chestplate-torso', false);
        addEquipBox(rightArm, { origin: [-3, -2, -2], size: [4, 12, 4], uv: [40, 16], inflate: 1.08 }, 64, 32, t1Mat, 'chestplate-arms', false);
        addEquipBox(leftArm, { origin: [-1, -2, -2], size: [4, 12, 4], uv: [40, 16], inflate: 1.08, mirror: true }, 64, 32, t1Mat, 'chestplate-arms', false);
      }
    }

    // Leggings (Layer 2 waist + legs)
    if (visible.leggings) {
      if (l2Mat) {
        addEquipBox(body, { origin: [-4, 0, -2], size: [8, 12, 4], uv: [16, 16], inflate: 0.5 }, 64, 32, l2Mat, 'leggings-waist');
        addEquipBox(rightLeg, { origin: [-2, 0, -2], size: [4, 12, 4], uv: [0, 16], inflate: 0.5 }, 64, 32, l2Mat, 'leggings-legs');
        addEquipBox(leftLeg, { origin: [-2, 0, -2], size: [4, 12, 4], uv: [0, 16], inflate: 0.5, mirror: true }, 64, 32, l2Mat, 'leggings-legs');
      }
      if (t2Mat) {
        addEquipBox(body, { origin: [-4, 0, -2], size: [8, 12, 4], uv: [16, 16], inflate: 0.58 }, 64, 32, t2Mat, 'leggings-waist', false);
        addEquipBox(rightLeg, { origin: [-2, 0, -2], size: [4, 12, 4], uv: [0, 16], inflate: 0.58 }, 64, 32, t2Mat, 'leggings-legs', false);
        addEquipBox(leftLeg, { origin: [-2, 0, -2], size: [4, 12, 4], uv: [0, 16], inflate: 0.58, mirror: true }, 64, 32, t2Mat, 'leggings-legs', false);
      }
    }

    // Boots (Layer 1)
    if (visible.boots) {
      if (l1Mat) {
        addEquipBox(rightLeg, { origin: [-2, 0, -2], size: [4, 12, 4], uv: [0, 16], inflate: 1.0 }, 64, 32, l1Mat, 'boots');
        addEquipBox(leftLeg, { origin: [-2, 0, -2], size: [4, 12, 4], uv: [0, 16], inflate: 1.0, mirror: true }, 64, 32, l1Mat, 'boots');
      }
      if (t1Mat) {
        addEquipBox(rightLeg, { origin: [-2, 0, -2], size: [4, 12, 4], uv: [0, 16], inflate: 1.08 }, 64, 32, t1Mat, 'boots', false);
        addEquipBox(leftLeg, { origin: [-2, 0, -2], size: [4, 12, 4], uv: [0, 16], inflate: 1.08, mirror: true }, 64, 32, t1Mat, 'boots', false);
      }
    }

    // Elytra wings
    if (visible.elytra && elyMat) {
      const spread = Math.max(0, Math.min(1, elytraSpread));
      const pitch = 0.26 + spread * 0.45;
      const roll = 0.14 + spread * 1.1;
      const yaw = -0.08 - spread * 0.18;

      leftWing.rotation.order = 'ZYX';
      leftWing.rotation.set(-pitch, yaw, roll);
      addEquipBox(
        leftWing,
        { origin: [-10, 0, 0], size: [10, 20, 2], uv: [22, 0], inflate: 1.0 },
        64,
        32,
        elyMat,
        'elytra-wing'
      );

      rightWing.rotation.order = 'ZYX';
      rightWing.rotation.set(-pitch, -yaw, -roll);
      addEquipBox(
        rightWing,
        { origin: [0, 0, 0], size: [10, 20, 2], uv: [22, 0], inflate: 1.0, mirror: true },
        64,
        32,
        elyMat,
        'elytra-wing'
      );

      body.add(leftWing);
      body.add(rightWing);
    }

    // Shield held in leftArm (offhand)
    if (visible.shield && shdMat) {
      const shieldHolder = new THREE.Group();
      shieldHolder.position.set(2.5 / 16, -6 / 16, 2.5 / 16);
      shieldHolder.rotation.set(0.1, -Math.PI * 0.12, 0);
      addEquipBox(shieldHolder, { origin: [-6, -11, -2], size: [12, 22, 1], uv: [0, 0] }, 64, 64, shdMat, 'shield-plate');
      addEquipBox(shieldHolder, { origin: [-1, -3, -1], size: [2, 6, 6], uv: [26, 0] }, 64, 64, shdMat, 'shield-handle');
      leftArm.add(shieldHolder);
    }

    root.add(head, body, rightArm, leftArm, rightLeg, leftLeg);
  } else if (shdMat) {
    // Solo Shield inspection centered cleanly in viewport
    const shieldHolder = new THREE.Group();
    addEquipBox(shieldHolder, { origin: [-6, -11, -0.5], size: [12, 22, 1], uv: [0, 0] }, 64, 64, shdMat, 'shield-plate');
    addEquipBox(shieldHolder, { origin: [-1, -3, 0.5], size: [2, 6, 6], uv: [26, 0] }, 64, 64, shdMat, 'shield-handle');
    root.add(shieldHolder);
  }

  // Fit and center assembled rig inside viewport
  const bounds = new THREE.Box3().setFromObject(root);
  if (!bounds.isEmpty()) {
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    bounds.getSize(size);
    bounds.getCenter(center);
    const maxDim = Math.max(size.x, size.y, size.z, 0.1);
    const normScale = 2.15 / maxDim;
    root.scale.setScalar(normScale);
    root.position.set(-center.x * normScale, -center.y * normScale, -center.z * normScale);
  }

  return {
    root,
    animParts: { head, body, rightArm, leftArm, rightLeg, leftLeg, leftWing, rightWing },
    interactiveMeshes,
    wireframes,
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
    },
  };
}
