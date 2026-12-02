import { isCivilDate } from '@core/deadlines/calculator';
import { AppError } from '@shared/errors';
import { normalizeNameForSearch, onlyDigits, validateCnjNumber } from '@core/validators';
import type { CountingRegime } from '@core/deadlines/calculator';
import type { FetchLike } from '@integrations/ai/adapters';

export const DEFAULT_DATAJUD_PUBLIC_API_KEY =
  'cDZHYzlZa0JadVREZDJCendQbXY6SkJlTzNjLV9TRENyQk1RdnFKZGRQdw==';

const TJ_ALIAS_BY_TR: Record<string, string> = {
  '01': 'tjac',
  '02': 'tjal',
  '03': 'tjap',
  '04': 'tjam',
  '05': 'tjba',
  '06': 'tjce',
  '07': 'tjdft',
  '08': 'tjes',
  '09': 'tjgo',
  '10': 'tjma',
  '11': 'tjmt',
  '12': 'tjms',
  '13': 'tjmg',
  '14': 'tjpa',
  '15': 'tjpb',
  '16': 'tjpr',
  '17': 'tjpe',
  '18': 'tjpi',
  '19': 'tjrj',
  '20': 'tjrn',
  '21': 'tjrs',
  '22': 'tjro',
  '23': 'tjrr',
  '24': 'tjsc',
  '25': 'tjse',
  '26': 'tjsp',
  '27': 'tjto',
};

const TRE_UF_BY_TR: Record<string, string> = {
  '01': 'ac',
  '02': 'al',
  '03': 'ap',
  '04': 'am',
  '05': 'ba',
  '06': 'ce',
  '07': 'df',
  '08': 'es',
  '09': 'go',
  '10': 'ma',
  '11': 'mt',
  '12': 'ms',
  '13': 'mg',
  '14': 'pa',
  '15': 'pb',
  '16': 'pr',
  '17': 'pe',
  '18': 'pi',
  '19': 'rj',
  '20': 'rn',
  '21': 'rs',
  '22': 'ro',
  '23': 'rr',
  '24': 'sc',
  '25': 'se',
  '26': 'sp',
  '27': 'to',
};

const TJM_BY_TR: Record<string, string> = {
  '13': 'tjmmg',
  '21': 'tjmrs',
  '26': 'tjmsp',
};

const DEADLINE_TPU_CODES = new Set<number>([
  60, // Expedição de documento / intimação em alguns fluxos TPU
  92, // Publicação / Disponibilização
  193, // Recebimento / Julgamento / Sentença com ciência
  219, // Decisão / Despacho em fluxo TPU
  11009, // Intimação
  11383, // Disponibilização no Diário da Justiça Eletrônico
  12265, // Decurso / Intimação eletrônica
]);

const DEADLINE_KEYWORDS = [
  'intimacao',
  'intimado',
  'citacao',
  'citado',
  'publicacao',
  'publicado',
  'disponibilizacao',
  'disponibilizado',
  'despacho',
  'decisao',
  'sentenca',
  'acordao',
  'manifestacao',
  'replica',
  'contestacao',
  'contrarrazoes',
  'recurso',
  'embargos',
  'audiencia',
  'pericia',
  'emenda',
  'cumprimento',
  'exigencia',
  'mandado',
];

export interface ResolvedDatajudEndpoint {
  cnjDigits: string;
  cnjFormatted: string;
  tribunalCode: string;
  alias: string;
  endpointUrl: string;
  suggestedRegime: CountingRegime;
}

export interface DatajudParsedMovement {
  movementDate: string;
  movementTimestamp: string;
  code: number | null;
  title: string;
  description: string;
  requiresDeadline: boolean;
  deadlineReason: string;
}

export interface DatajudQueryResult {
  found: boolean;
  resolved: ResolvedDatajudEndpoint;
  tribunal: string;
  legalClass: string;
  subject: string;
  varaOrUnit: string;
  instance: string;
  filedAt: string | null;
  systemName: string;
  movements: DatajudParsedMovement[];
  incompleteMovements?: number;
}

