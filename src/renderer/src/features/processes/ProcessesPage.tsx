import { useMemo, useState, type FormEvent } from 'react';
import { extractHearingFromText } from '@core/deadlines/hearingExtractor';
import { HearingFromIntimationDialog } from '../inbox/IntimationActionDialogs';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  Clock,
  Copy,
  ExternalLink,
  FileCheck2,
  FileText,
  FolderOpen,
  Gavel,
  Landmark,
  Mail,
  MessageCircle,
  Plus,
  RefreshCw,
  Search,
  Settings2,
  ShieldCheck,
  Trash2,
  UserRound,
  X,
} from 'lucide-react';
import { formatCentsToBrl, formatCnj, onlyDigits, parseBrlToCents } from '@core/validators';
import type { CountingRegime } from '@core/deadlines/calculator';
import type { ModuleId } from '@shared/navigation';
import type {
  ClientReportResultDto,
  DatajudSyncResultDto,
  ProcessDto,
  ProcessMovementDto,
} from '@shared/schemas/legal';
import { Button } from '../../components/ui/Button';
import { PageHeader } from '../../components/ui/PageHeader';
import { EmptyState } from '../../components/ui/EmptyState';
import { Card, CardContent, CardHeader } from '../../components/ui/Card';
import { FieldLabel, Input, Select } from '../../components/ui/Input';
import { Alert, Badge, Switch } from '../../components/ui/Badge';
import { unwrapIpc } from '../../lib/ipc';

const PROCESS_STATUS_LABEL: Record<string, string> = {
  awaiting_filing: 'Aguard. protocolo',
  active: 'Ativo',
  suspended: 'Suspenso',
  appeal: 'Em recurso',
  finished: 'Encerrado',
  archived: 'Arquivado',
};

function inferRegimeFromCnj(cnjNumber: string): CountingRegime {
  const digits = onlyDigits(cnjNumber);
  if (digits.length === 20 && digits[13] === '5') {
    return 'clt_dias_uteis';
  }
  return 'cpc_dias_uteis';
}

const JUDICIARY_LINK = /(https:\/\/[a-z0-9.-]+\.jus\.br\/\S+)/i;

/** Descrição da movimentação: textos longos (intimações do DJEN) ficam recolhidos e o link do tribunal vira botão. */
function MovementDescription({
  text,
  movementDate,
  links,
}: {
  text: string;
  movementDate: string;
  links: { processId: string; caseId: string | null; clientId: string | null };
}) {
  const [expanded, setExpanded] = useState(false);
  const [hearingOpen, setHearingOpen] = useState(false);
  const [hearingCreated, setHearingCreated] = useState(false);
  const hearing = useMemo(() => extractHearingFromText(text, new Date().toLocaleDateString('sv-SE')), [text]);
  const link = JUDICIARY_LINK.exec(text)?.[1] ?? null;
  const body = link ? text.replace(/\n*Documento no tribunal: \S+\s*$/, '').trim() : text;
  const long = body.length > 280;
  return (
    <div className="mt-0.5 space-y-1">
      <p className="whitespace-pre-line text-[11px] text-[var(--text-secondary)]">
        {long && !expanded ? `${body.slice(0, 280).trimEnd()}…` : body}
      </p>
      {(long || link || hearing) && (
        <div className="flex flex-wrap gap-3 text-[11px]">
          {hearing && !hearingCreated && (
            <button
              type="button"
              className="cursor-pointer font-medium text-[var(--accent)] hover:underline"
              onClick={() => setHearingOpen(true)}
              data-testid="movement-create-hearing"
            >
              Criar audiência ({hearing.title}, {hearing.date.split('-').reverse().join('/')}
              {hearing.time ? ` às ${hearing.time}` : ''}
              {hearing.isPast ? ' — já passou' : ''})
            </button>
          )}
          {hearingCreated && <span className="text-[#168B76]">Audiência criada na agenda</span>}
          {long && (
            <button type="button" className="cursor-pointer text-[var(--accent)] hover:underline" onClick={() => setExpanded(!expanded)}>
              {expanded ? 'Mostrar menos' : 'Ler texto completo'}
            </button>
          )}
          {link && (
            <button
              type="button"
              className="cursor-pointer text-[var(--accent)] hover:underline"
              onClick={() => void window.jurisflow.system.openExternalUrl(link)}
              title={link}
            >
              Abrir documento no tribunal
            </button>
          )}
        </div>
      )}
      {hearingOpen && hearing && (
        <HearingFromIntimationDialog
          open
          onClose={() => setHearingOpen(false)}
          hearing={hearing}
          links={links}
          sourceLabel={`movimentação de ${movementDate.split('-').reverse().join('/')}`}
          onCreated={() => setHearingCreated(true)}
        />
      )}
    </div>
  );
}

