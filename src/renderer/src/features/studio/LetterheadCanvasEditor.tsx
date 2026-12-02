import { useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowDown,
  ArrowUp,
  Copy,
  FileUp,
  Grid,
  Lock,
  Plus,
  QrCode,
  Save,
  Trash2,
  Unlock,
} from 'lucide-react';
import {
  A4_HEIGHT_MM,
  A4_WIDTH_MM,
  type LetterheadElement,
  type LetterheadElementType,
} from '@shared/templates/letterheadModel';
import type { TemplateCategory } from '@shared/schemas/productivity';
import type { LetterheadTemplateDto, VisualIdentityDto } from '@shared/schemas/studio';
import { Alert, Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardHeader } from '../../components/ui/Card';
import { FieldLabel, Input, Select } from '../../components/ui/Input';
import { unwrapIpc } from '../../lib/ipc';
import { LetterheadPreviewOverlay } from './LetterheadPreviewOverlay';

const MM_TO_PX = 2.85; // Folha A4 ~598x846px visível confortavelmente no editor

const CATEGORY_OPTIONS: Array<{ value: TemplateCategory; label: string }> = [
  { value: 'procuracao', label: 'Procurações' },
  { value: 'substabelecimento', label: 'Substabelecimentos' },
  { value: 'declaracao', label: 'Declarações' },
  { value: 'contrato', label: 'Contratos' },
  { value: 'honorarios', label: 'Honorários' },
  { value: 'peticao', label: 'Peças processuais' },
  { value: 'requerimento', label: 'Requerimentos' },
  { value: 'notificar', label: 'Notificações extrajudiciais' },
  { value: 'administrativo', label: 'Documentos administrativos' },
  { value: 'financeiro', label: 'Documentos financeiros' },
  { value: 'atendimento', label: 'Fichas de atendimento' },
  { value: 'relatorio', label: 'Relatórios' },
  { value: 'checklist', label: 'Checklists' },
  { value: 'termo_acordo', label: 'Termos e acordos' },
];

