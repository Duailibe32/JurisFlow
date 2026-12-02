import { parseRichLegalDocument } from './richDocument';

export type StudioBlockAlign = 'left' | 'center' | 'right' | 'justify';

export interface StudioInlineRun {
  text: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  color?: string;
  fontSizePt?: number;
  fontFamily?: string;
}

export interface StudioTableCell {
  text: string;
  bold?: boolean;
  align?: StudioBlockAlign;
}

export interface StudioTableData {
  rows: StudioTableCell[][];
  hasHeaderRow?: boolean;
  borderColor?: string;
}

export interface StudioSignatureBlockData {
  label: string;
  signerName: string;
  signerRole: string;
  oabOrDoc?: string;
  showWitnesses?: boolean;
  witness1Label?: string;
  witness2Label?: string;
  useVisualSignatureAssetId?: string | null;
  signatureWidthMm?: number;
  signatureOpacity?: number;
}

export type StudioBlock =
  | {
      id: string;
      type: 'heading1' | 'heading2' | 'heading3' | 'paragraph' | 'quote_4cm';
      align?: StudioBlockAlign;
      lineHeight?: number;
      spacingBeforePt?: number;
      spacingAfterPt?: number;
      indentLeftMm?: number;
      firstLineIndentMm?: number;
      runs: StudioInlineRun[];
    }
  | {
      id: string;
      type: 'ordered_list' | 'bullet_list';
      items: StudioInlineRun[][];
      align?: StudioBlockAlign;
      lineHeight?: number;
    }
  | {
      id: string;
      type: 'table';
      table: StudioTableData;
    }
  | {
      id: string;
      type: 'image';
      assetId: string;
      caption?: string;
      widthMm: number;
      align?: 'left' | 'center' | 'right';
    }
  | {
      id: string;
      type: 'divider';
      color?: string;
      thicknessPt?: number;
    }
  | {
      id: string;
      type: 'page_break';
    }
  | {
      id: string;
      type: 'signature_block';
      signature: StudioSignatureBlockData;
    };

export interface StudioPageConfig {
  marginsMm: {
    top: number;
    right: number;
    bottom: number;
    left: number;
  };
  fontFamily: string;
  fontSizePt: number;
  lineHeight: number;
  showPageNumbers: boolean;
  pageNumberPosition: 'bottom-right' | 'bottom-center' | 'top-right';
  headerText: string;
  footerText: string;
  headerFirstPageOnly: boolean;
  differentContinuationHeader: boolean;
}

export interface StudioDocumentAst {
  version: 1;
  blocks: StudioBlock[];
}

export const DEFAULT_STUDIO_PAGE_CONFIG: StudioPageConfig = {
  marginsMm: { top: 28, right: 22, bottom: 24, left: 25 },
  fontFamily: 'Calibri',
  fontSizePt: 11.5,
  lineHeight: 1.4,
  showPageNumbers: true,
  pageNumberPosition: 'bottom-right',
  headerText: '',
  footerText: '',
  headerFirstPageOnly: false,
  differentContinuationHeader: false,
};

export interface StudioTemplateVariableDef {
  token: string;
  label: string;
  group: 'Cliente' | 'Processo' | 'Advogado' | 'Escritório' | 'Financeiro' | 'Data e Local';
  legacyAlias?: string;
}

export const STUDIO_TEMPLATE_VARIABLES: readonly StudioTemplateVariableDef[] = [
  { token: 'cliente.nome', label: 'Nome completo do cliente', group: 'Cliente', legacyAlias: 'client_name' },
  { token: 'cliente.cpf', label: 'CPF / CNPJ do cliente', group: 'Cliente', legacyAlias: 'client_cpf_cnpj' },
  { token: 'cliente.rg', label: 'RG do cliente', group: 'Cliente', legacyAlias: 'client_rg' },
  { token: 'cliente.endereco', label: 'Endereço do cliente', group: 'Cliente', legacyAlias: 'client_address' },
  { token: 'cliente.profissao', label: 'Profissão do cliente', group: 'Cliente', legacyAlias: 'client_profession' },
  { token: 'cliente.estado_civil', label: 'Estado civil do cliente', group: 'Cliente', legacyAlias: 'client_marital_status' },
  { token: 'cliente.nacionalidade', label: 'Nacionalidade do cliente', group: 'Cliente', legacyAlias: 'client_nationality' },
  { token: 'processo.numero', label: 'Número do processo (CNJ)', group: 'Processo', legacyAlias: 'process_number' },
  { token: 'processo.comarca', label: 'Comarca do processo', group: 'Processo', legacyAlias: 'process_comarca' },
  { token: 'processo.vara', label: 'Vara / Juízo', group: 'Processo', legacyAlias: 'process_vara' },
  { token: 'processo.tribunal', label: 'Tribunal', group: 'Processo', legacyAlias: 'process_tribunal' },
  { token: 'advogado.nome', label: 'Nome do(a) advogado(a)', group: 'Advogado', legacyAlias: 'lawyer_name' },
  { token: 'advogado.oab', label: 'Inscrição OAB (UF + número)', group: 'Advogado', legacyAlias: 'oab_display' },
  { token: 'escritorio.nome', label: 'Nome do escritório', group: 'Escritório', legacyAlias: 'office_name' },
  { token: 'escritorio.endereco', label: 'Endereço profissional', group: 'Escritório', legacyAlias: 'office_address' },
  { token: 'escritorio.telefone', label: 'Telefone / WhatsApp', group: 'Escritório', legacyAlias: 'office_phone' },
  { token: 'financeiro.honorarios', label: 'Valor de honorários vinculados', group: 'Financeiro', legacyAlias: 'financeiro_honorarios' },
  { token: 'data.atual', label: 'Data atual (DD/MM/AAAA)', group: 'Data e Local', legacyAlias: 'today' },
  { token: 'data.extenso', label: 'Data por extenso', group: 'Data e Local', legacyAlias: 'today_extenso' },
  { token: 'cidade', label: 'Cidade de emissão', group: 'Data e Local', legacyAlias: 'city' },
] as const;

