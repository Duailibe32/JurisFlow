import { describe, expect, it } from 'vitest';
import {
  extractClientRegistrationDraft,
  extractCnisEmploymentLinks,
  formatCnisSummaryNotes,
} from '@shared/triage/structuredExtractor';

describe('structuredExtractor — Extração Estruturada RG/CNH, Comprovante e CNIS', () => {
  it('extrai dados de pré-cadastro de RG/CNH sintético validando CPF matematicamente', () => {
    const sampleRg = [
      'REPÚBLICA FEDERATIVA DO BRASIL — CARTEIRA DE IDENTIDADE',
      'NOME: ANTÔNIO DUAILIBE',
      'DATA DE NASCIMENTO: 10/05/1958',
      'CPF: 111.444.777-35',
      'RG: 09876543-1 SSP/MA',
    ].join('\n');

    const draft = extractClientRegistrationDraft(sampleRg, 'rg');
    expect(draft.detectedSource).toBe('rg_cnh');
    expect(draft.fullName).toBe('ANTÔNIO DUAILIBE');
    expect(draft.cpfCnpj).toBe('111.444.777-35');
    expect(draft.rg).toBe('09876543-1');
    expect(draft.rgIssuer).toBe('SSP/MA');
    expect(draft.birthDate).toBe('1958-05-10');
    expect(draft.filledFieldsCount).toBeGreaterThanOrEqual(5);
  });

  it('extrai CEP e endereço de comprovante de residência sintético', () => {
    const sampleBill = [
      'CONTA DE ENERGIA ELÉTRICA',
      'TITULAR: VANESSA LIMA',
      'ENDEREÇO: Avenida Colares Moreira, 450, Renascença',
      'São Luís/MA',
      'CEP: 65075-441',
    ].join('\n');

    const draft = extractClientRegistrationDraft(sampleBill, 'comprovante_residencia');
    expect(draft.detectedSource).toBe('comprovante_residencia');
    expect(draft.fullName).toBe('VANESSA LIMA');
    expect(draft.cep).toBe('65075-441');
    expect(draft.address).toContain('Avenida Colares Moreira, 450');
  });

  it('extrai vínculos empregatícios, indicadores e tempo total de extrato CNIS sintético', () => {
    const sampleCnis = [
      'INSS - CADASTRO NACIONAL DE INFORMAÇÕES SOCIAIS (CNIS)',
      'SEGURADO: ANTÔNIO DUAILIBE',
      'CPF: 111.444.777-35',
      'NIT: 123.45678.90-1',
      '11.222.333/0001-81 FAZENDA MODELO SINTETICA LTDA 01/03/2010 31/08/2015 PEXT',
      '11.222.333/0001-81 COOPERATIVA AGRICOLA SINTETICA 01/02/2016 30/11/2020 PREC-MENOR-MIN',
      '11.222.333/0001-81 PRESTADORA SINTETICA ME 10/01/2023 Em aberto',
    ].join('\n');

    const cnis = extractCnisEmploymentLinks(sampleCnis);
    expect(cnis.nit).toBe('123.45678.90-1');
    expect(cnis.cpf).toBe('111.444.777-35');
    expect(cnis.links).toHaveLength(3);
    expect(cnis.links[0]!.employerName).toContain('FAZENDA MODELO SINTETICA LTDA');
    expect(cnis.links[0]!.indicators).toEqual(['PEXT']);
    expect(cnis.links[1]!.indicators).toEqual(['PREC-MENOR-MIN']);
    expect(cnis.links[2]!.endDate).toBe('Em aberto');
    expect(cnis.totalMonths).toBeGreaterThan(100);
    expect(cnis.indicatorsFound).toEqual(['PEXT', 'PREC-MENOR-MIN']);

    const notes = formatCnisSummaryNotes(cnis);
    expect(notes).toContain('RESUMO CNIS EXTRAÍDO');
    expect(notes).toContain('FAZENDA MODELO SINTETICA LTDA');
  });
});
