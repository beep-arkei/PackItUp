import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { TITLE_MENU_LANG_KEYS, type TitleScreenTab } from '../../../core/titleScreen';
import { MinecraftTextPreview } from '../../ui/MinecraftTextPreview';
import { ToolButton } from '../../ui/ToolButton';
import { PixelIcon } from '../../ui/PixelIcon';

interface TitleScreenPreviewProps {
  panoramaUrls: (string | null)[];
  panoramaOverlayUrl: string | null;
  logoUrl: string | null;
  editionUrl: string | null;
  loadingLogoUrl: string | null;
  loadingLogoIsSquare: boolean;
  buttonTextures: {
    normalUrl: string | null;
    highlightedUrl: string | null;
    isLegacy: boolean;
  };
  splashText: string | null;
  menuLabels: Record<string, string>;
  activeTab: TitleScreenTab;
  onSelectTab: (tab: TitleScreenTab) => void;
  previewLoadingScreen: boolean;
  monochromeLoading: boolean;
  showSafeZones: boolean;
  expanded: boolean;
  onToggleExpanded: () => void;
  onNextSplash: () => void;
  onOpenJarPicker?: () => void;
}

const FACE_TRANSFORMS: { pos: [number, number, number]; rot: [number, number, number] }[] = [
  { pos: [0, 0, -1], rot: [0, 0, 0] },            // 0: Front (-Z)
  { pos: [1, 0, 0], rot: [0, -Math.PI / 2, 0] },  // 1: Right (+X)
  { pos: [0, 0, 1], rot: [0, Math.PI, 0] },       // 2: Back (+Z)
  { pos: [-1, 0, 0], rot: [0, Math.PI / 2, 0] },  // 3: Left (-X)
  { pos: [0, 1, 0], rot: [Math.PI / 2, 0, 0] },   // 4: Top (+Y)
  { pos: [0, -1, 0], rot: [-Math.PI / 2, 0, 0] }, // 5: Bottom (-Y)
];

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

interface McButtonProps {
  label: string;
  normalUrl: string | null;
  highlightedUrl: string | null;
  isHighlighted: boolean;
  onClick: (e: React.MouseEvent) => void;
  onHover: (hovering: boolean) => void;
  halfWidth?: boolean;
}

const McPreviewButton: React.FC<McButtonProps> = ({
  label,
  normalUrl,
  highlightedUrl,
  isHighlighted,
  onClick,
  onHover,
  halfWidth = false,
}) => {
  const activeTex = isHighlighted ? (highlightedUrl ?? normalUrl) : normalUrl;
  return (
    <button
      type="button"
      onClick={onClick}
      onMouseEnter={() => onHover(true)}
      onMouseLeave={() => onHover(false)}
      className={`relative h-8 flex items-center justify-center px-3 cursor-pointer select-none overflow-hidden ${
        halfWidth ? 'flex-1 min-w-0' : 'w-full'
      }`}
      style={{
        backgroundColor: activeTex ? 'transparent' : isHighlighted ? '#6b7280' : '#4a4a4f',
        border: activeTex ? 'none' : `2px solid ${isHighlighted ? '#ffffff' : '#111114'}`,
        boxShadow: activeTex ? 'none' : 'inset 1px 1px 0 rgba(255,255,255,0.22)',
      }}
    >
      {activeTex && (
        <img
          src={activeTex}
          alt=""
          draggable={false}
          className="absolute inset-0 w-full h-full object-fill pixelated pointer-events-none"
        />
      )}
      <span className="relative z-10 text-[12px] font-mc-preview tracking-wide truncate text-white drop-shadow-[1px_1px_0_rgba(0,0,0,0.85)]">
        <MinecraftTextPreview text={label} />
      </span>
    </button>
  );
};

