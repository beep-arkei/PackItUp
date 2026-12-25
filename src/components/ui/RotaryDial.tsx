import React, { useEffect, useRef, useState } from 'react';

interface RotaryDialProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  defaultValue?: number;
  unit?: string;
  size?: number;
  onChange: (value: number) => void;
  formatValue?: (value: number) => string;
  disabled?: boolean;
}

const START_ANGLE = -135;
const END_ANGLE = 135;
const SWEEP = END_ANGLE - START_ANGLE;

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

function describeArc(cx: number, cy: number, r: number, startAngle: number, endAngle: number) {
  const clampedDiff = Math.abs(endAngle - startAngle);
  if (clampedDiff < 0.01) return '';
  const start = polarToCartesian(cx, cy, r, endAngle);
  const end = polarToCartesian(cx, cy, r, startAngle);
  const largeArcFlag = clampedDiff <= 180 ? '0' : '1';
  const sweepFlag = endAngle >= startAngle ? '0' : '1';
  return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${r} ${r} 0 ${largeArcFlag} ${sweepFlag} ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
}

export const RotaryDial: React.FC<RotaryDialProps> = ({
  label,
  value,
  min,
  max,
  step = 1,
  defaultValue,
  unit = '',
  size = 44,
  onChange,
  formatValue,
  disabled = false,
}) => {
  const [dragging, setDragging] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const dragStartRef = useRef<{ y: number; startValue: number } | null>(null);

  const clampAndStep = (v: number) => {
    const clamped = Math.min(max, Math.max(min, v));
    const stepped = Math.round(clamped / step) * step;
    const decimals = step < 1 ? Math.max(0, String(step).split('.')[1]?.length ?? 2) : 0;
    return Number(Math.min(max, Math.max(min, stepped)).toFixed(decimals));
  };

  useEffect(() => {
    if (!dragging) return;
    const handleMove = (e: PointerEvent) => {
      if (!dragStartRef.current) return;
      const dy = dragStartRef.current.y - e.clientY;
      const range = max - min;
      const sensitivity = e.shiftKey ? 520 : 140;
      const next = clampAndStep(dragStartRef.current.startValue + (dy / sensitivity) * range);
      onChange(next);
    };
    const handleUp = () => {
      setDragging(false);
      dragStartRef.current = null;
    };
    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    return () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
    };
  }, [dragging, min, max, step, onChange]);

  const ratio = max === min ? 0 : Math.min(1, Math.max(0, (value - min) / (max - min)));
  const currentAngle = START_ANGLE + ratio * SWEEP;
  const cx = size / 2;
  const cy = size / 2;
  const trackR = size * 0.4;
  const knobR = size * 0.27;

  const isBipolar = min < 0 && max > 0;
  const zeroRatio = isBipolar ? (0 - min) / (max - min) : 0;
  const zeroAngle = START_ANGLE + zeroRatio * SWEEP;
  const arcStart = isBipolar ? Math.min(zeroAngle, currentAngle) : START_ANGLE;
  const arcEnd = isBipolar ? Math.max(zeroAngle, currentAngle) : currentAngle;

  const indicatorTip = polarToCartesian(cx, cy, knobR - 2, currentAngle);
  const indicatorBase = polarToCartesian(cx, cy, knobR * 0.25, currentAngle);

  const handlePointerDown = (e: React.PointerEvent) => {
    if (disabled) return;
    e.preventDefault();
    setDragging(true);
    dragStartRef.current = { y: e.clientY, startValue: value };
  };

  const handleWheel = (e: React.WheelEvent) => {
    if (disabled) return;
    e.preventDefault();
    const mult = e.shiftKey ? 1 : 2;
    const dir = e.deltaY < 0 ? 1 : -1;
    onChange(clampAndStep(value + dir * step * mult));
  };

  const handleDoubleClick = () => {
    if (disabled || defaultValue === undefined) return;
    onChange(clampAndStep(defaultValue));
  };

  const commitDraft = () => {
    const parsed = parseFloat(draft);
    if (!Number.isNaN(parsed)) {
      onChange(clampAndStep(parsed));
    }
    setEditing(false);
  };

  const displayText = formatValue ? formatValue(value) : `${value}${unit}`;

  return (
    <div
      className={`flex flex-col items-center gap-1 select-none ${disabled ? 'opacity-45' : ''}`}
      title={`${label} (drag vertically, scroll to scrub, Shift for fine, double-click to reset)`}
    >
      <div
        role="slider"
        tabIndex={disabled ? -1 : 0}
        aria-label={label}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={value}
        onPointerDown={handlePointerDown}
        onWheel={handleWheel}
        onDoubleClick={handleDoubleClick}
        onKeyDown={(e) => {
          if (disabled) return;
          if (e.key === 'ArrowUp' || e.key === 'ArrowRight') {
            e.preventDefault();
            onChange(clampAndStep(value + step * (e.shiftKey ? 1 : 5)));
          } else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') {
            e.preventDefault();
            onChange(clampAndStep(value - step * (e.shiftKey ? 1 : 5)));
          } else if (e.key === 'Home' && defaultValue !== undefined) {
            e.preventDefault();
            onChange(clampAndStep(defaultValue));
          }
        }}
        className={`relative rounded focus-visible:outline-1 focus-visible:outline-[var(--accent)] ${
          disabled ? 'cursor-not-allowed' : dragging ? 'cursor-ns-resize' : 'cursor-ns-resize'
        }`}
        style={{ width: size, height: size }}
      >
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="overflow-visible">
          {/* Background arc track */}
          <path
            d={describeArc(cx, cy, trackR, START_ANGLE, END_ANGLE)}
            fill="none"
            stroke="var(--border-strong)"
            strokeWidth={2.5}
            strokeLinecap="butt"
          />
          {/* Active arc value */}
          {Math.abs(arcEnd - arcStart) > 0.5 && (
            <path
              d={describeArc(cx, cy, trackR, arcStart, arcEnd)}
              fill="none"
              stroke="var(--accent)"
              strokeWidth={2.5}
              strokeLinecap="butt"
              style={{ transition: dragging ? 'none' : 'stroke-dashoffset 80ms ease-out' }}
            />
          )}
          {/* Hardware knob cap */}
          <circle
            cx={cx}
            cy={cy}
            r={knobR}
            fill="var(--bg-elevated)"
            stroke={dragging ? 'var(--accent)' : 'var(--border-strong)'}
            strokeWidth={1}
          />
          {/* Indicator notch */}
          <line
            x1={indicatorBase.x}
            y1={indicatorBase.y}
            x2={indicatorTip.x}
            y2={indicatorTip.y}
            stroke={dragging ? 'var(--accent)' : 'var(--text-primary)'}
            strokeWidth={2}
            strokeLinecap="square"
          />
        </svg>
      </div>

      <span className="text-[10px] font-medium uppercase tracking-wider text-[var(--text-muted)] leading-none">
        {label}
      </span>

      {editing ? (
        <input
          type="text"
          autoFocus
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commitDraft}
          onKeyDown={(e) => {
            if (e.key === 'Enter') commitDraft();
            if (e.key === 'Escape') setEditing(false);
          }}
          className="font-mono-tech w-14 h-5 px-1 text-center text-[11px] bg-[var(--bg-canvas)] border border-[var(--accent)] rounded-[2px] outline-none"
        />
      ) : (
        <button
          type="button"
          disabled={disabled}
          onClick={() => {
            setDraft(String(value));
            setEditing(true);
          }}
          className="font-mono-tech w-14 h-5 px-1 text-center text-[11px] text-[var(--text-primary)] bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] border border-[var(--border)] rounded-[2px] cursor-text"
        >
          {displayText}
        </button>
      )}
    </div>
  );
};
