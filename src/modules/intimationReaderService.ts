import fs from 'node:fs';
import path from 'node:path';
import type Database from 'better-sqlite3-multiple-ciphers';
import { AppError } from '@shared/errors';
import { onlyDigits } from '@core/validators';
import { parseIntimationText } from '@core/deadlines/intimationParser';
import type {
  IntimationMatchedProcessDto,
  IntimationParseResultDto,
} from '@shared/schemas/deadlines';
import { runOcrExtraction } from '@services/ocrRunner';
import type { AuditService } from '@services/auditService';
import { VaultService } from '@services/vaultService';

const vaultValidator = new VaultService();

const SUPPORTED_EXTS = new Set([
  '.pdf',
  '.txt',
  '.docx',
  '.png',
  '.jpg',
  '.jpeg',
  '.tif',
  '.tiff',
  '.webp',
]);

const MAX_INTIMATION_FILE_BYTES = 25 * 1024 * 1024;

export class IntimationReaderService {
  private readonly audit: AuditService;

  public constructor(audit: AuditService) {
    this.audit = audit;
  }

  public parseTextAndMatch(
    sqlite: Database.Database,
    userId: string,
    rawText: string,
    fileMeta?: { sourceFileName: string; extractionEngine: string },
  ): IntimationParseResultDto {
    const parsed = parseIntimationText(rawText);
    const candidateDigits = new Set(parsed.cnjCandidates.map((c) => onlyDigits(c)));

    let matchedProcess: IntimationMatchedProcessDto | null = null;
    if (candidateDigits.size > 0) {
      const rows = sqlite
        .prepare(
          `SELECT p.id AS process_id, p.cnj_number, p.court_or_organ, p.vara_or_unit,
                  lc.id AS case_id, lc.case_code, lc.title AS case_title,
                  c.id AS client_id, c.full_name AS client_name
           FROM processes p
           JOIN legal_cases lc ON lc.id = p.case_id
           JOIN clients c ON c.id = lc.client_id
           WHERE p.deleted_at IS NULL AND lc.deleted_at IS NULL AND p.cnj_number != ''`,
        )
        .all() as Array<{
        process_id: string;
        cnj_number: string;
        court_or_organ: string;
        vara_or_unit: string;
        case_id: string;
        case_code: string;
        case_title: string;
        client_id: string;
        client_name: string;
      }>;

      const hit = rows.find((r) => candidateDigits.has(onlyDigits(r.cnj_number)));
      if (hit) {
        matchedProcess = {
          processId: hit.process_id,
          cnjNumber: hit.cnj_number,
          courtOrOrgan: hit.court_or_organ,
          varaOrUnit: hit.vara_or_unit,
          caseId: hit.case_id,
          caseCode: hit.case_code,
          caseTitle: hit.case_title,
          clientId: hit.client_id,
          clientName: hit.client_name,
        };
      }
    }

    this.audit.append(sqlite, {
      userId,
      action: 'intimation.parsed',
      entityType: matchedProcess ? 'processes' : 'deadlines',
      entityId: matchedProcess?.processId ?? null,
      summary: {
        sourceSystem: parsed.sourceSystem,
        hasCnj: Boolean(parsed.primaryCnj),
        matchedLocalProcess: Boolean(matchedProcess),
        confidence: parsed.confidence,
        fromFile: Boolean(fileMeta?.sourceFileName),
      },
    });

    const cleanPreview = rawText.replace(/\s+/g, ' ').trim();
    return {
      ...parsed,
      matchedProcess,
      sourceFileName: fileMeta?.sourceFileName ?? null,
      extractionEngine: fileMeta?.extractionEngine ?? null,
      extractedTextPreview:
        cleanPreview.length > 1500 ? `${cleanPreview.slice(0, 1497)}...` : cleanPreview,
    };
  }

  public async parseFileAndMatch(
    sqlite: Database.Database,
    userId: string,
    rawFilePath: string,
  ): Promise<IntimationParseResultDto> {
    const resolved = path.resolve(rawFilePath);
    if (!fs.existsSync(resolved)) {
      throw new AppError('NOT_FOUND', 'Arquivo de intimação não encontrado.');
    }

    const stat = fs.statSync(resolved);
    if (!stat.isFile()) {
      throw new AppError('VALIDATION_ERROR', 'Selecione um arquivo válido (não uma pasta).');
    }

    if (stat.size <= 0 || stat.size > MAX_INTIMATION_FILE_BYTES) {
      throw new AppError(
        'VALIDATION_ERROR',
        'O arquivo da intimação deve ter entre 1 byte e 25 MB.',
      );
    }

    const ext = path.extname(resolved).toLowerCase();
    if (!SUPPORTED_EXTS.has(ext)) {
      throw new AppError(
        'VALIDATION_ERROR',
        `Extensão não suportada (${ext}). Use PDF, TXT, DOCX ou imagem (PNG/JPG/TIFF/WEBP).`,
      );
    }

    const buffer = fs.readFileSync(resolved);
    vaultValidator.validateFileBuffer(path.basename(resolved), buffer, MAX_INTIMATION_FILE_BYTES);
    const extracted = await runOcrExtraction(buffer, ext);
    if (!extracted.fullText.trim()) {
      throw new AppError(
        'VALIDATION_ERROR',
        'Não foi possível extrair texto legível deste arquivo. Tente colar o texto manualmente.',
      );
    }

    return this.parseTextAndMatch(sqlite, userId, extracted.fullText, {
      sourceFileName: path.basename(resolved),
      extractionEngine: extracted.engine,
    });
  }
}
