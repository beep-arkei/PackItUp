import React from 'react';
import {
  CHARGE_TYPE_VALUES,
  CONDITION_PROPERTIES,
  DISPLAY_CONTEXT_VALUES,
  MAIN_HAND_VALUES,
  NODE_TYPE_OPTIONS,
  RANGE_PROPERTIES,
  SELECT_PROPERTIES,
  TINT_TYPES,
  createDefaultNode,
  hexToIntColor,
  intColorToHex,
  normType,
  serializeNodePath,
  type ItemModelNode,
  type ItemTintSource,
  type ItemTintType,
  type NodePath,
} from '../../core/itemDefinitions';
import { ToggleSwitch } from '../ui/ToggleSwitch';
import { ToolButton } from '../ui/ToolButton';
import { PixelIcon } from '../ui/PixelIcon';

interface ItemRuleNodeCardProps {
  node: ItemModelNode;
  path: NodePath;
  label: string;
  activePaths: Set<string>;
  selectedPathKey: string;
  modelListId: string;
  fallbackModelRef: string;
  onSelectPath: (path: NodePath) => void;
  onUpdateNode: (path: NodePath, next: ItemModelNode) => void;
  onJumpToModel: (modelRef: string) => void;
  onOpenContextMenu: (e: React.MouseEvent, path: NodePath, node: ItemModelNode) => void;
  depth?: number;
}

const TYPE_BADGE_LABELS: Record<string, string> = {
  model: 'MODEL',
  select: 'SELECT',
  range_dispatch: 'RANGE',
  condition: 'CONDITION',
  composite: 'COMPOSITE',
  special: 'SPECIAL',
  empty: 'EMPTY',
};

