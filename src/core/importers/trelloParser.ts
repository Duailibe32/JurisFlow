import { parseCsvRows } from '../spreadsheets/xlsxLite';

export interface ParsedTrelloColumn {
  externalId: string;
  name: string;
  position: number;
}

export interface ParsedTrelloLabel {
  externalId: string;
  name: string;
  color: string;
}

export interface ParsedTrelloCard {
  externalId: string;
  listExternalId: string;
  listName: string;
  title: string;
  description: string;
  dueAt: string | null;
  position: number;
  labelNames: string[];
  clientNameCandidate: string | null;
}

export interface ParsedTrelloBoard {
  sourceFormat: 'trello_json' | 'trello_csv';
  boardName: string;
  columns: ParsedTrelloColumn[];
  labels: ParsedTrelloLabel[];
  cards: ParsedTrelloCard[];
}

const TRELLO_COLOR_HEX: Record<string, string> = {
  green: '#168B76',
  yellow: '#D6B47A',
  orange: '#D97706',
  red: '#DC2626',
  purple: '#7C3AED',
  blue: '#263D57',
  sky: '#0284C7',
  lime: '#65A30D',
  pink: '#DB2777',
  black: '#14263D',
};

function inferClientCandidate(cardName: string): string | null {
  const cleaned = cardName.trim();
  if (!cleaned) return null;
  const split = cleaned.split(/\s+[—–-]\s+|\s*\|\s*|\s*:\s*/);
  const first = (split[0] ?? '').trim();
  if (first.length >= 3 && first.length <= 120) {
    return first;
  }
  return null;
}

interface RawTrelloList {
  id?: unknown;
  name?: unknown;
  closed?: unknown;
  pos?: unknown;
}

interface RawTrelloLabel {
  id?: unknown;
  name?: unknown;
  color?: unknown;
}

interface RawTrelloCard {
  id?: unknown;
  idList?: unknown;
  name?: unknown;
  desc?: unknown;
  due?: unknown;
  pos?: unknown;
  closed?: unknown;
  idLabels?: unknown;
  labels?: unknown;
}

/**
 * Converte exportação JSON oficial do Trello para estrutura normalizada do JurisFlow.
 */
export function parseTrelloJson(rawJson: string): ParsedTrelloBoard {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch (error) {
    throw new Error(
      `JSON do Trello inválido: ${error instanceof Error ? error.message : String(error)}`,
      { cause: error },
    );
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Arquivo JSON do Trello deve conter um objeto raiz válido.');
  }

  const root = parsed as Record<string, unknown>;
  const boardName =
    typeof root.name === 'string' && root.name.trim().length > 0
      ? root.name.trim()
      : 'Quadro Importado do Trello';

  const rawLists = Array.isArray(root.lists) ? (root.lists as RawTrelloList[]) : [];
  const rawCards = Array.isArray(root.cards) ? (root.cards as RawTrelloCard[]) : [];
  const rawLabels = Array.isArray(root.labels) ? (root.labels as RawTrelloLabel[]) : [];

  const openLists = rawLists
    .filter((l) => l && l.closed !== true && typeof l.name === 'string')
    .sort((a, b) => Number(a.pos ?? 0) - Number(b.pos ?? 0));

  const columns: ParsedTrelloColumn[] = openLists.map((l, idx) => ({
    externalId: typeof l.id === 'string' ? l.id : `list-${idx + 1}`,
    name: String(l.name).trim(),
    position: idx,
  }));

  const colMap = new Map(columns.map((c) => [c.externalId, c]));

  const labelById = new Map<string, ParsedTrelloLabel>();
  const labels: ParsedTrelloLabel[] = [];
  for (const lbl of rawLabels) {
    if (!lbl || typeof lbl !== 'object') continue;
    const id = typeof lbl.id === 'string' ? lbl.id : '';
    const colorKey = typeof lbl.color === 'string' ? lbl.color.toLowerCase() : 'blue';
    const name =
      typeof lbl.name === 'string' && lbl.name.trim().length > 0
        ? lbl.name.trim()
        : typeof lbl.color === 'string' && lbl.color.trim().length > 0
          ? lbl.color.trim()
          : '';
    if (!name) continue;
    const item: ParsedTrelloLabel = {
      externalId: id || name,
      name,
      color: TRELLO_COLOR_HEX[colorKey] ?? '#263D57',
    };
    if (id) labelById.set(id, item);
    if (!labels.some((x) => x.name.toLowerCase() === item.name.toLowerCase())) {
      labels.push(item);
    }
  }

  const cards: ParsedTrelloCard[] = [];
  const activeCards = rawCards
    .filter((c) => c && c.closed !== true && typeof c.name === 'string' && c.name.trim().length > 0)
    .sort((a, b) => Number(a.pos ?? 0) - Number(b.pos ?? 0));

  activeCards.forEach((c, idx) => {
    const listId = typeof c.idList === 'string' ? c.idList : columns[0]?.externalId ?? 'list-default';
    let listInfo = colMap.get(listId);
    if (!listInfo) {
      listInfo = {
        externalId: listId,
        name: 'Importados do Trello',
        position: columns.length,
      };
      colMap.set(listId, listInfo);
      columns.push(listInfo);
    }

    const labelNames = new Set<string>();
    if (Array.isArray(c.labels)) {
      for (const item of c.labels) {
        if (item && typeof item === 'object') {
          const rec = item as RawTrelloLabel;
          const nm =
            typeof rec.name === 'string' && rec.name.trim()
              ? rec.name.trim()
              : typeof rec.color === 'string' && rec.color.trim()
                ? rec.color.trim()
                : '';
          if (nm) labelNames.add(nm);
        }
      }
    }
    if (Array.isArray(c.idLabels)) {
      for (const id of c.idLabels) {
        if (typeof id === 'string') {
          const resolved = labelById.get(id);
          if (resolved) labelNames.add(resolved.name);
        }
      }
    }

    const title = String(c.name).trim();
    cards.push({
      externalId: typeof c.id === 'string' ? c.id : `card-${idx + 1}`,
      listExternalId: listInfo.externalId,
      listName: listInfo.name,
      title,
      description: typeof c.desc === 'string' ? c.desc.trim() : '',
      dueAt: typeof c.due === 'string' && c.due.trim().length > 0 ? c.due.trim() : null,
      position: idx,
      labelNames: Array.from(labelNames),
      clientNameCandidate: inferClientCandidate(title),
    });
  });

  return {
    sourceFormat: 'trello_json',
    boardName,
    columns,
    labels,
    cards,
  };
}

