import { useState, type FormEvent } from 'react';
import { Calculator, Plus, Trash2 } from 'lucide-react';
import type { CalculationRequestInput } from '@shared/schemas/calculators';
import { Button } from '../../components/ui/Button';
import { Input, Select } from '../../components/ui/Input';
import { Check, Field, SectionTitle, parseDecimal, parseMoneyToCents, todayIso } from './shared';

type PeriodType = 'common' | 'special25' | 'special20' | 'special15';

interface PeriodRow {
  description: string;
  start: string;
  end: string;
  type: PeriodType;
}

/** Lê linhas "MM/AAAA;valor" (também aceita tabulação ou espaço), como copiadas do CNIS ou de planilha. */
export function parseSalaryLines(text: string): { salaries: Array<{ month: string; cents: number }>; invalid: string[] } {
  const salaries: Array<{ month: string; cents: number }> = [];
  const invalid: string[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const m = /^(\d{2})\/(\d{4})[\s;\t]+(?:R\$\s*)?([\d.,]+)$/.exec(line);
    const cents = m ? parseMoneyToCents(m[3] ?? '') : null;
    if (!m || cents === null || Number(m[1]) < 1 || Number(m[1]) > 12) {
      invalid.push(line);
      continue;
    }
    salaries.push({ month: `${m[2]}-${m[1]}`, cents });
  }
  return { salaries, invalid };
}

