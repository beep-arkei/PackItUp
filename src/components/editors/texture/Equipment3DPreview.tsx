import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useResizableSplit } from '../../../core/useResizableSplit';
import * as THREE from 'three';
import {
  buildEquipmentRig,
  detectEquipmentAsset,
  findArmorTrimOptions,
  findUvRegionAtPixel,
  getEquipmentSheetForKind,
  type EquipmentPieceVisibility,
  type EquipmentRigBuildResult,
  type UvRegionMeta,
} from '../../../core/equipmentRigs';
import { useProject } from '../../../state/ProjectContext';
import { RotaryDial } from '../../ui/RotaryDial';
import { ToolButton } from '../../ui/ToolButton';
import { PixelIcon } from '../../ui/PixelIcon';

interface Equipment3DPreviewProps {
  texturePath: string;
  liveCanvas: HTMLCanvasElement | null;
  hoveredPixel?: { x: number; y: number } | null;
  onHoverUvRegion?: (region: UvRegionMeta | null) => void;
  onRequestCanvasRefresh: () => void;
  onSwitchToGeneric3D?: () => void;
}

function makeNearestTexture(canvas: HTMLCanvasElement): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

async function decodeBufToCanvas(buf: ArrayBuffer): Promise<HTMLCanvasElement | null> {
  const url = URL.createObjectURL(new Blob([buf], { type: 'image/png' }));
  try {
    const img = new Image();
    await new Promise<void>((res, rej) => {
      img.onload = () => res();
      img.onerror = () => rej(new Error('decode failed'));
      img.src = url;
    });
    const c = document.createElement('canvas');
    c.width = img.naturalWidth || 64;
    c.height = img.naturalHeight || 32;
    c.getContext('2d')!.drawImage(img, 0, 0);
    return c;
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export const Equipment3DPreview: React.FC<Equipment3DPreviewProps> = ({
  texturePath,
  liveCanvas,
  hoveredPixel = null,
  onHoverUvRegion,
  onRequestCanvasRefresh,
  onSwitchToGeneric3D,
}) => {
  const { assets, readAssetData } = useProject();

  const detected = useMemo(() => detectEquipmentAsset(texturePath), [texturePath]);
  const activeSheet = detected ? getEquipmentSheetForKind(detected.kind) : 'layer1';
  const trimOptions = useMemo(() => findArmorTrimOptions(assets), [assets]);

  const [visible, setVisible] = useState<EquipmentPieceVisibility>(() => ({
    helmet: detected?.kind !== 'shield' && detected?.kind !== 'elytra',
    chestplate: detected?.kind !== 'shield' && detected?.kind !== 'elytra',
    leggings: detected?.kind !== 'shield' && detected?.kind !== 'elytra',
    boots: detected?.kind !== 'shield' && detected?.kind !== 'elytra',
    elytra: detected?.kind === 'elytra',
    shield: detected?.kind === 'shield',
  }));
  const [shieldSolo, setShieldSolo] = useState(detected?.kind === 'shield');
  const [elytraSpread, setElytraSpread] = useState(0.35);
  const [selectedTrimId, setSelectedTrimId] = useState<string>(() => {
    if (detected?.kind === 'armor-trim-layer-1' || detected?.kind === 'armor-trim-layer-2') {
      const m = texturePath.replace(/\\/g, '/').match(/\/trims\/models\/armor\/([^/]+)\.png$/i);
      if (m) return m[1].replace('_leggings', '');
    }
    return '';
  });
  const [poseMode, setPoseMode] = useState<'idle' | 'walking'>('idle');
  const [showWireframe, setShowWireframe] = useState(false);
  const [lightAngle, setLightAngle] = useState(40);
  const [hovered3DRegion, setHovered3DRegion] = useState<UvRegionMeta | null>(null);

  const mountRef = useRef<HTMLDivElement>(null);
  const rigRef = useRef<EquipmentRigBuildResult | null>(null);
  const groupRef = useRef<THREE.Group | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const lightRef = useRef<THREE.DirectionalLight | null>(null);
  const rotRef = useRef({ x: 0.18, y: 0.52 });
  const zoomRef = useRef(3.3);
  const dragRef = useRef<{ x: number; y: number } | null>(null);
  const ctrlSplit = useResizableSplit({
    initial: 268,
    min: 200,
    max: 480,
    axis: 'x',
    invert: true,
    storageKey: 'packitup:split:equip-3d',
  });
  const poseModeRef = useRef(poseMode);
  const showWireframeRef = useRef(showWireframe);
  const hoveredIdRef = useRef<string | null>(null);
  const onHoverRef = useRef(onHoverUvRegion);
  const elytraSpreadRef = useRef(elytraSpread);

  poseModeRef.current = poseMode;
  showWireframeRef.current = showWireframe;
  onHoverRef.current = onHoverUvRegion;
  elytraSpreadRef.current = elytraSpread;

  // Reset sensible defaults when switching texture
  useEffect(() => {
    if (!detected) return;
    if (detected.kind === 'shield') {
      setShieldSolo(true);
      setVisible((v) => ({ ...v, shield: true }));
    } else if (detected.kind === 'elytra') {
      setShieldSolo(false);
      setVisible((v) => ({ ...v, elytra: true }));
    } else {
      setShieldSolo(false);
      setVisible((v) => ({
        ...v,
        helmet: true,
        chestplate: true,
        leggings: true,
        boots: true,
      }));
    }
  }, [texturePath, detected?.kind]);

  // Apply wireframe + hover highlight styling without rebuilding geometry
  const syncWireframeVisuals = (activeRegionId: string | null) => {
    const rig = rigRef.current;
    if (!rig) return;
    for (const wf of rig.wireframes) {
      const isHit = activeRegionId !== null && wf.region.id === activeRegionId;
      wf.line.visible = showWireframeRef.current || isHit;
      wf.mat.color.setHex(isHit ? 0xd99b38 : 0x52525b);
      wf.mat.opacity = isHit ? 1.0 : 0.85;
    }
  };

  // Sync 2D canvas hover -> 3D highlight
  useEffect(() => {
    if (!hoveredPixel || !liveCanvas) {
      hoveredIdRef.current = hovered3DRegion?.id ?? null;
      syncWireframeVisuals(hoveredIdRef.current);
      return;
    }
    const region = findUvRegionAtPixel(
      activeSheet,
      hoveredPixel.x,
      hoveredPixel.y,
      liveCanvas.width,
      liveCanvas.height
    );
    hoveredIdRef.current = region?.id ?? null;
    syncWireframeVisuals(hoveredIdRef.current);
  }, [hoveredPixel, liveCanvas, activeSheet, hovered3DRegion]);

  useEffect(() => {
    syncWireframeVisuals(hoveredIdRef.current);
  }, [showWireframe]);

  // Update elytra wing spread live
  useEffect(() => {
    const rig = rigRef.current;
    if (!rig) return;
    const spread = Math.max(0, Math.min(1, elytraSpread));
    const pitch = 0.26 + spread * 0.45;
    const roll = 0.14 + spread * 1.1;
    const yaw = -0.08 - spread * 0.18;
    rig.animParts.leftWing.rotation.set(-pitch, yaw, roll);
    rig.animParts.rightWing.rotation.set(-pitch, -yaw, -roll);
  }, [elytraSpread]);

  // Update directional light angle
  useEffect(() => {
    if (!lightRef.current) return;
    const rad = (lightAngle * Math.PI) / 180;
    lightRef.current.position.set(Math.cos(rad) * 4, 2.8, Math.sin(rad) * 4);
  }, [lightAngle]);

  // Main Three.js scene + equipment loader
  useEffect(() => {
    const container = mountRef.current;
    if (!container || !detected) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0e0e10);

    const w = container.clientWidth || 360;
    const h = container.clientHeight || 260;
    const camera = new THREE.PerspectiveCamera(40, w / h, 0.1, 100);
    camera.position.set(0, 0, zoomRef.current);
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({ antialias: false });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(w, h);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const ambient = new THREE.AmbientLight(0xffffff, 0.82);
    scene.add(ambient);

    const dir = new THREE.DirectionalLight(0xffffff, 0.85);
    const rad = (lightAngle * Math.PI) / 180;
    dir.position.set(Math.cos(rad) * 4, 2.8, Math.sin(rad) * 4);
    scene.add(dir);
    lightRef.current = dir;

    const group = new THREE.Group();
    group.rotation.set(rotRef.current.x, rotRef.current.y, 0);
    scene.add(group);
    groupRef.current = group;

    let disposed = false;
    const disposableTextures: THREE.Texture[] = [];

    const loadTexFromPath = async (p?: string | null): Promise<THREE.CanvasTexture | null> => {
      if (!p) return null;
      const bin = await readAssetData(p);
      if (!bin || disposed) return null;
      const c = await decodeBufToCanvas(bin.data);
      if (!c || disposed) return null;
      const tex = makeNearestTexture(c);
      disposableTextures.push(tex);
      return tex;
    };

    const loadAll = async () => {
      const liveTex = liveCanvas ? makeNearestTexture(liveCanvas) : null;
      if (liveTex) disposableTextures.push(liveTex);

      const isTrim =
        detected.kind === 'armor-trim-layer-1' || detected.kind === 'armor-trim-layer-2';

      // Real sibling armor/elytra/shield paths (strictly zero fallback textures)
      const fallbackL1 = detected.isModern
        ? 'assets/minecraft/textures/entity/equipment/humanoid/iron.png'
        : 'assets/minecraft/textures/models/armor/iron_layer_1.png';
      const fallbackL2 = detected.isModern
        ? 'assets/minecraft/textures/entity/equipment/humanoid_leggings/iron.png'
        : 'assets/minecraft/textures/models/armor/iron_layer_2.png';
      const elytraCandidate =
        detected.elytraPath ??
        (assets.some((a) => a.path.toLowerCase() === 'assets/minecraft/textures/entity/equipment/wings/elytra.png')
          ? 'assets/minecraft/textures/entity/equipment/wings/elytra.png'
          : 'assets/minecraft/textures/entity/elytra.png');
      const shieldCandidate =
        detected.shieldPath ?? 'assets/minecraft/textures/entity/shield_base_nopattern.png';

      const selectedTrim = selectedTrimId
        ? trimOptions.find((t) => t.id === selectedTrimId) ?? null
        : null;

      const [l1Tex, l2Tex, t1Tex, t2Tex, eTex, sTex] = await Promise.all([
        detected.kind === 'armor-layer-1' && liveTex
          ? Promise.resolve(liveTex)
          : loadTexFromPath(isTrim ? fallbackL1 : detected.layer1Path ?? (visible.helmet || visible.chestplate || visible.boots ? fallbackL1 : null)),
        detected.kind === 'armor-layer-2' && liveTex
          ? Promise.resolve(liveTex)
          : loadTexFromPath(isTrim ? fallbackL2 : detected.layer2Path ?? (visible.leggings ? fallbackL2 : null)),
        detected.kind === 'armor-trim-layer-1' && liveTex
          ? Promise.resolve(liveTex)
          : loadTexFromPath(selectedTrim?.layer1Path ?? (isTrim ? detected.layer1Path : null)),
        detected.kind === 'armor-trim-layer-2' && liveTex
          ? Promise.resolve(liveTex)
          : loadTexFromPath(selectedTrim?.layer2Path ?? (isTrim ? detected.layer2Path : null)),
        detected.kind === 'elytra' && liveTex
          ? Promise.resolve(liveTex)
          : visible.elytra
            ? loadTexFromPath(elytraCandidate)
            : Promise.resolve(null),
        detected.kind === 'shield' && liveTex
          ? Promise.resolve(liveTex)
          : visible.shield
            ? loadTexFromPath(shieldCandidate)
            : Promise.resolve(null),
      ]);

      if (disposed) return;

      const rig = buildEquipmentRig({
        layer1Tex: l1Tex,
        layer2Tex: l2Tex,
        trimLayer1Tex: t1Tex,
        trimLayer2Tex: t2Tex,
        elytraTex: eTex,
        shieldTex: sTex,
        visible,
        shieldSolo,
        elytraSpread: elytraSpreadRef.current,
        showWireframe: showWireframeRef.current,
      });

      rigRef.current = rig;
      group.add(rig.root);
      syncWireframeVisuals(hoveredIdRef.current);
    };

    void loadAll();

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const clock = new THREE.Clock();
    let rafId = 0;

    const renderLoop = () => {
      if (disposed) return;
      rafId = requestAnimationFrame(renderLoop);
      const rig = rigRef.current;
      if (rig) {
        if (poseModeRef.current === 'walking' && !prefersReduced) {
          const t = clock.getElapsedTime() * 3.6;
          const swing = Math.sin(t) * 0.55;
          rig.animParts.rightLeg.rotation.x = swing;
          rig.animParts.leftLeg.rotation.x = -swing;
          rig.animParts.rightArm.rotation.x = -swing * 0.72;
          rig.animParts.leftArm.rotation.x = swing * 0.72;
          rig.animParts.head.rotation.y = Math.sin(t * 0.5) * 0.14;
        } else {
          rig.animParts.rightLeg.rotation.x = 0;
          rig.animParts.leftLeg.rotation.x = 0;
          rig.animParts.rightArm.rotation.x = 0;
          rig.animParts.leftArm.rotation.x = 0;
          rig.animParts.head.rotation.y = 0;
        }
      }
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
      rigRef.current?.dispose();
      rigRef.current = null;
      disposableTextures.forEach((t) => t.dispose());
      renderer.dispose();
    };
  }, [detected, liveCanvas, visible, shieldSolo, selectedTrimId, trimOptions, assets, readAssetData]);

  // Raycast 3D hover -> highlight + sync back to 2D canvas
  const handleViewportPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragRef.current && groupRef.current) {
      const dx = e.clientX - dragRef.current.x;
      const dy = e.clientY - dragRef.current.y;
      dragRef.current = { x: e.clientX, y: e.clientY };
      rotRef.current.y += dx * 0.012;
      rotRef.current.x = Math.max(-1.4, Math.min(1.4, rotRef.current.x + dy * 0.012));
      groupRef.current.rotation.set(rotRef.current.x, rotRef.current.y, 0);
      return;
    }

    const rig = rigRef.current;
    const cam = cameraRef.current;
    const el = mountRef.current;
    if (!rig || !cam || !el || rig.interactiveMeshes.length === 0) return;

    const rect = el.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      -((e.clientY - rect.top) / rect.height) * 2 + 1
    );
    const raycaster = new THREE.Raycaster();
    raycaster.setFromCamera(ndc, cam);
    const hits = raycaster.intersectObjects(rig.interactiveMeshes, false);
    const region = (hits[0]?.object?.userData?.uvRegion as UvRegionMeta | undefined) ?? null;
    if (region?.id !== hovered3DRegion?.id) {
      setHovered3DRegion(region);
      hoveredIdRef.current = region?.id ?? null;
      syncWireframeVisuals(hoveredIdRef.current);
      onHoverRef.current?.(region);
    }
  };

  const handleViewportPointerLeave = () => {
    dragRef.current = null;
    if (hovered3DRegion) {
      setHovered3DRegion(null);
      hoveredIdRef.current = null;
      syncWireframeVisuals(null);
      onHoverRef.current?.(null);
    }
  };

  const togglePiece = (k: keyof EquipmentPieceVisibility) => {
    setVisible((prev) => ({ ...prev, [k]: !prev[k] }));
  };

  return (
    <div className="flex-1 h-full min-h-[140px] flex bg-[var(--bg-panel)]">
      {/* Left 3D Equipment Viewport */}
      <div className="relative flex-1 min-w-0 bg-[#0e0e10]">
        <div
          ref={mountRef}
          onPointerDown={(e) => {
            dragRef.current = { x: e.clientX, y: e.clientY };
            e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onPointerMove={handleViewportPointerMove}
          onPointerUp={() => {
            dragRef.current = null;
          }}
          onPointerLeave={handleViewportPointerLeave}
          onWheel={(e) => {
            if (!cameraRef.current) return;
            zoomRef.current = Math.max(1.6, Math.min(6.0, zoomRef.current + e.deltaY * 0.002));
            cameraRef.current.position.z = zoomRef.current;
          }}
          className="w-full h-full cursor-grab active:cursor-grabbing"
        />

        {/* Compact Top-Left Equipment Readout */}
        <div className="pointer-events-none absolute top-2 left-2 flex items-center gap-1.5 px-2 py-0.5 bg-[#121214]/90 border border-[#2e2e33] font-mono-tech text-[10px] text-[#a1a1aa]">
          <span className="text-[#f4f4f5]">
            {detected?.isModern ? '1.21.2+ Equipment' : 'Legacy Armor'}
          </span>
          {hovered3DRegion && (
            <>
              <span className="text-[#52525b]">·</span>
              <span className="text-[#d99b38]">
                {hovered3DRegion.label} · UV ({hovered3DRegion.u},{hovered3DRegion.v}) {hovered3DRegion.w}×{hovered3DRegion.h}
              </span>
            </>
          )}
        </div>
      </div>

      <div
        onPointerDown={ctrlSplit.handlePointerDown}
        data-dragging={ctrlSplit.dragging}
        className="dock-splitter-col"
      />
      {/* Right Compact Equipment Controls */}
      <div
        style={{ width: ctrlSplit.size }}
        className="shrink-0 p-2.5 flex flex-col gap-2 bg-[#18181b] border-l border-[#2e2e33] overflow-auto"
      >
        <div className="flex items-center justify-between gap-1">
          <span className="font-mono-tech text-[10px] uppercase text-[#71717a]">Pieces</span>
          <div className="flex items-center gap-1">
            <ToolButton size="xs" onClick={onRequestCanvasRefresh} title="Refresh 3D preview from live pixel canvas">
              <PixelIcon name="refresh" size={16} />
              Refresh
            </ToolButton>
            {onSwitchToGeneric3D && (
              <ToolButton size="xs" variant="ghost" onClick={onSwitchToGeneric3D} title="Switch to generic Block/Item/Entity 3D preview">
                Std
              </ToolButton>
            )}
          </div>
        </div>

        <div className="grid grid-cols-3 gap-1">
          {(
            [
              ['helmet', 'Helmet'],
              ['chestplate', 'Chest'],
              ['leggings', 'Legs'],
              ['boots', 'Boots'],
              ['elytra', 'Elytra'],
              ['shield', 'Shield'],
            ] as [keyof EquipmentPieceVisibility, string][]
          ).map(([k, label]) => (
            <label
              key={k}
              className={`h-6 px-1.5 flex items-center gap-1 text-[10px] border rounded-[2px] cursor-pointer select-none ${
                visible[k]
                  ? 'bg-[var(--accent-muted)] border-[var(--accent)] text-[#f4f4f5]'
                  : 'bg-[#121214] border-[#2e2e33] text-[#71717a]'
              }`}
            >
              <input
                type="checkbox"
                checked={visible[k]}
                onChange={() => togglePiece(k)}
                className="w-2.5 h-2.5 accent-[var(--accent)]"
              />
              <span className="truncate">{label}</span>
            </label>
          ))}
        </div>

        {visible.shield && (
          <ToolButton size="xs" active={shieldSolo} onClick={() => setShieldSolo((v) => !v)} className="w-full justify-center">
            {shieldSolo ? 'Solo Shield View (On)' : 'Solo Shield View'}
          </ToolButton>
        )}

        {visible.elytra && !shieldSolo && (
          <div className="flex items-center gap-2">
            <span className="font-mono-tech text-[9px] uppercase text-[#71717a] w-14 shrink-0">Wings</span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={elytraSpread}
              onChange={(e) => setElytraSpread(Number(e.target.value))}
              className="studio-slider flex-1"
            />
            <span className="font-mono-tech text-[10px] text-[#f4f4f5] w-8 text-right">
              {Math.round(elytraSpread * 100)}%
            </span>
          </div>
        )}

        {/* Armor Trim Overlay Selector */}
        {!shieldSolo && (
          <label className="flex flex-col gap-0.5">
            <span className="font-mono-tech text-[9px] uppercase text-[#71717a]">
              Armor Trim Overlay ({trimOptions.length})
            </span>
            <select
              value={selectedTrimId}
              onChange={(e) => setSelectedTrimId(e.target.value)}
              className="h-6 px-1.5 bg-[#0e0e10] border border-[#2e2e33] text-[10px] font-mono-tech text-[#f4f4f5] rounded-[2px]"
            >
              <option value="">None</option>
              {trimOptions.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.label}
                </option>
              ))}
            </select>
          </label>
        )}

        {/* Pose, Wireframe & Light Controls */}
        <div className="flex items-center gap-1 pt-1 border-t border-[#2e2e33]">
          <ToolButton size="xs" active={poseMode === 'idle'} onClick={() => setPoseMode('idle')} className="flex-1 justify-center">
            Idle
          </ToolButton>
          <ToolButton size="xs" active={poseMode === 'walking'} onClick={() => setPoseMode('walking')} className="flex-1 justify-center">
            Walking
          </ToolButton>
          <ToolButton size="xs" active={showWireframe} onClick={() => setShowWireframe((v) => !v)} className="flex-1 justify-center">
            UV Wire
          </ToolButton>
        </div>

        <div className="flex items-center justify-center pt-0.5">
          <RotaryDial
            label="Light"
            value={lightAngle}
            min={0}
            max={360}
            defaultValue={40}
            unit="°"
            size={36}
            onChange={setLightAngle}
          />
        </div>
      </div>
    </div>
  );
};
