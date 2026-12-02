import PizZip from 'pizzip';
import { inflateRawSync } from 'node:zlib';

export interface ParsedTableResult {
  headers: string[];
  rows: Array<Record<string, string>>;
  totalRows: number;
}

function decodeXmlEntities(value: string): string {
  return value
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex: string) =>
      String.fromCodePoint(Number.parseInt(hex, 16)),
    )
    .replace(/&#(\d+);/g, (_m, dec: string) =>
      String.fromCodePoint(Number.parseInt(dec, 10)),
    )
    .replace(/&amp;/g, '&');
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function detectDelimiter(headerLine: string): ',' | ';' {
  let commas = 0;
  let semis = 0;
  let inQuotes = false;
  for (let i = 0; i < headerLine.length; i += 1) {
    const ch = headerLine[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (!inQuotes) {
      if (ch === ',') commas += 1;
      if (ch === ';') semis += 1;
    }
  }
  return semis > commas ? ';' : ',';
}

/**
 * Parser RFC 4180 para CSV com suporte a vírgula, ponto-e-vírgula (padrão Excel PT-BR) e BOM UTF-8.
 */
export function parseCsvMatrix(rawText: string): string[][] {
  const cleaned = rawText.replace(/^\uFEFF/, '');
  const firstBreak = cleaned.search(/\r?\n/);
  const firstLine = firstBreak >= 0 ? cleaned.slice(0, firstBreak) : cleaned;
  const delimiter = detectDelimiter(firstLine);

  const matrix: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < cleaned.length; i += 1) {
    const ch = cleaned[i]!;
    if (inQuotes) {
      if (ch === '"') {
        if (cleaned[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(cell.trim());
      cell = '';
    } else if (ch === '\r') {
      if (cleaned[i + 1] === '\n') {
        i += 1;
      }
      row.push(cell.trim());
      if (row.some((v) => v.length > 0)) {
        matrix.push(row);
      }
      row = [];
      cell = '';
    } else if (ch === '\n') {
      row.push(cell.trim());
      if (row.some((v) => v.length > 0)) {
        matrix.push(row);
      }
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }

  row.push(cell.trim());
  if (row.some((v) => v.length > 0)) {
    matrix.push(row);
  }

  return matrix;
}

export function matrixToTableResult(matrix: string[][]): ParsedTableResult {
  if (matrix.length === 0) {
    return { headers: [], rows: [], totalRows: 0 };
  }

  const rawHeaders = matrix[0] ?? [];
  const headers = rawHeaders.map((h, idx) => (h.trim().length > 0 ? h.trim() : `col_${idx + 1}`));
  const rows: Array<Record<string, string>> = [];

  for (let r = 1; r < matrix.length; r += 1) {
    const values = matrix[r] ?? [];
    if (!values.some((v) => v.trim().length > 0)) {
      continue;
    }
    const record: Record<string, string> = {};
    headers.forEach((header, idx) => {
      record[header] = (values[idx] ?? '').trim();
    });
    rows.push(record);
  }

  return {
    headers,
    rows,
    totalRows: rows.length,
  };
}

export function parseCsvRows(rawText: string): ParsedTableResult {
  return matrixToTableResult(parseCsvMatrix(rawText));
}

function columnLettersToIndex(letters: string): number {
  let idx = 0;
  const upper = letters.toUpperCase();
  for (let i = 0; i < upper.length; i += 1) {
    idx = idx * 26 + (upper.charCodeAt(i) - 64);
  }
  return Math.max(0, idx - 1);
}

function indexToColumnLetters(index: number): string {
  let n = index + 1;
  let result = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    result = String.fromCharCode(65 + rem) + result;
    n = Math.floor((n - 1) / 26);
  }
  return result;
}

function parseSharedStrings(xmlText: string): string[] {
  const strings: string[] = [];
  const siRegex = /<si\b[^>]*>([\s\S]*?)<\/si>/g;
  let siMatch = siRegex.exec(xmlText);
  while (siMatch) {
    const block = siMatch[1] ?? '';
    const tRegex = /<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g;
    let combined = '';
    let tMatch = tRegex.exec(block);
    while (tMatch) {
      combined += decodeXmlEntities(tMatch[1] ?? '');
      tMatch = tRegex.exec(block);
    }
    strings.push(combined);
    siMatch = siRegex.exec(xmlText);
  }
  return strings;
}

function resolveWorksheetPath(zip: PizZip): string | null {
  if (zip.file('xl/worksheets/sheet1.xml')) {
    return 'xl/worksheets/sheet1.xml';
  }
  const sheetFiles = Object.keys(zip.files)
    .filter((name) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(name))
    .sort();
  return sheetFiles[0] ?? null;
}

/**
 * Lê planilhas XLSX reais usando PizZip sobre OOXML padrão (sem dependências externas vulneráveis).
 */
const MAX_XLSX_XML_BYTES = 50 * 1024 * 1024;
const MAX_XLSX_ROWS = 100_000;

function readBoundedXml(entry: ReturnType<PizZip['file']> | object | null): string {
  if (!entry) return '';
  const data = (entry as { _data?: {
    uncompressedSize: number;
    compressionMethod: string;
    getCompressedContent(): Uint8Array;
  } })._data;
  if (!data || !Number.isSafeInteger(data.uncompressedSize) || data.uncompressedSize < 0 ||
      data.uncompressedSize > MAX_XLSX_XML_BYTES) {
    throw new Error('A entrada XLSX excede o limite de descompressão.');
  }
  const raw = Buffer.from(data.getCompressedContent());
  const method = data.compressionMethod;
  if (method !== String.fromCharCode(0, 0) && method !== String.fromCharCode(8, 0)) {
    throw new Error('Método de compactação XLSX não suportado.');
  }
  const bytes = method === String.fromCharCode(0, 0)
    ? raw
    : inflateRawSync(raw, { maxOutputLength: MAX_XLSX_XML_BYTES });
  if (bytes.length !== data.uncompressedSize) throw new Error('Entrada XLSX inconsistente.');
  return bytes.toString('utf8');
}

export function parseXlsxRows(buffer: Buffer): ParsedTableResult {
  const zip = new PizZip(buffer);
  const sheetPath = resolveWorksheetPath(zip);
  if (!sheetPath) {
    throw new Error('Planilha XLSX inválida: nenhuma aba encontrada.');
  }

  const sharedStringsXml = readBoundedXml(zip.file('xl/sharedStrings.xml'));
  const sharedStrings = sharedStringsXml ? parseSharedStrings(sharedStringsXml) : [];
  const sheetXml = readBoundedXml(zip.file(sheetPath));

  const matrix: string[][] = [];
  const rowRegex = /<row\b[^>]*>([\s\S]*?)<\/row>/g;
  let rowMatch = rowRegex.exec(sheetXml);

  while (rowMatch) {
    if (matrix.length >= MAX_XLSX_ROWS) {
      throw new Error('Planilha XLSX excede o limite máximo de 100.000 linhas.');
    }
    const rowBody = rowMatch[1] ?? '';
    const rowCells: string[] = [];
    let fallbackCol = 0;

    const cellRegex = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;
    let cellMatch = cellRegex.exec(rowBody);
    while (cellMatch) {
      const attrs = cellMatch[1] ?? '';
      const inner = cellMatch[2] ?? '';

      const refMatch = /\br="([A-Za-z]+)\d+"/i.exec(attrs);
      const colIdx = refMatch?.[1] ? columnLettersToIndex(refMatch[1]) : fallbackCol;
      fallbackCol = colIdx + 1;

      const typeMatch = /\bt="([^"]+)"/i.exec(attrs);
      const cellType = typeMatch?.[1] ?? 'n';

      let value = '';
      if (cellType === 'inlineStr') {
        const tRegex = /<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g;
        let tMatch = tRegex.exec(inner);
        while (tMatch) {
          value += decodeXmlEntities(tMatch[1] ?? '');
          tMatch = tRegex.exec(inner);
        }
      } else {
        const vMatch = /<v[^>]*>([\s\S]*?)<\/v>/.exec(inner);
        const rawVal = vMatch ? decodeXmlEntities(vMatch[1] ?? '') : '';
        if (cellType === 's') {
          const ssIndex = Number.parseInt(rawVal, 10);
          value = Number.isInteger(ssIndex) ? (sharedStrings[ssIndex] ?? '') : '';
        } else if (cellType === 'b') {
          value = rawVal === '1' ? 'TRUE' : 'FALSE';
        } else {
          value = rawVal;
        }
      }

      rowCells[colIdx] = value.trim();
      cellMatch = cellRegex.exec(rowBody);
    }

    for (let i = 0; i < rowCells.length; i += 1) {
      rowCells[i] = rowCells[i] ?? '';
    }
    if (rowCells.some((c) => c.length > 0)) {
      matrix.push(rowCells);
    }

    rowMatch = rowRegex.exec(sheetXml);
  }

  return matrixToTableResult(matrix);
}

/**
 * Gera um buffer XLSX OOXML válido e compatível com Excel/LibreOffice/parseXlsxRows.
 */
function sanitizeXlsxFormulaText(str: string): string {
  if (/^-\d+(\.\d+)?$/.test(str)) {
    return str;
  }
  if (/^[\t\r\n ]*[=+\-@]/.test(str)) {
    return `'${str}`;
  }
  return str;
}

export function buildXlsxBuffer(
  sheetName: string,
  headers: string[],
  rows: Array<Array<string | number | null | undefined>>,
): Buffer {
  const zip = new PizZip();
  const safeSheetName = escapeXml(sheetName.slice(0, 31) || 'Dados');

  const allRows: Array<Array<string>> = [
    headers.map((h) => sanitizeXlsxFormulaText(String(h ?? ''))),
    ...rows.map((r) =>
      r.map((cell) => {
        if (cell === null || cell === undefined) return '';
        return typeof cell === 'number' ? String(cell) : sanitizeXlsxFormulaText(String(cell));
      }),
    ),
  ];

  const sheetRowsXml = allRows
    .map((cells, rowIdx) => {
      const rowNum = rowIdx + 1;
      const cellsXml = cells
        .map((val, colIdx) => {
          const ref = `${indexToColumnLetters(colIdx)}${rowNum}`;
          return `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${escapeXml(val)}</t></is></c>`;
        })
        .join('');
      return `<row r="${rowNum}">${cellsXml}</row>`;
    })
    .join('');

  zip.file(
    '[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
</Types>`,
  );

  zip.file(
    '_rels/.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`,
  );

  zip.file(
    'xl/workbook.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    <sheet name="${safeSheetName}" sheetId="1" r:id="rId1"/>
  </sheets>
</workbook>`,
  );

  zip.file(
    'xl/_rels/workbook.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
</Relationships>`,
  );

  zip.file(
    'xl/worksheets/sheet1.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetData>${sheetRowsXml}</sheetData>
</worksheet>`,
  );

  return zip.generate({ type: 'nodebuffer', compression: 'DEFLATE' });
}