export function SocialSecurityForm({ onCalculate, busy }: { onCalculate: (req: CalculationRequestInput, title: string) => void; busy: boolean }) {
  const [sex, setSex] = useState<'M' | 'F'>('F');
  const [birth, setBirth] = useState('');
  const [der, setDer] = useState(todayIso());
  const [periods, setPeriods] = useState<PeriodRow[]>([{ description: 'Vínculo 1', start: '', end: '', type: 'common' }]);
  const [salaryText, setSalaryText] = useState('');
  const [lifeExpectancy, setLifeExpectancy] = useState('');
  const [arrearsOn, setArrearsOn] = useState(false);
  const [dib, setDib] = useState('');
  const [arrearsEnd, setArrearsEnd] = useState('');
  const [citation, setCitation] = useState('');
  const [rmi, setRmi] = useState('');
  const [baseDate, setBaseDate] = useState(todayIso());
  const [error, setError] = useState<string | null>(null);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!birth || !der) return setError('Informe nascimento e DER.');
    for (const p of periods) {
      if (!p.start || !p.end) return setError(`Preencha início e fim de "${p.description || 'período'}".`);
    }
    const { salaries, invalid } = parseSalaryLines(salaryText);
    if (invalid.length) return setError(`Linhas de salário inválidas: ${invalid.slice(0, 3).join(' | ')}. Use MM/AAAA;valor.`);
    if (arrearsOn && (!dib || !arrearsEnd || !citation)) return setError('Para atrasados, informe DIB, fim das parcelas e citação.');
    const rmiCents = rmi.trim() ? parseMoneyToCents(rmi) : null;
    if (rmi.trim() && rmiCents === null) return setError('RMI inválida.');
    onCalculate(
      {
        kind: 'social_security',
        input: {
          sex,
          birthDate: birth,
          derDate: der,
          baseDate,
          periods: periods.map((p) => ({ ...p, description: p.description.trim() || 'Período' })),
          salaries,
          lifeExpectancyYears: parseDecimal(lifeExpectancy),
          arrears: arrearsOn ? { enabled: true, dib, endDate: arrearsEnd, citationDate: citation, rmiCents } : null,
        },
      },
      arrearsOn ? 'Atrasados previdenciários' : 'Planejamento previdenciário — EC 103/2019',
    );
  };

  return (
    <form onSubmit={submit} className="space-y-4" data-testid="social-form">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Field label="Sexo" htmlFor="prev-sex">
          <Select id="prev-sex" data-testid="prev-sex" value={sex} onChange={(e) => setSex(e.target.value as 'M' | 'F')}>
            <option value="F">Feminino</option>
            <option value="M">Masculino</option>
          </Select>
        </Field>
        <Field label="Nascimento" htmlFor="prev-birth" required>
          <Input id="prev-birth" type="date" data-testid="prev-birth" value={birth} onChange={(e) => setBirth(e.target.value)} />
        </Field>
        <Field label="DER (data de referência)" htmlFor="prev-der" required>
          <Input id="prev-der" type="date" data-testid="prev-der" value={der} onChange={(e) => setDer(e.target.value)} />
        </Field>
        <Field label="Expectativa de sobrevida (anos)" htmlFor="prev-es" hint="Tábua do IBGE; usada no pedágio de 50%.">
          <Input id="prev-es" inputMode="decimal" value={lifeExpectancy} onChange={(e) => setLifeExpectancy(e.target.value)} />
        </Field>
      </div>

      <SectionTitle>Períodos de contribuição</SectionTitle>
      <div className="space-y-2">
        {periods.map((p, i) => (
          <div key={i} className="grid grid-cols-[1fr_140px_140px_170px_36px] gap-2">
            <Input aria-label="Descrição" value={p.description} onChange={(e) => setPeriods(periods.map((x, j) => (j === i ? { ...x, description: e.target.value } : x)))} />
            <Input aria-label="Início" type="date" data-testid={`prev-start-${i}`} value={p.start} onChange={(e) => setPeriods(periods.map((x, j) => (j === i ? { ...x, start: e.target.value } : x)))} />
            <Input aria-label="Fim" type="date" data-testid={`prev-end-${i}`} value={p.end} onChange={(e) => setPeriods(periods.map((x, j) => (j === i ? { ...x, end: e.target.value } : x)))} />
            <Select aria-label="Natureza" value={p.type} onChange={(e) => setPeriods(periods.map((x, j) => (j === i ? { ...x, type: e.target.value as PeriodType } : x)))}>
              <option value="common">Comum</option>
              <option value="special25">Especial 25 anos</option>
              <option value="special20">Especial 20 anos</option>
              <option value="special15">Especial 15 anos</option>
            </Select>
            <Button variant="ghost" size="sm" aria-label="Remover período" disabled={periods.length === 1} onClick={() => setPeriods(periods.filter((_, j) => j !== i))}>
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          </div>
        ))}
        <Button variant="secondary" size="sm" onClick={() => setPeriods([...periods, { description: `Vínculo ${periods.length + 1}`, start: '', end: '', type: 'common' }])}>
          <Plus className="h-3.5 w-3.5" />
          Adicionar período
        </Button>
      </div>

      <Field label="Salários de contribuição (um por linha: MM/AAAA;valor)" htmlFor="prev-salaries" hint="Opcional. Necessário para a RMI. Ex.: 01/2020;3.250,00">
        <textarea
          id="prev-salaries"
          data-testid="prev-salaries"
          className="min-h-[90px] w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 font-mono text-xs"
          value={salaryText}
          onChange={(e) => setSalaryText(e.target.value)}
        />
      </Field>

      <Check id="prev-arrears" checked={arrearsOn} onChange={setArrearsOn} label="Calcular atrasados com correção" testId="prev-arrears-toggle" />
      {arrearsOn && (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Field label="DIB" htmlFor="prev-dib" required>
            <Input id="prev-dib" type="date" data-testid="prev-dib" value={dib} onChange={(e) => setDib(e.target.value)} />
          </Field>
          <Field label="Parcelas até" htmlFor="prev-end" required>
            <Input id="prev-end" type="date" data-testid="prev-arrears-end" value={arrearsEnd} onChange={(e) => setArrearsEnd(e.target.value)} />
          </Field>
          <Field label="Citação" htmlFor="prev-cit" required>
            <Input id="prev-cit" type="date" data-testid="prev-citation" value={citation} onChange={(e) => setCitation(e.target.value)} />
          </Field>
          <Field label="RMI (R$)" htmlFor="prev-rmi" hint="Em branco: maior RMI calculada na DER.">
            <Input id="prev-rmi" inputMode="decimal" data-testid="prev-rmi" value={rmi} onChange={(e) => setRmi(e.target.value)} />
          </Field>
        </div>
      )}

      <div className="grid grid-cols-2 items-end gap-3 md:grid-cols-4">
        <Field label="Data do cálculo" htmlFor="prev-base" required>
          <Input id="prev-base" type="date" value={baseDate} onChange={(e) => setBaseDate(e.target.value)} />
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
