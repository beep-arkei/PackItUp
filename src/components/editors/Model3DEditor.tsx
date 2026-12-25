import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { useProject } from '../../state/ProjectContext';
import { RotaryDial } from '../ui/RotaryDial';
import { PrecisionSlider } from '../ui/PrecisionSlider';
import { ToolButton } from '../ui/ToolButton';
import { PixelIcon } from '../ui/PixelIcon';
import { EmptyState } from '../ui/EmptyState';

type DisplaySlot =
  | 'firstperson_righthand'
  | 'firstperson_lefthand'
  | 'thirdperson_righthand'
  | 'thirdperson_lefthand'
  | 'gui'
  | 'ground'
  | 'fixed';

const DISPLAY_SLOTS: { id: DisplaySlot; label: string }[] = [
  { id: 'firstperson_righthand', label: '1st Person R' },
  { id: 'firstperson_lefthand', label: '1st Person L' },
  { id: 'thirdperson_righthand', label: '3rd Person R' },
  { id: 'thirdperson_lefthand', label: '3rd Person L' },
  { id: 'gui', label: 'GUI' },
  { id: 'ground', label: 'Ground' },
  { id: 'fixed', label: 'Item Frame' },
];

const PARENT_PRESETS = [
  'minecraft:block/cube_all',
  'minecraft:block/cube_column',
  'minecraft:block/cube_bottom_top',
  'minecraft:block/orientable',
  'minecraft:block/cross',
  'minecraft:item/generated',
  'minecraft:item/handheld',
];

interface ModelElement {
  from: [number, number, number];
  to: [number, number, number];
  faces?: Record<string, { texture?: string }>;
}

interface DisplayTransform {
  rotation?: [number, number, number];
  translation?: [number, number, number];
  scale?: [number, number, number];
}

interface MinecraftModelJson {
  parent?: string;
  textures?: Record<string, string>;
  elements?: ModelElement[];
  display?: Partial<Record<DisplaySlot, DisplayTransform>>;
}

function textureRefToPath(ref: string): string {
  const clean = ref.replace(/^minecraft:/, '');
  return `assets/minecraft/textures/${clean}.png`;
}