export function resolveDatajudEndpointFromCnj(rawCnj: string): ResolvedDatajudEndpoint {
  const digits = onlyDigits(rawCnj);
  if (digits.length !== 20) {
    throw new AppError(
      'VALIDATION_ERROR',
      'Informe um número CNJ completo com exatamente 20 dígitos para consultar o DataJud.',
    );
  }

  const check = validateCnjNumber(digits);
  const j = digits[13] ?? '';
  const tr = digits.slice(14, 16);

  let shortName = '';
  let suggestedRegime: CountingRegime = 'cpc_dias_uteis';

  if (j === '3') {
    shortName = 'stj';
  } else if (j === '4') {
    const num = Number(tr);
    if (num >= 1 && num <= 6) {
      shortName = `trf${num}`;
    }
  } else if (j === '5') {
    const num = Number(tr);
    suggestedRegime = 'clt_dias_uteis';
    if (tr === '00') {
      shortName = 'tst';
    } else if (num >= 1 && num <= 24) {
      shortName = `trt${num}`;
    }
  } else if (j === '6') {
    if (tr === '00') {
      shortName = 'tse';
    } else {
      const uf = TRE_UF_BY_TR[tr];
      if (uf) {
        shortName = `tre-${uf}`;
      }
    }
  } else if (j === '7') {
    shortName = 'stm';
    suggestedRegime = 'penal_dias_corridos';
  } else if (j === '8') {
    const tj = TJ_ALIAS_BY_TR[tr];
    if (tj) {
      shortName = tj;
    }
  } else if (j === '9') {
    const tjm = TJM_BY_TR[tr];
    if (tjm) {
      shortName = tjm;
      suggestedRegime = 'penal_dias_corridos';
    }
  }

  if (!shortName) {
    throw new AppError(
      'VALIDATION_ERROR',
      `Tribunal CNJ (ramo J=${j}, código TR=${tr}) não possui índice público suportado no DataJud (ex.: STF/órgão especial).`,
    );
  }

  const alias = `api_publica_${shortName}`;
  const tribunalCode = shortName.toUpperCase();
  const endpointUrl = `https://api-publica.datajud.cnj.jus.br/${alias}/_search`;

  return {
    cnjDigits: digits,
    cnjFormatted: check.normalized,
    tribunalCode,
    alias,
    endpointUrl,
    suggestedRegime,
  };
}

export function classifyMovementDeadlineSuggestion(
  code: number | null,
  name: string,
  complements = '',
): { requiresDeadline: boolean; reason: string } {
  const combinedNorm = normalizeNameForSearch(`${name} ${complements}`);
  const matchedKeyword = DEADLINE_KEYWORDS.find((kw) => combinedNorm.includes(kw));
  if (matchedKeyword) {
    return {
      requiresDeadline: true,
      reason: `Movimentação menciona "${matchedKeyword}" — conferir eventual prazo processual.`,
    };
  }
  if (code !== null && DEADLINE_TPU_CODES.has(code)) {
    return {
      requiresDeadline: true,
      reason: `Código TPU ${code} frequentemente associado a ciência/prazo.`,
    };
  }
  return {
    requiresDeadline: false,
    reason: '',
  };
}

interface RawDatajudHitSource {
  tribunal?: string;
  dataAjuizamento?: string;
  grau?: string;
  classe?: { codigo?: number; nome?: string };
  sistema?: { codigo?: number; nome?: string };
  orgaoJulgador?: { codigo?: number; nome?: string };
  assuntos?: Array<{ codigo?: number; nome?: string }>;
  movimentos?: Array<{
    codigo?: number;
    nome?: string;
    dataHora?: string;
    complementosTabelados?: Array<{
      codigo?: number;
      descricao?: string;
      nome?: string;
      valor?: number;
    }>;
  }>;
}

