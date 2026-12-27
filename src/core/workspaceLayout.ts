export type DockPanelId =
  | 'explorer'
  | 'media-bin'
  | 'color'
  | 'layers'
  | 'preview3d'
  | 'fx-rack'
  | 'noise-cleanup'
  | 'item-preview3d'
  | 'model-inspector'
  | 'related-files';

export type DockZone = 'left' | 'right' | 'bottom' | 'floating';

export type WorkspacePresetId = 'default' | 'wide-canvas' | '3d-focus';

export interface FloatRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface DockPanelLayout {
  zone: DockZone;
  order: number;
  collapsed: boolean;
  tabGroup: string | null;
  weight: number;
  floatRect: FloatRect;
  /** Remembered non-floating zone for 1-click Re-dock */
  lastDockedZone: Exclude<DockZone, 'floating'>;
}

export interface WorkspaceLayoutState {
  leftWidth: number;
  rightWidth: number;
  bottomHeight: number;
  panels: Record<DockPanelId, DockPanelLayout>;
  activeTabByGroup: Record<string, DockPanelId>;
  hiddenPanels: DockPanelId[];
  zOrder: DockPanelId[];
}

export const LAYOUT_STORAGE_KEY = 'packitup:workspace-layout:v1';

export const MIN_LEFT_WIDTH = 220;
export const MAX_LEFT_WIDTH = 720;
export const MIN_RIGHT_WIDTH = 268; // Guarantees `Opacity` label never truncates
export const MAX_RIGHT_WIDTH = 760;
export const MIN_BOTTOM_HEIGHT = 180;
export const MAX_BOTTOM_HEIGHT = 640;

export const ALL_DOCK_PANEL_IDS: DockPanelId[] = [
  'explorer',
  'media-bin',
  'color',
  'layers',
  'preview3d',
  'fx-rack',
  'noise-cleanup',
  'item-preview3d',
  'model-inspector',
  'related-files',
];

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : Math.round(v);
}

