import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { useProject } from '../../../state/ProjectContext';
import { useResizableSplit } from '../../../core/useResizableSplit';
import {
  BIOME_TINT_PRESETS,
  DIORAMA_MOB_OPTIONS,
  DIORAMA_PRESETS,
  TIME_OF_DAY_PRESETS,
  buildDioramaLayout,
  getBlockFaceTextures,
  resolveMobRigId,
  sampleBiomeColormapRgb,
  type DioramaBiomeId,
  type DioramaBlockPlacement,
  type DioramaMobId,
  type DioramaPresetId,
  type DioramaTimeOfDay,
} from '../../../core/biomeDiorama';
import { buildEntityRigGroup } from '../../../core/entityRigs';
import {
  createDefaultNormalMap,
  createDefaultSpecularMap,
  decodeLabPbrForThreeJs,
  getPbrCompanionPaths,
} from '../../../core/labPbr';
import { decodePngRgba, resampleRgbaNearest } from '../../../core/pngCodec';
import { PixelIcon } from '../../ui/PixelIcon';
import { ToolButton } from '../../ui/ToolButton';
import { ToggleSwitch } from '../../ui/ToggleSwitch';
import type { LivePbrMaps } from '../texture/PbrMapStudio';

export interface BiomeDioramaViewProps {
  compact?: boolean;
  liveTexturePath?: string;
  liveCanvas?: HTMLCanvasElement | null;
  livePbrMaps?: LivePbrMaps | null;
  onOpenFullDiorama?: () => void;
}

interface DecodedImageBuffer {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

interface AnimatedStripEntry {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  source: HTMLCanvasElement;
  frameSize: number;
  frameCount: number;
  texture: THREE.CanvasTexture;
  currentFrame: number;
}

const DEFAULT_ORBIT = {
  yaw: Math.PI / 4,
  pitch: 0.52,
  distance: 12.2,
  targetX: 0,
  targetY: 0.3,
  targetZ: 0,
};

const WORLD_OFFSET_X = -3;
const WORLD_OFFSET_Y = -1.5;
const WORLD_OFFSET_Z = -3;

function rgbaToCanvas(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  tintRgb?: [number, number, number]
): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = Math.max(1, width);
  c.height = Math.max(1, height);
  const ctx = c.getContext('2d')!;
  const out = new Uint8ClampedArray(rgba);
  if (tintRgb) {
    const tr = tintRgb[0] / 255;
    const tg = tintRgb[1] / 255;
    const tb = tintRgb[2] / 255;
    for (let i = 0; i < out.length; i += 4) {
      out[i] = Math.round(out[i] * tr);
      out[i + 1] = Math.round(out[i + 1] * tg);
      out[i + 2] = Math.round(out[i + 2] * tb);
    }
  }
  ctx.putImageData(new ImageData(out, c.width, c.height), 0, 0);
  return c;
}

function tintCanvasCopy(
  src: HTMLCanvasElement,
  tintRgb?: [number, number, number]
): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = Math.max(1, src.width);
  c.height = Math.max(1, src.height);
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(src, 0, 0);
  if (tintRgb) {
    const img = ctx.getImageData(0, 0, c.width, c.height);
    const d = img.data;
    const tr = tintRgb[0] / 255;
    const tg = tintRgb[1] / 255;
    const tb = tintRgb[2] / 255;
    for (let i = 0; i < d.length; i += 4) {
      d[i] = Math.round(d[i] * tr);
      d[i + 1] = Math.round(d[i + 1] * tg);
      d[i + 2] = Math.round(d[i + 2] * tb);
    }
    ctx.putImageData(img, 0, 0);
  }
  return c;
}

