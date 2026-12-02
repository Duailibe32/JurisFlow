import { useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Bell,
  CheckCircle2,
  FolderOpen,
  ImagePlus,
  KeyRound,
  Palette,
  Plus,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import type { ThemeMode } from '@shared/schemas/auth';
import type { NotificationPreferencesDto } from '@shared/schemas/deadlines';
import type { OfficeSettingsDto, SystemStatusDto } from '@shared/schemas/ipc';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardHeader } from '../../components/ui/Card';
import { FieldLabel, Input } from '../../components/ui/Input';
import { Alert, Badge, Switch } from '../../components/ui/Badge';
import { unwrapIpc } from '../../lib/ipc';
import { ImportsSettingsPanel } from './ImportsSettingsPanel';
import { TeamUsersPanel } from './TeamUsersPanel';
import { SystemOpsPanel } from './SystemOpsPanel';
import { VisualIdentityPanel } from './VisualIdentityPanel';

type SettingsTab =
  | 'office'
  | 'identity'
  | 'appearance'
  | 'security'
  | 'team'
  | 'notifications'
  | 'areas'
  | 'imports'
  | 'system'
  | 'audit';

const ALL_OFFSET_OPTIONS: Array<{
  value: NotificationPreferencesDto['defaultOffsets'][number];
  label: string;
}> = [
  { value: '30d', label: '30 dias antes' },
  { value: '15d', label: '15 dias antes' },
  { value: '7d', label: '7 dias antes' },
  { value: '5d', label: '5 dias antes' },
  { value: '3d', label: '3 dias antes' },
  { value: '2d', label: '2 dias antes' },
  { value: '1d', label: '1 dia antes' },
  { value: 'same_day', label: 'No dia do vencimento' },
];

