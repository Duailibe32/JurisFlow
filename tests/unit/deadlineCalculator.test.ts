import { describe, expect, it } from 'vitest';
import {
  addDaysIso,
  calculateProceduralDeadline,
  type HolidayRule,
} from '@core/deadlines/calculator';

function buildRecessRules(): HolidayRule[] {
  const rules: HolidayRule[] = [];
  for (let d = 20; d <= 31; d += 1) {
    rules.push({
      date: `2026-12-${String(d).padStart(2, '0')}`,
      name: 'Recesso Forense (Art. 220 CPC)',
      scope: 'recess',
      suspendsDeadline: true,
    });
  }
  for (let d = 1; d <= 20; d += 1) {
    rules.push({
      date: `2027-01-${String(d).padStart(2, '0')}`,
      name: 'Recesso Forense (Art. 220 CPC)',
      scope: 'recess',
      suspendsDeadline: true,
    });
  }
  return rules;
}

describe('Motor Puro de Cálculo de Prazos Processuais', () => {
  it('não publica vencimento quando o limite interrompe a contagem', () => {
    expect(() => calculateProceduralDeadline({
      initialEventDate: '2030-01-07',
      countingRegime: 'cpc_dias_uteis',
      amount: 3650,
      unit: 'days',
      calendarVerified: false,
      holidays: [],
    })).toThrow(/concluir a contagem/);
  });
  it('calcula prazo cpc_dias_uteis saltando finais de semana e feriado municipal/estadual', () => {
    // 2026-06-08 = segunda-feira; inicio excluido -> conta ter(9), qua(10), pula feriado(11), conta sex(12), pula sab(13)/dom(14), conta seg(15), ter(16)
    const res = calculateProceduralDeadline({
      initialEventDate: '2026-06-08',
      countingRegime: 'cpc_dias_uteis',
      amount: 5,
      unit: 'days',
      calendarVerified: true,
      holidays: [
        {
          date: '2026-06-11',
          name: 'Feriado Municipal Sintético',
          scope: 'municipal',
          suspendsDeadline: true,
        },
      ],
    });

    expect(res.calculatedDueAt).toBe('2026-06-16');
    expect(res.isPreliminary).toBe(false);
    expect(res.dayByDayLog.some((d) => d.date === '2026-06-11' && d.status === 'skipped_holiday')).toBe(true);
    expect(res.dayByDayLog.some((d) => d.date === '2026-06-13' && d.status === 'skipped_weekend')).toBe(true);
  });

  it('suspende contagem cpc_dias_uteis durante virada de ano e Recesso Forense (20/12 a 20/01)', () => {
    // 2026-12-17 = quinta; exclui 17; conta dia 1 = sex 18/12; pula sab 19, dom 20..20/01 (recesso); retoma qui 21/01 (dia 2), sex 22/01 (dia 3), seg 25/01 (dia 4), ter 26/01 (dia 5)
    const res = calculateProceduralDeadline({
      initialEventDate: '2026-12-17',
      countingRegime: 'cpc_dias_uteis',
      amount: 5,
      unit: 'days',
      calendarVerified: true,
      holidays: buildRecessRules(),
    });

    expect(res.calculatedDueAt).toBe('2027-01-26');
    expect(res.dayByDayLog.some((d) => d.status === 'skipped_recess')).toBe(true);
    expect(res.warnings.some((w) => w.includes('Recesso Forense'))).toBe(true);
  });

  it('calcula clt_dias_uteis e respeita suspensão formal extraordinária', () => {
    const res = calculateProceduralDeadline({
      initialEventDate: '2026-08-03', // segunda
      countingRegime: 'clt_dias_uteis',
      amount: 8,
      unit: 'days',
      calendarVerified: true,
      holidays: [
        {
          date: '2026-08-05',
          name: 'Portaria de Suspensão de Expediente',
          scope: 'suspension',
          suspendsDeadline: true,
        },
      ],
    });

    // ter 4 (1), qua 5 suspenso, qui 6 (2), sex 7 (3), seg 10 (4), ter 11 (5), qua 12 (6), qui 13 (7), sex 14 (8)
    expect(res.calculatedDueAt).toBe('2026-08-14');
    expect(res.dayByDayLog.some((d) => d.status === 'skipped_suspension')).toBe(true);
  });

  it('calcula penal_dias_corridos sem suspender no recesso CPC e prorroga vencimento em fim de semana', () => {
    // 2026-12-21 = segunda + 5 dias corridos -> sab 26/12 -> prorroga para segunda 28/12 (recesso não suspende CPP por padrão)
    const res = calculateProceduralDeadline({
      initialEventDate: '2026-12-21',
      countingRegime: 'penal_dias_corridos',
      amount: 5,
      unit: 'days',
      calendarVerified: true,
      holidays: buildRecessRules(),
    });

    expect(res.calculatedDueAt).toBe('2026-12-28');
    expect(res.dayByDayLog.some((d) => d.status === 'extended_final')).toBe(true);
  });

  it('calcula administrativo_corridos, horas, data_fixa e personalizado com flag preliminar', () => {
    const adm = calculateProceduralDeadline({
      initialEventDate: '2026-05-04', // seg
      countingRegime: 'administrativo_corridos',
      amount: 5,
      unit: 'days',
      calendarVerified: false, // não verificado -> deve marcar preliminar
      holidays: [],
    });
    // ter 5 (1)..sab 9 (5) -> prorroga para seg 11/05
    expect(adm.calculatedDueAt).toBe('2026-05-11');
    expect(adm.isPreliminary).toBe(true);

    const horas = calculateProceduralDeadline({
      initialEventDate: '2026-05-10',
      initialEventTime: '14:00',
      countingRegime: 'horas',
      amount: 24,
      unit: 'hours',
      calendarVerified: true,
      holidays: [],
    });
    expect(horas.calculatedDueAt).toBe('2026-05-11T14:00');

    const fixa = calculateProceduralDeadline({
      initialEventDate: '2026-05-16', // sábado
      countingRegime: 'data_fixa',
      amount: 1,
      unit: 'days',
      calendarVerified: true,
      holidays: [],
    });
    expect(fixa.calculatedDueAt).toBe('2026-05-16');
    expect(fixa.warnings.some((w) => w.includes('final de semana'))).toBe(true);

    const custom = calculateProceduralDeadline({
      initialEventDate: '2026-05-04',
      countingRegime: 'personalizado',
      amount: 3,
      unit: 'days',
      calendarVerified: true,
      holidays: [],
      includeStartDay: true,
      countBusinessDays: false,
      extendToNextBusinessDay: false,
    });
    expect(custom.calculatedDueAt).toBe(addDaysIso('2026-05-04', 2));
  });
});
