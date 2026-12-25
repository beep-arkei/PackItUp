import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RotaryDial } from '../../ui/RotaryDial';
import { ToolButton } from '../../ui/ToolButton';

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
  const mountRef = useRef<HTMLDivElement>(null);
  const [mode, setMode] = useState<PreviewMeshMode>(() =>
    texturePath.includes('/item/')
      ? 'item'
      : texturePath.includes('/entity/')
        ? 'entity'
        : 'block'
  );
  const [lightAngle, setLightAngle] = useState(45);
  const lightRef = useRef<THREE.DirectionalLight | null>(null);
  const groupRef = useRef<THREE.Group | null>(null);
  const rotRef = useRef({ x: 0.42, y: 0.72 });
  const dragRef = useRef<{ x: number; y: number } | null>(null);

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

    const ambient = new THREE.AmbientLight(0xffffff, 0.72);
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

    const buildMesh = async () => {
      if (!liveCanvas || disposed) return;

      if (mode === 'block') {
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
          const m = new THREE.MeshLambertMaterial({ map: t, transparent: true });
          disposableMaterials.push(m);
          return m;
        });

        const geo = new THREE.BoxGeometry(1.4, 1.4, 1.4);
        disposableGeometries.push(geo);
        group.add(new THREE.Mesh(geo, mats));
      } else if (mode === 'entity') {
        const tex = makePixelTexture(liveCanvas);
        disposableTextures.push(tex);
        const geo = new THREE.BoxGeometry(1.2, 1.6, 0.9);
        const mat = new THREE.MeshLambertMaterial({ map: tex, transparent: true });
        disposableGeometries.push(geo);
        disposableMaterials.push(mat);
        group.add(new THREE.Mesh(geo, mat));
      } else {
        // Extruded 3D voxel item from real opaque pixels
        const iw = Math.min(32, liveCanvas.width);
        const ih = Math.min(32, liveCanvas.height);
        const sample = document.createElement('canvas');
        sample.width = iw;
        sample.height = ih;
        const sctx = sample.getContext('2d')!;
        sctx.imageSmoothingEnabled = false;
        sctx.drawImage(liveCanvas, 0, 0, iw, ih);
        const data = sctx.getImageData(0, 0, iw, ih).data;

        const voxSize = 1.6 / Math.max(iw, ih);
        const boxGeo = new THREE.BoxGeometry(voxSize, voxSize, voxSize);
        disposableGeometries.push(boxGeo);
        const mat = new THREE.MeshLambertMaterial({ color: 0xffffff });
        disposableMaterials.push(mat);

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
              0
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
        group.add(inst);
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
        renderer.setSize(nw, nh);
      }
    });
    ro.observe(container);

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      ro.disconnect();
      disposableTextures.forEach((t) => t.dispose());
      disposableGeometries.forEach((g) => g.dispose());
      disposableMaterials.forEach((m) => m.dispose());
      renderer.dispose();
    };
  }, [liveCanvas, mode, texturePath, resolveSiblingTexture]);

  useEffect(() => {
    if (!lightRef.current) return;
    const rad = (lightAngle * Math.PI) / 180;
    lightRef.current.position.set(Math.cos(rad) * 4, 3, Math.sin(rad) * 4);
  }, [lightAngle]);

  return (
    <div className="h-[230px] shrink-0 flex bg-[var(--bg-panel)] border-t border-[var(--border)]">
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
      <div className="w-[150px] shrink-0 p-3 border-l border-[var(--border)] flex flex-col items-center justify-between gap-2">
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
        </div>
        <RotaryDial
          label="Light"
          value={lightAngle}
          min={0}
          max={360}
          defaultValue={45}
          unit="°"
          size={44}
          onChange={setLightAngle}
        />
      </div>
    </div>
  );
};
