import React, { useState } from 'react';

interface PrecisionSliderProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  onChange: (value: number) => void;
  disabled?: boolean;
  labelWidth?: string;
}

export const PrecisionSlider: React.FC<PrecisionSliderProps> = ({
  label,
  value,
  min,
  max,
  step = 1,
  unit = '',
  onChange,
  disabled = false,
  labelWidth = 'w-20',
}) => {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');

  const clampAndStep = (v: number) => {
    const clamped = Math.min(max, Math.max(min, v));
    const stepped = Math.round(clamped / step) * step;
    const decimals = step < 1 ? Math.max(0, String(step).split('.')[1]?.length ?? 2) : 0;
    return Number(Math.min(max, Math.max(min, stepped)).toFixed(decimals));
  };

  const commit = () => {
    const parsed = parseFloat(draft);
    if (!Number.isNaN(parsed)) onChange(clampAndStep(parsed));
    setEditing(false);
  };

  return (
    <div className={`flex items-center gap-2 h-7 ${disabled ? 'opacity-45' : ''}`}>
      <span className={`${labelWidth} shrink-0 text-[11px] text-[var(--text-secondary)] truncate`}>
        {label}
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(clampAndStep(parseFloat(e.target.value)))}
        className="studio-slider flex-1 min-w-0"
      />
      {editing ? (
        <input
          type="text"
          autoFocus
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === 'Enter') commit();
            if (e.key === 'Escape') setEditing(false);
          }}
          className="font-mono-tech w-14 h-6 px-1 text-right text-[11px] bg-[var(--bg-canvas)] border border-[var(--accent)] rounded-[2px] outline-none"
        />
      ) : (
        <button
          type="button"
          disabled={disabled}
          onClick={() => {
            setDraft(String(value));
            setEditing(true);
          }}
          className="font-mono-tech w-14 h-6 px-1.5 text-right text-[11px] text-[var(--text-primary)] bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] border border-[var(--border)] rounded-[2px] shrink-0"
        >
          {value}
          {unit}
        </button>
      )}
    </div>
  );
};
