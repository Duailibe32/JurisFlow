import { z } from 'zod';

export const importPathsSchema = z.object({
  paths: z.array(z.string().min(1)).min(1, 'Selecione ao menos um arquivo ou pasta.'),
  sourceType: z.enum(['drag_drop', 'folder_import', 'watched_folder']).default('drag_drop'),
});

export const approveReviewSchema = z.object({
  reviewId: z.string().min(1),
  docTypeCode: z.string().min(1),
  clientId: z.string().min(1, 'Selecione o cliente de destino.'),
  caseId: z.string().nullable().default(null),
  legalAreaId: z.string().min(1, 'Selecione a área jurídica.'),
  subfolderCode: z.string().min(2).max(2),
  standardizedName: z.string().trim().min(2, 'Informe o nome padronizado.').max(140),
  processId: z.string().nullable().default(null),
});

export const batchApproveSchema = z.object({
  reviewIds: z.array(z.string().min(1)).min(1),
});

export const rejectReviewSchema = z.object({
  reviewId: z.string().min(1),
  reason: z.string().trim().max(300).default('Rejeitado na triagem'),
});

export const exportFoldersSchema = z.object({
  targetDir: z.string().min(1, 'Selecione a pasta de destino.'),
  clientId: z.string().optional(),
  caseId: z.string().optional(),
});

export const buildDossierSchema = z.object({
  documentIds: z.array(z.string().min(1)).min(1, 'Selecione ao menos um documento.'),
  title: z.string().trim().min(2, 'Informe o título do dossiê.').max(120),
  preset: z
    .enum([
      'complete',
      'personal',
      'previdenciario',
      'evidence',
      'filing',
      'volumes',
      'zip_package',
    ])
    .default('complete'),
  clientId: z.string().nullable().default(null),
  caseId: z.string().nullable().default(null),
  includeCover: z.boolean().default(true),
  includeIndex: z.boolean().default(true),
  includePageNumbers: z.boolean().default(true),
  maxVolumeSizeMb: z.number().min(0.5).max(100).nullable().default(null),
  saveToCaseVault: z.boolean().default(true),
  exportTargetDir: z.string().nullable().default(null),
});

export const pdfFilingPresetSchema = z.enum(['pje_1_5mb', 'eproc_3mb', 'inss_5mb', 'custom']);
export type PdfFilingPreset = z.infer<typeof pdfFilingPresetSchema>;

export const pdfOptimizeSchema = z.object({
  documentId: z.string().min(1),
  preset: pdfFilingPresetSchema.default('pje_1_5mb'),
  customMaxSizeMb: z.number().min(0.2).max(50).nullable().optional(),
  splitIfExceedsLimit: z.boolean().default(true),
  convertToGrayscale: z.boolean().default(false),
  saveToVault: z.boolean().default(true),
  exportTargetDir: z.string().nullable().default(null),
  outputBaseName: z.string().trim().min(2).max(110).optional(),
});
export type PdfOptimizeInput = z.input<typeof pdfOptimizeSchema>;

export const pdfExtractPagesSchema = z.object({
  documentId: z.string().min(1),
  pages: z.array(z.number().int().min(1)).min(1),
  rotationDegrees: z.number().int().refine((v) => [0, 90, 180, 270].includes(v)).default(0),
  outputName: z.string().trim().min(2).max(120),
  saveToVault: z.boolean().default(true),
});

export const pdfRedactionSchema = z.object({
  documentId: z.string().min(1),
  redactions: z
    .array(
      z.object({
        page: z.number().int().min(1),
        xRatio: z.number().min(0).max(1),
        yRatio: z.number().min(0).max(1),
        widthRatio: z.number().min(0.01).max(1),
        heightRatio: z.number().min(0.01).max(1),
      }),
    )
    .min(1),
  outputName: z.string().trim().min(2).max(120),
});

export const applyChecklistSchema = z.object({
  caseId: z.string().min(1),
  templateId: z.string().min(1),
});

export const toggleCaseChecklistItemSchema = z.object({
  itemId: z.string().min(1),
  status: z.enum(['missing', 'provided', 'not_applicable']),
  linkedDocumentId: z.string().nullable().optional(),
});

export const addCaseChecklistItemSchema = z.object({
  caseChecklistId: z.string().min(1),
  title: z.string().trim().min(2).max(160),
  docTypeCode: z.string().default('desconhecido'),
  requirementLevel: z.enum(['suggested', 'conditional', 'mandatory_by_user']).default('mandatory_by_user'),
});