export function LetterheadCanvasEditor({
  onFeedback,
}: {
  onFeedback?: (fb: { type: 'success' | 'danger'; msg: string }) => void;
}) {
  const queryClient = useQueryClient();
  const canvasRef = useRef<HTMLDivElement | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draft, setDraft] = useState<LetterheadTemplateDto | null>(null);
  const [activeLayerZone, setActiveLayerZone] = useState<'header' | 'continuation' | 'footer'>('header');
  const [selectedElId, setSelectedElId] = useState<string | null>(null);
  const [showGrid, setShowGrid] = useState(true);
  const [snapGuideX, setSnapGuideX] = useState<number | null>(null);
  const [snapGuideY, setSnapGuideY] = useState<number | null>(null);

  const letterheadsQuery = useQuery({
    queryKey: ['studio-letterheads'],
    queryFn: () => unwrapIpc(window.jurisflow.studio.listLetterheads()),
  });

  const identitiesQuery = useQuery({
    queryKey: ['studio-identities'],
    queryFn: () => unwrapIpc(window.jurisflow.studio.listIdentities()),
  });

  const assetsQuery = useQuery({
    queryKey: ['studio-assets', 'all', ''],
    queryFn: () => unwrapIpc(window.jurisflow.studio.listAssets({})),
  });

  const letterheads = letterheadsQuery.data ?? [];
  const activeIdentity: VisualIdentityDto | null =
    identitiesQuery.data?.find((i) => i.isDefault) ?? identitiesQuery.data?.[0] ?? null;

  const activeLh: LetterheadTemplateDto | null =
    draft && (!selectedId || draft.id === selectedId)
      ? draft
      : letterheads.find((l) => l.id === selectedId) ?? letterheads.find((l) => l.isDefault) ?? letterheads[0] ?? null;

  const previewVariables: Record<string, string> = {
    'escritorio.nome': activeIdentity?.officeName || 'Escritório de Advocacia',
    'advogado.nome': activeIdentity?.lawyerName || 'Advogado(a) Responsável',
    'advogado.oab': activeIdentity?.oabDisplay || 'OAB/UF 00000',
    'escritorio.endereco': activeIdentity?.address || 'Endereço profissional',
    'escritorio.telefone': activeIdentity?.whatsapp || activeIdentity?.phone || '(00) 00000-0000',
    'escritorio.email': activeIdentity?.email || 'contato@escritorio.local',
  };

  const getZoneElements = (lh: LetterheadTemplateDto): LetterheadElement[] => {
    if (activeLayerZone === 'continuation') return lh.continuationElements;
    if (activeLayerZone === 'footer') return lh.footerElements;
    return lh.elements;
  };

  const setZoneElements = (els: LetterheadElement[]) => {
    if (!activeLh) return;
    if (activeLayerZone === 'continuation') {
      setDraft({ ...activeLh, continuationElements: els });
    } else if (activeLayerZone === 'footer') {
      setDraft({ ...activeLh, footerElements: els });
    } else {
      setDraft({ ...activeLh, elements: els });
    }
  };

  const zoneElements = activeLh ? getZoneElements(activeLh) : [];
  const selectedElement = zoneElements.find((e) => e.id === selectedElId) ?? null;

  const updateSelectedElement = (patch: Partial<LetterheadElement>) => {
    if (!selectedElement) return;
    setZoneElements(zoneElements.map((e) => (e.id === selectedElement.id ? { ...e, ...patch } : e)));
  };

  const handleSelectLetterhead = (lh: LetterheadTemplateDto) => {
    setSelectedId(lh.id);
    setDraft({ ...lh });
    setSelectedElId(null);
  };

  const handleAddElement = (type: LetterheadElementType) => {
    if (!activeLh) return;
    const id = `el-${crypto.randomUUID().slice(0, 8)}`;
    const maxZ = zoneElements.reduce((m, e) => Math.max(m, e.zIndex), 1);
    const defaultY = activeLayerZone === 'footer' ? 276 : 12;

    const presets: Record<LetterheadElementType, LetterheadElement> = {
      logo: {
        id,
        type: 'logo',
        label: 'Logotipo',
        assetKind: 'primary_logo',
        xMm: 22,
        yMm: defaultY,
        widthMm: 30,
        heightMm: 14,
        zIndex: maxZ + 1,
        locked: false,
        opacity: 1,
      },
      image: {
        id,
        type: 'image',
        label: 'Imagem / Selo',
        assetKind: 'custom',
        xMm: 155,
        yMm: defaultY,
        widthMm: 28,
        heightMm: 16,
        zIndex: maxZ + 1,
        locked: false,
        opacity: 1,
      },
      text: {
        id,
        type: 'text',
        label: 'Texto Institucional',
        text: '{{escritorio.nome}}',
        xMm: 56,
        yMm: defaultY,
        widthMm: 120,
        heightMm: 8,
        zIndex: maxZ + 1,
        locked: false,
        opacity: 1,
        color: activeIdentity?.primaryColor || '#14263D',
        fontFamily: activeIdentity?.fontFamily || 'Calibri',
        fontSizePt: 11,
        fontWeight: 'bold',
        align: 'left',
      },
      line: {
        id,
        type: 'line',
        label: 'Linha Horizontal',
        xMm: 22,
        yMm: defaultY + 14,
        widthMm: 166,
        heightMm: 1,
        strokeColor: activeIdentity?.secondaryColor || '#D7B57A',
        strokeWidthPt: 1,
        zIndex: maxZ + 1,
        locked: false,
        opacity: 1,
      },
      rect: {
        id,
        type: 'rect',
        label: 'Retângulo / Moldura',
        xMm: 18,
        yMm: defaultY,
        widthMm: 174,
        heightMm: 18,
        strokeColor: activeIdentity?.primaryColor || '#14263D',
        strokeWidthPt: 0.8,
        fillColor: 'transparent',
        zIndex: 0,
        locked: false,
        opacity: 0.9,
      },
      accent_bar: {
        id,
        type: 'accent_bar',
        label: 'Faixa Colorida',
        xMm: 0,
        yMm: 0,
        widthMm: 210,
        heightMm: 5,
        fillColor: activeIdentity?.primaryColor || '#14263D',
        zIndex: 0,
        locked: false,
        opacity: 1,
      },
      circle: {
        id,
        type: 'circle',
        label: 'Círculo Decorativo',
        xMm: 175,
        yMm: defaultY,
        widthMm: 14,
        heightMm: 14,
        strokeColor: activeIdentity?.secondaryColor || '#D7B57A',
        strokeWidthPt: 1,
        fillColor: 'transparent',
        zIndex: maxZ + 1,
        locked: false,
        opacity: 0.8,
      },
      signature: {
        id,
        type: 'signature',
        label: 'Assinatura Visual (Requer autorização)',
        assetKind: 'signature',
        xMm: 80,
        yMm: 245,
        widthMm: 50,
        heightMm: 18,
        zIndex: maxZ + 1,
        locked: false,
        opacity: 0.95,
      },
      watermark: {
        id,
        type: 'watermark',
        label: 'Marca-d’água Central',
        assetKind: 'watermark',
        xMm: 55,
        yMm: 105,
        widthMm: 100,
        heightMm: 80,
        zIndex: 0,
        locked: false,
        opacity: 0.08,
      },
      qrcode: {
        id,
        type: 'qrcode',
        label: 'QR Code Institucional',
        qrContent: activeIdentity?.website || activeIdentity?.officeName || 'JurisFlow',
        color: activeIdentity?.primaryColor || '#14263D',
        xMm: 168,
        yMm: 268,
        widthMm: 18,
        heightMm: 18,
        zIndex: maxZ + 1,
        locked: false,
        opacity: 1,
      },
      contact_block: {
        id,
        type: 'contact_block',
        label: 'Bloco de Contatos',
        text: '{{escritorio.endereco}} • {{escritorio.telefone}} • {{escritorio.email}}',
        xMm: 22,
        yMm: 278,
        widthMm: 140,
        heightMm: 10,
        color: '#475569',
        fontFamily: activeIdentity?.fontFamily || 'Calibri',
        fontSizePt: 8,
        align: 'left',
        zIndex: maxZ + 1,
        locked: false,
        opacity: 1,
      },
    };

    const newEl = presets[type];
    setZoneElements([...zoneElements, newEl]);
    setSelectedElId(newEl.id);
  };

  const handleElementPointerDown = (e: React.PointerEvent, el: LetterheadElement) => {
    e.stopPropagation();
    setSelectedElId(el.id);
    if (el.locked) return;
    const startX = e.clientX;
    const startY = e.clientY;
    const origX = el.xMm;
    const origY = el.yMm;
    const baseList = zoneElements;

    const onMove = (ev: PointerEvent) => {
      const dxMm = (ev.clientX - startX) / MM_TO_PX;
      const dyMm = (ev.clientY - startY) / MM_TO_PX;
      let nextX = Math.round((origX + dxMm) * 2) / 2;
      let nextY = Math.round((origY + dyMm) * 2) / 2;

      // Snap inteligente ao centro horizontal A4 (105mm) e margens (22mm)
      const centerX = nextX + el.widthMm / 2;
      let guideX: number | null = null;
      if (Math.abs(centerX - 105) < 2) {
        nextX = 105 - el.widthMm / 2;
        guideX = 105;
      } else if (activeLh && Math.abs(nextX - activeLh.margins.leftMm) < 2) {
        nextX = activeLh.margins.leftMm;
        guideX = activeLh.margins.leftMm;
      }
      let guideY: number | null = null;
      if (activeLh && Math.abs(nextY - activeLh.margins.topMm) < 2) {
        nextY = activeLh.margins.topMm;
        guideY = activeLh.margins.topMm;
      }
      setSnapGuideX(guideX);
      setSnapGuideY(guideY);

      nextX = Math.max(0, Math.min(A4_WIDTH_MM - 2, nextX));
      nextY = Math.max(0, Math.min(A4_HEIGHT_MM - 2, nextY));
      setZoneElements(baseList.map((item) => (item.id === el.id ? { ...item, xMm: nextX, yMm: nextY } : item)));
    };

    const onUp = () => {
      setSnapGuideX(null);
      setSnapGuideY(null);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const handleResizePointerDown = (e: React.PointerEvent, el: LetterheadElement) => {
    if (el.locked) return;
    const startX = e.clientX;
    const startY = e.clientY;
    const origW = el.widthMm;
    const origH = el.heightMm;
    const baseList = zoneElements;

    const onMove = (ev: PointerEvent) => {
      const nextW = Math.max(4, Math.round((origW + (ev.clientX - startX) / MM_TO_PX) * 2) / 2);
      const nextH = Math.max(1, Math.round((origH + (ev.clientY - startY) / MM_TO_PX) * 2) / 2);
      setZoneElements(
        baseList.map((item) => (item.id === el.id ? { ...item, widthMm: nextW, heightMm: nextH } : item)),
      );
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const handleSave = async () => {
    if (!activeLh) return;
    try {
      const saved = await unwrapIpc(
        window.jurisflow.studio.saveLetterhead({
          id: activeLh.id,
          name: activeLh.name,
          styleKey: activeLh.styleKey,
          description: activeLh.description,
          isDefault: activeLh.isDefault,
          defaultForCategory: activeLh.defaultForCategory,
          margins: activeLh.margins,
          headerFirstPageOnly: activeLh.headerFirstPageOnly,
          differentContinuationHeader: activeLh.differentContinuationHeader,
          showPageNumbers: activeLh.showPageNumbers,
          backgroundAssetId: activeLh.backgroundAssetId,
          backgroundOpacity: activeLh.backgroundOpacity,
          backgroundFit: activeLh.backgroundFit,
          elements: activeLh.elements,
          continuationElements: activeLh.continuationElements,
          footerElements: activeLh.footerElements,
        }),
      );
      setSelectedId(saved.id);
      setDraft(saved);
      await queryClient.invalidateQueries({ queryKey: ['studio-letterheads'] });
      onFeedback?.({ type: 'success', msg: `Papel timbrado "${saved.name}" salvo.` });
    } catch (err) {
      onFeedback?.({ type: 'danger', msg: err instanceof Error ? err.message : 'Erro ao salvar papel timbrado.' });
    }
  };

  const handleDuplicate = async () => {
    if (!activeLh) return;
    try {
      const copy = await unwrapIpc(window.jurisflow.studio.duplicateLetterhead(activeLh.id));
      await queryClient.invalidateQueries({ queryKey: ['studio-letterheads'] });
      handleSelectLetterhead(copy);
      onFeedback?.({ type: 'success', msg: `Cópia "${copy.name}" criada.` });
    } catch (err) {
      onFeedback?.({ type: 'danger', msg: err instanceof Error ? err.message : 'Erro ao duplicar.' });
    }
  };

  const handleDelete = async () => {
    if (!activeLh || activeLh.isSystem) return;
    try {
      await unwrapIpc(window.jurisflow.studio.deleteLetterhead(activeLh.id));
      setDraft(null);
      setSelectedId(null);
      await queryClient.invalidateQueries({ queryKey: ['studio-letterheads'] });
      onFeedback?.({ type: 'success', msg: 'Papel timbrado removido.' });
    } catch (err) {
      onFeedback?.({ type: 'danger', msg: err instanceof Error ? err.message : 'Erro ao excluir.' });
    }
  };

  const handleImportCustom = async () => {
    try {
      const filePath = await unwrapIpc(window.jurisflow.studio.selectStudioFile('letterhead'));
      if (!filePath) return;
      const imported = await unwrapIpc(
        window.jurisflow.studio.importLetterhead({ filePath }),
      );
      await queryClient.invalidateQueries({ queryKey: ['studio-letterheads'] });
      await queryClient.invalidateQueries({ queryKey: ['studio-assets'] });
      handleSelectLetterhead(imported);
      onFeedback?.({
        type: 'success',
        msg: `Papel timbrado "${imported.name}" importado com preservação do arquivo original no cofre.`,
      });
    } catch (err) {
      onFeedback?.({ type: 'danger', msg: err instanceof Error ? err.message : 'Erro ao importar papel timbrado.' });
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold">Editor Visual de Papel Timbrado (A4)</h3>
          <p className="text-xs text-[var(--text-secondary)]">
            Personalize os 12 estilos editáveis ou importe seus próprios papéis timbrados (DOCX, PDF, PNG, JPG, SVG sanitizado).
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" onClick={() => void handleImportCustom()}>
            <FileUp className="h-3.5 w-3.5" />
            Importar Papel Timbrado
          </Button>
          {activeLh && (
            <>
              <Button size="sm" variant="outline" onClick={() => void handleDuplicate()}>
                <Copy className="h-3.5 w-3.5" />
                Duplicar
              </Button>
              {!activeLh.isSystem && (
                <Button size="sm" variant="outline" onClick={() => void handleDelete()}>
                  <Trash2 className="h-3.5 w-3.5 text-red-500" />
                </Button>
              )}
              <Button size="sm" onClick={() => void handleSave()}>
                <Save className="h-3.5 w-3.5" />
                Salvar Papel Timbrado
              </Button>
            </>
          )}
        </div>
      </div>

      {/* Galeria dos 12+ Papéis Timbrados */}
      <div className="flex gap-2 overflow-x-auto pb-2">
        {letterheads.map((lh) => {
          const active = activeLh?.id === lh.id;
          const accentPrimary =
            lh.elements.find((el) => el.fillColor && el.fillColor !== 'transparent')?.fillColor ||
            lh.elements.find((el) => el.color)?.color ||
            '#14263D';
          const accentSecondary =
            lh.elements.find((el) => el.strokeColor)?.strokeColor || '#D7B57A';
          return (
            <button
              key={lh.id}
              type="button"
              data-testid="letterhead-card"
              onClick={() => handleSelectLetterhead(lh)}
              className={`shrink-0 text-left px-3 py-2 rounded-md border w-48 cursor-pointer transition-colors ${
                active
                  ? 'border-[#14263D] bg-[#14263D]/5 dark:border-[#D6B47A] dark:bg-[#D6B47A]/10'
                  : 'border-[var(--border-subtle)] hover:bg-[var(--bg-elevated)]'
              }`}
            >
              <div className="flex h-1.5 w-full rounded-full overflow-hidden mb-1.5">
                <span className="flex-1" style={{ backgroundColor: accentPrimary }} />
                <span className="w-8" style={{ backgroundColor: accentSecondary }} />
              </div>
              <div className="flex items-center justify-between gap-1">
                <span className="text-xs font-semibold truncate">{lh.name}</span>
                {lh.isDefault && <Badge variant="success">Padrão</Badge>}
              </div>
              <div className="text-[10px] text-[var(--text-secondary)] truncate mt-0.5">
                {lh.description || lh.sourceFormat.toUpperCase()}
              </div>
            </button>
          );
        })}
      </div>

      {activeLh && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
          {/* Painel Esquerdo: Paleta + Camadas */}
          <Card className="xl:col-span-3">
            <CardHeader className="text-xs font-semibold">Elementos & Camadas</CardHeader>
            <CardContent className="space-y-3">
              <div className="flex gap-1">
                {(
                  [
                    ['header', '1ª Página'],
                    ['continuation', 'Seguintes'],
                    ['footer', 'Rodapé'],
                  ] as const
                ).map(([zoneKey, label]) => (
                  <button
                    key={zoneKey}
                    type="button"
                    onClick={() => {
                      setActiveLayerZone(zoneKey);
                      setSelectedElId(null);
                    }}
                    className={`flex-1 py-1 text-[11px] rounded border cursor-pointer ${
                      activeLayerZone === zoneKey
                        ? 'bg-[#14263D] text-white border-[#14263D] dark:bg-[#D6B47A] dark:text-[#0E1726]'
                        : 'border-[var(--border-subtle)]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                {(
                  [
                    ['logo', 'Logotipo'],
                    ['text', 'Texto'],
                    ['contact_block', 'Contatos'],
                    ['line', 'Linha'],
                    ['accent_bar', 'Faixa'],
                    ['rect', 'Moldura'],
                    ['circle', 'Círculo'],
                    ['watermark', 'Marca-d’água'],
                    ['qrcode', 'QR Code'],
                    ['signature', 'Assinatura'],
                  ] as Array<[LetterheadElementType, string]>
                ).map(([t, label]) => (
                  <Button
                    key={t}
                    size="sm"
                    variant="outline"
                    onClick={() => handleAddElement(t)}
                    className="justify-start text-[11px]"
                  >
                    {t === 'qrcode' ? <QrCode className="h-3 w-3" /> : <Plus className="h-3 w-3" />}
                    {label}
                  </Button>
                ))}
              </div>

              <div className="border-t border-[var(--border-subtle)] pt-2 space-y-1.5">
                <div className="text-[11px] font-semibold">Camadas nesta zona ({zoneElements.length})</div>
                {zoneElements.map((el) => (
                  <div
                    key={el.id}
                    onClick={() => setSelectedElId(el.id)}
                    className={`flex items-center justify-between gap-1 px-2 py-1 rounded border text-[11px] cursor-pointer ${
                      selectedElId === el.id
                        ? 'border-blue-600 bg-blue-50/40 dark:bg-blue-950/30'
                        : 'border-[var(--border-subtle)]'
                    }`}
                  >
                    <span className="truncate">{el.label}</span>
                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        onClick={(ev) => {
                          ev.stopPropagation();
                          setZoneElements(
                            zoneElements.map((x) =>
                              x.id === el.id ? { ...x, zIndex: x.zIndex + 1 } : x,
                            ),
                          );
                        }}
                        title="Subir camada"
                        className="p-0.5 hover:bg-black/10 rounded"
                      >
                        <ArrowUp className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={(ev) => {
                          ev.stopPropagation();
                          setZoneElements(
                            zoneElements.map((x) =>
                              x.id === el.id ? { ...x, zIndex: Math.max(-5, x.zIndex - 1) } : x,
                            ),
                          );
                        }}
                        title="Descer camada"
                        className="p-0.5 hover:bg-black/10 rounded"
                      >
                        <ArrowDown className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={(ev) => {
                          ev.stopPropagation();
                          setZoneElements(
                            zoneElements.map((x) =>
                              x.id === el.id ? { ...x, locked: !x.locked } : x,
                            ),
                          );
                        }}
                        title={el.locked ? 'Destravar' : 'Travar'}
                        className="p-0.5 hover:bg-black/10 rounded"
                      >
                        {el.locked ? <Lock className="h-3 w-3" /> : <Unlock className="h-3 w-3" />}
                      </button>
                      <button
                        type="button"
                        onClick={(ev) => {
                          ev.stopPropagation();
                          setZoneElements(zoneElements.filter((x) => x.id !== el.id));
                          if (selectedElId === el.id) setSelectedElId(null);
                        }}
                        title="Excluir elemento"
                        className="p-0.5 hover:bg-red-500/20 rounded text-red-500"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          {/* Canvas Central A4 */}
          <div className="xl:col-span-6 flex flex-col items-center gap-2">
            <div className="flex items-center justify-between w-full max-w-[605px]">
              <span className="text-[11px] text-[var(--text-secondary)]">
                Folha A4 (210 × 297 mm) • Arraste ou redimensione elementos
              </span>
              <Button
                size="sm"
                variant="outline"
                onClick={() => setShowGrid((v) => !v)}
              >
                <Grid className="h-3 w-3" />
                {showGrid ? 'Ocultar Grade' : 'Exibir Grade'}
              </Button>
            </div>
            <div className="overflow-auto max-w-full p-3 bg-[var(--bg-elevated)] rounded-lg border border-[var(--border-subtle)]">
              <div
                ref={canvasRef}
                onPointerDown={() => setSelectedElId(null)}
                style={{
                  width: `${A4_WIDTH_MM * MM_TO_PX}px`,
                  height: `${A4_HEIGHT_MM * MM_TO_PX}px`,
                  backgroundImage: showGrid
                    ? 'linear-gradient(to right, rgba(148,163,184,0.14) 1px, transparent 1px), linear-gradient(to bottom, rgba(148,163,184,0.14) 1px, transparent 1px)'
                    : undefined,
                  backgroundSize: showGrid ? `${10 * MM_TO_PX}px ${10 * MM_TO_PX}px` : undefined,
                }}
                className="relative bg-white text-slate-900 shadow-lg border border-slate-300 select-none"
              >
                <LetterheadPreviewOverlay
                  letterhead={activeLh}
                  identity={activeIdentity}
                  variables={previewVariables}
                  mmToPx={MM_TO_PX}
                  authorizeVisualSignature
                  pageKind={activeLayerZone === 'continuation' ? 'continuation' : 'first'}
                  showMarginsGuide
                  selectedElementId={selectedElId}
                  onElementPointerDown={handleElementPointerDown}
                  onResizeHandlePointerDown={handleResizePointerDown}
                />
                {snapGuideX !== null && (
                  <div
                    style={{ left: `${snapGuideX * MM_TO_PX}px` }}
                    className="absolute top-0 bottom-0 w-px bg-blue-500/80 pointer-events-none z-50"
                  />
                )}
                {snapGuideY !== null && (
                  <div
                    style={{ top: `${snapGuideY * MM_TO_PX}px` }}
                    className="absolute left-0 right-0 h-px bg-blue-500/80 pointer-events-none z-50"
                  />
                )}
              </div>
            </div>
          </div>

          {/* Painel Direito: Propriedades do Papel Timbrado e Elemento */}
          <Card className="xl:col-span-3">
            <CardHeader className="text-xs font-semibold">Propriedades</CardHeader>
            <CardContent className="space-y-3 text-xs">
              <div>
                <FieldLabel>Nome do papel timbrado</FieldLabel>
                <Input
                  value={activeLh.name}
                  onChange={(e) => setDraft({ ...activeLh, name: e.target.value })}
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <FieldLabel>Margem Sup. (mm)</FieldLabel>
                  <Input
                    type="number"
                    min={5}
                    max={80}
                    value={activeLh.margins.topMm}
                    onChange={(e) =>
                      setDraft({
                        ...activeLh,
                        margins: { ...activeLh.margins, topMm: Number(e.target.value) || 28 },
                      })
                    }
                  />
                </div>
                <div>
                  <FieldLabel>Margem Inf. (mm)</FieldLabel>
                  <Input
                    type="number"
                    min={5}
                    max={80}
                    value={activeLh.margins.bottomMm}
                    onChange={(e) =>
                      setDraft({
                        ...activeLh,
                        margins: { ...activeLh.margins, bottomMm: Number(e.target.value) || 24 },
                      })
                    }
                  />
                </div>
                <div>
                  <FieldLabel>Margem Esq. (mm)</FieldLabel>
                  <Input
                    type="number"
                    min={5}
                    max={60}
                    value={activeLh.margins.leftMm}
                    onChange={(e) =>
                      setDraft({
                        ...activeLh,
                        margins: { ...activeLh.margins, leftMm: Number(e.target.value) || 25 },
                      })
                    }
                  />
                </div>
                <div>
                  <FieldLabel>Margem Dir. (mm)</FieldLabel>
                  <Input
                    type="number"
                    min={5}
                    max={60}
                    value={activeLh.margins.rightMm}
                    onChange={(e) =>
                      setDraft({
                        ...activeLh,
                        margins: { ...activeLh.margins, rightMm: Number(e.target.value) || 22 },
                      })
                    }
                  />
                </div>
              </div>

              <div className="space-y-1.5 pt-1">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={activeLh.isDefault}
                    onChange={(e) => setDraft({ ...activeLh, isDefault: e.target.checked })}
                  />
                  <span>Definir como papel timbrado padrão geral</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={activeLh.headerFirstPageOnly}
                    onChange={(e) => setDraft({ ...activeLh, headerFirstPageOnly: e.target.checked })}
                  />
                  <span>Aplicar cabeçalho somente na 1ª página</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={activeLh.differentContinuationHeader}
                    onChange={(e) =>
                      setDraft({ ...activeLh, differentContinuationHeader: e.target.checked })
                    }
                  />
                  <span>Cabeçalho diferente nas páginas seguintes</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={activeLh.showPageNumbers}
                    onChange={(e) => setDraft({ ...activeLh, showPageNumbers: e.target.checked })}
                  />
                  <span>Exibir numeração de páginas</span>
                </label>
              </div>

              <div>
                <FieldLabel>Padrão automático para categoria</FieldLabel>
                <Select
                  value={activeLh.defaultForCategory ?? ''}
                  onChange={(e) =>
                    setDraft({
                      ...activeLh,
                      defaultForCategory: (e.target.value || null) as TemplateCategory | null,
                    })
                  }
                >
                  <option value="">Nenhuma (usar padrão geral)</option>
                  {CATEGORY_OPTIONS.map((c) => (
                    <option key={c.value} value={c.value}>
                      {c.label}
                    </option>
                  ))}
                </Select>
              </div>

              {activeLh.backgroundAssetId && (
                <div className="border-t border-[var(--border-subtle)] pt-2 space-y-2">
                  <div className="font-semibold">Fundo Importado</div>
                  <div>
                    <FieldLabel>Transparência ({Math.round(activeLh.backgroundOpacity * 100)}%)</FieldLabel>
                    <input
                      type="range"
                      min={10}
                      max={100}
                      value={Math.round(activeLh.backgroundOpacity * 100)}
                      onChange={(e) =>
                        setDraft({ ...activeLh, backgroundOpacity: Number(e.target.value) / 100 })
                      }
                      className="w-full"
                    />
                  </div>
                  <div>
                    <FieldLabel>Ajuste / Tamanho</FieldLabel>
                    <Select
                      value={activeLh.backgroundFit}
                      onChange={(e) =>
                        setDraft({
                          ...activeLh,
                          backgroundFit: e.target.value as 'cover' | 'contain' | 'header_only',
                        })
                      }
                    >
                      <option value="cover">Página inteira (Cobrir A4)</option>
                      <option value="contain">Proporcional centralizado</option>
                      <option value="header_only">Somente topo (Cabeçalho)</option>
                    </Select>
                  </div>
                </div>
              )}

              {selectedElement ? (
                <div className="border-t border-[var(--border-subtle)] pt-3 space-y-2">
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-semibold truncate">Elemento: {selectedElement.label}</span>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        const copy: LetterheadElement = {
                          ...selectedElement,
                          id: `el-${crypto.randomUUID().slice(0, 8)}`,
                          label: `${selectedElement.label} (Cópia)`,
                          xMm: Math.min(A4_WIDTH_MM - 5, selectedElement.xMm + 4),
                          yMm: Math.min(A4_HEIGHT_MM - 5, selectedElement.yMm + 4),
                          zIndex: selectedElement.zIndex + 1,
                        };
                        setZoneElements([...zoneElements, copy]);
                        setSelectedElId(copy.id);
                      }}
                    >
                      <Copy className="h-3 w-3" />
                      Duplicar
                    </Button>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <FieldLabel>X (mm)</FieldLabel>
                      <Input
                        type="number"
                        value={selectedElement.xMm}
                        onChange={(e) => updateSelectedElement({ xMm: Number(e.target.value) || 0 })}
                      />
                    </div>
                    <div>
                      <FieldLabel>Y (mm)</FieldLabel>
                      <Input
                        type="number"
                        value={selectedElement.yMm}
                        onChange={(e) => updateSelectedElement({ yMm: Number(e.target.value) || 0 })}
                      />
                    </div>
                    <div>
                      <FieldLabel>Largura (mm)</FieldLabel>
                      <Input
                        type="number"
                        min={1}
                        value={selectedElement.widthMm}
                        onChange={(e) => updateSelectedElement({ widthMm: Number(e.target.value) || 1 })}
                      />
                    </div>
                    <div>
                      <FieldLabel>Altura (mm)</FieldLabel>
                      <Input
                        type="number"
                        min={0.5}
                        value={selectedElement.heightMm}
                        onChange={(e) => updateSelectedElement({ heightMm: Number(e.target.value) || 1 })}
                      />
                    </div>
                  </div>
                  <div>
                    <FieldLabel>Opacidade ({Math.round(selectedElement.opacity * 100)}%)</FieldLabel>
                    <input
                      type="range"
                      min={5}
                      max={100}
                      value={Math.round(selectedElement.opacity * 100)}
                      onChange={(e) =>
                        updateSelectedElement({ opacity: Number(e.target.value) / 100 })
                      }
                      className="w-full"
                    />
                  </div>
                  {(selectedElement.type === 'text' || selectedElement.type === 'contact_block') && (
                    <>
                      <div>
                        <FieldLabel>Texto / Variáveis</FieldLabel>
                        <Input
                          value={selectedElement.text ?? ''}
                          onChange={(e) => updateSelectedElement({ text: e.target.value })}
                        />
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <FieldLabel>Tam. (pt)</FieldLabel>
                          <Input
                            type="number"
                            min={6}
                            max={48}
                            value={selectedElement.fontSizePt ?? 9}
                            onChange={(e) =>
                              updateSelectedElement({ fontSizePt: Number(e.target.value) || 9 })
                            }
                          />
                        </div>
                        <div>
                          <FieldLabel>Cor</FieldLabel>
                          <input
                            type="color"
                            value={selectedElement.color || '#14263D'}
                            onChange={(e) => updateSelectedElement({ color: e.target.value })}
                            className="h-8 w-full rounded border border-[var(--border-subtle)]"
                          />
                        </div>
                      </div>
                    </>
                  )}
                  {selectedElement.type === 'qrcode' && (
                    <div>
                      <FieldLabel>Conteúdo / URL do QR Code</FieldLabel>
                      <Input
                        value={selectedElement.qrContent ?? ''}
                        onChange={(e) => updateSelectedElement({ qrContent: e.target.value })}
                      />
                    </div>
                  )}
                  {(selectedElement.type === 'logo' || selectedElement.type === 'image' || selectedElement.type === 'watermark') && (
                    <div>
                      <FieldLabel>Vincular ativo da Galeria</FieldLabel>
                      <Select
                        value={selectedElement.assetId ?? ''}
                        onChange={(e) => updateSelectedElement({ assetId: e.target.value || null })}
                      >
                        <option value="">Usar automático da Identidade Visual</option>
                        {(assetsQuery.data ?? []).map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.name}
                          </option>
                        ))}
                      </Select>
                    </div>
                  )}
                  {(selectedElement.type === 'accent_bar' ||
                    selectedElement.type === 'rect' ||
                    selectedElement.type === 'circle' ||
                    selectedElement.type === 'line') && (
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <FieldLabel>Preenchimento</FieldLabel>
                        <input
                          type="color"
                          value={
                            selectedElement.fillColor && selectedElement.fillColor !== 'transparent'
                              ? selectedElement.fillColor
                              : '#14263D'
                          }
                          onChange={(e) => updateSelectedElement({ fillColor: e.target.value })}
                          className="h-8 w-full rounded border border-[var(--border-subtle)]"
                        />
                      </div>
                      <div>
                        <FieldLabel>Borda / Linha</FieldLabel>
                        <input
                          type="color"
                          value={selectedElement.strokeColor || '#D7B57A'}
                          onChange={(e) => updateSelectedElement({ strokeColor: e.target.value })}
                          className="h-8 w-full rounded border border-[var(--border-subtle)]"
                        />
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <Alert variant="info">
                  Clique em qualquer elemento na folha A4 para ajustar coordenadas exatas, opacidade, cores, texto ou camada.
                </Alert>
              )}
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
