export type CountingRegime =
  | 'cpc_dias_uteis'
  | 'penal_dias_corridos'
  | 'clt_dias_uteis'
  | 'administrativo_corridos'
  | 'horas'
  | 'data_fixa'
  | 'personalizado';

export type HolidayScope =
  | 'national'
  | 'state'
  | 'municipal'
  | 'forensic'
  | 'recess'
  | 'suspension';

export interface HolidayRule {
  date: string; // YYYY-MM-DD
  name: string;
  scope: HolidayScope;
  suspendsDeadline: boolean;
}

export interface DeadlineCalcInput {
  initialEventDate: string; // YYYY-MM-DD
  initialEventTime?: string; // HH:mm (usado em regime 'horas')
  countingRegime: CountingRegime;
  amount: number;
  unit: 'days' | 'hours';
  calendarVerified: boolean;
  holidays: readonly HolidayRule[];
  // Sobrescritas opcionais (especialmente para regime 'personalizado' ou Art. 10 CP)
  includeStartDay?: boolean;
  countBusinessDays?: boolean;
  suspendDuringRecess?: boolean;
  extendToNextBusinessDay?: boolean;
}

export interface DayLogEntry {
  date: string; // YYYY-MM-DD
  weekdayLabel: string;
  status:
    | 'start_excluded'
    | 'counted'
    | 'skipped_weekend'
    | 'skipped_holiday'
    | 'skipped_recess'
    | 'skipped_suspension'
    | 'extended_final';
  countedNumber: number | null;
  reason: string;
}

export interface DeadlineCalculationResult {
  calculatedDueAt: string; // YYYY-MM-DD ou YYYY-MM-DDTHH:mm
  dueDateIso: string; // YYYY-MM-DD
  isPreliminary: boolean;
  dayByDayLog: DayLogEntry[];
  warnings: string[];
  summaryText: string;
}

const WEEKDAY_NAMES_PT = [
  'Domingo',
  'Segunda-feira',
  'Terça-feira',
  'Quarta-feira',
  'Quinta-feira',
  'Sexta-feira',
  'Sábado',
] as const;

export function isCivilDate(date: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const value = Date.parse(date + 'T00:00:00.000Z');
  return Number.isFinite(value) && new Date(value).toISOString().slice(0, 10) === date;
}

function parseIsoDate(isoDate: string): { year: number; month: number; day: number } {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim());
  if (!match || !isCivilDate(isoDate.trim())) {
    throw new Error(`Data inválida para cálculo de prazo: "${isoDate}". Use YYYY-MM-DD.`);
  }
  return {
    year: Number(match[1]),
    month: Number(match[2]),
    day: Number(match[3]),
  };
}

