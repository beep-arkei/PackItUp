import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RotaryDial } from '../ui/RotaryDial';

type PreviewTab = 'pixel' | 'audio' | 'visual' | 'items' | 'reload';

const TABS: { id: PreviewTab; label: string }[] = [
  { id: 'pixel', label: 'Pixel & Dock' },
  { id: 'audio', label: 'Audio & SFX' },
  { id: 'visual', label: 'Visual Studios' },
  { id: 'items', label: 'Item Defs' },
  { id: 'reload', label: 'Live Reload' },
];

// Abstract geometric envelope heights (not an audio asset)
const WAVEFORM_BARS = [
  16, 28, 42, 34, 60, 74, 52, 84, 92, 72, 54, 80, 96, 68, 46, 62, 78, 90,
  66, 48, 38, 64, 74, 56, 44, 34, 58, 76, 60, 42, 26, 36, 52, 30, 22, 14,
];

const PALETTE = ['#d99b38', '#f4f4f5', '#71717a', 'transparent'];

export const InteractiveStudioPreview: React.FC = () => {
  const [tab, setTab] = useState<PreviewTab>('pixel');
  const [paused, setPaused] = useState(false);
  const [inView, setInView] = useState(true);
  const rootRef = useRef<HTMLDivElement>(null);

  // Tab 1: Pixel + Dockable wireframe
  const [cells, setCells] = useState<string[]>(() => Array(256).fill('transparent'));
  const [brushColor, setBrushColor] = useState('#d99b38');
  const [tileGuide, setTileGuide] = useState(true);
  const [cursor, setCursor] = useState<{ x: number; y: number } | null>(null);
  const paintingRef = useRef(false);
  const mountRef = useRef<HTMLDivElement>(null);

  // Tab 2: Audio & SFX
  const [playheadPct, setPlayheadPct] = useState(34);
  const [speed, setSpeed] = useState(1.0);
  const [pitch, setPitch] = useState(0);

  // Tab 3: Visual Studios schematic
  const [visualMode, setVisualMode] = useState<'panorama' | 'darkgui' | 'painting'>('darkgui');
  const [splitPct, setSplitPct] = useState(50);

  // Tab 4: Item Model Definitions (1.21.4+)
  const [cmdVal, setCmdVal] = useState(101);

  // Observe visibility so off-screen WebGL/timers pause cleanly
  useEffect(() => {
    const el = rootRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(
      (entries) => setInView(entries[0]?.isIntersecting ?? true),
      { threshold: 0.1 }
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  // Auto-cycle every 7s when not paused & visible
  useEffect(() => {
    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (paused || !inView || reduced) return;
    const t = window.setInterval(() => {
      setTab((prev) => {
        const idx = TABS.findIndex((x) => x.id === prev);
        return TABS[(idx + 1) % TABS.length].id;
      });
    }, 7000);
    return () => window.clearInterval(t);
  }, [paused, inView]);

  // Subtle playhead glide on Audio tab
  useEffect(() => {
    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (tab !== 'audio' || !inView || reduced) return;
    const id = window.setInterval(() => {
      setPlayheadPct((p) => (p >= 96 ? 4 : p + 0.6));
    }, 50);
    return () => window.clearInterval(id);
  }, [tab, inView]);

  // Rotating wireframe block/rig inside Pixel & Dock tab (strictly geometric wireframe — zero textures)
  useEffect(() => {
    if (tab !== 'pixel' || !inView) return;
    const container = mountRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0e0e10);
    const w = container.clientWidth || 160;
    const h = container.clientHeight || 160;
    const camera = new THREE.PerspectiveCamera(40, w / h, 0.1, 50);
    camera.position.set(0, 0.5, 3.0);
    camera.lookAt(0, 0, 0);

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(w, h);
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const group = new THREE.Group();
    const outer = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(1.15, 1.15, 1.15)),
      new THREE.LineBasicMaterial({ color: 0xd99b38 })
    );
    const inner = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(0.62, 0.62, 0.62)),
      new THREE.LineBasicMaterial({ color: 0x52525b })
    );
    group.add(outer, inner);
    scene.add(group);

    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    let raf = 0;
    let angle = 0.6;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      if (!reduced) angle += 0.008;
      group.rotation.y = angle;
      group.rotation.x = 0.4;
      renderer.render(scene, camera);
    };
    loop();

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
      outer.geometry.dispose();
      (outer.material as THREE.Material).dispose();
      inner.geometry.dispose();
      (inner.material as THREE.Material).dispose();
      renderer.dispose();
    };
  }, [tab, inView]);

  const paintCell = (idx: number) => {
    setCells((prev) => {
      const next = [...prev];
      next[idx] = brushColor;
      return next;
    });
  };

  const activeTabIdx = TABS.findIndex((t) => t.id === tab);
  const resolvedTier = cmdVal >= 300 ? 'mythic_blade' : cmdVal >= 200 ? 'ember_blade' : cmdVal >= 100 ? 'frost_blade' : 'diamond_sword';

  return (
    <div
      ref={rootRef}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      className="w-full bg-[#18181b] border border-[#2e2e33] rounded-[2px] overflow-hidden select-none"
    >
      {/* Window chrome + 5 sliding tabs */}
      <div className="h-9 px-2.5 bg-[#121214] border-b border-[#2e2e33] flex items-center justify-between gap-2 overflow-x-auto">
        <div className="relative flex items-center gap-0.5 shrink-0">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setPaused(true);
                setTab(t.id);
              }}
              className={`relative h-7 px-2.5 font-mono-tech text-[10px] cursor-pointer transition-colors ${
                tab === t.id ? 'text-[#d99b38]' : 'text-[#71717a] hover:text-[#f4f4f5]'
              }`}
            >
              {t.label}
            </button>
          ))}
          <span
            aria-hidden="true"
            className="absolute bottom-0 h-[2px] bg-[#d99b38] transition-all duration-200"
            style={{
              width: `${100 / TABS.length}%`,
              left: `${(activeTabIdx * 100) / TABS.length}%`,
            }}
          />
        </div>
        <span className="hidden sm:inline font-mono-tech text-[9px] text-[#52525b] shrink-0">
          {paused ? 'MANUAL' : 'AUTO'}
        </span>
      </div>

      {/* Viewport */}
      <div className="h-[290px] bg-[#0e0e10] p-3 flex flex-col justify-between overflow-hidden">
        {tab === 'pixel' && (
          <div className="flex-1 min-h-0 flex gap-3 items-stretch">
            {/* Empty interactive 16x16 pixel grid */}
            <div className="flex-1 min-w-0 flex flex-col gap-2">
              <div className="flex items-center justify-between text-[9px] font-mono-tech text-[#71717a]">
                <span>16×16 CANVAS · {tileGuide ? '3×3 TILE ON' : 'SINGLE'}</span>
                <button
                  type="button"
                  onClick={() => setTileGuide((v) => !v)}
                  className="text-[#d99b38] hover:underline cursor-pointer"
                >
                  Toggle Tile
                </button>
              </div>
              <div className="flex-1 flex items-center justify-center">
                <div
                  className={`grid grid-cols-16 border ${tileGuide ? 'border-[#d99b38]/60' : 'border-[#2e2e33]'}`}
                  style={{ width: 176, height: 176, backgroundColor: '#141417' }}
                  onMouseLeave={() => {
                    paintingRef.current = false;
                    setCursor(null);
                  }}
                  onMouseUp={() => {
                    paintingRef.current = false;
                  }}
                >
                  {cells.map((col, idx) => (
                    <div
                      key={idx}
                      onMouseDown={() => {
                        paintingRef.current = true;
                        paintCell(idx);
                      }}
                      onMouseEnter={() => {
                        setCursor({ x: idx % 16, y: Math.floor(idx / 16) });
                        if (paintingRef.current) paintCell(idx);
                      }}
                      className="border-[0.5px] border-white/[0.04] cursor-crosshair"
                      style={{ backgroundColor: col }}
                    />
                  ))}
                </div>
              </div>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1">
                  {PALETTE.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setBrushColor(c)}
                      className={`w-4 h-4 border cursor-pointer ${
                        brushColor === c ? 'border-[#d99b38]' : 'border-[#3f3f46]'
                      } ${c === 'transparent' ? 'checkerboard' : ''}`}
                      style={c === 'transparent' ? undefined : { backgroundColor: c }}
                    />
                  ))}
                </div>
                <span className="font-mono-tech text-[9px] text-[#71717a]">
                  {cursor ? `X:${cursor.x} Y:${cursor.y}` : 'DRAW PIXELS'}
                </span>
              </div>
            </div>

            {/* Dockable Wireframe Panel */}
            <div className="w-[155px] shrink-0 border border-[#2e2e33] bg-[#18181b] flex flex-col">
              <div className="h-5 px-1.5 bg-[#141417] border-b border-[#2e2e33] flex items-center justify-between font-mono-tech text-[8px] uppercase text-[#a1a1aa]">
                <span>3D Dock</span>
                <span className="text-[#d99b38]">⋮⋮</span>
              </div>
              <div ref={mountRef} className="flex-1 min-h-0" />
              <div className="h-5 px-1.5 border-t border-[#2e2e33] font-mono-tech text-[8px] text-[#71717a] flex items-center justify-between">
                <span>DRAG / FLOAT</span>
                <span>NEAREST</span>
              </div>
            </div>
          </div>
        )}

        {tab === 'audio' && (
          <div className="flex-1 min-h-0 flex flex-col justify-between gap-2.5">
            <div className="relative flex-1 bg-[#141417] border border-[#2e2e33] p-2.5 flex flex-col justify-center gap-2 overflow-hidden">
              <div className="flex items-end gap-[3px] h-[72px]">
                {WAVEFORM_BARS.map((h, i) => {
                  const pct = (i / WAVEFORM_BARS.length) * 100;
                  const passed = pct < playheadPct;
                  return (
                    <div
                      key={i}
                      className="flex-1 transition-colors duration-75"
                      style={{
                        height: `${h}%`,
                        backgroundColor: passed ? '#d99b38' : '#3f3f46',
                      }}
                    />
                  );
                })}
              </div>
              {/* Simulated right-click menu badge */}
              <div className="absolute right-4 top-3 px-2 py-1 bg-[#18181b] border border-[#3f3f46] font-mono-tech text-[9px] text-[#f4f4f5]">
                Right-Click → <span className="text-[#d99b38]">Split at Cursor</span>
              </div>
              {/* Playhead */}
              <div
                className="pointer-events-none absolute top-0 bottom-0 w-px bg-[#f4f4f5]"
                style={{ left: `${playheadPct}%` }}
              />
              {/* Segmented VU meter */}
              <div className="flex items-center gap-1 pt-1 border-t border-[#222226]">
                <span className="font-mono-tech text-[8px] text-[#71717a] w-8">VU</span>
                {Array.from({ length: 16 }).map((_, i) => {
                  const active = i < 9 + Math.round(Math.sin(playheadPct * 0.3) * 3);
                  return (
                    <span
                      key={i}
                      className="h-2 flex-1"
                      style={{
                        backgroundColor: !active
                          ? '#222226'
                          : i >= 13
                            ? '#dc5252'
                            : i >= 10
                              ? '#d99b38'
                              : '#3ea66b',
                      }}
                    />
                  );
                })}
              </div>
            </div>
            <div className="flex items-center justify-around bg-[#18181b] border border-[#2e2e33] py-2">
              <RotaryDial label="Speed" value={speed} min={0.25} max={3} step={0.05} defaultValue={1} unit="x" size={34} onChange={setSpeed} />
              <RotaryDial label="Pitch" value={pitch} min={-12} max={12} defaultValue={0} unit="st" size={34} onChange={setPitch} />
              <div className="font-mono-tech text-[9px] text-[#a1a1aa] text-right">
                <div className="text-[#3ea66b]">OGG VORBIS</div>
                <div className="text-[#71717a]">AUTO MONO/3D</div>
              </div>
            </div>
          </div>
        )}

        {tab === 'visual' && (
          <div className="flex-1 min-h-0 flex flex-col gap-2.5">
            <div className="flex items-center gap-1">
              {(
                [
                  ['darkgui', 'HUD Dark Mode'],
                  ['panorama', '360° Panorama'],
                  ['painting', 'Painting Wall'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setVisualMode(id)}
                  className={`h-6 px-2 font-mono-tech text-[9px] border rounded-[2px] cursor-pointer ${
                    visualMode === id
                      ? 'bg-[var(--accent-muted)] border-[#d99b38] text-[#d99b38]'
                      : 'bg-[#18181b] border-[#2e2e33] text-[#a1a1aa]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {visualMode === 'darkgui' && (
              <div className="flex-1 relative border border-[#2e2e33] overflow-hidden flex items-center justify-center bg-[#c6c6c6]">
                <div
                  className="absolute inset-y-0 right-0 bg-[#1c1c20] border-l-2 border-[#d99b38]"
                  style={{ left: `${splitPct}%` }}
                />
                <div className="relative z-10 grid grid-cols-5 gap-1.5">
                  {Array.from({ length: 10 }).map((_, i) => (
                    <div key={i} className="w-7 h-7 border border-[#52525b] bg-black/25" />
                  ))}
                </div>
                <input
                  type="range"
                  min={15}
                  max={85}
                  value={splitPct}
                  onChange={(e) => setSplitPct(Number(e.target.value))}
                  aria-label="Dark Mode GUI split slider"
                  className="studio-slider absolute bottom-2 left-4 right-4 z-20"
                />
              </div>
            )}

            {visualMode === 'panorama' && (
              <div className="flex-1 border border-[#2e2e33] bg-[#141417] grid grid-cols-3 gap-2 p-3 items-center justify-items-center">
                {['0 Front', '1 Right', '2 Back', '3 Left', '4 Top', '5 Bottom'].map((face) => (
                  <div
                    key={face}
                    className="w-full h-16 border border-dashed border-[#3f3f46] bg-[#18181b] flex items-center justify-center font-mono-tech text-[9px] text-[#a1a1aa]"
                  >
                    {face}
                  </div>
                ))}
              </div>
            )}

            {visualMode === 'painting' && (
              <div className="flex-1 border border-[#2e2e33] bg-[#141417] bg-pixel-grid flex items-center justify-center p-4">
                <div className="w-40 h-28 border-2 border-[#3f362c] bg-[#1e1a16] p-2 flex flex-col items-center justify-center gap-1">
                  <div className="w-full h-full border border-dashed border-[#d99b38] flex flex-col items-center justify-center font-mono-tech text-[10px] text-[#d99b38]">
                    <span>4×3 BLOCKS</span>
                    <span className="text-[8px] text-[#a1a1aa]">LOCKED 128×96 @ 32x</span>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {tab === 'items' && (
          <div className="flex-1 min-h-0 flex flex-col justify-between gap-2.5">
            <div className="p-3 bg-[#141417] border border-[#2e2e33] flex flex-col gap-2 font-mono-tech text-[10px]">
              <div className="text-[#d99b38]">minecraft:range_dispatch</div>
              <div className="pl-3 flex flex-col gap-1 border-l border-[#2e2e33]">
                <div className={cmdVal >= 100 && cmdVal < 200 ? 'text-[#3ea66b]' : 'text-[#71717a]'}>
                  threshold: 100 → item/frost_blade
                </div>
                <div className={cmdVal >= 200 && cmdVal < 300 ? 'text-[#3ea66b]' : 'text-[#71717a]'}>
                  threshold: 200 → item/ember_blade
                </div>
                <div className={cmdVal >= 300 ? 'text-[#3ea66b]' : 'text-[#71717a]'}>
                  threshold: 300 → item/mythic_blade
                </div>
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between font-mono-tech text-[10px]">
                <span className="text-[#a1a1aa]">Simulate custom_model_data</span>
                <span className="text-[#d99b38]">{cmdVal} ({resolvedTier})</span>
              </div>
              <input
                type="range"
                min={0}
                max={350}
                step={10}
                value={cmdVal}
                onChange={(e) => setCmdVal(Number(e.target.value))}
                className="studio-slider w-full"
              />
            </div>

            <div className="p-2 bg-[#18181b] border border-[#2e2e33] font-mono-tech text-[10px] text-[#3ea66b] truncate">
              /give @p minecraft:diamond_sword[minecraft:custom_model_data=&#123;floats:[{cmdVal}]&#125;]
            </div>
          </div>
        )}

        {tab === 'reload' && (
          <div className="flex-1 min-h-0 flex flex-col justify-center gap-4 px-2">
            <div className="grid grid-cols-3 gap-2 items-center">
              {[
                { title: 'Delta Sync', sub: 'Modified files only', accent: '#d99b38' },
                { title: 'resourcepacks/', sub: 'Uncompressed folder', accent: '#539bf5' },
                { title: 'F3 + T Reload', sub: 'Verified GLFW30', accent: '#3ea66b' },
              ].map((step) => (
                <div
                  key={step.title}
                  className="p-3 bg-[#18181b] border border-[#2e2e33] text-center flex flex-col gap-1"
                  style={{ borderTopColor: step.accent, borderTopWidth: 2 }}
                >
                  <div className="text-[11px] font-semibold text-[#f4f4f5]">{step.title}</div>
                  <div className="font-mono-tech text-[9px] text-[#71717a]">{step.sub}</div>
                </div>
              ))}
            </div>
            <div className="flex items-center justify-center gap-2 font-mono-tech text-[10px] text-[#a1a1aa]">
              <span className="px-1.5 py-0.5 bg-[#18181b] border border-[#3f3f46]">Ctrl</span>
              <span>+</span>
              <span className="px-1.5 py-0.5 bg-[#18181b] border border-[#3f3f46]">Shift</span>
              <span>+</span>
              <span className="px-1.5 py-0.5 bg-[#18181b] border border-[#3f3f46]">P</span>
              <span className="text-[#71717a] ml-1">Zero PowerShell · Win32 SendInput</span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
