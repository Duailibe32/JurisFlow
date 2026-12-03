import type { ReactNode } from 'react';
import { FieldLabel } from '../../components/ui/Input';

/** Converte "1.234,56" (ou "1234.56") em centavos inteiros. Retorna null se inválido. */
export function parseMoneyToCents(raw: string): number | null {
  const s = raw.trim().replace(/^R\$\s*/i, '').replace(/\s/g, '');
  if (!s) return null;
  const normalized = s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s;
  if (!/^-?\d+(\.\d{1,2})?$/.test(normalized)) return null;
  return Math.round(Number(normalized) * 100);
}

export function centsToInput(cents: number | null | undefined): string {
  if (cents === null || cents === undefined) return '';
  return (cents / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function parseDecimal(raw: string): number | null {
  const s = raw.trim().replace(',', '.');
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export function formatBrl(cents: number): string {
  return (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

export function todayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function Field({ label, htmlFor, children, hint, required }: { label: string; htmlFor?: string; children: ReactNode; hint?: string; required?: boolean }) {
  return (
    <div className="min-w-0">
      <FieldLabel htmlFor={htmlFor} required={required}>
        {label}
      </FieldLabel>
      {children}
      {hint && <p className="mt-1 text-[11px] text-[var(--text-secondary)]">{hint}</p>}
    </div>
  );
}

export function SectionTitle({ children }: { children: ReactNode }) {
  return <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-secondary)]">{children}</h3>;
}

export function Check({ id, checked, onChange, label, testId }: { id: string; checked: boolean; onChange: (v: boolean) => void; label: ReactNode; testId?: string }) {
  return (
    <label htmlFor={id} className="flex items-center gap-2 text-sm cursor-pointer select-none">
      <input
        id={id}
        type="checkbox"
        className="h-4 w-4 accent-[#14263D] dark:accent-[#D6B47A]"
        checked={checked}
        data-testid={testId}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span>{label}</span>
    </label>
  );
}

/** Lista de competências AAAA-MM entre duas datas (inclusive). */
export function monthsBetween(fromIso: string, toIso: string): string[] {
  if (!/^\d{4}-\d{2}/.test(fromIso) || !/^\d{4}-\d{2}/.test(toIso)) return [];
  const [fy, fm] = fromIso.slice(0, 7).split('-').map(Number) as [number, number];
  const [ty, tm] = toIso.slice(0, 7).split('-').map(Number) as [number, number];
  const out: string[] = [];
  for (let i = fy * 12 + fm - 1; i <= ty * 12 + tm - 1 && out.length < 600; i += 1) {
    out.push(`${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}`);
  }
  return out;
}
