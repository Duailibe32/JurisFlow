import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type Database from 'better-sqlite3-multiple-ciphers';
import mammoth from 'mammoth';
import { PDFDocument } from 'pdf-lib';
import { AppError } from '@shared/errors';
import { extractTemplateVariables } from '@core/templates/engine';
import { formatCnj } from '@core/validators';
import { parseDocxLetterhead } from '@core/templates/docxLetterheadParser';
import { detectLetterheadMargins } from '@services/letterheadMarginDetector';
import {
  exportStudioDocx,
  exportStudioPdf,
  type StudioExportAssetBinary,
} from '@core/templates/studioExporter';
import { sha256Hex } from '@security/crypto';
import { assertSafeExportPath, publishNewFile, sanitizeWindowsFilename } from '@security/pathGuard';
import {
  MAX_STUDIO_DOC_BYTES,
  MAX_STUDIO_IMAGE_BYTES,
  readBoundedFile,
  sanitizeImageOrSvgBuffer,
  validateSafeDocxBuffer,
  validateSafePdfBuffer,
} from '@security/studioAssetGuard';
import type { LetterheadElement } from '@shared/templates/letterheadModel';
import {
  applyVariablesToStudioAst,
  DEFAULT_STUDIO_PAGE_CONFIG,
  plainTextToStudioAst,
  studioAstHasVisualSignature,
  studioAstToPlainText,
  type StudioDocumentAst,
  type StudioPageConfig,
} from '@shared/templates/studioDocument';
import {
  getReviewFieldDef,
  isRequiredReviewField,
  validateReviewValue,
  type ReviewRecordTarget,
} from '@shared/templates/reviewFields';
import type { DocumentTemplateDto, TemplateCategory } from '@shared/schemas/productivity';
import type {
  DocumentDraftDto,
  DocumentKitDto,
  DocumentTemplateVersionDto,
  LetterheadTemplateDto,
  StudioAssetDto,
  StudioAssetKind,
  StudioBatchGenerateResultDto,
  StudioBatchPreviewDto,
  VisualIdentityDto,
} from '@shared/schemas/studio';
import type { AuditService } from '@services/auditService';
import type { VaultService } from '@services/vaultService';
import type { TemplatesService } from './templatesService';

function parseJsonObject<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    const parsed: unknown = JSON.parse(raw);
    return (parsed ?? fallback) as T;
  } catch {
    return fallback;
  }
}

function safePublishNewExport(targetPath: string, data: Buffer, vaultRootPath: string): string {
  const safePath = assertSafeExportPath(targetPath, [vaultRootPath]);
  try {
    publishNewFile(safePath, data, [vaultRootPath]);
    return safePath;
  } catch (err) {
    if ((err as NodeJS.ErrnoException)?.code === 'EEXIST') {
      throw new AppError(
        'CONFLICT',
        'Já existe um arquivo no caminho de exportação escolhido. Escolha outro nome para evitar sobrescrita.',
      );
    }
    throw err;
  }
}

function precheckExportDestination(targetPath: string | undefined, vaultRootPath: string): void {
  if (!targetPath) return;
  const safePath = assertSafeExportPath(targetPath, [vaultRootPath]);
  if (fs.existsSync(safePath)) {
    throw new AppError(
      'CONFLICT',
      'Já existe um arquivo no caminho de exportação escolhido. Escolha outro nome para evitar sobrescrita.',
    );
  }
}

