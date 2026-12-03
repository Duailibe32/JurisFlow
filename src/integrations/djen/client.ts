import { AppError } from '@shared/errors';
import { onlyDigits, validateCnjNumber } from '@core/validators';
import type { FetchLike } from '@integrations/ai/adapters';

/**
 * API pública Comunica (PJe/CNJ) — Diário de Justiça Eletrônico Nacional (DJEN).
 * Não exige chave. Envia apenas o número CNJ; devolve as comunicações (intimações, citações, editais)
 * publicadas para o processo. Serve de segunda fonte oficial quando o DataJud está sobrecarregado
 * ou ainda não recebeu o processo (comum em processos recentes).
 */
export const DJEN_API_BASE = 'https://comunicaapi.pje.jus.br/api/v1/comunicacao';

const RETRYABLE_STATUS = new Set([429, 500, 502, 503, 504]);
const MAX_TEXT_LENGTH = 6_000;

export interface DjenCommunication {
  id: string;
  /** Número do processo só com dígitos (20) e com máscara, como publicado. */
  cnjDigits: string;
  cnjMasked: string;
  /** Advogados intimados (nome + OAB), quando a API informa. */
  lawyers: Array<{ name: string; oab: string }>;
  publishedAt: string; // AAAA-MM-DD
  tribunal: string;
  kind: string; // Intimação, Citação, Edital...
  organ: string;
  legalClass: string;
  documentType: string;
  text: string;
  link: string | null;
  requiresDeadline: boolean;
}

export interface DjenQueryResult {
  cnjDigits: string;
  communications: DjenCommunication[];
  /** Total informado pela API (pode ser maior que o número baixado se houver muitas páginas). */
  totalReported: number;
}

interface RawDjenItem {
  id?: number | string;
  numero_processo?: string;
  numeroprocessocommascara?: string;
  destinatarioadvogados?: Array<{ advogado?: { nome?: string; numero_oab?: string; uf_oab?: string } }>;
  data_disponibilizacao?: string;
  siglaTribunal?: string;
  tipoComunicacao?: string;
  nomeOrgao?: string;
  nomeClasse?: string;
  tipoDocumento?: string;
  texto?: string;
  link?: string;
  ativo?: boolean;
  data_cancelamento?: string | null;
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

/** Remove marcação HTML eventual, decodifica entidades simples e compacta espaços. */
export function cleanDjenText(raw: string): string {
  const text = raw
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&(#\d+|[a-z]+);/gi, (m, code: string) => {
      if (code.startsWith('#')) {
        const n = Number(code.slice(1));
        return Number.isFinite(n) && n > 0 && n < 0x10ffff ? String.fromCodePoint(n) : ' ';
      }
      return ENTITIES[code.toLowerCase()] ?? m;
    })
    .replace(/[ \t\f\v]+/g, ' ')
    .replace(/\s*\n\s*/g, '\n')
    .trim();
  return text.length > MAX_TEXT_LENGTH ? `${text.slice(0, MAX_TEXT_LENGTH)}…` : text;
}

/** Só aceita links https de domínios do Judiciário (.jus.br). */
export function safeJudiciaryLink(raw: unknown): string | null {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  try {
    const url = new URL(raw.trim());
    if (url.protocol !== 'https:') return null;
    const host = url.hostname.toLowerCase();
    return host === 'jus.br' || host.endsWith('.jus.br') ? url.toString() : null;
  } catch {
    return null;
  }
}

function needsDeadline(kind: string, text: string): boolean {
  const k = kind.toLowerCase();
  if (/intima|cita|notifica/.test(k)) return true;
  return /\bprazo\b|\bintim[ao]/i.test(text.slice(0, 1500));
}

function mapItem(item: RawDjenItem): DjenCommunication | null {
  const date = typeof item.data_disponibilizacao === 'string' ? item.data_disponibilizacao.slice(0, 10) : '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  if (item.ativo === false || item.data_cancelamento) return null;
  const kind = (item.tipoComunicacao ?? '').trim() || 'Comunicação';
  const text = cleanDjenText(item.texto ?? '');
  const cnjDigits = onlyDigits(item.numero_processo ?? item.numeroprocessocommascara ?? '');
  const lawyers = (Array.isArray(item.destinatarioadvogados) ? item.destinatarioadvogados : [])
    .map((d) => ({
      name: (d.advogado?.nome ?? '').trim(),
      oab: d.advogado?.numero_oab ? `${onlyDigits(d.advogado.numero_oab)}/${(d.advogado.uf_oab ?? '').toUpperCase()}` : '',
    }))
    .filter((l) => l.name || l.oab)
    .slice(0, 30);
  return {
    id: String(item.id ?? `${date}-${kind}`),
    cnjDigits,
    cnjMasked: (item.numeroprocessocommascara ?? '').trim(),
    lawyers,
    publishedAt: date,
    tribunal: (item.siglaTribunal ?? '').trim(),
    kind,
    organ: (item.nomeOrgao ?? '').trim(),
    legalClass: (item.nomeClasse ?? '').trim(),
    documentType: (item.tipoDocumento ?? '').trim(),
    text,
    link: safeJudiciaryLink(item.link),
    requiresDeadline: needsDeadline(kind, text),
  };
}

export interface DjenQueryOptions {
  fetchFn?: FetchLike;
  timeoutMs?: number;
  maxAttempts?: number;
  retryDelaysMs?: number[];
  sleepFn?: (ms: number) => Promise<void>;
  /** Páginas de 100 comunicações (padrão 3, máximo 20). */
  maxPages?: number;
}

