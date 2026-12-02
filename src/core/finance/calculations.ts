export interface GeneratedInstallmentSpec {
  installmentNumber: number;
  dueDate: string;
  amountCents: number;
}

/**
 * Formata valor inteiro em centavos para moeda BRL (R$).
 */
export function formatCentsBrl(cents: number): string {
  const value = Number.isFinite(cents) ? cents / 100 : 0;
  return value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

/**
 * Soma meses sobre uma data ISO `YYYY-MM-DD` sem desvio de fuso horário,
 * ajustando para o último dia válido do mês (ex.: 31/01 + 1 mês -> 28/02).
 */
export function addMonthsIsoDate(baseDateIso: string, monthsToAdd: number): string {
  const parts = baseDateIso.slice(0, 10).split('-').map((n) => Number.parseInt(n, 10));
  const year = parts[0] && Number.isInteger(parts[0]) ? parts[0] : 2026;
  const month = parts[1] && Number.isInteger(parts[1]) ? parts[1] : 1;
  const day = parts[2] && Number.isInteger(parts[2]) ? parts[2] : 1;

  const totalMonths = (year * 12 + (month - 1)) + monthsToAdd;
  const targetYear = Math.floor(totalMonths / 12);
  const targetMonthZero = ((totalMonths % 12) + 12) % 12;

  // Último dia do mês de destino em UTC
  const lastDayOfMonth = new Date(Date.UTC(targetYear, targetMonthZero + 1, 0)).getUTCDate();
  const clampedDay = Math.min(day, lastDayOfMonth);

  return `${String(targetYear).padStart(4, '0')}-${String(targetMonthZero + 1).padStart(2, '0')}-${String(clampedDay).padStart(2, '0')}`;
}

/**
 * Distribui valor inteiro em centavos por N parcelas mantendo soma exata sem arredondamento flutuante.
 * Qualquer resto de centavos é alocado na primeira parcela.
 */
export function splitAmountIntoInstallments(
  totalCents: number,
  count: number,
  firstDueDateIso: string,
): GeneratedInstallmentSpec[] {
  if (!Number.isInteger(totalCents) || totalCents <= 0) {
    throw new Error('Valor total em centavos deve ser inteiro positivo.');
  }
  if (!Number.isInteger(count) || count < 1 || count > 120) {
    throw new Error('Quantidade de parcelas deve estar entre 1 e 120.');
  }

  const base = Math.floor(totalCents / count);
  const remainder = totalCents - base * count;
  const result: GeneratedInstallmentSpec[] = [];

  for (let i = 0; i < count; i += 1) {
    result.push({
      installmentNumber: i + 1,
      dueDate: addMonthsIsoDate(firstDueDateIso, i),
      amountCents: i === 0 ? base + remainder : base,
    });
  }

  return result;
}

/**
 * Determina o status da parcela com base nos centavos pagos e data de vencimento.
 */
export function computeInstallmentStatus(
  amountCents: number,
  paidCents: number,
  dueDateIso: string,
  todayIso: string,
): 'pending' | 'partial' | 'paid' | 'overdue' {
  if (paidCents >= amountCents && amountCents > 0) {
    return 'paid';
  }
  if (paidCents > 0) {
    return dueDateIso.slice(0, 10) < todayIso.slice(0, 10) ? 'overdue' : 'partial';
  }
  if (dueDateIso.slice(0, 10) < todayIso.slice(0, 10)) {
    return 'overdue';
  }
  return 'pending';
}

function sanitizeSpreadsheetFormula(str: string): string {
  // Permite números negativos válidos (ex.: "-123.45"), mas neutraliza qualquer prefixo de fórmula (=, +, -, @, tab/CR)
  if (/^-\d+(\.\d+)?$/.test(str)) {
    return str;
  }
  if (/^[\t\r\n ]*[=+\-@]/.test(str)) {
    return `'${str}`;
  }
  return str;
}

function escapeCsvCell(value: string | number | null | undefined): string {
  const raw = value === null || value === undefined ? '' : String(value);
  const str = typeof value === 'number' ? raw : sanitizeSpreadsheetFormula(raw);
  if (/[;"\r\n,]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Gera CSV UTF-8 com BOM e delimitador `;` (compatível com Excel pt-BR).
 */
export function buildCsvBuffer(
  headers: string[],
  rows: Array<Array<string | number | null | undefined>>,
): Buffer {
  const lines = [
    headers.map((h) => escapeCsvCell(h)).join(';'),
    ...rows.map((r) => r.map((cell) => escapeCsvCell(cell)).join(';')),
  ];
  return Buffer.from(`\uFEFF${lines.join('\r\n')}`, 'utf8');
}
