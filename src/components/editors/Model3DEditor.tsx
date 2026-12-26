import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { useProject } from '../../state/ProjectContext';
import { useEditorDirtyGuard } from '../../core/useEditorDirtyGuard';
import type { AssetStatus } from '../../core/types';
import {
  assetPathToModelRef,
  normalizeModelRef,
  resolveModelChain,
  resolveTextureVariable,
  type DisplaySlot,
  type DisplayTransform,
  type MinecraftModelJson,
  type ResolvedMinecraftModel,
} from '../../core/minecraftModelResolver';
import { applyDisplayTransform, buildThreeModelGroup } from '../../core/threeModelBuilder';
import { RotaryDial } from '../ui/RotaryDial';
import { PrecisionSlider } from '../ui/PrecisionSlider';
import { ToggleSwitch } from '../ui/ToggleSwitch';
import { ToolButton } from '../ui/ToolButton';
import { PixelIcon } from '../ui/PixelIcon';
import { EmptyState } from '../ui/EmptyState';
import { CloneAssetModal, type CloneSelectionPayload } from '../modals/CloneAssetModal';
import { ItemDefinitionEditor } from './ItemDefinitionEditor';
import { DockablePanel } from '../workspace/DockablePanel';

const DISPLAY_SLOTS: { id: DisplaySlot; label: string }[] = [
  { id: 'firstperson_righthand', label: '1st Person R' },
  { id: 'firstperson_lefthand', label: '1st Person L' },
  { id: 'thirdperson_righthand', label: '3rd Person R' },
  { id: 'thirdperson_lefthand', label: '3rd Person L' },
  { id: 'gui', label: 'GUI' },
  { id: 'head', label: 'Head' },
  { id: 'ground', label: 'Ground' },
  { id: 'fixed', label: 'Item Frame' },
];

const PARENT_PRESETS = [
  'minecraft:block/cube_all',
  'minecraft:block/cube_column',
  'minecraft:block/cube_bottom_top',
  'minecraft:block/orientable',
  'minecraft:block/cross',
  'minecraft:block/fence_post',
  'minecraft:block/fence_side',
  'minecraft:block/fence_inventory',
  'minecraft:block/stairs',
  'minecraft:block/slab',
  'minecraft:item/generated',
  'minecraft:item/handheld',
];

