import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  ArrowDownUp,
  Combine,
  Download,
  FolderOpen,
  Loader2,
  Minimize2,
  RotateCw,
  Scissors,
  ShieldAlert,
  SplitSquareVertical,
} from 'lucide-react';
import type {
  DocumentItemDto,
  PdfFilingPreset,
  PdfOptimizeResultDto,
} from '@shared/schemas/documents';
import { Button } from '../../components/ui/Button';
import { cn } from '../../lib/cn';
import { unwrapIpc } from '../../lib/ipc';

type ToolId =
  'extract' | 'rotate' | 'reorder' | 'split' | 'merge' | 'optimize' | 'redact' | 'export';

const TOOLS: { id: ToolId; label: string; icon: typeof Scissors; danger?: boolean }[] = [
  { id: 'extract', label: 'Extrair páginas', icon: Scissors },
  { id: 'rotate', label: 'Girar páginas', icon: RotateCw },
  { id: 'reorder', label: 'Reorganizar páginas', icon: ArrowDownUp },
  { id: 'split', label: 'Dividir PDF', icon: SplitSquareVertical },
  { id: 'merge', label: 'Unir PDFs', icon: Combine },
  { id: 'optimize', label: 'Otimizar / Comprimir', icon: Minimize2 },
  { id: 'redact', label: 'Tarja definitiva verificada', icon: ShieldAlert, danger: true },
  { id: 'export', label: 'Exportar cópia', icon: Download },
];

function parsePages(input: string, max: number): number[] {
  const out: number[] = [];
  for (const part of input.split(',')) {
    const t = part.trim();
    const range = /^(\d+)\s*-\s*(\d+)$/.exec(t);
    if (range) {
      const a = Number(range[1]);
      const b = Number(range[2]);
      const step = a <= b ? 1 : -1;
      for (let i = a; step > 0 ? i <= b : i >= b; i += step) out.push(i);
    } else if (/^\d+$/.test(t)) out.push(Number(t));
  }
  return out.filter((n) => n >= 1 && (max <= 0 || n <= max));
}

