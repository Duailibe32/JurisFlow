import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type Database from 'better-sqlite3-multiple-ciphers';
import fontkit from '@pdf-lib/fontkit';
import Docxtemplater from 'docxtemplater';
import {
  AlignmentType,
  Document,
  Footer,
  Header,
  Packer,
  Paragraph,
  TextRun,
} from 'docx';
import mammoth from 'mammoth';
import { PDFDocument, StandardFonts, rgb, type PDFFont } from 'pdf-lib';
import PizZip from 'pizzip';
import { AppError } from '@shared/errors';
import {
  checkDocumentConsistency,
  extractTemplateVariables,
  renderTemplateText,
} from '@core/templates/engine';
import { parseRichLegalDocument } from '@core/templates/richDocument';
import { formatCpfOrCnpj } from '@core/validators';
import { sha256Hex } from '@security/crypto';
import { assertSafeExportPath, publishNewFile, sanitizeWindowsFilename } from '@security/pathGuard';
import type {
  ConsistencyWarningDto,
  DocumentTemplateDto,
  GeneratedDocumentDto,
} from '@shared/schemas/productivity';
import type { AuditService } from '@services/auditService';
import type { VaultService } from '@services/vaultService';

interface RawTemplateRow {
  id: string;
  name: string;
  category: DocumentTemplateDto['category'];
  kind: 'template' | 'snippet';
  legal_area_code: string;
  description: string;
  body_template: string;
  source_format: 'text' | 'docx';
  source_vault_path: string | null;
  source_sha256: string | null;
  variables_json: string;
  is_system: number;
  is_active: number;
  created_at: string;
  updated_at: string;
}

interface RawGeneratedRow {
  id: string;
  template_id: string | null;
  client_id: string | null;
  case_id: string | null;
  process_id: string | null;
  document_id: string | null;
  title: string;
  output_format: 'docx' | 'pdf';
  missing_fields_json: string;
  warnings_json: string;
  resolved_variables_json: string;
  rendered_preview: string;
  created_at: string;
}

function parseJsonArray<T>(raw: string, fallback: T[]): T[] {
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as T[]) : fallback;
  } catch {
    return fallback;
  }
}

function parseJsonRecord(raw: string): Record<string, string> {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, string>;
    }
    return {};
  } catch {
    return {};
  }
}