export const TitleScreenPreview: React.FC<TitleScreenPreviewProps> = ({
  panoramaUrls,
  panoramaOverlayUrl,
  logoUrl,
  editionUrl,
  loadingLogoUrl,
  loadingLogoIsSquare,
  buttonTextures,
  splashText,
  menuLabels,
  activeTab,
  onSelectTab,
  previewLoadingScreen,
  monochromeLoading,
  showSafeZones,
  expanded,
  onToggleExpanded,
  onNextSplash,
  onOpenJarPicker,
}) => {
  const mountRef = useRef<HTMLDivElement>(null);
  const [spinning, setSpinning] = useState(() => !prefersReducedMotion());
  const spinningRef = useRef(spinning);
  spinningRef.current = spinning;

  const [hoveredBtn, setHoveredBtn] = useState<string | null>(null);
  const [splitLoadingSheet, setSplitLoadingSheet] = useState(loadingLogoIsSquare);
  const [loadingProgress, setLoadingProgress] = useState(64);

  useEffect(() => {
    setSplitLoadingSheet(loadingLogoIsSquare);
  }, [loadingLogoIsSquare]);

  // Animate Mojang loading bar smoothly while in loading preview mode
  useEffect(() => {
    if (!previewLoadingScreen || prefersReducedMotion()) return;
    let frame = 0;
    let start = performance.now();
    const tick = (now: number) => {
      const elapsed = (now - start) % 3600;
      const pct = Math.min(100, Math.round((elapsed / 3200) * 100));
      setLoadingProgress(pct);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [previewLoadingScreen]);

  const yawRef = useRef(0);
  const pitchRef = useRef(0);
  const timeRef = useRef(0);
  const dragRef = useRef<{ x: number; y: number; yaw: number; pitch: number } | null>(null);
  const loadedFacesCount = useMemo(() => panoramaUrls.filter(Boolean).length, [panoramaUrls]);

  // Three.js skybox renderer
  useEffect(() => {
    if (previewLoadingScreen) return;
    const container = mountRef.current;
    if (!container) return;

    const width = Math.max(320, container.clientWidth);
    const height = Math.max(180, container.clientHeight);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#0e0e10');

    const camera = new THREE.PerspectiveCamera(82, width / height, 0.05, 50);
    camera.rotation.order = 'YXZ';

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'low-power' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const loader = new THREE.TextureLoader();
    const disposables: { dispose: () => void }[] = [];
    const planeGeo = new THREE.PlaneGeometry(2, 2);
    disposables.push(planeGeo);

    const missingFaceMat = new THREE.MeshBasicMaterial({
      color: '#18181b',
      wireframe: true,
      transparent: true,
      opacity: 0.45,
      side: THREE.FrontSide,
    });
    disposables.push(missingFaceMat);

    const cubeGroup = new THREE.Group();
    scene.add(cubeGroup);

    let disposed = false;
    FACE_TRANSFORMS.forEach((tf, idx) => {
      const url = panoramaUrls[idx];
      let mat: THREE.MeshBasicMaterial;
      if (url) {
        const placeholderMat = new THREE.MeshBasicMaterial({ color: '#141418', side: THREE.FrontSide });
        mat = placeholderMat;
        loader.load(url, (tex) => {
          if (disposed) {
            tex.dispose();
            return;
          }
          tex.colorSpace = THREE.SRGBColorSpace;
          tex.wrapS = THREE.ClampToEdgeWrapping;
          tex.wrapT = THREE.ClampToEdgeWrapping;
          tex.minFilter = THREE.LinearFilter;
          tex.magFilter = THREE.LinearFilter;
          tex.generateMipmaps = false;
          tex.needsUpdate = true;
          placeholderMat.color.set('#ffffff');
          placeholderMat.map = tex;
          placeholderMat.needsUpdate = true;
          disposables.push(tex);
        });
      } else {
        mat = missingFaceMat;
      }
      if (url) disposables.push(mat);

      const mesh = new THREE.Mesh(planeGeo, mat);
      mesh.position.set(tf.pos[0], tf.pos[1], tf.pos[2]);
      mesh.rotation.set(tf.rot[0], tf.rot[1], tf.rot[2]);
      cubeGroup.add(mesh);
    });

    const onResize = () => {
      if (!container) return;
      const w = Math.max(100, container.clientWidth);
      const h = Math.max(100, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    const ro = new ResizeObserver(onResize);
    ro.observe(container);

    let raf = 0;
    let lastNow = performance.now();
    const renderLoop = (now: number) => {
      raf = requestAnimationFrame(renderLoop);
      const dt = Math.min(0.1, (now - lastNow) / 1000);
      lastNow = now;

      if (document.hidden) return;

      if (spinningRef.current && !dragRef.current) {
        timeRef.current += dt;
        yawRef.current -= dt * 0.045;
        pitchRef.current = Math.sin(timeRef.current * 0.14) * 0.12;
      }

      camera.rotation.y = yawRef.current;
      camera.rotation.x = Math.max(-Math.PI / 2 + 0.05, Math.min(Math.PI / 2 - 0.05, pitchRef.current));
      renderer.render(scene, camera);
    };
    raf = requestAnimationFrame(renderLoop);

    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      ro.disconnect();
      disposables.forEach((d) => d.dispose());
      renderer.dispose();
    };
  }, [panoramaUrls, previewLoadingScreen]);

  const handleOrbitDown = (e: React.PointerEvent) => {
    if (previewLoadingScreen || e.button !== 0) return;
    // Ignore clicks on interactive overlay buttons/elements
    if ((e.target as HTMLElement).closest('[data-overlay-hit="true"]')) return;
    onSelectTab('panorama');
    dragRef.current = {
      x: e.clientX,
      y: e.clientY,
      yaw: yawRef.current,
      pitch: pitchRef.current,
    };
  };

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const d = dragRef.current;
      if (!d) return;
      const dx = e.clientX - d.x;
      const dy = e.clientY - d.y;
      yawRef.current = d.yaw + dx * 0.005;
      pitchRef.current = Math.max(-Math.PI / 2 + 0.05, Math.min(Math.PI / 2 - 0.05, d.pitch + dy * 0.004));
    };
    const onUp = () => {
      dragRef.current = null;
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, []);

  const reduced = prefersReducedMotion();
  const labelFor = (key: string, fallback: string) => menuLabels[key] ?? fallback;

  return (
    <div className="flex-1 min-w-0 min-h-0 flex flex-col items-center justify-center bg-[#0c0c0e] p-3 relative overflow-hidden">
      {/* Preview Viewport Controls Bar */}
      <div className="w-full max-w-[1280px] mb-2 flex items-center justify-between gap-2 text-[10px] font-mono-tech">
        <div className="flex items-center gap-1.5 text-[var(--text-muted)]">
          <span className="px-1.5 py-0.5 bg-[var(--bg-panel)] border border-[var(--border)] rounded-[2px] text-[var(--text-secondary)]">
            {previewLoadingScreen ? 'MOJANG LOADING' : '16:9 TITLE PREVIEW'}
          </span>
          {!previewLoadingScreen && (
            <span>
              {loadedFacesCount}/6 panorama faces
            </span>
          )}
        </div>
        <div className="flex items-center gap-1">
          {!previewLoadingScreen && (
            <>
              <ToolButton
                size="xs"
                variant="ghost"
                active={spinning}
                onClick={() => setSpinning((s) => !s)}
                title="Play / Pause panorama rotation"
              >
                <PixelIcon name={spinning ? 'pause' : 'play'} size={16} />
                {spinning ? 'Pause Spin' : 'Play Spin'}
              </ToolButton>
              <ToolButton
                size="xs"
                variant="ghost"
                onClick={() => {
                  yawRef.current = 0;
                  pitchRef.current = 0;
                  timeRef.current = 0;
                }}
                title="Reset camera yaw and pitch"
              >
                <PixelIcon name="refresh" size={16} />
                Reset View
              </ToolButton>
              <ToolButton
                size="xs"
                variant="ghost"
                onClick={onNextSplash}
                title="Pick another random splash line"
              >
                <PixelIcon name="shuffle" size={16} />
                Splash
              </ToolButton>
            </>
          )}
          {previewLoadingScreen && (
            <ToolButton
              size="xs"
              variant="ghost"
              active={splitLoadingSheet}
              onClick={() => setSplitLoadingSheet((v) => !v)}
              title="Vanilla mojangstudios.png stacks top half left + bottom half right"
            >
              {splitLoadingSheet ? 'Split Sheet' : 'Full Image'}
            </ToolButton>
          )}
          <ToolButton
            size="xs"
            variant="ghost"
            active={expanded}
            onClick={onToggleExpanded}
            title={expanded ? 'Exit expanded preview' : 'Expand preview fullscreen'}
          >
            <PixelIcon name={expanded ? 'minus' : 'zoom-in'} size={16} />
            {expanded ? 'Dock' : 'Expand'}
          </ToolButton>
        </div>
      </div>

      {/* 16:9 Aspect Frame */}
      <div
        onPointerDown={handleOrbitDown}
        className={`relative w-full max-w-[1280px] aspect-video border border-[var(--border-strong)] bg-[#0e0e10] overflow-hidden select-none ${
          previewLoadingScreen ? '' : 'cursor-grab active:cursor-grabbing'
        }`}
      >
        {previewLoadingScreen ? (
          /* Mojang Studios Loading Screen Simulation */
          <div
            data-overlay-hit="true"
            onClick={() => onSelectTab('loading')}
            className="absolute inset-0 flex flex-col items-center justify-center p-10 cursor-pointer"
            style={{ backgroundColor: monochromeLoading ? '#121214' : '#ef323d' }}
          >
            <div className="flex-1 flex items-center justify-center w-full">
              {loadingLogoUrl ? (
                splitLoadingSheet ? (
                  <div className="flex items-center justify-center w-[62%] max-w-[560px]">
                    <div className="w-1/2 aspect-[2/1] overflow-hidden relative">
                      <img
                        src={loadingLogoUrl}
                        alt="Mojang logo left"
                        draggable={false}
                        className="absolute top-0 left-0 w-full h-[200%] object-fill pixelated"
                      />
                    </div>
                    <div className="w-1/2 aspect-[2/1] overflow-hidden relative">
                      <img
                        src={loadingLogoUrl}
                        alt="Mojang logo right"
                        draggable={false}
                        className="absolute bottom-0 left-0 w-full h-[200%] object-fill pixelated"
                      />
                    </div>
                  </div>
                ) : (
                  <img
                    src={loadingLogoUrl}
                    alt="Loading screen logo"
                    draggable={false}
                    className="max-w-[62%] max-h-[45%] object-contain pixelated"
                  />
                )
              ) : (
                <div className="px-6 py-4 border border-dashed border-white/60 text-white/90 font-mono-tech text-xs text-center">
                  mojangstudios.png not loaded
                  {onOpenJarPicker && (
                    <div className="mt-2">
                      <ToolButton size="xs" onClick={(e) => { e.stopPropagation(); onOpenJarPicker(); }}>
                        Load .jar
                      </ToolButton>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* White-bordered Minecraft Loading Bar */}
            <div className="w-[54%] max-w-[480px] h-3.5 border-2 border-white p-0.5 mb-8">
              <div
                className="h-full bg-white transition-[width] duration-75"
                style={{ width: `${loadingProgress}%` }}
              />
            </div>

            {showSafeZones && (
              <div className="pointer-events-none absolute inset-x-[19%] top-[30%] bottom-[30%] border border-dashed border-white/70 flex items-start justify-start p-1">
                <span className="font-mono-tech text-[9px] bg-black/70 text-white px-1">
                  LOADING LOGO SAFE ZONE
                </span>
              </div>
            )}
          </div>
        ) : (
          /* Live 3D Panorama + Layered Title UI */
          <>
            <div ref={mountRef} className="absolute inset-0 w-full h-full" />

            {panoramaOverlayUrl && (
              <img
                src={panoramaOverlayUrl}
                alt=""
                draggable={false}
                className="pointer-events-none absolute inset-0 w-full h-full object-fill opacity-90"
              />
            )}

            {/* Empty-state notice when no panorama faces exist */}
            {loadedFacesCount === 0 && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <div className="pointer-events-auto px-4 py-3 bg-[#121214]/90 border border-[var(--border-strong)] rounded-[2px] text-center max-w-sm">
                  <p className="text-xs font-medium text-[var(--text-primary)]">
                    No panorama textures loaded
                  </p>
                  <p className="mt-1 font-mono-tech text-[10px] text-[var(--text-muted)]">
                    Missing assets/minecraft/textures/gui/title/background/panorama_0..5.png
                  </p>
                  {onOpenJarPicker && (
                    <div className="mt-2.5 flex justify-center">
                      <ToolButton size="xs" variant="primary" onClick={onOpenJarPicker}>
                        <PixelIcon name="cube" size={16} />
                        Load Minecraft .jar
                      </ToolButton>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Title Screen Foreground Layer */}
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-between pt-[7%] pb-[6%] px-4">
              {/* Top: Logo + Edition + Splash */}
              <div
                data-overlay-hit="true"
                className="pointer-events-auto relative flex flex-col items-center w-[48%] max-w-[440px]"
              >
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelectTab('logo');
                  }}
                  title="Edit Minecraft logo (minecraft.png)"
                  className={`w-full cursor-pointer flex items-center justify-center ${
                    activeTab === 'logo' && showSafeZones ? 'ring-1 ring-[var(--accent)]' : ''
                  }`}
                >
                  {logoUrl ? (
                    <img
                      src={logoUrl}
                      alt="Minecraft logo"
                      draggable={false}
                      className="w-full h-auto max-h-[110px] object-contain pixelated"
                    />
                  ) : (
                    <div className="w-full h-16 border border-dashed border-white/45 bg-black/55 flex items-center justify-center font-mono-tech text-[10px] text-white/80">
                      minecraft.png not loaded
                    </div>
                  )}
                </button>

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelectTab('logo');
                  }}
                  title="Edit Edition subtitle (edition.png)"
                  className="w-[46%] -mt-1.5 cursor-pointer flex items-center justify-center"
                >
                  {editionUrl ? (
                    <img
                      src={editionUrl}
                      alt="Edition subtitle"
                      draggable={false}
                      className="w-full h-auto max-h-[26px] object-contain pixelated"
                    />
                  ) : (
                    <div className="w-full h-4 border border-dashed border-white/35 bg-black/50 flex items-center justify-center font-mono-tech text-[8px] text-white/65">
                      edition.png missing
                    </div>
                  )}
                </button>

                {/* Splash Text */}
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelectTab('splashes');
                  }}
                  title="Edit splash text (texts/splashes.txt)"
                  className={`pointer-events-auto cursor-pointer absolute -right-4 bottom-0 max-w-[60%] text-center ${
                    reduced ? '' : 'mc-splash-bob'
                  }`}
                  style={{
                    transform: 'rotate(-20deg)',
                    transformOrigin: 'center center',
                  }}
                >
                  <span
                    className="font-mc-preview text-[13px] md:text-[15px] text-[#ffff00] whitespace-nowrap inline-block"
                    style={{ textShadow: '2px 2px 0 #3f3f00' }}
                  >
                    {splashText || 'splashes.txt not loaded'}
                  </span>
                </button>

                {/* Safe-Zone Guides */}
                {showSafeZones && (
                  <>
                    <div className="pointer-events-none absolute inset-x-0 top-0 bottom-5 border border-dashed border-amber-400/80">
                      <span className="font-mono-tech text-[8px] bg-black/80 text-amber-300 px-1 absolute -top-3.5 left-0">
                        LOGO SAFE ZONE
                      </span>
                    </div>
                    <div className="pointer-events-none absolute inset-x-[27%] -bottom-1 h-5 border border-dashed border-sky-400/80">
                      <span className="font-mono-tech text-[8px] bg-black/80 text-sky-300 px-1 absolute -bottom-3.5 left-0 whitespace-nowrap">
                        EDITION ZONE
                      </span>
                    </div>
                    <div className="pointer-events-none absolute -right-8 -bottom-3 w-36 h-10 border border-dashed border-yellow-300/85">
                      <span className="font-mono-tech text-[8px] bg-black/80 text-yellow-200 px-1 absolute -bottom-3.5 right-0 whitespace-nowrap">
                        SPLASH OVERLAP ZONE
                      </span>
                    </div>
                  </>
                )}
              </div>

              {/* Center/Bottom: Interactive Menu Buttons */}
              <div
                data-overlay-hit="true"
                className={`pointer-events-auto w-[34%] max-w-[300px] flex flex-col gap-1.5 ${
                  showSafeZones && activeTab === 'buttons' ? 'ring-1 ring-[var(--accent)] p-0.5' : ''
                }`}
              >
                {TITLE_MENU_LANG_KEYS.slice(0, 3).map((item) => (
                  <McPreviewButton
                    key={item.key}
                    label={labelFor(item.key, item.fallback)}
                    normalUrl={buttonTextures.normalUrl}
                    highlightedUrl={buttonTextures.highlightedUrl}
                    isHighlighted={hoveredBtn === item.key}
                    onHover={(h) => setHoveredBtn(h ? item.key : null)}
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelectTab('buttons');
                    }}
                  />
                ))}
                <div className="flex gap-1.5 pt-2">
                  {TITLE_MENU_LANG_KEYS.slice(3, 5).map((item) => (
                    <McPreviewButton
                      key={item.key}
                      halfWidth
                      label={labelFor(item.key, item.fallback)}
                      normalUrl={buttonTextures.normalUrl}
                      highlightedUrl={buttonTextures.highlightedUrl}
                      isHighlighted={hoveredBtn === item.key}
                      onHover={(h) => setHoveredBtn(h ? item.key : null)}
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectTab('buttons');
                      }}
                    />
                  ))}
                </div>
              </div>

              {/* Minimal Authentic Footer Corner Hints */}
              <div className="pointer-events-none absolute bottom-1.5 inset-x-2 flex items-center justify-between text-[9px] font-mono-tech text-white/60 drop-shadow-[1px_1px_0_rgba(0,0,0,0.9)]">
                <span>Drag skybox to orbit · Click any element to inspect</span>
                <span>{buttonTextures.isLegacy ? 'Legacy widgets.png' : '1.20.2+ Button Sprites'}</span>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
