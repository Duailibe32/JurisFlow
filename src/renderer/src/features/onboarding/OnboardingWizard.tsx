import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  Copy,
  FolderOpen,
  KeyRound,
  Scale,
  ShieldCheck,
} from 'lucide-react';
import type { SystemStatusDto } from '@shared/schemas/ipc';
import type { ThemeMode } from '@shared/schemas/auth';
import type { AiRuntimeStatusDto } from '@shared/schemas/ai';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardHeader } from '../../components/ui/Card';
import { FieldLabel, Input } from '../../components/ui/Input';
import { Alert, Badge, Switch } from '../../components/ui/Badge';
import { unwrapIpc } from '../../lib/ipc';

const INITIAL_AREAS = [
  { code: 'previdenciario', name: 'Direito Previdenciário' },
  { code: 'consumidor', name: 'Direito do Consumidor' },
  { code: 'familia', name: 'Direito de Família' },
  { code: 'civel', name: 'Direito Civil' },
  { code: 'trabalhista', name: 'Direito Trabalhista' },
  { code: 'criminal', name: 'Direito Criminal' },
  { code: 'administrativo', name: 'Direito Administrativo' },
  { code: 'tributario', name: 'Direito Tributário' },
  { code: 'empresarial', name: 'Direito Empresarial' },
  { code: 'militar', name: 'Direito Militar' },
];

