/**
 * Utilidades puras compartilhadas pelas calculadoras jurídicas.
 *
 * Convenções (documentadas na memória de cálculo de cada resultado):
 * - Valores monetários de entrada e saída em CENTAVOS inteiros (ADR-010/018).
 * - Os cálculos intermediários usam ponto flutuante de dupla precisão; cada verba
 *   é arredondada para o centavo (meio para cima) no momento em que é apresentada.
 * - Fatores acumulados de índices são exibidos com 8 casas decimais.
 * - Datas civis no formato ISO `AAAA-MM-DD`; competências no formato `AAAA-MM`.
 */

export type MonthKey = string; // AAAA-MM

export function roundCents(value: number): number {
  if (!Number.isFinite(value)) return 0;
  const sign = value < 0 ? -1 : 1;
  return sign * Math.round(Math.abs(value) + 1e-9);
}

/** Converte reais (ponto flutuante) em centavos arredondados. */
export function reaisToCents(reais: number): number {
  return roundCents(reais * 100);
}

export function roundFactor(value: number, digits = 8): number {
  const p = 10 ** digits;
  return Math.round(value * p) / p;
}

export function formatBrl(cents: number): string {
  return (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

export function formatPercent(value: number, digits = 4): string {
  return `${value.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: digits })}%`;
}

export function formatDateBr(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split('-');
  return `${d}/${m}/${y}`;
}

export function formatMonthBr(month: MonthKey): string {
  const [y, m] = month.split('-');
  return `${m}/${y}`;
}

const ISO_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function parseIsoDate(iso: string): { y: number; m: number; d: number } {
  const match = ISO_RE.exec(iso.slice(0, 10));
  if (!match) throw new Error(`Data inválida: ${iso}`);
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  const probe = new Date(Date.UTC(y, m - 1, d));
  if (probe.getUTCFullYear() !== y || probe.getUTCMonth() !== m - 1 || probe.getUTCDate() !== d) {
    throw new Error(`Data inválida: ${iso}`);
  }
  return { y, m, d };
}

export function isValidIsoDate(iso: string): boolean {
  try {
    parseIsoDate(iso);
    return true;
  } catch {
    return false;
  }
}

/** Número de dias desde 1970-01-01 (UTC), para aritmética de datas sem fuso. */
export function toDayNumber(iso: string): number {
  const { y, m, d } = parseIsoDate(iso);
  return Math.floor(Date.UTC(y, m - 1, d) / 86_400_000);
}

export function fromDayNumber(day: number): string {
  const dt = new Date(day * 86_400_000);
  return `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`;
}

export function addDays(iso: string, days: number): string {
  return fromDayNumber(toDayNumber(iso) + days);
}

export function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function daysInMonth(y: number, m: number): number {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

export function monthOf(iso: string): MonthKey {
  return iso.slice(0, 7);
}

export function monthIndex(month: MonthKey): number {
  const [y, m] = month.split('-').map(Number);
  return (y ?? 0) * 12 + ((m ?? 1) - 1);
}

export function monthFromIndex(index: number): MonthKey {
  const y = Math.floor(index / 12);
  const m = (index % 12) + 1;
  return `${y}-${pad2(m)}`;
}

export function addMonths(month: MonthKey, n: number): MonthKey {
  return monthFromIndex(monthIndex(month) + n);
}

/** Lista as competências de `from` até `to`, inclusive. */
export function monthRange(from: MonthKey, to: MonthKey): MonthKey[] {
  const out: MonthKey[] = [];
  for (let i = monthIndex(from); i <= monthIndex(to); i += 1) out.push(monthFromIndex(i));
  return out;
}

/** Soma anos civis a uma data (29/02 vira 28/02 em ano não bissexto). */
export function addYearsIso(iso: string, years: number): string {
  const { y, m, d } = parseIsoDate(iso);
  const ny = y + years;
  return `${ny}-${pad2(m)}-${pad2(Math.min(d, daysInMonth(ny, m)))}`;
}

export function addMonthsIso(iso: string, months: number): string {
  const { y, m, d } = parseIsoDate(iso);
  const idx = y * 12 + (m - 1) + months;
  const ny = Math.floor(idx / 12);
  const nm = (idx % 12) + 1;
  return `${ny}-${pad2(nm)}-${pad2(Math.min(d, daysInMonth(ny, nm)))}`;
}

/** Anos completos entre duas datas (idade/aniversário). */
export function completedYears(fromIso: string, toIso: string): number {
  const a = parseIsoDate(fromIso);
  const b = parseIsoDate(toIso);
  let years = b.y - a.y;
  if (b.m < a.m || (b.m === a.m && b.d < a.d)) years -= 1;
  return Math.max(0, years);
}

/** Domingo de Páscoa (algoritmo de Meeus/Jones/Butcher). */
export function easterSunday(year: number): string {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return `${year}-${pad2(month)}-${pad2(day)}`;
}

/**
 * Feriados nacionais (Lei 662/1949, Lei 6.802/1980, Lei 10.607/2002 e Lei 14.759/2023 — 20/11 a partir de 2024)
 * e Sexta-feira da Paixão. Feriados estaduais e municipais não são considerados (aviso na memória).
 */
export function nationalHolidays(year: number): Set<string> {
  const fixed = ['01-01', '04-21', '05-01', '09-07', '10-12', '11-02', '11-15', '12-25'];
  if (year >= 2024) fixed.push('11-20');
  const set = new Set(fixed.map((md) => `${year}-${md}`));
  set.add(addDays(easterSunday(year), -2));
  return set;
}

/** Dias úteis (segunda a sábado não feriados) e dias de repouso (domingos e feriados) de uma competência. */
export function workAndRestDays(month: MonthKey): { workDays: number; restDays: number } {
  const [y, m] = month.split('-').map(Number) as [number, number];
  const holidays = nationalHolidays(y);
  let workDays = 0;
  let restDays = 0;
  const total = daysInMonth(y, m);
  for (let d = 1; d <= total; d += 1) {
    const iso = `${y}-${pad2(m)}-${pad2(d)}`;
    const weekday = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
    if (weekday === 0 || holidays.has(iso)) restDays += 1;
    else workDays += 1;
  }
  return { workDays, restDays };
}
