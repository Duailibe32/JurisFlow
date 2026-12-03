import type { ReactNode } from 'react';
import { cn } from '../../lib/cn';

type BadgeVariant = 'neutral' | 'success' | 'warning' | 'danger' | 'accent';

const badgeStyles: Record<BadgeVariant, string> = {
  neutral:
    'bg-[var(--bg-elevated)] text-[var(--text-secondary)] border border-[var(--border-subtle)]',
  success: 'bg-[#168B76]/15 text-[#168B76] dark:text-[#22A88F] border border-[#168B76]/30',
  warning: 'bg-[#B45309]/15 text-[#B45309] dark:text-[#F59E0B] border border-[#B45309]/30',
  danger: 'bg-[#B91C1C]/15 text-[#B91C1C] dark:text-[#EF4444] border border-[#B91C1C]/30',
  accent: 'bg-[#D6B47A]/20 text-[#8A692C] dark:text-[#D6B47A] border border-[#D6B47A]/40',
};

export function Badge({
  variant = 'neutral',
  className,
  children,
  'data-testid': testId,
}: {
  variant?: BadgeVariant;
  className?: string;
  children: ReactNode;
  'data-testid'?: string;
}) {
  return (
    <span
      data-testid={testId}
      className={cn(
        'inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-medium',
        badgeStyles[variant],
        className,
      )}
    >
      {children}
    </span>
  );
}

export function Alert({
  variant = 'info',
  title,
  children,
}: {
  variant?: 'info' | 'warning' | 'danger' | 'success';
  title?: string;
  children: ReactNode;
}) {
  const styles = {
    info: 'border-[#1D4ED8]/30 bg-[#1D4ED8]/10 text-[var(--text-primary)]',
    warning: 'border-[#B45309]/40 bg-[#B45309]/10 text-[var(--text-primary)]',
    danger: 'border-[#B91C1C]/40 bg-[#B91C1C]/10 text-[var(--text-primary)]',
    success: 'border-[#168B76]/40 bg-[#168B76]/10 text-[var(--text-primary)]',
  };

  return (
    <div className={cn('rounded-md border p-3 text-xs leading-relaxed', styles[variant])}>
      {title && <div className="font-semibold mb-1">{title}</div>}
      <div>{children}</div>
    </div>
  );
}

export function Switch({
  checked,
  onChange,
  label,
  disabled,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label?: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        'relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D6B47A]',
        'disabled:cursor-not-allowed disabled:opacity-50',
        checked ? 'bg-[#168B76]' : 'bg-[var(--text-secondary)]/35',
      )}
    >
      <span
        className={cn(
          'pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform',
          checked ? 'translate-x-4' : 'translate-x-0',
        )}
      />
    </button>
  );
}
