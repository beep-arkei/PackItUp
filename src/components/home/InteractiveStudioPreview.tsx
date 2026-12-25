import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RotaryDial } from '../ui/RotaryDial';

type PreviewTab = 'pixel' | 'audio' | 'wireframe';

// Pure geometric bar heights representing an abstract envelope scrubber (not an audio asset)
const WAVEFORM_BARS = [
  14, 22, 34, 28, 48, 62, 44, 72, 86, 68, 52, 78, 92, 66, 48, 58, 74, 88,
  64, 46, 38, 60, 70, 54, 42, 30, 56, 76, 62, 40, 26, 34, 48, 32, 20, 12,
];

const PALETTE = ['#d99b38', '#f4f4f5', '#71717a', 'transparent'];

export const InteractiveStudioPreview: React.FC = () => {
  const [tab, setTab] = useState<PreviewTab>('pixel');

  // Pixel Grid interactive state — starts completely empty (zero fake textures)
  const [cells, setCells] = useState<string[]>(() => Array(256).fill('transparent'));
  const [brushColor, setBrushColor] = useState('#d99b38');
  const [cursor, setCursor] = useState<{ x: number; y: number } | null>(null);
  const [gridOpacity, setGridOpacity] = useState(14);
  const paintingRef = useRef(false);

  // Audio DSP interactive state
  const [playheadPct, setPlayheadPct] = useState(38);
  const [speed, setSpeed] = useState(1.0);
  const [pitch, setPitch] = useState(0);
  const [gain, setGain] = useState(100);

  // 3D Wireframe interactive state
  const [yawDeg, setYawDeg] = useState(38);
  const mountRef = useRef<HTMLDivElement>(null);
  const cubeRef = useRef<THREE.Group | null>(null);
  const yawRef = useRef(38);

  useEffect(() => {
    yawRef.current = yawDeg;
  }, [yawDeg]);

  // Mount real Three.js wireframe cube when wireframe tab is active
  useEffect(() => {
    if (tab !== 'wireframe') return;
    const container = mountRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0e0e10);

    const w = container.clientWidth || 420;
    const h = container.clientHeight || 240;
    const camera = new THREE.PerspectiveCamera(38, w / h, 0.1, 50);
    camera.position.set(0, 0.6, 3.3);
    camera.lookAt(0, 0, 0);

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(w, h);
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const group = new THREE.Group();
    const outerGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(1.3, 1.3, 1.3));
    const outerLine = new THREE.LineSegments(
      outerGeo,
      new THREE.LineBasicMaterial({ color: 0xd99b38 })
    );
    const innerGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(0.65, 0.65, 0.65));
    const innerLine = new THREE.LineSegments(
      innerGeo,
      new THREE.LineBasicMaterial({ color: 0x52525b })
    );
    const grid = new THREE.GridHelper(3.6, 12, 0x3f3f46, 0x1d1d21);
    grid.position.y = -0.92;

    group.add(outerLine);
    group.add(innerLine);
    scene.add(group);
    scene.add(grid);
    cubeRef.current = group;

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let raf = 0;
    let angle = (yawRef.current * Math.PI) / 180;

    const renderFrame = () => {
      raf = requestAnimationFrame(renderFrame);
      if (!reducedMotion) {
        angle += 0.005;
      } else {
        angle = (yawRef.current * Math.PI) / 180;
      }
      group.rotation.y = angle + (reducedMotion ? 0 : (yawRef.current * Math.PI) / 180 * 0.25);
      group.rotation.x = 0.36;
      renderer.render(scene, camera);
    };
    renderFrame();

    const ro = new ResizeObserver(() => {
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
      cancelAnimationFrame(raf);
      ro.disconnect();
      outerGeo.dispose();
      innerGeo.dispose();
      renderer.dispose();
    };
  }, [tab]);

  const paintCell = (idx: number) => {
    setCells((prev) => {
      if (prev[idx] === brushColor) return prev;
      const next = [...prev];
      next[idx] = brushColor;
      return next;
    });
  };

  return (
    <div
      className="w-full border border-[#2e2e33] bg-[#18181b] rounded-[2px] flex flex-col overflow-hidden"
      onPointerUp={() => {
        paintingRef.current = false;
      }}
      onPointerLeave={() => {
        paintingRef.current = false;
        setCursor(null);
      }}
    >
      {/* Window Titlebar Chrome */}
      <div className="h-8 px-2.5 flex items-center justify-between bg-[#121214] border-b border-[#2e2e33]">
        <div className="flex items-center gap-1">
          {(
            [
              ['pixel', 'Pixel Grid'],
              ['audio', 'Audio DSP'],
              ['wireframe', '3D Wireframe'],
            ] as [PreviewTab, string][]
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`relative h-6 px-2.5 text-[11px] font-medium cursor-pointer transition-colors duration-100 rounded-[2px] ${
                tab === id
                  ? 'text-[var(--text-primary)] bg-[#222226]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-secondary)]'
              }`}
            >
              {label}
              {tab === id && (
                <span className="absolute bottom-0 left-1 right-1 h-[2px] bg-[var(--accent)]" />
              )}
            </button>
          ))}
        </div>
        <span className="font-mono-tech text-[10px] text-[var(--text-muted)]">
          LIVE UI
        </span>
      </div>

      {/* Viewport */}
      <div className="h-[270px] bg-[#0e0e10] flex">
        {tab === 'pixel' && (
          <>
            <div className="flex-1 min-w-0 flex items-center justify-center p-4 bg-pixel-grid">
              <div
                className="w-[208px] h-[208px] grid border border-[#3f3f46] bg-[#121214] cursor-crosshair select-none"
                style={{
                  touchAction: 'none',
                  gridTemplateColumns: 'repeat(16, minmax(0, 1fr))',
                  gridTemplateRows: 'repeat(16, minmax(0, 1fr))',
                }}
              >
                {cells.map((bg, idx) => {
                  const x = idx % 16;
                  const y = Math.floor(idx / 16);
                  return (
                    <div
                      key={idx}
                      onPointerDown={(e) => {
                        e.preventDefault();
                        paintingRef.current = true;
                        paintCell(idx);
                      }}
                      onPointerEnter={() => {
                        setCursor({ x, y });
                        if (paintingRef.current) paintCell(idx);
                      }}
                      style={{
                        backgroundColor: bg,
                        borderRight: `1px solid rgba(255,255,255,${gridOpacity / 100})`,
                        borderBottom: `1px solid rgba(255,255,255,${gridOpacity / 100})`,
                      }}
                    />
                  );
                })}
              </div>
            </div>
            <div className="w-[126px] shrink-0 p-3 border-l border-[#2e2e33] bg-[#18181b] flex flex-col justify-between">
              <div className="flex flex-col gap-2">
                <span className="inspector-heading">Swatch</span>
                <div className="grid grid-cols-2 gap-1.5">
                  {PALETTE.map((c) => (
                    <button
                      key={c}
                      type="button"
                      title={c === 'transparent' ? 'Eraser' : c}
                      onClick={() => setBrushColor(c)}
                      className={`h-6 border rounded-[2px] cursor-pointer ${
                        brushColor === c ? 'border-[var(--accent)]' : 'border-[#3f3f46]'
                      } ${c === 'transparent' ? 'checkerboard' : ''}`}
                      style={{ backgroundColor: c === 'transparent' ? undefined : c }}
                    />
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => setCells(Array(256).fill('transparent'))}
                  className="h-6 text-[10px] font-mono-tech bg-[#222226] hover:bg-[#2a2a30] border border-[#2e2e33] rounded-[2px] text-[var(--text-secondary)] cursor-pointer"
                >
                  Clear Grid
                </button>
              </div>
              <div className="flex justify-center">
                <RotaryDial
                  label="Grid"
                  value={gridOpacity}
                  min={0}
                  max={35}
                  step={1}
                  defaultValue={14}
                  unit="%"
                  size={40}
                  onChange={setGridOpacity}
                />
              </div>
            </div>
          </>
        )}

        {tab === 'audio' && (
          <div className="flex-1 flex flex-col justify-between p-4 gap-3">
            <div className="flex items-center justify-between text-[10px] font-mono-tech text-[var(--text-muted)]">
              <span>VECTOR WAVEFORM SCRUBBER</span>
              <span className="text-[var(--accent)]">
                {((playheadPct / 100) * 2.4).toFixed(2)}s / 2.40s
              </span>
            </div>

            <div
              onPointerDown={(e) => {
                const rect = e.currentTarget.getBoundingClientRect();
                setPlayheadPct(Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100)));
              }}
              className="relative flex-1 bg-[#121214] border border-[#2e2e33] px-3 flex items-center justify-between gap-[3px] cursor-ew-resize"
            >
              {WAVEFORM_BARS.map((h, i) => {
                const pct = (i / (WAVEFORM_BARS.length - 1)) * 100;
                const active = pct <= playheadPct;
                const scaledH = Math.min(94, Math.max(8, h * (gain / 100)));
                return (
                  <div
                    key={i}
                    className="flex-1 transition-all duration-100"
                    style={{
                      height: `${scaledH}%`,
                      backgroundColor: active ? '#d99b38' : '#3f3f46',
                    }}
                  />
                );
              })}
              <span
                className="pointer-events-none absolute top-0 bottom-0 w-[2px] bg-[#f4f4f5]"
                style={{ left: `${playheadPct}%` }}
              />
            </div>

            <div className="flex items-center justify-around pt-1 border-t border-[#2e2e33]">
              <RotaryDial label="Speed" value={speed} min={0.25} max={3} step={0.05} defaultValue={1} unit="x" size={40} onChange={setSpeed} />
              <RotaryDial label="Pitch" value={pitch} min={-12} max={12} step={1} defaultValue={0} unit="st" size={40} onChange={setPitch} />
              <RotaryDial label="Gain" value={gain} min={20} max={180} step={5} defaultValue={100} unit="%" size={40} onChange={setGain} />
            </div>
          </div>
        )}

        {tab === 'wireframe' && (
          <>
            <div ref={mountRef} className="flex-1 min-w-0 h-full bg-[#0e0e10]" />
            <div className="w-[126px] shrink-0 p-3 border-l border-[#2e2e33] bg-[#18181b] flex flex-col items-center justify-between">
              <div className="w-full flex flex-col gap-1 font-mono-tech text-[10px] text-[var(--text-muted)]">
                <span className="inspector-heading">Scene</span>
                <span>EDGES ONLY</span>
                <span className="text-[var(--text-secondary)]">Three.js</span>
              </div>
              <RotaryDial
                label="Angle"
                value={yawDeg}
                min={0}
                max={360}
                step={1}
                defaultValue={38}
                unit="°"
                size={44}
                onChange={setYawDeg}
              />
            </div>
          </>
        )}
      </div>

      {/* Bottom 24px Status Strip */}
      <div className="h-6 px-2.5 flex items-center justify-between bg-[#121214] border-t border-[#2e2e33] font-mono-tech text-[10px] text-[var(--text-muted)]">
        <div className="flex items-center gap-3">
          {tab === 'pixel' ? (
            <>
              <span>X:{cursor ? cursor.x : '-'} Y:{cursor ? cursor.y : '-'}</span>
              <span>16×16</span>
              <span>BLANK CANVAS</span>
            </>
          ) : tab === 'audio' ? (
            <>
              <span>{speed.toFixed(2)}x</span>
              <span>{pitch >= 0 ? `+${pitch}` : pitch}st</span>
              <span>VORBIS .OGG</span>
            </>
          ) : (
            <>
              <span>YAW:{yawDeg}°</span>
              <span>WIREFRAME</span>
            </>
          )}
        </div>
        <span>Zero Bundled Assets</span>
      </div>
    </div>
  );
};
