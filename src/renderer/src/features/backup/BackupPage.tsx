import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CalendarClock,
  CheckCircle2,
  FolderOpen,
  HardDriveDownload,
  Play,
  RotateCcw,
  ShieldCheck,
} from 'lucide-react';
import type { BackupDryRunResultDto, BackupRestoreResultDto } from '@shared/schemas/backup';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardHeader } from '../../components/ui/Card';
import { FieldLabel, Input, Select } from '../../components/ui/Input';
import { Alert, Badge, Switch } from '../../components/ui/Badge';
import { unwrapIpc } from '../../lib/ipc';

type BackupTab = 'backups' | 'restore';

export function BackupPage() {
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState<BackupTab>('backups');
  const [customBackupDir, setCustomBackupDir] = useState('');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'danger'; msg: string } | null>(null);
  const [creating, setCreating] = useState(false);

  // Assistente de Restauração & Validação (Dry-Run)
  const [backupFilePath, setBackupFilePath] = useState('');
  const [credentialMode, setCredentialMode] = useState<'session' | 'password' | 'recovery_key'>(
    'session',
  );
  const [secret, setSecret] = useState('');
  const [restoreTargetDir, setRestoreTargetDir] = useState('');
  const [dryRunResult, setDryRunResult] = useState<BackupDryRunResultDto | null>(null);
  const [restoreResult, setRestoreResult] = useState<BackupRestoreResultDto | null>(null);

  const backupsQuery = useQuery({
    queryKey: ['backups-list'],
    queryFn: () => unwrapIpc(window.jurisflow.backup.list()),
  });

  const officeQuery = useQuery({
    queryKey: ['office'],
    queryFn: () => unwrapIpc(window.jurisflow.office.get()),
  });

  const scheduleQuery = useQuery({
    queryKey: ['backup-schedule'],
    queryFn: () => unwrapIpc(window.jurisflow.backup.getSchedule()),
  });

  const [scheduleDraft, setScheduleDraft] = useState<{
    enabled?: boolean;
    frequency?: 'daily' | 'weekly';
    targetDir?: string;
    keepLastN?: number;
  } | null>(null);
  const [savingSchedule, setSavingSchedule] = useState(false);
  const [runningSchedule, setRunningSchedule] = useState(false);

  const schedEnabled = scheduleDraft?.enabled ?? scheduleQuery.data?.enabled ?? false;
  const schedFrequency = scheduleDraft?.frequency ?? scheduleQuery.data?.frequency ?? 'daily';
  const schedTargetDir = scheduleDraft?.targetDir ?? scheduleQuery.data?.targetDir ?? '';
  const schedKeepLastN = scheduleDraft?.keepLastN ?? scheduleQuery.data?.keepLastN ?? 7;

  const updateDraft = (patch: Partial<NonNullable<typeof scheduleDraft>>) => {
    setScheduleDraft((prev) => ({
      enabled: prev?.enabled ?? scheduleQuery.data?.enabled ?? false,
      frequency: prev?.frequency ?? scheduleQuery.data?.frequency ?? 'daily',
      targetDir: prev?.targetDir ?? scheduleQuery.data?.targetDir ?? '',
      keepLastN: prev?.keepLastN ?? scheduleQuery.data?.keepLastN ?? 7,
      ...patch,
    }));
  };

  const handleSaveSchedule = async () => {
    setFeedback(null);
    setSavingSchedule(true);
    try {
      await unwrapIpc(
        window.jurisflow.backup.saveSchedule({
          enabled: schedEnabled,
          frequency: schedFrequency,
          targetDir: schedTargetDir.trim(),
          keepLastN: schedKeepLastN,
        }),
      );
      setScheduleDraft(null);
      await queryClient.invalidateQueries({ queryKey: ['backup-schedule'] });
      setFeedback({
        type: 'success',
        msg: 'Agendamento automático e rotação de backups salvos.',
      });
    } catch (err) {
      setFeedback({
        type: 'danger',
        msg: err instanceof Error ? err.message : 'Erro ao salvar agendamento.',
      });
    } finally {
      setSavingSchedule(false);
    }
  };

  const handleRunScheduleNow = async () => {
    setFeedback(null);
    setRunningSchedule(true);
    try {
      const res = await unwrapIpc(window.jurisflow.backup.runScheduledNow());
      await queryClient.invalidateQueries({ queryKey: ['backup-schedule'] });
      await queryClient.invalidateQueries({ queryKey: ['backups-list'] });
      if (res.error) {
        setFeedback({ type: 'danger', msg: `Falha no backup automático: ${res.error}` });
      } else if (res.backup) {
        const prunedMsg =
          res.prunedFiles.length > 0
            ? ` ${res.prunedFiles.length} cópia(s) antiga(s) removida(s) pela rotação.`
            : '';
        setFeedback({
          type: 'success',
          msg: `Backup agendado gerado com sucesso (${res.backup.filePath}).${prunedMsg}`,
        });
      }
    } catch (err) {
      setFeedback({
        type: 'danger',
        msg: err instanceof Error ? err.message : 'Erro ao executar rotação de backup.',
      });
    } finally {
      setRunningSchedule(false);
    }
  };

  const handleCreateBackup = async () => {
    setFeedback(null);
    setCreating(true);
    try {
      const created = await unwrapIpc(
        window.jurisflow.backup.create({
          targetDir: customBackupDir.trim() || undefined,
          backupKind: 'manual',
        }),
      );
      await queryClient.invalidateQueries({ queryKey: ['backups-list'] });
      await queryClient.invalidateQueries({ queryKey: ['dashboard-summary'] });
      setFeedback({
        type: 'success',
        msg: `Backup criptografado criado e verificado (${Math.round(created.byteSize / 1024)} KB): ${created.filePath}`,
      });
    } catch (err) {
      setFeedback({
        type: 'danger',
        msg: err instanceof Error ? err.message : 'Erro ao criar backup.',
      });
    } finally {
      setCreating(false);
    }
  };

  const handleValidateFile = async (filePathOverride?: string) => {
    const targetFile = filePathOverride ?? backupFilePath.trim();
    if (!targetFile) return;
    setFeedback(null);
    setRestoreResult(null);
    try {
      const res = await unwrapIpc(
        window.jurisflow.backup.validate({
          backupFilePath: targetFile,
          credentialMode: filePathOverride ? 'session' : credentialMode,
          secret: filePathOverride || credentialMode === 'session' ? undefined : secret,
        }),
      );
      setBackupFilePath(targetFile);
      setDryRunResult(res);
      if (!res.valid) {
        setFeedback({ type: 'danger', msg: res.errors.join(' | ') });
      } else {
        setFeedback({
          type: 'success',
          msg: `Integridade validada (dry-run): ${res.fileCount} arquivo(s), SHA-256 verificado.`,
        });
      }
    } catch (err) {
      setFeedback({
        type: 'danger',
        msg: err instanceof Error ? err.message : 'Erro ao validar backup.',
      });
    }
  };

  const handleRestore = async () => {
    if (!backupFilePath.trim() || !restoreTargetDir.trim()) return;
    setFeedback(null);
    try {
      const res = await unwrapIpc(
        window.jurisflow.backup.restore({
          backupFilePath: backupFilePath.trim(),
          targetVaultRootPath: restoreTargetDir.trim(),
          credentialMode,
          secret: credentialMode === 'session' ? undefined : secret,
          allowNonEmptyTarget: false,
        }),
      );
      setRestoreResult(res);
      setFeedback({
        type: 'success',
        msg: `Restauração validada com sucesso em ${res.restoredPath} (${res.fileCount} arquivos, cadeia auditoria: ${res.auditChainValid ? 'íntegra' : 'inválida'}).`,
      });
    } catch (err) {
      setFeedback({
        type: 'danger',
        msg: err instanceof Error ? err.message : 'Erro ao restaurar backup.',
      });
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <HardDriveDownload className="h-5 w-5 text-[#D6B47A]" />
          <div>
            <h2 className="text-lg font-semibold">Backup Criptografado & Recuperação</h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Cópias autenticadas AES-256-GCM do SQLCipher, cofre documental e manifesto SHA-256 com restauração validada.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Button
            size="sm"
            variant={activeTab === 'backups' ? 'primary' : 'outline'}
            onClick={() => setActiveTab('backups')}
          >
            <HardDriveDownload className="h-3.5 w-3.5" />
            Meus Backups ({backupsQuery.data?.length ?? 0})
          </Button>
          <Button
            size="sm"
            variant={activeTab === 'restore' ? 'primary' : 'outline'}
            onClick={() => setActiveTab('restore')}
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Assistente de Restauração
          </Button>
        </div>
      </div>

      {feedback && (
        <Alert variant={feedback.type === 'success' ? 'success' : 'danger'}>{feedback.msg}</Alert>
      )}

      {activeTab === 'backups' && (
        <div className="space-y-4">
          <Card>
            <CardHeader>
              <span className="text-sm font-semibold">Gerar Backup Completo Agora</span>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="text-xs text-[var(--text-secondary)]">
                Pasta padrão configurada:{' '}
                <span className="font-mono text-[var(--text-primary)]">
                  {officeQuery.data?.backupRootPath ?? '...'}
                </span>
              </div>
              <div className="flex flex-wrap items-end gap-2">
                <div className="flex-1 min-w-64">
                  <FieldLabel>Pasta de destino (opcional — usa a padrão se vazia)</FieldLabel>
                  <Input
                    value={customBackupDir}
                    onChange={(e) => setCustomBackupDir(e.target.value)}
                    placeholder={officeQuery.data?.backupRootPath ?? 'Selecionar pasta...'}
                  />
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    void unwrapIpc(window.jurisflow.system.selectDirectory()).then((dir) => {
                      if (dir) setCustomBackupDir(dir);
                    });
                  }}
                >
                  <FolderOpen className="h-3.5 w-3.5" />
                  Escolher Pasta
                </Button>
                <Button
                  size="sm"
                  disabled={creating}
                  onClick={() => void handleCreateBackup()}
                >
                  <ShieldCheck className="h-3.5 w-3.5" />
                  {creating ? 'Gerando...' : 'Criar Backup Completo'}
                </Button>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CalendarClock className="h-4 w-4 text-[#D6B47A]" />
                <span className="text-sm font-semibold">
                  Backup Automático Agendado com Rotação
                </span>
              </div>
              {scheduleQuery.data && (
                <Badge
                  variant={
                    scheduleQuery.data.lastStatus === 'failed'
                      ? 'danger'
                      : scheduleQuery.data.lastStatus === 'success'
                        ? 'success'
                        : 'neutral'
                  }
                >
                  {scheduleQuery.data.lastStatus === 'failed'
                    ? 'Última execução falhou'
                    : scheduleQuery.data.lastStatus === 'success'
                      ? `Último em ${scheduleQuery.data.lastRunAt?.slice(0, 16).replace('T', ' ')}`
                      : 'Aguardando 1ª execução'}
                </Badge>
              )}
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span>Ativar rotina automática em segundo plano (com alerta na bandeja se falhar)</span>
                <Switch
                  checked={schedEnabled}
                  onChange={(v) => updateDraft({ enabled: v })}
                  label="Ativar backup automático"
                />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
                <div className="md:col-span-3">
                  <FieldLabel>Frequência</FieldLabel>
                  <Select
                    value={schedFrequency}
                    onChange={(e) =>
                      updateDraft({ frequency: e.target.value as 'daily' | 'weekly' })
                    }
                  >
                    <option value="daily">Diário (24h)</option>
                    <option value="weekly">Semanal (7 dias)</option>
                  </Select>
                </div>
                <div className="md:col-span-6">
                  <FieldLabel>Pasta dedicada / HD externo</FieldLabel>
                  <div className="flex gap-2">
                    <Input
                      value={schedTargetDir}
                      onChange={(e) => updateDraft({ targetDir: e.target.value })}
                      placeholder="Ex.: E:\\BackupsJurisFlow"
                    />
                    <Button
                      size="sm"
                      variant="outline"
                      aria-label="Selecionar pasta de backup agendado"
                      onClick={() => {
                        void unwrapIpc(
                          window.jurisflow.system.selectDirectory(schedTargetDir || undefined),
                        ).then((dir) => {
                          if (dir) updateDraft({ targetDir: dir });
                        });
                      }}
                    >
                      <FolderOpen className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
                <div className="md:col-span-3">
                  <FieldLabel>Manter últimas N cópias</FieldLabel>
                  <Input
                    type="number"
                    min={1}
                    max={30}
                    value={schedKeepLastN}
                    onChange={(e) =>
                      updateDraft({
                        keepLastN: Math.max(1, Math.min(30, Number(e.target.value) || 7)),
                      })
                    }
                  />
                </div>
              </div>

              {scheduleQuery.data?.lastError && (
                <Alert variant="danger">Último erro: {scheduleQuery.data.lastError}</Alert>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <span className="text-[11px] text-[var(--text-secondary)]">
                  A rotação remove apenas arquivos <code className="font-mono">jurisflow-auto-*.jfbackup</code> excedentes, preservando backups manuais.
                </span>
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={runningSchedule}
                    onClick={() => void handleRunScheduleNow()}
                  >
                    <Play className="h-3.5 w-3.5" />
                    {runningSchedule ? 'Executando...' : 'Executar Rotação Agora'}
                  </Button>
                  <Button
                    size="sm"
                    disabled={savingSchedule}
                    onClick={() => void handleSaveSchedule()}
                  >
                    {savingSchedule ? 'Salvando...' : 'Salvar Agendamento'}
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <span className="text-sm font-semibold">Histórico de Backups Gerados</span>
            </CardHeader>
            <CardContent className="divide-y divide-[var(--border-subtle)] p-0">
              {!backupsQuery.data || backupsQuery.data.length === 0 ? (
                <div className="p-6 text-xs text-[var(--text-secondary)]">
                  Nenhum backup registrado ainda. Clique em &quot;Criar Backup Completo&quot; acima.
                </div>
              ) : (
                backupsQuery.data.map((bk) => (
                  <div key={bk.id} className="p-3 flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-xs font-medium truncate">{bk.filePath}</div>
                      <div className="text-[11px] text-[var(--text-secondary)]">
                        {bk.createdAt} • {Math.round(bk.byteSize / 1024)} KB • SHA-256:{' '}
                        <span className="font-mono">{bk.manifestSha256.slice(0, 12)}...</span>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge variant={bk.status === 'completed' ? 'success' : 'warning'}>
                        {bk.status === 'completed' ? 'Verificado' : bk.status}
                      </Badge>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setActiveTab('restore');
                          void handleValidateFile(bk.filePath);
                        }}
                      >
                        Validar (Dry-Run)
                      </Button>
                    </div>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {activeTab === 'restore' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <Card className="lg:col-span-7">
            <CardHeader>
              <span className="text-sm font-semibold">
                Assistente de Validação Prévia (Dry-Run) e Restauração
              </span>
            </CardHeader>
            <CardContent className="space-y-3">
              <div>
                <FieldLabel required>Arquivo de Backup (.jfbackup)</FieldLabel>
                <div className="flex gap-2">
                  <Input
                    value={backupFilePath}
                    onChange={(e) => setBackupFilePath(e.target.value)}
                    placeholder="Caminho completo para jurisflow-backup-*.jfbackup"
                  />
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      void unwrapIpc(window.jurisflow.system.selectBackupFile()).then((fp) => {
                        if (fp) setBackupFilePath(fp);
                      });
                    }}
                  >
                    Procurar
                  </Button>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                <div>
                  <FieldLabel>Credencial de Desbloqueio</FieldLabel>
                  <Select
                    value={credentialMode}
                    onChange={(e) =>
                      setCredentialMode(e.target.value as 'session' | 'password' | 'recovery_key')
                    }
                  >
                    <option value="session">Sessão Atual do Cofre</option>
                    <option value="password">Senha Mestre do Backup</option>
                    <option value="recovery_key">Kit de Recuperação Offline</option>
                  </Select>
                </div>
                {credentialMode !== 'session' && (
                  <div>
                    <FieldLabel required>
                      {credentialMode === 'password'
                        ? 'Senha Mestre'
                        : 'Chave de Recuperação Offline'}
                    </FieldLabel>
                    <Input
                      type={credentialMode === 'password' ? 'password' : 'text'}
                      value={secret}
                      onChange={(e) => setSecret(e.target.value)}
                      placeholder={
                        credentialMode === 'password' ? 'Senha...' : 'XXXXXXXX-XXXXXXXX-...'
                      }
                    />
                  </div>
                )}
              </div>

              <div>
                <FieldLabel>Pasta Limpa de Destino para Restauração</FieldLabel>
                <div className="flex gap-2">
                  <Input
                    value={restoreTargetDir}
                    onChange={(e) => setRestoreTargetDir(e.target.value)}
                    placeholder="Selecione um diretório vazio para restauração segura"
                  />
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      void unwrapIpc(window.jurisflow.system.selectDirectory()).then((dir) => {
                        if (dir) setRestoreTargetDir(dir);
                      });
                    }}
                  >
                    Escolher
                  </Button>
                </div>
              </div>

              <div className="flex flex-wrap gap-2 pt-2">
                <Button size="sm" variant="outline" onClick={() => void handleValidateFile()}>
                  <ShieldCheck className="h-3.5 w-3.5" />
                  1. Validar Integridade (Dry-Run)
                </Button>
                <Button
                  size="sm"
                  disabled={!dryRunResult?.valid || !restoreTargetDir.trim()}
                  onClick={() => void handleRestore()}
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  2. Restaurar em Diretório Limpo
                </Button>
              </div>
            </CardContent>
          </Card>

          <Card className="lg:col-span-5">
            <CardHeader>
              <span className="text-sm font-semibold">Resultado da Verificação</span>
            </CardHeader>
            <CardContent className="space-y-2.5 text-xs">
              {!dryRunResult ? (
                <div className="text-[var(--text-secondary)]">
                  Execute a validação prévia (Dry-Run) para inspecionar o manifesto, contagem de arquivos e autenticação GCM sem alterar nenhuma pasta.
                </div>
              ) : (
                <>
                  <Badge variant={dryRunResult.valid ? 'success' : 'danger'}>
                    {dryRunResult.valid ? 'Backup Íntegro e Autêntico' : 'Falha de Integridade'}
                  </Badge>
                  <div>Data do backup: {dryRunResult.createdAt || '-'}</div>
                  <div>
                    Arquivos: {dryRunResult.fileCount} ({dryRunResult.vaultFilesCount} no cofre
                    documental)
                  </div>
                  <div>Banco SQLCipher presente: {dryRunResult.hasDatabase ? 'Sim' : 'Não'}</div>
                  <div className="font-mono text-[11px] break-all">
                    Manifesto SHA-256: {dryRunResult.manifestSha256 || '-'}
                  </div>
                  {restoreResult && (
                    <Alert variant="success">
                      <div className="flex items-center gap-1.5 font-medium">
                        <CheckCircle2 className="h-4 w-4 shrink-0" />
                        <span>
                          Restaurado em {restoreResult.restoredPath} • Auditoria:{' '}
                          {restoreResult.auditCheckedCount} registros verificados.
                        </span>
                      </div>
                    </Alert>
                  )}
                </>
              )}
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
