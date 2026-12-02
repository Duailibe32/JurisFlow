import type { StudioBlock, StudioDocumentAst } from '@shared/templates/studioDocument';
import { formatBrl, formatDateBr, formatMonthBr } from './common';
import { LAWYER_REVIEW_NOTICE, type CalculationResult, type MemoryCell, type MemoryColumn } from './types';

/** Formata uma célula da memória de cálculo para exibição (pt-BR). */
export function formatMemoryCell(column: MemoryColumn, value: MemoryCell | undefined): string {
  if (value === null || value === undefined || value === '') return '';
  switch (column.type) {
    case 'money':
      return typeof value === 'number' ? formatBrl(value) : String(value);
    case 'percent':
      return typeof value === 'number'
        ? `${value.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 4 })}%`
        : String(value);
    case 'factor':
      return typeof value === 'number'
        ? value.toLocaleString('pt-BR', { minimumFractionDigits: 6, maximumFractionDigits: 8 })
        : String(value);
    case 'number':
      return typeof value === 'number' ? value.toLocaleString('pt-BR', { maximumFractionDigits: 4 }) : String(value);
    case 'date':
      return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? formatDateBr(value) : String(value);
    case 'month':
      return typeof value === 'string' && /^\d{4}-\d{2}$/.test(value) ? formatMonthBr(value) : String(value);
    default:
      return String(value);
  }
}

/** Valor bruto para planilha: dinheiro em reais com ponto decimal, demais como texto formatado. */
function rawCell(column: MemoryColumn, value: MemoryCell | undefined): string | number | null {
  if (value === null || value === undefined) return null;
  if (column.type === 'money' && typeof value === 'number') return value / 100;
  if ((column.type === 'factor' || column.type === 'percent' || column.type === 'number') && typeof value === 'number') return value;
  return formatMemoryCell(column, value);
}

/** Matriz única com toda a memória de cálculo (cabeçalho, entradas, seções, totais, regras e avisos). */
export function resultToMatrix(result: CalculationResult): Array<Array<string | number | null>> {
  const out: Array<Array<string | number | null>> = [];
  out.push([result.title]);
  out.push([`Data-base: ${formatDateBr(result.baseDate)}`, `Índices: ${result.indicesVersion}`]);
  out.push([LAWYER_REVIEW_NOTICE]);
  out.push([]);
  out.push(['Dados informados']);
  for (const item of result.inputSummary) out.push([item.label, item.value]);
  for (const section of result.sections) {
    out.push([]);
    out.push([section.title]);
    if (section.description) out.push([section.description]);
    out.push(section.columns.map((c) => c.label));
    for (const row of section.rows) out.push(section.columns.map((c) => rawCell(c, row[c.key])));
    if (section.totalRow) out.push(section.columns.map((c) => rawCell(c, section.totalRow?.[c.key])));
  }
  out.push([]);
  out.push(['Totais']);
  for (const t of result.totals) out.push([t.label, t.cents / 100]);
  out.push([]);
  out.push(['Regras e fundamentos aplicados']);
  for (const r of result.rules) out.push([r.basis, r.text]);
  if (result.indices.length) {
    out.push([]);
    out.push(['Índices utilizados']);
    for (const i of result.indices) out.push([i.label, `${formatMonthBr(i.from)} a ${formatMonthBr(i.to)}`]);
  }
  if (result.warnings.length) {
    out.push([]);
    out.push(['Avisos']);
    for (const w of result.warnings) out.push([w]);
  }
  return out;
}

function sanitizeSpreadsheetText(text: string): string {
  return /^[\t\r\n ]*[=+\-@]/.test(text) && !/^-\d+([.,]\d+)?$/.test(text) ? `'${text}` : text;
}

