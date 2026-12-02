import { useState, type FormEvent } from 'react';
import { KeyRound, Lock, Scale, Shield } from 'lucide-react';
import { ROLE_METADATA } from '@shared/schemas/auth';
import type { SystemStatusDto } from '@shared/schemas/ipc';
import { Button } from '../../components/ui/Button';
import { FieldLabel, Input, Select } from '../../components/ui/Input';
import { Alert } from '../../components/ui/Badge';
import { unwrapIpc } from '../../lib/ipc';

export function LockScreen({
  status,
  onUnlocked,
}: {
  status: SystemStatusDto;
  onUnlocked: (nextStatus: SystemStatusDto) => void;
}) {
  const availableUsers = status.availableUsers ?? [];
  const hasMultipleUsers = availableUsers.length > 1;
  const [selectedUsername, setSelectedUsername] = useState(
    availableUsers[0]?.username ?? '',
  );
  const effectiveUsername = availableUsers.some((u) => u.username === selectedUsername)
    ? selectedUsername
    : (availableUsers[0]?.username ?? '');
  const [mode, setMode] = useState<'login' | 'recover'>('login');
  const [password, setPassword] = useState('');
  const [recoveryKey, setRecoveryKey] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleLogin = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setLoading(true);
    try {
      const next = await unwrapIpc(
        window.jurisflow.auth.login(password, hasMultipleUsers ? effectiveUsername : undefined),
      );
      onUnlocked(next);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Falha ao desbloquear.');
    } finally {
      setLoading(false);
    }
  };

  const handleDpapi = async () => {
    setErrorMsg(null);
    setLoading(true);
    try {
      const next = await unwrapIpc(window.jurisflow.auth.unlockDpapi());
      onUnlocked(next);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Falha no desbloqueio rápido.');
    } finally {
      setLoading(false);
    }
  };

  const handleRecover = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setLoading(true);
    try {
      const next = await unwrapIpc(
        window.jurisflow.auth.recover({ recoveryKey, newPassword }),
      );
      onUnlocked(next);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Falha na recuperação.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[var(--bg-app)] flex flex-col">
      <div className="h-10 shrink-0 titlebar-drag" />
      <div className="flex-1 flex items-center justify-center p-6">
        <div className="w-full max-w-4xl grid grid-cols-1 md:grid-cols-12 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-xl overflow-hidden">
          <div className="md:col-span-5 bg-gradient-to-br from-[#0B1320] via-[#14263D] to-[#0E192B] text-white p-7 flex flex-col justify-between relative overflow-hidden">
            <div className="absolute -right-14 -top-14 h-44 w-44 rounded-full bg-[#1D3759]/40 pointer-events-none" />
            <div className="space-y-5 relative">
              <div className="h-12 w-12 rounded-xl bg-[#102035] border border-[#D6B47A]/60 text-[#D6B47A] flex items-center justify-center shadow-md">
                <Scale className="h-6 w-6" />
              </div>
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-widest text-[#D6B47A]">
                  Intelligent Legal Workspace
                </div>
                <h1 className="text-2xl font-bold tracking-tight mt-1">JurisFlow</h1>
                <p className="text-xs text-slate-300 mt-1.5 leading-relaxed">
                  Seu escritório, seus processos e seu cofre documental protegidos exclusivamente neste computador.
                </p>
              </div>
            </div>

            <div className="space-y-2.5 pt-6 text-[11px] text-slate-300 relative">
              <div className="flex items-center gap-2">
                <Shield className="h-3.5 w-3.5 text-[#D6B47A] shrink-0" />
                <span>Banco SQLCipher + Cofre AES-256-GCM</span>
              </div>
              <div className="flex items-center gap-2">
                <Lock className="h-3.5 w-3.5 text-[#D6B47A] shrink-0" />
                <span>100% Local-First e sem telemetria</span>
              </div>
              <div className="text-[10px] text-slate-400 pt-2 border-t border-white/10">
                Versão {status.appVersion} • Acesso Local Restrito
              </div>
            </div>
          </div>

          <div className="md:col-span-7 p-7 flex flex-col justify-center space-y-5">
            <div>
              <h2 className="text-lg font-semibold">
                {mode === 'login' ? 'Desbloquear Cofre do Escritório' : 'Recuperar Acesso ao Cofre'}
              </h2>
              <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                {mode === 'login'
                  ? 'Informe sua Senha Mestre ou utilize o Desbloqueio Rápido Windows (DPAPI).'
                  : 'Utilize a chave do Kit de Recuperação Offline para redefinir sua Senha Mestre.'}
              </p>
            </div>

            {errorMsg && <Alert variant="danger">{errorMsg}</Alert>}

            {mode === 'login' ? (
              <form onSubmit={(e) => void handleLogin(e)} className="space-y-3.5">
                {hasMultipleUsers && (
                  <div>
                    <FieldLabel htmlFor="loginUsername" required>
                      Integrante da equipe
                    </FieldLabel>
                    <Select
                      id="loginUsername"
                      value={effectiveUsername}
                      onChange={(e) => setSelectedUsername(e.target.value)}
                    >
                      {availableUsers.map((u) => (
                        <option key={u.username} value={u.username}>
                          {u.fullName} (@{u.username} — {ROLE_METADATA[u.roleCode].name})
                        </option>
                      ))}
                    </Select>
                  </div>
                )}
                <div>
                  <FieldLabel htmlFor="loginPassword" required>
                    {hasMultipleUsers ? 'Senha de acesso' : 'Senha mestre do escritório'}
                  </FieldLabel>
                  <Input
                    id="loginPassword"
                    type="password"
                    autoFocus
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Digite sua senha de acesso"
                  />
                </div>

                <Button type="submit" className="w-full" disabled={loading || !password}>
                  <Lock className="h-4 w-4" />
                  {loading ? 'Desbloqueando...' : 'Desbloquear Cofre'}
                </Button>

                {status.dpapiEnabled && status.dpapiAvailable && (
                  <Button
                    type="button"
                    variant="secondary"
                    className="w-full"
                    disabled={loading}
                    onClick={() => void handleDpapi()}
                  >
                    <Shield className="h-4 w-4 text-[#168B76]" />
                    Desbloqueio Rápido Windows (DPAPI)
                  </Button>
                )}

                <div className="pt-2 text-center">
                  <button
                    type="button"
                    onClick={() => {
                      setErrorMsg(null);
                      setMode('recover');
                    }}
                    className="text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:underline cursor-pointer"
                  >
                    Esqueci minha senha — Usar Kit de Recuperação Offline
                  </button>
                </div>
              </form>
            ) : (
              <form onSubmit={(e) => void handleRecover(e)} className="space-y-3.5">
                <div>
                  <FieldLabel htmlFor="recKey" required>
                    Chave do Kit de Recuperação Offline
                  </FieldLabel>
                  <Input
                    id="recKey"
                    value={recoveryKey}
                    onChange={(e) => setRecoveryKey(e.target.value)}
                    placeholder="XXXXXXXX-XXXXXXXX-..."
                    className="font-mono text-xs"
                  />
                </div>
                <div>
                  <FieldLabel htmlFor="recNewPass" required>
                    Nova senha mestre (mínimo 8 caracteres)
                  </FieldLabel>
                  <Input
                    id="recNewPass"
                    type="password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="••••••••"
                  />
                </div>
                <Button
                  type="submit"
                  className="w-full"
                  disabled={loading || !recoveryKey || newPassword.length < 8}
                >
                  <KeyRound className="h-4 w-4" />
                  {loading ? 'Recuperando...' : 'Redefinir Senha e Abrir'}
                </Button>
                <div className="pt-1 text-center">
                  <button
                    type="button"
                    onClick={() => {
                      setErrorMsg(null);
                      setMode('login');
                    }}
                    className="text-xs text-[var(--text-secondary)] hover:underline cursor-pointer"
                  >
                    Voltar para login com senha
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
