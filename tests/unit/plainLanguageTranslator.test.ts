import { describe, expect, it } from 'vitest';
import {
  buildClientSummaryMessage,
  formatDateBr,
  translateMovementToPlainLanguage,
  translateProcessStatus,
} from '@core/legal/plainLanguageTranslator';

describe('plainLanguageTranslator — Tradutor Jurídico para Linguagem Simples', () => {
  it('traduz movimentações técnicas típicas (CNJ, PJe e INSS) para linguagem acessível', () => {
    const conc = translateMovementToPlainLanguage('Conclusos para sentença');
    expect(conc.plainTitle).toContain('juiz para decisão final');
    expect(conc.category).toBe('analysis');

    const sentPos = translateMovementToPlainLanguage('Julgado procedente o pedido autoral');
    expect(sentPos.plainTitle).toContain('Decisão favorável');
    expect(sentPos.category).toBe('milestone');

    const intim = translateMovementToPlainLanguage('Expedida intimação ao patrono via DJEN');
    expect(intim.plainTitle).toContain('escritório foi avisado');
    expect(intim.category).toBe('action');

    const rpv = translateMovementToPlainLanguage('Expedido RPV / Alvará judicial');
    expect(rpv.plainTitle).toContain('Liberação de valores');
    expect(rpv.category).toBe('milestone');

    const inss = translateMovementToPlainLanguage('Cumprimento de exigência administrativa');
    expect(inss.plainTitle).toContain('Órgão solicitou documentos');
    expect(inss.category).toBe('action');
  });

  it('traduz status do processo e formata datas brasileiras corretamente', () => {
    expect(formatDateBr('2026-12-01')).toBe('01/12/2026');
    expect(translateProcessStatus('active').label).toBe('Em andamento normal');
    expect(translateProcessStatus('suspended').tone).toBe('warning');
    expect(translateProcessStatus('execution').tone).toBe('success');
  });

  it('gera mensagem resumida para WhatsApp/E-mail sem juridiquês e com audiência/observação', () => {
    const msg = buildClientSummaryMessage({
      clientName: 'Antônio Duailibe',
      processNumber: '0801234-56.2026.8.10.0001',
      caseTitle: 'Aposentadoria por Idade',
      courtOrOrgan: 'TJMA',
      statusInfo: translateProcessStatus('active'),
      recentMovements: [
        {
          movementDate: '2026-11-28',
          ...translateMovementToPlainLanguage('Conclusos para decisão'),
        },
      ],
      nextAction: 'Aguardar análise do juiz',
      nextHearing: {
        title: 'Audiência de Conciliação',
        scheduledAt: '2026-12-20T14:30:00',
        locationOrLink: 'Sala Virtual CNJ',
        modality: 'virtual',
      },
      customNote: 'Não é preciso ir ao fórum presencialmente.',
      officeName: 'Duailibe Advocacia Sintética',
      lawyerDisplay: 'Dra. Carla Nogueira • OAB/SP 88776',
    });

    expect(msg).toContain('Olá, Antônio!');
    expect(msg).toContain('28/11/2026 — Processo na mesa do juiz para análise');
    expect(msg).toContain('Audiência de Conciliação');
    expect(msg).toContain('Não é preciso ir ao fórum presencialmente.');
    expect(msg).toContain('relatório completo em PDF');
  });
});
