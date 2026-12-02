import { z } from 'zod';
import { templateCategorySchema, type TemplateCategory } from './productivity';
import type {
  LetterheadElement,
  LetterheadMarginsMm,
} from '../templates/letterheadModel';
import type {
  StudioDocumentAst,
  StudioPageConfig,
} from '../templates/studioDocument';

export const studioAssetKindSchema = z.enum([
  'logo_primary',
  'logo_secondary',
  'logo_transparent',
  'watermark',
  'signature',
  'initial',
  'letterhead_bg',
  'letterhead_source',
  'icon',
  'image',
]);

export type StudioAssetKind = z.infer<typeof studioAssetKindSchema>;

export const studioAssetImportSchema = z.object({
  filePath: z.string().trim().min(1),
  assetKind: studioAssetKindSchema,
  name: z.string().trim().min(1).max(160).optional(),
  tags: z.array(z.string().trim().max(40)).max(20).optional().default([]),
  replaceAssetId: z.string().min(1).optional(),
});

export interface StudioAssetDto {
  id: string;
  assetKind: StudioAssetKind;
  name: string;
  originalFilename: string;
  mimeType: string;
  extension: string;
  byteSize: number;
  sha256: string;
  widthPx: number | null;
  heightPx: number | null;
  tags: string[];
  isArchived: boolean;
  createdAt: string;
  updatedAt: string;
}

