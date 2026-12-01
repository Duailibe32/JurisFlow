import { useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Play, Plus, ShieldCheck, Trash2, Workflow } from 'lucide-react';
import type { AutomationRuleDto } from '@shared/schemas/finance';
import { Alert, Badge, Switch } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardHeader } from '../../components/ui/Card';
import { FieldLabel, Input, Select } from '../../components/ui/Input';
import { unwrapIpc } from '../../lib/ipc';

const TRIGGER_LABELS: Record<AutomationRuleDto['triggerEvent'], string> = {
  'case.created': 'Caso criado',
  'deadline.created': 'Prazo cadastrado',
  'document.approved': 'Documento aprovado na triagem',
  'payment.received': 'Pagamento registrado',
  'appointment.created': 'Atendimento registrado',
  'card.moved': 'Cartão movido no Kanban',
};

export function AutomationsPage() {
  const queryClient = useQueryClient();
  const [feedback, setFeedback] = useState<{ type: 'success' | 'danger'; msg: string } | null>(null);

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [triggerEvent, setTriggerEvent] =
    useState<AutomationRuleDto['triggerEvent']>('case.created');
  const [conditionArea, setConditionArea] = useState('');
  const [actionType, setActionType] =
    useState<AutomationRuleDto['actions'][number]['type']>('create_task');
  const [actionTitle, setActionTitle] = useState('');
  const [actionBody, setActionBody] = useState('');

  const rulesQuery = useQuery({
    queryKey: ['automations-rules'],
    queryFn: () => unwrapIpc(window.jurisflow.automations.listRules()),
  });

  const runsQuery = useQuery({
    queryKey: ['automations-runs'],
    queryFn: () => unwrapIpc(window.jurisflow.automations.listRuns()),
  });

  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ['automations-rules'] });
    await queryClient.invalidateQueries({ queryKey: ['automations-runs'] });
  };

  const handleToggle = async (
    rule: AutomationRuleDto,
    field: 'isEnabled' | 'testMode',
    nextVal: boolean,
  ) => {
    setFeedback(null);
    try {
      await unwrapIpc(
        window.jurisflow.automations.updateRule({
          id: rule.id,
          [field]: nextVal,
        }),
      );
      await refresh();
    } catch (err) {
      setFeedback({
        type: 'danger',
        msg: err instanceof Error ? err.message : 'Erro ao atualizar regra.',
      });
    }
  };

  const handleSimulate = async (rule: AutomationRuleDto) => {
    setFeedback(null);
    try {
      const run = await unwrapIpc(
        window.jurisflow.automations.testRule({
          automationId: rule.id,
          samplePayload: {
            title: 'Caso / Evento de Simulação',
            clientName: 'Cliente Exemplo',
            legalAreaCode:
              rule.conditions.find((c) => c.field === 'legalAreaCode')?.value ?? 'previdenciario',
            receiptNumber: 'REC-2026-0001',
            amountBrl: 'R$ 1.000,00',
          },
        }),
      );
      await refresh();
      setFeedback({
        type: 'success',
        msg: `Simulação dry-run registrada: ${run.executedActions.join(' | ')}`,
      });
    } catch (err) {
      setFeedback({
        type: 'danger',
        msg: err instanceof Error ? err.message : 'Erro ao testar regra.',
      });
    }
  };

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    try {
      const conditions: AutomationRuleDto['conditions'] = conditionArea.trim()
        ? [{ field: 'legalAreaCode', operator: 'eq', value: conditionArea.trim() }]
        : [];
      await unwrapIpc(
        window.jurisflow.automations.createRule({
          name,
          description,
          triggerEvent,
          conditions,
          actions: [
            {
              type: actionType,
              title: actionTitle,
              body: actionBody || 'Executado por regra local do JurisFlow.',
              priority: 'medium',
            },
          ],
          isEnabled: false,
          testMode: true,
        }),
      );
      setName('');
      setDescription('');
      setActionTitle('');
      setActionBody('');
      await refresh();
      setFeedback({
        type: 'success',
        msg: 'Regra criada em Modo de Teste (dry-run) e desabilitada por segurança.',
      });
    } catch (err) {
      setFeedback({
        type: 'danger',
        msg: err instanceof Error ? err.message : 'Erro ao criar automação.',
      });
    }
  };

  const handleDelete = async (id: string) => {
    setFeedback(null);
    try {
      await unwrapIpc(window.jurisflow.automations.deleteRule(id));
      await refresh();
    } catch (err) {
      setFeedback({
        type: 'danger',
        msg: err instanceof Error ? err.message : 'Erro ao excluir regra.',
      });
    }
  };

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-lg font-semibold">Motor de Automações Locais</h1>
        <p className="text-xs text-[var(--text-secondary)]">
          Regras internas idempotentes para criação de tarefas, alertas e registros de auditoria.
        </p>
      </div>

      <Alert variant="info">
        <ShieldCheck className="h-3.5 w-3.5 inline mr-1.5" />
        Proteção ativa: o motor de automações atua exclusivamente no banco local (tarefas,
        notificações e comentários internos) e nunca envia mensagens, e-mails ou dados para fora da
        máquina.
      </Alert>

      {feedback && (
        <Alert variant={feedback.type === 'success' ? 'success' : 'danger'}>{feedback.msg}</Alert>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <Card className="lg:col-span-7">
          <CardHeader>
            <span className="text-sm font-semibold">Regras Configuradas</span>
          </CardHeader>
          <CardContent className="space-y-2.5 text-xs">
            {(rulesQuery.data ?? []).map((rule) => (
              <div
                key={rule.id}
                className="p-3 rounded border border-[var(--border-subtle)] space-y-2"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="font-semibold flex items-center gap-2">
                      <Workflow className="h-3.5 w-3.5 text-[#D6B47A]" />
                      <span>{rule.name}</span>
                    </div>
                    <div className="text-[11px] text-[var(--text-secondary)] mt-0.5">
                      Gatilho: <strong>{TRIGGER_LABELS[rule.triggerEvent]}</strong> •{' '}
                      {rule.description}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant={rule.testMode ? 'accent' : 'success'}>
                      {rule.testMode ? 'Modo Teste (Dry-Run)' : 'Produção Local'}
                    </Badge>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-1 border-t border-[var(--border-subtle)]">
                  <div className="flex items-center gap-4">
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <Switch
                        checked={rule.isEnabled}
                        onChange={(v) => void handleToggle(rule, 'isEnabled', v)}
                        label="Ativa"
                      />
                      <span>Ativa</span>
                    </label>
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <Switch
                        checked={rule.testMode}
                        onChange={(v) => void handleToggle(rule, 'testMode', v)}
                        label="Modo teste"
                      />
                      <span>Dry-Run</span>
                    </label>
                  </div>

                  <div className="flex items-center gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => void handleSimulate(rule)}
                    >
                      <Play className="h-3 w-3" />
                      Simular Agora
                    </Button>
                    {!rule.id.startsWith('auto-sys-') && (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => void handleDelete(rule.id)}
                        title="Excluir regra"
                      >
                        <Trash2 className="h-3.5 w-3.5 text-[#B91C1C]" />
                      </Button>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card className="lg:col-span-5">
          <CardHeader>
            <span className="text-sm font-semibold">Nova Regra Local</span>
          </CardHeader>
          <CardContent>
            <form onSubmit={(e) => void handleCreate(e)} className="space-y-2.5 text-xs">
              <div>
                <FieldLabel required>Nome da regra</FieldLabel>
                <Input value={name} onChange={(e) => setName(e.target.value)} required />
              </div>
              <div>
                <FieldLabel>Descrição</FieldLabel>
                <Input value={description} onChange={(e) => setDescription(e.target.value)} />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <FieldLabel>Quando ocorrer</FieldLabel>
                  <Select
                    value={triggerEvent}
                    onChange={(e) =>
                      setTriggerEvent(e.target.value as AutomationRuleDto['triggerEvent'])
                    }
                  >
                    <option value="case.created">Caso criado</option>
                    <option value="deadline.created">Prazo cadastrado</option>
                    <option value="payment.received">Pagamento registrado</option>
                    <option value="appointment.created">Atendimento registrado</option>
                  </Select>
                </div>
                <div>
                  <FieldLabel>Filtro Área (opcional)</FieldLabel>
                  <Input
                    value={conditionArea}
                    onChange={(e) => setConditionArea(e.target.value)}
                    placeholder="Ex.: previdenciario"
                  />
                </div>
              </div>
              <div>
                <FieldLabel>Ação Local Permitida</FieldLabel>
                <Select
                  value={actionType}
                  onChange={(e) =>
                    setActionType(
                      e.target.value as AutomationRuleDto['actions'][number]['type'],
                    )
                  }
                >
                  <option value="create_task">Criar Tarefa Interna</option>
                  <option value="create_notification">Gerar Notificação no Sistema</option>
                  <option value="log_audit">Gravar Registro de Auditoria</option>
                </Select>
              </div>
              <div>
                <FieldLabel required>Título da ação (aceita {'{{title}}'})</FieldLabel>
                <Input
                  value={actionTitle}
                  onChange={(e) => setActionTitle(e.target.value)}
                  placeholder="Ex.: Conferir documentos de {{clientName}}"
                  required
                />
              </div>
              <div>
                <FieldLabel>Detalhamento</FieldLabel>
                <Input value={actionBody} onChange={(e) => setActionBody(e.target.value)} />
              </div>
              <Button type="submit" className="w-full">
                <Plus className="h-3.5 w-3.5" />
                Criar Regra (Modo Teste)
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <span className="text-sm font-semibold">Histórico de Execuções & Idempotência</span>
        </CardHeader>
        <CardContent className="space-y-1.5 max-h-64 overflow-y-auto text-xs">
          {(runsQuery.data ?? []).length === 0 ? (
            <div className="text-[var(--text-secondary)] py-4 text-center">
              Nenhuma execução registrada ainda. Use &quot;Simular Agora&quot; acima para testar sem
              efeitos colaterais.
            </div>
          ) : (
            (runsQuery.data ?? []).map((run) => (
              <div
                key={run.id}
                className="p-2 rounded bg-[var(--bg-elevated)] flex flex-wrap items-center justify-between gap-2"
              >
                <div>
                  <span className="font-semibold">{run.automationName}</span>
                  <div className="text-[11px] text-[var(--text-secondary)]">
                    {run.executedActions.join(' | ')}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Badge
                    variant={
                      run.status === 'success'
                        ? 'success'
                        : run.status === 'dry_run'
                          ? 'accent'
                          : 'neutral'
                    }
                  >
                    {run.status}
                  </Badge>
                  <span className="font-mono text-[10px] text-[var(--text-secondary)]">
                    {run.executedAt.slice(0, 19)}
                  </span>
                </div>
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}
