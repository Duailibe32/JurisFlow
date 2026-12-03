import { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Archive, CalendarClock, ExternalLink, Gavel, Link2, RefreshCw, RotateCcw, ShieldCheck, Timer, Trash2 } from 'lucide-react';
import type { CnjMonitorConfigDto, DjenCommunicationDto, OabEntry } from '@shared/schemas/cnjMonitor';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardHeader } from '../../components/ui/Card';
import { Input, Select } from '../../components/ui/Input';
import { unwrapIpc } from '../../lib/ipc';
import { DeadlineFromIntimationDialog, HearingFromIntimationDialog } from './IntimationActionDialogs';

const UFS = ['AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS', 'MG', 'PA', 'PB', 'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO'] as const;

function br(iso: string | null | undefined): string {
  if (!iso) return '—';
  const [d, t] = iso.split('T');
  const date = (d ?? '').split('-').reverse().join('/');
  return t && t !== '00:00' ? `${date} às ${t.slice(0, 5)}` : date;
}

function dateTimeBr(iso: string | null): string {
  if (!iso) return 'nunca';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
}

function MonitorSettings({ config, onSaved }: { config: CnjMonitorConfigDto; onSaved: () => Promise<void> }) {
  const [editing, setEditing] = useState(!config.enabled);
  const [oabs, setOabs] = useState<OabEntry[]>(config.oabs.length ? config.oabs : config.suggestedOabs);
  const [newNumber, setNewNumber] = useState('');
  const [newUf, setNewUf] = useState<OabEntry['uf']>('PI');
  const [autoDaily, setAutoDaily] = useState(config.autoDaily);
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const save = async (enabled: boolean) => {
    setBusy(true);
    setFeedback(null);
    try {
      await unwrapIpc(window.jurisflow.cnjMonitor.saveConfig({ enabled, autoDaily, oabs, consentConfirmed: enabled ? consent : false }));
      await onSaved();
      setEditing(false);
      setConsent(false);
      if (enabled) {
        setFeedback({ ok: true, text: 'Monitoramento ligado. Consultando o Diário de Justiça Eletrônico…' });
        const r = await unwrapIpc(window.jurisflow.cnjMonitor.runNow());
        setFeedback({ ok: r.errors.length === 0, text: [r.message, ...r.errors].join(' ') });
        await onSaved();
      } else {
        setFeedback({ ok: true, text: 'Monitoramento desligado. Nenhuma consulta será feita.' });
      }
    } catch (err) {
      setFeedback({ ok: false, text: err instanceof Error ? err.message : 'Não foi possível salvar.' });
    } finally {
      setBusy(false);
    }
  };

  const runNow = async () => {
    setBusy(true);
    setFeedback(null);
    try {
      const r = await unwrapIpc(window.jurisflow.cnjMonitor.runNow());
      setFeedback({ ok: r.errors.length === 0, text: [r.message, ...r.errors].join(' ') });
      await onSaved();
    } catch (err) {
      setFeedback({ ok: false, text: err instanceof Error ? err.message : 'Falha na consulta.' });
    } finally {
      setBusy(false);
    }
  };

  const addOab = () => {
    const numero = newNumber.replace(/\D/g, '').replace(/^0+/, '');
    if (!numero) return;
    if (!oabs.some((o) => o.numero === numero && o.uf === newUf)) setOabs([...oabs, { numero, uf: newUf }]);
    setNewNumber('');
  };

  return (
    <Card>
      <CardHeader className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-semibold">
          <ShieldCheck className="h-4 w-4 text-[#168B76]" />
          Monitoramento de intimações (CNJ)
          <Badge variant={config.enabled ? 'success' : 'neutral'} data-testid="djen-monitor-status">
            {config.enabled ? 'Ligado' : 'Desligado'}
          </Badge>
        </div>
        {config.enabled && !editing && (
          <div className="flex gap-2">
            <Button size="sm" onClick={() => void runNow()} disabled={busy} data-testid="djen-run-now">
              <RefreshCw className={`h-3.5 w-3.5 ${busy ? 'animate-spin' : ''}`} />
              {busy ? 'Consultando…' : 'Verificar agora'}
            </Button>
            <Button size="sm" variant="outline" onClick={() => setEditing(true)}>
              Configurar
            </Button>
          </div>
        )}
      </CardHeader>
      <CardContent className="space-y-3 text-xs">
        {config.enabled && !editing ? (
          <div className="grid gap-1 text-[var(--text-secondary)] md:grid-cols-2">
            <div>
              OAB monitorada(s):{' '}
              <strong className="text-[var(--text-primary)]">{config.oabs.map((o) => `${o.numero}/${o.uf}`).join(', ') || 'nenhuma'}</strong>
            </div>
            <div>
              Checagem automática diária: <strong className="text-[var(--text-primary)]">{config.autoDaily ? 'ligada' : 'desligada'}</strong>
              {config.autoDaily ? ` · ${config.monitoredProcesses} processo(s) ativo(s) revezados no DataJud` : ''}
            </div>
            <div>
              Última consulta: <strong className="text-[var(--text-primary)]">{dateTimeBr(config.lastRunAt)}</strong>
            </div>
            <div className="md:col-span-2">{config.lastRunMessage}</div>
            {config.lastRunError && <div className="text-[#B45309] md:col-span-2">{config.lastRunError}</div>}
          </div>
        ) : (
          <div className="space-y-3">
            <p className="leading-relaxed text-[var(--text-secondary)]">
              O JurisFlow consulta o <strong>Diário de Justiça Eletrônico Nacional</strong> (API pública do CNJ) pelo número da sua OAB e traz as
              intimações publicadas em seu nome, inclusive de processos ainda não cadastrados. Na checagem diária, também atualiza os andamentos dos
              processos ativos no DataJud. São enviados <strong>apenas o número e a UF da OAB e os números CNJ</strong>; nenhum nome de cliente, CPF ou
              documento sai do computador.
            </p>
            <div className="flex flex-wrap items-center gap-2">
              {oabs.map((o) => (
                <span key={`${o.numero}/${o.uf}`} className="flex items-center gap-1 rounded-full border border-[var(--border-subtle)] px-2 py-0.5">
                  OAB {o.numero}/{o.uf}
                  <button
                    type="button"
                    aria-label={`Remover OAB ${o.numero}/${o.uf}`}
                    className="cursor-pointer text-[var(--text-secondary)]"
                    onClick={() => setOabs(oabs.filter((x) => x !== o))}
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </span>
              ))}
              <Input
                aria-label="Número da OAB"
                placeholder="Número da OAB"
                className="h-7 w-32"
                inputMode="numeric"
                value={newNumber}
                onChange={(e) => setNewNumber(e.target.value)}
                data-testid="djen-oab-number"
              />
              <Select aria-label="UF da OAB" className="h-7 w-20" value={newUf} onChange={(e) => setNewUf(e.target.value as OabEntry['uf'])} data-testid="djen-oab-uf">
                {UFS.map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </Select>
              <Button size="sm" variant="secondary" onClick={addOab} data-testid="djen-oab-add">
                Adicionar OAB
              </Button>
            </div>
            <label className="flex items-center gap-2">
              <input type="checkbox" className="h-4 w-4" checked={autoDaily} onChange={(e) => setAutoDaily(e.target.checked)} />
              Checar automaticamente uma vez por dia enquanto o JurisFlow estiver aberto (avisa quando chegar intimação nova)
            </label>
            <label className="flex items-start gap-2">
              <input
                type="checkbox"
                className="mt-0.5 h-4 w-4"
                checked={consent}
                onChange={(e) => setConsent(e.target.checked)}
                data-testid="djen-consent"
              />
              <span>Autorizo o JurisFlow a consultar o CNJ (Diário de Justiça Eletrônico e DataJud) com a(s) OAB(s) acima e os números dos meus processos.</span>
            </label>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" onClick={() => void save(true)} disabled={busy || !consent || oabs.length === 0} data-testid="djen-enable">
                {config.enabled ? 'Salvar e verificar' : 'Ligar monitoramento'}
              </Button>
              {config.enabled && (
                <>
                  <Button size="sm" variant="outline" onClick={() => setEditing(false)} disabled={busy}>
                    Cancelar
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => void save(false)} disabled={busy} data-testid="djen-disable">
                    Desligar monitoramento
                  </Button>
                </>
              )}
            </div>
          </div>
        )}
        {feedback && (
          <p role="status" data-testid="djen-feedback" className={feedback.ok ? 'text-[#168B76]' : 'text-[#B45309]'}>
            {feedback.text}
          </p>
        )}
      </CardContent>
    </Card>
  );
}