let blockSeq = 0;
export function nextStudioBlockId(prefix = 'blk'): string {
  blockSeq = (blockSeq + 1) % 1000000;
  return `${prefix}-${Date.now().toString(36)}-${blockSeq}`;
}

export function plainTextToStudioAst(rawText: string): StudioDocumentAst {
  const parsed = parseRichLegalDocument(rawText);
  const blocks: StudioBlock[] = [];

  for (let i = 0; i < parsed.length; i += 1) {
    const item = parsed[i]!;
    if (item.kind === 'blank') continue;

    if (item.kind === 'heading') {
      blocks.push({
        id: nextStudioBlockId('h'),
        type: 'heading1',
        align: 'center',
        spacingBeforePt: 8,
        spacingAfterPt: 8,
        runs: item.runs.map((r) => ({ text: r.text, bold: true, italic: r.italic })),
      });
      continue;
    }

    if (item.kind === 'quote_4cm') {
      blocks.push({
        id: nextStudioBlockId('q'),
        type: 'quote_4cm',
        align: 'justify',
        lineHeight: 1.25,
        spacingAfterPt: 6,
        indentLeftMm: 40,
        runs: item.runs.map((r) => ({ text: r.text, bold: r.bold, italic: r.italic, fontSizePt: 10 })),
      });
      continue;
    }

    if (item.kind === 'ordered_item') {
      const items: StudioInlineRun[][] = [
        item.runs.map((r) => ({ text: r.text, bold: r.bold, italic: r.italic })),
      ];
      while (i + 1 < parsed.length) {
        const nextItem = parsed[i + 1];
        if (!nextItem || nextItem.kind !== 'ordered_item') break;
        i += 1;
        items.push(nextItem.runs.map((r) => ({ text: r.text, bold: r.bold, italic: r.italic })));
      }
      blocks.push({
        id: nextStudioBlockId('ol'),
        type: 'ordered_list',
        align: 'justify',
        items,
      });
      continue;
    }

    if (item.kind === 'bullet_item') {
      const items: StudioInlineRun[][] = [
        item.runs.map((r) => ({ text: r.text, bold: r.bold, italic: r.italic })),
      ];
      while (i + 1 < parsed.length) {
        const nextItem = parsed[i + 1];
        if (!nextItem || nextItem.kind !== 'bullet_item') break;
        i += 1;
        items.push(nextItem.runs.map((r) => ({ text: r.text, bold: r.bold, italic: r.italic })));
      }
      blocks.push({
        id: nextStudioBlockId('ul'),
        type: 'bullet_list',
        align: 'justify',
        items,
      });
      continue;
    }

    const plainRunsText = item.runs.map((r) => r.text).join('');
    if (/^[-_]{10,}$/.test(plainRunsText.trim())) {
      blocks.push({ id: nextStudioBlockId('div'), type: 'divider', thicknessPt: 0.75 });
      continue;
    }

    blocks.push({
      id: nextStudioBlockId('p'),
      type: 'paragraph',
      align: 'justify',
      lineHeight: 1.4,
      spacingAfterPt: 6,
      runs: item.runs.map((r) => ({ text: r.text, bold: r.bold, italic: r.italic })),
    });
  }

  if (blocks.length === 0) {
    blocks.push({
      id: nextStudioBlockId('p'),
      type: 'paragraph',
      align: 'justify',
      lineHeight: 1.4,
      spacingAfterPt: 6,
      runs: [{ text: '' }],
    });
  }

  return { version: 1, blocks };
}

function serializeRunsToText(runs: StudioInlineRun[]): string {
  return runs
    .map((r) => {
      let chunk = r.text;
      if (r.bold && r.italic) chunk = `**_${chunk}_**`;
      else if (r.bold) chunk = `**${chunk}**`;
      else if (r.italic) chunk = `_${chunk}_`;
      return chunk;
    })
    .join('');
}

