import React, { useCallback, useMemo, useRef, useState } from 'react';
import type { DockPanelId, DockZone } from '../../core/workspaceLayout';
import { useWorkspaceLayout } from '../../state/WorkspaceLayoutContext';
import { PixelIcon } from '../ui/PixelIcon';

interface PanelSlotHostProps {
  panelId: DockPanelId;
  visible: boolean;
  className?: string;
}

const PanelSlotHost: React.FC<PanelSlotHostProps> = ({ panelId, visible, className = '' }) => {
  const { setPortalSlot } = useWorkspaceLayout();
  const refCb = useCallback(
    (el: HTMLDivElement | null) => {
      setPortalSlot(panelId, el);
    },
    [panelId, setPortalSlot]
  );

  return (
    <div
      ref={refCb}
      className={`min-h-0 min-w-0 flex-1 overflow-auto ${visible ? 'flex flex-col' : 'hidden'} ${className}`}
    />
  );
};

interface DockItemGroup {
  key: string;
  isTabGroup: boolean;
  groupId: string | null;
  panelIds: DockPanelId[];
  activeId: DockPanelId;
  order: number;
  weight: number;
  collapsed: boolean;
}

const GripDots: React.FC = () => (
  <span className="inline-grid grid-cols-2 gap-[2px] opacity-45 shrink-0" aria-hidden="true">
    <span className="w-[2px] h-[2px] bg-[#a1a1aa]" />
    <span className="w-[2px] h-[2px] bg-[#a1a1aa]" />
    <span className="w-[2px] h-[2px] bg-[#a1a1aa]" />
    <span className="w-[2px] h-[2px] bg-[#a1a1aa]" />
    <span className="w-[2px] h-[2px] bg-[#a1a1aa]" />
    <span className="w-[2px] h-[2px] bg-[#a1a1aa]" />
  </span>
);

interface DockZoneContainerProps {
  zone: Exclude<DockZone, 'floating'>;
  className?: string;
  style?: React.CSSProperties;
}

