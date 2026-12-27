import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  LAYOUT_STORAGE_KEY,
  MAX_BOTTOM_HEIGHT,
  MAX_LEFT_WIDTH,
  MAX_RIGHT_WIDTH,
  MIN_BOTTOM_HEIGHT,
  MIN_LEFT_WIDTH,
  MIN_RIGHT_WIDTH,
  createPresetLayout,
  movePanelToZoneReducer,
  popOutPanelReducer,
  redockPanelReducer,
  sanitizeWorkspaceLayout,
  stackPanelAsTabReducer,
  unstackPanelReducer,
  type DockPanelId,
  type DockZone,
  type FloatRect,
  type WorkspaceLayoutState,
  type WorkspacePresetId,
} from '../core/workspaceLayout';

interface WorkspaceLayoutContextValue {
  layout: WorkspaceLayoutState;
  mountedPanels: Set<DockPanelId>;
  panelTitles: Record<DockPanelId, string>;
  panelBadges: Partial<Record<DockPanelId, number>>;
  setPanelBadge: (id: DockPanelId, count: number) => void;
  isPanelVisible: (id: DockPanelId) => boolean;
  togglePanelVisible: (id: DockPanelId) => void;
  focusPanel: (id: DockPanelId) => void;
  draggingPanelId: DockPanelId | null;
  setDraggingPanelId: (id: DockPanelId | null) => void;
  registerPanel: (id: DockPanelId, title: string) => void;
  unregisterPanel: (id: DockPanelId) => void;
  getPortalSlot: (id: DockPanelId) => HTMLElement | null;
  setPortalSlot: (id: DockPanelId, el: HTMLElement | null) => void;
  slotVersion: number;
  setLeftWidth: (w: number) => void;
  setRightWidth: (w: number) => void;
  setBottomHeight: (h: number) => void;
  setPanelWeight: (id: DockPanelId, weight: number) => void;
  movePanelToZone: (id: DockPanelId, zone: DockZone, targetOrder?: number) => void;
  stackPanelAsTab: (dragId: DockPanelId, targetId: DockPanelId) => void;
  unstackPanel: (id: DockPanelId) => void;
  toggleCollapse: (id: DockPanelId) => void;
  popOutPanel: (id: DockPanelId) => void;
  redockPanel: (id: DockPanelId) => void;
  updateFloatRect: (id: DockPanelId, rect: FloatRect) => void;
  bringToFront: (id: DockPanelId) => void;
  setActiveTab: (groupId: string, panelId: DockPanelId) => void;
  applyPreset: (preset: WorkspacePresetId) => void;
  resetLayout: () => void;
}

const DEFAULT_TITLES: Record<DockPanelId, string> = {
  explorer: 'Asset Explorer',
  'media-bin': 'Media Bin',
  color: 'Color',
  layers: 'Layers',
  preview3d: '3D Preview',
  'fx-rack': 'FX Rack',
  'noise-cleanup': 'Noise Cleanup',
  'item-preview3d': 'Resolved 3D Preview',
  'model-inspector': 'Model Inspector',
  'related-files': 'Related Files',
};

const WorkspaceLayoutContext = createContext<WorkspaceLayoutContextValue | null>(null);

function loadInitialLayout(): WorkspaceLayoutState {
  if (typeof window === 'undefined') return createPresetLayout('default');
  try {
    const raw = window.localStorage.getItem(LAYOUT_STORAGE_KEY);
    if (!raw) return createPresetLayout('default');
    return sanitizeWorkspaceLayout(JSON.parse(raw));
  } catch {
    return createPresetLayout('default');
  }
}

