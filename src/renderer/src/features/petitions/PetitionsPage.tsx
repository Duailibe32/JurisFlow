import { useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  CheckCircle2,
  FileDown,
  FilePlus2,
  FileText,
  History,
  Plus,
  Sparkles,
} from 'lucide-react';
import type {
  ConsistencyWarningDto,
  DocumentTemplateDto,
} from '@shared/schemas/productivity';
import { Alert, Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardHeader } from '../../components/ui/Card';
import { FieldLabel, Input, Select } from '../../components/ui/Input';
import { unwrapIpc } from '../../lib/ipc';

type PetitionsTab = 'generator' | 'library' | 'history';

export function PetitionsPage() {
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState<PetitionsTab>('generator');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'danger'; msg: string } | null>(null);

  // Estado do Gerador
  const [selectedTemplateId, setSelectedTemplateId] = useState('');
  const [clientId, setClientId] = useState('');
  const [caseId, setCaseId] = useState('');
  const [processId, setProcessId] = useState('');
  const [docTitle, setDocTitle] = useState('');
  const [editorText, setEditorText] = useState('');
  const [missingFields, setMissingFields] = useState<string[]>([]);
  const [warnings, setWarnings] = useState<ConsistencyWarningDto[]>([]);
  const [outputFormat, setOutputFormat] = useState<'docx' | 'pdf'>('docx');

  // Novo modelo/bloco
  const [newTplName, setNewTplName] = useState('');
  const [newTplCategory, setNewTplCategory] =
    useState<DocumentTemplateDto['category']>('peticao');
  const [newTplKind, setNewTplKind] = useState<'template' | 'snippet'>('template');
  const [newTplDesc, setNewTplDesc] = useState('');
  const [newTplBody, setNewTplBody] = useState('');

  const templatesQuery = useQuery({
    queryKey: ['document-templates', 'template'],
    queryFn: () => unwrapIpc(window.jurisflow.templates.list({ kind: 'template' })),
  });

  const snippetsQuery = useQuery({
    queryKey: ['document-templates', 'snippet'],
    queryFn: () => unwrapIpc(window.jurisflow.templates.list({ kind: 'snippet' })),
  });

  const generatedQuery = useQuery({
    queryKey: ['generated-documents'],
    queryFn: () => unwrapIpc(window.jurisflow.templates.listGenerated()),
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

  const activeTemplateId = selectedTemplateId || templatesQuery.data?.[0]?.id || '';

  const handleLoadPreview = async () => {
    if (!activeTemplateId) return;
    setFeedback(null);
    try {
      const prev = await unwrapIpc(
        window.jurisflow.templates.previewGeneration({
          templateId: activeTemplateId,
          clientId: clientId || null,
          caseId: caseId || null,
          processId: processId || null,
        }),
      );
      setEditorText(prev.renderedText);
      setMissingFields(prev.missingFields);
      setWarnings(prev.warnings);
    } catch (err) {
      setFeedback({
        type: 'danger',
        msg: err instanceof Error ? err.message : 'Erro ao montar pré-visualização.',
      });
    }
  };

  const handleCheckConsistency = async () => {
    setFeedback(null);
    try {
      const checked = await unwrapIpc(
        window.jurisflow.templates.checkConsistency({
          bodyText: editorText,
          missingFields,
          clientId: clientId || null,
          processId: processId || null,
        }),
      );
      setWarnings(checked);
      setFeedback({
        type: 'success',
        msg:
          checked.length === 0
            ? 'Nenhum alerta de inconsistência detectado.'
            : `${checked.length} alerta(s) encontrado(s) para revisão humana.`,
      });
    } catch (err) {
      setFeedback({
        type: 'danger',
        msg: err instanceof Error ? err.message : 'Erro ao verificar consistência.',
      });
    }
  };

  const handleInsertSnippet = (snippetBody: string) => {
    setEditorText((prev) => (prev ? `${prev}\n\n${snippetBody}` : snippetBody));
  };

  const handleGenerate = async (alsoSaveCopy: boolean) => {
    if (!activeTemplateId) return;
    setFeedback(null);
    try {
      let exportToPath: string | undefined;
      if (alsoSaveCopy) {
        const chosen = await unwrapIpc(
          window.jurisflow.system.selectSaveFile(docTitle || 'documento-juridico', outputFormat),
        );
        if (!chosen) return;
        exportToPath = chosen;
      }

      const generated = await unwrapIpc(
        window.jurisflow.templates.generate({
          templateId: activeTemplateId,
          clientId: clientId || null,
          caseId: caseId || null,
          processId: processId || null,
          title: docTitle || undefined,
          outputFormat,
          overrideBodyText: editorText || undefined,
          exportToPath,
        }),
      );
      setMissingFields(generated.missingFields);
      setWarnings(generated.warnings);
      await queryClient.invalidateQueries({ queryKey: ['generated-documents'] });
      await queryClient.invalidateQueries({ queryKey: ['documents-list'] });
      setFeedback({
        type: 'success',
        msg: generated.exportedPath
          ? `Arquivo ${generated.outputFormat.toUpperCase()} salvo no cofre e exportado em ${generated.exportedPath}.`
          : `Documento ${generated.outputFormat.toUpperCase()} gerado e cifrado no cofre.`,
      });
    } catch (err) {
      setFeedback({
        type: 'danger',
        msg: err instanceof Error ? err.message : 'Erro ao gerar documento.',
      });
    }
  };

  const handleImportDocx = async () => {
    setFeedback(null);
    try {
      const filePath = await unwrapIpc(window.jurisflow.system.selectProductivityFile('docx'));
      if (!filePath) return;
      const imported = await unwrapIpc(
        window.jurisflow.templates.importDocx({
          filePath,
          category: 'peticao',
        }),
      );
      setSelectedTemplateId(imported.id);
      await queryClient.invalidateQueries({ queryKey: ['document-templates'] });
      setFeedback({
        type: 'success',
        msg: `Modelo DOCX "${imported.name}" importado com ${imported.variables.length} variável(eis).`,
      });
    } catch (err) {
      setFeedback({
        type: 'danger',
        msg: err instanceof Error ? err.message : 'Erro ao importar modelo DOCX.',
      });
    }
  };

  const handleCreateTemplate = async (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    try {
      await unwrapIpc(
        window.jurisflow.templates.create({
          name: newTplName,
          category: newTplKind === 'snippet' ? 'snippet' : newTplCategory,
          kind: newTplKind,
          description: newTplDesc,
          bodyTemplate: newTplBody,
        }),
      );
      setNewTplName('');
      setNewTplDesc('');
      setNewTplBody('');
      await queryClient.invalidateQueries({ queryKey: ['document-templates'] });
      setFeedback({ type: 'success', msg: 'Modelo salvo na biblioteca.' });
    } catch (err) {
      setFeedback({
        type: 'danger',
        msg: err instanceof Error ? err.message : 'Erro ao salvar modelo.',
      });
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-semibold">Petições e Modelos</h1>
          <p className="text-xs text-[var(--text-secondary)]">
            Biblioteca com 14 modelos jurídicos e blocos reutilizáveis, geração DOCX/PDF com sinalização
            de campos ausentes e verificação pré-protocolo.
          </p>
        </div>

        <div className="flex items-center gap-1.5">
          <Button
            size="sm"
            variant={activeTab === 'generator' ? 'primary' : 'outline'}
            onClick={() => setActiveTab('generator')}
          >
            <Sparkles className="h-3.5 w-3.5" />
            Gerador e Revisão
          </Button>
          <Button
            size="sm"
            variant={activeTab === 'library' ? 'primary' : 'outline'}
            onClick={() => setActiveTab('library')}
          >
            <FileText className="h-3.5 w-3.5" />
            Biblioteca ({templatesQuery.data?.length ?? 0})
          </Button>
          <Button
            size="sm"
            variant={activeTab === 'history' ? 'primary' : 'outline'}
            onClick={() => setActiveTab('history')}
          >
            <History className="h-3.5 w-3.5" />
            Gerados ({generatedQuery.data?.length ?? 0})
          </Button>
        </div>
      </div>

      {feedback && (
        <Alert variant={feedback.type === 'success' ? 'success' : 'danger'}>{feedback.msg}</Alert>
      )}

      {activeTab === 'generator' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <Card className="lg:col-span-4">
            <CardHeader>
              <span className="text-sm font-semibold">Contexto e Modelo</span>
            </CardHeader>
            <CardContent className="space-y-3">
              <div>
                <FieldLabel required>Modelo de documento</FieldLabel>
                <Select
                  value={activeTemplateId}
                  onChange={(e) => setSelectedTemplateId(e.target.value)}
                >
                  {(templatesQuery.data ?? []).map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name} ({t.sourceFormat.toUpperCase()})
                    </option>
                  ))}
                </Select>
              </div>

              <div>
                <FieldLabel>Cliente</FieldLabel>
                <Select value={clientId} onChange={(e) => setClientId(e.target.value)}>
                  <option value="">Selecionar cliente...</option>
                  {(clientsQuery.data ?? []).map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.fullName}
                    </option>
                  ))}
                </Select>
              </div>

              <div>
                <FieldLabel>Caso Jurídico</FieldLabel>
                <Select value={caseId} onChange={(e) => setCaseId(e.target.value)}>
                  <option value="">Selecionar caso...</option>
                  {(casesQuery.data ?? []).map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.caseCode} — {c.title}
                    </option>
                  ))}
                </Select>
              </div>

              <div>
                <FieldLabel>Processo (opcional)</FieldLabel>
                <Select value={processId} onChange={(e) => setProcessId(e.target.value)}>
                  <option value="">Nenhum</option>
                  {(processesQuery.data ?? []).map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.cnjNumber || p.adminNumber || p.courtOrOrgan}
                    </option>
                  ))}
                </Select>
              </div>

              <div>
                <FieldLabel>Título do arquivo gerado</FieldLabel>
                <Input
                  value={docTitle}
                  onChange={(e) => setDocTitle(e.target.value)}
                  placeholder="Opcional (padrão: Modelo — Cliente)"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <FieldLabel>Formato de saída</FieldLabel>
                  <Select
                    value={outputFormat}
                    onChange={(e) => setOutputFormat(e.target.value as 'docx' | 'pdf')}
                  >
                    <option value="docx">Word (.docx)</option>
                    <option value="pdf">PDF (.pdf)</option>
                  </Select>
                </div>
                <div className="flex items-end">
                  <Button
                    type="button"
                    variant="outline"
                    className="w-full"
                    onClick={() => void handleLoadPreview()}
                  >
                    Carregar Prévia
                  </Button>
                </div>
              </div>

              <div className="border-t border-[var(--border-subtle)] pt-3 space-y-1.5">
                <div className="text-xs font-semibold">Blocos Reutilizáveis</div>
                {(snippetsQuery.data ?? []).map((snip) => (
                  <button
                    key={snip.id}
                    type="button"
                    onClick={() => handleInsertSnippet(snip.bodyTemplate)}
                    className="w-full text-left px-2.5 py-1.5 rounded border border-[var(--border-subtle)] text-[11px] hover:bg-[var(--bg-elevated)] cursor-pointer"
                  >
                    + {snip.name}
                  </button>
                ))}
              </div>
            </CardContent>
          </Card>

          <Card className="lg:col-span-8">
            <CardHeader className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm font-semibold">Edição e Revisão de Consistência</span>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="outline" onClick={() => void handleCheckConsistency()}>
                  Verificar Consistência
                </Button>
                <Button size="sm" variant="outline" onClick={() => void handleGenerate(false)}>
                  Salvar no Cofre
                </Button>
                <Button size="sm" onClick={() => void handleGenerate(true)}>
                  <FileDown className="h-3.5 w-3.5" />
                  Gerar e Exportar {outputFormat.toUpperCase()}
                </Button>
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              {missingFields.length > 0 && (
                <Alert variant="warning">
                  Campos não preenchidos marcados no texto para revisão humana:{' '}
                  {missingFields.join(', ')}
                </Alert>
              )}

              {warnings.length > 0 ? (
                <div className="space-y-1">
                  {warnings.map((w, idx) => (
                    <div
                      key={`${w.code}-${idx}`}
                      className={`px-3 py-1.5 rounded text-xs flex items-center gap-2 ${
                        w.severity === 'error'
                          ? 'bg-red-500/10 text-red-600 dark:text-red-400'
                          : 'bg-amber-500/10 text-amber-700 dark:text-amber-300'
                      }`}
                    >
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                      <span>{w.message}</span>
                    </div>
                  ))}
                </div>
              ) : (
                editorText && (
                  <div className="text-xs text-[#168B76] flex items-center gap-1.5">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    <span>Texto revisado sem inconsistências estruturais detectadas.</span>
                  </div>
                )
              )}

              <textarea
                rows={18}
                value={editorText}
                onChange={(e) => setEditorText(e.target.value)}
                placeholder='Clique em "Carregar Prévia" para preencher as variáveis do modelo selecionado ou edite livremente aqui...'
                className="w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 font-mono text-xs leading-relaxed text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D6B47A]"
              />
            </CardContent>
          </Card>
        </div>
      )}

      {activeTab === 'library' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <Card className="lg:col-span-7">
            <CardHeader className="flex items-center justify-between">
              <span className="text-sm font-semibold">Modelos e Blocos Disponíveis</span>
              <Button size="sm" variant="outline" onClick={() => void handleImportDocx()}>
                <FilePlus2 className="h-3.5 w-3.5" />
                Importar .docx
              </Button>
            </CardHeader>
            <CardContent className="space-y-2 max-h-[34rem] overflow-y-auto">
              {[...(templatesQuery.data ?? []), ...(snippetsQuery.data ?? [])].map((tpl) => (
                <div
                  key={tpl.id}
                  className="p-2.5 rounded-md border border-[var(--border-subtle)] flex items-start justify-between gap-3 text-xs"
                >
                  <div className="space-y-0.5">
                    <div className="font-semibold flex items-center gap-2">
                      <span>{tpl.name}</span>
                      <Badge variant={tpl.kind === 'snippet' ? 'neutral' : 'accent'}>
                        {tpl.kind === 'snippet' ? 'Bloco' : tpl.category}
                      </Badge>
                      {tpl.sourceFormat === 'docx' && <Badge variant="success">DOCX</Badge>}
                    </div>
                    <div className="text-[11px] text-[var(--text-secondary)]">{tpl.description}</div>
                    <div className="text-[10px] text-[var(--text-secondary)]">
                      Variáveis ({tpl.variables.length}): {tpl.variables.slice(0, 6).join(', ')}
                      {tpl.variables.length > 6 ? '...' : ''}
                    </div>
                  </div>
                  {tpl.kind === 'template' && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setSelectedTemplateId(tpl.id);
                        setActiveTab('generator');
                      }}
                    >
                      Usar
                    </Button>
                  )}
                </div>
              ))}
            </CardContent>
          </Card>

          <Card className="lg:col-span-5">
            <CardHeader>
              <span className="text-sm font-semibold">Criar Novo Modelo ou Bloco</span>
            </CardHeader>
            <CardContent>
              <form onSubmit={(e) => void handleCreateTemplate(e)} className="space-y-2.5">
                <div>
                  <FieldLabel required>Nome</FieldLabel>
                  <Input
                    value={newTplName}
                    onChange={(e) => setNewTplName(e.target.value)}
                    required
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <FieldLabel>Tipo</FieldLabel>
                    <Select
                      value={newTplKind}
                      onChange={(e) => setNewTplKind(e.target.value as 'template' | 'snippet')}
                    >
                      <option value="template">Modelo completo</option>
                      <option value="snippet">Bloco reutilizável</option>
                    </Select>
                  </div>
                  <div>
                    <FieldLabel>Categoria</FieldLabel>
                    <Select
                      value={newTplCategory}
                      onChange={(e) =>
                        setNewTplCategory(e.target.value as DocumentTemplateDto['category'])
                      }
                    >
                      <option value="peticao">Petição</option>
                      <option value="procuracao">Procuração</option>
                      <option value="declaracao">Declaração</option>
                      <option value="contrato">Contrato</option>
                      <option value="requerimento">Requerimento</option>
                      <option value="notificar">Notificação</option>
                    </Select>
                  </div>
                </div>
                <div>
                  <FieldLabel>Descrição</FieldLabel>
                  <Input value={newTplDesc} onChange={(e) => setNewTplDesc(e.target.value)} />
                </div>
                <div>
                  <FieldLabel required>Texto com variáveis {'{{client_name}}'}</FieldLabel>
                  <textarea
                    rows={8}
                    value={newTplBody}
                    onChange={(e) => setNewTplBody(e.target.value)}
                    required
                    className="w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5 font-mono text-xs"
                  />
                </div>
                <Button type="submit" className="w-full">
                  <Plus className="h-3.5 w-3.5" />
                  Salvar Modelo
                </Button>
              </form>
            </CardContent>
          </Card>
        </div>
      )}

      {activeTab === 'history' && (
        <Card>
          <CardHeader>
            <span className="text-sm font-semibold">Documentos Gerados no Cofre</span>
          </CardHeader>
          <CardContent className="space-y-2">
            {(generatedQuery.data ?? []).length === 0 ? (
              <div className="text-xs text-[var(--text-secondary)] py-6 text-center">
                Nenhum documento gerado até o momento.
              </div>
            ) : (
              (generatedQuery.data ?? []).map((doc) => (
                <div
                  key={doc.id}
                  className="p-2.5 rounded border border-[var(--border-subtle)] flex items-center justify-between text-xs"
                >
                  <div>
                    <div className="font-semibold">{doc.title}</div>
                    <div className="text-[11px] text-[var(--text-secondary)]">
                      {new Date(doc.createdAt).toLocaleString('pt-BR')} • Faltantes:{' '}
                      {doc.missingFields.length} • Alertas: {doc.warnings.length}
                    </div>
                  </div>
                  <Badge variant="accent">{doc.outputFormat.toUpperCase()}</Badge>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