export function createPresetLayout(preset: WorkspacePresetId): WorkspaceLayoutState {
  const mediaBinDefault: DockPanelLayout = {
    zone: 'left',
    order: 1,
    collapsed: false,
    tabGroup: 'left-nav',
    weight: 1,
    floatRect: { x: 110, y: 110, w: 320, h: 500 },
    lastDockedZone: 'left',
  };

  if (preset === 'wide-canvas') {
    return {
      leftWidth: 248,
      rightWidth: 312,
      bottomHeight: 240,
      panels: {
        explorer: {
          zone: 'left',
          order: 0,
          collapsed: false,
          tabGroup: 'left-nav',
          weight: 1,
          floatRect: { x: 80, y: 80, w: 300, h: 460 },
          lastDockedZone: 'left',
        },
        'media-bin': mediaBinDefault,
        color: {
          zone: 'right',
          order: 0,
          collapsed: false,
          tabGroup: 'right-stack',
          weight: 1,
          floatRect: { x: 760, y: 80, w: 290, h: 360 },
          lastDockedZone: 'right',
        },
        layers: {
          zone: 'right',
          order: 1,
          collapsed: false,
          tabGroup: 'right-stack',
          weight: 1,
          floatRect: { x: 780, y: 120, w: 290, h: 320 },
          lastDockedZone: 'right',
        },
        preview3d: {
          zone: 'right',
          order: 2,
          collapsed: false,
          tabGroup: 'right-stack',
          weight: 1,
          floatRect: { x: 640, y: 140, w: 420, h: 340 },
          lastDockedZone: 'right',
        },
        'fx-rack': {
          zone: 'bottom',
          order: 0,
          collapsed: false,
          tabGroup: null,
          weight: 1,
          floatRect: { x: 400, y: 380, w: 540, h: 240 },
          lastDockedZone: 'bottom',
        },
        'noise-cleanup': {
          zone: 'bottom',
          order: 1,
          collapsed: false,
          tabGroup: null,
          weight: 1,
          floatRect: { x: 440, y: 360, w: 520, h: 240 },
          lastDockedZone: 'bottom',
        },
        'item-preview3d': {
          zone: 'right',
          order: 3,
          collapsed: false,
          tabGroup: null,
          weight: 1.35,
          floatRect: { x: 640, y: 120, w: 420, h: 360 },
          lastDockedZone: 'right',
        },
        'model-inspector': {
          zone: 'right',
          order: 4,
          collapsed: false,
          tabGroup: null,
          weight: 1.4,
          floatRect: { x: 700, y: 100, w: 320, h: 460 },
          lastDockedZone: 'right',
        },
        'related-files': {
          zone: 'right',
          order: 5,
          collapsed: false,
          tabGroup: null,
          weight: 0.9,
          floatRect: { x: 720, y: 380, w: 310, h: 300 },
          lastDockedZone: 'right',
        },
      },
      activeTabByGroup: { 'left-nav': 'explorer', 'right-stack': 'color' },
      hiddenPanels: [],
      zOrder: [...ALL_DOCK_PANEL_IDS],
    };
  }

  if (preset === '3d-focus') {
    return {
      leftWidth: 236,
      rightWidth: 460,
      bottomHeight: 230,
      panels: {
        explorer: {
          zone: 'left',
          order: 0,
          collapsed: false,
          tabGroup: 'left-nav',
          weight: 1,
          floatRect: { x: 80, y: 80, w: 300, h: 460 },
          lastDockedZone: 'left',
        },
        'media-bin': mediaBinDefault,
        color: {
          zone: 'bottom',
          order: 0,
          collapsed: false,
          tabGroup: null,
          weight: 1,
          floatRect: { x: 760, y: 80, w: 290, h: 360 },
          lastDockedZone: 'right',
        },
        layers: {
          zone: 'bottom',
          order: 1,
          collapsed: false,
          tabGroup: null,
          weight: 1,
          floatRect: { x: 780, y: 120, w: 290, h: 320 },
          lastDockedZone: 'right',
        },
        preview3d: {
          zone: 'right',
          order: 0,
          collapsed: false,
          tabGroup: null,
          weight: 1,
          floatRect: { x: 560, y: 100, w: 460, h: 380 },
          lastDockedZone: 'right',
        },
        'fx-rack': {
          zone: 'bottom',
          order: 2,
          collapsed: false,
          tabGroup: null,
          weight: 1,
          floatRect: { x: 400, y: 380, w: 540, h: 240 },
          lastDockedZone: 'bottom',
        },
        'noise-cleanup': {
          zone: 'bottom',
          order: 3,
          collapsed: false,
          tabGroup: null,
          weight: 1,
          floatRect: { x: 440, y: 360, w: 520, h: 240 },
          lastDockedZone: 'bottom',
        },
        'item-preview3d': {
          zone: 'right',
          order: 1,
          collapsed: false,
          tabGroup: null,
          weight: 1.5,
          floatRect: { x: 640, y: 120, w: 440, h: 380 },
          lastDockedZone: 'right',
        },
        'model-inspector': {
          zone: 'right',
          order: 2,
          collapsed: false,
          tabGroup: null,
          weight: 1.3,
          floatRect: { x: 700, y: 100, w: 320, h: 460 },
          lastDockedZone: 'right',
        },
        'related-files': {
          zone: 'right',
          order: 3,
          collapsed: false,
          tabGroup: null,
          weight: 0.85,
          floatRect: { x: 720, y: 380, w: 310, h: 300 },
          lastDockedZone: 'right',
        },
      },
      activeTabByGroup: { 'left-nav': 'explorer' },
      hiddenPanels: [],
      zOrder: [...ALL_DOCK_PANEL_IDS],
    };
  }

  // Default Studio preset
  return {
    leftWidth: 280,
    rightWidth: 304,
    bottomHeight: 265,
    panels: {
      explorer: {
        zone: 'left',
        order: 0,
        collapsed: false,
        tabGroup: 'left-nav',
        weight: 1,
        floatRect: { x: 80, y: 80, w: 300, h: 460 },
        lastDockedZone: 'left',
      },
      'media-bin': mediaBinDefault,
      color: {
        zone: 'right',
        order: 0,
        collapsed: false,
        tabGroup: null,
        weight: 1.25,
        floatRect: { x: 760, y: 80, w: 290, h: 370 },
        lastDockedZone: 'right',
      },
      layers: {
        zone: 'right',
        order: 1,
        collapsed: false,
        tabGroup: null,
        weight: 1,
        floatRect: { x: 780, y: 140, w: 290, h: 320 },
        lastDockedZone: 'right',
      },
      preview3d: {
        zone: 'bottom',
        order: 0,
        collapsed: false,
        tabGroup: null,
        weight: 1,
        floatRect: { x: 520, y: 120, w: 460, h: 360 },
        lastDockedZone: 'bottom',
      },
      'fx-rack': {
        zone: 'bottom',
        order: 1,
        collapsed: false,
        tabGroup: null,
        weight: 1,
        floatRect: { x: 380, y: 320, w: 560, h: 250 },
        lastDockedZone: 'bottom',
      },
      'noise-cleanup': {
        zone: 'bottom',
        order: 2,
        collapsed: false,
        tabGroup: null,
        weight: 1,
        floatRect: { x: 420, y: 300, w: 520, h: 240 },
        lastDockedZone: 'bottom',
      },
      'item-preview3d': {
        zone: 'right',
        order: 0,
        collapsed: false,
        tabGroup: null,
        weight: 1.35,
        floatRect: { x: 640, y: 120, w: 420, h: 360 },
        lastDockedZone: 'right',
      },
      'model-inspector': {
        zone: 'right',
        order: 0,
        collapsed: false,
        tabGroup: null,
        weight: 1.4,
        floatRect: { x: 700, y: 100, w: 320, h: 460 },
        lastDockedZone: 'right',
      },
      'related-files': {
        zone: 'right',
        order: 3,
        collapsed: false,
        tabGroup: null,
        weight: 0.9,
        floatRect: { x: 720, y: 380, w: 310, h: 300 },
        lastDockedZone: 'right',
      },
    },
    activeTabByGroup: { 'left-nav': 'explorer' },
    hiddenPanels: [],
    zOrder: [...ALL_DOCK_PANEL_IDS],
  };
}

