import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { useProject } from '../../state/ProjectContext';
import { useEditorDirtyGuard } from '../../core/useEditorDirtyGuard';
import { useResizableSplit } from '../../core/useResizableSplit';
import type { AssetStatus } from '../../core/types';
import {
  normalizeModelRef,
  resolveModelChain,
  type MinecraftModelJson,
} from '../../core/minecraftModelResolver';
import {
  applyBlockstateRotation,
  buildThreeModelGroup,
} from '../../core/threeModelBuilder';
import { PrecisionSlider } from '../ui/PrecisionSlider';
import { ToolButton } from '../ui/ToolButton';
import { PixelIcon } from '../ui/PixelIcon';
import { EmptyState } from '../ui/EmptyState';
import { CloneAssetModal, type CloneSelectionPayload } from '../modals/CloneAssetModal';

interface VariantOption {
  model: string;
  weight?: number;
  x?: number;
  y?: number;
  uvlock?: boolean;
}

interface MultipartRule {
  when?: Record<string, unknown>;
  apply: VariantOption | VariantOption[];
}

interface BlockstateJson {
  variants?: Record<string, VariantOption | VariantOption[]>;
  multipart?: MultipartRule[];
}

function collectConditionKeys(rules: MultipartRule[]): Record<string, string[]> {
  const map = new Map<string, Set<string>>();
  const visit = (node: unknown) => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      node.forEach(visit);
      return;
    }
    for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
      if (k === 'OR' || k === 'AND') {
        visit(v);
      } else if (typeof v === 'string' || typeof v === 'boolean' || typeof v === 'number') {
        if (!map.has(k)) map.set(k, new Set());
        String(v)
          .split('|')
          .forEach((part) => map.get(k)!.add(part));
      }
    }
  };
  for (const rule of rules) {
    if (rule.when) visit(rule.when);
  }
  const out: Record<string, string[]> = {};
  for (const [k, set] of map.entries()) out[k] = Array.from(set);
  return out;
}

function matchesCondition(
  when: Record<string, unknown> | undefined,
  state: Record<string, string>
): boolean {
  if (!when) return true;
  if (Array.isArray(when.OR)) {
    return when.OR.some((sub) => matchesCondition(sub as Record<string, unknown>, state));
  }
  if (Array.isArray(when.AND)) {
    return when.AND.every((sub) => matchesCondition(sub as Record<string, unknown>, state));
  }
  for (const [k, rawExpected] of Object.entries(when)) {
    const actual = state[k] ?? 'false';
    const expectedList = String(rawExpected).split('|');
    if (!expectedList.includes(actual)) return false;
  }
  return true;
}

