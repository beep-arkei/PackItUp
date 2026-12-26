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
  resolveModelChain,
  type MinecraftModelJson,
} from '../../../core/minecraftModelResolver';
import { buildExtrudedItemLayer, buildThreeModelGroup } from '../../../core/threeModelBuilder';
import { RotaryDial } from '../../ui/RotaryDial';
import { ToolButton } from '../../ui/ToolButton';
import { EntityRigPicker } from './EntityRigPicker';

type PreviewMeshMode = 'block' | 'item' | 'entity';

interface Texture3DPreviewProps {
  texturePath: string;
  liveCanvas: HTMLCanvasElement | null;
  resolveSiblingTexture: (path: string) => Promise<HTMLCanvasElement | null>;
}

function makePixelTexture(canvas: HTMLCanvasElement): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

export const Texture3DPreview: React.FC<Texture3DPreviewProps> = ({
  texturePath,
  liveCanvas,
  resolveSiblingTexture,
}) => {
  const { readAssetData } = useProject();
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
  const [lightAngle, setLightAngle] = useState(45);
  const lightRef = useRef<THREE.DirectionalLight | null>(null);
  const groupRef = useRef<THREE.Group | null>(null);
  const rotRef = useRef({ x: 0.36, y: 0.65 });
  const dragRef = useRef<{ x: number; y: number } | null>(null);
  const ctrlSplit = useResizableSplit({
    initial: 204,
    min: 168,
    max: 380,
    axis: 'x',
    invert: true,
    storageKey: 'packitup:split:tex-3d-ctrl',
  });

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
    const container = mountRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0e0e10);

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

    const ambient = new THREE.AmbientLight(0xffffff, 0.78);
    scene.add(ambient);

    const dir = new THREE.DirectionalLight(0xffffff, 0.85);
    const rad = (lightAngle * Math.PI) / 180;
    dir.position.set(Math.cos(rad) * 4, 3, Math.sin(rad) * 4);
    scene.add(dir);
    lightRef.current = dir;

    const group = new THREE.Group();
    group.rotation.set(rotRef.current.x, rotRef.current.y, 0);
    scene.add(group);
    groupRef.current = group;

    let disposed = false;
    const disposableTextures: THREE.Texture[] = [];
    const disposableGeometries: THREE.BufferGeometry[] = [];
    const disposableMaterials: THREE.Material[] = [];
    let builtModelDispose: (() => void) | null = null;

    const buildMesh = async () => {
      if (!liveCanvas || disposed) return;

      if (mode === 'block') {
        // Attempt matching real block model JSON first (supports stairs, slabs, fences, torches, etc.)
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
              builtModelDispose = built.dispose;
              built.group.scale.setScalar(1.35);
              group.add(built.group);
              return;
            }
          }
        }

        if (disposed) return;

        // Fallback: standard cube with sibling _top/_bottom/_side lookup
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
        group.add(new THREE.Mesh(geo, mats));
      } else if (mode === 'entity') {
        const tex = makePixelTexture(liveCanvas);
        disposableTextures.push(tex);
        const rig = buildEntityRigGroup(rigId, tex, liveCanvas.width, liveCanvas.height);
        disposableGeometries.push(...rig.geometries);
        disposableMaterials.push(...rig.materials);
        group.add(rig.group);
      } else {
        const { mesh, texture, geometry, material } = buildExtrudedItemLayer(liveCanvas, 0);
        mesh.scale.setScalar(1.65);
        disposableTextures.push(texture);
        disposableGeometries.push(geometry);
        disposableMaterials.push(material);
        group.add(mesh);
      }
    };

    void buildMesh();

    let rafId = 0;
    const renderLoop = () => {
      if (disposed) return;
      rafId = requestAnimationFrame(renderLoop);
      renderer.render(scene, camera);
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
      builtModelDispose?.();
      disposableTextures.forEach((t) => t.dispose());
      disposableGeometries.forEach((g) => g.dispose());
      disposableMaterials.forEach((m) => m.dispose());
      renderer.dispose();
    };
  }, [liveCanvas, mode, rigId, texturePath, resolveSiblingTexture, readAssetData]);

  useEffect(() => {
    if (!lightRef.current) return;
    const rad = (lightAngle * Math.PI) / 180;
    lightRef.current.position.set(Math.cos(rad) * 4, 3, Math.sin(rad) * 4);
  }, [lightAngle]);

  return (
    <div className="flex-1 h-full min-h-[140px] flex bg-[var(--bg-panel)]">
      <div
        ref={mountRef}
        onPointerDown={(e) => {
          dragRef.current = { x: e.clientX, y: e.clientY };
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (!dragRef.current || !groupRef.current) return;
          const dx = e.clientX - dragRef.current.x;
          const dy = e.clientY - dragRef.current.y;
          dragRef.current = { x: e.clientX, y: e.clientY };
          rotRef.current.y += dx * 0.012;
          rotRef.current.x = Math.max(-1.4, Math.min(1.4, rotRef.current.x + dy * 0.012));
          groupRef.current.rotation.set(rotRef.current.x, rotRef.current.y, 0);
        }}
        onPointerUp={() => {
          dragRef.current = null;
        }}
        className="flex-1 min-w-0 cursor-grab active:cursor-grabbing bg-[#0e0e10]"
      />
      <div
        onPointerDown={ctrlSplit.handlePointerDown}
        data-dragging={ctrlSplit.dragging}
        className="dock-splitter-col"
      />
      <div
        style={{ width: ctrlSplit.size }}
        className="shrink-0 p-2.5 border-l border-[var(--border)] flex flex-col items-center justify-between gap-2 overflow-y-auto"
      >
        <div className="flex flex-col gap-1 w-full">
          <span className="inspector-heading">3D Mesh</span>
          {(['block', 'item', 'entity'] as PreviewMeshMode[]).map((m) => (
            <ToolButton
              key={m}
              size="xs"
              active={mode === m}
              onClick={() => setMode(m)}
              className="w-full capitalize"
            >
              {m}
            </ToolButton>
          ))}
          {mode === 'entity' && (
            <div className="mt-1">
              <EntityRigPicker
                value={rigId}
                detectedId={detectedRigId}
                onChange={setRigId}
              />
            </div>
          )}
        </div>
        <RotaryDial
          label="Light"
          value={lightAngle}
          min={0}
          max={360}
          defaultValue={45}
          unit="°"
          size={40}
          onChange={setLightAngle}
        />
      </div>
    </div>
  );
};
