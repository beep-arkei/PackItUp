import type { ValidationIssue } from './types';

export type ItemTintType =
  | 'minecraft:constant'
  | 'minecraft:dye'
  | 'minecraft:grass'
  | 'minecraft:firework'
  | 'minecraft:potion'
  | 'minecraft:map_color';

export interface ItemTintSource {
  type: ItemTintType;
  value?: number | [number, number, number];
  default?: number | [number, number, number];
  temperature?: number;
  downfall?: number;
}

export interface SelectCase {
  when?: string | string[];
  model?: ItemModelNode;
}

export interface RangeEntry {
  threshold?: number;
  model?: ItemModelNode;
}

export interface ItemModelNode {
  type?: string;
  model?: string;
  tints?: ItemTintSource[];
  property?: string;
  index?: number;
  component?: string;
  scale?: number;
  normalize?: boolean;
  on_true?: ItemModelNode;
  on_false?: ItemModelNode;
  fallback?: ItemModelNode;
  cases?: SelectCase[];
  entries?: RangeEntry[];
  models?: ItemModelNode[];
  base?: string;
  [key: string]: unknown;
}

export interface ItemDefinitionJson {
  model?: ItemModelNode;
  hand_animation_on_swap?: boolean;
  oversized_in_gui?: boolean;
  [key: string]: unknown;
}

export interface LegacyModelOverride {
  predicate: Record<string, number>;
  model: string;
}

export const TINT_TYPES: { id: ItemTintType; label: string }[] = [
  { id: 'minecraft:constant', label: 'Constant' },
  { id: 'minecraft:dye', label: 'Dye' },
  { id: 'minecraft:grass', label: 'Grass' },
  { id: 'minecraft:firework', label: 'Firework' },
  { id: 'minecraft:potion', label: 'Potion' },
  { id: 'minecraft:map_color', label: 'Map Color' },
];

export const SELECT_PROPERTIES: { id: string; label: string }[] = [
  { id: 'minecraft:custom_model_data', label: 'custom_model_data (string)' },
  { id: 'minecraft:display_context', label: 'display_context' },
  { id: 'minecraft:component', label: 'component' },
  { id: 'minecraft:local_time', label: 'local_time' },
  { id: 'minecraft:main_hand', label: 'main_hand' },
  { id: 'minecraft:charge_type', label: 'charge_type' },
  { id: 'minecraft:trim_material', label: 'trim_material' },
];

export const RANGE_PROPERTIES: { id: string; label: string }[] = [
  { id: 'minecraft:custom_model_data', label: 'custom_model_data (float)' },
  { id: 'minecraft:damage', label: 'damage' },
  { id: 'minecraft:count', label: 'count' },
  { id: 'minecraft:use_duration', label: 'use_duration' },
  { id: 'minecraft:time', label: 'time' },
  { id: 'minecraft:compass', label: 'compass' },
  { id: 'minecraft:crossbow/pull', label: 'crossbow/pull' },
];

export const CONDITION_PROPERTIES: { id: string; label: string }[] = [
  { id: 'minecraft:using_item', label: 'using_item' },
  { id: 'minecraft:broken', label: 'broken' },
  { id: 'minecraft:damaged', label: 'damaged' },
  { id: 'minecraft:fishing_rod/cast', label: 'fishing_rod/cast' },
  { id: 'minecraft:selected', label: 'selected' },
  { id: 'minecraft:carried', label: 'carried' },
  { id: 'minecraft:has_component', label: 'has_component' },
  { id: 'minecraft:custom_model_data', label: 'custom_model_data (flag)' },
];

export const DISPLAY_CONTEXT_VALUES = [
  'gui',
  'firstperson_righthand',
  'firstperson_lefthand',
  'thirdperson_righthand',
  'thirdperson_lefthand',
  'ground',
  'fixed',
  'head',
];