export const ItemRuleNodeCard: React.FC<ItemRuleNodeCardProps> = ({
  node,
  path,
  label,
  activePaths,
  selectedPathKey,
  modelListId,
  fallbackModelRef,
  onSelectPath,
  onUpdateNode,
  onJumpToModel,
  onOpenContextMenu,
  depth = 0,
}) => {
  const pathKey = serializeNodePath(path);
  const isActive = activePaths.has(pathKey);
  const isSelected = selectedPathKey === pathKey;
  const type = normType(node.type);

  const handleTypeChange = (nextType: string) => {
    const next = createDefaultNode(nextType, fallbackModelRef);
    onUpdateNode(path, next);
  };

  const renderSelectWhenInput = (value: unknown, onChange: (val: string) => void) => {
    const prop = (node.property ?? '').replace(/^minecraft:/, '');
    const strVal = Array.isArray(value) ? value.join(', ') : String(value ?? '');
    if (prop === 'display_context') {
      return (
        <select
          value={strVal}
          onChange={(e) => onChange(e.target.value)}
          className="h-6 px-1.5 text-[10px] font-mono-tech bg-[var(--bg-canvas)] border border-[var(--border)] rounded-[2px]"
        >
          {DISPLAY_CONTEXT_VALUES.map((v) => (
            <option key={v} value={v}>{v}</option>
          ))}
        </select>
      );
    }
    if (prop === 'main_hand') {
      return (
        <select
          value={strVal}
          onChange={(e) => onChange(e.target.value)}
          className="h-6 px-1.5 text-[10px] font-mono-tech bg-[var(--bg-canvas)] border border-[var(--border)] rounded-[2px]"
        >
          {MAIN_HAND_VALUES.map((v) => (
            <option key={v} value={v}>{v}</option>
          ))}
        </select>
      );
    }
    if (prop === 'charge_type') {
      return (
        <select
          value={strVal}
          onChange={(e) => onChange(e.target.value)}
          className="h-6 px-1.5 text-[10px] font-mono-tech bg-[var(--bg-canvas)] border border-[var(--border)] rounded-[2px]"
        >
          {CHARGE_TYPE_VALUES.map((v) => (
            <option key={v} value={v}>{v}</option>
          ))}
        </select>
      );
    }
    return (
      <input
        type="text"
        value={strVal}
        placeholder="when value"
        onChange={(e) => onChange(e.target.value)}
        className="w-32 h-6 px-1.5 text-[10px] font-mono-tech bg-[var(--bg-canvas)] border border-[var(--border)] rounded-[2px] outline-none focus:border-[var(--accent)]"
      />
    );
  };

  return (
    <div
      onClick={(e) => {
        e.stopPropagation();
        onSelectPath(path);
      }}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onSelectPath(path);
        onOpenContextMenu(e, path, node);
      }}
      className={`rounded-[3px] border bg-[var(--bg-panel)] transition-colors ${
        isSelected
          ? 'border-[var(--accent)]'
          : isActive
            ? 'border-[#3ea66b]/80'
            : 'border-[var(--border)]'
      }`}
    >
      {/* Card Header */}
      <div className="h-7 px-2 flex items-center justify-between gap-2 bg-[var(--bg-app)] border-b border-[var(--border)] cursor-pointer">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="font-mono-tech text-[9px] px-1 py-0.5 bg-[var(--bg-elevated)] border border-[var(--border)] rounded-[2px] text-[var(--text-secondary)] shrink-0">
            {TYPE_BADGE_LABELS[type] ?? type.toUpperCase()}
          </span>
          <span className="text-[11px] font-medium text-[var(--text-primary)] truncate">
            {label}
          </span>
          {isActive && (
            <span className="font-mono-tech text-[9px] px-1 py-0.5 bg-[#3ea66b]/20 border border-[#3ea66b]/60 text-[#3ea66b] rounded-[2px] shrink-0">
              ACTIVE
            </span>
          )}
        </div>
        <select
          value={`minecraft:${type}`}
          onClick={(e) => e.stopPropagation()}
          onChange={(e) => handleTypeChange(e.target.value)}
          className="h-5 px-1 text-[10px] font-mono-tech bg-[var(--bg-elevated)] border border-[var(--border)] rounded-[2px] text-[var(--text-primary)] shrink-0"
        >
          {NODE_TYPE_OPTIONS.map((opt) => (
            <option key={opt.id} value={opt.id}>
              {opt.label}
            </option>
          ))}
        </select>
      </div>

      {/* Card Body */}
      <div className="p-2.5 flex flex-col gap-2">
        {type === 'model' && (
          <>
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                list={modelListId}
                value={node.model ?? ''}
                placeholder="minecraft:item/diamond_sword"
                onChange={(e) => onUpdateNode(path, { ...node, model: e.target.value })}
                className="flex-1 min-w-0 h-7 px-2 font-mono-tech text-[11px] bg-[var(--bg-canvas)] border border-[var(--border)] rounded-[2px] outline-none focus:border-[var(--accent)]"
              />
              {node.model && (
                <ToolButton
                  size="xs"
                  variant="ghost"
                  title="Open referenced model in 3D Model Editor"
                  onClick={(e) => {
                    e.stopPropagation();
                    onJumpToModel(node.model!);
                  }}
                >
                  <PixelIcon name="external" size={16} />
                </ToolButton>
              )}
            </div>

            {/* Optional Tints */}
            <div className="flex flex-col gap-1 pt-1 border-t border-[var(--border)]">
              <div className="flex items-center justify-between">
                <span className="font-mono-tech text-[9px] uppercase text-[var(--text-muted)]">
                  Tints ({node.tints?.length ?? 0})
                </span>
                <ToolButton
                  size="xs"
                  variant="ghost"
                  onClick={(e) => {
                    e.stopPropagation();
                    const nextTints: ItemTintSource[] = [
                      ...(node.tints ?? []),
                      { type: 'minecraft:constant', value: 0xffffff },
                    ];
                    onUpdateNode(path, { ...node, tints: nextTints });
                  }}
                >
                  <PixelIcon name="plus" size={16} />
                  Add Tint
                </ToolButton>
              </div>
              {(node.tints ?? []).map((tint, tIdx) => (
                <div
                  key={tIdx}
                  className="px-2 py-1 flex flex-wrap items-center gap-1.5 bg-[var(--bg-canvas)] border border-[var(--border)] rounded-[2px]"
                >
                  <span className="font-mono-tech text-[9px] text-[var(--text-muted)]">#{tIdx}</span>
                  <select
                    value={tint.type}
                    onChange={(e) => {
                      const nextType = e.target.value as ItemTintType;
                      const nextTints = (node.tints ?? []).map((it, i) => {
                        if (i !== tIdx) return it;
                        if (nextType === 'minecraft:constant') return { type: nextType, value: 0xffffff };
                        if (nextType === 'minecraft:grass') return { type: nextType, temperature: 0.8, downfall: 0.4 };
                        return { type: nextType, default: 0xffffff };
                      });
                      onUpdateNode(path, { ...node, tints: nextTints });
                    }}
                    className="h-5 px-1 text-[10px] font-mono-tech bg-[var(--bg-panel)] border border-[var(--border)] rounded-[2px]"
                  >
                    {TINT_TYPES.map((tt) => (
                      <option key={tt.id} value={tt.id}>
                        {tt.label}
                      </option>
                    ))}
                  </select>
                  {tint.type === 'minecraft:grass' ? (
                    <div className="flex items-center gap-1 text-[9px] font-mono-tech text-[var(--text-muted)]">
                      <span>T</span>
                      <input
                        type="number"
                        step={0.1}
                        min={0}
                        max={1}
                        value={tint.temperature ?? 0.8}
                        onChange={(e) => {
                          const nextTints = (node.tints ?? []).map((it, i) =>
                            i === tIdx ? { ...it, temperature: Number(e.target.value) } : it
                          );
                          onUpdateNode(path, { ...node, tints: nextTints });
                        }}
                        className="w-11 h-5 px-1 bg-[var(--bg-panel)] border border-[var(--border)] rounded-[2px]"
                      />
                      <span>D</span>
                      <input
                        type="number"
                        step={0.1}
                        min={0}
                        max={1}
                        value={tint.downfall ?? 0.4}
                        onChange={(e) => {
                          const nextTints = (node.tints ?? []).map((it, i) =>
                            i === tIdx ? { ...it, downfall: Number(e.target.value) } : it
                          );
                          onUpdateNode(path, { ...node, tints: nextTints });
                        }}
                        className="w-11 h-5 px-1 bg-[var(--bg-panel)] border border-[var(--border)] rounded-[2px]"
                      />
                    </div>
                  ) : (
                    <input
                      type="color"
                      value={intColorToHex(tint.type === 'minecraft:constant' ? tint.value : tint.default)}
                      onChange={(e) => {
                        const intCol = hexToIntColor(e.target.value);
                        const nextTints = (node.tints ?? []).map((it, i) =>
                          i === tIdx
                            ? tint.type === 'minecraft:constant'
                              ? { ...it, value: intCol }
                              : { ...it, default: intCol }
                            : it
                        );
                        onUpdateNode(path, { ...node, tints: nextTints });
                      }}
                      className="w-6 h-5 p-0 border border-[var(--border-strong)] bg-transparent cursor-pointer"
                    />
                  )}
                  <button
                    type="button"
                    title="Remove tint"
                    onClick={() => {
                      const nextTints = (node.tints ?? []).filter((_, i) => i !== tIdx);
                      onUpdateNode(path, { ...node, tints: nextTints.length > 0 ? nextTints : undefined });
                    }}
                    className="ml-auto text-[var(--text-muted)] hover:text-[var(--danger)] cursor-pointer"
                  >
                    <PixelIcon name="trash" size={16} className="scale-75" />
                  </button>
                </div>
              ))}
            </div>
          </>
        )}

        {type === 'select' && (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <label className="flex items-center gap-1.5 text-[10px] font-mono-tech text-[var(--text-muted)]">
                <span>PROPERTY</span>
                <select
                  value={node.property ?? 'minecraft:custom_model_data'}
                  onChange={(e) => onUpdateNode(path, { ...node, property: e.target.value })}
                  className="h-6 px-1.5 text-[10px] font-mono-tech bg-[var(--bg-canvas)] border border-[var(--border)] rounded-[2px] text-[var(--text-primary)]"
                >
                  {SELECT_PROPERTIES.map((p) => (
                    <option key={p.id} value={p.id}>{p.label}</option>
                  ))}
                </select>
              </label>
              {(node.property ?? '').includes('custom_model_data') && (
                <label className="flex items-center gap-1 text-[10px] font-mono-tech text-[var(--text-muted)]">
                  <span>INDEX</span>
                  <input
                    type="number"
                    min={0}
                    value={node.index ?? 0}
                    onChange={(e) => onUpdateNode(path, { ...node, index: Math.max(0, Number(e.target.value) || 0) })}
                    className="w-12 h-6 px-1 bg-[var(--bg-canvas)] border border-[var(--border)] rounded-[2px] text-[var(--text-primary)]"
                  />
                </label>
              )}
              {(node.property ?? '').includes('component') && (
                <input
                  type="text"
                  value={node.component ?? 'minecraft:custom_name'}
                  placeholder="minecraft:custom_name"
                  onChange={(e) => onUpdateNode(path, { ...node, component: e.target.value })}
                  className="w-40 h-6 px-1.5 text-[10px] font-mono-tech bg-[var(--bg-canvas)] border border-[var(--border)] rounded-[2px]"
                />
              )}
              <ToolButton
                size="xs"
                variant="ghost"
                className="ml-auto"
                onClick={(e) => {
                  e.stopPropagation();
                  const nextCases = [
                    ...(node.cases ?? []),
                    {
                      when: (node.property ?? '').includes('display_context') ? 'gui' : `case_${(node.cases?.length ?? 0) + 1}`,
                      model: createDefaultNode('minecraft:model', fallbackModelRef),
                    },
                  ];
                  onUpdateNode(path, { ...node, cases: nextCases });
                }}
              >
                <PixelIcon name="plus" size={16} />
                Add Case
              </ToolButton>
            </div>

            <div className="pl-2.5 border-l border-[var(--border-strong)] flex flex-col gap-2">
              {(node.cases ?? []).map((c, idx) => (
                <div key={idx} className="flex flex-col gap-1">
                  <div className="flex items-center justify-between gap-1.5">
                    <div className="flex items-center gap-1.5 text-[10px] font-mono-tech text-[var(--text-muted)]">
                      <span>WHEN</span>
                      {renderSelectWhenInput(c.when, (val) => {
                        const nextCases = (node.cases ?? []).map((it, i) =>
                          i === idx ? { ...it, when: val } : it
                        );
                        onUpdateNode(path, { ...node, cases: nextCases });
                      })}
                    </div>
                    <button
                      type="button"
                      title="Delete case"
                      onClick={(e) => {
                        e.stopPropagation();
                        onUpdateNode(path, {
                          ...node,
                          cases: (node.cases ?? []).filter((_, i) => i !== idx),
                        });
                      }}
                      className="text-[var(--text-muted)] hover:text-[var(--danger)] cursor-pointer"
                    >
                      <PixelIcon name="trash" size={16} className="scale-75" />
                    </button>
                  </div>
                  <ItemRuleNodeCard
                    node={c.model ?? createDefaultNode('minecraft:model', fallbackModelRef)}
                    path={[...path, 'cases', idx, 'model']}
                    label={`Case ${idx + 1}`}
                    activePaths={activePaths}
                    selectedPathKey={selectedPathKey}
                    modelListId={modelListId}
                    fallbackModelRef={fallbackModelRef}
                    onSelectPath={onSelectPath}
                    onUpdateNode={onUpdateNode}
                    onJumpToModel={onJumpToModel}
                    onOpenContextMenu={onOpenContextMenu}
                    depth={depth + 1}
                  />
                </div>
              ))}

              <ItemRuleNodeCard
                node={node.fallback ?? createDefaultNode('minecraft:model', fallbackModelRef)}
                path={[...path, 'fallback']}
                label="Fallback"
                activePaths={activePaths}
                selectedPathKey={selectedPathKey}
                modelListId={modelListId}
                fallbackModelRef={fallbackModelRef}
                onSelectPath={onSelectPath}
                onUpdateNode={onUpdateNode}
                onJumpToModel={onJumpToModel}
                onOpenContextMenu={onOpenContextMenu}
                depth={depth + 1}
              />
            </div>
          </>
        )}

        {type === 'range_dispatch' && (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <label className="flex items-center gap-1.5 text-[10px] font-mono-tech text-[var(--text-muted)]">
                <span>PROPERTY</span>
                <select
                  value={node.property ?? 'minecraft:custom_model_data'}
                  onChange={(e) => onUpdateNode(path, { ...node, property: e.target.value })}
                  className="h-6 px-1.5 text-[10px] font-mono-tech bg-[var(--bg-canvas)] border border-[var(--border)] rounded-[2px] text-[var(--text-primary)]"
                >
                  {RANGE_PROPERTIES.map((p) => (
                    <option key={p.id} value={p.id}>{p.label}</option>
                  ))}
                </select>
              </label>
              <label className="flex items-center gap-1 text-[10px] font-mono-tech text-[var(--text-muted)]">
                <span>SCALE</span>
                <input
                  type="number"
                  step={0.1}
                  value={node.scale ?? 1}
                  onChange={(e) => onUpdateNode(path, { ...node, scale: Number(e.target.value) || 1 })}
                  className="w-14 h-6 px-1 bg-[var(--bg-canvas)] border border-[var(--border)] rounded-[2px] text-[var(--text-primary)]"
                />
              </label>
              {(node.property ?? '').includes('damage') && (
                <ToggleSwitch
                  checked={node.normalize !== false}
                  onChange={(v) => onUpdateNode(path, { ...node, normalize: v })}
                  label="Normalize 0–1"
                />
              )}
              <div className="ml-auto flex items-center gap-1">
                <ToolButton
                  size="xs"
                  variant="ghost"
                  title="Sort threshold entries ascending"
                  onClick={(e) => {
                    e.stopPropagation();
                    const sorted = [...(node.entries ?? [])].sort(
                      (a, b) => (a.threshold ?? 0) - (b.threshold ?? 0)
                    );
                    onUpdateNode(path, { ...node, entries: sorted });
                  }}
                >
                  Sort ↑
                </ToolButton>
                <ToolButton
                  size="xs"
                  variant="ghost"
                  onClick={(e) => {
                    e.stopPropagation();
                    const prev = node.entries ?? [];
                    const lastTh = prev.length > 0 ? prev[prev.length - 1].threshold ?? 0 : 0;
                    const nextTh = (node.property ?? '').includes('damage')
                      ? Number(Math.min(1, lastTh + 0.25).toFixed(2))
                      : lastTh + 1;
                    const nextEntries = [
                      ...prev,
                      { threshold: nextTh, model: createDefaultNode('minecraft:model', fallbackModelRef) },
                    ].sort((a, b) => (a.threshold ?? 0) - (b.threshold ?? 0));
                    onUpdateNode(path, { ...node, entries: nextEntries });
                  }}
                >
                  <PixelIcon name="plus" size={16} />
                  Add Threshold
                </ToolButton>
              </div>
            </div>

            <div className="pl-2.5 border-l border-[var(--border-strong)] flex flex-col gap-2">
              {(node.entries ?? []).map((entry, idx) => (
                <div key={idx} className="flex flex-col gap-1">
                  <div className="flex items-center justify-between gap-1.5">
                    <label className="flex items-center gap-1.5 text-[10px] font-mono-tech text-[var(--text-muted)]">
                      <span>THRESHOLD ≥</span>
                      <input
                        type="number"
                        step={0.05}
                        value={entry.threshold ?? 0}
                        onChange={(e) => {
                          const val = Number(e.target.value) || 0;
                          const nextEntries = (node.entries ?? []).map((it, i) =>
                            i === idx ? { ...it, threshold: val } : it
                          );
                          onUpdateNode(path, { ...node, entries: nextEntries });
                        }}
                        className="w-20 h-6 px-1.5 bg-[var(--bg-canvas)] border border-[var(--border)] rounded-[2px] text-[var(--text-primary)]"
                      />
                    </label>
                    <button
                      type="button"
                      title="Delete threshold"
                      onClick={(e) => {
                        e.stopPropagation();
                        onUpdateNode(path, {
                          ...node,
                          entries: (node.entries ?? []).filter((_, i) => i !== idx),
                        });
                      }}
                      className="text-[var(--text-muted)] hover:text-[var(--danger)] cursor-pointer"
                    >
                      <PixelIcon name="trash" size={16} className="scale-75" />
                    </button>
                  </div>
                  <ItemRuleNodeCard
                    node={entry.model ?? createDefaultNode('minecraft:model', fallbackModelRef)}
                    path={[...path, 'entries', idx, 'model']}
                    label={`≥ ${entry.threshold ?? 0}`}
                    activePaths={activePaths}
                    selectedPathKey={selectedPathKey}
                    modelListId={modelListId}
                    fallbackModelRef={fallbackModelRef}
                    onSelectPath={onSelectPath}
                    onUpdateNode={onUpdateNode}
                    onJumpToModel={onJumpToModel}
                    onOpenContextMenu={onOpenContextMenu}
                    depth={depth + 1}
                  />
                </div>
              ))}

              <ItemRuleNodeCard
                node={node.fallback ?? createDefaultNode('minecraft:model', fallbackModelRef)}
                path={[...path, 'fallback']}
                label="Fallback"
                activePaths={activePaths}
                selectedPathKey={selectedPathKey}
                modelListId={modelListId}
                fallbackModelRef={fallbackModelRef}
                onSelectPath={onSelectPath}
                onUpdateNode={onUpdateNode}
                onJumpToModel={onJumpToModel}
                onOpenContextMenu={onOpenContextMenu}
                depth={depth + 1}
              />
            </div>
          </>
        )}

        {type === 'condition' && (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <label className="flex items-center gap-1.5 text-[10px] font-mono-tech text-[var(--text-muted)]">
                <span>IF</span>
                <select
                  value={node.property ?? 'minecraft:using_item'}
                  onChange={(e) => onUpdateNode(path, { ...node, property: e.target.value })}
                  className="h-6 px-1.5 text-[10px] font-mono-tech bg-[var(--bg-canvas)] border border-[var(--border)] rounded-[2px] text-[var(--text-primary)]"
                >
                  {CONDITION_PROPERTIES.map((p) => (
                    <option key={p.id} value={p.id}>{p.label}</option>
                  ))}
                </select>
              </label>
              {(node.property ?? '').includes('custom_model_data') && (
                <label className="flex items-center gap-1 text-[10px] font-mono-tech text-[var(--text-muted)]">
                  <span>INDEX</span>
                  <input
                    type="number"
                    min={0}
                    value={node.index ?? 0}
                    onChange={(e) => onUpdateNode(path, { ...node, index: Math.max(0, Number(e.target.value) || 0) })}
                    className="w-12 h-6 px-1 bg-[var(--bg-canvas)] border border-[var(--border)] rounded-[2px] text-[var(--text-primary)]"
                  />
                </label>
              )}
              {(node.property ?? '').includes('has_component') && (
                <input
                  type="text"
                  value={node.component ?? 'minecraft:enchantments'}
                  placeholder="minecraft:enchantments"
                  onChange={(e) => onUpdateNode(path, { ...node, component: e.target.value })}
                  className="w-44 h-6 px-1.5 text-[10px] font-mono-tech bg-[var(--bg-canvas)] border border-[var(--border)] rounded-[2px]"
                />
              )}
            </div>

            <div className="pl-2.5 border-l border-[var(--border-strong)] flex flex-col gap-2">
              <ItemRuleNodeCard
                node={node.on_true ?? createDefaultNode('minecraft:model', fallbackModelRef)}
                path={[...path, 'on_true']}
                label="On True"
                activePaths={activePaths}
                selectedPathKey={selectedPathKey}
                modelListId={modelListId}
                fallbackModelRef={fallbackModelRef}
                onSelectPath={onSelectPath}
                onUpdateNode={onUpdateNode}
                onJumpToModel={onJumpToModel}
                onOpenContextMenu={onOpenContextMenu}
                depth={depth + 1}
              />
              <ItemRuleNodeCard
                node={node.on_false ?? createDefaultNode('minecraft:model', fallbackModelRef)}
                path={[...path, 'on_false']}
                label="On False"
                activePaths={activePaths}
                selectedPathKey={selectedPathKey}
                modelListId={modelListId}
                fallbackModelRef={fallbackModelRef}
                onSelectPath={onSelectPath}
                onUpdateNode={onUpdateNode}
                onJumpToModel={onJumpToModel}
                onOpenContextMenu={onOpenContextMenu}
                depth={depth + 1}
              />
            </div>
          </>
        )}

        {type === 'composite' && (
          <>
            <div className="flex items-center justify-between">
              <span className="font-mono-tech text-[10px] text-[var(--text-muted)]">
                Layered Models ({node.models?.length ?? 0})
              </span>
              <ToolButton
                size="xs"
                variant="ghost"
                onClick={(e) => {
                  e.stopPropagation();
                  onUpdateNode(path, {
                    ...node,
                    models: [...(node.models ?? []), createDefaultNode('minecraft:model', fallbackModelRef)],
                  });
                }}
              >
                <PixelIcon name="plus" size={16} />
                Add Layer
              </ToolButton>
            </div>
            <div className="pl-2.5 border-l border-[var(--border-strong)] flex flex-col gap-2">
              {(node.models ?? []).map((child, idx) => (
                <div key={idx} className="flex flex-col gap-1">
                  <div className="flex items-center justify-end gap-1">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={(e) => {
                        e.stopPropagation();
                        const next = [...(node.models ?? [])];
                        [next[idx - 1], next[idx]] = [next[idx], next[idx - 1]];
                        onUpdateNode(path, { ...node, models: next });
                      }}
                      className="text-[var(--text-muted)] hover:text-[var(--text-primary)] disabled:opacity-25 cursor-pointer"
                    >
                      <PixelIcon name="arrow-up" size={16} className="scale-75" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === (node.models?.length ?? 1) - 1}
                      onClick={(e) => {
                        e.stopPropagation();
                        const next = [...(node.models ?? [])];
                        [next[idx + 1], next[idx]] = [next[idx], next[idx + 1]];
                        onUpdateNode(path, { ...node, models: next });
                      }}
                      className="text-[var(--text-muted)] hover:text-[var(--text-primary)] disabled:opacity-25 cursor-pointer"
                    >
                      <PixelIcon name="arrow-down" size={16} className="scale-75" />
                    </button>
                    <button
                      type="button"
                      disabled={(node.models?.length ?? 0) <= 1}
                      onClick={(e) => {
                        e.stopPropagation();
                        onUpdateNode(path, {
                          ...node,
                          models: (node.models ?? []).filter((_, i) => i !== idx),
                        });
                      }}
                      className="text-[var(--text-muted)] hover:text-[var(--danger)] disabled:opacity-25 cursor-pointer"
                    >
                      <PixelIcon name="trash" size={16} className="scale-75" />
                    </button>
                  </div>
                  <ItemRuleNodeCard
                    node={child}
                    path={[...path, 'models', idx]}
                    label={`Layer ${idx + 1}`}
                    activePaths={activePaths}
                    selectedPathKey={selectedPathKey}
                    modelListId={modelListId}
                    fallbackModelRef={fallbackModelRef}
                    onSelectPath={onSelectPath}
                    onUpdateNode={onUpdateNode}
                    onJumpToModel={onJumpToModel}
                    onOpenContextMenu={onOpenContextMenu}
                    depth={depth + 1}
                  />
                </div>
              ))}
            </div>
          </>
        )}

        {(type === 'special' || type === 'empty') && (
          <div className="text-[10px] font-mono-tech text-[var(--text-muted)]">
            {type === 'empty'
              ? 'Renders nothing.'
              : `Special renderer base: ${node.base ?? '(none)'} — edit in Raw JSON for renderer options.`}
          </div>
        )}
      </div>
    </div>
  );
};
