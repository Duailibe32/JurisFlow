import { useRef, useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CheckCircle2,
  Coins,
  FileDown,
  FileSpreadsheet,
  Plus,
  Receipt,
  ShieldAlert,
  Timer,
  Trash2,
  Wallet,
} from 'lucide-react';
import type { FeeContractDto, FinancialEntryDto, PaymentDto } from '@shared/schemas/finance';
import { Alert, Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardHeader } from '../../components/ui/Card';
import { FieldLabel, Input, Select } from '../../components/ui/Input';
import { unwrapIpc } from '../../lib/ipc';

type FinanceTab = 'overview' | 'contracts' | 'entries' | 'payments' | 'time_tracking';

function formatDurationLabel(totalSeconds: number): string {
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  return `${h}h ${String(m).padStart(2, '0')}m`;
}

function formatBrl(cents: number): string {
  return (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function parseReaisToCents(raw: string): number {
  const normalized = raw.replace(/\./g, '').replace(',', '.').replace(/[^\d.-]/g, '');
  const val = Number.parseFloat(normalized);
  if (!Number.isFinite(val) || val <= 0) return 0;
  return Math.round(val * 100);
}

export function FinancePage() {
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState<FinanceTab>('overview');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'danger'; msg: string } | null>(null);

  // Novo contrato de honorários
  const [contractClientId, setContractClientId] = useState('');
  const [contractCaseId, setContractCaseId] = useState('');
  const [contractTitle, setContractTitle] = useState('');
  const [contractFeeType, setContractFeeType] = useState<FeeContractDto['feeType']>('contractual');
  const [contractOwner, setContractOwner] = useState<FeeContractDto['ownershipType']>('office');
  const [contractReais, setContractReais] = useState('3000,00');
  const [contractInstallments, setContractInstallments] = useState('3');
  const [contractFirstDue, setContractFirstDue] = useState(() =>
    new Date().toISOString().slice(0, 10),
  );

  // Novo lançamento avulso
  const [entryClientId, setEntryClientId] = useState('');
  const [entryCaseId, setEntryCaseId] = useState('');
  const [entryKind, setEntryKind] = useState<FinancialEntryDto['entryKind']>('expense');
  const [entryOwner, setEntryOwner] = useState<FinancialEntryDto['ownershipType']>('office');
  const [entryCategory, setEntryCategory] = useState('Operacional');
  const [entryDesc, setEntryDesc] = useState('');
  const [entryReais, setEntryReais] = useState('');
  const [entryDueDate, setEntryDueDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [entrySettledNow, setEntrySettledNow] = useState(true);

  const [paymentMethod, setPaymentMethod] = useState<PaymentDto['paymentMethod']>('pix');
  const [submitting, setSubmitting] = useState(false);

  // Time Tracking (Horas Trabalhadas)
  const [tmCaseId, setTmCaseId] = useState('');
  const [tmDesc, setTmDesc] = useState('');
  const [tmMinutes, setTmMinutes] = useState('60');
  const [tmRateReais, setTmRateReais] = useState('250,00');
  const [selectedTimeIds, setSelectedTimeIds] = useState<string[]>([]);
  const [billDueDate, setBillDueDate] = useState(() => new Date().toISOString().slice(0, 10));

  const timeQuery = useQuery({
    queryKey: ['time-tracking'],
    queryFn: () => unwrapIpc(window.jurisflow.timeTracking.list()),
  });

  const summaryQuery = useQuery({
    queryKey: ['finance-summary'],
    queryFn: () => unwrapIpc(window.jurisflow.finance.getSummary()),
  });

  const contractsQuery = useQuery({
    queryKey: ['finance-contracts'],
    queryFn: () => unwrapIpc(window.jurisflow.finance.listContracts()),
  });

  const entriesQuery = useQuery({
    queryKey: ['finance-entries'],
    queryFn: () => unwrapIpc(window.jurisflow.finance.listEntries()),
  });

  const paymentsQuery = useQuery({
    queryKey: ['finance-payments'],
    queryFn: () => unwrapIpc(window.jurisflow.finance.listPayments()),
  });

  const clientsQuery = useQuery({
    queryKey: ['clients-mini'],
    queryFn: () => unwrapIpc(window.jurisflow.clients.list({ search: '', status: 'active' })),
  });

  const casesQuery = useQuery({
    queryKey: ['cases-mini'],
    queryFn: () => unwrapIpc(window.jurisflow.cases.list({ search: '', status: 'all' })),
  });

  const refreshFinance = async () => {
    await queryClient.invalidateQueries({ queryKey: ['finance-summary'] });
    await queryClient.invalidateQueries({ queryKey: ['finance-contracts'] });
    await queryClient.invalidateQueries({ queryKey: ['finance-entries'] });
    await queryClient.invalidateQueries({ queryKey: ['finance-payments'] });
    await queryClient.invalidateQueries({ queryKey: ['dashboard-summary'] });
  };

  const handleCreateContract = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setFeedback(null);
    const totalAmountCents = parseReaisToCents(contractReais);
    const installmentsCount = Number.parseInt(contractInstallments, 10) || 1;
    if (!contractClientId || totalAmountCents <= 0) {
      setFeedback({ type: 'danger', msg: 'Selecione cliente e informe valor positivo válido.' });
      return;
    }
    setSubmitting(true);
    try {
      await unwrapIpc(
        window.jurisflow.finance.createContract({
          clientId: contractClientId,
          caseId: contractCaseId || null,
          title: contractTitle,
          feeType: contractFeeType,
          ownershipType: contractOwner,
          totalAmountCents,
          installmentsCount,
          firstDueDate: contractFirstDue,
        }),
      );
      setContractTitle('');
      await refreshFinance();
      setFeedback({ type: 'success', msg: 'Contrato financeiro e parcelas criados.' });
    } catch (err) {
      setFeedback({
        type: 'danger',
        msg: err instanceof Error ? err.message : 'Erro ao criar contrato.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateEntry = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setFeedback(null);
    const amountCents = parseReaisToCents(entryReais);
    if (amountCents <= 0) {
      setFeedback({ type: 'danger', msg: 'Informe valor positivo válido para o lançamento.' });
      return;
    }
    setSubmitting(true);
    try {
      await unwrapIpc(
        window.jurisflow.finance.createEntry({
          clientId: entryClientId || null,
          caseId: entryCaseId || null,
          entryKind,
          ownershipType: entryOwner,
          category: entryCategory,
          description: entryDesc,
          amountCents,
          dueDate: entryDueDate,
          settledImmediately: entrySettledNow,
        }),
      );
      setEntryDesc('');
      setEntryReais('');
      await refreshFinance();
      setFeedback({ type: 'success', msg: 'Lançamento financeiro registrado em centavos.' });
    } catch (err) {
      setFeedback({
        type: 'danger',
        msg: err instanceof Error ? err.message : 'Erro ao registrar lançamento.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const paymentRequests = useRef(new Map<string, string>());
  const requestIdFor = (key: string): string => {
    const requestId = paymentRequests.current.get(key) ?? crypto.randomUUID();
    paymentRequests.current.set(key, requestId);
    return requestId;
  };

  const handlePayInstallment = async (installmentId: string, remainingCents: number) => {
    if (submitting) return;
    setFeedback(null);
    setSubmitting(true);
    try {
      const payment = await unwrapIpc(
        window.jurisflow.finance.recordPayment({
          requestId: requestIdFor(installmentId + ':' + remainingCents + ':' + paymentMethod),
          installmentId,
          amountCents: remainingCents,
          paymentMethod,
        }),
      );
      await refreshFinance();
      setFeedback({
        type: 'success',
        msg: `Pagamento registrado (${payment.receiptNumber}). Recibo PDF salvo e cifrado no Cofre.`,
      });
    } catch (err) {
      setFeedback({
        type: 'danger',
        msg: err instanceof Error ? err.message : 'Erro ao registrar pagamento.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handlePayEntry = async (entryId: string, amountCents: number) => {
    if (submitting) return;
    setFeedback(null);
    setSubmitting(true);
    try {
      const payment = await unwrapIpc(
        window.jurisflow.finance.recordPayment({
          requestId: requestIdFor(entryId + ':' + amountCents + ':' + paymentMethod),
          financialEntryId: entryId,
          amountCents,
          paymentMethod,
        }),
      );
      await refreshFinance();
      setFeedback({
        type: 'success',
        msg: `Lançamento quitado (${payment.receiptNumber}) com recibo PDF salvo no Cofre.`,
      });
    } catch (err) {
      setFeedback({
        type: 'danger',
        msg: err instanceof Error ? err.message : 'Erro ao quitar lançamento.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleExportLedger = async (format: 'csv' | 'xlsx') => {
    setFeedback(null);
    try {
      const targetPath = await unwrapIpc(
        window.jurisflow.system.selectSaveFile('livro-caixa-jurisflow', format),
      );
      if (!targetPath) return;
      const saved = await unwrapIpc(
        window.jurisflow.finance.exportLedger({ format, targetPath, ownershipType: 'all' }),
      );
      setFeedback({ type: 'success', msg: `Livro-caixa exportado em ${saved}.` });
    } catch (err) {
      setFeedback({
        type: 'danger',
        msg: err instanceof Error ? err.message : 'Erro ao exportar livro-caixa.',
      });
    }
  };

  const handleExportReceipt = async (payment: PaymentDto) => {
    setFeedback(null);
    try {
      const targetPath = await unwrapIpc(
        window.jurisflow.system.selectSaveFile(payment.receiptNumber, 'pdf'),
      );
      if (!targetPath) return;
      const saved = await unwrapIpc(
        window.jurisflow.finance.exportReceipt({ paymentId: payment.id, targetPath }),
      );
      setFeedback({ type: 'success', msg: `Recibo PDF exportado em ${saved}.` });
    } catch (err) {
      setFeedback({
        type: 'danger',
        msg: err instanceof Error ? err.message : 'Erro ao exportar recibo PDF.',
      });
    }
  };

  const summary = summaryQuery.data;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-semibold">Financeiro Jurídico (Centavos Inteiros)</h1>
          <p className="text-xs text-[var(--text-secondary)]">
            Controle contábil com separação estrita entre Receita/Despesas do Escritório e Valores
            de Clientes (terceiros), recibos PDF cifrados e rentabilidade por área.
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              ['overview', 'Fluxo de Caixa'],
              ['contracts', 'Contratos & Parcelas'],
              ['entries', 'Lançamentos'],
              ['payments', 'Recibos & Quitações'],
              ['time_tracking', 'Horas Trabalhadas'],
            ] as const
          ).map(([tabId, label]) => (
            <Button
              key={tabId}
              size="sm"
              variant={activeTab === tabId ? 'primary' : 'outline'}
              onClick={() => setActiveTab(tabId)}
            >
              {label}
            </Button>
          ))}
        </div>
      </div>

      {feedback && (
        <Alert variant={feedback.type === 'success' ? 'success' : 'danger'}>{feedback.msg}</Alert>
      )}

      {activeTab === 'overview' && summary && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <Card>
              <CardHeader className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-sm font-semibold">
                  <Wallet className="h-4 w-4 text-[#168B76]" />
                  <span>Contabilidade do Escritório (Receita Própria)</span>
                </div>
                <Badge variant="success">Receita Própria</Badge>
              </CardHeader>
              <CardContent className="grid grid-cols-2 gap-3 text-xs">
                <div className="p-2.5 rounded bg-[var(--bg-elevated)]">
                  <div className="text-[var(--text-secondary)]">Honorários a receber</div>
                  <div className="text-base font-semibold mt-0.5">
                    {formatBrl(summary.office.receivableCents)}
                  </div>
                  <div className="text-[11px] text-[#B91C1C]">
                    Em atraso: {formatBrl(summary.office.overdueCents)}
                  </div>
                </div>
                <div className="p-2.5 rounded bg-[var(--bg-elevated)]">
                  <div className="text-[var(--text-secondary)]">Recebido no mês</div>
                  <div className="text-base font-semibold text-[#168B76] mt-0.5">
                    {formatBrl(summary.office.receivedMonthCents)}
                  </div>
                  <div className="text-[11px] text-[var(--text-secondary)]">
                    Acumulado: {formatBrl(summary.office.totalReceivedCents)}
                  </div>
                </div>
                <div className="p-2.5 rounded bg-[var(--bg-elevated)]">
                  <div className="text-[var(--text-secondary)]">Despesas no mês</div>
                  <div className="text-base font-semibold mt-0.5">
                    {formatBrl(summary.office.expensesMonthCents)}
                  </div>
                </div>
                <div className="p-2.5 rounded bg-[var(--bg-elevated)]">
                  <div className="text-[var(--text-secondary)]">Resultado líquido mensal</div>
                  <div className="text-base font-semibold mt-0.5">
                    {formatBrl(summary.office.netMonthCents)}
                  </div>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-sm font-semibold">
                  <ShieldAlert className="h-4 w-4 text-[#D6B47A]" />
                  <span>Valores de Clientes &amp; Repasses (Terceiros)</span>
                </div>
                <Badge variant="accent">Conta Terceiros Separada</Badge>
              </CardHeader>
              <CardContent className="space-y-3 text-xs">
                <div className="grid grid-cols-3 gap-2">
                  <div className="p-2.5 rounded bg-[var(--bg-elevated)]">
                    <div className="text-[var(--text-secondary)]">Entradas (Alvarás)</div>
                    <div className="text-sm font-semibold mt-0.5">
                      {formatBrl(summary.clientFunds.inflowCents)}
                    </div>
                  </div>
                  <div className="p-2.5 rounded bg-[var(--bg-elevated)]">
                    <div className="text-[var(--text-secondary)]">Repasses / Custas</div>
                    <div className="text-sm font-semibold mt-0.5">
                      {formatBrl(summary.clientFunds.outflowCents)}
                    </div>
                  </div>
                  <div className="p-2.5 rounded bg-[var(--bg-elevated)]">
                    <div className="text-[var(--text-secondary)]">Saldo sob guarda</div>
                    <div className="text-sm font-semibold text-[#D6B47A] mt-0.5">
                      {formatBrl(summary.clientFunds.balanceCents)}
                    </div>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => void handleExportLedger('csv')}
                  >
                    <FileSpreadsheet className="h-3.5 w-3.5" />
                    Exportar Livro-Caixa CSV
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => void handleExportLedger('xlsx')}
                  >
                    <FileSpreadsheet className="h-3.5 w-3.5" />
                    Exportar Livro-Caixa XLSX
                  </Button>
                </div>
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <span className="text-sm font-semibold">Rentabilidade por Área Jurídica (Escritório)</span>
            </CardHeader>
            <CardContent className="overflow-x-auto p-0">
              <table className="w-full text-xs text-left">
                <thead className="bg-[var(--bg-elevated)] text-[var(--text-secondary)]">
                  <tr>
                    <th className="px-4 py-2 font-medium">Área Jurídica</th>
                    <th className="px-4 py-2 font-medium">Contratado</th>
                    <th className="px-4 py-2 font-medium">Recebido</th>
                    <th className="px-4 py-2 font-medium">Despesas</th>
                    <th className="px-4 py-2 font-medium">Resultado Líquido</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {summary.profitabilityByArea.map((a) => (
                    <tr key={a.areaId}>
                      <td className="px-4 py-2 font-medium">{a.areaName}</td>
                      <td className="px-4 py-2">{formatBrl(a.contractedCents)}</td>
                      <td className="px-4 py-2 text-[#168B76]">{formatBrl(a.receivedCents)}</td>
                      <td className="px-4 py-2">{formatBrl(a.expensesCents)}</td>
                      <td className="px-4 py-2 font-semibold">{formatBrl(a.netCents)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </CardContent>
          </Card>
        </div>
      )}

      {activeTab === 'contracts' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <Card className="lg:col-span-4">
            <CardHeader>
              <span className="text-sm font-semibold">Novo Contrato de Honorários</span>
            </CardHeader>
            <CardContent>
              <form onSubmit={(e) => void handleCreateContract(e)} className="space-y-2.5 text-xs">
                <div>
                  <FieldLabel required>Cliente</FieldLabel>
                  <Select
                    value={contractClientId}
                    onChange={(e) => setContractClientId(e.target.value)}
                    required
                  >
                    <option value="">Selecionar cliente...</option>
                    {(clientsQuery.data ?? []).map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.fullName}
                      </option>
                    ))}
                  </Select>
                </div>
                <div>
                  <FieldLabel>Caso Jurídico (opcional)</FieldLabel>
                  <Select
                    value={contractCaseId}
                    onChange={(e) => setContractCaseId(e.target.value)}
                  >
                    <option value="">Sem vínculo</option>
                    {(casesQuery.data ?? []).map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.caseCode} — {c.title}
                      </option>
                    ))}
                  </Select>
                </div>
                <div>
                  <FieldLabel required>Descrição do Contrato</FieldLabel>
                  <Input
                    value={contractTitle}
                    onChange={(e) => setContractTitle(e.target.value)}
                    placeholder="Ex.: Honorários Aposentadoria"
                    required
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <FieldLabel>Tipo</FieldLabel>
                    <Select
                      value={contractFeeType}
                      onChange={(e) =>
                        setContractFeeType(e.target.value as FeeContractDto['feeType'])
                      }
                    >
                      <option value="contractual">Contratual</option>
                      <option value="sucumbencia">Sucumbência</option>
                      <option value="success">Ad Exitum</option>
                      <option value="consultation">Consulta</option>
                    </Select>
                  </div>
                  <div>
                    <FieldLabel>Conta</FieldLabel>
                    <Select
                      value={contractOwner}
                      onChange={(e) =>
                        setContractOwner(e.target.value as FeeContractDto['ownershipType'])
                      }
                    >
                      <option value="office">Escritório</option>
                      <option value="client_funds">Valores Cliente</option>
                    </Select>
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <FieldLabel required>Total (R$)</FieldLabel>
                    <Input
                      value={contractReais}
                      onChange={(e) => setContractReais(e.target.value)}
                      required
                    />
                  </div>
                  <div>
                    <FieldLabel required>Parcelas</FieldLabel>
                    <Input
                      type="number"
                      min={1}
                      max={120}
                      value={contractInstallments}
                      onChange={(e) => setContractInstallments(e.target.value)}
                      required
                    />
                  </div>
                  <div>
                    <FieldLabel required>1º Venc.</FieldLabel>
                    <Input
                      type="date"
                      value={contractFirstDue}
                      onChange={(e) => setContractFirstDue(e.target.value)}
                      required
                    />
                  </div>
                </div>
                <Button type="submit" className="w-full" disabled={submitting}>
                  <Plus className="h-3.5 w-3.5" />
                  {submitting ? 'Processando...' : 'Gerar Contrato e Parcelas'}
                </Button>
              </form>
            </CardContent>
          </Card>

          <Card className="lg:col-span-8">
            <CardHeader className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm font-semibold">Contratos e Parcelas</span>
              <div className="flex items-center gap-2 text-xs">
                <span>Forma ao quitar:</span>
                <Select
                  value={paymentMethod}
                  onChange={(e) =>
                    setPaymentMethod(e.target.value as PaymentDto['paymentMethod'])
                  }
                  className="h-8 w-36 text-xs"
                >
                  <option value="pix">PIX</option>
                  <option value="transferencia">Transferência</option>
                  <option value="boleto">Boleto</option>
                  <option value="cartao">Cartão</option>
                  <option value="dinheiro">Espécie</option>
                  <option value="alvara">Alvará</option>
                </Select>
              </div>
            </CardHeader>
            <CardContent className="space-y-3 max-h-[34rem] overflow-y-auto">
              {(contractsQuery.data ?? []).map((c) => (
                <div
                  key={c.id}
                  className="p-3 rounded border border-[var(--border-subtle)] space-y-2 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="font-semibold">{c.title}</span>
                      <span className="text-[var(--text-secondary)]"> • {c.clientName}</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Badge variant={c.ownershipType === 'office' ? 'success' : 'accent'}>
                        {c.ownershipType === 'office' ? 'Escritório' : 'Valores Cliente'}
                      </Badge>
                      <Badge variant="neutral">{formatBrl(c.totalAmountCents)}</Badge>
                    </div>
                  </div>
                  <div className="space-y-1">
                    {c.installments.map((inst) => {
                      const remaining = inst.amountCents - inst.paidCents;
                      return (
                        <div
                          key={inst.id}
                          className="flex flex-wrap items-center justify-between gap-2 px-2 py-1 rounded bg-[var(--bg-elevated)]"
                        >
                          <span>
                            Parcela {inst.installmentNumber}/{c.installmentsCount} • Venc.{' '}
                            {inst.dueDate} • {formatBrl(inst.amountCents)}
                          </span>
                          <div className="flex items-center gap-2">
                            <Badge
                              variant={
                                inst.status === 'paid'
                                  ? 'success'
                                  : inst.status === 'overdue'
                                    ? 'danger'
                                    : 'neutral'
                              }
                            >
                              {inst.status}
                            </Badge>
                            {remaining > 0 && (
                              <Button
                                size="sm"
                                disabled={submitting}
                                onClick={() => void handlePayInstallment(inst.id, remaining)}
                              >
                                <CheckCircle2 className="h-3 w-3" />
                                Quitar + Recibo PDF
                              </Button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      )}

      {activeTab === 'entries' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <Card className="lg:col-span-4">
            <CardHeader>
              <span className="text-sm font-semibold">Novo Lançamento Financeiro</span>
            </CardHeader>
            <CardContent>
              <form onSubmit={(e) => void handleCreateEntry(e)} className="space-y-2.5 text-xs">
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <FieldLabel>Tipo</FieldLabel>
                    <Select
                      value={entryKind}
                      onChange={(e) =>
                        setEntryKind(e.target.value as FinancialEntryDto['entryKind'])
                      }
                    >
                      <option value="expense">Despesa</option>
                      <option value="income">Receita / Entrada</option>
                      <option value="court_cost">Custa Processual</option>
                      <option value="reimbursement">Reembolso</option>
                    </Select>
                  </div>
                  <div>
                    <FieldLabel>Conta Contábil</FieldLabel>
                    <Select
                      value={entryOwner}
                      onChange={(e) =>
                        setEntryOwner(e.target.value as FinancialEntryDto['ownershipType'])
                      }
                    >
                      <option value="office">Escritório</option>
                      <option value="client_funds">Valores Cliente</option>
                    </Select>
                  </div>
                </div>
                <div>
                  <FieldLabel>Cliente (opcional)</FieldLabel>
                  <Select value={entryClientId} onChange={(e) => setEntryClientId(e.target.value)}>
                    <option value="">Sem vínculo</option>
                    {(clientsQuery.data ?? []).map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.fullName}
                      </option>
                    ))}
                  </Select>
                </div>
                <div>
                  <FieldLabel>Caso (opcional)</FieldLabel>
                  <Select value={entryCaseId} onChange={(e) => setEntryCaseId(e.target.value)}>
                    <option value="">Nenhum</option>
                    {(casesQuery.data ?? []).map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.caseCode} — {c.title}
                      </option>
                    ))}
                  </Select>
                </div>
                <div>
                  <FieldLabel>Categoria</FieldLabel>
                  <Input value={entryCategory} onChange={(e) => setEntryCategory(e.target.value)} />
                </div>
                <div>
                  <FieldLabel required>Descrição</FieldLabel>
                  <Input
                    value={entryDesc}
                    onChange={(e) => setEntryDesc(e.target.value)}
                    required
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <FieldLabel required>Valor (R$)</FieldLabel>
                    <Input
                      value={entryReais}
                      onChange={(e) => setEntryReais(e.target.value)}
                      placeholder="450,00"
                      required
                    />
                  </div>
                  <div>
                    <FieldLabel required>Vencimento</FieldLabel>
                    <Input
                      type="date"
                      value={entryDueDate}
                      onChange={(e) => setEntryDueDate(e.target.value)}
                      required
                    />
                  </div>
                </div>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={entrySettledNow}
                    onChange={(e) => setEntrySettledNow(e.target.checked)}
                  />
                  <span>Já liquidado / compensado hoje</span>
                </label>
                <Button type="submit" className="w-full" disabled={submitting}>
                  <Coins className="h-3.5 w-3.5" />
                  {submitting ? 'Salvando...' : 'Salvar Lançamento'}
                </Button>
              </form>
            </CardContent>
          </Card>

          <Card className="lg:col-span-8">
            <CardHeader>
              <span className="text-sm font-semibold">Lançamentos Registrados</span>
            </CardHeader>
            <CardContent className="space-y-2 max-h-[34rem] overflow-y-auto text-xs">
              {(entriesQuery.data ?? []).map((entry) => (
                <div
                  key={entry.id}
                  className="p-2.5 rounded border border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-2"
                >
                  <div>
                    <div className="font-semibold">
                      {entry.description}{' '}
                      <span className="font-normal text-[var(--text-secondary)]">
                        ({entry.category})
                      </span>
                    </div>
                    <div className="text-[11px] text-[var(--text-secondary)]">
                      {entry.dueDate} • {entry.clientName ?? 'Geral'} •{' '}
                      {entry.ownershipType === 'office' ? 'Escritório' : 'Valores Cliente'}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-semibold">{formatBrl(entry.amountCents)}</span>
                    <Badge
                      variant={
                        entry.status === 'settled'
                          ? 'success'
                          : entry.status === 'overdue'
                            ? 'danger'
                            : 'neutral'
                      }
                    >
                      {entry.status}
                    </Badge>
                    {(entry.status === 'pending' || entry.status === 'overdue') && (
                      <Button
                        size="sm"
                        disabled={submitting}
                        onClick={() => void handlePayEntry(entry.id, entry.amountCents)}
                      >
                        Quitar
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      )}

      {activeTab === 'payments' && (
        <Card>
          <CardHeader>
            <span className="text-sm font-semibold">Pagamentos Confirmados e Recibos PDF</span>
          </CardHeader>
          <CardContent className="space-y-2 text-xs">
            {(paymentsQuery.data ?? []).length === 0 ? (
              <div className="text-[var(--text-secondary)] py-6 text-center">
                Nenhum pagamento registrado ainda.
              </div>
            ) : (
              (paymentsQuery.data ?? []).map((p) => (
                <div
                  key={p.id}
                  className="p-2.5 rounded border border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-2"
                >
                  <div>
                    <div className="font-semibold flex items-center gap-2">
                      <Receipt className="h-3.5 w-3.5 text-[#D6B47A]" />
                      <span>
                        {p.receiptNumber} — {p.description}
                      </span>
                    </div>
                    <div className="text-[11px] text-[var(--text-secondary)]">
                      {p.paidAt} • {p.clientName ?? '-'} • {p.paymentMethod.toUpperCase()} •{' '}
                      {p.ownershipType === 'office' ? 'Escritório' : 'Valores Cliente'}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-[#168B76]">
                      {formatBrl(p.amountCents)}
                    </span>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => void handleExportReceipt(p)}
                    >
                      <FileDown className="h-3.5 w-3.5" />
                      Exportar Recibo PDF
                    </Button>
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      )}

      {activeTab === 'time_tracking' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <Card className="lg:col-span-4">
            <CardHeader>
              <span className="text-sm font-semibold flex items-center gap-2">
                <Timer className="h-4 w-4 text-[#D6B47A]" />
                Lançar Horas Manualmente
              </span>
            </CardHeader>
            <CardContent className="space-y-2.5 text-xs">
              <div>
                <FieldLabel>Caso Jurídico (opcional)</FieldLabel>
                <Select value={tmCaseId} onChange={(e) => setTmCaseId(e.target.value)}>
                  <option value="">Atuação consultiva / geral</option>
                  {(casesQuery.data ?? []).map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.caseCode} — {c.title}
                    </option>
                  ))}
                </Select>
              </div>
              <div>
                <FieldLabel required>Descrição da atividade</FieldLabel>
                <Input
                  value={tmDesc}
                  onChange={(e) => setTmDesc(e.target.value)}
                  placeholder="Ex.: Parecer jurídico / Reunião estratégica"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <FieldLabel required>Duração (minutos)</FieldLabel>
                  <Input
                    type="number"
                    min={1}
                    max={14400}
                    value={tmMinutes}
                    onChange={(e) => setTmMinutes(e.target.value)}
                  />
                </div>
                <div>
                  <FieldLabel required>Valor/hora (R$)</FieldLabel>
                  <Input
                    value={tmRateReais}
                    onChange={(e) => setTmRateReais(e.target.value)}
                  />
                </div>
              </div>
              <Button
                type="button"
                className="w-full"
                onClick={async () => {
                  setFeedback(null);
                  try {
                    await unwrapIpc(
                      window.jurisflow.timeTracking.logManual({
                        caseId: tmCaseId || null,
                        description: tmDesc.trim() || 'Atuação jurídica consultiva',
                        durationMinutes: Math.max(1, Number(tmMinutes) || 60),
                        hourlyRateCents: parseReaisToCents(tmRateReais),
                        billable: true,
                      }),
                    );
                    setTmDesc('');
                    await queryClient.invalidateQueries({ queryKey: ['time-tracking'] });
                    setFeedback({ type: 'success', msg: 'Horas trabalhadas registradas.' });
                  } catch (err) {
                    setFeedback({
                      type: 'danger',
                      msg: err instanceof Error ? err.message : 'Erro ao registrar horas.',
                    });
                  }
                }}
              >
                <Plus className="h-3.5 w-3.5" />
                Registrar Horas
              </Button>
            </CardContent>
          </Card>

          <Card className="lg:col-span-8">
            <CardHeader className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs">
                <div className="text-sm font-semibold">Apontamentos & Faturamento</div>
                <div className="text-[11px] text-[var(--text-secondary)]">
                  A faturar: {formatDurationLabel(timeQuery.data?.unbilledSeconds ?? 0)} •{' '}
                  {formatBrl(timeQuery.data?.unbilledAmountCents ?? 0)}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Input
                  type="date"
                  value={billDueDate}
                  onChange={(e) => setBillDueDate(e.target.value)}
                  className="h-8 w-36 text-xs"
                />
                <Button
                  size="sm"
                  disabled={selectedTimeIds.length === 0}
                  onClick={async () => {
                    setFeedback(null);
                    try {
                      const res = await unwrapIpc(
                        window.jurisflow.timeTracking.billToFinance({
                          timeEntryIds: selectedTimeIds,
                          dueDate: billDueDate,
                        }),
                      );
                      setSelectedTimeIds([]);
                      await queryClient.invalidateQueries({ queryKey: ['time-tracking'] });
                      await queryClient.invalidateQueries({ queryKey: ['finance-entries'] });
                      await queryClient.invalidateQueries({ queryKey: ['finance-summary'] });
                      setFeedback({
                        type: 'success',
                        msg: `${res.billedCount} apontamento(s) convertido(s) em cobrança de ${formatBrl(res.totalAmountCents)} no Financeiro!`,
                      });
                    } catch (err) {
                      setFeedback({
                        type: 'danger',
                        msg: err instanceof Error ? err.message : 'Erro ao converter horas em cobrança.',
                      });
                    }
                  }}
                >
                  <Coins className="h-3.5 w-3.5" />
                  Converter Selecionadas em Cobrança
                </Button>
              </div>
            </CardHeader>
            <CardContent className="space-y-2 max-h-[32rem] overflow-y-auto text-xs">
              {(timeQuery.data?.entries ?? []).length === 0 ? (
                <div className="text-center text-[var(--text-secondary)] py-6">
                  Nenhum apontamento registrado ainda. Use o cronômetro no topo ou o formulário ao lado.
                </div>
              ) : (
                (timeQuery.data?.entries ?? []).map((te) => {
                  const canSelect = te.status === 'stopped' && te.billable;
                  const checked = selectedTimeIds.includes(te.id);
                  return (
                    <div
                      key={te.id}
                      className="p-2.5 rounded border border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-2"
                    >
                      <label className="flex items-start gap-2 min-w-0 flex-1 cursor-pointer">
                        <input
                          type="checkbox"
                          disabled={!canSelect}
                          checked={checked}
                          onChange={() =>
                            setSelectedTimeIds((prev) =>
                              prev.includes(te.id)
                                ? prev.filter((id) => id !== te.id)
                                : [...prev, te.id],
                            )
                          }
                          className="mt-1"
                        />
                        <div className="min-w-0">
                          <div className="font-semibold truncate">{te.description || 'Atividade jurídica'}</div>
                          <div className="text-[11px] text-[var(--text-secondary)]">
                            {te.clientName ?? 'Geral'}
                            {te.caseTitle ? ` • ${te.caseTitle}` : ''} •{' '}
                            {formatDurationLabel(te.durationSeconds)} • {formatBrl(te.hourlyRateCents)}/h
                          </div>
                        </div>
                      </label>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="font-semibold">{formatBrl(te.estimatedAmountCents)}</span>
                        <Badge
                          variant={
                            te.status === 'billed'
                              ? 'success'
                              : te.status === 'running'
                                ? 'warning'
                                : 'neutral'
                          }
                        >
                          {te.status === 'billed'
                            ? 'Faturado'
                            : te.status === 'running'
                              ? 'Em curso'
                              : 'A faturar'}
                        </Badge>
                        {te.status !== 'billed' && (
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={async () => {
                              await unwrapIpc(window.jurisflow.timeTracking.delete(te.id));
                              await queryClient.invalidateQueries({ queryKey: ['time-tracking'] });
                            }}
                          >
                            <Trash2 className="h-3.5 w-3.5 text-[#B91C1C]" />
                          </Button>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
