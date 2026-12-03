/**
 * Extrai a audiência designada no texto de uma intimação (DJEN, PJe, e-mail colado).
 * Função pura: só sugere. A criação na agenda sempre depende da confirmação do advogado.
 *
 * Reconhece, por exemplo:
 * - "AUDIÊNCIA UNA designada para o dia 23/11/2026 12:00H"
 * - "designo audiência de conciliação para 05/12/2026, às 9h30, por videoconferência"
 * - "audiência de instrução e julgamento no dia 10 de março de 2027, às 14 horas"
 */

export type ExtractedHearingType = 'conciliation' | 'instruction' | 'initial' | 'pericia' | 'other';
export type ExtractedHearingModality = 'presencial' | 'virtual' | 'hibrida';

export interface ExtractedHearing {
  /** AAAA-MM-DDTHH:MM (horário local do fórum). */
  scheduledAt: string;
  date: string;
  time: string | null;
  hearingType: ExtractedHearingType;
  title: string;
  modality: ExtractedHearingModality | null;
  link: string | null;
  excerpt: string;
  /** A data já passou em relação à data de referência. */
  isPast: boolean;
  /** O texto fala em cancelamento/retirada de pauta perto da audiência. */
  mentionsCancellation: boolean;
}

const MONTHS: Record<string, number> = {
  janeiro: 1,
  fevereiro: 2,
  marco: 3,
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

function fold(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

function validDate(y: number, m: number, d: number): string | null {
  if (y < 2000 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

function validTime(h: number, min: number): string | null {
  if (h < 0 || h > 23 || min < 0 || min > 59) return null;
  return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
}

const DATE_NUMERIC = /(\d{1,2})\/(\d{1,2})\/(\d{4})/;
const DATE_LONG = /(\d{1,2})\s+de\s+(janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro)\s+de\s+(\d{4})/;
/** "12:00", "12:00h", "9h30", "14h", "14 horas", "às 9 h". Exige ':' ou 'h' para não confundir com números soltos. */
const TIME = /(?:^|[^\d/])(\d{1,2})\s*(?::\s*(\d{2})\s*(?:h(?:oras?|s)?\b)?|h(?:oras?|s)?\s*(\d{2})?\b)/;

function classify(window: string): { type: ExtractedHearingType; title: string } {
  if (/\buna\b/.test(window)) return { type: 'instruction', title: 'Audiência UNA' };
  if (/concilia|mediacao|autocomposi/.test(window)) return { type: 'conciliation', title: 'Audiência de conciliação' };
  if (/instrucao/.test(window)) return { type: 'instruction', title: 'Audiência de instrução e julgamento' };
  if (/pericia|pericial/.test(window)) return { type: 'pericia', title: 'Perícia' };
  if (/inicial|preliminar/.test(window)) return { type: 'initial', title: 'Audiência inicial' };
  if (/julgamento/.test(window)) return { type: 'instruction', title: 'Audiência de julgamento' };
  return { type: 'other', title: 'Audiência' };
}

function modalityOf(window: string): ExtractedHearingModality | null {
  // "Balcão virtual" é canal de atendimento da secretaria, não modalidade da audiência.
  const w = window.replace(/balcao virtual/g, ' ');
  // Comparecimento presencial determinado expressamente prevalece sobre alternativas oferecidas
  // apenas "caso haja interesse"/"mediante pedido" (padrão comum nos juizados).
  if (/compare\w* presencialmente|(?:forma|modalidade) presencial|presencialmente (?:a|na|nesta)/.test(w)) return 'presencial';
  if (/semipresencial|hibrid|mista/.test(w)) return 'hibrida';
  if (/videoconferencia|virtual|telepresencial|on-?line|teams|zoom|google meet|webex/.test(w)) return 'virtual';
  if (/presencial/.test(w)) return 'presencial';
  return null;
}

/**
 * @param text texto da comunicação
 * @param referenceDate AAAA-MM-DD usada para marcar audiências já passadas (normalmente hoje)
 */
export function extractHearingFromText(text: string, referenceDate: string): ExtractedHearing | null {
  if (!text) return null;
  const original = text.replace(/\s+/g, ' ');
  const folded = fold(original);
  const mentions = [...folded.matchAll(/audiencia|sessao de (?:conciliacao|mediacao)|pericia/g)];
  for (const mention of mentions) {
    const start = mention.index ?? 0;
    const window = folded.slice(start, start + 320);
    const numeric = DATE_NUMERIC.exec(window);
    const long = DATE_LONG.exec(window);
    const pick = numeric && long ? (numeric.index <= long.index ? 'n' : 'l') : numeric ? 'n' : long ? 'l' : null;
    if (!pick) continue;
    let date: string | null = null;
    let dateEnd = 0;
    if (pick === 'n' && numeric) {
      date = validDate(Number(numeric[3]), Number(numeric[2]), Number(numeric[1]));
      dateEnd = numeric.index + numeric[0].length;
    } else if (long) {
      date = validDate(Number(long[3]), MONTHS[long[2] ?? ''] ?? 0, Number(long[1]));
      dateEnd = long.index + long[0].length;
    }
    if (!date) continue;
    // A designação precisa estar perto da palavra "audiência" (evita pegar datas de outros atos).
    if (dateEnd > 260) continue;

    const afterDate = window.slice(dateEnd, dateEnd + 40);
    const t = TIME.exec(afterDate);
    let time: string | null = null;
    if (t) {
      const minutes = t[2] ?? t[3] ?? '0';
      time = validTime(Number(t[1]), Number(minutes));
    }

    const context = folded.slice(Math.max(0, start - 120), start + 600);
    const { type, title } = classify(folded.slice(Math.max(0, start - 40), start + 120));
    const linkMatch = /(https:\/\/[^\s<>"')]+)/i.exec(original.slice(start, start + 800));
    const excerptStart = Math.max(0, start - 60);
    const excerpt = original.slice(excerptStart, Math.min(original.length, start + 260)).trim();
    return {
      scheduledAt: `${date}T${time ?? '00:00'}`,
      date,
      time,
      hearingType: type,
      title,
      modality: modalityOf(context),
      link: linkMatch?.[1]?.replace(/[.,;]+$/, '') ?? null,
      excerpt: `${excerptStart > 0 ? '…' : ''}${excerpt}${start + 260 < original.length ? '…' : ''}`,
      isPast: date < referenceDate,
      mentionsCancellation: /cancelad|retirad[ao] de pauta|desmarcad|sem efeito/.test(context),
    };
  }
  return null;
}