export function ProcessesPage({
  kind,
  onNavigate,
}: {
  kind: 'judicial' | 'administrative';
  onNavigate?: (moduleId: ModuleId) => void;
}) {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [clientFilter, setClientFilter] = useState('all');
  const [selectedProcess, setSelectedProcess] = useState<ProcessDto | null>(null);
  const [createOpen, setCreateOpen] = useState(false);

  // Exclusão (lixeira) com confirmação e "Desfazer"
  const [deleteTarget, setDeleteTarget] = useState<ProcessDto | null>(null);
  const [deleteImpact, setDeleteImpact] = useState<{
    pendingDeadlines: number;
    upcomingHearings: number;
    linkedDocuments: number;
    movements: number;
  } | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deletedNotice, setDeletedNotice] = useState<{ id: string; label: string } | null>(null);

  // DataJud CNJ (Opt-in)
  const [syncingDatajud, setSyncingDatajud] = useState(false);
  const [consentModalOpen, setConsentModalOpen] = useState(false);
  const [configModalOpen, setConfigModalOpen] = useState(false);
  const [cfgEnabled, setCfgEnabled] = useState(false);
  const [cfgCustomKey, setCfgCustomKey] = useState('');
  const [syncFeedback, setSyncFeedback] = useState<{
    type: 'success' | 'warning' | 'danger';
    msg: string;
    lastResult?: DatajudSyncResultDto;
  } | null>(null);

  // Modal Abrir Prazo a partir de movimentação DataJud/Manual
  const [deadlineModalMovement, setDeadlineModalMovement] = useState<ProcessMovementDto | null>(
    null,
  );
  const [dlTitle, setDlTitle] = useState('');
  const [dlInitialDate, setDlInitialDate] = useState('');
  const [dlRegime, setDlRegime] = useState<CountingRegime>('cpc_dias_uteis');
  const [dlAmount, setDlAmount] = useState(15);
  const [dlPriority, setDlPriority] = useState<'low' | 'medium' | 'high' | 'urgent'>('high');
  const [dlSaving, setDlSaving] = useState(false);
  const [dlCreatedNotice, setDlCreatedNotice] = useState<string | null>(null);

  // Relatório de Andamento para o Cliente (PDF Linguagem Simples)
  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [reportMaxMovements, setReportMaxMovements] = useState(12);
  const [reportIncludeHearings, setReportIncludeHearings] = useState(true);
  const [reportIncludeTechRef, setReportIncludeTechRef] = useState(true);
  const [reportExportCopy, setReportExportCopy] = useState(true);
  const [reportCustomNote, setReportCustomNote] = useState('');
  const [generatingReport, setGeneratingReport] = useState(false);
  const [reportResult, setReportResult] = useState<ClientReportResultDto | null>(null);
  const [reportFeedback, setReportFeedback] = useState<string | null>(null);

  // Novo processo
  const [caseId, setCaseId] = useState('');
  const [cnjNumber, setCnjNumber] = useState('');
  const [adminNumber, setAdminNumber] = useState('');
  const [courtOrOrgan, setCourtOrOrgan] = useState('');
  const [comarca, setComarca] = useState('');
  const [varaOrUnit, setVaraOrUnit] = useState('');
  const [instance, setInstance] = useState(kind === 'judicial' ? '1º Grau' : 'Administrativo');
  const [legalClass, setLegalClass] = useState('');
  const [subject, setSubject] = useState('');
  const [causeValue, setCauseValue] = useState('');
  const [nextAction, setNextAction] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Protocolo e Movimentação
  const [filingDate, setFilingDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [protocolNumber, setProtocolNumber] = useState('');
  const [filingNotes, setFilingNotes] = useState('');
  const [movDate, setMovDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [movTitle, setMovTitle] = useState('');
  const [movDesc, setMovDesc] = useState('');

  const processesQuery = useQuery({
    queryKey: ['processes', kind, search],
    queryFn: () =>
      unwrapIpc(
        window.jurisflow.processes.list({
          processKind: kind,
          search,
          status: 'all',
        }),
      ),
  });

  // Processos sempre pertencem a um cliente: a lista é agrupada por cliente (ordem alfabética).
  const processGroups = useMemo(() => {
    const groups = new Map<string, { clientId: string; clientName: string; items: ProcessDto[] }>();
    for (const p of processesQuery.data ?? []) {
      if (clientFilter !== 'all' && p.clientId !== clientFilter) continue;
      const g = groups.get(p.clientId) ?? { clientId: p.clientId, clientName: p.clientName, items: [] };
      g.items.push(p);
      groups.set(p.clientId, g);
    }
    return [...groups.values()].sort((a, b) => a.clientName.localeCompare(b.clientName, 'pt-BR'));
  }, [processesQuery.data, clientFilter]);
  const processClients = useMemo(() => {
    const m = new Map<string, string>();
    for (const p of processesQuery.data ?? []) m.set(p.clientId, p.clientName);
    return [...m.entries()].sort((a, b) => a[1].localeCompare(b[1], 'pt-BR'));
  }, [processesQuery.data]);

  const casesQuery = useQuery({
    queryKey: ['cases', 'all'],
    queryFn: () => unwrapIpc(window.jurisflow.cases.list({ search: '', status: 'all' })),
  });

  const datajudConfigQuery = useQuery({
    queryKey: ['datajud-config'],
    queryFn: () => unwrapIpc(window.jurisflow.datajud.getConfig()),
    enabled: kind === 'judicial',
  });

  const dlPreviewQuery = useQuery({
    queryKey: ['deadline-preview-datajud', dlInitialDate, dlRegime, dlAmount],
    queryFn: () =>
      unwrapIpc(
        window.jurisflow.deadlines.previewCalculation({
          initialEventDate: dlInitialDate,
          countingRegime: dlRegime,
          amount: Math.max(1, dlAmount),
          unit: dlRegime === 'horas' ? 'hours' : 'days',
          courtCalendarId: 'cal-br-nacional-base',
        }),
      ),
    enabled: Boolean(deadlineModalMovement && dlInitialDate),
  });
  const dlPreview = dlPreviewQuery.data ?? null;

  const executeDatajudSync = async (consentConfirmed: boolean) => {
    if (!selectedProcess) return;
    setSyncFeedback(null);
    setSyncingDatajud(true);
    try {
      const res = await unwrapIpc(
        window.jurisflow.datajud.syncProcess({
          processId: selectedProcess.id,
          consentConfirmed,
        }),
      );
      setSelectedProcess(res.process);
      setConsentModalOpen(false);
      await queryClient.invalidateQueries({ queryKey: ['processes'] });
      await queryClient.invalidateQueries({ queryKey: ['dashboard-summary'] });
      await queryClient.invalidateQueries({ queryKey: ['datajud-config'] });
      setSyncFeedback({
        type: res.found ? 'success' : 'warning',
        msg: res.message,
        lastResult: res,
      });
    } catch (err) {
      setSyncFeedback({
        type: 'danger',
        msg: err instanceof Error ? err.message : 'Erro ao consultar DataJud.',
      });
    } finally {
      setSyncingDatajud(false);
    }
  };

  const processLabel = (p: ProcessDto): string =>
    p.cnjNumber ? formatCnj(p.cnjNumber) : p.adminNumber || 'sem número';

  const openDeleteProcess = async (p: ProcessDto) => {
    setDeleteTarget(p);
    setDeleteImpact(null);
    setDeleteError(null);
    try {
      setDeleteImpact(await unwrapIpc(window.jurisflow.processes.deleteImpact(p.id)));
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : 'Não foi possível verificar os vínculos.');
    }
  };

  const confirmDeleteProcess = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      await unwrapIpc(window.jurisflow.processes.delete(deleteTarget.id));
      setDeletedNotice({ id: deleteTarget.id, label: processLabel(deleteTarget) });
      if (selectedProcess?.id === deleteTarget.id) setSelectedProcess(null);
      setDeleteTarget(null);
      setSyncFeedback(null);
      await queryClient.invalidateQueries({ queryKey: ['processes'] });
      await queryClient.invalidateQueries({ queryKey: ['dashboard-summary'] });
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : 'Não foi possível excluir o processo.');
    } finally {
      setDeleting(false);
    }
  };

  const undoDeleteProcess = async () => {
    if (!deletedNotice) return;
    try {
      const restored = await unwrapIpc(window.jurisflow.processes.restore(deletedNotice.id));
      setDeletedNotice(null);
      setSelectedProcess(restored);
      await queryClient.invalidateQueries({ queryKey: ['processes'] });
      await queryClient.invalidateQueries({ queryKey: ['dashboard-summary'] });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Não foi possível restaurar o processo.');
    }
  };

  const handleClickSyncDatajud = () => {
    if (!selectedProcess) return;
    setSyncFeedback(null);
    if (!datajudConfigQuery.data?.enabled) {
      setConsentModalOpen(true);
      return;
    }
    void executeDatajudSync(true);
  };

  const openDatajudConfig = () => {
    setCfgEnabled(Boolean(datajudConfigQuery.data?.enabled));
    setCfgCustomKey('');
    setConfigModalOpen(true);
  };

  const handleSaveDatajudConfig = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await unwrapIpc(
        window.jurisflow.datajud.saveConfig({
          enabled: cfgEnabled,
          customApiKey: cfgCustomKey.trim() ? cfgCustomKey.trim() : undefined,
        }),
      );
      await queryClient.invalidateQueries({ queryKey: ['datajud-config'] });
      setConfigModalOpen(false);
      setSyncFeedback({
        type: 'success',
        msg: cfgEnabled
          ? 'Consulta oficial ao DataJud habilitada para este escritório.'
          : 'Consulta externa ao DataJud desabilitada.',
      });
    } catch (err) {
      setSyncFeedback({
        type: 'danger',
        msg: err instanceof Error ? err.message : 'Erro ao salvar configuração do DataJud.',
      });
    }
  };

  const openDeadlineFromMovement = (mov: ProcessMovementDto) => {
    if (!selectedProcess) return;
    setDlCreatedNotice(null);
    setDlTitle(`Prazo: ${mov.title}`.slice(0, 180));
    setDlInitialDate(mov.movementDate);
    setDlRegime(
      syncFeedback?.lastResult?.suggestedRegime ?? inferRegimeFromCnj(selectedProcess.cnjNumber),
    );
    setDlAmount(15);
    setDlPriority('high');
    setDeadlineModalMovement(mov);
  };

  const handleCreateDeadlineFromMovement = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedProcess || !deadlineModalMovement) return;
    setDlSaving(true);
    try {
      await unwrapIpc(
        window.jurisflow.deadlines.create({
          title: dlTitle.trim(),
          deadlineType: 'Movimentação DataJud',
          processId: selectedProcess.id,
          caseId: selectedProcess.caseId,
          clientId: selectedProcess.clientId,
          initialEventDate: dlInitialDate,
          infoSource:
            deadlineModalMovement.source === 'datajud'
              ? 'DataJud CNJ'
              : deadlineModalMovement.source === 'djen'
                ? 'Diário de Justiça Eletrônico Nacional (DJEN)'
                : 'Movimentação Manual',
          countingRegime: dlRegime,
          amount: Math.max(1, dlAmount),
          unit: dlRegime === 'horas' ? 'hours' : 'days',
          courtCalendarId: 'cal-br-nacional-base',
          priority: dlPriority,
          notes: deadlineModalMovement.description || deadlineModalMovement.title,
        }),
      );
      await queryClient.invalidateQueries({ queryKey: ['deadlines'] });
      await queryClient.invalidateQueries({ queryKey: ['dashboard-summary'] });
      setDeadlineModalMovement(null);
      setDlCreatedNotice(
        'Prazo preliminar criado na Central de Prazos aguardando sua confirmação humana.',
      );
    } catch (err) {
      setSyncFeedback({
        type: 'danger',
        msg: err instanceof Error ? err.message : 'Erro ao criar prazo.',
      });
    } finally {
      setDlSaving(false);
    }
  };

  const openClientReportModal = () => {
    if (!selectedProcess) return;
    setReportResult(null);
    setReportFeedback(null);
    setReportCustomNote('');
    setReportModalOpen(true);
  };

  const handleGenerateClientReport = async (
    channel: 'whatsapp' | 'email' | null,
  ) => {
    if (!selectedProcess) return;
    setReportFeedback(null);
    let exportPath: string | null = null;
    if (reportExportCopy) {
      const dateStr = new Date().toISOString().slice(0, 10);
      exportPath = await unwrapIpc(
        window.jurisflow.system.selectSaveFile(
          `Relatorio Andamento - ${selectedProcess.clientName} - ${dateStr}.pdf`,
          'pdf',
        ),
      );
      if (!exportPath) return;
    }

    setGeneratingReport(true);
    try {
      const res = await unwrapIpc(
        window.jurisflow.processes.generateClientReport({
          processId: selectedProcess.id,
          maxMovements: reportMaxMovements,
          includeUpcomingHearings: reportIncludeHearings,
          includeTechnicalReference: reportIncludeTechRef,
          customNote: reportCustomNote,
          saveToVault: true,
          exportTargetPath: exportPath,
          prepareCommunicationChannel: channel,
        }),
      );
      setReportResult(res);
      await queryClient.invalidateQueries({ queryKey: ['documents-list'] });
      await queryClient.invalidateQueries({ queryKey: ['communications-history'] });
    } catch (err) {
      setReportFeedback(
        err instanceof Error ? err.message : 'Erro ao gerar relatório em linguagem simples.',
      );
    } finally {
      setGeneratingReport(false);
    }
  };

  const handleOpenReportFolder = async (filePath: string) => {
    const parent = filePath.replace(/[\\/][^\\/]+$/, '');
    if (parent) {
      await unwrapIpc(window.jurisflow.system.openFolder(parent));
    }
  };

  const handleOpenPreparedCommunication = async () => {
    if (!reportResult?.communication) return;
    if (reportResult.communication.externalUrl) {
      await unwrapIpc(
        window.jurisflow.system.openExternalUrl(reportResult.communication.externalUrl),
      );
    }
    await unwrapIpc(
      window.jurisflow.communications.markStatus({
        id: reportResult.communication.id,
        status: 'aberto',
      }),
    );
    await queryClient.invalidateQueries({ queryKey: ['communications-history'] });
  };

  const openCreate = () => {
    setCaseId(casesQuery.data?.[0]?.id ?? '');
    setCnjNumber('');
    setAdminNumber('');
    setCourtOrOrgan(kind === 'administrative' ? 'INSS' : '');
    setComarca('');
    setVaraOrUnit('');
    setLegalClass('');
    setSubject('');
    setCauseValue('');
    setNextAction('');
    setErrorMsg(null);
    setCreateOpen(true);
  };

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    try {
      const created = await unwrapIpc(
        window.jurisflow.processes.create({
          caseId,
          processKind: kind,
          cnjNumber: kind === 'judicial' ? cnjNumber : '',
          adminNumber: kind === 'administrative' ? adminNumber : '',
          courtOrOrgan,
          comarca,
          varaOrUnit,
          instance,
          legalClass,
          subject,
          partiesSummary: '',
          lawyersSummary: '',
          causeValueCents: Math.max(0, parseBrlToCents(causeValue) ?? 0),
          filedAt: null,
          status: 'awaiting_filing',
          nextAction,
          officialUrl: '',
        }),
      );
      await queryClient.invalidateQueries({ queryKey: ['processes'] });
      await queryClient.invalidateQueries({ queryKey: ['dashboard-summary'] });
      setSelectedProcess(created);
      setCreateOpen(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao cadastrar processo.');
    }
  };

  const handleRegisterFiling = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedProcess) return;
    const updated = await unwrapIpc(
      window.jurisflow.processes.registerFiling({
        processId: selectedProcess.id,
        filedAt: filingDate,
        protocolNumber,
        notes: filingNotes,
      }),
    );
    setSelectedProcess(updated);
    setProtocolNumber('');
    setFilingNotes('');
    await queryClient.invalidateQueries({ queryKey: ['processes'] });
    await queryClient.invalidateQueries({ queryKey: ['dashboard-summary'] });
  };

  const handleAddMovement = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedProcess || !movTitle.trim()) return;
    const updated = await unwrapIpc(
      window.jurisflow.processes.addMovement({
        processId: selectedProcess.id,
        movementDate: movDate,
        title: movTitle.trim(),
        description: movDesc.trim(),
        requiresDeadline: false,
      }),
    );
    setSelectedProcess(updated);
    setMovTitle('');
    setMovDesc('');
    await queryClient.invalidateQueries({ queryKey: ['processes'] });
  };

  return (
    <div className="jf-page-enter space-y-4">
      <PageHeader
        icon={kind === 'judicial' ? Gavel : Landmark}
        title={kind === 'judicial' ? 'Processos Judiciais' : 'Processos Administrativos'}
        description="Cada processo pertence a um cliente (via caso jurídico). Controle de protocolo, movimentações e dados do órgão julgador."
        meta={
          (processesQuery.data ?? []).length > 0 && (
            <>
              <Badge variant="neutral">{(processesQuery.data ?? []).length} processo(s)</Badge>
              <Badge variant="accent">{processClients.length} cliente(s)</Badge>
            </>
          )
        }
        actions={
          <Button size="sm" onClick={openCreate}>
            <Plus className="h-3.5 w-3.5" />
            Novo Processo
          </Button>
        }
      />

      {deletedNotice && (
        <Alert variant="warning">
          <div className="flex flex-wrap items-center justify-between gap-2" data-testid="process-deleted-notice">
            <span>Processo {deletedNotice.label} excluído. Prazos, audiências e documentos continuam guardados.</span>
            <div className="flex items-center gap-2">
              <Button size="sm" variant="outline" onClick={() => void undoDeleteProcess()}>
                Desfazer
              </Button>
              <Button size="sm" variant="ghost" aria-label="Fechar aviso" onClick={() => setDeletedNotice(null)}>
                <X className="h-3.5 w-3.5" />
              </Button>
            </div>
          </div>
        </Alert>
      )}

      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="process-delete-title"
            data-testid="process-delete-dialog"
            className="w-full max-w-md rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-xl p-5 space-y-4"
          >
            <div className="flex items-center gap-2">
              <Trash2 className="h-5 w-5 text-[#B91C1C]" />
              <h3 id="process-delete-title" className="text-sm font-semibold">
                Excluir processo {processLabel(deleteTarget)}?
              </h3>
            </div>
            <p className="text-xs text-[var(--text-secondary)]">
              Cliente: {deleteTarget.clientName}. O processo sai da lista, mas nada é apagado de vez: os itens abaixo
              continuam guardados e você pode desfazer logo em seguida.
            </p>
            {deleteImpact ? (
              <ul className="text-xs space-y-1">
                <li>{deleteImpact.pendingDeadlines} prazo(s) em aberto</li>
                <li>{deleteImpact.upcomingHearings} audiência(s) futura(s)</li>
                <li>{deleteImpact.linkedDocuments} documento(s) vinculado(s)</li>
                <li>{deleteImpact.movements} movimentação(ões)</li>
              </ul>
            ) : (
              !deleteError && <p className="text-xs text-[var(--text-secondary)]">Verificando vínculos...</p>
            )}
            {deleteImpact && deleteImpact.pendingDeadlines + deleteImpact.upcomingHearings > 0 && (
              <Alert variant="warning">
                Há prazos ou audiências em aberto ligados a este processo. Confira antes de excluir.
              </Alert>
            )}
            {deleteError && <Alert variant="danger">{deleteError}</Alert>}
            <div className="flex justify-end gap-2">
              <Button size="sm" variant="outline" onClick={() => setDeleteTarget(null)} disabled={deleting}>
                Cancelar
              </Button>
              <Button
                size="sm"
                variant="danger"
                data-testid="process-delete-confirm"
                onClick={() => void confirmDeleteProcess()}
                disabled={deleting || !deleteImpact}
              >
                {deleting ? 'Excluindo...' : 'Excluir processo'}
              </Button>
            </div>
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-60 max-w-md flex-1">
          <Search className="h-3.5 w-3.5 absolute left-3 top-2.5 text-[var(--text-secondary)]" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Pesquisar por número CNJ/Adm, cliente ou tribunal/órgão..."
            className="pl-8"
          />
        </div>
        <select
          aria-label="Filtrar processos por cliente"
          data-testid="processes-client-filter"
          value={clientFilter}
          onChange={(e) => setClientFilter(e.target.value)}
          className="h-9 max-w-xs rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 text-xs"
        >
          <option value="all">Todos os clientes</option>
          {processClients.map(([id, name]) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </select>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
        <Card className="lg:col-span-2">
          <CardContent className="overflow-hidden rounded-xl p-0">
            {processGroups.length === 0 ? (
              <EmptyState
                compact
                icon={kind === 'judicial' ? Gavel : Landmark}
                title={search.trim() || clientFilter !== 'all' ? 'Nenhum processo encontrado' : 'Nenhum processo cadastrado'}
                description={
                  search.trim() || clientFilter !== 'all'
                    ? 'Revise a busca ou o filtro de cliente.'
                    : 'Cadastre um processo a partir de um caso jurídico do cliente.'
                }
                action={
                  !search.trim() &&
                  clientFilter === 'all' && (
                    <Button size="sm" variant="outline" onClick={openCreate}>
                      <Plus className="h-3.5 w-3.5" /> Novo Processo
                    </Button>
                  )
                }
              />
            ) : (
              processGroups.map((g) => (
                <section key={g.clientId} aria-label={`Processos de ${g.clientName}`} data-testid="process-client-group">
                  <div className="jf-group-label">
                    <UserRound className="h-3 w-3" />
                    <span className="truncate normal-case tracking-normal text-[11px]">{g.clientName}</span>
                    <span className="ml-auto tabular-nums">{g.items.length}</span>
                  </div>
                  <div className="divide-y divide-[var(--border-subtle)]">
              {g.items.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      setSelectedProcess(p);
                      setSyncFeedback(null);
                      setDlCreatedNotice(null);
                    }}
                    className={`w-full text-left p-3 hover:bg-[var(--bg-elevated)]/60 cursor-pointer ${
                      selectedProcess?.id === p.id ? 'bg-[var(--bg-elevated)]' : ''
                    }`}
                  >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-semibold">
                      {p.cnjNumber || p.adminNumber || 'Aguardando número'}
                    </span>
                    <Badge variant={p.status === 'awaiting_filing' ? 'warning' : p.status === 'active' ? 'success' : 'neutral'}>
                      {PROCESS_STATUS_LABEL[p.status] ?? p.status}
                    </Badge>
                  </div>
                  <div className="text-xs font-medium mt-1">{p.caseTitle}</div>
                  <div className="text-[11px] text-[var(--text-secondary)]">
                    {p.courtOrOrgan || 'Órgão não informado'}
                  </div>
                </button>
              ))}
                  </div>
                </section>
              ))
            )}
          </CardContent>
        </Card>

        <div className="lg:col-span-3 space-y-4">
          {!selectedProcess ? (
            <Card>
              <EmptyState
                icon={FileText}
                title="Selecione um processo"
                description="Escolha um processo na lista para registrar protocolo, acompanhar movimentações e prazos."
              />
            </Card>
          ) : (
            <>
              <Card>
                <CardHeader className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-mono text-sm font-semibold">
                      {selectedProcess.cnjNumber ||
                        selectedProcess.adminNumber ||
                        'Sem número atribuído'}
                    </div>
                    <div className="text-xs text-[var(--text-secondary)]">
                      {selectedProcess.clientName} • {selectedProcess.caseTitle}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {kind === 'judicial' && (
                      <>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={openDatajudConfig}
                          title="Configurações do DataJud CNJ (Opt-in)"
                        >
                          <Settings2 className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          size="sm"
                          variant="secondary"
                          disabled={syncingDatajud || !selectedProcess.cnjNumber}
                          onClick={handleClickSyncDatajud}
                          title={
                            selectedProcess.cnjNumber
                              ? 'Consultar movimentações oficiais na API Pública do CNJ'
                              : 'Informe o número CNJ para consultar o DataJud'
                          }
                        >
                          <RefreshCw
                            className={`h-3.5 w-3.5 ${syncingDatajud ? 'animate-spin' : ''}`}
                          />
                          {syncingDatajud ? 'Consultando CNJ...' : 'Atualizar Andamentos (CNJ)'}
                        </Button>
                      </>
                    )}
                    <Button
                      size="sm"
                      variant="primary"
                      onClick={openClientReportModal}
                      title="Gerar Relatório PDF em linguagem simples pronto para enviar ao cliente"
                    >
                      <FileText className="h-3.5 w-3.5" />
                      Relatório p/ Cliente (PDF)
                    </Button>
                    <Badge variant="accent">
                      Valor: {formatCentsToBrl(selectedProcess.causeValueCents)}
                    </Badge>
                    <Button
                      size="sm"
                      variant="outline"
                      data-testid="process-delete-button"
                      onClick={() => void openDeleteProcess(selectedProcess)}
                      title="Excluir processo (vai para a lixeira e pode ser desfeito)"
                      aria-label="Excluir processo"
                    >
                      <Trash2 className="h-3.5 w-3.5 text-[#B91C1C]" />
                      Excluir
                    </Button>
                  </div>
                </CardHeader>
                <CardContent className="space-y-3 text-xs">
                  {syncFeedback && (
                    <Alert variant={syncFeedback.type}>{syncFeedback.msg}</Alert>
                  )}
                  {dlCreatedNotice && (
                    <Alert variant="success">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span>{dlCreatedNotice}</span>
                        {onNavigate && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => onNavigate('deadlines')}
                          >
                            Ir para Central de Prazos
                          </Button>
                        )}
                      </div>
                    </Alert>
                  )}
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <span className="text-[var(--text-secondary)]">Tribunal / Órgão:</span>{' '}
                      {selectedProcess.courtOrOrgan || '—'}
                    </div>
                    <div>
                      <span className="text-[var(--text-secondary)]">Comarca / Vara:</span>{' '}
                      {[selectedProcess.comarca, selectedProcess.varaOrUnit]
                        .filter(Boolean)
                        .join(' • ') || '—'}
                    </div>
                    <div>
                      <span className="text-[var(--text-secondary)]">Classe / Assunto:</span>{' '}
                      {[selectedProcess.legalClass, selectedProcess.subject]
                        .filter(Boolean)
                        .join(' • ') || '—'}
                    </div>
                    <div>
                      <span className="text-[var(--text-secondary)]">Data do protocolo:</span>{' '}
                      {selectedProcess.filedAt ?? 'Não protocolado'}
                    </div>
                    <div className="col-span-2">
                      <span className="text-[var(--text-secondary)]">Próxima providência:</span>{' '}
                      {selectedProcess.nextAction || '—'}
                    </div>
                  </div>
                </CardContent>
              </Card>

              {!selectedProcess.filedAt && (
                <Card>
                  <CardHeader className="flex items-center gap-2 text-xs font-semibold">
                    <FileCheck2 className="h-4 w-4 text-[#168B76]" />
                    Registrar Protocolo
                  </CardHeader>
                  <CardContent>
                    <form
                      onSubmit={(e) => void handleRegisterFiling(e)}
                      className="grid grid-cols-1 md:grid-cols-3 gap-2"
                    >
                      <Input
                        type="date"
                        value={filingDate}
                        onChange={(e) => setFilingDate(e.target.value)}
                      />
                      <Input
                        value={protocolNumber}
                        onChange={(e) => setProtocolNumber(e.target.value)}
                        placeholder="Nº do protocolo (opcional)"
                      />
                      <Button type="submit" size="sm">
                        Confirmar Protocolo
                      </Button>
                    </form>
                  </CardContent>
                </Card>
              )}

              <Card>
                <CardHeader className="text-xs font-semibold">
                  Histórico de Movimentações ({selectedProcess.movements.length})
                </CardHeader>
                <CardContent className="space-y-3">
                  <form
                    onSubmit={(e) => void handleAddMovement(e)}
                    className="grid grid-cols-1 md:grid-cols-4 gap-2"
                  >
                    <Input
                      type="date"
                      value={movDate}
                      onChange={(e) => setMovDate(e.target.value)}
                    />
                    <Input
                      value={movTitle}
                      onChange={(e) => setMovTitle(e.target.value)}
                      placeholder="Título da movimentação..."
                      className="md:col-span-2"
                    />
                    <Button type="submit" size="sm">
                      Adicionar
                    </Button>
                    <Input
                      value={movDesc}
                      onChange={(e) => setMovDesc(e.target.value)}
                      placeholder="Descrição ou observações (opcional)..."
                      className="md:col-span-4"
                    />
                  </form>

                  <div className="divide-y divide-[var(--border-subtle)] border-t border-[var(--border-subtle)] pt-2">
                    {selectedProcess.movements.map((m) => (
                      <div key={m.id} className="py-2.5 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-semibold">{m.title}</span>
                            {m.source === 'datajud' && (
                              <Badge variant="accent">DataJud CNJ</Badge>
                            )}
                            {m.source === 'djen' && (
                              <Badge variant="accent">DJEN</Badge>
                            )}
                            {m.requiresDeadline && (
                              <Badge variant="warning">
                                <AlertTriangle className="h-3 w-3 inline mr-1" />
                                Sugestão de Prazo
                              </Badge>
                            )}
                          </div>
                          <div className="flex items-center gap-2">
                            <Button
                              size="sm"
                              variant={m.requiresDeadline ? 'secondary' : 'ghost'}
                              onClick={() => openDeadlineFromMovement(m)}
                            >
                              <Clock className="h-3 w-3" />
                              Abrir Prazo
                            </Button>
                            <span className="font-mono text-[11px] text-[var(--text-secondary)]">
                              {m.movementDate}
                            </span>
                          </div>
                        </div>
                        {m.description && (
                          <MovementDescription
                            text={m.description}
                            movementDate={m.movementDate}
                            links={{ processId: selectedProcess.id, caseId: selectedProcess.caseId, clientId: selectedProcess.clientId }}
                          />
                        )}
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>
            </>
          )}
        </div>
      </div>

      {/* Modal Consentimento Opt-in DataJud */}
      {consentModalOpen && selectedProcess && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="w-full max-w-lg rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-5 w-5 text-[#168B76]" />
                <h3 className="text-sm font-semibold">
                  Autorizar Consulta Oficial ao CNJ (DataJud e DJEN)
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setConsentModalOpen(false)}
                className="cursor-pointer text-[var(--text-secondary)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="text-xs space-y-2 text-[var(--text-secondary)] leading-relaxed">
              <p>
                Por privacidade (LGPD), integrações externas iniciam desligadas. Ao confirmar, o
                JurisFlow enviará <strong>exclusivamente o número CNJ</strong>{' '}
                <code className="font-mono text-[var(--text-primary)]">
                  {selectedProcess.cnjNumber}
                </code>{' '}
                para duas fontes públicas oficiais do Conselho Nacional de Justiça: o DataJud
                (andamentos) e o Diário de Justiça Eletrônico Nacional (intimações publicadas). Se uma
                estiver fora do ar, o JurisFlow usa a outra.
              </p>
              <p>
                Nenhum nome de cliente, CPF/CNPJ, documento ou sigilo sai do computador. Processos em
                segredo de justiça não retornam dados públicos.
              </p>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-[var(--border-subtle)]">
              <Button variant="outline" size="sm" onClick={() => setConsentModalOpen(false)}>
                Cancelar
              </Button>
              <Button
                size="sm"
                disabled={syncingDatajud}
                onClick={() => void executeDatajudSync(true)}
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Autorizar e Atualizar Andamentos
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Configuração DataJud */}
      {configModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="w-full max-w-lg rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold">Configuração DataJud (API Pública CNJ)</h3>
              <button
                type="button"
                onClick={() => setConfigModalOpen(false)}
                className="cursor-pointer text-[var(--text-secondary)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={(e) => void handleSaveDatajudConfig(e)} className="space-y-3 text-xs">
              <div className="p-3 rounded-lg border border-[var(--border-subtle)] flex items-center justify-between">
                <div>
                  <div className="font-semibold">Habilitar consulta sob demanda ao DataJud</div>
                  <div className="text-[11px] text-[var(--text-secondary)]">
                    Disparada apenas quando você clica em Atualizar Andamentos.
                  </div>
                </div>
                <Switch
                  checked={cfgEnabled}
                  onChange={setCfgEnabled}
                  label="Habilitar DataJud"
                />
              </div>
              <div>
                <FieldLabel>
                  Chave Pública Customizada (opcional — em uso:{' '}
                  {datajudConfigQuery.data?.apiKeyHint ?? 'Padrão CNJ'})
                </FieldLabel>
                <Input
                  value={cfgCustomKey}
                  onChange={(e) => setCfgCustomKey(e.target.value)}
                  placeholder="Deixe vazio para usar a chave pública padrão oficial do CNJ"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-[var(--border-subtle)]">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setConfigModalOpen(false)}
                >
                  Fechar
                </Button>
                <Button type="submit" size="sm">
                  Salvar Configuração
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Abrir Prazo a partir da Movimentação */}
      {deadlineModalMovement && selectedProcess && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="w-full max-w-lg rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Clock className="h-4 w-4 text-[#D6B47A]" />
                <h3 className="text-sm font-semibold">
                  Abrir Prazo a partir da Movimentação
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setDeadlineModalMovement(null)}
                className="cursor-pointer text-[var(--text-secondary)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form
              onSubmit={(e) => void handleCreateDeadlineFromMovement(e)}
              className="space-y-3 text-xs"
            >
              <div>
                <FieldLabel required>Título do Prazo</FieldLabel>
                <Input
                  value={dlTitle}
                  onChange={(e) => setDlTitle(e.target.value)}
                  required
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <FieldLabel required>Data do Evento / Intimação</FieldLabel>
                  <Input
                    type="date"
                    value={dlInitialDate}
                    onChange={(e) => setDlInitialDate(e.target.value)}
                    required
                  />
                </div>
                <div>
                  <FieldLabel required>Regime de Contagem</FieldLabel>
                  <Select
                    value={dlRegime}
                    onChange={(e) => setDlRegime(e.target.value as CountingRegime)}
                  >
                    <option value="cpc_dias_uteis">CPC — Dias Úteis</option>
                    <option value="clt_dias_uteis">CLT — Dias Úteis</option>
                    <option value="penal_dias_corridos">CPP — Dias Corridos</option>
                    <option value="administrativo_corridos">Administrativo — Corridos</option>
                    <option value="horas">Horas</option>
                  </Select>
                </div>
                <div>
                  <FieldLabel required>Quantidade</FieldLabel>
                  <Input
                    type="number"
                    min={1}
                    max={365}
                    value={dlAmount}
                    onChange={(e) => setDlAmount(Number(e.target.value) || 15)}
                  />
                </div>
                <div>
                  <FieldLabel>Prioridade</FieldLabel>
                  <Select
                    value={dlPriority}
                    onChange={(e) =>
                      setDlPriority(e.target.value as 'low' | 'medium' | 'high' | 'urgent')
                    }
                  >
                    <option value="urgent">Urgente</option>
                    <option value="high">Alta</option>
                    <option value="medium">Média</option>
                    <option value="low">Baixa</option>
                  </Select>
                </div>
              </div>
              {dlPreview && (
                <Alert variant="warning">
                  <strong>Vencimento preliminar calculado:</strong>{' '}
                  <span className="font-mono">{dlPreview.calculatedDueAt}</span> — exige sua confirmação
                  humana na Central de Prazos após criar.
                </Alert>
              )}
              <div className="flex justify-end gap-2 pt-2 border-t border-[var(--border-subtle)]">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setDeadlineModalMovement(null)}
                >
                  Cancelar
                </Button>
                <Button type="submit" size="sm" disabled={dlSaving || !dlTitle.trim()}>
                  {dlSaving ? 'Criando...' : 'Criar Prazo Preliminar'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {createOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="w-full max-w-2xl rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-xl">
            <div className="px-5 py-3.5 border-b border-[var(--border-subtle)] flex items-center justify-between">
              <h3 className="text-sm font-semibold">
                {kind === 'judicial' ? 'Novo Processo Judicial' : 'Novo Processo Administrativo'}
              </h3>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="cursor-pointer text-[var(--text-secondary)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={(e) => void handleCreate(e)} className="p-5 space-y-3">
              {errorMsg && <Alert variant="danger">{errorMsg}</Alert>}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="md:col-span-2">
                  <FieldLabel required>Caso Jurídico Vinculado</FieldLabel>
                  <select
                    value={caseId}
                    onChange={(e) => setCaseId(e.target.value)}
                    className="flex h-9 w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 text-sm"
                  >
                    <option value="">Selecione um caso...</option>
                    {(casesQuery.data ?? []).map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.caseCode} — {c.title} ({c.clientName})
                      </option>
                    ))}
                  </select>
                </div>

                {kind === 'judicial' ? (
                  <div>
                    <FieldLabel>Número CNJ (opcional se aguardando protocolo)</FieldLabel>
                    <Input
                      value={cnjNumber}
                      onChange={(e) => setCnjNumber(formatCnj(e.target.value))}
                      placeholder="0000000-00.0000.0.00.0000"
                    />
                  </div>
                ) : (
                  <div>
                    <FieldLabel>Número Administrativo / NB / Protocolo</FieldLabel>
                    <Input
                      value={adminNumber}
                      onChange={(e) => setAdminNumber(e.target.value)}
                      placeholder="Ex.: NB 42/199.999.999-0"
                    />
                  </div>
                )}

                <div>
                  <FieldLabel>{kind === 'judicial' ? 'Tribunal' : 'Órgão'}</FieldLabel>
                  <Input
                    value={courtOrOrgan}
                    onChange={(e) => setCourtOrOrgan(e.target.value)}
                    placeholder={kind === 'judicial' ? 'Ex.: TJMA / TRF1' : 'Ex.: INSS / PROCON'}
                  />
                </div>
                <div>
                  <FieldLabel>Comarca / Município</FieldLabel>
                  <Input value={comarca} onChange={(e) => setComarca(e.target.value)} />
                </div>
                <div>
                  <FieldLabel>{kind === 'judicial' ? 'Vara / Juizado' : 'Agência / Unidade'}</FieldLabel>
                  <Input value={varaOrUnit} onChange={(e) => setVaraOrUnit(e.target.value)} />
                </div>
                <div>
                  <FieldLabel>Classe / Espécie</FieldLabel>
                  <Input value={legalClass} onChange={(e) => setLegalClass(e.target.value)} />
                </div>
                <div>
                  <FieldLabel>Instância</FieldLabel>
                  <Input value={instance} onChange={(e) => setInstance(e.target.value)} />
                </div>
                <div>
                  <FieldLabel>Valor da Causa (R$)</FieldLabel>
                  <Input
                    value={causeValue}
                    onChange={(e) => setCauseValue(e.target.value)}
                    placeholder="0,00"
                  />
                </div>
                <div>
                  <FieldLabel>Próxima providência</FieldLabel>
                  <Input value={nextAction} onChange={(e) => setNextAction(e.target.value)} />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-[var(--border-subtle)]">
                <Button variant="outline" onClick={() => setCreateOpen(false)}>
                  Cancelar
                </Button>
                <Button type="submit" disabled={!caseId}>
                  Cadastrar Processo
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {reportModalOpen && selectedProcess && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-2xl rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-xl space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-2">
              <div className="flex items-center gap-2 text-sm font-semibold">
                <FileText className="h-4 w-4 text-[#14263D] dark:text-[#D6B47A]" />
                Relatório de Andamento para o Cliente (Linguagem Simples)
              </div>
              <button
                type="button"
                onClick={() => setReportModalOpen(false)}
                className="text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="rounded bg-[var(--bg-elevated)] p-2.5 text-xs">
              <strong>{selectedProcess.clientName}</strong> — {selectedProcess.caseTitle}
              <div className="text-[11px] text-[var(--text-secondary)] font-mono mt-0.5">
                {selectedProcess.cnjNumber || selectedProcess.adminNumber || 'Sem número atribuído'}
              </div>
            </div>

            {reportFeedback && <Alert variant="danger">{reportFeedback}</Alert>}

            {!reportResult ? (
              <div className="space-y-3 text-xs">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div>
                    <FieldLabel>Movimentações na linha do tempo</FieldLabel>
                    <Select
                      value={String(reportMaxMovements)}
                      onChange={(e) => setReportMaxMovements(Number(e.target.value))}
                    >
                      <option value="5">Últimas 5 movimentações</option>
                      <option value="12">Últimas 12 movimentações (Recomendado)</option>
                      <option value="25">Últimas 25 movimentações</option>
                    </Select>
                  </div>
                  <div className="flex flex-col justify-end gap-1.5">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={reportIncludeHearings}
                        onChange={(e) => setReportIncludeHearings(e.target.checked)}
                      />
                      Destacar próximas audiências agendadas
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={reportIncludeTechRef}
                        onChange={(e) => setReportIncludeTechRef(e.target.checked)}
                      />
                      Exibir registro oficial discreto abaixo da tradução
                    </label>
                  </div>
                </div>

                <div>
                  <FieldLabel>Recado personalizado para o cliente (opcional)</FieldLabel>
                  <textarea
                    rows={3}
                    value={reportCustomNote}
                    onChange={(e) => setReportCustomNote(e.target.value)}
                    placeholder="Ex.: Não precisa comparecer ao fórum por enquanto; assim que sair a perícia avisaremos."
                    className="w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2 text-xs"
                  />
                </div>

                <label className="flex items-center gap-2 cursor-pointer text-xs">
                  <input
                    type="checkbox"
                    checked={reportExportCopy}
                    onChange={(e) => setReportExportCopy(e.target.checked)}
                  />
                  Exportar também arquivo PDF para anexar no WhatsApp / E-mail (além de salvar no Cofre)
                </label>

                <div className="flex flex-wrap justify-end gap-2 pt-3 border-t border-[var(--border-subtle)]">
                  <Button variant="outline" onClick={() => setReportModalOpen(false)}>
                    Cancelar
                  </Button>
                  <Button
                    variant="secondary"
                    disabled={generatingReport}
                    onClick={() => void handleGenerateClientReport(null)}
                  >
                    <FileText className="h-3.5 w-3.5" />
                    {generatingReport ? 'Gerando...' : 'Apenas Gerar PDF'}
                  </Button>
                  <Button
                    variant="outline"
                    disabled={generatingReport}
                    onClick={() => void handleGenerateClientReport('email')}
                  >
                    <Mail className="h-3.5 w-3.5" />
                    Gerar PDF + Preparar E-mail
                  </Button>
                  <Button
                    disabled={generatingReport}
                    onClick={() => void handleGenerateClientReport('whatsapp')}
                  >
                    <MessageCircle className="h-3.5 w-3.5" />
                    Gerar PDF + Preparar WhatsApp
                  </Button>
                </div>
              </div>
            ) : (
              <div className="space-y-3 text-xs">
                <Alert variant="success" title="Relatório PDF gerado em linguagem simples!">
                  <div>
                    Arquivo: <strong>{reportResult.filename}</strong> ({reportResult.pageCount} pág. •{' '}
                    {(reportResult.byteSize / 1024).toFixed(1)} KB) — salvo criptografado no Cofre.
                  </div>
                  {reportResult.exportedPath && (
                    <div className="mt-1 font-mono text-[11px]">{reportResult.exportedPath}</div>
                  )}
                </Alert>

                <div>
                  <FieldLabel>Mensagem resumida em linguagem simples (pronta para copiar)</FieldLabel>
                  <textarea
                    readOnly
                    rows={8}
                    value={reportResult.plainSummaryText}
                    className="w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-2.5 text-xs"
                  />
                </div>

                <div className="flex flex-wrap justify-between gap-2 pt-2 border-t border-[var(--border-subtle)]">
                  <div className="flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={async () => {
                        await navigator.clipboard.writeText(reportResult.plainSummaryText);
                        setReportFeedback(null);
                      }}
                    >
                      <Copy className="h-3.5 w-3.5" />
                      Copiar Texto
                    </Button>
                    {reportResult.exportedPath && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => void handleOpenReportFolder(reportResult.exportedPath!)}
                      >
                        <FolderOpen className="h-3.5 w-3.5" />
                        Abrir Pasta do PDF
                      </Button>
                    )}
                    {reportResult.communication?.externalUrl && (
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => void handleOpenPreparedCommunication()}
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        Abrir{' '}
                        {reportResult.communication.channel === 'whatsapp'
                          ? 'WhatsApp'
                          : 'E-mail'}
                      </Button>
                    )}
                    {onNavigate && (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => {
                          setReportModalOpen(false);
                          onNavigate('communication');
                        }}
                      >
                        Ir para Comunicação
                      </Button>
                    )}
                  </div>
                  <Button size="sm" onClick={() => setReportModalOpen(false)}>
                    Concluir
                  </Button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
