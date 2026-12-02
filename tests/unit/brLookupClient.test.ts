import { describe, expect, it, vi } from 'vitest';
import {
  lookupBrazilianCep,
  lookupBrazilianCnpj,
  type FetchLike,
} from '@integrations/brLookup/client';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('brLookup/client — Consultas Brasileiras Opt-in CEP & CNPJ', () => {
  it('consulta CEP válido via BrasilAPI e formata endereço completo', async () => {
    const fetchMock = vi.fn<FetchLike>().mockResolvedValueOnce(
      jsonResponse({
        cep: '65075441',
        state: 'MA',
        city: 'São Luís',
        neighborhood: 'Jardim Renascença',
        street: 'Rua das Orquídeas Sintética',
      }),
    );

    const res = await lookupBrazilianCep('65075-441', fetchMock);
    expect(res.cep).toBe('65075-441');
    expect(res.provider).toBe('BrasilAPI');
    expect(res.formattedAddress).toBe(
      'Rua das Orquídeas Sintética, Jardim Renascença, São Luís/MA',
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('usa fallback ViaCEP automaticamente se BrasilAPI estiver indisponível', async () => {
    const fetchMock = vi
      .fn<FetchLike>()
      .mockResolvedValueOnce(jsonResponse({ error: 'service unavailable' }, 503))
      .mockResolvedValueOnce(
        jsonResponse({
          cep: '01001-000',
          logradouro: 'Praça da Sé',
          bairro: 'Sé',
          localidade: 'São Paulo',
          uf: 'SP',
        }),
      );

    const res = await lookupBrazilianCep('01001000', fetchMock);
    expect(res.provider).toBe('ViaCEP');
    expect(res.formattedAddress).toBe('Praça da Sé, Sé, São Paulo/SP');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('lança NOT_FOUND quando CEP não existe em nenhum provedor', async () => {
    const fetchMock = vi
      .fn<FetchLike>()
      .mockResolvedValueOnce(jsonResponse({ message: 'Not found' }, 404))
      .mockResolvedValueOnce(jsonResponse({ erro: true }, 200));

    await expect(lookupBrazilianCep('99999999', fetchMock)).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
  });

  it('rejeita CNPJ inválido localmente antes de disparar qualquer requisição de rede', async () => {
    const fetchMock = vi.fn<FetchLike>();
    await expect(lookupBrazilianCnpj('11.222.333/0001-99', fetchMock)).rejects.toMatchObject({
      code: 'VALIDATION_ERROR',
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('consulta CNPJ válido via BrasilAPI e usa fallback ReceitaWS em caso de rate-limit (429)', async () => {
    const fetchBrasil = vi.fn<FetchLike>().mockResolvedValueOnce(
      jsonResponse({
        razao_social: 'EMPRESA SINTETICA MODELO LTDA',
        nome_fantasia: 'MODELO JURIDICO',
        descricao_situacao_cadastral: 'ATIVA',
        cnae_fiscal_descricao: 'Atividades de consultoria jurídica sintética',
        cep: '65075441',
        descricao_tipo_de_logradouro: 'AVENIDA',
        logradouro: 'COLARES MOREIRA',
        numero: '100',
        complemento: 'SALA 402',
        bairro: 'RENASCENCA',
        municipio: 'SAO LUIS',
        uf: 'MA',
        ddd_telefone_1: '9832320000',
        email: 'CONTATO@EMPRESASINTETICA.TEST',
        qsa: [{ nome_socio: 'ANTÔNIO DUAILIBE' }],
      }),
    );

    const okBrasil = await lookupBrazilianCnpj('11.222.333/0001-81', fetchBrasil);
    expect(okBrasil.provider).toBe('BrasilAPI');
    expect(okBrasil.legalName).toBe('EMPRESA SINTETICA MODELO LTDA');
    expect(okBrasil.cep).toBe('65075-441');
    expect(okBrasil.legalRepresentative).toBe('ANTÔNIO DUAILIBE');
    expect(okBrasil.formattedAddress).toContain('AVENIDA COLARES MOREIRA, 100');

    const fetchFallback = vi
      .fn<FetchLike>()
      .mockResolvedValueOnce(jsonResponse({ message: 'rate limit' }, 429))
      .mockResolvedValueOnce(
        jsonResponse({
          status: 'OK',
          nome: 'COMERCIO SINTETICO LTDA',
          fantasia: 'COMERCIO SINTETICO',
          situacao: 'ATIVA',
          atividade_principal: [{ text: 'Comércio varejista sintético' }],
          cep: '01.001-000',
          logradouro: 'RUA DIREITA',
          numero: '50',
          complemento: '',
          bairro: 'CENTRO',
          municipio: 'SAO PAULO',
          uf: 'SP',
          telefone: '(11) 3100-0000',
          email: 'sac@comerciosintetico.test',
          qsa: [{ nome: 'VANESSA LIMA' }],
        }),
      );

    const okFallback = await lookupBrazilianCnpj('11222333000181', fetchFallback);
    expect(okFallback.provider).toBe('ReceitaWS');
    expect(okFallback.legalName).toBe('COMERCIO SINTETICO LTDA');
    expect(okFallback.legalRepresentative).toBe('VANESSA LIMA');
    expect(okFallback.cep).toBe('01001-000');
  });
});
