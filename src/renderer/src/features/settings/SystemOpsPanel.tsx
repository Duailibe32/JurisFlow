import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  DownloadCloud,
  ExternalLink,
  RefreshCw,
  ShieldCheck,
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

  const handleReopenReleaseUrl = async () => {
    if (!updateResult) return;
    try {
      await unwrapIpc(window.jurisflow.system.openExternalUrl(updateResult.releaseUrl));
    } catch (err) {
      onFeedback({
        type: 'danger',
        msg: err instanceof Error ? err.message : 'Não foi possível abrir o link da versão.',
      });
    }
  };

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
                      onClick={() => void handleReopenReleaseUrl()}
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
    </div>
  );
}
