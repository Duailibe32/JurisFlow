import { Suspense, lazy, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CheckSquare,
  Copy,
  FileArchive,
  FileStack,
  FolderClosed,
  FolderOpen,
  Layers,
  Minimize2,
  Plus,
  RotateCw,
  Scissors,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import { LOGICAL_SUBFOLDERS } from '@core/triage/documentTypes';
import type {
  DocumentItemDto,
  DossierResultDto,
  PdfFilingPreset,
  PdfOptimizeResultDto,
} from '@shared/schemas/documents';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardHeader } from '../../components/ui/Card';
import { FieldLabel, Input } from '../../components/ui/Input';
import { Alert, Badge } from '../../components/ui/Badge';
import { unwrapIpc } from '../../lib/ipc';

const DocumentPreviewCanvas = lazy(() =>
  import('../../components/pdf/PdfViewer').then((m) => ({ default: m.DocumentPreviewCanvas })),
);

type DocsTab = 'repository' | 'dossier' | 'checklists';

function formatBytesPt(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1).replace('.', ',')} KB`;
  const mb = bytes / 1_000_000;
  return `${mb.toFixed(2).replace('.', ',')} MB`;
}

export function DocumentsPage() {
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState<DocsTab>('repository');
  const [search, setSearch] = useState('');
  const [selectedDoc, setSelectedDoc] = useState<DocumentItemDto | null>(null);
  const [exportMessage, setExportMessage] = useState<string | null>(null);
  const [lastExportRoot, setLastExportRoot] = useState<string | null>(null);

  // Dossiê PDF
  const [dossierDocIds, setDossierDocIds] = useState<string[]>([]);
  const [dossierTitle, setDossierTitle] = useState('Dossiê Consolidado');
  const [dossierPreset, setDossierPreset] = useState<
    'complete' | 'personal' | 'previdenciario' | 'evidence' | 'filing' | 'volumes' | 'zip_package'
  >('complete');
  const [dossierCaseId, setDossierCaseId] = useState('');
  const [includeCover, setIncludeCover] = useState(true);
  const [includeIndex, setIncludeIndex] = useState(true);
  const [includePageNumbers, setIncludePageNumbers] = useState(true);
  const [maxVolumeMb, setMaxVolumeMb] = useState('');
  const [dossierResult, setDossierResult] = useState<DossierResultDto | null>(null);

  // Ferramentas PDF individuais
  const [extractPagesInput, setExtractPagesInput] = useState('1');
  const [rotationDeg, setRotationDeg] = useState(0);
  const [redactPageInput, setRedactPageInput] = useState('1');
  const [pdfToolFeedback, setPdfToolFeedback] = useState<string | null>(null);

  // Compactador / Otimizador para Protocolo
  const [optimizePreset, setOptimizePreset] = useState<PdfFilingPreset>('pje_1_5mb');
  const [customMaxSizeMb, setCustomMaxSizeMb] = useState('2.0');
  const [splitIfExceedsLimit, setSplitIfExceedsLimit] = useState(true);
  const [convertToGrayscale, setConvertToGrayscale] = useState(false);
  const [optimizingPdf, setOptimizingPdf] = useState(false);
  const [optimizeResult, setOptimizeResult] = useState<PdfOptimizeResultDto | null>(null);
  const [optimizeExportDir, setOptimizeExportDir] = useState<string | null>(null);

  // Checklists
  const [checklistCaseId, setChecklistCaseId] = useState('');
  const [selectedTemplateId, setSelectedTemplateId] = useState('');
  const [customItemTitle, setCustomItemTitle] = useState('');

  const docsQuery = useQuery({
    queryKey: ['documents-list', search],
    queryFn: () => unwrapIpc(window.jurisflow.documents.list({ search })),
  });

  const previewQuery = useQuery({
    queryKey: ['doc-preview', selectedDoc?.id],
    enabled: Boolean(selectedDoc),
    queryFn: () => unwrapIpc(window.jurisflow.documents.preview(selectedDoc!.id)),
  });

  const casesQuery = useQuery({
    queryKey: ['cases', 'all'],
    queryFn: () => unwrapIpc(window.jurisflow.cases.list({ search: '', status: 'all' })),
  });

  const templatesQuery = useQuery({
    queryKey: ['checklist-templates'],
    queryFn: () => unwrapIpc(window.jurisflow.checklists.listTemplates()),
  });

  const effectiveChecklistCaseId = checklistCaseId || casesQuery.data?.[0]?.id || '';
  const caseChecklistQuery = useQuery({
    queryKey: ['case-checklist', effectiveChecklistCaseId],
    enabled: Boolean(effectiveChecklistCaseId),
    queryFn: () => unwrapIpc(window.jurisflow.checklists.getCaseChecklist(effectiveChecklistCaseId)),
  });

  // Agrupamento lógico Área -> Cliente -> Caso
  const groupedTree = useMemo(() => {
    const map = new Map<string, DocumentItemDto[]>();
    for (const d of docsQuery.data ?? []) {
      const area = d.legalAreaName ?? 'Sem Área Definida';
      const client = d.clientName ?? 'Sem Cliente';
      const caseLbl = d.caseTitle ? `${d.caseCode} — ${d.caseTitle}` : 'Documentos Gerais';
      const key = `${area}  ›  ${client}  ›  ${caseLbl}`;
      const list = map.get(key) ?? [];
      list.push(d);
      map.set(key, list);
    }
    return Array.from(map.entries());
  }, [docsQuery.data]);

  const handleExportFolders = async () => {
    setExportMessage(null);
    const targetDir = await unwrapIpc(window.jurisflow.system.selectDirectory());
    if (!targetDir) return;
    const res = await unwrapIpc(window.jurisflow.documents.exportFolders({ targetDir }));
    setLastExportRoot(res.rootPath);
    setExportMessage(`${res.exportedCount} documento(s) exportado(s) para: ${res.rootPath}`);
  };

  const handleOpenExplorer = async () => {
    if (!lastExportRoot) return;
    await unwrapIpc(window.jurisflow.system.openFolder(lastExportRoot));
  };

  const toggleDossierDoc = (docId: string) => {
    setDossierDocIds((prev) =>
      prev.includes(docId) ? prev.filter((id) => id !== docId) : [...prev, docId],
    );
  };

  const moveDossierDoc = (index: number, delta: number) => {
    const nextIdx = index + delta;
    if (nextIdx < 0 || nextIdx >= dossierDocIds.length) return;
    const copy = [...dossierDocIds];
    const [item] = copy.splice(index, 1);
    if (item) {
      copy.splice(nextIdx, 0, item);
      setDossierDocIds(copy);
    }
  };

  const handleBuildDossier = async (exportAlso: boolean) => {
    if (dossierDocIds.length === 0) return;
    let exportDir: string | null = null;
    if (exportAlso || dossierPreset === 'zip_package') {
      exportDir = await unwrapIpc(window.jurisflow.system.selectDirectory());
      if (!exportDir && dossierPreset === 'zip_package') return;
    }

    const chosenCase = (casesQuery.data ?? []).find((c) => c.id === dossierCaseId);
    const res = await unwrapIpc(
      window.jurisflow.documents.buildDossier({
        documentIds: dossierDocIds,
        title: dossierTitle.trim() || 'Dossiê Consolidado',
        preset: dossierPreset,
        clientId: chosenCase?.clientId ?? null,
        caseId: chosenCase?.id ?? null,
        includeCover,
        includeIndex,
        includePageNumbers,
        maxVolumeSizeMb: maxVolumeMb ? Number(maxVolumeMb) : null,
        saveToCaseVault: true,
        exportTargetDir: exportDir,
      }),
    );
    setDossierResult(res);
    await queryClient.invalidateQueries({ queryKey: ['documents-list'] });
  };

  const handleExtractRotate = async () => {
    if (!selectedDoc) return;
    const pages = extractPagesInput
      .split(',')
      .map((s) => Number(s.trim()))
      .filter((n) => Number.isInteger(n) && n >= 1);
    if (pages.length === 0) return;
    const res = await unwrapIpc(
      window.jurisflow.documents.extractOrRotatePdf({
        documentId: selectedDoc.id,
        pages,
        rotationDegrees: rotationDeg,
        outputName: `Derivado - ${selectedDoc.standardizedName}`,
      }),
    );
    setPdfToolFeedback(
      `Nova versão PDF salva no cofre! ${
        res.preservesSignature
          ? ''
          : 'Atenção: o original era assinado digitalmente e esta versão derivada não preserva a assinatura original.'
      }`,
    );
    await queryClient.invalidateQueries({ queryKey: ['documents-list'] });
  };

  const handleRedactPage = async () => {
    if (!selectedDoc) return;
    const pageNum = Math.max(1, Number(redactPageInput) || 1);
    const res = await unwrapIpc(
      window.jurisflow.documents.redactPdf({
        documentId: selectedDoc.id,
        redactions: [
          { page: pageNum, xRatio: 0.08, yRatio: 0.15, widthRatio: 0.84, heightRatio: 0.12 },
        ],
        outputName: `Tarjado - ${selectedDoc.standardizedName}`,
      }),
    );
    setPdfToolFeedback(
      res.verifiedTextRemoved
        ? `Tarja definitiva aplicada na página ${pageNum} e verificada (zero texto extraível restante). Original preservado.`
        : 'Tarja aplicada, porém verifique manualmente o conteúdo residual.',
    );
    await queryClient.invalidateQueries({ queryKey: ['documents-list'] });
  };

  const handleApplyChecklist = async () => {
    const tplId = selectedTemplateId || templatesQuery.data?.[0]?.id;
    if (!effectiveChecklistCaseId || !tplId) return;
    await unwrapIpc(window.jurisflow.checklists.applyToCase(effectiveChecklistCaseId, tplId));
    await queryClient.invalidateQueries({ queryKey: ['case-checklist'] });
  };

  const handleOptimizePdf = async (exportAlso: boolean) => {
    if (!selectedDoc) return;
    let exportDir: string | null = null;
    if (exportAlso) {
      exportDir = await unwrapIpc(window.jurisflow.system.selectDirectory());
      if (!exportDir) return;
    }
    setOptimizingPdf(true);
    setOptimizeResult(null);
    setOptimizeExportDir(exportDir);
    try {
      const parsedCustomMb = Number(customMaxSizeMb.replace(',', '.'));
      const res = await unwrapIpc(
        window.jurisflow.documents.optimizePdf({
          documentId: selectedDoc.id,
          preset: optimizePreset,
          customMaxSizeMb:
            optimizePreset === 'custom' && Number.isFinite(parsedCustomMb)
              ? parsedCustomMb
              : null,
          splitIfExceedsLimit,
          convertToGrayscale,
          saveToVault: true,
          exportTargetDir: exportDir,
        }),
      );
      setOptimizeResult(res);
      await queryClient.invalidateQueries({ queryKey: ['documents-list'] });
    } finally {
      setOptimizingPdf(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Documentos, Dossiês PDF e Checklists</h2>
          <p className="text-xs text-[var(--text-secondary)]">
            Organização automática por Área &gt; Cliente &gt; Caso, exportação para pastas Windows e manipulação PDF segura.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" onClick={() => void handleExportFolders()}>
            <FolderOpen className="h-3.5 w-3.5" />
            Exportar Pastas no Windows
          </Button>
          {lastExportRoot && (
            <Button size="sm" variant="secondary" onClick={() => void handleOpenExplorer()}>
              Abrir no Explorador
            </Button>
          )}
        </div>
      </div>

      {exportMessage && <Alert variant="success">{exportMessage}</Alert>}

      <div className="flex gap-1 border-b border-[var(--border-subtle)] pb-2">
        {(
          [
            { id: 'repository', label: 'Repositório & Visualizador PDF' },
            { id: 'dossier', label: 'Montador de Dossiês & ZIP' },
            { id: 'checklists', label: 'Checklists por Tipo de Ação' },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setActiveTab(t.id)}
            className={`px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer ${
              activeTab === t.id
                ? 'bg-[#14263D] text-white dark:bg-[#D6B47A] dark:text-[#0E1726]'
                : 'text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {activeTab === 'repository' && (
        <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
          <div className="lg:col-span-2 space-y-3">
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Pesquisar documento, cliente ou caso..."
            />

            <div className="space-y-3 max-h-[540px] overflow-y-auto pr-1">
              {groupedTree.length === 0 ? (
                <Card>
                  <CardContent className="p-6 text-center text-xs text-[var(--text-secondary)]">
                    Nenhum documento aprovado ainda. Importe arquivos na <strong>Triagem Inteligente</strong>.
                  </CardContent>
                </Card>
              ) : (
                groupedTree.map(([groupPath, items]) => (
                  <Card key={groupPath}>
                    <CardHeader className="py-2 px-3 bg-[var(--bg-elevated)]/60 flex items-center gap-2 text-xs font-semibold">
                      <FolderClosed className="h-3.5 w-3.5 text-[#D6B47A] shrink-0" />
                      <span className="truncate">{groupPath}</span>
                    </CardHeader>
                    <CardContent className="divide-y divide-[var(--border-subtle)] p-0">
                      {items.map((doc) => {
                        const sub = LOGICAL_SUBFOLDERS.find((s) => s.code === doc.subfolderCode);
                        return (
                          <button
                            key={doc.id}
                            type="button"
                            onClick={() => {
                              setSelectedDoc(doc);
                              setPdfToolFeedback(null);
                              setOptimizeResult(null);
                              setOptimizeExportDir(null);
                            }}
                            className={`w-full text-left px-3 py-2 text-xs hover:bg-[var(--bg-elevated)]/50 cursor-pointer flex items-center justify-between gap-2 ${
                              selectedDoc?.id === doc.id ? 'bg-[var(--bg-elevated)]' : ''
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="font-medium truncate">{doc.standardizedName}</div>
                              <div className="text-[10px] text-[var(--text-secondary)]">
                                {sub?.folderName ?? doc.subfolderCode} • {doc.pageCount} pág. •{' '}
                                {formatBytesPt(doc.byteSize)}
                              </div>
                            </div>
                            {doc.hasDigitalSignature && (
                              <Badge variant="accent">Assinado</Badge>
                            )}
                          </button>
                        );
                      })}
                    </CardContent>
                  </Card>
                ))
              )}
            </div>
          </div>

          <div className="lg:col-span-3 space-y-3">
            {!selectedDoc ? (
              <Card>
                <CardContent className="p-8 text-center text-xs text-[var(--text-secondary)]">
                  Selecione um documento à esquerda para visualizar ou manipular páginas PDF.
                </CardContent>
              </Card>
            ) : (
              <Card>
                <CardHeader className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-sm font-semibold">{selectedDoc.standardizedName}</div>
                    <div className="text-[11px] text-[var(--text-secondary)]">
                      Original: {selectedDoc.originalFilename} • SHA-256:{' '}
                      <span className="font-mono">{selectedDoc.sha256.slice(0, 12)}...</span>
                    </div>
                  </div>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={async () => {
                      await unwrapIpc(window.jurisflow.documents.trash(selectedDoc.id));
                      setSelectedDoc(null);
                      await queryClient.invalidateQueries({ queryKey: ['documents-list'] });
                    }}
                  >
                    <Trash2 className="h-3.5 w-3.5 text-[#B91C1C]" />
                    Lixeira
                  </Button>
                </CardHeader>
                <CardContent className="space-y-3">
                  {pdfToolFeedback && <Alert variant="info">{pdfToolFeedback}</Alert>}

                  {previewQuery.data && (
                    <Suspense
                      fallback={
                        <div className="text-xs text-[var(--text-secondary)] p-3">
                          Carregando visualizador de documento...
                        </div>
                      }
                    >
                      <DocumentPreviewCanvas
                        extension={previewQuery.data.extension}
                        mimeType={previewQuery.data.mimeType}
                        base64Data={previewQuery.data.base64Data}
                        ocrText={previewQuery.data.ocrText}
                      />
                    </Suspense>
                  )}

                  {selectedDoc.extension.toLowerCase() === '.pdf' && (
                    <div className="space-y-4 border-t border-[var(--border-subtle)] pt-3">
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        <div className="space-y-1.5">
                          <div className="text-xs font-semibold flex items-center gap-1.5">
                            <Scissors className="h-3.5 w-3.5" />
                            Extrair / Girar Páginas (gera derivado)
                          </div>
                          <div className="flex gap-1.5">
                            <Input
                              value={extractPagesInput}
                              onChange={(e) => setExtractPagesInput(e.target.value)}
                              placeholder="Ex.: 1,2"
                              className="h-8 text-xs"
                            />
                            <select
                              value={rotationDeg}
                              onChange={(e) => setRotationDeg(Number(e.target.value))}
                              className="h-8 rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 text-xs"
                            >
                              <option value={0}>0°</option>
                              <option value={90}>90°</option>
                              <option value={180}>180°</option>
                              <option value={270}>270°</option>
                            </select>
                            <Button size="sm" variant="outline" onClick={() => void handleExtractRotate()}>
                              <RotateCw className="h-3.5 w-3.5" />
                              Gerar
                            </Button>
                          </div>
                        </div>

                        <div className="space-y-1.5">
                          <div className="text-xs font-semibold flex items-center gap-1.5">
                            <ShieldAlert className="h-3.5 w-3.5 text-[#B91C1C]" />
                            Tarja Definitiva Verificada (cabeçalho da pág.)
                          </div>
                          <div className="flex gap-1.5">
                            <Input
                              value={redactPageInput}
                              onChange={(e) => setRedactPageInput(e.target.value)}
                              placeholder="Página"
                              className="h-8 text-xs w-24"
                            />
                            <Button size="sm" variant="danger" onClick={() => void handleRedactPage()}>
                              Aplicar Tarja Verificada
                            </Button>
                          </div>
                        </div>
                      </div>

                      <div className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/40 p-3 space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="text-xs font-semibold flex items-center gap-1.5">
                            <Minimize2 className="h-3.5 w-3.5 text-[#14263D] dark:text-[#D6B47A]" />
                            Otimizar / Comprimir PDF para Protocolo (PJe / e-Proc / Meu INSS)
                          </div>
                          <span className="text-[11px] text-[var(--text-secondary)]">
                            Atual: <strong>{formatBytesPt(selectedDoc.byteSize)}</strong> • Original
                            preservado no cofre
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          {(
                            [
                              { id: 'pje_1_5mb', label: 'PJe (1,5 MB)' },
                              { id: 'eproc_3mb', label: 'e-Proc (3 MB)' },
                              { id: 'inss_5mb', label: 'Meu INSS / TRF (5 MB)' },
                              { id: 'custom', label: 'Personalizado' },
                            ] as const
                          ).map((opt) => (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => setOptimizePreset(opt.id)}
                              className={`px-2.5 py-1 rounded text-[11px] font-medium border cursor-pointer ${
                                optimizePreset === opt.id
                                  ? 'bg-[#14263D] text-white border-[#14263D] dark:bg-[#D6B47A] dark:text-[#0E1726] dark:border-[#D6B47A]'
                                  : 'bg-[var(--bg-surface)] text-[var(--text-secondary)] border-[var(--border-subtle)] hover:bg-[var(--bg-elevated)]'
                              }`}
                            >
                              {opt.label}
                            </button>
                          ))}

                          {optimizePreset === 'custom' && (
                            <div className="flex items-center gap-1">
                              <Input
                                type="number"
                                min={0.2}
                                max={50}
                                step={0.1}
                                value={customMaxSizeMb}
                                onChange={(e) => setCustomMaxSizeMb(e.target.value)}
                                className="h-7 w-20 text-xs"
                              />
                              <span className="text-[11px] text-[var(--text-secondary)]">MB</span>
                            </div>
                          )}
                        </div>

                        <div className="flex flex-wrap gap-4 text-[11px]">
                          <label className="flex items-center gap-1.5 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={splitIfExceedsLimit}
                              onChange={(e) => setSplitIfExceedsLimit(e.target.checked)}
                            />
                            Dividir automaticamente em volumes se exceder o limite
                          </label>
                          <label className="flex items-center gap-1.5 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={convertToGrayscale}
                              onChange={(e) => setConvertToGrayscale(e.target.checked)}
                            />
                            Tons de cinza nas imagens (máxima redução)
                          </label>
                        </div>

                        <div className="flex flex-wrap gap-2">
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={optimizingPdf}
                            onClick={() => void handleOptimizePdf(false)}
                          >
                            <Minimize2 className="h-3.5 w-3.5" />
                            {optimizingPdf ? 'Otimizando...' : 'Otimizar no Cofre'}
                          </Button>
                          <Button
                            size="sm"
                            variant="secondary"
                            disabled={optimizingPdf}
                            onClick={() => void handleOptimizePdf(true)}
                          >
                            <FolderOpen className="h-3.5 w-3.5" />
                            Otimizar e Exportar Pasta
                          </Button>
                          {optimizeExportDir && (
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() =>
                                void unwrapIpc(window.jurisflow.system.openFolder(optimizeExportDir))
                              }
                            >
                              Abrir Pasta Exportada
                            </Button>
                          )}
                        </div>

                        {optimizeResult && (
                          <div className="rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5 space-y-1.5 text-xs">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div>
                                Original:{' '}
                                <strong>{formatBytesPt(optimizeResult.originalBytes)}</strong> → Final:{' '}
                                <strong>{formatBytesPt(optimizeResult.finalTotalBytes)}</strong> (
                                <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                                  -{optimizeResult.reductionPercent}%
                                </span>
                                )
                              </div>
                              <Badge variant={optimizeResult.meetsLimit ? 'success' : 'warning'}>
                                {optimizeResult.meetsLimit
                                  ? `Dentro do limite (${optimizeResult.targetMaxMb} MB)`
                                  : `Acima de ${optimizeResult.targetMaxMb} MB`}
                              </Badge>
                            </div>
                            {optimizeResult.signatureWarning && (
                              <Alert variant="warning">{optimizeResult.signatureWarning}</Alert>
                            )}
                            <div className="space-y-1">
                              {optimizeResult.volumes.map((v, idx) => (
                                <div
                                  key={`${v.filename}-${idx}`}
                                  className="flex items-center justify-between text-[11px] bg-[var(--bg-elevated)]/60 px-2 py-1 rounded"
                                >
                                  <span className="truncate font-medium">
                                    {v.filename} ({v.pageCount} pág.)
                                  </span>
                                  <span className="shrink-0 font-mono">
                                    {formatBytesPt(v.byteSize)}
                                  </span>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </CardContent>
              </Card>
            )}
          </div>
        </div>
      )}

      {activeTab === 'dossier' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <Card>
            <CardHeader className="text-xs font-semibold">
              1. Selecionar Documentos do Cofre ({dossierDocIds.length} selecionado(s))
            </CardHeader>
            <CardContent className="divide-y divide-[var(--border-subtle)] p-0 max-h-[440px] overflow-y-auto">
              {(docsQuery.data ?? []).map((doc) => {
                const checked = dossierDocIds.includes(doc.id);
                return (
                  <label
                    key={doc.id}
                    className="flex items-center justify-between px-4 py-2 text-xs cursor-pointer hover:bg-[var(--bg-elevated)]/40"
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleDossierDoc(doc.id)}
                      />
                      <span className="truncate font-medium">{doc.standardizedName}</span>
                    </span>
                    <span className="text-[11px] text-[var(--text-secondary)] shrink-0">
                      {doc.clientName ?? 'Sem cliente'}
                    </span>
                  </label>
                );
              })}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex items-center gap-2 text-xs font-semibold">
              <FileStack className="h-4 w-4" />
              2. Ordem e Opções do Dossiê PDF
            </CardHeader>
            <CardContent className="space-y-3">
              {dossierResult && (
                <Alert variant="success" title="Dossiê gerado com sucesso!">
                  <div>Volumes gerados: {dossierResult.volumesCount}</div>
                  {dossierResult.zipPath && <div>ZIP: {dossierResult.zipPath}</div>}
                  {dossierResult.signatureWarnings.map((w, i) => (
                    <div key={i} className="text-[#B45309] mt-1">
                      {w}
                    </div>
                  ))}
                </Alert>
              )}

              <div className="space-y-1 max-h-36 overflow-y-auto">
                {dossierDocIds.map((id, idx) => {
                  const doc = (docsQuery.data ?? []).find((d) => d.id === id);
                  if (!doc) return null;
                  return (
                    <div
                      key={id}
                      className="flex items-center justify-between bg-[var(--bg-elevated)] px-2.5 py-1 rounded text-xs"
                    >
                      <span className="truncate">
                        {idx + 1}. {doc.standardizedName}
                      </span>
                      <div className="flex gap-1">
                        <Button size="sm" variant="ghost" onClick={() => moveDossierDoc(idx, -1)}>
                          ↑
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => moveDossierDoc(idx, 1)}>
                          ↓
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <FieldLabel required>Título do dossiê</FieldLabel>
                  <Input value={dossierTitle} onChange={(e) => setDossierTitle(e.target.value)} />
                </div>
                <div>
                  <FieldLabel>Modelo / Preset</FieldLabel>
                  <select
                    value={dossierPreset}
                    onChange={(e) => setDossierPreset(e.target.value as typeof dossierPreset)}
                    className="flex h-9 w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 text-xs"
                  >
                    <option value="complete">Dossiê completo do cliente</option>
                    <option value="personal">Dossiê de documentos pessoais</option>
                    <option value="previdenciario">Dossiê previdenciário</option>
                    <option value="evidence">Dossiê de provas</option>
                    <option value="filing">Documentação para protocolo</option>
                    <option value="volumes">Anexos separados em volumes</option>
                    <option value="zip_package">Pacote ZIP organizado</option>
                  </select>
                </div>
                <div>
                  <FieldLabel>Vincular a Caso (opcional)</FieldLabel>
                  <select
                    value={dossierCaseId}
                    onChange={(e) => setDossierCaseId(e.target.value)}
                    className="flex h-9 w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 text-xs"
                  >
                    <option value="">Sem vínculo específico</option>
                    {(casesQuery.data ?? []).map((cs) => (
                      <option key={cs.id} value={cs.id}>
                        {cs.caseCode} — {cs.title} ({cs.clientName})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <FieldLabel>Tamanho máx. por volume (MB, opcional)</FieldLabel>
                  <Input
                    type="number"
                    min={0.5}
                    max={100}
                    step={0.5}
                    value={maxVolumeMb}
                    onChange={(e) => setMaxVolumeMb(e.target.value)}
                    placeholder="Ex.: 1.5 (PJe), 3 (e-Proc), 5 (INSS)"
                  />
                </div>
              </div>

              <div className="flex flex-wrap gap-4 text-xs">
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeCover}
                    onChange={(e) => setIncludeCover(e.target.checked)}
                  />
                  Incluir capa
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeIndex}
                    onChange={(e) => setIncludeIndex(e.target.checked)}
                  />
                  Incluir índice
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includePageNumbers}
                    onChange={(e) => setIncludePageNumbers(e.target.checked)}
                  />
                  Numerar páginas
                </label>
              </div>

              <div className="flex flex-wrap gap-2 pt-2 border-t border-[var(--border-subtle)]">
                <Button
                  size="sm"
                  disabled={dossierDocIds.length === 0}
                  onClick={() => void handleBuildDossier(false)}
                >
                  <Layers className="h-3.5 w-3.5" />
                  Gerar no Cofre
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={dossierDocIds.length === 0}
                  onClick={() => void handleBuildDossier(true)}
                >
                  <FileArchive className="h-3.5 w-3.5" />
                  Gerar e Exportar PDF / ZIP
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {activeTab === 'checklists' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <Card>
            <CardHeader className="text-xs font-semibold">Selecionar Caso e Modelo</CardHeader>
            <CardContent className="space-y-3">
              <div>
                <FieldLabel>Caso Jurídico</FieldLabel>
                <select
                  value={effectiveChecklistCaseId}
                  onChange={(e) => setChecklistCaseId(e.target.value)}
                  className="flex h-9 w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 text-xs"
                >
                  {(casesQuery.data ?? []).map((cs) => (
                    <option key={cs.id} value={cs.id}>
                      {cs.caseCode} — {cs.title} ({cs.clientName})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <FieldLabel>Modelo de Checklist (19 áreas/ações)</FieldLabel>
                <select
                  value={selectedTemplateId || templatesQuery.data?.[0]?.id || ''}
                  onChange={(e) => setSelectedTemplateId(e.target.value)}
                  className="flex h-9 w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 text-xs"
                >
                  {(templatesQuery.data ?? []).map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name} ({t.legalAreaName})
                    </option>
                  ))}
                </select>
              </div>
              <Button
                className="w-full"
                size="sm"
                disabled={!effectiveChecklistCaseId}
                onClick={() => void handleApplyChecklist()}
              >
                <CheckSquare className="h-3.5 w-3.5" />
                Aplicar / Atualizar Checklist no Caso
              </Button>
            </CardContent>
          </Card>

          <Card className="lg:col-span-2">
            <CardHeader className="flex items-center justify-between">
              <span className="text-xs font-semibold">
                {caseChecklistQuery.data
                  ? `${caseChecklistQuery.data.templateName} — Completude: ${caseChecklistQuery.data.completionPercent}%`
                  : 'Checklist do Caso'}
              </span>
              {caseChecklistQuery.data && (
                <Badge
                  variant={
                    caseChecklistQuery.data.completionPercent === 100 ? 'success' : 'warning'
                  }
                >
                  {caseChecklistQuery.data.completionPercent}% completo
                </Badge>
              )}
            </CardHeader>
            <CardContent className="space-y-3">
              {!caseChecklistQuery.data ? (
                <div className="text-xs text-[var(--text-secondary)]">
                  Este caso ainda não possui checklist aplicado. Selecione um modelo à esquerda e clique em Aplicar.
                </div>
              ) : (
                <>
                  <div className="divide-y divide-[var(--border-subtle)]">
                    {caseChecklistQuery.data.items.map((item) => (
                      <div
                        key={item.id}
                        className="py-2 flex items-center justify-between gap-2 text-xs"
                      >
                        <div>
                          <span className="font-medium">{item.title}</span>
                          <span className="ml-2 text-[10px] text-[var(--text-secondary)]">
                            ({item.requirementLevel})
                          </span>
                        </div>
                        <select
                          value={item.status}
                          onChange={async (e) => {
                            await unwrapIpc(
                              window.jurisflow.checklists.toggleItem(
                                item.id,
                                e.target.value as 'missing' | 'provided' | 'not_applicable',
                              ),
                            );
                            await queryClient.invalidateQueries({ queryKey: ['case-checklist'] });
                          }}
                          className="h-7 rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 text-xs"
                        >
                          <option value="missing">Faltante</option>
                          <option value="provided">Entregue</option>
                          <option value="not_applicable">Não se aplica</option>
                        </select>
                      </div>
                    ))}
                  </div>

                  <div className="flex gap-2 pt-2 border-t border-[var(--border-subtle)]">
                    <Input
                      value={customItemTitle}
                      onChange={(e) => setCustomItemTitle(e.target.value)}
                      placeholder="Adicionar documento indispensável personalizado..."
                      className="h-8 text-xs"
                    />
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={async () => {
                        if (!customItemTitle.trim() || !caseChecklistQuery.data) return;
                        await unwrapIpc(
                          window.jurisflow.checklists.addCustomItem({
                            caseChecklistId: caseChecklistQuery.data.id,
                            title: customItemTitle.trim(),
                          }),
                        );
                        setCustomItemTitle('');
                        await queryClient.invalidateQueries({ queryKey: ['case-checklist'] });
                      }}
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Incluir
                    </Button>
                  </div>

                  <div className="bg-[var(--bg-elevated)] rounded p-3 space-y-2">
                    <div className="flex items-center justify-between text-xs font-semibold">
                      <span>Mensagem Pronta (apenas documentos faltantes)</span>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          void navigator.clipboard.writeText(
                            caseChecklistQuery.data?.missingMessage ?? '',
                          )
                        }
                      >
                        <Copy className="h-3.5 w-3.5" />
                        Copiar Mensagem
                      </Button>
                    </div>
                    <pre className="text-[11px] whitespace-pre-wrap text-[var(--text-secondary)]">
                      {caseChecklistQuery.data.missingMessage}
                    </pre>
                  </div>
                </>
              )}
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
