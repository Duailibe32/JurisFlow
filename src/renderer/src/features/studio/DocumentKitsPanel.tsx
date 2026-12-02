import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  CheckCircle2,
  FolderArchive,
  Layers,
  Plus,
  Trash2,
} from 'lucide-react';
import type { StudioBatchPreviewDto } from '@shared/schemas/studio';
import { Alert, Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardHeader } from '../../components/ui/Card';
import { FieldLabel, Input, Select } from '../../components/ui/Input';
import { unwrapIpc } from '../../lib/ipc';

export function DocumentKitsPanel({
  onFeedback,
}: {
  onFeedback?: (fb: { type: 'success' | 'danger'; msg: string }) => void;
}) {
  const queryClient = useQueryClient();
  const [selectedKitId, setSelectedKitId] = useState<string>('');
  const [selectedTemplateIds, setSelectedTemplateIds] = useState<string[]>([]);
  const [clientId, setClientId] = useState('');
  const [caseId, setCaseId] = useState('');
  const [processId, setProcessId] = useState('');
  const [visualIdentityId, setVisualIdentityId] = useState('');
  const [letterheadId, setLetterheadId] = useState('');
  const [outputFormat, setOutputFormat] = useState<'pdf' | 'pdf_print' | 'docx'>('pdf');
  const [mergeIntoSinglePdf, setMergeIntoSinglePdf] = useState(true);
  const [authorizeSignature, setAuthorizeSignature] = useState(false);
  const [exportMergedToDisk, setExportMergedToDisk] = useState(false);

  const [preview, setPreview] = useState<StudioBatchPreviewDto | null>(null);
  const [manualFields, setManualFields] = useState<Record<string, string>>({});
  const [confirmMissingFields, setConfirmMissingFields] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);

  // Criar novo kit
  const [showNewKitForm, setShowNewKitForm] = useState(false);
  const [newKitName, setNewKitName] = useState('');
  const [newKitDesc, setNewKitDesc] = useState('');

  const kitsQuery = useQuery({
    queryKey: ['studio-kits'],
    queryFn: () => unwrapIpc(window.jurisflow.studio.listKits()),
  });

  const templatesQuery = useQuery({
    queryKey: ['studio-templates', 'all', '', false, false],
    queryFn: () => unwrapIpc(window.jurisflow.studio.listTemplates({ kind: 'template' })),
  });

  const identitiesQuery = useQuery({
    queryKey: ['studio-identities'],
    queryFn: () => unwrapIpc(window.jurisflow.studio.listIdentities()),
  });

  const letterheadsQuery = useQuery({
    queryKey: ['studio-letterheads'],
    queryFn: () => unwrapIpc(window.jurisflow.studio.listLetterheads()),
  });

  const clientsQuery = useQuery({
    queryKey: ['clients-mini'],
    queryFn: () => unwrapIpc(window.jurisflow.clients.list({ search: '', status: 'active' })),
  });

  const casesQuery = useQuery({
    queryKey: ['cases-mini'],
    queryFn: () => unwrapIpc(window.jurisflow.cases.list({ search: '', status: 'all' })),
  });

  const processesQuery = useQuery({
    queryKey: ['processes-mini'],
    queryFn: () => unwrapIpc(window.jurisflow.processes.list({ search: '', status: 'all' })),
  });

  const kits = kitsQuery.data ?? [];
  const activeKit = kits.find((k) => k.id === selectedKitId) ?? null;

  const handleSelectKit = (kitId: string) => {
    setSelectedKitId(kitId);
    const k = kits.find((x) => x.id === kitId);
    if (k) {
      setSelectedTemplateIds(k.templateIds);
      if (k.defaultLetterheadId) setLetterheadId(k.defaultLetterheadId);
      if (k.defaultVisualIdentityId) setVisualIdentityId(k.defaultVisualIdentityId);
    }
    setPreview(null);
  };

  const handlePreviewBatch = async () => {
    if (!clientId) {
      onFeedback?.({ type: 'danger', msg: 'Selecione o cliente antes de revisar o lote.' });
      return;
    }
    if (selectedTemplateIds.length === 0) {
      onFeedback?.({ type: 'danger', msg: 'Selecione pelo menos 1 modelo no kit/lote.' });
      return;
    }
    try {
      const prev = await unwrapIpc(
        window.jurisflow.studio.previewBatch({
          kitId: selectedKitId || null,
          templateIds: selectedTemplateIds,
          clientId,
          caseId: caseId || null,
          processId: processId || null,
          visualIdentityId: visualIdentityId || null,
          customVariables: manualFields,
        }),
      );
      setPreview(prev);
      const nextManual = { ...manualFields };
      prev.allMissingFields.forEach((f) => {
        if (!(f in nextManual)) nextManual[f] = '';
      });
      setManualFields(nextManual);
    } catch (err) {
      onFeedback?.({ type: 'danger', msg: err instanceof Error ? err.message : 'Erro na conferência do lote.' });
    }
  };

  const handleGenerateBatch = async () => {
    if (!clientId || selectedTemplateIds.length === 0) return;
    setIsGenerating(true);
    try {
      let exportMergedPath: string | undefined;
      if (exportMergedToDisk && mergeIntoSinglePdf && outputFormat !== 'docx') {
        const picked = await unwrapIpc(
          window.jurisflow.system.selectSaveFile(activeKit?.name || 'Kit_Documental', 'pdf'),
        );
        if (!picked) {
          setIsGenerating(false);
          return;
        }
        exportMergedPath = picked;
      }

      const res = await unwrapIpc(
        window.jurisflow.studio.generateBatch({
          kitId: selectedKitId || null,
          templateIds: selectedTemplateIds,
          clientId,
          caseId: caseId || null,
          processId: processId || null,
          visualIdentityId: visualIdentityId || null,
          letterheadId: letterheadId || null,
          outputFormat,
          mergeIntoSinglePdf: outputFormat !== 'docx' && mergeIntoSinglePdf,
          customVariables: manualFields,
          authorizeVisualSignature: authorizeSignature,
          allowMissingFields: confirmMissingFields,
          exportMergedPath,
        }),
      );
      await queryClient.invalidateQueries({ queryKey: ['generated-documents'] });
      onFeedback?.({
        type: 'success',
        msg: `Lote concluído: ${res.generatedCount} documentos salvos no cofre do cliente${
          res.mergedDocumentId ? ' + PDF único unificado gerado' : ''
        }${res.mergedExportedPath ? ` (exportado em ${res.mergedExportedPath})` : ''}.`,
      });
      setPreview(null);
      setAuthorizeSignature(false);
      setConfirmMissingFields(false);
    } catch (err) {
      onFeedback?.({ type: 'danger', msg: err instanceof Error ? err.message : 'Erro ao gerar lote.' });
    } finally {
      setIsGenerating(false);
    }
  };

  const handleSaveNewKit = async () => {
    if (!newKitName.trim() || selectedTemplateIds.length === 0) {
      onFeedback?.({
        type: 'danger',
        msg: 'Informe o nome do kit e marque ao menos 1 modelo abaixo.',
      });
      return;
    }
    try {
      const saved = await unwrapIpc(
        window.jurisflow.studio.saveKit({
          name: newKitName.trim(),
          description: newKitDesc.trim(),
          category: 'personalizado',
          templateIds: selectedTemplateIds,
          defaultLetterheadId: letterheadId || null,
          defaultVisualIdentityId: visualIdentityId || null,
        }),
      );
      await queryClient.invalidateQueries({ queryKey: ['studio-kits'] });
      setNewKitName('');
      setNewKitDesc('');
      setShowNewKitForm(false);
      handleSelectKit(saved.id);
      onFeedback?.({ type: 'success', msg: `Kit "${saved.name}" criado.` });
    } catch (err) {
      onFeedback?.({ type: 'danger', msg: err instanceof Error ? err.message : 'Erro ao salvar kit.' });
    }
  };

  const handleDeleteKit = async (id: string) => {
    try {
      await unwrapIpc(window.jurisflow.studio.deleteKit(id));
      await queryClient.invalidateQueries({ queryKey: ['studio-kits'] });
      if (selectedKitId === id) setSelectedKitId('');
      onFeedback?.({ type: 'success', msg: 'Kit personalizado removido.' });
    } catch (err) {
      onFeedback?.({ type: 'danger', msg: err instanceof Error ? err.message : 'Erro ao excluir kit.' });
    }
  };

  const filteredCases = (casesQuery.data ?? []).filter((c) => !clientId || c.clientId === clientId);
  const filteredProcesses = (processesQuery.data ?? []).filter((p) => !caseId || p.caseId === caseId);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold">Kits Documentais & Geração em Lote</h3>
          <p className="text-xs text-[var(--text-secondary)]">
            Gere múltiplos documentos vinculados ao cliente com revisão obrigatória prévia e opção de unificar em um único PDF.
          </p>
        </div>
        <Button size="sm" variant="outline" onClick={() => setShowNewKitForm((v) => !v)}>
          <Plus className="h-3.5 w-3.5" />
          Novo Kit Personalizado
        </Button>
      </div>

      {showNewKitForm && (
        <Card>
          <CardHeader className="text-xs font-semibold">Criar Novo Kit a partir dos modelos marcados</CardHeader>
          <CardContent className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
            <div>
              <FieldLabel required>Nome do Kit</FieldLabel>
              <Input
                value={newKitName}
                onChange={(e) => setNewKitName(e.target.value)}
                placeholder="Ex.: Kit Ação Previdenciária"
              />
            </div>
            <div>
              <FieldLabel>Descrição</FieldLabel>
              <Input
                value={newKitDesc}
                onChange={(e) => setNewKitDesc(e.target.value)}
                placeholder="Modelos incluídos neste kit"
              />
            </div>
            <div className="flex items-end gap-2">
              <Button size="sm" onClick={() => void handleSaveNewKit()}>
                Salvar Kit ({selectedTemplateIds.length} modelos)
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Coluna Kits & Seleção de Modelos */}
        <Card className="lg:col-span-5">
          <CardHeader className="text-xs font-semibold flex items-center gap-1.5">
            <Layers className="h-3.5 w-3.5" />
            1. Escolha um Kit ou Marque Modelos
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            <div className="space-y-1.5">
              {kits.map((kit) => (
                <div
                  key={kit.id}
                  data-testid="kit-card"
                  onClick={() => handleSelectKit(kit.id)}
                  className={`p-2 rounded border cursor-pointer flex items-center justify-between gap-2 ${
                    selectedKitId === kit.id
                      ? 'border-[#14263D] bg-[#14263D]/5 dark:border-[#D6B47A] dark:bg-[#D6B47A]/10'
                      : 'border-[var(--border-subtle)] hover:bg-[var(--bg-elevated)]'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="font-semibold truncate">{kit.name}</div>
                    <div className="text-[11px] text-[var(--text-secondary)] truncate">{kit.description}</div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <Badge variant="neutral">{kit.templateIds.length}</Badge>
                    {!kit.isSystem && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleDeleteKit(kit.id);
                        }}
                        className="p-1 text-red-500 hover:bg-red-500/10 rounded"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>

            <div className="border-t border-[var(--border-subtle)] pt-2">
              <div className="font-semibold mb-1.5">
                Modelos selecionados ({selectedTemplateIds.length})
              </div>
              <div className="max-h-64 overflow-y-auto space-y-1 pr-1">
                {(templatesQuery.data ?? []).map((tpl) => {
                  const checked = selectedTemplateIds.includes(tpl.id);
                  return (
                    <label
                      key={tpl.id}
                      className="flex items-center gap-2 p-1.5 rounded hover:bg-[var(--bg-elevated)] cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setSelectedTemplateIds((prev) =>
                            checked ? prev.filter((x) => x !== tpl.id) : [...prev, tpl.id],
                          )
                        }
                      />
                      <span className="truncate">{tpl.name}</span>
                    </label>
                  );
                })}
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Coluna Destinatário + Revisão Prévia + Geração */}
        <Card className="lg:col-span-7">
          <CardHeader className="text-xs font-semibold flex items-center gap-1.5">
            <FolderArchive className="h-3.5 w-3.5" />
            2. Vínculo, Identidade e Revisão Obrigatória
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <FieldLabel required>Cliente</FieldLabel>
                <Select
                  value={clientId}
                  onChange={(e) => {
                    setClientId(e.target.value);
                    setCaseId('');
                    setProcessId('');
                    setPreview(null);
                  }}
                >
                  <option value="">Selecione um cliente...</option>
                  {(clientsQuery.data ?? []).map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.fullName}
                    </option>
                  ))}
                </Select>
              </div>
              <div>
                <FieldLabel>Caso Jurídico (opcional)</FieldLabel>
                <Select
                  value={caseId}
                  onChange={(e) => {
                    setCaseId(e.target.value);
                    setProcessId('');
                    setPreview(null);
                  }}
                >
                  <option value="">Nenhum</option>
                  {filteredCases.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.title}
                    </option>
                  ))}
                </Select>
              </div>
              <div>
                <FieldLabel>Processo (opcional)</FieldLabel>
                <Select
                  value={processId}
                  onChange={(e) => {
                    setProcessId(e.target.value);
                    setPreview(null);
                  }}
                >
                  <option value="">Nenhum</option>
                  {filteredProcesses.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.cnjNumber || p.adminNumber || p.id}
                    </option>
                  ))}
                </Select>
              </div>
              <div>
                <FieldLabel>Identidade Visual</FieldLabel>
                <Select
                  value={visualIdentityId}
                  onChange={(e) => setVisualIdentityId(e.target.value)}
                >
                  <option value="">Padrão do Escritório</option>
                  {(identitiesQuery.data ?? []).map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.name}
                    </option>
                  ))}
                </Select>
              </div>
              <div>
                <FieldLabel>Papel Timbrado</FieldLabel>
                <Select value={letterheadId} onChange={(e) => setLetterheadId(e.target.value)}>
                  <option value="">Padrão por Categoria / Geral</option>
                  {(letterheadsQuery.data ?? []).map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.name}
                    </option>
                  ))}
                </Select>
              </div>
              <div>
                <FieldLabel>Formato de Saída</FieldLabel>
                <Select
                  value={outputFormat}
                  onChange={(e) => setOutputFormat(e.target.value as 'pdf' | 'pdf_print' | 'docx')}
                >
                  <option value="pdf">PDF Digital</option>
                  <option value="pdf_print">PDF para Impressão</option>
                  <option value="docx">Word Editável (.docx)</option>
                </Select>
              </div>
            </div>

            <div className="flex flex-wrap gap-4 pt-1">
              {outputFormat !== 'docx' && (
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={mergeIntoSinglePdf}
                    onChange={(e) => setMergeIntoSinglePdf(e.target.checked)}
                  />
                  <span>Também unir todos os PDFs gerados em um único PDF do cliente</span>
                </label>
              )}
              {outputFormat !== 'docx' && mergeIntoSinglePdf && (
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={exportMergedToDisk}
                    onChange={(e) => setExportMergedToDisk(e.target.checked)}
                  />
                  <span>Salvar PDF unificado também em arquivo externo</span>
                </label>
              )}
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={authorizeSignature}
                  onChange={(e) => setAuthorizeSignature(e.target.checked)}
                />
                <span>Autorizar inclusão de assinatura visual caso algum modelo utilize</span>
              </label>
            </div>

            <div className="flex gap-2">
              <Button size="sm" variant="outline" onClick={() => void handlePreviewBatch()}>
                Conferir Dados e Campos Antes de Gerar
              </Button>
            </div>

            {preview && (
              <div className="border-t border-[var(--border-subtle)] pt-3 space-y-3">
                {preview.allMissingFields.length > 0 ? (
                  <Alert variant="warning">
                    <AlertTriangle className="h-3.5 w-3.5 inline mr-1" />
                    Foram identificados {preview.allMissingFields.length} campos dinâmicos ausentes neste cadastro. Preencha abaixo antes de confirmar a geração final:
                  </Alert>
                ) : (
                  <Alert variant="success">
                    <CheckCircle2 className="h-3.5 w-3.5 inline mr-1" />
                    Todos os campos dinâmicos principais estão preenchidos!
                  </Alert>
                )}

                {preview.allMissingFields.length > 0 && (
                  <>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                      {preview.allMissingFields.map((field) => (
                        <div key={field}>
                          <FieldLabel>{field}</FieldLabel>
                          <Input
                            value={manualFields[field] ?? ''}
                            onChange={(e) =>
                              setManualFields((prev) => ({ ...prev, [field]: e.target.value }))
                            }
                            placeholder={`Informar ${field}...`}
                          />
                        </div>
                      ))}
                    </div>
                    <label className="flex items-center gap-2 cursor-pointer p-2 rounded bg-amber-50/70 dark:bg-amber-950/30 border border-amber-300">
                      <input
                        type="checkbox"
                        checked={confirmMissingFields}
                        onChange={(e) => setConfirmMissingFields(e.target.checked)}
                      />
                      <span>Confirmo que revisei os campos pendentes do lote e autorizo gerar assim mesmo.</span>
                    </label>
                  </>
                )}

                <div className="space-y-1">
                  <div className="font-semibold">Resumo dos documentos a gerar:</div>
                  {preview.items.map((it) => (
                    <div
                      key={it.templateId}
                      className="flex items-center justify-between text-[11px] px-2 py-1 rounded bg-[var(--bg-elevated)]"
                    >
                      <span>{it.templateName}</span>
                      <Badge variant={it.missingFields.length > 0 ? 'warning' : 'success'}>
                        {it.missingFields.length > 0
                          ? `${it.missingFields.length} pendente(s)`
                          : 'Pronto'}
                      </Badge>
                    </div>
                  ))}
                </div>

                <div className="flex justify-end gap-2">
                  <Button
                    size="sm"
                    disabled={
                      isGenerating ||
                      (preview.allMissingFields.length > 0 && !confirmMissingFields)
                    }
                    onClick={() => void handleGenerateBatch()}
                  >
                    {isGenerating
                      ? 'Gerando Lote...'
                      : `Confirmar e Gerar ${preview.items.length} Documentos no Cofre`}
                  </Button>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
