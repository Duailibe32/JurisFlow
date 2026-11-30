import { describe, expect, it } from 'vitest';
import {
  checkDocumentConsistency,
  extractTemplateVariables,
  renderTemplateText,
} from '@core/templates/engine';
import { buildXlsxBuffer, parseCsvRows, parseXlsxRows } from '@core/spreadsheets/xlsxLite';
import { parseTrelloCsv, parseTrelloJson } from '@core/importers/trelloParser';

describe('Core Fase 6 — Motor de Templates, Planilhas e Importador Trello', () => {
  it('extrai variáveis sem duplicatas e marca campos faltantes sem inventar dados', () => {
    const body =
      'Outorgante: {{client_name}}, CPF {{client_cpf_cnpj}}, processo {{process_number}}, advogado {{lawyer_name}} ({{client_name}}).';
    const vars = extractTemplateVariables(body);
    expect(vars).toEqual(['client_name', 'client_cpf_cnpj', 'process_number', 'lawyer_name']);

    const rendered = renderTemplateText(body, {
      client_name: 'Antônio Duailibe',
      client_cpf_cnpj: '111.444.777-35',
      process_number: '',
      lawyer_name: 'Dr. Sintético',
    });

    expect(rendered.missingFields).toEqual(['process_number']);
    expect(rendered.renderedText).toContain('[CAMPO FALTANTE: process_number]');
    expect(rendered.renderedText).toContain('Antônio Duailibe');
  });

  it('detecta inconsistências de CPF ausente, campo faltante e CNJ divergente', () => {
    const warnings = checkDocumentConsistency({
      bodyText: 'Petição referente ao processo 9999999-88.2026.8.10.0001 com [CAMPO FALTANTE: city].',
      missingFields: ['city'],
      expectedClientName: 'Vanessa Lima',
      expectedCpfCnpj: '529.982.247-25',
      expectedProcessNumber: '0001234-56.2026.8.10.0001',
    });

    const codes = warnings.map((w) => w.code);
    expect(codes).toContain('MISSING_FIELD');
    expect(codes).toContain('CLIENT_NAME_ABSENT');
    expect(codes).toContain('CPF_CNPJ_ABSENT');
    expect(codes).toContain('PROCESS_NUMBER_MISMATCH');
  });

  it('faz round-trip de CSV (ponto-e-vírgula e aspas) e XLSX OOXML com acentuação pt-BR', () => {
    const csv = '\uFEFF"Nome Completo";CPF;Cidade\n"Antônio Duailibe";11144477735;"São Luís"';
    const parsedCsv = parseCsvRows(csv);
    expect(parsedCsv.headers).toEqual(['Nome Completo', 'CPF', 'Cidade']);
    expect(parsedCsv.rows[0]?.Cidade).toBe('São Luís');

    const xlsxBuf = buildXlsxBuffer(
      'Clientes',
      ['Nome', 'CPF', 'Observações'],
      [
        ['Antônio Duailibe', '11144477735', 'Atendimento Previdenciário'],
        ['Vanessa Lima', '52998224725', 'Consumidor / Indenização'],
      ],
    );
    const parsedXlsx = parseXlsxRows(xlsxBuf);
    expect(parsedXlsx.headers).toEqual(['Nome', 'CPF', 'Observações']);
    expect(parsedXlsx.totalRows).toBe(2);
    expect(parsedXlsx.rows[0]?.Observações).toBe('Atendimento Previdenciário');
    expect(parsedXlsx.rows[1]?.Nome).toBe('Vanessa Lima');
  });

  it('normaliza exportação JSON e CSV do Trello ignorando listas/cartões arquivados', () => {
    const trelloJson = JSON.stringify({
      name: 'Fluxo do Escritório',
      lists: [
        { id: 'l1', name: 'Triagem Inicial', closed: false, pos: 10 },
        { id: 'l2', name: 'Arquivo Antigo', closed: true, pos: 20 },
      ],
      labels: [{ id: 'lb1', name: 'Urgente', color: 'red' }],
      cards: [
        {
          id: 'c1',
          idList: 'l1',
          name: 'Antônio Duailibe — Aposentadoria',
          desc: 'Aguardando CNIS',
          due: '2026-12-10T12:00:00.000Z',
          closed: false,
          idLabels: ['lb1'],
        },
        {
          id: 'c2',
          idList: 'l1',
          name: 'Cartão Arquivado',
          closed: true,
        },
      ],
    });

    const boardFromJson = parseTrelloJson(trelloJson);
    expect(boardFromJson.boardName).toBe('Fluxo do Escritório');
    expect(boardFromJson.columns).toHaveLength(1);
    expect(boardFromJson.cards).toHaveLength(1);
    expect(boardFromJson.cards[0]?.labelNames).toEqual(['Urgente']);
    expect(boardFromJson.cards[0]?.clientNameCandidate).toBe('Antônio Duailibe');

    const csv =
      'Card Name,List Name,Labels,Archived\n"Vanessa Lima — Revisão Bancária","Protocolado","Consumidor",false\n"Ignorar","Triagem","",true';
    const boardFromCsv = parseTrelloCsv(csv, 'Trello CSV');
    expect(boardFromCsv.cards).toHaveLength(1);
    expect(boardFromCsv.cards[0]?.listName).toBe('Protocolado');
    expect(boardFromCsv.cards[0]?.labelNames).toEqual(['Consumidor']);
  });
});