function mapAssetRow(row: Record<string, unknown>): StudioAssetDto {
  return {
    id: String(row.id),
    assetKind: String(row.asset_kind) as StudioAssetKind,
    name: String(row.name),
    originalFilename: String(row.original_filename),
    mimeType: String(row.mime_type),
    extension: String(row.extension),
    byteSize: Number(row.byte_size),
    sha256: String(row.sha256),
    widthPx: row.width_px === null ? null : Number(row.width_px),
    heightPx: row.height_px === null ? null : Number(row.height_px),
    tags: parseJsonObject<string[]>(String(row.tags_json ?? '[]'), []),
    isArchived: Number(row.is_archived ?? 0) === 1,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function mapIdentityRow(row: Record<string, unknown>): VisualIdentityDto {
  return {
    id: String(row.id),
    name: String(row.name),
    isDefault: Number(row.is_default ?? 0) === 1,
    officeName: String(row.office_name ?? ''),
    lawyerName: String(row.lawyer_name ?? ''),
    oabDisplay: String(row.oab_display ?? ''),
    cpfCnpj: String(row.cpf_cnpj ?? ''),
    address: String(row.address ?? ''),
    phone: String(row.phone ?? ''),
    whatsapp: String(row.whatsapp ?? ''),
    email: String(row.email ?? ''),
    website: String(row.website ?? ''),
    socialLinks: parseJsonObject<Record<string, string>>(String(row.social_links_json ?? '{}'), {}),
    primaryColor: String(row.primary_color ?? '#14263D'),
    secondaryColor: String(row.secondary_color ?? '#D7B57A'),
    accentColor: String(row.accent_color ?? '#1E3A5F'),
    textColor: String(row.text_color ?? '#1E293B'),
    fontFamily: String(row.font_family ?? 'Calibri'),
    headerText: String(row.header_text ?? ''),
    footerText: String(row.footer_text ?? ''),
    institutionalNote: String(row.institutional_note ?? ''),
    primaryLogoAssetId: (row.primary_logo_asset_id as string | null) ?? null,
    secondaryLogoAssetId: (row.secondary_logo_asset_id as string | null) ?? null,
    transparentLogoAssetId: (row.transparent_logo_asset_id as string | null) ?? null,
    watermarkAssetId: (row.watermark_asset_id as string | null) ?? null,
    signatureAssetId: (row.signature_asset_id as string | null) ?? null,
    initialAssetId: (row.initial_asset_id as string | null) ?? null,
    defaultLetterheadId: (row.default_letterhead_id as string | null) ?? null,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function mapLetterheadRow(row: Record<string, unknown>): LetterheadTemplateDto {
  return {
    id: String(row.id),
    name: String(row.name),
    styleKey: String(row.style_key ?? 'custom'),
    description: String(row.description ?? ''),
    isSystem: Number(row.is_system ?? 0) === 1,
    isDefault: Number(row.is_default ?? 0) === 1,
    defaultForCategory: (row.default_for_category as TemplateCategory | null) ?? null,
    pageSize: 'A4',
    margins: parseJsonObject(String(row.margins_json ?? '{}'), {
      topMm: 28,
      rightMm: 22,
      bottomMm: 24,
      leftMm: 25,
    }),
    headerFirstPageOnly: Number(row.header_first_page_only ?? 0) === 1,
    differentContinuationHeader: Number(row.different_continuation_header ?? 0) === 1,
    showPageNumbers: Number(row.show_page_numbers ?? 1) === 1,
    backgroundAssetId: (row.background_asset_id as string | null) ?? null,
    backgroundOpacity: Number(row.background_opacity ?? 1),
    backgroundFit: String(row.background_fit ?? 'cover') as 'cover' | 'contain' | 'header_only',
    sourceAssetId: (row.source_asset_id as string | null) ?? null,
    sourceFormat: String(row.source_format ?? 'canvas') as LetterheadTemplateDto['sourceFormat'],
    elements: parseJsonObject<LetterheadElement[]>(String(row.elements_json ?? '[]'), []),
    continuationElements: parseJsonObject<LetterheadElement[]>(
      String(row.continuation_elements_json ?? '[]'),
      [],
    ),
    footerElements: parseJsonObject<LetterheadElement[]>(String(row.footer_elements_json ?? '[]'), []),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function mapDraftRow(row: Record<string, unknown>): DocumentDraftDto {
  return {
    id: String(row.id),
    templateId: (row.template_id as string | null) ?? null,
    title: String(row.title),
    clientId: (row.client_id as string | null) ?? null,
    caseId: (row.case_id as string | null) ?? null,
    processId: (row.process_id as string | null) ?? null,
    visualIdentityId: (row.visual_identity_id as string | null) ?? null,
    letterheadId: (row.letterhead_id as string | null) ?? null,
    bodyText: String(row.body_text ?? ''),
    richContentJson: (row.rich_content_json as string | null) ?? null,
    pageConfigJson: (row.page_config_json as string | null) ?? null,
    customVariables: parseJsonObject<Record<string, string>>(String(row.custom_variables_json ?? '{}'), {}),
    signatureAuthorized: Number(row.signature_authorized ?? 0) === 1,
    updatedBy: (row.updated_by as string | null) ?? null,
    updatedAt: String(row.updated_at),
  };
}

function mapKitRow(row: Record<string, unknown>): DocumentKitDto {
  return {
    id: String(row.id),
    name: String(row.name),
    description: String(row.description ?? ''),
    category: String(row.category ?? 'atendimento'),
    templateIds: parseJsonObject<string[]>(String(row.template_ids_json ?? '[]'), []),
    defaultLetterheadId: (row.default_letterhead_id as string | null) ?? null,
    defaultVisualIdentityId: (row.default_visual_identity_id as string | null) ?? null,
    isSystem: Number(row.is_system ?? 0) === 1,
    isActive: Number(row.is_active ?? 1) === 1,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function safeJsonText(raw: string): string {
  try {
    const parsed: unknown = JSON.parse(raw);
    return typeof parsed === 'string' ? parsed : '';
  } catch {
    return raw;
  }
}

export class DocumentStudioService {
  private readonly vault: VaultService;
  private readonly audit: AuditService;
  private readonly templates: TemplatesService;

  public constructor(vault: VaultService, audit: AuditService, templates: TemplatesService) {
    this.vault = vault;
    this.audit = audit;
    this.templates = templates;
  }

  // ===========================================================================
  // 1. Identidade Visual do Escritório
  // ===========================================================================

  public listVisualIdentities(sqlite: Database.Database): VisualIdentityDto[] {
    const rows = sqlite
      .prepare('SELECT * FROM visual_identities ORDER BY is_default DESC, name COLLATE NOCASE ASC')
      .all() as Array<Record<string, unknown>>;

    if (rows.length === 0) {
      this.bootstrapDefaultIdentityFromOfficeSettings(sqlite);
      const refreshed = sqlite
        .prepare('SELECT * FROM visual_identities ORDER BY is_default DESC, name COLLATE NOCASE ASC')
        .all() as Array<Record<string, unknown>>;
      return refreshed.map(mapIdentityRow);
    }
    return rows.map(mapIdentityRow);
  }

  private bootstrapDefaultIdentityFromOfficeSettings(sqlite: Database.Database): void {
    const office = sqlite
      .prepare('SELECT * FROM office_settings WHERE id = ?')
      .get('default-office') as
      | {
          office_name: string;
          lawyer_name: string;
          oab_number: string;
          oab_uf: string;
          address_json: string;
          phone: string;
          whatsapp: string;
          email: string;
          doc_header_text: string;
          doc_footer_text: string;
        }
      | undefined;
    if (!office) return;
    const now = new Date().toISOString();
    const oab = office.oab_number ? `OAB/${office.oab_uf || ''} ${office.oab_number}`.trim() : '';
    sqlite
      .prepare(
        `INSERT OR IGNORE INTO visual_identities (
          id, name, is_default, office_name, lawyer_name, oab_display, cpf_cnpj, address,
          phone, whatsapp, email, website, social_links_json, primary_color, secondary_color,
          accent_color, text_color, font_family, header_text, footer_text, institutional_note,
          default_letterhead_id, created_at, updated_at
        ) VALUES (?, ?, 1, ?, ?, ?, '', ?, ?, ?, ?, '', '{}', '#14263D', '#D7B57A', '#1E3A5F', '#1E293B', 'Calibri', ?, ?, '', 'lh-sys-minimalista', ?, ?)`,
      )
      .run(
        'vi-default-office',
        office.office_name || 'Identidade Principal do Escritório',
        office.office_name ?? '',
        office.lawyer_name ?? '',
        oab,
        safeJsonText(office.address_json ?? '""'),
        office.phone ?? '',
        office.whatsapp ?? '',
        office.email ?? '',
        office.doc_header_text ?? '',
        office.doc_footer_text ?? '',
        now,
        now,
      );
  }

  public getVisualIdentity(sqlite: Database.Database, id: string): VisualIdentityDto {
    const row = sqlite
      .prepare('SELECT * FROM visual_identities WHERE id = ?')
      .get(id) as Record<string, unknown> | undefined;
    if (!row) {
      throw new AppError('NOT_FOUND', 'Identidade visual não encontrada.');
    }
    return mapIdentityRow(row);
  }

  public getEffectiveVisualIdentity(
    sqlite: Database.Database,
    identityId?: string | null,
  ): VisualIdentityDto | null {
    if (identityId) {
      const row = sqlite
        .prepare('SELECT * FROM visual_identities WHERE id = ?')
        .get(identityId) as Record<string, unknown> | undefined;
      if (row) return mapIdentityRow(row);
    }
    const list = this.listVisualIdentities(sqlite);
    return list.find((i) => i.isDefault) ?? list[0] ?? null;
  }

  public saveVisualIdentity(
    sqlite: Database.Database,
    userId: string,
    input: {
      id?: string;
      name: string;
      isDefault?: boolean;
      officeName?: string;
      lawyerName?: string;
      oabDisplay?: string;
      cpfCnpj?: string;
      address?: string;
      phone?: string;
      whatsapp?: string;
      email?: string;
      website?: string;
      socialLinks?: Record<string, string>;
      primaryColor?: string;
      secondaryColor?: string;
      accentColor?: string;
      textColor?: string;
      fontFamily?: string;
      headerText?: string;
      footerText?: string;
      institutionalNote?: string;
      primaryLogoAssetId?: string | null;
      secondaryLogoAssetId?: string | null;
      transparentLogoAssetId?: string | null;
      watermarkAssetId?: string | null;
      signatureAssetId?: string | null;
      initialAssetId?: string | null;
      defaultLetterheadId?: string | null;
    },
  ): VisualIdentityDto {
    const now = new Date().toISOString();
    const isNew = !input.id;
    const id = input.id ?? crypto.randomUUID();
    const tx = sqlite.transaction(() => {
      if (isNew) {
        const countRow = sqlite
          .prepare('SELECT COUNT(*) AS total FROM visual_identities')
          .get() as { total: number };
        if (countRow.total === 0) {
          this.bootstrapDefaultIdentityFromOfficeSettings(sqlite);
        }
      }
      if (input.isDefault) {
        sqlite.prepare('UPDATE visual_identities SET is_default = 0').run();
      }
      if (isNew) {
        sqlite
          .prepare(
            `INSERT INTO visual_identities (
              id, name, is_default, office_name, lawyer_name, oab_display, cpf_cnpj, address,
              phone, whatsapp, email, website, social_links_json, primary_color, secondary_color,
              accent_color, text_color, font_family, header_text, footer_text, institutional_note,
              primary_logo_asset_id, secondary_logo_asset_id, transparent_logo_asset_id,
              watermark_asset_id, signature_asset_id, initial_asset_id, default_letterhead_id,
              created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          )
          .run(
            id,
            input.name,
            input.isDefault ? 1 : 0,
            input.officeName ?? '',
            input.lawyerName ?? '',
            input.oabDisplay ?? '',
            input.cpfCnpj ?? '',
            input.address ?? '',
            input.phone ?? '',
            input.whatsapp ?? '',
            input.email ?? '',
            input.website ?? '',
            JSON.stringify(input.socialLinks ?? {}),
            input.primaryColor ?? '#14263D',
            input.secondaryColor ?? '#D7B57A',
            input.accentColor ?? '#1E3A5F',
            input.textColor ?? '#1E293B',
            input.fontFamily ?? 'Calibri',
            input.headerText ?? '',
            input.footerText ?? '',
            input.institutionalNote ?? '',
            input.primaryLogoAssetId ?? null,
            input.secondaryLogoAssetId ?? null,
            input.transparentLogoAssetId ?? null,
            input.watermarkAssetId ?? null,
            input.signatureAssetId ?? null,
            input.initialAssetId ?? null,
            input.defaultLetterheadId ?? null,
            now,
            now,
          );
      } else {
        const existing = sqlite
          .prepare('SELECT id FROM visual_identities WHERE id = ?')
          .get(id) as { id: string } | undefined;
        if (!existing) throw new AppError('NOT_FOUND', 'Identidade visual não encontrada.');
        sqlite
          .prepare(
            `UPDATE visual_identities SET
              name = ?, is_default = ?, office_name = ?, lawyer_name = ?, oab_display = ?,
              cpf_cnpj = ?, address = ?, phone = ?, whatsapp = ?, email = ?, website = ?,
              social_links_json = ?, primary_color = ?, secondary_color = ?, accent_color = ?,
              text_color = ?, font_family = ?, header_text = ?, footer_text = ?,
              institutional_note = ?, primary_logo_asset_id = ?, secondary_logo_asset_id = ?,
              transparent_logo_asset_id = ?, watermark_asset_id = ?, signature_asset_id = ?,
              initial_asset_id = ?, default_letterhead_id = ?, updated_at = ?
            WHERE id = ?`,
          )
          .run(
            input.name,
            input.isDefault ? 1 : 0,
            input.officeName ?? '',
            input.lawyerName ?? '',
            input.oabDisplay ?? '',
            input.cpfCnpj ?? '',
            input.address ?? '',
            input.phone ?? '',
            input.whatsapp ?? '',
            input.email ?? '',
            input.website ?? '',
            JSON.stringify(input.socialLinks ?? {}),
            input.primaryColor ?? '#14263D',
            input.secondaryColor ?? '#D7B57A',
            input.accentColor ?? '#1E3A5F',
            input.textColor ?? '#1E293B',
            input.fontFamily ?? 'Calibri',
            input.headerText ?? '',
            input.footerText ?? '',
            input.institutionalNote ?? '',
            input.primaryLogoAssetId ?? null,
            input.secondaryLogoAssetId ?? null,
            input.transparentLogoAssetId ?? null,
            input.watermarkAssetId ?? null,
            input.signatureAssetId ?? null,
            input.initialAssetId ?? null,
            input.defaultLetterheadId ?? null,
            now,
            id,
          );
      }
      this.audit.append(sqlite, {
        userId,
        action: isNew ? 'studio.identity.create' : 'studio.identity.update',
        entityType: 'visual_identity',
        entityId: id,
        summary: { message: `Identidade visual salva: ${input.name}` },
      });
    });
    tx();
    return this.getVisualIdentity(sqlite, id);
  }

  public setDefaultVisualIdentity(
    sqlite: Database.Database,
    userId: string,
    id: string,
  ): VisualIdentityDto {
    const identity = this.getVisualIdentity(sqlite, id);
    const now = new Date().toISOString();
    sqlite.transaction(() => {
      sqlite.prepare('UPDATE visual_identities SET is_default = 0').run();
      sqlite
        .prepare('UPDATE visual_identities SET is_default = 1, updated_at = ? WHERE id = ?')
        .run(now, id);
      this.audit.append(sqlite, {
        userId,
        action: 'studio.identity.set_default',
        entityType: 'visual_identity',
        entityId: id,
        summary: { message: `Identidade visual padrão alterada para "${identity.name}"` },
      });
    })();
    return this.getVisualIdentity(sqlite, id);
  }

  public deleteVisualIdentity(sqlite: Database.Database, userId: string, id: string): boolean {
    const existing = this.getVisualIdentity(sqlite, id);
    const total = sqlite.prepare('SELECT COUNT(*) AS total FROM visual_identities').get() as {
      total: number;
    };
    if (total.total <= 1) {
      throw new AppError(
        'VALIDATION_ERROR',
        'É necessário manter pelo menos uma identidade visual cadastrada.',
      );
    }
    sqlite.transaction(() => {
      sqlite.prepare('DELETE FROM visual_identities WHERE id = ?').run(id);
      if (existing.isDefault) {
        const first = sqlite
          .prepare('SELECT id FROM visual_identities ORDER BY updated_at DESC LIMIT 1')
          .get() as { id: string } | undefined;
        if (first) {
          sqlite.prepare('UPDATE visual_identities SET is_default = 1 WHERE id = ?').run(first.id);
        }
      }
      this.audit.append(sqlite, {
        userId,
        action: 'studio.identity.delete',
        entityType: 'visual_identity',
        entityId: id,
        summary: { message: `Identidade visual removida: ${existing.name} (documentos já gerados preservados)` },
      });
    })();
    return true;
  }

  // ===========================================================================
  // 2. Galeria Local de Ativos Criptografados (studio_assets)
  // ===========================================================================

  public async importStudioAsset(
    sqlite: Database.Database,
    vaultRootPath: string,
    dek: Buffer,
    userId: string,
    input: {
      filePath: string;
      assetKind: StudioAssetKind;
      name?: string;
      tags?: string[];
      replaceAssetId?: string;
    },
  ): Promise<StudioAssetDto> {
    const ext = path.extname(input.filePath).toLowerCase();
    const maxBytes = ext === '.pdf' || ext === '.docx' ? MAX_STUDIO_DOC_BYTES : MAX_STUDIO_IMAGE_BYTES;
    const rawBuffer = readBoundedFile(input.filePath, maxBytes, 'Arquivo de ativo visual');
    const baseName = path.basename(input.filePath);
    const assetName = (input.name?.trim() || path.basename(input.filePath, ext)).slice(0, 160);
    const now = new Date().toISOString();

    let finalBuffer: Buffer;
    let mimeType: string;
    let finalExt: string;
    let widthPx: number | null = null;
    let heightPx: number | null = null;

    if (ext === '.pdf') {
      await validateSafePdfBuffer(rawBuffer);
      finalBuffer = rawBuffer;
      mimeType = 'application/pdf';
      finalExt = '.pdf';
    } else if (ext === '.docx') {
      validateSafeDocxBuffer(rawBuffer, baseName);
      finalBuffer = rawBuffer;
      mimeType = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
      finalExt = '.docx';
    } else {
      const sanitized = await sanitizeImageOrSvgBuffer(rawBuffer, ext);
      finalBuffer = sanitized.buffer;
      mimeType = sanitized.mimeType;
      finalExt = sanitized.extension;
      widthPx = sanitized.widthPx;
      heightPx = sanitized.heightPx;
    }

    const id = input.replaceAssetId ?? crypto.randomUUID();
    const sha256 = sha256Hex(finalBuffer);
    const vaultRelPath = this.vault.storeStudioAsset(
      vaultRootPath,
      dek,
      finalBuffer,
      input.assetKind,
      id,
    );

    if (input.replaceAssetId) {
      const exists = sqlite
        .prepare('SELECT id FROM studio_assets WHERE id = ?')
        .get(input.replaceAssetId) as { id: string } | undefined;
      if (!exists) throw new AppError('NOT_FOUND', 'Ativo original não encontrado para substituição.');
      sqlite
        .prepare(
          `UPDATE studio_assets SET
            name = ?, original_filename = ?, mime_type = ?, extension = ?, byte_size = ?,
            sha256 = ?, vault_relpath = ?, width_px = ?, height_px = ?, tags_json = ?, updated_at = ?
           WHERE id = ?`,
        )
        .run(
          assetName,
          sanitizeWindowsFilename(baseName),
          mimeType,
          finalExt,
          finalBuffer.length,
          sha256,
          vaultRelPath,
          widthPx,
          heightPx,
          JSON.stringify(input.tags ?? []),
          now,
          id,
        );
    } else {
      sqlite
        .prepare(
          `INSERT INTO studio_assets (
            id, asset_kind, name, original_filename, mime_type, extension, byte_size,
            sha256, vault_relpath, width_px, height_px, tags_json, is_archived, created_by,
            created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?)`,
        )
        .run(
          id,
          input.assetKind,
          assetName,
          sanitizeWindowsFilename(baseName),
          mimeType,
          finalExt,
          finalBuffer.length,
          sha256,
          vaultRelPath,
          widthPx,
          heightPx,
          JSON.stringify(input.tags ?? []),
          userId,
          now,
          now,
        );
    }

    this.audit.append(sqlite, {
      userId,
      action: input.replaceAssetId ? 'studio.asset.replace' : 'studio.asset.import',
      entityType: 'studio_asset',
      entityId: id,
      summary: { message: `Ativo visual armazenado no cofre: ${assetName} (${input.assetKind})` },
    });

    const saved = sqlite
      .prepare('SELECT * FROM studio_assets WHERE id = ?')
      .get(id) as Record<string, unknown>;
    return mapAssetRow(saved);
  }

  public listStudioAssets(
    sqlite: Database.Database,
    filters: { assetKind?: string; search?: string; includeArchived?: boolean } = {},
  ): StudioAssetDto[] {
    const rows = sqlite
      .prepare('SELECT * FROM studio_assets ORDER BY updated_at DESC')
      .all() as Array<Record<string, unknown>>;
    const q = filters.search?.trim().toLowerCase() ?? '';
    return rows
      .filter((r) => {
        if (!filters.includeArchived && Number(r.is_archived ?? 0) === 1) return false;
        if (filters.assetKind && filters.assetKind !== 'all' && r.asset_kind !== filters.assetKind) {
          return false;
        }
        if (q) {
          const hay = `${String(r.name)} ${String(r.original_filename)} ${String(r.tags_json)}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .map(mapAssetRow);
  }

  public getStudioAssetDataUrl(
    sqlite: Database.Database,
    vaultRootPath: string,
    dek: Buffer,
    assetId: string,
  ): { dataUrl: string; mimeType: string } {
    const row = sqlite
      .prepare('SELECT * FROM studio_assets WHERE id = ?')
      .get(assetId) as { vault_relpath: string; sha256: string; mime_type: string } | undefined;
    if (!row) throw new AppError('NOT_FOUND', 'Ativo visual não encontrado.');
    const buf = this.vault.readDecrypted(vaultRootPath, dek, row.vault_relpath, row.sha256);
    try {
      const dataUrl = `data:${row.mime_type};base64,${buf.toString('base64')}`;
      return { dataUrl, mimeType: row.mime_type };
    } finally {
      buf.fill(0);
    }
  }

  public archiveStudioAsset(
    sqlite: Database.Database,
    userId: string,
    assetId: string,
    archived = true,
  ): boolean {
    const res = sqlite
      .prepare('UPDATE studio_assets SET is_archived = ?, updated_at = ? WHERE id = ?')
      .run(archived ? 1 : 0, new Date().toISOString(), assetId);
    if (res.changes === 0) throw new AppError('NOT_FOUND', 'Ativo visual não encontrado.');
    this.audit.append(sqlite, {
      userId,
      action: archived ? 'studio.asset.archive' : 'studio.asset.restore',
      entityType: 'studio_asset',
      entityId: assetId,
      summary: { message: `Ativo visual ${archived ? 'arquivado' : 'reativado'}.` },
    });
    return true;
  }

  /**
   * Gera um PDF a partir de um documento já montado (ex.: memória de cálculo), aplicando a identidade
   * visual e o papel timbrado padrão do escritório (ou o informado). Não grava nada no cofre; a
   * assinatura visual nunca é incluída por este caminho.
   */
  public async renderAstToPdf(
    sqlite: Database.Database,
    vaultRootPath: string,
    dek: Buffer,
    input: { title: string; ast: StudioDocumentAst; letterheadId?: string | null; clientId?: string | null; caseId?: string | null; processId?: string | null },
  ): Promise<Buffer> {
    const { variables, visualIdentity } = this.buildStudioVariables(sqlite, {
      clientId: input.clientId ?? undefined,
      caseId: input.caseId ?? undefined,
      processId: input.processId ?? undefined,
    });
    const letterhead = this.resolveLetterheadForGeneration(sqlite, input.letterheadId ?? null, null, visualIdentity);
    const pageConfig: StudioPageConfig = {
      ...DEFAULT_STUDIO_PAGE_CONFIG,
      fontFamily: visualIdentity?.fontFamily || 'Calibri',
      fontSizePt: 9.5,
      lineHeight: 1.25,
      marginsMm: { top: 28, right: 14, bottom: 22, left: 16 },
      headerText: visualIdentity?.headerText || '',
      footerText: visualIdentity?.footerText || '',
    };
    const assetsById = this.loadAssetBinaryMap(
      sqlite,
      vaultRootPath,
      dek,
      this.collectRequiredAssetIds(input.ast, letterhead, visualIdentity),
    );
    return exportStudioPdf(
      {
        title: input.title,
        ast: input.ast,
        pageConfig,
        letterhead,
        visualIdentity,
        resolvedVariables: variables,
        authorizeVisualSignature: false,
        assetsById,
      },
      'pdf',
    );
  }

  private loadAssetBinaryMap(
    sqlite: Database.Database,
    vaultRootPath: string,
    dek: Buffer,
    assetIds: Array<string | null | undefined>,
  ): Map<string, StudioExportAssetBinary> {
    const unique = [...new Set(assetIds.filter((x): x is string => Boolean(x)))];
    const map = new Map<string, StudioExportAssetBinary>();
    for (const id of unique) {
      const row = sqlite
        .prepare('SELECT vault_relpath, sha256, mime_type, extension FROM studio_assets WHERE id = ?')
        .get(id) as
        | { vault_relpath: string; sha256: string; mime_type: string; extension: string }
        | undefined;
      if (!row) continue;
      const buf = this.vault.readDecrypted(vaultRootPath, dek, row.vault_relpath, row.sha256);
      map.set(id, { buffer: buf, mimeType: row.mime_type, extension: row.extension });
    }
    return map;
  }

  // ===========================================================================
  // 3. Papéis Timbrados Editáveis e Importação
  // ===========================================================================

  public listLetterheads(sqlite: Database.Database): LetterheadTemplateDto[] {
    const rows = sqlite
      .prepare(
        'SELECT * FROM letterhead_templates ORDER BY is_default DESC, is_system DESC, name COLLATE NOCASE ASC',
      )
      .all() as Array<Record<string, unknown>>;
    return rows.map(mapLetterheadRow);
  }

  public getLetterhead(sqlite: Database.Database, id: string): LetterheadTemplateDto {
    const row = sqlite
      .prepare('SELECT * FROM letterhead_templates WHERE id = ?')
      .get(id) as Record<string, unknown> | undefined;
    if (!row) throw new AppError('NOT_FOUND', 'Papel timbrado não encontrado.');
    return mapLetterheadRow(row);
  }

  public saveLetterhead(
    sqlite: Database.Database,
    userId: string,
    input: {
      id?: string;
      name: string;
      styleKey?: string;
      description?: string;
      isDefault?: boolean;
      defaultForCategory?: TemplateCategory | null;
      margins?: { topMm: number; rightMm: number; bottomMm: number; leftMm: number };
      headerFirstPageOnly?: boolean;
      differentContinuationHeader?: boolean;
      showPageNumbers?: boolean;
      backgroundAssetId?: string | null;
      backgroundOpacity?: number;
      backgroundFit?: 'cover' | 'contain' | 'header_only';
      elements: LetterheadElement[];
      continuationElements?: LetterheadElement[];
      footerElements?: LetterheadElement[];
    },
  ): LetterheadTemplateDto {
    const now = new Date().toISOString();
    const isNew = !input.id;
    const id = input.id ?? crypto.randomUUID();
    const margins = input.margins ?? { topMm: 28, rightMm: 22, bottomMm: 24, leftMm: 25 };

    sqlite.transaction(() => {
      if (input.isDefault) {
        sqlite.prepare('UPDATE letterhead_templates SET is_default = 0').run();
      }
      if (input.defaultForCategory) {
        sqlite
          .prepare(
            'UPDATE letterhead_templates SET default_for_category = NULL WHERE default_for_category = ? AND id != ?',
          )
          .run(input.defaultForCategory, id);
      }

      if (isNew) {
        sqlite
          .prepare(
            `INSERT INTO letterhead_templates (
              id, name, style_key, description, is_system, is_default, default_for_category,
              page_size, margins_json, header_first_page_only, different_continuation_header,
              show_page_numbers, background_asset_id, background_opacity, background_fit,
              source_asset_id, source_format, elements_json, continuation_elements_json,
              footer_elements_json, created_at, updated_at
            ) VALUES (?, ?, ?, ?, 0, ?, ?, 'A4', ?, ?, ?, ?, ?, ?, ?, NULL, 'canvas', ?, ?, ?, ?, ?)`,
          )
          .run(
            id,
            input.name,
            input.styleKey ?? 'custom',
            input.description ?? '',
            input.isDefault ? 1 : 0,
            input.defaultForCategory ?? null,
            JSON.stringify(margins),
            input.headerFirstPageOnly ? 1 : 0,
            input.differentContinuationHeader ? 1 : 0,
            input.showPageNumbers ?? true ? 1 : 0,
            input.backgroundAssetId ?? null,
            input.backgroundOpacity ?? 1,
            input.backgroundFit ?? 'cover',
            JSON.stringify(input.elements),
            JSON.stringify(input.continuationElements ?? []),
            JSON.stringify(input.footerElements ?? []),
            now,
            now,
          );
      } else {
        const res = sqlite
          .prepare(
            `UPDATE letterhead_templates SET
              name = ?, style_key = ?, description = ?, is_default = ?, default_for_category = ?,
              margins_json = ?, header_first_page_only = ?, different_continuation_header = ?,
              show_page_numbers = ?, background_asset_id = ?, background_opacity = ?,
              background_fit = ?, elements_json = ?, continuation_elements_json = ?,
              footer_elements_json = ?, updated_at = ?
            WHERE id = ?`,
          )
          .run(
            input.name,
            input.styleKey ?? 'custom',
            input.description ?? '',
            input.isDefault ? 1 : 0,
            input.defaultForCategory ?? null,
            JSON.stringify(margins),
            input.headerFirstPageOnly ? 1 : 0,
            input.differentContinuationHeader ? 1 : 0,
            input.showPageNumbers ?? true ? 1 : 0,
            input.backgroundAssetId ?? null,
            input.backgroundOpacity ?? 1,
            input.backgroundFit ?? 'cover',
            JSON.stringify(input.elements),
            JSON.stringify(input.continuationElements ?? []),
            JSON.stringify(input.footerElements ?? []),
            now,
            id,
          );
        if (res.changes === 0) throw new AppError('NOT_FOUND', 'Papel timbrado não encontrado.');
      }

      this.audit.append(sqlite, {
        userId,
        action: isNew ? 'studio.letterhead.create' : 'studio.letterhead.update',
        entityType: 'letterhead_template',
        entityId: id,
        summary: { message: `Papel timbrado salvo: ${input.name}` },
      });
    })();

    return this.getLetterhead(sqlite, id);
  }

  public duplicateLetterhead(
    sqlite: Database.Database,
    userId: string,
    id: string,
  ): LetterheadTemplateDto {
    const src = this.getLetterhead(sqlite, id);
    return this.saveLetterhead(sqlite, userId, {
      name: `${src.name} (Cópia)`,
      styleKey: src.styleKey,
      description: src.description,
      isDefault: false,
      defaultForCategory: null,
      margins: src.margins,
      headerFirstPageOnly: src.headerFirstPageOnly,
      differentContinuationHeader: src.differentContinuationHeader,
      showPageNumbers: src.showPageNumbers,
      backgroundAssetId: src.backgroundAssetId,
      backgroundOpacity: src.backgroundOpacity,
      backgroundFit: src.backgroundFit,
      elements: src.elements,
      continuationElements: src.continuationElements,
      footerElements: src.footerElements,
    });
  }

  public deleteLetterhead(sqlite: Database.Database, userId: string, id: string): boolean {
    const existing = this.getLetterhead(sqlite, id);
    if (existing.isSystem) {
      throw new AppError(
        'VALIDATION_ERROR',
        'Modelos nativos de papel timbrado não podem ser excluídos — duplique para personalizar.',
      );
    }
    sqlite.prepare('DELETE FROM letterhead_templates WHERE id = ?').run(id);
    this.audit.append(sqlite, {
      userId,
      action: 'studio.letterhead.delete',
      entityType: 'letterhead_template',
      entityId: id,
      summary: { message: `Papel timbrado excluído: ${existing.name}` },
    });
    return true;
  }

  /** Importa as imagens de cabeçalho/rodapé de um DOCX como ativos e cria os elementos posicionados. */
  private async importDocxLetterheadImages(
    sqlite: Database.Database,
    vaultRootPath: string,
    dek: Buffer,
    userId: string,
    zip: ReturnType<typeof validateSafeDocxBuffer>,
    images: ReturnType<typeof parseDocxLetterhead>['images'],
    letterheadId: string,
    baseName: string,
  ): Promise<Array<{ part: 'header' | 'footer'; element: LetterheadElement }>> {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jurisflow-lh-'));
    const assetByZipPath = new Map<string, string>();
    const out: Array<{ part: 'header' | 'footer'; element: LetterheadElement }> = [];
    try {
      let idx = 0;
      for (const img of images.slice(0, 12)) {
        idx += 1;
        let assetId = assetByZipPath.get(img.zipPath);
        if (!assetId) {
          const bytes = zip.file(img.zipPath)?.asNodeBuffer();
          if (!bytes || bytes.length === 0 || bytes.length > MAX_STUDIO_IMAGE_BYTES) continue;
          const tmpFile = path.join(tmpDir, `img-${idx}${img.extension === '.jpeg' ? '.jpg' : img.extension}`);
          fs.writeFileSync(tmpFile, bytes);
          try {
            const asset = await this.importStudioAsset(sqlite, vaultRootPath, dek, userId, {
              filePath: tmpFile,
              assetKind: img.isWatermark ? 'watermark' : 'image',
              name: `${baseName} (${img.isWatermark ? "marca d'água" : img.part === 'header' ? 'cabeçalho' : 'rodapé'} ${idx})`,
            });
            assetId = asset.id;
            assetByZipPath.set(img.zipPath, assetId);
          } catch {
            continue; // imagem corrompida ou bloqueada pela sanitização: ignora só ela
          }
        }
        out.push({
          part: img.part,
          element: {
            id: `${letterheadId}-docx-img-${idx}`,
            type: img.isWatermark ? 'watermark' : 'image',
            label: img.isWatermark
              ? "Marca d'água do Word"
              : img.part === 'header'
                ? 'Imagem do cabeçalho (Word)'
                : 'Imagem do rodapé (Word)',
            xMm: img.xMm,
            yMm: img.yMm,
            widthMm: img.widthMm,
            heightMm: img.heightMm,
            zIndex: img.isWatermark ? 0 : 1,
            locked: false,
            opacity: 1,
            assetId,
          },
        });
      }
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
    return out;
  }

  public async importCustomLetterhead(
    sqlite: Database.Database,
    vaultRootPath: string,
    dek: Buffer,
    userId: string,
    input: {
      filePath: string;
      name?: string;
      backgroundOpacity?: number;
      backgroundFit?: 'cover' | 'contain' | 'header_only';
      margins?: { topMm: number; rightMm: number; bottomMm: number; leftMm: number };
    },
  ): Promise<LetterheadTemplateDto> {
    if (!fs.existsSync(input.filePath)) {
      throw new AppError('NOT_FOUND', 'Arquivo de papel timbrado não encontrado.');
    }
    const ext = path.extname(input.filePath).toLowerCase();
    const baseName = input.name?.trim() || path.basename(input.filePath, ext);
    const margins = input.margins ?? { topMm: 32, rightMm: 22, bottomMm: 24, leftMm: 24 };
    const id = crypto.randomUUID();
    const now = new Date().toISOString();

    if (ext === '.docx') {
      const rawBuf = readBoundedFile(input.filePath, MAX_STUDIO_DOC_BYTES, 'Papel timbrado DOCX');
      const zip = validateSafeDocxBuffer(rawBuf, path.basename(input.filePath));
      const asset = await this.importStudioAsset(sqlite, vaultRootPath, dek, userId, {
        filePath: input.filePath,
        assetKind: 'letterhead_source',
        name: `${baseName} (Original DOCX)`,
      });

      // Timbrado feito no Word normalmente usa imagens no cabeçalho/rodapé: importa cada uma
      // como ativo e posiciona no mesmo lugar da página.
      const layout = parseDocxLetterhead(zip);
      if (layout.images.length > 0) {
        const imageElements = await this.importDocxLetterheadImages(
          sqlite,
          vaultRootPath,
          dek,
          userId,
          zip,
          layout.images,
          id,
          baseName,
        );
        const headerEls = imageElements.filter((e) => e.part === 'header').map((e) => e.element);
        const footerEls = imageElements.filter((e) => e.part === 'footer').map((e) => e.element);
        if (headerEls.length + footerEls.length > 0) {
          const docxMargins = input.margins ?? layout.margins;
          sqlite
            .prepare(
              `INSERT INTO letterhead_templates (
                id, name, style_key, description, is_system, is_default, default_for_category,
                page_size, margins_json, header_first_page_only, different_continuation_header,
                show_page_numbers, background_asset_id, background_opacity, background_fit,
                source_asset_id, source_format, elements_json, continuation_elements_json,
                footer_elements_json, created_at, updated_at
              ) VALUES (?, ?, 'imported_docx', 'Papel timbrado importado do Word: imagens do cabeçalho, rodapé e marca d''água nas mesmas posições do original (preservado no cofre).', 0, 0, NULL, 'A4', ?, 0, 0, 0, NULL, ?, ?, ?, 'docx', ?, '[]', ?, ?, ?)`,
            )
            .run(
              id,
              baseName,
              JSON.stringify(docxMargins),
              input.backgroundOpacity ?? 1,
              input.backgroundFit ?? 'cover',
              asset.id,
              JSON.stringify(headerEls),
              JSON.stringify(footerEls),
              now,
              now,
            );
          return this.getLetterhead(sqlite, id);
        }
      }

      const extracted = await mammoth.extractRawText({ buffer: rawBuf });
      const lines = extracted.value
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);
      const headerLine = layout.headerText || lines[0] || '{{escritorio.nome}}';
      const footerLine =
        layout.footerText ||
        (lines.length > 1 ? lines[lines.length - 1]! : '{{escritorio.endereco}} • {{escritorio.telefone}}');

      const elements: LetterheadElement[] = [
        {
          id: `${id}-docx-hdr`,
          type: 'text',
          label: 'Cabeçalho extraído do DOCX',
          xMm: 22,
          yMm: 12,
          widthMm: 166,
          heightMm: 10,
          zIndex: 2,
          locked: false,
          opacity: 1,
          color: '#14263D',
          fontFamily: 'Calibri',
          fontSizePt: 11,
          fontWeight: 'bold',
          align: 'center',
          text: headerLine,
        },
        {
          id: `${id}-docx-rule`,
          type: 'line',
          label: 'Linha divisória',
          xMm: 22,
          yMm: 24,
          widthMm: 166,
          heightMm: 0.6,
          zIndex: 2,
          locked: false,
          opacity: 1,
          strokeColor: '#D7B57A',
          strokeWidthPt: 0.8,
        },
      ];
      const footerElements: LetterheadElement[] = [
        {
          id: `${id}-docx-ftr`,
          type: 'contact_block',
          label: 'Rodapé extraído do DOCX',
          xMm: 22,
          yMm: 278,
          widthMm: 166,
          heightMm: 8,
          zIndex: 2,
          locked: false,
          opacity: 1,
          color: '#475569',
          fontFamily: 'Calibri',
          fontSizePt: 8,
          align: 'center',
          text: footerLine,
        },
      ];

      sqlite
        .prepare(
          `INSERT INTO letterhead_templates (
            id, name, style_key, description, is_system, is_default, default_for_category,
            page_size, margins_json, header_first_page_only, different_continuation_header,
            show_page_numbers, background_asset_id, background_opacity, background_fit,
            source_asset_id, source_format, elements_json, continuation_elements_json,
            footer_elements_json, created_at, updated_at
          ) VALUES (?, ?, 'imported_docx', 'Papel timbrado importado de DOCX com original preservado no cofre.', 0, 0, NULL, 'A4', ?, 0, 0, 1, NULL, ?, ?, ?, 'docx', ?, '[]', ?, ?, ?)`,
        )
        .run(
          id,
          baseName,
          JSON.stringify(input.margins ?? layout.margins),
          input.backgroundOpacity ?? 1,
          input.backgroundFit ?? 'cover',
          asset.id,
          JSON.stringify(elements),
          JSON.stringify(footerElements),
          now,
          now,
        );
      return this.getLetterhead(sqlite, id);
    }

    const asset = await this.importStudioAsset(sqlite, vaultRootPath, dek, userId, {
      filePath: input.filePath,
      assetKind: 'letterhead_bg',
      name: `${baseName} (Papel Timbrado)`,
    });
    const sourceFormat: LetterheadTemplateDto['sourceFormat'] =
      ext === '.pdf' ? 'pdf' : ext === '.svg' ? 'svg' : ext === '.png' ? 'png' : 'jpg';

    // Sem margens informadas: mede onde terminam o cabeçalho e o rodapé do próprio timbrado.
    let bgMargins = margins;
    if (!input.margins) {
      const detected = await detectLetterheadMargins(
        readBoundedFile(input.filePath, MAX_STUDIO_DOC_BYTES, 'Papel timbrado'),
        ext === '.pdf' ? 'pdf' : 'image',
      );
      if (detected) bgMargins = { ...margins, topMm: detected.topMm, bottomMm: detected.bottomMm };
    }

    sqlite
      .prepare(
        `INSERT INTO letterhead_templates (
          id, name, style_key, description, is_system, is_default, default_for_category,
          page_size, margins_json, header_first_page_only, different_continuation_header,
          show_page_numbers, background_asset_id, background_opacity, background_fit,
          source_asset_id, source_format, elements_json, continuation_elements_json,
          footer_elements_json, created_at, updated_at
        ) VALUES (?, ?, ?, 'Papel timbrado importado pelo usuário com original protegido no cofre.', 0, 0, NULL, 'A4', ?, 0, 0, 1, ?, ?, ?, ?, ?, '[]', '[]', '[]', ?, ?)`,
      )
      .run(
        id,
        baseName,
        `imported_${sourceFormat}`,
        JSON.stringify(bgMargins),
        asset.id,
        input.backgroundOpacity ?? 1,
        input.backgroundFit ?? 'cover',
        asset.id,
        sourceFormat,
        now,
        now,
      );

    return this.getLetterhead(sqlite, id);
  }

  // ===========================================================================
  // 4. Biblioteca Avançada, Versionamento e Importação de Modelos
  // ===========================================================================

  public listStudioTemplates(
    sqlite: Database.Database,
    filters: {
      category?: string;
      search?: string;
      onlyFavorites?: boolean;
      includeArchived?: boolean;
      kind?: 'template' | 'snippet';
    } = {},
  ): DocumentTemplateDto[] {
    const rows = sqlite
      .prepare(
        `SELECT * FROM document_templates
         ORDER BY is_favorite DESC, is_system DESC, name COLLATE NOCASE ASC`,
      )
      .all() as Array<Record<string, unknown>>;
    const q = filters.search?.trim().toLowerCase() ?? '';
    return rows
      .filter((r) => {
        if (Number(r.is_active ?? 1) !== 1) return false;
        const archived = Number(r.is_archived ?? 0) === 1;
        if (!filters.includeArchived && archived) return false;
        if (filters.onlyFavorites && Number(r.is_favorite ?? 0) !== 1) return false;
        if (filters.kind && r.kind !== filters.kind) return false;
        if (filters.category && filters.category !== 'all' && r.category !== filters.category) return false;
        if (q) {
          const hay = `${String(r.name)} ${String(r.description)} ${String(r.purpose ?? '')} ${String(r.category)}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .map((r) => ({
        id: String(r.id),
        name: String(r.name),
        category: String(r.category) as TemplateCategory,
        kind: String(r.kind) as 'template' | 'snippet',
        legalAreaCode: String(r.legal_area_code ?? ''),
        description: String(r.description ?? ''),
        purpose: String(r.purpose ?? ''),
        bodyTemplate: String(r.body_template ?? ''),
        sourceFormat: String(r.source_format ?? 'text') as 'text' | 'docx',
        sourceVaultPath: (r.source_vault_path as string | null) ?? null,
        variables: parseJsonObject<string[]>(String(r.variables_json ?? '[]'), []),
        isSystem: Number(r.is_system ?? 0) === 1,
        isActive: Number(r.is_active ?? 1) === 1,
        isFavorite: Number(r.is_favorite ?? 0) === 1,
        isArchived: Number(r.is_archived ?? 0) === 1,
        versionNumber: Number(r.version_number ?? 1),
        defaultLetterheadId: (r.default_letterhead_id as string | null) ?? null,
        richContentJson: (r.rich_content_json as string | null) ?? null,
        pageConfigJson: (r.page_config_json as string | null) ?? null,
        createdAt: String(r.created_at),
        updatedAt: String(r.updated_at),
      }));
  }

  public saveTemplateWithVersion(
    sqlite: Database.Database,
    userId: string,
    input: {
      id?: string;
      name: string;
      category: TemplateCategory;
      kind?: 'template' | 'snippet';
      legalAreaCode?: string;
      description?: string;
      purpose?: string;
      bodyTemplate: string;
      richContentJson?: string | null;
      pageConfigJson?: string | null;
      defaultLetterheadId?: string | null;
      changeNote?: string;
    },
  ): DocumentTemplateDto {
    const now = new Date().toISOString();
    const vars = extractTemplateVariables(input.bodyTemplate);
    const id = input.id ?? crypto.randomUUID();
    const isNew = !input.id;

    sqlite.transaction(() => {
      if (isNew) {
        sqlite
          .prepare(
            `INSERT INTO document_templates (
              id, name, category, kind, legal_area_code, description, purpose, body_template,
              source_format, source_vault_path, source_sha256, variables_json, is_system, is_active,
              is_favorite, is_archived, version_number, default_letterhead_id, rich_content_json,
              page_config_json, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'text', NULL, NULL, ?, 0, 1, 0, 0, 1, ?, ?, ?, ?, ?)`,
          )
          .run(
            id,
            input.name,
            input.category,
            input.kind ?? 'template',
            input.legalAreaCode ?? '',
            input.description ?? '',
            input.purpose ?? '',
            input.bodyTemplate,
            JSON.stringify(vars),
            input.defaultLetterheadId ?? null,
            input.richContentJson ?? null,
            input.pageConfigJson ?? null,
            now,
            now,
          );
        sqlite
          .prepare(
            `INSERT INTO document_template_versions (
              id, template_id, version_number, body_template, rich_content_json, change_note, created_by, created_at
            ) VALUES (?, ?, 1, ?, ?, ?, ?, ?)`,
          )
          .run(
            crypto.randomUUID(),
            id,
            input.bodyTemplate,
            input.richContentJson ?? null,
            input.changeNote ?? 'Versão inicial',
            userId,
            now,
          );
      } else {
        const cur = sqlite
          .prepare('SELECT version_number, body_template, rich_content_json FROM document_templates WHERE id = ?')
          .get(id) as
          | { version_number: number; body_template: string; rich_content_json: string | null }
          | undefined;
        if (!cur) throw new AppError('NOT_FOUND', 'Modelo não encontrado.');

        const curVerCount = sqlite
          .prepare('SELECT COUNT(*) AS total FROM document_template_versions WHERE template_id = ?')
          .get(id) as { total: number };
        if (curVerCount.total === 0) {
          sqlite
            .prepare(
              `INSERT INTO document_template_versions (
                id, template_id, version_number, body_template, rich_content_json, change_note, created_by, created_at
              ) VALUES (?, ?, ?, ?, ?, 'Snapshot anterior à edição', ?, ?)`,
            )
            .run(
              crypto.randomUUID(),
              id,
              cur.version_number ?? 1,
              cur.body_template,
              cur.rich_content_json,
              userId,
              now,
            );
        }

        const nextVer = (cur.version_number ?? 1) + 1;
        sqlite
          .prepare(
            `UPDATE document_templates SET
              name = ?, category = ?, legal_area_code = ?, description = ?, purpose = ?,
              body_template = ?, variables_json = ?, version_number = ?, default_letterhead_id = ?,
              rich_content_json = ?, page_config_json = ?, updated_at = ?
            WHERE id = ?`,
          )
          .run(
            input.name,
            input.category,
            input.legalAreaCode ?? '',
            input.description ?? '',
            input.purpose ?? '',
            input.bodyTemplate,
            JSON.stringify(vars),
            nextVer,
            input.defaultLetterheadId ?? null,
            input.richContentJson ?? null,
            input.pageConfigJson ?? null,
            now,
            id,
          );
        sqlite
          .prepare(
            `INSERT INTO document_template_versions (
              id, template_id, version_number, body_template, rich_content_json, change_note, created_by, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          )
          .run(
            crypto.randomUUID(),
            id,
            nextVer,
            input.bodyTemplate,
            input.richContentJson ?? null,
            input.changeNote ?? 'Atualização no Estúdio',
            userId,
            now,
          );
      }

      this.audit.append(sqlite, {
        userId,
        action: isNew ? 'studio.template.create' : 'studio.template.update_versioned',
        entityType: 'document_template',
        entityId: id,
        summary: { message: `Modelo salvo: ${input.name}` },
      });
    })();

    return this.listStudioTemplates(sqlite, { includeArchived: true }).find((t) => t.id === id)!;
  }

  public toggleTemplateFavorite(sqlite: Database.Database, id: string, favorite: boolean): boolean {
    const res = sqlite
      .prepare('UPDATE document_templates SET is_favorite = ?, updated_at = ? WHERE id = ?')
      .run(favorite ? 1 : 0, new Date().toISOString(), id);
    if (res.changes === 0) throw new AppError('NOT_FOUND', 'Modelo não encontrado.');
    return true;
  }

  public setTemplateArchived(
    sqlite: Database.Database,
    userId: string,
    id: string,
    archived: boolean,
  ): boolean {
    const res = sqlite
      .prepare('UPDATE document_templates SET is_archived = ?, updated_at = ? WHERE id = ?')
      .run(archived ? 1 : 0, new Date().toISOString(), id);
    if (res.changes === 0) throw new AppError('NOT_FOUND', 'Modelo não encontrado.');
    this.audit.append(sqlite, {
      userId,
      action: archived ? 'studio.template.archive' : 'studio.template.restore',
      entityType: 'document_template',
      entityId: id,
      summary: { message: `Modelo ${archived ? 'arquivado' : 'desarquivado'}.` },
    });
    return true;
  }

  public duplicateTemplate(
    sqlite: Database.Database,
    userId: string,
    id: string,
  ): DocumentTemplateDto {
    const src = this.listStudioTemplates(sqlite, { includeArchived: true }).find((t) => t.id === id);
    if (!src) throw new AppError('NOT_FOUND', 'Modelo de origem não encontrado.');
    return this.saveTemplateWithVersion(sqlite, userId, {
      name: `${src.name} (Cópia)`,
      category: src.category,
      kind: src.kind,
      legalAreaCode: src.legalAreaCode,
      description: src.description,
      purpose: src.purpose,
      bodyTemplate: src.bodyTemplate,
      richContentJson: src.richContentJson,
      pageConfigJson: src.pageConfigJson,
      defaultLetterheadId: src.defaultLetterheadId,
      changeNote: `Duplicado de "${src.name}"`,
    });
  }

  public listTemplateVersions(
    sqlite: Database.Database,
    templateId: string,
  ): DocumentTemplateVersionDto[] {
    const rows = sqlite
      .prepare(
        'SELECT * FROM document_template_versions WHERE template_id = ? ORDER BY version_number DESC',
      )
      .all(templateId) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      id: String(r.id),
      templateId: String(r.template_id),
      versionNumber: Number(r.version_number),
      bodyTemplate: String(r.body_template),
      richContentJson: (r.rich_content_json as string | null) ?? null,
      changeNote: String(r.change_note ?? ''),
      createdBy: (r.created_by as string | null) ?? null,
      createdAt: String(r.created_at),
    }));
  }

  public restoreTemplateVersion(
    sqlite: Database.Database,
    userId: string,
    templateId: string,
    versionId: string,
  ): DocumentTemplateDto {
    const ver = sqlite
      .prepare('SELECT * FROM document_template_versions WHERE id = ? AND template_id = ?')
      .get(versionId, templateId) as
      | { version_number: number; body_template: string; rich_content_json: string | null }
      | undefined;
    if (!ver) throw new AppError('NOT_FOUND', 'Versão do modelo não encontrada.');
    const cur = this.listStudioTemplates(sqlite, { includeArchived: true }).find((t) => t.id === templateId);
    if (!cur) throw new AppError('NOT_FOUND', 'Modelo não encontrado.');

    return this.saveTemplateWithVersion(sqlite, userId, {
      id: templateId,
      name: cur.name,
      category: cur.category,
      kind: cur.kind,
      legalAreaCode: cur.legalAreaCode,
      description: cur.description,
      purpose: cur.purpose,
      bodyTemplate: ver.body_template,
      richContentJson: ver.rich_content_json,
      pageConfigJson: cur.pageConfigJson,
      defaultLetterheadId: cur.defaultLetterheadId,
      changeNote: `Restaurada versão v${ver.version_number}`,
    });
  }

  public async importPersonalTemplate(
    sqlite: Database.Database,
    userId: string,
    input: { filePath: string; name?: string; category: TemplateCategory },
  ): Promise<DocumentTemplateDto> {
    const ext = path.extname(input.filePath).toLowerCase();
    const raw = readBoundedFile(input.filePath, MAX_STUDIO_DOC_BYTES, 'Arquivo de modelo');
    const title = input.name?.trim() || path.basename(input.filePath, ext);
    let bodyText: string;

    if (ext === '.docx') {
      validateSafeDocxBuffer(raw, path.basename(input.filePath));
      const res = await mammoth.extractRawText({ buffer: raw });
      bodyText = res.value.trim();
    } else if (ext === '.txt' || ext === '.md') {
      if (raw.subarray(0, 4096).includes(0x00)) {
        throw new AppError('SECURITY_ERROR', 'Arquivo texto contém conteúdo binário inválido.');
      }
      bodyText = raw.toString('utf8').trim();
    } else {
      throw new AppError('VALIDATION_ERROR', `Formato não suportado para importação de texto: ${ext}. Use DOCX, TXT ou MD.`);
    }

    if (bodyText.length < 5) {
      throw new AppError('VALIDATION_ERROR', 'O arquivo importado não contém texto utilizável.');
    }

    return this.saveTemplateWithVersion(sqlite, userId, {
      name: title,
      category: input.category,
      description: 'Modelo pessoal importado para edição no Estúdio.',
      purpose: 'Modelo personalizado importado pelo usuário.',
      bodyTemplate: bodyText,
      richContentJson: JSON.stringify(plainTextToStudioAst(bodyText)),
      changeNote: 'Importação inicial',
    });
  }

  // ===========================================================================
  // 5. Rascunhos / Autosave
  // ===========================================================================

  public saveDraft(
    sqlite: Database.Database,
    userId: string,
    input: {
      id?: string;
      templateId?: string | null;
      title: string;
      clientId?: string | null;
      caseId?: string | null;
      processId?: string | null;
      visualIdentityId?: string | null;
      letterheadId?: string | null;
      bodyText?: string;
      richContentJson?: string | null;
      pageConfigJson?: string | null;
      customVariables?: Record<string, string>;
      signatureAuthorized?: boolean;
    },
  ): DocumentDraftDto {
    const id = input.id ?? crypto.randomUUID();
    const now = new Date().toISOString();
    const exists = sqlite
      .prepare('SELECT id FROM document_drafts WHERE id = ?')
      .get(id) as { id: string } | undefined;

    if (exists) {
      sqlite
        .prepare(
          `UPDATE document_drafts SET
            template_id = ?, title = ?, client_id = ?, case_id = ?, process_id = ?,
            visual_identity_id = ?, letterhead_id = ?, body_text = ?, rich_content_json = ?,
            page_config_json = ?, custom_variables_json = ?, signature_authorized = ?,
            updated_by = ?, updated_at = ?
          WHERE id = ?`,
        )
        .run(
          input.templateId ?? null,
          input.title,
          input.clientId ?? null,
          input.caseId ?? null,
          input.processId ?? null,
          input.visualIdentityId ?? null,
          input.letterheadId ?? null,
          input.bodyText ?? '',
          input.richContentJson ?? null,
          input.pageConfigJson ?? null,
          JSON.stringify(input.customVariables ?? {}),
          0,
          userId,
          now,
          id,
        );
    } else {
      sqlite
        .prepare(
          `INSERT INTO document_drafts (
            id, template_id, title, client_id, case_id, process_id, visual_identity_id,
            letterhead_id, body_text, rich_content_json, page_config_json,
            custom_variables_json, signature_authorized, updated_by, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          id,
          input.templateId ?? null,
          input.title,
          input.clientId ?? null,
          input.caseId ?? null,
          input.processId ?? null,
          input.visualIdentityId ?? null,
          input.letterheadId ?? null,
          input.bodyText ?? '',
          input.richContentJson ?? null,
          input.pageConfigJson ?? null,
          JSON.stringify(input.customVariables ?? {}),
          0,
          userId,
          now,
        );
    }

    const row = sqlite
      .prepare('SELECT * FROM document_drafts WHERE id = ?')
      .get(id) as Record<string, unknown>;
    return mapDraftRow(row);
  }

  public listDrafts(sqlite: Database.Database): DocumentDraftDto[] {
    const rows = sqlite
      .prepare('SELECT * FROM document_drafts ORDER BY updated_at DESC LIMIT 40')
      .all() as Array<Record<string, unknown>>;
    return rows.map(mapDraftRow);
  }

  public deleteDraft(sqlite: Database.Database, id: string): boolean {
    sqlite.prepare('DELETE FROM document_drafts WHERE id = ?').run(id);
    return true;
  }

  // ===========================================================================
  // 6. Segurança Cross-Client & Variáveis do Estúdio
  // ===========================================================================

  private assertClientEntityIntegrity(
    sqlite: Database.Database,
    clientId?: string | null,
    caseId?: string | null,
    processId?: string | null,
  ): void {
    if (caseId) {
      const lc = sqlite
        .prepare('SELECT client_id FROM legal_cases WHERE id = ? AND deleted_at IS NULL')
        .get(caseId) as { client_id: string } | undefined;
      if (!lc) throw new AppError('NOT_FOUND', 'Caso selecionado não existe.');
      if (clientId && lc.client_id !== clientId) {
        throw new AppError(
          'SECURITY_ERROR',
          'Isolamento violado: o caso selecionado pertence a outro cliente.',
        );
      }
    }
    if (processId) {
      const proc = sqlite
        .prepare(
          `SELECT p.id, lc.client_id, p.case_id
           FROM processes p
           JOIN legal_cases lc ON lc.id = p.case_id
           WHERE p.id = ? AND p.deleted_at IS NULL`,
        )
        .get(processId) as { id: string; client_id: string; case_id: string } | undefined;
      if (!proc) throw new AppError('NOT_FOUND', 'Processo selecionado não existe.');
      if (clientId && proc.client_id !== clientId) {
        throw new AppError(
          'SECURITY_ERROR',
          'Isolamento violado: o processo selecionado pertence a outro cliente.',
        );
      }
      if (caseId && proc.case_id !== caseId) {
        throw new AppError(
          'VALIDATION_ERROR',
          'O processo selecionado não pertence ao caso informado.',
        );
      }
    }
  }

  /**
   * Atualização cadastral explicitamente autorizada a partir da Revisão Pré-Geração.
   * Nunca é chamada automaticamente: o renderer exige escolha + confirmação do usuário.
   * Valida o vínculo cliente↔processo (isolamento), o formato do valor e registra auditoria.
   */
  public applyReviewRecordUpdate(
    sqlite: Database.Database,
    userId: string,
    input: { token: string; value: string; clientId?: string | null; processId?: string | null },
  ): { entity: 'client' | 'process'; entityId: string; column: string; previousWasEmpty: boolean } {
    const def = getReviewFieldDef(input.token);
    const target: ReviewRecordTarget | undefined = def.recordTarget;
    if (!target) {
      throw new AppError('VALIDATION_ERROR', `O campo "${def.label}" não pode ser gravado no cadastro por este fluxo.`);
    }
    const value = input.value.trim();
    if (!value) throw new AppError('VALIDATION_ERROR', 'Informe um valor antes de atualizar o cadastro.');
    const err = validateReviewValue(input.token, value);
    if (err) throw new AppError('VALIDATION_ERROR', `${def.label}: ${err}`);

    this.assertClientEntityIntegrity(sqlite, input.clientId ?? null, null, input.processId ?? null);
    const now = new Date().toISOString();

    if (target.entity === 'client') {
      if (!input.clientId) throw new AppError('VALIDATION_ERROR', 'Vincule um cliente ao documento antes de atualizar o cadastro.');
      const row = sqlite
        .prepare('SELECT id, cpf_cnpj_normalized, rg, nationality, marital_status, profession FROM clients WHERE id = ? AND deleted_at IS NULL')
        .get(input.clientId) as Record<string, string | null> | undefined;
      if (!row) throw new AppError('NOT_FOUND', 'Cliente não encontrado.');
      let stored = value;
      let column: string = target.column;
      if (target.column === 'cpf_cnpj') {
        column = 'cpf_cnpj_normalized';
        stored = value.replace(/\D/g, '');
        const dup = sqlite
          .prepare('SELECT id FROM clients WHERE cpf_cnpj_normalized = ? AND id != ? AND deleted_at IS NULL')
          .get(stored, input.clientId) as { id: string } | undefined;
        if (dup) {
          throw new AppError('CONFLICT', 'Este CPF/CNPJ já pertence a outro cliente cadastrado. Nenhuma alteração foi feita.');
        }
      }
      const previous = row[column];
      sqlite.transaction(() => {
        sqlite.prepare(`UPDATE clients SET ${column} = ?, updated_at = ? WHERE id = ?`).run(stored, now, input.clientId);
        this.audit.append(sqlite, {
          userId,
          action: 'studio.review.update_client_record',
          entityType: 'client',
          entityId: input.clientId,
          summary: { field: def.label, column, previousWasEmpty: !previous },
        });
      })();
      return { entity: 'client', entityId: input.clientId, column, previousWasEmpty: !previous };
    }

    if (!input.processId) throw new AppError('VALIDATION_ERROR', 'Vincule um processo ao documento antes de atualizar o cadastro processual.');
    const proc = sqlite
      .prepare('SELECT id, cnj_number, comarca, vara_or_unit, court_or_organ, process_kind FROM processes WHERE id = ? AND deleted_at IS NULL')
      .get(input.processId) as Record<string, string | null> | undefined;
    if (!proc) throw new AppError('NOT_FOUND', 'Processo não encontrado.');
    let stored = value;
    if (target.column === 'cnj_number') {
      if (proc.process_kind && proc.process_kind !== 'judicial') {
        throw new AppError('VALIDATION_ERROR', 'Processos administrativos não utilizam número CNJ.');
      }
      stored = formatCnj(value);
      const dup = sqlite
        .prepare('SELECT id FROM processes WHERE cnj_number = ? AND id != ? AND deleted_at IS NULL')
        .get(stored, input.processId) as { id: string } | undefined;
      if (dup) throw new AppError('CONFLICT', 'Este número CNJ já está cadastrado em outro processo. Nenhuma alteração foi feita.');
    }
    const previous = proc[target.column];
    sqlite.transaction(() => {
      sqlite
        .prepare(`UPDATE processes SET ${target.column} = ?, updated_at = ? WHERE id = ?`)
        .run(stored, now, input.processId);
      this.audit.append(sqlite, {
        userId,
        action: 'studio.review.update_process_record',
        entityType: 'process',
        entityId: input.processId,
        summary: { field: def.label, column: target.column, previousWasEmpty: !previous },
      });
    })();
    return { entity: 'process', entityId: input.processId, column: target.column, previousWasEmpty: !previous };
  }

  public buildStudioVariables(
    sqlite: Database.Database,
    params: {
      clientId?: string | null;
      caseId?: string | null;
      processId?: string | null;
      visualIdentityId?: string | null;
      customVariables?: Record<string, string>;
    },
  ): {
    variables: Record<string, string>;
    visualIdentity: VisualIdentityDto | null;
  } {
    this.assertClientEntityIntegrity(sqlite, params.clientId, params.caseId, params.processId);

    const baseCtx = this.templates.resolveContextVariables(sqlite, {
      clientId: params.clientId,
      caseId: params.caseId,
      processId: params.processId,
      customVariables: params.customVariables,
    });

    const vars: Record<string, string> = { ...baseCtx.variables };
    const visualIdentity = this.getEffectiveVisualIdentity(sqlite, params.visualIdentityId);

    if (visualIdentity) {
      if (visualIdentity.officeName) {
        vars.office_name = visualIdentity.officeName;
        vars['escritorio.nome'] = visualIdentity.officeName;
      }
      if (visualIdentity.lawyerName) {
        vars.lawyer_name = visualIdentity.lawyerName;
        vars['advogado.nome'] = visualIdentity.lawyerName;
      }
      if (visualIdentity.oabDisplay) {
        vars.oab_display = visualIdentity.oabDisplay;
        vars['advogado.oab'] = visualIdentity.oabDisplay;
      }
      if (visualIdentity.address) {
        vars.office_address = visualIdentity.address;
        vars['escritorio.endereco'] = visualIdentity.address;
      }
      const phone = visualIdentity.whatsapp || visualIdentity.phone;
      if (phone) {
        vars.office_phone = phone;
        vars['escritorio.telefone'] = phone;
      }
      if (visualIdentity.email) {
        vars.office_email = visualIdentity.email;
        vars['escritorio.email'] = visualIdentity.email;
      }
      if (visualIdentity.headerText) vars.doc_header = visualIdentity.headerText;
      if (visualIdentity.footerText) vars.doc_footer = visualIdentity.footerText;
    }

    // Aliases exatos da especificação do Estúdio
    const mirror = (target: string, source: string) => {
      if (!vars[target] && vars[source]) vars[target] = vars[source]!;
    };
    mirror('cliente.nome', 'client_name');
    mirror('cliente.cpf', 'client_cpf_cnpj');
    mirror('cliente.rg', 'client_rg');
    mirror('cliente.endereco', 'client_address');
    mirror('cliente.profissao', 'client_profession');
    mirror('cliente.estado_civil', 'client_marital_status');
    mirror('cliente.nacionalidade', 'client_nationality');
    mirror('processo.numero', 'process_number');
    mirror('processo.tribunal', 'court');
    mirror('processo.vara', 'court_unit');
    mirror('data.atual', 'today');
    mirror('data.extenso', 'today_extenso');
    mirror('cidade', 'city');

    if (params.processId) {
      const pRow = sqlite
        .prepare('SELECT comarca FROM processes WHERE id = ?')
        .get(params.processId) as { comarca: string } | undefined;
      if (pRow?.comarca && !vars['processo.comarca']) vars['processo.comarca'] = pRow.comarca;
    }

    // Buscar honorários reais vinculados ao caso/cliente quando existirem (nunca inventa)
    if (!vars['financeiro.honorarios'] && (params.caseId || params.clientId)) {
      const feeQuery = params.caseId
        ? sqlite
            .prepare(
              `SELECT COALESCE(SUM(amount_cents), 0) AS total_cents
               FROM financial_entries
               WHERE case_id = ? AND entry_kind = 'income' AND ownership_type = 'office' AND deleted_at IS NULL`,
            )
            .get(params.caseId)
        : sqlite
            .prepare(
              `SELECT COALESCE(SUM(amount_cents), 0) AS total_cents
               FROM financial_entries
               WHERE client_id = ? AND entry_kind = 'income' AND ownership_type = 'office' AND deleted_at IS NULL`,
            )
            .get(params.clientId!);
      const cents = Number((feeQuery as { total_cents?: number } | undefined)?.total_cents ?? 0);
      if (cents > 0) {
        const formatted = (cents / 100).toLocaleString('pt-BR', {
          style: 'currency',
          currency: 'BRL',
        });
        vars['financeiro.honorarios'] = formatted;
        vars.financeiro_honorarios = formatted;
      }
    }

    if (params.customVariables) {
      for (const [k, v] of Object.entries(params.customVariables)) {
        if (v.trim().length > 0) vars[k] = v.trim();
      }
    }

    return { variables: vars, visualIdentity };
  }

  // ===========================================================================
  // 7. Geração Profissional Individual & Gate de Assinatura Visual
  // ===========================================================================

  private resolveLetterheadForGeneration(
    sqlite: Database.Database,
    letterheadId?: string | null,
    category?: TemplateCategory | null,
    identity?: VisualIdentityDto | null,
  ): LetterheadTemplateDto | null {
    if (letterheadId) {
      return this.getLetterhead(sqlite, letterheadId);
    }
    if (category) {
      const byCat = sqlite
        .prepare('SELECT * FROM letterhead_templates WHERE default_for_category = ? LIMIT 1')
        .get(category) as Record<string, unknown> | undefined;
      if (byCat) return mapLetterheadRow(byCat);
    }
    if (identity?.defaultLetterheadId) {
      const byId = sqlite
        .prepare('SELECT * FROM letterhead_templates WHERE id = ?')
        .get(identity.defaultLetterheadId) as Record<string, unknown> | undefined;
      if (byId) return mapLetterheadRow(byId);
    }
    const def = sqlite
      .prepare('SELECT * FROM letterhead_templates WHERE is_default = 1 LIMIT 1')
      .get() as Record<string, unknown> | undefined;
    return def ? mapLetterheadRow(def) : null;
  }

  private letterheadUsesVisualSignature(lh: LetterheadTemplateDto | null): boolean {
    if (!lh) return false;
    return [...lh.elements, ...lh.continuationElements, ...lh.footerElements].some(
      (e) => e.type === 'signature',
    );
  }

  private collectRequiredAssetIds(
    ast: StudioDocumentAst,
    lh: LetterheadTemplateDto | null,
    identity: VisualIdentityDto | null,
  ): string[] {
    const ids: string[] = [];
    for (const blk of ast.blocks) {
      if (blk.type === 'image') ids.push(blk.assetId);
      if (blk.type === 'signature_block' && blk.signature.useVisualSignatureAssetId) {
        ids.push(blk.signature.useVisualSignatureAssetId);
      }
    }
    if (lh) {
      if (lh.backgroundAssetId) ids.push(lh.backgroundAssetId);
      for (const el of [...lh.elements, ...lh.continuationElements, ...lh.footerElements]) {
        if (el.assetId) ids.push(el.assetId);
      }
    }
    if (identity) {
      if (identity.primaryLogoAssetId) ids.push(identity.primaryLogoAssetId);
      if (identity.secondaryLogoAssetId) ids.push(identity.secondaryLogoAssetId);
      if (identity.transparentLogoAssetId) ids.push(identity.transparentLogoAssetId);
      if (identity.watermarkAssetId) ids.push(identity.watermarkAssetId);
      if (identity.signatureAssetId) ids.push(identity.signatureAssetId);
      if (identity.initialAssetId) ids.push(identity.initialAssetId);
    }
    return ids;
  }

  private persistGeneratedBuffer(
    sqlite: Database.Database,
    vaultRootPath: string,
    dek: Buffer,
    userId: string,
    params: {
      templateId: string | null;
      templateCategory?: TemplateCategory | null;
      templateName: string;
      clientId?: string | null;
      caseId?: string | null;
      processId?: string | null;
      title: string;
      outputFormat: 'docx' | 'pdf';
      outputBuffer: Buffer;
      missingFields: string[];
      resolvedVariables: Record<string, string>;
      renderedPreview: string;
      visualSignatureAuthorized?: boolean;
      exportToPath?: string;
    },
  ): {
    generatedId: string;
    documentId: string;
    exportedPath: string | null;
    warnings: Array<{ code: string; severity: 'error' | 'warning'; message: string }>;
  } {
    precheckExportDestination(params.exportToPath, vaultRootPath);
    const ext = params.outputFormat === 'docx' ? '.docx' : '.pdf';
    const mimeType =
      params.outputFormat === 'docx'
        ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
        : 'application/pdf';
    const safeFileName = sanitizeWindowsFilename(`${params.title}${ext}`);
    const sha256 = sha256Hex(params.outputBuffer);
    const documentId = crypto.randomUUID();
    const versionId = crypto.randomUUID();
    const generatedId = crypto.randomUUID();
    const now = new Date().toISOString();

    const vaultRelPath = this.vault.storeOriginal(
      vaultRootPath,
      dek,
      params.outputBuffer,
      documentId,
      sha256,
    );

    let legalAreaId: string | null = null;
    if (params.caseId) {
      const cRow = sqlite
        .prepare('SELECT legal_area_id FROM legal_cases WHERE id = ?')
        .get(params.caseId) as { legal_area_id: string } | undefined;
      legalAreaId = cRow?.legal_area_id ?? null;
    }

    const warnings: Array<{ code: string; severity: 'error' | 'warning'; message: string }> =
      params.missingFields.map((f) => ({
        code: 'MISSING_FIELD',
        severity: 'warning',
        message: `Campo dinâmico não preenchido: {{${f}}}`,
      }));

    sqlite.transaction(() => {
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
          params.outputBuffer.length,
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
          params.outputBuffer.length,
          `Gerado no Estúdio (${params.templateName})`,
          userId,
          now,
        );

      sqlite
        .prepare(
          `INSERT INTO ocr_results (
            id, document_id, engine, language, full_text, pages_json, avg_confidence, processing_ms, created_at
          ) VALUES (?, ?, 'document_studio', 'por', ?, '[]', 100, 0, ?)`,
        )
        .run(crypto.randomUUID(), documentId, params.renderedPreview, now);

      if (params.clientId) {
        const subfolder =
          params.templateCategory === 'peticao' || params.templateCategory === 'requerimento'
            ? '02'
            : '01';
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
            params.clientId,
            params.caseId ?? null,
            params.processId ?? null,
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
          params.templateId,
          params.clientId ?? null,
          params.caseId ?? null,
          params.processId ?? null,
          documentId,
          params.title,
          params.outputFormat,
          JSON.stringify(params.missingFields),
          JSON.stringify(warnings),
          JSON.stringify(params.resolvedVariables),
          params.renderedPreview,
          userId,
          now,
        );

      this.audit.append(sqlite, {
        userId,
        action: 'studio.document.generate',
        entityType: 'generated_document',
        entityId: generatedId,
        summary: {
          message: `Documento ${params.outputFormat.toUpperCase()} gerado no Estúdio: ${params.title}${params.visualSignatureAuthorized ? ' [assinatura visual autorizada]' : ''}`,
        },
      });
    })();

    const exportedPath = params.exportToPath
      ? safePublishNewExport(params.exportToPath, params.outputBuffer, vaultRootPath)
      : null;

    return { generatedId, documentId, exportedPath, warnings };
  }

  public async generateStudioDocument(
    sqlite: Database.Database,
    vaultRootPath: string,
    dek: Buffer,
    userId: string,
    input: {
      templateId?: string | null;
      title: string;
      clientId?: string | null;
      caseId?: string | null;
      processId?: string | null;
      visualIdentityId?: string | null;
      letterheadId?: string | null;
      outputFormat: 'docx' | 'pdf' | 'pdf_print';
      ast?: StudioDocumentAst;
      overrideBodyText?: string;
      pageConfig?: StudioPageConfig;
      customVariables?: Record<string, string>;
      authorizeVisualSignature?: boolean;
      allowMissingFields?: boolean;
      exportToPath?: string;
    },
  ) {
    precheckExportDestination(input.exportToPath, vaultRootPath);
    const tpl = input.templateId
      ? this.listStudioTemplates(sqlite, { includeArchived: true }).find(
          (t) => t.id === input.templateId,
        ) ?? null
      : null;
    if (input.templateId && !tpl) {
      throw new AppError('NOT_FOUND', 'Modelo selecionado não encontrado.');
    }

    const { variables, visualIdentity } = this.buildStudioVariables(sqlite, {
      clientId: input.clientId,
      caseId: input.caseId,
      processId: input.processId,
      visualIdentityId: input.visualIdentityId,
      customVariables: input.customVariables,
    });

    const baseAst: StudioDocumentAst =
      input.ast ??
      (input.overrideBodyText
        ? plainTextToStudioAst(input.overrideBodyText)
        : tpl?.richContentJson
          ? parseJsonObject<StudioDocumentAst>(tpl.richContentJson, plainTextToStudioAst(tpl.bodyTemplate))
          : plainTextToStudioAst(tpl?.bodyTemplate ?? ''));

    const pageConfig: StudioPageConfig =
      input.pageConfig ??
      (tpl?.pageConfigJson
        ? parseJsonObject<StudioPageConfig>(tpl.pageConfigJson, DEFAULT_STUDIO_PAGE_CONFIG)
        : {
            ...DEFAULT_STUDIO_PAGE_CONFIG,
            fontFamily: visualIdentity?.fontFamily || 'Calibri',
            headerText: visualIdentity?.headerText || '',
            footerText: visualIdentity?.footerText || '',
          });

    const letterhead = this.resolveLetterheadForGeneration(
      sqlite,
      input.letterheadId ?? tpl?.defaultLetterheadId ?? null,
      tpl?.category ?? null,
      visualIdentity,
    );

    const hasSignatureRequested =
      studioAstHasVisualSignature(baseAst) || this.letterheadUsesVisualSignature(letterhead);
    if (hasSignatureRequested && !input.authorizeVisualSignature) {
      throw new AppError(
        'VALIDATION_ERROR',
        'Autorização explícita obrigatória para incluir assinatura visual neste documento.',
      );
    }

    // Valores digitados na revisão passam pela mesma validação do renderer (CPF/CNPJ, CNJ, CEP, telefone, data).
    for (const [token, value] of Object.entries(input.customVariables ?? {})) {
      const err = validateReviewValue(token, value);
      if (err) {
        throw new AppError('VALIDATION_ERROR', `${getReviewFieldDef(token).label}: ${err}`);
      }
    }

    const applied = applyVariablesToStudioAst(baseAst, variables);
    // Campos obrigatórios nunca podem ser gerados em branco, mesmo com confirmação de lacunas.
    const requiredMissing = applied.missingFields.filter((f) => isRequiredReviewField(f));
    if (requiredMissing.length > 0) {
      throw new AppError(
        'VALIDATION_ERROR',
        `Campos obrigatórios sem preenchimento: ${requiredMissing
          .slice(0, 5)
          .map((f) => getReviewFieldDef(f).label)
          .join(', ')}. Preencha-os antes de gerar o documento definitivo.`,
      );
    }
    if (applied.missingFields.length > 0 && !input.allowMissingFields) {
      throw new AppError(
        'VALIDATION_ERROR',
        `Existem ${applied.missingFields.length} lacunas sem preenchimento (${applied.missingFields.slice(0, 5).map((f) => getReviewFieldDef(f).label).join(", ")}). Preencha-as ou confirme explicitamente antes de gerar.`,
      );
    }
    const assetsById = this.loadAssetBinaryMap(
      sqlite,
      vaultRootPath,
      dek,
      this.collectRequiredAssetIds(applied.ast, letterhead, visualIdentity),
    );

    try {
      const exportOpts = {
        title: input.title,
        ast: applied.ast,
        pageConfig,
        letterhead,
        visualIdentity,
        resolvedVariables: variables,
        authorizeVisualSignature: Boolean(input.authorizeVisualSignature),
        assetsById,
      };

      const persistedFormat: 'docx' | 'pdf' = input.outputFormat === 'docx' ? 'docx' : 'pdf';
      const outputBuffer =
        input.outputFormat === 'docx'
          ? await exportStudioDocx(exportOpts)
          : await exportStudioPdf(exportOpts, input.outputFormat);

      const saved = this.persistGeneratedBuffer(sqlite, vaultRootPath, dek, userId, {
        templateId: tpl?.id ?? null,
        templateCategory: tpl?.category ?? null,
        templateName: tpl?.name ?? 'Documento Personalizado',
        clientId: input.clientId ?? null,
        caseId: input.caseId ?? null,
        processId: input.processId ?? null,
        title: input.title,
        outputFormat: persistedFormat,
        outputBuffer,
        missingFields: applied.missingFields,
        resolvedVariables: variables,
        renderedPreview: applied.plainText || studioAstToPlainText(applied.ast),
        visualSignatureAuthorized: Boolean(hasSignatureRequested && input.authorizeVisualSignature),
        exportToPath: input.exportToPath,
      });

      return {
        id: saved.generatedId,
        templateId: tpl?.id ?? null,
        clientId: input.clientId ?? null,
        caseId: input.caseId ?? null,
        processId: input.processId ?? null,
        documentId: saved.documentId,
        title: input.title,
        outputFormat: persistedFormat,
        missingFields: applied.missingFields,
        warnings: [
          ...saved.warnings,
          ...(input.outputFormat === 'docx' &&
          letterhead?.backgroundAssetId &&
          assetsById.get(letterhead.backgroundAssetId)?.mimeType === 'application/pdf'
            ? [
                {
                  code: 'LETTERHEAD_PDF_IN_WORD',
                  severity: 'warning' as const,
                  message:
                    'Este papel timbrado foi importado em PDF, e o Word não aceita fundo em PDF: o arquivo Word saiu sem o timbrado. Gere em PDF, ou importe o timbrado em Word (.docx), PNG ou JPG.',
                },
              ]
            : []),
        ],
        resolvedVariables: variables,
        renderedPreview: applied.plainText,
        exportedPath: saved.exportedPath,
        createdAt: new Date().toISOString(),
      };
    } finally {
      for (const bin of assetsById.values()) bin.buffer.fill(0);
    }
  }

  // ===========================================================================
  // 8. Kits Documentais e Geração em Lote
  // ===========================================================================

  public listDocumentKits(sqlite: Database.Database): DocumentKitDto[] {
    const rows = sqlite
      .prepare('SELECT * FROM document_kits WHERE is_active = 1 ORDER BY is_system DESC, name COLLATE NOCASE ASC')
      .all() as Array<Record<string, unknown>>;
    return rows.map(mapKitRow);
  }

  public saveDocumentKit(
    sqlite: Database.Database,
    userId: string,
    input: {
      id?: string;
      name: string;
      description?: string;
      category?: string;
      templateIds: string[];
      defaultLetterheadId?: string | null;
      defaultVisualIdentityId?: string | null;
    },
  ): DocumentKitDto {
    const id = input.id ?? crypto.randomUUID();
    const now = new Date().toISOString();
    const isNew = !input.id;

    if (isNew) {
      sqlite
        .prepare(
          `INSERT INTO document_kits (
            id, name, description, category, template_ids_json, default_letterhead_id,
            default_visual_identity_id, is_system, is_active, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, 1, ?, ?)`,
        )
        .run(
          id,
          input.name,
          input.description ?? '',
          input.category ?? 'atendimento',
          JSON.stringify(input.templateIds),
          input.defaultLetterheadId ?? null,
          input.defaultVisualIdentityId ?? null,
          now,
          now,
        );
    } else {
      const res = sqlite
        .prepare(
          `UPDATE document_kits SET
            name = ?, description = ?, category = ?, template_ids_json = ?,
            default_letterhead_id = ?, default_visual_identity_id = ?, updated_at = ?
          WHERE id = ?`,
        )
        .run(
          input.name,
          input.description ?? '',
          input.category ?? 'atendimento',
          JSON.stringify(input.templateIds),
          input.defaultLetterheadId ?? null,
          input.defaultVisualIdentityId ?? null,
          now,
          id,
        );
      if (res.changes === 0) throw new AppError('NOT_FOUND', 'Kit documental não encontrado.');
    }

    this.audit.append(sqlite, {
      userId,
      action: isNew ? 'studio.kit.create' : 'studio.kit.update',
      entityType: 'document_kit',
      entityId: id,
      summary: { message: `Kit documental salvo: ${input.name} (${input.templateIds.length} modelos)` },
    });

    const row = sqlite
      .prepare('SELECT * FROM document_kits WHERE id = ?')
      .get(id) as Record<string, unknown>;
    return mapKitRow(row);
  }

  public deleteDocumentKit(sqlite: Database.Database, userId: string, id: string): boolean {
    const row = sqlite
      .prepare('SELECT name, is_system FROM document_kits WHERE id = ?')
      .get(id) as { name: string; is_system: number } | undefined;
    if (!row) throw new AppError('NOT_FOUND', 'Kit documental não encontrado.');
    if (row.is_system === 1) {
      throw new AppError('VALIDATION_ERROR', 'Kits padrão do sistema não podem ser excluídos.');
    }
    sqlite.prepare('UPDATE document_kits SET is_active = 0, updated_at = ? WHERE id = ?').run(new Date().toISOString(), id);
    this.audit.append(sqlite, {
      userId,
      action: 'studio.kit.delete',
      entityType: 'document_kit',
      entityId: id,
      summary: { message: `Kit documental removido: ${row.name}` },
    });
    return true;
  }

  public previewBatchGeneration(
    sqlite: Database.Database,
    input: {
      kitId?: string | null;
      templateIds?: string[];
      clientId: string;
      caseId?: string | null;
      processId?: string | null;
      visualIdentityId?: string | null;
      customVariables?: Record<string, string>;
    },
  ): StudioBatchPreviewDto {
    let tplIds = [...(input.templateIds ?? [])];
    let effectiveIdentityId = input.visualIdentityId ?? null;
    if (input.kitId) {
      const kitRow = sqlite
        .prepare('SELECT * FROM document_kits WHERE id = ? AND is_active = 1')
        .get(input.kitId) as Record<string, unknown> | undefined;
      if (!kitRow) throw new AppError('NOT_FOUND', 'Kit documental não encontrado.');
      const kit = mapKitRow(kitRow);
      if (tplIds.length === 0) tplIds = kit.templateIds;
      effectiveIdentityId = effectiveIdentityId ?? kit.defaultVisualIdentityId;
    }
    if (tplIds.length === 0) {
      throw new AppError('VALIDATION_ERROR', 'Selecione ao menos um modelo para o lote.');
    }

    const { variables } = this.buildStudioVariables(sqlite, {
      clientId: input.clientId,
      caseId: input.caseId,
      processId: input.processId,
      visualIdentityId: effectiveIdentityId,
      customVariables: input.customVariables,
    });

    const allMissing = new Set<string>();
    const allTemplates = this.listStudioTemplates(sqlite, { includeArchived: true });
    const items = tplIds.map((tplId) => {
      const tpl = allTemplates.find((t) => t.id === tplId);
      if (!tpl) throw new AppError('NOT_FOUND', `Modelo do lote não encontrado (${tplId}).`);
      const ast = tpl.richContentJson
        ? parseJsonObject<StudioDocumentAst>(tpl.richContentJson, plainTextToStudioAst(tpl.bodyTemplate))
        : plainTextToStudioAst(tpl.bodyTemplate);
      const applied = applyVariablesToStudioAst(ast, variables);
      applied.missingFields.forEach((f) => allMissing.add(f));
      return {
        templateId: tpl.id,
        templateName: tpl.name,
        category: tpl.category,
        missingFields: applied.missingFields,
        hasVisualSignature: studioAstHasVisualSignature(ast),
      };
    });

    return {
      resolvedVariables: variables,
      items,
      allMissingFields: [...allMissing],
    };
  }

  public async generateBatchDocuments(
    sqlite: Database.Database,
    vaultRootPath: string,
    dek: Buffer,
    userId: string,
    input: {
      kitId?: string | null;
      templateIds: string[];
      clientId: string;
      caseId?: string | null;
      processId?: string | null;
      visualIdentityId?: string | null;
      letterheadId?: string | null;
      outputFormat?: 'docx' | 'pdf' | 'pdf_print';
      mergeIntoSinglePdf?: boolean;
      mergedTitle?: string;
      customVariables?: Record<string, string>;
      authorizeVisualSignature?: boolean;
      allowMissingFields?: boolean;
      exportMergedPath?: string;
      exportDirPath?: string;
    },
  ): Promise<StudioBatchGenerateResultDto> {
    precheckExportDestination(input.exportMergedPath, vaultRootPath);
    this.assertClientEntityIntegrity(sqlite, input.clientId, input.caseId, input.processId);

    const clientRow = sqlite
      .prepare('SELECT full_name FROM clients WHERE id = ? AND deleted_at IS NULL')
      .get(input.clientId) as { full_name: string } | undefined;
    if (!clientRow) throw new AppError('NOT_FOUND', 'Cliente não encontrado.');

    let kit: DocumentKitDto | null = null;
    if (input.kitId) {
      const kitRow = sqlite
        .prepare('SELECT * FROM document_kits WHERE id = ? AND is_active = 1')
        .get(input.kitId) as Record<string, unknown> | undefined;
      if (!kitRow) throw new AppError('NOT_FOUND', 'Kit documental não encontrado.');
      kit = mapKitRow(kitRow);
    }

    const effectiveIdentityId = input.visualIdentityId ?? kit?.defaultVisualIdentityId ?? null;
    const effectiveLetterheadId = input.letterheadId ?? kit?.defaultLetterheadId ?? null;
    const format = input.outputFormat ?? 'pdf';
    if (input.mergeIntoSinglePdf && format === 'docx') {
      throw new AppError(
        'VALIDATION_ERROR',
        'A unificação em arquivo único do lote está disponível para PDF e PDF para Impressão.',
      );
    }

    const allTemplates = this.listStudioTemplates(sqlite, { includeArchived: true });
    const items: StudioBatchGenerateResultDto['items'] = [];
    const individualPdfBuffers: Buffer[] = [];

    for (const tplId of input.templateIds) {
      const tpl = allTemplates.find((t) => t.id === tplId);
      if (!tpl) throw new AppError('NOT_FOUND', `Modelo não encontrado (${tplId}).`);
      const docTitle = `${tpl.name} — ${clientRow.full_name}`.slice(0, 200);
      const exportTarget = input.exportDirPath
        ? path.join(
            input.exportDirPath,
            sanitizeWindowsFilename(`${docTitle}.${format === 'docx' ? 'docx' : 'pdf'}`),
          )
        : undefined;

      const generated = await this.generateStudioDocument(sqlite, vaultRootPath, dek, userId, {
        templateId: tpl.id,
        title: docTitle,
        clientId: input.clientId,
        caseId: input.caseId,
        processId: input.processId,
        visualIdentityId: effectiveIdentityId,
        letterheadId: effectiveLetterheadId,
        outputFormat: format,
        customVariables: input.customVariables,
        authorizeVisualSignature: input.authorizeVisualSignature,
        allowMissingFields: input.allowMissingFields,
        exportToPath: exportTarget,
      });

      items.push({
        generatedId: generated.id,
        documentId: generated.documentId!,
        templateId: tpl.id,
        title: generated.title,
        outputFormat: generated.outputFormat,
        missingFields: generated.missingFields,
        exportedPath: generated.exportedPath,
      });

      if (input.mergeIntoSinglePdf) {
        const docRow = sqlite
          .prepare('SELECT vault_original_relpath, sha256 FROM documents WHERE id = ?')
          .get(generated.documentId!) as { vault_original_relpath: string; sha256: string };
        individualPdfBuffers.push(
          this.vault.readDecrypted(vaultRootPath, dek, docRow.vault_original_relpath, docRow.sha256),
        );
      }
    }

    let mergedDocumentId: string | null = null;
    let mergedExportedPath: string | null = null;

    if (input.mergeIntoSinglePdf && individualPdfBuffers.length > 0) {
      const mergedPdf = await PDFDocument.create();
      const mergedTitle = (
        input.mergedTitle?.trim() ||
        `${kit ? kit.name : 'Kit Documental'} — ${clientRow.full_name}`
      ).slice(0, 200);
      mergedPdf.setTitle(mergedTitle);
      mergedPdf.setCreator('JurisFlow Document Studio Batch');

      for (const pdfBuf of individualPdfBuffers) {
        const srcPdf = await PDFDocument.load(pdfBuf);
        const copied = await mergedPdf.copyPages(srcPdf, srcPdf.getPageIndices());
        copied.forEach((p) => mergedPdf.addPage(p));
        pdfBuf.fill(0);
      }

      const mergedBuf = Buffer.from(await mergedPdf.save());
      const savedMerged = this.persistGeneratedBuffer(sqlite, vaultRootPath, dek, userId, {
        templateId: null,
        templateCategory: null,
        templateName: kit ? kit.name : 'Lote Unificado',
        clientId: input.clientId,
        caseId: input.caseId,
        processId: input.processId,
        title: mergedTitle,
        outputFormat: 'pdf',
        outputBuffer: mergedBuf,
        missingFields: [],
        resolvedVariables: {},
        renderedPreview: `Documento unificado contendo ${items.length} peças geradas em lote.`,
        exportToPath: input.exportMergedPath,
      });
      mergedDocumentId = savedMerged.documentId;
      mergedExportedPath = savedMerged.exportedPath;
    }

    this.audit.append(sqlite, {
      userId,
      action: 'studio.batch.generate',
      entityType: 'client',
      entityId: input.clientId,
      summary: {
        message: `Geração em lote concluída: ${items.length} documentos${mergedDocumentId ? ' + PDF único unificado' : ''}.`,
      },
    });

    return {
      generatedCount: items.length,
      items,
      mergedDocumentId,
      mergedExportedPath,
    };
  }
}