function composeGrassSideCanvas(
  baseCanvas: HTMLCanvasElement,
  overlayCanvas: HTMLCanvasElement,
  grassRgb: [number, number, number]
): HTMLCanvasElement {
  const w = Math.max(baseCanvas.width, overlayCanvas.width);
  const h = Math.max(baseCanvas.height, overlayCanvas.height);
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(baseCanvas, 0, 0, w, h);
  const tintedOverlay = tintCanvasCopy(overlayCanvas, grassRgb);
  ctx.drawImage(tintedOverlay, 0, 0, w, h);
  return c;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const num = parseInt(clean, 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function makePixelCanvasTexture(canvas: HTMLCanvasElement, isColor = true): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

function makeDataTexture(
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

function cropFirstSquareFrame(canvas: HTMLCanvasElement): {
  canvas: HTMLCanvasElement;
  isAnimatedStrip: boolean;
  frameSize: number;
  frameCount: number;
} {
  if (canvas.height > canvas.width && canvas.height % canvas.width === 0) {
    const frameSize = canvas.width;
    const frameCount = Math.floor(canvas.height / frameSize);
    const frameCanvas = document.createElement('canvas');
    frameCanvas.width = frameSize;
    frameCanvas.height = frameSize;
    const ctx = frameCanvas.getContext('2d')!;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(canvas, 0, 0, frameSize, frameSize, 0, 0, frameSize, frameSize);
    return { canvas: frameCanvas, isAnimatedStrip: true, frameSize, frameCount };
  }
  return { canvas, isAnimatedStrip: false, frameSize: canvas.width, frameCount: 1 };
}

function extractRgbaFromCanvas(canvas: HTMLCanvasElement): DecodedImageBuffer {
  const w = Math.max(1, canvas.width);
  const h = Math.max(1, canvas.height);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const data = ctx ? ctx.getImageData(0, 0, w, h).data : new Uint8ClampedArray(w * h * 4);
  return { width: w, height: h, data: new Uint8ClampedArray(data) };
}

function formatBlockLabel(blockId: string): string {
  const cleaned = blockId.startsWith('assets/')
    ? blockId.split('/').pop()?.replace(/\.png$/i, '') ?? blockId
    : blockId;
  return cleaned
    .split('_')
    .filter(Boolean)
    .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
    .join(' ');
}

export const BiomeDioramaView: React.FC<BiomeDioramaViewProps> = ({
  compact = false,
  liveTexturePath,
  liveCanvas = null,
  livePbrMaps = null,
  onOpenFullDiorama,
}) => {
  const { assets, readAssetData, setActivePath, pushToast, activeProject, jars } = useProject();

  const [preset, setPreset] = useState<DioramaPresetId>('overworld');
  const [timeOfDay, setTimeOfDay] = useState<DioramaTimeOfDay>('noon');
  const [biomeId, setBiomeId] = useState<DioramaBiomeId>('plains');
  const [mobId, setMobId] = useState<DioramaMobId>('creeper');
  const [enablePbr, setEnablePbr] = useState(false);
  const [slotSwaps, setSlotSwaps] = useState<Record<string, string>>({});
  const [selectedSlotId, setSelectedSlotId] = useState<string | null>(null);
  const [swapSearch, setSwapSearch] = useState('');
  const [usingRealColormaps, setUsingRealColormaps] = useState({ grass: false, foliage: false });
  const [stats, setStats] = useState({ loaded: 0, missing: 0, pbrCount: 0 });
  const [loadingScene, setLoadingScene] = useState(false);
  const [liveUpdateTick, setLiveUpdateTick] = useState(0);

  const inspectorSplit = useResizableSplit({
    initial: 276,
    min: 224,
    max: 420,
    axis: 'x',
    invert: true,
    storageKey: 'packitup:split:diorama-inspector',
  });

  const mountRef = useRef<HTMLDivElement>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const dioramaRootRef = useRef<THREE.Group | null>(null);
  const selectionOutlineRef = useRef<THREE.LineSegments | null>(null);
  const lightsGroupRef = useRef<THREE.Group | null>(null);
  const ambientLightRef = useRef<THREE.AmbientLight | null>(null);
  const hemiLightRef = useRef<THREE.HemisphereLight | null>(null);
  const sunLightRef = useRef<THREE.DirectionalLight | null>(null);
  const blockLightsRef = useRef<{ light: THREE.PointLight; baseIntensity: number }[]>([]);
  const fluidMaterialsRef = useRef<THREE.Material[]>([]);
  const animStripsRef = useRef<AnimatedStripEntry[]>([]);
  const mobGroupRef = useRef<{ group: THREE.Object3D; baseY: number } | null>(null);
  const hitMeshesRef = useRef<THREE.Mesh[]>([]);
  const orbitRef = useRef({ ...DEFAULT_ORBIT });
  const dragRef = useRef<{
    x: number;
    y: number;
    startX: number;
    startY: number;
    pan: boolean;
    moved: boolean;
  } | null>(null);
  const timeOfDayRef = useRef(timeOfDay);
  timeOfDayRef.current = timeOfDay;

  const liveCanvasRef = useRef<HTMLCanvasElement | null>(liveCanvas);
  liveCanvasRef.current = liveCanvas;
  const liveTexturePathRef = useRef<string | undefined>(liveTexturePath);
  liveTexturePathRef.current = liveTexturePath;
  const livePbrMapsRef = useRef<LivePbrMaps | null>(livePbrMaps);
  livePbrMapsRef.current = livePbrMaps;

  // Build lookup set of existing asset paths for fast PBR/texture checks
  const assetPathSet = useMemo(() => new Set(assets.map((a) => a.path)), [assets]);

  // All block textures available for Custom Block Swapper
  const availableBlockTextures = useMemo(() => {
    return assets
      .filter(
        (a) =>
          a.path.startsWith('assets/minecraft/textures/block/') &&
          a.path.endsWith('.png') &&
          !a.path.endsWith('_n.png') &&
          !a.path.endsWith('_s.png')
      )
      .map((a) => a.path)
      .sort((a, b) => a.localeCompare(b));
  }, [assets]);

  const filteredSwapOptions = useMemo(() => {
    const q = swapSearch.trim().toLowerCase();
    const list = q
      ? availableBlockTextures.filter((p) => p.toLowerCase().includes(q))
      : availableBlockTextures;
    return list.slice(0, 120);
  }, [availableBlockTextures, swapSearch]);

  const layout = useMemo(() => buildDioramaLayout(preset), [preset]);

  const effectivePlacements = useMemo<DioramaBlockPlacement[]>(() => {
    return layout.placements.map((pl) => {
      const swapped = slotSwaps[pl.slotId];
      if (!swapped) return pl;
      return {
        ...pl,
        blockId: swapped,
        kind: pl.kind === 'chest' ? 'cube' : pl.kind,
        tint: undefined,
      };
    });
  }, [layout.placements, slotSwaps]);

  const selectedPlacement = useMemo(
    () => effectivePlacements.find((p) => p.slotId === selectedSlotId) ?? null,
    [effectivePlacements, selectedSlotId]
  );

  // Trigger live canvas texture refresh without rebuilding camera
  useEffect(() => {
    if (!liveCanvas || !liveTexturePath) return;
    setLiveUpdateTick((t) => t + 1);
  }, [liveCanvas, liveTexturePath, livePbrMaps]);

  const updateCameraFromOrbit = useCallback(() => {
    const cam = cameraRef.current;
    if (!cam) return;
    const { yaw, pitch, distance, targetX, targetY, targetZ } = orbitRef.current;
    const cx = targetX + Math.cos(pitch) * Math.sin(yaw) * distance;
    const cy = targetY + Math.sin(pitch) * distance;
    const cz = targetZ + Math.cos(pitch) * Math.cos(yaw) * distance;
    cam.position.set(cx, cy, cz);
    cam.lookAt(targetX, targetY, targetZ);
  }, []);

  const resetCamera = useCallback(() => {
    orbitRef.current = { ...DEFAULT_ORBIT };
    updateCameraFromOrbit();
  }, [updateCameraFromOrbit]);

  const applyLighting = useCallback((tod: DioramaTimeOfDay) => {
    const cfg = TIME_OF_DAY_PRESETS.find((t) => t.id === tod) ?? TIME_OF_DAY_PRESETS[0];
    if (sceneRef.current) {
      sceneRef.current.background = new THREE.Color(cfg.skyHex);
    }
    if (ambientLightRef.current) {
      ambientLightRef.current.color.set(cfg.ambientColor);
      ambientLightRef.current.intensity = cfg.ambientIntensity;
    }
    if (hemiLightRef.current) {
      hemiLightRef.current.color.set(cfg.hemiSky);
      hemiLightRef.current.groundColor.set(cfg.hemiGround);
      hemiLightRef.current.intensity = cfg.hemiIntensity;
    }
    if (sunLightRef.current) {
      sunLightRef.current.color.set(cfg.sunColor);
      sunLightRef.current.intensity = cfg.sunIntensity;
      sunLightRef.current.position.set(cfg.sunPos[0], cfg.sunPos[1], cfg.sunPos[2]);
    }
    for (const entry of blockLightsRef.current) {
      entry.light.intensity = entry.baseIntensity * cfg.blockLightScale;
    }
    for (const mat of fluidMaterialsRef.current) {
      if (mat instanceof THREE.MeshStandardMaterial || mat instanceof THREE.MeshLambertMaterial) {
        if ('emissiveIntensity' in mat) {
          (mat as THREE.MeshStandardMaterial).emissiveIntensity = cfg.fluidEmissiveBoost;
        }
      }
    }
  }, []);

  useEffect(() => {
    applyLighting(timeOfDay);
  }, [timeOfDay, applyLighting]);

  // Update selection highlight outline box
  useEffect(() => {
    const outline = selectionOutlineRef.current;
    if (!outline) return;
    if (!selectedPlacement) {
      outline.visible = false;
      return;
    }
    outline.position.set(
      selectedPlacement.x + WORLD_OFFSET_X,
      selectedPlacement.y + WORLD_OFFSET_Y,
      selectedPlacement.z + WORLD_OFFSET_Z
    );
    outline.visible = true;
  }, [selectedPlacement]);

  // Clear selection/swaps when switching presets
  useEffect(() => {
    setSelectedSlotId(null);
    setSlotSwaps({});
  }, [preset]);

  // Initialize Three.js WebGL renderer, camera, lights, and visibility-aware render loop once
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(TIME_OF_DAY_PRESETS[0].skyHex);
    sceneRef.current = scene;

    const w = container.clientWidth || 320;
    const h = container.clientHeight || 240;
    const camera = new THREE.PerspectiveCamera(40, w / h, 0.1, 100);
    cameraRef.current = camera;
    updateCameraFromOrbit();

    const renderer = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(w, h);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    rendererRef.current = renderer;

    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const ambient = new THREE.AmbientLight(0xffffff, 0.72);
    scene.add(ambient);
    ambientLightRef.current = ambient;

    const hemi = new THREE.HemisphereLight(0xc7dcff, 0x3a342c, 0.45);
    scene.add(hemi);
    hemiLightRef.current = hemi;

    const sun = new THREE.DirectionalLight(0xfff9ee, 1.35);
    sun.position.set(8, 12, 6);
    scene.add(sun);
    sunLightRef.current = sun;

    // Subtle structural plinth border beneath 7x7 slice
    const gridGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(7.04, 0.04, 7.04));
    const gridMat = new THREE.LineBasicMaterial({ color: 0x3f3f46 });
    const plinth = new THREE.LineSegments(gridGeo, gridMat);
    plinth.position.set(0, WORLD_OFFSET_Y - 0.54, 0);
    scene.add(plinth);

    const dioramaRoot = new THREE.Group();
    scene.add(dioramaRoot);
    dioramaRootRef.current = dioramaRoot;

    const lightsGroup = new THREE.Group();
    scene.add(lightsGroup);
    lightsGroupRef.current = lightsGroup;

    // Selection highlight wireframe box
    const selGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(1.03, 1.03, 1.03));
    const selMat = new THREE.LineBasicMaterial({ color: 0xd99b38 });
    const selOutline = new THREE.LineSegments(selGeo, selMat);
    selOutline.visible = false;
    scene.add(selOutline);
    selectionOutlineRef.current = selOutline;

    let disposed = false;
    let rafId = 0;
    let isIntersecting = true;
    let lastFluidStep = 0;
    let startTime = performance.now();

    const shouldRun = () => !disposed && document.visibilityState === 'visible' && isIntersecting;

    const loop = (now: number) => {
      if (!shouldRun()) {
        rafId = 0;
        return;
      }
      rafId = requestAnimationFrame(loop);

      // Step animated fluid frames (~8 FPS)
      if (now - lastFluidStep >= 125) {
        lastFluidStep = now;
        for (const strip of animStripsRef.current) {
          strip.currentFrame = (strip.currentFrame + 1) % strip.frameCount;
          strip.ctx.clearRect(0, 0, strip.frameSize, strip.frameSize);
          strip.ctx.drawImage(
            strip.source,
            0,
            strip.currentFrame * strip.frameSize,
            strip.frameSize,
            strip.frameSize,
            0,
            0,
            strip.frameSize,
            strip.frameSize
          );
          strip.texture.needsUpdate = true;
        }
      }

      // Subtle mob breathing motion
      if (mobGroupRef.current) {
        const elapsed = (now - startTime) * 0.0018;
        mobGroupRef.current.group.position.y =
          mobGroupRef.current.baseY + Math.sin(elapsed) * 0.015;
      }

      renderer.render(scene, camera);
    };

    const ensureRunning = () => {
      if (shouldRun() && rafId === 0) {
        rafId = requestAnimationFrame(loop);
      }
    };

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        ensureRunning();
      } else if (rafId !== 0) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
    };

    document.addEventListener('visibilitychange', onVisibility);

    const io = new IntersectionObserver(
      (entries) => {
        isIntersecting = entries.some((e) => e.isIntersecting);
        if (isIntersecting) {
          ensureRunning();
        } else if (rafId !== 0) {
          cancelAnimationFrame(rafId);
          rafId = 0;
        }
      },
      { threshold: 0.01 }
    );
    io.observe(container);

    const ro = new ResizeObserver(() => {
      if (disposed || !container) return;
      const nw = container.clientWidth;
      const nh = container.clientHeight;
      if (nw > 0 && nh > 0) {
        camera.aspect = nw / nh;
        camera.updateProjectionMatrix();
        renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
        renderer.setSize(nw, nh);
        renderer.render(scene, camera);
      }
    });
    ro.observe(container);

    ensureRunning();

    return () => {
      disposed = true;
      if (rafId !== 0) cancelAnimationFrame(rafId);
      document.removeEventListener('visibilitychange', onVisibility);
      io.disconnect();
      ro.disconnect();
      gridGeo.dispose();
      gridMat.dispose();
      selGeo.dispose();
      selMat.dispose();
      renderer.dispose();
      rendererRef.current = null;
      sceneRef.current = null;
      cameraRef.current = null;
    };
  }, [updateCameraFromOrbit]);

  // Build / rebuild 7×7 diorama voxels, mob rig, biome tint, and optional LabPBR materials
  useEffect(() => {
    const dioramaRoot = dioramaRootRef.current;
    const lightsGroup = lightsGroupRef.current;
    if (!dioramaRoot || !lightsGroup) return;

    let cancelled = false;
    const disposableGeos: THREE.BufferGeometry[] = [];
    const disposableMats: THREE.Material[] = [];
    const disposableTex: THREE.Texture[] = [];

    const clearGroup = (g: THREE.Group) => {
      while (g.children.length > 0) {
        g.remove(g.children[0]);
      }
    };

    const rebuild = async () => {
      setLoadingScene(true);

      const pngBufferCache = new Map<string, DecodedImageBuffer | null>();
      const canvasCache = new Map<string, HTMLCanvasElement | null>();

      const loadPngBuffer = async (path: string): Promise<DecodedImageBuffer | null> => {
        if (pngBufferCache.has(path)) return pngBufferCache.get(path) ?? null;
        if (liveTexturePathRef.current === path && liveCanvasRef.current) {
          const buf = extractRgbaFromCanvas(liveCanvasRef.current);
          pngBufferCache.set(path, buf);
          return buf;
        }
        const bin = await readAssetData(path);
        if (!bin) {
          pngBufferCache.set(path, null);
          return null;
        }
        const dec = await decodePngRgba(bin.data);
        if (!dec) {
          pngBufferCache.set(path, null);
          return null;
        }
        const buf = { width: dec.width, height: dec.height, data: dec.data };
        pngBufferCache.set(path, buf);
        return buf;
      };

      const loadCanvas = async (path: string): Promise<HTMLCanvasElement | null> => {
        if (canvasCache.has(path)) return canvasCache.get(path) ?? null;
        if (liveTexturePathRef.current === path && liveCanvasRef.current) {
          canvasCache.set(path, liveCanvasRef.current);
          return liveCanvasRef.current;
        }
        const buf = await loadPngBuffer(path);
        if (!buf) {
          canvasCache.set(path, null);
          return null;
        }
        const c = rgbaToCanvas(buf.data, buf.width, buf.height);
        canvasCache.set(path, c);
        return c;
      };

      // Load real biome colormaps (fallback to standard biome RGB multipliers only if missing)
      const biome = BIOME_TINT_PRESETS.find((b) => b.id === biomeId) ?? BIOME_TINT_PRESETS[0];
      const [grassMapBuf, foliageMapBuf] = await Promise.all([
        loadPngBuffer('assets/minecraft/textures/colormap/grass.png'),
        loadPngBuffer('assets/minecraft/textures/colormap/foliage.png'),
      ]);
      if (cancelled) return;

      const grassRgb = sampleBiomeColormapRgb(
        grassMapBuf?.data ?? null,
        grassMapBuf?.width ?? 0,
        grassMapBuf?.height ?? 0,
        biome.temp,
        biome.rain,
        biome.grassFallbackRgb
      );
      const foliageRgb = sampleBiomeColormapRgb(
        foliageMapBuf?.data ?? null,
        foliageMapBuf?.width ?? 0,
        foliageMapBuf?.height ?? 0,
        biome.temp,
        biome.rain,
        biome.foliageFallbackRgb
      );
      const waterRgb = hexToRgb(biome.waterHex);

      setUsingRealColormaps({
        grass: Boolean(grassMapBuf),
        foliage: Boolean(foliageMapBuf),
      });

      const loadPbrPair = async (
        diffusePath: string,
        frameW: number,
        frameH: number
      ): Promise<{ normalRgba: Uint8ClampedArray; specRgba: Uint8ClampedArray } | null> => {
        if (!enablePbr) return null;
        if (liveTexturePathRef.current === diffusePath && livePbrMapsRef.current) {
          const lm = livePbrMapsRef.current;
          return {
            normalRgba:
              lm.width === frameW && lm.height === frameH
                ? lm.normalRgba
                : resampleRgbaNearest(lm.normalRgba, lm.width, lm.height, frameW, frameH),
            specRgba:
              lm.width === frameW && lm.height === frameH
                ? lm.specularRgba
                : resampleRgbaNearest(lm.specularRgba, lm.width, lm.height, frameW, frameH),
          };
        }
        const comp = getPbrCompanionPaths(diffusePath);
        const hasN = assetPathSet.has(comp.normalPath);
        const hasS = assetPathSet.has(comp.specularPath);
        if (!hasN && !hasS) return null;
        const [nBuf, sBuf] = await Promise.all([
          hasN ? loadPngBuffer(comp.normalPath) : Promise.resolve(null),
          hasS ? loadPngBuffer(comp.specularPath) : Promise.resolve(null),
        ]);
        if (!nBuf && !sBuf) return null;
        const nResized = nBuf
          ? nBuf.width === frameW && nBuf.height === frameH
            ? nBuf.data
            : resampleRgbaNearest(nBuf.data, nBuf.width, nBuf.height, frameW, frameH)
          : createDefaultNormalMap(frameW, frameH);
        const sResized = sBuf
          ? sBuf.width === frameW && sBuf.height === frameH
            ? sBuf.data
            : resampleRgbaNearest(sBuf.data, sBuf.width, sBuf.height, frameW, frameH)
          : createDefaultSpecularMap(frameW, frameH);
        return { normalRgba: nResized, specRgba: sResized };
      };

      const nextRoot = new THREE.Group();
      const nextLights = new THREE.Group();
      const nextBlockLights: { light: THREE.PointLight; baseIntensity: number }[] = [];
      const nextFluidMats: THREE.Material[] = [];
      const nextAnimStrips: AnimatedStripEntry[] = [];
      const nextHitMeshes: THREE.Mesh[] = [];

      let loadedCount = 0;
      let missingCount = 0;
      let pbrActiveCount = 0;

      // Shared geometries
      const unitBoxGeo = new THREE.BoxGeometry(1, 1, 1);
      unitBoxGeo.setAttribute('uv2', unitBoxGeo.getAttribute('uv'));
      const fluidBoxGeo = new THREE.BoxGeometry(1, 14 / 16, 1);
      const torchGeo = new THREE.BoxGeometry(2 / 16, 10 / 16, 2 / 16);
      const lanternBodyGeo = new THREE.BoxGeometry(6 / 16, 7 / 16, 6 / 16);
      const lanternCapGeo = new THREE.BoxGeometry(4 / 16, 2 / 16, 4 / 16);
      const crossPlaneGeo = new THREE.PlaneGeometry(1, 1);
      const wireframeGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(0.98, 0.98, 0.98));
      const hitGeo = new THREE.BoxGeometry(1, 1, 1);
      const hitMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false });
      const wireMat = new THREE.LineBasicMaterial({ color: 0x52525b });
      disposableGeos.push(unitBoxGeo, fluidBoxGeo, torchGeo, lanternBodyGeo, lanternCapGeo, crossPlaneGeo, wireframeGeo, hitGeo);
      disposableMats.push(hitMat, wireMat);

      const resolveFaceMaterial = async (
        texPath: string,
        opts: {
          tintRgb?: [number, number, number];
          overlayPath?: string;
          overlayTintRgb?: [number, number, number];
          alphaTest?: number;
          transparent?: boolean;
          opacity?: number;
          doubleSide?: boolean;
          emissiveHex?: string;
          fallbackPaths?: string[];
          isFluid?: boolean;
        } = {}
      ): Promise<{ material: THREE.Material | null; usedPbr: boolean }> => {
        let resolvedPath = texPath;
        let baseCanvas = await loadCanvas(texPath);
        if (!baseCanvas && opts.fallbackPaths) {
          for (const fb of opts.fallbackPaths) {
            const c = await loadCanvas(fb);
            if (c) {
              baseCanvas = c;
              resolvedPath = fb;
              break;
            }
          }
        }
        if (!baseCanvas) return { material: null, usedPbr: false };

        let workCanvas = baseCanvas;
        let animEntry: AnimatedStripEntry | null = null;
        if (opts.overlayPath) {
          const overlayCanvas = await loadCanvas(opts.overlayPath);
          if (overlayCanvas && opts.overlayTintRgb) {
            workCanvas = composeGrassSideCanvas(baseCanvas, overlayCanvas, opts.overlayTintRgb);
          }
        } else {
          const cropped = cropFirstSquareFrame(baseCanvas);
          if (cropped.isAnimatedStrip && opts.isFluid) {
            const tintedStrip = opts.tintRgb ? tintCanvasCopy(baseCanvas, opts.tintRgb) : baseCanvas;
            const frameCanvas = tintCanvasCopy(cropped.canvas, opts.tintRgb);
            const tex = makePixelCanvasTexture(frameCanvas, true);
            disposableTex.push(tex);
            animEntry = {
              canvas: frameCanvas,
              ctx: frameCanvas.getContext('2d')!,
              source: tintedStrip,
              frameSize: cropped.frameSize,
              frameCount: cropped.frameCount,
              texture: tex,
              currentFrame: 0,
            };
            nextAnimStrips.push(animEntry);
            workCanvas = frameCanvas;
          } else {
            workCanvas = opts.tintRgb ? tintCanvasCopy(cropped.canvas, opts.tintRgb) : cropped.canvas;
          }
        }

        const mapTex = animEntry ? animEntry.texture : makePixelCanvasTexture(workCanvas, true);
        if (!animEntry) disposableTex.push(mapTex);

        // LabPBR material if enabled and companion maps exist
        const pbr = await loadPbrPair(resolvedPath, workCanvas.width, workCanvas.height);
        if (pbr) {
          const workRgba = extractRgbaFromCanvas(workCanvas);
          const decoded = decodeLabPbrForThreeJs(
            workRgba.data,
            pbr.normalRgba,
            pbr.specRgba,
            workCanvas.width,
            workCanvas.height
          );
          const normalTex = makeDataTexture(decoded.normalRgba, workCanvas.width, workCanvas.height, false);
          const roughTex = makeDataTexture(decoded.roughnessRgba, workCanvas.width, workCanvas.height, false);
          const metalTex = makeDataTexture(decoded.metalnessRgba, workCanvas.width, workCanvas.height, false);
          const emTex = makeDataTexture(decoded.emissiveRgba, workCanvas.width, workCanvas.height, true);
          const aoTex = makeDataTexture(decoded.aoRgba, workCanvas.width, workCanvas.height, false);
          disposableTex.push(normalTex, roughTex, metalTex, emTex, aoTex);

          const mat = new THREE.MeshPhysicalMaterial({
            map: mapTex,
            normalMap: normalTex,
            roughnessMap: roughTex,
            roughness: 1.0,
            metalnessMap: metalTex,
            metalness: 1.0,
            emissiveMap: emTex,
            emissive: new THREE.Color(0xffffff),
            emissiveIntensity: 1.4,
            aoMap: aoTex,
            aoMapIntensity: 0.85,
            transparent: Boolean(opts.transparent),
            opacity: opts.opacity ?? 1,
            alphaTest: opts.alphaTest ?? 0,
            side: opts.doubleSide ? THREE.DoubleSide : THREE.FrontSide,
          });
          disposableMats.push(mat);
          return { material: mat, usedPbr: true };
        }

        if (opts.emissiveHex) {
          const mat = new THREE.MeshStandardMaterial({
            map: mapTex,
            emissive: new THREE.Color(opts.emissiveHex),
            emissiveMap: mapTex,
            emissiveIntensity: 0.9,
            roughness: 0.9,
            metalness: 0.0,
            transparent: Boolean(opts.transparent),
            opacity: opts.opacity ?? 1,
            alphaTest: opts.alphaTest ?? 0,
            side: opts.doubleSide ? THREE.DoubleSide : THREE.FrontSide,
          });
          disposableMats.push(mat);
          return { material: mat, usedPbr: false };
        }

        const mat = new THREE.MeshLambertMaterial({
          map: mapTex,
          transparent: Boolean(opts.transparent),
          opacity: opts.opacity ?? 1,
          alphaTest: opts.alphaTest ?? 0,
          side: opts.doubleSide ? THREE.DoubleSide : THREE.FrontSide,
        });
        disposableMats.push(mat);
        return { material: mat, usedPbr: false };
      };

      const addMissingWireframe = (pl: DioramaBlockPlacement, wx: number, wy: number, wz: number) => {
        const wf = new THREE.LineSegments(wireframeGeo, wireMat);
        wf.position.set(wx, wy, wz);
        nextRoot.add(wf);
        const hit = new THREE.Mesh(hitGeo, hitMat);
        hit.position.set(wx, wy, wz);
        hit.userData.slotId = pl.slotId;
        nextRoot.add(hit);
        nextHitMeshes.push(hit);
        missingCount++;
      };

      for (const pl of effectivePlacements) {
        if (cancelled) return;
        const wx = pl.x + WORLD_OFFSET_X;
        const wy = pl.y + WORLD_OFFSET_Y;
        const wz = pl.z + WORLD_OFFSET_Z;
        const faces = getBlockFaceTextures(pl.blockId);

        // Attach emissive point light for torches, lanterns, glowstone, lava
        if (pl.emitsLight) {
          const pt = new THREE.PointLight(pl.emitsLight.color, pl.emitsLight.intensity, pl.emitsLight.distance, 1.5);
          pt.position.set(wx, wy + (pl.kind === 'torch' ? 0.35 : 0.1), wz);
          nextLights.add(pt);
          nextBlockLights.push({ light: pt, baseIntensity: pl.emitsLight.intensity });
        }

        if (pl.kind === 'chest') {
          const chestCanvas = await loadCanvas(faces.primaryPath);
          if (!chestCanvas) {
            addMissingWireframe(pl, wx, wy, wz);
            continue;
          }
          const tex = makePixelCanvasTexture(chestCanvas, true);
          disposableTex.push(tex);
          const rig = buildEntityRigGroup('chest', tex, chestCanvas.width, chestCanvas.height);
          disposableGeos.push(...rig.geometries);
          disposableMats.push(...rig.materials);
          const bounds = new THREE.Box3().setFromObject(rig.group);
          const sz = new THREE.Vector3();
          bounds.getSize(sz);
          const maxHoriz = Math.max(sz.x, sz.z, 0.01);
          const s = (14 / 16) / maxHoriz;
          rig.group.scale.setScalar(s);
          const scaledBounds = new THREE.Box3().setFromObject(rig.group);
          rig.group.position.set(wx, wy - 0.5 - scaledBounds.min.y, wz);
          nextRoot.add(rig.group);
          const hit = new THREE.Mesh(hitGeo, hitMat);
          hit.position.set(wx, wy, wz);
          hit.userData.slotId = pl.slotId;
          nextRoot.add(hit);
          nextHitMeshes.push(hit);
          loadedCount++;
          continue;
        }

        if (pl.kind === 'cross') {
          const tintRgb = faces.allTint === 'grass' ? grassRgb : faces.allTint === 'foliage' ? foliageRgb : undefined;
          const res = await resolveFaceMaterial(faces.primaryPath, {
            tintRgb,
            alphaTest: 0.5,
            doubleSide: true,
            fallbackPaths: faces.fallbackPaths,
          });
          if (!res.material) {
            addMissingWireframe(pl, wx, wy, wz);
            continue;
          }
          const p1 = new THREE.Mesh(crossPlaneGeo, res.material);
          p1.position.set(wx, wy, wz);
          p1.rotation.y = Math.PI / 4;
          const p2 = new THREE.Mesh(crossPlaneGeo, res.material);
          p2.position.set(wx, wy, wz);
          p2.rotation.y = -Math.PI / 4;
          nextRoot.add(p1, p2);
          const hit = new THREE.Mesh(hitGeo, hitMat);
          hit.position.set(wx, wy, wz);
          hit.userData.slotId = pl.slotId;
          nextRoot.add(hit);
          nextHitMeshes.push(hit);
          loadedCount++;
          if (res.usedPbr) pbrActiveCount++;
          continue;
        }

        if (pl.kind === 'torch') {
          const res = await resolveFaceMaterial(faces.primaryPath, {
            alphaTest: 0.5,
            emissiveHex: '#ffbb55',
          });
          if (!res.material) {
            addMissingWireframe(pl, wx, wy, wz);
            continue;
          }
          const mesh = new THREE.Mesh(torchGeo, res.material);
          mesh.position.set(wx, wy - 3 / 16, wz);
          mesh.userData.slotId = pl.slotId;
          nextRoot.add(mesh);
          const hit = new THREE.Mesh(hitGeo, hitMat);
          hit.position.set(wx, wy, wz);
          hit.userData.slotId = pl.slotId;
          nextRoot.add(hit);
          nextHitMeshes.push(hit);
          loadedCount++;
          if (res.usedPbr) pbrActiveCount++;
          continue;
        }

        if (pl.kind === 'lantern') {
          const res = await resolveFaceMaterial(faces.primaryPath, {
            alphaTest: 0.5,
            emissiveHex: '#ffcc66',
          });
          if (!res.material) {
            addMissingWireframe(pl, wx, wy, wz);
            continue;
          }
          const body = new THREE.Mesh(lanternBodyGeo, res.material);
          body.position.set(wx, wy - 0.5 + 3.5 / 16, wz);
          const cap = new THREE.Mesh(lanternCapGeo, res.material);
          cap.position.set(wx, wy - 0.5 + 8 / 16, wz);
          nextRoot.add(body, cap);
          const hit = new THREE.Mesh(hitGeo, hitMat);
          hit.position.set(wx, wy, wz);
          hit.userData.slotId = pl.slotId;
          nextRoot.add(hit);
          nextHitMeshes.push(hit);
          loadedCount++;
          if (res.usedPbr) pbrActiveCount++;
          continue;
        }

        if (pl.kind === 'fluid') {
          const isWater = pl.blockId === 'water';
          const res = await resolveFaceMaterial(faces.primaryPath, {
            tintRgb: isWater ? waterRgb : undefined,
            transparent: isWater,
            opacity: isWater ? 0.78 : 1,
            emissiveHex: isWater ? undefined : '#ff6b1a',
            isFluid: true,
          });
          if (!res.material) {
            addMissingWireframe(pl, wx, wy, wz);
            continue;
          }
          if (!isWater) nextFluidMats.push(res.material);
          const mesh = new THREE.Mesh(fluidBoxGeo, res.material);
          mesh.position.set(wx, wy - 1 / 16, wz);
          mesh.userData.slotId = pl.slotId;
          nextRoot.add(mesh);
          nextHitMeshes.push(mesh);
          loadedCount++;
          if (res.usedPbr) pbrActiveCount++;
          continue;
        }

        // Standard full cube (multi-face support)
        const isCutout =
          pl.blockId.includes('leaves') ||
          pl.blockId.includes('glass');
        const isGlowBlock = pl.blockId === 'glowstone' || pl.blockId === 'sea_lantern';
        const allTintRgb =
          faces.allTint === 'grass'
            ? grassRgb
            : faces.allTint === 'foliage'
              ? foliageRgb
              : faces.allTint === 'water'
                ? waterRgb
                : undefined;

        const sameAll =
          faces.top === faces.bottom &&
          faces.top === faces.north &&
          faces.top === faces.south &&
          faces.top === faces.east &&
          faces.top === faces.west &&
          !faces.sideOverlay &&
          !faces.topTint;

        if (sameAll) {
          const res = await resolveFaceMaterial(faces.top, {
            tintRgb: allTintRgb,
            alphaTest: isCutout ? 0.5 : 0,
            transparent: pl.blockId.includes('glass'),
            doubleSide: isCutout,
            emissiveHex: isGlowBlock ? '#ffd27a' : undefined,
            fallbackPaths: faces.fallbackPaths,
          });
          if (!res.material) {
            addMissingWireframe(pl, wx, wy, wz);
            continue;
          }
          const mesh = new THREE.Mesh(unitBoxGeo, res.material);
          mesh.position.set(wx, wy, wz);
          mesh.userData.slotId = pl.slotId;
          nextRoot.add(mesh);
          nextHitMeshes.push(mesh);
          loadedCount++;
          if (res.usedPbr) pbrActiveCount++;
        } else {
          // BoxGeometry face order: +X (east), -X (west), +Y (top), -Y (bottom), +Z (south), -Z (north)
          const [eastR, westR, topR, botR, southR, northR] = await Promise.all([
            resolveFaceMaterial(faces.east, {
              overlayPath: faces.sideOverlay,
              overlayTintRgb: faces.overlayTint === 'grass' ? grassRgb : undefined,
            }),
            resolveFaceMaterial(faces.west, {
              overlayPath: faces.sideOverlay,
              overlayTintRgb: faces.overlayTint === 'grass' ? grassRgb : undefined,
            }),
            resolveFaceMaterial(faces.top, {
              tintRgb: faces.topTint === 'grass' ? grassRgb : faces.topTint === 'foliage' ? foliageRgb : undefined,
            }),
            resolveFaceMaterial(faces.bottom),
            resolveFaceMaterial(faces.south, {
              overlayPath: faces.sideOverlay,
              overlayTintRgb: faces.overlayTint === 'grass' ? grassRgb : undefined,
            }),
            resolveFaceMaterial(faces.north, {
              overlayPath: faces.sideOverlay,
              overlayTintRgb: faces.overlayTint === 'grass' ? grassRgb : undefined,
            }),
          ]);
          const results = [eastR, westR, topR, botR, southR, northR];
          const firstValid = results.find((r) => r.material !== null)?.material ?? null;
          if (!firstValid) {
            addMissingWireframe(pl, wx, wy, wz);
            continue;
          }
          const mats = results.map((r) => r.material ?? firstValid);
          const mesh = new THREE.Mesh(unitBoxGeo, mats);
          mesh.position.set(wx, wy, wz);
          mesh.userData.slotId = pl.slotId;
          nextRoot.add(mesh);
          nextHitMeshes.push(mesh);
          loadedCount++;
          if (results.some((r) => r.usedPbr)) pbrActiveCount++;
        }
      }

      // Optional Overworld Mob Rig
      let nextMobEntry: { group: THREE.Object3D; baseY: number } | null = null;
      if (layout.mobAnchor && mobId !== 'none') {
        const mobDef = DIORAMA_MOB_OPTIONS.find((m) => m.id === mobId);
        if (mobDef) {
          let mobCanvas: HTMLCanvasElement | null = null;
          for (const candidate of mobDef.candidateTextures) {
            const c = await loadCanvas(candidate);
            if (c) {
              mobCanvas = c;
              break;
            }
          }
          if (mobCanvas && !cancelled) {
            const tex = makePixelCanvasTexture(mobCanvas, true);
            disposableTex.push(tex);
            const rigId = resolveMobRigId(mobDef.id, mobCanvas.width, mobCanvas.height);
            const rig = buildEntityRigGroup(rigId, tex, mobCanvas.width, mobCanvas.height);
            disposableGeos.push(...rig.geometries);
            disposableMats.push(...rig.materials);
            const rawBounds = new THREE.Box3().setFromObject(rig.group);
            const rawSize = new THREE.Vector3();
            rawBounds.getSize(rawSize);
            const s = mobDef.targetHeightBlocks / Math.max(0.1, rawSize.y);
            rig.group.scale.setScalar(s);
            rig.group.rotation.y = Math.PI / 5;
            const scaledBounds = new THREE.Box3().setFromObject(rig.group);
            const baseY = layout.mobAnchor[1] + WORLD_OFFSET_Y - 0.5 - scaledBounds.min.y;
            rig.group.position.set(
              layout.mobAnchor[0] + WORLD_OFFSET_X,
              baseY,
              layout.mobAnchor[2] + WORLD_OFFSET_Z
            );
            nextRoot.add(rig.group);
            nextMobEntry = { group: rig.group, baseY };
          }
        }
      }

      if (cancelled) {
        disposableGeos.forEach((g) => g.dispose());
        disposableMats.forEach((m) => m.dispose());
        disposableTex.forEach((t) => t.dispose());
        return;
      }

      clearGroup(dioramaRoot);
      clearGroup(lightsGroup);
      dioramaRoot.add(...nextRoot.children);
      lightsGroup.add(...nextLights.children);
      blockLightsRef.current = nextBlockLights;
      fluidMaterialsRef.current = nextFluidMats;
      animStripsRef.current = nextAnimStrips;
      mobGroupRef.current = nextMobEntry;
      hitMeshesRef.current = nextHitMeshes;
      setStats({ loaded: loadedCount, missing: missingCount, pbrCount: pbrActiveCount });
      applyLighting(timeOfDayRef.current);
      setLoadingScene(false);
    };

    void rebuild();

    return () => {
      cancelled = true;
      disposableGeos.forEach((g) => g.dispose());
      disposableMats.forEach((m) => m.dispose());
      disposableTex.forEach((t) => t.dispose());
    };
  }, [
    effectivePlacements,
    layout.mobAnchor,
    biomeId,
    mobId,
    enablePbr,
    readAssetData,
    assetPathSet,
    applyLighting,
    liveUpdateTick,
  ]);

  const handleCapturePng = useCallback(() => {
    const renderer = rendererRef.current;
    const scene = sceneRef.current;
    const cam = cameraRef.current;
    if (!renderer || !scene || !cam) return;
    renderer.render(scene, cam);
    const dataUrl = renderer.domElement.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `packitup-diorama-${preset}-${biomeId}-${timeOfDay}.png`;
    a.click();
    pushToast('Saved Biome Diorama PNG snapshot.', 'success');
  }, [preset, biomeId, timeOfDay, pushToast]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    dragRef.current = {
      x: e.clientX,
      y: e.clientY,
      startX: e.clientX,
      startY: e.clientY,
      pan: e.button === 2 || e.shiftKey,
      moved: false,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    const dx = e.clientX - drag.x;
    const dy = e.clientY - drag.y;
    const totalDist = Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY);
    drag.x = e.clientX;
    drag.y = e.clientY;
    if (totalDist > 4) drag.moved = true;

    if (drag.pan) {
      orbitRef.current.targetX -= dx * 0.01;
      orbitRef.current.targetY += dy * 0.01;
    } else {
      orbitRef.current.yaw -= dx * 0.009;
      orbitRef.current.pitch = Math.max(-0.3, Math.min(1.42, orbitRef.current.pitch + dy * 0.009));
    }
    updateCameraFromOrbit();
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    dragRef.current = null;
    if (!drag || drag.moved) return;

    // Raycast click to select block
    const mount = mountRef.current;
    const cam = cameraRef.current;
    if (!mount || !cam) return;
    const rect = mount.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((e.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1,
      -((e.clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1
    );
    const raycaster = new THREE.Raycaster();
    raycaster.setFromCamera(ndc, cam);
    const hits = raycaster.intersectObjects(hitMeshesRef.current, false);
    if (hits.length > 0) {
      const slotId = hits[0].object.userData.slotId as string | undefined;
      setSelectedSlotId(slotId ?? null);
    } else {
      setSelectedSlotId(null);
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    orbitRef.current.distance = Math.max(
      4.5,
      Math.min(24, orbitRef.current.distance + e.deltaY * 0.008)
    );
    updateCameraFromOrbit();
  };

  const hasJar = Boolean(activeProject?.jarId || jars.length > 0 || availableBlockTextures.length > 0);
  const selectedFaces = selectedPlacement ? getBlockFaceTextures(selectedPlacement.blockId) : null;
  const selectedTexExists = selectedFaces
    ? assetPathSet.has(selectedFaces.primaryPath) ||
      Boolean(selectedFaces.fallbackPaths?.some((p) => assetPathSet.has(p)))
    : false;
  const selectedEffectivePath = selectedFaces
    ? assetPathSet.has(selectedFaces.primaryPath)
      ? selectedFaces.primaryPath
      : selectedFaces.fallbackPaths?.find((p) => assetPathSet.has(p)) ?? selectedFaces.primaryPath
    : null;
  const swapCount = Object.keys(slotSwaps).length;

  const viewportEl = (
    <div
      className="relative flex-1 min-w-0 min-h-0 bg-[#0b0d14] overflow-hidden select-none"
      onContextMenu={(e) => e.preventDefault()}
    >
      <div
        ref={mountRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={() => {
          dragRef.current = null;
        }}
        onWheel={handleWheel}
        className="w-full h-full cursor-grab active:cursor-grabbing"
      />

      {!hasJar && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-4">
          <div className="max-w-xs px-3 py-2.5 bg-[#18181b]/95 border border-[#2e2e33] text-center">
            <div className="text-[11px] font-semibold text-[#f4f4f5]">No vanilla textures loaded</div>
            <div className="mt-1 text-[10px] text-[#a1a1aa]">
              Load a Minecraft client <span className="font-mono-tech">.jar</span> to populate real diorama blocks and mobs. Absent textures appear as wireframes only.
            </div>
          </div>
        </div>
      )}

      {compact && (
        <div className="absolute top-1.5 left-1.5 right-1.5 flex flex-wrap items-center gap-1 pointer-events-none">
          <div className="pointer-events-auto flex items-center gap-1 bg-[#18181b]/90 border border-[#2e2e33] px-1 py-0.5 rounded-[2px]">
            <select
              value={preset}
              onChange={(e) => setPreset(e.target.value as DioramaPresetId)}
              className="h-5 text-[10px] bg-transparent text-[#f4f4f5] outline-none cursor-pointer"
              title="Diorama Scene Preset"
            >
              {DIORAMA_PRESETS.map((p) => (
                <option key={p.id} value={p.id} className="bg-[#18181b]">
                  {p.shortLabel}
                </option>
              ))}
            </select>
            <span className="w-px h-3 bg-[#2e2e33]" />
            <select
              value={timeOfDay}
              onChange={(e) => setTimeOfDay(e.target.value as DioramaTimeOfDay)}
              className="h-5 text-[10px] bg-transparent text-[#f4f4f5] outline-none cursor-pointer"
              title="Time of Day Lighting"
            >
              {TIME_OF_DAY_PRESETS.map((t) => (
                <option key={t.id} value={t.id} className="bg-[#18181b]">
                  {t.label}
                </option>
              ))}
            </select>
            <span className="w-px h-3 bg-[#2e2e33]" />
            <select
              value={biomeId}
              onChange={(e) => setBiomeId(e.target.value as DioramaBiomeId)}
              className="h-5 text-[10px] bg-transparent text-[#f4f4f5] outline-none cursor-pointer"
              title="Biome Grass & Foliage Tint"
            >
              {BIOME_TINT_PRESETS.map((b) => (
                <option key={b.id} value={b.id} className="bg-[#18181b]">
                  {b.label}
                </option>
              ))}
            </select>
          </div>

          <div className="pointer-events-auto ml-auto flex items-center gap-1">
            <ToolButton
              size="xs"
              active={enablePbr}
              onClick={() => setEnablePbr((v) => !v)}
              title="Toggle LabPBR _n/_s shader materials"
            >
              PBR
            </ToolButton>
            <ToolButton size="xs" onClick={resetCamera} title="Reset Camera">
              <PixelIcon name="refresh" size={16} />
            </ToolButton>
            <ToolButton size="xs" onClick={handleCapturePng} title="Capture Diorama PNG">
              <PixelIcon name="image" size={16} />
            </ToolButton>
            {onOpenFullDiorama && (
              <ToolButton size="xs" onClick={onOpenFullDiorama} title="Open Full Biome Diorama Studio">
                <PixelIcon name="external" size={16} />
              </ToolButton>
            )}
          </div>
        </div>
      )}

      {/* Bottom status / compact selection strip */}
      <div className="pointer-events-none absolute bottom-1.5 left-2 right-2 flex items-center justify-between gap-2">
        <div className="px-1.5 py-0.5 bg-[#121214]/88 border border-[#2e2e33] font-mono-tech text-[9px] text-[#a1a1aa]">
          {loadingScene
            ? 'Building scene...'
            : `${stats.loaded} loaded${stats.missing > 0 ? ` · ${stats.missing} wireframe` : ''}${enablePbr ? ` · ${stats.pbrCount} PBR` : ''}`}
        </div>

        {compact && selectedPlacement && selectedEffectivePath ? (
          <div className="pointer-events-auto flex items-center gap-1.5 px-1.5 py-0.5 bg-[#18181b]/95 border border-[#d99b38]/60 text-[10px]">
            <span className="font-mono-tech text-[#f4f4f5] truncate max-w-[120px]">
              {formatBlockLabel(selectedPlacement.blockId)}
            </span>
            {selectedTexExists && (
              <ToolButton
                size="xs"
                variant="primary"
                onClick={() => setActivePath(selectedEffectivePath)}
              >
                Edit
              </ToolButton>
            )}
            <button
              type="button"
              onClick={() => setSelectedSlotId(null)}
              className="text-[#a1a1aa] hover:text-[#f4f4f5] cursor-pointer"
              title="Deselect block"
            >
              <PixelIcon name="close" size={16} />
            </button>
          </div>
        ) : (
          <div className="hidden sm:block px-1.5 py-0.5 bg-[#121214]/88 border border-[#2e2e33] font-mono-tech text-[9px] text-[#71717a]">
            Drag: Orbit · Shift+Drag: Pan · Click: Select Block
          </div>
        )}
      </div>
    </div>
  );

  if (compact) {
    return viewportEl;
  }

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-[var(--bg-app)]">
      {/* Top Toolbar */}
      <div className="h-9 shrink-0 px-2.5 flex items-center justify-between gap-2 bg-[var(--bg-panel)] border-b border-[var(--border)]">
        <div className="flex items-center gap-1 min-w-0">
          <span className="text-[11px] font-semibold text-[var(--text-primary)] mr-1.5">
            Biome Diorama
          </span>
          <span className="w-px h-4 bg-[var(--border)] mr-1" />
          {DIORAMA_PRESETS.map((p) => (
            <ToolButton
              key={p.id}
              size="xs"
              active={preset === p.id}
              onClick={() => setPreset(p.id)}
              title={p.description}
            >
              {p.shortLabel}
            </ToolButton>
          ))}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <div className="flex items-center border border-[var(--border)] rounded-[2px] p-0.5 bg-[var(--bg-app)] gap-0.5">
            {TIME_OF_DAY_PRESETS.map((t) => (
              <ToolButton
                key={t.id}
                size="xs"
                active={timeOfDay === t.id}
                onClick={() => setTimeOfDay(t.id)}
                className="border-0 px-2"
              >
                {t.label}
              </ToolButton>
            ))}
          </div>
          <span className="w-px h-4 bg-[var(--border)] mx-0.5" />
          <ToolButton size="xs" onClick={resetCamera} title="Reset Camera">
            <PixelIcon name="refresh" size={16} />
            Reset
          </ToolButton>
          <ToolButton size="xs" variant="primary" onClick={handleCapturePng} title="Save high-resolution PNG snapshot">
            <PixelIcon name="image" size={16} />
            Capture PNG
          </ToolButton>
        </div>
      </div>

      {/* Main Split: 3D Viewport + Resizable Inspector */}
      <div className="flex-1 min-h-0 flex overflow-hidden">
        {viewportEl}

        <div
          onPointerDown={inspectorSplit.handlePointerDown}
          data-dragging={inspectorSplit.dragging}
          className="dock-splitter-col"
        />

        <aside
          style={{ width: inspectorSplit.size }}
          className="shrink-0 h-full overflow-y-auto bg-[var(--bg-panel)] border-l border-[var(--border)] p-3 flex flex-col gap-3.5"
        >
          {/* Biome Tint */}
          <section className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between">
              <span className="inspector-heading">Biome Tint</span>
              <span className="font-mono-tech text-[9px] text-[var(--text-muted)]">
                {usingRealColormaps.grass && usingRealColormaps.foliage
                  ? 'PACK COLORMAP'
                  : 'FALLBACK RGB'}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-1">
              {BIOME_TINT_PRESETS.map((b) => (
                <ToolButton
                  key={b.id}
                  size="xs"
                  active={biomeId === b.id}
                  onClick={() => setBiomeId(b.id)}
                  className="justify-start gap-1.5 px-2"
                >
                  <span
                    className="w-2.5 h-2.5 shrink-0 border border-black/40"
                    style={{
                      backgroundColor: `rgb(${b.grassFallbackRgb[0]},${b.grassFallbackRgb[1]},${b.grassFallbackRgb[2]})`,
                    }}
                  />
                  <span className="truncate">{b.label}</span>
                </ToolButton>
              ))}
            </div>
          </section>

          {/* Mob Selector (Overworld only) */}
          {preset === 'overworld' && (
            <section className="pt-2.5 border-t border-[var(--border)] flex flex-col gap-1.5">
              <span className="inspector-heading">Meadow Mob</span>
              <div className="grid grid-cols-3 gap-1">
                {DIORAMA_MOB_OPTIONS.map((m) => (
                  <ToolButton
                    key={m.id}
                    size="xs"
                    active={mobId === m.id}
                    onClick={() => setMobId(m.id)}
                  >
                    {m.label}
                  </ToolButton>
                ))}
              </div>
            </section>
          )}

          {/* LabPBR Shader Mode */}
          <section className="pt-2.5 border-t border-[var(--border)] flex flex-col gap-1.5">
            <span className="inspector-heading">Shader Lighting</span>
            <ToggleSwitch
              checked={enablePbr}
              onChange={setEnablePbr}
              label="Enable PBR Materials"
            />
            <p className="text-[10px] leading-relaxed text-[var(--text-muted)]">
              Applies saved LabPBR 1.3 <span className="font-mono-tech">_n.png</span> / <span className="font-mono-tech">_s.png</span> maps across diorama blocks. Try <span className="font-mono-tech">Pitch Black</span> to inspect emissive ores.
            </p>
          </section>

          {/* Selected Block Inspector & Custom Block Swapper */}
          <section className="pt-2.5 border-t border-[var(--border)] flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <span className="inspector-heading">Selected Block</span>
              {swapCount > 0 && (
                <button
                  type="button"
                  onClick={() => setSlotSwaps({})}
                  className="font-mono-tech text-[9px] text-[var(--accent)] hover:underline cursor-pointer"
                >
                  Reset Swaps ({swapCount})
                </button>
              )}
            </div>

            {!selectedPlacement ? (
              <div className="px-2.5 py-3 bg-[var(--bg-app)] border border-[var(--border)] text-[10px] text-[var(--text-muted)]">
                Click any block in the 7×7 diorama to inspect its texture, open it in Pixel Studio, or swap that slot to another block.
              </div>
            ) : (
              <div className="flex flex-col gap-2 p-2.5 bg-[var(--bg-app)] border border-[var(--border)]">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-[var(--text-primary)] truncate">
                    {formatBlockLabel(selectedPlacement.blockId)}
                  </span>
                  <span className="font-mono-tech text-[9px] text-[var(--text-muted)] shrink-0">
                    ({selectedPlacement.x}, {selectedPlacement.y}, {selectedPlacement.z})
                  </span>
                </div>

                {selectedEffectivePath && (
                  <div className="font-mono-tech text-[9px] text-[var(--text-secondary)] break-all">
                    {selectedEffectivePath}
                  </div>
                )}

                <div className="flex items-center gap-1">
                  <ToolButton
                    size="xs"
                    variant="primary"
                    disabled={!selectedTexExists || !selectedEffectivePath}
                    onClick={() => selectedEffectivePath && setActivePath(selectedEffectivePath)}
                    className="flex-1 justify-center"
                  >
                    <PixelIcon name="pencil" size={16} />
                    Open in Pixel Studio
                  </ToolButton>
                  {slotSwaps[selectedPlacement.slotId] && (
                    <ToolButton
                      size="xs"
                      onClick={() =>
                        setSlotSwaps((prev) => {
                          const next = { ...prev };
                          delete next[selectedPlacement.slotId];
                          return next;
                        })
                      }
                      title="Restore original preset block"
                    >
                      <PixelIcon name="refresh" size={16} />
                    </ToolButton>
                  )}
                </div>

                <div className="pt-2 border-t border-[var(--border)] flex flex-col gap-1.5">
                  <span className="font-mono-tech text-[9px] uppercase tracking-wider text-[var(--text-muted)]">
                    Swap Block Slot
                  </span>
                  <div className="relative">
                    <input
                      type="text"
                      value={swapSearch}
                      onChange={(e) => setSwapSearch(e.target.value)}
                      placeholder="Filter block textures..."
                      className="w-full h-6 px-2 text-[10px] bg-[var(--bg-elevated)] border border-[var(--border)] rounded-[2px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none focus:border-[var(--accent)]"
                    />
                  </div>
                  <div className="max-h-40 overflow-y-auto border border-[var(--border)] bg-[var(--bg-panel)] divide-y divide-[var(--border)]/50">
                    {filteredSwapOptions.length === 0 ? (
                      <div className="p-2 text-[10px] text-[var(--text-muted)]">
                        {availableBlockTextures.length === 0
                          ? 'No block textures loaded.'
                          : 'No matching block textures.'}
                      </div>
                    ) : (
                      filteredSwapOptions.map((texPath) => {
                        const shortName = texPath
                          .replace('assets/minecraft/textures/block/', '')
                          .replace(/\.png$/i, '');
                        const isActive = selectedPlacement.blockId === texPath || selectedPlacement.blockId === shortName;
                        return (
                          <button
                            key={texPath}
                            type="button"
                            onClick={() =>
                              setSlotSwaps((prev) => ({
                                ...prev,
                                [selectedPlacement.slotId]: texPath,
                              }))
                            }
                            className={`w-full px-2 py-1 text-left font-mono-tech text-[10px] truncate cursor-pointer ${
                              isActive
                                ? 'bg-[var(--accent-muted)] text-[var(--accent)]'
                                : 'text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]'
                            }`}
                          >
                            {shortName}
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>
              </div>
            )}
          </section>
        </aside>
      </div>
    </div>
  );
};
