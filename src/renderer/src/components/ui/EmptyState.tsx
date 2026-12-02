import type { ComponentType, ReactNode } from 'react';
import { cn } from '../../lib/cn';

/** Estado vazio padrão: ícone, título, explicação curta e ação principal opcional. */
export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  compact = false,
  className,
  testId,
}: {
  icon: ComponentType<{ className?: string }>;
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  compact?: boolean;
  className?: string;
  testId?: string;
}) {
  return (
    <div
      data-testid={testId}
      className={cn(
        'flex flex-col items-center justify-center text-center',
        compact ? 'gap-1.5 px-4 py-6' : 'gap-2 px-6 py-10',
        className,
      )}
    >
      <span className="jf-empty-icon" aria-hidden="true">
        <Icon className={compact ? 'h-5 w-5' : 'h-6 w-6'} />
      </span>
      <div className="text-sm font-semibold">{title}</div>
      {description && <p className="max-w-sm text-xs text-[var(--text-secondary)]">{description}</p>}
      {action && <div className="mt-1">{action}</div>}
    </div>
  );
}
