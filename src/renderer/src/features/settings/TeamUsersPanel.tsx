import { useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { KeyRound, ShieldAlert, UserCheck, UserPlus, Users, UserX } from 'lucide-react';
import { ROLE_METADATA, type RoleCode, type TeamUserDto } from '@shared/schemas/auth';
import type { SystemStatusDto } from '@shared/schemas/ipc';
import { Alert, Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardHeader } from '../../components/ui/Card';
import { FieldLabel, Input, Select } from '../../components/ui/Input';
import { unwrapIpc } from '../../lib/ipc';

const ROLE_OPTIONS: RoleCode[] = ['admin', 'lawyer', 'intern', 'secretary', 'finance', 'viewer'];

export function TeamUsersPanel({
  status,
  onStatusChanged,
  onFeedback,
}: {
  status: SystemStatusDto;
  onStatusChanged: (next: SystemStatusDto) => void;
  onFeedback: (fb: { type: 'success' | 'danger'; msg: string }) => void;
}) {
  const queryClient = useQueryClient();
  const isAdmin = status.currentUser?.roleCode === 'admin';

  const usersQuery = useQuery({
    queryKey: ['team-users'],
    queryFn: () => unwrapIpc(window.jurisflow.users.list()),
    enabled: isAdmin,
  });

  const [username, setUsername] = useState('');
  const [fullName, setFullName] = useState('');
  const [oabDisplay, setOabDisplay] = useState('');
  const [email, setEmail] = useState('');
  const [roleCode, setRoleCode] = useState<RoleCode>('lawyer');
  const [password, setPassword] = useState('');
  const [creating, setCreating] = useState(false);

  const [resetTarget, setResetTarget] = useState<TeamUserDto | null>(null);
  const [resetPassword, setResetPassword] = useState('');

  if (!isAdmin) {
    return (
      <Card>
        <CardContent className="p-6">
          <Alert variant="warning">
            <div className="flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 shrink-0" />
              <span>
                O gerenciamento de logins e perfis RBAC da equipe é restrito ao perfil{' '}
                <strong>Administrador</strong>. Você está conectado como{' '}
                <strong>{ROLE_METADATA[status.currentUser?.roleCode ?? 'viewer'].name}</strong>.
              </span>
            </div>
          </Alert>
        </CardContent>
      </Card>
    );
  }

  const refreshAll = async () => {
    await queryClient.invalidateQueries({ queryKey: ['team-users'] });
    await queryClient.invalidateQueries({ queryKey: ['audit-list'] });
    const freshStatus = await unwrapIpc(window.jurisflow.system.getStatus());
    onStatusChanged(freshStatus);
  };

  const handleCreateUser = async (e: FormEvent) => {
    e.preventDefault();
    setCreating(true);
    try {
      await unwrapIpc(
        window.jurisflow.users.create({
          username: username.trim().toLowerCase(),
          fullName: fullName.trim(),
          oabDisplay: oabDisplay.trim(),
          email: email.trim(),
          roleCode,
          password,
        }),
      );
      setUsername('');
      setFullName('');
      setOabDisplay('');
      setEmail('');
      setRoleCode('lawyer');
      setPassword('');
      await refreshAll();
      onFeedback({
        type: 'success',
        msg: 'Integrante criado com cofre compartilhado e permissões RBAC aplicadas.',
      });
    } catch (err) {
      onFeedback({
        type: 'danger',
        msg: err instanceof Error ? err.message : 'Erro ao criar usuário.',
      });
    } finally {
      setCreating(false);
    }
  };

  const handleRoleChange = async (user: TeamUserDto, nextRole: RoleCode) => {
    try {
      await unwrapIpc(window.jurisflow.users.update({ userId: user.id, roleCode: nextRole }));
      await refreshAll();
      onFeedback({
        type: 'success',
        msg: `Perfil de ${user.fullName} atualizado para ${ROLE_METADATA[nextRole].name}.`,
      });
    } catch (err) {
      onFeedback({
        type: 'danger',
        msg: err instanceof Error ? err.message : 'Erro ao atualizar perfil.',
      });
    }
  };

  const handleToggleActive = async (user: TeamUserDto) => {
    try {
      await unwrapIpc(window.jurisflow.users.update({ userId: user.id, isActive: !user.isActive }));
      await refreshAll();
      onFeedback({
        type: 'success',
        msg: user.isActive ? `Usuário @${user.username} desativado.` : `Usuário @${user.username} reativado.`,
      });
    } catch (err) {
      onFeedback({
        type: 'danger',
        msg: err instanceof Error ? err.message : 'Erro ao alterar status do usuário.',
      });
    }
  };

  const handleResetPassword = async (e: FormEvent) => {
    e.preventDefault();
    if (!resetTarget) return;
    try {
      await unwrapIpc(
        window.jurisflow.users.resetPassword({
          userId: resetTarget.id,
          newPassword: resetPassword,
        }),
      );
      setResetTarget(null);
      setResetPassword('');
      await refreshAll();
      onFeedback({
        type: 'success',
        msg: `Senha redefinida para @${resetTarget.username}.`,
      });
    } catch (err) {
      onFeedback({
        type: 'danger',
        msg: err instanceof Error ? err.message : 'Erro ao redefinir senha.',
      });
    }
  };

  return (
    <div className="space-y-4">
      <Alert variant="info">
        Cada integrante criado abaixo recebe login individual nesta máquina sobre o mesmo cofre SQLCipher, com bloqueio rigoroso de canais IPC pelo perfil RBAC escolhido e registro individualizado na Auditoria.
      </Alert>

      <Card>
        <CardHeader className="flex items-center gap-2">
          <Users className="h-4 w-4 text-[#D6B47A]" />
          <span className="text-sm font-semibold">
            Usuários Cadastrados ({usersQuery.data?.length ?? 0})
          </span>
        </CardHeader>
        <CardContent className="p-0 divide-y divide-[var(--border-subtle)]">
          {(usersQuery.data ?? []).map((u) => (
            <div key={u.id} className="p-3.5 flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0 space-y-0.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-semibold">{u.fullName}</span>
                  <span className="text-[11px] font-mono text-[var(--text-secondary)]">
                    @{u.username}
                  </span>
                  {u.oabDisplay && <Badge variant="neutral">OAB {u.oabDisplay}</Badge>}
                  {u.isPrimaryAdmin && <Badge variant="accent">Titular Principal</Badge>}
                  <Badge variant={u.isActive ? 'success' : 'danger'}>
                    {u.isActive ? 'Ativo' : 'Desativado'}
                  </Badge>
                </div>
                <div className="text-[11px] text-[var(--text-secondary)]">
                  {ROLE_METADATA[u.roleCode].description}
                </div>
                <div className="text-[10px] text-[var(--text-secondary)]">
                  Último login: {u.lastLoginAt ?? 'Ainda não acessou'}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Select
                  value={u.roleCode}
                  disabled={u.isPrimaryAdmin}
                  onChange={(e) => void handleRoleChange(u, e.target.value as RoleCode)}
                  aria-label={`Perfil de ${u.fullName}`}
                  className="h-8 text-xs w-40"
                >
                  {ROLE_OPTIONS.map((code) => (
                    <option key={code} value={code}>
                      {ROLE_METADATA[code].name}
                    </option>
                  ))}
                </Select>

                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setResetTarget(u);
                    setResetPassword('');
                  }}
                >
                  <KeyRound className="h-3.5 w-3.5" />
                  Senha
                </Button>

                {!u.isPrimaryAdmin && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => void handleToggleActive(u)}
                  >
                    {u.isActive ? (
                      <>
                        <UserX className="h-3.5 w-3.5" />
                        Desativar
                      </>
                    ) : (
                      <>
                        <UserCheck className="h-3.5 w-3.5" />
                        Reativar
                      </>
                    )}
                  </Button>
                )}
              </div>
            </div>
          ))}
        </CardContent>
      </Card>

      {resetTarget && (
        <Card>
          <CardHeader>
            <span className="text-sm font-semibold">
              Redefinir senha de {resetTarget.fullName} (@{resetTarget.username})
            </span>
          </CardHeader>
          <CardContent>
            <form onSubmit={(e) => void handleResetPassword(e)} className="flex flex-wrap items-end gap-2">
              <div className="flex-1 min-w-56">
                <FieldLabel required>Nova senha (mínimo 8 caracteres)</FieldLabel>
                <Input
                  type="password"
                  value={resetPassword}
                  onChange={(e) => setResetPassword(e.target.value)}
                  placeholder="••••••••"
                />
              </div>
              <Button type="submit" size="sm" disabled={resetPassword.length < 8}>
                Salvar Nova Senha
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  setResetTarget(null);
                  setResetPassword('');
                }}
              >
                Cancelar
              </Button>
            </form>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader className="flex items-center gap-2">
          <UserPlus className="h-4 w-4 text-[#D6B47A]" />
          <span className="text-sm font-semibold">Adicionar Integrante da Equipe</span>
        </CardHeader>
        <CardContent>
          <form onSubmit={(e) => void handleCreateUser(e)} className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <FieldLabel required>Nome completo</FieldLabel>
              <Input
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Ex.: Dra. Mariana Costa"
              />
            </div>
            <div>
              <FieldLabel required>Usuário de login (sem espaços)</FieldLabel>
              <Input
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Ex.: mariana.costa"
              />
            </div>
            <div>
              <FieldLabel>OAB (opcional)</FieldLabel>
              <Input
                value={oabDisplay}
                onChange={(e) => setOabDisplay(e.target.value)}
                placeholder="Ex.: 24510/MA"
              />
            </div>
            <div>
              <FieldLabel>E-mail (opcional)</FieldLabel>
              <Input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="mariana@escritorio.com.br"
              />
            </div>
            <div>
              <FieldLabel required>Perfil de acesso (RBAC)</FieldLabel>
              <Select
                value={roleCode}
                onChange={(e) => setRoleCode(e.target.value as RoleCode)}
              >
                {ROLE_OPTIONS.map((code) => (
                  <option key={code} value={code}>
                    {ROLE_METADATA[code].name} — {ROLE_METADATA[code].description}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <FieldLabel required>Senha inicial (mínimo 8 caracteres)</FieldLabel>
              <Input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
              />
            </div>
            <div className="md:col-span-2 flex justify-end pt-1">
              <Button
                type="submit"
                size="sm"
                disabled={creating || fullName.trim().length < 3 || username.trim().length < 3 || password.length < 8}
              >
                <UserPlus className="h-3.5 w-3.5" />
                {creating ? 'Criando...' : 'Criar Usuário na Equipe'}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