function findColumnKey(headers: string[], candidates: string[]): string | null {
  const lowerMap = new Map(headers.map((h) => [h.toLowerCase(), h]));
  for (const cand of candidates) {
    const exact = lowerMap.get(cand.toLowerCase());
    if (exact) return exact;
  }
  for (const header of headers) {
    const low = header.toLowerCase();
    if (candidates.some((cand) => low.includes(cand.toLowerCase()))) {
      return header;
    }
  }
  return null;
}

/**
 * Converte exportação CSV de quadros do Trello para o formato normalizado.
 */
export function parseTrelloCsv(rawCsv: string, boardName = 'Quadro Trello (CSV)'): ParsedTrelloBoard {
  const table = parseCsvRows(rawCsv);
  if (table.headers.length === 0) {
    throw new Error('Arquivo CSV do Trello está vazio ou sem cabeçalhos.');
  }

  const titleKey = findColumnKey(table.headers, ['Card Name', 'Nome do cartão', 'Título', 'Title', 'Nome']);
  const listKey = findColumnKey(table.headers, ['List Name', 'Nome da lista', 'Lista', 'Coluna', 'Status']);
  const descKey = findColumnKey(table.headers, ['Card Description', 'Descrição', 'Description', 'Desc']);
  const dueKey = findColumnKey(table.headers, ['Due Date', 'Data de entrega', 'Prazo', 'Due']);
  const labelKey = findColumnKey(table.headers, ['Labels', 'Etiquetas', 'Label']);
  const idKey = findColumnKey(table.headers, ['Card ID', 'ID']);
  const archivedKey = findColumnKey(table.headers, ['Archived', 'Arquivado']);

  if (!titleKey) {
    throw new Error('CSV do Trello não possui coluna de título do cartão (ex.: Card Name ou Título).');
  }

  const columnsMap = new Map<string, ParsedTrelloColumn>();
  const labelsMap = new Map<string, ParsedTrelloLabel>();
  const cards: ParsedTrelloCard[] = [];

  table.rows.forEach((row, idx) => {
    const isArchived = archivedKey ? /^(true|1|sim|yes)$/i.test(row[archivedKey] ?? '') : false;
    if (isArchived) return;

    const title = (row[titleKey] ?? '').trim();
    if (!title) return;

    const listName = (listKey ? row[listKey] : '')?.trim() || 'Triagem';
    let column = columnsMap.get(listName.toLowerCase());
    if (!column) {
      column = {
        externalId: `csv-col-${columnsMap.size + 1}`,
        name: listName,
        position: columnsMap.size,
      };
      columnsMap.set(listName.toLowerCase(), column);
    }

    const rawLabels = labelKey ? row[labelKey] ?? '' : '';
    const labelNames = rawLabels
      .split(/[;,]/)
      .map((s) => s.trim())
      .filter((s) => s.length > 0);

    for (const lbl of labelNames) {
      const k = lbl.toLowerCase();
      if (!labelsMap.has(k)) {
        labelsMap.set(k, {
          externalId: `csv-lbl-${labelsMap.size + 1}`,
          name: lbl,
          color: '#263D57',
        });
      }
    }

    const dueRaw = (dueKey ? row[dueKey] : '')?.trim() || null;

    cards.push({
      externalId: (idKey ? row[idKey] : '')?.trim() || `csv-card-${idx + 1}`,
      listExternalId: column.externalId,
      listName: column.name,
      title,
      description: (descKey ? row[descKey] : '')?.trim() ?? '',
      dueAt: dueRaw,
      position: cards.length,
      labelNames,
      clientNameCandidate: inferClientCandidate(title),
    });
  });

  return {
    sourceFormat: 'trello_csv',
    boardName,
    columns: Array.from(columnsMap.values()),
    labels: Array.from(labelsMap.values()),
    cards,
  };
}
