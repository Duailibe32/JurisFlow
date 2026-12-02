import { describe, expect, it } from 'vitest';
import { renderTemplateText } from '@core/templates/engine';
import {
  LEGAL_TEMPLATE_VARIABLES,
  parseInlineRuns,
  parseRichLegalDocument,
} from '@core/templates/richDocument';
import { computeLineDiff } from '@core/templates/textDiff';

describe('Editor Rico Jurídico & Comparador Diff (Core)', () => {
  it('interpreta formatação jurídica (títulos, citação 4 cm, listas, negrito e itálico)', () => {
    const sample = [
      '# DOS FATOS E DO DIREITO',
      '',
      'Conforme alega **{{cliente.nome}}** em _ação ordinária_:',
      '> A jurisprudência consolidada garante o benefício previdenciário.',
      '1. Requer a procedência total;',
      '- Juntada de documentos.',
    ].join('\n');

    const blocks = parseRichLegalDocument(sample);
    expect(blocks).toHaveLength(6);
    expect(blocks[0]?.kind).toBe('heading');
    expect(blocks[1]?.kind).toBe('blank');
    expect(blocks[2]?.kind).toBe('paragraph');
    expect(blocks[3]?.kind).toBe('quote_4cm');
    expect(blocks[4]?.kind).toBe('ordered_item');
    expect(blocks[5]?.kind).toBe('bullet_item');

    const runs = parseInlineRuns('Autor **Antônio Duailibe** em _sede recursal_.');
    expect(runs.some((r) => r.bold && r.text === 'Antônio Duailibe')).toBe(true);
    expect(runs.some((r) => r.italic && r.text === 'sede recursal')).toBe(true);
  });

  it('resolve variáveis com notação de ponto ({{cliente.nome}}, {{processo.cnj}})', () => {
    expect(LEGAL_TEMPLATE_VARIABLES.some((v) => v.token === '{{cliente.nome}}')).toBe(true);
    const res = renderTemplateText(
      'Autor: {{cliente.nome}} — Processo {{processo.cnj}} — Valor {{caso.valor_causa}}',
      {
        'cliente.nome': 'Antônio Duailibe',
        'processo.cnj': '0801234-56.2026.8.10.0001',
      },
    );

    expect(res.renderedText).toContain('Autor: Antônio Duailibe');
    expect(res.renderedText).toContain('Processo 0801234-56.2026.8.10.0001');
    expect(res.missingFields).toEqual(['caso.valor_causa']);
    expect(res.renderedText).toContain('[CAMPO FALTANTE: caso.valor_causa]');
  });

  it('calcula diff visual linha a linha destacando inserções, remoções e alterações', () => {
    const left = ['Cláusula 1: Objeto', 'Cláusula 2: R$ 2.000,00', 'Cláusula 3: Foro'].join('\n');
    const right = [
      'Cláusula 1: Objeto',
      'Cláusula 2: R$ 3.500,00',
      'Cláusula 2.1: Multa de 10%',
      'Cláusula 3: Foro',
    ].join('\n');

    const diff = computeLineDiff(left, right);
    expect(diff.stats.equal).toBe(2);
    expect(diff.stats.changed).toBe(1);
    expect(diff.stats.added).toBe(1);
    expect(diff.stats.removed).toBe(0);
    expect(diff.rows.some((r) => r.kind === 'changed' && r.rightText.includes('3.500,00'))).toBe(
      true,
    );
    expect(diff.rows.some((r) => r.kind === 'added' && r.rightText.includes('Multa de 10%'))).toBe(
      true,
    );
  });
});

describe('parseInlineRuns — variáveis com sublinhado (regressão 1.5.0)', () => {
  it('não converte trechos entre underscores de variáveis em itálico', () => {
    const runs = parseInlineRuns('Estado {{cliente.estado_civil}} e valor {{caso.valor_causa}} e _ênfase_.');
    const text = runs.map((r) => r.text).join('');
    expect(text).toContain('{{cliente.estado_civil}}');
    expect(text).toContain('{{caso.valor_causa}}');
    expect(runs.filter((r) => r.italic).map((r) => r.text)).toEqual(['ênfase']);
  });
});
