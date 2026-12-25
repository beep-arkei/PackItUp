import React from 'react';
import { ToolButton } from './ToolButton';
import { PixelIcon, type PixelIconName } from './PixelIcon';

interface EmptyStateAction {
  label: string;
  onClick: () => void;
  variant?: 'default' | 'primary';
  icon?: PixelIconName;
}

interface EmptyStateProps {
  title: string;
  message?: string;
  actions?: EmptyStateAction[];
  compact?: boolean;
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  title,
  message,
  actions,
  compact = false,
}) => {
  return (
    <div
      className={`flex flex-col items-center justify-center text-center ${
        compact ? 'p-4 gap-2' : 'p-8 gap-3 h-full w-full'
      }`}
    >
      <div className="max-w-sm flex flex-col items-center gap-1.5">
        <div className="text-xs font-semibold text-[var(--text-primary)]">{title}</div>
        {message && (
          <p className="text-[11px] text-[var(--text-muted)] leading-relaxed">{message}</p>
        )}
      </div>
      {actions && actions.length > 0 && (
        <div className="flex flex-wrap items-center justify-center gap-2 mt-1">
          {actions.map((action) => (
            <ToolButton
              key={action.label}
              variant={action.variant ?? 'default'}
              size="md"
              onClick={action.onClick}
            >
              {action.icon && <PixelIcon name={action.icon} size={16} />}
              {action.label}
            </ToolButton>
          ))}
        </div>
      )}
    </div>
  );
};
