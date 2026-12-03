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
  return {
    id: String(item.id ?? `${date}-${kind}`),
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

export async function queryDjenByCnj(
  rawCnj: string,
  opts: {
    fetchFn?: FetchLike;
    timeoutMs?: number;
    maxAttempts?: number;
    retryDelaysMs?: number[];
    sleepFn?: (ms: number) => Promise<void>;
    /** Páginas de 100 comunicações (padrão 3). */
    maxPages?: number;
  } = {},
): Promise<DjenQueryResult> {
  const cnjDigits = onlyDigits(rawCnj);
  if (!validateCnjNumber(cnjDigits).validFormat) {
    throw new AppError('VALIDATION_ERROR', 'Número CNJ inválido para consulta ao Diário de Justiça Eletrônico Nacional.');
  }
  const fetchFn = opts.fetchFn ?? globalThis.fetch;
  const timeoutMs = opts.timeoutMs ?? 20_000;
  const maxAttempts = Math.max(1, opts.maxAttempts ?? 3);
  const retryDelays = opts.retryDelaysMs ?? [2_000, 5_000];
  const sleep = opts.sleepFn ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const maxPages = Math.max(1, Math.min(10, opts.maxPages ?? 3));

  const fetchPage = async (page: number): Promise<{ items: RawDjenItem[]; count: number }> => {
    const url = `${DJEN_API_BASE}?numeroProcesso=${cnjDigits}&pagina=${page}&itensPorPagina=100`;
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
  for (let page = 2; page <= maxPages && raw.length < first.count && first.items.length > 0; page += 1) {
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

  return { cnjDigits, communications, totalReported: Math.max(first.count, communications.length) };
}
