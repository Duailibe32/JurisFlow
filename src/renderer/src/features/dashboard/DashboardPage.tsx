import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Activity,
  Briefcase,
  CalendarClock,
  CheckSquare,
  Clock,
  Eye,
  EyeOff,
  Gavel,
  Kanban,
  Plus,
  SlidersHorizontal,
  Users,
  Wallet,
} from 'lucide-react';
import type { ModuleId } from '@shared/navigation';
import type { SystemStatusDto } from '@shared/schemas/ipc';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardHeader } from '../../components/ui/Card';
import { Badge } from '../../components/ui/Badge';
import { unwrapIpc } from '../../lib/ipc';

const WIDGET_LABELS: Record<string, string> = {
  kpis_clients: 'Indicadores de Clientes e Casos',
  kpis_processes: 'Indicadores de Processos e Protocolos',
  kpis_tasks: 'Indicadores de Tarefas',
  kpis_deadlines: 'Indicadores de Prazos e Audiências',
  kpis_finance: 'Indicadores Financeiros (Escritório vs Terceiros)',
  cases_by_area: 'Distribuição de Casos por Área Jurídica',
  recent_activities: 'Atividades Recentes do Escritório',
};

function formatBrlDashboard(cents: number): string {
  return (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

export function DashboardPage({
  status,
  onNavigate,
}: {
  status: SystemStatusDto;
  onNavigate: (moduleId: ModuleId) => void;
}) {
  const queryClient = useQueryClient();
  const [customizing, setCustomizing] = useState(false);

  const summaryQuery = useQuery({
    queryKey: ['dashboard-summary'],
    queryFn: () => unwrapIpc(window.jurisflow.dashboard.getSummary()),
  });

  const officeQuery = useQuery({
    queryKey: ['office'],
    queryFn: () => unwrapIpc(window.jurisflow.office.get()),
  });

  const data = summaryQuery.data;
  const hidden = new Set(data?.widgetPrefs.hiddenWidgets ?? []);

  const toggleWidget = async (widgetId: string) => {
    if (!data) return;
    const nextHidden = hidden.has(widgetId)
      ? data.widgetPrefs.hiddenWidgets.filter((id) => id !== widgetId)
      : [...data.widgetPrefs.hiddenWidgets, widgetId];

    await unwrapIpc(
      window.jurisflow.dashboard.saveWidgets({
        hiddenWidgets: nextHidden,
        widgetOrder: data.widgetPrefs.widgetOrder,
      }),
    );
    await queryClient.invalidateQueries({ queryKey: ['dashboard-summary'] });
  };

  const maxAreaCount = Math.max(
    1,
    ...(data?.casesByArea.map((a) => a.count) ?? [1]),
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold">
            {officeQuery.data?.officeName ?? 'Dashboard Executivo'}
          </h2>
          <p className="text-xs text-[var(--text-secondary)]">
            {officeQuery.data?.lawyerName ?? status.currentUser?.fullName} • OAB{' '}
            {officeQuery.data
              ? `${officeQuery.data.oabNumber}/${officeQuery.data.oabUf}`
              : status.currentUser?.oabDisplay}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Badge variant={data?.lastBackupAt ? 'success' : 'warning'}>
            {data?.lastBackupAt
              ? `Último backup: ${data.lastBackupAt.slice(0, 10).split('-').reverse().join('/')}`
              : 'Backup pendente'}
          </Badge>
          <Button size="sm" onClick={() => onNavigate('clients')}>
            <Plus className="h-3.5 w-3.5" />
            Novo Cliente
          </Button>
          <Button size="sm" variant="secondary" onClick={() => onNavigate('cases')}>
            <Plus className="h-3.5 w-3.5" />
            Novo Caso
          </Button>
          <Button size="sm" variant="secondary" onClick={() => onNavigate('kanban')}>
            <Kanban className="h-3.5 w-3.5" />
            Abrir Kanban
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => setCustomizing((c) => !c)}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            Personalizar
          </Button>
        </div>
      </div>

      {customizing && data && (
        <Card>
          <CardHeader className="text-xs font-semibold">
            Visibilidade dos Widgets do Painel
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            {Object.entries(WIDGET_LABELS).map(([id, label]) => {
              const isHidden = hidden.has(id);
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => void toggleWidget(id)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border text-xs cursor-pointer ${
                    isHidden
                      ? 'border-[var(--border-subtle)] text-[var(--text-secondary)] opacity-70'
                      : 'border-[#168B76] bg-[#168B76]/10 font-medium'
                  }`}
                >
                  {isHidden ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5 text-[#168B76]" />}
                  {label}
                </button>
              );
            })}
          </CardContent>
        </Card>
      )}

      {!data ? (
        <div className="text-xs text-[var(--text-secondary)]">Carregando indicadores...</div>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {!hidden.has('kpis_clients') && (
              <>
                <Card
                  className="cursor-pointer hover:border-[#D6B47A] transition-colors"
                  onClick={() => onNavigate('clients')}
                >
                  <CardContent className="flex items-start justify-between">
                    <div>
                      <div className="text-xs text-[var(--text-secondary)]">Clientes ativos</div>
                      <div className="text-2xl font-semibold mt-1">{data.activeClients}</div>
                      <div className="text-[11px] text-[#168B76] mt-1">
                        +{data.newClientsThisMonth} no mês atual
                      </div>
                    </div>
                    <Users className="h-5 w-5 text-[#14263D] dark:text-[#D6B47A]" />
                  </CardContent>
                </Card>

                <Card
                  className="cursor-pointer hover:border-[#D6B47A] transition-colors"
                  onClick={() => onNavigate('cases')}
                >
                  <CardContent className="flex items-start justify-between">
                    <div>
                      <div className="text-xs text-[var(--text-secondary)]">Casos ativos</div>
                      <div className="text-2xl font-semibold mt-1">{data.activeCases}</div>
                      <div className="text-[11px] text-[var(--text-secondary)] mt-1">
                        Gestão pré e contenciosa
                      </div>
                    </div>
                    <Briefcase className="h-5 w-5 text-[#263D57] dark:text-[#D6B47A]" />
                  </CardContent>
                </Card>
              </>
            )}

            {!hidden.has('kpis_processes') && (
              <Card
                className="cursor-pointer hover:border-[#D6B47A] transition-colors"
                onClick={() => onNavigate('judicial_processes')}
              >
                <CardContent className="flex items-start justify-between">
                  <div>
                    <div className="text-xs text-[var(--text-secondary)]">Processos ativos</div>
                    <div className="text-2xl font-semibold mt-1">
                      {data.judicialProcesses + data.adminProcesses}
                    </div>
                    <div className="text-[11px] text-[var(--text-secondary)] mt-1">
                      {data.judicialProcesses} jud. • {data.adminProcesses} adm. •{' '}
                      <span className="text-[#B45309] font-medium">
                        {data.awaitingFilingProcesses} aguard. protocolo
                      </span>
                    </div>
                  </div>
                  <Gavel className="h-5 w-5 text-[#263D57] dark:text-[#D6B47A]" />
                </CardContent>
              </Card>
            )}

            {!hidden.has('kpis_tasks') && (
              <Card
                className="cursor-pointer hover:border-[#D6B47A] transition-colors"
                onClick={() => onNavigate('tasks')}
              >
                <CardContent className="flex items-start justify-between">
                  <div>
                    <div className="text-xs text-[var(--text-secondary)]">Tarefas pendentes</div>
                    <div className="text-2xl font-semibold mt-1">{data.pendingTasks}</div>
                    <div className="text-[11px] mt-1">
                      {data.overdueTasks > 0 ? (
                        <span className="text-[#B91C1C] font-medium">
                          {data.overdueTasks} atrasada(s)
                        </span>
                      ) : (
                        <span className="text-[#168B76]">Nenhuma atrasada</span>
                      )}
                    </div>
                  </div>
                  <CheckSquare className="h-5 w-5 text-[#168B76]" />
                </CardContent>
              </Card>
            )}
          </div>

          {!hidden.has('kpis_deadlines') && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <Card
                className="cursor-pointer hover:border-[#D6B47A] transition-colors"
                onClick={() => onNavigate('deadlines')}
              >
                <CardContent className="flex items-start justify-between">
                  <div>
                    <div className="text-xs text-[var(--text-secondary)]">Prazos de hoje</div>
                    <div className="text-2xl font-semibold mt-1">{data.deadlinesToday}</div>
                    <div className="text-[11px] text-[var(--text-secondary)] mt-1">
                      {data.pendingConfirmationDeadlines} aguard. confirmação
                    </div>
                  </div>
                  <Clock className="h-5 w-5 text-[#D6B47A]" />
                </CardContent>
              </Card>

              <Card
                className="cursor-pointer hover:border-[#D6B47A] transition-colors"
                onClick={() => onNavigate('deadlines')}
              >
                <CardContent className="flex items-start justify-between">
                  <div>
                    <div className="text-xs text-[var(--text-secondary)]">Prazos vencidos</div>
                    <div className="text-2xl font-semibold mt-1 text-[#B91C1C]">
                      {data.overdueDeadlines}
                    </div>
                    <div className="text-[11px] text-[var(--text-secondary)] mt-1">
                      Atenção imediata
                    </div>
                  </div>
                  <Clock className="h-5 w-5 text-[#B91C1C]" />
                </CardContent>
              </Card>

              <Card
                className="cursor-pointer hover:border-[#D6B47A] transition-colors"
                onClick={() => onNavigate('deadlines')}
              >
                <CardContent className="flex items-start justify-between">
                  <div>
                    <div className="text-xs text-[var(--text-secondary)]">Prazos próximos 7 dias</div>
                    <div className="text-2xl font-semibold mt-1">{data.deadlinesNext7Days}</div>
                    <div className="text-[11px] text-[#168B76] mt-1">Janela semanal ativa</div>
                  </div>
                  <CalendarClock className="h-5 w-5 text-[#168B76]" />
                </CardContent>
              </Card>

              <Card
                className="cursor-pointer hover:border-[#D6B47A] transition-colors"
                onClick={() => onNavigate('hearings')}
              >
                <CardContent className="flex items-start justify-between">
                  <div>
                    <div className="text-xs text-[var(--text-secondary)]">Audiências próximas</div>
                    <div className="text-2xl font-semibold mt-1">{data.upcomingHearings}</div>
                    <div className="text-[11px] text-[var(--text-secondary)] mt-1">
                      {data.unreadNotifications} notificação(ões) não lida(s)
                    </div>
                  </div>
                  <Gavel className="h-5 w-5 text-[#263D57] dark:text-[#D6B47A]" />
                </CardContent>
              </Card>
            </div>
          )}

          {!hidden.has('kpis_finance') && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <Card
                className="cursor-pointer hover:border-[#D6B47A] transition-colors"
                onClick={() => onNavigate('financial')}
              >
                <CardContent className="flex items-start justify-between">
                  <div>
                    <div className="text-xs text-[var(--text-secondary)]">Honorários a receber</div>
                    <div className="text-lg font-semibold mt-1">
                      {formatBrlDashboard(data.feesReceivableCents)}
                    </div>
                    <div className="text-[11px] text-[var(--text-secondary)] mt-1">
                      Conta Escritório
                    </div>
                  </div>
                  <Wallet className="h-5 w-5 text-[#263D57] dark:text-[#D6B47A]" />
                </CardContent>
              </Card>

              <Card
                className="cursor-pointer hover:border-[#D6B47A] transition-colors"
                onClick={() => onNavigate('financial')}
              >
                <CardContent className="flex items-start justify-between">
                  <div>
                    <div className="text-xs text-[var(--text-secondary)]">Honorários recebidos (mês)</div>
                    <div className="text-lg font-semibold text-[#168B76] mt-1">
                      {formatBrlDashboard(data.feesReceivedMonthCents)}
                    </div>
                    <div className="text-[11px] text-[var(--text-secondary)] mt-1">
                      Receita própria realizada
                    </div>
                  </div>
                  <Wallet className="h-5 w-5 text-[#168B76]" />
                </CardContent>
              </Card>

              <Card
                className="cursor-pointer hover:border-[#D6B47A] transition-colors"
                onClick={() => onNavigate('financial')}
              >
                <CardContent className="flex items-start justify-between">
                  <div>
                    <div className="text-xs text-[var(--text-secondary)]">Despesas do escritório (mês)</div>
                    <div className="text-lg font-semibold mt-1">
                      {formatBrlDashboard(data.officeExpensesMonthCents)}
                    </div>
                    <div className="text-[11px] text-[var(--text-secondary)] mt-1">
                      Custos liquidados
                    </div>
                  </div>
                  <Wallet className="h-5 w-5 text-[#B45309]" />
                </CardContent>
              </Card>

              <Card
                className="cursor-pointer hover:border-[#D6B47A] transition-colors"
                onClick={() => onNavigate('financial')}
              >
                <CardContent className="flex items-start justify-between">
                  <div>
                    <div className="text-xs text-[var(--text-secondary)]">Valores de clientes</div>
                    <div className="text-lg font-semibold text-[#D6B47A] mt-1">
                      {formatBrlDashboard(data.clientFundsBalanceCents)}
                    </div>
                    <div className="text-[11px] text-[var(--text-secondary)] mt-1">
                      Conta terceiros separada
                    </div>
                  </div>
                  <Wallet className="h-5 w-5 text-[#D6B47A]" />
                </CardContent>
              </Card>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Panorama Financeiro SVG */}
            <Card>
              <CardHeader className="flex items-center justify-between">
                <span className="text-sm font-semibold">Panorama Financeiro (Escritório vs. Terceiros)</span>
                <Badge variant="neutral">Centavos Inteiros</Badge>
              </CardHeader>
              <CardContent className="space-y-3">
                {(() => {
                  const bars = [
                    { label: 'A Receber', cents: data.feesReceivableCents, color: '#263D57' },
                    { label: 'Recebido (mês)', cents: data.feesReceivedMonthCents, color: '#168B76' },
                    { label: 'Despesas (mês)', cents: data.officeExpensesMonthCents, color: '#B45309' },
                    { label: 'Terceiros', cents: data.clientFundsBalanceCents, color: '#D6B47A' },
                  ];
                  const maxCents = Math.max(100, ...bars.map((b) => b.cents));
                  return (
                    <div className="space-y-2.5">
                      <svg viewBox="0 0 420 130" className="w-full h-32 overflow-visible" aria-label="Gráfico Financeiro">
                        {bars.map((bar, idx) => {
                          const x = 18 + idx * 100;
                          const h = bar.cents > 0 ? Math.max(10, Math.round((bar.cents / maxCents) * 86)) : 4;
                          const y = 98 - h;
                          return (
                            <g key={bar.label}>
                              <rect x={x} y={10} width="64" height="88" rx="6" fill="currentColor" opacity="0.06" />
                              <rect x={x} y={y} width="64" height={h} rx="6" fill={bar.color} />
                              <text x={x + 32} y={118} textAnchor="middle" fill="currentColor" opacity="0.72" fontSize="10">
                                {bar.label}
                              </text>
                            </g>
                          );
                        })}
                      </svg>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] tabular-nums">
                        {bars.map((bar) => (
                          <div key={bar.label} className="p-2 rounded-lg bg-[var(--bg-elevated)]/60">
                            <div className="flex items-center gap-1.5 text-[var(--text-secondary)]">
                              <span className="h-2 w-2 rounded-full shrink-0" style={{ backgroundColor: bar.color }} />
                              <span>{bar.label}</span>
                            </div>
                            <div className="font-semibold mt-0.5">{formatBrlDashboard(bar.cents)}</div>
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })()}
              </CardContent>
            </Card>

            {/* Saúde dos Prazos Processuais SVG */}
            <Card>
              <CardHeader className="flex items-center justify-between">
                <span className="text-sm font-semibold">Saúde dos Prazos &amp; Pendências</span>
                <Badge variant={data.overdueDeadlines > 0 ? 'danger' : 'success'}>
                  {data.overdueDeadlines > 0 ? `${data.overdueDeadlines} vencido(s)` : 'Sob controle'}
                </Badge>
              </CardHeader>
              <CardContent className="flex flex-col sm:flex-row items-center gap-5">
                {(() => {
                  const total =
                    data.deadlinesToday +
                    data.deadlinesNext7Days +
                    data.overdueDeadlines +
                    data.pendingConfirmationDeadlines;
                  const safeTotal = Math.max(1, total);
                  const r = 42;
                  const circ = 2 * Math.PI * r;
                  const segments = [
                    { label: 'Hoje', count: data.deadlinesToday, color: '#D6B47A' },
                    { label: 'Próx. 7 dias', count: data.deadlinesNext7Days, color: '#168B76' },
                    { label: 'Vencidos', count: data.overdueDeadlines, color: '#B91C1C' },
                    { label: 'Aguard. confirmação', count: data.pendingConfirmationDeadlines, color: '#263D57' },
                  ];
                  let offsetAcc = 0;
                  return (
                    <>
                      <svg viewBox="0 0 110 110" className="w-28 h-28 shrink-0" aria-label="Gráfico de Prazos">
                        <circle cx="55" cy="55" r={r} fill="none" stroke="currentColor" opacity="0.1" strokeWidth="14" />
                        {total > 0 &&
                          segments.map((seg) => {
                            if (seg.count <= 0) return null;
                            const len = (seg.count / safeTotal) * circ;
                            const currentOffset = -offsetAcc;
                            offsetAcc += len;
                            return (
                              <circle
                                key={seg.label}
                                cx="55"
                                cy="55"
                                r={r}
                                fill="none"
                                stroke={seg.color}
                                strokeWidth="14"
                                strokeDasharray={`${len} ${circ}`}
                                strokeDashoffset={currentOffset}
                                transform="rotate(-90 55 55)"
                              />
                            );
                          })}
                        <text x="55" y="53" textAnchor="middle" fill="currentColor" fontSize="18" fontWeight="700">
                          {total}
                        </text>
                        <text x="55" y="67" textAnchor="middle" fill="currentColor" opacity="0.65" fontSize="9">
                          registros
                        </text>
                      </svg>
                      <div className="flex-1 w-full space-y-1.5 text-xs tabular-nums">
                        {segments.map((seg) => (
                          <div
                            key={seg.label}
                            className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-[var(--bg-elevated)]/50"
                          >
                            <span className="flex items-center gap-2">
                              <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: seg.color }} />
                              <span>{seg.label}</span>
                            </span>
                            <span className="font-semibold">{seg.count}</span>
                          </div>
                        ))}
                      </div>
                    </>
                  );
                })()}
              </CardContent>
            </Card>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {!hidden.has('cases_by_area') && (
              <Card>
                <CardHeader className="flex items-center justify-between">
                  <span className="text-sm font-semibold">Distribuição de Casos por Área</span>
                  <Badge variant="neutral">Dados Reais</Badge>
                </CardHeader>
                <CardContent className="space-y-2.5">
                  {data.casesByArea.map((area) => {
                    const pct = Math.round((area.count / maxAreaCount) * 100);
                    return (
                      <div key={area.areaId} className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-medium">{area.areaName}</span>
                          <span className="text-[var(--text-secondary)]">{area.count} caso(s)</span>
                        </div>
                        <div className="h-2 rounded-full bg-[var(--bg-elevated)] overflow-hidden">
                          <div
                            className="h-full rounded-full transition-all"
                            style={{
                              width: `${area.count > 0 ? Math.max(6, pct) : 0}%`,
                              backgroundColor: area.colorHex,
                            }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </CardContent>
              </Card>
            )}

            {!hidden.has('recent_activities') && (
              <Card>
                <CardHeader className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-sm font-semibold">
                    <Activity className="h-4 w-4 text-[var(--text-secondary)]" />
                    Histórico Recente de Atividades
                  </div>
                  <Badge variant="success">Auditoria Ativa</Badge>
                </CardHeader>
                <CardContent className="divide-y divide-[var(--border-subtle)] p-0">
                  {data.recentActivities.length === 0 ? (
                    <div className="p-4 text-xs text-[var(--text-secondary)]">
                      Nenhuma atividade registrada.
                    </div>
                  ) : (
                    data.recentActivities.map((act) => (
                      <div
                        key={act.id}
                        className="px-4 py-2 flex items-center justify-between gap-2 text-xs"
                      >
                        <div>
                          <span className="font-medium">{act.action}</span>
                          <span className="text-[var(--text-secondary)] ml-2">
                            ({act.entityType})
                          </span>
                        </div>
                        <span className="font-mono text-[11px] text-[var(--text-secondary)] shrink-0">
                          {act.occurredAt.slice(0, 16).replace('T', ' ')}
                        </span>
                      </div>
                    ))
                  )}
                </CardContent>
              </Card>
            )}
          </div>
        </>
      )}
    </div>
  );
}
