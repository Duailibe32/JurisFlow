import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Calculator,
  BarChart3,
  Bell,
  Bot,
  Briefcase,
  Calendar,
  CalendarClock,
  CheckCheck,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Clock,
  FileSearch,
  FileText,
  FolderClosed,
  FolderLock,
  Gavel,
  HardDriveDownload,
  Inbox,
  Kanban,
  Landmark,
  LayoutDashboard,
  Lock,
  MessageSquare,
  Moon,
  Play,
  Plus,
  Scale,
  Search,
  Settings,
  Square,
  Sun,
  SunMedium,
  Timer,
  Users,
  Wallet,
  Workflow,
  X,
} from 'lucide-react';
import {
  NAVIGATION_GROUPS,
  NAVIGATION_MODULES,
  type ModuleId,
} from '@shared/navigation';
import type { ThemeMode } from '@shared/schemas/auth';
import type { SystemStatusDto } from '@shared/schemas/ipc';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { Input, Select } from '../../components/ui/Input';
import { QuickCreateModal } from '../../components/QuickCreateModal';
import { ErrorBoundary } from '../../components/ErrorBoundary';
import { unwrapIpc } from '../../lib/ipc';

function LiveTimerElapsed({ startedAt }: { startedAt: string }) {
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, [startedAt]);

  const secs = Math.max(0, Math.floor((nowMs - new Date(startedAt).getTime()) / 1000));
  const h = String(Math.floor(secs / 3600)).padStart(2, '0');
  const m = String(Math.floor((secs % 3600) / 60)).padStart(2, '0');
  const s = String(secs % 60).padStart(2, '0');
  return <span className="font-mono text-[11px]">{`${h}:${m}:${s}`}</span>;
}

const DashboardPage = lazy(() =>
  import('../dashboard/DashboardPage').then((m) => ({ default: m.DashboardPage })),
);
const MyDayPage = lazy(() =>
  import('../myday/MyDayPage').then((m) => ({ default: m.MyDayPage })),
);
const InboxPage = lazy(() =>
  import('../inbox/InboxPage').then((m) => ({ default: m.InboxPage })),
);
const ClientsPage = lazy(() =>
  import('../clients/ClientsPage').then((m) => ({ default: m.ClientsPage })),
);
const AppointmentsPage = lazy(() =>
  import('../appointments/AppointmentsPage').then((m) => ({ default: m.AppointmentsPage })),
);
const CasesPage = lazy(() =>
  import('../cases/CasesPage').then((m) => ({ default: m.CasesPage })),
);
const ProcessesPage = lazy(() =>
  import('../processes/ProcessesPage').then((m) => ({ default: m.ProcessesPage })),
);
const KanbanPage = lazy(() =>
  import('../kanban/KanbanPage').then((m) => ({ default: m.KanbanPage })),
);
const TasksPage = lazy(() =>
  import('../tasks/TasksPage').then((m) => ({ default: m.TasksPage })),
);
const TriagePage = lazy(() =>
  import('../triage/TriagePage').then((m) => ({ default: m.TriagePage })),
);
const DocumentsPage = lazy(() =>
  import('../documents/DocumentsPage').then((m) => ({ default: m.DocumentsPage })),
);
const VaultPage = lazy(() =>
  import('../vault/VaultPage').then((m) => ({ default: m.VaultPage })),
);
const AgendaPage = lazy(() =>
  import('../agenda/AgendaPage').then((m) => ({ default: m.AgendaPage })),
);
const DeadlinesPage = lazy(() =>
  import('../deadlines/DeadlinesPage').then((m) => ({ default: m.DeadlinesPage })),
);
const HearingsPage = lazy(() =>
  import('../hearings/HearingsPage').then((m) => ({ default: m.HearingsPage })),
);
const PetitionsPage = lazy(() =>
  import('../petitions/PetitionsPage').then((m) => ({ default: m.PetitionsPage })),
);
const AiAssistantPage = lazy(() =>
  import('../ai/AiAssistantPage').then((m) => ({ default: m.AiAssistantPage })),
);
const CommunicationPage = lazy(() =>
  import('../communication/CommunicationPage').then((m) => ({ default: m.CommunicationPage })),
);
const FinancePage = lazy(() =>
  import('../finance/FinancePage').then((m) => ({ default: m.FinancePage })),
);
const CalculatorsPage = lazy(() =>
  import('../calculators/CalculatorsPage').then((m) => ({ default: m.CalculatorsPage })),
);
const ReportsPage = lazy(() =>
  import('../reports/ReportsPage').then((m) => ({ default: m.ReportsPage })),
);
const AutomationsPage = lazy(() =>
  import('../automations/AutomationsPage').then((m) => ({ default: m.AutomationsPage })),
);
const BackupPage = lazy(() =>
  import('../backup/BackupPage').then((m) => ({ default: m.BackupPage })),
);
const SettingsPage = lazy(() =>
  import('../settings/SettingsPage').then((m) => ({ default: m.SettingsPage })),
);

