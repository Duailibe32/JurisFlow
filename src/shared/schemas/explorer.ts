import { z } from 'zod';

const id = z.string().trim().min(1).max(80);

/** Nome de pasta virtual: sem caracteres reservados do Windows, sem controle, sem "." / "..". */
export const explorerFolderNameSchema = z
  .string()
  .trim()
  .min(1, 'Informe o nome da pasta.')
  .max(120, 'Nome de pasta muito longo (máximo 120 caracteres).')
  // eslint-disable-next-line no-control-regex
  .refine((v) => !/[<>:"/\\|?*\u0000-\u001f]/.test(v), 'O nome não pode conter < > : " / \\ | ? *')
  .refine((v) => v !== '.' && v !== '..', 'Nome de pasta inválido.');

export const explorerCreateFolderSchema = z.object({
  name: explorerFolderNameSchema,
  parentId: id.nullable().optional(),
  clientId: id.nullable().optional(),
  caseId: id.nullable().optional(),
});

export const explorerRenameFolderSchema = z.object({ id, name: explorerFolderNameSchema });
export const explorerMoveFolderSchema = z.object({ id, newParentId: id.nullable() });
export const explorerFolderIdSchema = z.object({ id });
export const explorerSetArchivedSchema = z.object({ id, archived: z.boolean() });

export const explorerItemsSchema = z.object({
  folderId: id,
  documentIds: z.array(id).min(1).max(500),
});

export const explorerTransferSchema = z.object({
  fromFolderId: id.nullable(),
  toFolderId: id,
  documentIds: z.array(id).min(1).max(500),
  mode: z.enum(['copy', 'move']),
});

export const explorerExportFolderSchema = z.object({
  folderId: id,
  targetDir: z.string().trim().min(1).max(1024),
});

export const explorerDocumentIdSchema = z.object({ documentId: id });
export const explorerExportDocumentSchema = z.object({ documentId: id, targetDir: z.string().trim().min(1).max(1024) });

export interface ExplorerFolderDto {
  id: string;
  parentId: string | null;
  name: string;
  clientId: string | null;
  clientName: string | null;
  caseId: string | null;
  caseTitle: string | null;
  isFavorite: boolean;
  archivedAt: string | null;
  deletedAt: string | null;
  itemCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface ExplorerStateDto {
  folders: ExplorerFolderDto[];
  /** folderId -> documentIds (somente pastas não excluídas). */
  items: Record<string, string[]>;
  favoriteDocumentIds: string[];
}

export interface ExplorerFolderSuggestionDto {
  folderId: string;
  folderPath: string;
  confidence: 'alta' | 'baixa';
  reason: string;
}

export interface ExplorerTransferResultDto {
  affected: number;
  /** Operação inversa para "Desfazer". */
  undo:
    | { kind: 'move'; fromFolderId: string; toFolderId: string; documentIds: string[] }
    | { kind: 'remove'; folderId: string; documentIds: string[] }
    | null;
}

/** Busca pelo conteúdo (texto extraído/OCR). */
export const explorerContentSearchSchema = z.object({
  query: z.string().trim().min(2).max(200),
  limit: z.number().int().min(1).max(1000).optional(),
});

export interface ExplorerContentHitDto {
  documentId: string;
  /** Trecho com os termos encontrados entre colchetes. */
  snippet: string;
}

/** Miniaturas persistidas (data URL PNG/JPEG gerada localmente, até ~400 KB). */
export const explorerThumbnailGetSchema = z.object({
  documentIds: z.array(id).min(1).max(200),
  width: z.number().int().min(32).max(640),
});
export const explorerThumbnailSaveSchema = z.object({
  documentId: id,
  width: z.number().int().min(32).max(640),
  dataUrl: z
    .string()
    .max(400_000)
    .regex(/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/, 'Miniatura inválida.'),
});

/** Memória de campos do modal de revisão. */
export const reviewMemoryGetSchema = z.object({ clientId: id.nullable(), processId: id.nullable() });
export const reviewMemoryRememberSchema = z.object({
  clientId: id.nullable(),
  processId: id.nullable(),
  values: z.record(z.string().trim().min(1).max(120), z.string().max(500)),
});
