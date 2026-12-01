import { useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  CalendarPlus,
  CheckCircle2,
  Clock,
  Plus,
  ShieldAlert,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import type { CountingRegime, HolidayScope } from '@core/deadlines/calculator';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardHeader } from '../../components/ui/Card';
import { FieldLabel, Input, Select } from '../../components/ui/Input';
import { Alert, Badge } from '../../components/ui/Badge';
import { unwrapIpc } from '../../lib/ipc';

type DeadlinesTab = 'list' | 'calculator' | 'calendars';

const REGIME_LABELS: Record<CountingRegime, string> = {
  cpc_dias_uteis: 'CPC — Dias Úteis (Art. 219 / Recesso Art. 220)',
  penal_dias_corridos: 'CPP — Dias Corridos (Art. 798)',
  clt_dias_uteis: 'CLT — Dias Úteis (Art. 775)',
  administrativo_corridos: 'Administrativo — Dias Corridos (Lei 9.784/99)',
  horas: 'Prazo em Horas',
  data_fixa: 'Data Fixa Manual',
  personalizado: 'Personalizado',
};

const STATUS_BADGE: Record<string, { label: string; variant: 'warning' | 'accent' | 'success' | 'danger' | 'neutral' }> = {
  pending_confirmation: { label: 'Aguardando Confirmação', variant: 'warning' },
  active: { label: 'Ativo / Confirmado', variant: 'accent' },
  completed: { label: 'Cumprido', variant: 'success' },
  overdue: { label: 'Vencido', variant: 'danger' },
  canceled: { label: 'Cancelado', variant: 'neutral' },
};