export const DockZoneContainer: React.FC<DockZoneContainerProps> = ({
  zone,
  className = '',
  style,
}) => {
  const {
    layout,
    mountedPanels,
    panelTitles,
    panelBadges,
    draggingPanelId,
    setDraggingPanelId,
    movePanelToZone,
    stackPanelAsTab,
    unstackPanel,
    toggleCollapse,
    popOutPanel,
    setActiveTab,
    setPanelWeight,
  } = useWorkspaceLayout();

  const [zoneHover, setZoneHover] = useState(false);
  const [dropBeforeOrder, setDropBeforeOrder] = useState<number | null>(null);
  const [tabHoverId, setTabHoverId] = useState<DockPanelId | null>(null);
  const zoneRef = useRef<HTMLDivElement>(null);

  const groups = useMemo<DockItemGroup[]>(() => {
    const activeInZone = Array.from(mountedPanels)
      .filter((id) => layout.panels[id].zone === zone && !layout.hiddenPanels.includes(id))
      .sort((a, b) => layout.panels[a].order - layout.panels[b].order);

    const seenTabGroups = new Set<string>();
    const result: DockItemGroup[] = [];

    for (const id of activeInZone) {
      const cfg = layout.panels[id];
      if (cfg.tabGroup) {
        if (seenTabGroups.has(cfg.tabGroup)) continue;
        seenTabGroups.add(cfg.tabGroup);
        const members = activeInZone.filter((m) => layout.panels[m].tabGroup === cfg.tabGroup);
        const preferred = layout.activeTabByGroup[cfg.tabGroup];
        const activeId = preferred && members.includes(preferred) ? preferred : members[0];
        result.push({
          key: cfg.tabGroup,
          isTabGroup: true,
          groupId: cfg.tabGroup,
          panelIds: members,
          activeId,
          order: cfg.order,
          weight: layout.panels[activeId].weight,
          collapsed: layout.panels[activeId].collapsed,
        });
      } else {
        result.push({
          key: id,
          isTabGroup: false,
          groupId: null,
          panelIds: [id],
          activeId: id,
          order: cfg.order,
          weight: cfg.weight,
          collapsed: cfg.collapsed,
        });
      }
    }
    return result;
  }, [layout, mountedPanels, zone]);

  const isHorizontal = zone === 'bottom';
  const isDragging = draggingPanelId !== null;
  const showEmptyDropZone = groups.length === 0 && isDragging;

  if (groups.length === 0 && !showEmptyDropZone) {
    return null;
  }

  const startWeightResize = (e: React.PointerEvent, firstId: DockPanelId, secondId: DockPanelId) => {
    e.preventDefault();
    const startPos = isHorizontal ? e.clientX : e.clientY;
    const w1 = layout.panels[firstId].weight;
    const w2 = layout.panels[secondId].weight;
    const totalPairWeight = w1 + w2;
    const zoneSizePx = isHorizontal
      ? Math.max(120, zoneRef.current?.clientWidth ?? 600)
      : Math.max(120, zoneRef.current?.clientHeight ?? 500);
    const totalActiveWeight = groups.reduce((sum, g) => (g.collapsed ? sum : sum + g.weight), 0) || 1;
    const pxPerWeight = zoneSizePx / totalActiveWeight;
    const onMove = (ev: PointerEvent) => {
      const deltaPx = (isHorizontal ? ev.clientX : ev.clientY) - startPos;
      const shift = deltaPx / Math.max(40, pxPerWeight);
      const next1 = Math.max(0.25, Math.min(totalPairWeight - 0.25, w1 + shift));
      setPanelWeight(firstId, next1);
      setPanelWeight(secondId, totalPairWeight - next1);
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  return (
    <div
      ref={zoneRef}
      style={style}
      onDragOver={(e) => {
        if (!draggingPanelId) return;
        e.preventDefault();
        setZoneHover(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          setZoneHover(false);
          setDropBeforeOrder(null);
        }
      }}
      onDrop={(e) => {
        if (!draggingPanelId) return;
        e.preventDefault();
        const pid = draggingPanelId;
        setDraggingPanelId(null);
        setZoneHover(false);
        setTabHoverId(null);
        if (dropBeforeOrder !== null) {
          movePanelToZone(pid, zone, dropBeforeOrder);
        } else {
          movePanelToZone(pid, zone);
        }
        setDropBeforeOrder(null);
      }}
      className={`relative shrink-0 min-h-0 min-w-0 flex ${
        isHorizontal ? 'flex-row' : 'flex-col'
      } bg-[#18181b] ${className}`}
    >
      {showEmptyDropZone ? (
        <div
          className={`flex-1 flex items-center justify-center border border-dashed text-[10px] font-mono-tech uppercase tracking-wider px-4 py-3 ${
            zoneHover
              ? 'border-[#d99b38] bg-[#d99b38]/12 text-[#d99b38]'
              : 'border-[#3f3f46] bg-[#121214]/85 text-[#a1a1aa]'
          }`}
        >
          Drop to Dock {zone}
        </div>
      ) : (
        groups.map((grp, idx) => {
          const isCollapsed = grp.collapsed;
          const activeId = grp.activeId;
          return (
            <React.Fragment key={grp.key}>
              {idx > 0 && !groups[idx - 1].collapsed && !isCollapsed && (
                <div
                  onPointerDown={(e) =>
                    startWeightResize(e, groups[idx - 1].activeId, activeId)
                  }
                  className={isHorizontal ? 'dock-splitter-col' : 'dock-splitter-row'}
                />
              )}

              <section
                onDragOver={(e) => {
                  if (!draggingPanelId || draggingPanelId === activeId) return;
                  e.preventDefault();
                  e.stopPropagation();
                  setDropBeforeOrder(grp.order);
                }}
                style={{
                  flex: isCollapsed
                    ? isHorizontal
                      ? '0 0 120px'
                      : '0 0 24px'
                    : `${grp.weight} 1 0%`,
                }}
                className={`relative min-h-0 min-w-0 flex flex-col bg-[#18181b] ${
                  zoneHover && dropBeforeOrder === grp.order
                    ? isHorizontal
                      ? 'border-l-2 border-l-[#d99b38]'
                      : 'border-t-2 border-t-[#d99b38]'
                    : ''
                }`}
              >
                {/* 24px Tactile Drag Header Bar */}
                <div
                  draggable
                  onDragStart={(e) => {
                    setDraggingPanelId(activeId);
                    e.dataTransfer.effectAllowed = 'move';
                    e.dataTransfer.setData('text/plain', activeId);
                  }}
                  onDragEnd={() => {
                    setDraggingPanelId(null);
                    setZoneHover(false);
                    setDropBeforeOrder(null);
                    setTabHoverId(null);
                  }}
                  onDragOver={(e) => {
                    if (!draggingPanelId || draggingPanelId === activeId) return;
                    e.preventDefault();
                    e.stopPropagation();
                    setTabHoverId(activeId);
                  }}
                  onDragLeave={() => setTabHoverId(null)}
                  onDrop={(e) => {
                    if (!draggingPanelId || draggingPanelId === activeId) return;
                    e.preventDefault();
                    e.stopPropagation();
                    const dragId = draggingPanelId;
                    setDraggingPanelId(null);
                    setZoneHover(false);
                    setDropBeforeOrder(null);
                    setTabHoverId(null);
                    stackPanelAsTab(dragId, activeId);
                  }}
                  className={`h-6 shrink-0 px-1.5 flex items-center justify-between gap-1 bg-[#141417] border-b border-[#2e2e33] select-none cursor-grab active:cursor-grabbing ${
                    tabHoverId === activeId ? 'ring-1 ring-inset ring-[#d99b38] bg-[#d99b38]/12' : ''
                  }`}
                  title="Drag to reorder, move to another dock, or drop onto a panel header to stack as tabs"
                >
                  <div className="flex items-center gap-1 min-w-0 flex-1 overflow-x-auto">
                    <GripDots />
                    {grp.isTabGroup ? (
                      grp.panelIds.map((pid) => {
                        const isTabActive = pid === activeId;
                        const badge = panelBadges[pid] ?? 0;
                        return (
                          <button
                            key={pid}
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              if (grp.groupId) setActiveTab(grp.groupId, pid);
                            }}
                            onDoubleClick={(e) => {
                              e.stopPropagation();
                              unstackPanel(pid);
                            }}
                            title="Click to switch tab · Double-click to unstack"
                            className={`h-[18px] px-1.5 inline-flex items-center gap-1 font-mono-tech text-[9px] uppercase tracking-wider rounded-[2px] cursor-pointer shrink-0 ${
                              isTabActive
                                ? 'bg-[#222226] text-[#d99b38] border border-[#3f3f46]'
                                : 'text-[#71717a] hover:text-[#f4f4f5]'
                            }`}
                          >
                            <span>{panelTitles[pid]}</span>
                            {badge > 0 && (
                              <span className="px-1 leading-[13px] text-[8px] bg-[#2e2e33] text-[#d99b38] rounded-[2px]">
                                {badge}
                              </span>
                            )}
                          </button>
                        );
                      })
                    ) : (
                      <span className="inline-flex items-center gap-1 min-w-0">
                        <span className="font-mono-tech text-[9px] font-semibold uppercase tracking-wider text-[#a1a1aa] truncate">
                          {panelTitles[activeId]}
                        </span>
                        {(panelBadges[activeId] ?? 0) > 0 && (
                          <span className="px-1 leading-[13px] font-mono-tech text-[8px] bg-[#2e2e33] text-[#d99b38] rounded-[2px] shrink-0">
                            {panelBadges[activeId]}
                          </span>
                        )}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleCollapse(activeId);
                      }}
                      title={isCollapsed ? 'Expand panel' : 'Collapse panel'}
                      className="w-4 h-4 flex items-center justify-center text-[#71717a] hover:text-[#f4f4f5] cursor-pointer"
                    >
                      <PixelIcon
                        name={isCollapsed ? 'chevron-right' : 'chevron-down'}
                        size={16}
                        className="scale-75"
                      />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        popOutPanel(activeId);
                      }}
                      title="Float / Pop out panel"
                      className="w-4 h-4 flex items-center justify-center text-[#71717a] hover:text-[#d99b38] cursor-pointer"
                    >
                      <PixelIcon name="external" size={16} className="scale-75" />
                    </button>
                  </div>
                </div>

                {/* Portal slots — keep all tab members mounted so state is preserved */}
                <div className={isCollapsed ? 'hidden' : 'flex-1 min-h-0 flex flex-col overflow-hidden'}>
                  {grp.panelIds.map((pid) => (
                    <PanelSlotHost
                      key={pid}
                      panelId={pid}
                      visible={pid === activeId}
                    />
                  ))}
                </div>
              </section>
            </React.Fragment>
          );
        })
      )}

      {/* Subtle translucent drop overlay when dragging a panel from elsewhere */}
      {isDragging && groups.length > 0 && zoneHover && (
        <div className="pointer-events-none absolute inset-0 border border-[#d99b38] bg-[#d99b38]/5 z-30" />
      )}
    </div>
  );
};