export function sanitizeWorkspaceLayout(raw: unknown): WorkspaceLayoutState {
  const def = createPresetLayout('default');
  if (!raw || typeof raw !== 'object') return def;
  const obj = raw as Partial<WorkspaceLayoutState>;

  const rawPanels = obj.panels && typeof obj.panels === 'object' ? obj.panels : undefined;
  const hadMediaBin = Boolean(rawPanels && Object.prototype.hasOwnProperty.call(rawPanels, 'media-bin'));

  const panels = { ...def.panels };
  if (rawPanels) {
    for (const id of ALL_DOCK_PANEL_IDS) {
      const p = rawPanels[id];
      if (!p || typeof p !== 'object') continue;
      const zone: DockZone =
        p.zone === 'left' || p.zone === 'right' || p.zone === 'bottom' || p.zone === 'floating'
          ? p.zone
          : def.panels[id].zone;
      const lastDockedZone: Exclude<DockZone, 'floating'> =
        p.lastDockedZone === 'left' || p.lastDockedZone === 'right' || p.lastDockedZone === 'bottom'
          ? p.lastDockedZone
          : def.panels[id].lastDockedZone;
      const fr = p.floatRect;
      panels[id] = {
        zone,
        order: typeof p.order === 'number' && Number.isFinite(p.order) ? p.order : def.panels[id].order,
        collapsed: Boolean(p.collapsed),
        tabGroup: typeof p.tabGroup === 'string' && p.tabGroup ? p.tabGroup : null,
        weight: typeof p.weight === 'number' && Number.isFinite(p.weight) ? Math.max(0.4, Math.min(4, p.weight)) : def.panels[id].weight,
        floatRect: {
          x: typeof fr?.x === 'number' ? clamp(fr.x, 12, 1600) : def.panels[id].floatRect.x,
          y: typeof fr?.y === 'number' ? clamp(fr.y, 32, 900) : def.panels[id].floatRect.y,
          w: typeof fr?.w === 'number' ? clamp(fr.w, 220, 900) : def.panels[id].floatRect.w,
          h: typeof fr?.h === 'number' ? clamp(fr.h, 160, 760) : def.panels[id].floatRect.h,
        },
        lastDockedZone,
      };
    }
  }

  const activeTabByGroup: Record<string, DockPanelId> =
    obj.activeTabByGroup && typeof obj.activeTabByGroup === 'object'
      ? { ...obj.activeTabByGroup }
      : { ...def.activeTabByGroup };

  // Backward-compatible migration: legacy saved layouts lacked 'media-bin'
  if (!hadMediaBin && panels.explorer.zone === 'left' && !panels.explorer.tabGroup) {
    panels.explorer = {
      ...panels.explorer,
      tabGroup: 'left-nav',
    };
    panels['media-bin'] = {
      ...def.panels['media-bin'],
      zone: 'left',
      order: panels.explorer.order + 1,
      tabGroup: 'left-nav',
    };
    if (!activeTabByGroup['left-nav']) {
      activeTabByGroup['left-nav'] = 'explorer';
    }
  }

  const hiddenPanels = Array.isArray(obj.hiddenPanels)
    ? Array.from(new Set(obj.hiddenPanels.filter((x): x is DockPanelId => ALL_DOCK_PANEL_IDS.includes(x))))
    : [];

  return {
    leftWidth: clamp(Number(obj.leftWidth) || def.leftWidth, MIN_LEFT_WIDTH, MAX_LEFT_WIDTH),
    rightWidth: clamp(Number(obj.rightWidth) || def.rightWidth, MIN_RIGHT_WIDTH, MAX_RIGHT_WIDTH),
    bottomHeight: clamp(Number(obj.bottomHeight) || def.bottomHeight, MIN_BOTTOM_HEIGHT, MAX_BOTTOM_HEIGHT),
    panels,
    activeTabByGroup,
    hiddenPanels,
    zOrder: Array.isArray(obj.zOrder)
      ? Array.from(new Set([...obj.zOrder.filter((x): x is DockPanelId => ALL_DOCK_PANEL_IDS.includes(x)), ...ALL_DOCK_PANEL_IDS]))
      : [...ALL_DOCK_PANEL_IDS],
  };
}

