import { INDEX_IDS, IndexTable, type EconomicIndexDataset, type IndexId } from '@core/calculators/indices';

/** Tabela de índices sintética para casos de referência calculados à mão. */
export function syntheticIndexTable(values: Partial<Record<IndexId, Record<string, number>>>): IndexTable {
  const series = {} as EconomicIndexDataset['series'];
  for (const id of INDEX_IDS) {
    const v = values[id] ?? {};
    const keys = Object.keys(v).sort();
    series[id] = {
      label: `${id} (sintético)`,
      sgsCode: '0',
      unit: id === 'SALARIO_MINIMO' ? 'brl' : 'percent',
      firstMonth: keys[0] ?? null,
      lastMonth: keys[keys.length - 1] ?? null,
      values: v,
    };
  }
  return new IndexTable({ version: 'sintetica-teste', generatedAt: '2026-01-01T00:00:00Z', source: 'teste', series });
}
