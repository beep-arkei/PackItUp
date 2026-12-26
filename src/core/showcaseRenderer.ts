import * as THREE from 'three';
import { buildEntityRigGroup, detectEntityRig } from './entityRigs';
import { buildEquipmentRig, detectEquipmentAsset, isEquipmentTexturePath } from './equipmentRigs';
import { resolveModelChain, type MinecraftModelJson } from './minecraftModelResolver';
import { decodePngRgba } from './pngCodec';
import { buildExtrudedItemLayer, buildThreeModelGroup, type AssetBinaryReader } from './threeModelBuilder';
import type { AssetEntry, ProjectConfig } from './types';

export type ShowcaseAssetKind = 'block' | 'item' | 'entity' | 'equipment';
export type ShowcaseBgStyle = 'charcoal' | 'pixel-grid' | 'transparent' | 'panorama';
export type ShowcaseAspectPreset = '16:9' | '1:1' | '4:3';

export const SHOWCASE_ASPECT_DIMS: Record<ShowcaseAspectPreset, { width: number; height: number; label: string }> = {
  '16:9': { width: 1920, height: 1080, label: '16:9 Banner (1920×1080)' },
  '1:1': { width: 512, height: 512, label: '1:1 Icon (512×512)' },
  '4:3': { width: 1600, height: 1200, label: '4:3 Card (1600×1200)' },
};

export function classifyShowcaseAsset(path: string): ShowcaseAssetKind {
  const lower = path.toLowerCase();
  if (isEquipmentTexturePath(lower)) return 'equipment';
  if (lower.includes('/textures/item/')) return 'item';
  if (lower.includes('/textures/entity/')) return 'entity';
  return 'block';
}

export function isShowcaseEligibleTexture(path: string): boolean {
  const lower = path.toLowerCase();
  if (!lower.endsWith('.png')) return false;
  if (lower.endsWith('_n.png') || lower.endsWith('_s.png')) return false;
  return (
    lower.includes('/textures/block/') ||
    lower.includes('/textures/item/') ||
    lower.includes('/textures/entity/') ||
    lower.includes('/textures/models/armor/')
  );
}

/**
 * Picks up to `maxCount` real edited textures (blocks, items, mobs, equipment)
 * strictly from the user's loaded project assets. Never fabricates placeholders.
 */
export function autoPickShowcaseHighlights(assets: AssetEntry[], maxCount = 16): string[] {
  const edited = assets.filter((a) => a.edited && isShowcaseEligibleTexture(a.path));
  const pool = edited.length > 0 ? edited : assets.filter((a) => isShowcaseEligibleTexture(a.path));

  const sorted = [...pool].sort((a, b) => {
    const score = (e: AssetEntry) => {
      if (e.status === 'completed') return 0;
      if (e.edited) return 1;
      if (e.path.includes('/textures/block/')) return 2;
      if (e.path.includes('/textures/item/')) return 3;
      return 4;
    };
    return score(a) - score(b) || a.path.localeCompare(b.path);
  });

  return sorted.slice(0, maxCount).map((a) => a.path);
}

async function decodeTextureCanvas(
  readAssetData: AssetBinaryReader,
  assetPath: string
): Promise<HTMLCanvasElement | null> {
  const bin = await readAssetData(assetPath);
  if (!bin) return null;
  const decoded = await decodePngRgba(bin.data);
  if (decoded) {
    const c = document.createElement('canvas');
    c.width = decoded.width;
    c.height = decoded.height;
    // If vertical animated strip (e.g. fire/water), show top square frame
    if (decoded.height > decoded.width && decoded.height % decoded.width === 0) {
      c.height = decoded.width;
      const tmp = document.createElement('canvas');
      tmp.width = decoded.width;
      tmp.height = decoded.height;
      tmp.getContext('2d')!.putImageData(
        new ImageData(new Uint8ClampedArray(decoded.data.buffer as ArrayBuffer), decoded.width, decoded.height),
        0,
        0
      );
      c.getContext('2d')!.drawImage(tmp, 0, 0, decoded.width, decoded.width, 0, 0, decoded.width, decoded.width);
      return c;
    }
    c.getContext('2d')!.putImageData(
      new ImageData(new Uint8ClampedArray(decoded.data.buffer as ArrayBuffer), decoded.width, decoded.height),
      0,
      0
    );
    return c;
  }

  const url = URL.createObjectURL(new Blob([bin.data.slice()], { type: bin.mimeType || 'image/png' }));
  try {
    const img = new Image();
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('Image decode failed'));
      img.src = url;
    });
    const c = document.createElement('canvas');
    c.width = img.naturalWidth || 16;
    c.height = img.naturalHeight || 16;
    c.getContext('2d')!.drawImage(img, 0, 0);
    return c;
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
}

