import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  CalendarClock,
  CheckCircle2,
  Clock,
  FileCheck2,
  SunMedium,
} from 'lucide-react';
import type { ModuleId } from '@shared/navigation';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardHeader } from '../../components/ui/Card';
import { Badge } from '../../components/ui/Badge';
import { unwrapIpc } from '../../lib/ipc';

export function MyDayPage({ onNavigate }: { onNavigate: (moduleId: ModuleId) => void }) {
  const queryClient = useQueryClient();

  const myDayQuery = useQuery({
    queryKey: ['my-day'],
    queryFn: () => unwrapIpc(window.jurisflow.dashboard.getMyDay()),
  });

  const completeTask = async (id: string) => {
    await unwrapIpc(window.jurisflow.tasks.updateStatus(id, 'done'));
    await queryClient.invalidateQueries({ queryKey: ['my-day'] });
    await queryClient.invalidateQueries({ queryKey: ['tasks'] });
    await queryClient.invalidateQueries({ queryKey: ['dashboard-summary'] });
  };

  const data = myDayQuery.data;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="h-9 w-9 rounded-lg bg-[#D6B47A]/20 text-[#8A692C] dark:text-[#D6B47A] flex items-center justify-center">
            <SunMedium className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-lg font-semibold">Meu Dia</h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Produtividade diária • Data de referência:{' '}
              {data ? data.todayIso.split('-').reverse().join('/') : '...'}
            </p>
          </div>
        </div>
        <Button size="sm" variant="outline" onClick={() => onNavigate('tasks')}>
          Gerenciar Todas as Tarefas
        </Button>
      </div>

      {!data ? (
        <div className="text-xs text-[var(--text-secondary)]">Carregando resumo do dia...</div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <Card>
            <CardHeader className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-semibold">
                <AlertCircle className="h-4 w-4 text-[#B91C1C]" />
                Tarefas Atrasadas
              </div>
              <Badge variant={data.overdueTasks.length > 0 ? 'danger' : 'success'}>
                {data.overdueTasks.length}
              </Badge>
            </CardHeader>
            <CardContent className="divide-y divide-[var(--border-subtle)] p-0">
              {data.overdueTasks.length === 0 ? (
                <div className="p-4 text-xs text-[var(--text-secondary)]">
                  Nenhuma tarefa atrasada no momento.
                </div>
              ) : (
                data.overdueTasks.map((t) => (
                  <div key={t.id} className="p-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-xs font-medium truncate">{t.title}</div>
                      <div className="text-[11px] text-[var(--text-secondary)]">
                        Vencimento: {t.dueAt?.slice(0, 10).split('-').reverse().join('/')}
                        {t.clientName ? ` • ${t.clientName}` : ''}
                      </div>
                    </div>
                    <Button size="sm" variant="outline" onClick={() => void completeTask(t.id)}>
                      <CheckCircle2 className="h-3.5 w-3.5 text-[#168B76]" />
                      Concluir
                    </Button>
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-semibold">
                <Clock className="h-4 w-4 text-[#D6B47A]" />
                Compromissos & Tarefas de Hoje / Próximos Dias
              </div>
              <Badge variant="accent">
                {data.todayTasks.length + data.upcomingTasks.length}
              </Badge>
            </CardHeader>
            <CardContent className="divide-y divide-[var(--border-subtle)] p-0">
              {data.todayTasks.length + data.upcomingTasks.length === 0 ? (
                <div className="p-4 text-xs text-[var(--text-secondary)]">
                  Nenhuma tarefa pendente para hoje ou próximos 7 dias.
                </div>
              ) : (
                [...data.todayTasks, ...data.upcomingTasks].map((t) => (
                  <div key={t.id} className="p-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-xs font-medium truncate">{t.title}</div>
                      <div className="text-[11px] text-[var(--text-secondary)]">
                        {t.dueAt
                          ? `Previsto: ${t.dueAt.slice(0, 10).split('-').reverse().join('/')}`
                          : 'Sem data definida'}
                        {t.clientName ? ` • ${t.clientName}` : ''}
                      </div>
                    </div>
                    <Button size="sm" variant="outline" onClick={() => void completeTask(t.id)}>
                      <CheckCircle2 className="h-3.5 w-3.5 text-[#168B76]" />
                      Concluir
                    </Button>
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-semibold">
                <FileCheck2 className="h-4 w-4 text-[#B45309]" />
                Processos Aguardando Protocolo
              </div>
              <Badge variant="warning">{data.awaitingFilingProcesses.length}</Badge>
            </CardHeader>
            <CardContent className="divide-y divide-[var(--border-subtle)] p-0">
              {data.awaitingFilingProcesses.length === 0 ? (
                <div className="p-4 text-xs text-[var(--text-secondary)]">
                  Nenhum processo pendente de protocolo.
                </div>
              ) : (
                data.awaitingFilingProcesses.map((p) => (
                  <div key={p.id} className="p-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-xs font-medium truncate">{p.caseTitle}</div>
                      <div className="text-[11px] text-[var(--text-secondary)]">
                        {p.clientName} •{' '}
                        {p.processKind === 'judicial' ? 'Judicial' : 'Administrativo'}
                      </div>
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        onNavigate(
                          p.processKind === 'judicial' ? 'judicial_processes' : 'admin_processes',
                        )
                      }
                    >
                      Protocolar
                    </Button>
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-semibold">
                <CalendarClock className="h-4 w-4 text-[#168B76]" />
                Cartões Kanban com Vencimento Próximo
              </div>
              <Badge variant="neutral">{data.upcomingCards.length}</Badge>
            </CardHeader>
            <CardContent className="divide-y divide-[var(--border-subtle)] p-0">
              {data.upcomingCards.length === 0 ? (
                <div className="p-4 text-xs text-[var(--text-secondary)]">
                  Nenhum cartão Kanban com vencimento nos próximos 7 dias.
                </div>
              ) : (
                data.upcomingCards.map((c) => (
                  <div key={c.id} className="p-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-xs font-medium truncate">{c.title}</div>
                      <div className="text-[11px] text-[var(--text-secondary)]">
                        Vence em: {c.dueDate?.slice(0, 10).split('-').reverse().join('/')}
                        {c.nextAction ? ` • Próx.: ${c.nextAction}` : ''}
                      </div>
                    </div>
                    <Button size="sm" variant="ghost" onClick={() => onNavigate('kanban')}>
                      Abrir Quadro
                    </Button>
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-semibold">
                <Clock className="h-4 w-4 text-[#B91C1C]" />
                Prazos Críticos (Vencidos / Hoje / 7 dias)
              </div>
              <Badge
                variant={data.overdueDeadlines.length > 0 ? 'danger' : 'accent'}
              >
                {data.overdueDeadlines.length +
                  data.todayDeadlines.length +
                  data.upcomingDeadlines.length}
              </Badge>
            </CardHeader>
            <CardContent className="divide-y divide-[var(--border-subtle)] p-0">
              {data.overdueDeadlines.length +
                data.todayDeadlines.length +
                data.upcomingDeadlines.length ===
              0 ? (
                <div className="p-4 text-xs text-[var(--text-secondary)]">
                  Nenhum prazo vencido ou previsto nos próximos 7 dias.
                </div>
              ) : (
                [
                  ...data.overdueDeadlines,
                  ...data.todayDeadlines,
                  ...data.upcomingDeadlines,
                ].map((dl) => (
                  <div key={dl.id} className="p-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-xs font-medium truncate">
                        {dl.title}{' '}
                        {dl.isPreliminary && (
                          <span className="text-[#B45309]">[Preliminar]</span>
                        )}
                      </div>
                      <div className="text-[11px] text-[var(--text-secondary)]">
                        Vence em: {dl.effectiveDueAt}
                        {dl.clientName ? ` • ${dl.clientName}` : ''}
                      </div>
                    </div>
                    <Button size="sm" variant="outline" onClick={() => onNavigate('deadlines')}>
                      Ver Prazo
                    </Button>
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-semibold">
                <CalendarClock className="h-4 w-4 text-[#D6B47A]" />
                Audiências de Hoje
              </div>
              <Badge variant="accent">{data.todayHearings.length}</Badge>
            </CardHeader>
            <CardContent className="divide-y divide-[var(--border-subtle)] p-0">
              {data.todayHearings.length === 0 ? (
                <div className="p-4 text-xs text-[var(--text-secondary)]">
                  Nenhuma audiência agendada para hoje.
                </div>
              ) : (
                data.todayHearings.map((h) => (
                  <div key={h.id} className="p-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-xs font-medium truncate">{h.title}</div>
                      <div className="text-[11px] text-[var(--text-secondary)]">
                        {h.scheduledAt.replace('T', ' às ')} • {h.modality}
                        {h.clientName ? ` • ${h.clientName}` : ''}
                      </div>
                    </div>
                    <Button size="sm" variant="outline" onClick={() => onNavigate('hearings')}>
                      Abrir
                    </Button>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
