import { AppError } from '@shared/errors';
import type { FetchLike } from '@integrations/ai/adapters';
import { SGS_SERIES, type EconomicIndexDataset, type EconomicSeries, type IndexId } from '@core/calculators/indices';

/**
 * Cliente do Sistema Gerenciador de Séries Temporais (SGS) do Banco Central.
 * Só consulta dados públicos; nenhuma informação do escritório é enviada.
 * Chamado apenas por ação e consentimento explícitos do usuário.
 */
export const SGS_HOST = 'https://api.bcb.gov.br';

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

async function fetchWindow(fetchImpl: FetchLike, code: number, from: string, to: string): Promise<Array<{ data: string; valor: string }>> {
  const url = `${SGS_HOST}/dados/serie/bcdata.sgs.${code}/dados?formato=json&dataInicial=${from}&dataFinal=${to}`;
  let lastError = '';
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      const res = await fetchImpl(url, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(30_000) });
      if (res.status === 404) return [];
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const body = await res.text();
      if (!body.trim()) return [];
      const parsed: unknown = JSON.parse(body);
      if (!Array.isArray(parsed)) throw new Error('resposta inesperada');
      return parsed.filter(
        (r): r is { data: string; valor: string } =>
          typeof r === 'object' && r !== null && typeof (r as { data?: unknown }).data === 'string' && typeof (r as { valor?: unknown }).valor === 'string',
      );
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
      if (attempt < 3) await new Promise((r) => setTimeout(r, 800 * attempt));
    }
  }
  throw new AppError('INTERNAL_ERROR', `Não foi possível consultar a série ${code} do Banco Central (${lastError}). Tente mais tarde; os índices embutidos continuam valendo.`);
}

/** Baixa as séries a partir de `startYear` (o restante continua vindo da tabela embutida). */
export async function fetchEconomicDataset(fetchImpl: FetchLike, now = new Date(), startYear = now.getFullYear() - 4): Promise<EconomicIndexDataset> {
  const currentMonth = `${now.getFullYear()}-${pad(now.getMonth() + 1)}`;
  const endYear = now.getFullYear();
  const series = {} as Record<IndexId, EconomicSeries>;
  for (const s of SGS_SERIES) {
    const values: Record<string, number> = {};
    const collect = (rows: Array<{ data: string; valor: string }>, filter?: (k: string) => boolean): void => {
      for (const row of rows) {
        const [d, m, y] = row.data.split('/');
        if (!d || !m || !y) continue;
        const key = `${y}-${m}`;
        if (s.kind === 'daily-first' && d !== '01') continue;
        if (filter && !filter(key)) continue;
        if (s.dropCurrentMonth && key >= currentMonth) continue;
        const v = Number(row.valor);
        if (Number.isFinite(v)) values[key] = v;
      }
    };
    const code = s.codeFrom201206 && startYear > 2012 ? s.codeFrom201206 : s.code;
    collect(await fetchWindow(fetchImpl, code, `01/01/${startYear}`, `31/12/${endYear}`), s.codeFrom201206 && startYear > 2012 ? (k) => k > '2012-05' : undefined);
    const keys = Object.keys(values).sort();
    if (keys.length === 0) {
      throw new AppError('INTERNAL_ERROR', `A série ${s.label} veio vazia do Banco Central. Nada foi alterado.`);
    }
    series[s.id] = {
      label: s.label,
      sgsCode: s.codeFrom201206 ? `${s.code}/${s.codeFrom201206}` : String(s.code),
      unit: s.unit,
      firstMonth: keys[0] ?? null,
      lastMonth: keys[keys.length - 1] ?? null,
      values,
    };
  }
  return {
    version: `bcb-sgs-${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`,
    generatedAt: now.toISOString(),
    source: 'Banco Central do Brasil — SGS (atualização feita pelo usuário)',
    series,
  };
}
