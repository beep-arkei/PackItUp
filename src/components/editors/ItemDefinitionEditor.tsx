import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { useProject } from '../../state/ProjectContext';
import { useEditorDirtyGuard } from '../../core/useEditorDirtyGuard';
import type { AssetStatus } from '../../core/types';
import {
  assetPathToModelRef,
  normalizeModelRef,
  resolveModelChain,
  type MinecraftModelJson,
} from '../../core/minecraftModelResolver';
import { buildThreeModelGroup } from '../../core/threeModelBuilder';
import { ToggleSwitch } from '../ui/ToggleSwitch';
import { ToolButton } from '../ui/ToolButton';
import { PixelIcon } from '../ui/PixelIcon';
import { EmptyState } from '../ui/EmptyState';
import { CloneAssetModal, type CloneSelectionPayload } from '../modals/CloneAssetModal';

interface ItemModelNode {
  type?: string;
  model?: string;
  tints?: unknown[];
  property?: string;
  on_true?: ItemModelNode;
  on_false?: ItemModelNode;
  fallback?: ItemModelNode;
  cases?: { when?: unknown; model?: ItemModelNode }[];
  entries?: { threshold?: number; model?: ItemModelNode }[];
  models?: ItemModelNode[];
  base?: string;
  [key: string]: unknown;
}

interface ItemDefinitionJson {
  model?: ItemModelNode;
  hand_animation_on_swap?: boolean;
  oversized_in_gui?: boolean;
  [key: string]: unknown;
}

const ITEM_DEF_TYPES = [
  'minecraft:model',
  'minecraft:condition',
  'minecraft:select',
  'minecraft:range_dispatch',
  'minecraft:composite',
  'minecraft:special',
  'minecraft:empty',
];

interface ExtractedModelBranch {
  label: string;
  modelRef: string;
}

function extractBranches(node: ItemModelNode | undefined, prefix = 'root'): ExtractedModelBranch[] {
  if (!node || typeof node !== 'object') return [];
  const type = (node.type ?? '').replace(/^minecraft:/, '');
  if (type === 'model' && typeof node.model === 'string') {
    return [{ label: prefix, modelRef: node.model }];
  }
  if (type === 'special' && typeof node.base === 'string') {
    return [{ label: `${prefix} (special base)`, modelRef: node.base }];
  }
  const out: ExtractedModelBranch[] = [];
  if (type === 'condition') {
    out.push(...extractBranches(node.on_true, `${prefix}:true`));
    out.push(...extractBranches(node.on_false, `${prefix}:false`));
  } else if (type === 'select') {
    node.cases?.forEach((c, idx) => {
      const whenLabel = c.when !== undefined ? String(Array.isArray(c.when) ? c.when[0] : c.when) : `#${idx}`;
      out.push(...extractBranches(c.model, whenLabel));
    });
    out.push(...extractBranches(node.fallback, 'fallback'));
  } else if (type === 'range_dispatch') {
    node.entries?.forEach((e) => {
      out.push(...extractBranches(e.model, `≥${e.threshold ?? 0}`));
    });
    out.push(...extractBranches(node.fallback, 'fallback'));
  } else if (type === 'composite') {
    node.models?.forEach((m, idx) => {
      out.push(...extractBranches(m, `layer${idx}`));
    });
  } else if (typeof node.model === 'string') {
    out.push({ label: prefix, modelRef: node.model });
  }
  return out;
}

