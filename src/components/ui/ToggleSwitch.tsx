import React from 'react';

interface ToggleSwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label?: string;
  disabled?: boolean;
}

export const ToggleSwitch: React.FC<ToggleSwitchProps> = ({
  checked,
  onChange,
  label,
  disabled = false,
}) => {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`inline-flex items-center gap-2 text-xs select-none ${
        disabled ? 'opacity-45 cursor-not-allowed' : 'cursor-pointer'
      }`}
    >
      <span
        className="relative inline-flex w-7 h-4 items-center rounded-[2px] border transition-colors duration-100"
        style={{
          backgroundColor: checked ? 'var(--accent)' : 'var(--bg-canvas)',
          borderColor: checked ? 'var(--accent)' : 'var(--border-strong)',
        }}
      >
        <span
          className="inline-block w-2.5 h-2.5 rounded-[1px] transition-transform duration-100"
          style={{
            backgroundColor: checked ? 'var(--accent-text)' : 'var(--text-secondary)',
            transform: checked ? 'translateX(13px)' : 'translateX(2px)',
          }}
        />
      </span>
      {label && <span className="text-[var(--text-secondary)]">{label}</span>}
    </button>
  );
};