export const MAIN_HAND_VALUES = ['right', 'left'];
export const CHARGE_TYPE_VALUES = ['none', 'rocket', 'arrow'];

export const NODE_TYPE_OPTIONS = [
  { id: 'minecraft:model', label: 'Static Model' },
  { id: 'minecraft:select', label: 'Select / Switch' },
  { id: 'minecraft:range_dispatch', label: 'Range Dispatch' },
  { id: 'minecraft:condition', label: 'Boolean Condition' },
  { id: 'minecraft:composite', label: 'Composite' },
] as const;

export function normType(type?: string): string {
  const raw = (type ?? 'minecraft:model').replace(/^minecraft:/, '');
  return raw || 'model';
}

export function intColorToHex(val: number | [number, number, number] | undefined): string {
  if (Array.isArray(val) && val.length >= 3) {
    const r = Math.max(0, Math.min(255, Math.round(val[0] * 255)));
    const g = Math.max(0, Math.min(255, Math.round(val[1] * 255)));
    const b = Math.max(0, Math.min(255, Math.round(val[2] * 255)));
    return `#${[r, g, b].map((c) => c.toString(16).padStart(2, '0')).join('')}`;
  }
  const n = typeof val === 'number' ? val & 0xffffff : 0xffffff;
  return `#${n.toString(16).padStart(6, '0')}`;
}

export function hexToIntColor(hex: string): number {
  const clean = hex.replace('#', '');
  const parsed = parseInt(clean.slice(0, 6), 16);
  return Number.isNaN(parsed) ? 0xffffff : parsed & 0xffffff;
}

export function createDefaultNode(type: string, fallbackModelRef = 'minecraft:item/generated'): ItemModelNode {
  const t = normType(type);
  if (t === 'select') {
    return {
      type: 'minecraft:select',
      property: 'minecraft:custom_model_data',
      cases: [{ when: 'variant_1', model: { type: 'minecraft:model', model: fallbackModelRef } }],
      fallback: { type: 'minecraft:model', model: fallbackModelRef },
    };
  }
  if (t === 'range_dispatch') {
    return {
      type: 'minecraft:range_dispatch',
      property: 'minecraft:custom_model_data',
      scale: 1,
      entries: [{ threshold: 1, model: { type: 'minecraft:model', model: fallbackModelRef } }],
      fallback: { type: 'minecraft:model', model: fallbackModelRef },
    };
  }
  if (t === 'condition') {
    return {
      type: 'minecraft:condition',
      property: 'minecraft:using_item',
      on_true: { type: 'minecraft:model', model: fallbackModelRef },
      on_false: { type: 'minecraft:model', model: fallbackModelRef },
    };
  }
  if (t === 'composite') {
    return {
      type: 'minecraft:composite',
      models: [{ type: 'minecraft:model', model: fallbackModelRef }],
    };
  }
  if (t === 'empty') {
    return { type: 'minecraft:empty' };
  }
  return { type: 'minecraft:model', model: fallbackModelRef };
}

export type NodePath = (string | number)[];

export function serializeNodePath(path: NodePath): string {
  return path.length === 0 ? 'root' : `root.${path.join('.')}`;
}

export function getNodeAtPath(root: ItemModelNode | undefined, path: NodePath): ItemModelNode | undefined {
  let cur: unknown = root;
  for (const seg of path) {
    if (cur === null || cur === undefined || typeof cur !== 'object') return undefined;
    cur = (cur as Record<string | number, unknown>)[seg];
  }
  return cur && typeof cur === 'object' ? (cur as ItemModelNode) : undefined;
}

export function setNodeAtPath(root: ItemModelNode, path: NodePath, nextNode: ItemModelNode): ItemModelNode {
  if (path.length === 0) return nextNode;
  const clone = JSON.parse(JSON.stringify(root)) as Record<string | number, unknown>;
  let cur: Record<string | number, unknown> = clone;
  for (let i = 0; i < path.length - 1; i++) {
    const seg = path[i];
    if (cur[seg] === undefined || typeof cur[seg] !== 'object' || cur[seg] === null) {
      return root;
    }
    cur = cur[seg] as Record<string | number, unknown>;
  }
  cur[path[path.length - 1]] = nextNode;
  return clone as ItemModelNode;
}

