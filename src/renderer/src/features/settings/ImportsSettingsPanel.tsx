import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { FileSpreadsheet, Kanban, RotateCcw, Upload } from 'lucide-react';
import type {
  ClientsImportPreviewDto,
  TrelloPreviewDto,
} from '@shared/schemas/productivity';
import { Alert, Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardHeader } from '../../components/ui/Card';
import { FieldLabel, Select } from '../../components/ui/Input';
import { unwrapIpc } from '../../lib/ipc';

export function ImportsSettingsPanel({
  onFeedback,
}: {
  onFeedback: (fb: { type: 'success' | 'danger'; msg: string }) => void;
}) {
  const queryClient = useQueryClient();

  const [trelloPath, setTrelloPath] = useState('');
  const [trelloPreview, setTrelloPreview] = useState<TrelloPreviewDto | null>(null);

  const [clientsPath, setClientsPath] = useState('');
  const [clientsPreview, setClientsPreview] = useState<ClientsImportPreviewDto | null>(null);
  const [columnMap, setColumnMap] = useState<Record<string, string>>({});

  const batchesQuery = useQuery({
    queryKey: ['import-batches'],
    queryFn: () => unwrapIpc(window.jurisflow.importers.listBatches()),
  });

  const handleSelectTrello = async () => {
    try {
      const picked = await unwrapIpc(window.jurisflow.system.selectProductivityFile('trello'));
      if (!picked) return;
      setTrelloPath(picked);
      const preview = await unwrapIpc(
        window.jurisflow.importers.previewTrello({ filePath: picked }),
      );
      setTrelloPreview(preview);
    } catch (err) {
      onFeedback({
        type: 'danger',
        msg: err instanceof Error ? err.message : 'Erro ao ler exportação do Trello.',
      });
    }
  };

  const handleApplyTrello = async () => {
    if (!trelloPath) return;
    try {
      const batch = await unwrapIpc(
        window.jurisflow.importers.importTrello({ filePath: trelloPath }),
      );
      setTrelloPreview(null);
      setTrelloPath('');
      await queryClient.invalidateQueries({ queryKey: ['import-batches'] });
      await queryClient.invalidateQueries({ queryKey: ['kanban-boards'] });
      onFeedback({
        type: 'success',
        msg: `Trello importado: ${batch.importedCount} cartões adicionados (${batch.skippedCount} duplicados ignorados).`,
      });
    } catch (err) {
      onFeedback({
        type: 'danger',
        msg: err instanceof Error ? err.message : 'Erro ao importar Trello.',
      });
    }
  };

  const handleSelectClients = async () => {
    try {
      const picked = await unwrapIpc(window.jurisflow.system.selectProductivityFile('clients'));
      if (!picked) return;
      setClientsPath(picked);
      const preview = await unwrapIpc(
        window.jurisflow.importers.previewClients({ filePath: picked }),
      );
      setClientsPreview(preview);
      setColumnMap(preview.suggestedMap);
    } catch (err) {
      onFeedback({
        type: 'danger',
        msg: err instanceof Error ? err.message : 'Erro ao ler planilha de clientes.',
      });
    }
  };

  const handleApplyClients = async () => {
    if (!clientsPath) return;
    try {
      const batch = await unwrapIpc(
        window.jurisflow.importers.importClients({
          filePath: clientsPath,
          columnMap,
        }),
      );
      setClientsPreview(null);
      setClientsPath('');
      await queryClient.invalidateQueries({ queryKey: ['import-batches'] });
      await queryClient.invalidateQueries({ queryKey: ['clients-mini'] });
      onFeedback({
        type: 'success',
        msg: `Importação concluída: ${batch.importedCount} clientes criados (${batch.skippedCount} inválidos/duplicados ignorados).`,
      });
    } catch (err) {
      onFeedback({
        type: 'danger',
        msg: err instanceof Error ? err.message : 'Erro ao importar clientes.',
      });
    }
  };

  const handleUndo = async (batchId: string) => {
    try {
      await unwrapIpc(window.jurisflow.importers.undoBatch(batchId));
      await queryClient.invalidateQueries({ queryKey: ['import-batches'] });
      await queryClient.invalidateQueries({ queryKey: ['kanban-boards'] });
      await queryClient.invalidateQueries({ queryKey: ['clients-mini'] });
      onFeedback({
        type: 'success',
        msg: 'Lote de importação desfeito transacionalmente.',
      });
    } catch (err) {
      onFeedback({
        type: 'danger',
        msg: err instanceof Error ? err.message : 'Erro ao desfazer importação.',
      });
    }
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Card>
          <CardHeader className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <Kanban className="h-4 w-4 text-[#D6B47A]" />
              <span>Importar Quadro do Trello (JSON / CSV)</span>
            </div>
            <Button size="sm" variant="outline" onClick={() => void handleSelectTrello()}>
              <Upload className="h-3.5 w-3.5" />
              Selecionar Arquivo
            </Button>
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            {trelloPreview ? (
              <div className="space-y-2">
                <Alert variant="info">
                  Quadro: <strong>{trelloPreview.boardName}</strong> • {trelloPreview.columnsCount}{' '}
                  listas • {trelloPreview.cardsCount} cartões ({trelloPreview.duplicateCardsCount}{' '}
                  já existentes)
                </Alert>
                <div className="max-h-36 overflow-y-auto space-y-1">
                  {trelloPreview.sampleCards.map((c, idx) => (
                    <div key={idx} className="flex items-center justify-between py-0.5">
                      <span className="truncate">{c.title}</span>
                      <Badge variant={c.isDuplicate ? 'neutral' : 'accent'}>{c.listName}</Badge>
                    </div>
                  ))}
                </div>
                <Button size="sm" className="w-full" onClick={() => void handleApplyTrello()}>
                  Importar para Quadro Kanban
                </Button>
              </div>
            ) : (
              <p className="text-[var(--text-secondary)]">
                Selecione a exportação JSON ou CSV de um quadro do Trello para pré-visualizar listas,
                etiquetas e cartões com prevenção contra duplicidade e opção de desfazer.
              </p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <FileSpreadsheet className="h-4 w-4 text-[#168B76]" />
              <span>Importar Clientes (CSV / XLSX)</span>
            </div>
            <Button size="sm" variant="outline" onClick={() => void handleSelectClients()}>
              <Upload className="h-3.5 w-3.5" />
              Selecionar Planilha
            </Button>
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            {clientsPreview ? (
              <div className="space-y-2">
                <Alert variant="info">
                  Planilha {clientsPreview.sourceFormat.toUpperCase()} carregada:{' '}
                  {clientsPreview.totalRows} linha(s) identificada(s).
                </Alert>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      ['fullName', 'Nome Completo *'],
                      ['cpfCnpj', 'CPF / CNPJ'],
                      ['whatsapp', 'WhatsApp'],
                      ['phone', 'Telefone'],
                      ['email', 'E-mail'],
                      ['address', 'Endereço'],
                    ] as const
                  ).map(([key, label]) => (
                    <div key={key}>
                      <FieldLabel>{label}</FieldLabel>
                      <Select
                        value={columnMap[key] ?? ''}
                        onChange={(e) => setColumnMap({ ...columnMap, [key]: e.target.value })}
                      >
                        <option value="">(Ignorar)</option>
                        {clientsPreview.headers.map((h) => (
                          <option key={h} value={h}>
                            {h}
                          </option>
                        ))}
                      </Select>
                    </div>
                  ))}
                </div>
                <Button size="sm" className="w-full" onClick={() => void handleApplyClients()}>
                  Importar Clientes Validados
                </Button>
              </div>
            ) : (
              <p className="text-[var(--text-secondary)]">
                Suporte local a arquivos CSV e Excel (.xlsx) com mapeamento de colunas, validação
                matemática de CPF/CNPJ e bloqueio de duplicidades.
              </p>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <span className="text-sm font-semibold">Histórico de Lotes Importados & Desfazer</span>
        </CardHeader>
        <CardContent className="space-y-2">
          {(batchesQuery.data ?? []).length === 0 ? (
            <div className="text-xs text-[var(--text-secondary)] py-4 text-center">
              Nenhuma importação realizada ainda.
            </div>
          ) : (
            (batchesQuery.data ?? []).map((batch) => (
              <div
                key={batch.id}
                className="p-2.5 rounded border border-[var(--border-subtle)] flex items-center justify-between text-xs"
              >
                <div>
                  <div className="font-semibold">
                    {batch.sourceName} ({batch.sourceFormat})
                  </div>
                  <div className="text-[11px] text-[var(--text-secondary)]">
                    Importados: {batch.importedCount} • Ignorados: {batch.skippedCount} •{' '}
                    {new Date(batch.createdAt).toLocaleString('pt-BR')}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant={batch.status === 'applied' ? 'success' : 'neutral'}>
                    {batch.status === 'applied' ? 'Aplicado' : 'Desfeito'}
                  </Badge>
                  {batch.status === 'applied' && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => void handleUndo(batch.id)}
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Desfazer
                    </Button>
                  )}
                </div>
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}
