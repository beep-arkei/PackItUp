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
import {
  DEFAULT_SIMULATION_STATE,
  DISPLAY_CONTEXT_VALUES,
  NODE_TYPE_OPTIONS,
  convertLegacyOverridesToItemDef,
  createDefaultNode,
  deriveRuleCommandHints,
  evaluateItemModelTree,
  evaluateLegacyOverrides,
  extractItemIdFromPath,
  generateGiveCommand,
  serializeNodePath,
  setNodeAtPath,
  wrapNodeAtPath,
  type ItemDefinitionJson,
  type ItemModelNode,
  type ItemSimulationState,
  type LegacyModelOverride,
  type NodePath,
} from '../../core/itemDefinitions';
import { ItemRuleNodeCard } from './ItemRuleNodeCard';
import { ToggleSwitch } from '../ui/ToggleSwitch';
import { ToolButton } from '../ui/ToolButton';
import { PixelIcon } from '../ui/PixelIcon';
import { EmptyState } from '../ui/EmptyState';
import { ContextMenu, type ContextMenuItem } from '../ui/ContextMenu';
import { CloneAssetModal, type CloneSelectionPayload } from '../modals/CloneAssetModal';
import { DockablePanel } from '../workspace/DockablePanel';
import { useWorkspaceLayout } from '../../state/WorkspaceLayoutContext';

interface ItemDefinitionEditorProps {
  path: string;
  legacyOverrideMode?: boolean;
  onBackToModel3D?: () => void;
}

const LEGACY_PREDICATE_KEYS = ['custom_model_data', 'damage', 'damaged', 'pulling', 'pull'];

