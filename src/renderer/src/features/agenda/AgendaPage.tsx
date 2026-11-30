import { useMemo, useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  Plus,
  Trash2,
} from 'lucide-react';
import { addDaysIso } from '@core/deadlines/calculator';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardHeader } from '../../components/ui/Card';
import { FieldLabel, Input, Select } from '../../components/ui/Input';
import { Alert, Badge } from '../../components/ui/Badge';
import { unwrapIpc } from '../../lib/ipc';

type AgendaViewMode = 'month' | 'week' | 'day' | 'list' | 'timeline';

const KIND_STYLE: Record<string, { label: string; colorClass: string }> = {
  deadline: { label: 'Prazo', colorClass: 'bg-[#B91C1C]/15 text-[#B91C1C] border-[#B91C1C]/30' },
  hearing: { label: 'Audiência', colorClass: 'bg-[#D6B47A]/25 text-[#8A692C] dark:text-[#D6B47A] border-[#D6B47A]/40' },
  appointment: { label: 'Atendimento', colorClass: 'bg-[#168B76]/15 text-[#168B76] border-[#168B76]/30' },
  meeting: { label: 'Reunião', colorClass: 'bg-[#263D57]/20 text-[#263D57] dark:text-[#93C5FD] border-[#263D57]/30' },
  task: { label: 'Tarefa', colorClass: 'bg-[#4B5563]/15 text-[var(--text-secondary)] border-[var(--border-subtle)]' },
  personal: { label: 'Pessoal', colorClass: 'bg-[#7C3AED]/15 text-[#7C3AED] border-[#7C3AED]/30' },
};

function getMonthRange(anchorIso: string): { startDate: string; endDate: string; gridDays: string[] } {
  const [yStr, mStr] = anchorIso.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  const firstOfMonth = `${y}-${String(m).padStart(2, '0')}-01`;
  const firstDow = new Date(Date.UTC(y, m - 1, 1, 12, 0, 0)).getUTCDay();
  const gridStart = addDaysIso(firstOfMonth, -firstDow);
  const gridDays: string[] = [];
  for (let i = 0; i < 42; i += 1) {
    gridDays.push(addDaysIso(gridStart, i));
  }
  return {
    startDate: gridDays[0]!,
    endDate: gridDays[41]!,
    gridDays,
  };
}

function getWeekDays(anchorIso: string): string[] {
  const [y, m, d] = anchorIso.split('-').map(Number);
  const dow = new Date(Date.UTC(y ?? 2026, (m ?? 1) - 1, d ?? 1, 12, 0, 0)).getUTCDay();
  const start = addDaysIso(anchorIso, -dow);
  return Array.from({ length: 7 }, (_, i) => addDaysIso(start, i));
}