export const Model3DEditor: React.FC<{ path: string }> = ({ path }) => {
  const { assets, readAssetData, saveAssetEdit, pushToast } = useProject();
  const [model, setModel] = useState<MinecraftModelJson>({});
  const [rawMode, setRawMode] = useState(false);
  const [rawText, setRawText] = useState('{}');
  const [slot, setSlot] = useState<DisplaySlot>('gui');
  const [lightAngle, setLightAngle] = useState(45);
  const [missing, setMissing] = useState(false);
  const [unresolvedCount, setUnresolvedCount] = useState(0);

  const mountRef = useRef<HTMLDivElement>(null);
  const groupRef = useRef<THREE.Group | null>(null);
  const lightRef = useRef<THREE.DirectionalLight | null>(null);
  const rotRef = useRef({ x: 0.4, y: 0.7 });
  const dragRef = useRef<{ x: number; y: number } | null>(null);

  const availableTextureRefs = useMemo(
    () =>
      assets
        .filter((a) => a.tags.mediaType === 'texture' && a.path.includes('/textures/'))
        .map((a) => a.path.replace(/^assets\/minecraft\/textures\//, '').replace(/\.png$/i, '')),
    [assets]
  );

  useEffect(() => {
    void readAssetData(path).then((bin) => {
      if (!bin) {
        setMissing(true);
        return;
      }
      const text = new TextDecoder().decode(bin.data);
      setRawText(text);
      try {
        setModel(JSON.parse(text) as MinecraftModelJson);
      } catch {
        setRawMode(true);
      }
    });
  }, [path, readAssetData]);

  // Build Three.js scene from model cuboids (strictly real textures; wireframe if unresolved)
  useEffect(() => {
    const container = mountRef.current;
    if (!container || rawMode) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0e0e10);
    const w = container.clientWidth || 400;
    const h = container.clientHeight || 360;
    const camera = new THREE.PerspectiveCamera(42, w / h, 0.1, 100);
    camera.position.set(0, 0, 3.2);

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(w, h);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    scene.add(new THREE.AmbientLight(0xffffff, 0.7));
    const dir = new THREE.DirectionalLight(0xffffff, 0.85);
    const rad = (lightAngle * Math.PI) / 180;
    dir.position.set(Math.cos(rad) * 4, 3, Math.sin(rad) * 4);
    scene.add(dir);
    lightRef.current = dir;

    const grid = new THREE.GridHelper(4, 16, 0x3f3f46, 0x222226);
    grid.position.y = -0.85;
    scene.add(grid);

    const group = new THREE.Group();
    group.rotation.set(rotRef.current.x, rotRef.current.y, 0);
    scene.add(group);
    groupRef.current = group;

    let disposed = false;
    const textures: THREE.Texture[] = [];
    const geos: THREE.BufferGeometry[] = [];
    const mats: THREE.Material[] = [];

    const loadTex = async (ref: string | undefined): Promise<THREE.Texture | null> => {
      if (!ref) return null;
      let resolved = ref;
      if (resolved.startsWith('#')) {
        const key = resolved.slice(1);
        resolved = model.textures?.[key] ?? '';
        if (resolved.startsWith('#')) resolved = model.textures?.[resolved.slice(1)] ?? '';
      }
      if (!resolved || resolved.startsWith('#')) return null;
      const bin = await readAssetData(textureRefToPath(resolved));
      if (!bin || disposed) return null;
      const url = URL.createObjectURL(new Blob([bin.data], { type: 'image/png' }));
      try {
        const img = new Image();
        await new Promise<void>((res, rej) => {
          img.onload = () => res();
          img.onerror = () => rej();
          img.src = url;
        });
        if (disposed) return null;
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth || 16;
        canvas.height = img.naturalHeight || 16;
        canvas.getContext('2d')!.drawImage(img, 0, 0);
        const tex = new THREE.CanvasTexture(canvas);
        tex.magFilter = THREE.NearestFilter;
        tex.minFilter = THREE.NearestFilter;
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.needsUpdate = true;
        textures.push(tex);
        return tex;
      } catch {
        return null;
      } finally {
        URL.revokeObjectURL(url);
      }
    };

    const populate = async () => {
      const elements: ModelElement[] =
        model.elements && model.elements.length > 0
          ? model.elements
          : [
              {
                from: [0, 0, 0],
                to: [16, 16, 16],
                faces: {
                  north: { texture: Object.keys(model.textures ?? {})[0] ? `#${Object.keys(model.textures ?? {})[0]}` : undefined },
                },
              },
            ];

      let missingTex = 0;
      const texCache = new Map<string, THREE.Texture | null>();
      const getCachedTex = async (ref?: string) => {
        if (!ref) return null;
        if (texCache.has(ref)) return texCache.get(ref)!;
        const t = await loadTex(ref);
        texCache.set(ref, t);
        return t;
      };

      const defaultTexRef = Object.values(model.textures ?? {})[0];
      const defaultTex = await getCachedTex(defaultTexRef);

      for (const el of elements) {
        const sx = Math.max(0.02, (el.to[0] - el.from[0]) / 16);
        const sy = Math.max(0.02, (el.to[1] - el.from[1]) / 16);
        const sz = Math.max(0.02, (el.to[2] - el.from[2]) / 16);
        const cx = ((el.from[0] + el.to[0]) / 2 - 8) / 16;
        const cy = ((el.from[1] + el.to[1]) / 2 - 8) / 16;
        const cz = ((el.from[2] + el.to[2]) / 2 - 8) / 16;

        const geo = new THREE.BoxGeometry(sx, sy, sz);
        geos.push(geo);

        const faceKeys = ['east', 'west', 'up', 'down', 'south', 'north'];
        const faceMats: THREE.Material[] = [];
        for (const fk of faceKeys) {
          const ref = el.faces?.[fk]?.texture ?? defaultTexRef;
          const tex = ref ? await getCachedTex(ref) : defaultTex;
          if (tex) {
            const m = new THREE.MeshLambertMaterial({ map: tex, transparent: true });
            mats.push(m);
            faceMats.push(m);
          } else {
            missingTex++;
            const m = new THREE.MeshBasicMaterial({ color: 0x3f3f46, wireframe: true });
            mats.push(m);
            faceMats.push(m);
          }
        }
        const mesh = new THREE.Mesh(geo, faceMats);
        mesh.position.set(cx, cy, cz);
        group.add(mesh);
      }

      if (!disposed) setUnresolvedCount(missingTex);
    };

    void populate();

    let raf = 0;
    const tick = () => {
      if (disposed) return;
      raf = requestAnimationFrame(tick);
      renderer.render(scene, camera);
    };
    tick();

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
      cancelAnimationFrame(raf);
      ro.disconnect();
      textures.forEach((t) => t.dispose());
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
      renderer.dispose();
    };
  }, [model, rawMode, readAssetData]);

  useEffect(() => {
    if (!lightRef.current) return;
    const rad = (lightAngle * Math.PI) / 180;
    lightRef.current.position.set(Math.cos(rad) * 4, 3, Math.sin(rad) * 4);
  }, [lightAngle]);

  const currentTransform: Required<DisplayTransform> = {
    rotation: model.display?.[slot]?.rotation ?? [0, 0, 0],
    translation: model.display?.[slot]?.translation ?? [0, 0, 0],
    scale: model.display?.[slot]?.scale ?? [1, 1, 1],
  };

  const updateTransform = (field: keyof DisplayTransform, axis: 0 | 1 | 2, val: number) => {
    const arr: [number, number, number] = [...currentTransform[field]];
    arr[axis] = val;
    setModel((prev) => ({
      ...prev,
      display: {
        ...prev.display,
        [slot]: {
          ...currentTransform,
          [field]: arr,
        },
      },
    }));
  };

  const handleSave = async () => {
    const out = rawMode ? rawText : JSON.stringify(model, null, 2);
    try {
      JSON.parse(out);
    } catch {
      pushToast('Invalid JSON syntax.', 'error');
      return;
    }
    await saveAssetEdit(path, out, { mimeType: 'application/json' });
    setRawText(out);
    pushToast(`Saved ${path.split('/').pop()}.`, 'success');
  };

  if (missing) {
    return (
      <EmptyState
        title="Model JSON not loaded"
        message={`No model file found at ${path}.`}
      />
    );
  }

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-[var(--bg-app)]">
      <div className="h-9 px-2.5 shrink-0 flex items-center justify-between bg-[var(--bg-panel)] border-b border-[var(--border)]">
        <span className="font-mono-tech text-[11px] text-[var(--text-secondary)] truncate">
          {path}
        </span>
        <div className="flex items-center gap-1.5">
          <ToolButton
            size="xs"
            active={rawMode}
            onClick={() => {
              if (!rawMode) setRawText(JSON.stringify(model, null, 2));
              else {
                try {
                  setModel(JSON.parse(rawText));
                } catch {
                  pushToast('Fix JSON syntax first.', 'error');
                  return;
                }
              }
              setRawMode((v) => !v);
            }}
          >
            <PixelIcon name="code" size={16} />
            Raw JSON
          </ToolButton>
          <ToolButton size="xs" variant="primary" onClick={() => void handleSave()}>
            <PixelIcon name="save" size={16} />
            Save
          </ToolButton>
        </div>
      </div>

      {rawMode ? (
        <textarea
          value={rawText}
          onChange={(e) => setRawText(e.target.value)}
          spellCheck={false}
          className="flex-1 w-full p-3 font-mono-tech text-xs bg-[var(--bg-canvas)] text-[var(--text-primary)] outline-none resize-none"
        />
      ) : (
        <div className="flex-1 min-h-0 flex">
          {/* Three.js Viewport */}
          <div className="flex-1 min-w-0 relative bg-[#0e0e10]">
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
              onPointerUp={() => { dragRef.current = null; }}
              className="w-full h-full cursor-grab active:cursor-grabbing"
            />
            {unresolvedCount > 0 && (
              <div className="absolute bottom-2 left-2 px-2 py-1 bg-[var(--bg-panel)] border border-[var(--border-strong)] font-mono-tech text-[10px] text-[var(--warning)]">
                {unresolvedCount} face texture(s) unresolved — wireframe shown (no placeholder textures).
              </div>
            )}
            <div className="absolute top-2 right-2 p-2 bg-[var(--bg-panel)] border border-[var(--border)]">
              <RotaryDial
                label="Light"
                value={lightAngle}
                min={0}
                max={360}
                defaultValue={45}
                unit="°"
                size={42}
                onChange={setLightAngle}
              />
            </div>
          </div>

          {/* Inspector Sidebar */}
          <aside className="w-[290px] shrink-0 h-full overflow-auto bg-[var(--bg-panel)] border-l border-[var(--border)] p-3 flex flex-col gap-4 divide-y divide-[var(--border)]">
            <div className="flex flex-col gap-2">
              <span className="inspector-heading">Parent Preset</span>
              <select
                value={model.parent ?? ''}
                onChange={(e) => setModel((prev) => ({ ...prev, parent: e.target.value || undefined }))}
                className="h-7 px-2 font-mono-tech text-[11px] bg-[var(--bg-elevated)] border border-[var(--border)] rounded-[2px]"
              >
                <option value="">None (custom elements)</option>
                {PARENT_PRESETS.map((p) => (
                  <option key={p} value={p}>{p}</option>
                ))}
              </select>
            </div>

            {/* Texture Slot Mapper */}
            <div className="pt-3 flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <span className="inspector-heading">Texture Slots</span>
                <ToolButton
                  size="xs"
                  onClick={() => {
                    const key = `tex${Object.keys(model.textures ?? {}).length}`;
                    setModel((prev) => ({
                      ...prev,
                      textures: { ...prev.textures, [key]: availableTextureRefs[0] ?? 'block/stone' },
                    }));
                  }}
                >
                  <PixelIcon name="plus" size={16} />
                </ToolButton>
              </div>
              {Object.entries(model.textures ?? {}).map(([key, val]) => (
                <div key={key} className="flex items-center gap-1.5">
                  <span className="font-mono-tech text-[10px] text-[var(--accent)] w-14 truncate">#{key}</span>
                  <input
                    list="packitup-tex-refs"
                    value={val}
                    onChange={(e) =>
                      setModel((prev) => ({
                        ...prev,
                        textures: { ...prev.textures, [key]: e.target.value },
                      }))
                    }
                    className="flex-1 min-w-0 h-6 px-1.5 font-mono-tech text-[10px] bg-[var(--bg-canvas)] border border-[var(--border)] rounded-[2px]"
                  />
                </div>
              ))}
              <datalist id="packitup-tex-refs">
                {availableTextureRefs.slice(0, 500).map((r) => (
                  <option key={r} value={r} />
                ))}
              </datalist>
            </div>

            {/* Display Transform Sliders */}
            <div className="pt-3 flex flex-col gap-2">
              <span className="inspector-heading">Display Transform</span>
              <div className="flex flex-wrap gap-1">
                {DISPLAY_SLOTS.map((ds) => (
                  <ToolButton
                    key={ds.id}
                    size="xs"
                    active={slot === ds.id}
                    onClick={() => setSlot(ds.id)}
                  >
                    {ds.label}
                  </ToolButton>
                ))}
              </div>
              <div className="flex flex-col gap-1 mt-1">
                <span className="text-[10px] font-mono-tech text-[var(--text-muted)]">ROTATION (°)</span>
                <PrecisionSlider label="X" value={currentTransform.rotation[0]} min={-180} max={180} labelWidth="w-4" onChange={(v) => updateTransform('rotation', 0, v)} />
                <PrecisionSlider label="Y" value={currentTransform.rotation[1]} min={-180} max={180} labelWidth="w-4" onChange={(v) => updateTransform('rotation', 1, v)} />
                <PrecisionSlider label="Z" value={currentTransform.rotation[2]} min={-180} max={180} labelWidth="w-4" onChange={(v) => updateTransform('rotation', 2, v)} />
              </div>
              <div className="flex flex-col gap-1">
                <span className="text-[10px] font-mono-tech text-[var(--text-muted)]">POSITION</span>
                <PrecisionSlider label="X" value={currentTransform.translation[0]} min={-80} max={80} step={0.5} labelWidth="w-4" onChange={(v) => updateTransform('translation', 0, v)} />
                <PrecisionSlider label="Y" value={currentTransform.translation[1]} min={-80} max={80} step={0.5} labelWidth="w-4" onChange={(v) => updateTransform('translation', 1, v)} />
                <PrecisionSlider label="Z" value={currentTransform.translation[2]} min={-80} max={80} step={0.5} labelWidth="w-4" onChange={(v) => updateTransform('translation', 2, v)} />
              </div>
              <div className="flex flex-col gap-1">
                <span className="text-[10px] font-mono-tech text-[var(--text-muted)]">SCALE</span>
                <PrecisionSlider label="X" value={currentTransform.scale[0]} min={0} max={4} step={0.05} labelWidth="w-4" onChange={(v) => updateTransform('scale', 0, v)} />
                <PrecisionSlider label="Y" value={currentTransform.scale[1]} min={0} max={4} step={0.05} labelWidth="w-4" onChange={(v) => updateTransform('scale', 1, v)} />
                <PrecisionSlider label="Z" value={currentTransform.scale[2]} min={0} max={4} step={0.05} labelWidth="w-4" onChange={(v) => updateTransform('scale', 2, v)} />
              </div>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
};