const MODULE_ICONS: Record<ModuleId, React.ComponentType<{ className?: string }>> = {
  dashboard: LayoutDashboard,
  my_day: SunMedium,
  inbox: Inbox,
  agenda: Calendar,
  kanban: Kanban,
  clients: Users,
  appointments: MessageSquare,
  cases: Briefcase,
  judicial_processes: Gavel,
  admin_processes: Landmark,
  documents: FolderClosed,
  triage: FileSearch,
  deadlines: Clock,
  hearings: CalendarClock,
  tasks: CheckSquare,
  petitions: FileText,
  ai_assistant: Bot,
  communication: MessageSquare,
  financial: Wallet,
  calculators: Calculator,
  reports: BarChart3,
  automations: Workflow,
  vault: FolderLock,
  backup: HardDriveDownload,
  settings: Settings,
};

export function AppShell({
  status,
  onStatusChanged,
}: {
  status: SystemStatusDto;
  onStatusChanged: (next: SystemStatusDto) => void;
}) {
  const queryClient = useQueryClient();
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [openTabs, setOpenTabs] = useState<ModuleId[]>(['dashboard']);
  const [activeModule, setActiveModule] = useState<ModuleId>('dashboard');
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [commandSearch, setCommandSearch] = useState('');
  const [quickCreateOpen, setQuickCreateOpen] = useState(false);
  const [timerPopoverOpen, setTimerPopoverOpen] = useState(false);
  const [timerCaseId, setTimerCaseId] = useState('');
  const [timerDesc, setTimerDesc] = useState('');
  const [timerRateReais, setTimerRateReais] = useState('250');
  const [notifOpen, setNotifOpen] = useState(false);
  const lastHeartbeatRef = useRef<number>(0);

  const timeSummaryQuery = useQuery({
    queryKey: ['time-tracking'],
    queryFn: () => unwrapIpc(window.jurisflow.timeTracking.list()),
    refetchInterval: 30_000,
  });

  const shellCasesQuery = useQuery({
    queryKey: ['cases-mini'],
    queryFn: () => unwrapIpc(window.jurisflow.cases.list({ search: '', status: 'all' })),
    enabled: timerPopoverOpen,
  });

  const activeTimer = timeSummaryQuery.data?.activeEntry ?? null;

  const handleStartQuickTimer = async () => {
    try {
      const rate = Math.max(0, Math.round(Number(timerRateReais.replace(',', '.')) * 100) || 0);
      await unwrapIpc(
        window.jurisflow.timeTracking.start({
          caseId: timerCaseId || null,
          description: timerDesc.trim() || 'Atuação consultiva / processual',
          hourlyRateCents: rate,
          billable: true,
        }),
      );
      setTimerPopoverOpen(false);
      setTimerDesc('');
      await queryClient.invalidateQueries({ queryKey: ['time-tracking'] });
    } catch {
      setTimerPopoverOpen(false);
    }
  };

  const handleStopQuickTimer = async () => {
    if (!activeTimer) return;
    try {
      await unwrapIpc(window.jurisflow.timeTracking.stop({ id: activeTimer.id }));
      await queryClient.invalidateQueries({ queryKey: ['time-tracking'] });
    } catch {
      // ignora erro de parada concorrente
    }
  };

  const notifQuery = useQuery({
    queryKey: ['notifications-list'],
    queryFn: () => unwrapIpc(window.jurisflow.notifications.list()),
    refetchInterval: 60_000,
  });

  const navSummaryQuery = useQuery({
    queryKey: ['dashboard-summary'],
    queryFn: () => unwrapIpc(window.jurisflow.dashboard.getSummary()),
    refetchInterval: 60_000,
  });

  const navTriageQuery = useQuery({
    queryKey: ['triage-queue-pending-count'],
    queryFn: () => unwrapIpc(window.jurisflow.triage.listQueue('pending')),
    refetchInterval: 60_000,
  });

  const unreadCount = useMemo(
    () => (notifQuery.data ?? []).filter((n) => n.readAt === null).length,
    [notifQuery.data],
  );

  const sidebarBadges = useMemo<Partial<Record<ModuleId, { count: number; urgent?: boolean }>>>(() => {
    const badges: Partial<Record<ModuleId, { count: number; urgent?: boolean }>> = {};
    if (unreadCount > 0) {
      badges.inbox = { count: unreadCount };
    }
    const triageCount = navTriageQuery.data?.length ?? 0;
    if (triageCount > 0) {
      badges.triage = { count: triageCount };
    }
    const overdue = navSummaryQuery.data?.overdueDeadlines ?? 0;
    const todayDeadlines = navSummaryQuery.data?.deadlinesToday ?? 0;
    if (overdue + todayDeadlines > 0) {
      badges.deadlines = { count: overdue + todayDeadlines, urgent: overdue > 0 };
    }
    return badges;
  }, [unreadCount, navTriageQuery.data, navSummaryQuery.data]);

  const navigateTo = (moduleId: ModuleId) => {
    setOpenTabs((prev) => (prev.includes(moduleId) ? prev : [...prev, moduleId]));
    setActiveModule(moduleId);
    setCommandPaletteOpen(false);
    setCommandSearch('');
  };

  useEffect(() => {
    const offNew = window.jurisflow.notifications.onNew(() => {
      void queryClient.invalidateQueries({ queryKey: ['notifications-list'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard-summary'] });
      void queryClient.invalidateQueries({ queryKey: ['my-day'] });
    });
    const offOpen = window.jurisflow.notifications.onOpenModule((modId) => {
      setOpenTabs((prev) =>
        prev.includes(modId as ModuleId) ? prev : [...prev, modId as ModuleId],
      );
      setActiveModule(modId as ModuleId);
    });
    return () => {
      offNew();
      offOpen();
    };
  }, [queryClient]);

  const closeTab = (moduleId: ModuleId) => {
    if (openTabs.length <= 1) return;
    const nextTabs = openTabs.filter((t) => t !== moduleId);
    setOpenTabs(nextTabs);
    if (activeModule === moduleId && nextTabs[0]) {
      setActiveModule(nextTabs[nextTabs.length - 1] ?? nextTabs[0]);
    }
  };

  const handleLockNow = async () => {
    try {
      const next = await unwrapIpc(window.jurisflow.auth.lock());
      onStatusChanged(next);
    } catch {
      // ignora erro transitório no bloqueio
    }
  };

  const handleCycleTheme = async () => {
    try {
      const order: ThemeMode[] = ['light', 'dark', 'system'];
      const idx = order.indexOf(status.theme);
      const nextTheme = order[(idx + 1) % order.length] ?? 'system';
      const applied = await unwrapIpc(window.jurisflow.system.setTheme(nextTheme));
      onStatusChanged({ ...status, theme: applied });
    } catch {
      // ignora erro ao alternar tema
    }
  };

  // Atalhos globais de produtividade e segurança
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandPaletteOpen((prev) => !prev);
      } else if (e.ctrlKey && e.key.toLowerCase() === 'n') {
        e.preventDefault();
        setQuickCreateOpen(true);
      } else if (e.ctrlKey && e.key.toLowerCase() === 'l') {
        e.preventDefault();
        void unwrapIpc(window.jurisflow.auth.lock()).then(onStatusChanged).catch(() => undefined);
      } else if (e.ctrlKey && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        setSidebarCollapsed((prev) => !prev);
      } else if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        setOpenTabs((prev) => (prev.includes('triage') ? prev : [...prev, 'triage']));
        setActiveModule('triage');
      } else if (e.key === 'Escape') {
        setCommandPaletteOpen(false);
        setQuickCreateOpen(false);
        setTimerPopoverOpen(false);
        setNotifOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onStatusChanged]);

  // Heartbeat de atividade para controle preciso do bloqueio automático
  useEffect(() => {
    const recordActivity = () => {
      const now = Date.now();
      if (now - lastHeartbeatRef.current > 30_000) {
        lastHeartbeatRef.current = now;
        void window.jurisflow.auth.heartbeat();
      }
    };
    window.addEventListener('mousemove', recordActivity);
    window.addEventListener('keydown', recordActivity);
    return () => {
      window.removeEventListener('mousemove', recordActivity);
      window.removeEventListener('keydown', recordActivity);
    };
  }, []);

  const currentModuleDef = useMemo(
    () => NAVIGATION_MODULES.find((m) => m.id === activeModule) ?? NAVIGATION_MODULES[0]!,
    [activeModule],
  );
  const currentGroupDef = useMemo(
    () => NAVIGATION_GROUPS.find((g) => g.id === currentModuleDef.group),
    [currentModuleDef],
  );

  const filteredModules = useMemo(() => {
    const q = commandSearch.trim().toLowerCase();
    if (!q) return NAVIGATION_MODULES;
    return NAVIGATION_MODULES.filter(
      (m) =>
        m.label.toLowerCase().includes(q) ||
        m.description.toLowerCase().includes(q),
    );
  }, [commandSearch]);

  const ftsQuery = useQuery({
    queryKey: ['global-search', commandSearch.trim()],
    queryFn: () =>
      unwrapIpc(
        window.jurisflow.search.global({
          query: commandSearch.trim(),
          limit: 12,
        }),
      ),
    enabled: commandPaletteOpen && commandSearch.trim().length >= 2,
  });

  const routeTargetToModuleId = (target: string): ModuleId => {
    switch (target) {
      case '/clients':
        return 'clients';
      case '/cases':
        return 'cases';
      case '/processes':
        return 'judicial_processes';
      case '/documents':
        return 'documents';
      case '/deadlines':
        return 'deadlines';
      case '/appointments':
        return 'appointments';
      case '/petitions':
        return 'petitions';
      default:
        return 'dashboard';
    }
  };

  return (
    <div className="h-screen w-screen flex flex-col overflow-hidden bg-[var(--bg-app)] text-[var(--text-primary)]">
      {/* Topbar integrada à Titlebar Windows 11 */}
      <header className="h-11 shrink-0 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] pl-3 pr-36 flex items-center justify-between gap-3 titlebar-drag">
        <div className="flex items-center gap-3 min-w-0 titlebar-no-drag">
          <div className="flex items-center gap-2 shrink-0">
            <div className="h-7 w-7 rounded-lg bg-gradient-to-br from-[#0E1A2C] to-[#1D3759] border border-[#D6B47A]/50 text-[#D6B47A] flex items-center justify-center shadow-xs">
              <Scale className="h-4 w-4" />
            </div>
            <span className="text-sm font-semibold tracking-tight">JurisFlow</span>
          </div>
          <span className="text-[var(--text-secondary)] text-xs">/</span>
          <nav aria-label="Breadcrumb" className="text-xs text-[var(--text-secondary)] truncate">
            <span>{currentGroupDef?.label}</span>
            <span className="mx-1.5">&rsaquo;</span>
            <span className="font-medium text-[var(--text-primary)]">{currentModuleDef.label}</span>
          </nav>
        </div>

        <button
          type="button"
          onClick={() => setCommandPaletteOpen(true)}
          className="hidden sm:flex items-center justify-between w-72 h-7.5 px-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-xs text-[var(--text-secondary)] hover:border-[#D6B47A] cursor-pointer titlebar-no-drag transition-colors"
        >
          <span className="flex items-center gap-2">
            <Search className="h-3.5 w-3.5" />
            Ir para módulo ou comando...
          </span>
          <kbd className="text-[10px] px-1.5 py-0.5 rounded bg-[var(--bg-surface)] border border-[var(--border-subtle)]">
            Ctrl+K
          </kbd>
        </button>

        <div className="flex items-center gap-1.5 shrink-0 titlebar-no-drag">
          <Button
            size="sm"
            variant="outline"
            onClick={() => setQuickCreateOpen(true)}
            title="Criação Rápida Global (Ctrl+N)"
          >
            <Plus className="h-3.5 w-3.5" />
            <span className="hidden md:inline">Novo (Ctrl+N)</span>
          </Button>

          <div className="relative">
            {activeTimer ? (
              <Button
                size="sm"
                variant="secondary"
                aria-label={`Parar cronômetro (${activeTimer.description || 'Em andamento'})`}
                onClick={() => void handleStopQuickTimer()}
                title={`Parar cronômetro (${activeTimer.description || 'Em andamento'})`}
              >
                <Square className="h-3 w-3 text-[#B91C1C]" />
                <LiveTimerElapsed startedAt={activeTimer.startedAt} />
              </Button>
            ) : (
              <Button
                size="sm"
                variant="ghost"
                aria-label="Iniciar cronômetro de horas trabalhadas"
                onClick={() => setTimerPopoverOpen((prev) => !prev)}
                title="Iniciar cronômetro de horas trabalhadas"
              >
                <Timer className="h-4 w-4" />
              </Button>
            )}

            {timerPopoverOpen && !activeTimer && (
              <div className="absolute right-0 mt-2 w-80 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-xl z-50 p-3 space-y-2.5 text-xs">
                <div className="font-semibold flex items-center justify-between">
                  <span>Cronômetro de Horas (Time Tracking)</span>
                  <button
                    type="button"
                    aria-label="Fechar painel do cronômetro"
                    onClick={() => setTimerPopoverOpen(false)}
                    className="text-[var(--text-secondary)] cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
                <div>
                  <span className="text-[11px] text-[var(--text-secondary)]">Caso (opcional)</span>
                  <Select
                    value={timerCaseId}
                    onChange={(e) => setTimerCaseId(e.target.value)}
                    className="mt-0.5"
                  >
                    <option value="">Atuação avulsa / Consultivo</option>
                    {(shellCasesQuery.data ?? []).map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.caseCode} — {c.title}
                      </option>
                    ))}
                  </Select>
                </div>
                <div>
                  <span className="text-[11px] text-[var(--text-secondary)]">Atividade</span>
                  <Input
                    value={timerDesc}
                    onChange={(e) => setTimerDesc(e.target.value)}
                    placeholder="Ex.: Elaboração de parecer / audiência"
                    className="mt-0.5 h-8 text-xs"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2 items-end">
                  <div>
                    <span className="text-[11px] text-[var(--text-secondary)]">Valor/hora (R$)</span>
                    <Input
                      value={timerRateReais}
                      onChange={(e) => setTimerRateReais(e.target.value)}
                      className="mt-0.5 h-8 text-xs"
                    />
                  </div>
                  <Button size="sm" onClick={() => void handleStartQuickTimer()}>
                    <Play className="h-3.5 w-3.5" />
                    Iniciar Timer
                  </Button>
                </div>
              </div>
            )}
          </div>

          <div className="relative">
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setNotifOpen((o) => !o)}
              title="Central de Notificações e Alertas"
              aria-label="Central de Notificações e Alertas"
            >
              <Bell className="h-4 w-4" />
              {unreadCount > 0 && (
                <span className="ml-1 px-1.5 py-0.2 rounded-full bg-[#B91C1C] text-white text-[10px] font-semibold">
                  {unreadCount}
                </span>
              )}
            </Button>

            {notifOpen && (
              <div className="absolute right-0 mt-2 w-96 max-h-[460px] flex flex-col rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-xl z-50 overflow-hidden">
                <div className="p-3 border-b border-[var(--border-subtle)] flex items-center justify-between">
                  <span className="text-xs font-semibold">Notificações & Lembretes</span>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      void unwrapIpc(window.jurisflow.notifications.markAllRead()).then(() =>
                        queryClient.invalidateQueries({ queryKey: ['notifications-list'] }),
                      );
                    }}
                  >
                    <CheckCheck className="h-3.5 w-3.5" />
                    Limpar lidas
                  </Button>
                </div>
                <div className="px-3 py-1.5 bg-[var(--bg-elevated)] text-[10px] text-[var(--text-secondary)] border-b border-[var(--border-subtle)]">
                  Alertas locais disparam com o computador ligado; lembretes perdidos são recuperados ao reabrir.
                </div>
                <div className="flex-1 overflow-y-auto divide-y divide-[var(--border-subtle)]">
                  {(notifQuery.data ?? []).length === 0 ? (
                    <div className="p-4 text-xs text-[var(--text-secondary)]">
                      Nenhuma notificação registrada.
                    </div>
                  ) : (
                    (notifQuery.data ?? []).map((n) => (
                      <div
                        key={n.id}
                        className={`p-3 space-y-1.5 text-xs ${
                          n.readAt ? 'opacity-65' : 'bg-[#D6B47A]/10'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span className="font-semibold">{n.title}</span>
                          {n.recoveredAfterRestart && (
                            <Badge variant="warning">Recuperado</Badge>
                          )}
                        </div>
                        <div className="text-[11px] text-[var(--text-secondary)]">{n.body}</div>
                        <div className="flex flex-wrap gap-1.5 pt-1">
                          {!n.acknowledgedAt && (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => {
                                void unwrapIpc(
                                  window.jurisflow.notifications.acknowledge(n.id),
                                ).then(() =>
                                  queryClient.invalidateQueries({
                                    queryKey: ['notifications-list'],
                                  }),
                                );
                              }}
                            >
                              Confirmar ciência
                            </Button>
                          )}
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => {
                              void unwrapIpc(
                                window.jurisflow.notifications.snooze(n.id, 60),
                              ).then(() =>
                                queryClient.invalidateQueries({ queryKey: ['notifications-list'] }),
                              );
                            }}
                          >
                            Adiar 1h
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => {
                              void unwrapIpc(
                                window.jurisflow.notifications.snooze(n.id, 1440),
                              ).then(() =>
                                queryClient.invalidateQueries({ queryKey: ['notifications-list'] }),
                              );
                            }}
                          >
                            Amanhã
                          </Button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => void handleCycleTheme()}
            title={`Tema atual: ${status.theme}`}
            aria-label={`Alternar tema (${status.theme})`}
          >
            {status.theme === 'dark' ? (
              <Moon className="h-4 w-4" />
            ) : (
              <Sun className="h-4 w-4" />
            )}
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => void handleLockNow()}
            title="Bloquear cofre (Ctrl+L)"
            aria-label="Bloquear cofre"
          >
            <Lock className="h-3.5 w-3.5" />
            Bloquear
          </Button>
        </div>
      </header>

      <div className="flex flex-1 min-h-0">
        {/* Sidebar Recolhível */}
        <aside
          className={`shrink-0 bg-gradient-to-b from-[#0C1626] via-[#122339] to-[#0E1A2C] text-[var(--text-on-sidebar)] border-r border-white/5 flex flex-col transition-all duration-150 ${
            sidebarCollapsed ? 'w-14' : 'w-60'
          }`}
        >
          <div className="flex-1 overflow-y-auto py-2.5 px-2 space-y-3">
            {NAVIGATION_GROUPS.map((group) => {
              const items = NAVIGATION_MODULES.filter((m) => m.group === group.id);
              return (
                <div key={group.id}>
                  {!sidebarCollapsed && (
                    <div className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-white/40">
                      {group.label}
                    </div>
                  )}
                  <div className="space-y-0.5">
                    {items.map((mod) => {
                      const Icon = MODULE_ICONS[mod.id];
                      const active = activeModule === mod.id;
                      const badge = sidebarBadges[mod.id];
                      return (
                        <button
                          key={mod.id}
                          type="button"
                          title={mod.label}
                          onClick={() => navigateTo(mod.id)}
                          className={`w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg text-xs transition-colors cursor-pointer ${
                            active
                              ? 'bg-[#213854] text-[#F2DBA9] font-semibold border-l-2 border-[#D6B47A]'
                              : 'text-white/80 hover:bg-[var(--bg-sidebar-hover)] hover:text-white'
                          }`}
                        >
                          <span className="flex items-center gap-2.5 min-w-0">
                            <Icon className="h-4 w-4 shrink-0" />
                            {!sidebarCollapsed && <span className="truncate">{mod.label}</span>}
                          </span>
                          {!sidebarCollapsed && badge && (
                            <span
                              className={`text-[10px] font-semibold px-1.5 py-0.2 rounded-full tabular-nums ${
                                badge.urgent
                                  ? 'bg-[#B91C1C] text-white'
                                  : 'bg-[#D6B47A]/20 text-[#F2DBA9]'
                              }`}
                            >
                              {badge.count}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="border-t border-white/10 p-2 flex justify-end">
            <button
              type="button"
              onClick={() => setSidebarCollapsed((c) => !c)}
              className="p-1.5 rounded hover:bg-white/10 text-white/70 cursor-pointer"
              title="Recolher/expandir barra lateral (Ctrl+B)"
            >
              {sidebarCollapsed ? (
                <ChevronRight className="h-4 w-4" />
              ) : (
                <ChevronLeft className="h-4 w-4" />
              )}
            </button>
          </div>
        </aside>

        {/* Área Principal com Abas */}
        <div className="flex-1 flex flex-col min-w-0">
          <div className="h-9 shrink-0 border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 px-2 flex items-center gap-1 overflow-x-auto">
            {openTabs.map((tabId) => {
              const mod = NAVIGATION_MODULES.find((m) => m.id === tabId);
              if (!mod) return null;
              const isActive = activeModule === tabId;
              return (
                <div
                  key={tabId}
                  className={`group flex items-center gap-2 px-2.5 py-1 rounded text-xs border cursor-pointer shrink-0 ${
                    isActive
                      ? 'bg-[var(--bg-surface)] border-[var(--border-subtle)] font-medium text-[var(--text-primary)]'
                      : 'border-transparent text-[var(--text-secondary)] hover:bg-[var(--bg-surface)]/50'
                  }`}
                  onClick={() => setActiveModule(tabId)}
                >
                  <span>{mod.label}</span>
                  {openTabs.length > 1 && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        closeTab(tabId);
                      }}
                      className="opacity-60 hover:opacity-100 cursor-pointer"
                      aria-label={`Fechar aba ${mod.label}`}
                    >
                      <X className="h-3 w-3" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          <main className="flex-1 overflow-y-auto p-5">
            <ErrorBoundary
              key={activeModule}
              scopeTitle={`Falha ao exibir módulo "${currentModuleDef?.label ?? activeModule}"`}
            >
              <Suspense
                fallback={
                  <div className="text-xs text-[var(--text-secondary)] p-4">
                    Carregando módulo...
                  </div>
                }
              >
                {activeModule === 'dashboard' ? (
                  <DashboardPage status={status} onNavigate={navigateTo} />
                ) : activeModule === 'my_day' ? (
                  <MyDayPage onNavigate={navigateTo} />
                ) : activeModule === 'inbox' ? (
                  <InboxPage onNavigate={navigateTo} />
                ) : activeModule === 'clients' ? (
                  <ClientsPage onNavigate={navigateTo} />
                ) : activeModule === 'appointments' ? (
                  <AppointmentsPage />
                ) : activeModule === 'cases' ? (
                  <CasesPage />
                ) : activeModule === 'judicial_processes' ? (
                  <ProcessesPage kind="judicial" onNavigate={navigateTo} />
                ) : activeModule === 'admin_processes' ? (
                  <ProcessesPage kind="administrative" onNavigate={navigateTo} />
                ) : activeModule === 'kanban' ? (
                  <KanbanPage />
                ) : activeModule === 'tasks' ? (
                  <TasksPage />
                ) : activeModule === 'triage' ? (
                  <TriagePage />
                ) : activeModule === 'documents' ? (
                  <DocumentsPage onNavigate={navigateTo} />
                ) : activeModule === 'vault' ? (
                  <VaultPage status={status} />
                ) : activeModule === 'agenda' ? (
                  <AgendaPage />
                ) : activeModule === 'deadlines' ? (
                  <DeadlinesPage />
                ) : activeModule === 'hearings' ? (
                  <HearingsPage />
                ) : activeModule === 'petitions' ? (
                  <PetitionsPage />
                ) : activeModule === 'ai_assistant' ? (
                  <AiAssistantPage />
                ) : activeModule === 'communication' ? (
                  <CommunicationPage />
                ) : activeModule === 'financial' ? (
                  <FinancePage />
                ) : activeModule === 'calculators' ? (
                  <CalculatorsPage />
                ) : activeModule === 'reports' ? (
                  <ReportsPage />
                ) : activeModule === 'automations' ? (
                  <AutomationsPage />
                ) : activeModule === 'backup' ? (
                  <BackupPage />
                ) : activeModule === 'settings' ? (
                  <SettingsPage status={status} onStatusChanged={onStatusChanged} />
                ) : (
                  <div className="p-6 text-xs text-[var(--text-secondary)]">
                    Módulo selecionado indisponível ({currentModuleDef?.label ?? activeModule}).
                  </div>
                )}
              </Suspense>
            </ErrorBoundary>
          </main>
        </div>
      </div>

      {/* Barra de Status */}
      <footer className="h-7 shrink-0 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 flex items-center justify-between text-[11px] text-[var(--text-secondary)]">
        <div className="flex items-center gap-3">
          <Badge variant="success">Cofre Criptografado</Badge>
          <span>
            {status.currentUser?.fullName} ({status.currentUser?.oabDisplay})
          </span>
        </div>
        <div className="flex items-center gap-3">
          <span>Tema: {status.theme}</span>
          <span>v{status.appVersion} • Local-First</span>
        </div>
      </footer>

      {/* Paleta de Comandos Ctrl+K */}
      {commandPaletteOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/45 flex items-start justify-center pt-20 p-4"
          onClick={() => setCommandPaletteOpen(false)}
        >
          <div
            className="w-full max-w-lg rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-3 border-b border-[var(--border-subtle)] flex items-center gap-2">
              <Search className="h-4 w-4 text-[var(--text-secondary)]" />
              <Input
                autoFocus
                value={commandSearch}
                onChange={(e) => setCommandSearch(e.target.value)}
                placeholder="Buscar clientes, OCR, processos, prazos ou módulos..."
                className="border-0 focus-visible:ring-0 px-1"
              />
            </div>
            <div className="max-h-96 overflow-y-auto p-1.5 space-y-1">
              {commandSearch.trim().length >= 2 && (ftsQuery.data ?? []).length > 0 && (
                <div className="space-y-0.5 pb-1 border-b border-[var(--border-subtle)]">
                  <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                    Resultados no Cofre e Escritório (FTS5)
                  </div>
                  {(ftsQuery.data ?? []).map((hit) => (
                    <button
                      key={`${hit.entityType}-${hit.entityId}`}
                      type="button"
                      onClick={() => navigateTo(routeTargetToModuleId(hit.routeTarget))}
                      className="w-full flex items-center justify-between px-3 py-1.5 rounded-md text-left text-xs hover:bg-[var(--bg-elevated)] cursor-pointer"
                    >
                      <div className="min-w-0 pr-2">
                        <div className="font-medium truncate">{hit.title}</div>
                        <div className="text-[11px] text-[var(--text-secondary)] truncate">
                          {hit.subtitle} · {hit.snippet}
                        </div>
                      </div>
                      <Badge variant="accent">{hit.entityType}</Badge>
                    </button>
                  ))}
                </div>
              )}

              {filteredModules.map((mod) => (
                <button
                  key={mod.id}
                  type="button"
                  onClick={() => navigateTo(mod.id)}
                  className="w-full flex items-center justify-between px-3 py-2 rounded-md text-left text-xs hover:bg-[var(--bg-elevated)] cursor-pointer"
                >
                  <div>
                    <div className="font-medium">{mod.label}</div>
                    <div className="text-[11px] text-[var(--text-secondary)]">
                      {mod.description}
                    </div>
                  </div>
                  <Badge variant={mod.isReady ? 'success' : 'neutral'}>
                    {mod.isReady ? 'Ativo' : `Fase ${mod.plannedPhase}`}
                  </Badge>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      <QuickCreateModal open={quickCreateOpen} onClose={() => setQuickCreateOpen(false)} />
    </div>
  );
}