export const Model3DEditor: React.FC<{ path: string }> = ({ path }) => {
  const {
    activeProject,
    assets,
    readAssetData,
    saveAssetEdit,
    resetAssetToVanilla,
    setAssetStatuses,
    setActivePath,
    refreshTextValidation,
    pushToast,
  } = useProject();

  const [model, setModel] = useState<MinecraftModelJson>({});
  const [resolved, setResolved] = useState<ResolvedMinecraftModel | null>(null);
  const [rawMode, setRawMode] = useState(false);
  const [showCloneModal, setShowCloneModal] = useState(false);
  const [showLegacyOverrides, setShowLegacyOverrides] = useState(false);
  const [rawText, setRawText] = useState('{}');
  const [slot, setSlot] = useState<DisplaySlot>('gui');
  const [previewTransform, setPreviewTransform] = useState(false);
  const [lightAngle, setLightAngle] = useState(45);
  const [missing, setMissing] = useState(false);
  const [unresolvedCount, setUnresolvedCount] = useState(0);

  const mountRef = useRef<HTMLDivElement>(null);
  const orbitRef = useRef<THREE.Group | null>(null);
  const modelHolderRef = useRef<THREE.Group | null>(null);
  const lightRef = useRef<THREE.DirectionalLight | null>(null);
  const rotRef = useRef({ x: 0.42, y: 0.72 });
  const dragRef = useRef<{ x: number; y: number } | null>(null);
  const savedSnapRef = useRef<{ raw: string; pretty: string }>({ raw: '{}', pretty: '{}' });

  const assetEntry = assets.find((a) => a.path === path);
  const currentStatus: AssetStatus = assetEntry?.status ?? 'vanilla';

  const availableTextureRefs = useMemo(
    () =>
      assets
        .filter((a) => a.tags.mediaType === 'texture' && a.path.includes('/textures/'))
        .map((a) => `minecraft:${a.path.replace(/^assets\/minecraft\/textures\//, '').replace(/\.png$/i, '')}`),
    [assets]
  );

  const availableModelRefs = useMemo(() => {
    const fromAssets = assets
      .filter((a) => a.tags.mediaType === 'model' && a.path.includes('/models/'))
      .map((a) => assetPathToModelRef(a.path));
    return Array.from(new Set([...PARENT_PRESETS, ...fromAssets]));
  }, [assets]);

  const readJsonByPath = useCallback(
    async (assetPath: string): Promise<MinecraftModelJson | null> => {
      const bin = await readAssetData(assetPath);
      if (!bin) return null;
      try {
        return JSON.parse(new TextDecoder().decode(bin.data)) as MinecraftModelJson;
      } catch {
        return null;
      }
    },
    [readAssetData]
  );

  useEffect(() => {
    let cancelled = false;
    setMissing(false);
    setRawMode(false);
    void readAssetData(path).then((bin) => {
      if (cancelled) return;
      if (!bin) {
        setMissing(true);
        return;
      }
      const text = new TextDecoder().decode(bin.data);
      setRawText(text);
      try {
        const parsed = JSON.parse(text) as MinecraftModelJson;
        savedSnapRef.current = { raw: text, pretty: JSON.stringify(parsed, null, 2) };
        setModel(parsed);
      } catch {
        savedSnapRef.current = { raw: text, pretty: '{}' };
        setRawMode(true);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [path, readAssetData]);

  // Recursively resolve parent chain whenever `model` or `path` changes
  useEffect(() => {
    if (missing) return;
    let cancelled = false;
    void resolveModelChain(path, readJsonByPath, model).then((res) => {
      if (!cancelled) setResolved(res);
    });
    return () => {
      cancelled = true;
    };
  }, [path, model, missing, readJsonByPath]);

  // Build Three.js scene from resolved model geometry, parent elements, UVs & rotations
  useEffect(() => {
    const container = mountRef.current;
    if (!container || rawMode || !resolved) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0e0e10);
    const w = container.clientWidth || 400;
    const h = container.clientHeight || 360;
    const camera = new THREE.PerspectiveCamera(42, w / h, 0.1, 100);
    camera.position.set(0, 0, 2.8);

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(w, h);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    scene.add(new THREE.AmbientLight(0xffffff, 0.72));
    const dir = new THREE.DirectionalLight(0xffffff, 0.85);
    const rad = (lightAngle * Math.PI) / 180;
    dir.position.set(Math.cos(rad) * 4, 3, Math.sin(rad) * 4);
    scene.add(dir);
    lightRef.current = dir;

    const grid = new THREE.GridHelper(3, 12, 0x3f3f46, 0x222226);
    grid.position.y = -0.5;
    scene.add(grid);

    const orbit = new THREE.Group();
    orbit.rotation.set(rotRef.current.x, rotRef.current.y, 0);
    scene.add(orbit);
    orbitRef.current = orbit;

    const modelHolder = new THREE.Group();
    orbit.add(modelHolder);
    modelHolderRef.current = modelHolder;

    let disposed = false;
    let builtDispose: (() => void) | null = null;

    void buildThreeModelGroup(resolved, readAssetData, {
      isDisposed: () => disposed,
    }).then((built) => {
      if (disposed) {
        built.dispose();
        return;
      }
      builtDispose = built.dispose;
      modelHolder.add(built.group);
      setUnresolvedCount(built.unresolvedCount);
      if (previewTransform) {
        applyDisplayTransform(modelHolder, resolved.display[slot]);
      }
    });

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
        renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
        renderer.setSize(nw, nh);
      }
    });
    ro.observe(container);

    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      ro.disconnect();
      builtDispose?.();
      renderer.dispose();
    };
  }, [resolved, rawMode, readAssetData]);

  // Apply light angle updates without rebuilding geometry
  useEffect(() => {
    if (!lightRef.current) return;
    const rad = (lightAngle * Math.PI) / 180;
    lightRef.current.position.set(Math.cos(rad) * 4, 3, Math.sin(rad) * 4);
  }, [lightAngle]);

  // Apply active display transform live when toggled
  useEffect(() => {
    if (!modelHolderRef.current || !resolved) return;
    if (previewTransform) {
      applyDisplayTransform(modelHolderRef.current, resolved.display[slot]);
    } else {
      applyDisplayTransform(modelHolderRef.current, undefined);
    }
  }, [previewTransform, slot, resolved]);

  const activeTransform: Required<DisplayTransform> = {
    rotation: model.display?.[slot]?.rotation ?? resolved?.display[slot]?.rotation ?? [0, 0, 0],
    translation: model.display?.[slot]?.translation ?? resolved?.display[slot]?.translation ?? [0, 0, 0],
    scale: model.display?.[slot]?.scale ?? resolved?.display[slot]?.scale ?? [1, 1, 1],
  };

  const updateTransform = (field: keyof DisplayTransform, axis: 0 | 1 | 2, val: number) => {
    const arr: [number, number, number] = [...activeTransform[field]];
    arr[axis] = val;
    setModel((prev) => ({
      ...prev,
      display: {
        ...prev.display,
        [slot]: {
          ...activeTransform,
          [field]: arr,
        },
      },
    }));
  };

  const handleCloneApply = async (payload: CloneSelectionPayload) => {
    const text = new TextDecoder().decode(payload.data);
    if (payload.action === 'save-now') {
      await saveAssetEdit(path, text, { markStatus: 'completed', mimeType: 'application/json' });
      refreshTextValidation(path, text);
      try {
        const parsed = JSON.parse(text) as MinecraftModelJson;
        savedSnapRef.current = { raw: text, pretty: JSON.stringify(parsed, null, 2) };
      } catch {
        savedSnapRef.current = { raw: text, pretty: text };
      }
    }
    setRawText(text);
    try {
      setModel(JSON.parse(text) as MinecraftModelJson);
    } catch {
      setRawMode(true);
    }
    pushToast(`Cloned ${payload.sourcePath.split('/').pop()}.`, 'success');
  };

  const handleSave = async (): Promise<boolean> => {
    const out = rawMode ? rawText : JSON.stringify(model, null, 2);
    try {
      const parsed = JSON.parse(out) as MinecraftModelJson;
      savedSnapRef.current = { raw: out, pretty: JSON.stringify(parsed, null, 2) };
    } catch {
      pushToast('Invalid JSON syntax.', 'error');
      return false;
    }
    await saveAssetEdit(path, out, { mimeType: 'application/json' });
    refreshTextValidation(path, out);
    setRawText(out);
    pushToast(`Saved ${path.split('/').pop()}.`, 'success');
    return true;
  };

  const isDirty = !missing && (rawMode ? rawText !== savedSnapRef.current.raw : JSON.stringify(model, null, 2) !== savedSnapRef.current.pretty);
  useEditorDirtyGuard(path, !showLegacyOverrides && isDirty, handleSave);

  if (showLegacyOverrides) {
    return (
      <ItemDefinitionEditor
        path={path}
        legacyOverrideMode
        onBackToModel3D={() => setShowLegacyOverrides(false)}
      />
    );
  }

  const isLegacyItemModel =
    path.toLowerCase().includes('/models/item/') &&
    ((activeProject?.packFormat ?? 46) < 46 || Array.isArray((model as Record<string, unknown>).overrides));

  if (missing) {
    return (
      <EmptyState
        title="Model JSON not loaded"
        message={`No model file found at ${path}.`}
      />
    );
  }

  const allTextureKeys = Array.from(
    new Set([
      ...Object.keys(model.textures ?? {}),
      ...Object.keys(resolved?.textures ?? {}),
    ])
  );

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-[var(--bg-app)]">
      <div className="h-9 px-2.5 shrink-0 flex items-center justify-between gap-2 bg-[var(--bg-panel)] border-b border-[var(--border)]">
        <div className="min-w-0 flex items-center gap-1.5 overflow-hidden">
          <span className="font-mono-tech text-[11px] text-[var(--text-secondary)] truncate">
            {path}
          </span>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <select
            value={currentStatus}
            onChange={(e) => void setAssetStatuses([path], e.target.value as AssetStatus)}
            className="h-6 px-1.5 text-[11px] bg-[var(--bg-elevated)] border border-[var(--border)] rounded-[2px]"
          >
            <option value="vanilla">Vanilla</option>
            <option value="wip">WIP</option>
            <option value="completed">Completed</option>
            <option value="ignored">Ignored</option>
          </select>
          {assetEntry?.edited && (
            <ToolButton size="xs" variant="ghost" onClick={() => void resetAssetToVanilla([path])}>
              Reset
            </ToolButton>
          )}
          <ToolButton size="xs" variant="ghost" onClick={() => setShowCloneModal(true)}>
            <PixelIcon name="copy" size={16} />
            Clone From...
          </ToolButton>
          {isLegacyItemModel && (
            <ToolButton size="xs" onClick={() => setShowLegacyOverrides(true)}>
              <PixelIcon name="layers" size={16} />
              Item Overrides
            </ToolButton>
          )}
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

      {/* Parent Chain Breadcrumb */}
      {resolved && resolved.parentChain.length > 1 && !rawMode && (
        <div className="h-7 px-2.5 shrink-0 flex items-center gap-1.5 bg-[var(--bg-elevated)] border-b border-[var(--border)] font-mono-tech text-[10px] text-[var(--text-muted)] overflow-x-auto">
          <span className="text-[var(--text-secondary)]">Chain:</span>
          {resolved.parentChain.map((p, idx) => {
            const label = p.split('/').pop()?.replace(/\.json$/i, '') ?? p;
            const isSelf = idx === 0;
            return (
              <React.Fragment key={p}>
                {idx > 0 && <span className="opacity-50">→</span>}
                <button
                  type="button"
                  disabled={isSelf}
                  onClick={() => setActivePath(p)}
                  className={
                    isSelf
                      ? 'text-[var(--text-primary)] font-semibold'
                      : 'text-[var(--accent)] hover:underline cursor-pointer'
                  }
                  title={p}
                >
                  {label}
                </button>
              </React.Fragment>
            );
          })}
          {resolved.elementsSource && resolved.elementsSource !== path && (
            <span className="ml-auto text-[var(--text-muted)]">
              {resolved.elements.length} el from {resolved.elementsSource.split('/').pop()}
            </span>
          )}
        </div>
      )}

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
                if (!dragRef.current || !orbitRef.current) return;
                const dx = e.clientX - dragRef.current.x;
                const dy = e.clientY - dragRef.current.y;
                dragRef.current = { x: e.clientX, y: e.clientY };
                rotRef.current.y += dx * 0.012;
                rotRef.current.x = Math.max(-1.4, Math.min(1.4, rotRef.current.x + dy * 0.012));
                orbitRef.current.rotation.set(rotRef.current.x, rotRef.current.y, 0);
              }}
              onPointerUp={() => { dragRef.current = null; }}
              className="w-full h-full cursor-grab active:cursor-grabbing"
            />

            {resolved?.isBuiltinEntity && (
              <div className="absolute bottom-2 left-2 px-2 py-1 bg-[var(--bg-panel)] border border-[var(--border-strong)] font-mono-tech text-[10px] text-[var(--text-secondary)]">
                Built-in entity model (rendered by Minecraft code, no JSON cuboids).
              </div>
            )}

            {!resolved?.isBuiltinEntity && resolved && resolved.elements.length === 0 && !resolved.isGeneratedItem && (
              <div className="absolute bottom-2 left-2 px-2 py-1 bg-[var(--bg-panel)] border border-[var(--border-strong)] font-mono-tech text-[10px] text-[var(--warning)]">
                {resolved.missingParents.length > 0
                  ? `Parent model not found: ${resolved.missingParents[0]}`
                  : 'Model defines no elements or parent geometry.'}
              </div>
            )}

            {unresolvedCount > 0 && (
              <div className="absolute bottom-2 right-2 px-2 py-1 bg-[var(--bg-panel)] border border-[var(--border-strong)] font-mono-tech text-[10px] text-[var(--warning)]">
                {unresolvedCount} unresolved face(s) — wireframe shown.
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

          {/* Dockable / Resizable Inspector Panel */}
          <DockablePanel id="model-inspector" title="Model Inspector">
          <aside className="w-full h-full overflow-auto bg-[var(--bg-panel)] p-3 flex flex-col gap-4 divide-y divide-[var(--border)]">
            <div className="flex flex-col gap-2">
              <span className="inspector-heading">Parent Model</span>
              <div className="flex items-center gap-1">
                <input
                  list="packitup-model-refs"
                  value={model.parent ?? ''}
                  placeholder="None (custom elements)"
                  onChange={(e) => setModel((prev) => ({ ...prev, parent: e.target.value || undefined }))}
                  className="flex-1 min-w-0 h-7 px-2 font-mono-tech text-[11px] bg-[var(--bg-elevated)] border border-[var(--border)] rounded-[2px]"
                />
                {model.parent && !model.parent.startsWith('builtin/') && (
                  <ToolButton
                    size="xs"
                    title="Open parent model"
                    onClick={() => setActivePath(normalizeModelRef(model.parent!))}
                  >
                    <PixelIcon name="external" size={16} />
                  </ToolButton>
                )}
              </div>
              <datalist id="packitup-model-refs">
                {availableModelRefs.slice(0, 600).map((m) => (
                  <option key={m} value={m} />
                ))}
              </datalist>
            </div>

            {/* Texture Slot Mapper */}
            <div className="pt-3 flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <span className="inspector-heading">Texture Slots</span>
                <ToolButton
                  size="xs"
                  onClick={() => {
                    const key = `tex${allTextureKeys.length}`;
                    setModel((prev) => ({
                      ...prev,
                      textures: { ...prev.textures, [key]: availableTextureRefs[0] ?? 'minecraft:block/stone' },
                    }));
                  }}
                >
                  <PixelIcon name="plus" size={16} />
                </ToolButton>
              </div>
              {allTextureKeys.map((key) => {
                const isOwn = model.textures && key in model.textures;
                const displayVal = isOwn ? model.textures![key] : resolved?.textures[key] ?? '';
                const targetPath = resolved
                  ? resolveTextureVariable(displayVal, resolved.textures)
                  : null;
                return (
                  <div key={key} className="flex items-center gap-1.5">
                    <span
                      className={`font-mono-tech text-[10px] min-w-[68px] max-w-[82px] truncate ${
                        isOwn ? 'text-[var(--accent)]' : 'text-[var(--text-muted)]'
                      }`}
                      title={isOwn ? `#${key}` : `#${key} (inherited)`}
                    >
                      #{key}
                    </span>
                    <input
                      list="packitup-tex-refs"
                      value={displayVal}
                      onChange={(e) =>
                        setModel((prev) => ({
                          ...prev,
                          textures: { ...prev.textures, [key]: e.target.value },
                        }))
                      }
                      className="flex-1 min-w-0 h-6 px-1.5 font-mono-tech text-[10px] bg-[var(--bg-canvas)] border border-[var(--border)] rounded-[2px]"
                    />
                    {targetPath && (
                      <ToolButton
                        size="xs"
                        variant="ghost"
                        title={`Open ${targetPath}`}
                        onClick={() => setActivePath(targetPath)}
                      >
                        <PixelIcon name="external" size={16} />
                      </ToolButton>
                    )}
                  </div>
                );
              })}
              <datalist id="packitup-tex-refs">
                {availableTextureRefs.slice(0, 600).map((r) => (
                  <option key={r} value={r} />
                ))}
              </datalist>
            </div>

            {/* Display Transform Sliders */}
            <div className="pt-3 flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <span className="inspector-heading">Display Transform</span>
                <ToggleSwitch
                  checked={previewTransform}
                  onChange={setPreviewTransform}
                  label="Preview"
                />
              </div>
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
                <PrecisionSlider label="X" value={activeTransform.rotation[0]} min={-180} max={180} labelWidth="w-4" onChange={(v) => updateTransform('rotation', 0, v)} />
                <PrecisionSlider label="Y" value={activeTransform.rotation[1]} min={-180} max={180} labelWidth="w-4" onChange={(v) => updateTransform('rotation', 1, v)} />
                <PrecisionSlider label="Z" value={activeTransform.rotation[2]} min={-180} max={180} labelWidth="w-4" onChange={(v) => updateTransform('rotation', 2, v)} />
              </div>
              <div className="flex flex-col gap-1">
                <span className="text-[10px] font-mono-tech text-[var(--text-muted)]">POSITION</span>
                <PrecisionSlider label="X" value={activeTransform.translation[0]} min={-80} max={80} step={0.5} labelWidth="w-4" onChange={(v) => updateTransform('translation', 0, v)} />
                <PrecisionSlider label="Y" value={activeTransform.translation[1]} min={-80} max={80} step={0.5} labelWidth="w-4" onChange={(v) => updateTransform('translation', 1, v)} />
                <PrecisionSlider label="Z" value={activeTransform.translation[2]} min={-80} max={80} step={0.5} labelWidth="w-4" onChange={(v) => updateTransform('translation', 2, v)} />
              </div>
              <div className="flex flex-col gap-1">
                <span className="text-[10px] font-mono-tech text-[var(--text-muted)]">SCALE</span>
                <PrecisionSlider label="X" value={activeTransform.scale[0]} min={0} max={4} step={0.05} labelWidth="w-4" onChange={(v) => updateTransform('scale', 0, v)} />
                <PrecisionSlider label="Y" value={activeTransform.scale[1]} min={0} max={4} step={0.05} labelWidth="w-4" onChange={(v) => updateTransform('scale', 1, v)} />
                <PrecisionSlider label="Z" value={activeTransform.scale[2]} min={0} max={4} step={0.05} labelWidth="w-4" onChange={(v) => updateTransform('scale', 2, v)} />
              </div>
            </div>
          </aside>
          </DockablePanel>
        </div>
      )}
      {showCloneModal && (
        <CloneAssetModal targetPath={path} onApply={handleCloneApply} onClose={() => setShowCloneModal(false)} />
      )}
    </div>
  );
};