function formatComplements(
  complementos?: Array<{ descricao?: string; nome?: string }>,
): string {
  if (!Array.isArray(complementos) || complementos.length === 0) return '';
  return complementos
    .map((c) => {
      const desc = typeof c.descricao === 'string' ? c.descricao.trim() : '';
      const nm = typeof c.nome === 'string' ? c.nome.trim() : '';
      if (desc && nm && normalizeNameForSearch(desc) !== normalizeNameForSearch(nm)) {
        return `${desc}: ${nm}`;
      }
      return nm || desc;
    })
    .filter(Boolean)
    .join(' • ');
}

/** Status HTTP em que vale a pena tentar de novo (servidor do CNJ sobrecarregado/instável). */
const RETRYABLE_STATUS = new Set([429, 500, 502, 503, 504]);

function friendlyHttpError(status: number, tribunalCode: string, body: string): string {
  if (status === 429 || /rejected_execution|too_many_requests/i.test(body)) {
    return `O servidor do DataJud (CNJ) está sobrecarregado agora e recusou a consulta ao ${tribunalCode} (HTTP ${status}). Isso é do lado do CNJ, não do JurisFlow: tente de novo em alguns minutos.`;
  }
  if (status >= 500) {
    return `O DataJud (CNJ) está instável e respondeu com erro ${status} para o ${tribunalCode}. Tente de novo em alguns minutos.`;
  }
  return `O DataJud (${tribunalCode}) retornou HTTP ${status}. ${body.slice(0, 120)}`.trim();
}