function CommunicationCard({
  item,
  processes,
  onChanged,
}: {
  item: DjenCommunicationDto;
  processes: Array<{ id: string; cnjNumber: string; clientName: string; caseId: string; clientId: string }>;
  onChanged: () => Promise<void>;
}) {
  const [expanded, setExpanded] = useState(false);
  const [linkTo, setLinkTo] = useState('');
  const [deadlineOpen, setDeadlineOpen] = useState(false);
  const [hearingOpen, setHearingOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const candidates = useMemo(() => {
    const same = processes.filter((p) => p.cnjNumber.replace(/\D/g, '') === item.cnjDigits);
    return same.length ? same : processes;
  }, [processes, item.cnjDigits]);

  const act = async (fn: () => Promise<unknown>) => {
    setError(null);
    try {
      await fn();
      await onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível concluir.');
    }
  };

  const links = { processId: item.processId, caseId: item.caseId, clientId: item.clientId };
  const sourceLabel = `Diário de Justiça Eletrônico Nacional (${item.tribunal}, ${br(item.publishedAt)})`;
  const long = item.body.length > 360;
  const hearing = item.hearing;

  return (
    <div className="space-y-2 px-4 py-3 text-xs" data-testid="djen-item">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="font-semibold">{item.kind}</span>
          <span className="text-[var(--text-secondary)]">· {br(item.publishedAt)} · {item.tribunal} · {item.organ}</span>
          {item.status === 'new' && <Badge variant="accent">Nova</Badge>}
          {item.requiresDeadline && !item.deadlineId && (
            <Badge variant="warning">
              <Timer className="mr-1 inline h-3 w-3" />
              Prazo sugerido
            </Badge>
          )}
          {item.deadlineId && <Badge variant="success">Prazo criado</Badge>}
          {hearing && !item.hearingId && (
            <Badge variant={hearing.isPast ? 'neutral' : 'warning'} data-testid="djen-hearing-badge">
              <Gavel className="mr-1 inline h-3 w-3" />
              {hearing.title} {br(hearing.scheduledAt)}
              {hearing.isPast ? ' (já passou)' : ''}
            </Badge>
          )}
          {item.hearingId && <Badge variant="success">Audiência na agenda</Badge>}
        </div>
        <span className="font-mono text-[11px] text-[var(--text-secondary)]">{item.cnjMasked || item.cnjDigits}</span>
      </div>

      <div className="text-[11px] text-[var(--text-secondary)]">
        {item.processId ? (
          <span>
            <Link2 className="mr-1 inline h-3 w-3" />
            Vinculada ao processo {item.processNumber}
            {item.clientName ? ` — ${item.clientName}` : ''}
          </span>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <span>Processo não cadastrado ou não vinculado.</span>
            <Select aria-label="Vincular a processo" className="h-7 max-w-xs" value={linkTo} onChange={(e) => setLinkTo(e.target.value)}>
              <option value="">Escolha o processo…</option>
              {candidates.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.cnjNumber || 'sem número'} — {p.clientName}
                </option>
              ))}
            </Select>
            <Button size="sm" variant="outline" disabled={!linkTo} onClick={() => void act(() => unwrapIpc(window.jurisflow.djen.link(item.id, linkTo)))}>
              Vincular
            </Button>
          </div>
        )}
      </div>

      <p className="whitespace-pre-line leading-relaxed">{long && !expanded ? `${item.body.slice(0, 360).trimEnd()}…` : item.body}</p>

      <div className="flex flex-wrap gap-2">
        {long && (
          <Button size="sm" variant="ghost" onClick={() => setExpanded(!expanded)}>
            {expanded ? 'Mostrar menos' : 'Ler texto completo'}
          </Button>
        )}
        {item.link && (
          <Button size="sm" variant="ghost" onClick={() => void window.jurisflow.system.openExternalUrl(item.link!)} title={item.link}>
            <ExternalLink className="h-3.5 w-3.5" />
            Documento no tribunal
          </Button>
        )}
        {item.suggestedDeadline && !item.deadlineId && (
          <Button size="sm" variant="secondary" onClick={() => setDeadlineOpen(true)} data-testid="djen-create-deadline">
            <CalendarClock className="h-3.5 w-3.5" />
            Criar prazo
          </Button>
        )}
        {hearing && !item.hearingId && (
          <Button size="sm" variant="secondary" onClick={() => setHearingOpen(true)} data-testid="djen-create-hearing">
            <Gavel className="h-3.5 w-3.5" />
            Criar audiência
          </Button>
        )}
        {item.status === 'new' && (
          <Button size="sm" variant="ghost" onClick={() => void act(() => unwrapIpc(window.jurisflow.djen.setStatus(item.id, 'read')))}>
            Marcar como lida
          </Button>
        )}
        {item.status !== 'dismissed' ? (
          <Button size="sm" variant="ghost" onClick={() => void act(() => unwrapIpc(window.jurisflow.djen.setStatus(item.id, 'dismissed')))} data-testid="djen-archive">
            <Archive className="h-3.5 w-3.5" />
            Arquivar
          </Button>
        ) : (
          <Button size="sm" variant="ghost" onClick={() => void act(() => unwrapIpc(window.jurisflow.djen.setStatus(item.id, 'read')))}>
            <RotateCcw className="h-3.5 w-3.5" />
            Reabrir
          </Button>
        )}
      </div>
      {error && (
        <p role="alert" className="text-[#B91C1C]">
          {error}
        </p>
      )}

      {deadlineOpen && item.suggestedDeadline && (
        <DeadlineFromIntimationDialog
          open
          onClose={() => setDeadlineOpen(false)}
          suggestion={item.suggestedDeadline}
          publishedAt={item.publishedAt}
          links={links}
          sourceLabel={sourceLabel}
          onCreated={async (deadlineId) => {
            await unwrapIpc(window.jurisflow.djen.markAction({ id: item.id, deadlineId }));
            await onChanged();
          }}
        />
      )}
      {hearingOpen && hearing && (
        <HearingFromIntimationDialog
          open
          onClose={() => setHearingOpen(false)}
          hearing={hearing}
          links={links}
          sourceLabel={sourceLabel}
          onCreated={async (hearingId) => {
            await unwrapIpc(window.jurisflow.djen.markAction({ id: item.id, hearingId }));
            await onChanged();
          }}
        />
      )}
    </div>
  );
}