export function AgendaPage() {
  const queryClient = useQueryClient();
  const todayIso = new Date().toISOString().slice(0, 10);
  const [viewMode, setViewMode] = useState<AgendaViewMode>('month');
  const [anchorDate, setAnchorDate] = useState<string>(todayIso);
  const [kindFilter, setKindFilter] = useState<string>('all');
  const [showNewForm, setShowNewForm] = useState(false);

  const [evTitle, setEvTitle] = useState('');
  const [evKind, setEvKind] = useState<'appointment' | 'meeting' | 'task' | 'personal'>('appointment');
  const [evDate, setEvDate] = useState(todayIso);
  const [evTime, setEvTime] = useState('10:00');
  const [evClientId, setEvClientId] = useState('');
  const [evDesc, setEvDesc] = useState('');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'danger'; msg: string } | null>(null);

  const range = useMemo(() => {
    if (viewMode === 'day') {
      return { startDate: anchorDate, endDate: anchorDate, days: [anchorDate] };
    }
    if (viewMode === 'week') {
      const days = getWeekDays(anchorDate);
      return { startDate: days[0]!, endDate: days[6]!, days };
    }
    const mr = getMonthRange(anchorDate);
    return { startDate: mr.startDate, endDate: mr.endDate, days: mr.gridDays };
  }, [anchorDate, viewMode]);

  const agendaQuery = useQuery({
    queryKey: ['agenda', range.startDate, range.endDate, kindFilter],
    queryFn: () =>
      unwrapIpc(
        window.jurisflow.agenda.listRange({
          startDate: range.startDate,
          endDate: range.endDate,
          eventKinds: kindFilter === 'all' ? undefined : [kindFilter],
        }),
      ),
  });

  const clientsQuery = useQuery({
    queryKey: ['clients'],
    queryFn: () => unwrapIpc(window.jurisflow.clients.list()),
  });

  const itemsByDate = useMemo(() => {
    const map = new Map<string, typeof items>();
    const items = agendaQuery.data ?? [];
    for (const item of items) {
      const d = item.startAt.slice(0, 10);
      const list = map.get(d) ?? [];
      list.push(item);
      map.set(d, list);
    }
    return map;
  }, [agendaQuery.data]);

  const stepAnchor = (dir: -1 | 1) => {
    if (viewMode === 'day') {
      setAnchorDate((d) => addDaysIso(d, dir));
    } else if (viewMode === 'week') {
      setAnchorDate((d) => addDaysIso(d, dir * 7));
    } else {
      const [y, m] = anchorDate.split('-').map(Number);
      const dt = new Date(Date.UTC(y ?? 2026, (m ?? 1) - 1 + dir, 1, 12, 0, 0));
      setAnchorDate(dt.toISOString().slice(0, 10));
    }
  };

  const handleCreateEvent = async (e: FormEvent) => {
    e.preventDefault();
    if (!evTitle.trim()) return;
    setFeedback(null);
    try {
      await unwrapIpc(
        window.jurisflow.agenda.createEvent({
          eventKind: evKind,
          title: evTitle.trim(),
          description: evDesc.trim(),
          startAt: `${evDate}T${evTime}`,
          clientId: evClientId || null,
        }),
      );
      setEvTitle('');
      setEvDesc('');
      setShowNewForm(false);
      await queryClient.invalidateQueries({ queryKey: ['agenda'] });
      setFeedback({ type: 'success', msg: 'Compromisso registrado na agenda.' });
    } catch (err) {
      setFeedback({
        type: 'danger',
        msg: err instanceof Error ? err.message : 'Erro ao criar compromisso.',
      });
    }
  };

  const handleDeleteEvent = async (eventId: string) => {
    try {
      await unwrapIpc(window.jurisflow.agenda.deleteEvent(eventId));
      await queryClient.invalidateQueries({ queryKey: ['agenda'] });
    } catch (err) {
      setFeedback({
        type: 'danger',
        msg: err instanceof Error ? err.message : 'Erro ao remover compromisso.',
      });
    }
  };

  const items = agendaQuery.data ?? [];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Calendar className="h-5 w-5 text-[#D6B47A]" />
          <div>
            <h2 className="text-lg font-semibold">Agenda do Escritório</h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Prazos, audiências, atendimentos e tarefas integrados ({range.startDate} a {range.endDate}).
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-0.5">
            {(
              [
                ['month', 'Mensal'],
                ['week', 'Semanal'],
                ['day', 'Diária'],
                ['list', 'Lista'],
                ['timeline', 'Linha do Tempo'],
              ] as const
            ).map(([mode, label]) => (
              <button
                key={mode}
                type="button"
                onClick={() => setViewMode(mode)}
                className={`px-2.5 py-1 rounded text-xs cursor-pointer ${
                  viewMode === mode
                    ? 'bg-[#14263D] text-white dark:bg-[#D6B47A] dark:text-[#0E1726] font-medium'
                    : 'text-[var(--text-secondary)]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <Button size="sm" onClick={() => setShowNewForm((s) => !s)}>
            <Plus className="h-3.5 w-3.5" />
            Novo Compromisso
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <Button size="sm" variant="outline" onClick={() => stepAnchor(-1)}>
            <ChevronLeft className="h-3.5 w-3.5" />
          </Button>
          <Button size="sm" variant="outline" onClick={() => setAnchorDate(todayIso)}>
            Hoje
          </Button>
          <Button size="sm" variant="outline" onClick={() => stepAnchor(1)}>
            <ChevronRight className="h-3.5 w-3.5" />
          </Button>
          <span className="ml-2 text-xs font-semibold">{anchorDate}</span>
        </div>

        <div className="w-48">
          <Select value={kindFilter} onChange={(e) => setKindFilter(e.target.value)}>
            <option value="all">Todos os tipos</option>
            <option value="deadline">Prazos</option>
            <option value="hearing">Audiências</option>
            <option value="appointment">Atendimentos</option>
            <option value="meeting">Reuniões</option>
            <option value="task">Tarefas</option>
            <option value="personal">Pessoais</option>
          </Select>
        </div>
      </div>

      {feedback && (
        <Alert variant={feedback.type === 'success' ? 'success' : 'danger'}>{feedback.msg}</Alert>
      )}

      {showNewForm && (
        <Card>
          <CardHeader>
            <span className="text-sm font-semibold">Novo Compromisso</span>
          </CardHeader>
          <CardContent>
            <form onSubmit={(e) => void handleCreateEvent(e)} className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div>
                <FieldLabel required>Título</FieldLabel>
                <Input
                  value={evTitle}
                  onChange={(e) => setEvTitle(e.target.value)}
                  placeholder="Ex.: Reunião com cliente"
                />
              </div>
              <div>
                <FieldLabel>Tipo</FieldLabel>
                <Select
                  value={evKind}
                  onChange={(e) =>
                    setEvKind(e.target.value as 'appointment' | 'meeting' | 'task' | 'personal')
                  }
                >
                  <option value="appointment">Atendimento</option>
                  <option value="meeting">Reunião</option>
                  <option value="personal">Pessoal</option>
                </Select>
              </div>
              <div>
                <FieldLabel>Cliente (opcional)</FieldLabel>
                <Select value={evClientId} onChange={(e) => setEvClientId(e.target.value)}>
                  <option value="">Sem cliente</option>
                  {(clientsQuery.data ?? []).map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.fullName}
                    </option>
                  ))}
                </Select>
              </div>
              <div>
                <FieldLabel required>Data</FieldLabel>
                <Input type="date" value={evDate} onChange={(e) => setEvDate(e.target.value)} />
              </div>
              <div>
                <FieldLabel required>Hora</FieldLabel>
                <Input type="time" value={evTime} onChange={(e) => setEvTime(e.target.value)} />
              </div>
              <div>
                <FieldLabel>Observação</FieldLabel>
                <Input value={evDesc} onChange={(e) => setEvDesc(e.target.value)} />
              </div>
              <div className="md:col-span-3 flex gap-2">
                <Button size="sm" type="submit">
                  Salvar Compromisso
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setShowNewForm(false)}>
                  Cancelar
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {viewMode === 'month' && (
        <div className="border border-[var(--border-subtle)] rounded-md overflow-hidden bg-[var(--bg-surface)]">
          <div className="grid grid-cols-7 border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[11px] font-semibold text-center py-1.5">
            {['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'].map((d) => (
              <div key={d}>{d}</div>
            ))}
          </div>
          <div className="grid grid-cols-7">
            {range.days.map((dayIso) => {
              const dayItems = itemsByDate.get(dayIso) ?? [];
              const isToday = dayIso === todayIso;
              const inMonth = dayIso.slice(0, 7) === anchorDate.slice(0, 7);
              return (
                <div
                  key={dayIso}
                  onClick={() => {
                    setAnchorDate(dayIso);
                    setViewMode('day');
                  }}
                  className={`min-h-24 p-1.5 border-r border-b border-[var(--border-subtle)] cursor-pointer hover:bg-[var(--bg-elevated)]/40 ${
                    !inMonth ? 'opacity-45' : ''
                  }`}
                >
                  <div className="flex justify-between items-center mb-1">
                    <span
                      className={`text-[11px] font-medium px-1.5 py-0.5 rounded ${
                        isToday ? 'bg-[#14263D] text-[#D6B47A] font-bold' : ''
                      }`}
                    >
                      {dayIso.slice(8, 10)}
                    </span>
                  </div>
                  <div className="space-y-1">
                    {dayItems.slice(0, 3).map((it) => {
                      const style = KIND_STYLE[it.eventKind] ?? KIND_STYLE['appointment']!;
                      return (
                        <div
                          key={it.id}
                          className={`text-[10px] px-1 py-0.5 rounded border truncate ${style.colorClass}`}
                        >
                          {it.title}
                        </div>
                      );
                    })}
                    {dayItems.length > 3 && (
                      <div className="text-[10px] text-[var(--text-secondary)]">
                        +{dayItems.length - 3} mais
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {viewMode === 'week' && (
        <div className="grid grid-cols-1 md:grid-cols-7 gap-2">
          {range.days.map((dayIso) => {
            const dayItems = itemsByDate.get(dayIso) ?? [];
            return (
              <Card key={dayIso} className={dayIso === todayIso ? 'border-[#D6B47A]' : ''}>
                <CardHeader className="py-2 px-3">
                  <span className="text-xs font-semibold">{dayIso.split('-').reverse().join('/')}</span>
                </CardHeader>
                <CardContent className="p-2 space-y-1.5">
                  {dayItems.length === 0 ? (
                    <div className="text-[11px] text-[var(--text-secondary)]">Livre</div>
                  ) : (
                    dayItems.map((it) => {
                      const style = KIND_STYLE[it.eventKind] ?? KIND_STYLE['appointment']!;
                      return (
                        <div key={it.id} className={`p-1.5 rounded border text-[11px] ${style.colorClass}`}>
                          <div className="font-medium">{it.title}</div>
                          {it.clientName && (
                            <div className="text-[10px] opacity-80">{it.clientName}</div>
                          )}
                        </div>
                      );
                    })
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {(viewMode === 'day' || viewMode === 'list' || viewMode === 'timeline') && (
        <Card>
          <CardHeader>
            <span className="text-sm font-semibold">
              {viewMode === 'day'
                ? `Compromissos de ${anchorDate.split('-').reverse().join('/')}`
                : viewMode === 'timeline'
                  ? 'Linha do Tempo Cronológica'
                  : 'Lista Completa do Período'}
            </span>
          </CardHeader>
          <CardContent className="divide-y divide-[var(--border-subtle)] p-0">
            {items.length === 0 ? (
              <div className="p-6 text-xs text-[var(--text-secondary)]">
                Nenhum evento encontrado neste intervalo.
              </div>
            ) : (
              items.map((it) => {
                const style = KIND_STYLE[it.eventKind] ?? KIND_STYLE['appointment']!;
                const canDeleteDirect =
                  !it.deadlineId && !it.hearingId && !it.id.startsWith('task-');
                return (
                  <div key={it.id} className="p-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <Badge variant="neutral">{style.label}</Badge>
                        {it.isPreliminary && <Badge variant="warning">Preliminar</Badge>}
                        <span className="text-xs font-semibold truncate">{it.title}</span>
                      </div>
                      <div className="text-[11px] text-[var(--text-secondary)] mt-0.5">
                        {it.startAt}
                        {it.clientName ? ` • ${it.clientName}` : ''}
                        {it.description ? ` • ${it.description}` : ''}
                      </div>
                    </div>
                    {canDeleteDirect && (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => void handleDeleteEvent(it.id)}
                      >
                        <Trash2 className="h-3.5 w-3.5 text-[#B91C1C]" />
                      </Button>
                    )}
                  </div>
                );
              })
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
