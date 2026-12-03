import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { FileSearch, Gavel, Inbox } from 'lucide-react';
import type { ModuleId } from '@shared/navigation';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardHeader } from '../../components/ui/Card';
import { Badge } from '../../components/ui/Badge';
import { unwrapIpc } from '../../lib/ipc';
import { DjenInbox } from './DjenInbox';

export function InboxPage({ onNavigate }: { onNavigate: (moduleId: ModuleId) => void }) {
  const [tab, setTab] = useState<'documents' | 'intimations'>('documents');
  const newCountQuery = useQuery({
    queryKey: ['djen-count'],
    queryFn: () => unwrapIpc(window.jurisflow.djen.countNew()),
  });
  const newIntimations = newCountQuery.data ?? 0;
  const queueQuery = useQuery({
    queryKey: ['triage-queue'],
    queryFn: () => unwrapIpc(window.jurisflow.triage.listQueue('pending')),
  });

  const pending = queueQuery.data ?? [];

  return (
    <div className="space-y-4 max-w-4xl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <Inbox className="h-5 w-5 text-[#14263D] dark:text-[#D6B47A]" />
          <div>
            <h2 className="text-lg font-semibold">Caixa de Entrada</h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Documentos aguardando revisão na Triagem e intimações publicadas no Diário de Justiça Eletrônico.
            </p>
          </div>
        </div>
        <Button size="sm" onClick={() => onNavigate('triage')}>
          <FileSearch className="h-3.5 w-3.5" />
          Abrir Triagem Inteligente
        </Button>
      </div>

      <div className="flex gap-1 border-b border-[var(--border-subtle)]" role="tablist">
        {(
          [
            { id: 'documents', label: 'Documentos', icon: FileSearch, count: pending.length },
            { id: 'intimations', label: 'Intimações (DJEN)', icon: Gavel, count: newIntimations },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            data-testid={`inbox-tab-${t.id}`}
            onClick={() => setTab(t.id)}
            className={`flex items-center gap-1.5 border-b-2 px-3 py-2 text-sm ${
              tab === t.id ? 'border-[#D6B47A] font-medium' : 'border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <t.icon className="h-4 w-4" />
            {t.label}
            {t.count > 0 && <Badge variant="warning">{t.count}</Badge>}
          </button>
        ))}
      </div>

      {tab === 'intimations' ? (
        <DjenInbox />
      ) : (
      <Card>
        <CardHeader className="flex items-center justify-between">
          <span className="text-xs font-semibold">Documentos Aguardando Revisão</span>
          <Badge variant={pending.length > 0 ? 'warning' : 'success'}>
            {pending.length} pendente(s)
          </Badge>
        </CardHeader>
        <CardContent className="divide-y divide-[var(--border-subtle)] p-0">
          {pending.length === 0 ? (
            <div className="p-6 text-center text-xs text-[var(--text-secondary)]">
              Caixa de entrada limpa. Nenhum documento pendente de revisão.
            </div>
          ) : (
            pending.map((item) => (
              <div
                key={item.reviewId}
                className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs"
              >
                <div className="min-w-0">
                  <div className="font-medium truncate">{item.originalFilename}</div>
                  <div className="text-[11px] text-[var(--text-secondary)]">
                    Sugestão: {item.suggestedDocLabel} •{' '}
                    {item.suggestedClientName ?? 'Cliente a definir'}
                  </div>
                </div>
                <Button size="sm" variant="outline" onClick={() => onNavigate('triage')}>
                  Revisar
                </Button>
              </div>
            ))
          )}
        </CardContent>
      </Card>
      )}
    </div>
  );
}
