import { useState, type FormEvent } from 'react';
import { KeyRound, Lock, Scale, Shield } from 'lucide-react';
import type { SystemStatusDto } from '@shared/schemas/ipc';
import { Button } from '../../components/ui/Button';
import { Card, CardContent } from '../../components/ui/Card';
import { FieldLabel, Input } from '../../components/ui/Input';
import { Alert } from '../../components/ui/Badge';
import { unwrapIpc } from '../../lib/ipc';

export function LockScreen({
  status,
  onUnlocked,
}: {
  status: SystemStatusDto;
  onUnlocked: (nextStatus: SystemStatusDto) => void;
}) {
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
      const next = await unwrapIpc(window.jurisflow.auth.login(password));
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
    <div className="min-h-screen bg-[var(--bg-app)] flex items-center justify-center p-6">
      <Card className="w-full max-w-md shadow-sm">
        <CardContent className="p-6 space-y-5">
          <div className="flex flex-col items-center text-center space-y-2">
            <div className="h-12 w-12 rounded-xl bg-[#14263D] text-[#D6B47A] flex items-center justify-center">
              <Scale className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-lg font-semibold">JurisFlow</h1>
              <p className="text-xs text-[var(--text-secondary)]">
                Cofre jurídico protegido • Acesso local restrito
              </p>
            </div>
          </div>

          {errorMsg && <Alert variant="danger">{errorMsg}</Alert>}

          {mode === 'login' ? (
            <form onSubmit={(e) => void handleLogin(e)} className="space-y-3">
              <div>
                <FieldLabel htmlFor="loginPassword" required>
                  Senha mestre do escritório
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
                  className="text-xs text-[var(--text-secondary)] hover:underline cursor-pointer"
                >
                  Esqueci minha senha — Usar Kit de Recuperação Offline
                </button>
              </div>
            </form>
          ) : (
            <form onSubmit={(e) => void handleRecover(e)} className="space-y-3">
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
        </CardContent>
      </Card>
    </div>
  );
}
