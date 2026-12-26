import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ENTITY_RIGS,
  ENTITY_RIG_CATEGORIES,
  type EntityRigCategory,
  type EntityRigId,
} from '../../../core/entityRigs';
import { PixelIcon } from '../../ui/PixelIcon';

interface EntityRigPickerProps {
  value: EntityRigId;
  detectedId: EntityRigId;
  onChange: (id: EntityRigId) => void;
}

export const EntityRigPicker: React.FC<EntityRigPickerProps> = ({
  value,
  detectedId,
  onChange,
}) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [collapsedCats, setCollapsedCats] = useState<Set<EntityRigCategory>>(() => new Set());
  const [coords, setCoords] = useState<{ left: number; top: number; maxH: number }>({
    left: 16,
    top: 16,
    maxH: 360,
  });

  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  const selectedRig = useMemo(
    () => ENTITY_RIGS.find((r) => r.id === value) ?? ENTITY_RIGS[ENTITY_RIGS.length - 1],
    [value]
  );

  useEffect(() => {
    if (!open) return;
    const updatePos = () => {
      const btn = triggerRef.current;
      if (!btn) return;
      const rect = btn.getBoundingClientRect();
      const menuW = 284;
      const pad = 10;
      const left = Math.max(pad, Math.min(window.innerWidth - menuW - pad, rect.right - menuW));
      const spaceBelow = window.innerHeight - rect.bottom - pad;
      const spaceAbove = rect.top - pad;
      if (spaceBelow >= 260 || spaceBelow >= spaceAbove) {
        setCoords({ left, top: rect.bottom + 4, maxH: Math.max(220, Math.min(440, spaceBelow)) });
      } else {
        const h = Math.max(220, Math.min(440, spaceAbove));
        setCoords({ left, top: Math.max(pad, rect.top - h - 4), maxH: h });
      }
    };
    updatePos();
    setTimeout(() => searchRef.current?.focus(), 10);

    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (triggerRef.current?.contains(t) || menuRef.current?.contains(t)) return;
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    window.addEventListener('resize', updatePos);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', updatePos);
    };
  }, [open]);

  const filteredByCategory = useMemo(() => {
    const q = query.trim().toLowerCase();
    return ENTITY_RIG_CATEGORIES.map((cat) => {
      const items = ENTITY_RIGS.filter((rig) => {
        if (rig.category !== cat.id) return false;
        if (!q) return true;
        return (
          rig.label.toLowerCase().includes(q) ||
          rig.id.toLowerCase().includes(q) ||
          cat.label.toLowerCase().includes(q)
        );
      });
      return { ...cat, items };
    }).filter((c) => c.items.length > 0);
  }, [query]);

  const toggleCat = (id: EntityRigCategory) => {
    setCollapsedCats((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <div className="w-full flex flex-col gap-1">
      <div className="flex items-center justify-between">
        <span className="text-[10px] font-mono-tech uppercase text-[var(--text-muted)]">
          Rig ({ENTITY_RIGS.length})
        </span>
        {value === detectedId && (
          <span className="font-mono-tech text-[8px] px-1 bg-[var(--accent-muted)] text-[var(--accent)] border border-[var(--accent)]/40 rounded-[2px]">
            AUTO
          </span>
        )}
      </div>

      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((v) => !v)}
        title={selectedRig.label}
        className={`w-full h-7 px-2 flex items-center justify-between gap-1.5 text-left text-[10px] font-mono-tech bg-[var(--bg-elevated)] border rounded-[2px] cursor-pointer ${
          open
            ? 'border-[var(--accent)] text-[var(--text-primary)]'
            : 'border-[var(--border)] hover:border-[var(--border-strong)] text-[var(--text-primary)]'
        }`}
      >
        <span className="truncate flex-1 min-w-0">{selectedRig.label}</span>
        <PixelIcon name="chevron-down" size={16} className="scale-75 text-[var(--text-muted)] shrink-0" />
      </button>

      {open &&
        createPortal(
          <div
            ref={menuRef}
            style={{ left: coords.left, top: coords.top, maxHeight: coords.maxH }}
            className="fixed z-[120] w-[284px] min-w-[240px] flex flex-col bg-[#18181b] border border-[#3f3f46] rounded-[2px] shadow-[0_14px_36px_rgba(0,0,0,0.72)] overflow-hidden"
          >
            {/* Search input */}
            <div className="p-2 shrink-0 bg-[#121214] border-b border-[#2e2e33]">
              <div className="flex items-center h-7 px-2 gap-1.5 bg-[#0e0e10] border border-[#2e2e33] rounded-[2px] focus-within:border-[var(--accent)]">
                <PixelIcon name="search" size={16} className="scale-75 text-[#71717a] shrink-0" />
                <input
                  ref={searchRef}
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Filter entity rigs..."
                  className="flex-1 min-w-0 bg-transparent text-[11px] font-mono-tech text-[#f4f4f5] placeholder:text-[#52525b] outline-none"
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => setQuery('')}
                    className="text-[#71717a] hover:text-[#f4f4f5] cursor-pointer"
                    aria-label="Clear search"
                  >
                    <PixelIcon name="close" size={16} className="scale-75" />
                  </button>
                )}
              </div>
            </div>

            {/* Categorized rig roster */}
            <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden p-1.5 flex flex-col gap-1">
              {filteredByCategory.length === 0 ? (
                <div className="p-4 text-center text-[11px] text-[#71717a]">
                  No rigs match "{query}".
                </div>
              ) : (
                filteredByCategory.map((cat) => {
                  const collapsed = !query.trim() && collapsedCats.has(cat.id);
                  return (
                    <div key={cat.id} className="flex flex-col gap-0.5">
                      <button
                        type="button"
                        onClick={() => toggleCat(cat.id)}
                        className="w-full px-1.5 py-1 flex items-center justify-between text-[10px] font-mono-tech uppercase tracking-wider text-[#a1a1aa] hover:text-[#f4f4f5] bg-[#141417] border border-[#2e2e33] rounded-[2px] cursor-pointer"
                      >
                        <span className="flex items-center gap-1 min-w-0 truncate">
                          <PixelIcon
                            name={collapsed ? 'chevron-right' : 'chevron-down'}
                            size={16}
                            className="scale-75 shrink-0"
                          />
                          <span className="truncate">{cat.label}</span>
                        </span>
                        <span className="text-[#71717a] shrink-0 ml-1">{cat.items.length}</span>
                      </button>

                      {!collapsed &&
                        cat.items.map((rig) => {
                          const isSelected = rig.id === value;
                          const isAuto = rig.id === detectedId;
                          return (
                            <button
                              key={rig.id}
                              type="button"
                              onClick={() => {
                                onChange(rig.id);
                                setOpen(false);
                              }}
                              className={`w-full px-2 py-1 flex items-center justify-between gap-2 text-left text-[11px] rounded-[2px] border cursor-pointer ${
                                isSelected
                                  ? 'bg-[var(--accent-muted)] border-[var(--accent)] text-[var(--accent)]'
                                  : 'border-transparent text-[#e4e4e7] hover:bg-[#222226]'
                              }`}
                            >
                              <span className="min-w-0 break-words leading-snug">{rig.label}</span>
                              {isAuto && (
                                <span className="shrink-0 font-mono-tech text-[8px] px-1 bg-[#222226] text-[var(--accent)] border border-[var(--accent)]/40 rounded-[2px]">
                                  AUTO
                                </span>
                              )}
                            </button>
                          );
                        })}
                    </div>
                  );
                })
              )}
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};