export async function queryDatajudByCnj(
  rawCnj: string,
  opts: {
    apiKey?: string;
    fetchFn?: FetchLike;
    /** Tempo máximo de cada tentativa. */
    timeoutMs?: number;
    /** Número total de tentativas (padrão 3). */
    maxAttempts?: number;
    /** Espera entre tentativas, em ms (padrão 2 s e 5 s). */
    retryDelaysMs?: number[];
    sleepFn?: (ms: number) => Promise<void>;
  } = {},
): Promise<DatajudQueryResult> {
  const resolved = resolveDatajudEndpointFromCnj(rawCnj);
  const fetchFn = opts.fetchFn ?? globalThis.fetch;
  const apiKey = (opts.apiKey ?? '').trim() || DEFAULT_DATAJUD_PUBLIC_API_KEY;
  const timeoutMs = opts.timeoutMs ?? 20_000;
  const maxAttempts = Math.max(1, opts.maxAttempts ?? 3);
  const retryDelays = opts.retryDelaysMs ?? [2_000, 5_000];
  const sleep = opts.sleepFn ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));

  let response: Response | null = null;
  let lastError = '';
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    if (attempt > 1) await sleep(retryDelays[attempt - 2] ?? retryDelays[retryDelays.length - 1] ?? 3_000);
    try {
      response = await fetchFn(resolved.endpointUrl, {
        method: 'POST',
        headers: {
          Authorization: `APIKey ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          size: 10,
          query: {
            match: {
              numeroProcesso: resolved.cnjDigits,
            },
          },
        }),
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (err) {
      response = null;
      const isTimeout =
        err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError' || /timeout|aborted/i.test(err.message));
      lastError = isTimeout
        ? `O DataJud (CNJ) não respondeu em ${Math.round(timeoutMs / 1000)} segundos (${resolved.tribunalCode}). O servidor do CNJ pode estar lento: tente de novo em alguns minutos.`
        : `Não foi possível conectar ao DataJud (${resolved.tribunalCode}). Verifique sua internet. Detalhe: ${err instanceof Error ? err.message : 'erro de conexão'}`;
      continue;
    }

    if (response.status === 401 || response.status === 403) {
      throw new AppError(
        'UNAUTHORIZED',
        'O DataJud recusou a chave pública (HTTP 401/403). Caso o CNJ tenha rotacionado a chave na Wiki oficial, atualize-a nas configurações do DataJud.',
      );
    }
    if (response.ok) break;

    const errText = await response.text().catch(() => '');
    lastError = friendlyHttpError(response.status, resolved.tribunalCode, errText);
    if (!RETRYABLE_STATUS.has(response.status)) {
      throw new AppError('INTERNAL_ERROR', lastError);
    }
    response = null;
  }

  if (!response) {
    throw new AppError(
      'INTERNAL_ERROR',
      `${lastError} (${maxAttempts} tentativa${maxAttempts > 1 ? 's' : ''} feitas)`,
    );
  }

  const payload = (await response.json()) as {
    hits?: {
      hits?: Array<{ _source?: RawDatajudHitSource }>;
    };
  };

  // O mesmo processo pode ter um registro por grau (G1, G2, JE...): junta as movimentações de todos
  // e usa como principal o registro com mais movimentações.
  const sources = (payload.hits?.hits ?? [])
    .map((h) => h._source)
    .filter((src): src is RawDatajudHitSource => Boolean(src));
  const firstHit = [...sources].sort(
    (a, b) => (b.movimentos?.length ?? 0) - (a.movimentos?.length ?? 0),
  )[0];
  if (!firstHit) {
    return {
      found: false,
      resolved,
      tribunal: resolved.tribunalCode,
      legalClass: '',
      subject: '',
      varaOrUnit: '',
      instance: '',
      filedAt: null,
      systemName: '',
      movements: [],
    };
  }

  const subjects = Array.isArray(firstHit.assuntos)
    ? firstHit.assuntos
        .map((a) => (typeof a?.nome === 'string' ? a.nome.trim() : ''))
        .filter(Boolean)
    : [];

  const filedAt =
    typeof firstHit.dataAjuizamento === 'string' && firstHit.dataAjuizamento.length >= 10
      ? firstHit.dataAjuizamento.slice(0, 10)
      : null;

  const seenMovements = new Set<string>();
  const rawMovements = sources
    .flatMap((src) => (Array.isArray(src.movimentos) ? src.movimentos : []))
    .filter((m) => {
      const key = `${m?.codigo ?? ''}|${m?.dataHora ?? ''}|${m?.nome ?? ''}`;
      if (seenMovements.has(key)) return false;
      seenMovements.add(key);
      return true;
    });
  let incompleteMovements = 0;
  const movements: DatajudParsedMovement[] = rawMovements
    .filter((m) => typeof m?.nome === 'string' && m.nome.trim().length > 0)
    .flatMap((m) => {
      const code = typeof m.codigo === 'number' ? m.codigo : null;
      const title = String(m.nome).trim();
      const rawTs = typeof m.dataHora === 'string' ? m.dataHora.trim() : '';
      const movementDate = rawTs.slice(0, 10);
      if (!isCivilDate(movementDate)) {
        incompleteMovements += 1;
        return [];
      }
      const compText = formatComplements(m.complementosTabelados);
      const deadlineCheck = classifyMovementDeadlineSuggestion(code, title, compText);
      const descParts = [
        code !== null ? `TPU #${code}` : '',
        compText,
        deadlineCheck.requiresDeadline ? `⚠ ${deadlineCheck.reason}` : '',
      ].filter(Boolean);

      return [{
        movementDate,
        movementTimestamp: rawTs || movementDate,
        code,
        title,
        description: descParts.join(' • '),
        requiresDeadline: deadlineCheck.requiresDeadline,
        deadlineReason: deadlineCheck.reason,
      }];
    })
    .sort((a, b) => b.movementTimestamp.localeCompare(a.movementTimestamp));

  return {
    found: true,
    resolved,
    tribunal: (firstHit.tribunal ?? resolved.tribunalCode).trim() || resolved.tribunalCode,
    legalClass: firstHit.classe?.nome?.trim() ?? '',
    subject: subjects.slice(0, 3).join('; '),
    varaOrUnit: firstHit.orgaoJulgador?.nome?.trim() ?? '',
    instance: firstHit.grau?.trim() ?? '',
    filedAt,
    systemName: firstHit.sistema?.nome?.trim() ?? '',
    movements,
    incompleteMovements,
  };
}
