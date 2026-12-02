import { useEffect, useId, useLayoutEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { cn } from '../../lib/cn';

/**
 * Diálogo modal do Design System JurisFlow.
 *
 * - Renderizado em portal no <body>: não sofre com overflow/transform dos pais nem com
 *   re-renderizações de componentes irmãos (ex.: editor A4).
 * - Clique no backdrop NÃO fecha (evita perda acidental de dados digitados); fechar é
 *   sempre intencional: botão X, botão de ação ou Esc (quando `closeOnEscape`).
 * - Foco inicial no primeiro campo, foco preso (Tab/Shift+Tab) e restaurado ao fechar.
 * - Eventos de teclado/ponteiro não vazam para atalhos globais da janela.
 */
export function Dialog({
  open,
  onClose,
  title,
  subtitle,
  headerExtra,
  footer,
  children,
  size = 'lg',
  closeOnEscape = true,
  busy = false,
  testId,
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  subtitle?: ReactNode;
  headerExtra?: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
  size?: 'md' | 'lg' | 'xl';
  closeOnEscape?: boolean;
  busy?: boolean;
  testId?: string;
}) {
  const panelRef = useRef<HTMLDivElement | null>(null);
  const restoreFocusRef = useRef<HTMLElement | null>(null);
  const titleId = useId();
  const onCloseRef = useRef(onClose);
  const escRef = useRef({ closeOnEscape, busy });
  useLayoutEffect(() => {
    onCloseRef.current = onClose;
    escRef.current = { closeOnEscape, busy };
  });

  // Se o foco sair do painel (ex.: o botão focado ficou desabilitado após gerar e o foco caiu no
  // <body>), o modal continua no controle do teclado: Esc fecha, Tab volta ao painel e nenhum
  // atalho do editor (Ctrl+Z, Delete...) vaza para trás do modal.
  useEffect(() => {
    if (!open) return;
    const onWindowKey = (e: KeyboardEvent) => {
      const panel = panelRef.current;
      if (!panel || panel.contains(e.target as Node)) return;
      e.stopPropagation();
      if (e.key === 'Escape' && escRef.current.closeOnEscape && !escRef.current.busy) {
        e.preventDefault();
        onCloseRef.current();
      } else if (e.key === 'Tab') {
        e.preventDefault();
        panel.focus();
      }
    };
    window.addEventListener('keydown', onWindowKey, true);
    return () => window.removeEventListener('keydown', onWindowKey, true);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    restoreFocusRef.current = document.activeElement as HTMLElement | null;
    const panel = panelRef.current;
    const first = panel?.querySelector<HTMLElement>('[data-autofocus], input:not([disabled]), select, textarea');
    (first ?? panel)?.focus();
    return () => {
      restoreFocusRef.current?.focus?.();
    };
    // Executa apenas ao abrir/fechar: o foco nunca é "roubado" durante a digitação.
  }, [open]);

  if (!open) return null;

  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    // Impede que Ctrl+Z/Ctrl+S/Delete do editor atuem enquanto o modal está aberto.
    e.stopPropagation();
    if (e.key === 'Escape' && closeOnEscape && !busy) {
      e.preventDefault();
      onCloseRef.current();
      return;
    }
    if (e.key !== 'Tab' || !panelRef.current) return;
    const focusables = Array.from(
      panelRef.current.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
      ),
    ).filter((el) => el.offsetParent !== null);
    if (focusables.length === 0) return;
    const firstEl = focusables[0]!;
    const lastEl = focusables[focusables.length - 1]!;
    if (e.shiftKey && document.activeElement === firstEl) {
      e.preventDefault();
      lastEl.focus();
    } else if (!e.shiftKey && document.activeElement === lastEl) {
      e.preventDefault();
      firstEl.focus();
    }
  };

  const widths = { md: 'max-w-lg', lg: 'max-w-3xl', xl: 'max-w-5xl' };

  return createPortal(
    <div
      className="jf-dialog-backdrop fixed inset-0 z-[70] flex items-center justify-center bg-[#0B1220]/55 p-3 sm:p-6 backdrop-blur-[2px]"
      onKeyDown={onKeyDown}
      // Cliques no backdrop são absorvidos sem fechar; nada propaga para a área do editor.
      onMouseDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-busy={busy}
        tabIndex={-1}
        data-testid={testId}
        className={cn(
          'jf-dialog-panel flex w-full flex-col overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-2xl outline-none',
          'max-h-[min(92vh,940px)]',
          widths[size],
        )}
      >
        <div className="flex items-start gap-3 border-b border-[var(--border-subtle)] px-5 py-3.5">
          <div className="min-w-0 flex-1">
            <h2 id={titleId} className="text-[15px] font-semibold leading-tight">
              {title}
            </h2>
            {subtitle && <div className="mt-0.5 truncate text-xs text-[var(--text-secondary)]">{subtitle}</div>}
          </div>
          {headerExtra}
          <button
            type="button"
            onClick={() => !busy && onClose()}
            disabled={busy}
            aria-label="Fechar"
            title="Fechar (Esc) — os dados digitados são mantidos"
            className="rounded-md p-1.5 text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D6B47A] disabled:opacity-40"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
        {footer && (
          <div className="border-t border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-5 py-3">{footer}</div>
        )}
      </div>
    </div>,
    document.body,
  );
}