export const ItemDefinitionEditor: React.FC<ItemDefinitionEditorProps> = ({
  path,
  legacyOverrideMode = false,
  onBackToModel3D,
}) => {
  const {
    activeProject,
    assets,
    readAssetData,
    saveAssetEdit,
    resetAssetToVanilla,
    setAssetStatuses,
    setActivePath,
    refreshTextValidation,
    registerUndoRedo,
    pushToast,
  } = useProject();

  const packFormat = activeProject?.packFormat ?? 46;
  const isLegacyPack = legacyOverrideMode || packFormat < 46;
  const itemId = useMemo(() => extractItemIdFromPath(path), [path]);
  const fallbackModelRef = `minecraft:item/${itemId}`;

  // 1.21.4+ state
  const [data, setData] = useState<ItemDefinitionJson>({});
  // Legacy model overrides state (models/item/*.json)
  const [legacyDoc, setLegacyDoc] = useState<Record<string, unknown>>({});
  const [legacyOverrides, setLegacyOverrides] = useState<LegacyModelOverride[]>([]);

  const [undoStack, setUndoStack] = useState<string[]>([]);
  const [redoStack, setRedoStack] = useState<string[]>([]);
  const [rawMode, setRawMode] = useState(false);
  const [rawText, setRawText] = useState('{}');
  const [showPreview3D, setShowPreview3D] = useState(true);
  const [showCloneModal, setShowCloneModal] = useState(false);
  const [missing, setMissing] = useState(false);
  const [selectedPath, setSelectedPath] = useState<NodePath>([]);
  const [simState, setSimState] = useState<ItemSimulationState>(DEFAULT_SIMULATION_STATE);
  const [copiedCmd, setCopiedCmd] = useState(false);
  const [unresolvedCount, setUnresolvedCount] = useState(0);
  const [ctxMenu, setCtxMenu] = useState<{ x: number; y: number; items: ContextMenuItem[] } | null>(null);

  const mountRef = useRef<HTMLDivElement>(null);
  const orbitRef = useRef<THREE.Group | null>(null);
  const rotRef = useRef({ x: 0.42, y: 0.72 });
  const dragRef = useRef<{ x: number; y: number } | null>(null);
  const savedSnapRef = useRef<{ raw: string; pretty: string }>({ raw: '{}', pretty: '{}' });

  const assetEntry = assets.find((a) => a.path === path);
  const currentStatus: AssetStatus = assetEntry?.status ?? 'vanilla';
  const modelListId = `item-def-models-${itemId}`;
  const { slotVersion } = useWorkspaceLayout();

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

  const serializeCurrent = useCallback((): string => {
    if (rawMode) return rawText;
    if (legacyOverrideMode) {
      return JSON.stringify({ ...legacyDoc, overrides: legacyOverrides }, null, 2);
    }
    return JSON.stringify(data, null, 2);
  }, [rawMode, rawText, legacyOverrideMode, legacyDoc, legacyOverrides, data]);

  const restoreSnapshot = useCallback(
    (json: string) => {
      setRawText(json);
      try {
        const parsed = JSON.parse(json) as Record<string, unknown>;
        if (legacyOverrideMode) {
          setLegacyDoc(parsed);
          setLegacyOverrides(Array.isArray(parsed.overrides) ? (parsed.overrides as LegacyModelOverride[]) : []);
        } else {
          setData(parsed as ItemDefinitionJson);
        }
      } catch {
        setRawMode(true);
      }
    },
    [legacyOverrideMode]
  );

  const pushHistory = useCallback(() => {
    const snap = serializeCurrent();
    setUndoStack((prev) => [...prev.slice(-49), snap]);
    setRedoStack([]);
  }, [serializeCurrent]);

  const undo = useCallback(() => {
    setUndoStack((prev) => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1];
      setRedoStack((r) => [...r, serializeCurrent()]);
      restoreSnapshot(last);
      return prev.slice(0, -1);
    });
  }, [serializeCurrent, restoreSnapshot]);

  const redo = useCallback(() => {
    setRedoStack((prev) => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1];
      setUndoStack((u) => [...u, serializeCurrent()]);
      restoreSnapshot(last);
      return prev.slice(0, -1);
    });
  }, [serializeCurrent, restoreSnapshot]);

  useEffect(() => {
    registerUndoRedo({ undo, redo });
    return () => registerUndoRedo({});
  }, [undo, redo, registerUndoRedo]);

  useEffect(() => {
    let cancelled = false;
    setMissing(false);
    setRawMode(false);
    setSelectedPath([]);
    setUndoStack([]);
    setRedoStack([]);
    void readAssetData(path).then((bin) => {
      if (cancelled) return;
      if (!bin) {
        setMissing(true);
        return;
      }
      const text = new TextDecoder().decode(bin.data);
      setRawText(text);
      try {
        const parsed = JSON.parse(text) as Record<string, unknown>;
        if (legacyOverrideMode) {
          const ov = Array.isArray(parsed.overrides) ? (parsed.overrides as LegacyModelOverride[]) : [];
          setLegacyDoc(parsed);
          setLegacyOverrides(ov);
          savedSnapRef.current = { raw: text, pretty: JSON.stringify({ ...parsed, overrides: ov }, null, 2) };
        } else {
          const def = parsed as ItemDefinitionJson;
          savedSnapRef.current = { raw: text, pretty: JSON.stringify(def, null, 2) };
          setData(def);
        }
      } catch {
        savedSnapRef.current = { raw: text, pretty: '{}' };
        setRawMode(true);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [path, legacyOverrideMode, readAssetData]);

  // Live State Simulation
  const simResult = useMemo(() => {
    if (legacyOverrideMode) {
      const evalRes = evaluateLegacyOverrides(legacyOverrides, fallbackModelRef, simState);
      return {
        resolvedModels: [evalRes.resolvedModel],
        activePaths: new Set<string>(),
        activeLegacyIdx: evalRes.activeIndex,
      };
    }
    const res = evaluateItemModelTree(data.model, simState);
    return { ...res, activeLegacyIdx: -1 };
  }, [legacyOverrideMode, legacyOverrides, fallbackModelRef, data.model, simState]);

  const previewRefs = simResult.resolvedModels;

  // Automatic /give Test Command
  const testCommand = useMemo(() => {
    if (legacyOverrideMode) {
      const ov = legacyOverrides[simResult.activeLegacyIdx] ?? legacyOverrides[0];
      const hints = ov?.predicate
        ? {
            cmdFloat: ov.predicate.custom_model_data,
            damage: ov.predicate.damage !== undefined ? Math.round(ov.predicate.damage * 1561) : undefined,
          }
        : {
            cmdFloat: simState.customModelDataFloat || undefined,
            damage: simState.damagePercent > 0 ? Math.round((simState.damagePercent / 100) * 1561) : undefined,
          };
      return generateGiveCommand(itemId, packFormat, hints);
    }
    const hints = deriveRuleCommandHints(data.model, selectedPath, simState);
    return generateGiveCommand(itemId, packFormat, hints);
  }, [legacyOverrideMode, legacyOverrides, simResult.activeLegacyIdx, data.model, selectedPath, simState, itemId, packFormat]);

  const handleCopyCommand = () => {
    void navigator.clipboard?.writeText(testCommand);
    setCopiedCmd(true);
    setTimeout(() => setCopiedCmd(false), 1600);
  };

  // Three.js live 3D preview
  useEffect(() => {
    const container = mountRef.current;
    if (!container || rawMode || !showPreview3D) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0e0e10);
    const w = Math.max(200, container.clientWidth);
    const h = Math.max(180, container.clientHeight);
    const camera = new THREE.PerspectiveCamera(42, w / h, 0.1, 100);
    camera.position.set(0, 0, 2.75);

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'low-power' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(w, h);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    scene.add(new THREE.AmbientLight(0xffffff, 0.78));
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

    let cancelled = false;
    const disposes: (() => void)[] = [];
    const sharedTexCache = new Map<string, THREE.CanvasTexture | null>();

    void (async () => {
      let missingTex = 0;
      for (const ref of previewRefs) {
        if (!ref) continue;
        const modelPath = normalizeModelRef(ref);
        const resolved = await resolveModelChain(modelPath, readJsonByPath);
        if (cancelled) return;
        const built = await buildThreeModelGroup(resolved, readAssetData, {
          textureCache: sharedTexCache,
          isDisposed: () => cancelled,
        });
        if (cancelled) {
          built.dispose();
          return;
        }
        missingTex += built.unresolvedCount;
        orbit.add(built.group);
        disposes.push(built.dispose);
      }
      if (!cancelled) setUnresolvedCount(missingTex);
    })();

    const ro = new ResizeObserver(() => {
      const nw = Math.max(120, container.clientWidth);
      const nh = Math.max(120, container.clientHeight);
      camera.aspect = nw / nh;
      camera.updateProjectionMatrix();
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
      renderer.setSize(nw, nh);
    });
    ro.observe(container);

    let raf = 0;
    const renderLoop = () => {
      raf = requestAnimationFrame(renderLoop);
      renderer.render(scene, camera);
    };
    renderLoop();

    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
      ro.disconnect();
      disposes.forEach((fn) => fn());
      sharedTexCache.forEach((t) => t?.dispose());
      sharedTexCache.clear();
      renderer.dispose();
    };
  }, [previewRefs, rawMode, showPreview3D, slotVersion, readAssetData, readJsonByPath]);

  const handleUpdateNode = useCallback(
    (targetPath: NodePath, nextNode: ItemModelNode) => {
      pushHistory();
      setData((prev) => ({
        ...prev,
        model: targetPath.length === 0 ? nextNode : setNodeAtPath(prev.model ?? createDefaultNode('minecraft:model', fallbackModelRef), targetPath, nextNode),
      }));
    },
    [pushHistory, fallbackModelRef]
  );

  const handleNodeContextMenu = useCallback(
    (e: React.MouseEvent, targetPath: NodePath, node: ItemModelNode) => {
      const canDuplicateOrDelete =
        targetPath.length >= 2 &&
        typeof targetPath[targetPath.length - 1] === 'number' &&
        (targetPath[targetPath.length - 2] === 'models');

      const items: ContextMenuItem[] = [
        {
          label: 'Wrap In',
          icon: 'layers',
          submenu: [
            {
              label: 'Boolean Condition',
              action: () => {
                pushHistory();
                setData((prev) => ({
                  ...prev,
                  model: wrapNodeAtPath(
                    prev.model ?? createDefaultNode('minecraft:model', fallbackModelRef),
                    targetPath,
                    'minecraft:condition',
                    fallbackModelRef
                  ),
                }));
              },
            },
            {
              label: 'Select / Switch',
              action: () => {
                pushHistory();
                setData((prev) => ({
                  ...prev,
                  model: wrapNodeAtPath(
                    prev.model ?? createDefaultNode('minecraft:model', fallbackModelRef),
                    targetPath,
                    'minecraft:select',
                    fallbackModelRef
                  ),
                }));
              },
            },
            {
              label: 'Range Dispatch',
              action: () => {
                pushHistory();
                setData((prev) => ({
                  ...prev,
                  model: wrapNodeAtPath(
                    prev.model ?? createDefaultNode('minecraft:model', fallbackModelRef),
                    targetPath,
                    'minecraft:range_dispatch',
                    fallbackModelRef
                  ),
                }));
              },
            },
            {
              label: 'Composite',
              action: () => {
                pushHistory();
                setData((prev) => ({
                  ...prev,
                  model: wrapNodeAtPath(
                    prev.model ?? createDefaultNode('minecraft:model', fallbackModelRef),
                    targetPath,
                    'minecraft:composite',
                    fallbackModelRef
                  ),
                }));
              },
            },
          ],
        },
        {
          label: 'Change Type',
          icon: 'sliders',
          submenu: NODE_TYPE_OPTIONS.map((opt) => ({
            label: opt.label,
            action: () => handleUpdateNode(targetPath, createDefaultNode(opt.id, fallbackModelRef)),
          })),
        },
        ...(canDuplicateOrDelete
          ? [
              {
                label: 'Duplicate Layer',
                icon: 'copy' as const,
                action: () => {
                  const parentPath = targetPath.slice(0, -2);
                  const idx = targetPath[targetPath.length - 1] as number;
                  pushHistory();
                  setData((prev) => {
                    const copyNode = JSON.parse(JSON.stringify(node)) as ItemModelNode;
                    const parentNode = parentPath.reduce<unknown>(
                      (acc, seg) => (acc && typeof acc === 'object' ? (acc as Record<string | number, unknown>)[seg] : undefined),
                      prev.model
                    ) as ItemModelNode | undefined;
                    if (!parentNode?.models) return prev;
                    const nextModels = [...parentNode.models];
                    nextModels.splice(idx + 1, 0, copyNode);
                    return {
                      ...prev,
                      model: setNodeAtPath(prev.model!, parentPath, { ...parentNode, models: nextModels }),
                    };
                  });
                },
              },
            ]
          : []),
        { divider: true },
        {
          label: 'Reset Node to Static Model',
          icon: 'refresh',
          action: () => handleUpdateNode(targetPath, createDefaultNode('minecraft:model', fallbackModelRef)),
        },
        ...(assetEntry?.edited
          ? [
              {
                label: 'Reset File to Vanilla',
                icon: 'trash' as const,
                danger: true,
                action: () => void resetAssetToVanilla([path]),
              },
            ]
          : []),
      ];

      setCtxMenu({ x: e.clientX, y: e.clientY, items });
    },
    [pushHistory, fallbackModelRef, handleUpdateNode, assetEntry?.edited, resetAssetToVanilla, path]
  );

  const handleCloneApply = async (payload: CloneSelectionPayload) => {
    const text = new TextDecoder().decode(payload.data);
    pushHistory();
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
    restoreSnapshot(text);
    pushToast(`Cloned ${payload.sourcePath.split('/').pop()}.`, 'success');
  };

  const handleSave = async (): Promise<boolean> => {
    const out = serializeCurrent();
    try {
      const parsed = JSON.parse(out);
      savedSnapRef.current = { raw: out, pretty: JSON.stringify(parsed, null, 2) };
    } catch {
      pushToast('Invalid JSON syntax.', 'error');
      return false;
    }
    await saveAssetEdit(path, out, { markStatus: currentStatus === 'completed' ? 'completed' : 'wip', mimeType: 'application/json' });
    refreshTextValidation(path, out);
    setRawText(out);
    pushToast(`Saved ${path.split('/').pop()}.`, 'success');
    return true;
  };

  const handleConvertLegacyToModern = async () => {
    const targetPath = `assets/minecraft/items/${itemId}.json`;
    const converted = convertLegacyOverridesToItemDef(legacyOverrides, fallbackModelRef);
    const out = JSON.stringify(converted, null, 2);
    await saveAssetEdit(targetPath, out, { markStatus: 'wip', mimeType: 'application/json' });
    refreshTextValidation(targetPath, out);
    pushToast(`Converted to 1.21.4+ definition: ${targetPath}`, 'success');
    setActivePath(targetPath);
  };

  const currentSerialized = serializeCurrent();
  const isDirty =
    !missing &&
    (rawMode
      ? rawText !== savedSnapRef.current.raw
      : currentSerialized !== savedSnapRef.current.pretty);
  useEditorDirtyGuard(path, isDirty, handleSave);

  const jsonError = useMemo(() => {
    if (!rawMode) return null;
    try {
      JSON.parse(rawText);
      return null;
    } catch (err) {
      return err instanceof Error ? err.message : 'Invalid JSON syntax';
    }
  }, [rawMode, rawText]);

  if (missing) {
    return (
      <EmptyState
        title="Item definition not loaded"
        message={`No item definition found at ${path}. Load a 1.21.4+ Minecraft .jar or create one in Project Settings.`}
      />
    );
  }

  return (
    <div
      className="flex-1 min-h-0 flex flex-col bg-[var(--bg-app)]"
      onContextMenu={(e) => e.preventDefault()}
    >
      <datalist id={modelListId}>
        {availableModelRefs.map((ref) => (
          <option key={ref} value={ref} />
        ))}
      </datalist>

      {/* Top Toolbar */}
      <div className="min-h-9 py-1 px-2.5 shrink-0 flex flex-wrap items-center justify-between gap-2 bg-[var(--bg-panel)] border-b border-[var(--border)]">
        <div className="flex items-center gap-2 min-w-0">
          {onBackToModel3D && (
            <ToolButton size="xs" variant="ghost" onClick={onBackToModel3D}>
              <PixelIcon name="arrow-left" size={16} />
              3D Model
            </ToolButton>
          )}
          <span className="font-mono-tech text-[11px] text-[var(--text-secondary)] truncate">
            {path}
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <ToolButton size="xs" variant="ghost" disabled={undoStack.length === 0} onClick={undo} title="Undo (Ctrl+Z)">
            <PixelIcon name="undo" size={16} />
          </ToolButton>
          <ToolButton size="xs" variant="ghost" disabled={redoStack.length === 0} onClick={redo} title="Redo (Ctrl+Y)">
            <PixelIcon name="redo" size={16} />
          </ToolButton>
          <ToolButton
            size="xs"
            active={!rawMode}
            onClick={() => {
              if (rawMode) {
                try {
                  const parsed = JSON.parse(rawText) as Record<string, unknown>;
                  if (legacyOverrideMode) {
                    setLegacyDoc(parsed);
                    setLegacyOverrides(Array.isArray(parsed.overrides) ? (parsed.overrides as LegacyModelOverride[]) : []);
                  } else {
                    setData(parsed as ItemDefinitionJson);
                  }
                  setRawMode(false);
                } catch {
                  pushToast('Fix JSON syntax errors before returning to Visual mode.', 'error');
                }
              }
            }}
          >
            Visual
          </ToolButton>
          <ToolButton
            size="xs"
            active={rawMode}
            onClick={() => {
              if (!rawMode) setRawText(serializeCurrent());
              setRawMode(true);
            }}
          >
            <PixelIcon name="code" size={16} />
            Raw JSON
          </ToolButton>
          <ToolButton size="xs" active={showPreview3D} onClick={() => setShowPreview3D((v) => !v)}>
            <PixelIcon name="cube" size={16} />
            3D
          </ToolButton>
          <ToolButton size="xs" variant="ghost" onClick={() => setShowCloneModal(true)}>
            <PixelIcon name="copy" size={16} />
            Clone
          </ToolButton>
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
              <PixelIcon name="refresh" size={16} />
            </ToolButton>
          )}
          <ToolButton size="xs" variant="primary" onClick={() => void handleSave()}>
            <PixelIcon name="save" size={16} />
            {isDirty ? 'Save *' : 'Save'}
          </ToolButton>
        </div>
      </div>

      {/* Legacy Pre-1.21.4 Banner */}
      {isLegacyPack && (
        <div className="px-3 py-1.5 shrink-0 flex flex-wrap items-center justify-between gap-2 bg-[var(--accent-muted)] border-b border-[var(--accent)]/40 text-[10px]">
          <span className="text-[var(--text-primary)]">
            Legacy <span className="font-mono-tech">overrides</span> mode (project <span className="font-mono-tech">pack_format {packFormat}</span> &lt; 46).
            {legacyOverrideMode ? ' Editing models/item/*.json predicate overrides.' : ' Viewing 1.21.4+ definition format.'}
          </span>
          {legacyOverrideMode && (
            <ToolButton size="xs" variant="primary" onClick={() => void handleConvertLegacyToModern()}>
              Save as 1.21.4+ items/{itemId}.json
            </ToolButton>
          )}
        </div>
      )}

      {/* Live "Simulate State" Bar */}
      {!rawMode && (
        <div className="px-3 py-1.5 shrink-0 flex flex-wrap items-center gap-3 bg-[#121214] border-b border-[#2e2e33] text-[10px] font-mono-tech">
          <span className="text-[var(--accent)] uppercase tracking-wider">Simulate</span>
          <label className="flex items-center gap-1 text-[var(--text-muted)]">
            <span>STR</span>
            <input
              type="text"
              value={simState.customModelDataString}
              placeholder="frostblade"
              onChange={(e) => setSimState((s) => ({ ...s, customModelDataString: e.target.value }))}
              className="w-24 h-5 px-1.5 bg-[#18181b] border border-[#2e2e33] rounded-[2px] text-[var(--text-primary)]"
            />
          </label>
          <label className="flex items-center gap-1 text-[var(--text-muted)]">
            <span>NUM</span>
            <input
              type="number"
              step={1}
              value={simState.customModelDataFloat}
              onChange={(e) => setSimState((s) => ({ ...s, customModelDataFloat: Number(e.target.value) || 0 }))}
              className="w-14 h-5 px-1 bg-[#18181b] border border-[#2e2e33] rounded-[2px] text-[var(--text-primary)]"
            />
          </label>
          <label className="flex items-center gap-1 text-[var(--text-muted)]">
            <span>DMG</span>
            <input
              type="range"
              min={0}
              max={100}
              value={simState.damagePercent}
              onChange={(e) => setSimState((s) => ({ ...s, damagePercent: Number(e.target.value) }))}
              className="studio-slider w-16"
            />
            <span className="w-7 text-[var(--text-primary)]">{simState.damagePercent}%</span>
          </label>
          <select
            value={simState.displayContext}
            onChange={(e) => setSimState((s) => ({ ...s, displayContext: e.target.value }))}
            className="h-5 px-1 bg-[#18181b] border border-[#2e2e33] rounded-[2px] text-[var(--text-primary)]"
            title="Simulated display_context"
          >
            {DISPLAY_CONTEXT_VALUES.map((ctx) => (
              <option key={ctx} value={ctx}>{ctx}</option>
            ))}
          </select>
          <ToggleSwitch
            checked={simState.usingItem}
            onChange={(v) => setSimState((s) => ({ ...s, usingItem: v }))}
            label="Using"
          />
          <ToggleSwitch
            checked={simState.customModelDataFlag}
            onChange={(v) => setSimState((s) => ({ ...s, customModelDataFlag: v }))}
            label="Flag"
          />
          <ToggleSwitch
            checked={simState.broken}
            onChange={(v) => setSimState((s) => ({ ...s, broken: v }))}
            label="Broken"
          />
          <ToolButton
            size="xs"
            variant="ghost"
            onClick={() => setSimState(DEFAULT_SIMULATION_STATE)}
          >
            Reset Sim
          </ToolButton>
        </div>
      )}

      {/* Main Split Work Area */}
      <div className="flex-1 min-h-0 flex">
        {rawMode ? (
          <div className="flex-1 min-h-0 flex flex-col">
            {jsonError && (
              <div className="px-3 py-1 bg-[var(--danger-muted)] border-b border-[var(--danger)]/50 text-[10px] font-mono-tech text-[var(--danger)]">
                JSON Error: {jsonError}
              </div>
            )}
            <textarea
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
              spellCheck={false}
              className="flex-1 p-3 bg-[#0e0e10] font-mono-tech text-xs text-[var(--text-primary)] outline-none resize-none leading-relaxed"
            />
          </div>
        ) : (
          <>
            {/* Visual Rule Tree Pane */}
            <div className="flex-1 min-w-0 min-h-0 overflow-auto p-3 flex flex-col gap-3 bg-[#0e0e10]">
              {!legacyOverrideMode && (
                <div className="px-3 py-2 bg-[var(--bg-panel)] border border-[var(--border)] rounded-[2px] flex flex-wrap items-center justify-between gap-3">
                  <span className="inspector-heading">Root Item Properties</span>
                  <div className="flex flex-wrap items-center gap-4">
                    <ToggleSwitch
                      checked={data.hand_animation_on_swap !== false}
                      onChange={(v) => {
                        pushHistory();
                        setData((prev) => ({ ...prev, hand_animation_on_swap: v }));
                      }}
                      label="hand_animation_on_swap"
                    />
                    <ToggleSwitch
                      checked={Boolean(data.oversized_in_gui)}
                      onChange={(v) => {
                        pushHistory();
                        setData((prev) => ({ ...prev, oversized_in_gui: v }));
                      }}
                      label="oversized_in_gui"
                    />
                  </div>
                </div>
              )}

              {legacyOverrideMode ? (
                <div className="flex flex-col gap-2">
                  <div className="flex items-center justify-between">
                    <span className="inspector-heading">
                      Legacy Model Overrides ({legacyOverrides.length})
                    </span>
                    <ToolButton
                      size="xs"
                      variant="primary"
                      onClick={() => {
                        pushHistory();
                        setLegacyOverrides((prev) => [
                          ...prev,
                          {
                            predicate: { custom_model_data: prev.length + 1 },
                            model: fallbackModelRef,
                          },
                        ]);
                      }}
                    >
                      <PixelIcon name="plus" size={16} />
                      Add Override
                    </ToolButton>
                  </div>

                  {legacyOverrides.length === 0 ? (
                    <div className="p-4 border border-dashed border-[var(--border-strong)] text-center text-[11px] text-[var(--text-muted)]">
                      No predicate overrides yet. Click Add Override to route custom_model_data, damage, or pull states.
                    </div>
                  ) : (
                    legacyOverrides.map((ov, idx) => {
                      const isMatch = simResult.activeLegacyIdx === idx;
                      const predKey = Object.keys(ov.predicate ?? {})[0] ?? 'custom_model_data';
                      const predVal = ov.predicate?.[predKey] ?? 1;
                      return (
                        <div
                          key={idx}
                          className={`p-2.5 bg-[var(--bg-panel)] border rounded-[2px] flex flex-wrap items-center gap-2 ${
                            isMatch ? 'border-[#3ea66b]' : 'border-[var(--border)]'
                          }`}
                        >
                          <span className="font-mono-tech text-[10px] text-[var(--text-muted)]">#{idx + 1}</span>
                          <select
                            value={predKey}
                            onChange={(e) => {
                              pushHistory();
                              const nextKey = e.target.value;
                              setLegacyOverrides((prev) =>
                                prev.map((it, i) => (i === idx ? { ...it, predicate: { [nextKey]: predVal } } : it))
                              );
                            }}
                            className="h-6 px-1.5 text-[10px] font-mono-tech bg-[var(--bg-canvas)] border border-[var(--border)] rounded-[2px]"
                          >
                            {LEGACY_PREDICATE_KEYS.map((k) => (
                              <option key={k} value={k}>{k}</option>
                            ))}
                          </select>
                          <input
                            type="number"
                            step={predKey === 'custom_model_data' ? 1 : 0.05}
                            value={predVal}
                            onChange={(e) => {
                              pushHistory();
                              const nextVal = Number(e.target.value) || 0;
                              setLegacyOverrides((prev) =>
                                prev.map((it, i) => (i === idx ? { ...it, predicate: { [predKey]: nextVal } } : it))
                              );
                            }}
                            className="w-20 h-6 px-1.5 text-[10px] font-mono-tech bg-[var(--bg-canvas)] border border-[var(--border)] rounded-[2px]"
                          />
                          <input
                            type="text"
                            list={modelListId}
                            value={ov.model}
                            onChange={(e) => {
                              pushHistory();
                              const val = e.target.value;
                              setLegacyOverrides((prev) =>
                                prev.map((it, i) => (i === idx ? { ...it, model: val } : it))
                              );
                            }}
                            className="flex-1 min-w-[160px] h-6 px-2 text-[10px] font-mono-tech bg-[var(--bg-canvas)] border border-[var(--border)] rounded-[2px]"
                          />
                          {isMatch && (
                            <span className="font-mono-tech text-[9px] px-1 bg-[#3ea66b]/20 text-[#3ea66b] border border-[#3ea66b]/50 rounded-[2px]">
                              ACTIVE
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              pushHistory();
                              setLegacyOverrides((prev) => prev.filter((_, i) => i !== idx));
                            }}
                            className="text-[var(--text-muted)] hover:text-[var(--danger)] cursor-pointer"
                            title="Delete override"
                          >
                            <PixelIcon name="trash" size={16} className="scale-75" />
                          </button>
                        </div>
                      );
                    })
                  )}
                </div>
              ) : (
                <ItemRuleNodeCard
                  node={data.model ?? createDefaultNode('minecraft:model', fallbackModelRef)}
                  path={[]}
                  label="Root Item Model"
                  activePaths={simResult.activePaths}
                  selectedPathKey={serializeNodePath(selectedPath)}
                  modelListId={modelListId}
                  fallbackModelRef={fallbackModelRef}
                  onSelectPath={setSelectedPath}
                  onUpdateNode={handleUpdateNode}
                  onJumpToModel={(ref) => setActivePath(normalizeModelRef(ref))}
                  onOpenContextMenu={handleNodeContextMenu}
                />
              )}
            </div>

            {/* Docked Resizable / Movable 3D Preview */}
            {showPreview3D && (
              <DockablePanel id="item-preview3d" title="Resolved 3D Preview">
                <div className="flex-1 w-full h-full min-h-[160px] flex flex-col bg-[#0e0e10]">
                  <div className="h-6 px-2 shrink-0 flex items-center justify-between border-b border-[var(--border)] bg-[var(--bg-panel)] text-[10px] font-mono-tech">
                    <span className="text-[var(--text-muted)] truncate">
                      {previewRefs.length > 0 ? previewRefs.join(' + ') : 'Empty / none'}
                    </span>
                    {unresolvedCount > 0 && (
                      <span className="text-[var(--warning)] shrink-0 ml-2">{unresolvedCount} missing tex</span>
                    )}
                  </div>
                  <div
                    ref={mountRef}
                    onPointerDown={(e) => {
                      dragRef.current = { x: e.clientX, y: e.clientY };
                      e.currentTarget.setPointerCapture(e.pointerId);
                    }}
                    onPointerMove={(e) => {
                      if (!dragRef.current || !orbitRef.current) return;
                      rotRef.current.y += (e.clientX - dragRef.current.x) * 0.01;
                      rotRef.current.x += (e.clientY - dragRef.current.y) * 0.01;
                      dragRef.current = { x: e.clientX, y: e.clientY };
                      orbitRef.current.rotation.set(rotRef.current.x, rotRef.current.y, 0);
                    }}
                    onPointerUp={() => {
                      dragRef.current = null;
                    }}
                    className="flex-1 min-h-0 cursor-grab active:cursor-grabbing"
                  />
                </div>
              </DockablePanel>
            )}
          </>
        )}
      </div>

      {/* Automatic /give Test Command Strip */}
      <div className="h-9 px-3 shrink-0 flex items-center justify-between gap-2 bg-[#121214] border-t border-[#2e2e33]">
        <span className="text-[10px] font-mono-tech uppercase text-[var(--text-muted)] shrink-0">
          Test Command
        </span>
        <code className="flex-1 min-w-0 px-2 py-1 bg-[#18181b] border border-[#2e2e33] rounded-[2px] font-mono-tech text-[11px] text-[var(--accent)] truncate">
          {testCommand}
        </code>
        <ToolButton size="xs" variant={copiedCmd ? 'primary' : 'ghost'} onClick={handleCopyCommand}>
          <PixelIcon name={copiedCmd ? 'check' : 'copy'} size={16} />
          {copiedCmd ? 'Copied' : 'Copy Command'}
        </ToolButton>
      </div>

      {showCloneModal && (
        <CloneAssetModal
          targetPath={path}
          onApply={handleCloneApply}
          onClose={() => setShowCloneModal(false)}
        />
      )}

      {ctxMenu && (
        <ContextMenu x={ctxMenu.x} y={ctxMenu.y} items={ctxMenu.items} onClose={() => setCtxMenu(null)} />
      )}
    </div>
  );
};
