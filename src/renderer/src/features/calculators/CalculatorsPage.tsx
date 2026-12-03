import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Briefcase, Calculator, FolderOpen, Landmark, RefreshCw, Trash2, Undo2, Users } from 'lucide-react';
import type { CalculationResult } from '@core/calculators/types';
import type { CalculationRequestInput, LegalCalculationDto } from '@shared/schemas/calculators';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card, CardContent } from '../../components/ui/Card';
import { Dialog } from '../../components/ui/Dialog';
import { Input, Select } from '../../components/ui/Input';
import { PageHeader } from '../../components/ui/PageHeader';
import { unwrapIpc } from '../../lib/ipc';
import { FinancialForm } from './FinancialForm';
import { LaborForm } from './LaborForm';
import { ResultView } from './ResultView';
import { SavePanel } from './SavePanel';
import { SocialSecurityForm } from './SocialSecurityForm';
import { formatBrl } from './shared';

type Tab = 'labor' | 'financial' | 'social_security' | 'saved';

const KIND_LABELS: Record<Exclude<Tab, 'saved'>, string> = {
  labor: 'Trabalhista',
  financial: 'Financeira',
  social_security: 'Previdenciária',
};

function monthLabel(m: string | null): string {
  if (!m) return '—';
  return `${m.slice(5, 7)}/${m.slice(0, 4)}`;
}

interface WorkState {
  request: CalculationRequestInput;
  result: CalculationResult;
  title: string;
  saved: LegalCalculationDto | null;
}

