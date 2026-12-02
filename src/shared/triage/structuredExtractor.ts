import { formatCep, formatCnpj, formatCpfOrCnpj, isValidCnpj, isValidCpf, onlyDigits } from '@core/validators';

export interface ClientRegistrationDraft {
  fullName: string;
  cpfCnpj: string;
  rg: string;
  rgIssuer: string;
  birthDate: string;
  cep: string;
  address: string;
  nitPis: string;
  detectedSource: 'rg_cnh' | 'comprovante_residencia' | 'cnis' | 'geral';
  filledFieldsCount: number;
}

export interface CnisEmploymentLink {
  seq: number;
  employerName: string;
  employerCnpj: string;
  startDate: string;
  endDate: string;
  durationMonths: number | null;
  indicators: string[];
}

export interface CnisExtractionResult {
  nit: string;
  cpf: string;
  insuredName: string;
  links: CnisEmploymentLink[];
  totalMonths: number;
  formattedTotalTime: string;
  indicatorsFound: string[];
}

const KNOWN_CNIS_INDICATORS = [
  'PEXT',
  'PREC-MENOR-MIN',
  'PREC-FPM',
  'AEXT-VI',
  'AEXT-VT',
  'IREC-INDP',
  'IREC-FBR',
  'IEAN',
  'IREM-INDP',
  'PREM-EXT',
  'PRPPS',
  'AVRC-DEF',
] as const;

function cleanCapturedValue(raw: string): string {
  return raw
    .replace(/\s+/g, ' ')
    .replace(/^[:\s-]+/, '')
    .trim();
}