// === DTOs ===

export interface ImportBatchSummaryDto {
  batchId: string;
  totalFiles: number;
  processedFiles: number;
  pendingReviewFiles: number;
  failedFiles: number;
  status: string;
  failures: Array<{ filename: string; reason: string }>;
}

export interface ReviewQueueItemDto {
  reviewId: string;
  documentId: string;
  originalFilename: string;
  extension: string;
  byteSize: number;
  sha256: string;
  hasDigitalSignature: boolean;
  hasSearchableText: boolean;
  pageCount: number;
  ocrEngine: string;
  ocrConfidence: number;
  suggestedDocType: string;
  suggestedDocLabel: string;
  classificationConfidence: number;
  isAmbiguous: boolean;
  ambiguityReason: string;
  suggestedClientId: string | null;
  suggestedClientName: string | null;
  suggestedCaseId: string | null;
  suggestedAreaId: string | null;
  suggestedSubfolderCode: string;
  suggestedFilename: string;
  duplicateOfDocumentId: string | null;
  warnings: string[];
  reviewStatus: string;
  createdAt: string;
}

export interface ReviewDetailDto extends ReviewQueueItemDto {
  ocrText: string;
  extractedEntities: Array<{
    field: string;
    value: string;
    page: number;
    snippet: string;
    rule: string;
  }>;
  candidateHolders: Array<{
    clientId: string;
    fullName: string;
    matchedBy: string;
    page: number;
  }>;
}

export interface DocumentPreviewDto {
  documentId: string;
  filename: string;
  mimeType: string;
  extension: string;
  base64Data: string;
  hasDigitalSignature: boolean;
  ocrText: string;
}

export interface DocumentItemDto {
  id: string;
  linkId: string | null;
  originalFilename: string;
  standardizedName: string;
  docTypeCode: string;
  mimeType: string;
  extension: string;
  byteSize: number;
  sha256: string;
  hasDigitalSignature: boolean;
  hasSearchableText: boolean;
  pageCount: number;
  clientId: string | null;
  clientName: string | null;
  caseId: string | null;
  caseCode: string | null;
  caseTitle: string | null;
  legalAreaId: string | null;
  legalAreaName: string | null;
  subfolderCode: string;
  status: string;
  createdAt: string;
}

export interface DocumentVersionDto {
  id: string;
  versionNumber: number;
  versionKind: string;
  sha256: string;
  byteSize: number;
  preservesSignature: boolean;
  notes: string;
  createdAt: string;
}

export interface FolderExportResultDto {
  rootPath: string;
  exportedCount: number;
  files: string[];
}

export interface DossierResultDto {
  title: string;
  outputDocumentIds: string[];
  exportedPaths: string[];
  volumesCount: number;
  signatureWarnings: string[];
  zipPath: string | null;
}

export interface RedactionResultDto {
  newDocumentId: string;
  verifiedTextRemoved: boolean;
  preservesSignature: boolean;
}

export interface PdfOptimizeVolumeDto {
  filename: string;
  documentId: string | null;
  exportedPath: string | null;
  byteSize: number;
  pageCount: number;
  withinLimit: boolean;
}

export interface PdfOptimizeResultDto {
  sourceDocumentId: string;
  preset: PdfFilingPreset;
  targetMaxMb: number;
  targetMaxBytes: number;
  originalBytes: number;
  finalTotalBytes: number;
  reductionPercent: number;
  meetsLimit: boolean;
  strategyApplied: string;
  signatureWarning: string | null;
  volumes: PdfOptimizeVolumeDto[];
}

export interface ChecklistTemplateDto {
  id: string;
  legalAreaId: string;
  legalAreaName: string;
  demandType: string;
  name: string;
  description: string;
  items: Array<{
    id: string;
    docTypeCode: string;
    title: string;
    requirementLevel: string;
    sortOrder: number;
  }>;
}

export interface CaseChecklistDto {
  id: string;
  caseId: string;
  templateId: string | null;
  templateName: string | null;
  completionPercent: number;
  items: Array<{
    id: string;
    title: string;
    docTypeCode: string;
    requirementLevel: 'suggested' | 'conditional' | 'mandatory_by_user';
    status: 'missing' | 'provided' | 'not_applicable';
    linkedDocumentId: string | null;
  }>;
  missingMessage: string;
}
