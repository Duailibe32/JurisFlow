export interface LegalVariableDefinition {
  token: string;
  label: string;
  category: 'Cliente' | 'Processo' | 'Caso' | 'Escritório & Data';
}

export const LEGAL_TEMPLATE_VARIABLES: LegalVariableDefinition[] = [
  { token: '{{cliente.nome}}', label: 'Nome completo / Razão social do cliente', category: 'Cliente' },
  { token: '{{cliente.cpf_cnpj}}', label: 'CPF ou CNPJ formatado', category: 'Cliente' },
  { token: '{{cliente.rg}}', label: 'RG do cliente', category: 'Cliente' },
  { token: '{{cliente.estado_civil}}', label: 'Estado civil', category: 'Cliente' },
  { token: '{{cliente.profissao}}', label: 'Profissão', category: 'Cliente' },
  { token: '{{cliente.endereco}}', label: 'Endereço completo', category: 'Cliente' },
  { token: '{{processo.cnj}}', label: 'Número CNJ ou Administrativo', category: 'Processo' },
  { token: '{{processo.tribunal}}', label: 'Tribunal ou Órgão (TJ, TRF, INSS)', category: 'Processo' },
  { token: '{{processo.vara}}', label: 'Vara, Juizado ou Unidade', category: 'Processo' },
  { token: '{{caso.titulo}}', label: 'Título da demanda / ação', category: 'Caso' },
  { token: '{{caso.area}}', label: 'Área jurídica', category: 'Caso' },
  { token: '{{caso.valor_causa}}', label: 'Valor da causa em R$', category: 'Caso' },
  { token: '{{caso.parte_contraria}}', label: 'Nome da parte contrária / réu', category: 'Caso' },
  { token: '{{escritorio.nome}}', label: 'Nome do escritório', category: 'Escritório & Data' },
  { token: '{{advogado.nome}}', label: 'Nome do(a) advogado(a)', category: 'Escritório & Data' },
  { token: '{{advogado.oab}}', label: 'Número/UF da OAB', category: 'Escritório & Data' },
  { token: '{{data.extenso}}', label: 'Data por extenso', category: 'Escritório & Data' },
  { token: '{{cidade}}', label: 'Comarca / Cidade', category: 'Escritório & Data' },
];

export interface RichInlineRun {
  text: string;
  bold: boolean;
  italic: boolean;
}

export type RichBlock =
  | { kind: 'blank' }
  | { kind: 'heading'; runs: RichInlineRun[] }
  | { kind: 'quote_4cm'; runs: RichInlineRun[] }
  | { kind: 'ordered_item'; marker: string; runs: RichInlineRun[] }
  | { kind: 'bullet_item'; runs: RichInlineRun[] }
  | { kind: 'paragraph'; runs: RichInlineRun[] };

/**
 * Quebra texto de linha única em trechos `**negrito**` e `_itálico_` sem usar HTML.
 */
export function parseInlineRuns(line: string): RichInlineRun[] {
  const runs: RichInlineRun[] = [];
  // Variáveis {{...}} são capturadas primeiro e preservadas como texto literal: sem isso,
  // `{{cliente.estado_civil}} ... {{caso.valor_causa}}` virava itálico e quebrava as variáveis.
  const tokenRegex = /(\{\{[^{}]*\}\}|\*\*[^*]+\*\*|_[^_]+_)/g;
  let lastIndex = 0;
  let match = tokenRegex.exec(line);

  while (match) {
    if (match.index > lastIndex) {
      runs.push({ text: line.slice(lastIndex, match.index), bold: false, italic: false });
    }
    const token = match[0];
    if (token.startsWith('{{')) {
      runs.push({ text: token, bold: false, italic: false });
    } else if (token.startsWith('**') && token.endsWith('**') && token.length > 4) {
      runs.push({ text: token.slice(2, -2), bold: true, italic: false });
    } else if (token.startsWith('_') && token.endsWith('_') && token.length > 2) {
      runs.push({ text: token.slice(1, -1), bold: false, italic: true });
    } else {
      runs.push({ text: token, bold: false, italic: false });
    }
    lastIndex = match.index + token.length;
    match = tokenRegex.exec(line);
  }

  if (lastIndex < line.length) {
    runs.push({ text: line.slice(lastIndex), bold: false, italic: false });
  }

  return runs.length > 0 ? runs : [{ text: '', bold: false, italic: false }];
}

/**
 * Converte marcação jurídica estruturada para blocos de petição (títulos, citação 4 cm, listas).
 */
export function parseRichLegalDocument(text: string): RichBlock[] {
  const lines = text.split(/\r?\n/);
  return lines.map((raw): RichBlock => {
    const trimmed = raw.trim();
    if (!trimmed) {
      return { kind: 'blank' };
    }
    if (/^#{1,2}\s+/.test(trimmed)) {
      return {
        kind: 'heading',
        runs: parseInlineRuns(trimmed.replace(/^#{1,2}\s+/, '')),
      };
    }
    if (trimmed.startsWith('> ')) {
      return {
        kind: 'quote_4cm',
        runs: parseInlineRuns(trimmed.slice(2).trim()),
      };
    }
    const orderedMatch = /^(\d+\.)\s+(.+)$/.exec(trimmed);
    if (orderedMatch) {
      return {
        kind: 'ordered_item',
        marker: orderedMatch[1] ?? '1.',
        runs: parseInlineRuns(orderedMatch[2] ?? ''),
      };
    }
    if (/^[-*]\s+/.test(trimmed)) {
      return {
        kind: 'bullet_item',
        runs: parseInlineRuns(trimmed.replace(/^[-*]\s+/, '')),
      };
    }
    return {
      kind: 'paragraph',
      runs: parseInlineRuns(raw),
    };
  });
}
