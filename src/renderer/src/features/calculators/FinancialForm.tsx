import { useState, type FormEvent } from 'react';
import { Calculator, Plus, Trash2 } from 'lucide-react';
import type { CalculationRequestInput } from '@shared/schemas/calculators';
import { Button } from '../../components/ui/Button';
import { Input, Select } from '../../components/ui/Input';
import { Check, Field, SectionTitle, parseDecimal, parseMoneyToCents, todayIso } from './shared';

type IndexChoice = 'IPCA' | 'IPCA_E' | 'INPC' | 'IGPM' | 'SELIC' | 'TR' | 'NONE';

interface Row {
  description: string;
  dueDate: string;
  amount: string;
}

export function FinancialForm({ onCalculate, busy }: { onCalculate: (req: CalculationRequestInput, title: string) => void; busy: boolean }) {
  const [mode, setMode] = useState<'update' | 'amortization'>('update');
  const [baseDate, setBaseDate] = useState(todayIso());
  const [index, setIndex] = useState<IndexChoice>('IPCA');
  const [selicMode, setSelicMode] = useState<'simple' | 'compound'>('simple');
  const [rows, setRows] = useState<Row[]>([{ description: 'Parcela 1', dueDate: '', amount: '' }]);
  const [interestType, setInterestType] = useState<'none' | 'simple' | 'compound'>('simple');
  const [rate, setRate] = useState('1');
  const [startRule, setStartRule] = useState<'due_date' | 'fixed_date'>('due_date');
  const [fixedStart, setFixedStart] = useState('');
  const [fine, setFine] = useState('0');
  const [fees, setFees] = useState('0');
  const [art523, setArt523] = useState(false);

  const [system, setSystem] = useState<'price' | 'sac'>('price');
  const [principal, setPrincipal] = useState('');
  const [amRate, setAmRate] = useState('1');
  const [count, setCount] = useState('12');
  const [firstDue, setFirstDue] = useState('');
  const [error, setError] = useState<string | null>(null);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (mode === 'amortization') {
      const p = parseMoneyToCents(principal);
      if (!p || p <= 0) return setError('Informe o valor financiado.');
      if (!firstDue) return setError('Informe o primeiro vencimento.');
      onCalculate(
        {
          kind: 'financial',
          input: {
            mode: 'amortization',
            system,
            principalCents: p,
            monthlyRatePercent: parseDecimal(amRate) ?? 0,
            installments: Math.max(1, Math.trunc(Number(count) || 1)),
            firstDueDate: firstDue,
          },
        },
        system === 'price' ? 'Parcelamento — Tabela Price' : 'Parcelamento — SAC',
      );
      return;
    }
    const installments = [];
    for (const r of rows) {
      const cents = parseMoneyToCents(r.amount);
      if (!r.dueDate || cents === null) return setError(`Preencha vencimento e valor de "${r.description || 'parcela'}".`);
      installments.push({ description: r.description.trim() || 'Parcela', dueDate: r.dueDate, amountCents: cents });
    }
    if (startRule === 'fixed_date' && !fixedStart) return setError('Informe a data inicial dos juros.');
    onCalculate(
      {
        kind: 'financial',
        input: {
          mode: 'update',
          baseDate,
          index,
          selicAccumulation: index === 'SELIC' ? selicMode : undefined,
          installments,
          interest: {
            type: interestType,
            monthlyRatePercent: parseDecimal(rate) ?? 0,
            startRule,
            fixedStartDate: startRule === 'fixed_date' ? fixedStart : undefined,
          },
          finePercent: parseDecimal(fine) ?? 0,
          feesPercent: parseDecimal(fees) ?? 0,
          art523,
        },
      },
      art523 ? 'Débito judicial (art. 523 do CPC)' : 'Atualização monetária',
    );
  };

  return (
    <form onSubmit={submit} className="space-y-4" data-testid="financial-form">
      <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Tipo de cálculo financeiro">
        <Button variant={mode === 'update' ? 'primary' : 'outline'} size="sm" onClick={() => setMode('update')} data-testid="fin-mode-update">
          Atualização de débito
        </Button>
        <Button variant={mode === 'amortization' ? 'primary' : 'outline'} size="sm" onClick={() => setMode('amortization')} data-testid="fin-mode-amortization">
          Parcelamento (Price / SAC)
        </Button>
      </div>

      {mode === 'update' ? (
        <>
          <SectionTitle>Parcelas</SectionTitle>
          <div className="space-y-2">
            {rows.map((r, i) => (
              <div key={i} className="grid grid-cols-[1fr_150px_150px_36px] gap-2">
                <Input aria-label="Descrição" value={r.description} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, description: e.target.value } : x)))} />
                <Input
                  aria-label="Vencimento"
                  type="date"
                  data-testid={`fin-due-${i}`}
                  value={r.dueDate}
                  onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, dueDate: e.target.value } : x)))}
                />
                <Input
                  aria-label="Valor (R$)"
                  placeholder="Valor (R$)"
                  inputMode="decimal"
                  data-testid={`fin-amount-${i}`}
                  value={r.amount}
                  onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, amount: e.target.value } : x)))}
                />
                <Button variant="ghost" size="sm" aria-label="Remover parcela" disabled={rows.length === 1} onClick={() => setRows(rows.filter((_, j) => j !== i))}>
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </div>
            ))}
            <Button variant="secondary" size="sm" onClick={() => setRows([...rows, { description: `Parcela ${rows.length + 1}`, dueDate: '', amount: '' }])}>
              <Plus className="h-3.5 w-3.5" />
              Adicionar parcela
            </Button>
          </div>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Field label="Índice de correção" htmlFor="fin-index">
              <Select id="fin-index" data-testid="fin-index" value={index} onChange={(e) => setIndex(e.target.value as IndexChoice)}>
                <option value="IPCA">IPCA</option>
                <option value="IPCA_E">IPCA-E</option>
                <option value="INPC">INPC</option>
                <option value="IGPM">IGP-M</option>
                <option value="SELIC">SELIC</option>
                <option value="TR">TR</option>
                <option value="NONE">Sem correção</option>
              </Select>
            </Field>
            {index === 'SELIC' && (
              <Field label="Acumulação da SELIC" htmlFor="fin-selic">
                <Select id="fin-selic" value={selicMode} onChange={(e) => setSelicMode(e.target.value as 'simple' | 'compound')}>
                  <option value="simple">Soma simples das taxas</option>
                  <option value="compound">Capitalização composta</option>
                </Select>
              </Field>
            )}
            <Field label="Juros" htmlFor="fin-int">
              <Select id="fin-int" value={interestType} onChange={(e) => setInterestType(e.target.value as typeof interestType)}>
                <option value="none">Sem juros</option>
                <option value="simple">Simples</option>
                <option value="compound">Compostos</option>
              </Select>
            </Field>
            <Field label="Taxa (% ao mês)" htmlFor="fin-rate">
              <Input id="fin-rate" inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value)} />
            </Field>
            <Field label="Juros a partir de" htmlFor="fin-start">
              <Select id="fin-start" value={startRule} onChange={(e) => setStartRule(e.target.value as typeof startRule)}>
                <option value="due_date">Cada vencimento</option>
                <option value="fixed_date">Data fixa (ex.: citação)</option>
              </Select>
            </Field>
            {startRule === 'fixed_date' && (
              <Field label="Data inicial dos juros" htmlFor="fin-fixed">
                <Input id="fin-fixed" type="date" value={fixedStart} onChange={(e) => setFixedStart(e.target.value)} />
              </Field>
            )}
            <Field label="Multa (%)" htmlFor="fin-fine" hint="Sobre o valor corrigido.">
              <Input id="fin-fine" inputMode="decimal" value={fine} onChange={(e) => setFine(e.target.value)} />
            </Field>
            <Field label="Honorários (%)" htmlFor="fin-fees" hint="Sobre corrigido + juros + multa.">
              <Input id="fin-fees" inputMode="decimal" data-testid="fin-fees" value={fees} onChange={(e) => setFees(e.target.value)} />
            </Field>
            <Field label="Data do cálculo" htmlFor="fin-base" required>
              <Input id="fin-base" type="date" data-testid="fin-base-date" value={baseDate} onChange={(e) => setBaseDate(e.target.value)} />
            </Field>
          </div>
          <Check
            id="fin-523"
            checked={art523}
            onChange={setArt523}
            testId="fin-art523"
            label="Cumprimento de sentença sem pagamento voluntário: multa de 10% + honorários de 10% (art. 523, § 1º, do CPC)"
          />
        </>
      ) : (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
          <Field label="Sistema" htmlFor="fin-sys">
            <Select id="fin-sys" value={system} onChange={(e) => setSystem(e.target.value as 'price' | 'sac')}>
              <option value="price">Tabela Price</option>
              <option value="sac">SAC</option>
            </Select>
          </Field>
          <Field label="Valor financiado (R$)" htmlFor="fin-principal" required>
            <Input id="fin-principal" inputMode="decimal" data-testid="fin-principal" value={principal} onChange={(e) => setPrincipal(e.target.value)} />
          </Field>
          <Field label="Taxa (% ao mês)" htmlFor="fin-amrate">
            <Input id="fin-amrate" inputMode="decimal" value={amRate} onChange={(e) => setAmRate(e.target.value)} />
          </Field>
          <Field label="Parcelas" htmlFor="fin-count">
            <Input id="fin-count" type="number" min={1} max={600} value={count} onChange={(e) => setCount(e.target.value)} />
          </Field>
          <Field label="1º vencimento" htmlFor="fin-first" required>
            <Input id="fin-first" type="date" data-testid="fin-first-due" value={firstDue} onChange={(e) => setFirstDue(e.target.value)} />
          </Field>
        </div>
      )}

      <div className="flex items-center gap-3">
        <Button type="submit" disabled={busy} data-testid="calc-run">
          <Calculator className="h-4 w-4" />
          Calcular
        </Button>
        {error && (
          <p role="alert" className="text-xs text-[#B91C1C]" data-testid="calc-form-error">
            {error}
          </p>
        )}
      </div>
    </form>
  );
}
