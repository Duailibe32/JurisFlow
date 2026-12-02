import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  ArrowDown,
  ArrowUp,
  Bold,
  Eye,
  FileDown,
  Heading1,
  Heading2,
  Image as ImageIcon,
  Italic,
  List,
  ListOrdered,
  Minus,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  PenTool,
  Plus,
  Quote,
  Redo2,
  Save,
  Scissors,
  Search,
  Table as TableIcon,
  Trash2,
  Underline,
  Undo2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  A4_HEIGHT_MM,
  A4_WIDTH_MM,
} from '@shared/templates/letterheadModel';
import {
  applyVariablesToStudioAst,
  DEFAULT_STUDIO_PAGE_CONFIG,
  extractVariablesFromStudioAst,
  nextStudioBlockId,
  plainTextToStudioAst,
  STUDIO_TEMPLATE_VARIABLES,
  studioAstHasVisualSignature,
  studioAstToPlainText,
  type StudioBlock,
  type StudioBlockAlign,
  type StudioDocumentAst,
  type StudioPageConfig,
} from '@shared/templates/studioDocument';
import type { DocumentTemplateDto, TemplateCategory } from '@shared/schemas/productivity';
import type {
  DocumentDraftDto,
  LetterheadTemplateDto,
  StudioAssetDto,
  VisualIdentityDto,
} from '@shared/schemas/studio';
import { Alert, Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { FieldLabel, Input, Select } from '../../components/ui/Input';
import { unwrapIpc } from '../../lib/ipc';
import { LetterheadPreviewOverlay } from './LetterheadPreviewOverlay';
import { useStudioAssetUrl } from './useAssetPreview';
import { ReviewGenerateDialog, type ReviewSaveScope } from './ReviewGenerateDialog';

function VaultInlineImage({
  assetId,
  widthMm,
  mmToPx,
  caption,
}: {
  assetId: string;
  widthMm: number;
  mmToPx: number;
  caption?: string;
}) {
  const url = useStudioAssetUrl(assetId);
  return (
    <div className="my-2 flex flex-col items-center">
      {url ? (
        <img
          src={url}
          alt={caption || 'Imagem do cofre'}
          style={{ width: `${widthMm * mmToPx}px` }}
          className="max-w-full rounded border border-slate-200"
        />
      ) : (
        <div className="px-3 py-2 border border-dashed border-slate-300 text-xs text-slate-500">
          [Imagem protegida no cofre: {assetId}]
        </div>
      )}
      {caption && <span className="text-[10px] text-slate-500 italic mt-1">{caption}</span>}
    </div>
  );
}

export function StudioWorkspace({
  initialTemplate,
  onFeedback,
}: {
  initialTemplate?: DocumentTemplateDto | null;
  onFeedback?: (fb: { type: 'success' | 'warning' | 'danger'; msg: string }) => void;
}) {
  const queryClient = useQueryClient();

  // Zonas recolhíveis e painéis
  const [leftOpen, setLeftOpen] = useState(true);
  const [rightOpen, setRightOpen] = useState(true);
  const [leftTab, setLeftTab] = useState<'templates' | 'variables' | 'blocks' | 'assets' | 'drafts'>('variables');
  const [zoomPct, setZoomPct] = useState(100);
  const [showFindReplace, setShowFindReplace] = useState(false);
  const [findText, setFindText] = useState('');
  const [replaceText, setReplaceText] = useState('');
  const [previewFilled, setPreviewFilled] = useState(false);
  const [showReviewModal, setShowReviewModal] = useState(false);
  const [confirmMissingFields, setConfirmMissingFields] = useState(false);

  // Documento atual (inicializado diretamente a partir de initialTemplate quando montado com key)
  const [draftId, setDraftId] = useState<string | undefined>(undefined);
  const [templateId, setTemplateId] = useState<string | null>(() => initialTemplate?.id || null);
  const [templateCategory, setTemplateCategory] = useState<TemplateCategory>(
    () => initialTemplate?.category ?? 'peticao',
  );
  const [docTitle, setDocTitle] = useState(
    () => initialTemplate?.name || 'Novo Documento Jurídico',
  );
  const [clientId, setClientId] = useState('');
  const [caseId, setCaseId] = useState('');
  const [processId, setProcessId] = useState('');
  const [visualIdentityId, setVisualIdentityId] = useState('');
  const [letterheadId, setLetterheadId] = useState(() => initialTemplate?.defaultLetterheadId ?? '');
  const [outputFormat, setOutputFormat] = useState<'pdf' | 'pdf_print' | 'docx'>('pdf');
  const [exportExternal, setExportExternal] = useState(false);
  const [openAfterGenerate, setOpenAfterGenerate] = useState(false);
  const [openFolderAfterGenerate, setOpenFolderAfterGenerate] = useState(false);
  const [reviewSaveScopes, setReviewSaveScopes] = useState<Record<string, ReviewSaveScope>>({});
  const [authorizeSignature, setAuthorizeSignature] = useState(false);
  const [customVars, setCustomVars] = useState<Record<string, string>>({});
  const [autosaveStatus, setAutosaveStatus] = useState(() =>
    initialTemplate ? `Carregado: ${initialTemplate.name}` : 'Pronto',
  );

  const [ast, setAst] = useState<StudioDocumentAst>(() => {
    if (initialTemplate?.richContentJson) {
      try {
        return JSON.parse(initialTemplate.richContentJson) as StudioDocumentAst;
      } catch {
        // fallback para texto
      }
    }
    return plainTextToStudioAst(
      initialTemplate?.bodyTemplate ||
        'TÍTULO DO DOCUMENTO\n\n{{cliente.nome}}, inscrito(a) no CPF/CNPJ sob o nº {{cliente.cpf}}, residente em {{cliente.endereco}}.\n\n[Edite diretamente os blocos nesta folha A4 ou escolha um modelo à esquerda.]\n\n{{cidade}}, {{data.extenso}}.',
    );
  });
  const [pageConfig, setPageConfig] = useState<StudioPageConfig>(() => {
    if (initialTemplate?.pageConfigJson) {
      try {
        return JSON.parse(initialTemplate.pageConfigJson) as StudioPageConfig;
      } catch {
        // mantém padrão
      }
    }
    return DEFAULT_STUDIO_PAGE_CONFIG;
  });
  const [selectedBlockId, setSelectedBlockId] = useState<string | null>(null);

  // Undo / Redo Stack
  const historyRef = useRef<{ past: StudioDocumentAst[]; future: StudioDocumentAst[] }>({
    past: [],
    future: [],
  });
  const dirtyRef = useRef(false);

  const commitAst = useCallback((nextAst: StudioDocumentAst) => {
    setAst((prev) => {
      historyRef.current.past = [...historyRef.current.past.slice(-29), prev];
      historyRef.current.future = [];
      return nextAst;
    });
    dirtyRef.current = true;
    setAutosaveStatus('Alterações pendentes...');
  }, []);

  const handleUndo = useCallback(() => {
    const past = historyRef.current.past;
    if (past.length === 0) return;
    const prev = past[past.length - 1]!;
    historyRef.current.past = past.slice(0, -1);
    setAst((curr) => {
      historyRef.current.future = [curr, ...historyRef.current.future.slice(0, 29)];
      return prev;
    });
    dirtyRef.current = true;
  }, []);

  const handleRedo = useCallback(() => {
    const future = historyRef.current.future;
    if (future.length === 0) return;
    const next = future[0]!;
    historyRef.current.future = future.slice(1);
    setAst((curr) => {
      historyRef.current.past = [...historyRef.current.past.slice(-29), curr];
      return next;
    });
    dirtyRef.current = true;
  }, []);

  // Queries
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
  const assetsQuery = useQuery({
    queryKey: ['studio-assets', 'all', ''],
    queryFn: () => unwrapIpc(window.jurisflow.studio.listAssets({})),
  });
  const draftsQuery = useQuery({
    queryKey: ['studio-drafts'],
    queryFn: () => unwrapIpc(window.jurisflow.studio.listDrafts()),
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
  // Memória de campos (por cliente): valores digitados em documentos anteriores, oferecidos como sugestão.
  const reviewMemoryQuery = useQuery({
    queryKey: ['review-memory', clientId || '', processId || ''],
    queryFn: () => unwrapIpc(window.jurisflow.explorer.getReviewMemory(clientId || null, processId || null)),
    staleTime: 60_000,
  });
  const resolvedVarsQuery = useQuery({
    // Causa raiz do bug da revisão (rc.1): a chave incluía customVars, então cada tecla trocava
    // a consulta e recalculava a lista de pendências, desmontando o input em edição.
    // Agora o cadastro é resolvido sem os valores digitados, que são mesclados localmente.
    queryKey: ['studio-vars', clientId, caseId, processId, visualIdentityId],
    queryFn: () =>
      unwrapIpc(
        window.jurisflow.studio.resolveVariables({
          clientId: clientId || null,
          caseId: caseId || null,
          processId: processId || null,
          visualIdentityId: visualIdentityId || null,
        }),
      ),
    placeholderData: keepPreviousData,
  });

  const activeIdentity: VisualIdentityDto | null =
    resolvedVarsQuery.data?.visualIdentity ??
    identitiesQuery.data?.find((i) => i.id === visualIdentityId) ??
    identitiesQuery.data?.find((i) => i.isDefault) ??
    null;

  const activeLetterhead: LetterheadTemplateDto | null =
    (letterheadsQuery.data ?? []).find((l) => l.id === letterheadId) ??
    (letterheadsQuery.data ?? []).find((l) => l.defaultForCategory === templateCategory) ??
    (letterheadsQuery.data ?? []).find((l) => l.id === activeIdentity?.defaultLetterheadId) ??
    (letterheadsQuery.data ?? []).find((l) => l.isDefault) ??
    null;

  const baseVars = useMemo(() => resolvedVarsQuery.data?.variables ?? {}, [resolvedVarsQuery.data]);
  const resolvedVars = useMemo(() => {
    const merged: Record<string, string> = { ...baseVars };
    for (const [k, v] of Object.entries(customVars)) {
      if (v.trim()) merged[k] = v.trim();
    }
    return merged;
  }, [baseVars, customVars]);
  const previewApplied = useMemo(() => applyVariablesToStudioAst(ast, resolvedVars), [ast, resolvedVars]);
  const usedVars = useMemo(() => extractVariablesFromStudioAst(ast), [ast]);

  const selectedBlock = ast.blocks.find((b) => b.id === selectedBlockId) ?? ast.blocks[0] ?? null;

  // Autosave automático após 8 segundos sem digitar
  const handleSaveDraft = useCallback(
    async (silent = false) => {
      try {
        const saved = await unwrapIpc(
          window.jurisflow.studio.saveDraft({
            id: draftId,
            templateId,
            title: docTitle || 'Rascunho sem título',
            clientId: clientId || null,
            caseId: caseId || null,
            processId: processId || null,
            visualIdentityId: visualIdentityId || null,
            letterheadId: letterheadId || null,
            bodyText: studioAstToPlainText(ast),
            richContentJson: JSON.stringify(ast),
            pageConfigJson: JSON.stringify(pageConfig),
            customVariables: customVars,
            signatureAuthorized: authorizeSignature,
          }),
        );
        setDraftId(saved.id);
        dirtyRef.current = false;
        setAutosaveStatus(`Salvo às ${new Date(saved.updatedAt).toLocaleTimeString('pt-BR')}`);
        await queryClient.invalidateQueries({ queryKey: ['studio-drafts'] });
        if (!silent) onFeedback?.({ type: 'success', msg: 'Rascunho salvo no cofre local.' });
      } catch (err) {
        if (!silent) {
          onFeedback?.({ type: 'danger', msg: err instanceof Error ? err.message : 'Erro ao salvar rascunho.' });
        }
      }
    },
    [
      ast,
      authorizeSignature,
      caseId,
      clientId,
      customVars,
      docTitle,
      draftId,
      letterheadId,
      onFeedback,
      pageConfig,
      processId,
      queryClient,
      templateId,
      visualIdentityId,
    ],
  );

  useEffect(() => {
    const timer = window.setInterval(() => {
      if (dirtyRef.current) {
        void handleSaveDraft(true);
      }
    }, 8000);
    return () => window.clearInterval(timer);
  }, [handleSaveDraft]);

  // Atalhos Ctrl+Z / Ctrl+Y / Ctrl+S
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.key.toLowerCase() === 's') {
        e.preventDefault();
        void handleSaveDraft(false);
      } else if (e.ctrlKey && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        if ((e.target as HTMLElement)?.tagName !== 'INPUT' && (e.target as HTMLElement)?.tagName !== 'TEXTAREA') {
          e.preventDefault();
          handleUndo();
        }
      } else if (e.ctrlKey && (e.key.toLowerCase() === 'y' || (e.shiftKey && e.key.toLowerCase() === 'z'))) {
        if ((e.target as HTMLElement)?.tagName !== 'INPUT' && (e.target as HTMLElement)?.tagName !== 'TEXTAREA') {
          e.preventDefault();
          handleRedo();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [handleRedo, handleSaveDraft, handleUndo]);

  const updateBlock = (blockId: string, updater: (b: StudioBlock) => StudioBlock) => {
    commitAst({
      ...ast,
      blocks: ast.blocks.map((b) => (b.id === blockId ? updater(b) : b)),
    });
  };

  const insertBlock = (newBlk: StudioBlock) => {
    const idx = selectedBlock ? ast.blocks.findIndex((b) => b.id === selectedBlock.id) : -1;
    const next = [...ast.blocks];
    if (idx >= 0) next.splice(idx + 1, 0, newBlk);
    else next.push(newBlk);
    commitAst({ ...ast, blocks: next });
    setSelectedBlockId(newBlk.id);
  };

  const moveBlock = (blockId: string, dir: -1 | 1) => {
    const idx = ast.blocks.findIndex((b) => b.id === blockId);
    const target = idx + dir;
    if (idx < 0 || target < 0 || target >= ast.blocks.length) return;
    const next = [...ast.blocks];
    const [removed] = next.splice(idx, 1);
    next.splice(target, 0, removed!);
    commitAst({ ...ast, blocks: next });
  };

  const removeBlock = (blockId: string) => {
    if (ast.blocks.length <= 1) return;
    commitAst({ ...ast, blocks: ast.blocks.filter((b) => b.id !== blockId) });
    if (selectedBlockId === blockId) setSelectedBlockId(null);
  };

  const handleInsertVariable = (token: string) => {
    const snippet = `{{${token}}}`;
    if (
      selectedBlock &&
      (selectedBlock.type === 'paragraph' ||
        selectedBlock.type === 'heading1' ||
        selectedBlock.type === 'heading2' ||
        selectedBlock.type === 'heading3' ||
        selectedBlock.type === 'quote_4cm')
    ) {
      const curText = selectedBlock.runs.map((r) => r.text).join('');
      const sep = curText && !curText.endsWith(' ') ? ' ' : '';
      updateBlock(selectedBlock.id, (b) => {
        if ('runs' in b) {
          const firstRun = b.runs[0] ?? { text: '' };
          return { ...b, runs: [{ ...firstRun, text: `${curText}${sep}${snippet}` }] };
        }
        return b;
      });
    } else {
      insertBlock({
        id: nextStudioBlockId('p'),
        type: 'paragraph',
        align: 'justify',
        lineHeight: pageConfig.lineHeight,
        spacingAfterPt: 6,
        runs: [{ text: snippet }],
      });
    }
  };

  const handleInsertAssetImage = (asset: StudioAssetDto) => {
    insertBlock({
      id: nextStudioBlockId('img'),
      type: 'image',
      assetId: asset.id,
      widthMm: 55,
      align: 'center',
      caption: asset.name,
    });
  };

  const handleInsertSignatureBlock = (assetId?: string | null) => {
    insertBlock({
      id: nextStudioBlockId('sig'),
      type: 'signature_block',
      signature: {
        label: 'Assinatura',
        signerName: activeIdentity?.lawyerName || '{{advogado.nome}}',
        signerRole: activeIdentity?.officeName || '{{escritorio.nome}}',
        oabOrDoc: activeIdentity?.oabDisplay || '{{advogado.oab}}',
        showWitnesses: false,
        useVisualSignatureAssetId: assetId ?? activeIdentity?.signatureAssetId ?? null,
        signatureWidthMm: 42,
        signatureOpacity: 0.95,
      },
    });
  };

  const handleReplaceAllText = () => {
    if (!findText) return;
    const escaped = findText.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(escaped, 'g');
    commitAst({
      ...ast,
      blocks: ast.blocks.map((blk) => {
        if ('runs' in blk) {
          return {
            ...blk,
            runs: blk.runs.map((r) => ({ ...r, text: r.text.replace(re, replaceText) })),
          };
        }
        if ('items' in blk) {
          return {
            ...blk,
            items: blk.items.map((runs) =>
              runs.map((r) => ({ ...r, text: r.text.replace(re, replaceText) })),
            ),
          };
        }
        if (blk.type === 'table') {
          return {
            ...blk,
            table: {
              ...blk.table,
              rows: blk.table.rows.map((row) =>
                row.map((c) => ({ ...c, text: c.text.replace(re, replaceText) })),
              ),
            },
          };
        }
        return blk;
      }),
    });
    onFeedback?.({ type: 'success', msg: `Substituições aplicadas para "${findText}".` });
  };

  const handleSaveAsModel = async () => {
    try {
      const saved = await unwrapIpc(
        window.jurisflow.studio.saveTemplateVersioned({
          id: templateId ?? undefined,
          name: docTitle || 'Modelo Personalizado',
          category: templateCategory,
          bodyTemplate: studioAstToPlainText(ast),
          richContentJson: JSON.stringify(ast),
          pageConfigJson: JSON.stringify(pageConfig),
          defaultLetterheadId: letterheadId || null,
          changeNote: 'Editado no Editor Visual do Estúdio',
        }),
      );
      setTemplateId(saved.id);
      await queryClient.invalidateQueries({ queryKey: ['studio-templates'] });
      await queryClient.invalidateQueries({ queryKey: ['document-templates'] });
      onFeedback?.({
        type: 'success',
        msg: `Modelo "${saved.name}" salvo na versão v${saved.versionNumber ?? 1}.`,
      });
    } catch (err) {
      onFeedback?.({ type: 'danger', msg: err instanceof Error ? err.message : 'Erro ao salvar modelo.' });
    }
  };

  /** Geração definitiva. Lança erro para o diálogo exibir; sucesso só após retorno real do Main. */
  const handleConfirmGenerate = async () => {
    let exportToPath: string | undefined;
    if (exportExternal) {
      const ext = outputFormat === 'docx' ? 'docx' : 'pdf';
      const picked = await unwrapIpc(window.jurisflow.system.selectSaveFile(docTitle || 'documento', ext));
      if (!picked) return null;
      exportToPath = picked;
    }

    const generated = await unwrapIpc(
      window.jurisflow.studio.generateDocument({
        templateId,
        title: docTitle || 'Documento Jurídico',
        clientId: clientId || null,
        caseId: caseId || null,
        processId: processId || null,
        visualIdentityId: visualIdentityId || null,
        letterheadId: activeLetterhead?.id ?? null,
        outputFormat,
        ast,
        pageConfig,
        customVariables: Object.fromEntries(Object.entries(customVars).filter(([, v]) => v.trim().length > 0)),
        authorizeVisualSignature: authorizeSignature,
        allowMissingFields: confirmMissingFields,
        exportToPath,
      }),
    );

    setAuthorizeSignature(false);
    setConfirmMissingFields(false);
    // Lembra apenas o que foi digitado em campos que NÃO vieram do cadastro (o filtro LGPD fica no Main).
    const toRemember = Object.fromEntries(
      Object.entries(customVars).filter(([token, v]) => v.trim().length > 0 && !(baseVars[token] ?? '').trim()),
    );
    if (Object.keys(toRemember).length > 0) {
      try {
        await unwrapIpc(window.jurisflow.explorer.rememberReviewValues(clientId || null, processId || null, toRemember));
        await queryClient.invalidateQueries({ queryKey: ['review-memory'] });
      } catch {
        /* a memória é apenas conveniência: nunca bloqueia a geração já concluída */
      }
    }
    await queryClient.invalidateQueries({ queryKey: ['generated-documents'] });
    await queryClient.invalidateQueries({ queryKey: ['documents'] });
    const lhWarning = generated.warnings.find((w) => w.code === 'LETTERHEAD_PDF_IN_WORD');
    onFeedback?.({
      type: lhWarning ? 'warning' : 'success',
      msg: `Documento "${generated.title}" (${generated.outputFormat.toUpperCase()}) salvo no cofre${
        generated.exportedPath ? ` e exportado em ${generated.exportedPath}` : ''
      }.${lhWarning ? ` Atenção: ${lhWarning.message}` : ''}`,
    });
    return { title: generated.title, outputFormat: generated.outputFormat, exportedPath: generated.exportedPath ?? null };
  };

  const handleApplyRecordUpdate = async (token: string, value: string) => {
    await unwrapIpc(
      window.jurisflow.studio.updateRecordFromReview({
        token,
        value,
        clientId: clientId || null,
        processId: processId || null,
      }),
    );
    // O valor passa a vir do cadastro; o valor manual é mantido até a próxima resolução.
    await queryClient.invalidateQueries({ queryKey: ['studio-vars'] });
    await queryClient.invalidateQueries({ queryKey: ['clients-mini'] });
    await queryClient.invalidateQueries({ queryKey: ['processes-mini'] });
  };

  const mmToPx = 2.85 * (zoomPct / 100);
  const plainTextStats = studioAstToPlainText(ast);
  const wordCount = plainTextStats.trim() ? plainTextStats.trim().split(/\s+/).length : 0;
  const estPages = Math.max(1, Math.ceil(wordCount / 360) + ast.blocks.filter((b) => b.type === 'page_break').length);
  const needsSignatureAuth = studioAstHasVisualSignature(ast);

  const toggleBlockRunProp = (prop: 'bold' | 'italic' | 'underline') => {
    if (!selectedBlock || !('runs' in selectedBlock)) return;
    updateBlock(selectedBlock.id, (b) => {
      if (!('runs' in b)) return b;
      const allSet = b.runs.length > 0 && b.runs.every((r) => Boolean(r[prop]));
      return {
        ...b,
        runs: b.runs.map((r) => ({ ...r, [prop]: !allSet })),
      };
    });
  };

  const setBlockAlign = (align: StudioBlockAlign) => {
    if (!selectedBlock) return;
    if ('runs' in selectedBlock || selectedBlock.type === 'ordered_list' || selectedBlock.type === 'bullet_list') {
      updateBlock(selectedBlock.id, (b) => ({ ...b, align } as StudioBlock));
    } else if (selectedBlock.type === 'image') {
      updateBlock(selectedBlock.id, (b) =>
        b.type === 'image' ? { ...b, align: align === 'justify' ? 'center' : align } : b,
      );
    }
  };

  const reviewSuggestions = useMemo(() => {
    const procs = (processesQuery.data ?? []).filter((p) => !clientId || p.clientId === clientId);
    const cnjs = [...new Set(procs.map((p) => p.cnjNumber).filter((v): v is string => Boolean(v)))].slice(0, 20);
    const out: Record<string, string[]> = {};
    if (cnjs.length) {
      out['processo.numero'] = cnjs;
      out['processo.cnj'] = cnjs;
    }
    const comarcas = [...new Set(procs.map((p) => p.comarca).filter((v): v is string => Boolean(v)))].slice(0, 20);
    if (comarcas.length) out['processo.comarca'] = comarcas;
    for (const [token, value] of Object.entries(reviewMemoryQuery.data ?? {})) {
      out[token] = [value, ...(out[token] ?? []).filter((v) => v !== value)];
    }
    return out;
  }, [processesQuery.data, clientId, reviewMemoryQuery.data]);

  const filteredCases = (casesQuery.data ?? []).filter((c) => !clientId || c.clientId === clientId);
  const filteredProcesses = (processesQuery.data ?? []).filter((p) => !caseId || p.caseId === caseId);

  const visibleAst = previewFilled ? previewApplied.ast : ast;

  return (
    <div className="flex flex-col border border-[var(--border-subtle)] rounded-lg overflow-hidden bg-[var(--bg-surface)]">
      {/* Barra Guiada Intuitiva de 3 Passos */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[11px]">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant={clientId ? 'success' : 'accent'}>
            1. {clientId ? 'Cliente vinculado' : 'Escolha modelo e cliente (painel direito)'}
          </Badge>
          <span className="text-[var(--text-secondary)]">→</span>
          <Badge variant="neutral">2. Edite diretamente na folha A4</Badge>
          <span className="text-[var(--text-secondary)]">→</span>
          <Badge variant={previewApplied.missingFields.length === 0 ? 'success' : 'warning'}>
            3. Revise e gere DOCX/PDF
          </Badge>
        </div>
        <Button
          size="sm"
          variant={previewFilled ? 'primary' : 'outline'}
          onClick={() => setPreviewFilled((v) => !v)}
          title="Alterna entre edição das variáveis {{campo}} e visualização preenchida com dados do cliente"
        >
          <Eye className="h-3.5 w-3.5" />
          {previewFilled ? 'Voltar ao Modo Edição' : 'Prévia Preenchida'}
        </Button>
      </div>

      {/* ZONA 1: Barra Superior de Formatação */}
      <div className="flex flex-wrap items-center gap-1 p-2 border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)]">
        <Button
          size="sm"
          variant="ghost"
          onClick={() => setLeftOpen((v) => !v)}
          title={leftOpen ? 'Recolher painel esquerdo' : 'Abrir painel esquerdo'}
        >
          {leftOpen ? <PanelLeftClose className="h-4 w-4" /> : <PanelLeftOpen className="h-4 w-4" />}
        </Button>

        <Input
          value={docTitle}
          onChange={(e) => {
            setDocTitle(e.target.value);
            dirtyRef.current = true;
          }}
          className="h-7 w-48 text-xs font-semibold"
          placeholder="Título do documento..."
        />

        <div className="h-5 w-px bg-[var(--border-subtle)] mx-1" />

        <Select
          value={pageConfig.fontFamily}
          onChange={(e) => setPageConfig({ ...pageConfig, fontFamily: e.target.value })}
          className="h-7 w-32 text-xs"
        >
          <option value="Calibri">Calibri</option>
          <option value="Arial">Arial</option>
          <option value="Times New Roman">Times New Roman</option>
          <option value="Georgia">Georgia</option>
          <option value="Segoe UI">Segoe UI</option>
        </Select>

        <Select
          value={String(pageConfig.fontSizePt)}
          onChange={(e) => setPageConfig({ ...pageConfig, fontSizePt: Number(e.target.value) })}
          className="h-7 w-16 text-xs"
        >
          {[10, 10.5, 11, 11.5, 12, 13, 14].map((sz) => (
            <option key={sz} value={sz}>
              {sz}pt
            </option>
          ))}
        </Select>

        <Button size="sm" variant="ghost" onClick={() => toggleBlockRunProp('bold')} title="Negrito">
          <Bold className="h-3.5 w-3.5" />
        </Button>
        <Button size="sm" variant="ghost" onClick={() => toggleBlockRunProp('italic')} title="Itálico">
          <Italic className="h-3.5 w-3.5" />
        </Button>
        <Button size="sm" variant="ghost" onClick={() => toggleBlockRunProp('underline')} title="Sublinhado">
          <Underline className="h-3.5 w-3.5" />
        </Button>

        {selectedBlock && 'runs' in selectedBlock && (
          <input
            type="color"
            title="Cor do texto do bloco"
            value={selectedBlock.runs[0]?.color || '#1E293B'}
            onChange={(e) => {
              const color = e.target.value;
              updateBlock(selectedBlock.id, (b) =>
                'runs' in b ? { ...b, runs: b.runs.map((r) => ({ ...r, color })) } : b,
              );
            }}
            className="h-6 w-6 rounded border border-[var(--border-subtle)] cursor-pointer"
          />
        )}

        <div className="h-5 w-px bg-[var(--border-subtle)] mx-1" />

        <Button size="sm" variant="ghost" onClick={() => setBlockAlign('left')} title="Alinhar à esquerda">
          <AlignLeft className="h-3.5 w-3.5" />
        </Button>
        <Button size="sm" variant="ghost" onClick={() => setBlockAlign('center')} title="Centralizar">
          <AlignCenter className="h-3.5 w-3.5" />
        </Button>
        <Button size="sm" variant="ghost" onClick={() => setBlockAlign('right')} title="Alinhar à direita">
          <AlignRight className="h-3.5 w-3.5" />
        </Button>
        <Button size="sm" variant="ghost" onClick={() => setBlockAlign('justify')} title="Justificar">
          <AlignJustify className="h-3.5 w-3.5" />
        </Button>

        <div className="h-5 w-px bg-[var(--border-subtle)] mx-1" />

        <Button
          size="sm"
          variant="ghost"
          onClick={() =>
            insertBlock({
              id: nextStudioBlockId('h1'),
              type: 'heading1',
              align: 'center',
              runs: [{ text: 'NOVO TÍTULO', bold: true }],
            })
          }
          title="Inserir Título (H1)"
        >
          <Heading1 className="h-3.5 w-3.5" />
        </Button>
        <Button
          size="sm"
          variant="ghost"
          onClick={() =>
            insertBlock({
              id: nextStudioBlockId('h2'),
              type: 'heading2',
              align: 'left',
              runs: [{ text: '1. SUBTÍTULO', bold: true }],
            })
          }
          title="Inserir Subtítulo (H2)"
        >
          <Heading2 className="h-3.5 w-3.5" />
        </Button>
        <Button
          size="sm"
          variant="ghost"
          onClick={() =>
            insertBlock({
              id: nextStudioBlockId('q'),
              type: 'quote_4cm',
              align: 'justify',
              indentLeftMm: 40,
              lineHeight: 1.25,
              runs: [{ text: 'Transcrição literal com recuo forense de 4 cm.', fontSizePt: 10 }],
            })
          }
          title="Inserir Citação Recuada (4 cm)"
        >
          <Quote className="h-3.5 w-3.5" />
        </Button>
        <Button
          size="sm"
          variant="ghost"
          onClick={() =>
            insertBlock({
              id: nextStudioBlockId('ol'),
              type: 'ordered_list',
              align: 'justify',
              items: [[{ text: 'Primeiro item numerado' }], [{ text: 'Segundo item numerado' }]],
            })
          }
          title="Lista Numerada"
        >
          <ListOrdered className="h-3.5 w-3.5" />
        </Button>
        <Button
          size="sm"
          variant="ghost"
          onClick={() =>
            insertBlock({
              id: nextStudioBlockId('ul'),
              type: 'bullet_list',
              align: 'justify',
              items: [[{ text: 'Item com marcador' }]],
            })
          }
          title="Lista com Marcadores"
        >
          <List className="h-3.5 w-3.5" />
        </Button>
        <Button
          size="sm"
          variant="ghost"
          onClick={() =>
            insertBlock({
              id: nextStudioBlockId('tbl'),
              type: 'table',
              table: {
                hasHeaderRow: true,
                rows: [
                  [{ text: 'Item', bold: true }, { text: 'Descrição', bold: true }, { text: 'Valor / Data', bold: true }],
                  [{ text: '01' }, { text: 'Detalhamento' }, { text: '{{data.atual}}' }],
                ],
              },
            })
          }
          title="Inserir Tabela"
        >
          <TableIcon className="h-3.5 w-3.5" />
        </Button>
        <Button
          size="sm"
          variant="ghost"
          onClick={() => insertBlock({ id: nextStudioBlockId('div'), type: 'divider', thicknessPt: 0.75 })}
          title="Linha Divisória"
        >
          <Minus className="h-3.5 w-3.5" />
        </Button>
        <Button
          size="sm"
          variant="ghost"
          onClick={() => insertBlock({ id: nextStudioBlockId('pb'), type: 'page_break' })}
          title="Quebra de Página"
        >
          <Scissors className="h-3.5 w-3.5" />
        </Button>
        <Button
          size="sm"
          variant="ghost"
          onClick={() => handleInsertSignatureBlock()}
          title="Inserir Bloco de Assinatura"
        >
          <PenTool className="h-3.5 w-3.5" />
        </Button>

        <div className="h-5 w-px bg-[var(--border-subtle)] mx-1" />

        <Button size="sm" variant="ghost" onClick={handleUndo} title="Desfazer (Ctrl+Z)">
          <Undo2 className="h-3.5 w-3.5" />
        </Button>
        <Button size="sm" variant="ghost" onClick={handleRedo} title="Refazer (Ctrl+Y)">
          <Redo2 className="h-3.5 w-3.5" />
        </Button>
        <Button
          size="sm"
          variant={showFindReplace ? 'primary' : 'ghost'}
          onClick={() => setShowFindReplace((v) => !v)}
          title="Localizar e Substituir"
        >
          <Search className="h-3.5 w-3.5" />
        </Button>

        <div className="ml-auto flex items-center gap-1.5">
          <Button size="sm" variant="outline" onClick={() => void handleSaveDraft(false)}>
            <Save className="h-3.5 w-3.5" />
            Rascunho
          </Button>
          <Button size="sm" variant="outline" onClick={() => void handleSaveAsModel()}>
            Salvar Modelo
          </Button>
          <Button size="sm" onClick={() => { setConfirmMissingFields(false); setShowReviewModal(true); }}>
            <FileDown className="h-3.5 w-3.5" />
            Revisar e Gerar
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => setRightOpen((v) => !v)}
            title={rightOpen ? 'Recolher propriedades' : 'Abrir propriedades'}
          >
            {rightOpen ? <PanelRightClose className="h-4 w-4" /> : <PanelRightOpen className="h-4 w-4" />}
          </Button>
        </div>
      </div>

      {showFindReplace && (
        <div className="flex flex-wrap items-center gap-2 px-3 py-1.5 border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-xs">
          <Input
            value={findText}
            onChange={(e) => setFindText(e.target.value)}
            placeholder="Localizar..."
            className="h-7 w-44"
          />
          <Input
            value={replaceText}
            onChange={(e) => setReplaceText(e.target.value)}
            placeholder="Substituir por..."
            className="h-7 w-44"
          />
          <Button size="sm" onClick={handleReplaceAllText}>
            Substituir Tudo
          </Button>
        </div>
      )}

      {/* ÁREA PRINCIPAL (Zonas 2, 3 e 4) */}
      <div className="flex min-h-[680px]">
        {/* ZONA 2: Painel Esquerdo Recolhível */}
        {leftOpen && (
          <div className="w-72 shrink-0 border-r border-[var(--border-subtle)] flex flex-col bg-[var(--bg-surface)]">
            <div className="grid grid-cols-5 border-b border-[var(--border-subtle)] text-[10px] font-medium">
              {(
                [
                  ['variables', 'Variáveis'],
                  ['templates', 'Modelos'],
                  ['blocks', 'Blocos'],
                  ['assets', 'Ativos'],
                  ['drafts', 'Rascunhos'],
                ] as const
              ).map(([tabKey, label]) => (
                <button
                  key={tabKey}
                  type="button"
                  onClick={() => setLeftTab(tabKey)}
                  className={`py-2 cursor-pointer ${
                    leftTab === tabKey
                      ? 'bg-[#14263D] text-white dark:bg-[#D6B47A] dark:text-[#0E1726]'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="flex-1 overflow-y-auto p-2.5 space-y-2 text-xs">
              {leftTab === 'variables' && (
                <div className="space-y-2">
                  <div className="text-[11px] text-[var(--text-secondary)]">
                    Clique em uma variável para inserir no bloco ativo:
                  </div>
                  {STUDIO_TEMPLATE_VARIABLES.map((v) => {
                    const val = resolvedVars[v.token];
                    return (
                      <button
                        key={v.token}
                        type="button"
                        onClick={() => handleInsertVariable(v.token)}
                        className="w-full text-left p-1.5 rounded border border-[var(--border-subtle)] hover:bg-[var(--bg-elevated)] cursor-pointer"
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="font-mono text-[10px] font-semibold text-blue-700 dark:text-amber-300">
                            {`{{${v.token}}}`}
                          </span>
                          <Badge variant={val ? 'success' : 'warning'}>{val ? 'OK' : 'Vazio'}</Badge>
                        </div>
                        <div className="text-[10px] text-[var(--text-secondary)] truncate">{v.label}</div>
                      </button>
                    );
                  })}
                </div>
              )}

              {leftTab === 'templates' && (
                <div className="space-y-1.5">
                  {(templatesQuery.data ?? []).map((tpl) => (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() => {
                        setTemplateId(tpl.id);
                        setTemplateCategory(tpl.category);
                        setDocTitle(tpl.name);
                        commitAst(plainTextToStudioAst(tpl.bodyTemplate));
                      }}
                      className="w-full text-left p-2 rounded border border-[var(--border-subtle)] hover:bg-[var(--bg-elevated)] cursor-pointer"
                    >
                      <div className="font-semibold truncate">{tpl.name}</div>
                      <div className="text-[10px] text-[var(--text-secondary)] truncate">
                        {tpl.description}
                      </div>
                    </button>
                  ))}
                </div>
              )}

              {leftTab === 'blocks' && (
                <div className="space-y-1.5">
                  <Button
                    size="sm"
                    variant="outline"
                    className="w-full justify-start"
                    onClick={() =>
                      insertBlock({
                        id: nextStudioBlockId('p'),
                        type: 'paragraph',
                        align: 'justify',
                        lineHeight: pageConfig.lineHeight,
                        spacingAfterPt: 6,
                        runs: [{ text: 'Novo parágrafo.' }],
                      })
                    }
                  >
                    <Plus className="h-3.5 w-3.5" /> Parágrafo Comum
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className="w-full justify-start"
                    onClick={() =>
                      insertBlock({
                        id: nextStudioBlockId('q'),
                        type: 'quote_4cm',
                        align: 'justify',
                        indentLeftMm: 40,
                        runs: [{ text: 'Citação recuada a 4 cm.' }],
                      })
                    }
                  >
                    <Quote className="h-3.5 w-3.5" /> Citação Forense (4 cm)
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className="w-full justify-start"
                    onClick={() =>
                      insertBlock({
                        id: nextStudioBlockId('tbl'),
                        type: 'table',
                        table: {
                          hasHeaderRow: true,
                          rows: [
                            [{ text: 'Coluna A', bold: true }, { text: 'Coluna B', bold: true }],
                            [{ text: 'Dado 1' }, { text: 'Dado 2' }],
                          ],
                        },
                      })
                    }
                  >
                    <TableIcon className="h-3.5 w-3.5" /> Tabela 2×2
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className="w-full justify-start"
                    onClick={() => handleInsertSignatureBlock()}
                  >
                    <PenTool className="h-3.5 w-3.5" /> Bloco de Assinatura
                  </Button>
                </div>
              )}

              {leftTab === 'assets' && (
                <div className="space-y-1.5">
                  {(assetsQuery.data ?? []).length === 0 ? (
                    <div className="text-[11px] text-[var(--text-secondary)]">
                      Nenhum ativo na galeria. Envie em Configurações → Identidade Visual.
                    </div>
                  ) : (
                    (assetsQuery.data ?? []).map((a) => (
                      <div
                        key={a.id}
                        className="p-2 rounded border border-[var(--border-subtle)] space-y-1"
                      >
                        <div className="font-semibold truncate">{a.name}</div>
                        <div className="flex gap-1">
                          {a.mimeType.startsWith('image/') && (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => handleInsertAssetImage(a)}
                            >
                              <ImageIcon className="h-3 w-3" /> Inserir Imagem
                            </Button>
                          )}
                          {a.assetKind === 'signature' && (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => handleInsertSignatureBlock(a.id)}
                            >
                              <PenTool className="h-3 w-3" /> Usar Assinatura
                            </Button>
                          )}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}

              {leftTab === 'drafts' && (
                <div className="space-y-1.5">
                  {(draftsQuery.data ?? []).map((d: DocumentDraftDto) => (
                    <div
                      key={d.id}
                      className="p-2 rounded border border-[var(--border-subtle)] space-y-1"
                    >
                      <div className="font-semibold truncate">{d.title}</div>
                      <div className="text-[10px] text-[var(--text-secondary)]">
                        {new Date(d.updatedAt).toLocaleString('pt-BR')}
                      </div>
                      <div className="flex gap-1">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setDraftId(d.id);
                            setTemplateId(d.templateId);
                            setDocTitle(d.title);
                            setClientId(d.clientId ?? '');
                            setCaseId(d.caseId ?? '');
                            setProcessId(d.processId ?? '');
                            setVisualIdentityId(d.visualIdentityId ?? '');
                            setLetterheadId(d.letterheadId ?? '');
                            setCustomVars(d.customVariables);
                            setAuthorizeSignature(d.signatureAuthorized);
                            if (d.richContentJson) {
                              try {
                                setAst(JSON.parse(d.richContentJson) as StudioDocumentAst);
                              } catch {
                                setAst(plainTextToStudioAst(d.bodyText));
                              }
                            } else {
                              setAst(plainTextToStudioAst(d.bodyText));
                            }
                            setAutosaveStatus('Rascunho recuperado');
                          }}
                        >
                          Recuperar
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={async () => {
                            await unwrapIpc(window.jurisflow.studio.deleteDraft(d.id));
                            await queryClient.invalidateQueries({ queryKey: ['studio-drafts'] });
                          }}
                        >
                          <Trash2 className="h-3 w-3 text-red-500" />
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* ZONA 3: Área Central A4 Interativa com Réguas */}
        <div className="flex-1 overflow-auto bg-[var(--bg-elevated)] p-6 flex flex-col items-center">
          {/* Régua horizontal em mm */}
          <div
            style={{ width: `${A4_WIDTH_MM * mmToPx}px` }}
            className="h-5 mb-1 bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-t flex items-end relative select-none"
          >
            {Array.from({ length: 21 }, (_, i) => i * 10).map((mm) => (
              <div
                key={mm}
                style={{ left: `${mm * mmToPx}px` }}
                className="absolute bottom-0 border-l border-slate-400/60 text-[8px] text-[var(--text-secondary)] pl-0.5 leading-none pb-0.5"
              >
                {mm}
              </div>
            ))}
          </div>

          <div className="flex items-start gap-1">
            {/* Régua vertical em mm */}
            <div
              style={{ height: `${A4_HEIGHT_MM * mmToPx}px` }}
              className="w-5 bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-l relative select-none hidden md:block"
            >
              {Array.from({ length: 29 }, (_, i) => i * 10).map((mm) => (
                <div
                  key={mm}
                  style={{ top: `${mm * mmToPx}px` }}
                  className="absolute left-0 right-0 border-t border-slate-400/60 text-[7px] text-[var(--text-secondary)] pl-0.5 leading-none"
                >
                  {mm}
                </div>
              ))}
            </div>

            {/* Folha A4 */}
            <div
              style={{
                width: `${A4_WIDTH_MM * mmToPx}px`,
                minHeight: `${A4_HEIGHT_MM * mmToPx}px`,
                fontFamily: pageConfig.fontFamily || activeIdentity?.fontFamily || 'Calibri',
              }}
              className="relative bg-white text-slate-900 shadow-xl border border-slate-300"
            >
              <LetterheadPreviewOverlay
                letterhead={activeLetterhead}
                identity={activeIdentity}
                variables={resolvedVars}
                mmToPx={mmToPx}
                authorizeVisualSignature={authorizeSignature}
                showMarginsGuide
              />

              {/* Área útil editável */}
              <div
                style={{
                  paddingTop: `${pageConfig.marginsMm.top * mmToPx}px`,
                  paddingRight: `${pageConfig.marginsMm.right * mmToPx}px`,
                  paddingBottom: `${pageConfig.marginsMm.bottom * mmToPx}px`,
                  paddingLeft: `${pageConfig.marginsMm.left * mmToPx}px`,
                }}
                className="relative z-20 space-y-2"
              >
                {visibleAst.blocks.map((blk) => {
                  const isSelected = !previewFilled && selectedBlock?.id === blk.id;
                  return (
                    <div
                      key={blk.id}
                      onClick={() => setSelectedBlockId(blk.id)}
                      className={`group relative rounded transition-colors ${
                        isSelected ? 'ring-1 ring-blue-500/80 bg-blue-50/20' : 'hover:ring-1 hover:ring-slate-300'
                      }`}
                    >
                      {isSelected && (
                        <div className="absolute -top-5 right-0 flex items-center gap-0.5 bg-slate-800 text-white rounded px-1 py-0.5 text-[10px] z-30">
                          <button type="button" onClick={() => moveBlock(blk.id, -1)} className="p-0.5 hover:text-amber-300">
                            <ArrowUp className="h-3 w-3" />
                          </button>
                          <button type="button" onClick={() => moveBlock(blk.id, 1)} className="p-0.5 hover:text-amber-300">
                            <ArrowDown className="h-3 w-3" />
                          </button>
                          <button type="button" onClick={() => removeBlock(blk.id)} className="p-0.5 hover:text-red-400">
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      )}

                      {(blk.type === 'heading1' ||
                        blk.type === 'heading2' ||
                        blk.type === 'heading3' ||
                        blk.type === 'paragraph' ||
                        blk.type === 'quote_4cm') && (
                        <textarea
                          rows={Math.max(
                            1,
                            Math.ceil(blk.runs.map((r) => r.text).join('').length / (blk.type === 'quote_4cm' ? 52 : 76)),
                          )}
                          value={blk.runs.map((r) => r.text).join('')}
                          readOnly={previewFilled}
                          onChange={(e) => {
                            if (previewFilled) return;
                            const txt = e.target.value;
                            updateBlock(blk.id, (b) => {
                              if (!('runs' in b)) return b;
                              const first = b.runs[0] ?? {};
                              return { ...b, runs: [{ ...first, text: txt }] };
                            });
                          }}
                          style={{
                            textAlign: blk.align ?? (blk.type === 'heading1' ? 'center' : 'justify'),
                            marginLeft: blk.type === 'quote_4cm' ? `${40 * mmToPx}px` : undefined,
                            width: blk.type === 'quote_4cm' ? `calc(100% - ${40 * mmToPx}px)` : '100%',
                            lineHeight: blk.lineHeight ?? pageConfig.lineHeight,
                            fontSize: `${
                              (blk.type === 'heading1'
                                ? 13
                                : blk.type === 'heading2'
                                  ? 12
                                  : blk.type === 'quote_4cm'
                                    ? 10
                                    : pageConfig.fontSizePt) *
                              (zoomPct / 100)
                            }pt`,
                            fontWeight:
                              blk.type === 'heading1' || blk.type === 'heading2' || blk.runs.every((r) => r.bold)
                                ? 700
                                : 400,
                            fontStyle: blk.runs.some((r) => r.italic) ? 'italic' : 'normal',
                            textDecoration: blk.runs.some((r) => r.underline) ? 'underline' : 'none',
                            color: blk.runs[0]?.color || activeIdentity?.textColor || '#1E293B',
                          }}
                          className="bg-transparent border-0 focus:outline-none resize-none p-0.5 leading-snug"
                        />
                      )}

                      {(blk.type === 'ordered_list' || blk.type === 'bullet_list') && (
                        <div className="pl-5 space-y-1">
                          {blk.items.map((runs, idx) => (
                            <div key={idx} className="flex items-start gap-1.5 text-[11pt]">
                              <span className="font-bold select-none">
                                {blk.type === 'ordered_list' ? `${idx + 1}.` : '•'}
                              </span>
                              <input
                                value={runs.map((r) => r.text).join('')}
                                onChange={(e) => {
                                  const nextTxt = e.target.value;
                                  updateBlock(blk.id, (b) => {
                                    if (!('items' in b)) return b;
                                    return {
                                      ...b,
                                      items: b.items.map((it, i2) =>
                                        i2 === idx ? [{ text: nextTxt }] : it,
                                      ),
                                    };
                                  });
                                }}
                                className="flex-1 bg-transparent border-0 focus:outline-none text-slate-900"
                              />
                            </div>
                          ))}
                          {isSelected && (
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() =>
                                updateBlock(blk.id, (b) =>
                                  'items' in b ? { ...b, items: [...b.items, [{ text: 'Novo item' }]] } : b,
                                )
                              }
                            >
                              + Item
                            </Button>
                          )}
                        </div>
                      )}

                      {blk.type === 'table' && (
                        <div className="space-y-1">
                          <table className="w-full border-collapse border border-slate-400 text-[9.5pt]">
                            <tbody>
                              {blk.table.rows.map((row, rIdx) => (
                                <tr key={rIdx} className={rIdx === 0 && blk.table.hasHeaderRow ? 'bg-slate-100 font-bold' : ''}>
                                  {row.map((cell, cIdx) => (
                                    <td key={cIdx} className="border border-slate-400 p-1">
                                      <input
                                        value={cell.text}
                                        onChange={(e) => {
                                          const val = e.target.value;
                                          updateBlock(blk.id, (b) => {
                                            if (b.type !== 'table') return b;
                                            return {
                                              ...b,
                                              table: {
                                                ...b.table,
                                                rows: b.table.rows.map((rw, ri) =>
                                                  ri === rIdx
                                                    ? rw.map((cl, ci) =>
                                                        ci === cIdx ? { ...cl, text: val } : cl,
                                                      )
                                                    : rw,
                                                ),
                                              },
                                            };
                                          });
                                        }}
                                        className="w-full bg-transparent focus:outline-none"
                                      />
                                    </td>
                                  ))}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                          {isSelected && (
                            <div className="flex gap-1">
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() =>
                                  updateBlock(blk.id, (b) =>
                                    b.type === 'table'
                                      ? {
                                          ...b,
                                          table: {
                                            ...b.table,
                                            rows: [
                                              ...b.table.rows,
                                              b.table.rows[0]!.map(() => ({ text: '' })),
                                            ],
                                          },
                                        }
                                      : b,
                                  )
                                }
                              >
                                + Linha
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() =>
                                  updateBlock(blk.id, (b) =>
                                    b.type === 'table'
                                      ? {
                                          ...b,
                                          table: {
                                            ...b.table,
                                            rows: b.table.rows.map((rw) => [...rw, { text: '' }]),
                                          },
                                        }
                                      : b,
                                  )
                                }
                              >
                                + Coluna
                              </Button>
                            </div>
                          )}
                        </div>
                      )}

                      {blk.type === 'image' && (
                        <VaultInlineImage
                          assetId={blk.assetId}
                          widthMm={blk.widthMm}
                          mmToPx={mmToPx}
                          caption={blk.caption}
                        />
                      )}

                      {blk.type === 'divider' && <hr className="border-slate-400 my-2" />}

                      {blk.type === 'page_break' && (
                        <div className="my-3 border-t-2 border-dashed border-blue-400 text-center text-[10px] text-blue-600 py-0.5">
                          --- Quebra de Página ---
                        </div>
                      )}

                      {blk.type === 'signature_block' && (
                        <div className="my-4 flex flex-col items-center text-center text-[10pt] space-y-1">
                          {blk.signature.useVisualSignatureAssetId && authorizeSignature && (
                            <VaultInlineImage
                              assetId={blk.signature.useVisualSignatureAssetId}
                              widthMm={blk.signature.signatureWidthMm ?? 42}
                              mmToPx={mmToPx}
                            />
                          )}
                          <div className="w-64 border-t border-slate-700 pt-1 font-semibold">
                            {blk.signature.signerName}
                          </div>
                          <div className="text-slate-600 text-[9pt]">{blk.signature.signerRole}</div>
                          {blk.signature.oabOrDoc && (
                            <div className="text-slate-600 text-[8.5pt]">{blk.signature.oabOrDoc}</div>
                          )}
                          {blk.signature.useVisualSignatureAssetId && !authorizeSignature && (
                            <div className="text-[9px] text-amber-700 bg-amber-50 px-2 py-0.5 rounded">
                              Assinatura visual vinculada — marque a autorização explícita no painel direito para incluir na geração.
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        {/* ZONA 4: Painel Direito Recolhível — Propriedades */}
        {rightOpen && (
          <div className="w-80 shrink-0 border-l border-[var(--border-subtle)] p-3 overflow-y-auto space-y-3 text-xs bg-[var(--bg-surface)]">
            <div className="font-semibold">Vínculo & Padronização</div>
            <div>
              <FieldLabel>Cliente</FieldLabel>
              <Select
                value={clientId}
                onChange={(e) => {
                  setClientId(e.target.value);
                  setCaseId('');
                  setProcessId('');
                }}
              >
                <option value="">Sem vínculo específico</option>
                {(clientsQuery.data ?? []).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.fullName}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <FieldLabel>Caso Jurídico</FieldLabel>
              <Select
                value={caseId}
                onChange={(e) => {
                  setCaseId(e.target.value);
                  setProcessId('');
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
              <FieldLabel>Processo</FieldLabel>
              <Select value={processId} onChange={(e) => setProcessId(e.target.value)}>
                <option value="">Nenhum</option>
                {filteredProcesses.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.cnjNumber || p.adminNumber || p.id}
                  </option>
                ))}
              </Select>
            </div>

            <div className="border-t border-[var(--border-subtle)] pt-2 space-y-2">
              <div>
                <FieldLabel>Identidade Visual</FieldLabel>
                <Select value={visualIdentityId} onChange={(e) => setVisualIdentityId(e.target.value)}>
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
                <Select
                  value={letterheadId}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    setLetterheadId(nextId);
                    // O texto passa a respeitar as margens do timbrado escolhido (cabeçalho/rodapé não ficam por baixo do texto).
                    const lh = (letterheadsQuery.data ?? []).find((l) => l.id === nextId);
                    if (lh) {
                      setPageConfig((prev) => ({
                        ...prev,
                        marginsMm: {
                          top: lh.margins.topMm,
                          right: lh.margins.rightMm,
                          bottom: lh.margins.bottomMm,
                          left: lh.margins.leftMm,
                        },
                      }));
                    }
                  }}
                >
                  <option value="">Padrão Automático</option>
                  {(letterheadsQuery.data ?? []).map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.name}
                    </option>
                  ))}
                </Select>
              </div>
            </div>

            <div className="border-t border-[var(--border-subtle)] pt-2 space-y-2">
              <div className="font-semibold">Margens e Página (mm)</div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <FieldLabel>Superior</FieldLabel>
                  <Input
                    type="number"
                    min={5}
                    max={80}
                    value={pageConfig.marginsMm.top}
                    onChange={(e) =>
                      setPageConfig({
                        ...pageConfig,
                        marginsMm: { ...pageConfig.marginsMm, top: Number(e.target.value) || 28 },
                      })
                    }
                  />
                </div>
                <div>
                  <FieldLabel>Inferior</FieldLabel>
                  <Input
                    type="number"
                    min={5}
                    max={80}
                    value={pageConfig.marginsMm.bottom}
                    onChange={(e) =>
                      setPageConfig({
                        ...pageConfig,
                        marginsMm: { ...pageConfig.marginsMm, bottom: Number(e.target.value) || 24 },
                      })
                    }
                  />
                </div>
                <div>
                  <FieldLabel>Esquerda</FieldLabel>
                  <Input
                    type="number"
                    min={5}
                    max={60}
                    value={pageConfig.marginsMm.left}
                    onChange={(e) =>
                      setPageConfig({
                        ...pageConfig,
                        marginsMm: { ...pageConfig.marginsMm, left: Number(e.target.value) || 25 },
                      })
                    }
                  />
                </div>
                <div>
                  <FieldLabel>Direita</FieldLabel>
                  <Input
                    type="number"
                    min={5}
                    max={60}
                    value={pageConfig.marginsMm.right}
                    onChange={(e) =>
                      setPageConfig({
                        ...pageConfig,
                        marginsMm: { ...pageConfig.marginsMm, right: Number(e.target.value) || 22 },
                      })
                    }
                  />
                </div>
              </div>
              <div>
                <FieldLabel>Entrelinha ({pageConfig.lineHeight}×)</FieldLabel>
                <Select
                  value={String(pageConfig.lineHeight)}
                  onChange={(e) => setPageConfig({ ...pageConfig, lineHeight: Number(e.target.value) })}
                >
                  <option value="1.15">Compacta (1.15)</option>
                  <option value="1.4">Forense Padrão (1.40)</option>
                  <option value="1.5">ABNT 1,5 (1.50)</option>
                  <option value="2">Dupla (2.00)</option>
                </Select>
              </div>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={pageConfig.showPageNumbers}
                  onChange={(e) => setPageConfig({ ...pageConfig, showPageNumbers: e.target.checked })}
                />
                <span>Exibir numeração de páginas</span>
              </label>
            </div>

            {needsSignatureAuth && (
              <div className="border-t border-[var(--border-subtle)] pt-2 space-y-2">
                <Alert variant="warning">
                  Este documento contém imagem de assinatura visual. Ela é meramente ilustrativa e exige autorização expressa por documento.
                </Alert>
                <label className="flex items-center gap-2 cursor-pointer font-semibold">
                  <input
                    type="checkbox"
                    checked={authorizeSignature}
                    onChange={(e) => setAuthorizeSignature(e.target.checked)}
                  />
                  <span>Autorizo aplicar assinatura visual neste documento</span>
                </label>
              </div>
            )}
          </div>
        )}
      </div>

      {/* ZONA 5: Barra Inferior */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 border-t border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[11px] text-[var(--text-secondary)]">
        <div className="flex items-center gap-3">
          <span>{autosaveStatus}</span>
          <span>•</span>
          <span>{wordCount} palavras</span>
          <span>•</span>
          <span>~{estPages} página(s)</span>
          <span>•</span>
          <Badge variant={previewApplied.missingFields.length > 0 ? 'warning' : 'success'}>
            {previewApplied.missingFields.length > 0
              ? `${previewApplied.missingFields.length} campo(s) pendente(s)`
              : 'Variáveis OK'}
          </Badge>
        </div>

        <div className="flex items-center gap-1.5">
          <Button size="sm" variant="ghost" onClick={() => setZoomPct((z) => Math.max(50, z - 10))}>
            <ZoomOut className="h-3.5 w-3.5" />
          </Button>
          <span className="w-10 text-center font-mono">{zoomPct}%</span>
          <Button size="sm" variant="ghost" onClick={() => setZoomPct((z) => Math.min(175, z + 10))}>
            <ZoomIn className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>

      {/* Revisão Pré-Geração (portal + foco preso; nunca fecha por clique ou digitação) */}
      <ReviewGenerateDialog
        open={showReviewModal}
        onClose={() => setShowReviewModal(false)}
        docTitle={docTitle}
        templateName={(templatesQuery.data ?? []).find((t) => t.id === templateId)?.name ?? 'Documento personalizado'}
        clientName={(clientsQuery.data ?? []).find((c) => c.id === clientId)?.fullName ?? null}
        processLabel={(() => {
          const p = (processesQuery.data ?? []).find((x) => x.id === processId);
          return p ? p.cnjNumber || p.adminNumber || 'Processo vinculado' : null;
        })()}
        clientId={clientId}
        processId={processId}
        usedTokens={usedVars}
        baseVariables={baseVars}
        manualValues={customVars}
        onManualValueChange={(token, value) => {
          setCustomVars((prev) => ({ ...prev, [token]: value }));
          dirtyRef.current = true;
        }}
        saveScopes={reviewSaveScopes}
        onSaveScopeChange={(token, scope) => setReviewSaveScopes((prev) => ({ ...prev, [token]: scope }))}
        suggestions={reviewSuggestions}
        remembered={reviewMemoryQuery.data ?? {}}
        outputFormat={outputFormat}
        onOutputFormatChange={setOutputFormat}
        exportExternal={exportExternal}
        onExportExternalChange={setExportExternal}
        openAfter={openAfterGenerate}
        onOpenAfterChange={setOpenAfterGenerate}
        openFolderAfter={openFolderAfterGenerate}
        onOpenFolderAfterChange={setOpenFolderAfterGenerate}
        needsSignatureAuth={needsSignatureAuth}
        authorizeSignature={authorizeSignature}
        onAuthorizeSignatureChange={setAuthorizeSignature}
        confirmOptional={confirmMissingFields}
        onConfirmOptionalChange={setConfirmMissingFields}
        previewText={previewApplied.plainText}
        onApplyRecordUpdate={handleApplyRecordUpdate}
        onGenerate={handleConfirmGenerate}
        onOpenExported={async (p) => {
          await unwrapIpc(window.jurisflow.system.openExportedDocument(p));
        }}
        onOpenFolder={async (p) => {
          await unwrapIpc(window.jurisflow.system.openFolder(p));
        }}
      />
    </div>
  );
}
