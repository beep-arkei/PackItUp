import * as THREE from 'three';
import type { StoredBinary } from './types';
import {
  ALL_FACE_DIRS,
  computeFaceUv,
  resolveTextureVariable,
  type DisplayTransform,
  type FaceDir,
  type ModelElement,
  type ResolvedMinecraftModel,
} from './minecraftModelResolver';

export type AssetBinaryReader = (assetPath: string) => Promise<StoredBinary | null>;

export interface BuiltThreeSceneObjects {
  group: THREE.Group;
  textures: THREE.Texture[];
  geometries: THREE.BufferGeometry[];
  materials: THREE.Material[];
  unresolvedCount: number;
  dispose: () => void;
}

export interface BuildModelOptions {
  /** Override a specific asset path with a live in-memory canvas (e.g. while painting pixels). */
  liveTextureOverrides?: Map<string, HTMLCanvasElement>;
  /** Shared cache across multipart blockstate models. */
  textureCache?: Map<string, THREE.CanvasTexture | null>;
  /** Track disposed resources externally when assembling multiple models. */
  isDisposed?: () => boolean;
}

function makeCanvasTexture(canvas: HTMLCanvasElement): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Loads a PNG asset from IndexedDB/project edits into a crisp nearest-neighbor `THREE.CanvasTexture`.
 * Crops vertical animated spritesheets to frame 0 so animated blocks/items do not stretch.
 */
export async function loadPixelTextureFromAssets(
  readAssetData: AssetBinaryReader,
  assetPath: string,
  cache: Map<string, THREE.CanvasTexture | null>,
  liveOverrides?: Map<string, HTMLCanvasElement>,
  isDisposed?: () => boolean
): Promise<THREE.CanvasTexture | null> {
  const normPath = assetPath.replace(/\\/g, '/');
  if (liveOverrides?.has(normPath)) {
    const liveCanvas = liveOverrides.get(normPath)!;
    const key = `__live__:${normPath}`;
    if (cache.has(key)) return cache.get(key)!;
    const tex = makeCanvasTexture(cropSpritesheetFrame0(liveCanvas));
    cache.set(key, tex);
    return tex;
  }

  if (cache.has(normPath)) return cache.get(normPath)!;

  const bin = await readAssetData(normPath);
  if (!bin || isDisposed?.()) {
    cache.set(normPath, null);
    return null;
  }

  const url = URL.createObjectURL(new Blob([bin.data.slice()], { type: bin.mimeType || 'image/png' }));
  try {
    const img = new Image();
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('Image decode failed'));
      img.src = url;
    });
    if (isDisposed?.()) return null;

    const iw = img.naturalWidth || 16;
    const ih = img.naturalHeight || 16;
    const canvas = document.createElement('canvas');
    // If vertical animated strip (e.g. 16x256 water/fire/lava), render top square frame
    if (ih > iw && ih % iw === 0) {
      canvas.width = iw;
      canvas.height = iw;
      canvas.getContext('2d')!.drawImage(img, 0, 0, iw, iw, 0, 0, iw, iw);
    } else {
      canvas.width = iw;
      canvas.height = ih;
      canvas.getContext('2d')!.drawImage(img, 0, 0);
    }

    const tex = makeCanvasTexture(canvas);
    cache.set(normPath, tex);
    return tex;
  } catch {
    cache.set(normPath, null);
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
}

function cropSpritesheetFrame0(src: HTMLCanvasElement): HTMLCanvasElement {
  if (src.height > src.width && src.height % src.width === 0) {
    const c = document.createElement('canvas');
    c.width = src.width;
    c.height = src.width;
    c.getContext('2d')!.drawImage(src, 0, 0, src.width, src.width, 0, 0, src.width, src.width);
    return c;
  }
  return src;
}

/**
 * Builds a single outward-facing quad `BufferGeometry` in Three.js space
 * (`(x-8)/16, (y-8)/16, (z-8)/16`) with exact Minecraft UV coordinates and clockwise rotation.
 */