export const visualIdentitySaveSchema = z.object({
  id: z.string().min(1).optional(),
  name: z.string().trim().min(2).max(140),
  isDefault: z.boolean().optional().default(false),
  officeName: z.string().trim().max(200).optional().default(''),
  lawyerName: z.string().trim().max(180).optional().default(''),
  oabDisplay: z.string().trim().max(60).optional().default(''),
  cpfCnpj: z.string().trim().max(32).optional().default(''),
  address: z.string().trim().max(400).optional().default(''),
  phone: z.string().trim().max(60).optional().default(''),
  whatsapp: z.string().trim().max(60).optional().default(''),
  email: z.string().trim().max(160).optional().default(''),
  website: z.string().trim().max(240).optional().default(''),
  socialLinks: z.record(z.string(), z.string().max(240)).optional().default({}),
  primaryColor: z.string().regex(/^#[0-9A-Fa-f]{6}$/).optional().default('#14263D'),
  secondaryColor: z.string().regex(/^#[0-9A-Fa-f]{6}$/).optional().default('#D7B57A'),
  accentColor: z.string().regex(/^#[0-9A-Fa-f]{6}$/).optional().default('#1E3A5F'),
  textColor: z.string().regex(/^#[0-9A-Fa-f]{6}$/).optional().default('#1E293B'),
  fontFamily: z.string().trim().min(2).max(80).optional().default('Calibri'),
  headerText: z.string().trim().max(600).optional().default(''),
  footerText: z.string().trim().max(600).optional().default(''),
  institutionalNote: z.string().trim().max(1000).optional().default(''),
  primaryLogoAssetId: z.string().min(1).nullable().optional(),
  secondaryLogoAssetId: z.string().min(1).nullable().optional(),
  transparentLogoAssetId: z.string().min(1).nullable().optional(),
  watermarkAssetId: z.string().min(1).nullable().optional(),
  signatureAssetId: z.string().min(1).nullable().optional(),
  initialAssetId: z.string().min(1).nullable().optional(),
  defaultLetterheadId: z.string().min(1).nullable().optional(),
});

export interface VisualIdentityDto {
  id: string;
  name: string;
  isDefault: boolean;
  officeName: string;
  lawyerName: string;
  oabDisplay: string;
  cpfCnpj: string;
  address: string;
  phone: string;
  whatsapp: string;
  email: string;
  website: string;
  socialLinks: Record<string, string>;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  textColor: string;
  fontFamily: string;
  headerText: string;
  footerText: string;
  institutionalNote: string;
  primaryLogoAssetId: string | null;
  secondaryLogoAssetId: string | null;
  transparentLogoAssetId: string | null;
  watermarkAssetId: string | null;
  signatureAssetId: string | null;
  initialAssetId: string | null;
  defaultLetterheadId: string | null;
  createdAt: string;
  updatedAt: string;
}

export const letterheadMarginsSchema = z.object({
  topMm: z.number().min(5).max(80),
  rightMm: z.number().min(5).max(60),
  bottomMm: z.number().min(5).max(80),
  leftMm: z.number().min(5).max(60),
});

export const letterheadElementSchema = z.object({
  id: z.string().min(1),
  type: z.enum([
    'logo',
    'image',
    'text',
    'line',
    'rect',
    'circle',
    'signature',
    'watermark',
    'qrcode',
    'contact_block',
    'accent_bar',
  ]),
  label: z.string().max(120),
  xMm: z.number().min(-50).max(260),
  yMm: z.number().min(-50).max(340),
  widthMm: z.number().min(0.2).max(260),
  heightMm: z.number().min(0.2).max(340),
  rotationDeg: z.number().min(-360).max(360).optional(),
  zIndex: z.number().int().min(-10).max(200),
  locked: z.boolean(),
  opacity: z.number().min(0).max(1),
  color: z.string().max(32).optional(),
  fillColor: z.string().max(32).optional(),
  strokeColor: z.string().max(32).optional(),
  strokeWidthPt: z.number().min(0.1).max(20).optional(),
  fontFamily: z.string().max(80).optional(),
  fontSizePt: z.number().min(5).max(72).optional(),
  fontWeight: z.enum(['normal', 'bold']).optional(),
  align: z.enum(['left', 'center', 'right']).optional(),
  text: z.string().max(2000).optional(),
  assetKind: z
    .enum(['primary_logo', 'secondary_logo', 'transparent_logo', 'watermark', 'signature', 'custom'])
    .optional(),
  assetId: z.string().nullable().optional(),
  qrContent: z.string().max(300).optional(),
});

export const letterheadSaveSchema = z.object({
  id: z.string().min(1).optional(),
  name: z.string().trim().min(2).max(160),
  styleKey: z.string().trim().max(60).optional().default('custom'),
  description: z.string().trim().max(500).optional().default(''),
  isDefault: z.boolean().optional().default(false),
  defaultForCategory: templateCategorySchema.nullable().optional(),
  margins: letterheadMarginsSchema.optional().default({ topMm: 28, rightMm: 22, bottomMm: 24, leftMm: 25 }),
  headerFirstPageOnly: z.boolean().optional().default(false),
  differentContinuationHeader: z.boolean().optional().default(false),
  showPageNumbers: z.boolean().optional().default(true),
  backgroundAssetId: z.string().min(1).nullable().optional(),
  backgroundOpacity: z.number().min(0.05).max(1).optional().default(1),
  backgroundFit: z.enum(['cover', 'contain', 'header_only']).optional().default('cover'),
  elements: z.array(letterheadElementSchema).max(100),
  continuationElements: z.array(letterheadElementSchema).max(60).optional().default([]),
  footerElements: z.array(letterheadElementSchema).max(60).optional().default([]),
});

export const letterheadImportSchema = z.object({
  filePath: z.string().trim().min(1),
  name: z.string().trim().min(2).max(160).optional(),
  backgroundOpacity: z.number().min(0.05).max(1).optional().default(1),
  backgroundFit: z.enum(['cover', 'contain', 'header_only']).optional().default('cover'),
  margins: letterheadMarginsSchema.optional(),
});

export interface LetterheadTemplateDto {
  id: string;
  name: string;
  styleKey: string;
  description: string;
  isSystem: boolean;
  isDefault: boolean;
  defaultForCategory: TemplateCategory | null;
  pageSize: 'A4';
  margins: LetterheadMarginsMm;
  headerFirstPageOnly: boolean;
  differentContinuationHeader: boolean;
  showPageNumbers: boolean;
  backgroundAssetId: string | null;
  backgroundOpacity: number;
  backgroundFit: 'cover' | 'contain' | 'header_only';
  sourceAssetId: string | null;
  sourceFormat: 'canvas' | 'png' | 'jpg' | 'svg' | 'pdf' | 'docx';
  elements: LetterheadElement[];
  continuationElements: LetterheadElement[];
  footerElements: LetterheadElement[];
  createdAt: string;
  updatedAt: string;
}

export const studioTemplateSaveSchema = z.object({
  id: z.string().min(1).optional(),
  name: z.string().trim().min(2).max(200),
  category: templateCategorySchema,
  kind: z.enum(['template', 'snippet']).optional().default('template'),
  legalAreaCode: z.string().trim().max(60).optional().default(''),
  description: z.string().trim().max(500).optional().default(''),
  purpose: z.string().trim().max(500).optional().default(''),
  bodyTemplate: z.string().trim().min(5).max(180000),
  richContentJson: z.string().max(400000).nullable().optional(),
  pageConfigJson: z.string().max(4000).nullable().optional(),
  defaultLetterheadId: z.string().min(1).nullable().optional(),
  changeNote: z.string().trim().max(300).optional().default('Atualização no Estúdio'),
});

export interface DocumentTemplateVersionDto {
  id: string;
  templateId: string;
  versionNumber: number;
  bodyTemplate: string;
  richContentJson: string | null;
  changeNote: string;
  createdBy: string | null;
  createdAt: string;
}

export const documentDraftSaveSchema = z.object({
  id: z.string().min(1).optional(),
  templateId: z.string().min(1).nullable().optional(),
  title: z.string().trim().min(1).max(200),
  clientId: z.string().min(1).nullable().optional(),
  caseId: z.string().min(1).nullable().optional(),
  processId: z.string().min(1).nullable().optional(),
  visualIdentityId: z.string().min(1).nullable().optional(),
  letterheadId: z.string().min(1).nullable().optional(),
  bodyText: z.string().max(180000).optional().default(''),
  richContentJson: z.string().max(400000).nullable().optional(),
  pageConfigJson: z.string().max(4000).nullable().optional(),
  customVariables: z.record(z.string(), z.string()).optional().default({}),
  signatureAuthorized: z.boolean().optional().default(false),
});

export interface DocumentDraftDto {
  id: string;
  templateId: string | null;
  title: string;
  clientId: string | null;
  caseId: string | null;
  processId: string | null;
  visualIdentityId: string | null;
  letterheadId: string | null;
  bodyText: string;
  richContentJson: string | null;
  pageConfigJson: string | null;
  customVariables: Record<string, string>;
  signatureAuthorized: boolean;
  updatedBy: string | null;
  updatedAt: string;
}

export const documentKitSaveSchema = z.object({
  id: z.string().min(1).optional(),
  name: z.string().trim().min(2).max(160),
  description: z.string().trim().max(500).optional().default(''),
  category: z.string().trim().min(2).max(60).optional().default('atendimento'),
  templateIds: z.array(z.string().min(1)).min(1).max(30),
  defaultLetterheadId: z.string().min(1).nullable().optional(),
  defaultVisualIdentityId: z.string().min(1).nullable().optional(),
});

export interface DocumentKitDto {
  id: string;
  name: string;
  description: string;
  category: string;
  templateIds: string[];
  defaultLetterheadId: string | null;
  defaultVisualIdentityId: string | null;
  isSystem: boolean;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export const studioGenerateSchema = z.object({
  templateId: z.string().min(1).nullable().optional(),
  title: z.string().trim().min(2).max(200),
  clientId: z.string().min(1).nullable().optional(),
  caseId: z.string().min(1).nullable().optional(),
  processId: z.string().min(1).nullable().optional(),
  visualIdentityId: z.string().min(1).nullable().optional(),
  letterheadId: z.string().min(1).nullable().optional(),
  outputFormat: z.enum(['docx', 'pdf', 'pdf_print']),
  ast: z.custom<StudioDocumentAst>((v) => typeof v === 'object' && v !== null && 'blocks' in (v as object)).optional(),
  overrideBodyText: z.string().max(180000).optional(),
  pageConfig: z.custom<StudioPageConfig>((v) => typeof v === 'object' && v !== null).optional(),
  customVariables: z.record(z.string(), z.string()).optional().default({}),
  authorizeVisualSignature: z.boolean().optional().default(false),
  allowMissingFields: z.boolean().optional().default(false),
  exportToPath: z.string().trim().min(1).optional(),
});

export const studioBatchPreviewSchema = z.object({
  kitId: z.string().min(1).nullable().optional(),
  templateIds: z.array(z.string().min(1)).optional().default([]),
  clientId: z.string().min(1),
  caseId: z.string().min(1).nullable().optional(),
  processId: z.string().min(1).nullable().optional(),
  visualIdentityId: z.string().min(1).nullable().optional(),
  customVariables: z.record(z.string(), z.string()).optional().default({}),
});

export interface StudioBatchPreviewItem {
  templateId: string;
  templateName: string;
  category: TemplateCategory;
  missingFields: string[];
  hasVisualSignature: boolean;
}

export interface StudioBatchPreviewDto {
  resolvedVariables: Record<string, string>;
  items: StudioBatchPreviewItem[];
  allMissingFields: string[];
}

export const studioBatchGenerateSchema = z.object({
  kitId: z.string().min(1).nullable().optional(),
  templateIds: z.array(z.string().min(1)).min(1).max(30),
  clientId: z.string().min(1),
  caseId: z.string().min(1).nullable().optional(),
  processId: z.string().min(1).nullable().optional(),
  visualIdentityId: z.string().min(1).nullable().optional(),
  letterheadId: z.string().min(1).nullable().optional(),
  outputFormat: z.enum(['docx', 'pdf', 'pdf_print']).optional().default('pdf'),
  mergeIntoSinglePdf: z.boolean().optional().default(false),
  mergedTitle: z.string().trim().max(200).optional(),
  customVariables: z.record(z.string(), z.string()).optional().default({}),
  authorizeVisualSignature: z.boolean().optional().default(false),
  allowMissingFields: z.boolean().optional().default(false),
  exportMergedPath: z.string().trim().min(1).optional(),
  exportDirPath: z.string().trim().min(1).optional(),
});

export interface StudioBatchGenerateResultDto {
  generatedCount: number;
  items: Array<{
    generatedId: string;
    documentId: string;
    templateId: string;
    title: string;
    outputFormat: 'docx' | 'pdf';
    missingFields: string[];
    exportedPath: string | null;
  }>;
  mergedDocumentId: string | null;
  mergedExportedPath: string | null;
}
