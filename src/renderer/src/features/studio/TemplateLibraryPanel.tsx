import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Archive,
  Copy,
  Eye,
  FilePlus2,
  FileUp,
  History,
  RotateCcw,
  Search,
  Star,
} from 'lucide-react';
import type { DocumentTemplateDto, TemplateCategory } from '@shared/schemas/productivity';
import { Alert, Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardHeader } from '../../components/ui/Card';
import { Input, Select } from '../../components/ui/Input';
import { unwrapIpc } from '../../lib/ipc';

export const CATEGORY_LABELS: Record<TemplateCategory, string> = {
  procuracao: 'Procurações',
  substabelecimento: 'Substabelecimentos',
  declaracao: 'Declarações',
  contrato: 'Contratos',
  honorarios: 'Honorários',
  peticao: 'Peças processuais',
  requerimento: 'Requerimentos',
  notificar: 'Notificações extrajudiciais',
  administrativo: 'Documentos administrativos',
  financeiro: 'Documentos financeiros',
  atendimento: 'Fichas de atendimento',
  relatorio: 'Relatórios',
  checklist: 'Checklists',
  termo_acordo: 'Termos e acordos',
  snippet: 'Blocos reutilizáveis',
};

export function TemplateLibraryPanel({
  onOpenInEditor,
  onFeedback,
}: {
  onOpenInEditor: (tpl: DocumentTemplateDto) => void;
  onFeedback?: (fb: { type: 'success' | 'danger'; msg: string }) => void;
}) {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<string>('all');
  const [onlyFavorites, setOnlyFavorites] = useState(false);
  const [includeArchived, setIncludeArchived] = useState(false);
  const [previewTpl, setPreviewTpl] = useState<DocumentTemplateDto | null>(null);
  const [historyTpl, setHistoryTpl] = useState<DocumentTemplateDto | null>(null);

  const templatesQuery = useQuery({
    queryKey: ['studio-templates', category, search, onlyFavorites, includeArchived],
    queryFn: () =>
      unwrapIpc(
        window.jurisflow.studio.listTemplates({
          category,
          search: search || undefined,
          onlyFavorites,
          includeArchived,
          kind: 'template',
        }),
      ),
  });

  const versionsQuery = useQuery({
    queryKey: ['studio-template-versions', historyTpl?.id],
    enabled: Boolean(historyTpl),
    queryFn: () => unwrapIpc(window.jurisflow.studio.listTemplateVersions(historyTpl!.id)),
  });

  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ['studio-templates'] });
    await queryClient.invalidateQueries({ queryKey: ['document-templates'] });
  };

  const handleToggleFavorite = async (tpl: DocumentTemplateDto) => {
    try {
      await unwrapIpc(window.jurisflow.studio.toggleTemplateFavorite(tpl.id, !tpl.isFavorite));
      await refresh();
    } catch (err) {
      onFeedback?.({ type: 'danger', msg: err instanceof Error ? err.message : 'Erro ao favoritar.' });
    }
  };

  const handleDuplicate = async (tpl: DocumentTemplateDto) => {
    try {
      const copy = await unwrapIpc(window.jurisflow.studio.duplicateTemplate(tpl.id));
      await refresh();
      onFeedback?.({ type: 'success', msg: `Cópia criada: "${copy.name}".` });
      onOpenInEditor(copy);
    } catch (err) {
      onFeedback?.({ type: 'danger', msg: err instanceof Error ? err.message : 'Erro ao duplicar.' });
    }
  };

  const handleToggleArchive = async (tpl: DocumentTemplateDto) => {
    try {
      await unwrapIpc(window.jurisflow.studio.setTemplateArchived(tpl.id, !tpl.isArchived));
      await refresh();
      onFeedback?.({
        type: 'success',
        msg: tpl.isArchived ? `Modelo "${tpl.name}" restaurado.` : `Modelo "${tpl.name}" arquivado.`,
      });
    } catch (err) {
      onFeedback?.({ type: 'danger', msg: err instanceof Error ? err.message : 'Erro ao arquivar.' });
    }
  };

  const handleImportPersonal = async () => {
    try {
      const filePath = await unwrapIpc(window.jurisflow.studio.selectStudioFile('template'));
      if (!filePath) return;
      const targetCat: TemplateCategory =
        category !== 'all' && category !== 'snippet' ? (category as TemplateCategory) : 'peticao';
      const imported = await unwrapIpc(
        window.jurisflow.studio.importPersonalTemplate({
          filePath,
          category: targetCat,
        }),
      );
      await refresh();
      onFeedback?.({ type: 'success', msg: `Modelo "${imported.name}" importado com sucesso.` });
      onOpenInEditor(imported);
    } catch (err) {
      onFeedback?.({ type: 'danger', msg: err instanceof Error ? err.message : 'Erro ao importar modelo.' });
    }
  };

  const handleRestoreVersion = async (versionId: string) => {
    if (!historyTpl) return;
    try {
      const restored = await unwrapIpc(
        window.jurisflow.studio.restoreTemplateVersion(historyTpl.id, versionId),
      );
      await refresh();
      await queryClient.invalidateQueries({ queryKey: ['studio-template-versions', historyTpl.id] });
      onFeedback?.({
        type: 'success',
        msg: `Versão restaurada em "${restored.name}" (v${restored.versionNumber ?? 1}).`,
      });
      onOpenInEditor(restored);
    } catch (err) {
      onFeedback?.({ type: 'danger', msg: err instanceof Error ? err.message : 'Erro ao restaurar versão.' });
    }
  };

  const templates = templatesQuery.data ?? [];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold">Biblioteca Jurídica de Modelos ({templates.length})</h3>
          <p className="text-xs text-[var(--text-secondary)]">
            Mais de 40 modelos nativos editáveis em 14 categorias jurídicas + seus modelos próprios com histórico de versões.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" onClick={() => void handleImportPersonal()}>
            <FileUp className="h-3.5 w-3.5" />
            Importar Modelo (.docx / .txt)
          </Button>
          <Button
            size="sm"
            onClick={() =>
              onOpenInEditor({
                id: '',
                name: 'Novo Modelo Jurídico',
                category: 'peticao',
                kind: 'template',
                legalAreaCode: '',
                description: '',
                purpose: '',
                bodyTemplate: 'TÍTULO DO DOCUMENTO\n\n{{cliente.nome}} ({{cliente.cpf}})\n\n[Inserir texto editável]\n\n{{cidade}}, {{data.extenso}}.',
                sourceFormat: 'text',
                sourceVaultPath: null,
                variables: ['cliente.nome', 'cliente.cpf', 'cidade', 'data.extenso'],
                isSystem: false,
                isActive: true,
                createdAt: new Date().toISOString(),
                updatedAt: new Date().toISOString(),
              })
            }
          >
            <FilePlus2 className="h-3.5 w-3.5" />
            Criar Novo Modelo
          </Button>
        </div>
      </div>

      {/* Filtros */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="h-3.5 w-3.5 absolute left-2.5 top-2.5 text-[var(--text-secondary)]" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por nome, finalidade ou descrição..."
            className="pl-8"
          />
        </div>
        <Select
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          className="w-56"
        >
          <option value="all">Todas as 14 categorias</option>
          {(Object.entries(CATEGORY_LABELS) as Array<[TemplateCategory, string]>)
            .filter(([k]) => k !== 'snippet')
            .map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
        </Select>
        <Button
          size="sm"
          variant={onlyFavorites ? 'primary' : 'outline'}
          onClick={() => setOnlyFavorites((v) => !v)}
        >
          <Star className="h-3.5 w-3.5" />
          Favoritos
        </Button>
        <Button
          size="sm"
          variant={includeArchived ? 'primary' : 'outline'}
          onClick={() => setIncludeArchived((v) => !v)}
        >
          <Archive className="h-3.5 w-3.5" />
          Arquivados
        </Button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
        {templates.map((tpl) => (
          <Card key={tpl.id} className="flex flex-col" data-testid="template-card">
            <CardHeader className="pb-2">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-xs font-semibold truncate" title={tpl.name}>
                    {tpl.name}
                  </div>
                  <div className="flex flex-wrap items-center gap-1 mt-1">
                    <Badge variant="neutral">{CATEGORY_LABELS[tpl.category]}</Badge>
                    <Badge variant={tpl.isSystem ? 'accent' : 'success'}>
                      {tpl.isSystem ? 'Nativo' : 'Próprio'}
                    </Badge>
                    <span className="text-[10px] text-[var(--text-secondary)]">
                      v{tpl.versionNumber ?? 1} • {new Date(tpl.updatedAt).toLocaleDateString('pt-BR')}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void handleToggleFavorite(tpl)}
                  title={tpl.isFavorite ? 'Remover dos favoritos' : 'Favoritar'}
                  className={`p-1 rounded cursor-pointer ${
                    tpl.isFavorite ? 'text-amber-500' : 'text-[var(--text-secondary)] hover:text-amber-500'
                  }`}
                >
                  <Star className="h-4 w-4" fill={tpl.isFavorite ? 'currentColor' : 'none'} />
                </button>
              </div>
            </CardHeader>
            <CardContent className="flex-1 flex flex-col justify-between gap-3 text-xs">
              <div className="space-y-1">
                <p className="text-[var(--text-secondary)] line-clamp-2">{tpl.description}</p>
                {tpl.purpose && (
                  <p className="text-[11px] text-[var(--text-secondary)] italic">
                    Finalidade: {tpl.purpose}
                  </p>
                )}
                <div className="text-[10px] text-[var(--text-secondary)]">
                  Campos dinâmicos: {tpl.variables.length}
                </div>
              </div>
              <div className="flex flex-wrap gap-1 pt-2 border-t border-[var(--border-subtle)]">
                <Button size="sm" onClick={() => onOpenInEditor(tpl)}>
                  Abrir no Editor
                </Button>
                <Button size="sm" variant="outline" onClick={() => setPreviewTpl(tpl)} title="Visualizar">
                  <Eye className="h-3.5 w-3.5" />
                </Button>
                <Button size="sm" variant="outline" onClick={() => void handleDuplicate(tpl)} title="Duplicar">
                  <Copy className="h-3.5 w-3.5" />
                </Button>
                <Button size="sm" variant="outline" onClick={() => setHistoryTpl(tpl)} title="Histórico de Versões">
                  <History className="h-3.5 w-3.5" />
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => void handleToggleArchive(tpl)}
                  title={tpl.isArchived ? 'Desarquivar' : 'Arquivar'}
                >
                  <Archive className="h-3.5 w-3.5" />
                </Button>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Modal Preview */}
      {previewTpl && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <Card className="max-w-2xl w-full max-h-[85vh] flex flex-col">
            <CardHeader className="flex items-center justify-between">
              <div>
                <div className="text-sm font-semibold">{previewTpl.name}</div>
                <div className="text-xs text-[var(--text-secondary)]">{previewTpl.description}</div>
              </div>
              <Button size="sm" variant="outline" onClick={() => setPreviewTpl(null)}>
                Fechar
              </Button>
            </CardHeader>
            <CardContent className="overflow-y-auto space-y-3 text-xs">
              <div className="flex flex-wrap gap-1">
                {previewTpl.variables.map((v) => (
                  <Badge key={v} variant="accent">{`{{${v}}}`}</Badge>
                ))}
              </div>
              <pre className="whitespace-pre-wrap font-serif bg-[var(--bg-elevated)] p-3 rounded border border-[var(--border-subtle)] leading-relaxed">
                {previewTpl.bodyTemplate}
              </pre>
              <div className="flex justify-end gap-2">
                <Button
                  size="sm"
                  onClick={() => {
                    const target = previewTpl;
                    setPreviewTpl(null);
                    onOpenInEditor(target);
                  }}
                >
                  Editar e Preencher no Estúdio
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Modal Histórico de Versões */}
      {historyTpl && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <Card className="max-w-xl w-full max-h-[80vh] flex flex-col">
            <CardHeader className="flex items-center justify-between">
              <div>
                <div className="text-sm font-semibold">Histórico de Versões — {historyTpl.name}</div>
                <div className="text-xs text-[var(--text-secondary)]">Versão atual: v{historyTpl.versionNumber ?? 1}</div>
              </div>
              <Button size="sm" variant="outline" onClick={() => setHistoryTpl(null)}>
                Fechar
              </Button>
            </CardHeader>
            <CardContent className="overflow-y-auto space-y-2 text-xs">
              {(versionsQuery.data ?? []).length === 0 ? (
                <Alert variant="info">
                  Nenhuma edição salva ainda para este modelo. A primeira alteração no Estúdio criará um snapshot automático.
                </Alert>
              ) : (
                (versionsQuery.data ?? []).map((v) => (
                  <div
                    key={v.id}
                    className="p-2.5 rounded border border-[var(--border-subtle)] flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold">
                        v{v.versionNumber} — {v.changeNote || 'Atualização'}
                      </div>
                      <div className="text-[11px] text-[var(--text-secondary)]">
                        {new Date(v.createdAt).toLocaleString('pt-BR')}
                      </div>
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => void handleRestoreVersion(v.id)}
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Restaurar
                    </Button>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
