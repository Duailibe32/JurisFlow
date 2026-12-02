import { formatCnj, normalizeNameForSearch, onlyDigits, validateCnjNumber } from '@core/validators';
import type { CountingRegime } from '@core/deadlines/calculator';
import type { ParsedIntimationResult } from '@shared/schemas/deadlines';
export type { ParsedIntimationResult };

const MONTH_MAP: Record<string, number> = {
  janeiro: 1,
  fevereiro: 2,
  marco: 3,
  março: 3,
  abril: 4,
  maio: 5,
  junho: 6,
  julho: 7,
  agosto: 8,
  setembro: 9,
  outubro: 10,
  novembro: 11,
  dezembro: 12,
};

const WORD_NUMBERS: Record<string, number> = {
  dois: 2,
  tres: 3,
  três: 3,
  cinco: 5,
  oito: 8,
  dez: 10,
  doze: 12,
  quinze: 15,
  vinte: 20,
  trinta: 30,
  quarenta: 40,
  'vinte e quatro': 24,
  'quarenta e oito': 48,
};

function isValidIsoParts(year: number, month: number, day: number): boolean {
  if (year < 1990 || year > 2050 || month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const d = new Date(Date.UTC(year, month - 1, day));
  return (
    d.getUTCFullYear() === year &&
    d.getUTCMonth() === month - 1 &&
    d.getUTCDate() === day
  );
}

function toIsoDate(year: number, month: number, day: number): string | null {
  if (!isValidIsoParts(year, month, day)) return null;
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function nextWeekdayIso(isoDate: string): string {
  const [yStr, mStr, dStr] = isoDate.split('-');
  const d = new Date(Date.UTC(Number(yStr), Number(mStr) - 1, Number(dStr)));
  d.setUTCDate(d.getUTCDate() + 1);
  while (d.getUTCDay() === 0 || d.getUTCDay() === 6) {
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return d.toISOString().slice(0, 10);
}

function extractCnjCandidates(rawText: string): string[] {
  const found: string[] = [];
  const seenDigits = new Set<string>();

  const formattedRegex = /\b\d{7}-\d{2}\.\d{4}\.\d\.\d{2}\.\d{4}\b/g;
  for (const m of rawText.matchAll(formattedRegex)) {
    const digits = onlyDigits(m[0]);
    if (digits.length === 20 && !seenDigits.has(digits)) {
      seenDigits.add(digits);
      found.push(formatCnj(digits));
    }
  }

  const contextualDigitsRegex =
    /(?:processo|autos|cnj|n[ºo°.]?)\s*[:-]?\s*(\d{20})\b/gi;
  for (const m of rawText.matchAll(contextualDigitsRegex)) {
    const digits = onlyDigits(m[1] ?? '');
    if (digits.length === 20 && !seenDigits.has(digits)) {
      seenDigits.add(digits);
      found.push(formatCnj(digits));
    }
  }

  // Fallback para 20 dígitos isolados válidos segundo dígito verificador CNJ
  const bareDigitsRegex = /\b(\d{20})\b/g;
  for (const m of rawText.matchAll(bareDigitsRegex)) {
    const digits = m[1] ?? '';
    if (!seenDigits.has(digits) && validateCnjNumber(digits).validCheckDigit) {
      seenDigits.add(digits);
      found.push(formatCnj(digits));
    }
  }

  return found;
}

function detectSourceSystem(normText: string): string {
  if (normText.includes('djen') || normText.includes('diario de justica eletronico nacional')) {
    return 'DJEN';
  }
  if (normText.includes('eproc') || normText.includes('e-proc')) {
    return 'e-Proc';
  }
  if (normText.includes('esaj') || normText.includes('e-saj')) {
    return 'e-SAJ';
  }
  if (normText.includes('projudi')) {
    return 'PROJUDI';
  }
  if (normText.includes('pje') || normText.includes('processo judicial eletronico')) {
    return 'PJe';
  }
  if (normText.includes('diario da justica') || normText.includes('dje')) {
    return 'DJe';
  }
  return 'Intimação / Recorte';
}

interface ExtractedDateMention {
  iso: string;
  index: number;
  kind: 'disponibilization' | 'publication' | 'service' | 'other';
}

function extractDatesWithContext(rawText: string): ExtractedDateMention[] {
  const results: ExtractedDateMention[] = [];

  const classifyContext = (startIndex: number): ExtractedDateMention['kind'] => {
    const prefixStart = Math.max(0, startIndex - 70);
    const context = normalizeNameForSearch(rawText.slice(prefixStart, startIndex));
    if (context.includes('disponibiliz')) return 'disponibilization';
    if (context.includes('publica')) return 'publication';
    if (
      context.includes('ciencia') ||
      context.includes('intimad') ||
      context.includes('citac') ||
      context.includes('citad') ||
      context.includes('expedid') ||
      context.includes('leitura')
    ) {
      return 'service';
    }
    return 'other';
  };

  const numRegex = /\b([0-3]?\d)[/.-]([01]?\d)[/.-]((?:19|20)\d{2})\b/g;
  for (const m of rawText.matchAll(numRegex)) {
    const day = Number(m[1]);
    const month = Number(m[2]);
    const year = Number(m[3]);
    const iso = toIsoDate(year, month, day);
    if (iso && typeof m.index === 'number') {
      results.push({ iso, index: m.index, kind: classifyContext(m.index) });
    }
  }

  const extRegex = /\b([0-3]?\d)\s+de\s+([a-zçã]+)\s+de\s+((?:19|20)\d{2})\b/gi;
  for (const m of rawText.matchAll(extRegex)) {
    const day = Number(m[1]);
    const monthName = normalizeNameForSearch(m[2] ?? '');
    const month = MONTH_MAP[monthName];
    const year = Number(m[3]);
    if (month && typeof m.index === 'number') {
      const iso = toIsoDate(year, month, day);
      if (iso) {
        results.push({ iso, index: m.index, kind: classifyContext(m.index) });
      }
    }
  }

  return results.sort((a, b) => a.index - b.index);
}

function detectTitleAndType(normText: string): { title: string; deadlineType: string } {
  const rules: Array<{ patterns: string[]; title: string; type: string }> = [
    {
      patterns: ['replica', 'impugnacao a contestacao'],
      title: 'Réplica à Contestação',
      type: 'Réplica',
    },
    {
      patterns: ['contrarrazoes'],
      title: 'Apresentar Contrarrazões',
      type: 'Contrarrazões',
    },
    {
      patterns: ['embargos de declaracao'],
      title: 'Opor Embargos de Declaração',
      type: 'Embargos',
    },
    {
      patterns: ['recurso inominado', 'apelacao', 'agravo de instrumento', 'recurso ordinario'],
      title: 'Interpor Recurso Cabível',
      type: 'Recurso',
    },
    {
      patterns: ['contestacao', 'apresentar defesa', 'responder aos termos'],
      title: 'Apresentar Contestação / Defesa',
      type: 'Contestação',
    },
    {
      patterns: ['emenda a inicial', 'emendar a inicial'],
      title: 'Emendar Petição Inicial',
      type: 'Emenda',
    },
    {
      patterns: ['especificar provas', 'especificacao de provas', 'provas que pretendem'],
      title: 'Especificação de Provas',
      type: 'Manifestação',
    },
    {
      patterns: ['cumprimento de sentenca', 'impugnacao ao cumprimento'],
      title: 'Manifestação / Cumprimento de Sentença',
      type: 'Cumprimento',
    },
    {
      patterns: ['audiencia de conciliacao', 'audiencia de instrucao', 'audiencia designada'],
      title: 'Providências para Audiência',
      type: 'Audiência',
    },
    {
      patterns: ['sentenca', 'julgo procedente', 'julgo improcedente'],
      title: 'Ciência de Sentença / Análise Recursal',
      type: 'Sentença',
    },
    {
      patterns: ['decisao interlocutoria', 'tutela de urgencia'],
      title: 'Ciência de Decisão / Agravo',
      type: 'Decisão',
    },
    {
      patterns: ['manifeste-se', 'manifestacao', 'diga a parte'],
      title: 'Manifestação nos Autos',
      type: 'Manifestação',
    },
  ];

  for (const r of rules) {
    if (r.patterns.some((p) => normText.includes(p))) {
      return { title: r.title, deadlineType: r.type };
    }
  }
  return { title: 'Cumprimento de Intimação / Despacho', deadlineType: 'Intimação' };
}

function extractAmountAndUnit(normText: string): {
  amount: number;
  unit: 'days' | 'hours';
  explicitlyMentioned: boolean;
  explicitlyCorridos: boolean;
} {
  const numHoursMatch = normText.match(/\b(\d{1,3})\s*(?:\([a-z\s]+\)\s*)?horas?\b/);
  if (numHoursMatch?.[1]) {
    const val = Number(numHoursMatch[1]);
    if (val >= 1 && val <= 720) {
      return { amount: val, unit: 'hours', explicitlyMentioned: true, explicitlyCorridos: true };
    }
  }

  const numDaysMatch = normText.match(
    /(?:prazo(?:\s+(?:comum|sucessivo|judicial|legal|fatal))?\s+(?:de|em)|em|no prazo de)?\s*\b(\d{1,3})\s*(?:\([a-z\s]+\)\s*)?dias?\s*(uteis|corridos)?\b/,
  );
  if (numDaysMatch?.[1]) {
    const val = Number(numDaysMatch[1]);
    if (val >= 1 && val <= 365) {
      return {
        amount: val,
        unit: 'days',
        explicitlyMentioned: true,
        explicitlyCorridos: numDaysMatch[2] === 'corridos',
      };
    }
  }

  for (const [word, value] of Object.entries(WORD_NUMBERS)) {
    const wordDaysRe = new RegExp(`prazo\\s+de\\s+${word}\\s+dias?\\s*(uteis|corridos)?`);
    const mDays = normText.match(wordDaysRe);
    if (mDays) {
      return {
        amount: value,
        unit: 'days',
        explicitlyMentioned: true,
        explicitlyCorridos: mDays[1] === 'corridos',
      };
    }
  }

  return { amount: 15, unit: 'days', explicitlyMentioned: false, explicitlyCorridos: false };
}

export function parseIntimationText(rawText: string): ParsedIntimationResult {
  const cleanText = rawText.replace(/\s+/g, ' ').trim();
  const normText = normalizeNameForSearch(cleanText);
  const warnings: string[] = [];

  const cnjCandidates = extractCnjCandidates(rawText);
  const primaryCnj = cnjCandidates[0] ?? null;
  if (!primaryCnj) {
    warnings.push('Nenhum número CNJ padrão (20 dígitos) foi identificado no texto.');
  } else {
    const cnjCheck = validateCnjNumber(primaryCnj);
    if (!cnjCheck.validCheckDigit) {
      warnings.push(
        `O número CNJ extraído (${primaryCnj}) apresentou divergência no dígito verificador — confira antes de salvar.`,
      );
    }
  }

  const sourceSystem = detectSourceSystem(normText);
  const dateMentions = extractDatesWithContext(rawText);

  const disponibilizationDate =
    dateMentions.find((d) => d.kind === 'disponibilization')?.iso ?? null;
  const publicationDate = dateMentions.find((d) => d.kind === 'publication')?.iso ?? null;
  const serviceDate = dateMentions.find((d) => d.kind === 'service')?.iso ?? null;

  let suggestedInitialEventDate: string | null = null;
  if (publicationDate) {
    suggestedInitialEventDate = publicationDate;
  } else if (disponibilizationDate) {
    suggestedInitialEventDate = nextWeekdayIso(disponibilizationDate);
    warnings.push(
      `Data de publicação calculada como próximo dia útil após a disponibilização (${disponibilizationDate} -> ${suggestedInitialEventDate}, Art. 224 § 2º CPC). Verifique feriados no dia seguinte.`,
    );
  } else if (serviceDate) {
    suggestedInitialEventDate = serviceDate;
  } else if (dateMentions[0]) {
    suggestedInitialEventDate = dateMentions[0].iso;
    warnings.push(
      `Utilizada a data detectada (${dateMentions[0].iso}) sem rótulo explícito de disponibilização/publicação — confirme o termo inicial.`,
    );
  } else {
    warnings.push('Nenhuma data brasileira (DD/MM/AAAA) encontrada — informe a data inicial manualmente.');
  }

  const { amount, unit, explicitlyMentioned, explicitlyCorridos } =
    extractAmountAndUnit(normText);
  if (!explicitlyMentioned) {
    warnings.push('Quantidade de dias não explícita no texto; sugerido prazo padrão de 15 dias para conferência.');
  }

  const primaryDigits = primaryCnj ? onlyDigits(primaryCnj) : '';
  const cnjBranch = primaryDigits.length === 20 ? primaryDigits[13] : '';

  let suggestedRegime: CountingRegime = 'cpc_dias_uteis';
  if (unit === 'hours') {
    suggestedRegime = 'horas';
  } else if (
    cnjBranch === '5' ||
    normText.includes('clt') ||
    normText.includes('trabalhista') ||
    normText.includes('vara do trabalho') ||
    /\btrt\b/.test(normText)
  ) {
    suggestedRegime = 'clt_dias_uteis';
  } else if (
    explicitlyCorridos ||
    cnjBranch === '7' ||
    cnjBranch === '9' ||
    normText.includes('processo penal') ||
    normText.includes('codigo penal') ||
    /\bcpp\b/.test(normText)
  ) {
    suggestedRegime = 'penal_dias_corridos';
  } else if (normText.includes('processo administrativo') || normText.includes('9.784')) {
    suggestedRegime = 'administrativo_corridos';
  }

  const { title, deadlineType } = detectTitleAndType(normText);

  let confidence: 'high' | 'medium' | 'low' = 'low';
  if (primaryCnj && suggestedInitialEventDate && explicitlyMentioned) {
    confidence = 'high';
  } else if (primaryCnj || suggestedInitialEventDate) {
    confidence = 'medium';
  }

  const excerpt = cleanText.length > 420 ? `${cleanText.slice(0, 417)}...` : cleanText;

  return {
    cnjCandidates,
    primaryCnj,
    sourceSystem,
    disponibilizationDate,
    publicationDate,
    serviceDate,
    suggestedInitialEventDate,
    suggestedAmount: amount,
    suggestedUnit: unit,
    suggestedRegime,
    suggestedTitle: primaryCnj ? `${title} (${primaryCnj})` : title,
    suggestedDeadlineType: deadlineType,
    excerpt,
    confidence,
    warnings,
  };
}
