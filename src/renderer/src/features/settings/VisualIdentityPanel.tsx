import { useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Archive,
  CheckCircle2,
  ImagePlus,
  Palette,
  PenTool,
  Plus,
  RefreshCw,
  Search,
  Star,
  Trash2,
} from 'lucide-react';
import type { StudioAssetDto, StudioAssetKind, VisualIdentityDto } from '@shared/schemas/studio';
import { Alert, Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardHeader } from '../../components/ui/Card';
import { FieldLabel, Input, Select } from '../../components/ui/Input';
import { unwrapIpc } from '../../lib/ipc';
import { invalidateAssetPreviewCache, useStudioAssetUrl } from '../studio/useAssetPreview';

const ASSET_KIND_LABELS: Record<StudioAssetKind, string> = {
  logo_primary: 'Logotipo Principal',
  logo_secondary: 'Logotipo Secundário',
  logo_transparent: 'Logo Fundo Transparente',
  watermark: 'Marca-d’água',
  signature: 'Assinatura Visual',
  initial: 'Rubrica Visual',
  letterhead_bg: 'Fundo Papel Timbrado',
  letterhead_source: 'Fonte Papel Timbrado',
  icon: 'Ícone / Selo',
  image: 'Imagem Geral',
};

function AssetThumbnail({
  assetId,
  label,
  className = 'h-12 w-24 object-contain',
}: {
  assetId: string | null | undefined;
  label: string;
  className?: string;
}) {
  const dataUrl = useStudioAssetUrl(assetId);
  if (!assetId) {
    return (
      <div className="h-12 w-24 rounded border border-dashed border-[var(--border-subtle)] flex items-center justify-center text-[10px] text-[var(--text-secondary)]">
        Sem ativo
      </div>
    );
  }
  if (!dataUrl) {
    return (
      <div className="h-12 w-24 rounded border border-[var(--border-subtle)] flex items-center justify-center text-[10px] text-[var(--text-secondary)]">
        Arquivo cofre
      </div>
    );
  }
  return <img src={dataUrl} alt={label} className={`${className} rounded border border-[var(--border-subtle)] bg-white/70 p-1`} />;
}

