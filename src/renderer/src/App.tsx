import { useEffect, useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ThemeMode } from '@shared/schemas/auth';
import type { SystemStatusDto } from '@shared/schemas/ipc';
import { unwrapIpc } from './lib/ipc';
import { OnboardingWizard } from './features/onboarding/OnboardingWizard';
import { LockScreen } from './features/auth/LockScreen';
import { AppShell } from './features/shell/AppShell';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: false,
      refetchOnWindowFocus: false,
    },
  },
});

function applyDocumentTheme(theme: ThemeMode): void {
  const root = document.documentElement;
  const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
  const useDark = theme === 'dark' || (theme === 'system' && prefersDark);
  root.classList.toggle('dark', useDark);
}

function JurisFlowRoot() {
  const [status, setStatus] = useState<SystemStatusDto | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    void unwrapIpc(window.jurisflow.system.getStatus())
      .then((s) => {
        setStatus(s);
        applyDocumentTheme(s.theme);
      })
      .catch((err) => {
        setLoadError(err instanceof Error ? err.message : 'Erro ao iniciar JurisFlow.');
      });

    const unsubscribe = window.jurisflow.auth.onLocked((nextStatus) => {
      setStatus(nextStatus);
      queryClient.clear();
    });

    return () => {
      unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!status) return;
    applyDocumentTheme(status.theme);
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => applyDocumentTheme(status.theme);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [status]);

  if (loadError) {
    return (
      <div className="h-screen flex items-center justify-center p-6 text-sm text-[#B91C1C]">
        {loadError}
      </div>
    );
  }

  if (!status) {
    return (
      <div className="h-screen flex items-center justify-center text-xs text-[var(--text-secondary)]">
        Carregando JurisFlow...
      </div>
    );
  }

  if (!status.initialized) {
    return (
      <OnboardingWizard
        initialStatus={status}
        onCompleted={(next) => {
          setStatus(next);
          queryClient.clear();
        }}
      />
    );
  }

  if (!status.unlocked) {
    return (
      <LockScreen
        status={status}
        onUnlocked={(next) => {
          setStatus(next);
          queryClient.clear();
        }}
      />
    );
  }

  return <AppShell status={status} onStatusChanged={setStatus} />;
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <JurisFlowRoot />
    </QueryClientProvider>
  );
}
