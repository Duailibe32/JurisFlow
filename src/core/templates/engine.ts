export interface TemplateRenderResult {
  renderedText: string;
  variablesFound: string[];
  missingFields: string[];
  resolvedVariables: Record<string, string>;
}

export interface ConsistencyCheckInput {
  bodyText: string;
  missingFields?: string[];
  expectedClientName?: string;
  expectedCpfCnpj?: string;
  expectedProcessNumber?: string;
  expectedOabNumber?: string;
  expectedCourtUnit?: string;
}

export interface ConsistencyWarning {
  code:
    | 'MISSING_FIELD'
    | 'CLIENT_NAME_ABSENT'
    | 'CPF_CNPJ_ABSENT'
    | 'PROCESS_NUMBER_MISMATCH'
    | 'GENERIC_PLACEHOLDER'
    | 'EMPTY_BODY';
  severity: 'error' | 'warning';
  message: string;
}

const VARIABLE_REGEX = /\{\{\s*([a-zA-Z0-9_.]+)\s*\}\}/g;
const GENERIC_PLACEHOLDER_PATTERNS: RegExp[] = [
  /\[(?:PREENCHER|INSERIR|COMPLETAR|TODO|XXX)[^\]]*\]/gi,
  /_{5,}/g,
];

/**
 * Extrai nomes únicos de variáveis `{{variavel}}` preservando a ordem de aparição.
 */
export function extractTemplateVariables(templateText: string): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  const regex = new RegExp(VARIABLE_REGEX.source, 'g');
  let match = regex.exec(templateText);
  while (match) {
    const key = match[1];
    if (key && !seen.has(key)) {
      seen.add(key);
      result.push(key);
    }
    match = regex.exec(templateText);
  }
  return result;
}

/**
 * Renderiza texto de template substituindo `{{variavel}}`.
 * Nunca inventa dados faltantes: marca explicitamente como `[CAMPO FALTANTE: variavel]`.
 */
export function renderTemplateText(
  templateText: string,
  variables: Record<string, string | null | undefined>,
): TemplateRenderResult {
  const variablesFound = extractTemplateVariables(templateText);
  const missingSet = new Set<string>();
  const resolvedVariables: Record<string, string> = {};

  for (const key of variablesFound) {
    const raw = variables[key];
    const trimmed = typeof raw === 'string' ? raw.trim() : '';
    if (trimmed.length > 0) {
      resolvedVariables[key] = trimmed;
    } else {
      missingSet.add(key);
    }
  }

  const renderedText = templateText.replace(
    new RegExp(VARIABLE_REGEX.source, 'g'),
    (_full, varName: string) => {
      const value = resolvedVariables[varName];
      if (value && value.length > 0) {
        return value;
      }
      return `[CAMPO FALTANTE: ${varName}]`;
    },
  );

  return {
    renderedText,
    variablesFound,
    missingFields: Array.from(missingSet),
    resolvedVariables,
  };
}

function normalizeDigits(value: string): string {
  return value.replace(/\D/g, '');
}

/**
 * Verificador determinístico de consistência antes da exportação final da peça.
 */
export function checkDocumentConsistency(input: ConsistencyCheckInput): ConsistencyWarning[] {
  const warnings: ConsistencyWarning[] = [];
  const text = input.bodyText ?? '';

  if (text.trim().length === 0) {
    warnings.push({
      code: 'EMPTY_BODY',
      severity: 'error',
      message: 'O conteúdo do documento está vazio.',
    });
    return warnings;
  }

  const explicitMissing = new Set(input.missingFields ?? []);
  const inlineMissingRegex = /\[CAMPO FALTANTE:\s*([a-zA-Z0-9_.]+)\s*\]/g;
  let inlineMatch = inlineMissingRegex.exec(text);
  while (inlineMatch) {
    if (inlineMatch[1]) {
      explicitMissing.add(inlineMatch[1]);
    }
    inlineMatch = inlineMissingRegex.exec(text);
  }

  for (const field of explicitMissing) {
    warnings.push({
      code: 'MISSING_FIELD',
      severity: 'warning',
      message: `Campo obrigatório ou contextual ausente: "${field}".`,
    });
  }

  if (input.expectedClientName && input.expectedClientName.trim().length > 2) {
    const normalizedExpected = input.expectedClientName.trim().toLocaleLowerCase('pt-BR');
    const normalizedText = text.toLocaleLowerCase('pt-BR');
    if (!normalizedText.includes(normalizedExpected)) {
      warnings.push({
        code: 'CLIENT_NAME_ABSENT',
        severity: 'warning',
        message: `Nome do cliente esperado ("${input.expectedClientName}") não foi localizado no texto.`,
      });
    }
  }

  if (input.expectedCpfCnpj) {
    const digits = normalizeDigits(input.expectedCpfCnpj);
    if (digits.length >= 11) {
      const docDigits = normalizeDigits(text);
      if (!docDigits.includes(digits)) {
        warnings.push({
          code: 'CPF_CNPJ_ABSENT',
          severity: 'warning',
          message: `CPF/CNPJ do cliente (${input.expectedCpfCnpj}) não encontrado no documento.`,
        });
      }
    }
  }

  if (input.expectedProcessNumber) {
    const expectedDigits = normalizeDigits(input.expectedProcessNumber);
    if (expectedDigits.length >= 10) {
      const cnjMatches = text.match(/\d{7}-\d{2}\.\d{4}\.\d\.\d{2}\.\d{4}/g) ?? [];
      if (cnjMatches.length > 0) {
        const hasDifferentCnj = cnjMatches.some(
          (candidate) => normalizeDigits(candidate) !== expectedDigits,
        );
        if (hasDifferentCnj) {
          warnings.push({
            code: 'PROCESS_NUMBER_MISMATCH',
            severity: 'error',
            message: `Foi encontrado número CNJ divergente do processo selecionado (${input.expectedProcessNumber}).`,
          });
        }
      }
    }
  }

  for (const pattern of GENERIC_PLACEHOLDER_PATTERNS) {
    const regex = new RegExp(pattern.source, pattern.flags);
    const match = regex.exec(text);
    if (match) {
      // Ignorar linhas de assinatura simples (apenas underscores seguidos de nome na linha seguinte)
      if (!/^_+$/.test(match[0])) {
        warnings.push({
          code: 'GENERIC_PLACEHOLDER',
          severity: 'warning',
          message: `Marcador genérico residual encontrado no texto: "${match[0]}".`,
        });
        break;
      }
    }
  }

  return warnings;
}