export function wrapNodeAtPath(
  root: ItemModelNode,
  path: NodePath,
  wrapperType: 'minecraft:condition' | 'minecraft:select' | 'minecraft:range_dispatch' | 'minecraft:composite',
  fallbackModelRef = 'minecraft:item/generated'
): ItemModelNode {
  const existing = getNodeAtPath(root, path);
  if (!existing) return root;
  const copied = JSON.parse(JSON.stringify(existing)) as ItemModelNode;
  let wrapped: ItemModelNode;
  if (wrapperType === 'minecraft:condition') {
    wrapped = {
      type: 'minecraft:condition',
      property: 'minecraft:using_item',
      on_true: copied,
      on_false: { type: 'minecraft:model', model: fallbackModelRef },
    };
  } else if (wrapperType === 'minecraft:select') {
    wrapped = {
      type: 'minecraft:select',
      property: 'minecraft:custom_model_data',
      cases: [{ when: 'variant_1', model: { type: 'minecraft:model', model: fallbackModelRef } }],
      fallback: copied,
    };
  } else if (wrapperType === 'minecraft:range_dispatch') {
    wrapped = {
      type: 'minecraft:range_dispatch',
      property: 'minecraft:custom_model_data',
      scale: 1,
      entries: [{ threshold: 1, model: { type: 'minecraft:model', model: fallbackModelRef } }],
      fallback: copied,
    };
  } else {
    wrapped = {
      type: 'minecraft:composite',
      models: [copied],
    };
  }
  return setNodeAtPath(root, path, wrapped);
}

export interface ItemSimulationState {
  customModelDataString: string;
  customModelDataFloat: number;
  customModelDataFlag: boolean;
  damagePercent: number; // 0..100
  count: number;
  usingItem: boolean;
  broken: boolean;
  damaged: boolean;
  fishingRodCast: boolean;
  selected: boolean;
  carried: boolean;
  hasComponent: boolean;
  displayContext: string;
  mainHand: string;
  chargeType: string;
  trimMaterial: string;
  pullProgress: number; // 0..1
  timeOfDay: number; // 0..1
}

export const DEFAULT_SIMULATION_STATE: ItemSimulationState = {
  customModelDataString: '',
  customModelDataFloat: 0,
  customModelDataFlag: false,
  damagePercent: 0,
  count: 1,
  usingItem: false,
  broken: false,
  damaged: false,
  fishingRodCast: false,
  selected: true,
  carried: false,
  hasComponent: false,
  displayContext: 'gui',
  mainHand: 'right',
  chargeType: 'none',
  trimMaterial: '',
  pullProgress: 0,
  timeOfDay: 0.25,
};

function readSelectProperty(prop: string | undefined, sim: ItemSimulationState): string {
  const p = (prop ?? '').replace(/^minecraft:/, '');
  if (p === 'custom_model_data') return sim.customModelDataString;
  if (p === 'display_context') return sim.displayContext;
  if (p === 'main_hand') return sim.mainHand;
  if (p === 'charge_type') return sim.chargeType;
  if (p === 'trim_material') return sim.trimMaterial;
  if (p === 'component') return sim.customModelDataString;
  return '';
}

function readRangeProperty(node: ItemModelNode, sim: ItemSimulationState): number {
  const p = (node.property ?? '').replace(/^minecraft:/, '');
  let base = 0;
  if (p === 'custom_model_data') base = sim.customModelDataFloat;
  else if (p === 'damage') base = node.normalize === false ? Math.round((sim.damagePercent / 100) * 1561) : sim.damagePercent / 100;
  else if (p === 'count') base = sim.count;
  else if (p === 'use_duration' || p === 'crossbow/pull') base = sim.pullProgress;
  else if (p === 'time' || p === 'compass') base = sim.timeOfDay;
  const scale = typeof node.scale === 'number' && Number.isFinite(node.scale) ? node.scale : 1;
  return base * scale;
}