function mapTemplateRow(row: RawTemplateRow): DocumentTemplateDto {
  return {
    id: row.id,
    name: row.name,
    category: row.category,
    kind: row.kind,
    legalAreaCode: row.legal_area_code,
    description: row.description,
    bodyTemplate: row.body_template,
    sourceFormat: row.source_format,
    sourceVaultPath: row.source_vault_path,
    variables: parseJsonArray<string>(row.variables_json, []),
    isSystem: row.is_system === 1,
    isActive: row.is_active === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function formatDatePtBrExtenso(date: Date): string {
  const months = [
    'janeiro',
    'fevereiro',
    'março',
    'abril',
    'maio',
    'junho',
    'julho',
    'agosto',
    'setembro',
    'outubro',
    'novembro',
    'dezembro',
  ];
  const day = date.getDate();
  const month = months[date.getMonth()] ?? '';
  const year = date.getFullYear();
  return `${day} de ${month} de ${year}`;
}

function formatCurrencyCentsBrl(cents: number): string {
  if (!cents || cents <= 0) return '';
  return (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function safeJsonText(raw: string): string {
  try {
    const parsed: unknown = JSON.parse(raw);
    return typeof parsed === 'string' ? parsed : '';
  } catch {
    return raw;
  }
}

async function embedFontWithPtBrSupport(
  pdfDoc: PDFDocument,
): Promise<{ font: PDFFont; boldFont: PDFFont; trueType: boolean }> {
  const candidates: Array<[string, string]> = [
    ['C:\\Windows\\Fonts\\arial.ttf', 'C:\\Windows\\Fonts\\arialbd.ttf'],
    ['C:\\Windows\\Fonts\\segoeui.ttf', 'C:\\Windows\\Fonts\\segoeuib.ttf'],
  ];
  for (const [regPath, boldPath] of candidates) {
    if (fs.existsSync(regPath)) {
      try {
        pdfDoc.registerFontkit(fontkit);
        const font = await pdfDoc.embedFont(fs.readFileSync(regPath));
        const boldFont = fs.existsSync(boldPath)
          ? await pdfDoc.embedFont(fs.readFileSync(boldPath))
          : font;
        return { font, boldFont, trueType: true };
      } catch {
        // tenta próxima
      }
    }
  }
  return {
    font: await pdfDoc.embedFont(StandardFonts.Helvetica),
    boldFont: await pdfDoc.embedFont(StandardFonts.HelveticaBold),
    trueType: false,
  };
}

function wrapTextLine(line: string, font: PDFFont, size: number, maxWidth: number): string[] {
  if (!line.trim()) return [''];
  const words = line.split(/\s+/);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (font.widthOfTextAtSize(test, size) <= maxWidth) {
      current = test;
    } else {
      if (current) lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

export class TemplatesService {
  private readonly vault: VaultService;
  private readonly audit: AuditService;

  public constructor(vault: VaultService, audit: AuditService) {
    this.vault = vault;
    this.audit = audit;
  }

  public listTemplates(
    sqlite: Database.Database,
    filters: { kind?: 'template' | 'snippet'; category?: string; search?: string; onlyActive?: boolean } = {},
  ): DocumentTemplateDto[] {
    const rows = sqlite
      .prepare(
        `SELECT * FROM document_templates
         ORDER BY is_system DESC, kind ASC, name COLLATE NOCASE ASC`,
      )
      .all() as RawTemplateRow[];

    const q = filters.search?.trim().toLowerCase() ?? '';
    return rows
      .filter((r) => {
        if (filters.onlyActive !== false && r.is_active !== 1) return false;
        if (filters.kind && r.kind !== filters.kind) return false;
        if (filters.category && filters.category !== 'all' && r.category !== filters.category) {
          return false;
        }
        if (q) {
          const hay = `${r.name} ${r.description} ${r.category} ${r.legal_area_code}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .map(mapTemplateRow);
  }

  public getTemplate(sqlite: Database.Database, id: string): DocumentTemplateDto {
    const row = sqlite
      .prepare('SELECT * FROM document_templates WHERE id = ?')
      .get(id) as RawTemplateRow | undefined;
    if (!row) {
      throw new AppError('NOT_FOUND', 'Modelo de documento não encontrado.');
    }
    return mapTemplateRow(row);
  }

  public createTemplate(
    sqlite: Database.Database,
    userId: string,
    input: {
      name: string;
      category: DocumentTemplateDto['category'];
      kind?: 'template' | 'snippet';
      legalAreaCode?: string;
      description?: string;
      bodyTemplate: string;
    },
  ): DocumentTemplateDto {
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const variables = extractTemplateVariables(input.bodyTemplate);

    sqlite
      .prepare(
        `INSERT INTO document_templates (
          id, name, category, kind, legal_area_code, description, body_template,
          source_format, source_vault_path, source_sha256, variables_json,
          is_system, is_active, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 'text', NULL, NULL, ?, 0, 1, ?, ?)`,
      )
      .run(
        id,
        input.name.trim(),
        input.category,
        input.kind ?? 'template',
        (input.legalAreaCode ?? '').trim(),
        (input.description ?? '').trim(),
        input.bodyTemplate,
        JSON.stringify(variables),
        now,
        now,
      );

    this.audit.append(sqlite, {
      userId,
      action: 'template.create',
      entityType: 'document_template',
      entityId: id,
      summary: { message: `Modelo criado: ${input.name.trim()}` },
    });

    return this.getTemplate(sqlite, id);
  }

  public updateTemplate(
    sqlite: Database.Database,
    userId: string,
    input: {
      id: string;
      name?: string;
      category?: DocumentTemplateDto['category'];
      legalAreaCode?: string;
      description?: string;
      bodyTemplate?: string;
      isActive?: boolean;
    },
  ): DocumentTemplateDto {
    const existing = this.getTemplate(sqlite, input.id);
    const now = new Date().toISOString();
    const nextBody = input.bodyTemplate ?? existing.bodyTemplate;
    const variables = extractTemplateVariables(nextBody);

    sqlite
      .prepare(
        `UPDATE document_templates
         SET name = ?, category = ?, legal_area_code = ?, description = ?,
             body_template = ?, variables_json = ?, is_active = ?, updated_at = ?
         WHERE id = ?`,
      )
      .run(
        input.name?.trim() ?? existing.name,
        input.category ?? existing.category,
        input.legalAreaCode?.trim() ?? existing.legalAreaCode,
        input.description?.trim() ?? existing.description,
        nextBody,
        JSON.stringify(variables),
        input.isActive !== undefined ? (input.isActive ? 1 : 0) : existing.isActive ? 1 : 0,
        now,
        existing.id,
      );

    this.audit.append(sqlite, {
      userId,
      action: 'template.update',
      entityType: 'document_template',
      entityId: existing.id,
      summary: { message: `Modelo atualizado: ${input.name?.trim() ?? existing.name}` },
    });

    return this.getTemplate(sqlite, existing.id);
  }

  /**
   * Importa um arquivo .docx real, valida marcações {{variavel}} e armazena cifrado no cofre.
   */
  public async importDocxTemplate(
    sqlite: Database.Database,
    vaultRootPath: string,
    dek: Buffer,
    userId: string,
    input: {
      filePath: string;
      name?: string;
      category?: DocumentTemplateDto['category'];
      legalAreaCode?: string;
      description?: string;
    },
  ): Promise<DocumentTemplateDto> {
    if (!fs.existsSync(input.filePath)) {
      throw new AppError('NOT_FOUND', 'Arquivo .docx não encontrado.');
    }
    const stat = fs.statSync(input.filePath);
    if (!stat.isFile() || stat.size <= 0 || stat.size > 25 * 1024 * 1024) {
      throw new AppError('VALIDATION_ERROR', 'Arquivo .docx inválido ou excede 25 MB.');
    }
    const buf = fs.readFileSync(input.filePath);
    const info = this.vault.validateFileBuffer(path.basename(input.filePath), buf);
    if (info.extension !== '.docx') {
      throw new AppError('VALIDATION_ERROR', 'Apenas arquivos .docx podem ser importados como modelos DOCX.');
    }

    // Valida estrutura XML/ZIP do DOCX e extrai texto base
    const zip = new PizZip(buf);
    new Docxtemplater(zip, {
      paragraphLoop: true,
      linebreaks: true,
      delimiters: { start: '{{', end: '}}' },
    });

    const extracted = await mammoth.extractRawText({ buffer: buf });
    const bodyText = extracted.value.trim();
    if (!bodyText) {
      throw new AppError('VALIDATION_ERROR', 'O arquivo .docx não possui texto legível.');
    }

    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const sourceVaultPath = this.vault.storeOriginal(vaultRootPath, dek, buf, `tpl-${id}`, info.sha256);
    const variables = extractTemplateVariables(bodyText);
    const templateName =
      input.name?.trim() || path.basename(input.filePath, path.extname(input.filePath));

    sqlite
      .prepare(
        `INSERT INTO document_templates (
          id, name, category, kind, legal_area_code, description, body_template,
          source_format, source_vault_path, source_sha256, variables_json,
          is_system, is_active, created_at, updated_at
        ) VALUES (?, ?, ?, 'template', ?, ?, ?, 'docx', ?, ?, ?, 0, 1, ?, ?)`,
      )
      .run(
        id,
        templateName,
        input.category ?? 'peticao',
        (input.legalAreaCode ?? '').trim(),
        (input.description ?? 'Modelo importado de arquivo .docx').trim(),
        bodyText,
        sourceVaultPath,
        info.sha256,
        JSON.stringify(variables),
        now,
        now,
      );

    this.audit.append(sqlite, {
      userId,
      action: 'template.import_docx',
      entityType: 'document_template',
      entityId: id,
      summary: {
        message: `Modelo DOCX importado: ${templateName} (${variables.length} variáveis)`,
      },
    });

    return this.getTemplate(sqlite, id);
  }

  public resolveContextVariables(
    sqlite: Database.Database,
    params: {
      clientId?: string | null;
      caseId?: string | null;
      processId?: string | null;
      customVariables?: Record<string, string>;
    },
  ): {
    variables: Record<string, string>;
    clientName: string | undefined;
    clientCpfCnpj: string | undefined;
    processNumber: string | undefined;
  } {
    const vars: Record<string, string> = {};
    const now = new Date();
    vars.today_date = now.toLocaleDateString('pt-BR');
    vars.today = vars.today_date;
    vars['data.atual'] = vars.today_date;
    vars.today_extenso = formatDatePtBrExtenso(now);
    vars['data.extenso'] = vars.today_extenso;

    const office = sqlite
      .prepare('SELECT * FROM office_settings WHERE id = ?')
      .get('default-office') as
      | {
          lawyer_name: string;
          oab_number: string;
          oab_uf: string;
          office_name: string;
          address_json: string;
          phone: string;
          whatsapp: string;
          email: string;
          doc_header_text: string;
          doc_footer_text: string;
        }
      | undefined;

    if (office) {
      const officeAddress = safeJsonText(office.address_json);
      vars.lawyer_name = office.lawyer_name;
      vars.oab_number = office.oab_number;
      vars.oab_uf = office.oab_uf;
      vars.office_name = office.office_name;
      vars.office_address = officeAddress;
      vars.office_phone = office.whatsapp || office.phone;
      vars.office_email = office.email;
      vars.doc_header = office.doc_header_text;
      vars.doc_footer = office.doc_footer_text;
      const cityGuess = officeAddress.split(',').pop()?.split('-')[0]?.trim();
      if (cityGuess) {
        vars.city = cityGuess;
      }
    }

    let effectiveClientId = params.clientId ?? null;
    let effectiveCaseId = params.caseId ?? null;
    let processNumber: string | undefined;

    if (params.processId) {
      const proc = sqlite
        .prepare('SELECT * FROM processes WHERE id = ? AND deleted_at IS NULL')
        .get(params.processId) as
        | {
            id: string;
            case_id: string;
            cnj_number: string;
            admin_number: string;
            court_or_organ: string;
            comarca: string;
            vara_or_unit: string;
            cause_value_cents: number;
          }
        | undefined;
      if (proc) {
        effectiveCaseId = effectiveCaseId ?? proc.case_id;
        processNumber = proc.cnj_number || proc.admin_number || undefined;
        vars.process_number = proc.cnj_number || proc.admin_number;
        vars.court = proc.court_or_organ;
        vars.court_unit = proc.vara_or_unit || proc.comarca;
        if (proc.comarca) {
          vars.city = proc.comarca;
        }
        if (proc.cause_value_cents > 0) {
          vars.claim_value = formatCurrencyCentsBrl(proc.cause_value_cents);
        }
      }
    }

    if (effectiveCaseId) {
      const lc = sqlite
        .prepare(
          `SELECT lc.*, la.name AS legal_area_name
           FROM legal_cases lc
           LEFT JOIN legal_areas la ON la.id = lc.legal_area_id
           WHERE lc.id = ? AND lc.deleted_at IS NULL`,
        )
        .get(effectiveCaseId) as
        | {
            id: string;
            client_id: string;
            title: string;
            facts_summary: string;
            estimated_value_cents: number;
            legal_area_name: string | null;
          }
        | undefined;

      if (lc) {
        effectiveClientId = effectiveClientId ?? lc.client_id;
        vars.case_title = lc.title;
        if (lc.legal_area_name) vars.legal_area_name = lc.legal_area_name;
        if (lc.facts_summary) vars.facts_summary = lc.facts_summary;
        if (!vars.claim_value && lc.estimated_value_cents > 0) {
          vars.claim_value = formatCurrencyCentsBrl(lc.estimated_value_cents);
        }

        const adverse = sqlite
          .prepare(
            `SELECT name FROM case_parties
             WHERE case_id = ? AND role_in_case IN ('adverse', 'defendant')
             ORDER BY created_at ASC LIMIT 1`,
          )
          .get(lc.id) as { name: string } | undefined;
        if (adverse) {
          vars.opposing_party = adverse.name;
        }
      }
    }

    let clientName: string | undefined;
    let clientCpfCnpj: string | undefined;

    if (effectiveClientId) {
      const cli = sqlite
        .prepare('SELECT * FROM clients WHERE id = ? AND deleted_at IS NULL')
        .get(effectiveClientId) as
        | {
            id: string;
            full_name: string;
            cpf_cnpj_normalized: string | null;
            rg: string;
            nationality: string;
            marital_status: string;
            profession: string;
            address_json: string;
          }
        | undefined;

      if (cli) {
        clientName = cli.full_name;
        const formattedCpf = cli.cpf_cnpj_normalized
          ? formatCpfOrCnpj(cli.cpf_cnpj_normalized)
          : '';
        clientCpfCnpj = formattedCpf || undefined;
        vars.client_name = cli.full_name;
        vars.client_cpf_cnpj = formattedCpf;
        vars.client_rg = cli.rg;
        vars.client_nationality = cli.nationality;
        vars.client_marital_status = cli.marital_status;
        vars.client_profession = cli.profession;
        vars.client_address = safeJsonText(cli.address_json);

        const contacts = sqlite
          .prepare(
            'SELECT contact_type, value FROM client_contacts WHERE client_id = ? ORDER BY is_primary DESC',
          )
          .all(cli.id) as Array<{ contact_type: string; value: string }>;
        vars.client_phone =
          contacts.find((c) => c.contact_type === 'whatsapp' || c.contact_type === 'phone')?.value ??
          '';
        vars.client_email = contacts.find((c) => c.contact_type === 'email')?.value ?? '';
      }
    }

    if (params.customVariables) {
      for (const [key, value] of Object.entries(params.customVariables)) {
        if (value.trim().length > 0) {
          vars[key] = value.trim();
        }
      }
    }

    // Aliases com notação de ponto (ex.: {{cliente.nome}}, {{processo.cnj}})
    const assignAlias = (dotKey: string, snakeKey: string) => {
      const val = vars[snakeKey];
      if (val && !vars[dotKey]) {
        vars[dotKey] = val;
      }
    };
    assignAlias('cliente.nome', 'client_name');
    assignAlias('cliente.cpf', 'client_cpf_cnpj');
    assignAlias('cliente.cpf_cnpj', 'client_cpf_cnpj');
    assignAlias('cliente.rg', 'client_rg');
    assignAlias('cliente.nacionalidade', 'client_nationality');
    assignAlias('cliente.estado_civil', 'client_marital_status');
    assignAlias('cliente.profissao', 'client_profession');
    assignAlias('cliente.endereco', 'client_address');
    assignAlias('cliente.telefone', 'client_phone');
    assignAlias('cliente.email', 'client_email');
    assignAlias('processo.numero', 'process_number');
    assignAlias('processo.cnj', 'process_number');
    assignAlias('processo.tribunal', 'court');
    assignAlias('processo.vara', 'court_unit');
    assignAlias('cidade', 'city');
    assignAlias('caso.titulo', 'case_title');
    assignAlias('caso.area', 'legal_area_name');
    assignAlias('caso.valor_causa', 'claim_value');
    assignAlias('caso.parte_contraria', 'opposing_party');
    assignAlias('escritorio.nome', 'office_name');
    assignAlias('escritorio.endereco', 'office_address');
    assignAlias('escritorio.telefone', 'office_phone');
    assignAlias('escritorio.email', 'office_email');
    assignAlias('advogado.nome', 'lawyer_name');
    if (vars.oab_number && !vars['advogado.oab']) {
      vars['advogado.oab'] = `OAB/${vars.oab_uf ?? ''} ${vars.oab_number}`.trim();
    }
    assignAlias('data.extenso', 'current_date_extenso');

    return {
      variables: vars,
      clientName,
      clientCpfCnpj,
      processNumber,
    };
  }

  public checkConsistency(
    sqlite: Database.Database,
    input: {
      bodyText: string;
      missingFields?: string[];
      clientId?: string | null;
      processId?: string | null;
    },
  ): ConsistencyWarningDto[] {
    const ctx = this.resolveContextVariables(sqlite, {
      clientId: input.clientId,
      processId: input.processId,
    });
    return checkDocumentConsistency({
      bodyText: input.bodyText,
      missingFields: input.missingFields,
      expectedClientName: ctx.clientName,
      expectedCpfCnpj: ctx.clientCpfCnpj,
      expectedProcessNumber: ctx.processNumber,
    });
  }

  public previewGeneration(
    sqlite: Database.Database,
    input: {
      templateId: string;
      clientId?: string | null;
      caseId?: string | null;
      processId?: string | null;
      customVariables?: Record<string, string>;
    },
  ): {
    renderedText: string;
    missingFields: string[];
    warnings: ConsistencyWarningDto[];
    resolvedVariables: Record<string, string>;
  } {
    const tpl = this.getTemplate(sqlite, input.templateId);
    const ctx = this.resolveContextVariables(sqlite, input);
    const rendered = renderTemplateText(tpl.bodyTemplate, ctx.variables);
    const warnings = checkDocumentConsistency({
      bodyText: rendered.renderedText,
      missingFields: rendered.missingFields,
      expectedClientName: ctx.clientName,
      expectedCpfCnpj: ctx.clientCpfCnpj,
      expectedProcessNumber: ctx.processNumber,
    });

    return {
      renderedText: rendered.renderedText,
      missingFields: rendered.missingFields,
      warnings,
      resolvedVariables: rendered.resolvedVariables,
    };
  }

  public async generateDocument(
    sqlite: Database.Database,
    vaultRootPath: string,
    dek: Buffer,
    userId: string,
    input: {
      templateId: string;
      clientId?: string | null;
      caseId?: string | null;
      processId?: string | null;
      title?: string;
      outputFormat: 'docx' | 'pdf';
      customVariables?: Record<string, string>;
      overrideBodyText?: string;
      exportToPath?: string;
      includeLetterhead?: boolean;
    },
  ): Promise<GeneratedDocumentDto> {
    const tpl = this.getTemplate(sqlite, input.templateId);
    const ctx = this.resolveContextVariables(sqlite, input);
    const baseTemplateText = input.overrideBodyText ?? tpl.bodyTemplate;
    const rendered = renderTemplateText(baseTemplateText, ctx.variables);
    const includeLetterhead = input.includeLetterhead ?? true;
    const warnings = checkDocumentConsistency({
      bodyText: rendered.renderedText,
      missingFields: rendered.missingFields,
      expectedClientName: ctx.clientName,
      expectedCpfCnpj: ctx.clientCpfCnpj,
      expectedProcessNumber: ctx.processNumber,
    });

    const title = (input.title?.trim() || `${tpl.name}${ctx.clientName ? ` — ${ctx.clientName}` : ''}`).slice(
      0,
      200,
    );

    const officeHeaderLabel =
      ctx.variables.doc_header ||
      [ctx.variables.office_name, ctx.variables.lawyer_name ? `${ctx.variables.lawyer_name}${ctx.variables.oab_number ? ` (OAB/${ctx.variables.oab_uf ?? ''} ${ctx.variables.oab_number})` : ''}` : '']
        .filter(Boolean)
        .join(' • ');
    const officeFooterLabel =
      ctx.variables.doc_footer ||
      [ctx.variables.office_address, ctx.variables.office_phone, ctx.variables.office_email]
        .filter(Boolean)
        .join(' • ');

    let outputBuffer: Buffer;
    let ext: '.docx' | '.pdf';
    let mimeType: string;

    if (input.outputFormat === 'docx') {
      ext = '.docx';
      mimeType = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
      if (tpl.sourceFormat === 'docx' && tpl.sourceVaultPath && !input.overrideBodyText) {
        const shaRow = sqlite
          .prepare('SELECT source_sha256 FROM document_templates WHERE id = ?')
          .get(tpl.id) as { source_sha256: string | null } | undefined;
        const rawTemplateBuf = this.vault.readDecrypted(
          vaultRootPath,
          dek,
          tpl.sourceVaultPath,
          shaRow?.source_sha256 ?? undefined,
        );
        const zip = new PizZip(rawTemplateBuf);
        const doc = new Docxtemplater(zip, {
          paragraphLoop: true,
          linebreaks: true,
          delimiters: { start: '{{', end: '}}' },
          nullGetter: (part: { value?: string }) =>
            `[CAMPO FALTANTE: ${part.value ?? 'campo'}]`,
        });
        doc.render(rendered.resolvedVariables);
        outputBuffer = doc.getZip().generate({ type: 'nodebuffer', compression: 'DEFLATE' });
      } else {
        const richBlocks = parseRichLegalDocument(rendered.renderedText);
        const paragraphs = richBlocks.map((block) => {
          if (block.kind === 'blank') {
            return new Paragraph({ spacing: { after: 120 }, children: [] });
          }
          if (block.kind === 'heading') {
            return new Paragraph({
              alignment: AlignmentType.CENTER,
              spacing: { before: 160, after: 140 },
              children: block.runs.map(
                (r) =>
                  new TextRun({
                    text: r.text,
                    font: 'Calibri',
                    size: 26,
                    bold: true,
                    italics: r.italic,
                  }),
              ),
            });
          }
          if (block.kind === 'quote_4cm') {
            return new Paragraph({
              alignment: AlignmentType.JUSTIFIED,
              indent: { left: 2268 }, // 4 cm em twips (4 * 567)
              spacing: { after: 120, line: 276 },
              children: block.runs.map(
                (r) =>
                  new TextRun({
                    text: r.text,
                    font: 'Calibri',
                    size: 20, // 10 pt conforme padrão forense/ABNT
                    bold: r.bold,
                    italics: r.italic,
                  }),
              ),
            });
          }
          if (block.kind === 'ordered_item' || block.kind === 'bullet_item') {
            const prefix = block.kind === 'ordered_item' ? `${block.marker} ` : '• ';
            return new Paragraph({
              alignment: AlignmentType.JUSTIFIED,
              indent: { left: 720, hanging: 360 },
              spacing: { after: 100 },
              children: [
                new TextRun({ text: prefix, font: 'Calibri', size: 24, bold: true }),
                ...block.runs.map(
                  (r) =>
                    new TextRun({
                      text: r.text,
                      font: 'Calibri',
                      size: 24,
                      bold: r.bold,
                      italics: r.italic,
                    }),
                ),
              ],
            });
          }
          return new Paragraph({
            alignment: AlignmentType.JUSTIFIED,
            spacing: { after: 120, line: 300 },
            children: block.runs.map(
              (r) =>
                new TextRun({
                  text: r.text,
                  font: 'Calibri',
                  size: 24,
                  bold: r.bold,
                  italics: r.italic,
                }),
            ),
          });
        });

        const doc = new Document({
          sections: [
            {
              headers:
                includeLetterhead && officeHeaderLabel
                  ? {
                      default: new Header({
                        children: [
                          new Paragraph({
                            alignment: AlignmentType.CENTER,
                            children: [
                              new TextRun({
                                text: officeHeaderLabel,
                                font: 'Calibri',
                                size: 18,
                                bold: true,
                                color: '14263D',
                              }),
                            ],
                          }),
                        ],
                      }),
                    }
                  : undefined,
              footers:
                includeLetterhead && officeFooterLabel
                  ? {
                      default: new Footer({
                        children: [
                          new Paragraph({
                            alignment: AlignmentType.CENTER,
                            children: [
                              new TextRun({
                                text: officeFooterLabel,
                                font: 'Calibri',
                                size: 16,
                                color: '555555',
                              }),
                            ],
                          }),
                        ],
                      }),
                    }
                  : undefined,
              children: paragraphs,
            },
          ],
        });
        outputBuffer = await Packer.toBuffer(doc);
      }
    } else {
      ext = '.pdf';
      mimeType = 'application/pdf';
      const pdfDoc = await PDFDocument.create();
      const { font, boldFont, trueType } = await embedFontWithPtBrSupport(pdfDoc);
      const safeText = trueType
        ? rendered.renderedText
        : rendered.renderedText.normalize('NFD').replace(/[\u0300-\u036f]/g, '');

      const richBlocks = parseRichLegalDocument(safeText);
      const pageW = 595.28;
      const pageH = 841.89;
      const marginX = 56;
      const topY = includeLetterhead && officeHeaderLabel ? pageH - 82 : pageH - 56;
      const bottomY = includeLetterhead && officeFooterLabel ? 64 : 48;

      let page = pdfDoc.addPage([pageW, pageH]);
      let cursorY = topY;

      for (const block of richBlocks) {
        if (block.kind === 'blank') {
          cursorY -= 12;
          continue;
        }
        const isQuote = block.kind === 'quote_4cm';
        const isHeading = block.kind === 'heading';
        const isList = block.kind === 'ordered_item' || block.kind === 'bullet_item';
        const leftX = isQuote ? marginX + 113.4 : isList ? marginX + 24 : marginX; // 4 cm = 113.386 pt
        const fontSize = isQuote ? 9.5 : isHeading ? 12.5 : 11;
        const lineHeight = isQuote ? 13 : isHeading ? 18 : 16;
        const maxWidth = pageW - leftX - marginX;
        const plainLine =
          block.kind === 'ordered_item'
            ? `${block.marker} ${block.runs.map((r) => r.text).join('')}`
            : block.kind === 'bullet_item'
              ? `• ${block.runs.map((r) => r.text).join('')}`
              : block.runs.map((r) => r.text).join('');
        const useBold = isHeading || block.runs.some((r) => r.bold && r.text === plainLine);
        const activeFont = useBold ? boldFont : font;

        const wrapped = wrapTextLine(plainLine, activeFont, fontSize, maxWidth);
        for (const piece of wrapped) {
          if (cursorY < bottomY) {
            page = pdfDoc.addPage([pageW, pageH]);
            cursorY = topY;
          }
          if (piece.length > 0) {
            page.drawText(piece, {
              x: leftX,
              y: cursorY,
              size: fontSize,
              font: activeFont,
              color: rgb(0.08, 0.15, 0.24),
            });
          }
          cursorY -= lineHeight;
        }
        cursorY -= isHeading ? 6 : 4;
      }

      if (includeLetterhead && (officeHeaderLabel || officeFooterLabel)) {
        const cleanHeader = trueType
          ? officeHeaderLabel
          : officeHeaderLabel.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
        const cleanFooter = trueType
          ? officeFooterLabel
          : officeFooterLabel.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
        for (const pg of pdfDoc.getPages()) {
          if (cleanHeader) {
            pg.drawText(cleanHeader.slice(0, 95), {
              x: marginX,
              y: pageH - 42,
              size: 8.5,
              font: boldFont,
              color: rgb(0.08, 0.15, 0.24),
            });
            pg.drawLine({
              start: { x: marginX, y: pageH - 48 },
              end: { x: pageW - marginX, y: pageH - 48 },
              thickness: 0.6,
              color: rgb(0.84, 0.71, 0.48),
            });
          }
          if (cleanFooter) {
            pg.drawLine({
              start: { x: marginX, y: 42 },
              end: { x: pageW - marginX, y: 42 },
              thickness: 0.5,
              color: rgb(0.82, 0.85, 0.89),
            });
            pg.drawText(cleanFooter.slice(0, 105), {
              x: marginX,
              y: 28,
              size: 7.5,
              font,
              color: rgb(0.38, 0.42, 0.48),
            });
          }
        }
      }
      outputBuffer = Buffer.from(await pdfDoc.save());
    }

    const safeFileName = sanitizeWindowsFilename(`${title}${ext}`);
    const sha256 = sha256Hex(outputBuffer);
    const documentId = crypto.randomUUID();
    const versionId = crypto.randomUUID();
    const generatedId = crypto.randomUUID();
    const now = new Date().toISOString();

    const vaultRelPath = this.vault.storeOriginal(
      vaultRootPath,
      dek,
      outputBuffer,
      documentId,
      sha256,
    );

    let legalAreaId: string | null = null;
    if (input.caseId) {
      const cRow = sqlite
        .prepare('SELECT legal_area_id FROM legal_cases WHERE id = ?')
        .get(input.caseId) as { legal_area_id: string } | undefined;
      legalAreaId = cRow?.legal_area_id ?? null;
    }

    const tx = sqlite.transaction(() => {
      sqlite
        .prepare(
          `INSERT INTO documents (
            id, import_batch_id, original_filename, mime_type, extension, byte_size, sha256,
            vault_original_relpath, is_encrypted, has_digital_signature, has_searchable_text,
            page_count, status, created_at, updated_at, deleted_at
          ) VALUES (?, NULL, ?, ?, ?, ?, ?, ?, 1, 0, 1, 1, 'stored', ?, ?, NULL)`,
        )
        .run(
          documentId,
          safeFileName,
          mimeType,
          ext,
          outputBuffer.length,
          sha256,
          vaultRelPath,
          now,
          now,
        );

      sqlite
        .prepare(
          `INSERT INTO document_versions (
            id, document_id, version_number, version_kind, vault_relpath, sha256,
            byte_size, preserves_signature, notes, created_by, created_at
          ) VALUES (?, ?, 1, 'generated', ?, ?, ?, 0, ?, ?, ?)`,
        )
        .run(
          versionId,
          documentId,
          vaultRelPath,
          sha256,
          outputBuffer.length,
          `Gerado a partir do modelo "${tpl.name}"`,
          userId,
          now,
        );

      sqlite
        .prepare(
          `INSERT INTO ocr_results (
            id, document_id, engine, language, full_text, pages_json, avg_confidence, processing_ms, created_at
          ) VALUES (?, ?, 'template_generator', 'por', ?, '[]', 100, 0, ?)`,
        )
        .run(crypto.randomUUID(), documentId, rendered.renderedText, now);

      if (input.clientId) {
        const subfolder = tpl.category === 'peticao' || tpl.category === 'requerimento' ? '02' : '01';
        sqlite
          .prepare(
            `INSERT INTO document_links (
              id, document_id, client_id, case_id, process_id, legal_area_id,
              subfolder_code, standardized_name, is_primary, linked_by, created_at, deleted_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, NULL)`,
          )
          .run(
            crypto.randomUUID(),
            documentId,
            input.clientId,
            input.caseId ?? null,
            input.processId ?? null,
            legalAreaId,
            subfolder,
            safeFileName,
            userId,
            now,
          );
      }

      sqlite
        .prepare(
          `INSERT INTO generated_documents (
            id, template_id, client_id, case_id, process_id, document_id, title, output_format,
            missing_fields_json, warnings_json, resolved_variables_json, rendered_preview,
            created_by_user_id, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          generatedId,
          tpl.id,
          input.clientId ?? null,
          input.caseId ?? null,
          input.processId ?? null,
          documentId,
          title,
          input.outputFormat,
          JSON.stringify(rendered.missingFields),
          JSON.stringify(warnings),
          JSON.stringify(rendered.resolvedVariables),
          rendered.renderedText,
          userId,
          now,
        );

      this.audit.append(sqlite, {
        userId,
        action: 'document.generate_from_template',
        entityType: 'generated_document',
        entityId: generatedId,
        summary: { message: `Documento ${input.outputFormat.toUpperCase()} gerado: ${title}` },
      });
    });

    tx();

    let exportedPath: string | null = null;
    if (input.exportToPath) {
      const resolvedTarget = assertSafeExportPath(input.exportToPath, [vaultRootPath]);
      try {
        publishNewFile(resolvedTarget, outputBuffer, [vaultRootPath]);
      } catch (err) {
        if ((err as NodeJS.ErrnoException)?.code === 'EEXIST') {
          throw new AppError(
            'CONFLICT',
            'Já existe um arquivo no destino selecionado. Escolha outro nome para evitar sobrescrita.',
          );
        }
        throw err;
      }
      exportedPath = resolvedTarget;
    }

    return {
      id: generatedId,
      templateId: tpl.id,
      clientId: input.clientId ?? null,
      caseId: input.caseId ?? null,
      processId: input.processId ?? null,
      documentId,
      title,
      outputFormat: input.outputFormat,
      missingFields: rendered.missingFields,
      warnings,
      resolvedVariables: rendered.resolvedVariables,
      renderedPreview: rendered.renderedText,
      exportedPath,
      createdAt: now,
    };
  }

  public listGeneratedDocuments(
    sqlite: Database.Database,
    filters: { clientId?: string; caseId?: string } = {},
  ): GeneratedDocumentDto[] {
    const rows = sqlite
      .prepare('SELECT * FROM generated_documents ORDER BY created_at DESC LIMIT 100')
      .all() as RawGeneratedRow[];

    return rows
      .filter((r) => {
        if (filters.clientId && r.client_id !== filters.clientId) return false;
        if (filters.caseId && r.case_id !== filters.caseId) return false;
        return true;
      })
      .map((r) => ({
        id: r.id,
        templateId: r.template_id,
        clientId: r.client_id,
        caseId: r.case_id,
        processId: r.process_id,
        documentId: r.document_id,
        title: r.title,
        outputFormat: r.output_format,
        missingFields: parseJsonArray<string>(r.missing_fields_json, []),
        warnings: parseJsonArray<ConsistencyWarningDto>(r.warnings_json, []),
        resolvedVariables: parseJsonRecord(r.resolved_variables_json),
        renderedPreview: r.rendered_preview,
        exportedPath: null,
        createdAt: r.created_at,
      }));
  }
}
