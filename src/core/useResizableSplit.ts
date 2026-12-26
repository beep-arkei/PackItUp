import { useCallback, useEffect, useState } from 'react';

interface UseResizableSplitOptions {
  initial: number;
  min: number;
  max: number;
  axis: 'x' | 'y';
  /** When true, dragging right/down shrinks the panel (e.g. right/bottom sidebars). */
  invert?: boolean;
  /** Optional localStorage key for persistence across reloads. */
  storageKey?: string;
}

export function useResizableSplit({
  initial,
  min,
  max,
  axis,
  invert = false,
  storageKey,
}: UseResizableSplitOptions) {
  const [size, setSize] = useState<number>(() => {
    if (storageKey && typeof window !== 'undefined') {
      try {
        const raw = window.localStorage.getItem(storageKey);
        const parsed = raw ? Number(raw) : NaN;
        if (Number.isFinite(parsed)) {
          return Math.max(min, Math.min(max, Math.round(parsed)));
        }
      } catch {
        // ignore storage errors
      }
    }
    return initial;
  });
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    if (!storageKey || typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(storageKey, String(size));
    } catch {
      // ignore storage errors
    }
  }, [size, storageKey]);

  const handlePointerDown = useCallback(
    (e: React.PointerEvent) => {
      e.preventDefault();
      e.stopPropagation();
      setDragging(true);
      const startPos = axis === 'x' ? e.clientX : e.clientY;
      const startSize = size;

      const onMove = (ev: PointerEvent) => {
        const curPos = axis === 'x' ? ev.clientX : ev.clientY;
        const delta = (curPos - startPos) * (invert ? -1 : 1);
        const next = Math.max(min, Math.min(max, Math.round(startSize + delta)));
        setSize(next);
      };

      const onUp = () => {
        setDragging(false);
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    },
    [axis, invert, max, min, size]
  );

  return { size, setSize, dragging, handlePointerDown };
}
