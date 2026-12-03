import { useState, type FormEvent } from 'react';
import { Calculator, Wand2 } from 'lucide-react';
import type { CalculationRequestInput } from '@shared/schemas/calculators';
import { Button } from '../../components/ui/Button';
import { Input, Select } from '../../components/ui/Input';
import { Check, Field, SectionTitle, monthsBetween, parseDecimal, parseMoneyToCents, todayIso } from './shared';

type TerminationType = 'without_cause' | 'resignation' | 'just_cause' | 'mutual_agreement' | 'fixed_term_end';

const TERMINATION_OPTIONS: Array<{ value: TerminationType; label: string }> = [
  { value: 'without_cause', label: 'Dispensa sem justa causa' },
  { value: 'resignation', label: 'Pedido de demissão' },
  { value: 'just_cause', label: 'Dispensa por justa causa' },
  { value: 'mutual_agreement', label: 'Acordo (art. 484-A da CLT)' },
  { value: 'fixed_term_end', label: 'Término de contrato por prazo determinado' },
];

interface OvertimeRow {
  month: string;
  he50: string;
  he100: string;
  night: string;
}

export function LaborForm({ onCalculate, busy }: { onCalculate: (req: CalculationRequestInput, title: string) => void; busy: boolean }) {
  const [admission, setAdmission] = useState('');
  const [termination, setTermination] = useState('');
  const [baseDate, setBaseDate] = useState(todayIso());
  const [salary, setSalary] = useState('');
  const [variable, setVariable] = useState('');
  const [type, setType] = useState<TerminationType>('without_cause');
  const [noticeMode, setNoticeMode] = useState<'indemnified' | 'worked' | 'waived'>('indemnified');
  const [expired, setExpired] = useState('0');
  const [doubled, setDoubled] = useState('0');
  const [advance13, setAdvance13] = useState('');
  const [fgts, setFgts] = useState('');
  const [includeRescission, setIncludeRescission] = useState(true);

  const [otEnabled, setOtEnabled] = useState(false);
  const [divisor, setDivisor] = useState('220');
  const [unhealthy, setUnhealthy] = useState<0 | 10 | 20 | 40>(0);
  const [hazardous, setHazardous] = useState(false);
  const [otFrom, setOtFrom] = useState('');
  const [otTo, setOtTo] = useState('');
  const [rows, setRows] = useState<OvertimeRow[]>([]);
  const [fill, setFill] = useState({ he50: '', he100: '', night: '' });
  const [reflectOnNotice, setReflectOnNotice] = useState(true);

  const [corrEnabled, setCorrEnabled] = useState(false);
  const [filingDate, setFilingDate] = useState('');
  const [regime, setRegime] = useState<'tst_2024' | 'adc58'>('tst_2024');
  const [trInterest, setTrInterest] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const generateMonths = () => {
    const months = monthsBetween(otFrom || admission, otTo || termination);
    setRows(months.map((m) => rows.find((r) => r.month === m) ?? { month: m, he50: fill.he50, he100: fill.he100, night: fill.night }));
  };

  const applyFill = () => setRows(rows.map((r) => ({ ...r, he50: fill.he50, he100: fill.he100, night: fill.night })));

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const salaryCents = parseMoneyToCents(salary);
    if (!admission || !termination || !baseDate) return setError('Informe admissão, desligamento e data do cálculo.');
    if (!salaryCents || salaryCents <= 0) return setError('Informe o salário mensal (ex.: 3.000,00).');
    const fgtsCents = fgts.trim() ? parseMoneyToCents(fgts) : null;
    if (fgts.trim() && fgtsCents === null) return setError('Saldo do FGTS inválido.');
    const fgtsFine: 0 | 20 | 40 = type === 'without_cause' ? 40 : type === 'mutual_agreement' ? 20 : 0;
    const overtime =
      otEnabled && rows.length > 0
        ? {
            months: rows.map((r) => ({
              month: r.month,
              he50Hours: parseDecimal(r.he50) ?? 0,
              he100Hours: parseDecimal(r.he100) ?? 0,
              nightHours: parseDecimal(r.night) ?? 0,
            })),
            divisor: parseDecimal(divisor) ?? 220,
            unhealthyGrade: unhealthy,
            hazardous,
            fgtsFinePercent: fgtsFine,
            reflectOnNotice: includeRescission && reflectOnNotice,
          }
        : null;
    if (!includeRescission && !overtime) return setError('Marque a rescisão ou informe as horas extras.');
    if (corrEnabled && !filingDate) return setError('Informe a data de ajuizamento para a correção.');
    const label = TERMINATION_OPTIONS.find((o) => o.value === type)?.label ?? '';
    onCalculate(
      {
        kind: 'labor',
        input: {
          baseDate,
          admissionDate: admission,
          terminationDate: termination,
          monthlySalaryCents: salaryCents,
          averageVariableCents: parseMoneyToCents(variable) ?? undefined,
          includeRescission,
          terminationType: type,
          noticeMode,
          expiredVacationPeriods: Number(expired) || 0,
          doubleVacationPeriods: Number(doubled) || 0,
          thirteenthAdvancePaidCents: parseMoneyToCents(advance13) ?? undefined,
          fgtsBalanceCents: fgtsCents,
          overtime,
          correction: corrEnabled ? { enabled: true, filingDate, regime, preJudicialTrInterest: trInterest } : null,
        },
      },
      `Cálculo trabalhista — ${label}`,
    );
  };

  return (
    <form onSubmit={submit} className="space-y-4" data-testid="labor-form">
      <SectionTitle>Contrato</SectionTitle>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Field label="Admissão" htmlFor="lab-adm" required>
          <Input id="lab-adm" type="date" data-testid="lab-admission" value={admission} onChange={(e) => setAdmission(e.target.value)} />
        </Field>
        <Field label="Desligamento (último dia)" htmlFor="lab-term" required>
          <Input id="lab-term" type="date" data-testid="lab-termination" value={termination} onChange={(e) => setTermination(e.target.value)} />
        </Field>
        <Field label="Salário mensal (R$)" htmlFor="lab-salary" required>
          <Input id="lab-salary" inputMode="decimal" placeholder="3.000,00" data-testid="lab-salary" value={salary} onChange={(e) => setSalary(e.target.value)} />
        </Field>
        <Field label="Média de variáveis (R$)" htmlFor="lab-var" hint="Comissões, adicionais habituais.">
          <Input id="lab-var" inputMode="decimal" value={variable} onChange={(e) => setVariable(e.target.value)} />
        </Field>
      </div>

      <Check id="lab-include-resc" checked={includeRescission} onChange={setIncludeRescission} label="Calcular verbas rescisórias" testId="lab-include-rescission" />
      {includeRescission && (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Field label="Modalidade" htmlFor="lab-type">
            <Select id="lab-type" data-testid="lab-type" value={type} onChange={(e) => setType(e.target.value as TerminationType)}>
              {TERMINATION_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Aviso prévio" htmlFor="lab-notice">
            <Select id="lab-notice" value={noticeMode} onChange={(e) => setNoticeMode(e.target.value as typeof noticeMode)}>
              {type === 'resignation' ? (
                <>
                  <option value="worked">Cumprido pelo empregado</option>
                  <option value="waived">Dispensado pelo empregador</option>
                  <option value="indemnified">Não cumprido (desconto)</option>
                </>
              ) : (
                <>
                  <option value="indemnified">Indenizado</option>
                  <option value="worked">Trabalhado</option>
                </>
              )}
            </Select>
          </Field>
          <Field label="Férias vencidas (simples)" htmlFor="lab-exp">
            <Input id="lab-exp" type="number" min={0} max={10} value={expired} onChange={(e) => setExpired(e.target.value)} />
          </Field>
          <Field label="Férias vencidas em dobro" htmlFor="lab-dbl" hint="Art. 137 da CLT.">
            <Input id="lab-dbl" type="number" min={0} max={10} value={doubled} onChange={(e) => setDoubled(e.target.value)} />
          </Field>
          <Field label="Adiantamento de 13º pago (R$)" htmlFor="lab-13">
            <Input id="lab-13" inputMode="decimal" value={advance13} onChange={(e) => setAdvance13(e.target.value)} />
          </Field>
          <Field label="Saldo do FGTS para fins rescisórios (R$)" htmlFor="lab-fgts" hint="Em branco: estimativa pelo salário.">
            <Input id="lab-fgts" inputMode="decimal" data-testid="lab-fgts" value={fgts} onChange={(e) => setFgts(e.target.value)} />
          </Field>
        </div>
      )}

      <Check id="lab-ot" checked={otEnabled} onChange={setOtEnabled} label="Horas extras, adicional noturno, insalubridade e periculosidade" testId="lab-overtime-toggle" />
      {otEnabled && (
        <div className="space-y-3 rounded-lg border border-[var(--border-subtle)] p-3">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Field label="Divisor de horas" htmlFor="lab-div" hint="220 para 44h semanais.">
              <Input id="lab-div" inputMode="decimal" value={divisor} onChange={(e) => setDivisor(e.target.value)} />
            </Field>
            <Field label="Insalubridade" htmlFor="lab-ins">
              <Select id="lab-ins" value={String(unhealthy)} onChange={(e) => setUnhealthy(Number(e.target.value) as 0 | 10 | 20 | 40)}>
                <option value="0">Não</option>
                <option value="10">Grau mínimo (10%)</option>
                <option value="20">Grau médio (20%)</option>
                <option value="40">Grau máximo (40%)</option>
              </Select>
            </Field>
            <div className="flex items-end pb-2">
              <Check id="lab-per" checked={hazardous} onChange={setHazardous} label="Periculosidade (30%)" />
            </div>
            <div className="flex items-end pb-2">
              <Check id="lab-refl" checked={reflectOnNotice} onChange={setReflectOnNotice} label="Reflexo no aviso indenizado" />
            </div>
            <Field label="Competência inicial" htmlFor="lab-otfrom">
              <Input id="lab-otfrom" type="month" value={otFrom} onChange={(e) => setOtFrom(e.target.value)} />
            </Field>
            <Field label="Competência final" htmlFor="lab-otto">
              <Input id="lab-otto" type="month" value={otTo} onChange={(e) => setOtTo(e.target.value)} />
            </Field>
            <Field label="Padrão: HE 50% / HE 100% / noturnas" htmlFor="lab-fill50">
              <div className="flex gap-1">
                <Input id="lab-fill50" aria-label="Horas a 50% por mês" data-testid="lab-fill-he50" placeholder="50%" value={fill.he50} onChange={(e) => setFill({ ...fill, he50: e.target.value })} />
                <Input aria-label="Horas a 100% por mês" placeholder="100%" value={fill.he100} onChange={(e) => setFill({ ...fill, he100: e.target.value })} />
                <Input aria-label="Horas noturnas por mês" placeholder="not." value={fill.night} onChange={(e) => setFill({ ...fill, night: e.target.value })} />
              </div>
            </Field>
            <div className="flex items-end gap-2">
              <Button variant="secondary" size="sm" onClick={generateMonths} data-testid="lab-generate-months">
                <Wand2 className="h-3.5 w-3.5" />
                Gerar meses
              </Button>
              <Button variant="ghost" size="sm" onClick={applyFill} disabled={rows.length === 0}>
                Aplicar padrão
              </Button>
            </div>
          </div>
          {rows.length > 0 && (
            <div className="max-h-64 overflow-auto rounded border border-[var(--border-subtle)]">
              <table className="w-full text-xs">
                <thead className="sticky top-0 bg-[var(--bg-elevated)]">
                  <tr>
                    <th className="px-2 py-1 text-left">Competência</th>
                    <th className="px-2 py-1">Horas 50%</th>
                    <th className="px-2 py-1">Horas 100%</th>
                    <th className="px-2 py-1">Noturnas (relógio)</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r, i) => (
                    <tr key={r.month} className="border-t border-[var(--border-subtle)]">
                      <td className="px-2 py-0.5">{`${r.month.slice(5)}/${r.month.slice(0, 4)}`}</td>
                      {(['he50', 'he100', 'night'] as const).map((k) => (
                        <td key={k} className="px-1 py-0.5">
                          <Input
                            aria-label={`${k} ${r.month}`}
                            className="h-7 text-right"
                            inputMode="decimal"
                            value={r[k]}
                            onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, [k]: e.target.value } : x)))}
                          />
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      <Check id="lab-corr" checked={corrEnabled} onChange={setCorrEnabled} label="Correção monetária e juros (ADC 58)" testId="lab-correction-toggle" />
      {corrEnabled && (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Field label="Ajuizamento" htmlFor="lab-filing" required>
            <Input id="lab-filing" type="date" data-testid="lab-filing" value={filingDate} onChange={(e) => setFilingDate(e.target.value)} />
          </Field>
          <Field label="Regime" htmlFor="lab-regime">
            <Select id="lab-regime" value={regime} onChange={(e) => setRegime(e.target.value as 'tst_2024' | 'adc58')}>
              <option value="tst_2024">TST 2024: ADC 58 + Lei 14.905/2024</option>
              <option value="adc58">ADC 58 original (IPCA-E e SELIC)</option>
            </Select>
          </Field>
          <div className="flex items-end pb-2">
            <Check id="lab-tr" checked={trInterest} onChange={setTrInterest} label="Juros da TR na fase pré-judicial" />
          </div>
        </div>
      )}

      <div className="grid grid-cols-2 items-end gap-3 md:grid-cols-4">
        <Field label="Data do cálculo" htmlFor="lab-base" required>
          <Input id="lab-base" type="date" data-testid="lab-base-date" value={baseDate} onChange={(e) => setBaseDate(e.target.value)} />
        </Field>
        <Button type="submit" disabled={busy} data-testid="calc-run">
          <Calculator className="h-4 w-4" />
          Calcular
        </Button>
      </div>
      {error && (
        <p role="alert" className="text-xs text-[#B91C1C]" data-testid="calc-form-error">
          {error}
        </p>
      )}
    </form>
  );
}