function buildFaceQuadGeometry(
  el: ModelElement,
  faceDir: FaceDir,
  uvMc: [number, number, number, number],
  rotation: 0 | 90 | 180 | 270
): THREE.BufferGeometry {
  const x1 = (el.from[0] - 8) / 16;
  const y1 = (el.from[1] - 8) / 16;
  const z1 = (el.from[2] - 8) / 16;
  const x2 = (el.to[0] - 8) / 16;
  const y2 = (el.to[1] - 8) / 16;
  const z2 = (el.to[2] - 8) / 16;

  // Corners ordered [BL, BR, TR, TL] when viewed from outside the face
  let corners: [number, number, number][];
  switch (faceDir) {
    case 'north':
      corners = [
        [x2, y1, z1],
        [x1, y1, z1],
        [x1, y2, z1],
        [x2, y2, z1],
      ];
      break;
    case 'south':
      corners = [
        [x1, y1, z2],
        [x2, y1, z2],
        [x2, y2, z2],
        [x1, y2, z2],
      ];
      break;
    case 'east':
      corners = [
        [x2, y1, z2],
        [x2, y1, z1],
        [x2, y2, z1],
        [x2, y2, z2],
      ];
      break;
    case 'west':
      corners = [
        [x1, y1, z1],
        [x1, y1, z2],
        [x1, y2, z2],
        [x1, y2, z1],
      ];
      break;
    case 'up':
      corners = [
        [x1, y2, z2],
        [x2, y2, z2],
        [x2, y2, z1],
        [x1, y2, z1],
      ];
      break;
    case 'down':
      corners = [
        [x1, y1, z1],
        [x2, y1, z1],
        [x2, y1, z2],
        [x1, y1, z2],
      ];
      break;
  }

  const u1 = uvMc[0] / 16;
  const v1 = 1 - uvMc[1] / 16;
  const u2 = uvMc[2] / 16;
  const v2 = 1 - uvMc[3] / 16;

  // Base UVs for [BL, BR, TR, TL]
  const baseUvs: [number, number][] = [
    [u1, v2],
    [u2, v2],
    [u2, v1],
    [u1, v1],
  ];
  const steps = Math.round(rotation / 90) % 4;
  const uvs = [0, 1, 2, 3].map((i) => baseUvs[(i + steps) % 4]);

  const positions = new Float32Array([
    ...corners[0],
    ...corners[1],
    ...corners[2],
    ...corners[3],
  ]);
  const uvAttr = new Float32Array([
    ...uvs[0],
    ...uvs[1],
    ...uvs[2],
    ...uvs[3],
  ]);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvAttr, 2));
  geo.setIndex([0, 1, 2, 0, 2, 3]);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds an extruded 3D pixel voxel mesh from a real loaded texture canvas (used for `item/generated`).
 */
export function buildExtrudedItemLayer(
  canvas: HTMLCanvasElement,
  zOffset = 0
): { mesh: THREE.InstancedMesh; geometry: THREE.BufferGeometry; material: THREE.Material } {
  const iw = Math.min(32, canvas.width);
  const ih = Math.min(32, canvas.height);
  const sample = document.createElement('canvas');
  sample.width = iw;
  sample.height = ih;
  const sctx = sample.getContext('2d')!;
  sctx.imageSmoothingEnabled = false;
  sctx.drawImage(canvas, 0, 0, iw, ih);
  const data = sctx.getImageData(0, 0, iw, ih).data;

  const voxSize = 1.0 / Math.max(iw, ih);
  const boxGeo = new THREE.BoxGeometry(voxSize, voxSize, voxSize);
  const mat = new THREE.MeshLambertMaterial({ color: 0xffffff });

  let count = 0;
  for (let i = 0; i < data.length; i += 4) if (data[i + 3] > 20) count++;

  const inst = new THREE.InstancedMesh(boxGeo, mat, Math.max(1, count));
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  let idx = 0;
  for (let y = 0; y < ih; y++) {
    for (let x = 0; x < iw; x++) {
      const p = (y * iw + x) * 4;
      if (data[p + 3] <= 20) continue;
      dummy.position.set(
        (x - iw / 2 + 0.5) * voxSize,
        (ih / 2 - y - 0.5) * voxSize,
        zOffset
      );
      dummy.updateMatrix();
      inst.setMatrixAt(idx, dummy.matrix);
      color.setRGB(data[p] / 255, data[p + 1] / 255, data[p + 2] / 255, THREE.SRGBColorSpace);
      inst.setColorAt(idx, color);
      idx++;
    }
  }
  inst.instanceMatrix.needsUpdate = true;
  if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
  return { mesh: inst, geometry: boxGeo, material: mat };
}

/**
 * Constructs a Three.js Group for a resolved Minecraft block or item model.
 * Strictly uses real loaded textures; unresolved texture slots render as structural wireframes.
 */
