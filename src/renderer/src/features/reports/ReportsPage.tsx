import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { BarChart3, FileDown, FileSpreadsheet } from 'lucide-react';
import type { ReportDataDto } from '@shared/schemas/finance';
import { Alert } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardHeader } from '../../components/ui/Card';
import { FieldLabel, Input, Select } from '../../components/ui/Input';
import { unwrapIpc } from '../../lib/ipc';

export function ReportsPage() {
  const [kind, setKind] = useState<ReportDataDto['kind']>('cases_by_area');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [status, setStatus] = useState('all');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'danger'; msg: string } | null>(null);

  const reportQuery = useQuery({
    queryKey: ['report-data', kind, dateFrom, dateTo, status],
    queryFn: () =>
      unwrapIpc(
        window.jurisflow.reports.generate({
          kind,
          dateFrom: dateFrom || undefined,
          dateTo: dateTo || undefined,
          status,
        }),
      ),
  });

  const handleExport = async (format: 'pdf' | 'csv' | 'xlsx') => {
    setFeedback(null);
    try {
      const targetPath = await unwrapIpc(
        window.jurisflow.system.selectSaveFile(`relatorio-${kind}`, format),
      );
      if (!targetPath) return;
      const saved = await unwrapIpc(
        window.jurisflow.reports.export({
          kind,
          format,
          targetPath,
          dateFrom: dateFrom || undefined,
          dateTo: dateTo || undefined,
          status,
        }),
      );
      setFeedback({ type: 'success', msg: `Relatório exportado com sucesso em ${saved}.` });
    } catch (err) {
      setFeedback({
        type: 'danger',
        msg: err instanceof Error ? err.message : 'Erro ao exportar relatório.',
      });
    }
  };

  const report = reportQuery.data;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-semibold">Relatórios Gerenciais</h1>
          <p className="text-xs text-[var(--text-secondary)]">
            Consultas consolidadas diretamente do banco SQLCipher com exportação offline em PDF,
            CSV e Excel (.xlsx).
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" onClick={() => void handleExport('csv')}>
            <FileSpreadsheet className="h-3.5 w-3.5" />
            Exportar CSV
          </Button>
          <Button size="sm" variant="outline" onClick={() => void handleExport('xlsx')}>
            <FileSpreadsheet className="h-3.5 w-3.5" />
            Exportar XLSX
          </Button>
          <Button size="sm" onClick={() => void handleExport('pdf')}>
            <FileDown className="h-3.5 w-3.5" />
            Exportar PDF
          </Button>
        </div>
      </div>

      {feedback && (
        <Alert variant={feedback.type === 'success' ? 'success' : 'danger'}>{feedback.msg}</Alert>
      )}

      {reportQuery.isError && (
        <Alert variant="danger">
          {reportQuery.error instanceof Error
            ? reportQuery.error.message
            : 'Permissão insuficiente ou erro ao carregar relatório.'}
        </Alert>
      )}

      <Card>
        <CardContent className="grid grid-cols-1 md:grid-cols-4 gap-3 pt-4 text-xs">
          <div>
            <FieldLabel>Tipo de Relatório</FieldLabel>
            <Select
              value={kind}
              onChange={(e) => setKind(e.target.value as ReportDataDto['kind'])}
            >
              <option value="cases_by_area">Casos por Área Jurídica</option>
              <option value="deadlines_compliance">Prazos e Cumprimento</option>
              <option value="financial_summary">Financeiro Gerencial</option>
              <option value="productivity">Produtividade Operacional</option>
            </Select>
          </div>
          <div>
            <FieldLabel>Data inicial</FieldLabel>
            <Input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} />
          </div>
          <div>
            <FieldLabel>Data final</FieldLabel>
            <Input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} />
          </div>
          <div>
            <FieldLabel>Status (quando aplicável)</FieldLabel>
            <Select value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="all">Todos</option>
              <option value="active">Ativo</option>
              <option value="completed">Concluído</option>
            </Select>
          </div>
        </CardContent>
      </Card>

      {report && (
        <Card>
          <CardHeader className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <BarChart3 className="h-4 w-4 text-[#D6B47A]" />
              <div>
                <div className="text-sm font-semibold">{report.title}</div>
                <div className="text-[11px] text-[var(--text-secondary)]">{report.subtitle}</div>
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              {report.kpis.map((kpi, idx) => (
                <div key={idx} className="p-2.5 rounded bg-[var(--bg-elevated)] text-xs">
                  <div className="text-[var(--text-secondary)]">{kpi.label}</div>
                  <div className="text-base font-semibold mt-0.5">{kpi.value}</div>
                </div>
              ))}
            </div>

            <div className="overflow-x-auto border border-[var(--border-subtle)] rounded">
              <table className="w-full text-xs text-left">
                <thead className="bg-[var(--bg-elevated)] text-[var(--text-secondary)]">
                  <tr>
                    {report.columns.map((col, idx) => (
                      <th key={idx} className="px-3 py-2 font-medium">
                        {col}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {report.rows.length === 0 ? (
                    <tr>
                      <td
                        colSpan={report.columns.length}
                        className="px-3 py-6 text-center text-[var(--text-secondary)]"
                      >
                        Nenhum registro encontrado para os filtros informados.
                      </td>
                    </tr>
                  ) : (
                    report.rows.map((row, rIdx) => (
                      <tr key={rIdx}>
                        {row.map((cell, cIdx) => (
                          <td key={cIdx} className="px-3 py-2">
                            {cell}
                          </td>
                        ))}
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
