import { describe, expect, it } from 'vitest';
import { extractHearingFromText } from '@core/deadlines/hearingExtractor';

const TODAY = '2026-12-02';

describe('extrator de audiência em intimações (textos sintéticos)', () => {
  it('audiência UNA presencial no formato do DJEN ("12:00H")', () => {
    const text =
      'PODER JUDICIÁRIO JECC Sintético PROCESSO Nº: 0000001-00.2026.8.18.0001 ATO ORDINATÓRIO Por ato ordinatório, INTIMO as partes para que compareçam presencialmente à AUDIÊNCIA UNA designada para o dia 23/12/2026 12:00H, a qual será realizada na sede desta unidade jurisdicional.';
    const h = extractHearingFromText(text, TODAY);
    expect(h).not.toBeNull();
    expect(h?.scheduledAt).toBe('2026-12-23T12:00');
    expect(h?.title).toBe('Audiência UNA');
    expect(h?.hearingType).toBe('instruction');
    expect(h?.modality).toBe('presencial');
    expect(h?.isPast).toBe(false);
    expect(h?.excerpt).toContain('AUDIÊNCIA UNA');
  });

  it('conciliação virtual com "às 9h30" e link https', () => {
    const text =
      'Designo audiência de conciliação para 05/01/2027, às 9h30, a ser realizada por videoconferência pelo link https://sala-sintetica.jus.br/abc123. Intimem-se.';
    const h = extractHearingFromText(text, TODAY);
    expect(h?.scheduledAt).toBe('2027-01-05T09:30');
    expect(h?.hearingType).toBe('conciliation');
    expect(h?.modality).toBe('virtual');
    expect(h?.link).toBe('https://sala-sintetica.jus.br/abc123');
  });

  it('data por extenso e "14 horas"; semipresencial vira híbrida', () => {
    const text = 'Fica designada audiência de instrução e julgamento no dia 10 de março de 2027, às 14 horas, em formato semipresencial.';
    const h = extractHearingFromText(text, TODAY);
    expect(h?.scheduledAt).toBe('2027-03-10T14:00');
    expect(h?.title).toBe('Audiência de instrução e julgamento');
    expect(h?.modality).toBe('hibrida');
  });

  it('sem horário: data sem hora e scheduledAt 00:00; já passada é marcada', () => {
    const h = extractHearingFromText('A audiência de conciliação ocorreu em 20/11/2026 conforme ata.', TODAY);
    expect(h?.time).toBeNull();
    expect(h?.scheduledAt).toBe('2026-11-20T00:00');
    expect(h?.isPast).toBe(true);
  });

  it('presencial expresso prevalece sobre opção semipresencial "caso haja interesse" e sobre "Balcão virtual"', () => {
    const text =
      'INTIMO as partes para que compareçam presencialmente à AUDIÊNCIA UNA designada para o dia 20/01/2027 09:00H. Caso haja interesse na realização do ato de forma semipresencial, deve a parte realizar o pedido nos autos. Dúvidas pelo Balcão virtual.';
    const h = extractHearingFromText(text, TODAY);
    expect(h?.scheduledAt).toBe('2027-01-20T09:00');
    expect(h?.modality).toBe('presencial');
  });

  it('marca menção a cancelamento', () => {
    const h = extractHearingFromText('Fica cancelada a audiência de conciliação designada para 15/01/2027 às 10:00, retirada de pauta.', TODAY);
    expect(h?.mentionsCancellation).toBe(true);
  });

  it('não confunde: sem palavra audiência, data inválida ou data longe demais da menção', () => {
    expect(extractHearingFromText('Intimo a parte para manifestação em 15 dias. Publicado em 01/12/2026.', TODAY)).toBeNull();
    expect(extractHearingFromText('audiência designada para 31/02/2027 às 10:00', TODAY)).toBeNull();
    const far = `audiência ${'x'.repeat(300)} 10/01/2027 às 10:00`;
    expect(extractHearingFromText(far, TODAY)).toBeNull();
    expect(extractHearingFromText('', TODAY)).toBeNull();
  });
});
