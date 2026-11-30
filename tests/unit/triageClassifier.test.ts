import { describe, expect, it } from 'vitest';
import { classifyDocument, type KnownClientCandidate } from '@core/triage/classifier';
import { DOCUMENT_TYPES, LOGICAL_SUBFOLDERS } from '@core/triage/documentTypes';

const knownClients: KnownClientCandidate[] = [
  {
    id: 'cli-antonio',
    fullName: 'Antônio Duailibe',
    cpfCnpjNormalized: '11144477735',
    primaryAreaId: 'area-prev',
    primaryCaseId: 'case-antonio-1',
  },
  {
    id: 'cli-vanessa',
    fullName: 'Vanessa Lima',
    cpfCnpjNormalized: '52998224725',
    primaryAreaId: 'area-cons',
    primaryCaseId: 'case-vanessa-1',
  },
];

const knownAreasByCode = new Map<string, string>([
  ['previdenciario', 'area-prev'],
  ['consumidor', 'area-cons'],
  ['civel', 'area-civel'],
]);

describe('Motor de Classificação e Triagem Documental (puro)', () => {
  it('possui exatamente 10 subpastas lógicas e 30 tipos documentais', () => {
    expect(LOGICAL_SUBFOLDERS).toHaveLength(10);
    expect(DOCUMENT_TYPES).toHaveLength(30);
    expect(DOCUMENT_TYPES.some((t) => t.code === 'desconhecido')).toBe(true);
  });

  it('classifica RG e identifica Antônio Duailibe por CPF com nome padronizado', () => {
    const res = classifyDocument({
      originalFilename: 'scan001.pdf',
      extension: '.pdf',
      pages: [
        {
          page: 1,
          text: 'REGISTRO GERAL CARTEIRA DE IDENTIDADE SECRETARIA DE SEGURANCA SSP ORGAO EXPEDIDOR FILIACAO CPF 111.444.777-35 ANTONIO DUAILIBE',
        },
      ],
      knownClients,
      knownAreasByCode,
    });

    expect(res.suggestedDocType).toBe('rg');
    expect(res.suggestedSubfolderCode).toBe('01');
    expect(res.suggestedClientId).toBe('cli-antonio');
    expect(res.suggestedCaseId).toBe('case-antonio-1');
    expect(res.suggestedAreaId).toBe('area-prev');
    expect(res.isAmbiguous).toBe(false);
    expect(res.confidence).toBeGreaterThanOrEqual(75);
    expect(res.suggestedFilename).toContain('01 - RG - Antônio Duailibe');
  });

  it('classifica Procuração, Declaração de hipossuficiência, CNIS e Contrato corretamente', () => {
    const procuracao = classifyDocument({
      originalFilename: 'doc_proc.pdf',
      extension: '.pdf',
      pages: [
        {
          page: 1,
          text: 'PROCURACAO AD JUDICIA ET EXTRA OUTORGANTE VANESSA LIMA CPF 529.982.247-25 OUTORGADO ADVOGADO AMPLOS PODERES',
        },
      ],
      knownClients,
      knownAreasByCode,
    });
    expect(procuracao.suggestedDocType).toBe('procuracao');
    expect(procuracao.suggestedSubfolderCode).toBe('02');
    expect(procuracao.suggestedClientId).toBe('cli-vanessa');
    expect(procuracao.isAmbiguous).toBe(false);

    const declaracao = classifyDocument({
      originalFilename: 'hipo.pdf',
      extension: '.pdf',
      pages: [
        {
          page: 1,
          text: 'DECLARACAO DE HIPOSSUFICIENCIA PARA GRATUIDADE DA JUSTICA NAO POSSUO CONDICOES FINANCEIRAS ART. 98 CPC ANTONIO DUAILIBE CPF 111.444.777-35',
        },
      ],
      knownClients,
      knownAreasByCode,
    });
    expect(declaracao.suggestedDocType).toBe('declaracao_hipossuficiencia');
    expect(declaracao.suggestedSubfolderCode).toBe('03');
    expect(declaracao.isAmbiguous).toBe(false);

    const cnis = classifyDocument({
      originalFilename: 'extrato_inss.pdf',
      extension: '.pdf',
      pages: [
        {
          page: 1,
          text: 'INSS CADASTRO NACIONAL DE INFORMACOES SOCIAIS CNIS RELACAO DE VINCULOS E REMUNERACOES NIT DATA INICIO ANTONIO DUAILIBE 111.444.777-35',
        },
      ],
      knownClients,
      knownAreasByCode,
    });
    expect(cnis.suggestedDocType).toBe('cnis');
    expect(cnis.suggestedSubfolderCode).toBe('05');
    expect(cnis.suggestedAreaId).toBe('area-prev');
    expect(cnis.isAmbiguous).toBe(false);

    const contrato = classifyDocument({
      originalFilename: 'contrato_cartao.pdf',
      extension: '.pdf',
      pages: [
        {
          page: 1,
          text: 'CONTRATO DE PRESTACAO DE SERVICOS CLAUSULA PRIMEIRA PARTES CONTRATANTES FORO DE ELEICAO VANESSA LIMA 529.982.247-25',
        },
      ],
      knownClients,
      knownAreasByCode,
    });
    expect(contrato.suggestedDocType).toBe('contrato_geral');
    expect(contrato.suggestedSubfolderCode).toBe('04');
    expect(contrato.suggestedClientId).toBe('cli-vanessa');
    expect(contrato.isAmbiguous).toBe(false);
  });

  it('marca documento com múltiplos CPFs/titulares como ambíguo e bloqueia auto-vínculo', () => {
    const res = classifyDocument({
      originalFilename: 'documento_conjunto.pdf',
      extension: '.pdf',
      pages: [
        {
          page: 1,
          text: 'PROCURACAO AD JUDICIA OUTORGANTE ANTONIO DUAILIBE CPF 111.444.777-35 E VANESSA LIMA CPF 529.982.247-25 AMPLOS PODERES',
        },
      ],
      knownClients,
      knownAreasByCode,
    });

    expect(res.isAmbiguous).toBe(true);
    expect(res.suggestedClientId).toBeNull();
    expect(res.candidateHolders.length).toBeGreaterThanOrEqual(2);
    expect(res.ambiguityReason.toLowerCase()).toContain('múltiplos');
  });

  it('classifica texto desconhecido sem vínculo como desconhecido e ambíguo', () => {
    const res = classifyDocument({
      originalFilename: 'aleatorio.txt',
      extension: '.txt',
      pages: [{ page: 1, text: 'Anotação genérica sem palavras-chave jurídicas nem CPF.' }],
      knownClients,
      knownAreasByCode,
    });

    expect(res.suggestedDocType).toBe('desconhecido');
    expect(res.isAmbiguous).toBe(true);
    expect(res.suggestedClientId).toBeNull();
  });
});