function NotificationPrefsPanel({
  initial,
  onSaved,
  onError,
}: {
  initial: NotificationPreferencesDto;
  onSaved: (msg: string) => Promise<void>;
  onError: (msg: string) => void;
}) {
  const [prefs, setPrefs] = useState<NotificationPreferencesDto>(initial);

  const toggleOffset = (offset: NotificationPreferencesDto['defaultOffsets'][number]) => {
    const exists = prefs.defaultOffsets.includes(offset);
    setPrefs({
      ...prefs,
      defaultOffsets: exists
        ? prefs.defaultOffsets.filter((o) => o !== offset)
        : [...prefs.defaultOffsets, offset],
    });
  };

  const handleSave = async () => {
    try {
      await unwrapIpc(window.jurisflow.notifications.savePreferences(prefs));
      await onSaved('Preferências de notificações e bandeja salvas.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Erro ao salvar preferências.');
    }
  };

  const handleTest = async () => {
    try {
      await unwrapIpc(window.jurisflow.notifications.testWindowsToast());
      await onSaved('Notificação de teste disparada na Central e no Windows.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Erro ao disparar notificação de teste.');
    }
  };

  return (
    <div className="space-y-4">
      <Alert variant="info">
        As notificações nativas do Windows funcionam localmente com o computador ligado. Ao reiniciar o sistema, alertas vencidos nesse intervalo são recuperados automaticamente na Central de Notificações.
      </Alert>

      <div className="space-y-2.5 text-xs">
        <div className="flex items-center justify-between">
          <span>Habilitar alertas e lembretes de prazos/audiências</span>
          <Switch
            checked={prefs.enabled}
            onChange={(v) => setPrefs({ ...prefs, enabled: v })}
            label="Habilitar alertas"
          />
        </div>
        <div className="flex items-center justify-between">
          <span>Exibir notificações nativas (Toast) do Windows</span>
          <Switch
            checked={prefs.windowsToastEnabled}
            onChange={(v) => setPrefs({ ...prefs, windowsToastEnabled: v })}
            label="Toast Windows"
          />
        </div>
        <div className="flex items-center justify-between">
          <span>Minimizar para a Bandeja do Sistema ao fechar janela</span>
          <Switch
            checked={prefs.minimizeToTray}
            onChange={(v) => setPrefs({ ...prefs, minimizeToTray: v })}
            label="Minimizar para bandeja"
          />
        </div>
        <div className="flex items-center justify-between">
          <span>Iniciar automaticamente com o Windows (app instalado)</span>
          <Switch
            checked={prefs.launchAtStartup}
            onChange={(v) => setPrefs({ ...prefs, launchAtStartup: v })}
            label="Iniciar com Windows"
          />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <FieldLabel>Horário do resumo matinal</FieldLabel>
          <Input
            type="time"
            value={prefs.morningSummaryTime}
            onChange={(e) => setPrefs({ ...prefs, morningSummaryTime: e.target.value })}
          />
        </div>
        <div>
          <FieldLabel>Horário do fechamento do dia</FieldLabel>
          <Input
            type="time"
            value={prefs.eveningSummaryTime}
            onChange={(e) => setPrefs({ ...prefs, eveningSummaryTime: e.target.value })}
          />
        </div>
      </div>

      <div>
        <div className="text-xs font-semibold mb-2">Régua padrão de antecedência para novos prazos</div>
        <div className="flex flex-wrap gap-2">
          {ALL_OFFSET_OPTIONS.map((opt) => {
            const active = prefs.defaultOffsets.includes(opt.value);
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => toggleOffset(opt.value)}
                className={`px-2.5 py-1 rounded text-xs border cursor-pointer ${
                  active
                    ? 'bg-[#14263D] text-white border-[#14263D] dark:bg-[#D6B47A] dark:text-[#0E1726]'
                    : 'border-[var(--border-subtle)] text-[var(--text-secondary)]'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex flex-wrap gap-2 pt-2">
        <Button size="sm" onClick={() => void handleSave()}>
          Salvar Preferências
        </Button>
        <Button size="sm" variant="outline" onClick={() => void handleTest()}>
          <Bell className="h-3.5 w-3.5" />
          Testar Notificação Windows
        </Button>
      </div>
    </div>
  );
}

function OfficeSettingsForm({
  office,
  onSaved,
  onError,
}: {
  office: OfficeSettingsDto;
  onSaved: (msg: string) => Promise<void>;
  onError: (msg: string) => void;
}) {
  const [lawyerName, setLawyerName] = useState(office.lawyerName);
  const [oabNumber, setOabNumber] = useState(office.oabNumber);
  const [oabUf, setOabUf] = useState(office.oabUf);
  const [officeName, setOfficeName] = useState(office.officeName);
  const [cpfCnpj, setCpfCnpj] = useState(office.cpfCnpj);
  const [address, setAddress] = useState(office.address);
  const [phone, setPhone] = useState(office.phone);
  const [whatsapp, setWhatsapp] = useState(office.whatsapp);
  const [email, setEmail] = useState(office.email);
  const [docHeaderText, setDocHeaderText] = useState(office.docHeaderText);
  const [docFooterText, setDocFooterText] = useState(office.docFooterText);
  const [timezone, setTimezone] = useState(office.timezone);
  const [clientCodeFormat, setClientCodeFormat] = useState(office.clientCodeFormat);
  const [backupRootPath, setBackupRootPath] = useState(office.backupRootPath);

  const handleSaveOffice = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await unwrapIpc(
        window.jurisflow.office.update({
          lawyerName,
          oabNumber,
          oabUf: oabUf.toUpperCase(),
          officeName,
          cpfCnpj,
          address,
          phone,
          whatsapp,
          email,
          docHeaderText,
          docFooterText,
          timezone,
          clientCodeFormat,
          backupRootPath,
        }),
      );
      await onSaved('Dados do escritório salvos com sucesso.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Erro ao salvar dados.');
    }
  };

  return (
    <form onSubmit={(e) => void handleSaveOffice(e)} className="grid grid-cols-1 md:grid-cols-2 gap-3">
      <div className="md:col-span-2">
        <FieldLabel required>Nome do advogado responsável</FieldLabel>
        <Input value={lawyerName} onChange={(e) => setLawyerName(e.target.value)} />
      </div>
      <div>
        <FieldLabel required>Número OAB</FieldLabel>
        <Input value={oabNumber} onChange={(e) => setOabNumber(e.target.value)} />
      </div>
      <div>
        <FieldLabel required>UF OAB</FieldLabel>
        <Input
          maxLength={2}
          value={oabUf}
          onChange={(e) => setOabUf(e.target.value.toUpperCase())}
        />
      </div>
      <div className="md:col-span-2">
        <FieldLabel required>Nome do escritório</FieldLabel>
        <Input value={officeName} onChange={(e) => setOfficeName(e.target.value)} />
      </div>
      <div>
        <FieldLabel>CPF / CNPJ</FieldLabel>
        <Input value={cpfCnpj} onChange={(e) => setCpfCnpj(e.target.value)} />
      </div>
      <div>
        <FieldLabel>E-mail</FieldLabel>
        <Input value={email} onChange={(e) => setEmail(e.target.value)} />
      </div>
      <div>
        <FieldLabel>Telefone</FieldLabel>
        <Input value={phone} onChange={(e) => setPhone(e.target.value)} />
      </div>
      <div>
        <FieldLabel>WhatsApp</FieldLabel>
        <Input value={whatsapp} onChange={(e) => setWhatsapp(e.target.value)} />
      </div>
      <div className="md:col-span-2">
        <FieldLabel>Endereço profissional</FieldLabel>
        <Input value={address} onChange={(e) => setAddress(e.target.value)} />
      </div>
      <div>
        <FieldLabel>Cabeçalho padrão</FieldLabel>
        <Input value={docHeaderText} onChange={(e) => setDocHeaderText(e.target.value)} />
      </div>
      <div>
        <FieldLabel>Rodapé padrão</FieldLabel>
        <Input value={docFooterText} onChange={(e) => setDocFooterText(e.target.value)} />
      </div>
      <div>
        <FieldLabel>Fuso horário</FieldLabel>
        <Input value={timezone} onChange={(e) => setTimezone(e.target.value)} />
      </div>
      <div>
        <FieldLabel>Formato de identificação dos clientes</FieldLabel>
        <Input value={clientCodeFormat} onChange={(e) => setClientCodeFormat(e.target.value)} />
      </div>
      <div className="md:col-span-2">
        <FieldLabel>Diretório de backups</FieldLabel>
        <div className="flex gap-2">
          <Input value={backupRootPath} onChange={(e) => setBackupRootPath(e.target.value)} />
          <Button
            variant="outline"
            onClick={async () => {
              const picked = await unwrapIpc(
                window.jurisflow.system.selectDirectory(backupRootPath),
              );
              if (picked) setBackupRootPath(picked);
            }}
          >
            <FolderOpen className="h-4 w-4" />
            Escolher
          </Button>
        </div>
      </div>
      <div className="md:col-span-2 flex justify-end pt-2">
        <Button type="submit">Salvar Alterações</Button>
      </div>
    </form>
  );
}

export function SettingsPage({
  status,
  onStatusChanged,
}: {
  status: SystemStatusDto;
  onStatusChanged: (next: SystemStatusDto) => void;
}) {
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState<SettingsTab>('office');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'danger'; msg: string } | null>(null);

  const officeQuery = useQuery({
    queryKey: ['office'],
    queryFn: () => unwrapIpc(window.jurisflow.office.get()),
  });

  const areasQuery = useQuery({
    queryKey: ['areas'],
    queryFn: () => unwrapIpc(window.jurisflow.areas.list()),
  });

  const auditQuery = useQuery({
    queryKey: ['audit-list'],
    queryFn: () => unwrapIpc(window.jurisflow.audit.list(50, 0)),
  });

  const auditVerifyQuery = useQuery({
    queryKey: ['audit-verify'],
    queryFn: () => unwrapIpc(window.jurisflow.audit.verify()),
  });

  const notifPrefsQuery = useQuery({
    queryKey: ['notification-prefs'],
    queryFn: () => unwrapIpc(window.jurisflow.notifications.getPreferences()),
  });

  // Form Segurança
  const [inactivityMinutes, setInactivityMinutes] = useState(status.inactivityMinutes);
  const [dpapiEnabled, setDpapiEnabled] = useState(status.dpapiEnabled);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');

  // Form Nova Área
  const [newAreaName, setNewAreaName] = useState('');
  const [newAreaColor, setNewAreaColor] = useState('#263D57');

  const handleUploadLogo = async () => {
    setFeedback(null);
    try {
      const filePath = await unwrapIpc(window.jurisflow.system.selectImageFile());
      if (!filePath) return;
      await unwrapIpc(window.jurisflow.office.uploadLogo(filePath));
      await queryClient.invalidateQueries({ queryKey: ['office'] });
      setFeedback({ type: 'success', msg: 'Logotipo salvo no cofre do escritório.' });
    } catch (err) {
      setFeedback({
        type: 'danger',
        msg: err instanceof Error ? err.message : 'Erro ao importar logotipo.',
      });
    }
  };

  const handleThemeChange = async (theme: ThemeMode) => {
    setFeedback(null);
    try {
      const nextTheme = await unwrapIpc(window.jurisflow.system.setTheme(theme));
      onStatusChanged({ ...status, theme: nextTheme });
      setFeedback({ type: 'success', msg: 'Tema atualizado.' });
    } catch (err) {
      setFeedback({
        type: 'danger',
        msg: err instanceof Error ? err.message : 'Erro ao atualizar tema.',
      });
    }
  };

  const handleSaveSecurityPrefs = async () => {
    setFeedback(null);
    try {
      const next = await unwrapIpc(
        window.jurisflow.settings.updateSecurity({
          inactivityMinutes,
          enableDpapiQuickUnlock: dpapiEnabled,
        }),
      );
      onStatusChanged(next);
      await queryClient.invalidateQueries({ queryKey: ['audit-list'] });
      setFeedback({ type: 'success', msg: 'Preferências de segurança atualizadas.' });
    } catch (err) {
      setFeedback({
        type: 'danger',
        msg: err instanceof Error ? err.message : 'Erro ao atualizar segurança.',
      });
    }
  };

  const handleChangePassword = async (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    if (newPassword !== confirmNewPassword) {
      setFeedback({ type: 'danger', msg: 'A confirmação da nova senha não confere.' });
      return;
    }
    try {
      await unwrapIpc(
        window.jurisflow.auth.changePassword({ currentPassword, newPassword }),
      );
      setCurrentPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
      await queryClient.invalidateQueries({ queryKey: ['audit-list'] });
      setFeedback({ type: 'success', msg: 'Senha mestre alterada com sucesso.' });
    } catch (err) {
      setFeedback({
        type: 'danger',
        msg: err instanceof Error ? err.message : 'Erro ao alterar senha.',
      });
    }
  };

  const handleToggleArea = async (id: string, isActive: boolean) => {
    try {
      await unwrapIpc(window.jurisflow.areas.toggle(id, isActive));
      await queryClient.invalidateQueries({ queryKey: ['areas'] });
    } catch (err) {
      setFeedback({
        type: 'danger',
        msg: err instanceof Error ? err.message : 'Erro ao atualizar área.',
      });
    }
  };

  const handleCreateArea = async (e: FormEvent) => {
    e.preventDefault();
    if (!newAreaName.trim()) return;
    setFeedback(null);
    try {
      await unwrapIpc(window.jurisflow.areas.create(newAreaName.trim(), newAreaColor));
      setNewAreaName('');
      await queryClient.invalidateQueries({ queryKey: ['areas'] });
      setFeedback({ type: 'success', msg: 'Nova área jurídica adicionada.' });
    } catch (err) {
      setFeedback({
        type: 'danger',
        msg: err instanceof Error ? err.message : 'Erro ao criar área.',
      });
    }
  };

  const tabs: Array<{ id: SettingsTab; label: string }> = [
    { id: 'office', label: 'Escritório' },
    { id: 'identity', label: 'Identidade Visual' },
    { id: 'appearance', label: 'Aparência & Atalhos' },
    { id: 'security', label: 'Segurança & Sessão' },
    { id: 'team', label: 'Equipe & Usuários' },
    { id: 'notifications', label: 'Notificações & Bandeja' },
    { id: 'areas', label: 'Áreas Jurídicas' },
    { id: 'imports', label: 'Importações (Trello & Clientes)' },
    { id: 'system', label: 'Atualizações' },
    { id: 'audit', label: 'Auditoria' },
  ];

  return (
    <div className="space-y-4 max-w-5xl">
      <div>
        <h2 className="text-lg font-semibold">Configurações do JurisFlow</h2>
        <p className="text-xs text-[var(--text-secondary)]">
          Gerencie a identidade do escritório, preferências visuais, segurança criptográfica e logs de auditoria.
        </p>
      </div>

      <div className="flex flex-wrap gap-1 border-b border-[var(--border-subtle)] pb-2">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => {
              setFeedback(null);
              setActiveTab(tab.id);
            }}
            className={`px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer transition-colors ${
              activeTab === tab.id
                ? 'bg-[#14263D] text-white dark:bg-[#D6B47A] dark:text-[#0E1726]'
                : 'text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {feedback && (
        <Alert variant={feedback.type === 'success' ? 'success' : 'danger'}>{feedback.msg}</Alert>
      )}

      {activeTab === 'office' && (
        <Card>
          <CardHeader className="flex items-center justify-between">
            <span className="text-sm font-semibold">Dados Profissionais e Modelos</span>
            <Button size="sm" variant="outline" onClick={() => void handleUploadLogo()}>
              <ImagePlus className="h-3.5 w-3.5" />
              {officeQuery.data?.logoPath ? 'Atualizar Logotipo' : 'Importar Logotipo'}
            </Button>
          </CardHeader>
          <CardContent>
            {officeQuery.data ? (
              <OfficeSettingsForm
                key={officeQuery.data.updatedAt}
                office={officeQuery.data}
                onSaved={async (msg) => {
                  await queryClient.invalidateQueries({ queryKey: ['office'] });
                  await queryClient.invalidateQueries({ queryKey: ['audit-list'] });
                  setFeedback({ type: 'success', msg });
                }}
                onError={(msg) => setFeedback({ type: 'danger', msg })}
              />
            ) : (
              <div className="text-xs text-[var(--text-secondary)]">Carregando dados...</div>
            )}
          </CardContent>
        </Card>
      )}

      {activeTab === 'identity' && (
        <VisualIdentityPanel onFeedback={(fb) => setFeedback(fb)} />
      )}

      {activeTab === 'appearance' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Card>
            <CardHeader className="flex items-center gap-2 text-sm font-semibold">
              <Palette className="h-4 w-4" />
              Tema da Interface
            </CardHeader>
            <CardContent className="space-y-2">
              {(
                [
                  { id: 'system', label: 'Automático conforme o Windows' },
                  { id: 'light', label: 'Tema Claro (Branco Acinzentado)' },
                  { id: 'dark', label: 'Tema Escuro (Azul-Marinho Profundo)' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => void handleThemeChange(opt.id)}
                  className={`w-full flex items-center justify-between px-3 py-2.5 rounded-md border text-xs font-medium cursor-pointer ${
                    status.theme === opt.id
                      ? 'border-[#168B76] bg-[#168B76]/10'
                      : 'border-[var(--border-subtle)] hover:bg-[var(--bg-elevated)]'
                  }`}
                >
                  <span>{opt.label}</span>
                  {status.theme === opt.id && <CheckCircle2 className="h-4 w-4 text-[#168B76]" />}
                </button>
              ))}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="text-sm font-semibold">Atalhos de Teclado Ativos</CardHeader>
            <CardContent className="space-y-2 text-xs">
              {[
                ['Ctrl + K', 'Abrir Paleta de Comandos / Navegação rápida'],
                ['Ctrl + L', 'Bloquear cofre imediatamente'],
                ['Ctrl + B', 'Recolher ou expandir barra lateral'],
                ['Esc', 'Fechar modais e menus abertos'],
              ].map(([key, desc]) => (
                <div
                  key={key}
                  className="flex items-center justify-between py-1.5 border-b border-[var(--border-subtle)] last:border-0"
                >
                  <span className="text-[var(--text-secondary)]">{desc}</span>
                  <kbd className="px-2 py-0.5 rounded bg-[var(--bg-elevated)] border border-[var(--border-subtle)] font-mono text-[11px]">
                    {key}
                  </kbd>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      )}

      {activeTab === 'security' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Card>
            <CardHeader className="flex items-center gap-2 text-sm font-semibold">
              <ShieldCheck className="h-4 w-4 text-[#168B76]" />
              Sessão e Bloqueio Automático
            </CardHeader>
            <CardContent className="space-y-4">
              <div>
                <FieldLabel>Tempo de inatividade para bloqueio (minutos)</FieldLabel>
                <Input
                  type="number"
                  min={1}
                  max={240}
                  value={inactivityMinutes}
                  onChange={(e) => setInactivityMinutes(Number(e.target.value) || 15)}
                />
              </div>
              {status.dpapiAvailable && (
                <div className="flex items-center justify-between border border-[var(--border-subtle)] rounded-md p-3">
                  <div>
                    <div className="text-xs font-semibold">Desbloqueio Rápido Windows (DPAPI)</div>
                    <div className="text-[11px] text-[var(--text-secondary)]">
                      Protege uma cópia da chave com a sessão do usuário no Windows.
                    </div>
                  </div>
                  <Switch checked={dpapiEnabled} onChange={setDpapiEnabled} />
                </div>
              )}
              <Button onClick={() => void handleSaveSecurityPrefs()}>
                Salvar Preferências de Segurança
              </Button>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex items-center gap-2 text-sm font-semibold">
              <KeyRound className="h-4 w-4" />
              Alterar Senha Mestre
            </CardHeader>
            <CardContent>
              <form onSubmit={(e) => void handleChangePassword(e)} className="space-y-3">
                <div>
                  <FieldLabel required>Senha atual</FieldLabel>
                  <Input
                    type="password"
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                  />
                </div>
                <div>
                  <FieldLabel required>Nova senha (mínimo 8 caracteres)</FieldLabel>
                  <Input
                    type="password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                  />
                </div>
                <div>
                  <FieldLabel required>Confirmar nova senha</FieldLabel>
                  <Input
                    type="password"
                    value={confirmNewPassword}
                    onChange={(e) => setConfirmNewPassword(e.target.value)}
                  />
                </div>
                <Button type="submit">Alterar Senha</Button>
              </form>
            </CardContent>
          </Card>
        </div>
      )}

      {activeTab === 'areas' && (
        <Card>
          <CardHeader className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm font-semibold">Áreas Jurídicas do Escritório</span>
            <form onSubmit={(e) => void handleCreateArea(e)} className="flex items-center gap-2">
              <Input
                value={newAreaName}
                onChange={(e) => setNewAreaName(e.target.value)}
                placeholder="Nova área personalizada..."
                className="h-8 w-52 text-xs"
              />
              <input
                type="color"
                value={newAreaColor}
                onChange={(e) => setNewAreaColor(e.target.value)}
                className="h-8 w-8 rounded border border-[var(--border-subtle)] cursor-pointer"
                title="Cor da área"
              />
              <Button type="submit" size="sm">
                <Plus className="h-3.5 w-3.5" />
                Adicionar
              </Button>
            </form>
          </CardHeader>
          <CardContent className="divide-y divide-[var(--border-subtle)]">
            {(areasQuery.data ?? []).map((area) => (
              <div key={area.id} className="flex items-center justify-between py-2.5">
                <div className="flex items-center gap-2.5">
                  <span
                    className="h-3 w-3 rounded-full"
                    style={{ backgroundColor: area.colorHex }}
                  />
                  <div>
                    <div className="text-xs font-medium">{area.name}</div>
                    <div className="text-[11px] text-[var(--text-secondary)]">
                      Pasta exportada: {area.folderSlug}
                    </div>
                  </div>
                </div>
                <Switch
                  checked={area.isActive}
                  onChange={(next) => void handleToggleArea(area.id, next)}
                  label={`Ativar ${area.name}`}
                />
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {activeTab === 'notifications' && (
        <Card>
          <CardHeader>
            <span className="text-sm font-semibold">Notificações Nativas Windows e Bandeja</span>
          </CardHeader>
          <CardContent>
            {notifPrefsQuery.data ? (
              <NotificationPrefsPanel
                key={JSON.stringify(notifPrefsQuery.data)}
                initial={notifPrefsQuery.data}
                onSaved={async (msg) => {
                  await queryClient.invalidateQueries({ queryKey: ['notification-prefs'] });
                  await queryClient.invalidateQueries({ queryKey: ['notifications-list'] });
                  setFeedback({ type: 'success', msg });
                }}
                onError={(msg) => setFeedback({ type: 'danger', msg })}
              />
            ) : (
              <div className="text-xs text-[var(--text-secondary)]">Carregando preferências...</div>
            )}
          </CardContent>
        </Card>
      )}

      {activeTab === 'team' && (
        <TeamUsersPanel
          status={status}
          onStatusChanged={onStatusChanged}
          onFeedback={(fb) => setFeedback(fb)}
        />
      )}

      {activeTab === 'imports' && (
        <ImportsSettingsPanel onFeedback={(fb) => setFeedback(fb)} />
      )}

      {activeTab === 'system' && (
        <SystemOpsPanel status={status} onFeedback={(fb) => setFeedback(fb)} />
      )}

      {activeTab === 'audit' && (
        <Card>
          <CardHeader className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="text-sm font-semibold">Registro de Auditoria Encadeado</span>
              {auditVerifyQuery.data && (
                <Badge variant={auditVerifyQuery.data.valid ? 'success' : 'danger'}>
                  {auditVerifyQuery.data.valid
                    ? `Cadeia íntegra (${auditVerifyQuery.data.checkedCount})`
                    : 'Falha de integridade detectada!'}
                </Badge>
              )}
            </div>
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                void auditVerifyQuery.refetch();
                void auditQuery.refetch();
              }}
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Verificar Cadeia
            </Button>
          </CardHeader>
          <CardContent className="p-0 overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-[var(--bg-elevated)] text-[var(--text-secondary)]">
                <tr>
                  <th className="px-4 py-2 font-medium">Data/Hora (UTC)</th>
                  <th className="px-4 py-2 font-medium">Ação</th>
                  <th className="px-4 py-2 font-medium">Entidade</th>
                  <th className="px-4 py-2 font-medium">Resumo Sanitizado</th>
                  <th className="px-4 py-2 font-medium">Hash</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {(auditQuery.data ?? []).map((item) => (
                  <tr key={item.id}>
                    <td className="px-4 py-2 font-mono text-[11px] whitespace-nowrap">
                      {item.occurredAt}
                    </td>
                    <td className="px-4 py-2 font-medium">{item.action}</td>
                    <td className="px-4 py-2 text-[var(--text-secondary)]">{item.entityType}</td>
                    <td className="px-4 py-2 font-mono text-[11px] max-w-xs truncate">
                      {item.summaryJson}
                    </td>
                    <td className="px-4 py-2 font-mono text-[11px] text-[var(--text-secondary)]">
                      {item.entryHash.slice(0, 12)}...
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
