import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { ExtractedHearing } from '@core/deadlines/hearingExtractor';
import type { DjenSuggestedDeadlineDto } from '@shared/schemas/cnjMonitor';
import { Button } from '../../components/ui/Button';
import { Dialog } from '../../components/ui/Dialog';
import { Input, Select } from '../../components/ui/Input';
import { unwrapIpc } from '../../lib/ipc';

type HearingType = 'conciliation' | 'instruction' | 'initial' | 'pericia' | 'other';
type Modality = 'presencial' | 'virtual' | 'hibrida';
type Regime =
  | 'cpc_dias_uteis'
  | 'penal_dias_corridos'
  | 'clt_dias_uteis'
  | 'administrativo_corridos'
  | 'horas'
  | 'data_fixa'
  | 'personalizado';

export interface IntimationLinks {
  processId: string | null;
  caseId: string | null;
  clientId: string | null;
}

function Label({ children, htmlFor }: { children: React.ReactNode; htmlFor: string }) {
  return (
    <label htmlFor={htmlFor} className="mb-1 block text-[11px] font-medium text-[var(--text-secondary)]">
      {children}
    </label>
  );
}

/** Cria a audiência na agenda a partir do que foi lido na intimação. Nada é criado sem o clique em "Criar audiência". */
export function HearingFromIntimationDialog({
  open,
  onClose,
  hearing,
  links,
  sourceLabel,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  hearing: ExtractedHearing;
  links: IntimationLinks;
  sourceLabel: string;
  onCreated: (hearingId: string) => void | Promise<void>;
}) {
  const queryClient = useQueryClient();
  const [title, setTitle] = useState(hearing.title);
  const [date, setDate] = useState(hearing.date);
  const [time, setTime] = useState(hearing.time ?? '');
  const [type, setType] = useState<HearingType>(hearing.hearingType);
  const [modality, setModality] = useState<Modality>(hearing.modality ?? 'presencial');
  const [location, setLocation] = useState(hearing.link ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const create = async () => {
    if (!date || !time) return setError('Confira a data e informe o horário da audiência.');
    setBusy(true);
    setError(null);
    try {
      const created = await unwrapIpc(
        window.jurisflow.hearings.create({
          processId: links.processId,
          caseId: links.caseId,
          clientId: links.clientId,
          title: title.trim() || hearing.title,
          hearingType: type,
          scheduledAt: `${date}T${time}`,
          locationOrLink: location.trim(),
          modality,
          scriptNotes: `Criada a partir de ${sourceLabel}.\n\nTrecho: ${hearing.excerpt}`.slice(0, 5000),
        }),
      );
      await onCreated(created.id);
      await queryClient.invalidateQueries({ queryKey: ['hearings'] });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível criar a audiência.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Criar audiência a partir da intimação"
      size="md"
      busy={busy}
      testId="hearing-from-intimation"
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Cancelar
          </Button>
          <Button onClick={() => void create()} disabled={busy} data-testid="hearing-from-intimation-confirm">
            Criar audiência
          </Button>
        </div>
      }
    >
      <div className="space-y-3 text-sm">
        <p className="rounded-md bg-[var(--bg-elevated)] px-3 py-2 text-xs text-[var(--text-secondary)]">“{hearing.excerpt}”</p>
        {hearing.isPast && (
          <p role="alert" className="text-xs text-[#B45309]">
            Atenção: essa data já passou. Confira se a audiência não foi redesignada.
          </p>
        )}
        {hearing.mentionsCancellation && (
          <p role="alert" className="text-xs text-[#B45309]">
            O texto menciona cancelamento ou retirada de pauta. Confira antes de criar.
          </p>
        )}
        <div>
          <Label htmlFor="hfi-title">Título</Label>
          <Input id="hfi-title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={180} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label htmlFor="hfi-date">Data</Label>
            <Input id="hfi-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} data-testid="hfi-date" />
          </div>
          <div>
            <Label htmlFor="hfi-time">Horário</Label>
            <Input id="hfi-time" type="time" value={time} onChange={(e) => setTime(e.target.value)} data-testid="hfi-time" />
          </div>
          <div>
            <Label htmlFor="hfi-type">Tipo</Label>
            <Select id="hfi-type" value={type} onChange={(e) => setType(e.target.value as HearingType)}>
              <option value="conciliation">Conciliação</option>
              <option value="instruction">Instrução e julgamento / UNA</option>
              <option value="initial">Inicial</option>
              <option value="pericia">Perícia</option>
              <option value="other">Outra</option>
            </Select>
          </div>
          <div>
            <Label htmlFor="hfi-mod">Modalidade</Label>
            <Select id="hfi-mod" value={modality} onChange={(e) => setModality(e.target.value as Modality)}>
              <option value="presencial">Presencial</option>
              <option value="virtual">Virtual</option>
              <option value="hibrida">Semipresencial / híbrida</option>
            </Select>
          </div>
        </div>
        <div>
          <Label htmlFor="hfi-loc">Local ou link</Label>
          <Input id="hfi-loc" value={location} onChange={(e) => setLocation(e.target.value)} maxLength={400} />
        </div>
        {error && (
          <p role="alert" className="text-xs text-[#B91C1C]">
            {error}
          </p>
        )}
      </div>
    </Dialog>
  );
}

const REGIME_LABELS: Record<Regime, string> = {
  cpc_dias_uteis: 'CPC — dias úteis',
  clt_dias_uteis: 'CLT — dias úteis',
  penal_dias_corridos: 'Penal — dias corridos',
  administrativo_corridos: 'Administrativo — dias corridos',
  horas: 'Horas',
  data_fixa: 'Data fixa',
  personalizado: 'Personalizado',
};

/**
 * Cria o prazo a partir da intimação. Mostra o vencimento calculado antes de criar; o prazo entra
 * "aguardando confirmação" no módulo Prazos, onde o advogado confere e confirma.
 */
export function DeadlineFromIntimationDialog({
  open,
  onClose,
  suggestion,
  publishedAt,
  links,
  sourceLabel,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  suggestion: DjenSuggestedDeadlineDto;
  publishedAt: string;
  links: IntimationLinks;
  sourceLabel: string;
  onCreated: (deadlineId: string) => void | Promise<void>;
}) {
  const queryClient = useQueryClient();
  const [title, setTitle] = useState(suggestion.title);
  const [initialDate, setInitialDate] = useState(suggestion.initialEventDate ?? publishedAt);
  const [amount, setAmount] = useState(String(suggestion.amount || 15));
  const [regime, setRegime] = useState<Regime>(suggestion.regime as Regime);
  const [preview, setPreview] = useState<{ due: string; summary: string; warnings: string[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const unit = regime === 'horas' ? 'hours' : 'days';

  const calc = async () => {
    setError(null);
    try {
      const r = await unwrapIpc(
        window.jurisflow.deadlines.previewCalculation({
          initialEventDate: initialDate,
          countingRegime: regime,
          amount: Math.max(1, Number(amount) || 1),
          unit,
          courtCalendarId: 'cal-br-nacional-base',
        }),
      );
      setPreview({ due: r.calculatedDueAt, summary: r.summaryText, warnings: r.warnings });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível calcular o prazo.');
    }
  };

  const create = async () => {
    setBusy(true);
    setError(null);
    try {
      const created = await unwrapIpc(
        window.jurisflow.deadlines.create({
          title: title.trim() || suggestion.title,
          deadlineType: suggestion.deadlineType || 'Intimação (DJEN)',
          processId: links.processId,
          caseId: links.caseId,
          clientId: links.clientId,
          initialEventDate: initialDate,
          infoSource: sourceLabel,
          publicationDate: suggestion.initialEventDate,
          countingRegime: regime,
          amount: Math.max(1, Number(amount) || 1),
          unit,
          courtCalendarId: 'cal-br-nacional-base',
          notes: 'Prazo sugerido a partir de intimação publicada no Diário de Justiça Eletrônico Nacional. Conferir antes de confirmar.',
        }),
      );
      await onCreated(created.id);
      await queryClient.invalidateQueries({ queryKey: ['deadlines'] });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível criar o prazo.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Criar prazo a partir da intimação"
      size="md"
      busy={busy}
      testId="deadline-from-intimation"
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Cancelar
          </Button>
          <Button variant="outline" onClick={() => void calc()} disabled={busy}>
            Calcular vencimento
          </Button>
          <Button onClick={() => void create()} disabled={busy || !preview} data-testid="deadline-from-intimation-confirm">
            Criar prazo
          </Button>
        </div>
      }
    >
      <div className="space-y-3 text-sm">
        <div>
          <Label htmlFor="dfi-title">Título</Label>
          <Input id="dfi-title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} />
        </div>
        <div className="grid grid-cols-3 gap-3">
          <div>
            <Label htmlFor="dfi-start">Termo inicial (publicação)</Label>
            <Input
              id="dfi-start"
              type="date"
              value={initialDate}
              onChange={(e) => {
                setInitialDate(e.target.value);
                setPreview(null);
              }}
            />
          </div>
          <div>
            <Label htmlFor="dfi-amount">Prazo</Label>
            <Input
              id="dfi-amount"
              inputMode="numeric"
              value={amount}
              onChange={(e) => {
                setAmount(e.target.value.replace(/\D/g, '').slice(0, 3));
                setPreview(null);
              }}
            />
          </div>
          <div>
            <Label htmlFor="dfi-regime">Contagem</Label>
            <Select
              id="dfi-regime"
              value={regime}
              onChange={(e) => {
                setRegime(e.target.value as Regime);
                setPreview(null);
              }}
            >
              {Object.entries(REGIME_LABELS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </Select>
          </div>
        </div>
        {suggestion.warnings.length > 0 && (
          <ul className="list-disc space-y-0.5 pl-4 text-[11px] text-[#B45309]">
            {suggestion.warnings.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        )}
        {preview ? (
          <div className="rounded-md border border-[var(--border-subtle)] px-3 py-2 text-xs" data-testid="dfi-preview">
            <div className="font-semibold">Vencimento calculado: {preview.due.split('T')[0]?.split('-').reverse().join('/')}</div>
            <div className="text-[var(--text-secondary)]">{preview.summary}</div>
            {preview.warnings.map((w) => (
              <div key={w} className="text-[#B45309]">
                {w}
              </div>
            ))}
            <div className="mt-1 text-[var(--text-secondary)]">O prazo entra como “aguardando confirmação” no módulo Prazos.</div>
          </div>
        ) : (
          <p className="text-xs text-[var(--text-secondary)]">Calcule o vencimento para conferir antes de criar.</p>
        )}
        {error && (
          <p role="alert" className="text-xs text-[#B91C1C]">
            {error}
          </p>
        )}
      </div>
    </Dialog>
  );
}
