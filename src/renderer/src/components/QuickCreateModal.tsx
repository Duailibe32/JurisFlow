import { useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckSquare, Clock, MessageSquarePlus, Plus, X } from 'lucide-react';
import type { CountingRegime } from '@core/deadlines/calculator';
import { Alert } from './ui/Badge';
import { Button } from './ui/Button';
import { FieldLabel, Input, Select } from './ui/Input';
import { unwrapIpc } from '../lib/ipc';

type QuickTab = 'deadline' | 'task' | 'appointment';

export function QuickCreateModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<QuickTab>('deadline');
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Prazo rápido
  const [dlTitle, setDlTitle] = useState('');
  const [dlDate, setDlDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [dlRegime, setDlRegime] = useState<CountingRegime>('cpc_dias_uteis');
  const [dlAmount, setDlAmount] = useState(15);
  const [dlCaseId, setDlCaseId] = useState('');

  // Tarefa rápida
  const [taskTitle, setTaskTitle] = useState('');
  const [taskPriority, setTaskPriority] = useState<'low' | 'medium' | 'high' | 'urgent'>('medium');
  const [taskDueAt, setTaskDueAt] = useState('');
  const [taskCaseId, setTaskCaseId] = useState('');

  // Atendimento rápido
  const [aptClientId, setAptClientId] = useState('');
  const [aptCaseId, setAptCaseId] = useState('');
  const [aptChannel, setAptChannel] = useState<'presencial' | 'video' | 'whatsapp' | 'telefone'>(
    'presencial',
  );
  const [aptSummary, setAptSummary] = useState('');

  const clientsQuery = useQuery({
    queryKey: ['quick-clients'],
    queryFn: () => unwrapIpc(window.jurisflow.clients.list({ search: '', status: 'active' })),
    enabled: open,
  });

  const casesQuery = useQuery({
    queryKey: ['quick-cases'],
    queryFn: () => unwrapIpc(window.jurisflow.cases.list({ search: '', status: 'all' })),
    enabled: open,
  });

  if (!open) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    setSaving(true);

    try {
      if (tab === 'deadline') {
        const chosenCase = (casesQuery.data ?? []).find((c) => c.id === dlCaseId);
        await unwrapIpc(
          window.jurisflow.deadlines.create({
            title: dlTitle.trim(),
            deadlineType: 'Criação Rápida',
            caseId: chosenCase?.id ?? null,
            clientId: chosenCase?.clientId ?? null,
            initialEventDate: dlDate,
            infoSource: 'Criação Rápida (Ctrl+N)',
            countingRegime: dlRegime,
            amount: Math.max(1, dlAmount),
            unit: dlRegime === 'horas' ? 'hours' : 'days',
            courtCalendarId: 'cal-br-nacional-base',
            priority: 'high',
            notes: 'Criado via atalho Ctrl+N (aguardando confirmação humana).',
          }),
        );
        setDlTitle('');
        await queryClient.invalidateQueries({ queryKey: ['deadlines'] });
        await queryClient.invalidateQueries({ queryKey: ['dashboard-summary'] });
        setSuccessMsg('Prazo preliminar criado! Confirme-o na Central de Prazos.');
      } else if (tab === 'task') {
        const chosenCase = (casesQuery.data ?? []).find((c) => c.id === taskCaseId);
        await unwrapIpc(
          window.jurisflow.tasks.create({
            title: taskTitle.trim(),
            caseId: chosenCase?.id ?? null,
            clientId: chosenCase?.clientId ?? null,
            priority: taskPriority,
            status: 'todo',
            dueAt: taskDueAt || null,
          }),
        );
        setTaskTitle('');
        await queryClient.invalidateQueries({ queryKey: ['tasks'] });
        await queryClient.invalidateQueries({ queryKey: ['my-day'] });
        await queryClient.invalidateQueries({ queryKey: ['dashboard-summary'] });
        setSuccessMsg('Tarefa registrada com sucesso.');
      } else {
        const clientId = aptClientId || clientsQuery.data?.[0]?.id || '';
        if (!clientId) {
          throw new Error('Selecione um cliente cadastrado para registrar o atendimento.');
        }
        await unwrapIpc(
          window.jurisflow.appointments.create({
            clientId,
            caseId: aptCaseId || null,
            title: aptSummary.trim().slice(0, 80) || 'Atendimento rápido',
            channel: aptChannel,
            attendanceAt: new Date().toISOString().slice(0, 16),
            summary: aptSummary.trim(),
            status: 'realizado',
          }),
        );
        setAptSummary('');
        await queryClient.invalidateQueries({ queryKey: ['appointments'] });
        await queryClient.invalidateQueries({ queryKey: ['dashboard-summary'] });
        setSuccessMsg('Atendimento registrado no prontuário.');
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao salvar registro rápido.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-xl p-5 space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-2.5">
          <div>
            <h3 className="text-sm font-semibold">Criação Rápida Global (Ctrl + N)</h3>
            <p className="text-[11px] text-[var(--text-secondary)]">
              Lance um prazo, tarefa ou atendimento em segundos sem sair da tela atual.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex gap-1.5">
          {(
            [
              { id: 'deadline', label: 'Novo Prazo', icon: Clock },
              { id: 'task', label: 'Nova Tarefa', icon: CheckSquare },
              { id: 'appointment', label: 'Novo Atendimento', icon: MessageSquarePlus },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            return (
              <Button
                key={item.id}
                type="button"
                size="sm"
                variant={tab === item.id ? 'primary' : 'outline'}
                onClick={() => {
                  setTab(item.id);
                  setErrorMsg(null);
                  setSuccessMsg(null);
                }}
              >
                <Icon className="h-3.5 w-3.5" />
                {item.label}
              </Button>
            );
          })}
        </div>

        {errorMsg && <Alert variant="danger">{errorMsg}</Alert>}
        {successMsg && <Alert variant="success">{successMsg}</Alert>}

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3 text-xs">
          {tab === 'deadline' && (
            <>
              <div>
                <FieldLabel required>Descrição do Prazo</FieldLabel>
                <Input
                  autoFocus
                  required
                  value={dlTitle}
                  onChange={(e) => setDlTitle(e.target.value)}
                  placeholder="Ex.: Protocolar Réplica ou Recurso"
                />
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <FieldLabel required>Data inicial</FieldLabel>
                  <Input
                    type="date"
                    required
                    value={dlDate}
                    onChange={(e) => setDlDate(e.target.value)}
                  />
                </div>
                <div>
                  <FieldLabel>Regime</FieldLabel>
                  <Select
                    value={dlRegime}
                    onChange={(e) => setDlRegime(e.target.value as CountingRegime)}
                  >
                    <option value="cpc_dias_uteis">CPC (dias úteis)</option>
                    <option value="clt_dias_uteis">CLT (dias úteis)</option>
                    <option value="penal_dias_corridos">Penal (corridos)</option>
                    <option value="administrativo_inss">INSS / Adm</option>
                    <option value="horas">Horas</option>
                  </Select>
                </div>
                <div>
                  <FieldLabel>Qtd.</FieldLabel>
                  <Input
                    type="number"
                    min={1}
                    max={365}
                    value={dlAmount}
                    onChange={(e) => setDlAmount(Number(e.target.value) || 1)}
                  />
                </div>
              </div>
              <div>
                <FieldLabel>Caso Jurídico (opcional)</FieldLabel>
                <Select value={dlCaseId} onChange={(e) => setDlCaseId(e.target.value)}>
                  <option value="">Sem vínculo específico</option>
                  {(casesQuery.data ?? []).map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.caseCode} — {c.title}
                    </option>
                  ))}
                </Select>
              </div>
            </>
          )}

          {tab === 'task' && (
            <>
              <div>
                <FieldLabel required>Título da Tarefa</FieldLabel>
                <Input
                  autoFocus
                  required
                  value={taskTitle}
                  onChange={(e) => setTaskTitle(e.target.value)}
                  placeholder="Ex.: Solicitar extrato CNIS ao cliente"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <FieldLabel>Prioridade</FieldLabel>
                  <Select
                    value={taskPriority}
                    onChange={(e) => setTaskPriority(e.target.value as typeof taskPriority)}
                  >
                    <option value="low">Baixa</option>
                    <option value="medium">Média</option>
                    <option value="high">Alta</option>
                    <option value="urgent">Urgente</option>
                  </Select>
                </div>
                <div>
                  <FieldLabel>Data limite (opcional)</FieldLabel>
                  <Input
                    type="date"
                    value={taskDueAt}
                    onChange={(e) => setTaskDueAt(e.target.value)}
                  />
                </div>
              </div>
              <div>
                <FieldLabel>Caso Jurídico (opcional)</FieldLabel>
                <Select value={taskCaseId} onChange={(e) => setTaskCaseId(e.target.value)}>
                  <option value="">Sem vínculo específico</option>
                  {(casesQuery.data ?? []).map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.caseCode} — {c.title}
                    </option>
                  ))}
                </Select>
              </div>
            </>
          )}

          {tab === 'appointment' && (
            <>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <FieldLabel required>Cliente</FieldLabel>
                  <Select
                    value={aptClientId || clientsQuery.data?.[0]?.id || ''}
                    onChange={(e) => setAptClientId(e.target.value)}
                  >
                    {(clientsQuery.data ?? []).map((cl) => (
                      <option key={cl.id} value={cl.id}>
                        {cl.fullName}
                      </option>
                    ))}
                  </Select>
                </div>
                <div>
                  <FieldLabel>Canal</FieldLabel>
                  <Select
                    value={aptChannel}
                    onChange={(e) => setAptChannel(e.target.value as typeof aptChannel)}
                  >
                    <option value="presencial">Presencial</option>
                    <option value="whatsapp">WhatsApp</option>
                    <option value="video">Videochamada</option>
                    <option value="telefone">Telefone</option>
                  </Select>
                </div>
              </div>
              <div>
                <FieldLabel>Caso (opcional)</FieldLabel>
                <Select value={aptCaseId} onChange={(e) => setAptCaseId(e.target.value)}>
                  <option value="">Atendimento inicial / Geral</option>
                  {(casesQuery.data ?? []).map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.caseCode} — {c.title}
                    </option>
                  ))}
                </Select>
              </div>
              <div>
                <FieldLabel required>Resumo do Atendimento</FieldLabel>
                <textarea
                  rows={3}
                  required
                  value={aptSummary}
                  onChange={(e) => setAptSummary(e.target.value)}
                  placeholder="Relato breve do que foi tratado com o cliente..."
                  className="w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2 text-xs"
                />
              </div>
            </>
          )}

          <div className="flex justify-end gap-2 pt-3 border-t border-[var(--border-subtle)]">
            <Button type="button" variant="outline" onClick={onClose}>
              Fechar
            </Button>
            <Button type="submit" disabled={saving}>
              <Plus className="h-3.5 w-3.5" />
              {saving ? 'Salvando...' : 'Salvar Agora'}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