function readConditionProperty(prop: string | undefined, sim: ItemSimulationState): boolean {
  const p = (prop ?? '').replace(/^minecraft:/, '');
  if (p === 'using_item') return sim.usingItem;
  if (p === 'broken') return sim.broken;
  if (p === 'damaged') return sim.damaged || sim.damagePercent > 0;
  if (p === 'fishing_rod/cast') return sim.fishingRodCast;
  if (p === 'selected') return sim.selected;
  if (p === 'carried') return sim.carried;
  if (p === 'has_component') return sim.hasComponent;
  if (p === 'custom_model_data') return sim.customModelDataFlag;
  return false;
}

export function evaluateItemModelTree(
  root: ItemModelNode | undefined,
  sim: ItemSimulationState
): { resolvedModels: string[]; activePaths: Set<string> } {
  const resolvedModels: string[] = [];
  const activePaths = new Set<string>();

  const walk = (node: ItemModelNode | undefined, path: NodePath) => {
    if (!node || typeof node !== 'object') return;
    activePaths.add(serializeNodePath(path));
    const t = normType(node.type);

    if (t === 'model') {
      if (typeof node.model === 'string' && node.model.trim()) resolvedModels.push(node.model);
      return;
    }
    if (t === 'special') {
      if (typeof node.base === 'string' && node.base.trim()) resolvedModels.push(node.base);
      return;
    }
    if (t === 'empty') {
      return;
    }
    if (t === 'condition') {
      const matched = readConditionProperty(node.property, sim);
      if (matched) walk(node.on_true, [...path, 'on_true']);
      else walk(node.on_false, [...path, 'on_false']);
      return;
    }
    if (t === 'select') {
      const val = readSelectProperty(node.property, sim);
      const cases = Array.isArray(node.cases) ? node.cases : [];
      const matchIdx = cases.findIndex((c) => {
        if (Array.isArray(c.when)) return c.when.map(String).includes(val);
        return c.when !== undefined && String(c.when) === val;
      });
      if (matchIdx >= 0) {
        walk(cases[matchIdx].model, [...path, 'cases', matchIdx, 'model']);
      } else {
        walk(node.fallback, [...path, 'fallback']);
      }
      return;
    }
    if (t === 'range_dispatch') {
      const val = readRangeProperty(node, sim);
      const entries = Array.isArray(node.entries) ? node.entries : [];
      let bestIdx = -1;
      let bestThreshold = -Infinity;
      entries.forEach((entry, idx) => {
        const th = typeof entry.threshold === 'number' ? entry.threshold : 0;
        if (val >= th && th >= bestThreshold) {
          bestThreshold = th;
          bestIdx = idx;
        }
      });
      if (bestIdx >= 0) {
        walk(entries[bestIdx].model, [...path, 'entries', bestIdx, 'model']);
      } else {
        walk(node.fallback, [...path, 'fallback']);
      }
      return;
    }
    if (t === 'composite') {
      const models = Array.isArray(node.models) ? node.models : [];
      models.forEach((child, idx) => walk(child, [...path, 'models', idx]));
      return;
    }
    if (typeof node.model === 'string' && node.model.trim()) {
      resolvedModels.push(node.model);
    }
  };

  walk(root, []);
  return { resolvedModels, activePaths };
}

