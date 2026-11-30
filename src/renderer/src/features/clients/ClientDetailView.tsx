import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Briefcase, Clock3, Edit2, Gavel, ShieldAlert } from 'lucide-react';
import type { ModuleId } from '@shared/navigation';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardHeader } from '../../components/ui/Card';
import { Alert, Badge } from '../../components/ui/Badge';
import { unwrapIpc } from '../../lib/ipc';

type ClientTab =
  | 'overview'
  | 'personal'
  | 'cases'
  | 'processes'
  | 'tasks'
  | 'documents'
  | 'deadlines'
  | 'financial'
  | 'history';

export function ClientDetailView({
  clientId,
  onBack,
  onEdit,
  onNavigate,
}: {
  clientId: string;
  onBack: () => void;
  onEdit: (clientId: string) => void;
  onNavigate: (moduleId: ModuleId) => void;
}) {
  const [tab, setTab] = useState<ClientTab>('overview');

  const clientQuery = useQuery({
    queryKey: ['client', clientId],
    queryFn: () => unwrapIpc(window.jurisflow.clients.get(clientId)),
  });

  const casesQuery = useQuery({
    queryKey: ['cases', { clientId }],
    queryFn: () => unwrapIpc(window.jurisflow.cases.list({ clientId })),
  });

  const processesQuery = useQuery({
    queryKey: ['processes', { clientId }],
    queryFn: () => unwrapIpc(window.jurisflow.processes.list({ clientId })),
  });

  const tasksQuery = useQuery({
    queryKey: ['tasks', { clientId }],
    queryFn: () => unwrapIpc(window.jurisflow.tasks.list({ clientId })),
  });

  const documentsQuery = useQuery({
    queryKey: ['documents-list', { clientId }],
    queryFn: () => unwrapIpc(window.jurisflow.documents.list({ clientId })),
  });

  const client = clientQuery.data;

  if (!client) {
    return (
      <div className="space-y-3">
        <Button size="sm" variant="outline" onClick={onBack}>
          <ArrowLeft className="h-3.5 w-3.5" />
          Voltar
        </Button>
        <div className="text-xs text-[var(--text-secondary)]">Carregando ficha do cliente...</div>
      </div>
    );
  }

  const tabs: Array<{ id: ClientTab; label: string }> = [
    { id: 'overview', label: 'Visão geral' },
    { id: 'personal', label: 'Dados pessoais' },
    { id: 'cases', label: `Casos (${casesQuery.data?.length ?? 0})` },
    { id: 'processes', label: `Processos (${processesQuery.data?.length ?? 0})` },
    { id: 'tasks', label: `Pendências (${tasksQuery.data?.length ?? 0})` },
    { id: 'documents', label: `Documentos (${documentsQuery.data?.length ?? 0})` },
    { id: 'deadlines', label: 'Prazos (F4)' },
    { id: 'financial', label: 'Financeiro (F7)' },
    { id: 'history', label: 'Histórico' },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Button size="sm" variant="outline" onClick={onBack}>
            <ArrowLeft className="h-3.5 w-3.5" />
            Clientes
          </Button>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-lg font-semibold">{client.fullName}</h2>
              <Badge variant="accent">{client.internalCode}</Badge>
              <Badge variant={client.status === 'active' ? 'success' : 'neutral'}>
                {client.status === 'active' ? 'Ativo' : client.status}
              </Badge>
            </div>
            <p className="text-xs text-[var(--text-secondary)]">
              {client.personType} • {client.cpfCnpjFormatted || 'CPF/CNPJ não informado'}
              {client.primaryPhone ? ` • ${client.primaryPhone}` : ''}
            </p>
          </div>
        </div>

        <Button size="sm" onClick={() => onEdit(client.id)}>
          <Edit2 className="h-3.5 w-3.5" />
          Editar Cadastro
        </Button>
      </div>

      {client.conflicts.length > 0 && (
        <Alert variant="danger" title="Alertas de Conflito de Interesses ou Duplicidade">
          <ul className="list-disc pl-4 space-y-1">
            {client.conflicts.map((cf, idx) => (
              <li key={idx} className="flex items-center gap-1.5">
                <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
                <span>{cf.message}</span>
              </li>
            ))}
          </ul>
        </Alert>
      )}

      <div className="flex flex-wrap gap-1 border-b border-[var(--border-subtle)] pb-2">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer ${
              tab === t.id
                ? 'bg-[#14263D] text-white dark:bg-[#D6B47A] dark:text-[#0E1726]'
                : 'text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'overview' && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <Card>
            <CardHeader className="text-xs font-semibold">Resumo do Cliente</CardHeader>
            <CardContent className="space-y-2 text-xs">
              <div>
                <span className="text-[var(--text-secondary)]">Áreas relacionadas:</span>
                <div className="flex flex-wrap gap-1.5 mt-1">
                  {client.areas.length === 0 ? (
                    <span className="text-[var(--text-secondary)]">Nenhum caso vinculado ainda</span>
                  ) : (
                    client.areas.map((a) => (
                      <Badge key={a.id} variant="neutral">
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{ backgroundColor: a.colorHex }}
                        />
                        {a.name}
                      </Badge>
                    ))
                  )}
                </div>
              </div>
              <div>
                <span className="text-[var(--text-secondary)]">Origem:</span>{' '}
                {client.leadSource || 'Não informada'}
              </div>
              <div>
                <span className="text-[var(--text-secondary)]">Primeiro atendimento:</span>{' '}
                {client.firstAttendanceAt ?? 'Não informado'}
              </div>
            </CardContent>
          </Card>

          <Card className="md:col-span-2">
            <CardHeader className="flex items-center justify-between">
              <span className="text-xs font-semibold">Casos Vinculados</span>
              <Button size="sm" variant="outline" onClick={() => onNavigate('cases')}>
                <Briefcase className="h-3.5 w-3.5" />
                Ir para Casos
              </Button>
            </CardHeader>
            <CardContent className="divide-y divide-[var(--border-subtle)] p-0">
              {(casesQuery.data ?? []).length === 0 ? (
                <div className="p-4 text-xs text-[var(--text-secondary)]">
                  Este cliente ainda não possui casos jurídicos cadastrados.
                </div>
              ) : (
                (casesQuery.data ?? []).map((c) => (
                  <div key={c.id} className="p-3 flex items-center justify-between text-xs">
                    <div>
                      <div className="font-medium">
                        {c.caseCode} — {c.title}
                      </div>
                      <div className="text-[11px] text-[var(--text-secondary)]">
                        {c.legalAreaName} • {c.processesCount} processo(s)
                      </div>
                    </div>
                    <Badge variant="accent">{c.priority}</Badge>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {tab === 'personal' && (
        <Card>
          <CardContent className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
            <div>
              <div className="text-[var(--text-secondary)]">Nome Completo / Razão Social</div>
              <div className="font-medium mt-0.5">{client.fullName}</div>
            </div>
            <div>
              <div className="text-[var(--text-secondary)]">Nome Social</div>
              <div className="font-medium mt-0.5">{client.socialName || '—'}</div>
            </div>
            <div>
              <div className="text-[var(--text-secondary)]">CPF / CNPJ</div>
              <div className="font-mono mt-0.5">{client.cpfCnpjFormatted || '—'}</div>
            </div>
            <div>
              <div className="text-[var(--text-secondary)]">RG / Órgão Emissor</div>
              <div className="font-medium mt-0.5">
                {client.rg ? `${client.rg} ${client.rgIssuer}` : '—'}
              </div>
            </div>
            <div>
              <div className="text-[var(--text-secondary)]">Estado Civil / Profissão</div>
              <div className="font-medium mt-0.5">
                {[client.maritalStatus, client.profession].filter(Boolean).join(' • ') || '—'}
              </div>
            </div>
            <div>
              <div className="text-[var(--text-secondary)]">Representante Legal</div>
              <div className="font-medium mt-0.5">{client.legalRepresentative || '—'}</div>
            </div>
            <div className="md:col-span-2">
              <div className="text-[var(--text-secondary)]">Endereço / CEP</div>
              <div className="font-medium mt-0.5">
                {client.address || '—'} {client.cep ? `• CEP ${client.cep}` : ''}
              </div>
            </div>
            <div>
              <div className="text-[var(--text-secondary)]">Contatos</div>
              <div className="space-y-0.5 mt-0.5">
                {client.contacts.map((ct) => (
                  <div key={ct.id}>
                    <span className="uppercase text-[10px] text-[var(--text-secondary)]">
                      {ct.contactType}:
                    </span>{' '}
                    {ct.value}
                  </div>
                ))}
              </div>
            </div>
            <div className="md:col-span-3">
              <div className="text-[var(--text-secondary)]">Observações</div>
              <div className="mt-0.5 whitespace-pre-wrap">{client.notes || '—'}</div>
            </div>
          </CardContent>
        </Card>
      )}

      {tab === 'cases' && (
        <Card>
          <CardContent className="divide-y divide-[var(--border-subtle)] p-0">
            {(casesQuery.data ?? []).map((c) => (
              <div key={c.id} className="p-3 text-xs flex items-center justify-between">
                <div>
                  <div className="font-semibold">
                    {c.caseCode} — {c.title}
                  </div>
                  <div className="text-[11px] text-[var(--text-secondary)]">
                    {c.legalAreaName} • {c.demandType || 'Sem tipo'} • Próx.:{' '}
                    {c.nextAction || 'Não definida'}
                  </div>
                </div>
                <Button size="sm" variant="outline" onClick={() => onNavigate('cases')}>
                  Abrir Casos
                </Button>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {tab === 'processes' && (
        <Card>
          <CardContent className="divide-y divide-[var(--border-subtle)] p-0">
            {(processesQuery.data ?? []).length === 0 ? (
              <div className="p-4 text-xs text-[var(--text-secondary)]">
                Nenhum processo vinculado.
              </div>
            ) : (
              (processesQuery.data ?? []).map((p) => (
                <div key={p.id} className="p-3 text-xs flex items-center justify-between">
                  <div>
                    <div className="font-semibold flex items-center gap-2">
                      <Gavel className="h-3.5 w-3.5" />
                      {p.cnjNumber || p.adminNumber || 'Sem número atribuído'}
                    </div>
                    <div className="text-[11px] text-[var(--text-secondary)]">
                      {p.courtOrOrgan} • {p.caseTitle}
                    </div>
                  </div>
                  <Badge variant="neutral">{p.status}</Badge>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      )}

      {tab === 'tasks' && (
        <Card>
          <CardContent className="divide-y divide-[var(--border-subtle)] p-0">
            {(tasksQuery.data ?? []).length === 0 ? (
              <div className="p-4 text-xs text-[var(--text-secondary)]">
                Nenhuma tarefa ou pendência vinculada.
              </div>
            ) : (
              (tasksQuery.data ?? []).map((t) => (
                <div key={t.id} className="p-3 text-xs flex items-center justify-between">
                  <div>
                    <div className="font-medium">{t.title}</div>
                    <div className="text-[11px] text-[var(--text-secondary)]">
                      Vencimento: {t.dueAt ?? 'Sem data'}
                    </div>
                  </div>
                  <Badge variant={t.status === 'done' ? 'success' : 'warning'}>{t.status}</Badge>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      )}

      {tab === 'documents' && (
        <Card>
          <CardHeader className="flex items-center justify-between">
            <span className="text-xs font-semibold">Documentos do Cliente</span>
            <Button size="sm" variant="outline" onClick={() => onNavigate('documents')}>
              Abrir Central de Documentos
            </Button>
          </CardHeader>
          <CardContent className="divide-y divide-[var(--border-subtle)] p-0">
            {(documentsQuery.data ?? []).length === 0 ? (
              <div className="p-4 text-xs text-[var(--text-secondary)]">
                Nenhum documento vinculado a este cliente ainda.
              </div>
            ) : (
              (documentsQuery.data ?? []).map((d) => (
                <div key={d.id} className="p-3 text-xs flex items-center justify-between">
                  <div>
                    <div className="font-medium">{d.standardizedName}</div>
                    <div className="text-[11px] text-[var(--text-secondary)]">
                      {d.legalAreaName ?? 'Geral'} • Subpasta {d.subfolderCode} • {d.pageCount} pág.
                    </div>
                  </div>
                  <Badge variant={d.hasDigitalSignature ? 'accent' : 'neutral'}>
                    {d.hasDigitalSignature ? 'Assinado' : d.extension.toUpperCase()}
                  </Badge>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      )}

      {(tab === 'deadlines' || tab === 'financial') && (
        <Card>
          <CardContent className="p-6 flex items-center gap-3 text-xs text-[var(--text-secondary)]">
            <Clock3 className="h-5 w-5 shrink-0" />
            <div>
              Esta aba será alimentada automaticamente quando o módulo correspondente (
              {tab === 'deadlines' ? 'Fase 4 — Central de Prazos' : 'Fase 7 — Financeiro'}
              ) for ativado.
            </div>
          </CardContent>
        </Card>
      )}

      {tab === 'history' && (
        <Card>
          <CardContent className="p-4 text-xs space-y-1">
            <div>Criado em: {client.createdAt}</div>
            <div>Última atualização: {client.updatedAt}</div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
