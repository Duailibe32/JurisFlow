import {
  isValidCnpj,
  isValidCpf,
  normalizeNameForSearch,
  onlyDigits,
} from '@core/validators';
import { sanitizeWindowsFilename } from '@security/pathGuard';
import { DOCUMENT_TYPES, getDocumentTypeByCode } from './documentTypes';

export interface ExtractedEntity {
  field: 'cpf' | 'cnpj' | 'cnj' | 'date' | 'rg' | 'name_candidate';
  value: string;
  page: number;
  snippet: string;
  rule: string;
}

export interface KnownClientCandidate {
  id: string;
  fullName: string;
  cpfCnpjNormalized: string | null;
  primaryAreaId: string | null;
  primaryCaseId: string | null;
}

export interface ClassificationResult {
  suggestedDocType: string;
  docTypeLabel: string;
  confidence: number; // 0..100
  extractedEntities: ExtractedEntity[];
  candidateHolders: Array<{
    clientId: string;
    fullName: string;
    matchedBy: 'cpf_cnpj' | 'full_name';
    page: number;
  }>;
  suggestedClientId: string | null;
  suggestedCaseId: string | null;
  suggestedAreaId: string | null;
  suggestedSubfolderCode: string;
  suggestedFilename: string;
  isAmbiguous: boolean;
  ambiguityReason: string;
}

function normalizeTextForMatch(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

export function extractEntitiesFromPages(
  pages: Array<{ page: number; text: string }>,
): ExtractedEntity[] {
  const entities: ExtractedEntity[] = [];
  const seenKeys = new Set<string>();

  const pushUnique = (entity: ExtractedEntity) => {
    const key = `${entity.field}:${entity.value}`;
    if (!seenKeys.has(key)) {
      seenKeys.add(key);
      entities.push(entity);
    }
  };

  const cpfRegex = /\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b/g;
  const cnpjRegex = /\b\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2}\b/g;
  const cnjRegex = /\b\d{7}-\d{2}\.\d{4}\.\d\.\d{2}\.\d{4}\b/g;
  const dateRegex = /\b\d{2}\/\d{2}\/\d{4}\b/g;

  for (const p of pages) {
    const text = p.text;

    for (const m of text.matchAll(cpfRegex)) {
      const digits = onlyDigits(m[0]);
      if (isValidCpf(digits)) {
        const idx = m.index ?? 0;
        pushUnique({
          field: 'cpf',
          value: digits,
          page: p.page,
          snippet: text.slice(Math.max(0, idx - 20), idx + 35).trim(),
          rule: 'regex_cpf_validado',
        });
      }
    }

    for (const m of text.matchAll(cnpjRegex)) {
      const digits = onlyDigits(m[0]);
      if (isValidCnpj(digits)) {
        const idx = m.index ?? 0;
        pushUnique({
          field: 'cnpj',
          value: digits,
          page: p.page,
          snippet: text.slice(Math.max(0, idx - 20), idx + 38).trim(),
          rule: 'regex_cnpj_validado',
        });
      }
    }

    for (const m of text.matchAll(cnjRegex)) {
      const idx = m.index ?? 0;
      pushUnique({
        field: 'cnj',
        value: m[0],
        page: p.page,
        snippet: text.slice(Math.max(0, idx - 15), idx + 40).trim(),
        rule: 'regex_cnj',
      });
    }

    for (const m of text.matchAll(dateRegex)) {
      if (entities.filter((e) => e.field === 'date').length < 8) {
        pushUnique({
          field: 'date',
          value: m[0],
          page: p.page,
          snippet: m[0],
          rule: 'regex_data_br',
        });
      }
    }
  }

  return entities;
}

export function buildStandardizedFilename(params: {
  docTypeCode: string;
  clientName?: string | null;
  extension: string;
}): string {
  const def = getDocumentTypeByCode(params.docTypeCode);
  const ext = params.extension.startsWith('.') ? params.extension : `.${params.extension}`;
  const rawName = params.clientName
    ? `${def.filePrefix} - ${params.clientName}${ext}`
    : `${def.filePrefix}${ext}`;
  return sanitizeWindowsFilename(rawName, 120);
}