export function VisualIdentityPanel({
  onFeedback,
}: {
  onFeedback?: (fb: { type: 'success' | 'danger'; msg: string }) => void;
}) {
  const queryClient = useQueryClient();
  const [localMsg, setLocalMsg] = useState<{ type: 'success' | 'danger'; msg: string } | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [assetKindFilter, setAssetKindFilter] = useState<string>('all');
  const [assetSearch, setAssetSearch] = useState('');

  // Uma única exibição por mensagem: se a página-mãe exibe o retorno, o painel não repete o aviso.
  const notify = (fb: { type: 'success' | 'danger'; msg: string }) => {
    if (onFeedback) onFeedback(fb);
    else setLocalMsg(fb);
  };

  const identitiesQuery = useQuery({
    queryKey: ['studio-identities'],
    queryFn: () => unwrapIpc(window.jurisflow.studio.listIdentities()),
  });

  const assetsQuery = useQuery({
    queryKey: ['studio-assets', assetKindFilter, assetSearch],
    queryFn: () =>
      unwrapIpc(
        window.jurisflow.studio.listAssets({
          assetKind: assetKindFilter,
          search: assetSearch || undefined,
        }),
      ),
  });

  const letterheadsQuery = useQuery({
    queryKey: ['studio-letterheads'],
    queryFn: () => unwrapIpc(window.jurisflow.studio.listLetterheads()),
  });

  const identities = identitiesQuery.data ?? [];
  const activeIdentity: VisualIdentityDto | null =
    identities.find((i) => i.id === selectedId) ??
    identities.find((i) => i.isDefault) ??
    identities[0] ??
    null;

  const [draft, setDraft] = useState<Partial<VisualIdentityDto> | null>(null);
  const editing = draft && (draft.id === activeIdentity?.id || !draft.id) ? draft : activeIdentity;

  const startEdit = (identity: VisualIdentityDto) => {
    setSelectedId(identity.id);
    setDraft({ ...identity });
  };

  const handleNewIdentity = () => {
    setSelectedId(null);
    setDraft({
      name: 'Nova Identidade Visual',
      isDefault: false,
      officeName: activeIdentity?.officeName ?? '',
      lawyerName: activeIdentity?.lawyerName ?? '',
      oabDisplay: activeIdentity?.oabDisplay ?? '',
      cpfCnpj: activeIdentity?.cpfCnpj ?? '',
      address: activeIdentity?.address ?? '',
      phone: activeIdentity?.phone ?? '',
      whatsapp: activeIdentity?.whatsapp ?? '',
      email: activeIdentity?.email ?? '',
      website: '',
      socialLinks: {},
      primaryColor: '#14263D',
      secondaryColor: '#D7B57A',
      accentColor: '#1E3A5F',
      textColor: '#1E293B',
      fontFamily: 'Calibri',
      headerText: '',
      footerText: '',
      institutionalNote: '',
      defaultLetterheadId: letterheadsQuery.data?.[0]?.id ?? null,
    });
  };

  const updateField = <K extends keyof VisualIdentityDto>(key: K, value: VisualIdentityDto[K]) => {
    const base = editing ?? activeIdentity;
    if (!base) return;
    setDraft({ ...base, [key]: value });
  };

  const handleSaveIdentity = async (e: FormEvent) => {
    e.preventDefault();
    const target = editing ?? activeIdentity;
    if (!target || !target.name?.trim()) {
      notify({ type: 'danger', msg: 'Informe um nome para a identidade visual.' });
      return;
    }
    try {
      const saved = await unwrapIpc(
        window.jurisflow.studio.saveIdentity({
          ...target,
          name: target.name.trim(),
        }),
      );
      setSelectedId(saved.id);
      setDraft(saved);
      await queryClient.invalidateQueries({ queryKey: ['studio-identities'] });
      notify({
        type: 'success',
        msg: `Identidade visual "${saved.name}" salva. Documentos emitidos anteriormente foram preservados.`,
      });
    } catch (err) {
      notify({
        type: 'danger',
        msg: err instanceof Error ? err.message : 'Erro ao salvar identidade visual.',
      });
    }
  };

  const handleUploadIdentityAsset = async (
    kind: StudioAssetKind,
    fieldKey:
      | 'primaryLogoAssetId'
      | 'secondaryLogoAssetId'
      | 'transparentLogoAssetId'
      | 'watermarkAssetId'
      | 'signatureAssetId'
      | 'initialAssetId',
    replaceId?: string | null,
  ) => {
    try {
      const filePath = await unwrapIpc(window.jurisflow.studio.selectStudioFile('image_svg'));
      if (!filePath) return;
      const imported = await unwrapIpc(
        window.jurisflow.studio.importAsset({
          filePath,
          assetKind: kind,
          replaceAssetId: replaceId ?? undefined,
        }),
      );
      invalidateAssetPreviewCache(imported.id);
      updateField(fieldKey, imported.id);
      await queryClient.invalidateQueries({ queryKey: ['studio-assets'] });
      notify({
        type: 'success',
        msg: `${ASSET_KIND_LABELS[kind]} importado com segurança no cofre criptografado.`,
      });
    } catch (err) {
      notify({
        type: 'danger',
        msg: err instanceof Error ? err.message : 'Erro ao importar arquivo visual.',
      });
    }
  };

  const handleSetDefault = async (id: string) => {
    try {
      await unwrapIpc(window.jurisflow.studio.setDefaultIdentity(id));
      await queryClient.invalidateQueries({ queryKey: ['studio-identities'] });
      notify({ type: 'success', msg: 'Identidade padrão atualizada para novos documentos.' });
    } catch (err) {
      notify({
        type: 'danger',
        msg: err instanceof Error ? err.message : 'Erro ao definir identidade padrão.',
      });
    }
  };

  const handleDeleteIdentity = async (id: string) => {
    try {
      await unwrapIpc(window.jurisflow.studio.deleteIdentity(id));
      setDraft(null);
      setSelectedId(null);
      await queryClient.invalidateQueries({ queryKey: ['studio-identities'] });
      notify({ type: 'success', msg: 'Identidade visual removida.' });
    } catch (err) {
      notify({
        type: 'danger',
        msg: err instanceof Error ? err.message : 'Erro ao excluir identidade visual.',
      });
    }
  };

  const handleArchiveAsset = async (asset: StudioAssetDto) => {
    try {
      await unwrapIpc(window.jurisflow.studio.archiveAsset(asset.id, true));
      invalidateAssetPreviewCache(asset.id);
      await queryClient.invalidateQueries({ queryKey: ['studio-assets'] });
      notify({ type: 'success', msg: `Ativo "${asset.name}" arquivado.` });
    } catch (err) {
      notify({
        type: 'danger',
        msg: err instanceof Error ? err.message : 'Erro ao arquivar ativo.',
      });
    }
  };

  const handleReplaceAssetInGallery = async (asset: StudioAssetDto) => {
    try {
      const filePath = await unwrapIpc(window.jurisflow.studio.selectStudioFile('image_svg'));
      if (!filePath) return;
      const updated = await unwrapIpc(
        window.jurisflow.studio.importAsset({
          filePath,
          assetKind: asset.assetKind,
          name: asset.name,
          replaceAssetId: asset.id,
        }),
      );
      invalidateAssetPreviewCache(updated.id);
      await queryClient.invalidateQueries({ queryKey: ['studio-assets'] });
      notify({ type: 'success', msg: `Ativo "${updated.name}" atualizado sem afetar PDFs antigos.` });
    } catch (err) {
      notify({
        type: 'danger',
        msg: err instanceof Error ? err.message : 'Erro ao substituir ativo.',
      });
    }
  };

  return (
    <div className="space-y-4">
      {localMsg && (
        <Alert variant={localMsg.type === 'success' ? 'success' : 'danger'}>{localMsg.msg}</Alert>
      )}

      <Alert variant="info">
        Cada Identidade Visual é salva separadamente com logotipos, marca-d’água, assinatura visual, cores e tipografia criptografados no cofre. Alterar uma identidade nunca modifica documentos já emitidos anteriormente.
      </Alert>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Lista de Identidades */}
        <Card className="lg:col-span-4">
          <CardHeader className="flex items-center justify-between">
            <span className="text-sm font-semibold">Perfis de Identidade Visual</span>
            <Button size="sm" onClick={handleNewIdentity}>
              <Plus className="h-3.5 w-3.5" />
              Novo Perfil
            </Button>
          </CardHeader>
          <CardContent className="space-y-2">
            {identities.map((item) => {
              const isSelected = editing?.id === item.id;
              return (
                <div
                  key={item.id}
                  onClick={() => startEdit(item)}
                  className={`p-2.5 rounded-md border cursor-pointer transition-colors ${
                    isSelected
                      ? 'border-[#14263D] bg-[#14263D]/5 dark:border-[#D6B47A] dark:bg-[#D6B47A]/10'
                      : 'border-[var(--border-subtle)] hover:bg-[var(--bg-elevated)]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold truncate">{item.name}</div>
                      <div className="text-[11px] text-[var(--text-secondary)] truncate">
                        {item.officeName || 'Sem nome de escritório'} • {item.oabDisplay || 'OAB n/d'}
                      </div>
                    </div>
                    {item.isDefault && (
                      <Badge variant="success">
                        <Star className="h-3 w-3 mr-1 inline" />
                        Padrão
                      </Badge>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 mt-2">
                    <span
                      className="h-3 w-3 rounded-full border border-black/20"
                      style={{ backgroundColor: item.primaryColor }}
                      title="Cor primária"
                    />
                    <span
                      className="h-3 w-3 rounded-full border border-black/20"
                      style={{ backgroundColor: item.secondaryColor }}
                      title="Cor secundária"
                    />
                    <span className="text-[10px] text-[var(--text-secondary)] ml-1">
                      Fonte: {item.fontFamily}
                    </span>
                    <div className="ml-auto flex gap-1">
                      {!item.isDefault && (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleSetDefault(item.id);
                          }}
                          title="Definir como padrão"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                        </Button>
                      )}
                      {identities.length > 1 && (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleDeleteIdentity(item.id);
                          }}
                          title="Excluir identidade"
                        >
                          <Trash2 className="h-3.5 w-3.5 text-red-500" />
                        </Button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </CardContent>
        </Card>

        {/* Formulário Completo */}
        <Card className="lg:col-span-8">
          <CardHeader className="flex items-center justify-between">
            <span className="text-sm font-semibold">
              {editing?.id ? `Editando: ${editing.name}` : 'Nova Identidade Visual do Escritório'}
            </span>
            {editing?.id && !editing.isDefault && (
              <Button size="sm" variant="outline" onClick={() => void handleSetDefault(editing.id!)}>
                Definir como Padrão
              </Button>
            )}
          </CardHeader>
          <CardContent>
            {editing && (
              <form onSubmit={(e) => void handleSaveIdentity(e)} className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div>
                    <FieldLabel required>Nome deste perfil de identidade</FieldLabel>
                    <Input
                      value={editing.name ?? ''}
                      onChange={(e) => updateField('name', e.target.value)}
                      placeholder="Ex.: Padrão Contencioso / Consultivo"
                    />
                  </div>
                  <div>
                    <FieldLabel>Papel timbrado padrão associado</FieldLabel>
                    <Select
                      value={editing.defaultLetterheadId ?? ''}
                      onChange={(e) => updateField('defaultLetterheadId', e.target.value || null)}
                    >
                      <option value="">Selecionar automaticamente</option>
                      {(letterheadsQuery.data ?? []).map((lh) => (
                        <option key={lh.id} value={lh.id}>
                          {lh.name}
                        </option>
                      ))}
                    </Select>
                  </div>
                  <div>
                    <FieldLabel>Nome do escritório</FieldLabel>
                    <Input
                      value={editing.officeName ?? ''}
                      onChange={(e) => updateField('officeName', e.target.value)}
                    />
                  </div>
                  <div>
                    <FieldLabel>Nome do(a) advogado(a)</FieldLabel>
                    <Input
                      value={editing.lawyerName ?? ''}
                      onChange={(e) => updateField('lawyerName', e.target.value)}
                    />
                  </div>
                  <div>
                    <FieldLabel>Número da OAB (ex.: OAB/MA 12.345)</FieldLabel>
                    <Input
                      value={editing.oabDisplay ?? ''}
                      onChange={(e) => updateField('oabDisplay', e.target.value)}
                    />
                  </div>
                  <div>
                    <FieldLabel>CPF ou CNPJ</FieldLabel>
                    <Input
                      value={editing.cpfCnpj ?? ''}
                      onChange={(e) => updateField('cpfCnpj', e.target.value)}
                    />
                  </div>
                  <div className="md:col-span-2">
                    <FieldLabel>Endereço profissional</FieldLabel>
                    <Input
                      value={editing.address ?? ''}
                      onChange={(e) => updateField('address', e.target.value)}
                    />
                  </div>
                  <div>
                    <FieldLabel>Telefone</FieldLabel>
                    <Input
                      value={editing.phone ?? ''}
                      onChange={(e) => updateField('phone', e.target.value)}
                    />
                  </div>
                  <div>
                    <FieldLabel>WhatsApp</FieldLabel>
                    <Input
                      value={editing.whatsapp ?? ''}
                      onChange={(e) => updateField('whatsapp', e.target.value)}
                    />
                  </div>
                  <div>
                    <FieldLabel>E-mail</FieldLabel>
                    <Input
                      value={editing.email ?? ''}
                      onChange={(e) => updateField('email', e.target.value)}
                    />
                  </div>
                  <div>
                    <FieldLabel>Site institucional</FieldLabel>
                    <Input
                      value={editing.website ?? ''}
                      onChange={(e) => updateField('website', e.target.value)}
                    />
                  </div>
                  <div>
                    <FieldLabel>Redes sociais (Instagram / LinkedIn)</FieldLabel>
                    <Input
                      value={editing.socialLinks?.instagram ?? ''}
                      onChange={(e) =>
                        updateField('socialLinks', {
                          ...(editing.socialLinks ?? {}),
                          instagram: e.target.value,
                        })
                      }
                      placeholder="@escritorio • linkedin.com/in/..."
                    />
                  </div>
                  <div>
                    <FieldLabel>Tipografia padrão</FieldLabel>
                    <Select
                      value={editing.fontFamily ?? 'Calibri'}
                      onChange={(e) => updateField('fontFamily', e.target.value)}
                    >
                      <option value="Calibri">Calibri (Moderna Jurídica)</option>
                      <option value="Arial">Arial (Limpa / Universal)</option>
                      <option value="Times New Roman">Times New Roman (Clássica Forense)</option>
                      <option value="Georgia">Georgia (Editorial)</option>
                      <option value="Segoe UI">Segoe UI (Executiva Windows)</option>
                    </Select>
                  </div>
                </div>

                {/* Paleta de Cores */}
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3 pt-1">
                  <div>
                    <FieldLabel>Cor Primária</FieldLabel>
                    <div className="flex items-center gap-2">
                      <input
                        type="color"
                        value={editing.primaryColor ?? '#14263D'}
                        onChange={(e) => updateField('primaryColor', e.target.value)}
                        className="h-8 w-10 rounded border border-[var(--border-subtle)] cursor-pointer"
                      />
                      <span className="text-xs font-mono">{editing.primaryColor}</span>
                    </div>
                  </div>
                  <div>
                    <FieldLabel>Cor Secundária</FieldLabel>
                    <div className="flex items-center gap-2">
                      <input
                        type="color"
                        value={editing.secondaryColor ?? '#D7B57A'}
                        onChange={(e) => updateField('secondaryColor', e.target.value)}
                        className="h-8 w-10 rounded border border-[var(--border-subtle)] cursor-pointer"
                      />
                      <span className="text-xs font-mono">{editing.secondaryColor}</span>
                    </div>
                  </div>
                  <div>
                    <FieldLabel>Cor de Destaque</FieldLabel>
                    <div className="flex items-center gap-2">
                      <input
                        type="color"
                        value={editing.accentColor ?? '#1E3A5F'}
                        onChange={(e) => updateField('accentColor', e.target.value)}
                        className="h-8 w-10 rounded border border-[var(--border-subtle)] cursor-pointer"
                      />
                      <span className="text-xs font-mono">{editing.accentColor}</span>
                    </div>
                  </div>
                  <div>
                    <FieldLabel>Cor do Texto</FieldLabel>
                    <div className="flex items-center gap-2">
                      <input
                        type="color"
                        value={editing.textColor ?? '#1E293B'}
                        onChange={(e) => updateField('textColor', e.target.value)}
                        className="h-8 w-10 rounded border border-[var(--border-subtle)] cursor-pointer"
                      />
                      <span className="text-xs font-mono">{editing.textColor}</span>
                    </div>
                  </div>
                </div>

                {/* Cabeçalho, Rodapé e Informações Institucionais */}
                <div className="grid grid-cols-1 gap-3">
                  <div>
                    <FieldLabel>Cabeçalho institucional</FieldLabel>
                    <Input
                      value={editing.headerText ?? ''}
                      onChange={(e) => updateField('headerText', e.target.value)}
                      placeholder="Ex.: Advocacia & Consultoria Jurídica — Atendimento com hora marcada"
                    />
                  </div>
                  <div>
                    <FieldLabel>Rodapé institucional</FieldLabel>
                    <Input
                      value={editing.footerText ?? ''}
                      onChange={(e) => updateField('footerText', e.target.value)}
                      placeholder="Endereço, telefone, e-mail e informações profissionais"
                    />
                  </div>
                  <div>
                    <FieldLabel>Informações institucionais complementares</FieldLabel>
                    <Input
                      value={editing.institutionalNote ?? ''}
                      onChange={(e) => updateField('institutionalNote', e.target.value)}
                      placeholder="Nota institucional exibida quando configurada em rodapés ou capas"
                    />
                  </div>
                </div>

                {/* Ativos Visuais da Identidade */}
                <div className="border-t border-[var(--border-subtle)] pt-3 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold flex items-center gap-1.5">
                      <Palette className="h-3.5 w-3.5" />
                      Ativos Gráficos Criptografados (PNG, JPG ou SVG sanitizado)
                    </span>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    {(
                      [
                        ['logo_primary', 'primaryLogoAssetId', 'Logotipo Principal'],
                        ['logo_secondary', 'secondaryLogoAssetId', 'Logotipo Secundário'],
                        ['logo_transparent', 'transparentLogoAssetId', 'Logo Transparente'],
                        ['watermark', 'watermarkAssetId', 'Marca-d’água'],
                        ['signature', 'signatureAssetId', 'Assinatura Visual'],
                        ['initial', 'initialAssetId', 'Rubrica Visual'],
                      ] as const
                    ).map(([kind, field, label]) => (
                      <div
                        key={field}
                        className="p-2.5 rounded border border-[var(--border-subtle)] space-y-2"
                      >
                        <div className="text-[11px] font-semibold">{label}</div>
                        <AssetThumbnail assetId={editing[field]} label={label} />
                        <div className="flex gap-1.5">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => void handleUploadIdentityAsset(kind, field)}
                          >
                            <ImagePlus className="h-3 w-3" />
                            Enviar
                          </Button>
                          {editing[field] && (
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              onClick={() => updateField(field, null)}
                            >
                              Desvincular
                            </Button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                  <Alert variant="warning">
                    <PenTool className="h-3.5 w-3.5 inline mr-1" />
                    Assinaturas e rubricas visuais são apenas representações gráficas e não substituem assinatura eletrônica qualificada (ICP-Brasil). Nunca serão inseridas automaticamente sem sua autorização expressa por documento.
                  </Alert>
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <Button type="submit" size="sm">
                    Salvar Identidade Visual
                  </Button>
                </div>
              </form>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Galeria Local de Ativos Visuais */}
      <Card>
        <CardHeader className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <span className="text-sm font-semibold">Galeria Local de Ativos Visuais</span>
            <p className="text-[11px] text-[var(--text-secondary)]">
              Todos os logotipos, papéis timbrados, marcas-d’água e assinaturas ficam armazenados de forma cifrada no cofre local.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <div className="relative">
              <Search className="h-3.5 w-3.5 absolute left-2 top-2 text-[var(--text-secondary)]" />
              <Input
                value={assetSearch}
                onChange={(e) => setAssetSearch(e.target.value)}
                placeholder="Buscar ativo..."
                className="pl-7 h-8 w-44"
              />
            </div>
            <Select
              value={assetKindFilter}
              onChange={(e) => setAssetKindFilter(e.target.value)}
              className="h-8 w-48"
            >
              <option value="all">Todos os tipos</option>
              {Object.entries(ASSET_KIND_LABELS).map(([k, lbl]) => (
                <option key={k} value={k}>
                  {lbl}
                </option>
              ))}
            </Select>
          </div>
        </CardHeader>
        <CardContent>
          {(assetsQuery.data ?? []).length === 0 ? (
            <div className="text-xs text-[var(--text-secondary)] py-4 text-center">
              Nenhum ativo visual importado nesta filtragem ainda.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {(assetsQuery.data ?? []).map((asset) => (
                <div
                  key={asset.id}
                  className="p-2.5 rounded-md border border-[var(--border-subtle)] flex flex-col gap-2"
                >
                  <div className="flex items-center justify-between gap-1">
                    <Badge variant="neutral">{ASSET_KIND_LABELS[asset.assetKind]}</Badge>
                    <span className="text-[10px] text-[var(--text-secondary)]">
                      {asset.widthPx ? `${asset.widthPx}×${asset.heightPx}` : asset.extension.toUpperCase()}
                    </span>
                  </div>
                  <AssetThumbnail assetId={asset.id} label={asset.name} className="h-16 w-full object-contain" />
                  <div className="text-xs font-medium truncate" title={asset.name}>
                    {asset.name}
                  </div>
                  <div className="flex gap-1 mt-auto">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => void handleReplaceAssetInGallery(asset)}
                      title="Substituir ativo mantendo documentos antigos intactos"
                    >
                      <RefreshCw className="h-3 w-3" />
                      Substituir
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => void handleArchiveAsset(asset)}
                      title="Arquivar ativo"
                    >
                      <Archive className="h-3 w-3" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