export const WorkspaceLayoutProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [layout, setLayout] = useState<WorkspaceLayoutState>(loadInitialLayout);
  const [mountedPanels, setMountedPanels] = useState<Set<DockPanelId>>(() => new Set());
  const [panelTitles, setPanelTitles] = useState<Record<DockPanelId, string>>(DEFAULT_TITLES);
  const [panelBadges, setPanelBadges] = useState<Partial<Record<DockPanelId, number>>>({});
  const [draggingPanelId, setDraggingPanelId] = useState<DockPanelId | null>(null);
  const [slotVersion, setSlotVersion] = useState(0);
  const slotsRef = useRef<Map<DockPanelId, HTMLElement>>(new Map());

  // Persist layout changes to localStorage
  useEffect(() => {
    try {
      window.localStorage.setItem(LAYOUT_STORAGE_KEY, JSON.stringify(layout));
    } catch {
      // ignore storage quota errors
    }
  }, [layout]);

  const registerPanel = useCallback((id: DockPanelId, title: string) => {
    setMountedPanels((prev) => {
      if (prev.has(id)) return prev;
      const next = new Set(prev);
      next.add(id);
      return next;
    });
    setPanelTitles((prev) => (prev[id] === title ? prev : { ...prev, [id]: title }));
  }, []);

  const unregisterPanel = useCallback((id: DockPanelId) => {
    setMountedPanels((prev) => {
      if (!prev.has(id)) return prev;
      const next = new Set(prev);
      next.delete(id);
      return next;
    });
    slotsRef.current.delete(id);
  }, []);

  const setPortalSlot = useCallback((id: DockPanelId, el: HTMLElement | null) => {
    const cur = slotsRef.current.get(id) ?? null;
    if (cur === el) return;
    if (el) slotsRef.current.set(id, el);
    else slotsRef.current.delete(id);
    setSlotVersion((v) => v + 1);
  }, []);

  const getPortalSlot = useCallback((id: DockPanelId): HTMLElement | null => {
    return slotsRef.current.get(id) ?? null;
  }, []);

  const setLeftWidth = useCallback((w: number) => {
    setLayout((prev) => ({
      ...prev,
      leftWidth: Math.max(MIN_LEFT_WIDTH, Math.min(MAX_LEFT_WIDTH, Math.round(w))),
    }));
  }, []);

  const setRightWidth = useCallback((w: number) => {
    setLayout((prev) => ({
      ...prev,
      rightWidth: Math.max(MIN_RIGHT_WIDTH, Math.min(MAX_RIGHT_WIDTH, Math.round(w))),
    }));
  }, []);

  const setBottomHeight = useCallback((h: number) => {
    setLayout((prev) => ({
      ...prev,
      bottomHeight: Math.max(MIN_BOTTOM_HEIGHT, Math.min(MAX_BOTTOM_HEIGHT, Math.round(h))),
    }));
  }, []);

  const setPanelWeight = useCallback((id: DockPanelId, weight: number) => {
    setLayout((prev) => ({
      ...prev,
      panels: {
        ...prev.panels,
        [id]: { ...prev.panels[id], weight: Math.max(0.4, Math.min(4, weight)) },
      },
    }));
  }, []);

  const movePanelToZone = useCallback((id: DockPanelId, zone: DockZone, targetOrder?: number) => {
    setLayout((prev) => movePanelToZoneReducer(prev, id, zone, targetOrder));
  }, []);

  const stackPanelAsTab = useCallback((dragId: DockPanelId, targetId: DockPanelId) => {
    setLayout((prev) => stackPanelAsTabReducer(prev, dragId, targetId));
  }, []);

  const unstackPanel = useCallback((id: DockPanelId) => {
    setLayout((prev) => unstackPanelReducer(prev, id));
  }, []);

  const toggleCollapse = useCallback((id: DockPanelId) => {
    setLayout((prev) => ({
      ...prev,
      panels: {
        ...prev.panels,
        [id]: { ...prev.panels[id], collapsed: !prev.panels[id].collapsed },
      },
    }));
  }, []);

  const popOutPanel = useCallback((id: DockPanelId) => {
    setLayout((prev) => popOutPanelReducer(prev, id));
  }, []);

  const redockPanel = useCallback((id: DockPanelId) => {
    setLayout((prev) => redockPanelReducer(prev, id));
  }, []);

  const updateFloatRect = useCallback((id: DockPanelId, rect: FloatRect) => {
    setLayout((prev) => ({
      ...prev,
      panels: {
        ...prev.panels,
        [id]: {
          ...prev.panels[id],
          floatRect: {
            x: Math.max(0, Math.min(window.innerWidth - 140, Math.round(rect.x))),
            y: Math.max(28, Math.min(window.innerHeight - 60, Math.round(rect.y))),
            w: Math.max(220, Math.min(window.innerWidth - 40, Math.round(rect.w))),
            h: Math.max(150, Math.min(window.innerHeight - 60, Math.round(rect.h))),
          },
        },
      },
    }));
  }, []);

  const bringToFront = useCallback((id: DockPanelId) => {
    setLayout((prev) => ({
      ...prev,
      zOrder: [...prev.zOrder.filter((p) => p !== id), id],
    }));
  }, []);

  const setActiveTab = useCallback((groupId: string, panelId: DockPanelId) => {
    setLayout((prev) => ({
      ...prev,
      activeTabByGroup: { ...prev.activeTabByGroup, [groupId]: panelId },
    }));
  }, []);

  const applyPreset = useCallback((preset: WorkspacePresetId) => {
    setLayout(createPresetLayout(preset));
  }, []);

  const setPanelBadge = useCallback((id: DockPanelId, count: number) => {
    setPanelBadges((prev) => {
      const normalized = count > 0 ? Math.round(count) : 0;
      if ((prev[id] ?? 0) === normalized) return prev;
      return { ...prev, [id]: normalized };
    });
  }, []);

  const isPanelVisible = useCallback(
    (id: DockPanelId) => !layout.hiddenPanels.includes(id),
    [layout.hiddenPanels]
  );

  const togglePanelVisible = useCallback((id: DockPanelId) => {
    setLayout((prev) => {
      const isHidden = prev.hiddenPanels.includes(id);
      if (isHidden) {
        const cfg = prev.panels[id];
        return {
          ...prev,
          hiddenPanels: prev.hiddenPanels.filter((p) => p !== id),
          panels: {
            ...prev.panels,
            [id]: { ...cfg, collapsed: false },
          },
          activeTabByGroup: cfg.tabGroup
            ? { ...prev.activeTabByGroup, [cfg.tabGroup]: id }
            : prev.activeTabByGroup,
          zOrder:
            cfg.zone === 'floating'
              ? [...prev.zOrder.filter((p) => p !== id), id]
              : prev.zOrder,
        };
      }
      return {
        ...prev,
        hiddenPanels: [...prev.hiddenPanels, id],
      };
    });
  }, []);

  const focusPanel = useCallback((id: DockPanelId) => {
    setLayout((prev) => {
      const cfg = prev.panels[id];
      return {
        ...prev,
        hiddenPanels: prev.hiddenPanels.filter((p) => p !== id),
        panels: {
          ...prev.panels,
          [id]: { ...cfg, collapsed: false },
        },
        activeTabByGroup: cfg.tabGroup
          ? { ...prev.activeTabByGroup, [cfg.tabGroup]: id }
          : prev.activeTabByGroup,
        zOrder:
          cfg.zone === 'floating'
            ? [...prev.zOrder.filter((p) => p !== id), id]
            : prev.zOrder,
      };
    });
  }, []);

  const resetLayout = useCallback(() => {
    setLayout(createPresetLayout('default'));
  }, []);

  const value = useMemo<WorkspaceLayoutContextValue>(
    () => ({
      layout,
      mountedPanels,
      panelTitles,
      panelBadges,
      setPanelBadge,
      isPanelVisible,
      togglePanelVisible,
      focusPanel,
      draggingPanelId,
      setDraggingPanelId,
      registerPanel,
      unregisterPanel,
      getPortalSlot,
      setPortalSlot,
      slotVersion,
      setLeftWidth,
      setRightWidth,
      setBottomHeight,
      setPanelWeight,
      movePanelToZone,
      stackPanelAsTab,
      unstackPanel,
      toggleCollapse,
      popOutPanel,
      redockPanel,
      updateFloatRect,
      bringToFront,
      setActiveTab,
      applyPreset,
      resetLayout,
    }),
    [
      layout,
      mountedPanels,
      panelTitles,
      panelBadges,
      setPanelBadge,
      isPanelVisible,
      togglePanelVisible,
      focusPanel,
      draggingPanelId,
      registerPanel,
      unregisterPanel,
      getPortalSlot,
      setPortalSlot,
      slotVersion,
      setLeftWidth,
      setRightWidth,
      setBottomHeight,
      setPanelWeight,
      movePanelToZone,
      stackPanelAsTab,
      unstackPanel,
      toggleCollapse,
      popOutPanel,
      redockPanel,
      updateFloatRect,
      bringToFront,
      setActiveTab,
      applyPreset,
      resetLayout,
    ]
  );

  return (
    <WorkspaceLayoutContext.Provider value={value}>
      {children}
    </WorkspaceLayoutContext.Provider>
  );
};

export function useWorkspaceLayout(): WorkspaceLayoutContextValue {
  const ctx = useContext(WorkspaceLayoutContext);
  if (!ctx) throw new Error('useWorkspaceLayout must be used inside WorkspaceLayoutProvider');
  return ctx;
}
