import { useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Circle, Plus, Search, Trash2 } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Card, CardContent } from '../../components/ui/Card';
import { Input } from '../../components/ui/Input';
import { Badge } from '../../components/ui/Badge';
import { unwrapIpc } from '../../lib/ipc';

export function TasksPage() {
  const queryClient = useQueryClient();
  const [statusFilter, setStatusFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [title, setTitle] = useState('');
  const [priority, setPriority] = useState<'low' | 'medium' | 'high' | 'urgent'>('medium');
  const [dueAt, setDueAt] = useState('');
  const [clientId, setClientId] = useState('');
  const [caseId, setCaseId] = useState('');

  const tasksQuery = useQuery({
    queryKey: ['tasks', statusFilter, search],
    queryFn: () => unwrapIpc(window.jurisflow.tasks.list({ status: statusFilter, search })),
  });

  const clientsQuery = useQuery({
    queryKey: ['clients', '', 'active'],
    queryFn: () => unwrapIpc(window.jurisflow.clients.list({ search: '', status: 'active' })),
  });

  const casesQuery = useQuery({
    queryKey: ['cases', 'all'],
    queryFn: () => unwrapIpc(window.jurisflow.cases.list({ search: '', status: 'all' })),
  });

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    await unwrapIpc(
      window.jurisflow.tasks.create({
        title: title.trim(),
        priority,
        dueAt: dueAt || null,
        clientId: clientId || null,
        caseId: caseId || null,
      }),
    );
    setTitle('');
    setDueAt('');
    await queryClient.invalidateQueries({ queryKey: ['tasks'] });
    await queryClient.invalidateQueries({ queryKey: ['my-day'] });
    await queryClient.invalidateQueries({ queryKey: ['dashboard-summary'] });
  };

  const toggleDone = async (id: string, currentStatus: string) => {
    const next = currentStatus === 'done' ? 'todo' : 'done';
    await unwrapIpc(window.jurisflow.tasks.updateStatus(id, next));
    await queryClient.invalidateQueries({ queryKey: ['tasks'] });
    await queryClient.invalidateQueries({ queryKey: ['my-day'] });
    await queryClient.invalidateQueries({ queryKey: ['dashboard-summary'] });
  };

  const handleDelete = async (id: string) => {
    await unwrapIpc(window.jurisflow.tasks.delete(id));
    await queryClient.invalidateQueries({ queryKey: ['tasks'] });
    await queryClient.invalidateQueries({ queryKey: ['dashboard-summary'] });
  };

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-semibold">Tarefas</h2>
        <p className="text-xs text-[var(--text-secondary)]">
          Controle operacional de atividades do escritório vinculadas a clientes e casos.
        </p>
      </div>

      <Card>
        <CardContent>
          <form onSubmit={(e) => void handleCreate(e)} className="grid grid-cols-1 md:grid-cols-6 gap-2">
            <Input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Nova tarefa rápida..."
              className="md:col-span-2"
            />
            <select
              value={clientId}
              onChange={(e) => setClientId(e.target.value)}
              className="h-9 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 text-xs"
            >
              <option value="">Sem cliente</option>
              {(clientsQuery.data ?? []).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.fullName}
                </option>
              ))}
            </select>
            <select
              value={caseId}
              onChange={(e) => setCaseId(e.target.value)}
              className="h-9 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 text-xs"
            >
              <option value="">Sem caso</option>
              {(casesQuery.data ?? []).map((cs) => (
                <option key={cs.id} value={cs.id}>
                  {cs.caseCode} — {cs.title}
                </option>
              ))}
            </select>
            <div className="flex gap-1.5">
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as typeof priority)}
                className="h-9 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 text-xs flex-1"
              >
                <option value="low">Baixa</option>
                <option value="medium">Média</option>
                <option value="high">Alta</option>
                <option value="urgent">Urgente</option>
              </select>
              <Input
                type="date"
                value={dueAt}
                onChange={(e) => setDueAt(e.target.value)}
                className="w-32 text-xs"
              />
            </div>
            <Button type="submit">
              <Plus className="h-3.5 w-3.5" />
              Adicionar
            </Button>
          </form>
        </CardContent>
      </Card>

      <div className="flex flex-wrap gap-2">
        <div className="relative flex-1 min-w-52 max-w-sm">
          <Search className="h-3.5 w-3.5 absolute left-3 top-2.5 text-[var(--text-secondary)]" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filtrar tarefas..."
            className="pl-8"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="h-9 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 text-xs"
        >
          <option value="all">Todas</option>
          <option value="todo">A fazer</option>
          <option value="doing">Em andamento</option>
          <option value="done">Concluídas</option>
        </select>
      </div>

      <Card>
        <CardContent className="divide-y divide-[var(--border-subtle)] p-0">
          {(tasksQuery.data ?? []).length === 0 ? (
            <div className="p-6 text-center text-xs text-[var(--text-secondary)]">
              Nenhuma tarefa encontrada.
            </div>
          ) : (
            (tasksQuery.data ?? []).map((t) => (
              <div key={t.id} className="px-4 py-2.5 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <button
                    type="button"
                    onClick={() => void toggleDone(t.id, t.status)}
                    className="text-[var(--text-secondary)] hover:text-[#168B76] cursor-pointer"
                    aria-label="Alternar conclusão"
                  >
                    {t.status === 'done' ? (
                      <CheckCircle2 className="h-4 w-4 text-[#168B76]" />
                    ) : (
                      <Circle className="h-4 w-4" />
                    )}
                  </button>
                  <div className="min-w-0">
                    <div
                      className={`text-xs font-medium truncate ${
                        t.status === 'done' ? 'line-through text-[var(--text-secondary)]' : ''
                      }`}
                    >
                      {t.title}
                    </div>
                    <div className="text-[11px] text-[var(--text-secondary)]">
                      {[t.clientName, t.caseCode, t.dueAt ? `Venc.: ${t.dueAt.slice(0, 10)}` : null]
                        .filter(Boolean)
                        .join(' • ') || 'Sem vínculo'}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <Badge variant={t.priority === 'urgent' || t.priority === 'high' ? 'danger' : 'neutral'}>
                    {t.priority}
                  </Badge>
                  <button
                    type="button"
                    onClick={() => void handleDelete(t.id)}
                    className="text-[var(--text-secondary)] hover:text-[#B91C1C] cursor-pointer"
                    title="Excluir tarefa"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}
