import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { buildEntityRigGroup, detectEntityRig } from '../../../core/entityRigs';
import { buildExtrudedItemLayer } from '../../../core/threeModelBuilder';
import { ToolButton } from '../../ui/ToolButton';
import { PixelIcon } from '../../ui/PixelIcon';

interface Emissive3DPreviewProps {
  assetPath: string;
  baseCanvas: HTMLCanvasElement | null;
  emissiveCanvas: HTMLCanvasElement | null;
}

function makePixelTex(canvas: HTMLCanvasElement): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

export const Emissive3DPreview: React.FC<Emissive3DPreviewProps> = ({
  assetPath,
  baseCanvas,
  emissiveCanvas,
}) => {
  const mountRef = useRef<HTMLDivElement>(null);
  const [ambientPct, setAmbientPct] = useState(6);
  const rotRef = useRef({ x: 0.35, y: 0.65 });
  const dragRef = useRef<{ x: number; y: number } | null>(null);
  const groupRef = useRef<THREE.Group | null>(null);
  const ambientRef = useRef<THREE.AmbientLight | null>(null);
  const dirRef = useRef<THREE.DirectionalLight | null>(null);

  useEffect(() => {
    const a = Math.max(0, Math.min(1, ambientPct / 100));
    if (ambientRef.current) ambientRef.current.intensity = a * 1.1;
    if (dirRef.current) dirRef.current.intensity = a * 0.85;
  }, [ambientPct]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x050507);

    const w = container.clientWidth || 240;
    const h = container.clientHeight || 220;
    const camera = new THREE.PerspectiveCamera(42, w / h, 0.1, 100);
    camera.position.set(0, 0, 3.2);

    const renderer = new THREE.WebGLRenderer({ antialias: false });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(w, h);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const a = Math.max(0, Math.min(1, ambientPct / 100));
    const ambient = new THREE.AmbientLight(0xffffff, a * 1.1);
    scene.add(ambient);
    ambientRef.current = ambient;

    const dir = new THREE.DirectionalLight(0xffffff, a * 0.85);
    dir.position.set(2.5, 3, 2.8);
    scene.add(dir);
    dirRef.current = dir;

    const group = new THREE.Group();
    group.rotation.set(rotRef.current.x, rotRef.current.y, 0);
    scene.add(group);
    groupRef.current = group;

    const geos: THREE.BufferGeometry[] = [];
    const mats: THREE.Material[] = [];
    const texs: THREE.Texture[] = [];

    const lower = assetPath.toLowerCase();
    const isItem = lower.includes('/item/');
    const isEntity = lower.includes('/entity/');

    if (baseCanvas) {
      const baseTex = makePixelTex(baseCanvas);
      texs.push(baseTex);
      const emTex = emissiveCanvas ? makePixelTex(emissiveCanvas) : null;
      if (emTex) texs.push(emTex);

      if (isEntity) {
        const rigId = detectEntityRig(assetPath, baseCanvas.width, baseCanvas.height);
        const baseRig = buildEntityRigGroup(rigId, baseTex, baseCanvas.width, baseCanvas.height);
        geos.push(...baseRig.geometries);
        mats.push(...baseRig.materials);
        group.add(baseRig.group);

        if (emTex) {
          const emRig = buildEntityRigGroup(rigId, emTex, emissiveCanvas!.width, emissiveCanvas!.height);
          const unlitMat = new THREE.MeshBasicMaterial({
            map: emTex,
            transparent: true,
            alphaTest: 0.05,
            side: THREE.DoubleSide,
            polygonOffset: true,
            polygonOffsetFactor: -2,
            polygonOffsetUnits: -2,
          });
          mats.push(unlitMat);
          emRig.group.traverse((child) => {
            if (child instanceof THREE.Mesh) {
              child.material = unlitMat;
            }
          });
          emRig.group.scale.setScalar(1.008);
          geos.push(...emRig.geometries);
          mats.push(...emRig.materials);
          group.add(emRig.group);
        }
      } else if (isItem) {
        const baseItem = buildExtrudedItemLayer(baseCanvas, 0);
        baseItem.mesh.scale.setScalar(1.65);
        geos.push(baseItem.geometry);
        mats.push(baseItem.material);
        texs.push(baseItem.texture);
        group.add(baseItem.mesh);

        if (emissiveCanvas) {
          const emItem = buildExtrudedItemLayer(emissiveCanvas, 0);
          const unlitMat = new THREE.MeshBasicMaterial({
            map: emItem.texture,
            transparent: true,
            alphaTest: 0.05,
            polygonOffset: true,
            polygonOffsetFactor: -2,
            polygonOffsetUnits: -2,
          });
          emItem.mesh.material = unlitMat;
          emItem.mesh.scale.setScalar(1.665);
          geos.push(emItem.geometry);
          mats.push(emItem.material, unlitMat);
          texs.push(emItem.texture);
          group.add(emItem.mesh);
        }
      } else {
        const baseGeo = new THREE.BoxGeometry(1.42, 1.42, 1.42);
        const baseMat = new THREE.MeshLambertMaterial({
          map: baseTex,
          transparent: true,
          alphaTest: 0.1,
        });
        geos.push(baseGeo);
        mats.push(baseMat);
        group.add(new THREE.Mesh(baseGeo, baseMat));

        if (emTex) {
          const emGeo = new THREE.BoxGeometry(1.432, 1.432, 1.432);
          const emMat = new THREE.MeshBasicMaterial({
            map: emTex,
            transparent: true,
            alphaTest: 0.05,
            polygonOffset: true,
            polygonOffsetFactor: -2,
            polygonOffsetUnits: -2,
          });
          geos.push(emGeo);
          mats.push(emMat);
          group.add(new THREE.Mesh(emGeo, emMat));
        }
      }
    }

    let rafId = 0;
    let disposed = false;
    const loop = () => {
      if (disposed) return;
      rafId = requestAnimationFrame(loop);
      renderer.render(scene, camera);
    };
    loop();

    const ro = new ResizeObserver(() => {
      if (disposed || !container) return;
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
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
      texs.forEach((t) => t.dispose());
      renderer.dispose();
    };
  }, [assetPath, baseCanvas, emissiveCanvas]);

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-[#050507] border border-[var(--border)]">
      <div className="px-2 py-1.5 bg-[var(--bg-panel)] border-b border-[var(--border)] flex items-center justify-between gap-2">
        <span className="inspector-heading">Pitch-Black Glow Preview</span>
        <ToolButton
          size="xs"
          onClick={() => {
            rotRef.current = { x: 0.35, y: 0.65 };
            groupRef.current?.rotation.set(0.35, 0.65, 0);
          }}
          title="Reset rotation"
        >
          <PixelIcon name="refresh" size={16} />
        </ToolButton>
      </div>

      <div
        ref={mountRef}
        onPointerDown={(e) => {
          dragRef.current = { x: e.clientX, y: e.clientY };
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (!dragRef.current) return;
          const dx = e.clientX - dragRef.current.x;
          const dy = e.clientY - dragRef.current.y;
          dragRef.current = { x: e.clientX, y: e.clientY };
          rotRef.current.y += dx * 0.012;
          rotRef.current.x = Math.max(-1.4, Math.min(1.4, rotRef.current.x + dy * 0.012));
          groupRef.current?.rotation.set(rotRef.current.x, rotRef.current.y, 0);
        }}
        onPointerUp={() => {
          dragRef.current = null;
        }}
        onPointerCancel={() => {
          dragRef.current = null;
        }}
        className="flex-1 min-h-[180px] cursor-grab active:cursor-grabbing"
      />

      <div className="px-2.5 py-2 bg-[var(--bg-panel)] border-t border-[var(--border)] flex items-center gap-2">
        <span className="font-mono-tech text-[9px] text-[var(--text-muted)] shrink-0">
          AMBIENT
        </span>
        <input
          type="range"
          min={0}
          max={100}
          value={ambientPct}
          onChange={(e) => setAmbientPct(Number(e.target.value))}
          className="studio-slider flex-1"
        />
        <span className="font-mono-tech text-[9px] text-[var(--text-secondary)] w-11 text-right">
          {ambientPct === 0 ? 'PITCH' : `${ambientPct}%`}
        </span>
      </div>
    </div>
  );
};
