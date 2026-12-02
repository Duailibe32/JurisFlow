import { Suspense, lazy, useEffect, useMemo, useState, type DragEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  FileSearch,
  FolderInput,
  FolderUp,
  RefreshCw,
  ShieldAlert,
  Table2,
  Upload,
  UserCheck,
  X,
  XCircle,
} from 'lucide-react';
import { DOCUMENT_TYPES, LOGICAL_SUBFOLDERS } from '@core/triage/documentTypes';
import {
  extractClientRegistrationDraft,
  extractCnisEmploymentLinks,
  formatCnisSummaryNotes,
} from '@shared/triage/structuredExtractor';
import type { ImportBatchSummaryDto, ReviewDetailDto } from '@shared/schemas/documents';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardHeader } from '../../components/ui/Card';
import { FieldLabel, Input } from '../../components/ui/Input';
import { Alert, Badge } from '../../components/ui/Badge';
import { unwrapIpc } from '../../lib/ipc';

const DocumentPreviewCanvas = lazy(() =>
  import('../../components/pdf/PdfViewer').then((m) => ({ default: m.DocumentPreviewCanvas })),
);

function ReviewEditor({
  detail,
  onDone,
}: {
  detail: ReviewDetailDto;
  onDone: () => Promise<void>;
}) {
  const queryClient = useQueryClient();
  const [docTypeCode, setDocTypeCode] = useState(detail.suggestedDocType);
  const [clientId, setClientId] = useState(detail.suggestedClientId ?? '');
  const [caseId, setCaseId] = useState(detail.suggestedCaseId ?? '');
  const [legalAreaId, setLegalAreaId] = useState(detail.suggestedAreaId ?? '');
  const [subfolderCode, setSubfolderCode] = useState(detail.suggestedSubfolderCode);
  const [standardizedName, setStandardizedName] = useState(detail.suggestedFilename);
  const [saving, setSaving] = useState(false);
  const [errMsg, setErrMsg] = useState<string | null>(null);
  const [prefillInfoMsg, setPrefillInfoMsg] = useState<string | null>(null);

  // Revisão humana para pré-cadastro estruturado (RG/CNH/Comprovante/CNIS)
  const registrationDraft = useMemo(
    () => extractClientRegistrationDraft(detail.ocrText, detail.suggestedDocType),
    [detail.ocrText, detail.suggestedDocType],
  );
  const cnisData = useMemo(() => extractCnisEmploymentLinks(detail.ocrText), [detail.ocrText]);

  const [prefillOpen, setPrefillOpen] = useState(false);
  const [draftFullName, setDraftFullName] = useState(registrationDraft.fullName);
  const [draftCpfCnpj, setDraftCpfCnpj] = useState(registrationDraft.cpfCnpj);
  const [draftRg, setDraftRg] = useState(registrationDraft.rg);
  const [draftRgIssuer, setDraftRgIssuer] = useState(registrationDraft.rgIssuer);
  const [draftBirthDate, setDraftBirthDate] = useState(registrationDraft.birthDate);
  const [draftCep, setDraftCep] = useState(registrationDraft.cep);
  const [draftAddress, setDraftAddress] = useState(registrationDraft.address);
  const [includeCnisNotes, setIncludeCnisNotes] = useState(cnisData.links.length > 0);
  const [savingClientDraft, setSavingClientDraft] = useState(false);

  const previewQuery = useQuery({
    queryKey: ['doc-preview', detail.documentId],
    queryFn: () => unwrapIpc(window.jurisflow.documents.preview(detail.documentId)),
  });

  const clientsQuery = useQuery({
    queryKey: ['clients', '', 'active'],
    queryFn: () => unwrapIpc(window.jurisflow.clients.list({ search: '', status: 'active' })),
  });

  const areasQuery = useQuery({
    queryKey: ['areas'],
    queryFn: () => unwrapIpc(window.jurisflow.areas.list()),
  });

  const casesQuery = useQuery({
    queryKey: ['cases', clientId],
    enabled: Boolean(clientId),
    queryFn: () => unwrapIpc(window.jurisflow.cases.list({ clientId })),
  });

  const handleApprove = async () => {
    setErrMsg(null);
    if (!clientId || !legalAreaId) {
      setErrMsg('Selecione obrigatoriamente o cliente e a área jurídica de destino.');
      return;
    }
    setSaving(true);
    try {
      await unwrapIpc(
        window.jurisflow.triage.approve({
          reviewId: detail.reviewId,
          docTypeCode,
          clientId,
          caseId: caseId || null,
          legalAreaId,
          subfolderCode,
          standardizedName: standardizedName.trim() || detail.originalFilename,
        }),
      );
      await onDone();
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Erro ao aprovar documento.');
    } finally {
      setSaving(false);
    }
  };

  const handleReject = async () => {
    setSaving(true);
    try {
      await unwrapIpc(window.jurisflow.triage.reject(detail.reviewId));
      await onDone();
    } finally {
      setSaving(false);
    }
  };

  const handleReprocess = async () => {
    setSaving(true);
    try {
      await unwrapIpc(window.jurisflow.triage.reprocess(detail.reviewId));
      await onDone();
    } finally {
      setSaving(false);
    }
  };

  const handleSaveClientFromDraft = async (mode: 'create' | 'merge') => {
    setErrMsg(null);
    setPrefillInfoMsg(null);
    setSavingClientDraft(true);
    try {
      const cnisNotes = includeCnisNotes && cnisData.links.length > 0
        ? formatCnisSummaryNotes(cnisData)
        : '';

      if (mode === 'create') {
        if (draftFullName.trim().length < 2) {
          throw new Error('Informe ao menos o nome completo do cliente antes de cadastrar.');
        }
        const created = await unwrapIpc(
          window.jurisflow.clients.create({
            personType: 'PF',
            fullName: draftFullName.trim(),
            socialName: '',
            cpfCnpj: draftCpfCnpj.trim(),
            rg: draftRg.trim(),
            rgIssuer: draftRgIssuer.trim(),
            birthDate: draftBirthDate.trim() || null,
            nationality: 'Brasileira',
            maritalStatus: '',
            profession: '',
            address: draftAddress.trim(),
            cep: draftCep.trim(),
            legalRepresentative: '',
            leadSource: 'Triagem Documental',
            firstAttendanceAt: null,
            status: 'active',
            notes: cnisNotes,
            contacts: [],
          }),
        );
        await queryClient.invalidateQueries({ queryKey: ['clients'] });
        setClientId(created.id);
        setCaseId('');
        setPrefillOpen(false);
        setPrefillInfoMsg(
          `Cliente "${created.fullName}" cadastrado e vinculado automaticamente ao documento.`,
        );
      } else {
        if (!clientId) throw new Error('Selecione o cliente para atualizar os dados.');
        const current = await unwrapIpc(window.jurisflow.clients.get(clientId));
        const mergedNotes = cnisNotes
          ? [current.notes, cnisNotes].filter(Boolean).join('\n\n')
          : current.notes;
        const updated = await unwrapIpc(
          window.jurisflow.clients.update({
            id: current.id,
            personType: current.personType,
            fullName: current.fullName || draftFullName.trim(),
            socialName: current.socialName,
            cpfCnpj: current.cpfCnpjFormatted || draftCpfCnpj.trim(),
            rg: draftRg.trim() || current.rg,
            rgIssuer: draftRgIssuer.trim() || current.rgIssuer,
            birthDate: draftBirthDate.trim() || current.birthDate,
            nationality: current.nationality || 'Brasileira',
            maritalStatus: current.maritalStatus,
            profession: current.profession,
            address: draftAddress.trim() || current.address,
            cep: draftCep.trim() || current.cep,
            legalRepresentative: current.legalRepresentative,
            leadSource: current.leadSource,
            firstAttendanceAt: current.firstAttendanceAt,
            status: current.status as 'active' | 'inactive' | 'archived',
            notes: mergedNotes,
            contacts: current.contacts.map((c) => ({
              contactType: c.contactType,
              value: c.value,
              label: c.label,
              isPrimary: c.isPrimary,
            })),
          }),
        );
        await queryClient.invalidateQueries({ queryKey: ['clients'] });
        await queryClient.invalidateQueries({ queryKey: ['client', updated.id] });
        setPrefillOpen(false);
        setPrefillInfoMsg(`Ficha de "${updated.fullName}" atualizada após revisão humana.`);
      }
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Erro ao aplicar dados na ficha do cliente.');
    } finally {
      setSavingClientDraft(false);
    }
  };

  return (
    <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
      <Card>
        <CardHeader className="flex items-center justify-between">
          <div className="text-xs font-semibold truncate">{detail.originalFilename}</div>
          <div className="flex items-center gap-1.5">
            <Badge variant="neutral">{detail.ocrEngine}</Badge>
            <Badge variant={detail.classificationConfidence >= 75 ? 'success' : 'warning'}>
              Confiança: {detail.classificationConfidence}%
            </Badge>
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          {previewQuery.data ? (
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
                ocrText={detail.ocrText}
              />
            </Suspense>
          ) : (
            <div className="text-xs text-[var(--text-secondary)]">Carregando pré-visualização...</div>
          )}

          {detail.extractedEntities.length > 0 && (
            <div className="border-t border-[var(--border-subtle)] pt-2">
              <div className="text-[11px] font-semibold mb-1">
                Informações Extraídas (com origem):
              </div>
              <div className="flex flex-wrap gap-1.5">
                {detail.extractedEntities.map((ent, idx) => (
                  <Badge key={idx} variant="neutral" className="font-mono text-[10px]">
                    {ent.field.toUpperCase()}: {ent.value} (Pág. {ent.page})
                  </Badge>
                ))}
              </div>
            </div>
          )}

          {registrationDraft.filledFieldsCount > 0 && (
            <div className="border-t border-[var(--border-subtle)] pt-2.5 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-[11px] font-semibold flex items-center gap-1.5">
                  <UserCheck className="h-3.5 w-3.5 text-[#168B76]" />
                  Pré-Cadastro Estruturado ({registrationDraft.filledFieldsCount} campo(s) detectado(s))
                </div>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => setPrefillOpen(true)}
                >
                  <UserCheck className="h-3.5 w-3.5" />
                  Preencher Ficha do Cliente com os Dados Extraídos
                </Button>
              </div>
              <div className="grid grid-cols-2 gap-1 text-[11px] text-[var(--text-secondary)]">
                {registrationDraft.fullName && (
                  <div className="col-span-2 truncate">
                    <strong>Nome:</strong> {registrationDraft.fullName}
                  </div>
                )}
                {registrationDraft.cpfCnpj && (
                  <div>
                    <strong>CPF/CNPJ:</strong> {registrationDraft.cpfCnpj}
                  </div>
                )}
                {registrationDraft.rg && (
                  <div>
                    <strong>RG:</strong> {registrationDraft.rg} {registrationDraft.rgIssuer}
                  </div>
                )}
                {registrationDraft.birthDate && (
                  <div>
                    <strong>Nascimento:</strong> {registrationDraft.birthDate}
                  </div>
                )}
                {registrationDraft.cep && (
                  <div>
                    <strong>CEP:</strong> {registrationDraft.cep}
                  </div>
                )}
                {registrationDraft.address && (
                  <div className="col-span-2 truncate">
                    <strong>Endereço:</strong> {registrationDraft.address}
                  </div>
                )}
              </div>
            </div>
          )}

          {cnisData.links.length > 0 && (
            <div className="border-t border-[var(--border-subtle)] pt-2.5 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-[11px] font-semibold flex items-center gap-1.5">
                  <Table2 className="h-3.5 w-3.5 text-[#D6B47A]" />
                  CNIS Previdenciário: {cnisData.links.length} vínculo(s) • Tempo apurado:{' '}
                  {cnisData.formattedTotalTime}
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={async () => {
                    await navigator.clipboard.writeText(formatCnisSummaryNotes(cnisData));
                    setPrefillInfoMsg('Resumo estruturado de vínculos CNIS copiado.');
                  }}
                >
                  <Copy className="h-3 w-3" />
                  Copiar Resumo CNIS
                </Button>
              </div>
              <div className="max-h-40 overflow-y-auto rounded border border-[var(--border-subtle)]">
                <table className="w-full text-[10px] text-left">
                  <thead className="bg-[var(--bg-elevated)] text-[var(--text-secondary)]">
                    <tr>
                      <th className="px-2 py-1">Empregador / Origem</th>
                      <th className="px-2 py-1">Período</th>
                      <th className="px-2 py-1">Indicadores</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)]">
                    {cnisData.links.map((lk) => (
                      <tr key={lk.seq}>
                        <td className="px-2 py-1">
                          <div className="font-medium truncate max-w-[180px]">{lk.employerName}</div>
                          {lk.employerCnpj && (
                            <div className="font-mono text-[9px] text-[var(--text-secondary)]">
                              {lk.employerCnpj}
                            </div>
                          )}
                        </td>
                        <td className="px-2 py-1 font-mono">
                          {lk.startDate} — {lk.endDate}
                        </td>
                        <td className="px-2 py-1">
                          {lk.indicators.length > 0 ? lk.indicators.join(', ') : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex items-center justify-between">
          <span className="text-xs font-semibold">Revisão Humana e Destino Lógico</span>
          <Button size="sm" variant="ghost" onClick={() => void handleReprocess()} disabled={saving}>
            <RefreshCw className="h-3.5 w-3.5" />
            Reprocessar OCR
          </Button>
        </CardHeader>
        <CardContent className="space-y-3">
          {errMsg && <Alert variant="danger">{errMsg}</Alert>}
          {prefillInfoMsg && <Alert variant="success">{prefillInfoMsg}</Alert>}

          {detail.warnings.length > 0 && (
            <Alert variant="warning" title="Alertas da Triagem (Revisão Obrigatória)">
              <ul className="space-y-1">
                {detail.warnings.map((w, i) => (
                  <li key={i} className="flex items-start gap-1.5">
                    <AlertTriangle className="h-3.5 w-3.5 mt-0.5 shrink-0 text-[#B45309]" />
                    <span>{w}</span>
                  </li>
                ))}
              </ul>
            </Alert>
          )}

          {detail.hasDigitalSignature && (
            <Alert variant="info" title="Assinatura Digital Detectada">
              O arquivo original possui assinatura digital e permanecerá intacto no cofre.
            </Alert>
          )}

          <div>
            <FieldLabel required>Tipo documental</FieldLabel>
            <select
              value={docTypeCode}
              onChange={(e) => setDocTypeCode(e.target.value)}
              className="flex h-9 w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 text-xs"
            >
              {DOCUMENT_TYPES.map((dt) => (
                <option key={dt.code} value={dt.code}>
                  {dt.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <FieldLabel required>Cliente vinculado</FieldLabel>
            <select
              value={clientId}
              onChange={(e) => {
                setClientId(e.target.value);
                setCaseId('');
              }}
              className="flex h-9 w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 text-xs"
            >
              <option value="">Selecione o cliente...</option>
              {(clientsQuery.data ?? []).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.internalCode} — {c.fullName} ({c.cpfCnpjFormatted || 'sem CPF'})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <FieldLabel required>Área jurídica</FieldLabel>
              <select
                value={legalAreaId}
                onChange={(e) => setLegalAreaId(e.target.value)}
                className="flex h-9 w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 text-xs"
              >
                <option value="">Selecione a área...</option>
                {(areasQuery.data ?? [])
                  .filter((a) => a.isActive)
                  .map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
              </select>
            </div>

            <div>
              <FieldLabel>Caso jurídico (opcional)</FieldLabel>
              <select
                value={caseId}
                onChange={(e) => {
                  const nextCaseId = e.target.value;
                  setCaseId(nextCaseId);
                  const found = (casesQuery.data ?? []).find((cs) => cs.id === nextCaseId);
                  if (found) setLegalAreaId(found.legalAreaId);
                }}
                className="flex h-9 w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 text-xs"
              >
                <option value="">Documentos gerais do cliente</option>
                {(casesQuery.data ?? []).map((cs) => (
                  <option key={cs.id} value={cs.id}>
                    {cs.caseCode} — {cs.title}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <FieldLabel required>Subpasta lógica</FieldLabel>
            <select
              value={subfolderCode}
              onChange={(e) => setSubfolderCode(e.target.value)}
              className="flex h-9 w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 text-xs"
            >
              {LOGICAL_SUBFOLDERS.map((sf) => (
                <option key={sf.code} value={sf.code}>
                  {sf.folderName}
                </option>
              ))}
            </select>
          </div>

          <div>
            <FieldLabel required>Nome padronizado</FieldLabel>
            <Input
              value={standardizedName}
              onChange={(e) => setStandardizedName(e.target.value)}
            />
          </div>

          <div className="flex flex-wrap justify-end gap-2 pt-3 border-t border-[var(--border-subtle)]">
            <Button variant="danger" size="sm" onClick={() => void handleReject()} disabled={saving}>
              <XCircle className="h-3.5 w-3.5" />
              Rejeitar
            </Button>
            <Button size="sm" onClick={() => void handleApprove()} disabled={saving}>
              <CheckCircle2 className="h-3.5 w-3.5" />
              {saving ? 'Salvando...' : 'Aprovar e Organizar'}
            </Button>
          </div>
        </CardContent>
      </Card>

      {prefillOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          onClick={() => setPrefillOpen(false)}
        >
          <div
            className="w-full max-w-xl rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-xl space-y-3 text-xs"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-2">
              <span className="text-sm font-semibold">
                Revisão Humana — Preencher Ficha do Cliente
              </span>
              <button
                type="button"
                onClick={() => setPrefillOpen(false)}
                className="text-[var(--text-secondary)] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-[11px] text-[var(--text-secondary)]">
              Confira e corrija os dados extraídos do OCR antes de criar ou atualizar a ficha:
            </p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              <div className="md:col-span-2">
                <FieldLabel required>Nome Completo</FieldLabel>
                <Input value={draftFullName} onChange={(e) => setDraftFullName(e.target.value)} />
              </div>
              <div>
                <FieldLabel>CPF / CNPJ</FieldLabel>
                <Input value={draftCpfCnpj} onChange={(e) => setDraftCpfCnpj(e.target.value)} />
              </div>
              <div>
                <FieldLabel>Data de Nascimento</FieldLabel>
                <Input
                  type="date"
                  value={draftBirthDate}
                  onChange={(e) => setDraftBirthDate(e.target.value)}
                />
              </div>
              <div>
                <FieldLabel>RG</FieldLabel>
                <Input value={draftRg} onChange={(e) => setDraftRg(e.target.value)} />
              </div>
              <div>
                <FieldLabel>Órgão Emissor</FieldLabel>
                <Input value={draftRgIssuer} onChange={(e) => setDraftRgIssuer(e.target.value)} />
              </div>
              <div>
                <FieldLabel>CEP</FieldLabel>
                <Input value={draftCep} onChange={(e) => setDraftCep(e.target.value)} />
              </div>
              <div className="md:col-span-2">
                <FieldLabel>Endereço Completo</FieldLabel>
                <Input value={draftAddress} onChange={(e) => setDraftAddress(e.target.value)} />
              </div>
            </div>
            {cnisData.links.length > 0 && (
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeCnisNotes}
                  onChange={(e) => setIncludeCnisNotes(e.target.checked)}
                />
                Incluir resumo dos {cnisData.links.length} vínculo(s) CNIS nas observações do cliente
              </label>
            )}
            <div className="flex flex-wrap justify-end gap-2 pt-3 border-t border-[var(--border-subtle)]">
              <Button variant="outline" size="sm" onClick={() => setPrefillOpen(false)}>
                Cancelar
              </Button>
              {clientId && (
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={savingClientDraft}
                  onClick={() => void handleSaveClientFromDraft('merge')}
                >
                  Atualizar Cliente Selecionado
                </Button>
              )}
              <Button
                size="sm"
                disabled={savingClientDraft}
                onClick={() => void handleSaveClientFromDraft('create')}
              >
                <UserCheck className="h-3.5 w-3.5" />
                {savingClientDraft ? 'Salvando...' : 'Criar Novo Cliente'}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function TriagePage() {
  const queryClient = useQueryClient();
  const [isDragging, setIsDragging] = useState(false);
  const [importing, setImporting] = useState(false);
  const [batchResult, setBatchResult] = useState<ImportBatchSummaryDto | null>(null);
  const [selectedReviewId, setSelectedReviewId] = useState<string | null>(null);
  const [watchedPath, setWatchedPath] = useState<string | null>(null);

  const queueQuery = useQuery({
    queryKey: ['triage-queue'],
    queryFn: () => unwrapIpc(window.jurisflow.triage.listQueue('pending')),
  });

  const activeReviewId = selectedReviewId ?? queueQuery.data?.[0]?.reviewId ?? null;

  const detailQuery = useQuery({
    queryKey: ['triage-detail', activeReviewId],
    enabled: Boolean(activeReviewId),
    queryFn: () => unwrapIpc(window.jurisflow.triage.getDetail(activeReviewId!)),
  });

  useEffect(() => {
    void unwrapIpc(window.jurisflow.triage.getWatchedFolder()).then(setWatchedPath);
  }, []);

  const runImport = async (
    paths: string[],
    sourceType: 'drag_drop' | 'folder_import',
  ) => {
    if (paths.length === 0) return;
    setImporting(true);
    try {
      const res = await unwrapIpc(window.jurisflow.triage.importPaths({ paths, sourceType }));
      setBatchResult(res);
      await queryClient.invalidateQueries({ queryKey: ['triage-queue'] });
    } finally {
      setImporting(false);
    }
  };

  const handleDrop = async (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const paths = window.jurisflow.system.getFilePaths(e.dataTransfer.files);
    await runImport(paths, 'drag_drop');
  };

  const handlePickFiles = async () => {
    const paths = await unwrapIpc(window.jurisflow.system.selectImportFiles());
    await runImport(paths, 'drag_drop');
  };

  const handlePickFolder = async () => {
    const folder = await unwrapIpc(window.jurisflow.system.selectDirectory());
    if (folder) {
      await runImport([folder], 'folder_import');
    }
  };

  const handleToggleWatched = async () => {
    if (watchedPath) {
      const res = await unwrapIpc(window.jurisflow.triage.setWatchedFolder(null));
      setWatchedPath(res);
    } else {
      const folder = await unwrapIpc(window.jurisflow.system.selectDirectory());
      if (folder) {
        const res = await unwrapIpc(window.jurisflow.triage.setWatchedFolder(folder));
        setWatchedPath(res);
      }
    }
  };

  const handleBatchApprove = async () => {
    const ids = (queueQuery.data ?? []).map((q) => q.reviewId);
    if (ids.length === 0) return;
    await unwrapIpc(window.jurisflow.triage.batchApprove(ids));
    setSelectedReviewId(null);
    await queryClient.invalidateQueries({ queryKey: ['triage-queue'] });
    await queryClient.invalidateQueries({ queryKey: ['documents-list'] });
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <FileSearch className="h-5 w-5 text-[#14263D] dark:text-[#D6B47A]" />
          <div>
            <h2 className="text-lg font-semibold">Triagem Inteligente de Documentos</h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Importação em lote, OCR 100% offline em português, detecção de duplicatas e revisão humana obrigatória.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" onClick={() => void handleToggleWatched()}>
            <FolderInput className="h-3.5 w-3.5" />
            {watchedPath ? 'Desativar Pasta Monitorada' : 'Monitorar Pasta de Entrada'}
          </Button>
          <Button size="sm" variant="secondary" onClick={() => void handlePickFolder()}>
            <FolderUp className="h-3.5 w-3.5" />
            Importar Pasta
          </Button>
          <Button size="sm" onClick={() => void handlePickFiles()}>
            <Upload className="h-3.5 w-3.5" />
            Selecionar Arquivos
          </Button>
        </div>
      </div>

      {watchedPath && (
        <Alert variant="info">
          Pasta monitorada ativa: <span className="font-mono">{watchedPath}</span>
        </Alert>
      )}

      {/* Dropzone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={(e) => void handleDrop(e)}
        className={`rounded-lg border-2 border-dashed p-6 text-center transition-colors ${
          isDragging
            ? 'border-[#D6B47A] bg-[#D6B47A]/10'
            : 'border-[var(--border-subtle)] bg-[var(--bg-surface)]'
        }`}
      >
        <Upload className="h-6 w-6 mx-auto text-[var(--text-secondary)] mb-2" />
        <div className="text-sm font-medium">
          {importing
            ? 'Processando arquivos, calculando SHA-256 e executando OCR local...'
            : 'Arraste documentos ou pastas do Windows Explorer aqui'}
        </div>
        <div className="text-xs text-[var(--text-secondary)] mt-1">
          Aceita PDF, JPG, JPEG, PNG, TIFF, WEBP, DOCX e TXT. Os originais são preservados cifrados e intactos.
        </div>
      </div>

      {batchResult && (
        <Alert
          variant={batchResult.failedFiles > 0 ? 'warning' : 'success'}
          title={`Lote processado: ${batchResult.processedFiles}/${batchResult.totalFiles} arquivo(s)`}
        >
          {batchResult.failures.length > 0 && (
            <ul className="mt-1 space-y-0.5 text-xs">
              {batchResult.failures.map((f, i) => (
                <li key={i}>
                  <strong>{f.filename}:</strong> {f.reason}
                </li>
              ))}
            </ul>
          )}
        </Alert>
      )}

      {/* Fila de Revisão */}
      <div className="grid grid-cols-1 lg:grid-cols-4 gap-4">
        <Card className="lg:col-span-1">
          <CardHeader className="flex items-center justify-between">
            <span className="text-xs font-semibold">
              Fila de Revisão ({queueQuery.data?.length ?? 0})
            </span>
            {(queueQuery.data?.length ?? 0) > 0 && (
              <Button size="sm" variant="outline" onClick={() => void handleBatchApprove()}>
                Aprovar Seguros
              </Button>
            )}
          </CardHeader>
          <CardContent className="divide-y divide-[var(--border-subtle)] p-0 max-h-[540px] overflow-y-auto">
            {(queueQuery.data ?? []).length === 0 ? (
              <div className="p-4 text-xs text-[var(--text-secondary)]">
                Nenhum documento aguardando revisão humana.
              </div>
            ) : (
              (queueQuery.data ?? []).map((item) => (
                <button
                  key={item.reviewId}
                  type="button"
                  onClick={() => setSelectedReviewId(item.reviewId)}
                  className={`w-full text-left p-3 space-y-1 cursor-pointer hover:bg-[var(--bg-elevated)]/60 ${
                    activeReviewId === item.reviewId ? 'bg-[var(--bg-elevated)]' : ''
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-xs font-semibold truncate">{item.originalFilename}</span>
                    {item.isAmbiguous && (
                      <ShieldAlert className="h-3.5 w-3.5 text-[#B45309] shrink-0" />
                    )}
                  </div>
                  <div className="text-[11px] text-[var(--text-secondary)] truncate">
                    {item.suggestedDocLabel} • {item.suggestedClientName ?? 'Cliente não definido'}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Badge variant={item.isAmbiguous ? 'warning' : 'success'}>
                      {item.classificationConfidence}%
                    </Badge>
                    {item.duplicateOfDocumentId && <Badge variant="danger">Duplicata</Badge>}
                  </div>
                </button>
              ))
            )}
          </CardContent>
        </Card>

        <div className="lg:col-span-3">
          {detailQuery.data ? (
            <ReviewEditor
              key={detailQuery.data.reviewId}
              detail={detailQuery.data}
              onDone={async () => {
                setSelectedReviewId(null);
                await queryClient.invalidateQueries({ queryKey: ['triage-queue'] });
                await queryClient.invalidateQueries({ queryKey: ['documents-list'] });
                await queryClient.invalidateQueries({ queryKey: ['case-checklist'] });
              }}
            />
          ) : (
            <Card>
              <CardContent className="p-8 text-center text-xs text-[var(--text-secondary)]">
                Importe documentos ou selecione um item na fila à esquerda para revisar e aprovar.
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