export function evaluateLegacyOverrides(
  overrides: LegacyModelOverride[],
  baseModelRef: string,
  sim: ItemSimulationState
): { resolvedModel: string; activeIndex: number } {
  let activeIndex = -1;
  let resolvedModel = baseModelRef;
  overrides.forEach((ov, idx) => {
    const pred = ov.predicate ?? {};
    const keys = Object.keys(pred);
    if (keys.length === 0) return;
    const matches = keys.every((k) => {
      const target = pred[k];
      if (k === 'custom_model_data') return sim.customModelDataFloat >= target && target > 0;
      if (k === 'damage') return sim.damagePercent / 100 >= target;
      if (k === 'damaged') return (sim.damaged || sim.damagePercent > 0 ? 1 : 0) >= target;
      if (k === 'pulling') return (sim.usingItem ? 1 : 0) >= target;
      if (k === 'pull') return sim.pullProgress >= target;
      return false;
    });
    if (matches) {
      activeIndex = idx;
      resolvedModel = ov.model;
    }
  });
  return { resolvedModel, activeIndex };
}

export interface GiveCommandHints {
  cmdString?: string;
  cmdFloat?: number;
  cmdFlag?: boolean;
  damage?: number;
  customName?: string;
}

export function extractItemIdFromPath(assetPath: string): string {
  const file = assetPath.replace(/\\/g, '/').split('/').pop() ?? assetPath;
  return file.replace(/\.json$/i, '') || 'diamond_sword';
}

export function deriveRuleCommandHints(
  root: ItemModelNode | undefined,
  selectedPath: NodePath,
  sim: ItemSimulationState
): GiveCommandHints {
  const hints: GiveCommandHints = {};
  if (root) {
    let cur: unknown = root;
    for (let i = 0; i < selectedPath.length; i++) {
      if (!cur || typeof cur !== 'object') break;
      const node = cur as ItemModelNode;
      const t = normType(node.type);
      const prop = (node.property ?? '').replace(/^minecraft:/, '');
      const seg = selectedPath[i];

      if (t === 'select' && seg === 'cases' && typeof selectedPath[i + 1] === 'number') {
        const c = node.cases?.[selectedPath[i + 1] as number];
        const firstWhen = Array.isArray(c?.when) ? String(c.when[0] ?? '') : c?.when !== undefined ? String(c.when) : '';
        if (firstWhen) {
          if (prop === 'custom_model_data') hints.cmdString = firstWhen;
          else if (prop === 'component') hints.customName = firstWhen;
        }
      } else if (t === 'range_dispatch' && seg === 'entries' && typeof selectedPath[i + 1] === 'number') {
        const entry = node.entries?.[selectedPath[i + 1] as number];
        const th = typeof entry?.threshold === 'number' ? entry.threshold : undefined;
        if (th !== undefined) {
          if (prop === 'custom_model_data') hints.cmdFloat = th;
          else if (prop === 'damage') hints.damage = node.normalize === false ? Math.round(th) : Math.round(th * 1561);
        }
      } else if (t === 'condition' && seg === 'on_true') {
        if (prop === 'custom_model_data') hints.cmdFlag = true;
        else if (prop === 'damaged') hints.damage = 100;
      }

      cur = (cur as Record<string | number, unknown>)[seg];
    }
  }

  // Fallback to non-default simulator values if the selected path didn't yield rule hints
  if (!hints.cmdString && sim.customModelDataString.trim()) hints.cmdString = sim.customModelDataString.trim();
  if (hints.cmdFloat === undefined && sim.customModelDataFloat !== 0) hints.cmdFloat = sim.customModelDataFloat;
  if (hints.cmdFlag === undefined && sim.customModelDataFlag) hints.cmdFlag = true;
  if (hints.damage === undefined && sim.damagePercent > 0) hints.damage = Math.round((sim.damagePercent / 100) * 1561);
  return hints;
}

