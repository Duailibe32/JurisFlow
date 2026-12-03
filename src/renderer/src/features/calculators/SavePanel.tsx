import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { FileDown, FileSpreadsheet, Save } from 'lucide-react';
import type { CalculationRequestInput, LegalCalculationDto } from '@shared/schemas/calculators';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardHeader } from '../../components/ui/Card';
import { Input, Select } from '../../components/ui/Input';
import { unwrapIpc } from '../../lib/ipc';
import { Field } from './shared';

function slug(text: string): string {
  return (
    text
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/[^a-zA-Z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .toLowerCase()
      .slice(0, 60) || 'calculo'
  );
}

export function SavePanel({
  request,
  defaultTitle,
  saved,
  onSaved,
}: {
  request: CalculationRequestInput;
  defaultTitle: string;
  saved: LegalCalculationDto | null;
  onSaved: (dto: LegalCalculationDto) => void;
}) {
  const queryClient = useQueryClient();
  const [title, setTitle] = useState(saved?.title ?? defaultTitle);
  const [clientId, setClientId] = useState(saved?.clientId ?? '');
  const [caseId, setCaseId] = useState(saved?.caseId ?? '');
  const [processId, setProcessId] = useState(saved?.processId ?? '');
  const [notes, setNotes] = useState(saved?.notes ?? '');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);

  const [prevDefault, setPrevDefault] = useState(defaultTitle);
  if (prevDefault !== defaultTitle) {
    setPrevDefault(defaultTitle);
    if (!saved) setTitle(defaultTitle);
  }

  const clientsQuery = useQuery({
    queryKey: ['calc-clients'],
    queryFn: () => unwrapIpc(window.jurisflow.clients.list({ search: '', status: 'all' })),
  });
  const casesQuery = useQuery({
    queryKey: ['calc-cases'],
    queryFn: () => unwrapIpc(window.jurisflow.cases.list({ search: '', status: 'all' })),
  });
  const processesQuery = useQuery({
    queryKey: ['calc-processes'],
    queryFn: () => unwrapIpc(window.jurisflow.processes.list({ processKind: 'all', search: '', status: 'all' })),
  });

  const cases = useMemo(() => (casesQuery.data ?? []).filter((c) => !clientId || c.clientId === clientId), [casesQuery.data, clientId]);
  const processes = useMemo(
    () => (processesQuery.data ?? []).filter((p) => (!caseId || p.caseId === caseId) && (!clientId || p.clientId === clientId)),
    [processesQuery.data, caseId, clientId],
  );

  const handleSave = async () => {
    setBusy(true);
    setFeedback(null);
    try {
      const dto = await unwrapIpc(
        window.jurisflow.calculations.save({
          id: saved?.id,
          title: title.trim() || defaultTitle,
          notes,
          request,
          clientId: clientId || null,
          caseId: caseId || null,
          processId: processId || null,
        }),
      );
      onSaved(dto);
      await queryClient.invalidateQueries({ queryKey: ['calculations'] });
      setFeedback({ type: 'ok', text: 'Cálculo salvo. Agora você pode exportar a memória de cálculo.' });
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Não foi possível salvar.' });
    } finally {
      setBusy(false);
    }
  };

  const handleExport = async (format: 'pdf' | 'csv' | 'xlsx') => {
    if (!saved) return;
    setFeedback(null);
    try {
      const target = await unwrapIpc(window.jurisflow.system.selectSaveFile(slug(saved.title), format));
      if (!target) return;
      const path = await unwrapIpc(window.jurisflow.calculations.export({ id: saved.id, format, targetPath: target }));
      setFeedback({ type: 'ok', text: `Exportado em ${path}.` });
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Não foi possível exportar.' });
    }
  };

  return (
    <Card>
      <CardHeader className="py-2">
        <h3 className="text-sm font-semibold">Salvar e exportar</h3>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <Field label="Título" htmlFor="calc-title" required>
            <Input id="calc-title" data-testid="calc-save-title" value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} />
          </Field>
          <Field label="Cliente" htmlFor="calc-client">
            <Select
              id="calc-client"
              data-testid="calc-save-client"
              value={clientId}
              onChange={(e) => {
                setClientId(e.target.value);
                setCaseId('');
                setProcessId('');
              }}
            >
              <option value="">Sem vínculo</option>
              {(clientsQuery.data ?? []).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.fullName}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Caso" htmlFor="calc-case">
            <Select
              id="calc-case"
              data-testid="calc-save-case"
              value={caseId}
              onChange={(e) => {
                setCaseId(e.target.value);
                setProcessId('');
              }}
            >
              <option value="">Sem vínculo</option>
              {cases.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title} — {c.clientName}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Processo" htmlFor="calc-process">
            <Select id="calc-process" data-testid="calc-save-process" value={processId} onChange={(e) => setProcessId(e.target.value)}>
              <option value="">Sem vínculo</option>
              {processes.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.cnjNumber || p.adminNumber} — {p.clientName}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <Field label="Observações" htmlFor="calc-notes">
          <textarea
            id="calc-notes"
            className="min-h-[56px] w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-sm"
            maxLength={4000}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
        </Field>
        <div className="flex flex-wrap items-center gap-2">
          <Button onClick={() => void handleSave()} disabled={busy} data-testid="calc-save">
            <Save className="h-4 w-4" />
            {saved ? 'Salvar alterações' : 'Salvar cálculo'}
          </Button>
          <Button variant="outline" disabled={!saved} onClick={() => void handleExport('pdf')} data-testid="calc-export-pdf" title={saved ? '' : 'Salve o cálculo para exportar'}>
            <FileDown className="h-4 w-4" />
            PDF timbrado
          </Button>
          <Button variant="outline" disabled={!saved} onClick={() => void handleExport('xlsx')} data-testid="calc-export-xlsx">
            <FileSpreadsheet className="h-4 w-4" />
            Excel
          </Button>
          <Button variant="outline" disabled={!saved} onClick={() => void handleExport('csv')} data-testid="calc-export-csv">
            <FileSpreadsheet className="h-4 w-4" />
            CSV
          </Button>
        </div>
        {feedback && (
          <p
            role="status"
            data-testid="calc-save-feedback"
            className={`text-xs ${feedback.type === 'ok' ? 'text-[#168B76]' : 'text-[#B91C1C]'}`}
          >
            {feedback.text}
          </p>
        )}
      </CardContent>
    </Card>
  );
}
