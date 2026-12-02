// Baixa as séries oficiais do Banco Central (SGS) usadas pelas calculadoras jurídicas
// e grava a tabela embutida em src/core/calculators/data/economicIndices.json.
//
// Uso (somente no desenvolvimento, com internet): node scripts/fetch-economic-indices.mjs
// Só dados públicos são consultados; nenhum dado do escritório sai da máquina.
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const OUT = resolve(here, '../src/core/calculators/data/economicIndices.json');

const START_YEAR = 1994;

/** kind: 'monthly' = um valor por mês; 'daily-first' = série diária, usa o valor com início no dia 1. */
const SERIES = [
  { id: 'IPCA', code: 433, kind: 'monthly', unit: 'percent', label: 'IPCA (IBGE)' },
  { id: 'IPCA_E', code: 10764, kind: 'monthly', unit: 'percent', label: 'IPCA-E (IBGE)' },
  { id: 'INPC', code: 188, kind: 'monthly', unit: 'percent', label: 'INPC (IBGE)' },
  { id: 'IGPM', code: 189, kind: 'monthly', unit: 'percent', label: 'IGP-M (FGV)' },
  { id: 'SELIC', code: 4390, kind: 'monthly', unit: 'percent', label: 'SELIC acumulada no mês (BCB)', dropCurrentMonth: true },
  { id: 'TR', code: 7811, kind: 'monthly', unit: 'percent', label: 'TR mensal, período iniciado no dia 1 (BCB)' },
  {
    id: 'POUPANCA',
    code: 25,
    codeFrom201205: 195,
    kind: 'daily-first',
    unit: 'percent',
    label: 'Rendimento da poupança, aniversário no dia 1 (BCB 25 até 05/2012; 195 desde 06/2012)',
  },
  { id: 'SALARIO_MINIMO', code: 1619, kind: 'monthly', unit: 'brl', label: 'Salário mínimo vigente (BCB)' },
];

function pad(n) {
  return String(n).padStart(2, '0');
}

async function fetchWindow(code, from, to) {
  const url = `https://api.bcb.gov.br/dados/serie/bcdata.sgs.${code}/dados?formato=json&dataInicial=${from}&dataFinal=${to}`;
  for (let attempt = 1; attempt <= 4; attempt += 1) {
    try {
      const res = await fetch(url, { headers: { Accept: 'application/json' } });
      if (res.status === 404) return [];
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const text = await res.text();
      if (!text.trim()) return [];
      return JSON.parse(text);
    } catch (err) {
      if (attempt === 4) throw new Error(`Série ${code} (${from}–${to}): ${err.message}`);
      await new Promise((r) => setTimeout(r, 1500 * attempt));
    }
  }
  return [];
}

async function fetchAll(code, startYear, endYear) {
  const rows = [];
  for (let y = startYear; y <= endYear; y += 5) {
    const last = Math.min(y + 4, endYear);
    rows.push(...(await fetchWindow(code, `01/01/${y}`, `31/12/${last}`)));
  }
  return rows;
}

function toMonthKey(ddmmyyyy) {
  const [d, m, y] = ddmmyyyy.split('/');
  return { day: d, key: `${y}-${m}` };
}

const now = new Date();
const currentMonth = `${now.getFullYear()}-${pad(now.getMonth() + 1)}`;
const endYear = now.getFullYear();

const out = {
  version: `bcb-sgs-${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`,
  generatedAt: now.toISOString(),
  source: 'Banco Central do Brasil — Sistema Gerenciador de Séries Temporais (api.bcb.gov.br)',
  series: {},
};

for (const s of SERIES) {
  const values = {};
  const collect = (rows, filter) => {
    for (const row of rows) {
      const { day, key } = toMonthKey(row.data);
      if (s.kind === 'daily-first' && day !== '01') continue;
      if (filter && !filter(key)) continue;
      if (key < `${START_YEAR}-07`) continue;
      if (s.dropCurrentMonth && key >= currentMonth) continue;
      const v = Number(row.valor);
      if (!Number.isFinite(v)) continue;
      values[key] = v;
    }
  };
  if (s.codeFrom201205) {
    collect(await fetchAll(s.code, START_YEAR, 2012), (k) => k <= '2012-05');
    collect(await fetchAll(s.codeFrom201205, 2012, endYear), (k) => k > '2012-05');
  } else {
    collect(await fetchAll(s.code, START_YEAR, endYear));
  }
  const keys = Object.keys(values).sort();
  const sorted = {};
  for (const k of keys) sorted[k] = values[k];
  out.series[s.id] = {
    label: s.label,
    sgsCode: s.codeFrom201205 ? `${s.code}/${s.codeFrom201205}` : String(s.code),
    unit: s.unit,
    firstMonth: keys[0] ?? null,
    lastMonth: keys[keys.length - 1] ?? null,
    values: sorted,
  };
  console.log(`${s.id.padEnd(15)} ${keys.length} meses (${keys[0]} a ${keys[keys.length - 1]})`);
}

mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, `${JSON.stringify(out, null, 1)}\n`, 'utf8');
console.log(`Gravado: ${OUT}`);