export function classifyDocument(params: {
  originalFilename: string;
  extension: string;
  pages: Array<{ page: number; text: string }>;
  knownClients: KnownClientCandidate[];
  knownAreasByCode: Map<string, string>;
}): ClassificationResult {
  const fullText = params.pages.map((p) => p.text).join('\n');
  const normText = normalizeTextForMatch(fullText);
  const normFilename = normalizeTextForMatch(params.originalFilename);
  const entities = extractEntitiesFromPages(params.pages);

  // 1. Pontuação por tipo documental
  const scores: Array<{ code: string; score: number }> = [];
  for (const docType of DOCUMENT_TYPES) {
    if (docType.code === 'desconhecido') continue;
    let score = 0;

    for (const kw of docType.keywords) {
      if (normText.includes(kw.term)) {
        score += kw.weight;
      }
    }
    for (const hint of docType.filenameHints) {
      if (normFilename.includes(hint)) {
        score += 2.5;
      }
    }

    if (score > 0) {
      scores.push({ code: docType.code, score });
    }
  }

  scores.sort((a, b) => b.score - a.score);
  const best = scores[0];
  const second = scores[1];

  let suggestedDocType = 'desconhecido';
  let confidence = 0;

  if (best && best.score >= 4) {
    suggestedDocType = best.code;
    const gap = second ? best.score - second.score : best.score;
    const rawConf = Math.min(97, Math.round(52 + best.score * 4 + gap * 3));
    confidence = Math.max(40, rawConf);
  } else if (best && best.score >= 2.5) {
    suggestedDocType = best.code;
    confidence = 55;
  }

  // 2. Identificação de titulares candidatos (nunca auto-vincular múltiplos titulares)
  const extractedTaxIds = new Set(
    entities
      .filter((e) => e.field === 'cpf' || e.field === 'cnpj')
      .map((e) => e.value),
  );

  const candidateMap = new Map<
    string,
    { clientId: string; fullName: string; matchedBy: 'cpf_cnpj' | 'full_name'; page: number }
  >();

  for (const client of params.knownClients) {
    if (client.cpfCnpjNormalized && extractedTaxIds.has(client.cpfCnpjNormalized)) {
      const entity = entities.find((e) => e.value === client.cpfCnpjNormalized);
      candidateMap.set(client.id, {
        clientId: client.id,
        fullName: client.fullName,
        matchedBy: 'cpf_cnpj',
        page: entity?.page ?? 1,
      });
      continue;
    }

    const clientNormName = normalizeNameForSearch(client.fullName);
    if (clientNormName.length >= 5) {
      const matchingPage = params.pages.find((p) =>
        normalizeTextForMatch(p.text).includes(clientNormName),
      );
      if (matchingPage) {
        candidateMap.set(client.id, {
          clientId: client.id,
          fullName: client.fullName,
          matchedBy: 'full_name',
          page: matchingPage.page,
        });
      }
    }
  }

  const candidateHolders = Array.from(candidateMap.values());
  const docDef = getDocumentTypeByCode(suggestedDocType);

  let isAmbiguous = false;
  const ambiguityReasons: string[] = [];

  if (suggestedDocType === 'desconhecido') {
    isAmbiguous = true;
    ambiguityReasons.push('Tipo documental não identificado com segurança.');
  } else if (confidence < 72) {
    isAmbiguous = true;
    ambiguityReasons.push(`Confiança estimada baixa (${confidence}%).`);
  }

  if (second && best && best.score - second.score <= 1.5 && second.score >= 4) {
    isAmbiguous = true;
    ambiguityReasons.push(
      `Classificação empatada entre "${docDef.label}" e "${getDocumentTypeByCode(second.code).label}".`,
    );
  }

  if (extractedTaxIds.size > 1) {
    isAmbiguous = true;
    ambiguityReasons.push(
      `Múltiplos CPFs/CNPJs (${extractedTaxIds.size}) encontrados no mesmo documento — revisão humana obrigatória.`,
    );
  }

  if (candidateHolders.length > 1) {
    isAmbiguous = true;
    ambiguityReasons.push(
      `Mais de um cliente correspondente encontrado (${candidateHolders.map((c) => c.fullName).join(', ')}) — não vinculado automaticamente.`,
    );
  }

  if (candidateHolders.length === 0) {
    isAmbiguous = true;
    ambiguityReasons.push('Nenhum cliente correspondente identificado automaticamente.');
  }

  const soleCandidate = candidateHolders.length === 1 && extractedTaxIds.size <= 1
    ? candidateHolders[0]
    : undefined;
  const matchedClient = soleCandidate
    ? params.knownClients.find((c) => c.id === soleCandidate.clientId)
    : undefined;

  let suggestedAreaId = matchedClient?.primaryAreaId ?? null;
  if (!suggestedAreaId && docDef.suggestedAreaCodes.length > 0) {
    const areaCode = docDef.suggestedAreaCodes[0];
    if (areaCode) {
      suggestedAreaId = params.knownAreasByCode.get(areaCode) ?? null;
    }
  }

  const suggestedFilename = buildStandardizedFilename({
    docTypeCode: suggestedDocType,
    clientName: soleCandidate?.fullName ?? null,
    extension: params.extension.toLowerCase() === '.pdf' ? '.pdf' : params.extension.toLowerCase(),
  });

  return {
    suggestedDocType,
    docTypeLabel: docDef.label,
    confidence,
    extractedEntities: entities,
    candidateHolders,
    suggestedClientId: soleCandidate?.clientId ?? null,
    suggestedCaseId: matchedClient?.primaryCaseId ?? null,
    suggestedAreaId,
    suggestedSubfolderCode: docDef.subfolderCode,
    suggestedFilename,
    isAmbiguous,
    ambiguityReason: ambiguityReasons.join(' '),
  };
}