export function DeadlinesPage() {
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState<DeadlinesTab>('list');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'danger'; msg: string } | null>(null);

  // Confirmação e Cumprimento
  const [confirmDateInput, setConfirmDateInput] = useState<string>('');
  const [fulfillDocId, setFulfillDocId] = useState<string>('');

  // Calculadora / Novo Prazo
  const [title, setTitle] = useState('');
  const [deadlineType, setDeadlineType] = useState('Contestação / Manifestação');
  const [initialEventDate, setInitialEventDate] = useState(
    new Date().toISOString().slice(0, 10),
  );
  const [initialEventTime, setInitialEventTime] = useState('09:00');
  const [countingRegime, setCountingRegime] = useState<CountingRegime>('cpc_dias_uteis');
  const [amount, setAmount] = useState(15);
  const [courtCalendarId, setCourtCalendarId] = useState('cal-br-nacional-base');
  const [clientId, setClientId] = useState('');
  const [caseId, setCaseId] = useState('');
  const [priority, setPriority] = useState<'low' | 'medium' | 'high' | 'urgent'>('high');
  const [infoSource, setInfoSource] = useState('Diário da Justiça / Intimação');
  const [notes, setNotes] = useState('');

  // Calendários e Feriados
  const [calCode, setCalCode] = useState('');
  const [calName, setCalName] = useState('');
  const [calUf, setCalUf] = useState('MA');
  const [calYear, setCalYear] = useState(2026);
  const [holDate, setHolDate] = useState('2026-07-28');
  const [holName, setHolName] = useState('');
  const [holScope, setHolScope] = useState<HolidayScope>('state');
  const [holCalendarId, setHolCalendarId] = useState('cal-br-nacional-base');

  const deadlinesQuery = useQuery({
    queryKey: ['deadlines', statusFilter],
    queryFn: () => unwrapIpc(window.jurisflow.deadlines.list({ status: statusFilter })),
  });

  const detailQuery = useQuery({
    queryKey: ['deadline-detail', selectedId],
    enabled: Boolean(selectedId),
    queryFn: () => unwrapIpc(window.jurisflow.deadlines.get(selectedId!)),
  });

  const calendarsQuery = useQuery({
    queryKey: ['court-calendars'],
    queryFn: () => unwrapIpc(window.jurisflow.deadlines.listCalendars()),
  });

  const holidaysQuery = useQuery({
    queryKey: ['holidays', holCalendarId],
    queryFn: () => unwrapIpc(window.jurisflow.deadlines.listHolidays(holCalendarId)),
  });

  const clientsQuery = useQuery({
    queryKey: ['clients'],
    queryFn: () => unwrapIpc(window.jurisflow.clients.list()),
  });

  const casesQuery = useQuery({
    queryKey: ['cases'],
    queryFn: () => unwrapIpc(window.jurisflow.cases.list()),
  });

  const docsQuery = useQuery({
    queryKey: ['documents'],
    queryFn: () => unwrapIpc(window.jurisflow.documents.list()),
  });

  const previewQuery = useQuery({
    queryKey: [
      'deadline-preview',
      initialEventDate,
      initialEventTime,
      countingRegime,
      amount,
      courtCalendarId,
    ],
    enabled: Boolean(initialEventDate) && amount > 0 && activeTab === 'calculator',
    queryFn: () =>
      unwrapIpc(
        window.jurisflow.deadlines.previewCalculation({
          initialEventDate,
          initialEventTime: countingRegime === 'horas' ? initialEventTime : undefined,
          countingRegime,
          amount,
          unit: countingRegime === 'horas' ? 'hours' : 'days',
          courtCalendarId: courtCalendarId || null,
        }),
      ),
  });

  const invalidateAll = async () => {
    await queryClient.invalidateQueries({ queryKey: ['deadlines'] });
    await queryClient.invalidateQueries({ queryKey: ['deadline-detail'] });
    await queryClient.invalidateQueries({ queryKey: ['dashboard-summary'] });
    await queryClient.invalidateQueries({ queryKey: ['my-day'] });
    await queryClient.invalidateQueries({ queryKey: ['agenda'] });
  };

  const handleCreateDeadline = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setFeedback(null);
    try {
      const created = await unwrapIpc(
        window.jurisflow.deadlines.create({
          title: title.trim(),
          deadlineType,
          initialEventDate,
          initialEventTime: countingRegime === 'horas' ? initialEventTime : undefined,
          countingRegime,
          amount,
          unit: countingRegime === 'horas' ? 'hours' : 'days',
          courtCalendarId: courtCalendarId || null,
          clientId: clientId || null,
          caseId: caseId || null,
          priority,
          infoSource,
          notes,
        }),
      );
      setTitle('');
      setNotes('');
      setSelectedId(created.id);
      setConfirmDateInput(created.calculatedDueAt);
      setActiveTab('list');
      await invalidateAll();
      setFeedback({
        type: 'success',
        msg: 'Prazo calculado salvo como "Aguardando Confirmação". Revise a memória e confirme manualmente.',
      });
    } catch (err) {
      setFeedback({
        type: 'danger',
        msg: err instanceof Error ? err.message : 'Erro ao criar prazo.',
      });
    }
  };

  const handleConfirm = async (deadlineId: string, defaultDueAt: string) => {
    setFeedback(null);
    try {
      const targetDue = confirmDateInput.trim() || defaultDueAt;
      await unwrapIpc(
        window.jurisflow.deadlines.confirm({
          deadlineId,
          confirmedDueAt: targetDue,
        }),
      );
      await invalidateAll();
      setFeedback({ type: 'success', msg: `Prazo confirmado pelo advogado para ${targetDue}.` });
    } catch (err) {
      setFeedback({
        type: 'danger',
        msg: err instanceof Error ? err.message : 'Erro ao confirmar prazo.',
      });
    }
  };

  const handleComplete = async (deadlineId: string) => {
    setFeedback(null);
    try {
      await unwrapIpc(
        window.jurisflow.deadlines.complete({
          deadlineId,
          fulfillmentDocumentId: fulfillDocId || null,
        }),
      );
      setFulfillDocId('');
      await invalidateAll();
      setFeedback({ type: 'success', msg: 'Prazo marcado como cumprido.' });
    } catch (err) {
      setFeedback({
        type: 'danger',
        msg: err instanceof Error ? err.message : 'Erro ao concluir prazo.',
      });
    }
  };

  const handleDelete = async (deadlineId: string) => {
    setFeedback(null);
    try {
      await unwrapIpc(window.jurisflow.deadlines.delete(deadlineId));
      if (selectedId === deadlineId) setSelectedId(null);
      await invalidateAll();
      setFeedback({ type: 'success', msg: 'Prazo movido para remoção lógica e alertas encerrados.' });
    } catch (err) {
      setFeedback({
        type: 'danger',
        msg: err instanceof Error ? err.message : 'Erro ao excluir prazo.',
      });
    }
  };

  const handleCreateCalendar = async (e: FormEvent) => {
    e.preventDefault();
    if (!calCode.trim() || !calName.trim()) return;
    setFeedback(null);
    try {
      await unwrapIpc(
        window.jurisflow.deadlines.createCalendar({
          courtCode: calCode.trim(),
          name: calName.trim(),
          uf: calUf.trim() || 'BR',
          year: calYear,
          isVerified: true,
        }),
      );
      setCalCode('');
      setCalName('');
      await queryClient.invalidateQueries({ queryKey: ['court-calendars'] });
      setFeedback({ type: 'success', msg: 'Calendário forense cadastrado e homologado.' });
    } catch (err) {
      setFeedback({
        type: 'danger',
        msg: err instanceof Error ? err.message : 'Erro ao criar calendário.',
      });
    }
  };

  const handleCreateHoliday = async (e: FormEvent) => {
    e.preventDefault();
    if (!holName.trim()) return;
    setFeedback(null);
    try {
      await unwrapIpc(
        window.jurisflow.deadlines.createHoliday({
          courtCalendarId: holCalendarId || null,
          holidayDate: holDate,
          scope: holScope,
          name: holName.trim(),
          suspendsDeadline: true,
        }),
      );
      setHolName('');
      await queryClient.invalidateQueries({ queryKey: ['holidays'] });
      await queryClient.invalidateQueries({ queryKey: ['court-calendars'] });
      setFeedback({ type: 'success', msg: 'Feriado/suspensão adicionado ao calendário.' });
    } catch (err) {
      setFeedback({
        type: 'danger',
        msg: err instanceof Error ? err.message : 'Erro ao cadastrar feriado.',
      });
    }
  };

  const detail = detailQuery.data;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Central de Prazos Processuais</h2>
          <p className="text-xs text-[var(--text-secondary)]">
            Contagem multi-regime transparente com memória dia a dia e confirmação humana obrigatória do advogado.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            size="sm"
            variant={activeTab === 'list' ? 'primary' : 'outline'}
            onClick={() => setActiveTab('list')}
          >
            <Clock className="h-3.5 w-3.5" />
            Prazos ({deadlinesQuery.data?.length ?? 0})
          </Button>
          <Button
            size="sm"
            variant={activeTab === 'calculator' ? 'primary' : 'outline'}
            onClick={() => setActiveTab('calculator')}
          >
            <CalendarPlus className="h-3.5 w-3.5" />
            Calculadora & Novo Prazo
          </Button>
          <Button
            size="sm"
            variant={activeTab === 'calendars' ? 'primary' : 'outline'}
            onClick={() => setActiveTab('calendars')}
          >
            Calendários & Feriados
          </Button>
        </div>
      </div>

      {feedback && (
        <Alert variant={feedback.type === 'success' ? 'success' : 'danger'}>{feedback.msg}</Alert>
      )}

      {activeTab === 'list' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
          <Card className="xl:col-span-7">
            <CardHeader className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm font-semibold">Controle de Prazos</span>
              <div className="w-48">
                <Select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                >
                  <option value="all">Todos os status</option>
                  <option value="pending_confirmation">Aguardando confirmação</option>
                  <option value="active">Ativos / Confirmados</option>
                  <option value="overdue">Vencidos</option>
                  <option value="completed">Cumpridos</option>
                </Select>
              </div>
            </CardHeader>
            <CardContent className="divide-y divide-[var(--border-subtle)] p-0">
              {!deadlinesQuery.data || deadlinesQuery.data.length === 0 ? (
                <div className="p-6 text-xs text-[var(--text-secondary)]">
                  Nenhum prazo neste filtro. Utilize a aba &quot;Calculadora & Novo Prazo&quot; para lançar o primeiro prazo.
                </div>
              ) : (
                deadlinesQuery.data.map((d) => {
                  const st = STATUS_BADGE[d.status] ?? { label: d.status, variant: 'neutral' as const };
                  const selected = selectedId === d.id;
                  return (
                    <div
                      key={d.id}
                      onClick={() => {
                        setSelectedId(d.id);
                        setConfirmDateInput(d.confirmedDueAt ?? d.calculatedDueAt);
                      }}
                      className={`p-3 cursor-pointer transition-colors ${
                        selected ? 'bg-[#D6B47A]/15' : 'hover:bg-[var(--bg-elevated)]/60'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-xs font-semibold truncate">{d.title}</div>
                          <div className="text-[11px] text-[var(--text-secondary)] mt-0.5">
                            Vencimento:{' '}
                            <strong className="text-[var(--text-primary)]">
                              {d.effectiveDueAt}
                            </strong>{' '}
                            • {(REGIME_LABELS as Record<string, string>)[d.countingRegime] ?? d.countingRegime} ({d.amount}{' '}
                            {d.unit === 'hours' ? 'hora(s)' : 'dia(s)'})
                            {d.clientName ? ` • ${d.clientName}` : ''}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {d.isPreliminary && (
                            <Badge variant="warning">Preliminar</Badge>
                          )}
                          <Badge variant={st.variant}>{st.label}</Badge>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </CardContent>
          </Card>

          <Card className="xl:col-span-5">
            <CardHeader>
              <span className="text-sm font-semibold">
                {detail ? 'Auditoria do Prazo & Memória de Cálculo' : 'Detalhes do Prazo'}
              </span>
            </CardHeader>
            <CardContent className="space-y-3">
              {!detail ? (
                <div className="text-xs text-[var(--text-secondary)]">
                  Selecione um prazo na lista ao lado para inspecionar a memória dia a dia, confirmar a data final ou registrar o cumprimento.
                </div>
              ) : (
                <>
                  <div>
                    <div className="text-sm font-semibold">{detail.title}</div>
                    <div className="text-[11px] text-[var(--text-secondary)]">
                      Início: {detail.initialEventDate} • Calculado: {detail.calculatedDueAt}
                      {detail.confirmedDueAt ? ` • Confirmado: ${detail.confirmedDueAt}` : ''}
                    </div>
                  </div>

                  {detail.warnings.length > 0 && (
                    <Alert variant="warning">
                      <div className="space-y-1">
                        {detail.warnings.map((w, i) => (
                          <div key={i} className="flex items-start gap-1.5 text-[11px]">
                            <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                            <span>{w}</span>
                          </div>
                        ))}
                      </div>
                    </Alert>
                  )}

                  {detail.status === 'pending_confirmation' && (
                    <div className="p-3 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/50 space-y-2">
                      <div className="text-xs font-semibold flex items-center gap-1.5">
                        <ShieldAlert className="h-4 w-4 text-[#B45309]" />
                        Confirmação Obrigatória do Advogado
                      </div>
                      <FieldLabel>Data / Hora Final Confirmada</FieldLabel>
                      <Input
                        value={confirmDateInput}
                        onChange={(e) => setConfirmDateInput(e.target.value)}
                        placeholder="YYYY-MM-DD ou YYYY-MM-DDTHH:mm"
                      />
                      <Button
                        size="sm"
                        onClick={() => void handleConfirm(detail.id, detail.calculatedDueAt)}
                      >
                        <ShieldCheck className="h-3.5 w-3.5" />
                        Confirmar Prazo Oficialmente
                      </Button>
                    </div>
                  )}

                  {(detail.status === 'active' || detail.status === 'overdue') && (
                    <div className="p-3 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/50 space-y-2">
                      <FieldLabel>Comprovante / Documento de Cumprimento (Opcional)</FieldLabel>
                      <Select
                        value={fulfillDocId}
                        onChange={(e) => setFulfillDocId(e.target.value)}
                      >
                        <option value="">Sem documento vinculado</option>
                        {(docsQuery.data ?? []).map((doc) => (
                          <option key={doc.id} value={doc.id}>
                            {doc.standardizedName}
                          </option>
                        ))}
                      </Select>
                      <Button size="sm" onClick={() => void handleComplete(detail.id)}>
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Marcar como Cumprido
                      </Button>
                    </div>
                  )}

                  <div>
                    <div className="text-xs font-semibold mb-1.5">
                      Memória de Cálculo Dia a Dia ({detail.dayByDayLog.length} registros)
                    </div>
                    <div className="max-h-64 overflow-y-auto border border-[var(--border-subtle)] rounded text-[11px] divide-y divide-[var(--border-subtle)]">
                      {detail.dayByDayLog.map((entry, idx) => (
                        <div key={idx} className="px-2.5 py-1.5 flex items-center justify-between gap-2">
                          <div>
                            <span className="font-mono font-medium">{entry.date}</span>{' '}
                            <span className="text-[var(--text-secondary)]">
                              ({entry.weekdayLabel})
                            </span>
                            <div className="text-[10px] text-[var(--text-secondary)]">
                              {entry.reason}
                            </div>
                          </div>
                          {entry.countedNumber !== null && (
                            <Badge variant="accent">Dia {entry.countedNumber}</Badge>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="flex justify-end">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => void handleDelete(detail.id)}
                    >
                      <Trash2 className="h-3.5 w-3.5 text-[#B91C1C]" />
                      Excluir Prazo
                    </Button>
                  </div>
                </>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {activeTab === 'calculator' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <Card className="lg:col-span-7">
            <CardHeader>
              <span className="text-sm font-semibold">Configurar Novo Prazo Processual</span>
            </CardHeader>
            <CardContent>
              <form onSubmit={(e) => void handleCreateDeadline(e)} className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="md:col-span-2">
                  <FieldLabel required>Título do Prazo</FieldLabel>
                  <Input
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Ex.: Contestação — Cobrança Indevida"
                  />
                </div>
                <div>
                  <FieldLabel>Regime de Contagem</FieldLabel>
                  <Select
                    value={countingRegime}
                    onChange={(e) => setCountingRegime(e.target.value as CountingRegime)}
                  >
                    {Object.entries(REGIME_LABELS).map(([k, label]) => (
                      <option key={k} value={k}>
                        {label}
                      </option>
                    ))}
                  </Select>
                </div>
                <div>
                  <FieldLabel>Calendário Forense</FieldLabel>
                  <Select
                    value={courtCalendarId}
                    onChange={(e) => setCourtCalendarId(e.target.value)}
                  >
                    {(calendarsQuery.data ?? []).map((cal) => (
                      <option key={cal.id} value={cal.id}>
                        {cal.name} {cal.isVerified ? '(Homologado)' : '(Preliminar)'}
                      </option>
                    ))}
                  </Select>
                </div>
                <div>
                  <FieldLabel required>Data do Evento / Publicação</FieldLabel>
                  <Input
                    type="date"
                    value={initialEventDate}
                    onChange={(e) => setInitialEventDate(e.target.value)}
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <FieldLabel required>
                      {countingRegime === 'horas' ? 'Horas' : 'Quantidade (dias)'}
                    </FieldLabel>
                    <Input
                      type="number"
                      min={1}
                      max={3650}
                      value={amount}
                      onChange={(e) => setAmount(Math.max(1, Number(e.target.value) || 1))}
                    />
                  </div>
                  {countingRegime === 'horas' && (
                    <div>
                      <FieldLabel>Hora inicial</FieldLabel>
                      <Input
                        type="time"
                        value={initialEventTime}
                        onChange={(e) => setInitialEventTime(e.target.value)}
                      />
                    </div>
                  )}
                </div>
                <div>
                  <FieldLabel>Cliente (opcional)</FieldLabel>
                  <Select value={clientId} onChange={(e) => setClientId(e.target.value)}>
                    <option value="">Sem cliente vinculado</option>
                    {(clientsQuery.data ?? []).map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.fullName}
                      </option>
                    ))}
                  </Select>
                </div>
                <div>
                  <FieldLabel>Caso Jurídico (opcional)</FieldLabel>
                  <Select value={caseId} onChange={(e) => setCaseId(e.target.value)}>
                    <option value="">Sem caso vinculado</option>
                    {(casesQuery.data ?? []).map((cs) => (
                      <option key={cs.id} value={cs.id}>
                        {cs.caseCode} — {cs.title}
                      </option>
                    ))}
                  </Select>
                </div>
                <div>
                  <FieldLabel>Prioridade</FieldLabel>
                  <Select
                    value={priority}
                    onChange={(e) =>
                      setPriority(e.target.value as 'low' | 'medium' | 'high' | 'urgent')
                    }
                  >
                    <option value="urgent">Urgente</option>
                    <option value="high">Alta</option>
                    <option value="medium">Média</option>
                    <option value="low">Baixa</option>
                  </Select>
                </div>
                <div>
                  <FieldLabel>Tipo / Origem</FieldLabel>
                  <Input
                    value={deadlineType}
                    onChange={(e) => setDeadlineType(e.target.value)}
                    placeholder="Contestação, Recurso, Manifestação..."
                  />
                </div>
                <div className="md:col-span-2">
                  <FieldLabel>Fonte da Intimação / Observações</FieldLabel>
                  <Input
                    value={infoSource}
                    onChange={(e) => setInfoSource(e.target.value)}
                    placeholder="DJE / PJe / Intimação eletrônica"
                  />
                </div>
                <div className="md:col-span-2">
                  <Button type="submit">
                    <Plus className="h-3.5 w-3.5" />
                    Salvar Prazo (Aguardando Confirmação)
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>

          <Card className="lg:col-span-5">
            <CardHeader>
              <span className="text-sm font-semibold">Prévia da Simulação</span>
            </CardHeader>
            <CardContent className="space-y-3">
              {!previewQuery.data ? (
                <div className="text-xs text-[var(--text-secondary)]">
                  Ajuste os campos para visualizar o cálculo dia a dia.
                </div>
              ) : (
                <>
                  <div className="p-3 rounded-md bg-[#14263D] text-white">
                    <div className="text-[11px] text-white/75">Vencimento Calculado</div>
                    <div className="text-xl font-semibold text-[#D6B47A] mt-0.5">
                      {previewQuery.data.calculatedDueAt}
                    </div>
                    <div className="text-[11px] text-white/85 mt-1">
                      {previewQuery.data.summaryText}
                    </div>
                  </div>
                  {previewQuery.data.warnings.map((w, i) => (
                    <Alert key={i} variant="warning">
                      {w}
                    </Alert>
                  ))}
                  <div className="max-h-72 overflow-y-auto border border-[var(--border-subtle)] rounded text-[11px] divide-y divide-[var(--border-subtle)]">
                    {previewQuery.data.dayByDayLog.map((d, idx) => (
                      <div key={idx} className="px-2.5 py-1 flex items-center justify-between">
                        <span>
                          <strong>{d.date}</strong> ({d.weekdayLabel}) — {d.reason}
                        </span>
                        {d.countedNumber !== null && (
                          <Badge variant="accent">#{d.countedNumber}</Badge>
                        )}
                      </div>
                    ))}
                  </div>
                </>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {activeTab === 'calendars' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <Card>
            <CardHeader>
              <span className="text-sm font-semibold">Calendários Forenses Cadastrados</span>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="divide-y divide-[var(--border-subtle)] border border-[var(--border-subtle)] rounded">
                {(calendarsQuery.data ?? []).map((cal) => (
                  <div key={cal.id} className="p-2.5 flex items-center justify-between gap-2 text-xs">
                    <div>
                      <div className="font-medium">
                        {cal.courtCode} — {cal.name}
                      </div>
                      <div className="text-[11px] text-[var(--text-secondary)]">
                        {cal.uf} • {cal.year} • {cal.holidaysCount} registro(s)
                      </div>
                    </div>
                    <Button
                      size="sm"
                      variant={cal.isVerified ? 'secondary' : 'outline'}
                      onClick={() => {
                        void unwrapIpc(
                          window.jurisflow.deadlines.setCalendarVerified(cal.id, !cal.isVerified),
                        ).then(() =>
                          queryClient.invalidateQueries({ queryKey: ['court-calendars'] }),
                        );
                      }}
                    >
                      {cal.isVerified ? 'Homologado' : 'Marcar Homologado'}
                    </Button>
                  </div>
                ))}
              </div>

              <form onSubmit={(e) => void handleCreateCalendar(e)} className="space-y-2 pt-2 border-t border-[var(--border-subtle)]">
                <div className="text-xs font-semibold">Adicionar Calendário de Tribunal</div>
                <div className="grid grid-cols-3 gap-2">
                  <Input
                    value={calCode}
                    onChange={(e) => setCalCode(e.target.value)}
                    placeholder="TJMA"
                  />
                  <Input
                    value={calUf}
                    onChange={(e) => setCalUf(e.target.value.toUpperCase())}
                    maxLength={2}
                    placeholder="UF"
                  />
                  <Input
                    type="number"
                    value={calYear}
                    onChange={(e) => setCalYear(Number(e.target.value) || 2026)}
                  />
                </div>
                <Input
                  value={calName}
                  onChange={(e) => setCalName(e.target.value)}
                  placeholder="Nome do calendário (ex.: TJMA Oficial 2026)"
                />
                <Button size="sm" type="submit">
                  <Plus className="h-3.5 w-3.5" />
                  Cadastrar Calendário Homologado
                </Button>
              </form>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <span className="text-sm font-semibold">Feriados, Recessos e Suspensões</span>
            </CardHeader>
            <CardContent className="space-y-3">
              <form onSubmit={(e) => void handleCreateHoliday(e)} className="grid grid-cols-2 gap-2">
                <Input
                  type="date"
                  value={holDate}
                  onChange={(e) => setHolDate(e.target.value)}
                />
                <Select
                  value={holScope}
                  onChange={(e) => setHolScope(e.target.value as HolidayScope)}
                >
                  <option value="state">Feriado Estadual</option>
                  <option value="municipal">Feriado Municipal</option>
                  <option value="forensic">Feriado Forense</option>
                  <option value="suspension">Suspensão de Prazo</option>
                  <option value="recess">Recesso Forense</option>
                  <option value="national">Feriado Nacional</option>
                </Select>
                <Select
                  value={holCalendarId}
                  onChange={(e) => setHolCalendarId(e.target.value)}
                >
                  {(calendarsQuery.data ?? []).map((cal) => (
                    <option key={cal.id} value={cal.id}>
                      {cal.courtCode}
                    </option>
                  ))}
                </Select>
                <Input
                  value={holName}
                  onChange={(e) => setHolName(e.target.value)}
                  placeholder="Descrição do feriado ou portaria"
                />
                <div className="col-span-2">
                  <Button size="sm" type="submit">
                    <Plus className="h-3.5 w-3.5" />
                    Incluir Feriado / Suspensão
                  </Button>
                </div>
              </form>

              <div className="max-h-72 overflow-y-auto divide-y divide-[var(--border-subtle)] border border-[var(--border-subtle)] rounded">
                {(holidaysQuery.data ?? []).map((h) => (
                  <div key={h.id} className="p-2 flex items-center justify-between gap-2 text-xs">
                    <div>
                      <span className="font-mono font-semibold">{h.holidayDate}</span> — {h.name}
                      <span className="ml-2 text-[10px] text-[var(--text-secondary)]">
                        [{h.scope}]
                      </span>
                    </div>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        void unwrapIpc(window.jurisflow.deadlines.deleteHoliday(h.id)).then(() =>
                          queryClient.invalidateQueries({ queryKey: ['holidays'] }),
                        );
                      }}
                    >
                      <Trash2 className="h-3.5 w-3.5 text-[#B91C1C]" />
                    </Button>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
