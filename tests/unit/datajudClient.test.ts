import { describe, expect, it } from 'vitest';
import {
  classifyMovementDeadlineSuggestion,
  queryDatajudByCnj,
  resolveDatajudEndpointFromCnj,
} from '@integrations/datajud/client';

describe('DataJud Client (Resolução CNJ 65/2008 & Movimentações)', () => {
  it('resolve corretamente aliases oficiais DataJud e regime sugerido para TJ, TRF, TRT, TRE, STJ e TST', () => {
    const tjsp = resolveDatajudEndpointFromCnj('0001234-56.2026.8.26.0100');
    expect(tjsp.tribunalCode).toBe('TJSP');
    expect(tjsp.alias).toBe('api_publica_tjsp');
    expect(tjsp.endpointUrl).toBe('https://api-publica.datajud.cnj.jus.br/api_publica_tjsp/_search');
    expect(tjsp.suggestedRegime).toBe('cpc_dias_uteis');
    expect(tjsp.cnjDigits).toBe('00012345620268260100');

    const tjma = resolveDatajudEndpointFromCnj('0800123-45.2026.8.10.0001');
    expect(tjma.alias).toBe('api_publica_tjma');

    const trf1 = resolveDatajudEndpointFromCnj('1000123-45.2026.4.01.3700');
    expect(trf1.alias).toBe('api_publica_trf1');

    const trt16 = resolveDatajudEndpointFromCnj('0016123-45.2026.5.16.0001');
    expect(trt16.alias).toBe('api_publica_trt16');
    expect(trt16.suggestedRegime).toBe('clt_dias_uteis');

    const stj = resolveDatajudEndpointFromCnj('0000123-45.2026.3.00.0000');
    expect(stj.alias).toBe('api_publica_stj');

    const treMa = resolveDatajudEndpointFromCnj('0600123-45.2026.6.10.0000');
    expect(treMa.alias).toBe('api_publica_tre-ma');

    expect(() => resolveDatajudEndpointFromCnj('12345')).toThrow();
    expect(() => resolveDatajudEndpointFromCnj('0000123-45.2026.1.00.0000')).toThrow();
  });

  it('classifica corretamente movimentações com sugestão de abertura de prazo', () => {
    expect(classifyMovementDeadlineSuggestion(11009, 'Intimação Eletrônica Expedida').requiresDeadline).toBe(
      true,
    );
    expect(classifyMovementDeadlineSuggestion(193, 'Sentença Proferida').requiresDeadline).toBe(true);
    expect(classifyMovementDeadlineSuggestion(11, 'Despacho de Mero Expediente').requiresDeadline).toBe(
      true,
    );
    expect(classifyMovementDeadlineSuggestion(26, 'Conclusos para Julgamento').requiresDeadline).toBe(
      false,
    );
    expect(classifyMovementDeadlineSuggestion(22, 'Baixa Definitiva').requiresDeadline).toBe(false);
  });

  it('consulta DataJud via fetch mockado tratando hits encontrados, vazios e HTTP 401', async () => {
    const okFetch = async (url: string | URL | Request, init?: RequestInit) => {
      expect(String(url)).toBe('https://api-publica.datajud.cnj.jus.br/api_publica_tjsp/_search');
      const body = JSON.parse(String(init?.body ?? '{}')) as {
        query?: { match?: { numeroProcesso?: string } };
      };
      expect(body.query?.match?.numeroProcesso).toBe('00012345620268260100');

      return new Response(
        JSON.stringify({
          hits: {
            hits: [
              {
                _source: {
                  tribunal: 'TJSP',
                  dataAjuizamento: '2026-01-15T09:30:00.000Z',
                  grau: 'G1',
                  classe: { codigo: 1116, nome: 'Procedimento Comum Cível' },
                  assuntos: [{ codigo: 10433, nome: 'Indenização por Dano Moral' }],
                  orgaoJulgador: { codigo: 100, nome: '4ª Vara Cível Central' },
                  movimentos: [
                    {
                      codigo: 51,
                      nome: 'Distribuição Automática',
                      dataHora: '2026-01-15T10:00:00Z',
                    },
                    {
                      codigo: 11009,
                      nome: 'Intimação para Réplica',
                      dataHora: '2026-02-02T14:20:00Z',
                      complementosTabelados: [{ descricao: 'Tipo', nome: 'Portal Eletrônico' }],
                    },
                  ],
                },
              },
            ],
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    };

    const foundRes = await queryDatajudByCnj('0001234-56.2026.8.26.0100', { fetchFn: okFetch });
    expect(foundRes.found).toBe(true);
    expect(foundRes.tribunal).toBe('TJSP');
    expect(foundRes.legalClass).toBe('Procedimento Comum Cível');
    expect(foundRes.varaOrUnit).toBe('4ª Vara Cível Central');
    expect(foundRes.filedAt).toBe('2026-01-15');
    expect(foundRes.movements).toHaveLength(2);
    expect(foundRes.movements[0]?.title).toBe('Intimação para Réplica');
    expect(foundRes.movements[0]?.requiresDeadline).toBe(true);

    const emptyFetch = async () =>
      new Response(JSON.stringify({ hits: { hits: [] } }), { status: 200 });
    const emptyRes = await queryDatajudByCnj('0001234-56.2026.8.26.0100', { fetchFn: emptyFetch });
    expect(emptyRes.found).toBe(false);

    const unauthorizedFetch = async () => new Response('Unauthorized', { status: 401 });
    await expect(
      queryDatajudByCnj('0001234-56.2026.8.26.0100', { fetchFn: unauthorizedFetch }),
    ).rejects.toThrow(/401\/403/);
  });
});