/** Filtros aceitos pela API Comunica (conferidos na API real em 02/12/2026). */
export interface DjenFilters {
  numeroProcesso?: string;
  numeroOab?: string;
  ufOab?: string;
  dataDisponibilizacaoInicio?: string;
  dataDisponibilizacaoFim?: string;
}

const UF_LIST = new Set(['AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS', 'MG', 'PA', 'PB', 'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO']);

/** Normaliza OAB ("12.345", "12345/PI") para só dígitos + UF válida; devolve null se inválida. */
export function normalizeOab(number: string, uf: string): { numero: string; uf: string } | null {
  const numero = onlyDigits(number).replace(/^0+/, '');
  const ufNorm = uf.trim().toUpperCase();
  if (!numero || numero.length > 7 || !UF_LIST.has(ufNorm)) return null;
  return { numero, uf: ufNorm };
}

function buildQuery(filters: DjenFilters, page: number): string {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(filters)) {
    if (typeof v === 'string' && v) params.set(k, v);
  }
  params.set('pagina', String(page));
  params.set('itensPorPagina', '100');
  return `${DJEN_API_BASE}?${params.toString()}`;
}

/** Consulta genérica paginada. Lança AppError só quando nenhuma página pôde ser lida. */
export async function queryDjenCommunications(
  filters: DjenFilters,
  opts: DjenQueryOptions = {},
): Promise<{ communications: DjenCommunication[]; totalReported: number; truncated: boolean }> {
  const fetchFn = opts.fetchFn ?? globalThis.fetch;
  const timeoutMs = opts.timeoutMs ?? 20_000;
  const maxAttempts = Math.max(1, opts.maxAttempts ?? 3);
  const retryDelays = opts.retryDelaysMs ?? [2_000, 5_000];
  const sleep = opts.sleepFn ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const maxPages = Math.max(1, Math.min(20, opts.maxPages ?? 3));

  const fetchPage = async (page: number): Promise<{ items: RawDjenItem[]; count: number }> => {
    const url = buildQuery(filters, page);
    let lastError = '';
    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      if (attempt > 1) await sleep(retryDelays[attempt - 2] ?? retryDelays[retryDelays.length - 1] ?? 3_000);
      let response: Response;
      try {
        response = await fetchFn(url, {
          method: 'GET',
          headers: { Accept: 'application/json' },
          signal: AbortSignal.timeout(timeoutMs),
        });
      } catch (err) {
        const isTimeout = err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError' || /timeout|aborted/i.test(err.message));
        lastError = isTimeout
          ? `O Diário de Justiça Eletrônico Nacional não respondeu em ${Math.round(timeoutMs / 1000)} segundos.`
          : 'Não foi possível conectar ao Diário de Justiça Eletrônico Nacional. Verifique sua internet.';
        continue;
      }
      if (response.ok) {
        const payload = (await response.json()) as { items?: RawDjenItem[]; count?: number };
        return { items: Array.isArray(payload.items) ? payload.items : [], count: typeof payload.count === 'number' ? payload.count : 0 };
      }
      lastError =
        response.status === 429
          ? 'O Diário de Justiça Eletrônico Nacional está recebendo muitas consultas agora (HTTP 429).'
          : `O Diário de Justiça Eletrônico Nacional respondeu com erro ${response.status}.`;
      if (!RETRYABLE_STATUS.has(response.status)) break;
    }
    throw new AppError('INTERNAL_ERROR', `${lastError} Tente de novo em alguns minutos.`);
  };

  const first = await fetchPage(1);
  const raw = [...first.items];
  let page = 2;
  for (; page <= maxPages && raw.length < first.count && first.items.length > 0; page += 1) {
    const next = await fetchPage(page);
    if (next.items.length === 0) break;
    raw.push(...next.items);
  }

  const seen = new Set<string>();
  const communications = raw
    .map(mapItem)
    .filter((c): c is DjenCommunication => c !== null)
    .filter((c) => (seen.has(c.id) ? false : (seen.add(c.id), true)))
    .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));

  return { communications, totalReported: Math.max(first.count, communications.length), truncated: raw.length < first.count };
}

export async function queryDjenByCnj(rawCnj: string, opts: DjenQueryOptions = {}): Promise<DjenQueryResult> {
  const cnjDigits = onlyDigits(rawCnj);
  if (!validateCnjNumber(cnjDigits).validFormat) {
    throw new AppError('VALIDATION_ERROR', 'Número CNJ inválido para consulta ao Diário de Justiça Eletrônico Nacional.');
  }
  const r = await queryDjenCommunications({ numeroProcesso: cnjDigits }, opts);
  return { cnjDigits, communications: r.communications, totalReported: r.totalReported };
}

/**
 * Converte a comunicação em movimentação do processo. Título e data são a chave de deduplicação:
 * a mesma intimação chega pela consulta do processo e pela consulta da OAB sem duplicar.
 */
export function djenCommunicationToMovement(c: DjenCommunication): {
  movementDate: string;
  title: string;
  description: string;
  requiresDeadline: boolean;
} {
  const header = [c.documentType && c.documentType !== c.kind ? c.documentType : '', c.organ].filter(Boolean).join(' · ');
  return {
    movementDate: c.publishedAt,
    title: `${c.kind} publicada no DJEN${header ? ` — ${header}` : ''}`,
    description: `${c.text}${c.link ? `\n\nDocumento no tribunal: ${c.link}` : ''}`,
    requiresDeadline: c.requiresDeadline,
  };
}
