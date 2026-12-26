import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { useProject } from '../../../state/ProjectContext';
import { useResizableSplit } from '../../../core/useResizableSplit';
import {
  buildEntityRigGroup,
  detectEntityRig,
  type EntityRigId,
} from '../../../core/entityRigs';
import {
  createDefaultNormalMap,
  createDefaultSpecularMap,
  decodeLabPbrForThreeJs,
  getPbrCompanionPaths,
} from '../../../core/labPbr';
import { decodePngRgba, resampleRgbaNearest } from '../../../core/pngCodec';
import {
  resolveModelChain,
  type MinecraftModelJson,
} from '../../../core/minecraftModelResolver';
import { buildExtrudedItemLayer, buildThreeModelGroup } from '../../../core/threeModelBuilder';
import { RotaryDial } from '../../ui/RotaryDial';
import { ToolButton } from '../../ui/ToolButton';
import { ToggleSwitch } from '../../ui/ToggleSwitch';
import { EntityRigPicker } from './EntityRigPicker';
import { BiomeDioramaView } from '../diorama/BiomeDioramaView';
import { BIOME_DIORAMA_STUDIO_PATH } from '../../../core/biomeDiorama';
import type { LivePbrMaps } from './PbrMapStudio';

type PreviewMeshMode = 'block' | 'item' | 'entity' | 'diorama';

interface Texture3DPreviewProps {
  texturePath: string;
  liveCanvas: HTMLCanvasElement | null;
  resolveSiblingTexture: (path: string) => Promise<HTMLCanvasElement | null>;
  livePbrMaps?: LivePbrMaps | null;
  preferPbrLit?: boolean;
}

const LIGHT_COLOR_PRESETS = [
  { id: 'daylight', label: 'Daylight', hex: '#fff8ee' },
  { id: 'torch', label: 'Torch', hex: '#ffaa44' },
  { id: 'soul', label: 'Soul Blue', hex: '#4ee6ff' },
] as const;

function makePixelTexture(canvas: HTMLCanvasElement, isColor = true): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

