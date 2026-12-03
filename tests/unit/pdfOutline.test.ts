import { describe, expect, it } from 'vitest';
import { flattenOutline, resolveOutlinePage } from '../../src/renderer/src/components/pdf/pdfOutline';

describe('sumário do PDF (marcadores)', () => {
  it('achata a árvore preservando ordem e profundidade, ignora títulos vazios e respeita o limite', () => {
    const tree = [
      { title: 'Petição inicial', dest: 'p1', items: [{ title: '  Procuração\n', dest: 'p2' }, { title: '', dest: 'x' }] },
      { title: 'Contestação', dest: [{ num: 9, gen: 0 }] },
      { title: 'Sentença', dest: [4] },
    ];
    expect(flattenOutline(tree)).toEqual([
      { title: 'Petição inicial', depth: 0, dest: 'p1' },
      { title: 'Procuração', depth: 1, dest: 'p2' },
      { title: 'Contestação', depth: 0, dest: [{ num: 9, gen: 0 }] },
      { title: 'Sentença', depth: 0, dest: [4] },
    ]);
    expect(flattenOutline(tree, 2)).toHaveLength(2);
    expect(flattenOutline(null)).toEqual([]);
  });

  it('resolve destino nomeado, referência de página e índice numérico; destino inválido vira null', async () => {
    const ref = { num: 9, gen: 0 };
    const doc = {
      getDestination: async (name: string) => (name === 'p1' ? [ref, { name: 'XYZ' }, 0, 800, null] : null),
      getPageIndex: async (r: unknown) => (r === ref ? 6 : Promise.reject(new Error('ref inválida'))),
    };
    expect(await resolveOutlinePage(doc as never, 'p1')).toBe(7);
    expect(await resolveOutlinePage(doc as never, [ref])).toBe(7);
    expect(await resolveOutlinePage(doc as never, [4])).toBe(5);
    expect(await resolveOutlinePage(doc as never, 'inexistente')).toBeNull();
    expect(await resolveOutlinePage(doc as never, [{ num: 1, gen: 0 }])).toBeNull();
    expect(await resolveOutlinePage(doc as never, null)).toBeNull();
  });
});