function parseBrDateToIso(dateBr: string): string {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(dateBr.trim());
  if (!m) return '';
  const day = Number(m[1]);
  const month = Number(m[2]);
  const year = Number(m[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31 || year < 1900 || year > 2100) {
    return '';
  }
  return `${m[3]}-${m[2]}-${m[1]}`;
}

function diffMonthsBetweenBrDates(startBr: string, endBr: string): number | null {
  const s = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(startBr.trim());
  const e = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(endBr.trim());
  if (!s || !e) return null;
  const sDate = new Date(Number(s[3]), Number(s[2]) - 1, Number(s[1]));
  const eDate = new Date(Number(e[3]), Number(e[2]) - 1, Number(e[1]));
  if (Number.isNaN(sDate.getTime()) || Number.isNaN(eDate.getTime()) || eDate < sDate) {
    return null;
  }
  const months =
    (eDate.getFullYear() - sDate.getFullYear()) * 12 +
    (eDate.getMonth() - sDate.getMonth()) +
    (eDate.getDate() >= sDate.getDate() ? 1 : 0);
  return Math.max(1, months);
}

export function formatMonthsToYearsAndMonths(totalMonths: number): string {
  if (totalMonths <= 0) return '0 meses';
  const years = Math.floor(totalMonths / 12);
  const months = totalMonths % 12;
  if (years === 0) return `${months} ${months === 1 ? 'mês' : 'meses'}`;
  if (months === 0) return `${years} ${years === 1 ? 'ano' : 'anos'}`;
  return `${years} ${years === 1 ? 'ano' : 'anos'} e ${months} ${months === 1 ? 'mês' : 'meses'}`;
}

export function extractClientRegistrationDraft(
  ocrText: string,
  docTypeCode = '',
): ClientRegistrationDraft {
  const text = ocrText || '';
  const upper = text.toUpperCase();

  // 1. CPF ou CNPJ matematicamente válido
  let cpfCnpj = '';
  const cpfMatches = text.match(/\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b/g) ?? [];
  for (const candidate of cpfMatches) {
    if (isValidCpf(candidate)) {
      cpfCnpj = formatCpfOrCnpj(candidate);
      break;
    }
  }
  if (!cpfCnpj) {
    const cnpjMatches = text.match(/\b\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2}\b/g) ?? [];
    for (const candidate of cnpjMatches) {
      if (isValidCnpj(candidate)) {
        cpfCnpj = formatCpfOrCnpj(candidate);
        break;
      }
    }
  }

  // 2. Nome completo / Titular / Segurado
  let fullName = '';
  const namePatterns: RegExp[] = [
    /(?:NOME\s+COMPLETO|NOME\s+CIVIL|NOME\s+DO\s+SEGURADO|FILIADO|TITULAR|SEGURADO|NOME)\s*[:-]\s*([^\r\n]{4,100})/i,
  ];
  for (const pat of namePatterns) {
    const m = pat.exec(text);
    if (m && m[1]) {
      const cleaned = cleanCapturedValue(
        m[1].replace(/\b(?:CPF|RG|CNH|NASCIMENTO|DATA)\b.*$/i, ''),
      );
      if (cleaned.length >= 4 && !/^\d+$/.test(cleaned)) {
        fullName = cleaned;
        break;
      }
    }
  }

  // 3. RG e Órgão Emissor
  let rg = '';
  let rgIssuer = '';
  const rgMatch =
    /(?:REGISTRO\s+GERAL|DOC(?:UMENTO)?\s*(?:DE)?\s*IDENTIDADE|\bRG\b)\s*[:-]?\s*([0-9A-Z.-]{5,20})(?:\s+([A-Z]{2,8}\/[A-Z]{2}))?/i.exec(
      text,
    );
  if (rgMatch && rgMatch[1]) {
    const candidateRg = cleanCapturedValue(rgMatch[1]);
    if (onlyDigits(candidateRg).length >= 5) {
      rg = candidateRg;
    }
    if (rgMatch[2]) {
      rgIssuer = rgMatch[2].toUpperCase();
    }
  }
  if (!rgIssuer) {
    const issuerMatch =
      /(?:ORGAO\s+EMISSOR|ORGÃO\s+EMISSOR|EXPEDIDOR)\s*[:-]?\s*([A-Z]{2,8}\s*\/?\s*[A-Z]{2})|\b((?:SSP|DETRAN|SESP|PC|IFP|IGP|SDS)\/[A-Z]{2})\b/i.exec(
        text,
      );
    const foundIssuer = issuerMatch?.[1] || issuerMatch?.[2];
    if (foundIssuer) {
      rgIssuer = foundIssuer.replace(/\s+/g, '').toUpperCase();
    }
  }

  // 4. Data de Nascimento (DD/MM/AAAA -> YYYY-MM-DD)
  let birthDate = '';
  const birthMatch =
    /(?:DATA\s*(?:DE)?\s*NASCIMENTO|NASCIMENTO|DT\.?\s*NASC\.?)\s*[:-]?\s*(\d{2}\/\d{2}\/\d{4})/i.exec(
      text,
    );
  if (birthMatch && birthMatch[1]) {
    birthDate = parseBrDateToIso(birthMatch[1]);
  }

  // 5. CEP brasileiro
  let cep = '';
  const cepMatch =
    /(?:CEP\s*[:-]?\s*)(\d{5}-?\d{3})\b|\b(\d{5}-\d{3})\b/i.exec(text);
  const cepDigits = onlyDigits(cepMatch?.[1] || cepMatch?.[2] || '');
  if (cepDigits.length === 8) {
    cep = formatCep(cepDigits);
  }

  // 6. Endereço completo
  let address = '';
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i]!;
    const addrLabel = /(?:ENDERE[ÇC]O|LOGRADOURO|RESID[ÊE]NCIA)\s*[:-]\s*(.+)/i.exec(line);
    if (addrLabel && addrLabel[1]) {
      const nextLine = lines[i + 1];
      const shouldAppendNext =
        nextLine &&
        !/^(?:CEP|CPF|RG|NOME|VENCIMENTO|TOTAL|VALOR)/i.test(nextLine) &&
        /(?:BAIRRO|CIDADE|MUNIC[ÍI]PIO|\/[A-Z]{2}|\b\d{5}-\d{3}\b)/i.test(nextLine);
      address = cleanCapturedValue(
        shouldAppendNext ? `${addrLabel[1]}, ${nextLine}` : addrLabel[1],
      );
      break;
    }
    if (/^(?:RUA|AV\.?|AVENIDA|TRAVESSA|ALAMEDA|ESTRADA|RODOVIA|PRACA|PRAÇA)\s+/i.test(line)) {
      const nextLine = lines[i + 1];
      const shouldAppendNext =
        nextLine &&
        /(?:BAIRRO|SETOR|JARDIM|PARQUE|\/[A-Z]{2})/i.test(nextLine) &&
        nextLine.length <= 80;
      address = cleanCapturedValue(shouldAppendNext ? `${line}, ${nextLine}` : line);
      break;
    }
  }

  // 7. NIT / PIS / PASEP
  let nitPis = '';
  const nitMatch =
    /(?:NIT|PIS\/PASEP|PIS)\s*[:-]?\s*(\d{3}\.?\d{5}\.?\d{2}-?\d)\b/i.exec(text);
  if (nitMatch && nitMatch[1]) {
    const d = onlyDigits(nitMatch[1]);
    if (d.length === 11) {
      nitPis = `${d.slice(0, 3)}.${d.slice(3, 8)}.${d.slice(8, 10)}-${d.slice(10)}`;
    }
  }

  let detectedSource: ClientRegistrationDraft['detectedSource'] = 'geral';
  if (docTypeCode.includes('cnis') || upper.includes('CADASTRO NACIONAL DE INFORMACOES SOCIAIS') || upper.includes('CNIS') || nitPis) {
    detectedSource = 'cnis';
  } else if (
    docTypeCode.includes('rg') ||
    docTypeCode.includes('cnh') ||
    rg ||
    upper.includes('CARTEIRA NACIONAL DE HABILITA') ||
    upper.includes('CARTEIRA DE IDENTIDADE')
  ) {
    detectedSource = 'rg_cnh';
  } else if (
    docTypeCode.includes('residencia') ||
    (cep && address)
  ) {
    detectedSource = 'comprovante_residencia';
  }

  const filledFieldsCount = [fullName, cpfCnpj, rg, rgIssuer, birthDate, cep, address, nitPis].filter(
    Boolean,
  ).length;

  return {
    fullName,
    cpfCnpj,
    rg,
    rgIssuer,
    birthDate,
    cep,
    address,
    nitPis,
    detectedSource,
    filledFieldsCount,
  };
}

