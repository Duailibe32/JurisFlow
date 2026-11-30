import { useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { FileCheck2, Gavel, Landmark, Plus, Search, X } from 'lucide-react';
import { formatCentsToBrl, formatCnj, parseBrlToCents } from '@core/validators';
import type { ProcessDto } from '@shared/schemas/legal';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardHeader } from '../../components/ui/Card';
import { FieldLabel, Input } from '../../components/ui/Input';
import { Alert, Badge } from '../../components/ui/Badge';
import { unwrapIpc } from '../../lib/ipc';

export function ProcessesPage({ kind }: { kind: 'judicial' | 'administrative' }) {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [selectedProcess, setSelectedProcess] = useState<ProcessDto | null>(null);
  const [createOpen, setCreateOpen] = useState(false);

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

  const casesQuery = useQuery({
    queryKey: ['cases', 'all'],
    queryFn: () => unwrapIpc(window.jurisflow.cases.list({ search: '', status: 'all' })),
  });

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
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          {kind === 'judicial' ? (
            <Gavel className="h-5 w-5 text-[#14263D] dark:text-[#D6B47A]" />
          ) : (
            <Landmark className="h-5 w-5 text-[#168B76]" />
          )}
          <div>
            <h2 className="text-lg font-semibold">
              {kind === 'judicial' ? 'Processos Judiciais' : 'Processos Administrativos'}
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Controle manual de protocolo, movimentações e dados do órgão julgador.
            </p>
          </div>
        </div>
        <Button size="sm" onClick={openCreate}>
          <Plus className="h-3.5 w-3.5" />
          Novo Processo
        </Button>
      </div>

      <div className="relative max-w-md">
        <Search className="h-3.5 w-3.5 absolute left-3 top-2.5 text-[var(--text-secondary)]" />
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Pesquisar por número CNJ/Adm, cliente ou tribunal/órgão..."
          className="pl-8"
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
        <Card className="lg:col-span-2">
          <CardContent className="divide-y divide-[var(--border-subtle)] p-0">
            {(processesQuery.data ?? []).length === 0 ? (
              <div className="p-6 text-center text-xs text-[var(--text-secondary)]">
                Nenhum processo cadastrado nesta categoria.
              </div>
            ) : (
              (processesQuery.data ?? []).map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setSelectedProcess(p)}
                  className={`w-full text-left p-3 hover:bg-[var(--bg-elevated)]/60 cursor-pointer ${
                    selectedProcess?.id === p.id ? 'bg-[var(--bg-elevated)]' : ''
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-semibold">
                      {p.cnjNumber || p.adminNumber || 'Aguardando número'}
                    </span>
                    <Badge variant={p.status === 'awaiting_filing' ? 'warning' : 'success'}>
                      {p.status === 'awaiting_filing' ? 'Aguard. protocolo' : p.status}
                    </Badge>
                  </div>
                  <div className="text-xs font-medium mt-1">{p.caseTitle}</div>
                  <div className="text-[11px] text-[var(--text-secondary)]">
                    {p.clientName} • {p.courtOrOrgan || 'Órgão não informado'}
                  </div>
                </button>
              ))
            )}
          </CardContent>
        </Card>

        <div className="lg:col-span-3 space-y-4">
          {!selectedProcess ? (
            <Card>
              <CardContent className="p-8 text-center text-xs text-[var(--text-secondary)]">
                Selecione um processo à esquerda para registrar protocolo ou acompanhar movimentações.
              </CardContent>
            </Card>
          ) : (
            <>
              <Card>
                <CardHeader className="flex items-center justify-between">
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
                  <Badge variant="accent">
                    Valor: {formatCentsToBrl(selectedProcess.causeValueCents)}
                  </Badge>
                </CardHeader>
                <CardContent className="grid grid-cols-2 gap-3 text-xs">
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
                    <span className="text-[var(--text-secondary)]">Data do protocolo:</span>{' '}
                    {selectedProcess.filedAt ?? 'Não protocolado'}
                  </div>
                  <div>
                    <span className="text-[var(--text-secondary)]">Próxima providência:</span>{' '}
                    {selectedProcess.nextAction || '—'}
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
                  Movimentações Manuais ({selectedProcess.movements.length})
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
                      <div key={m.id} className="py-2 text-xs">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold">{m.title}</span>
                          <span className="font-mono text-[11px] text-[var(--text-secondary)]">
                            {m.movementDate}
                          </span>
                        </div>
                        {m.description && (
                          <p className="text-[11px] text-[var(--text-secondary)] mt-0.5">
                            {m.description}
                          </p>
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
    </div>
  );
}
