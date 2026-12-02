import { useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  CircleDashed,
  FileText,
  FolderOpen,
  History,
  Loader2,
  PenLine,
  Printer,
  RotateCcw,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import {
  applyReviewMask,
  buildReviewFieldStates,
  predictGeneratedFileName,
  REVIEW_CATEGORY_LABELS,
  REVIEW_CATEGORY_ORDER,
  summarizeReview,
  type ReviewFieldState,
} from '@shared/templates/reviewFields';
import { Dialog } from '../../components/ui/Dialog';
import { Button } from '../../components/ui/Button';
import { cn } from '../../lib/cn';

export type ReviewOutputFormat = 'pdf' | 'pdf_print' | 'docx';
export type ReviewSaveScope = 'document' | 'record';

export interface ReviewGenerateResult {
  title: string;
  outputFormat: string;
  exportedPath?: string | null;
}

type Phase =
  | { kind: 'idle' }
  | { kind: 'confirm-records' }
  | { kind: 'working'; step: string }
  | { kind: 'done'; result: ReviewGenerateResult; recordUpdates: number }
  | { kind: 'error'; message: string };

const FORMAT_OPTIONS: { value: ReviewOutputFormat; title: string; desc: string; icon: typeof FileText }[] = [
  { value: 'pdf', title: 'PDF Digital', desc: 'Para protocolo eletrônico e envio', icon: FileText },
  { value: 'pdf_print', title: 'PDF para impressão', desc: 'Margens e cores otimizadas para papel', icon: Printer },
  { value: 'docx', title: 'Word DOCX editável', desc: 'Para ajustes finais no Word', icon: PenLine },
];

function statusChip(st: ReviewFieldState) {
  switch (st.status) {
    case 'auto':
      return <span className="jf-chip jf-chip-success">Do cadastro</span>;
    case 'manual':
      return <span className="jf-chip jf-chip-accent">Preenchido agora</span>;
    case 'invalid':
      return <span className="jf-chip jf-chip-danger">Inválido</span>;
    default:
      return st.def.required ? (
        <span className="jf-chip jf-chip-danger">Obrigatório</span>
      ) : (
        <span className="jf-chip jf-chip-neutral">Opcional</span>
      );
  }
}

export function ReviewGenerateDialog(props: {
  open: boolean;
  onClose: () => void;
  docTitle: string;
  templateName: string;
  clientName: string | null;
  processLabel: string | null;
  clientId: string;
  processId: string;
  usedTokens: string[];
  baseVariables: Record<string, string>;
  manualValues: Record<string, string>;
  onManualValueChange: (token: string, value: string) => void;
  saveScopes: Record<string, ReviewSaveScope>;
  onSaveScopeChange: (token: string, scope: ReviewSaveScope) => void;
  suggestions: Record<string, string[]>;
  /** Valores lembrados de documentos anteriores (sugestões; nada é aplicado sem clique). */
  remembered?: Record<string, string>;
  outputFormat: ReviewOutputFormat;
  onOutputFormatChange: (f: ReviewOutputFormat) => void;
  exportExternal: boolean;
  onExportExternalChange: (v: boolean) => void;
  openAfter: boolean;
  onOpenAfterChange: (v: boolean) => void;
  openFolderAfter: boolean;
  onOpenFolderAfterChange: (v: boolean) => void;
  needsSignatureAuth: boolean;
  authorizeSignature: boolean;
  onAuthorizeSignatureChange: (v: boolean) => void;
  confirmOptional: boolean;
  onConfirmOptionalChange: (v: boolean) => void;
  previewText: string;
  onApplyRecordUpdate: (token: string, value: string) => Promise<void>;
  onGenerate: () => Promise<ReviewGenerateResult | null>;
  onOpenExported: (path: string) => Promise<void>;
  onOpenFolder: (path: string) => Promise<void>;
}) {
  const [phase, setPhase] = useState<Phase>({ kind: 'idle' });
  const [touched, setTouched] = useState<Record<string, boolean>>({});

  const states = useMemo(
    () => buildReviewFieldStates(props.usedTokens, props.baseVariables, props.manualValues),
    [props.usedTokens, props.baseVariables, props.manualValues],
  );
  const summary = useMemo(() => summarizeReview(states), [states]);
  const remembered = props.remembered ?? {};
  // Campos vazios (sem cadastro e sem digitação) para os quais há valor lembrado.
  const rememberable = states.filter(
    (s) => s.status === 'pending' && (remembered[s.def.token] ?? '').trim().length > 0,
  );
  const applyAllRemembered = () => {
    for (const s of rememberable) {
      props.onManualValueChange(s.def.token, applyReviewMask(s.def.mask, remembered[s.def.token] ?? ''));
    }
  };
  const filled = summary.auto + summary.manual;

  const recordUpdates = states.filter(
    (s) =>
      props.saveScopes[s.def.token] === 'record' &&
      s.def.recordTarget &&
      s.status === 'manual' &&
      s.manualValue.trim().length > 0,
  );

  const busy = phase.kind === 'working';
  const blockedReason = summary.pendingRequired > 0
    ? `Preencha ${summary.pendingRequired} campo(s) obrigatório(s).`
    : summary.invalid > 0
      ? `Corrija ${summary.invalid} campo(s) com informação inválida.`
      : summary.pendingOptional > 0 && !props.confirmOptional
        ? 'Confirme a geração com campos opcionais em branco.'
        : props.needsSignatureAuth && !props.authorizeSignature
          ? 'Autorize a assinatura visual para continuar.'
          : null;

  const fileName = predictGeneratedFileName(props.docTitle || 'Documento', props.outputFormat);

  const runGeneration = async () => {
    try {
      let applied = 0;
      for (const st of recordUpdates) {
        setPhase({ kind: 'working', step: `Atualizando cadastro: ${st.def.label}…` });
        await props.onApplyRecordUpdate(st.def.token, st.manualValue);
        applied += 1;
      }
      setPhase({ kind: 'working', step: 'Gerando documento e gravando no cofre criptografado…' });
      const result = await props.onGenerate();
      if (!result) {
        setPhase({ kind: 'idle' });
        return;
      }
      setPhase({ kind: 'done', result, recordUpdates: applied });
      if (result.exportedPath) {
        if (props.openAfter) await props.onOpenExported(result.exportedPath).catch(() => undefined);
        if (props.openFolderAfter) {
          const dir = result.exportedPath.replace(/[\\/][^\\/]+$/, '');
          await props.onOpenFolder(dir).catch(() => undefined);
        }
      }
    } catch (err) {
      setPhase({ kind: 'error', message: err instanceof Error ? err.message : 'Falha ao gerar o documento.' });
    }
  };

  const onPrimary = () => {
    if (recordUpdates.length > 0 && phase.kind !== 'confirm-records') {
      setPhase({ kind: 'confirm-records' });
      return;
    }
    void runGeneration();
  };

  const closeAll = () => {
    setPhase({ kind: 'idle' });
    props.onClose();
  };

  const grouped = REVIEW_CATEGORY_ORDER.map((cat) => ({
    cat,
    items: states.filter((s) => s.def.category === cat),
  })).filter((g) => g.items.length > 0);

  const linkedLabel = (entity: 'client' | 'process') =>
    entity === 'client' ? 'Atualizar também o cadastro do cliente' : 'Atualizar também o cadastro do processo';

  return (
    <Dialog
      open={props.open}
      onClose={closeAll}
      busy={busy}
      size="xl"
      testId="review-dialog"
      title="Revisar documento"
      subtitle={
        <span>
          {props.templateName}
          {props.clientName ? ` · ${props.clientName}` : ' · Sem cliente vinculado'}
          {props.processLabel ? ` · ${props.processLabel}` : ''}
        </span>
      }
      headerExtra={
        <div className="hidden sm:flex flex-col items-end gap-1 pr-1" aria-live="polite">
          <span className="text-[11px] text-[var(--text-secondary)]">
            {filled} de {summary.total} campos preenchidos
          </span>
          <div className="h-1.5 w-36 overflow-hidden rounded-full bg-[var(--bg-elevated)]">
            <div
              className="h-full rounded-full bg-[#168B76] transition-all"
              style={{ width: `${summary.total ? Math.round((filled / summary.total) * 100) : 100}%` }}
            />
          </div>
        </div>
      }
      footer={
        phase.kind === 'done' ? (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs text-[var(--text-secondary)]">Documento salvo no cofre do cliente.</span>
            <div className="flex gap-2">
              {phase.result.exportedPath && (
                <Button size="sm" variant="outline" onClick={() => void props.onOpenFolder(phase.result.exportedPath!.replace(/[\\/][^\\/]+$/, ''))}>
                  <FolderOpen className="h-3.5 w-3.5" /> Abrir pasta
                </Button>
              )}
              <Button size="sm" onClick={closeAll}>Concluir</Button>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0 text-xs">
              {blockedReason ? (
                <span className="inline-flex items-center gap-1.5 text-[#B45309] dark:text-[#F59E0B]">
                  <AlertCircle className="h-3.5 w-3.5 shrink-0" /> {blockedReason}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 text-[#168B76] dark:text-[#22A88F]">
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0" /> Documento pronto para geração
                </span>
              )}
            </div>
            <div className="flex gap-2">
              <Button size="sm" variant="outline" onClick={closeAll} disabled={busy}>
                Voltar ao editor
              </Button>
              <Button size="sm" onClick={onPrimary} disabled={busy || Boolean(blockedReason)} data-testid="review-generate">
                {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
                {phase.kind === 'confirm-records' ? 'Confirmar atualização e gerar' : 'Gerar documento'}
              </Button>
            </div>
          </div>
        )
      }
    >
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_300px]">
        {/* Coluna principal: resumo + formulário */}
        <div className="space-y-5 p-5">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-6" role="list" aria-label="Resumo de validação">
            {[
              { k: 'Automáticos', v: summary.auto, tone: 'success' },
              { k: 'Pendentes', v: summary.pending, tone: summary.pending ? 'warning' : 'neutral' },
              { k: 'Obrigatórios', v: summary.required, tone: 'neutral' },
              { k: 'Opcionais', v: summary.optional, tone: 'neutral' },
              { k: 'Inválidos', v: summary.invalid, tone: summary.invalid ? 'danger' : 'neutral' },
              { k: 'Pronto', v: summary.ready ? 'Sim' : 'Não', tone: summary.ready ? 'success' : 'warning' },
            ].map((m) => (
              <div key={m.k} role="listitem" className={cn('jf-stat', `jf-stat-${m.tone}`)}>
                <div className="text-[10px] uppercase tracking-wide opacity-75">{m.k}</div>
                <div className="text-lg font-semibold leading-tight">{m.v}</div>
              </div>
            ))}
          </div>

          {phase.kind === 'error' && (
            <div role="alert" className="flex items-start gap-2 rounded-lg border border-[#B91C1C]/40 bg-[#B91C1C]/10 p-3 text-xs">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#B91C1C]" />
              <div>
                <div className="font-semibold">Não foi possível concluir</div>
                <div>{phase.message}</div>
              </div>
            </div>
          )}
          {phase.kind === 'working' && (
            <div role="status" className="flex items-center gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3 text-xs">
              <Loader2 className="h-4 w-4 animate-spin" /> {phase.step}
            </div>
          )}
          {phase.kind === 'done' && (
            <div role="status" className="flex items-start gap-2 rounded-lg border border-[#168B76]/40 bg-[#168B76]/10 p-3 text-xs">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#168B76]" />
              <div>
                <div className="font-semibold">Documento gerado com sucesso</div>
                <div>
                  “{phase.result.title}” ({phase.result.outputFormat.toUpperCase()}) foi gravado no cofre criptografado
                  {phase.result.exportedPath ? ` e exportado em ${phase.result.exportedPath}` : ''}.
                  {phase.recordUpdates > 0 ? ` ${phase.recordUpdates} cadastro(s) atualizado(s) e auditado(s).` : ''}
                </div>
                {phase.result.exportedPath && (
                  <div className="mt-1 text-[#B45309]">A cópia exportada fica fora da proteção do cofre do JurisFlow.</div>
                )}
              </div>
            </div>
          )}
          {phase.kind === 'confirm-records' && (
            <div role="alert" className="rounded-lg border border-[#D6B47A]/60 bg-[#D6B47A]/10 p-3 text-xs">
              <div className="mb-1 font-semibold">Confirme a atualização dos cadastros</div>
              <ul className="list-disc space-y-0.5 pl-5">
                {recordUpdates.map((s) => (
                  <li key={s.def.token}>
                    {s.def.label}: <strong>{s.manualValue}</strong>
                    {s.autoValue ? ` (substitui “${s.autoValue}”)` : ' (campo atualmente vazio)'}
                  </li>
                ))}
              </ul>
              <div className="mt-1 text-[var(--text-secondary)]">
                A alteração exige permissão de edição e é registrada na trilha de auditoria.
              </div>
            </div>
          )}

          {rememberable.length > 0 && phase.kind !== 'done' && (
            <div
              className="flex flex-wrap items-center gap-2 rounded-lg border border-[#D6B47A]/50 bg-[#D6B47A]/10 px-3 py-2 text-xs"
              data-testid="review-memory-banner"
            >
              <History className="h-4 w-4 shrink-0 text-[#9A7B45] dark:text-[#D6B47A]" />
              <span className="min-w-0 flex-1">
                {rememberable.length} campo(s) em branco têm valores usados em documentos anteriores
                {props.clientName ? ` de ${props.clientName}` : ''}. Revise antes de gerar.
              </span>
              <Button
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={applyAllRemembered}
                data-testid="review-memory-apply-all"
              >
                Usar valores lembrados
              </Button>
            </div>
          )}

          {states.length === 0 && (
            <div className="rounded-lg border border-dashed border-[var(--border-subtle)] p-6 text-center text-xs text-[var(--text-secondary)]">
              Este documento não utiliza campos dinâmicos.
            </div>
          )}

          {grouped.map((g) => (
            <fieldset key={g.cat} className="space-y-2.5" disabled={busy || phase.kind === 'done'}>
              <legend className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                {REVIEW_CATEGORY_LABELS[g.cat]}
              </legend>
              <div className="grid grid-cols-1 gap-x-4 gap-y-3 md:grid-cols-2">
                {g.items.map((st) => {
                  const id = `rv-${st.def.token.replace(/[^a-z0-9]/gi, '-')}`;
                  const showError = st.error && (touched[st.def.token] || st.manualValue.length >= 6);
                  const sug = props.suggestions[st.def.token] ?? [];
                  const canRecord =
                    st.def.recordTarget &&
                    ((st.def.recordTarget.entity === 'client' && props.clientId) ||
                      (st.def.recordTarget.entity === 'process' && props.processId));
                  return (
                    <div key={st.def.token} className="min-w-0">
                      <div className="mb-1 flex items-center justify-between gap-2">
                        <label htmlFor={id} className="truncate text-xs font-medium">
                          {st.def.label}
                          {st.def.required && (
                            <span className="ml-0.5 text-[#B91C1C]" aria-hidden="true">*</span>
                          )}
                        </label>
                        {statusChip(st)}
                      </div>
                      <input
                        id={id}
                        name={st.def.token}
                        data-token={st.def.token}
                        aria-required={st.def.required}
                        aria-invalid={Boolean(showError)}
                        aria-describedby={`${id}-help`}
                        list={sug.length ? `${id}-list` : undefined}
                        autoComplete="off"
                        spellCheck={false}
                        value={st.manualValue}
                        placeholder={st.autoValue || st.def.placeholder || 'Informe o valor'}
                        onChange={(e) => props.onManualValueChange(st.def.token, applyReviewMask(st.def.mask, e.target.value))}
                        onBlur={() => setTouched((t) => ({ ...t, [st.def.token]: true }))}
                        className={cn(
                          'jf-input h-9 w-full rounded-md border bg-[var(--bg-surface)] px-3 text-sm',
                          showError
                            ? 'border-[#B91C1C] focus-visible:ring-[#B91C1C]'
                            : st.status === 'pending' && st.def.required
                              ? 'border-[#B45309]/60'
                              : 'border-[var(--border-subtle)]',
                          // Valor vindo do cadastro: exibido com contraste de texto real (não parece campo vazio).
                          st.status === 'auto' && 'placeholder:text-[var(--text-primary)] placeholder:opacity-100',
                        )}
                      />
                      {sug.length > 0 && (
                        <datalist id={`${id}-list`}>
                          {sug.map((s) => (
                            <option key={s} value={s} />
                          ))}
                        </datalist>
                      )}
                      <div id={`${id}-help`} className="mt-1 min-h-[16px] text-[11px]">
                        {showError ? (
                          <span className="text-[#B91C1C] dark:text-[#EF4444]">{st.error}</span>
                        ) : st.status === 'auto' ? (
                          <span className="text-[var(--text-secondary)]">Valor do cadastro. Digite para substituir apenas neste documento.</span>
                        ) : st.status === 'manual' && st.autoValue ? (
                          <button
                            type="button"
                            className="inline-flex items-center gap-1 text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                            onClick={() => props.onManualValueChange(st.def.token, '')}
                          >
                            <RotateCcw className="h-3 w-3" /> Restaurar valor do cadastro
                          </button>
                        ) : st.status === 'pending' && remembered[st.def.token] ? (
                          <button
                            type="button"
                            data-testid="review-memory-use"
                            className="inline-flex max-w-full items-center gap-1 truncate text-[#9A7B45] hover:underline dark:text-[#D6B47A]"
                            title="Valor usado em um documento anterior"
                            onClick={() =>
                              props.onManualValueChange(
                                st.def.token,
                                applyReviewMask(st.def.mask, remembered[st.def.token] ?? ''),
                              )
                            }
                          >
                            <History className="h-3 w-3 shrink-0" />
                            <span className="truncate">Usar o último valor: {remembered[st.def.token]}</span>
                          </button>
                        ) : (
                          <span className="text-[var(--text-secondary)]">{st.def.hint ?? ''}</span>
                        )}
                      </div>
                      {canRecord && st.status === 'manual' && (
                        <select
                          aria-label={`Onde salvar ${st.def.label}`}
                          value={props.saveScopes[st.def.token] ?? 'document'}
                          onChange={(e) => props.onSaveScopeChange(st.def.token, e.target.value as ReviewSaveScope)}
                          className="mt-0.5 h-7 w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 text-[11px]"
                        >
                          <option value="document">Utilizar somente neste documento</option>
                          <option value="record">{linkedLabel(st.def.recordTarget!.entity)}</option>
                        </select>
                      )}
                    </div>
                  );
                })}
              </div>
            </fieldset>
          ))}

          {summary.pendingOptional > 0 && summary.pendingRequired === 0 && (
            <label className="flex cursor-pointer items-start gap-2 rounded-lg border border-[#B45309]/40 bg-[#B45309]/5 p-3 text-xs">
              <input
                type="checkbox"
                className="mt-0.5"
                checked={props.confirmOptional}
                onChange={(e) => props.onConfirmOptionalChange(e.target.checked)}
              />
              <span>
                Revisei e desejo gerar com {summary.pendingOptional} campo(s) opcional(is) em branco. Eles serão marcados
                como <em>[CAMPO FALTANTE]</em> no documento.
              </span>
            </label>
          )}
          {props.needsSignatureAuth && (
            <label className="flex cursor-pointer items-start gap-2 rounded-lg border border-[#B45309]/40 bg-[#B45309]/5 p-3 text-xs">
              <input
                type="checkbox"
                className="mt-0.5"
                checked={props.authorizeSignature}
                onChange={(e) => props.onAuthorizeSignatureChange(e.target.checked)}
              />
              <span>Autorizo a inclusão da assinatura visual neste documento (ilustrativa, não substitui ICP-Brasil).</span>
            </label>
          )}
        </div>

        {/* Coluna lateral: formato, destino e prévia */}
        <aside className="space-y-4 border-t border-[var(--border-subtle)] bg-[var(--bg-elevated)]/50 p-5 lg:border-l lg:border-t-0">
          <div role="radiogroup" aria-label="Formato de saída" className="space-y-1.5">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">Formato</div>
            {FORMAT_OPTIONS.map((f) => {
              const Icon = f.icon;
              const active = props.outputFormat === f.value;
              return (
                <button
                  key={f.value}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  disabled={busy}
                  onClick={() => props.onOutputFormatChange(f.value)}
                  className={cn(
                    'flex w-full items-center gap-3 rounded-lg border px-3 py-2 text-left transition-colors',
                    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D6B47A]',
                    active
                      ? 'border-[#D6B47A] bg-[#D6B47A]/12 shadow-sm'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-[#D6B47A]/60',
                  )}
                >
                  <Icon className={cn('h-4 w-4 shrink-0', active ? 'text-[#8A692C] dark:text-[#D6B47A]' : 'text-[var(--text-secondary)]')} />
                  <span className="min-w-0">
                    <span className="block text-xs font-semibold">{f.title}</span>
                    <span className="block truncate text-[11px] text-[var(--text-secondary)]">{f.desc}</span>
                  </span>
                </button>
              );
            })}
          </div>

          <div className="space-y-1.5 text-xs">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">Destino</div>
            <label className="flex items-center gap-2 opacity-90">
              <input type="checkbox" checked readOnly disabled />
              <span className="inline-flex items-center gap-1">
                <ShieldCheck className="h-3.5 w-3.5 text-[#168B76]" /> Salvar no cofre {props.clientName ? 'do cliente' : 'do escritório'}
              </span>
            </label>
            <label className="flex items-center gap-2 opacity-90">
              <input type="checkbox" checked={Boolean(props.processId)} readOnly disabled />
              <span>{props.processId ? 'Vinculado ao processo selecionado' : 'Sem processo vinculado'}</span>
            </label>
            <label className="flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={props.exportExternal}
                disabled={busy}
                onChange={(e) => props.onExportExternalChange(e.target.checked)}
              />
              <span>Exportar para pasta externa autorizada</span>
            </label>
            <label className={cn('flex items-center gap-2 pl-5', props.exportExternal ? 'cursor-pointer' : 'opacity-50')}>
              <input
                type="checkbox"
                checked={props.openAfter}
                disabled={!props.exportExternal || busy}
                onChange={(e) => props.onOpenAfterChange(e.target.checked)}
              />
              <span>Abrir documento após geração</span>
            </label>
            <label className={cn('flex items-center gap-2 pl-5', props.exportExternal ? 'cursor-pointer' : 'opacity-50')}>
              <input
                type="checkbox"
                checked={props.openFolderAfter}
                disabled={!props.exportExternal || busy}
                onChange={(e) => props.onOpenFolderAfterChange(e.target.checked)}
              />
              <span>Abrir pasta de destino</span>
            </label>
            {props.exportExternal && (
              <p className="text-[11px] text-[#B45309]">
                A cópia exportada deixa de estar protegida pelo cofre. Arquivos existentes nunca são sobrescritos.
              </p>
            )}
          </div>

          <div className="space-y-1 text-xs">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">Nome previsto</div>
            <div className="truncate rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1.5 font-mono text-[11px]" title={fileName} data-testid="review-filename">
              {fileName}
            </div>
          </div>

          <div className="space-y-1 text-xs">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">Pré-visualização</div>
            <div className="jf-mini-page max-h-56 overflow-hidden whitespace-pre-line rounded-md border border-[var(--border-subtle)] bg-white p-3 font-serif text-[9.5px] leading-snug text-slate-800 shadow-inner">
              {props.previewText.trim() ? props.previewText.slice(0, 900) : (
                <span className="inline-flex items-center gap-1 text-slate-500">
                  <CircleDashed className="h-3 w-3" /> Documento vazio
                </span>
              )}
            </div>
            <p className="text-[10px] text-[var(--text-secondary)]">Resumo textual — o leiaute final é aplicado na geração.</p>
          </div>
        </aside>
      </div>
    </Dialog>
  );
}