export function extractCnisEmploymentLinks(ocrText: string): CnisExtractionResult {
  const text = ocrText || '';
  const draft = extractClientRegistrationDraft(text, 'cnis');
  const lines = text.split(/\r?\n/);

  const links: CnisEmploymentLink[] = [];
  const allIndicators = new Set<string>();
  const seenKeys = new Set<string>();

  for (let i = 0; i < lines.length; i += 1) {
    const current = lines[i] ?? '';
    const windowText = [current, lines[i + 1] ?? '', lines[i + 2] ?? ''].join(' ');

    const dates = current.match(/\b\d{2}\/\d{2}\/\d{4}\b/g) ?? [];
    const cnpjMatch = /\b\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}\b/.exec(current);

    if (!cnpjMatch && dates.length === 0) continue;

    // Evitar capturar cabeçalhos simples de emissão sem vínculo
    if (/DATA\s+DE\s+NASCIMENTO|EMISS[ÃA]O\s+EM/i.test(current) && !cnpjMatch) continue;

    const contextSlice =
      dates.length >= 1
        ? current
        : windowText;
    const contextDates = contextSlice.match(/\b\d{2}\/\d{2}\/\d{4}\b/g) ?? [];
    if (contextDates.length === 0) continue;

    const startDate = contextDates[0] ?? '';
    const endDate =
      contextDates[1] ??
      (/(?:EM\s+ABERTO|ATUAL|SEM\s+FIM|ATIVO)/i.test(contextSlice) ? 'Em aberto' : 'Não informada');
    const cnpj = cnpjMatch
      ? formatCnpj(cnpjMatch[0])
      : /\b\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}\b/.exec(windowText)?.[0] ?? '';

    // Extrair nome do empregador / origem antes do CNPJ ou das datas
    let employerName = current;
    if (cnpjMatch) {
      employerName = employerName.slice(cnpjMatch.index + cnpjMatch[0].length).trim();
      const before = current.slice(0, cnpjMatch.index).trim();
      if (!employerName || /^[-–—|\s]*\d{2}\/\d{2}\/\d{4}/.test(employerName)) {
        employerName = before || employerName;
      }
    }
    employerName = employerName
      .replace(/\b\d{2}\/\d{2}\/\d{4}\b/g, ' ')
      .replace(/\b(?:IN[ÍI]CIO|FIM|AT[ÉE]|EM\s+ABERTO|V[ÍI]NCULO|SEQ\.?\s*\d+)\b/gi, ' ');
    for (const ind of KNOWN_CNIS_INDICATORS) {
      employerName = employerName.replace(new RegExp(`\\b${ind}\\b`, 'g'), ' ');
    }
    employerName = cleanCapturedValue(employerName.replace(/[|•]/g, ' ').replace(/^[\d.\s/-]+/, ''));
    if (employerName.length < 3) {
      employerName = cnpj ? `Empregador ${cnpj}` : 'Vínculo / Contribuição CNIS';
    }

    const rowIndicators = KNOWN_CNIS_INDICATORS.filter((ind) =>
      new RegExp(`\\b${ind}\\b`, 'i').test(contextSlice),
    );
    rowIndicators.forEach((ind) => allIndicators.add(ind));

    const dedupKey = `${cnpj}|${startDate}|${endDate}|${employerName.slice(0, 24).toUpperCase()}`;
    if (seenKeys.has(dedupKey)) continue;
    seenKeys.add(dedupKey);

    const durationMonths =
      endDate && /^\d{2}\/\d{2}\/\d{4}$/.test(endDate)
        ? diffMonthsBetweenBrDates(startDate, endDate)
        : null;

    links.push({
      seq: links.length + 1,
      employerName,
      employerCnpj: cnpj,
      startDate,
      endDate,
      durationMonths,
      indicators: [...rowIndicators],
    });
  }

  const totalMonths = links.reduce((acc, item) => acc + (item.durationMonths ?? 0), 0);

  return {
    nit: draft.nitPis,
    cpf: draft.cpfCnpj,
    insuredName: draft.fullName,
    links,
    totalMonths,
    formattedTotalTime: formatMonthsToYearsAndMonths(totalMonths),
    indicatorsFound: Array.from(allIndicators),
  };
}

export function formatCnisSummaryNotes(cnis: CnisExtractionResult): string {
  const header = [
    '=== RESUMO CNIS EXTRAÍDO (PARA CONFERÊNCIA) ===',
    cnis.insuredName ? `Segurado(a): ${cnis.insuredName}` : '',
    cnis.cpf ? `CPF: ${cnis.cpf}` : '',
    cnis.nit ? `NIT/PIS: ${cnis.nit}` : '',
    `Vínculos identificados: ${cnis.links.length} • Tempo apurado nos períodos fechados: ${cnis.formattedTotalTime}`,
    cnis.indicatorsFound.length > 0 ? `Indicadores CNIS: ${cnis.indicatorsFound.join(', ')}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const lines = cnis.links.map((l) => {
    const dur = l.durationMonths ? ` (${formatMonthsToYearsAndMonths(l.durationMonths)})` : '';
    const ind = l.indicators.length > 0 ? ` [Ind.: ${l.indicators.join(', ')}]` : '';
    return `${l.seq}. ${l.employerName}${l.employerCnpj ? ` (${l.employerCnpj})` : ''} — ${l.startDate} a ${l.endDate}${dur}${ind}`;
  });

  return [header, '', ...lines].join('\n');
}