export const ItemDefinitionEditor: React.FC<{ path: string }> = ({ path }) => {
  const {
    assets,
    readAssetData,
    saveAssetEdit,
    resetAssetToVanilla,
    setAssetStatuses,
    setActivePath,
    refreshTextValidation,
    pushToast,
  } = useProject();

  const [data, setData] = useState<ItemDefinitionJson>({});
  const [rawMode, setRawMode] = useState(false);
  const [showCloneModal, setShowCloneModal] = useState(false);
  const [rawText, setRawText] = useState('{}');
  const [missing, setMissing] = useState(false);
  const [activeBranchIdx, setActiveBranchIdx] = useState(0);
  const [unresolvedCount, setUnresolvedCount] = useState(0);

  const mountRef = useRef<HTMLDivElement>(null);
  const orbitRef = useRef<THREE.Group | null>(null);
  const rotRef = useRef({ x: 0.42, y: 0.72 });
  const dragRef = useRef<{ x: number; y: number } | null>(null);
  const savedSnapRef = useRef<{ raw: string; pretty: string }>({ raw: '{}', pretty: '{}' });

  const assetEntry = assets.find((a) => a.path === path);
  const currentStatus: AssetStatus = assetEntry?.status ?? 'vanilla';

  const availableModelRefs = useMemo(
    () =>
      assets
        .filter((a) => a.tags.mediaType === 'model' && a.path.includes('/models/'))
        .map((a) => assetPathToModelRef(a.path)),
    [assets]
  );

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
    setActiveBranchIdx(0);
    void readAssetData(path).then((bin) => {
      if (cancelled) return;
      if (!bin) {
        setMissing(true);
        return;
      }
      const text = new TextDecoder().decode(bin.data);
      setRawText(text);
      try {
        const parsed = JSON.parse(text) as ItemDefinitionJson;
        savedSnapRef.current = { raw: text, pretty: JSON.stringify(parsed, null, 2) };
        setData(parsed);
      } catch {
        savedSnapRef.current = { raw: text, pretty: '{}' };
        setRawMode(true);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [path, readAssetData]);

  const branches = useMemo(() => extractBranches(data.model), [data.model]);
  const isComposite = (data.model?.type ?? '').replace(/^minecraft:/, '') === 'composite';
  const previewRefs = useMemo(() => {
    if (isComposite) return branches.map((b) => b.modelRef);
    const chosen = branches[activeBranchIdx] ?? branches[0];
    return chosen ? [chosen.modelRef] : [];
  }, [branches, isComposite, activeBranchIdx]);

  // Build Three.js preview resolving referenced model(s)
  useEffect(() => {
    const container = mountRef.current;
    if (!container || rawMode) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0e0e10);
    const w = container.clientWidth || 360;
    const h = container.clientHeight || 320;
    const camera = new THREE.PerspectiveCamera(42, w / h, 0.1, 100);
    camera.position.set(0, 0, 2.75);

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(w, h);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    scene.add(new THREE.AmbientLight(0xffffff, 0.74));
    const dir = new THREE.DirectionalLight(0xffffff, 0.85);
    dir.position.set(3, 4, 3);
    scene.add(dir);

    const grid = new THREE.GridHelper(3, 12, 0x3f3f46, 0x222226);
    grid.position.y = -0.5;
    scene.add(grid);

    const orbit = new THREE.Group();
    orbit.rotation.set(rotRef.current.x, rotRef.current.y, 0);
    scene.add(orbit);
    orbitRef.current = orbit;

    let disposed = false;
    const sharedTexCache = new Map<string, THREE.CanvasTexture | null>();
    const disposes: (() => void)[] = [];

    const populate = async () => {
      let missingFaces = 0;
      for (const ref of previewRefs) {
        if (disposed) break;
        const modelPath = normalizeModelRef(ref);
        const resolved = await resolveModelChain(modelPath, readJsonByPath);
        if (disposed) break;
        const built = await buildThreeModelGroup(resolved, readAssetData, {
          textureCache: sharedTexCache,
          isDisposed: () => disposed,
        });
        if (disposed) {
          built.dispose();
          break;
        }
        disposes.push(built.dispose);
        missingFaces += built.unresolvedCount;
        orbit.add(built.group);
      }
      if (!disposed) setUnresolvedCount(missingFaces);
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
      disposes.forEach((fn) => fn());
      sharedTexCache.forEach((t) => t?.dispose());
      sharedTexCache.clear();
      renderer.dispose();
    };
  }, [previewRefs, rawMode, readAssetData, readJsonByPath]);

  const handleCloneApply = async (payload: CloneSelectionPayload) => {
    const text = new TextDecoder().decode(payload.data);
    if (payload.action === 'save-now') {
      await saveAssetEdit(path, text, { markStatus: 'completed', mimeType: 'application/json' });
      refreshTextValidation(path, text);
      try {
        const parsed = JSON.parse(text) as ItemDefinitionJson;
        savedSnapRef.current = { raw: text, pretty: JSON.stringify(parsed, null, 2) };
      } catch {
        savedSnapRef.current = { raw: text, pretty: text };
      }
    }
    setRawText(text);
    try {
      setData(JSON.parse(text) as ItemDefinitionJson);
    } catch {
      setRawMode(true);
    }
    pushToast(`Cloned ${payload.sourcePath.split('/').pop()}.`, 'success');
  };

  const handleSave = async (): Promise<boolean> => {
    const out = rawMode ? rawText : JSON.stringify(data, null, 2);
    try {
      const parsed = JSON.parse(out) as ItemDefinitionJson;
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

  const isDirty = !missing && (rawMode ? rawText !== savedSnapRef.current.raw : JSON.stringify(data, null, 2) !== savedSnapRef.current.pretty);
  useEditorDirtyGuard(path, isDirty, handleSave);

  const handleFormatJson = () => {
    try {
      const formatted = JSON.stringify(JSON.parse(rawText), null, 2);
      setRawText(formatted);
    } catch {
      pushToast('Cannot format invalid JSON.', 'error');
    }
  };

  if (missing) {
    return (
      <EmptyState
        title="Item definition not loaded"
        message={`No client item definition file found at ${path}.`}
      />
    );
  }

  const defType = data.model?.type ?? 'minecraft:model';
  const isSimpleModel = defType === 'minecraft:model' || defType === 'model';
  const tints = Array.isArray(data.model?.tints) ? data.model!.tints : [];

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-[var(--bg-app)]">
      <div className="h-9 px-2.5 shrink-0 flex items-center justify-between gap-2 bg-[var(--bg-panel)] border-b border-[var(--border)]">
        <div className="min-w-0 flex items-center gap-2 overflow-hidden">
          <span className="font-mono-tech text-[10px] px-1.5 py-0.5 bg-[var(--bg-elevated)] border border-[var(--border)] text-[var(--accent)] rounded-[2px] shrink-0">
            ITEM DEF
          </span>
          <span className="font-mono-tech text-[11px] text-[var(--text-secondary)] truncate">
            {path}
          </span>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {rawMode && (
            <ToolButton size="xs" variant="ghost" onClick={handleFormatJson}>
              Format JSON
            </ToolButton>
          )}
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
          <ToolButton
            size="xs"
            active={rawMode}
            onClick={() => {
              if (!rawMode) setRawText(JSON.stringify(data, null, 2));
              else {
                try {
                  setData(JSON.parse(rawText));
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
          {/* Live 3D Preview */}
          <div className="flex-1 min-w-0 flex flex-col relative bg-[#0e0e10]">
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
              className="flex-1 min-h-0 cursor-grab active:cursor-grabbing"
            />
            {previewRefs.length === 0 && (
              <div className="absolute bottom-2 left-2 px-2 py-1 bg-[var(--bg-panel)] border border-[var(--border-strong)] font-mono-tech text-[10px] text-[var(--text-muted)]">
                No static model reference in this definition ({defType}).
              </div>
            )}
            {unresolvedCount > 0 && (
              <div className="absolute bottom-2 right-2 px-2 py-1 bg-[var(--bg-panel)] border border-[var(--border-strong)] font-mono-tech text-[10px] text-[var(--warning)]">
                {unresolvedCount} unresolved face(s) — wireframe shown.
              </div>
            )}
            {!isComposite && branches.length > 1 && (
              <div className="p-2 bg-[var(--bg-panel)] border-t border-[var(--border)] flex flex-wrap gap-1">
                {branches.map((b, idx) => (
                  <ToolButton
                    key={`${b.label}-${idx}`}
                    size="xs"
                    active={activeBranchIdx === idx}
                    onClick={() => setActiveBranchIdx(idx)}
                  >
                    {b.label}
                  </ToolButton>
                ))}
              </div>
            )}
          </div>

          {/* Right Inspector */}
          <aside className="w-[320px] shrink-0 h-full overflow-auto bg-[var(--bg-panel)] border-l border-[var(--border)] p-3 flex flex-col gap-4 divide-y divide-[var(--border)]">
            <div className="flex flex-col gap-2">
              <span className="inspector-heading">Definition Type</span>
              <select
                value={defType}
                onChange={(e) => {
                  const nextType = e.target.value;
                  setData((prev) => ({
                    ...prev,
                    model: {
                      ...prev.model,
                      type: nextType,
                      ...(nextType === 'minecraft:model' && !prev.model?.model
                        ? { model: branches[0]?.modelRef ?? 'minecraft:block/stone' }
                        : {}),
                    },
                  }));
                }}
                className="h-7 px-2 font-mono-tech text-[11px] bg-[var(--bg-elevated)] border border-[var(--border)] rounded-[2px]"
              >
                {ITEM_DEF_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>

            {isSimpleModel ? (
              <div className="pt-3 flex flex-col gap-2">
                <span className="inspector-heading">Target Model</span>
                <div className="flex items-center gap-1">
                  <input
                    list="packitup-item-model-refs"
                    value={data.model?.model ?? ''}
                    onChange={(e) =>
                      setData((prev) => ({
                        ...prev,
                        model: { ...prev.model, type: 'minecraft:model', model: e.target.value },
                      }))
                    }
                    className="flex-1 min-w-0 h-7 px-2 font-mono-tech text-[11px] bg-[var(--bg-canvas)] border border-[var(--border)] rounded-[2px]"
                  />
                  {data.model?.model && (
                    <ToolButton
                      size="xs"
                      title="Open model in 3D Editor"
                      onClick={() => setActivePath(normalizeModelRef(data.model!.model!))}
                    >
                      <PixelIcon name="external" size={16} />
                    </ToolButton>
                  )}
                </div>
                <datalist id="packitup-item-model-refs">
                  {availableModelRefs.slice(0, 600).map((m) => (
                    <option key={m} value={m} />
                  ))}
                </datalist>

                <div className="mt-2 flex flex-col gap-1.5">
                  <span className="inspector-heading">Tints ({tints.length})</span>
                  {tints.length === 0 ? (
                    <span className="font-mono-tech text-[10px] text-[var(--text-muted)]">None</span>
                  ) : (
                    tints.map((t, idx) => (
                      <div
                        key={idx}
                        className="px-2 py-1 bg-[var(--bg-elevated)] border border-[var(--border)] font-mono-tech text-[10px] text-[var(--text-secondary)] truncate"
                      >
                        {JSON.stringify(t)}
                      </div>
                    ))
                  )}
                </div>
              </div>
            ) : (
              <div className="pt-3 flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <span className="inspector-heading">Referenced Models ({branches.length})</span>
                  <ToolButton size="xs" variant="ghost" onClick={() => { setRawText(JSON.stringify(data, null, 2)); setRawMode(true); }}>
                    Edit JSON
                  </ToolButton>
                </div>
                {branches.map((b, idx) => (
                  <div
                    key={`${b.label}-${idx}`}
                    className="p-2 bg-[var(--bg-elevated)] border border-[var(--border)] flex items-center gap-2"
                  >
                    <span className="font-mono-tech text-[10px] text-[var(--accent)] shrink-0">
                      {b.label}
                    </span>
                    <span className="flex-1 min-w-0 font-mono-tech text-[10px] text-[var(--text-primary)] truncate" title={b.modelRef}>
                      {b.modelRef}
                    </span>
                    <ToolButton
                      size="xs"
                      variant="ghost"
                      title={`Open ${b.modelRef}`}
                      onClick={() => setActivePath(normalizeModelRef(b.modelRef))}
                    >
                      <PixelIcon name="external" size={16} />
                    </ToolButton>
                  </div>
                ))}
              </div>
            )}

            <div className="pt-3 flex flex-col gap-2.5">
              <span className="inspector-heading">Flags</span>
              <ToggleSwitch
                checked={data.hand_animation_on_swap ?? true}
                onChange={(val) => setData((prev) => ({ ...prev, hand_animation_on_swap: val }))}
                label="Hand animation on swap"
              />
              <ToggleSwitch
                checked={Boolean(data.oversized_in_gui)}
                onChange={(val) => setData((prev) => ({ ...prev, oversized_in_gui: val }))}
                label="Oversized in GUI"
              />
            </div>
          </aside>
        </div>
      )}
      {showCloneModal && (
        <CloneAssetModal targetPath={path} onApply={handleCloneApply} onClose={() => setShowCloneModal(false)} />
      )}
    </div>
  );
};
