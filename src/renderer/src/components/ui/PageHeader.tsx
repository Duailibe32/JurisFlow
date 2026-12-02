import type { ComponentType, ReactNode } from 'react';
import { cn } from '../../lib/cn';

/**
 * Cabeçalho padrão das páginas (Design System 1.5.0): ícone em destaque, título, descrição,
 * metadados opcionais (chips) e ações à direita. Mantém hierarquia visual idêntica em todos os módulos.
 */
export function PageHeader({
  icon: Icon,
  title,
  description,
  meta,
  actions,
  className,
}: {
  icon: ComponentType<{ className?: string }>;
  title: ReactNode;
  description?: ReactNode;
  meta?: ReactNode;
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <header className={cn('jf-page-header flex flex-wrap items-start justify-between gap-3', className)}>
      <div className="flex min-w-0 items-start gap-3">
        <span className="jf-page-icon" aria-hidden="true">
          <Icon className="h-[18px] w-[18px]" />
        </span>
        <div className="min-w-0">
          <h2 className="text-lg font-semibold leading-tight tracking-[-0.01em]">{title}</h2>
          {description && <p className="mt-0.5 text-xs text-[var(--text-secondary)]">{description}</p>}
          {meta && <div className="mt-1.5 flex flex-wrap items-center gap-1.5">{meta}</div>}
        </div>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}