function Workspace({ kind, onOpenSaved }: { kind: Exclude<Tab, 'saved'>; onOpenSaved?: WorkState | null }) {
  const [state, setState] = useState<WorkState | null>(onOpenSaved ?? null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const calculate = async (request: CalculationRequestInput, title: string) => {
    setBusy(true);
    setError(null);
    try {
      const result = await unwrapIpc(window.jurisflow.calculations.compute(request));
      setState((prev) => ({ request, result, title, saved: prev?.saved ?? null }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível calcular.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      {!onOpenSaved && (
        <Card>
          <CardContent>
            {kind === 'labor' && <LaborForm onCalculate={(r, t) => void calculate(r, t)} busy={busy} />}
            {kind === 'financial' && <FinancialForm onCalculate={(r, t) => void calculate(r, t)} busy={busy} />}
            {kind === 'social_security' && <SocialSecurityForm onCalculate={(r, t) => void calculate(r, t)} busy={busy} />}
            {error && (
              <p role="alert" className="mt-2 text-xs text-[#B91C1C]" data-testid="calc-error">
                {error}
              </p>
            )}
          </CardContent>
        </Card>
      )}
      {state && (
        <>
          <SavePanel
            key={state.saved?.id ?? 'novo'}
            request={state.request}
            defaultTitle={state.saved?.title ?? state.title}
            saved={state.saved}
            onSaved={(dto) => setState({ ...state, saved: dto, result: dto.result })}
          />
          <ResultView result={state.result} />
        </>
      )}
    </div>
  );
}

function SavedList({ onOpen }: { onOpen: (dto: LegalCalculationDto) => void }) {
  const queryClient = useQueryClient();
  const [kind, setKind] = useState<'all' | 'financial' | 'labor' | 'social_security'>('all');
  const [search, setSearch] = useState('');
  const [lastDeleted, setLastDeleted] = useState<{ id: string; title: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const listQuery = useQuery({
    queryKey: ['calculations', kind, search],
    queryFn: () => unwrapIpc(window.jurisflow.calculations.list({ kind, search: search || undefined })),
  });

  const refresh = () => queryClient.invalidateQueries({ queryKey: ['calculations'] });

  const remove = async (id: string, title: string) => {
    setError(null);
    try {
      await unwrapIpc(window.jurisflow.calculations.delete(id));
      setLastDeleted({ id, title });
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível excluir.');
    }
  };

  const undo = async () => {
    if (!lastDeleted) return;
    await unwrapIpc(window.jurisflow.calculations.restore(lastDeleted.id));
    setLastDeleted(null);
    await refresh();
  };

  const open = async (id: string) => {
    setError(null);
    try {
      onOpen(await unwrapIpc(window.jurisflow.calculations.get(id)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível abrir.');
    }
  };

  const items = listQuery.data ?? [];
  return (
    <Card>
      <CardContent className="space-y-3">
        <div className="flex flex-wrap gap-2">
          <Input className="max-w-xs" placeholder="Buscar por título, cliente ou processo" aria-label="Buscar cálculos" value={search} onChange={(e) => setSearch(e.target.value)} />
          <Select className="max-w-[200px]" aria-label="Filtrar por área" value={kind} onChange={(e) => setKind(e.target.value as typeof kind)}>
            <option value="all">Todas as áreas</option>
            <option value="labor">Trabalhista</option>
            <option value="financial">Financeira</option>
            <option value="social_security">Previdenciária</option>
          </Select>
        </div>
        {lastDeleted && (
          <div className="flex items-center gap-2 rounded-md bg-[var(--bg-elevated)] px-3 py-2 text-xs" role="status">
            <span>“{lastDeleted.title}” foi para a lixeira.</span>
            <Button size="sm" variant="ghost" onClick={() => void undo()} data-testid="calc-undo-delete">
              <Undo2 className="h-3.5 w-3.5" />
              Desfazer
            </Button>
          </div>
        )}
        {error && <p className="text-xs text-[#B91C1C]">{error}</p>}
        {items.length === 0 ? (
          <p className="py-6 text-center text-sm text-[var(--text-secondary)]">Nenhum cálculo salvo ainda.</p>
        ) : (
          <table className="w-full text-sm" data-testid="calc-saved-list">
            <thead>
              <tr className="text-left text-xs text-[var(--text-secondary)]">
                <th className="py-1">Título</th>
                <th>Área</th>
                <th>Vínculo</th>
                <th className="text-right">Valor</th>
                <th>Data-base</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {items.map((c) => (
                <tr key={c.id} className="border-t border-[var(--border-subtle)]">
                  <td className="py-1.5 font-medium">{c.title}</td>
                  <td>
                    <Badge>{KIND_LABELS[c.kind]}</Badge>
                  </td>
                  <td className="text-xs text-[var(--text-secondary)]">
                    {[c.clientName, c.processNumber ?? c.caseTitle].filter(Boolean).join(' · ') || '—'}
                  </td>
                  <td className="text-right tabular-nums">{formatBrl(c.totalCents)}</td>
                  <td className="text-xs">{c.baseDate.split('-').reverse().join('/')}</td>
                  <td className="whitespace-nowrap text-right">
                    <Button size="sm" variant="ghost" onClick={() => void open(c.id)} aria-label={`Abrir ${c.title}`}>
                      <FolderOpen className="h-3.5 w-3.5" />
                      Abrir
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => void remove(c.id, c.title)} aria-label={`Excluir ${c.title}`}>
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </CardContent>
    </Card>
  );
}

export function CalculatorsPage() {
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<Tab>('labor');
  const [opened, setOpened] = useState<LegalCalculationDto | null>(null);
  const [updateOpen, setUpdateOpen] = useState(false);
  const [consent, setConsent] = useState(false);
  const [updating, setUpdating] = useState(false);
  const [updateMsg, setUpdateMsg] = useState<string | null>(null);

  const statusQuery = useQuery({
    queryKey: ['calc-indices-status'],
    queryFn: () => unwrapIpc(window.jurisflow.calculations.indicesStatus()),
  });
  const status = statusQuery.data;
  const lastIpca = status?.series.find((s) => s.id === 'IPCA')?.lastMonth ?? null;

  const runUpdate = async () => {
    if (!consent) return;
    setUpdating(true);
    setUpdateMsg(null);
    try {
      const st = await unwrapIpc(window.jurisflow.calculations.updateIndices(true));
      await queryClient.invalidateQueries({ queryKey: ['calc-indices-status'] });
      setUpdateMsg(`Índices atualizados (${st.version}).`);
      setUpdateOpen(false);
    } catch (err) {
      setUpdateMsg(err instanceof Error ? err.message : 'Falha ao atualizar os índices.');
    } finally {
      setUpdating(false);
      setConsent(false);
    }
  };

  const tabs: Array<{ id: Tab; label: string; icon: typeof Calculator }> = [
    { id: 'labor', label: 'Trabalhista', icon: Briefcase },
    { id: 'financial', label: 'Financeira', icon: Landmark },
    { id: 'social_security', label: 'Previdenciária', icon: Users },
    { id: 'saved', label: 'Cálculos salvos', icon: FolderOpen },
  ];

  return (
    <div className="space-y-4" data-testid="calculators-page">
      <PageHeader
        icon={Calculator}
        title="Calculadoras jurídicas"
        description="Cálculos trabalhistas, financeiros e previdenciários com memória de cálculo detalhada. Todo resultado exige a conferência do advogado."
        meta={
          status && (
            <>
              <Badge variant="accent">
                <span data-testid="calc-indices-version">Índices {status.version}</span>
              </Badge>
              <Badge>IPCA até {monthLabel(lastIpca)}</Badge>
              <Badge>{status.origin === 'embedded' ? 'Tabela embutida no app' : 'Atualizados pelo usuário'}</Badge>
            </>
          )
        }
        actions={
          <Button variant="outline" size="sm" onClick={() => setUpdateOpen(true)} data-testid="calc-update-indices">
            <RefreshCw className="h-3.5 w-3.5" />
            Atualizar índices
          </Button>
        }
      />
      {updateMsg && (
        <p role="status" className="text-xs text-[var(--text-secondary)]">
          {updateMsg}
        </p>
      )}

      <div className="flex flex-wrap gap-1 border-b border-[var(--border-subtle)]" role="tablist">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            data-testid={`calc-tab-${t.id}`}
            onClick={() => {
              setTab(t.id);
              setOpened(null);
            }}
            className={`flex items-center gap-1.5 border-b-2 px-3 py-2 text-sm ${
              tab === t.id ? 'border-[#D6B47A] font-medium text-[var(--text-primary)]' : 'border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <t.icon className="h-4 w-4" />
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'saved' ? (
        opened ? (
          <div className="space-y-3">
            <Button variant="ghost" size="sm" onClick={() => setOpened(null)}>
              ← Voltar à lista
            </Button>
            <Workspace
              key={opened.id}
              kind={opened.kind}
              onOpenSaved={{ request: opened.request, result: opened.result, title: opened.title, saved: opened }}
            />
          </div>
        ) : (
          <SavedList onOpen={setOpened} />
        )
      ) : (
        <Workspace key={tab} kind={tab} />
      )}

      <Dialog
        open={updateOpen}
        onClose={() => setUpdateOpen(false)}
        title="Atualizar índices pela internet"
        size="md"
        busy={updating}
        testId="calc-update-dialog"
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setUpdateOpen(false)} disabled={updating}>
              Cancelar
            </Button>
            <Button onClick={() => void runUpdate()} disabled={!consent || updating} data-testid="calc-update-confirm">
              {updating ? 'Consultando…' : 'Consultar o Banco Central'}
            </Button>
          </div>
        }
      >
        <div className="space-y-3 text-sm">
          <p>
            O JurisFlow vai consultar as séries públicas do Banco Central (api.bcb.gov.br) dos últimos anos: IPCA, IPCA-E, INPC, IGP-M, SELIC, TR,
            poupança e salário mínimo. <strong>Nenhum dado de cliente, processo ou cálculo é enviado.</strong>
          </p>
          <p className="text-xs text-[var(--text-secondary)]">
            Tabela atual: {status?.version ?? '—'} ({status?.origin === 'embedded' ? 'embutida no aplicativo' : 'baixada anteriormente'}). Os meses mais
            antigos continuam vindo da tabela embutida. Cálculos já salvos não mudam até serem recalculados.
          </p>
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-0.5 h-4 w-4" checked={consent} onChange={(e) => setConsent(e.target.checked)} data-testid="calc-update-consent" />
            <span>Autorizo esta consulta à internet agora.</span>
          </label>
        </div>
      </Dialog>
    </div>
  );
}