export const FloatingDockLayer: React.FC = () => {
  const {
    layout,
    mountedPanels,
    panelTitles,
    updateFloatRect,
    redockPanel,
    bringToFront,
    setDraggingPanelId,
  } = useWorkspaceLayout();

  const floatingIds = useMemo(
    () =>
      Array.from(mountedPanels).filter(
        (id) => layout.panels[id].zone === 'floating' && !layout.hiddenPanels.includes(id)
      ),
    [layout, mountedPanels]
  );

  if (floatingIds.length === 0) return null;

  const startMove = (e: React.PointerEvent, id: DockPanelId) => {
    e.preventDefault();
    bringToFront(id);
    const startX = e.clientX;
    const startY = e.clientY;
    const orig = layout.panels[id].floatRect;
    const onMove = (ev: PointerEvent) => {
      updateFloatRect(id, {
        ...orig,
        x: orig.x + (ev.clientX - startX),
        y: orig.y + (ev.clientY - startY),
      });
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const startResize = (e: React.PointerEvent, id: DockPanelId) => {
    e.preventDefault();
    e.stopPropagation();
    bringToFront(id);
    const startX = e.clientX;
    const startY = e.clientY;
    const orig = layout.panels[id].floatRect;
    const onMove = (ev: PointerEvent) => {
      updateFloatRect(id, {
        ...orig,
        w: orig.w + (ev.clientX - startX),
        h: orig.h + (ev.clientY - startY),
      });
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  return (
    <div className="fixed inset-0 pointer-events-none z-40">
      {floatingIds.map((id) => {
        const cfg = layout.panels[id];
        const z = 40 + Math.max(0, layout.zOrder.indexOf(id));
        return (
          <div
            key={id}
            onPointerDown={() => bringToFront(id)}
            style={{
              left: cfg.floatRect.x,
              top: cfg.floatRect.y,
              width: cfg.floatRect.w,
              height: cfg.floatRect.h,
              zIndex: z,
            }}
            className="pointer-events-auto fixed flex flex-col bg-[#18181b] border border-[#3f3f46] rounded-[2px] overflow-hidden"
          >
            <div
              onPointerDown={(e) => startMove(e, id)}
              className="h-6 shrink-0 px-2 flex items-center justify-between gap-2 bg-[#141417] border-b border-[#2e2e33] select-none cursor-move"
            >
              <span className="flex items-center gap-1.5 min-w-0">
                <GripDots />
                <span className="font-mono-tech text-[9px] font-semibold uppercase tracking-wider text-[#f4f4f5] truncate">
                  {panelTitles[id]}
                </span>
              </span>
              <button
                type="button"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={() => {
                  setDraggingPanelId(null);
                  redockPanel(id);
                }}
                title={`Re-dock to ${cfg.lastDockedZone} dock`}
                className="px-1.5 h-4 bg-[#222226] hover:bg-[#d99b38] hover:text-[#121214] border border-[#3f3f46] rounded-[2px] font-mono-tech text-[8px] uppercase text-[#a1a1aa] cursor-pointer"
              >
                Re-dock
              </button>
            </div>

            <PanelSlotHost panelId={id} visible />

            {/* Bottom-right corner resize handle */}
            <div
              onPointerDown={(e) => startResize(e, id)}
              title="Drag to resize"
              className="absolute right-0 bottom-0 w-3 h-3 cursor-nwse-resize"
              style={{
                background:
                  'linear-gradient(135deg, transparent 50%, #52525b 50%, #52525b 65%, transparent 65%, transparent 80%, #a1a1aa 80%)',
              }}
            />
          </div>
        );
      })}
    </div>
  );
};
