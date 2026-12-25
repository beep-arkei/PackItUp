import React from 'react';

interface ToolButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  active?: boolean;
  variant?: 'default' | 'primary' | 'danger' | 'ghost';
  size?: 'xs' | 'sm' | 'md';
}

export const ToolButton: React.FC<ToolButtonProps> = ({
  active = false,
  variant = 'default',
  size = 'sm',
  className = '',
  children,
  ...props
}) => {
  const sizeClass =
    size === 'xs'
      ? 'h-6 px-1.5 text-[11px] gap-1'
      : size === 'md'
        ? 'h-8 px-3 text-xs gap-1.5'
        : 'h-7 px-2 text-xs gap-1.5';

  let styleClass =
    'bg-[var(--bg-elevated)] text-[var(--text-primary)] border border-[var(--border)] hover:bg-[var(--bg-hover)] hover:border-[var(--border-strong)]';

  if (variant === 'primary') {
    styleClass =
      'bg-[var(--accent)] text-[var(--accent-text)] border border-[var(--accent)] font-medium hover:bg-[var(--accent-hover)] btn-bevel';
  } else if (variant === 'danger') {
    styleClass =
      'bg-[var(--danger-muted)] text-[var(--danger)] border border-[var(--danger)]/50 hover:bg-[var(--danger)] hover:text-white';
  } else if (variant === 'ghost') {
    styleClass =
      'bg-transparent text-[var(--text-secondary)] border border-transparent hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]';
  }

  if (active) {
    styleClass =
      'bg-[var(--accent-muted)] text-[var(--accent)] border border-[var(--accent)] btn-bevel';
  }

  return (
    <button
      type="button"
      className={`inline-flex items-center justify-center rounded-[2px] whitespace-nowrap select-none cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed btn-press ${sizeClass} ${styleClass} ${className}`}
      {...props}
    >
      {children}
    </button>
  );
};
