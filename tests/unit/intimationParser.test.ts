import { describe, expect, it } from 'vitest';
import { parseIntimationText } from '@core/deadlines/intimationParser';

describe('IntimationParser (DJEN, PJe, e-Proc, e-SAJ)', () => {
  it('extrai CNJ, DJEN com disponibilização em sexta-feira avançando para segunda (Art. 224 § 2º CPC), prazo por extenso e ato', () => {
    const sample = `
      DIÁRIO DE JUSTIÇA ELETRÔNICO NACIONAL (DJEN)
      Processo nº 0001234-56.2026.8.26.0100 — Procedimento Comum Cível.
      Disponibilizado em 04/12/2026.
      Fica intimada a parte autora para apresentar Réplica à Contestação no prazo de quinze dias úteis.
    `;
    const res = parseIntimationText(sample);
    expect(res.primaryCnj).toBe('0001234-56.2026.8.26.0100');
    expect(res.sourceSystem).toBe('DJEN');
    expect(res.disponibilizationDate).toBe('2026-12-04');
    expect(res.publicationDate).toBeNull();
    // 2026-12-04 é sexta-feira -> próximo dia útil (Art. 224 § 2º CPC) = segunda 2026-12-07
    expect(res.suggestedInitialEventDate).toBe('2026-12-07');
    expect(res.suggestedAmount).toBe(15);
    expect(res.suggestedUnit).toBe('days');
    expect(res.suggestedRegime).toBe('cpc_dias_uteis');
    expect(res.suggestedTitle).toContain('Réplica à Contestação');
    expect(res.confidence).toBe('high');
  });

  it('detecta PJe Trabalhista (CLT), data por extenso e publicação explícita', () => {
    const sample = `
      PJe - Justiça do Trabalho (TRT 16ª Região)
      Autos: 0016123-45.2026.5.16.0001
      Publicado em 02 de dezembro de 2026.
      Intimação da reclamada para apresentar Contrarrazões ao Recurso Ordinário no prazo de 8 (oito) dias.
    `;
    const res = parseIntimationText(sample);
    expect(res.sourceSystem).toBe('PJe');
    expect(res.publicationDate).toBe('2026-12-02');
    expect(res.suggestedInitialEventDate).toBe('2026-12-02');
    expect(res.suggestedAmount).toBe(8);
    expect(res.suggestedUnit).toBe('days');
    expect(res.suggestedRegime).toBe('clt_dias_uteis');
    expect(res.suggestedTitle).toContain('Contrarrazões');
  });

  it('detecta e-Proc e prazo urgente em horas (48 horas)', () => {
    const sample = `
      Sistema e-Proc — Justiça Federal
      Processo 1000123-45.2026.4.01.3700. Ciência eletrônica em 10/12/2026.
      Intime-se a parte autora para manifestação em 48 horas sobre o laudo pericial.
    `;
    const res = parseIntimationText(sample);
    expect(res.sourceSystem).toBe('e-Proc');
    expect(res.serviceDate).toBe('2026-12-10');
    expect(res.suggestedInitialEventDate).toBe('2026-12-10');
    expect(res.suggestedAmount).toBe(48);
    expect(res.suggestedUnit).toBe('hours');
    expect(res.suggestedRegime).toBe('horas');
  });
});