export const BlockstateEditor: React.FC<{ path: string }> = ({ path }) => {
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

  const [data, setData] = useState<BlockstateJson>({});
  const [rawMode, setRawMode] = useState(false);
  const [showCloneModal, setShowCloneModal] = useState(false);
  const [rawText, setRawText] = useState('{}');
  const [rolledResult, setRolledResult] = useState<Record<string, string>>({});
  const [selectedVariantKey, setSelectedVariantKey] = useState<string | null>(null);
  const [multipartState, setMultipartState] = useState<Record<string, string>>({});
  const [missing, setMissing] = useState(false);

  const mountRef = useRef<HTMLDivElement>(null);
  const orbitRef = useRef<THREE.Group | null>(null);
  const rotRef = useRef({ x: 0.42, y: 0.72 });
  const dragRef = useRef<{ x: number; y: number } | null>(null);
  const savedSnapRef = useRef<{ raw: string; pretty: string }>({ raw: '{}', pretty: '{}' });

  const assetEntry = assets.find((a) => a.path === path);
  const currentStatus: AssetStatus = assetEntry?.status ?? 'vanilla';
  const previewWidthSplit = useResizableSplit({
    initial: 380,
    min: 220,
    max: 760,
    axis: 'x',
    storageKey: 'packitup:split:blockstate-3d-w',
  });
  const stateFooterSplit = useResizableSplit({
    initial: 108,
    min: 64,
    max: 300,
    axis: 'y',
    invert: true,
    storageKey: 'packitup:split:blockstate-state-h',
  });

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
    setSelectedVariantKey(null);
    void readAssetData(path).then((bin) => {
      if (cancelled) return;
      if (!bin) {
        setMissing(true);
        return;
      }
      const text = new TextDecoder().decode(bin.data);
      setRawText(text);
      try {
        const parsed = JSON.parse(text) as BlockstateJson;
        savedSnapRef.current = { raw: text, pretty: JSON.stringify(parsed, null, 2) };
        setData(parsed);
        if (parsed.variants) {
          setSelectedVariantKey(Object.keys(parsed.variants)[0] ?? null);
        } else if (parsed.multipart) {
          const condKeys = collectConditionKeys(parsed.multipart);
          const init: Record<string, string> = {};
          for (const [k, vals] of Object.entries(condKeys)) {
            if ((k === 'north' || k === 'east') && vals.includes('true')) {
              init[k] = 'true';
            } else {
              init[k] = vals.includes('false') ? 'false' : vals[0];
            }
          }
          setMultipartState(init);
        } else {
          setRawMode(true);
        }
      } catch {
        setRawMode(true);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [path, readAssetData]);

  const multipartConditionKeys = useMemo(
    () => (data.multipart ? collectConditionKeys(data.multipart) : {}),
    [data.multipart]
  );

  // Active list of model applications to preview in 3D
  const activePreviewModels = useMemo<VariantOption[]>(() => {
    if (data.variants) {
      const key = selectedVariantKey ?? Object.keys(data.variants)[0];
      const raw = key !== undefined ? data.variants[key] : undefined;
      if (!raw) return [];
      const arr = Array.isArray(raw) ? raw : [raw];
      return arr[0] ? [arr[0]] : [];
    }
    if (data.multipart) {
      const out: VariantOption[] = [];
      for (const rule of data.multipart) {
        if (matchesCondition(rule.when, multipartState)) {
          const apply = Array.isArray(rule.apply) ? rule.apply[0] : rule.apply;
          if (apply) out.push(apply);
        }
      }
      return out;
    }
    return [];
  }, [data, selectedVariantKey, multipartState]);

  // Build assembled Three.js preview
  useEffect(() => {
    const container = mountRef.current;
    if (!container || rawMode) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0e0e10);
    const w = container.clientWidth || 320;
    const h = container.clientHeight || 280;
    const camera = new THREE.PerspectiveCamera(42, w / h, 0.1, 100);
    camera.position.set(0, 0, 2.75);

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(w, h);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    scene.add(new THREE.AmbientLight(0xffffff, 0.72));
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

    const assemble = async () => {
      for (const app of activePreviewModels) {
        if (disposed) break;
        const modelPath = normalizeModelRef(app.model);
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
        applyBlockstateRotation(built.group, app.x ?? 0, app.y ?? 0);
        orbit.add(built.group);
      }
    };

    void assemble();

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
      disposes.forEach((fn) => fn());
      sharedTexCache.forEach((t) => t?.dispose());
      sharedTexCache.clear();
      renderer.dispose();
    };
  }, [activePreviewModels, rawMode, readAssetData, readJsonByPath]);

  const handleCloneApply = async (payload: CloneSelectionPayload) => {
    const text = new TextDecoder().decode(payload.data);
    if (payload.action === 'save-now') {
      await saveAssetEdit(path, text, { markStatus: 'completed', mimeType: 'application/json' });
      refreshTextValidation(path, text);
      try {
        const parsed = JSON.parse(text) as BlockstateJson;
        savedSnapRef.current = { raw: text, pretty: JSON.stringify(parsed, null, 2) };
      } catch {
        savedSnapRef.current = { raw: text, pretty: text };
      }
    }
    setRawText(text);
    try {
      setData(JSON.parse(text) as BlockstateJson);
    } catch {
      setRawMode(true);
    }
    pushToast(`Cloned ${payload.sourcePath.split('/').pop()}.`, 'success');
  };

  const handleSave = async (): Promise<boolean> => {
    const out = rawMode ? rawText : JSON.stringify(data, null, 2);
    try {
      const parsed = JSON.parse(out) as BlockstateJson;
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

  const rollVariant = (key: string, options: VariantOption[]) => {
    const total = options.reduce((s, o) => s + (o.weight ?? 1), 0);
    let r = Math.random() * total;
    for (let i = 0; i < options.length; i++) {
      r -= options[i].weight ?? 1;
      if (r <= 0) {
        setRolledResult((prev) => ({ ...prev, [key]: `#${i + 1}: ${options[i].model}` }));
        return;
      }
    }
  };

  if (missing) {
    return <EmptyState title="Blockstate not loaded" message={`Missing file: ${path}`} />;
  }

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-[var(--bg-app)]">
      <div className="h-9 px-2.5 shrink-0 flex items-center justify-between gap-2 bg-[var(--bg-panel)] border-b border-[var(--border)]">
        <span className="font-mono-tech text-[11px] text-[var(--text-secondary)] truncate">{path}</span>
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
          {/* Assembled 3D Preview */}
          <div
            style={{ width: previewWidthSplit.size }}
            className="shrink-0 flex flex-col border-r border-[var(--border)] bg-[#0e0e10]"
          >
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
            {data.multipart && Object.keys(multipartConditionKeys).length > 0 && (
              <>
                <div
                  onPointerDown={stateFooterSplit.handlePointerDown}
                  data-dragging={stateFooterSplit.dragging}
                  className="dock-splitter-row"
                />
                <div
                  style={{ height: stateFooterSplit.size }}
                  className="p-2.5 shrink-0 overflow-auto bg-[var(--bg-panel)] border-t border-[var(--border)] flex flex-col gap-1.5"
                >
                <span className="inspector-heading">Preview State</span>
                <div className="flex flex-wrap gap-1">
                  {Object.entries(multipartConditionKeys).map(([k, vals]) => {
                    const current = multipartState[k] ?? 'false';
                    const isBool = vals.every((v) => v === 'true' || v === 'false');
                    if (isBool) {
                      const active = current === 'true';
                      return (
                        <ToolButton
                          key={k}
                          size="xs"
                          active={active}
                          onClick={() =>
                            setMultipartState((prev) => ({
                              ...prev,
                              [k]: active ? 'false' : 'true',
                            }))
                          }
                        >
                          {k}={active ? 'true' : 'false'}
                        </ToolButton>
                      );
                    }
                    return (
                      <select
                        key={k}
                        value={current}
                        onChange={(e) =>
                          setMultipartState((prev) => ({ ...prev, [k]: e.target.value }))
                        }
                        className="h-6 px-1.5 font-mono-tech text-[10px] bg-[var(--bg-elevated)] border border-[var(--border)] rounded-[2px]"
                      >
                        {vals.map((v) => (
                          <option key={v} value={v}>
                            {k}={v}
                          </option>
                        ))}
                      </select>
                    );
                  })}
                </div>
                </div>
              </>
            )}
          </div>

          <div
            onPointerDown={previewWidthSplit.handlePointerDown}
            data-dragging={previewWidthSplit.dragging}
            className="dock-splitter-col"
          />

          {/* Rules List */}
          <div className="flex-1 min-w-0 overflow-auto p-3 bg-[var(--bg-canvas)] flex flex-col gap-3">
            {data.variants &&
              Object.entries(data.variants).map(([key, rawVal]) => {
                const options: VariantOption[] = Array.isArray(rawVal) ? rawVal : [rawVal];
                const totalWeight = options.reduce((s, o) => s + (o.weight ?? 1), 0);
                const isSelected = selectedVariantKey === key;

                const setOptions = (next: VariantOption[]) => {
                  setData((prev) => ({
                    ...prev,
                    variants: {
                      ...prev.variants,
                      [key]: next.length === 1 ? next[0] : next,
                    },
                  }));
                };

                return (
                  <div
                    key={key}
                    onClick={() => setSelectedVariantKey(key)}
                    className={`p-3 bg-[var(--bg-panel)] border flex flex-col gap-3 cursor-pointer ${
                      isSelected ? 'border-[var(--accent)]' : 'border-[var(--border)]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 border-b border-[var(--border)] pb-2">
                      <span className="font-mono-tech text-xs font-semibold text-[var(--text-primary)] truncate">
                        variant: "{key || 'default'}"
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {rolledResult[key] && (
                          <span className="font-mono-tech text-[10px] text-[var(--accent)]">
                            {rolledResult[key]}
                          </span>
                        )}
                        <ToolButton size="xs" onClick={(e) => { e.stopPropagation(); rollVariant(key, options); }}>
                          <PixelIcon name="shuffle" size={16} />
                          Roll
                        </ToolButton>
                        <ToolButton
                          size="xs"
                          onClick={(e) => {
                            e.stopPropagation();
                            setOptions([...options, { model: options[0]?.model ?? 'minecraft:block/stone', weight: 1 }]);
                          }}
                        >
                          <PixelIcon name="plus" size={16} />
                          Add
                        </ToolButton>
                      </div>
                    </div>

                    <div className="h-2 flex w-full bg-[var(--bg-canvas)] border border-[var(--border)] overflow-hidden">
                      {options.map((opt, idx) => {
                        const pct = ((opt.weight ?? 1) / Math.max(1, totalWeight)) * 100;
                        const opacity = 0.45 + (idx % 3) * 0.25;
                        return (
                          <div
                            key={idx}
                            title={`${opt.model}: ${pct.toFixed(1)}%`}
                            className="h-full border-r border-black/40"
                            style={{ width: `${pct}%`, backgroundColor: 'var(--accent)', opacity }}
                          />
                        );
                      })}
                    </div>

                    <div className="flex flex-col gap-2">
                      {options.map((opt, idx) => {
                        const pct = ((opt.weight ?? 1) / Math.max(1, totalWeight)) * 100;
                        return (
                          <div
                            key={idx}
                            className="p-2 bg-[var(--bg-elevated)] border border-[var(--border)] flex items-center gap-2"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <input
                              type="text"
                              value={opt.model}
                              onChange={(e) => {
                                const next = [...options];
                                next[idx] = { ...opt, model: e.target.value };
                                setOptions(next);
                              }}
                              className="flex-1 min-w-0 h-7 px-2 font-mono-tech text-xs bg-[var(--bg-canvas)] border border-[var(--border)] rounded-[2px]"
                            />
                            <ToolButton
                              size="xs"
                              variant="ghost"
                              title={`Open ${opt.model}`}
                              onClick={() => setActivePath(normalizeModelRef(opt.model))}
                            >
                              <PixelIcon name="external" size={16} />
                            </ToolButton>
                            <div className="w-32">
                              <PrecisionSlider
                                label="Wt"
                                value={opt.weight ?? 1}
                                min={1}
                                max={100}
                                labelWidth="w-6"
                                onChange={(v) => {
                                  const next = [...options];
                                  next[idx] = { ...opt, weight: v };
                                  setOptions(next);
                                }}
                              />
                            </div>
                            <span className="font-mono-tech text-[10px] text-[var(--accent)] w-11 text-right">
                              {pct.toFixed(0)}%
                            </span>
                            <ToolButton
                              size="xs"
                              variant="ghost"
                              disabled={options.length <= 1}
                              onClick={() => setOptions(options.filter((_, i) => i !== idx))}
                            >
                              <PixelIcon name="trash" size={16} />
                            </ToolButton>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}

            {data.multipart &&
              data.multipart.map((rule, rIdx) => {
                const active = matchesCondition(rule.when, multipartState);
                const applies = Array.isArray(rule.apply) ? rule.apply : [rule.apply];
                return (
                  <div
                    key={rIdx}
                    className={`p-3 bg-[var(--bg-panel)] border flex flex-col gap-2 ${
                      active ? 'border-[var(--accent)]/80' : 'border-[var(--border)] opacity-75'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 border-b border-[var(--border)] pb-1.5">
                      <span className="font-mono-tech text-[11px] text-[var(--text-primary)] truncate">
                        {rule.when ? `when: ${JSON.stringify(rule.when)}` : 'always apply'}
                      </span>
                      <span
                        className={`font-mono-tech text-[10px] px-1.5 py-0.5 border rounded-[2px] ${
                          active
                            ? 'text-[var(--accent)] border-[var(--accent)]/50'
                            : 'text-[var(--text-muted)] border-[var(--border)]'
                        }`}
                      >
                        {active ? 'ACTIVE' : 'OFF'}
                      </span>
                    </div>
                    <div className="flex flex-col gap-1.5">
                      {applies.map((app, aIdx) => (
                        <div
                          key={aIdx}
                          className="p-2 bg-[var(--bg-elevated)] border border-[var(--border)] flex items-center gap-2"
                        >
                          <span className="flex-1 min-w-0 font-mono-tech text-[11px] text-[var(--text-primary)] truncate">
                            {app.model}
                          </span>
                          {(app.x || app.y) && (
                            <span className="font-mono-tech text-[10px] text-[var(--text-muted)]">
                              x:{app.x ?? 0}° y:{app.y ?? 0}°
                            </span>
                          )}
                          {app.uvlock && (
                            <span className="font-mono-tech text-[10px] text-[var(--text-muted)]">
                              uvlock
                            </span>
                          )}
                          <ToolButton
                            size="xs"
                            variant="ghost"
                            title={`Open ${app.model}`}
                            onClick={() => setActivePath(normalizeModelRef(app.model))}
                          >
                            <PixelIcon name="external" size={16} />
                          </ToolButton>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
          </div>
        </div>
      )}
      {showCloneModal && (
        <CloneAssetModal targetPath={path} onApply={handleCloneApply} onClose={() => setShowCloneModal(false)} />
      )}
    </div>
  );
};