export function studioAstToPlainText(ast: StudioDocumentAst): string {
  const out: string[] = [];
  for (const blk of ast.blocks) {
    switch (blk.type) {
      case 'heading1':
      case 'heading2':
      case 'heading3':
        out.push(blk.runs.map((r) => r.text).join('').toUpperCase());
        break;
      case 'quote_4cm':
        out.push(`> ${serializeRunsToText(blk.runs)}`);
        break;
      case 'paragraph':
        out.push(serializeRunsToText(blk.runs));
        break;
      case 'ordered_list':
        blk.items.forEach((runs, idx) => {
          out.push(`${idx + 1}. ${serializeRunsToText(runs)}`);
        });
        break;
      case 'bullet_list':
        blk.items.forEach((runs) => {
          out.push(`- ${serializeRunsToText(runs)}`);
        });
        break;
      case 'table':
        for (const row of blk.table.rows) {
          out.push(row.map((c) => c.text).join(' | '));
        }
        break;
      case 'image':
        out.push(`[IMAGEM: ${blk.caption || blk.assetId}]`);
        break;
      case 'divider':
        out.push('---');
        break;
      case 'page_break':
        out.push('[QUEBRA DE PÁGINA]');
        break;
      case 'signature_block':
        out.push(
          `_____________________________________________\n${blk.signature.signerName}\n${blk.signature.signerRole}${blk.signature.oabOrDoc ? `\n${blk.signature.oabOrDoc}` : ''}`,
        );
        break;
    }
  }
  return out.join('\n\n');
}

function replaceVarsInText(text: string, vars: Record<string, string>, missingSet: Set<string>): string {
  return text.replace(/\{\{\s*([a-zA-Z0-9_.]+)\s*\}\}/g, (_m, key: string) => {
    const val = vars[key];
    if (val !== undefined && val.trim().length > 0) return val;
    missingSet.add(key);
    return `[CAMPO FALTANTE: ${key}]`;
  });
}

export function applyVariablesToStudioAst(
  ast: StudioDocumentAst,
  vars: Record<string, string>,
): { ast: StudioDocumentAst; missingFields: string[]; plainText: string } {
  const missingSet = new Set<string>();
  const resolvedBlocks: StudioBlock[] = ast.blocks.map((blk) => {
    switch (blk.type) {
      case 'heading1':
      case 'heading2':
      case 'heading3':
      case 'paragraph':
      case 'quote_4cm':
        return {
          ...blk,
          runs: blk.runs.map((r) => ({ ...r, text: replaceVarsInText(r.text, vars, missingSet) })),
        };
      case 'ordered_list':
      case 'bullet_list':
        return {
          ...blk,
          items: blk.items.map((runs) =>
            runs.map((r) => ({ ...r, text: replaceVarsInText(r.text, vars, missingSet) })),
          ),
        };
      case 'table':
        return {
          ...blk,
          table: {
            ...blk.table,
            rows: blk.table.rows.map((row) =>
              row.map((cell) => ({ ...cell, text: replaceVarsInText(cell.text, vars, missingSet) })),
            ),
          },
        };
      case 'image':
        return {
          ...blk,
          caption: blk.caption ? replaceVarsInText(blk.caption, vars, missingSet) : undefined,
        };
      case 'signature_block':
        return {
          ...blk,
          signature: {
            ...blk.signature,
            label: replaceVarsInText(blk.signature.label, vars, missingSet),
            signerName: replaceVarsInText(blk.signature.signerName, vars, missingSet),
            signerRole: replaceVarsInText(blk.signature.signerRole, vars, missingSet),
            oabOrDoc: blk.signature.oabOrDoc
              ? replaceVarsInText(blk.signature.oabOrDoc, vars, missingSet)
              : undefined,
          },
        };
      default:
        return blk;
    }
  });

  const resolvedAst: StudioDocumentAst = { version: 1, blocks: resolvedBlocks };
  return {
    ast: resolvedAst,
    missingFields: [...missingSet],
    plainText: studioAstToPlainText(resolvedAst),
  };
}

export function extractVariablesFromStudioAst(ast: StudioDocumentAst): string[] {
  const found = new Set<string>();
  const scan = (txt?: string) => {
    if (!txt) return;
    for (const match of txt.matchAll(/\{\{\s*([a-zA-Z0-9_.]+)\s*\}\}/g)) {
      if (match[1]) found.add(match[1]);
    }
  };
  for (const blk of ast.blocks) {
    if ('runs' in blk) {
      blk.runs.forEach((r) => scan(r.text));
    } else if ('items' in blk) {
      blk.items.forEach((runs) => runs.forEach((r) => scan(r.text)));
    } else if (blk.type === 'table') {
      blk.table.rows.forEach((row) => row.forEach((cell) => scan(cell.text)));
    } else if (blk.type === 'signature_block') {
      scan(blk.signature.label);
      scan(blk.signature.signerName);
      scan(blk.signature.signerRole);
      scan(blk.signature.oabOrDoc);
    } else if (blk.type === 'image') {
      scan(blk.caption);
    }
  }
  return [...found];
}

export function studioAstHasVisualSignature(ast: StudioDocumentAst): boolean {
  return ast.blocks.some(
    (b) => b.type === 'signature_block' && Boolean(b.signature.useVisualSignatureAssetId),
  );
}