export function generateGiveCommand(
  itemId: string,
  packFormat: number,
  hints: GiveCommandHints
): string {
  const cleanId = itemId.replace(/^minecraft:/, '');
  if (packFormat >= 46) {
    const parts: string[] = [];
    const cmdParts: string[] = [];
    if (hints.cmdString) cmdParts.push(`strings:[${JSON.stringify(hints.cmdString)}]`);
    if (hints.cmdFloat !== undefined) cmdParts.push(`floats:[${hints.cmdFloat}]`);
    if (hints.cmdFlag) cmdParts.push(`flags:[true]`);
    if (cmdParts.length > 0) parts.push(`minecraft:custom_model_data={${cmdParts.join(',')}}`);
    if (hints.damage !== undefined && hints.damage > 0) parts.push(`minecraft:damage=${hints.damage}`);
    if (hints.customName) parts.push(`minecraft:custom_name='${JSON.stringify(hints.customName)}'`);
    return parts.length > 0
      ? `/give @p minecraft:${cleanId}[${parts.join(',')}]`
      : `/give @p minecraft:${cleanId}`;
  }
  if (packFormat >= 32) {
    const parts: string[] = [];
    if (hints.cmdFloat !== undefined) parts.push(`minecraft:custom_model_data=${Math.round(hints.cmdFloat)}`);
    if (hints.damage !== undefined && hints.damage > 0) parts.push(`minecraft:damage=${hints.damage}`);
    return parts.length > 0
      ? `/give @p minecraft:${cleanId}[${parts.join(',')}]`
      : `/give @p minecraft:${cleanId}`;
  }
  const nbt: string[] = [];
  if (hints.cmdFloat !== undefined) nbt.push(`CustomModelData:${Math.round(hints.cmdFloat)}`);
  if (hints.damage !== undefined && hints.damage > 0) nbt.push(`Damage:${hints.damage}`);
  return nbt.length > 0
    ? `/give @p minecraft:${cleanId}{${nbt.join(',')}}`
    : `/give @p minecraft:${cleanId}`;
}

export function convertLegacyOverridesToItemDef(
  overrides: LegacyModelOverride[],
  baseModelRef: string
): ItemDefinitionJson {
  const cmdEntries = overrides
    .filter((o) => o.predicate && o.predicate.custom_model_data !== undefined)
    .map((o) => ({
      threshold: o.predicate.custom_model_data,
      model: { type: 'minecraft:model', model: o.model } as ItemModelNode,
    }))
    .sort((a, b) => a.threshold - b.threshold);

  if (cmdEntries.length > 0) {
    return {
      model: {
        type: 'minecraft:range_dispatch',
        property: 'minecraft:custom_model_data',
        entries: cmdEntries,
        fallback: { type: 'minecraft:model', model: baseModelRef },
      },
    };
  }

  const dmgEntries = overrides
    .filter((o) => o.predicate && o.predicate.damage !== undefined)
    .map((o) => ({
      threshold: o.predicate.damage,
      model: { type: 'minecraft:model', model: o.model } as ItemModelNode,
    }))
    .sort((a, b) => a.threshold - b.threshold);

  if (dmgEntries.length > 0) {
    return {
      model: {
        type: 'minecraft:range_dispatch',
        property: 'minecraft:damage',
        entries: dmgEntries,
        fallback: { type: 'minecraft:model', model: baseModelRef },
      },
    };
  }

  const pullEntries = overrides
    .filter((o) => o.predicate && o.predicate.pull !== undefined)
    .map((o) => ({
      threshold: o.predicate.pull,
      model: { type: 'minecraft:model', model: o.model } as ItemModelNode,
    }))
    .sort((a, b) => a.threshold - b.threshold);

  const pullingEntry = overrides.find((o) => o.predicate && o.predicate.pulling !== undefined);
  if (pullingEntry || pullEntries.length > 0) {
    const onTrue: ItemModelNode =
      pullEntries.length > 0
        ? {
            type: 'minecraft:range_dispatch',
            property: 'minecraft:use_duration',
            entries: pullEntries,
            fallback: pullingEntry
              ? { type: 'minecraft:model', model: pullingEntry.model }
              : { type: 'minecraft:model', model: baseModelRef },
          }
        : { type: 'minecraft:model', model: pullingEntry!.model };
    return {
      model: {
        type: 'minecraft:condition',
        property: 'minecraft:using_item',
        on_true: onTrue,
        on_false: { type: 'minecraft:model', model: baseModelRef },
      },
    };
  }

  return {
    model: { type: 'minecraft:model', model: baseModelRef },
  };
}

