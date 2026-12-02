import { useMemo, useRef, useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  Bold,
  Braces,
  CheckCircle2,
  Eye,
  FileDown,
  FilePlus2,
  FileText,
  GitCompare,
  Heading,
  History,
  Italic,
  ListOrdered,
  Plus,
  Quote,
  Sparkles,
} from 'lucide-react';
import {
  LEGAL_TEMPLATE_VARIABLES,
  parseRichLegalDocument,
  type RichInlineRun,
} from '@shared/templates/richDocument';
import { computeLineDiff } from '@shared/templates/textDiff';
import type {
  ConsistencyWarningDto,
  DocumentTemplateDto,
} from '@shared/schemas/productivity';
import { Alert, Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardHeader } from '../../components/ui/Card';
import { FieldLabel, Input, Select } from '../../components/ui/Input';
import { unwrapIpc } from '../../lib/ipc';

type PetitionsTab = 'generator' | 'library' | 'history' | 'diff';

function renderInlineRunsJsx(runs: RichInlineRun[]) {
  return runs.map((run, idx) => {
    if (run.bold && run.italic) {
      return (
        <strong key={idx} className="italic">
          {run.text}
        </strong>
      );
    }
    if (run.bold) {
      return <strong key={idx}>{run.text}</strong>;
    }
    if (run.italic) {
      return <em key={idx}>{run.text}</em>;
    }
    return <span key={idx}>{run.text}</span>;
  });
}