function makeRgbaDataTexture(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  isColor = false
): THREE.DataTexture {
  const tex = new THREE.DataTexture(new Uint8Array(rgba), width, height, THREE.RGBAFormat);
  tex.flipY = true;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

function readCanvasRgba(canvas: HTMLCanvasElement): { width: number; height: number; data: Uint8ClampedArray } {
  const w = Math.max(1, canvas.width);
  const h = Math.max(1, canvas.height);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const data = ctx ? ctx.getImageData(0, 0, w, h).data : new Uint8ClampedArray(w * h * 4);
  return { width: w, height: h, data: new Uint8ClampedArray(data) };
}

export const Texture3DPreview: React.FC<Texture3DPreviewProps> = ({
  texturePath,
  liveCanvas,
  resolveSiblingTexture,
  livePbrMaps = null,
  preferPbrLit = false,
}) => {
  const { readAssetData, assets, setActivePath } = useProject();
  const mountRef = useRef<HTMLDivElement>(null);
  const [mode, setMode] = useState<PreviewMeshMode>(() =>
    texturePath.includes('/item/')
      ? 'item'
      : texturePath.includes('/entity/')
        ? 'entity'
        : 'block'
  );
  const detectedRigId = useMemo(
    () => detectEntityRig(texturePath, liveCanvas?.width ?? 64, liveCanvas?.height ?? 64),
    [texturePath, liveCanvas?.width, liveCanvas?.height]
  );
  const [rigId, setRigId] = useState<EntityRigId>(detectedRigId);

  // Saved disk PBR companion maps (used when not editing live in PbrMapStudio)
  const [diskPbrMaps, setDiskPbrMaps] = useState<LivePbrMaps | null>(null);
  const companionPaths = useMemo(() => getPbrCompanionPaths(texturePath), [texturePath]);
  const hasDiskCompanions = useMemo(
    () =>
      assets.some((a) => a.path === companionPaths.normalPath) ||
      assets.some((a) => a.path === companionPaths.specularPath),
    [assets, companionPaths.normalPath, companionPaths.specularPath]
  );

  const effectivePbrMaps = livePbrMaps ?? diskPbrMaps;
  const pbrAvailable = Boolean(effectivePbrMaps || hasDiskCompanions);

  const [pbrLit, setPbrLit] = useState<boolean>(preferPbrLit || hasDiskCompanions);
  const [compareSplit, setCompareSplit] = useState(false);
  const [splitRatio, setSplitRatio] = useState(0.5);
  const [lightAzimuth, setLightAzimuth] = useState(42);
  const [lightElevation, setLightElevation] = useState(28);
  const [ambientBrightness, setAmbientBrightness] = useState(32); // 0 = pitch black
  const [lightColorHex, setLightColorHex] = useState('#fff8ee');

  const pointLightRef = useRef<THREE.PointLight | null>(null);
  const bulbMeshRef = useRef<THREE.Mesh | null>(null);
  const ambientLightRef = useRef<THREE.AmbientLight | null>(null);
  const dirLightRef = useRef<THREE.DirectionalLight | null>(null);
  const pbrGroupRef = useRef<THREE.Group | null>(null);
  const diffGroupRef = useRef<THREE.Group | null>(null);
  const rotRef = useRef({ x: 0.36, y: 0.65 });
  const dragRef = useRef<{ x: number; y: number; shift: boolean } | null>(null);
  const splitDragRef = useRef(false);
  const compareSplitRef = useRef(compareSplit);
  const splitRatioRef = useRef(splitRatio);
  const pbrLitRef = useRef(pbrLit);
  compareSplitRef.current = compareSplit;
  splitRatioRef.current = splitRatio;
  pbrLitRef.current = pbrLit;

  const ctrlSplit = useResizableSplit({
    initial: 224,
    min: 184,
    max: 400,
    axis: 'x',
    invert: true,
    storageKey: 'packitup:split:tex-3d-ctrl',
  });

  // Load saved companion _n.png / _s.png if available
  useEffect(() => {
    let cancelled = false;
    if (livePbrMaps || !hasDiskCompanions) {
      setDiskPbrMaps(null);
      return;
    }
    void Promise.all([
      readAssetData(companionPaths.normalPath),
      readAssetData(companionPaths.specularPath),
    ]).then(async ([nBin, sBin]) => {
      if (cancelled) return;
      const nDec = nBin ? await decodePngRgba(nBin.data) : null;
      const sDec = sBin ? await decodePngRgba(sBin.data) : null;
      if (cancelled || (!nDec && !sDec)) {
        setDiskPbrMaps(null);
        return;
      }
      const w = nDec?.width ?? sDec?.width ?? liveCanvas?.width ?? 16;
      const h = nDec?.height ?? sDec?.height ?? liveCanvas?.height ?? 16;
      setDiskPbrMaps({
        width: w,
        height: h,
        normalRgba: nDec ? nDec.data : createDefaultNormalMap(w, h),
        specularRgba: sDec ? sDec.data : createDefaultSpecularMap(w, h),
      });
    });
    return () => {
      cancelled = true;
    };
  }, [companionPaths.normalPath, companionPaths.specularPath, hasDiskCompanions, livePbrMaps, readAssetData, liveCanvas?.width, liveCanvas?.height]);

  // Re-detect default mode & entity rig when texture changes
  useEffect(() => {
    setMode(
      texturePath.includes('/item/')
        ? 'item'
        : texturePath.includes('/entity/')
          ? 'entity'
          : 'block'
    );
    setRigId(detectEntityRig(texturePath, liveCanvas?.width ?? 64, liveCanvas?.height ?? 64));
  }, [texturePath]);

  useEffect(() => {
    if (preferPbrLit) setPbrLit(true);
  }, [preferPbrLit]);

  // Update lights smoothly without rebuilding WebGL geometry
  useEffect(() => {
    const az = (lightAzimuth * Math.PI) / 180;
    const el = (lightElevation * Math.PI) / 180;
    const dist = 2.6;
    const lx = Math.cos(el) * Math.sin(az) * dist;
    const ly = Math.sin(el) * dist;
    const lz = Math.cos(el) * Math.cos(az) * dist;

    if (pointLightRef.current) {
      pointLightRef.current.position.set(lx, ly, lz);
      pointLightRef.current.color.set(lightColorHex);
    }
    if (bulbMeshRef.current) {
      bulbMeshRef.current.position.set(lx, ly, lz);
      const bm = bulbMeshRef.current.material as THREE.MeshBasicMaterial;
      bm.color.set(lightColorHex);
    }
    if (dirLightRef.current) {
      dirLightRef.current.position.set(lx * 1.4, ly * 1.4 + 0.8, lz * 1.4);
      dirLightRef.current.color.set(lightColorHex);
    }
    if (ambientLightRef.current) {
      const a = Math.max(0, Math.min(1, ambientBrightness / 100));
      ambientLightRef.current.intensity = pbrLit ? a * 0.9 : Math.max(0.45, a * 0.95);
    }
  }, [lightAzimuth, lightElevation, lightColorHex, ambientBrightness, pbrLit]);

  // Build Three.js scene (supports dual synced scenes for Compare Split)
  useEffect(() => {
    if (mode === 'diorama') return;
    const container = mountRef.current;
    if (!container) return;

    const pbrScene = new THREE.Scene();
    const diffScene = new THREE.Scene();
    const bgColor = new THREE.Color(pbrLit ? 0x09090b : 0x0e0e10);
    pbrScene.background = bgColor;
    diffScene.background = new THREE.Color(0x0e0e10);

    const w = container.clientWidth || 300;
    const h = container.clientHeight || 220;
    const camera = new THREE.PerspectiveCamera(42, w / h, 0.1, 100);
    camera.position.set(0, 0, 3.2);

    const renderer = new THREE.WebGLRenderer({ antialias: false });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(w, h);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    // PBR scene lights
    const ambientIntensity = pbrLit
      ? Math.max(0, Math.min(1, ambientBrightness / 100)) * 0.9
      : 0.78;
    const pbrAmbient = new THREE.AmbientLight(0xffffff, ambientIntensity);
    pbrScene.add(pbrAmbient);
    ambientLightRef.current = pbrAmbient;

    const az = (lightAzimuth * Math.PI) / 180;
    const el = (lightElevation * Math.PI) / 180;
    const dist = 2.6;
    const lx = Math.cos(el) * Math.sin(az) * dist;
    const ly = Math.sin(el) * dist;
    const lz = Math.cos(el) * Math.cos(az) * dist;

    const ptLight = new THREE.PointLight(lightColorHex, pbrLit ? 9.5 : 0, 18, 1.5);
    ptLight.position.set(lx, ly, lz);
    pbrScene.add(ptLight);
    pointLightRef.current = ptLight;

    const bulbGeo = new THREE.SphereGeometry(0.08, 8, 8);
    const bulbMat = new THREE.MeshBasicMaterial({ color: lightColorHex });
    const bulb = new THREE.Mesh(bulbGeo, bulbMat);
    bulb.position.set(lx, ly, lz);
    bulb.visible = pbrLit;
    pbrScene.add(bulb);
    bulbMeshRef.current = bulb;

    const dir = new THREE.DirectionalLight(lightColorHex, pbrLit ? 0.55 : 0.85);
    dir.position.set(lx * 1.4, ly * 1.4 + 0.8, lz * 1.4);
    pbrScene.add(dir);
    dirLightRef.current = dir;

    // Diffuse compare scene lights (always crisp neutral)
    diffScene.add(new THREE.AmbientLight(0xffffff, 0.82));
    const diffDir = new THREE.DirectionalLight(0xffffff, 0.65);
    diffDir.position.set(2.5, 3, 2.8);
    diffScene.add(diffDir);

    const pbrGroup = new THREE.Group();
    pbrGroup.rotation.set(rotRef.current.x, rotRef.current.y, 0);
    pbrScene.add(pbrGroup);
    pbrGroupRef.current = pbrGroup;

    const diffGroup = new THREE.Group();
    diffGroup.rotation.set(rotRef.current.x, rotRef.current.y, 0);
    diffScene.add(diffGroup);
    diffGroupRef.current = diffGroup;

    let disposed = false;
    const disposableTextures: THREE.Texture[] = [];
    const disposableGeometries: THREE.BufferGeometry[] = [bulbGeo];
    const disposableMaterials: THREE.Material[] = [bulbMat];
    const modelDisposes: (() => void)[] = [];

    const buildStandardBlock = async (targetGroup: THREE.Group, usePbrMat: boolean) => {
      if (!liveCanvas || disposed) return;

      if (usePbrMat && effectivePbrMaps) {
        const diffData = readCanvasRgba(liveCanvas);
        const tw = diffData.width;
        const th = diffData.height;
        const normResized =
          effectivePbrMaps.width !== tw || effectivePbrMaps.height !== th
            ? resampleRgbaNearest(effectivePbrMaps.normalRgba, effectivePbrMaps.width, effectivePbrMaps.height, tw, th)
            : effectivePbrMaps.normalRgba;
        const specResized =
          effectivePbrMaps.width !== tw || effectivePbrMaps.height !== th
            ? resampleRgbaNearest(effectivePbrMaps.specularRgba, effectivePbrMaps.width, effectivePbrMaps.height, tw, th)
            : effectivePbrMaps.specularRgba;

        const decoded = decodeLabPbrForThreeJs(diffData.data, normResized, specResized, tw, th);
        const mapTex = makePixelTexture(liveCanvas, true);
        const normalTex = makeRgbaDataTexture(decoded.normalRgba, tw, th, false);
        const roughTex = makeRgbaDataTexture(decoded.roughnessRgba, tw, th, false);
        const metalTex = makeRgbaDataTexture(decoded.metalnessRgba, tw, th, false);
        const emTex = makeRgbaDataTexture(decoded.emissiveRgba, tw, th, true);
        const aoTex = makeRgbaDataTexture(decoded.aoRgba, tw, th, false);
        disposableTextures.push(mapTex, normalTex, roughTex, metalTex, emTex, aoTex);

        const geo = new THREE.BoxGeometry(1.45, 1.45, 1.45);
        geo.setAttribute('uv2', geo.getAttribute('uv'));
        disposableGeometries.push(geo);

        const mat = new THREE.MeshPhysicalMaterial({
          map: mapTex,
          normalMap: normalTex,
          normalScale: new THREE.Vector2(1.0, 1.0),
          roughnessMap: roughTex,
          roughness: 1.0,
          metalnessMap: metalTex,
          metalness: 1.0,
          emissiveMap: emTex,
          emissive: new THREE.Color(0xffffff),
          emissiveIntensity: 1.35,
          aoMap: aoTex,
          aoMapIntensity: 0.9,
          transparent: true,
          alphaTest: 0.1,
        });
        disposableMaterials.push(mat);
        targetGroup.add(new THREE.Mesh(geo, mat));
        return;
      }

      // Attempt matching real block model JSON first (stairs, slabs, fences, etc.)
      const stem = texturePath
        .replace(/^assets\/minecraft\/textures\/block\//i, '')
        .replace(/(_top|_bottom|_side|_front)\.png$/i, '')
        .replace(/\.png$/i, '');
      const candidateModelPath = texturePath.includes('/textures/block/')
        ? `assets/minecraft/models/block/${stem}.json`
        : null;

      if (candidateModelPath) {
        const readJson = async (p: string): Promise<MinecraftModelJson | null> => {
          const bin = await readAssetData(p);
          if (!bin) return null;
          try {
            return JSON.parse(new TextDecoder().decode(bin.data)) as MinecraftModelJson;
          } catch {
            return null;
          }
        };
        const modelJson = await readJson(candidateModelPath);
        if (modelJson && !disposed) {
          const resolved = await resolveModelChain(candidateModelPath, readJson, modelJson);
          if (resolved.elements.length > 0 && !disposed) {
            const overrides = new Map<string, HTMLCanvasElement>([[texturePath, liveCanvas]]);
            const built = await buildThreeModelGroup(resolved, readAssetData, {
              liveTextureOverrides: overrides,
              isDisposed: () => disposed,
            });
            if (disposed) {
              built.dispose();
              return;
            }
            modelDisposes.push(built.dispose);
            built.group.scale.setScalar(1.35);
            targetGroup.add(built.group);
            return;
          }
        }
      }

      if (disposed) return;

      const basePath = texturePath.replace(/(_top|_bottom|_side|_front)\.png$/i, '');
      const isVariant = basePath !== texturePath;
      const topC = isVariant ? await resolveSiblingTexture(`${basePath}_top.png`) : null;
      const botC = isVariant ? await resolveSiblingTexture(`${basePath}_bottom.png`) : null;
      const sideC = isVariant ? await resolveSiblingTexture(`${basePath}_side.png`) : null;
      if (disposed) return;

      const mainTex = makePixelTexture(liveCanvas);
      disposableTextures.push(mainTex);

      const topTex = topC ? makePixelTexture(topC) : mainTex;
      const botTex = botC ? makePixelTexture(botC) : mainTex;
      const sideTex = sideC ? makePixelTexture(sideC) : mainTex;
      if (topC) disposableTextures.push(topTex);
      if (botC) disposableTextures.push(botTex);
      if (sideC) disposableTextures.push(sideTex);

      const mats = [sideTex, sideTex, topTex, botTex, sideTex, sideTex].map((t) => {
        const m = new THREE.MeshLambertMaterial({ map: t, transparent: true, alphaTest: 0.1 });
        disposableMaterials.push(m);
        return m;
      });

      const geo = new THREE.BoxGeometry(1.4, 1.4, 1.4);
      disposableGeometries.push(geo);
      targetGroup.add(new THREE.Mesh(geo, mats));
    };

    const buildMeshes = async () => {
      if (!liveCanvas || disposed) return;

      if (mode === 'block') {
        await buildStandardBlock(pbrGroup, pbrLit && Boolean(effectivePbrMaps));
        if (compareSplit) {
          await buildStandardBlock(diffGroup, false);
        }
      } else if (mode === 'entity') {
        const tex = makePixelTexture(liveCanvas);
        disposableTextures.push(tex);
        const rig = buildEntityRigGroup(rigId, tex, liveCanvas.width, liveCanvas.height);
        disposableGeometries.push(...rig.geometries);
        disposableMaterials.push(...rig.materials);
        pbrGroup.add(rig.group);
      } else {
        const { mesh, texture, geometry, material } = buildExtrudedItemLayer(liveCanvas, 0);
        mesh.scale.setScalar(1.65);
        disposableTextures.push(texture);
        disposableGeometries.push(geometry);
        disposableMaterials.push(material);
        pbrGroup.add(mesh);

        if (compareSplit) {
          const dItem = buildExtrudedItemLayer(liveCanvas, 0);
          dItem.mesh.scale.setScalar(1.65);
          disposableTextures.push(dItem.texture);
          disposableGeometries.push(dItem.geometry);
          disposableMaterials.push(dItem.material);
          diffGroup.add(dItem.mesh);
        }
      }
    };

    void buildMeshes();

    let rafId = 0;
    const renderLoop = () => {
      if (disposed) return;
      rafId = requestAnimationFrame(renderLoop);
      const cw = container.clientWidth || 1;
      const ch = container.clientHeight || 1;

      if (compareSplitRef.current && pbrLitRef.current && effectivePbrMaps) {
        const splitX = Math.max(1, Math.min(cw - 1, Math.round(cw * splitRatioRef.current)));
        renderer.setScissorTest(true);
        // Left: Unlit diffuse
        renderer.setViewport(0, 0, cw, ch);
        renderer.setScissor(0, 0, splitX, ch);
        renderer.render(diffScene, camera);
        // Right: Lit LabPBR
        renderer.setViewport(0, 0, cw, ch);
        renderer.setScissor(splitX, 0, cw - splitX, ch);
        renderer.render(pbrScene, camera);
        renderer.setScissorTest(false);
      } else {
        renderer.setScissorTest(false);
        renderer.setViewport(0, 0, cw, ch);
        renderer.render(pbrScene, camera);
      }
    };
    renderLoop();

    const ro = new ResizeObserver(() => {
      if (!container || disposed) return;
      const nw = container.clientWidth;
      const nh = container.clientHeight;
      if (nw > 0 && nh > 0) {
        camera.aspect = nw / nh;
        camera.updateProjectionMatrix();
        renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
        renderer.setSize(nw, nh);
      }
    });
    ro.observe(container);

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      ro.disconnect();
      modelDisposes.forEach((fn) => fn());
      disposableTextures.forEach((t) => t.dispose());
      disposableGeometries.forEach((g) => g.dispose());
      disposableMaterials.forEach((m) => m.dispose());
      renderer.dispose();
    };
  }, [liveCanvas, mode, rigId, texturePath, resolveSiblingTexture, readAssetData, pbrLit, effectivePbrMaps, compareSplit]);

  const showSplitOverlay = compareSplit && pbrLit && Boolean(effectivePbrMaps);

  return (
    <div className="flex-1 h-full min-h-[140px] flex bg-[var(--bg-panel)]">
      {mode === 'diorama' ? (
        <BiomeDioramaView
          compact
          liveTexturePath={texturePath}
          liveCanvas={liveCanvas}
          livePbrMaps={effectivePbrMaps}
          onOpenFullDiorama={() => setActivePath(BIOME_DIORAMA_STUDIO_PATH)}
        />
      ) : (
        <div
          className="relative flex-1 min-w-0 bg-[#0e0e10] overflow-hidden"
          onPointerMove={(e) => {
            if (splitDragRef.current) {
              const rect = e.currentTarget.getBoundingClientRect();
              const ratio = (e.clientX - rect.left) / Math.max(1, rect.width);
              setSplitRatio(Math.max(0.08, Math.min(0.92, ratio)));
              return;
            }
            if (!dragRef.current) return;
            const dx = e.clientX - dragRef.current.x;
            const dy = e.clientY - dragRef.current.y;
            dragRef.current = { x: e.clientX, y: e.clientY, shift: dragRef.current.shift };
            if (dragRef.current.shift && pbrLit) {
              setLightAzimuth((a) => (a + dx * 0.8 + 360) % 360);
              setLightElevation((el) => Math.max(-60, Math.min(85, el - dy * 0.6)));
            } else {
              rotRef.current.y += dx * 0.012;
              rotRef.current.x = Math.max(-1.4, Math.min(1.4, rotRef.current.x + dy * 0.012));
              pbrGroupRef.current?.rotation.set(rotRef.current.x, rotRef.current.y, 0);
              diffGroupRef.current?.rotation.set(rotRef.current.x, rotRef.current.y, 0);
            }
          }}
          onPointerUp={() => {
            dragRef.current = null;
            splitDragRef.current = false;
          }}
          onPointerLeave={() => {
            dragRef.current = null;
            splitDragRef.current = false;
          }}
        >
          <div
            ref={mountRef}
            onPointerDown={(e) => {
              dragRef.current = { x: e.clientX, y: e.clientY, shift: e.shiftKey };
              e.currentTarget.setPointerCapture(e.pointerId);
            }}
            className="w-full h-full cursor-grab active:cursor-grabbing"
          />

          {showSplitOverlay && (
            <>
              <div
                onPointerDown={(e) => {
                  e.stopPropagation();
                  splitDragRef.current = true;
                }}
                style={{ left: `${splitRatio * 100}%` }}
                className="absolute top-0 bottom-0 w-1 -ml-0.5 bg-[var(--accent)] cursor-ew-resize z-10"
                title="Drag to compare Diffuse vs. LabPBR Lit"
              />
              <span className="pointer-events-none absolute top-2 left-2 px-1.5 py-0.5 bg-[#121214]/90 border border-[#2e2e33] font-mono-tech text-[9px] text-[#a1a1aa]">
                DIFFUSE
              </span>
              <span className="pointer-events-none absolute top-2 right-2 px-1.5 py-0.5 bg-[#121214]/90 border border-[var(--accent)]/60 font-mono-tech text-[9px] text-[var(--accent)]">
                LABPBR LIT
              </span>
            </>
          )}

          {pbrLit && effectivePbrMaps && !showSplitOverlay && (
            <div className="pointer-events-none absolute bottom-1.5 left-2 px-1.5 py-0.5 bg-[#121214]/85 border border-[#2e2e33] font-mono-tech text-[9px] text-[#71717a]">
              Drag: Orbit · Shift+Drag: Move Light
            </div>
          )}
        </div>
      )}

      <div
        onPointerDown={ctrlSplit.handlePointerDown}
        data-dragging={ctrlSplit.dragging}
        className="dock-splitter-col"
      />

      <div
        style={{ width: ctrlSplit.size }}
        className="shrink-0 p-2.5 border-l border-[var(--border)] flex flex-col gap-2.5 overflow-y-auto"
      >
        <div className="flex flex-col gap-1 w-full">
          <span className="inspector-heading">3D Mesh</span>
          <div className="grid grid-cols-2 gap-1">
            {(['block', 'item', 'entity', 'diorama'] as PreviewMeshMode[]).map((m) => (
              <ToolButton
                key={m}
                size="xs"
                active={mode === m}
                onClick={() => setMode(m)}
                className="capitalize px-1"
              >
                {m}
              </ToolButton>
            ))}
          </div>
          {mode === 'entity' && (
            <div className="mt-1">
              <EntityRigPicker
                value={rigId}
                detectedId={detectedRigId}
                onChange={setRigId}
              />
            </div>
          )}
          {mode === 'diorama' && (
            <div className="mt-1.5 p-2 bg-[var(--bg-app)] border border-[var(--border)] flex flex-col gap-1.5">
              <p className="text-[10px] leading-snug text-[var(--text-muted)]">
                Live edits to this texture sync straight into matching blocks in the 7×7 diorama.
              </p>
              <ToolButton
                size="xs"
                variant="primary"
                onClick={() => setActivePath(BIOME_DIORAMA_STUDIO_PATH)}
                className="justify-center"
              >
                Open Full Diorama
              </ToolButton>
            </div>
          )}
        </div>

        {mode !== 'diorama' && pbrAvailable && (
          <div className="pt-2 border-t border-[var(--border)] flex flex-col gap-2">
            <ToggleSwitch
              checked={pbrLit}
              onChange={setPbrLit}
              label="PBR Lit Mode"
            />
            {pbrLit && (
              <>
                <ToggleSwitch
                  checked={compareSplit}
                  onChange={setCompareSplit}
                  label="Compare Split"
                />

                <div className="flex items-center justify-around py-0.5">
                  <RotaryDial
                    label="Azimuth"
                    value={Math.round(lightAzimuth)}
                    min={0}
                    max={360}
                    defaultValue={42}
                    unit="°"
                    size={36}
                    onChange={setLightAzimuth}
                  />
                  <RotaryDial
                    label="Elev"
                    value={Math.round(lightElevation)}
                    min={-60}
                    max={85}
                    defaultValue={28}
                    unit="°"
                    size={36}
                    onChange={setLightElevation}
                  />
                </div>

                <div className="flex flex-col gap-1">
                  <div className="flex items-center justify-between font-mono-tech text-[9px] text-[var(--text-muted)]">
                    <span>AMBIENT</span>
                    <span>{ambientBrightness === 0 ? 'DARK' : `${ambientBrightness}%`}</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={ambientBrightness}
                    onChange={(e) => setAmbientBrightness(Number(e.target.value))}
                    className="studio-slider w-full"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-1">
                  {LIGHT_COLOR_PRESETS.map((p) => (
                    <ToolButton
                      key={p.id}
                      size="xs"
                      active={lightColorHex.toLowerCase() === p.hex}
                      onClick={() => setLightColorHex(p.hex)}
                      className="text-[9px] px-1.5"
                    >
                      <span
                        className="w-2 h-2 rounded-[1px] border border-black/40"
                        style={{ backgroundColor: p.hex }}
                      />
                      {p.label}
                    </ToolButton>
                  ))}
                  <input
                    type="color"
                    value={lightColorHex}
                    onChange={(e) => setLightColorHex(e.target.value)}
                    title="Custom Light Color"
                    className="w-6 h-6 bg-transparent border border-[var(--border)] rounded-[2px] cursor-pointer"
                  />
                </div>
              </>
            )}
          </div>
        )}

        {mode !== 'diorama' && !pbrLit && (
          <div className="mt-auto flex justify-center">
            <RotaryDial
              label="Light"
              value={Math.round(lightAzimuth)}
              min={0}
              max={360}
              defaultValue={42}
              unit="°"
              size={40}
              onChange={setLightAzimuth}
            />
          </div>
        )}
      </div>
    </div>
  );
};