function modelRefToAssetPath(ref: string): string {
  const clean = ref.replace(/^minecraft:/, '').replace(/^\/+/, '');
  return `assets/minecraft/models/${clean.endsWith('.json') ? clean : `${clean}.json`}`.toLowerCase();
}

const VALID_ITEM_DEF_TYPES = new Set([
  'model',
  'condition',
  'select',
  'range_dispatch',
  'composite',
  'special',
  'empty',
  'bundle/selected_item',
]);

export function validateItemDefinitionJson(
  assetPath: string,
  rawJson: string,
  knownModelPaths: Set<string>
): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  let parsed: ItemDefinitionJson;
  try {
    parsed = JSON.parse(rawJson) as ItemDefinitionJson;
  } catch {
    return issues; // Syntax errors are already caught by validateJsonText
  }

  if (!parsed || typeof parsed !== 'object' || !parsed.model || typeof parsed.model !== 'object') {
    issues.push({
      id: `itemdef-root:${assetPath}`,
      path: assetPath,
      severity: 'error',
      code: 'invalid-json',
      message: 'Item definition is missing required root "model" object.',
    });
    return issues;
  }

  const checkNode = (node: ItemModelNode | undefined, label: string) => {
    if (!node || typeof node !== 'object') return;
    const t = (node.type ?? '').replace(/^minecraft:/, '');
    if (!t || !VALID_ITEM_DEF_TYPES.has(t)) {
      issues.push({
        id: `itemdef-type:${assetPath}:${label}`,
        path: assetPath,
        severity: 'error',
        code: 'invalid-json',
        message: `Unrecognized item model node type "${node.type ?? '(missing)'}" at ${label}.`,
      });
      return;
    }

    if (t === 'model' && typeof node.model === 'string' && node.model.trim()) {
      const target = modelRefToAssetPath(node.model);
      if (knownModelPaths.size > 0 && !knownModelPaths.has(target)) {
        issues.push({
          id: `itemdef-ref:${assetPath}:${node.model}`,
          path: assetPath,
          severity: 'warning',
          code: 'missing-model',
          message: `Referenced model "${node.model}" not found in pack or loaded JAR.`,
        });
      }
    }
    if (t === 'special' && typeof node.base === 'string' && node.base.trim()) {
      const target = modelRefToAssetPath(node.base);
      if (knownModelPaths.size > 0 && !knownModelPaths.has(target)) {
        issues.push({
          id: `itemdef-ref:${assetPath}:${node.base}`,
          path: assetPath,
          severity: 'warning',
          code: 'missing-model',
          message: `Referenced base model "${node.base}" not found in pack or loaded JAR.`,
        });
      }
    }
    if (t === 'condition') {
      checkNode(node.on_true, `${label}.on_true`);
      checkNode(node.on_false, `${label}.on_false`);
    } else if (t === 'select') {
      node.cases?.forEach((c, i) => checkNode(c.model, `${label}.cases[${i}]`));
      checkNode(node.fallback, `${label}.fallback`);
    } else if (t === 'range_dispatch') {
      node.entries?.forEach((e, i) => checkNode(e.model, `${label}.entries[${i}]`));
      checkNode(node.fallback, `${label}.fallback`);
    } else if (t === 'composite') {
      node.models?.forEach((m, i) => checkNode(m, `${label}.models[${i}]`));
    }
  };

  checkNode(parsed.model, 'root');
  return issues;
}
