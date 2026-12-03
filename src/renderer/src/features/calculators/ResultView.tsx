import { AlertTriangle, ShieldCheck } from 'lucide-react';
import type { CalculationResult } from '@core/calculators/types';
import { LAWYER_REVIEW_NOTICE } from '@core/calculators/types';
import { formatMemoryCell } from '@core/calculators/exporters';
import { Card, CardContent, CardHeader } from '../../components/ui/Card';
import { formatBrl } from './shared';

function monthLabel(m: string): string {
  const [y, mm] = m.split('-');
  return mm && y ? `${mm}/${y}` : m;
}

export function ResultView({ result }: { result: CalculationResult }) {
  return (
    <div className="space-y-3" data-testid="calc-result">
      <div
        role="note"
        className="flex items-start gap-2 rounded-lg border border-[#B45309]/40 bg-[#B45309]/10 px-3 py-2 text-xs text-[#8a4a0b] dark:text-[#F59E0B]"
        data-testid="calc-review-notice"
      >
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />
        <span>
          <strong>Conferência obrigatória do advogado.</strong> {LAWYER_REVIEW_NOTICE.replace('Cálculo gerado automaticamente a partir dos dados informados. ', '')}
        </span>
      </div>

      <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
        {result.totals.map((t) => (
          <div
            key={t.label}
            className={`rounded-lg border px-3 py-2 ${
              t.emphasis ? 'border-[#D6B47A] bg-[#D6B47A]/10' : 'border-[var(--border-subtle)] bg-[var(--bg-surface)]'
            }`}
          >
            <p className="text-[11px] text-[var(--text-secondary)]">{t.label}</p>
            <p className={`tabular-nums ${t.emphasis ? 'text-base font-semibold' : 'text-sm font-medium'}`} data-testid={t.emphasis ? 'calc-headline-total' : undefined}>
              {formatBrl(t.cents)}
            </p>
          </div>
        ))}
      </div>

      {result.warnings.length > 0 && (
        <div className="rounded-lg border border-[#B91C1C]/30 bg-[#B91C1C]/5 px-3 py-2 text-xs" data-testid="calc-warnings">
          {result.warnings.map((w) => (
            <p key={w} className="flex items-start gap-1.5 py-0.5">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#B91C1C]" />
              <span>{w}</span>
            </p>
          ))}
        </div>
      )}

      {result.sections.map((section) => (
        <Card key={section.id} data-testid={`calc-section-${section.id}`}>
          <CardHeader className="py-2">
            <h3 className="text-sm font-semibold">{section.title}</h3>
            {section.description && <p className="text-[11px] text-[var(--text-secondary)]">{section.description}</p>}
          </CardHeader>
          <div className="max-h-[420px] overflow-auto">
            <table className="w-full text-xs">
              <thead className="sticky top-0 bg-[var(--bg-elevated)]">
                <tr>
                  {section.columns.map((c) => (
                    <th key={c.key} className={`px-2 py-1.5 font-medium whitespace-nowrap ${c.type === 'text' ? 'text-left' : 'text-right'}`}>
                      {c.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {section.rows.map((row, i) => (
                  <tr key={i} className="border-t border-[var(--border-subtle)]">
                    {section.columns.map((c) => (
                      <td key={c.key} className={`px-2 py-1 align-top tabular-nums ${c.type === 'text' ? 'text-left' : 'text-right whitespace-nowrap'}`}>
                        {formatMemoryCell(c, row[c.key])}
                      </td>
                    ))}
                  </tr>
                ))}
                {section.totalRow && (
                  <tr className="border-t-2 border-[var(--border-subtle)] font-semibold">
                    {section.columns.map((c) => (
                      <td key={c.key} className={`px-2 py-1 tabular-nums ${c.type === 'text' ? 'text-left' : 'text-right whitespace-nowrap'}`}>
                        {formatMemoryCell(c, section.totalRow?.[c.key])}
                      </td>
                    ))}
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </Card>
      ))}

      <Card>
        <CardHeader className="py-2">
          <h3 className="text-sm font-semibold">Regras e fundamentos aplicados</h3>
        </CardHeader>
        <CardContent className="space-y-1.5 py-3 text-xs" data-testid="calc-rules">
          {result.rules.map((r, i) => (
            <p key={i}>
              <strong>{r.basis}:</strong> {r.text}
            </p>
          ))}
          {result.indices.length > 0 && (
            <p className="pt-1 text-[var(--text-secondary)]">
              <strong>Índices:</strong>{' '}
              {result.indices.map((i) => `${i.label} (${monthLabel(i.from)} a ${monthLabel(i.to)})`).join('; ')} — tabela {result.indicesVersion}.
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