function makeNearestTex(canvas: HTMLCanvasElement): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

export async function buildShowcaseThreeObject(
  assetPath: string,
  readAssetData: AssetBinaryReader
): Promise<{
  group: THREE.Group;
  dispose: () => void;
} | null> {
  const canvas = await decodeTextureCanvas(readAssetData, assetPath);
  if (!canvas) return null;

  const kind = classifyShowcaseAsset(assetPath);
  const group = new THREE.Group();
  const textures: THREE.Texture[] = [];
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const extraDisposes: (() => void)[] = [];

  const dispose = () => {
    extraDisposes.forEach((fn) => fn());
    textures.forEach((t) => t.dispose());
    geometries.forEach((g) => g.dispose());
    materials.forEach((m) => m.dispose());
  };

  if (kind === 'item') {
    const built = buildExtrudedItemLayer(canvas, 0);
    built.mesh.scale.setScalar(1.45);
    textures.push(built.texture);
    geometries.push(built.geometry);
    materials.push(built.material);
    group.add(built.mesh);
    return { group, dispose };
  }

  if (kind === 'entity') {
    const tex = makeNearestTex(canvas);
    textures.push(tex);
    const rigId = detectEntityRig(assetPath, canvas.width, canvas.height);
    const rig = buildEntityRigGroup(rigId, tex, canvas.width, canvas.height);
    geometries.push(...rig.geometries);
    materials.push(...rig.materials);
    rig.group.scale.setScalar(0.85);
    group.add(rig.group);
    return { group, dispose };
  }

  if (kind === 'equipment') {
    const det = detectEquipmentAsset(assetPath);
    if (det) {
      const tex = makeNearestTex(canvas);
      textures.push(tex);
      const isLayer1 = det.kind === 'armor-layer-1' || det.kind === 'armor-trim-layer-1';
      const isLayer2 = det.kind === 'armor-layer-2' || det.kind === 'armor-trim-layer-2';
      const isTrim = det.kind === 'armor-trim-layer-1' || det.kind === 'armor-trim-layer-2';
      const rig = buildEquipmentRig({
        layer1Tex: isLayer1 && !isTrim ? tex : null,
        layer2Tex: isLayer2 && !isTrim ? tex : null,
        trimLayer1Tex: det.kind === 'armor-trim-layer-1' ? tex : null,
        trimLayer2Tex: det.kind === 'armor-trim-layer-2' ? tex : null,
        elytraTex: det.kind === 'elytra' ? tex : null,
        shieldTex: det.kind === 'shield' ? tex : null,
        visible: {
          helmet: isLayer1,
          chestplate: isLayer1,
          leggings: isLayer2,
          boots: isLayer1,
          elytra: det.kind === 'elytra',
          shield: det.kind === 'shield',
        },
        shieldSolo: det.kind === 'shield',
        elytraSpread: 0.45,
        showWireframe: false,
      });
      extraDisposes.push(rig.dispose);
      const bounds = new THREE.Box3().setFromObject(rig.root);
      if (!bounds.isEmpty()) {
        const size = new THREE.Vector3();
        const center = new THREE.Vector3();
        bounds.getSize(size);
        bounds.getCenter(center);
        const s = 1.6 / Math.max(size.x, size.y, size.z, 0.1);
        rig.root.scale.setScalar(s);
        rig.root.position.set(-center.x * s, -center.y * s, -center.z * s);
      }
      group.add(rig.root);
      return { group, dispose };
    }
  }

  // Block: try real block model JSON first, fallback to clean textured cube
  const stem = assetPath
    .replace(/^assets\/minecraft\/textures\/block\//i, '')
    .replace(/(_top|_bottom|_side|_front)\.png$/i, '')
    .replace(/\.png$/i, '');
  const candidateModel = assetPath.includes('/textures/block/')
    ? `assets/minecraft/models/block/${stem}.json`
    : null;

  if (candidateModel) {
    const readJson = async (p: string): Promise<MinecraftModelJson | null> => {
      const b = await readAssetData(p);
      if (!b) return null;
      try {
        return JSON.parse(new TextDecoder().decode(b.data)) as MinecraftModelJson;
      } catch {
        return null;
      }
    };
    const json = await readJson(candidateModel);
    if (json) {
      const resolved = await resolveModelChain(candidateModel, readJson, json);
      if (resolved.elements.length > 0) {
        const built = await buildThreeModelGroup(resolved, readAssetData, {
          liveTextureOverrides: new Map([[assetPath, canvas]]),
        });
        extraDisposes.push(built.dispose);
        built.group.scale.setScalar(1.25);
        group.add(built.group);
        return { group, dispose };
      }
    }
  }

  const tex = makeNearestTex(canvas);
  textures.push(tex);
  const geo = new THREE.BoxGeometry(1.18, 1.18, 1.18);
  const mat = new THREE.MeshLambertMaterial({ map: tex, transparent: true, alphaTest: 0.1 });
  geometries.push(geo);
  materials.push(mat);
  group.add(new THREE.Mesh(geo, mat));
  return { group, dispose };
}

function drawCollageBackground(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  style: ShowcaseBgStyle,
  panoramaCanvas: HTMLCanvasElement | null
): void {
  if (style === 'transparent') {
    ctx.clearRect(0, 0, w, h);
    return;
  }

  ctx.fillStyle = '#121214';
  ctx.fillRect(0, 0, w, h);

  if (style === 'panorama' && panoramaCanvas) {
    ctx.save();
    ctx.filter = `blur(${Math.max(6, Math.round(w / 110))}px) brightness(0.45)`;
    const scale = Math.max(w / panoramaCanvas.width, h / panoramaCanvas.height) * 1.12;
    const dw = panoramaCanvas.width * scale;
    const dh = panoramaCanvas.height * scale;
    ctx.drawImage(panoramaCanvas, (w - dw) / 2, (h - dh) / 2, dw, dh);
    ctx.restore();
    return;
  }

  if (style === 'pixel-grid') {
    const step = Math.max(16, Math.round(w / 48));
    ctx.strokeStyle = 'rgba(255,255,255,0.045)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = 0; x <= w; x += step) {
      ctx.moveTo(x + 0.5, 0);
      ctx.lineTo(x + 0.5, h);
    }
    for (let y = 0; y <= h; y += step) {
      ctx.moveTo(0, y + 0.5);
      ctx.lineTo(w, y + 0.5);
    }
    ctx.stroke();
  }
}

