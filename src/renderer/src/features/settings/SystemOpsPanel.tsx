import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  DownloadCloud,
  ExternalLink,
  FlaskConical,
  RefreshCw,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import type { SystemStatusDto, UpdateCheckResultDto } from '@shared/schemas/ipc';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardHeader } from '../../components/ui/Card';
import { unwrapIpc } from '../../lib/ipc';

export function SystemOpsPanel({
  status,
  onFeedback,
}: {
  status: SystemStatusDto;
  onFeedback: (fb: { type: 'success' | 'danger'; msg: string }) => void;
}) {
  const queryClient = useQueryClient();
  const [checkingUpdates, setCheckingUpdates] = useState(false);
  const [updateResult, setUpdateResult] = useState<UpdateCheckResultDto | null>(null);
  const [preUpdateBackupDone, setPreUpdateBackupDone] = useState(false);
  const [creatingBackup, setCreatingBackup] = useState(false);
  const [busyDemo, setBusyDemo] = useState(false);

  const demoStatusQuery = useQuery({
    queryKey: ['demo-status'],
    queryFn: () => unwrapIpc(window.jurisflow.demo.getStatus()),
  });

  const handleCheckUpdates = async () => {
    setCheckingUpdates(true);
    setPreUpdateBackupDone(false);
    try {
      const res = await unwrapIpc(window.jurisflow.system.checkUpdates());
      setUpdateResult(res);
      onFeedback({
        type: 'success',
        msg: res.updateAvailable
          ? `Nova versão disponível: v${res.latestVersion} (você está na v${res.currentVersion}).`
          : `Seu JurisFlow v${res.currentVersion} já está na versão mais recente.`,
      });
    } catch (err) {
      onFeedback({
        type: 'danger',
        msg: err instanceof Error ? err.message : 'Erro ao consultar GitHub Releases.',
      });
    } finally {
      setCheckingUpdates(false);
    }
  };

  const handleBackupAndOpenRelease = async () => {
    if (!updateResult) return;
    setCreatingBackup(true);
    try {
      const backup = await unwrapIpc(
        window.jurisflow.backup.create({ backupKind: 'pre_migration' }),
      );
      setPreUpdateBackupDone(true);
      await queryClient.invalidateQueries({ queryKey: ['backups-list'] });
      await queryClient.invalidateQueries({ queryKey: ['audit-list'] });
      await unwrapIpc(window.jurisflow.system.openExternalUrl(updateResult.releaseUrl));
      onFeedback({
        type: 'success',
        msg: `Backup pré-atualização salvo em ${backup.filePath} e página da versão aberta no navegador.`,
      });
    } catch (err) {
      onFeedback({
        type: 'danger',
        msg: err instanceof Error ? err.message : 'Falha ao gerar backup prévio obrigatório.',
      });
    } finally {
      setCreatingBackup(false);
    }
  };

  const invalidateAllOfficeQueries = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['demo-status'] }),
      queryClient.invalidateQueries({ queryKey: ['clients-list'] }),
      queryClient.invalidateQueries({ queryKey: ['cases-list'] }),
      queryClient.invalidateQueries({ queryKey: ['processes-list'] }),
      queryClient.invalidateQueries({ queryKey: ['deadlines-list'] }),
      queryClient.invalidateQueries({ queryKey: ['hearings-list'] }),
      queryClient.invalidateQueries({ queryKey: ['tasks-list'] }),
      queryClient.invalidateQueries({ queryKey: ['dashboard-summary'] }),
      queryClient.invalidateQueries({ queryKey: ['finance-summary'] }),
      queryClient.invalidateQueries({ queryKey: ['audit-list'] }),
    ]);
  };

  const handleLoadDemo = async () => {
    setBusyDemo(true);
    try {
      await unwrapIpc(window.jurisflow.demo.load());
      await invalidateAllOfficeQueries();
      onFeedback({
        type: 'success',
        msg: 'Escritório demonstrativo 100% sintético carregado com sucesso!',
      });
    } catch (err) {
      onFeedback({
        type: 'danger',
        msg: err instanceof Error ? err.message : 'Erro ao carregar Modo Demonstração.',
      });
    } finally {
      setBusyDemo(false);
    }
  };

  const handleClearDemo = async () => {
    setBusyDemo(true);
    try {
      await unwrapIpc(window.jurisflow.demo.clear());
      await invalidateAllOfficeQueries();
      onFeedback({
        type: 'success',
        msg: 'Todos os dados de demonstração foram removidos com segurança, preservando seus dados reais.',
      });
    } catch (err) {
      onFeedback({
        type: 'danger',
        msg: err instanceof Error ? err.message : 'Erro ao limpar Modo Demonstração.',
      });
    } finally {
      setBusyDemo(false);
    }
  };

  const demo = demoStatusQuery.data;

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <DownloadCloud className="h-4 w-4 text-[#D6B47A]" />
            <span className="text-sm font-semibold">
              Verificador de Atualizações (GitHub Releases — Opt-in)
            </span>
          </div>
          <Badge variant="neutral">Versão instalada: v{status.appVersion}</Badge>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-xs text-[var(--text-secondary)]">
            Nenhuma conexão externa ocorre sem sua ação explícita. Ao clicar abaixo, o JurisFlow consulta apenas os metadados oficiais de releases do repositório no GitHub e exige um backup <code className="font-mono">.jfbackup</code> antes de abrir qualquer download.
          </p>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              disabled={checkingUpdates}
              onClick={() => void handleCheckUpdates()}
            >
              <RefreshCw className={`h-3.5 w-3.5 ${checkingUpdates ? 'animate-spin' : ''}`} />
              {checkingUpdates ? 'Consultando GitHub...' : 'Verificar Atualizações Agora'}
            </Button>
          </div>

          {updateResult && (
            <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3.5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-semibold">
                  {updateResult.releaseName} (v{updateResult.latestVersion})
                </div>
                <Badge variant={updateResult.updateAvailable ? 'warning' : 'success'}>
                  {updateResult.updateAvailable ? 'Atualização Disponível' : 'Atualizado'}
                </Badge>
              </div>

              {updateResult.releaseNotes && (
                <pre className="text-[11px] whitespace-pre-wrap font-sans text-[var(--text-secondary)] max-h-40 overflow-y-auto bg-[var(--bg-surface)] rounded p-2.5 border border-[var(--border-subtle)]">
                  {updateResult.releaseNotes}
                </pre>
              )}

              {updateResult.updateAvailable && (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <Button
                    size="sm"
                    disabled={creatingBackup}
                    onClick={() => void handleBackupAndOpenRelease()}
                  >
                    <ShieldCheck className="h-3.5 w-3.5" />
                    {creatingBackup
                      ? 'Gerando Backup Obrigatório...'
                      : '1. Criar Backup Obrigatório (.jfbackup) e Abrir Release'}
                  </Button>

                  {preUpdateBackupDone && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        void unwrapIpc(
                          window.jurisflow.system.openExternalUrl(updateResult.releaseUrl),
                        )
                      }
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      Reabrir Página da Release
                    </Button>
                  )}
                </div>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <FlaskConical className="h-4 w-4 text-[#D6B47A]" />
            <span className="text-sm font-semibold">
              Modo Demonstração Sintético (1 Clique)
            </span>
          </div>
          <Badge variant={demo?.active ? 'warning' : 'neutral'}>
            {demo?.active ? 'Demonstração Ativa' : 'Inativo'}
          </Badge>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-xs text-[var(--text-secondary)]">
            Popula o sistema com um escritório fictício completo (clientes PF/PJ com CPFs/CNPJs sintéticos válidos, casos previdenciário/trabalhista/cível, processos, movimentações, prazos, audiência, atendimentos e financeiro) ideal para demonstrar o JurisFlow para sócios ou clientes. Todos os registros são rastreados em manifesto separado e removidos em 1 clique sem tocar nos seus casos reais.
          </p>

          {demo?.active ? (
            <div className="space-y-3">
              <div className="grid grid-cols-3 sm:grid-cols-5 gap-2 text-center">
                <div className="rounded border border-[var(--border-subtle)] p-2">
                  <div className="text-sm font-bold">{demo.counts.clients}</div>
                  <div className="text-[10px] text-[var(--text-secondary)]">Clientes</div>
                </div>
                <div className="rounded border border-[var(--border-subtle)] p-2">
                  <div className="text-sm font-bold">{demo.counts.cases}</div>
                  <div className="text-[10px] text-[var(--text-secondary)]">Casos</div>
                </div>
                <div className="rounded border border-[var(--border-subtle)] p-2">
                  <div className="text-sm font-bold">{demo.counts.processes}</div>
                  <div className="text-[10px] text-[var(--text-secondary)]">Processos</div>
                </div>
                <div className="rounded border border-[var(--border-subtle)] p-2">
                  <div className="text-sm font-bold">{demo.counts.deadlines}</div>
                  <div className="text-[10px] text-[var(--text-secondary)]">Prazos</div>
                </div>
                <div className="rounded border border-[var(--border-subtle)] p-2">
                  <div className="text-sm font-bold">{demo.counts.financialEntries}</div>
                  <div className="text-[10px] text-[var(--text-secondary)]">Lançamentos</div>
                </div>
              </div>

              <Button
                size="sm"
                variant="danger"
                disabled={busyDemo}
                onClick={() => void handleClearDemo()}
              >
                <Trash2 className="h-3.5 w-3.5" />
                {busyDemo ? 'Removendo...' : 'Limpar Todos os Dados de Demonstração'}
              </Button>
            </div>
          ) : (
            <Button
              size="sm"
              variant="outline"
              disabled={busyDemo}
              onClick={() => void handleLoadDemo()}
            >
              <FlaskConical className="h-3.5 w-3.5" />
              {busyDemo ? 'Carregando...' : 'Carregar Escritório Demonstrativo (1 Clique)'}
            </Button>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