export function movePanelToZoneReducer(
  state: WorkspaceLayoutState,
  id: DockPanelId,
  zone: DockZone,
  targetOrder?: number
): WorkspaceLayoutState {
  const cur = state.panels[id];
  const nextPanels = { ...state.panels };
  const othersInZone = ALL_DOCK_PANEL_IDS
    .filter((pid) => pid !== id && nextPanels[pid].zone === zone)
    .sort((a, b) => nextPanels[a].order - nextPanels[b].order);

  const insertAt =
    targetOrder !== undefined
      ? Math.max(0, Math.min(othersInZone.length, targetOrder))
      : othersInZone.length;

  othersInZone.splice(insertAt, 0, id);
  othersInZone.forEach((pid, idx) => {
    nextPanels[pid] = {
      ...nextPanels[pid],
      order: idx,
    };
  });

  nextPanels[id] = {
    ...nextPanels[id],
    zone,
    tabGroup: null,
    collapsed: false,
    lastDockedZone: zone === 'floating' ? cur.lastDockedZone : zone,
  };

  return {
    ...state,
    panels: nextPanels,
    zOrder: zone === 'floating' ? [...state.zOrder.filter((p) => p !== id), id] : state.zOrder,
  };
}

export function stackPanelAsTabReducer(
  state: WorkspaceLayoutState,
  dragId: DockPanelId,
  targetId: DockPanelId
): WorkspaceLayoutState {
  if (dragId === targetId) return state;
  const target = state.panels[targetId];
  const groupId = target.tabGroup ?? `tab_${targetId}`;
  const nextPanels = { ...state.panels };
  nextPanels[targetId] = {
    ...target,
    tabGroup: groupId,
    collapsed: false,
  };
  nextPanels[dragId] = {
    ...state.panels[dragId],
    zone: target.zone,
    tabGroup: groupId,
    order: target.order + 0.5,
    collapsed: false,
    lastDockedZone: target.zone === 'floating' ? state.panels[dragId].lastDockedZone : target.zone,
  };

  // Re-normalize order integers in target zone
  const inZone = ALL_DOCK_PANEL_IDS
    .filter((pid) => nextPanels[pid].zone === target.zone)
    .sort((a, b) => nextPanels[a].order - nextPanels[b].order);
  inZone.forEach((pid, idx) => {
    nextPanels[pid] = { ...nextPanels[pid], order: idx };
  });

  return {
    ...state,
    panels: nextPanels,
    activeTabByGroup: {
      ...state.activeTabByGroup,
      [groupId]: dragId,
    },
  };
}

export function unstackPanelReducer(
  state: WorkspaceLayoutState,
  id: DockPanelId
): WorkspaceLayoutState {
  const cur = state.panels[id];
  if (!cur.tabGroup) return state;
  return movePanelToZoneReducer(state, id, cur.lastDockedZone);
}

export function popOutPanelReducer(
  state: WorkspaceLayoutState,
  id: DockPanelId
): WorkspaceLayoutState {
  const cur = state.panels[id];
  if (cur.zone === 'floating') return state;
  return {
    ...state,
    panels: {
      ...state.panels,
      [id]: {
        ...cur,
        zone: 'floating',
        tabGroup: null,
        collapsed: false,
        lastDockedZone: cur.zone,
      },
    },
    zOrder: [...state.zOrder.filter((p) => p !== id), id],
  };
}

export function redockPanelReducer(
  state: WorkspaceLayoutState,
  id: DockPanelId
): WorkspaceLayoutState {
  const cur = state.panels[id];
  return movePanelToZoneReducer(state, id, cur.lastDockedZone);
}