export interface ShowcaseCollageOptions {
  assetPaths: string[];
  aspect: ShowcaseAspectPreset;
  background: ShowcaseBgStyle;
  showTitleOverlay: boolean;
  versionLabel: string;
  spacing: number; // 0 .. 48
  lightAngle: number; // 0 .. 360
  project: ProjectConfig;
}

export async function renderShowcaseCollageCanvas(
  readAssetData: AssetBinaryReader,
  options: ShowcaseCollageOptions
): Promise<HTMLCanvasElement> {
  const { width, height } = SHOWCASE_ASPECT_DIMS[options.aspect];
  const out = document.createElement('canvas');
  out.width = width;
  out.height = height;
  const ctx = out.getContext('2d')!;

  const panoCanvas =
    options.background === 'panorama'
      ? await decodeTextureCanvas(readAssetData, 'assets/minecraft/textures/gui/title/background/panorama_0.png')
      : null;

  drawCollageBackground(ctx, width, height, options.background, panoCanvas);

  const count = Math.min(16, options.assetPaths.length);
  if (count === 0) return out;

  const pad = Math.round(Math.min(width, height) * 0.08);
  const bottomReserve = options.showTitleOverlay && options.aspect !== '1:1' ? Math.round(height * 0.14) : 0;
  const availW = Math.max(64, width - pad * 2);
  const availH = Math.max(64, height - pad * 2 - bottomReserve);

  const cols = options.aspect === '16:9' ? Math.min(count, Math.ceil(Math.sqrt(count * 1.65))) : Math.ceil(Math.sqrt(count));
  const rows = Math.ceil(count / cols);
  const gap = Math.round(options.spacing * (width / 1280));
  const cellW = Math.floor((availW - gap * (cols - 1)) / cols);
  const cellH = Math.floor((availH - gap * (rows - 1)) / rows);
  const tileSize = Math.max(32, Math.min(cellW, cellH));

  const gridTotalW = cols * tileSize + (cols - 1) * gap;
  const gridTotalH = rows * tileSize + (rows - 1) * gap;
  const startX = Math.round((width - gridTotalW) / 2);
  const startY = Math.round((height - bottomReserve - gridTotalH) / 2);

  // Reuse one offscreen orthographic isometric WebGL renderer for all tiles
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: false, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(tileSize, tileSize, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setClearColor(0x000000, 0);

  const camera = new THREE.OrthographicCamera(-1.35, 1.35, 1.35, -1.35, 0.1, 20);
  camera.position.set(2.4, 2.0, 2.4);
  camera.lookAt(0, 0, 0);

  const scene = new THREE.Scene();
  scene.add(new THREE.AmbientLight(0xffffff, 0.8));
  const dir = new THREE.DirectionalLight(0xffffff, 0.85);
  const rad = (options.lightAngle * Math.PI) / 180;
  dir.position.set(Math.cos(rad) * 4, 3.6, Math.sin(rad) * 4);
  scene.add(dir);

  try {
    for (let i = 0; i < count; i++) {
      const built = await buildShowcaseThreeObject(options.assetPaths[i], readAssetData);
      if (!built) continue;
      scene.add(built.group);
      renderer.render(scene, camera);

      const r = Math.floor(i / cols);
      const c = i % cols;
      const dx = startX + c * (tileSize + gap);
      const dy = startY + r * (tileSize + gap);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(renderer.domElement, dx, dy, tileSize, tileSize);

      scene.remove(built.group);
      built.dispose();
    }
  } finally {
    renderer.dispose();
  }

  // Optional clean title + version badge overlay
  if (options.showTitleOverlay && options.background !== 'transparent') {
    if (options.aspect === '1:1') {
      const barH = Math.round(height * 0.16);
      ctx.fillStyle = 'rgba(18, 18, 20, 0.86)';
      ctx.fillRect(0, height - barH, width, barH);
      ctx.fillStyle = '#d99b38';
      ctx.fillRect(0, height - barH, width, 2);
      ctx.fillStyle = '#f4f4f5';
      ctx.font = `700 ${Math.round(height * 0.068)}px Inter, system-ui, sans-serif`;
      ctx.textBaseline = 'middle';
      ctx.fillText(options.project.name.slice(0, 22), 18, height - barH / 2);
    } else {
      const barH = Math.round(height * 0.12);
      ctx.fillStyle = 'rgba(18, 18, 20, 0.88)';
      ctx.fillRect(0, height - barH, width, barH);
      ctx.fillStyle = '#2e2e33';
      ctx.fillRect(0, height - barH, width, 2);
      ctx.fillStyle = '#d99b38';
      ctx.fillRect(pad, height - barH, Math.min(180, width * 0.16), 2);

      const titlePx = Math.round(height * 0.044);
      ctx.fillStyle = '#f4f4f5';
      ctx.font = `700 ${titlePx}px Inter, system-ui, sans-serif`;
      ctx.textBaseline = 'middle';
      ctx.fillText(options.project.name, pad, height - barH / 2);

      const badge = `v${options.versionLabel || '1.0.0'}  ·  MC ${options.project.versionName}  ·  ${options.project.targetResolution}x`;
      ctx.font = `600 ${Math.round(height * 0.022)}px "JetBrains Mono", monospace`;
      const bw = ctx.measureText(badge).width + 28;
      const bh = Math.round(barH * 0.48);
      const bx = width - pad - bw;
      const by = height - barH + Math.round((barH - bh) / 2);
      ctx.fillStyle = '#222226';
      ctx.fillRect(bx, by, bw, bh);
      ctx.strokeStyle = '#3f3f46';
      ctx.lineWidth = 2;
      ctx.strokeRect(bx, by, bw, bh);
      ctx.fillStyle = '#d99b38';
      ctx.textAlign = 'center';
      ctx.fillText(badge, bx + bw / 2, by + bh / 2);
      ctx.textAlign = 'left';
    }
  }

  return out;
}

export interface TurntableCaptureOptions {
  assetPath: string;
  size: 256 | 512;
  frameCount: 24 | 36 | 48;
  transparent: boolean;
  background: 'charcoal' | 'pixel-grid' | 'transparent';
  lightAngle: number;
  onProgress?: (done: number, total: number) => void;
}

/**
 * Captures a seamless 360° turntable frame sequence (`Uint8ClampedArray[]`)
 * directly from a real loaded/edited Minecraft asset.
 */
export async function captureTurntableFrames(
  readAssetData: AssetBinaryReader,
  options: TurntableCaptureOptions
): Promise<Uint8ClampedArray[]> {
  const built = await buildShowcaseThreeObject(options.assetPath, readAssetData);
  if (!built) throw new Error(`Could not load asset: ${options.assetPath}`);

  const s = options.size;
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: false, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(s, s, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setClearColor(0x000000, 0);

  const scene = new THREE.Scene();
  scene.add(new THREE.AmbientLight(0xffffff, 0.82));
  const dir = new THREE.DirectionalLight(0xffffff, 0.85);
  const rad = (options.lightAngle * Math.PI) / 180;
  dir.position.set(Math.cos(rad) * 4, 3.4, Math.sin(rad) * 4);
  scene.add(dir);

  const pivot = new THREE.Group();
  pivot.rotation.x = 0.32;
  pivot.add(built.group);
  scene.add(pivot);

  const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 50);
  camera.position.set(0, 0.05, 3.05);

  const comp = document.createElement('canvas');
  comp.width = s;
  comp.height = s;
  const cctx = comp.getContext('2d', { willReadFrequently: true })!;
  const frames: Uint8ClampedArray[] = [];

  try {
    for (let i = 0; i < options.frameCount; i++) {
      pivot.rotation.y = (i / options.frameCount) * Math.PI * 2;
      renderer.render(scene, camera);

      if (options.transparent || options.background === 'transparent') {
        cctx.clearRect(0, 0, s, s);
      } else {
        drawCollageBackground(cctx, s, s, options.background, null);
      }
      cctx.drawImage(renderer.domElement, 0, 0, s, s);
      const raw = cctx.getImageData(0, 0, s, s).data;
      frames.push(new Uint8ClampedArray(raw));
      options.onProgress?.(i + 1, options.frameCount);
      // Yield briefly to keep UI responsive
      await new Promise((r) => setTimeout(r, 0));
    }
  } finally {
    built.dispose();
    renderer.dispose();
  }

  return frames;
}