function formatBytesPt(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1).replace('.', ',')} KB`;
  return `${(bytes / 1_000_000).toFixed(2).replace('.', ',')} MB`;
}

/**
 * Ferramentas PDF em painel lateral recolhível. Toda operação gera DERIVADO no cofre
 * (o original nunca é alterado) e é executada/validada no processo Main.
 */
export function PdfToolsPanel({
  doc,
  onRequestMerge,
}: {
  doc: DocumentItemDto;
  onRequestMerge: (docIds: string[]) => void;
}) {
  const queryClient = useQueryClient();
  const [tool, setTool] = useState<ToolId | null>(null);
  const [pagesInput, setPagesInput] = useState('1');
  const [rotation, setRotation] = useState(90);
  const [redactPage, setRedactPage] = useState('1');
  const [redactConfirm, setRedactConfirm] = useState(false);
  const [preset, setPreset] = useState<PdfFilingPreset>('pje_1_5mb');
  const [customMb, setCustomMb] = useState('2.0');
  const [splitVolumes, setSplitVolumes] = useState(true);
  const [grayscale, setGrayscale] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: 'ok' | 'warn' | 'err'; text: string } | null>(
    null,
  );
  const [optResult, setOptResult] = useState<PdfOptimizeResultDto | null>(null);
  const [lastDir, setLastDir] = useState<string | null>(null);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setMessage(null);
    try {
      await fn();
      await queryClient.invalidateQueries({ queryKey: ['documents-list'] });
      await queryClient.invalidateQueries({ queryKey: ['explorer-docs'] });
    } catch (err) {
      setMessage({ tone: 'err', text: err instanceof Error ? err.message : 'Falha na operação.' });
    } finally {
      setBusy(false);
    }
  };

  const derive = (pages: number[], rot: number, label: string) =>
    run(async () => {
      if (pages.length === 0) throw new Error('Informe páginas válidas (ex.: 1,3,5-7).');
      const res = await unwrapIpc(
        window.jurisflow.documents.extractOrRotatePdf({
          documentId: doc.id,
          pages,
          rotationDegrees: rot,
          outputName: `${label} - ${doc.standardizedName}`,
        }),
      );
      setMessage({
        tone: res.preservesSignature ? 'ok' : 'warn',
        text: `Derivado salvo no cofre (${pages.length} pág.). Original preservado.${
          res.preservesSignature
            ? ''
            : ' Atenção: assinatura digital do original não é preservada no derivado.'
        }`,
      });
    });

  const maxPages = doc.pageCount || 0;

  return (
    <aside
      className="flex w-72 shrink-0 flex-col border-l border-[var(--border-subtle)] bg-[var(--bg-surface)]"
      aria-label="Ferramentas PDF"
      data-testid="pdf-tools"
    >
      <div className="border-b border-[var(--border-subtle)] px-3 py-2 text-xs font-semibold">
        Ferramentas PDF
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <ul className="p-1.5">
          {TOOLS.map((t) => {
            const Icon = t.icon;
            const active = tool === t.id;
            return (
              <li key={t.id}>
                <button
                  type="button"
                  onClick={() => {
                    setTool(active ? null : t.id);
                    setMessage(null);
                    setOptResult(null);
                  }}
                  aria-expanded={active}
                  className={cn(
                    'flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs transition-colors',
                    active ? 'bg-[#D6B47A]/20 font-semibold' : 'hover:bg-[var(--bg-elevated)]',
                    t.danger && 'text-[#B91C1C] dark:text-[#F87171]',
                  )}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" /> {t.label}
                </button>
                {active && (
                  <div className="mx-1 mb-2 mt-1 space-y-2 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/50 p-2.5 text-[11px]">
                    {(t.id === 'extract' || t.id === 'reorder' || t.id === 'split') && (
                      <>
                        <label className="block">
                          <span className="mb-1 block text-[var(--text-secondary)]">
                            {t.id === 'reorder'
                              ? 'Nova ordem (ex.: 3,1,2). Páginas não listadas ficam fora do derivado.'
                              : t.id === 'split'
                                ? 'Parte a separar em novo PDF (ex.: 1-5)'
                                : 'Páginas (ex.: 1,3,5-7)'}
                          </span>
                          <input
                            value={pagesInput}
                            onChange={(e) => setPagesInput(e.target.value)}
                            className="h-7 w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2"
                          />
                        </label>
                        <Button
                          size="sm"
                          className="w-full"
                          disabled={busy}
                          onClick={() =>
                            void derive(
                              parsePages(pagesInput, maxPages),
                              0,
                              t.id === 'reorder'
                                ? 'Reorganizado'
                                : t.id === 'split'
                                  ? 'Parte'
                                  : 'Extraído',
                            )
                          }
                        >
                          {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />} Gerar derivado
                        </Button>
                      </>
                    )}
                    {t.id === 'rotate' && (
                      <>
                        <label className="block">
                          <span className="mb-1 block text-[var(--text-secondary)]">
                            Páginas do derivado girado (vazio = todas; não listadas ficam fora)
                          </span>
                          <input
                            value={pagesInput}
                            onChange={(e) => setPagesInput(e.target.value)}
                            className="h-7 w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2"
                          />
                        </label>
                        <div className="flex gap-1" role="radiogroup" aria-label="Ângulo">
                          {[90, 180, 270].map((d) => (
                            <button
                              key={d}
                              type="button"
                              role="radio"
                              aria-checked={rotation === d}
                              onClick={() => setRotation(d)}
                              className={cn(
                                'flex-1 rounded border px-2 py-1',
                                rotation === d
                                  ? 'border-[#D6B47A] bg-[#D6B47A]/15'
                                  : 'border-[var(--border-subtle)]',
                              )}
                            >
                              {d}°
                            </button>
                          ))}
                        </div>
                        <Button
                          size="sm"
                          className="w-full"
                          disabled={busy}
                          onClick={() => {
                            const pages = pagesInput.trim()
                              ? parsePages(pagesInput, maxPages)
                              : Array.from({ length: Math.max(1, maxPages) }, (_, i) => i + 1);
                            void derive(pages, rotation, 'Girado');
                          }}
                        >
                          Gerar derivado girado
                        </Button>
                      </>
                    )}
                    {t.id === 'merge' && (
                      <>
                        <p className="text-[var(--text-secondary)]">
                          Une este documento a outros no Montador de Dossiês (com capa, índice e
                          numeração opcionais).
                        </p>
                        <Button
                          size="sm"
                          className="w-full"
                          onClick={() => onRequestMerge([doc.id])}
                        >
                          Abrir no Montador de Dossiês
                        </Button>
                      </>
                    )}
                    {t.id === 'optimize' && (
                      <>
                        <div className="grid grid-cols-2 gap-1">
                          {(
                            [
                              { id: 'pje_1_5mb', label: 'PJe 1,5 MB' },
                              { id: 'eproc_3mb', label: 'e-Proc 3 MB' },
                              { id: 'inss_5mb', label: 'Meu INSS 5 MB' },
                              { id: 'custom', label: 'Personalizado' },
                            ] as const
                          ).map((o) => (
                            <button
                              key={o.id}
                              type="button"
                              onClick={() => setPreset(o.id)}
                              aria-pressed={preset === o.id}
                              className={cn(
                                'rounded border px-1.5 py-1',
                                preset === o.id
                                  ? 'border-[#D6B47A] bg-[#D6B47A]/15 font-semibold'
                                  : 'border-[var(--border-subtle)]',
                              )}
                            >
                              {o.label}
                            </button>
                          ))}
                        </div>
                        {preset === 'custom' && (
                          <label className="flex items-center gap-1">
                            Limite
                            <input
                              type="number"
                              min={0.2}
                              max={50}
                              step={0.1}
                              value={customMb}
                              onChange={(e) => setCustomMb(e.target.value)}
                              className="h-7 w-20 rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2"
                            />
                            MB
                          </label>
                        )}
                        <label className="flex items-center gap-1.5">
                          <input
                            type="checkbox"
                            checked={splitVolumes}
                            onChange={(e) => setSplitVolumes(e.target.checked)}
                          />
                          Dividir em volumes se exceder
                        </label>
                        <label className="flex items-center gap-1.5">
                          <input
                            type="checkbox"
                            checked={grayscale}
                            onChange={(e) => setGrayscale(e.target.checked)}
                          />
                          Tons de cinza (máxima redução)
                        </label>
                        <div className="flex gap-1">
                          {[false, true].map((exportAlso) => (
                            <Button
                              key={String(exportAlso)}
                              size="sm"
                              variant={exportAlso ? 'outline' : 'primary'}
                              className="flex-1"
                              disabled={busy}
                              onClick={() =>
                                void run(async () => {
                                  let dir: string | null = null;
                                  if (exportAlso) {
                                    dir = await unwrapIpc(
                                      window.jurisflow.system.selectDirectory(),
                                    );
                                    if (!dir) return;
                                  }
                                  const mb = Number(customMb.replace(',', '.'));
                                  const res = await unwrapIpc(
                                    window.jurisflow.documents.optimizePdf({
                                      documentId: doc.id,
                                      preset,
                                      customMaxSizeMb:
                                        preset === 'custom' && Number.isFinite(mb) ? mb : null,
                                      splitIfExceedsLimit: splitVolumes,
                                      convertToGrayscale: grayscale,
                                      saveToVault: true,
                                      exportTargetDir: dir,
                                    }),
                                  );
                                  setOptResult(res);
                                  setLastDir(dir);
                                })
                              }
                            >
                              {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                              {exportAlso ? 'Otimizar e exportar' : 'Otimizar no cofre'}
                            </Button>
                          ))}
                        </div>
                        {optResult && (
                          <div className="space-y-1 rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2">
                            <div>
                              {formatBytesPt(optResult.originalBytes)} →{' '}
                              <strong>{formatBytesPt(optResult.finalTotalBytes)}</strong> (−
                              {optResult.reductionPercent}%)
                            </div>
                            <div
                              className={optResult.meetsLimit ? 'text-[#168B76]' : 'text-[#B45309]'}
                            >
                              {optResult.meetsLimit
                                ? `Dentro do limite de ${optResult.targetMaxMb} MB`
                                : `Acima de ${optResult.targetMaxMb} MB`}
                            </div>
                            {optResult.volumes.map((v, i) => (
                              <div key={i} className="truncate font-mono text-[10px]">
                                {v.filename} · {v.pageCount} pág. · {formatBytesPt(v.byteSize)}
                              </div>
                            ))}
                            {optResult.signatureWarning && (
                              <div className="text-[#B45309]">{optResult.signatureWarning}</div>
                            )}
                          </div>
                        )}
                      </>
                    )}
                    {t.id === 'redact' && (
                      <>
                        <p className="text-[var(--text-secondary)]">
                          Remove definitivamente o conteúdo da faixa superior da página em um
                          DERIVADO e verifica que não resta texto extraível. Diferente de marcação
                          visual.
                        </p>
                        <label className="flex items-center gap-1">
                          Página
                          <input
                            value={redactPage}
                            onChange={(e) => setRedactPage(e.target.value.replace(/\D/g, ''))}
                            className="h-7 w-16 rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2"
                          />
                        </label>
                        <label className="flex items-start gap-1.5">
                          <input
                            type="checkbox"
                            className="mt-0.5"
                            checked={redactConfirm}
                            onChange={(e) => setRedactConfirm(e.target.checked)}
                          />
                          Entendo que a tarja é irreversível no derivado (o original permanece no
                          cofre).
                        </label>
                        <Button
                          size="sm"
                          variant="danger"
                          className="w-full"
                          disabled={busy || !redactConfirm}
                          onClick={() =>
                            void run(async () => {
                              const page = Math.max(1, Number(redactPage) || 1);
                              const res = await unwrapIpc(
                                window.jurisflow.documents.redactPdf({
                                  documentId: doc.id,
                                  redactions: [
                                    {
                                      page,
                                      xRatio: 0.08,
                                      yRatio: 0.15,
                                      widthRatio: 0.84,
                                      heightRatio: 0.12,
                                    },
                                  ],
                                  outputName: `Tarjado - ${doc.standardizedName}`,
                                }),
                              );
                              setRedactConfirm(false);
                              setMessage(
                                res.verifiedTextRemoved
                                  ? {
                                      tone: 'ok',
                                      text: `Tarja aplicada e verificada na página ${page}. Original preservado.`,
                                    }
                                  : {
                                      tone: 'warn',
                                      text: 'Tarja aplicada; verifique manualmente o conteúdo residual.',
                                    },
                              );
                            })
                          }
                        >
                          Aplicar tarja verificada
                        </Button>
                      </>
                    )}
                    {t.id === 'export' && (
                      <>
                        <p className="text-[#B45309]">
                          A cópia exportada deixa de estar protegida pelo cofre do JurisFlow.
                        </p>
                        <Button
                          size="sm"
                          className="w-full"
                          disabled={busy}
                          onClick={() =>
                            void run(async () => {
                              const dir = await unwrapIpc(
                                window.jurisflow.system.selectDirectory(),
                              );
                              if (!dir) return;
                              const res = await unwrapIpc(
                                window.jurisflow.explorer.exportDocument(doc.id, dir),
                              );
                              setLastDir(dir);
                              setMessage({ tone: 'ok', text: `Exportado em ${res.path}` });
                            })
                          }
                        >
                          Escolher pasta e exportar
                        </Button>
                      </>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
        {message && (
          <div
            role={message.tone === 'err' ? 'alert' : 'status'}
            className={cn(
              'mx-2 mb-2 rounded-md border p-2 text-[11px]',
              message.tone === 'ok' && 'border-[#168B76]/40 bg-[#168B76]/10',
              message.tone === 'warn' && 'border-[#B45309]/40 bg-[#B45309]/10',
              message.tone === 'err' && 'border-[#B91C1C]/40 bg-[#B91C1C]/10',
            )}
          >
            {message.text}
          </div>
        )}
        {lastDir && (
          <div className="px-2 pb-2">
            <Button
              size="sm"
              variant="ghost"
              className="w-full"
              onClick={() => void unwrapIpc(window.jurisflow.system.openFolder(lastDir))}
            >
              <FolderOpen className="h-3.5 w-3.5" /> Abrir pasta de exportação
            </Button>
          </div>
        )}
      </div>
    </aside>
  );
}