export function OnboardingWizard({
  initialStatus,
  onCompleted,
}: {
  initialStatus: SystemStatusDto;
  onCompleted: (nextStatus: SystemStatusDto) => void;
}) {
  const [step, setStep] = useState(1);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Etapa 1 — Identidade
  const [lawyerName, setLawyerName] = useState('');
  const [oabNumber, setOabNumber] = useState('');
  const [oabUf, setOabUf] = useState('MA');
  const [officeName, setOfficeName] = useState('');
  const [cpfCnpj, setCpfCnpj] = useState('');
  const [phone, setPhone] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [email, setEmail] = useState('');
  const [address, setAddress] = useState('');
  const [docHeaderText, setDocHeaderText] = useState('');
  const [docFooterText, setDocFooterText] = useState('');

  // Etapa 2 — Áreas e Pastas
  const [activeAreaCodes, setActiveAreaCodes] = useState<string[]>([
    'previdenciario',
    'consumidor',
    'familia',
    'civel',
  ]);
  const [vaultRootPath, setVaultRootPath] = useState(initialStatus.defaultVaultRootPath);
  const [backupRootPath, setBackupRootPath] = useState(initialStatus.defaultBackupRootPath);
  const [cloudWarning, setCloudWarning] = useState<string | null>(null);
  const [allowCloudSyncOverride, setAllowCloudSyncOverride] = useState(false);
  const [clientCodeFormat, setClientCodeFormat] = useState('CLI-0001');
  const [timezone, setTimezone] = useState('America/Sao_Paulo');

  // Etapa 3 — Segurança
  const [masterPassword, setMasterPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [enableDpapiQuickUnlock, setEnableDpapiQuickUnlock] = useState(false);
  const [inactivityMinutes, setInactivityMinutes] = useState(15);
  const [theme, setTheme] = useState<ThemeMode>(initialStatus.theme);
  const [recoveryKey, setRecoveryKey] = useState('');
  const [recoveryKeyConfirmed, setRecoveryKeyConfirmed] = useState(false);
  const [copiedKey, setCopiedKey] = useState(false);
  const [aiEnv, setAiEnv] = useState<AiRuntimeStatusDto | null>(null);
  const [showRestore, setShowRestore] = useState(false);
  const [restoreMode, setRestoreMode] = useState<'password' | 'recovery_key'>('password');
  const [restoreSecret, setRestoreSecret] = useState('');

  useEffect(() => {
    void unwrapIpc(window.jurisflow.auth.generateRecoveryKey())
      .then((key) => setRecoveryKey(key))
      .catch(() => setErrorMsg('Não foi possível gerar o Kit de Recuperação Offline.'));
    void unwrapIpc(window.jurisflow.ai.getEnvironment())
      .then((env) => setAiEnv(env))
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    let cancelled = false;
    const trimmed = vaultRootPath.trim();
    const run = async () => {
      if (!trimmed) {
        if (!cancelled) setCloudWarning(null);
        return;
      }
      try {
        const res = await unwrapIpc(window.jurisflow.system.checkCloudPath(trimmed));
        if (cancelled) return;
        setCloudWarning(res.isCloudSynced ? (res.warning ?? 'Pasta sincronizada detectada.') : null);
        if (!res.isCloudSynced) {
          setAllowCloudSyncOverride(false);
        }
      } catch {
        if (!cancelled) setCloudWarning(null);
      }
    };
    void run();
    return () => {
      cancelled = true;
    };
  }, [vaultRootPath]);

  const toggleArea = (code: string) => {
    setActiveAreaCodes((prev) =>
      prev.includes(code) ? prev.filter((item) => item !== code) : [...prev, code],
    );
  };

  const handleSelectFolder = async (target: 'vault' | 'backup') => {
    const picked = await unwrapIpc(
      window.jurisflow.system.selectDirectory(
        target === 'vault' ? vaultRootPath : backupRootPath,
      ),
    );
    if (picked) {
      if (target === 'vault') setVaultRootPath(picked);
      else setBackupRootPath(picked);
    }
  };

  const handleCopyRecovery = async () => {
    if (!recoveryKey) return;
    await navigator.clipboard.writeText(recoveryKey);
    setCopiedKey(true);
    setTimeout(() => setCopiedKey(false), 2500);
  };

  const validateAndNext = (nextStep: number) => {
    setErrorMsg(null);
    if (step === 1) {
      if (lawyerName.trim().length < 3 || oabNumber.trim().length < 2 || oabUf.trim().length !== 2 || officeName.trim().length < 2) {
        setErrorMsg('Preencha nome do advogado, OAB, UF (2 letras) e nome do escritório.');
        return;
      }
    }
    if (step === 2) {
      if (activeAreaCodes.length === 0) {
        setErrorMsg('Selecione pelo menos uma área de atuação.');
        return;
      }
      if (cloudWarning && !allowCloudSyncOverride) {
        setErrorMsg('Altere a pasta de dados para fora do serviço em nuvem ou marque que está ciente do risco.');
        return;
      }
    }
    setStep(nextStep);
  };

  const handleSubmit = async () => {
    setErrorMsg(null);
    if (masterPassword.length < 8) {
      setErrorMsg('A senha mestre deve possuir ao menos 8 caracteres.');
      return;
    }
    if (masterPassword !== confirmPassword) {
      setErrorMsg('A confirmação da senha mestre não confere.');
      return;
    }
    if (!recoveryKeyConfirmed) {
      setErrorMsg('Confirme que você guardou o Kit de Recuperação Offline antes de concluir.');
      return;
    }

    setSubmitting(true);
    try {
      const nextStatus = await unwrapIpc(
        window.jurisflow.auth.completeOnboarding({
          lawyerName: lawyerName.trim(),
          oabNumber: oabNumber.trim(),
          oabUf: oabUf.trim().toUpperCase(),
          officeName: officeName.trim(),
          cpfCnpj: cpfCnpj.trim(),
          phone: phone.trim(),
          whatsapp: whatsapp.trim(),
          email: email.trim(),
          address: address.trim(),
          docHeaderText: docHeaderText.trim(),
          docFooterText: docFooterText.trim(),
          timezone,
          clientCodeFormat,
          vaultRootPath: vaultRootPath.trim(),
          backupRootPath: backupRootPath.trim(),
          allowCloudSyncOverride,
          activeAreaCodes,
          masterPassword,
          enableDpapiQuickUnlock,
          recoveryKey,
          recoveryKeyConfirmed: true,
          theme,
          inactivityMinutes,
        }),
      );
      onCompleted(nextStatus);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Falha ao concluir configuração inicial.');
    } finally {
      setSubmitting(false);
    }
  };

  const restoreExistingBackup = async () => {
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const backup = await unwrapIpc(window.jurisflow.system.selectBackupFile());
      if (!backup) return;
      const target = await unwrapIpc(window.jurisflow.system.selectDirectory());
      if (!target) return;
      await unwrapIpc(window.jurisflow.backup.restore({
        backupFilePath: backup,
        targetVaultRootPath: target,
        credentialMode: restoreMode,
        secret: restoreSecret,
      }));
      onCompleted(await unwrapIpc(window.jurisflow.system.getStatus()));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Falha ao restaurar o backup.');
    } finally {
      setRestoreSecret('');
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[var(--bg-app)] flex flex-col">
      <div className="h-9 shrink-0 titlebar-drag" />
      <div className="flex-1 flex items-center justify-center p-6">
        <div className="w-full max-w-3xl space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="h-11 w-11 rounded-xl bg-gradient-to-br from-[#0E1A2C] to-[#1D3759] border border-[#D6B47A]/50 text-[#D6B47A] flex items-center justify-center shadow-sm">
                <Scale className="h-5 w-5" />
              </div>
              <div>
                <h1 className="text-lg font-semibold text-[var(--text-primary)]">
                  JurisFlow — Configuração Inicial do Escritório
                </h1>
                <p className="text-xs text-[var(--text-secondary)]">
                  Seu escritório. Seus processos. Tudo sob controle • v{initialStatus.appVersion}
                </p>
              </div>
            </div>
            <Badge variant="accent">Etapa {step} de 3</Badge>
          </div>
          <div className="h-1.5 w-full rounded-full bg-[var(--border-subtle)] overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-[#14263D] to-[#D6B47A] transition-all duration-300"
              style={{ width: `${Math.round((step / 3) * 100)}%` }}
            />
          </div>

        {step === 1 && (
          <div className="space-y-2">
            <Button type="button" variant="outline" onClick={() => setShowRestore(!showRestore)}>
              Restaurar escritório de um backup
            </Button>
            {showRestore && (
              <div className="flex flex-wrap items-center gap-2">
                <select aria-label="Credencial do backup" value={restoreMode}
                  onChange={(e) => setRestoreMode(e.target.value === 'password' ? 'password' : 'recovery_key')}>
                  <option value="password">Senha mestre do backup</option>
                  <option value="recovery_key">Kit de recuperação offline</option>
                </select>
                <Input aria-label="Senha ou kit de recuperação do backup" type="password"
                  value={restoreSecret} onChange={(e) => setRestoreSecret(e.target.value)} />
                <Button type="button" disabled={!restoreSecret || submitting} onClick={() => void restoreExistingBackup()}>
                  Selecionar backup e pasta vazia
                </Button>
              </div>
            )}
          </div>
        )}
        <Card>
          <CardHeader className="flex items-center justify-between bg-[var(--bg-elevated)]/50">
            <div className="flex gap-2 text-xs font-medium">
              <span className={step === 1 ? 'text-[var(--brand-primary)] font-semibold' : 'text-[var(--text-secondary)]'}>
                1. Identidade do Escritório
              </span>
              <span className="text-[var(--text-secondary)]">/</span>
              <span className={step === 2 ? 'text-[var(--brand-primary)] font-semibold' : 'text-[var(--text-secondary)]'}>
                2. Áreas & Armazenamento Local
              </span>
              <span className="text-[var(--text-secondary)]">/</span>
              <span className={step === 3 ? 'text-[var(--brand-primary)] font-semibold' : 'text-[var(--text-secondary)]'}>
                3. Senha & Recuperação
              </span>
            </div>
          </CardHeader>

          <CardContent className="space-y-4">
            {errorMsg && (
              <Alert variant="danger" title="Verifique os dados informados">
                {errorMsg}
              </Alert>
            )}

            {step === 1 && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="md:col-span-2">
                  <FieldLabel htmlFor="lawyerName" required>
                    Nome completo do advogado responsável
                  </FieldLabel>
                  <Input
                    id="lawyerName"
                    value={lawyerName}
                    onChange={(e) => setLawyerName(e.target.value)}
                    placeholder="Ex.: Dra. Maria Oliveira"
                  />
                </div>
                <div>
                  <FieldLabel htmlFor="oabNumber" required>
                    Número da OAB
                  </FieldLabel>
                  <Input
                    id="oabNumber"
                    value={oabNumber}
                    onChange={(e) => setOabNumber(e.target.value)}
                    placeholder="Ex.: 12345"
                  />
                </div>
                <div>
                  <FieldLabel htmlFor="oabUf" required>
                    UF da OAB
                  </FieldLabel>
                  <Input
                    id="oabUf"
                    maxLength={2}
                    value={oabUf}
                    onChange={(e) => setOabUf(e.target.value.toUpperCase())}
                    placeholder="UF"
                  />
                </div>
                <div className="md:col-span-2">
                  <FieldLabel htmlFor="officeName" required>
                    Nome do escritório
                  </FieldLabel>
                  <Input
                    id="officeName"
                    value={officeName}
                    onChange={(e) => setOfficeName(e.target.value)}
                    placeholder="Ex.: Oliveira Advocacia & Consultoria"
                  />
                </div>
                <div>
                  <FieldLabel htmlFor="cpfCnpj">CPF ou CNPJ (opcional)</FieldLabel>
                  <Input
                    id="cpfCnpj"
                    value={cpfCnpj}
                    onChange={(e) => setCpfCnpj(e.target.value)}
                    placeholder="000.000.000-00"
                  />
                </div>
                <div>
                  <FieldLabel htmlFor="email">E-mail profissional</FieldLabel>
                  <Input
                    id="email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="contato@escritorio.adv.br"
                  />
                </div>
                <div>
                  <FieldLabel htmlFor="phone">Telefone</FieldLabel>
                  <Input
                    id="phone"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="(98) 3000-0000"
                  />
                </div>
                <div>
                  <FieldLabel htmlFor="whatsapp">WhatsApp</FieldLabel>
                  <Input
                    id="whatsapp"
                    value={whatsapp}
                    onChange={(e) => setWhatsapp(e.target.value)}
                    placeholder="(98) 99000-0000"
                  />
                </div>
                <div className="md:col-span-2">
                  <FieldLabel htmlFor="address">Endereço profissional</FieldLabel>
                  <Input
                    id="address"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder="Rua, número, sala, bairro, cidade/UF"
                  />
                </div>
                <div>
                  <FieldLabel htmlFor="header">Cabeçalho padrão de documentos</FieldLabel>
                  <Input
                    id="header"
                    value={docHeaderText}
                    onChange={(e) => setDocHeaderText(e.target.value)}
                    placeholder="Ex.: Escritório de Advocacia..."
                  />
                </div>
                <div>
                  <FieldLabel htmlFor="footer">Rodapé padrão de documentos</FieldLabel>
                  <Input
                    id="footer"
                    value={docFooterText}
                    onChange={(e) => setDocFooterText(e.target.value)}
                    placeholder="Ex.: Endereço • Telefone • OAB"
                  />
                </div>
              </div>
            )}

            {step === 2 && (
              <div className="space-y-4">
                <div>
                  <FieldLabel required>Áreas de atuação iniciais</FieldLabel>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 mt-1">
                    {INITIAL_AREAS.map((area) => {
                      const active = activeAreaCodes.includes(area.code);
                      return (
                        <button
                          key={area.code}
                          type="button"
                          onClick={() => toggleArea(area.code)}
                          className={`flex items-center justify-between px-3 py-2 rounded-md border text-xs font-medium text-left transition-colors cursor-pointer ${
                            active
                              ? 'border-[#168B76] bg-[#168B76]/10 text-[var(--text-primary)]'
                              : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                          }`}
                        >
                          <span>{area.name}</span>
                          {active && <CheckCircle2 className="h-3.5 w-3.5 text-[#168B76] shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <FieldLabel htmlFor="vaultRoot" required>
                    Diretório local do banco criptografado e cofre de documentos
                  </FieldLabel>
                  <div className="flex gap-2">
                    <Input
                      id="vaultRoot"
                      value={vaultRootPath}
                      onChange={(e) => setVaultRootPath(e.target.value)}
                    />
                    <Button variant="outline" onClick={() => void handleSelectFolder('vault')}>
                      <FolderOpen className="h-4 w-4" />
                      Escolher
                    </Button>
                  </div>
                </div>

                {cloudWarning && (
                  <Alert variant="warning" title="Atenção: Pasta Sincronizada em Nuvem">
                    <p className="flex items-start gap-2">
                      <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-[#B45309]" />
                      <span>{cloudWarning}</span>
                    </p>
                    <label className="mt-2 flex items-center gap-2 font-medium cursor-pointer">
                      <input
                        type="checkbox"
                        checked={allowCloudSyncOverride}
                        onChange={(e) => setAllowCloudSyncOverride(e.target.checked)}
                      />
                      Estou ciente do risco e desejo continuar mesmo assim.
                    </label>
                  </Alert>
                )}

                <div>
                  <FieldLabel htmlFor="backupRoot" required>
                    Diretório padrão de backups
                  </FieldLabel>
                  <div className="flex gap-2">
                    <Input
                      id="backupRoot"
                      value={backupRootPath}
                      onChange={(e) => setBackupRootPath(e.target.value)}
                    />
                    <Button variant="outline" onClick={() => void handleSelectFolder('backup')}>
                      <FolderOpen className="h-4 w-4" />
                      Escolher
                    </Button>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div>
                    <FieldLabel htmlFor="clientCodeFormat">Formato de código do cliente</FieldLabel>
                    <Input
                      id="clientCodeFormat"
                      value={clientCodeFormat}
                      onChange={(e) => setClientCodeFormat(e.target.value)}
                    />
                  </div>
                  <div>
                    <FieldLabel htmlFor="timezone">Fuso horário</FieldLabel>
                    <Input
                      id="timezone"
                      value={timezone}
                      onChange={(e) => setTimezone(e.target.value)}
                    />
                  </div>
                </div>
              </div>
            )}

            {step === 3 && (
              <div className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div>
                    <FieldLabel htmlFor="masterPassword" required>
                      Senha mestre (mínimo 8 caracteres)
                    </FieldLabel>
                    <Input
                      id="masterPassword"
                      type="password"
                      value={masterPassword}
                      onChange={(e) => setMasterPassword(e.target.value)}
                      placeholder="••••••••"
                    />
                  </div>
                  <div>
                    <FieldLabel htmlFor="confirmPassword" required>
                      Confirmar senha mestre
                    </FieldLabel>
                    <Input
                      id="confirmPassword"
                      type="password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="••••••••"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div>
                    <FieldLabel htmlFor="inactivity">Bloqueio automático (minutos)</FieldLabel>
                    <Input
                      id="inactivity"
                      type="number"
                      min={1}
                      max={240}
                      value={inactivityMinutes}
                      onChange={(e) => setInactivityMinutes(Number(e.target.value) || 15)}
                    />
                  </div>
                  <div>
                    <FieldLabel htmlFor="themeSelect">Tema inicial</FieldLabel>
                    <select
                      id="themeSelect"
                      value={theme}
                      onChange={(e) => setTheme(e.target.value as ThemeMode)}
                      className="flex h-9 w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 text-sm"
                    >
                      <option value="system">Automático (conforme Windows)</option>
                      <option value="light">Tema Claro</option>
                      <option value="dark">Tema Escuro</option>
                    </select>
                  </div>
                </div>

                {initialStatus.dpapiAvailable && (
                  <div className="flex items-center justify-between rounded-md border border-[var(--border-subtle)] p-3">
                    <div>
                      <div className="text-xs font-semibold">
                        Desbloqueio rápido protegido pelo Windows (DPAPI)
                      </div>
                      <div className="text-xs text-[var(--text-secondary)]">
                        Permite abrir o cofre nesta conta do Windows sem redigitar a senha longa toda vez.
                      </div>
                    </div>
                    <Switch
                      checked={enableDpapiQuickUnlock}
                      onChange={setEnableDpapiQuickUnlock}
                      label="Habilitar DPAPI"
                    />
                  </div>
                )}

                <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/40 p-3 flex items-start justify-between gap-3">
                  <div className="flex items-start gap-2.5 text-xs">
                    <Bot className="h-4 w-4 text-[#D6B47A] shrink-0 mt-0.5" />
                    <div>
                      <div className="font-semibold">
                        Assistente de IA Opcional (100% Opt-in)
                      </div>
                      <div className="text-[11px] text-[var(--text-secondary)]">
                        {aiEnv?.ollamaInstalled
                          ? `Motor local Ollama detectado (${aiEnv.installedModels.length} modelo(s), ${aiEnv.totalRamGb} GB RAM). Você poderá ativar modelos offline ou provedores em nuvem depois na aba Assistente Jurídico.`
                          : `Desabilitado por padrão. Caso queira IA offline gratuita ou provedores em nuvem no futuro, você poderá instalar em 1 clique no módulo Assistente Jurídico -> Dependências & Modelos.`}
                      </div>
                    </div>
                  </div>
                  <Badge variant={aiEnv?.ollamaInstalled ? 'success' : 'neutral'}>
                    {aiEnv?.ollamaInstalled ? 'Ollama OK' : 'Opcional'}
                  </Badge>
                </div>

                <div className="rounded-md border border-[#D6B47A]/60 bg-[#D6B47A]/10 p-3 space-y-2">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 text-xs font-semibold">
                      <KeyRound className="h-4 w-4 text-[#8A692C] dark:text-[#D6B47A]" />
                      Kit de Recuperação Offline (Uso exclusivo em caso de perda de senha ou troca de PC)
                    </div>
                    <Button size="sm" variant="outline" onClick={() => void handleCopyRecovery()}>
                      <Copy className="h-3.5 w-3.5" />
                      {copiedKey ? 'Copiado!' : 'Copiar Chave'}
                    </Button>
                  </div>
                  <div className="font-mono text-xs bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded p-2.5 select-all break-all">
                    {recoveryKey || 'Gerando chave segura...'}
                  </div>
                  <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
                    <input
                      type="checkbox"
                      checked={recoveryKeyConfirmed}
                      onChange={(e) => setRecoveryKeyConfirmed(e.target.checked)}
                    />
                    Confirmo que salvei este Kit de Recuperação Offline em local seguro e externo a este computador.
                  </label>
                </div>
              </div>
            )}

            <div className="flex items-center justify-between pt-3 border-t border-[var(--border-subtle)]">
              <div className="flex items-center gap-1.5 text-xs text-[var(--text-secondary)]">
                <ShieldCheck className="h-4 w-4 text-[#168B76]" />
                Criptografia SQLCipher + AES-256-GCM 100% local
              </div>
              <div className="flex gap-2">
                {step > 1 && (
                  <Button variant="outline" onClick={() => setStep((s) => s - 1)} disabled={submitting}>
                    Voltar
                  </Button>
                )}
                {step < 3 ? (
                  <Button onClick={() => validateAndNext(step + 1)}>Avançar</Button>
                ) : (
                  <Button onClick={() => void handleSubmit()} disabled={submitting}>
                    {submitting ? 'Inicializando Cofre...' : 'Concluir Configuração'}
                  </Button>
                )}
              </div>
            </div>
          </CardContent>
        </Card>
        </div>
      </div>
    </div>
  );
}