/** CSV com separador ";" e BOM UTF-8 (abre corretamente no Excel em português). */
export function resultToCsv(result: CalculationResult): string {
  const lines = resultToMatrix(result).map((row) =>
    row
      .map((cell) => {
        if (cell === null) return '';
        const text = typeof cell === 'number' ? String(cell).replace('.', ',') : sanitizeSpreadsheetText(cell);
        return /[;"\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
      })
      .join(';'),
  );
  return `${String.fromCharCode(0xfeff)}${lines.join('\r\n')}\r\n`;
}

let blockSeq = 0;
function bid(): string {
  blockSeq += 1;
  return `calc-${blockSeq}`;
}

function paragraph(text: string, opts: { bold?: boolean; size?: number; italic?: boolean } = {}): StudioBlock {
  return {
    id: bid(),
    type: 'paragraph',
    align: 'left',
    runs: [{ text, bold: opts.bold, italic: opts.italic, fontSizePt: opts.size }],
  };
}

/** Converte a memória de cálculo em documento do Studio (PDF com o papel timbrado do escritório). */
export function resultToStudioAst(result: CalculationResult): StudioDocumentAst {
  const blocks: StudioBlock[] = [];
  blocks.push({ id: bid(), type: 'heading1', align: 'center', runs: [{ text: result.title }] });
  blocks.push(paragraph(`Memória de cálculo — data-base ${formatDateBr(result.baseDate)} — índices ${result.indicesVersion}`, { size: 9 }));
  blocks.push(paragraph(LAWYER_REVIEW_NOTICE, { bold: true, size: 9 }));
  blocks.push({ id: bid(), type: 'heading2', runs: [{ text: 'Dados informados' }] });
  blocks.push({
    id: bid(),
    type: 'table',
    table: { hasHeaderRow: false, rows: result.inputSummary.map((i) => [{ text: i.label, bold: true }, { text: i.value }]) },
  });
  for (const section of result.sections) {
    blocks.push({ id: bid(), type: 'heading2', runs: [{ text: section.title }] });
    if (section.description) blocks.push(paragraph(section.description, { size: 9 }));
    const header = section.columns.map((c) => ({ text: c.label, bold: true }));
    const body = section.rows.map((row) =>
      section.columns.map((c) => ({
        text: formatMemoryCell(c, row[c.key]),
        align: c.type === 'text' ? ('left' as const) : ('right' as const),
      })),
    );
    if (section.totalRow) {
      body.push(
        section.columns.map((c) => ({
          text: formatMemoryCell(c, section.totalRow?.[c.key]),
          bold: true,
          align: c.type === 'text' ? ('left' as const) : ('right' as const),
        })),
      );
    }
    blocks.push({ id: bid(), type: 'table', table: { hasHeaderRow: true, rows: [header, ...body] } });
  }
  blocks.push({ id: bid(), type: 'heading2', runs: [{ text: 'Totais' }] });
  blocks.push({
    id: bid(),
    type: 'table',
    table: {
      hasHeaderRow: false,
      rows: result.totals.map((t) => [
        { text: t.label, bold: Boolean(t.emphasis) },
        { text: formatBrl(t.cents), bold: Boolean(t.emphasis), align: 'right' as const },
      ]),
    },
  });
  blocks.push({ id: bid(), type: 'heading2', runs: [{ text: 'Regras e fundamentos aplicados' }] });
  blocks.push({
    id: bid(),
    type: 'bullet_list',
    items: result.rules.map((r) => [{ text: `${r.basis}: `, bold: true }, { text: r.text }]),
  });
  if (result.indices.length) {
    blocks.push({ id: bid(), type: 'heading2', runs: [{ text: 'Índices utilizados' }] });
    blocks.push({
      id: bid(),
      type: 'bullet_list',
      items: result.indices.map((i) => [{ text: `${i.label}: ${formatMonthBr(i.from)} a ${formatMonthBr(i.to)}` }]),
    });
  }
  if (result.warnings.length) {
    blocks.push({ id: bid(), type: 'heading2', runs: [{ text: 'Avisos' }] });
    blocks.push({ id: bid(), type: 'bullet_list', items: result.warnings.map((w) => [{ text: w }]) });
  }
  return { version: 1, blocks };
}