export function DjenInbox() {
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<'open' | 'new' | 'dismissed' | 'all'>('open');
  const [search, setSearch] = useState('');

  const configQuery = useQuery({
    queryKey: ['cnj-monitor-config'],
    queryFn: () => unwrapIpc(window.jurisflow.cnjMonitor.getConfig()),
  });
  const listQuery = useQuery({
    queryKey: ['djen', status, search],
    queryFn: () => unwrapIpc(window.jurisflow.djen.list({ status, search: search.trim() || undefined })),
  });
  const processesQuery = useQuery({
    queryKey: ['djen-processes'],
    queryFn: () => unwrapIpc(window.jurisflow.processes.list({ processKind: 'judicial', search: '', status: 'all' })),
  });

  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ['cnj-monitor-config'] });
    await queryClient.invalidateQueries({ queryKey: ['djen'] });
    await queryClient.invalidateQueries({ queryKey: ['djen-count'] });
  };

  // A checagem diária roda no processo principal; quando termina, a lista se atualiza sozinha.
  useEffect(() => window.jurisflow.cnjMonitor.onDailyResult(() => void refresh()));

  const items = listQuery.data ?? [];
  const processes = (processesQuery.data ?? []).map((p) => ({
    id: p.id,
    cnjNumber: p.cnjNumber,
    clientName: p.clientName,
    caseId: p.caseId,
    clientId: p.clientId,
  }));

  return (
    <div className="space-y-4" data-testid="djen-inbox">
      {configQuery.data && <MonitorSettings key={`${configQuery.data.enabled}`} config={configQuery.data} onSaved={refresh} />}
      <Card>
        <CardHeader className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-semibold">Intimações recebidas</span>
          <div className="flex flex-wrap gap-2">
            <Input className="h-7 w-56" placeholder="Buscar no texto, órgão, cliente ou número" aria-label="Buscar intimações" value={search} onChange={(e) => setSearch(e.target.value)} />
            <Select className="h-7 w-36" aria-label="Filtrar intimações" value={status} onChange={(e) => setStatus(e.target.value as typeof status)}>
              <option value="open">Abertas</option>
              <option value="new">Novas</option>
              <option value="dismissed">Arquivadas</option>
              <option value="all">Todas</option>
            </Select>
          </div>
        </CardHeader>
        <CardContent className="divide-y divide-[var(--border-subtle)] p-0">
          {items.length === 0 ? (
            <div className="p-6 text-center text-xs text-[var(--text-secondary)]" data-testid="djen-empty">
              {configQuery.data?.enabled
                ? 'Nenhuma intimação neste filtro.'
                : 'Ligue o monitoramento acima para receber as intimações publicadas pela sua OAB.'}
            </div>
          ) : (
            items.map((item) => <CommunicationCard key={item.id} item={item} processes={processes} onChanged={refresh} />)
          )}
        </CardContent>
      </Card>
    </div>
  );
}
