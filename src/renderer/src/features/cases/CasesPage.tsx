import { useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Briefcase, Clock, Plus, Search, ShieldAlert, Trash2, X } from 'lucide-react';
import { formatCentsToBrl, parseBrlToCents } from '@core/validators';
import type { CaseTimelineEventKind, ConflictAlertDto } from '@shared/schemas/legal';
import { Button } from '../../components/ui/Button';
import { PageHeader } from '../../components/ui/PageHeader';
import { EmptyState } from '../../components/ui/EmptyState';
import { Card, CardContent } from '../../components/ui/Card';
import { FieldLabel, Input } from '../../components/ui/Input';
import { Alert, Badge } from '../../components/ui/Badge';
import { unwrapIpc } from '../../lib/ipc';

interface PartyDraft {
  roleInCase: 'adverse' | 'defendant' | 'author' | 'representative' | 'witness' | 'third_party';
  name: string;
  cpfCnpj: string;
  notes: string;
}

export function CasesPage() {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [areaFilter, setAreaFilter] = useState('');
  const [modalOpen, setModalOpen] = useState(false);

  // Campos de criação
  const [clientId, setClientId] = useState('');
  const [legalAreaId, setLegalAreaId] = useState('');
  const [title, setTitle] = useState('');
  const [demandType, setDemandType] = useState('');
  const [factsSummary, setFactsSummary] = useState('');
  const [clientGoal, setClientGoal] = useState('');
  const [preliminaryBasis, setPreliminaryBasis] = useState('');
  const [existingEvidence, setExistingEvidence] = useState('');
  const [missingEvidence, setMissingEvidence] = useState('');
  const [strategy, setStrategy] = useState('');
  const [risks, setRisks] = useState('');
  const [valueInput, setValueInput] = useState('');
  const [priority, setPriority] = useState<'low' | 'medium' | 'high' | 'urgent'>('medium');
  const [nextAction, setNextAction] = useState('');
  const [createKanbanCard, setCreateKanbanCard] = useState(true);
  const [parties, setParties] = useState<PartyDraft[]>([]);
  const [partyName, setPartyName] = useState('');
  const [partyCpf, setPartyCpf] = useState('');
  const [partyRole, setPartyRole] = useState<PartyDraft['roleInCase']>('adverse');
  const [conflicts, setConflicts] = useState<ConflictAlertDto[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Prontuário Completo do Caso (Linha do Tempo Unificada)
  const [timelineCaseId, setTimelineCaseId] = useState<string | null>(null);
  const [timelineFilter, setTimelineFilter] = useState<'all' | CaseTimelineEventKind>('all');

  const timelineQuery = useQuery({
    queryKey: ['case-unified-timeline', timelineCaseId],
    queryFn: () => unwrapIpc(window.jurisflow.cases.getTimeline(timelineCaseId!)),
    enabled: Boolean(timelineCaseId),
  });

  const casesQuery = useQuery({
    queryKey: ['cases', search, areaFilter],
    queryFn: () =>
      unwrapIpc(
        window.jurisflow.cases.list({
          search,
          legalAreaId: areaFilter || undefined,
          status: 'all',
        }),
      ),
  });

  const clientsQuery = useQuery({
    queryKey: ['clients', '', 'active'],
    queryFn: () => unwrapIpc(window.jurisflow.clients.list({ search: '', status: 'active' })),
  });

  const areasQuery = useQuery({
    queryKey: ['areas'],
    queryFn: () => unwrapIpc(window.jurisflow.areas.list()),
  });

  const activeAreas = (areasQuery.data ?? []).filter((a) => a.isActive);

  const openModal = () => {
    setClientId(clientsQuery.data?.[0]?.id ?? '');
    setLegalAreaId(activeAreas[0]?.id ?? '');
    setTitle('');
    setDemandType('');
    setFactsSummary('');
    setClientGoal('');
    setPreliminaryBasis('');
    setExistingEvidence('');
    setMissingEvidence('');
    setStrategy('');
    setRisks('');
    setValueInput('');
    setPriority('medium');
    setNextAction('');
    setCreateKanbanCard(true);
    setParties([]);
    setConflicts([]);
    setErrorMsg(null);
    setModalOpen(true);
  };

  const addParty = () => {
    if (!partyName.trim()) return;
    setParties((prev) => [
      ...prev,
      { roleInCase: partyRole, name: partyName.trim(), cpfCnpj: partyCpf.trim(), notes: '' },
    ]);
    setPartyName('');
    setPartyCpf('');
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSaving(true);
    try {
      const cents = parseBrlToCents(valueInput) ?? 0;
      const result = await unwrapIpc(
        window.jurisflow.cases.create({
          clientId,
          legalAreaId,
          title: title.trim(),
          demandType: demandType.trim(),
          factsSummary: factsSummary.trim(),
          clientGoal: clientGoal.trim(),
          preliminaryBasis: preliminaryBasis.trim(),
          existingEvidence: existingEvidence.trim(),
          missingEvidence: missingEvidence.trim(),
          strategy: strategy.trim(),
          risks: risks.trim(),
          estimatedValueCents: Math.max(0, cents),
          stage: 'new_attendance',
          priority,
          nextAction: nextAction.trim(),
          parties,
          createKanbanCard,
        }),
      );
      await queryClient.invalidateQueries({ queryKey: ['cases'] });
      await queryClient.invalidateQueries({ queryKey: ['kanban-board'] });
      await queryClient.invalidateQueries({ queryKey: ['dashboard-summary'] });

      if (result.conflicts.length > 0) {
        setConflicts(result.conflicts);
      } else {
        setModalOpen(false);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao criar caso jurídico.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="jf-page-enter space-y-4">
      <PageHeader
        icon={Briefcase}
        title="Casos Jurídicos"
        description="Cada caso pertence a um cliente e se conecta a processos, partes adversas e cartões Kanban."
        actions={
          <Button size="sm" onClick={openModal}>
            <Briefcase className="h-3.5 w-3.5" />
            Novo Caso Jurídico
          </Button>
        }
      />

      <div className="flex flex-wrap gap-2">
        <div className="relative flex-1 min-w-60 max-w-md">
          <Search className="h-3.5 w-3.5 absolute left-3 top-2.5 text-[var(--text-secondary)]" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por título, cliente, código ou tipo..."
            className="pl-8"
          />
        </div>
        <select
          value={areaFilter}
          onChange={(e) => setAreaFilter(e.target.value)}
          className="h-9 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 text-xs"
        >
          <option value="">Todas as áreas</option>
          {activeAreas.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </select>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {(casesQuery.data ?? []).length === 0 ? (
          <Card className="md:col-span-2">
            <EmptyState
              icon={Briefcase}
              title={search.trim() ? 'Nenhum caso encontrado' : 'Nenhum caso jurídico cadastrado'}
              description={
                search.trim()
                  ? 'Revise o termo da busca ou os filtros.'
                  : 'Abra um caso para um cliente e acompanhe processos, partes adversas e prazos em um só lugar.'
              }
              action={
                !search.trim() && (
                  <Button size="sm" onClick={openModal}>
                    <Briefcase className="h-3.5 w-3.5" /> Novo Caso Jurídico
                  </Button>
                )
              }
            />
          </Card>
        ) : (
          (casesQuery.data ?? []).map((c) => (
            <Card key={c.id}>
              <CardContent className="p-4 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[11px] text-[var(--text-secondary)]">
                        {c.caseCode}
                      </span>
                      <Badge variant="neutral">
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{ backgroundColor: c.legalAreaColor }}
                        />
                        {c.legalAreaName}
                      </Badge>
                    </div>
                    <h3 className="text-sm font-semibold mt-1">{c.title}</h3>
                    <div className="text-xs text-[var(--text-secondary)]">
                      Cliente: <strong>{c.clientName}</strong>
                    </div>
                  </div>
                  <Badge variant={c.priority === 'urgent' || c.priority === 'high' ? 'danger' : 'accent'}>
                    {c.priority}
                  </Badge>
                </div>

                {c.factsSummary && (
                  <p className="text-xs text-[var(--text-secondary)] line-clamp-2">
                    {c.factsSummary}
                  </p>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--border-subtle)] text-[11px] text-[var(--text-secondary)]">
                  <span>
                    Valor est.: {formatCentsToBrl(c.estimatedValueCents)} • {c.processesCount}{' '}
                    processo(s)
                  </span>
                  <div className="flex items-center gap-2">
                    <span>Próx.: {c.nextAction || 'Não definida'}</span>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setTimelineFilter('all');
                        setTimelineCaseId(c.id);
                      }}
                    >
                      <Clock className="h-3 w-3" />
                      Prontuário Completo
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card>
          ))
        )}
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-xl">
            <div className="px-5 py-3.5 border-b border-[var(--border-subtle)] flex items-center justify-between">
              <h3 className="text-sm font-semibold">Novo Caso Jurídico</h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="text-[var(--text-secondary)] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={(e) => void handleSubmit(e)} className="p-5 space-y-4">
              {errorMsg && <Alert variant="danger">{errorMsg}</Alert>}
              {conflicts.length > 0 && (
                <Alert variant="warning" title="Caso salvo com alerta de conflito de interesses">
                  <ul className="space-y-1">
                    {conflicts.map((cf, i) => (
                      <li key={i} className="flex items-center gap-1.5">
                        <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
                        <span>{cf.message}</span>
                      </li>
                    ))}
                  </ul>
                  <Button
                    size="sm"
                    variant="outline"
                    className="mt-2"
                    onClick={() => setModalOpen(false)}
                  >
                    Ciente, fechar janela
                  </Button>
                </Alert>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <FieldLabel required>Cliente</FieldLabel>
                  <select
                    value={clientId}
                    onChange={(e) => setClientId(e.target.value)}
                    className="flex h-9 w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 text-sm"
                  >
                    <option value="">Selecione um cliente...</option>
                    {(clientsQuery.data ?? []).map((cl) => (
                      <option key={cl.id} value={cl.id}>
                        {cl.internalCode} — {cl.fullName}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <FieldLabel required>Área Jurídica</FieldLabel>
                  <select
                    value={legalAreaId}
                    onChange={(e) => setLegalAreaId(e.target.value)}
                    className="flex h-9 w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 text-sm"
                  >
                    {activeAreas.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="md:col-span-2">
                  <FieldLabel required>Título do caso</FieldLabel>
                  <Input
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Ex.: Aposentadoria por Idade / Cobrança Indevida"
                  />
                </div>
                <div>
                  <FieldLabel>Tipo de demanda</FieldLabel>
                  <Input
                    value={demandType}
                    onChange={(e) => setDemandType(e.target.value)}
                    placeholder="Ex.: Benefício Previdenciário"
                  />
                </div>
                <div>
                  <FieldLabel>Valor estimado (R$)</FieldLabel>
                  <Input
                    value={valueInput}
                    onChange={(e) => setValueInput(e.target.value)}
                    placeholder="Ex.: 15000,00"
                  />
                </div>
                <div>
                  <FieldLabel>Prioridade</FieldLabel>
                  <select
                    value={priority}
                    onChange={(e) => setPriority(e.target.value as typeof priority)}
                    className="flex h-9 w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 text-sm"
                  >
                    <option value="low">Baixa</option>
                    <option value="medium">Média</option>
                    <option value="high">Alta</option>
                    <option value="urgent">Urgente</option>
                  </select>
                </div>
                <div>
                  <FieldLabel>Próxima providência</FieldLabel>
                  <Input
                    value={nextAction}
                    onChange={(e) => setNextAction(e.target.value)}
                    placeholder="Ex.: Conferir CNIS e procuração"
                  />
                </div>
                <div className="md:col-span-2">
                  <FieldLabel>Resumo dos fatos</FieldLabel>
                  <textarea
                    rows={2}
                    value={factsSummary}
                    onChange={(e) => setFactsSummary(e.target.value)}
                    className="w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2 text-sm"
                  />
                </div>
                <div>
                  <FieldLabel>Objetivo do cliente</FieldLabel>
                  <Input value={clientGoal} onChange={(e) => setClientGoal(e.target.value)} />
                </div>
                <div>
                  <FieldLabel>Fundamentação preliminar</FieldLabel>
                  <Input
                    value={preliminaryBasis}
                    onChange={(e) => setPreliminaryBasis(e.target.value)}
                  />
                </div>
                <div>
                  <FieldLabel>Provas existentes</FieldLabel>
                  <Input
                    value={existingEvidence}
                    onChange={(e) => setExistingEvidence(e.target.value)}
                  />
                </div>
                <div>
                  <FieldLabel>Provas faltantes</FieldLabel>
                  <Input
                    value={missingEvidence}
                    onChange={(e) => setMissingEvidence(e.target.value)}
                  />
                </div>
                <div>
                  <FieldLabel>Estratégia</FieldLabel>
                  <Input value={strategy} onChange={(e) => setStrategy(e.target.value)} />
                </div>
                <div>
                  <FieldLabel>Riscos</FieldLabel>
                  <Input value={risks} onChange={(e) => setRisks(e.target.value)} />
                </div>
              </div>

              <div className="border border-[var(--border-subtle)] rounded-md p-3 space-y-2">
                <div className="text-xs font-semibold">
                  Partes Envolvidas / Adversas (verificação de conflito de interesses)
                </div>
                <div className="flex flex-wrap gap-2">
                  <select
                    value={partyRole}
                    onChange={(e) => setPartyRole(e.target.value as PartyDraft['roleInCase'])}
                    className="h-9 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 text-xs"
                  >
                    <option value="adverse">Parte Adversa</option>
                    <option value="defendant">Réu / Reclamado</option>
                    <option value="author">Autor</option>
                    <option value="representative">Representante</option>
                    <option value="witness">Testemunha</option>
                  </select>
                  <Input
                    value={partyName}
                    onChange={(e) => setPartyName(e.target.value)}
                    placeholder="Nome da parte adversa..."
                    className="flex-1 min-w-40"
                  />
                  <Input
                    value={partyCpf}
                    onChange={(e) => setPartyCpf(e.target.value)}
                    placeholder="CPF/CNPJ (opcional)"
                    className="w-40"
                  />
                  <Button size="sm" variant="outline" onClick={addParty}>
                    <Plus className="h-3.5 w-3.5" />
                    Incluir
                  </Button>
                </div>
                {parties.length > 0 && (
                  <div className="space-y-1">
                    {parties.map((p, idx) => (
                      <div
                        key={idx}
                        className="flex items-center justify-between text-xs bg-[var(--bg-elevated)] px-2.5 py-1 rounded"
                      >
                        <span>
                          <strong>{p.roleInCase}</strong>: {p.name}{' '}
                          {p.cpfCnpj ? `(${p.cpfCnpj})` : ''}
                        </span>
                        <button
                          type="button"
                          onClick={() => setParties((prev) => prev.filter((_, i) => i !== idx))}
                          className="text-[#B91C1C] cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <label className="flex items-center gap-2 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={createKanbanCard}
                  onChange={(e) => setCreateKanbanCard(e.target.checked)}
                />
                Criar automaticamente um cartão vinculado no Quadro Kanban
              </label>

              <div className="flex justify-end gap-2 pt-3 border-t border-[var(--border-subtle)]">
                <Button variant="outline" onClick={() => setModalOpen(false)}>
                  Cancelar
                </Button>
                <Button type="submit" disabled={saving || !clientId || !legalAreaId}>
                  {saving ? 'Salvando...' : 'Criar Caso Jurídico'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {timelineCaseId && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          onClick={() => setTimelineCaseId(null)}
        >
          <div
            className="w-full max-w-4xl max-h-[90vh] flex flex-col rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 border-b border-[var(--border-subtle)] flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold">
                  Prontuário Completo — {timelineQuery.data?.caseItem.caseCode ?? ''}{' '}
                  {timelineQuery.data?.caseItem.title ?? 'Carregando...'}
                </h3>
                {timelineQuery.data && (
                  <p className="text-[11px] text-[var(--text-secondary)]">
                    Cliente: {timelineQuery.data.caseItem.clientName} •{' '}
                    {timelineQuery.data.totalEvents} evento(s) cronológicos integrados
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setTimelineCaseId(null)}
                className="text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {timelineQuery.data && (
              <div className="px-5 py-2.5 border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)]/40 flex flex-wrap gap-1.5 text-[11px]">
                {(
                  [
                    ['all', `Todos (${timelineQuery.data.totalEvents})`],
                    ['appointment', `Atendimentos (${timelineQuery.data.counts.appointment})`],
                    ['document', `Documentos (${timelineQuery.data.counts.document})`],
                    ['movement', `Movimentações (${timelineQuery.data.counts.movement})`],
                    ['deadline', `Prazos (${timelineQuery.data.counts.deadline})`],
                    ['hearing', `Audiências (${timelineQuery.data.counts.hearing})`],
                    ['finance', `Financeiro (${timelineQuery.data.counts.finance})`],
                    ['communication', `Mensagens (${timelineQuery.data.counts.communication})`],
                    ['time_entry', `Horas (${timelineQuery.data.counts.time_entry})`],
                  ] as const
                ).map(([kind, label]) => (
                  <button
                    key={kind}
                    type="button"
                    onClick={() => setTimelineFilter(kind)}
                    className={`px-2.5 py-1 rounded-full border cursor-pointer ${
                      timelineFilter === kind
                        ? 'bg-[#14263D] text-white border-[#14263D] dark:bg-[#D6B47A] dark:text-[#0E1726] dark:border-[#D6B47A]'
                        : 'bg-[var(--bg-surface)] text-[var(--text-secondary)] border-[var(--border-subtle)]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}

            <div className="flex-1 overflow-y-auto p-5 space-y-2.5">
              {timelineQuery.isLoading ? (
                <div className="text-xs text-[var(--text-secondary)] py-6 text-center">
                  Reunindo histórico completo do caso...
                </div>
              ) : (
                (() => {
                  const items = (timelineQuery.data?.events ?? []).filter(
                    (ev) => timelineFilter === 'all' || ev.kind === timelineFilter,
                  );
                  if (items.length === 0) {
                    return (
                      <div className="text-xs text-[var(--text-secondary)] py-8 text-center">
                        Nenhum evento registrado nesta categoria do prontuário.
                      </div>
                    );
                  }
                  return items.map((ev) => (
                    <div
                      key={ev.id}
                      className="p-3 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] flex flex-wrap items-start justify-between gap-2 text-xs"
                    >
                      <div className="space-y-0.5 min-w-0 flex-1">
                        <div className="font-semibold">{ev.title}</div>
                        <div className="text-[11px] text-[var(--text-secondary)]">{ev.subtitle}</div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {ev.statusLabel && (
                          <Badge variant={ev.badgeTone ?? 'neutral'}>{ev.statusLabel}</Badge>
                        )}
                        <span className="font-mono text-[11px] text-[var(--text-secondary)]">
                          {ev.occurredAt.slice(0, 16).replace('T', ' ')}
                        </span>
                      </div>
                    </div>
                  ));
                })()
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