function formatUtcDate(ms: number): string {
  const d = new Date(ms);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function addDaysIso(isoDate: string, deltaDays: number): string {
  const { year, month, day } = parseIsoDate(isoDate);
  const ms = Date.UTC(year, month - 1, day + deltaDays, 12, 0, 0);
  return formatUtcDate(ms);
}

export function getWeekdayIso(isoDate: string): number {
  const { year, month, day } = parseIsoDate(isoDate);
  return new Date(Date.UTC(year, month - 1, day, 12, 0, 0)).getUTCDay();
}

export function getWeekdayNamePt(isoDate: string): string {
  const wd = getWeekdayIso(isoDate);
  return WEEKDAY_NAMES_PT[wd] ?? '';
}

function buildHolidayMap(holidays: readonly HolidayRule[]): Map<string, HolidayRule[]> {
  const map = new Map<string, HolidayRule[]>();
  for (const h of holidays) {
    const list = map.get(h.date) ?? [];
    list.push(h);
    map.set(h.date, list);
  }
  return map;
}

function getBlockingRule(
  rules: HolidayRule[],
  suspendDuringRecess: boolean,
): HolidayRule | undefined {
  for (const r of rules) {
    if (!r.suspendsDeadline) continue;
    if (r.scope === 'recess' && !suspendDuringRecess) continue;
    return r;
  }
  return undefined;
}

export function calculateProceduralDeadline(
  input: DeadlineCalcInput,
): DeadlineCalculationResult {
  const isPreliminary = !input.calendarVerified;
  const warnings: string[] = [];

  if (isPreliminary) {
    warnings.push(
      'Calendário forense não verificado/homologado pelo usuário: prazo marcado como PRELIMINAR.',
    );
  }

  const holidayMap = buildHolidayMap(input.holidays);
  const dayByDayLog: DayLogEntry[] = [];

  if (input.countingRegime === 'horas' || input.unit === 'hours') {
    const timeStr = /^\d{2}:\d{2}$/.test(input.initialEventTime ?? '')
      ? (input.initialEventTime as string)
      : '09:00';
    const [hh, mm] = timeStr.split(':').map(Number);
    const { year, month, day } = parseIsoDate(input.initialEventDate);
    const startMs = Date.UTC(year, month - 1, day, hh ?? 9, mm ?? 0, 0);
    const endMs = startMs + Math.max(1, input.amount) * 3600_000;
    const endDate = new Date(endMs);
    const endDateIso = formatUtcDate(endMs);
    const endTime = `${String(endDate.getUTCHours()).padStart(2, '0')}:${String(endDate.getUTCMinutes()).padStart(2, '0')}`;
    const calculatedDueAt = `${endDateIso}T${endTime}`;

    dayByDayLog.push({
      date: input.initialEventDate,
      weekdayLabel: getWeekdayNamePt(input.initialEventDate),
      status: 'start_excluded',
      countedNumber: null,
      reason: `Início em ${input.initialEventDate} às ${timeStr}`,
    });
    dayByDayLog.push({
      date: endDateIso,
      weekdayLabel: getWeekdayNamePt(endDateIso),
      status: 'counted',
      countedNumber: input.amount,
      reason: `Termo final após ${input.amount} hora(s): ${calculatedDueAt}`,
    });

    return {
      calculatedDueAt,
      dueDateIso: endDateIso,
      isPreliminary,
      dayByDayLog,
      warnings,
      summaryText: `Contagem em horas (${input.amount}h a partir de ${input.initialEventDate} ${timeStr}): vencimento calculado em ${endDateIso} às ${endTime}.`,
    };
  }

  if (input.countingRegime === 'data_fixa') {
    const rules = holidayMap.get(input.initialEventDate) ?? [];
    const wd = getWeekdayIso(input.initialEventDate);
    if (wd === 0 || wd === 6) {
      warnings.push('A data fixa informada recai em final de semana.');
    }
    if (rules.some((r) => r.suspendsDeadline)) {
      warnings.push(
        `A data fixa coincide com feriado/recesso/suspensão: ${rules.map((r) => r.name).join(', ')}.`,
      );
    }
    dayByDayLog.push({
      date: input.initialEventDate,
      weekdayLabel: getWeekdayNamePt(input.initialEventDate),
      status: 'counted',
      countedNumber: 1,
      reason: 'Data fixa definida manualmente',
    });
    return {
      calculatedDueAt: input.initialEventDate,
      dueDateIso: input.initialEventDate,
      isPreliminary,
      dayByDayLog,
      warnings,
      summaryText: `Data fixa definida em ${input.initialEventDate} (${getWeekdayNamePt(input.initialEventDate)}).`,
    };
  }

  // Configuração por regime
  const countBusinessDays =
    input.countingRegime === 'cpc_dias_uteis' || input.countingRegime === 'clt_dias_uteis'
      ? true
      : input.countingRegime === 'penal_dias_corridos' ||
          input.countingRegime === 'administrativo_corridos'
        ? false
        : Boolean(input.countBusinessDays);

  const includeStartDay = input.includeStartDay ?? false;
  const suspendDuringRecess =
    input.suspendDuringRecess ??
    (input.countingRegime === 'cpc_dias_uteis' || input.countingRegime === 'clt_dias_uteis');
  const extendToNextBusinessDay = input.extendToNextBusinessDay ?? true;

  if (!includeStartDay) {
    dayByDayLog.push({
      date: input.initialEventDate,
      weekdayLabel: getWeekdayNamePt(input.initialEventDate),
      status: 'start_excluded',
      countedNumber: null,
      reason: 'Dia do começo/evento inicial excluído da contagem',
    });
  }

  const targetDays = Math.max(1, input.amount);
  let counted = 0;
  let cursor = includeStartDay ? input.initialEventDate : addDaysIso(input.initialEventDate, 1);
  let lastCountedDate = cursor;
  let guard = 0;
  let appliedRecess = false;
  let appliedSuspension = false;
  let appliedHoliday = false;

  while (counted < targetDays && guard < 1500) {
    guard += 1;
    const wd = getWeekdayIso(cursor);
    const rules = holidayMap.get(cursor) ?? [];
    const blockingRule = getBlockingRule(rules, suspendDuringRecess);

    if (countBusinessDays) {
      if (wd === 0 || wd === 6) {
        dayByDayLog.push({
          date: cursor,
          weekdayLabel: getWeekdayNamePt(cursor),
          status: 'skipped_weekend',
          countedNumber: null,
          reason: 'Final de semana não útil',
        });
        cursor = addDaysIso(cursor, 1);
        continue;
      }

      if (blockingRule) {
        const status =
          blockingRule.scope === 'recess'
            ? 'skipped_recess'
            : blockingRule.scope === 'suspension'
              ? 'skipped_suspension'
              : 'skipped_holiday';
        if (blockingRule.scope === 'recess') appliedRecess = true;
        else if (blockingRule.scope === 'suspension') appliedSuspension = true;
        else appliedHoliday = true;

        dayByDayLog.push({
          date: cursor,
          weekdayLabel: getWeekdayNamePt(cursor),
          status,
          countedNumber: null,
          reason: `${blockingRule.name} (${blockingRule.scope})`,
        });
        cursor = addDaysIso(cursor, 1);
        continue;
      }

      counted += 1;
      lastCountedDate = cursor;
      dayByDayLog.push({
        date: cursor,
        weekdayLabel: getWeekdayNamePt(cursor),
        status: 'counted',
        countedNumber: counted,
        reason: `Dia útil ${counted}/${targetDays}`,
      });
      cursor = addDaysIso(cursor, 1);
    } else {
      // Dias corridos (Penal / Administrativo / Personalizado corrido)
      // Suspensão formal explícita suspende a fluência mesmo em corridos
      if (blockingRule && (blockingRule.scope === 'suspension' || (blockingRule.scope === 'recess' && suspendDuringRecess))) {
        const status = blockingRule.scope === 'recess' ? 'skipped_recess' : 'skipped_suspension';
        if (blockingRule.scope === 'recess') appliedRecess = true;
        else appliedSuspension = true;
        dayByDayLog.push({
          date: cursor,
          weekdayLabel: getWeekdayNamePt(cursor),
          status,
          countedNumber: null,
          reason: `${blockingRule.name} (suspensão)`,
        });
        cursor = addDaysIso(cursor, 1);
        continue;
      }

      counted += 1;
      lastCountedDate = cursor;
      dayByDayLog.push({
        date: cursor,
        weekdayLabel: getWeekdayNamePt(cursor),
        status: 'counted',
        countedNumber: counted,
        reason: `Dia corrido ${counted}/${targetDays}`,
      });
      cursor = addDaysIso(cursor, 1);
    }
  }

  if (counted !== targetDays) {
    throw new Error('Não foi possível concluir a contagem dentro do limite de cálculo.');
  }

  let finalDueDate = lastCountedDate;
  let extendedFinal = false;

  if (extendToNextBusinessDay) {
    let extGuard = 0;
    let foundBusinessDay = false;
    while (extGuard < 180) {
      extGuard += 1;
      const wd = getWeekdayIso(finalDueDate);
      const rules = holidayMap.get(finalDueDate) ?? [];
      const blockingRule = getBlockingRule(rules, suspendDuringRecess);

      if (wd === 0 || wd === 6 || blockingRule) {
        extendedFinal = true;
        const nextDay = addDaysIso(finalDueDate, 1);
        dayByDayLog.push({
          date: nextDay,
          weekdayLabel: getWeekdayNamePt(nextDay),
          status: 'extended_final',
          countedNumber: targetDays,
          reason:
            wd === 0 || wd === 6
              ? `Prorrogado de ${finalDueDate} (final de semana) para próximo dia útil`
              : `Prorrogado de ${finalDueDate} (${blockingRule?.name ?? 'feriado'}) para próximo dia útil`,
        });
        finalDueDate = nextDay;
        continue;
      }
      foundBusinessDay = true;
      break;
    }
    if (!foundBusinessDay) throw new Error('Não foi possível encontrar um dia útil para o vencimento.');
  }

  if (appliedRecess) {
    warnings.push('Contagem considerou suspensão pelo Recesso Forense (Art. 220 do CPC).');
  }
  if (appliedSuspension) {
    warnings.push('Contagem considerou período de suspensão de expediente/prazos cadastrado.');
  }
  if (appliedHoliday) {
    warnings.push('Contagem saltou feriado(s) cadastrado(s) no calendário.');
  }
  if (extendedFinal) {
    warnings.push(
      `Vencimento original (${lastCountedDate}) prorrogado para o primeiro dia útil seguinte (${finalDueDate}).`,
    );
  }

  return {
    calculatedDueAt: finalDueDate,
    dueDateIso: finalDueDate,
    isPreliminary,
    dayByDayLog,
    warnings,
    summaryText: `Regime ${input.countingRegime} (${targetDays} dias, início ${input.initialEventDate}): vencimento calculado em ${finalDueDate} (${getWeekdayNamePt(finalDueDate)}).`,
  };
}