export async function buildThreeModelGroup(
  resolved: ResolvedMinecraftModel,
  readAssetData: AssetBinaryReader,
  options: BuildModelOptions = {}
): Promise<BuiltThreeSceneObjects> {
  const group = new THREE.Group();
  const ownsCache = !options.textureCache;
  const textureCache = options.textureCache ?? new Map<string, THREE.CanvasTexture | null>();
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const extraTextures: THREE.Texture[] = [];
  let unresolvedCount = 0;

  const dispose = () => {
    geometries.forEach((g) => g.dispose());
    materials.forEach((m) => m.dispose());
    extraTextures.forEach((t) => t.dispose());
    if (ownsCache) {
      textureCache.forEach((t) => t?.dispose());
      textureCache.clear();
    }
  };

  if (resolved.elements.length > 0) {
    for (const el of resolved.elements) {
      if (options.isDisposed?.()) break;
      const elGroup = new THREE.Group();

      const dx = Math.abs(el.to[0] - el.from[0]);
      const dy = Math.abs(el.to[1] - el.from[1]);
      const dz = Math.abs(el.to[2] - el.from[2]);
      const isThinPlane = dx < 0.001 || dy < 0.001 || dz < 0.001;

      const faces = el.faces ?? {};
      for (const faceDir of ALL_FACE_DIRS) {
        const faceDef = faces[faceDir];
        if (!faceDef) continue; // Only render explicitly declared faces

        const assetPath = resolveTextureVariable(faceDef.texture, resolved.textures);
        const tex = assetPath
          ? await loadPixelTextureFromAssets(
              readAssetData,
              assetPath,
              textureCache,
              options.liveTextureOverrides,
              options.isDisposed
            )
          : null;

        if (options.isDisposed?.()) break;

        const { uv, rotation } = computeFaceUv(el, faceDir, faceDef);
        const geo = buildFaceQuadGeometry(el, faceDir, uv, rotation);
        geometries.push(geo);

        if (tex) {
          const mat = new THREE.MeshLambertMaterial({
            map: tex,
            transparent: true,
            alphaTest: 0.5,
            side: isThinPlane ? THREE.DoubleSide : THREE.FrontSide,
          });
          materials.push(mat);
          elGroup.add(new THREE.Mesh(geo, mat));
        } else {
          unresolvedCount++;
          const wireMat = new THREE.MeshBasicMaterial({
            color: 0x52525b,
            wireframe: true,
            side: THREE.DoubleSide,
          });
          materials.push(wireMat);
          elGroup.add(new THREE.Mesh(geo, wireMat));
        }
      }

      // Apply element pivot rotation + Minecraft rescale factor
      if (el.rotation && el.rotation.angle !== 0) {
        const ox = (el.rotation.origin[0] - 8) / 16;
        const oy = (el.rotation.origin[1] - 8) / 16;
        const oz = (el.rotation.origin[2] - 8) / 16;
        const rad = THREE.MathUtils.degToRad(el.rotation.angle);

        const pivot = new THREE.Group();
        pivot.position.set(ox, oy, oz);
        elGroup.position.set(-ox, -oy, -oz);

        if (el.rotation.axis === 'x') pivot.rotation.x = rad;
        else if (el.rotation.axis === 'y') pivot.rotation.y = rad;
        else pivot.rotation.z = rad;

        if (el.rotation.rescale) {
          const cos = Math.abs(Math.cos(rad));
          const factor = cos > 0.001 ? 1 / cos : 1;
          if (el.rotation.axis === 'x') elGroup.scale.set(1, factor, factor);
          else if (el.rotation.axis === 'y') elGroup.scale.set(factor, 1, factor);
          else elGroup.scale.set(factor, factor, 1);
        }

        pivot.add(elGroup);
        group.add(pivot);
      } else {
        group.add(elGroup);
      }
    }
  } else if (resolved.isGeneratedItem && resolved.layerTextures.length > 0) {
    for (let i = 0; i < resolved.layerTextures.length; i++) {
      if (options.isDisposed?.()) break;
      const layer = resolved.layerTextures[i];
      if (!layer.assetPath) {
        unresolvedCount++;
        continue;
      }

      let canvas: HTMLCanvasElement | null = null;
      if (options.liveTextureOverrides?.has(layer.assetPath)) {
        canvas = cropSpritesheetFrame0(options.liveTextureOverrides.get(layer.assetPath)!);
      } else {
        const tex = await loadPixelTextureFromAssets(
          readAssetData,
          layer.assetPath,
          textureCache,
          options.liveTextureOverrides,
          options.isDisposed
        );
        if (tex && tex.image instanceof HTMLCanvasElement) {
          canvas = tex.image;
        }
      }

      if (!canvas) {
        unresolvedCount++;
        continue;
      }

      const { mesh, geometry, material } = buildExtrudedItemLayer(canvas, i * 0.015);
      geometries.push(geometry);
      materials.push(material);
      group.add(mesh);
    }
  }

  return {
    group,
    textures: extraTextures,
    geometries,
    materials,
    unresolvedCount,
    dispose,
  };
}

/**
 * Applies Minecraft blockstate rotation (`x` and `y` in degrees, clockwise from above/west)
 * around the center of the unit block.
 */
export function applyBlockstateRotation(target: THREE.Object3D, xDeg = 0, yDeg = 0): void {
  target.rotation.order = 'YXZ';
  target.rotation.y = THREE.MathUtils.degToRad(-yDeg);
  target.rotation.x = THREE.MathUtils.degToRad(-xDeg);
}

/**
 * Applies a Minecraft `display` transform slot (`rotation`, `translation`, `scale`) to a model group.
 */
export function applyDisplayTransform(
  target: THREE.Object3D,
  transform?: DisplayTransform
): void {
  if (!transform) {
    target.rotation.set(0, 0, 0);
    target.position.set(0, 0, 0);
    target.scale.set(1, 1, 1);
    return;
  }
  const [rx, ry, rz] = transform.rotation ?? [0, 0, 0];
  const [tx, ty, tz] = transform.translation ?? [0, 0, 0];
  const [sx, sy, sz] = transform.scale ?? [1, 1, 1];
  target.rotation.order = 'XYZ';
  target.rotation.set(
    THREE.MathUtils.degToRad(rx),
    THREE.MathUtils.degToRad(ry),
    THREE.MathUtils.degToRad(rz)
  );
  target.position.set(tx / 16, ty / 16, tz / 16);
  target.scale.set(sx, sy, sz);
}
