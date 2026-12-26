import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { PixelIcon, type PixelIconName } from './PixelIcon';

export type ContextMenuItem =
  | { divider: true }
  | {
      id?: string;
      label: string;
      icon?: PixelIconName;
      shortcut?: string;
      danger?: boolean;
      disabled?: boolean;
      disabledReason?: string;
      checked?: boolean;
      action?: () => void;
      submenu?: ContextMenuItem[];
    };

interface ContextMenuProps {
  x: number;
  y: number;
  items: ContextMenuItem[];
  onClose: () => void;
}

interface MenuListProps {
  items: ContextMenuItem[];
  onClose: () => void;
  depth?: number;
}

const MenuList: React.FC<MenuListProps> = ({ items, onClose, depth = 0 }) => {
  const [openSubIdx, setOpenSubIdx] = useState<number | null>(null);
  const [flipLeft, setFlipLeft] = useState(false);
  const subRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    if (openSubIdx === null || !subRef.current) {
      setFlipLeft(false);
      return;
    }
    const rect = subRef.current.getBoundingClientRect();
    if (rect.right > window.innerWidth - 8) {
      setFlipLeft(true);
    } else {
      setFlipLeft(false);
    }
  }, [openSubIdx]);

  return (
    <div
      className="min-w-[200px] max-w-[280px] py-1 bg-[#18181b] border border-[#2e2e33] rounded-[3px] select-none"
      onContextMenu={(e) => e.preventDefault()}
    >
      {items.map((item, idx) => {
        if ('divider' in item && item.divider) {
          return <div key={`d-${depth}-${idx}`} className="my-1 h-px bg-[#2e2e33]" />;
        }
        const entry = item as Exclude<ContextMenuItem, { divider: true }>;
        const hasSub = Boolean(entry.submenu && entry.submenu.length > 0);
        const isDisabled = Boolean(entry.disabled);

        return (
          <div
            key={entry.id ?? `${depth}-${idx}-${entry.label}`}
            className="relative"
            onMouseEnter={() => setOpenSubIdx(hasSub && !isDisabled ? idx : null)}
            onMouseLeave={() => {
              if (hasSub) setOpenSubIdx((cur) => (cur === idx ? null : cur));
            }}
          >
            <button
              type="button"
              disabled={isDisabled}
              title={isDisabled ? entry.disabledReason : undefined}
              onClick={(e) => {
                e.stopPropagation();
                if (isDisabled || hasSub) return;
                entry.action?.();
                onClose();
              }}
              className={`w-full min-h-[26px] px-2.5 py-1 flex items-center justify-between gap-3 text-left text-[11px] leading-tight transition-colors duration-75 ${
                isDisabled
                  ? 'text-[var(--text-muted)] opacity-50 cursor-not-allowed'
                  : entry.danger
                    ? 'text-[var(--danger)] hover:bg-[var(--danger-muted)] cursor-pointer'
                    : 'text-[var(--text-primary)] hover:bg-[var(--accent-muted)] hover:text-[var(--accent)] cursor-pointer'
              }`}
            >
              <span className="flex items-center gap-2 min-w-0">
                <span className="w-4 h-4 shrink-0 flex items-center justify-center">
                  {entry.checked ? (
                    <PixelIcon name="check" size={16} className="scale-90 text-[var(--accent)]" />
                  ) : entry.icon ? (
                    <PixelIcon name={entry.icon} size={16} className="scale-90 opacity-85" />
                  ) : null}
                </span>
                <span className="truncate">{entry.label}</span>
              </span>

              <span className="shrink-0 flex items-center gap-1">
                {entry.disabledReason && isDisabled && (
                  <span className="font-mono-tech text-[9px] text-[var(--text-muted)] truncate max-w-[90px]">
                    {entry.disabledReason}
                  </span>
                )}
                {entry.shortcut && (
                  <span className="font-mono-tech text-[10px] text-[var(--text-muted)]">
                    {entry.shortcut}
                  </span>
                )}
                {hasSub && (
                  <PixelIcon name="chevron-right" size={16} className="scale-75 text-[var(--text-muted)]" />
                )}
              </span>
            </button>

            {hasSub && openSubIdx === idx && entry.submenu && (
              <div
                ref={subRef}
                className="absolute top-0 z-[82]"
                style={flipLeft ? { right: '100%', marginRight: -2 } : { left: '100%', marginLeft: -2 }}
              >
                <MenuList items={entry.submenu} onClose={onClose} depth={depth + 1} />
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
};

export const ContextMenu: React.FC<ContextMenuProps> = ({ x, y, items, onClose }) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ left: x, top: y });

  useLayoutEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const pad = 8;
    const nextLeft = Math.max(pad, Math.min(x, window.innerWidth - rect.width - pad));
    const nextTop = Math.max(pad, Math.min(y, window.innerHeight - rect.height - pad));
    setPos({ left: nextLeft, top: nextTop });
  }, [x, y, items]);

  useEffect(() => {
    const onMouseDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    const onCloseEvent = () => onClose();

    window.addEventListener('mousedown', onMouseDown, true);
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('blur', onCloseEvent);
    window.addEventListener('resize', onCloseEvent);
    return () => {
      window.removeEventListener('mousedown', onMouseDown, true);
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('blur', onCloseEvent);
      window.removeEventListener('resize', onCloseEvent);
    };
  }, [onClose]);

  return (
    <div
      ref={containerRef}
      className="fixed z-[80]"
      style={{ left: pos.left, top: pos.top }}
      onClick={(e) => e.stopPropagation()}
      onContextMenu={(e) => e.preventDefault()}
    >
      <MenuList items={items} onClose={onClose} />
    </div>
  );
};