export function PetitionsPage() {
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState<PetitionsTab>('generator');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'danger'; msg: string } | null>(null);

  // Estado do Gerador & Editor Rico WYSIWYG
  const editorRef = useRef<HTMLTextAreaElement | null>(null);
  const [selectedTemplateId, setSelectedTemplateId] = useState('');
  const [clientId, setClientId] = useState('');
  const [caseId, setCaseId] = useState('');
  const [processId, setProcessId] = useState('');
  const [docTitle, setDocTitle] = useState('');
  const [editorText, setEditorText] = useState('');
  const [missingFields, setMissingFields] = useState<string[]>([]);
  const [warnings, setWarnings] = useState<ConsistencyWarningDto[]>([]);
  const [outputFormat, setOutputFormat] = useState<'docx' | 'pdf'>('docx');
  const [includeLetterhead, setIncludeLetterhead] = useState(true);
  const [showWysiwygSplit, setShowWysiwygSplit] = useState(true);
  const [varPickerOpen, setVarPickerOpen] = useState(false);
  const [varSearch, setVarSearch] = useState('');

  // Comparador de Versões (Diff Visual)
  const [diffLeftText, setDiffLeftText] = useState('');
  const [diffRightText, setDiffRightText] = useState('');

  // Novo modelo/bloco
  const [newTplName, setNewTplName] = useState('');
  const [newTplCategory, setNewTplCategory] =
    useState<DocumentTemplateDto['category']>('peticao');
  const [newTplKind, setNewTplKind] = useState<'template' | 'snippet'>('template');
  const [newTplDesc, setNewTplDesc] = useState('');
  const [newTplBody, setNewTplBody] = useState('');

  const officeQuery = useQuery({
    queryKey: ['office-settings'],
    queryFn: () => unwrapIpc(window.jurisflow.office.get()),
  });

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

  const wrapSelectionOrInsert = (prefix: string, suffix: string, fallbackText: string) => {
    const el = editorRef.current;
    if (!el) {
      setEditorText((prev) => `${prev}${prefix}${fallbackText}${suffix}`);
      return;
    }
    const start = el.selectionStart ?? editorText.length;
    const end = el.selectionEnd ?? editorText.length;
    const selected = editorText.slice(start, end) || fallbackText;
    const next = `${editorText.slice(0, start)}${prefix}${selected}${suffix}${editorText.slice(end)}`;
    setEditorText(next);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + prefix.length, start + prefix.length + selected.length);
    });
  };

  const applyLinePrefix = (linePrefix: string, placeholder: string) => {
    const el = editorRef.current;
    if (!el) {
      setEditorText((prev) => `${prev ? `${prev}\n` : ''}${linePrefix}${placeholder}`);
      return;
    }
    const start = el.selectionStart ?? editorText.length;
    const end = el.selectionEnd ?? editorText.length;
    const lineStart = editorText.lastIndexOf('\n', Math.max(0, start - 1)) + 1;
    const lineEndIdx = editorText.indexOf('\n', end);
    const lineEnd = lineEndIdx === -1 ? editorText.length : lineEndIdx;
    const blockText = editorText.slice(lineStart, lineEnd) || placeholder;
    const prefixed = blockText
      .split(/\r?\n/)
      .map((l, idx) => {
        if (!l.trim()) return l;
        const resolvedPrefix = linePrefix === '1. ' ? `${idx + 1}. ` : linePrefix;
        return l.startsWith(resolvedPrefix) ? l : `${resolvedPrefix}${l}`;
      })
      .join('\n');
    const next = `${editorText.slice(0, lineStart)}${prefixed}${editorText.slice(lineEnd)}`;
    setEditorText(next);
    requestAnimationFrame(() => el.focus());
  };

  const insertVariableToken = (token: string) => {
    const el = editorRef.current;
    if (!el) {
      setEditorText((prev) => `${prev}${token}`);
      setVarPickerOpen(false);
      return;
    }
    const pos = el.selectionStart ?? editorText.length;
    const before = editorText.slice(0, pos);
    const after = editorText.slice(el.selectionEnd ?? pos);
    // Se usuário acabou de digitar '{{', substitui para não duplicar chaves
    const cleanBefore = before.endsWith('{{') ? before.slice(0, -2) : before;
    const next = `${cleanBefore}${token}${after}`;
    setEditorText(next);
    setVarPickerOpen(false);
    setVarSearch('');
    requestAnimationFrame(() => {
      el.focus();
      const caret = cleanBefore.length + token.length;
      el.setSelectionRange(caret, caret);
    });
  };

  const richBlocks = useMemo(() => parseRichLegalDocument(editorText), [editorText]);
  const filteredVariables = useMemo(() => {
    const q = varSearch.trim().toLowerCase();
    if (!q) return LEGAL_TEMPLATE_VARIABLES;
    return LEGAL_TEMPLATE_VARIABLES.filter(
      (v) =>
        v.token.toLowerCase().includes(q) ||
        v.label.toLowerCase().includes(q) ||
        v.category.toLowerCase().includes(q),
    );
  }, [varSearch]);
  const diffResult = useMemo(
    () => computeLineDiff(diffLeftText, diffRightText),
    [diffLeftText, diffRightText],
  );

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
          includeLetterhead,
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
          <Button
            size="sm"
            variant={activeTab === 'diff' ? 'primary' : 'outline'}
            onClick={() => setActiveTab('diff')}
          >
            <GitCompare className="h-3.5 w-3.5" />
            Comparar Versões (Diff)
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

              <div className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/50 p-2 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <div className="flex flex-wrap items-center gap-1">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => wrapSelectionOrInsert('**', '**', 'texto em negrito')}
                      title="Negrito (**texto**)"
                    >
                      <Bold className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => wrapSelectionOrInsert('_', '_', 'texto em itálico')}
                      title="Itálico (_texto_)"
                    >
                      <Italic className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => applyLinePrefix('# ', 'TÍTULO DA SEÇÃO')}
                      title="Título Jurídico (# )"
                    >
                      <Heading className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        applyLinePrefix(
                          '> ',
                          'Citação doutrinária ou jurisprudencial com recuo de 4 cm...',
                        )
                      }
                      title="Citação com recuo de 4 cm (> )"
                    >
                      <Quote className="h-3.5 w-3.5" />
                      <span className="text-[11px]">Citação 4cm</span>
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => applyLinePrefix('1. ', 'Requerimento numerado')}
                      title="Lista Numerada"
                    >
                      <ListOrdered className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      onClick={() => setVarPickerOpen((prev) => !prev)}
                      title="Inserir variável dinâmica {{}}"
                    >
                      <Braces className="h-3.5 w-3.5" />
                      <span className="text-[11px]">Variável {'{{}}'}</span>
                    </Button>
                  </div>

                  <div className="flex items-center gap-3 text-[11px]">
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={includeLetterhead}
                        onChange={(e) => setIncludeLetterhead(e.target.checked)}
                      />
                      Timbre do escritório
                    </label>
                    <Button
                      type="button"
                      size="sm"
                      variant={showWysiwygSplit ? 'secondary' : 'outline'}
                      onClick={() => setShowWysiwygSplit((v) => !v)}
                    >
                      <Eye className="h-3.5 w-3.5" />
                      Folha A4
                    </Button>
                  </div>
                </div>

                {varPickerOpen && (
                  <div className="rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2 space-y-2">
                    <Input
                      value={varSearch}
                      onChange={(e) => setVarSearch(e.target.value)}
                      placeholder="Filtrar variável (ex.: cliente.nome, processo.cnj, valor)..."
                      className="h-7 text-xs"
                    />
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-1 max-h-40 overflow-y-auto">
                      {filteredVariables.map((v) => (
                        <button
                          key={v.token}
                          type="button"
                          onClick={() => insertVariableToken(v.token)}
                          className="text-left px-2 py-1 rounded text-[11px] hover:bg-[var(--bg-elevated)] border border-transparent hover:border-[var(--border-subtle)] cursor-pointer"
                        >
                          <span className="font-mono font-semibold text-[#14263D] dark:text-[#D6B47A]">
                            {v.token}
                          </span>{' '}
                          <span className="text-[var(--text-secondary)]">— {v.label}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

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

              <div className={`grid gap-3 ${showWysiwygSplit ? 'grid-cols-1 xl:grid-cols-2' : 'grid-cols-1'}`}>
                <textarea
                  ref={editorRef}
                  rows={20}
                  value={editorText}
                  onChange={(e) => {
                    const val = e.target.value;
                    setEditorText(val);
                    const cursor = e.target.selectionStart ?? val.length;
                    if (val.slice(Math.max(0, cursor - 2), cursor) === '{{') {
                      setVarPickerOpen(true);
                    }
                  }}
                  placeholder='Clique em "Carregar Prévia" ou redija aqui com formatação jurídica (**negrito**, _itálico_, # Título, > Citação 4 cm, 1. Lista) e digite {{ para autocompletar variáveis...'
                  className="w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 font-mono text-xs leading-relaxed text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D6B47A]"
                />

                {showWysiwygSplit && (
                  <div className="rounded-md border border-[var(--border-subtle)] bg-white text-slate-900 p-5 shadow-inner min-h-[26rem] max-h-[34rem] overflow-y-auto flex flex-col justify-between text-[12px] leading-relaxed font-serif">
                    <div className="space-y-2">
                      {includeLetterhead && officeQuery.data && (
                        <div className="border-b-2 border-[#D6B47A] pb-2 mb-3 text-center">
                          <div className="font-sans text-[11px] font-bold text-[#14263D] uppercase tracking-wide">
                            {officeQuery.data.docHeaderText || officeQuery.data.officeName}
                          </div>
                          <div className="font-sans text-[10px] text-slate-600">
                            {officeQuery.data.lawyerName}
                            {officeQuery.data.oabNumber
                              ? ` • OAB/${officeQuery.data.oabUf} ${officeQuery.data.oabNumber}`
                              : ''}
                          </div>
                        </div>
                      )}

                      {!editorText.trim() ? (
                        <div className="text-slate-400 italic text-center py-12 font-sans text-xs">
                          Prévia visual A4 (WYSIWYG) aparecerá aqui conforme você digita...
                        </div>
                      ) : (
                        richBlocks.map((block, idx) => {
                          if (block.kind === 'blank') {
                            return <div key={idx} className="h-2.5" />;
                          }
                          if (block.kind === 'heading') {
                            return (
                              <h4
                                key={idx}
                                className="text-center font-bold text-[#14263D] text-[13px] tracking-wide pt-1"
                              >
                                {renderInlineRunsJsx(block.runs)}
                              </h4>
                            );
                          }
                          if (block.kind === 'quote_4cm') {
                            return (
                              <blockquote
                                key={idx}
                                className="pl-16 text-[10.5px] leading-snug text-slate-700 text-justify border-l-2 border-slate-300"
                              >
                                {renderInlineRunsJsx(block.runs)}
                              </blockquote>
                            );
                          }
                          if (block.kind === 'ordered_item') {
                            return (
                              <p key={idx} className="pl-6 text-justify">
                                <strong>{block.marker} </strong>
                                {renderInlineRunsJsx(block.runs)}
                              </p>
                            );
                          }
                          if (block.kind === 'bullet_item') {
                            return (
                              <p key={idx} className="pl-6 text-justify">
                                <strong>• </strong>
                                {renderInlineRunsJsx(block.runs)}
                              </p>
                            );
                          }
                          return (
                            <p key={idx} className="text-justify">
                              {renderInlineRunsJsx(block.runs)}
                            </p>
                          );
                        })
                      )}
                    </div>

                    {includeLetterhead && officeQuery.data && (
                      <div className="border-t border-slate-200 pt-2 mt-4 text-center font-sans text-[9.5px] text-slate-500">
                        {officeQuery.data.docFooterText ||
                          [officeQuery.data.address, officeQuery.data.whatsapp || officeQuery.data.phone, officeQuery.data.email]
                            .filter(Boolean)
                            .join(' • ')}
                      </div>
                    )}
                  </div>
                )}
              </div>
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

      {activeTab === 'diff' && (
        <div className="space-y-4">
          <Card>
            <CardHeader className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="text-sm font-semibold">
                  Comparador Lado a Lado de Minutas e Contratos (Diff Visual)
                </span>
                <p className="text-[11px] text-[var(--text-secondary)]">
                  Compare duas versões geradas ou cole revisões manuais para destacar exatamente
                  linhas inseridas, removidas e alteradas.
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5 text-xs">
                <Badge variant="success">+{diffResult.stats.added} inserida(s)</Badge>
                <Badge variant="danger">-{diffResult.stats.removed} removida(s)</Badge>
                <Badge variant="warning">~{diffResult.stats.changed} alterada(s)</Badge>
              </div>
            </CardHeader>
            <CardContent className="space-y-3 text-xs">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <FieldLabel>Versão A (Original / Base)</FieldLabel>
                    <div className="flex gap-1">
                      <Select
                        value=""
                        onChange={(e) => {
                          const doc = (generatedQuery.data ?? []).find((d) => d.id === e.target.value);
                          if (doc) setDiffLeftText(doc.renderedPreview);
                        }}
                        className="h-7 text-[11px]"
                      >
                        <option value="">Carregar de Gerados...</option>
                        {(generatedQuery.data ?? []).map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.title} ({new Date(d.createdAt).toLocaleDateString('pt-BR')})
                          </option>
                        ))}
                      </Select>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => setDiffLeftText(editorText)}
                      >
                        Usar Editor
                      </Button>
                    </div>
                  </div>
                  <textarea
                    rows={7}
                    value={diffLeftText}
                    onChange={(e) => setDiffLeftText(e.target.value)}
                    placeholder="Cole a versão base aqui ou selecione acima..."
                    className="w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2 font-mono text-[11px]"
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <FieldLabel>Versão B (Revisada / Nova)</FieldLabel>
                    <div className="flex gap-1">
                      <Select
                        value=""
                        onChange={(e) => {
                          const doc = (generatedQuery.data ?? []).find((d) => d.id === e.target.value);
                          if (doc) setDiffRightText(doc.renderedPreview);
                        }}
                        className="h-7 text-[11px]"
                      >
                        <option value="">Carregar de Gerados...</option>
                        {(generatedQuery.data ?? []).map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.title} ({new Date(d.createdAt).toLocaleDateString('pt-BR')})
                          </option>
                        ))}
                      </Select>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => setDiffRightText(editorText)}
                      >
                        Usar Editor
                      </Button>
                    </div>
                  </div>
                  <textarea
                    rows={7}
                    value={diffRightText}
                    onChange={(e) => setDiffRightText(e.target.value)}
                    placeholder="Cole a versão revisada aqui ou selecione acima..."
                    className="w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2 font-mono text-[11px]"
                  />
                </div>
              </div>

              <div className="rounded border border-[var(--border-subtle)] overflow-x-auto max-h-[24rem]">
                <table className="w-full text-[11px] font-mono border-collapse">
                  <thead className="bg-[var(--bg-elevated)] text-[var(--text-secondary)] sticky top-0">
                    <tr>
                      <th className="w-10 px-2 py-1 text-right border-r border-[var(--border-subtle)]">
                        A
                      </th>
                      <th className="w-1/2 px-2 py-1 text-left border-r border-[var(--border-subtle)]">
                        Original / Removido
                      </th>
                      <th className="w-10 px-2 py-1 text-right border-r border-[var(--border-subtle)]">
                        B
                      </th>
                      <th className="w-1/2 px-2 py-1 text-left">Revisado / Inserido</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)]">
                    {diffResult.rows.map((row, idx) => {
                      const leftBg =
                        row.kind === 'removed' || row.kind === 'changed'
                          ? 'bg-red-500/12 text-red-700 dark:text-red-300'
                          : '';
                      const rightBg =
                        row.kind === 'added' || row.kind === 'changed'
                          ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                          : '';
                      return (
                        <tr key={idx}>
                          <td className={`px-2 py-0.5 text-right text-[var(--text-secondary)] border-r border-[var(--border-subtle)] ${leftBg}`}>
                            {row.leftLineNumber ?? ''}
                          </td>
                          <td className={`px-2 py-0.5 whitespace-pre-wrap break-words border-r border-[var(--border-subtle)] ${leftBg}`}>
                            {row.leftText}
                          </td>
                          <td className={`px-2 py-0.5 text-right text-[var(--text-secondary)] border-r border-[var(--border-subtle)] ${rightBg}`}>
                            {row.rightLineNumber ?? ''}
                          </td>
                          <td className={`px-2 py-0.5 whitespace-pre-wrap break-words ${rightBg}`}>
                            {row.rightText}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
