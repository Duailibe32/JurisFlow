import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type Database from 'better-sqlite3-multiple-ciphers';
import { AppError } from '@shared/errors';
import { sha256Hex } from '@security/crypto';
import type {
  AppointmentRecordDto,
} from '@shared/schemas/productivity';
import type { AuditService } from '@services/auditService';
import type { VaultService } from '@services/vaultService';

const ALLOWED_AUDIO_EXTENSIONS = new Set(['.wav', '.mp3', '.m4a', '.ogg', '.webm']);
const AUDIO_MIME_MAP: Record<string, string> = {
  '.wav': 'audio/wav',
  '.mp3': 'audio/mpeg',
  '.m4a': 'audio/mp4',
  '.ogg': 'audio/ogg',
  '.webm': 'audio/webm',
};
const MAX_AUDIO_BYTES = 50 * 1024 * 1024;

function hasValidAudioMagic(ext: string, buffer: Buffer): boolean {
  if (buffer.length < 12) return false;
  if (ext === '.wav') {
    return (
      buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buffer.subarray(8, 12).toString('ascii') === 'WAVE'
    );
  }
  if (ext === '.mp3') {
    const isId3 = buffer.subarray(0, 3).toString('ascii') === 'ID3';
    const isSync = buffer[0] === 0xff && ((buffer[1] ?? 0) & 0xe0) === 0xe0;
    return isId3 || isSync;
  }
  if (ext === '.m4a') {
    return buffer.subarray(4, 8).toString('ascii') === 'ftyp';
  }
  if (ext === '.ogg') {
    return buffer.subarray(0, 4).toString('ascii') === 'OggS';
  }
  if (ext === '.webm') {
    return (
      buffer[0] === 0x1a &&
      buffer[1] === 0x45 &&
      buffer[2] === 0xdf &&
      buffer[3] === 0xa3
    );
  }
  return false;
}

interface RawAppointmentRow {
  id: string;
  client_id: string | null;
  client_name: string | null;
  case_id: string | null;
  case_title: string | null;
  legal_area_id: string | null;
  legal_area_name: string | null;
  title: string;
  prospect_name: string;
  prospect_phone: string;
  channel: 'presencial' | 'video' | 'telefone' | 'whatsapp';
  attendance_at: string;
  summary: string;
  facts_text: string;
  client_goal: string;
  pending_documents_json: string;
  next_steps: string;
  next_attendance_at: string | null;
  calendar_event_id: string | null;
  status: 'agendado' | 'em_andamento' | 'realizado' | 'convertido' | 'cancelado';
  audio_consent_recorded: number;
  audio_consent_text: string;
  audio_document_id: string | null;
  audio_transcript: string;
  created_by_user_id: string;
  created_at: string;
  updated_at: string;
}

function parsePendingDocs(jsonStr: string): string[] {
  try {
    const parsed: unknown = JSON.parse(jsonStr);
    if (Array.isArray(parsed)) {
      return parsed.filter((x): x is string => typeof x === 'string');
    }
    return [];
  } catch {
    return [];
  }
}

function mapRow(row: RawAppointmentRow): AppointmentRecordDto {
  return {
    id: row.id,
    clientId: row.client_id,
    clientName: row.client_name,
    caseId: row.case_id,
    caseTitle: row.case_title,
    legalAreaId: row.legal_area_id,
    legalAreaName: row.legal_area_name,
    title: row.title,
    prospectName: row.prospect_name,
    prospectPhone: row.prospect_phone,
    channel: row.channel,
    attendanceAt: row.attendance_at,
    summary: row.summary,
    factsText: row.facts_text,
    clientGoal: row.client_goal,
    pendingDocuments: parsePendingDocs(row.pending_documents_json),
    nextSteps: row.next_steps,
    nextAttendanceAt: row.next_attendance_at,
    calendarEventId: row.calendar_event_id,
    status: row.status,
    audioConsentRecorded: row.audio_consent_recorded === 1,
    audioConsentText: row.audio_consent_text,
    audioDocumentId: row.audio_document_id,
    audioTranscript: row.audio_transcript,
    createdByUserId: row.created_by_user_id,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export class AppointmentsService {
  private readonly vault: VaultService;
  private readonly audit: AuditService;

  public constructor(vault: VaultService, audit: AuditService) {
    this.vault = vault;
    this.audit = audit;
  }

  public list(
    sqlite: Database.Database,
    filters: { clientId?: string; caseId?: string; status?: string; search?: string } = {},
  ): AppointmentRecordDto[] {
    const rows = sqlite
      .prepare(
        `SELECT a.*, c.full_name AS client_name, lc.title AS case_title, la.name AS legal_area_name
         FROM appointments a
         LEFT JOIN clients c ON c.id = a.client_id
         LEFT JOIN legal_cases lc ON lc.id = a.case_id
         LEFT JOIN legal_areas la ON la.id = a.legal_area_id
         ORDER BY a.attendance_at DESC, a.created_at DESC`,
      )
      .all() as RawAppointmentRow[];

    const searchLower = filters.search?.trim().toLowerCase() ?? '';
    return rows
      .filter((r) => {
        if (filters.clientId && r.client_id !== filters.clientId) return false;
        if (filters.caseId && r.case_id !== filters.caseId) return false;
        if (filters.status && filters.status !== 'all' && r.status !== filters.status) return false;
        if (searchLower) {
          const hay = `${r.title} ${r.prospect_name} ${r.client_name ?? ''} ${r.summary} ${r.facts_text}`.toLowerCase();
          if (!hay.includes(searchLower)) return false;
        }
        return true;
      })
      .map(mapRow);
  }

  public getById(sqlite: Database.Database, id: string): AppointmentRecordDto {
    const row = sqlite
      .prepare(
        `SELECT a.*, c.full_name AS client_name, lc.title AS case_title, la.name AS legal_area_name
         FROM appointments a
         LEFT JOIN clients c ON c.id = a.client_id
         LEFT JOIN legal_cases lc ON lc.id = a.case_id
         LEFT JOIN legal_areas la ON la.id = a.legal_area_id
         WHERE a.id = ?`,
      )
      .get(id) as RawAppointmentRow | undefined;

    if (!row) {
      throw new AppError('NOT_FOUND', 'Atendimento não encontrado.');
    }
    return mapRow(row);
  }

  public create(
    sqlite: Database.Database,
    userId: string,
    input: {
      clientId?: string | null;
      caseId?: string | null;
      legalAreaId?: string | null;
      title: string;
      prospectName?: string;
      prospectPhone?: string;
      channel?: 'presencial' | 'video' | 'telefone' | 'whatsapp';
      attendanceAt: string;
      summary?: string;
      factsText?: string;
      clientGoal?: string;
      pendingDocuments?: string[];
      nextSteps?: string;
      nextAttendanceAt?: string | null;
      status?: 'agendado' | 'em_andamento' | 'realizado' | 'convertido' | 'cancelado';
    },
  ): AppointmentRecordDto {
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    let calendarEventId: string | null = null;

    const tx = sqlite.transaction(() => {
      if (input.nextAttendanceAt && input.nextAttendanceAt.trim().length > 0) {
        calendarEventId = crypto.randomUUID();
        sqlite
          .prepare(
            `INSERT INTO calendar_events (
              id, event_kind, title, description, start_at, end_at, all_day,
              client_id, case_id, process_id, deadline_id, hearing_id,
              created_at, updated_at, deleted_at
            ) VALUES (?, 'appointment_followup', ?, ?, ?, NULL, 0, ?, ?, NULL, NULL, NULL, ?, ?, NULL)`,
          )
          .run(
            calendarEventId,
            `Retorno: ${input.title}`,
            input.nextSteps ?? input.summary ?? '',
            input.nextAttendanceAt.trim(),
            input.clientId ?? null,
            input.caseId ?? null,
            now,
            now,
          );
      }

      sqlite
        .prepare(
          `INSERT INTO appointments (
            id, client_id, case_id, legal_area_id, title, prospect_name, prospect_phone,
            channel, attendance_at, summary, facts_text, client_goal, pending_documents_json,
            next_steps, next_attendance_at, calendar_event_id, status,
            audio_consent_recorded, audio_consent_text, audio_document_id, audio_transcript,
            created_by_user_id, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, '', NULL, '', ?, ?, ?)`,
        )
        .run(
          id,
          input.clientId ?? null,
          input.caseId ?? null,
          input.legalAreaId ?? null,
          input.title.trim(),
          (input.prospectName ?? '').trim(),
          (input.prospectPhone ?? '').trim(),
          input.channel ?? 'presencial',
          input.attendanceAt.trim(),
          (input.summary ?? '').trim(),
          (input.factsText ?? '').trim(),
          (input.clientGoal ?? '').trim(),
          JSON.stringify(input.pendingDocuments ?? []),
          (input.nextSteps ?? '').trim(),
          input.nextAttendanceAt?.trim() || null,
          calendarEventId,
          input.status ?? 'realizado',
          userId,
          now,
          now,
        );

      this.audit.append(sqlite, {
        userId,
        action: 'appointment.create',
        entityType: 'appointment',
        entityId: id,
        summary: { message: `Atendimento registrado: ${input.title.trim()}` },
      });
    });

    tx();
    return this.getById(sqlite, id);
  }

  public update(
    sqlite: Database.Database,
    userId: string,
    input: {
      id: string;
      clientId?: string | null;
      caseId?: string | null;
      legalAreaId?: string | null;
      title?: string;
      prospectName?: string;
      prospectPhone?: string;
      channel?: 'presencial' | 'video' | 'telefone' | 'whatsapp';
      attendanceAt?: string;
      summary?: string;
      factsText?: string;
      clientGoal?: string;
      pendingDocuments?: string[];
      nextSteps?: string;
      nextAttendanceAt?: string | null;
      status?: 'agendado' | 'em_andamento' | 'realizado' | 'convertido' | 'cancelado';
    },
  ): AppointmentRecordDto {
    const existing = this.getById(sqlite, input.id);
    const now = new Date().toISOString();

    const nextClientId = input.clientId !== undefined ? input.clientId : existing.clientId;
    const nextCaseId = input.caseId !== undefined ? input.caseId : existing.caseId;
    const nextAreaId = input.legalAreaId !== undefined ? input.legalAreaId : existing.legalAreaId;
    const nextTitle = input.title !== undefined ? input.title.trim() : existing.title;
    const nextReturnAt =
      input.nextAttendanceAt !== undefined
        ? input.nextAttendanceAt?.trim() || null
        : existing.nextAttendanceAt;
    const nextSteps = input.nextSteps !== undefined ? input.nextSteps.trim() : existing.nextSteps;
    const nextSummary = input.summary !== undefined ? input.summary.trim() : existing.summary;

    let calendarEventId = existing.calendarEventId;

    const tx = sqlite.transaction(() => {
      if (nextReturnAt) {
        if (calendarEventId) {
          sqlite
            .prepare(
              `UPDATE calendar_events
               SET title = ?, description = ?, start_at = ?, client_id = ?, case_id = ?, updated_at = ?, deleted_at = NULL
               WHERE id = ?`,
            )
            .run(
              `Retorno: ${nextTitle}`,
              nextSteps || nextSummary,
              nextReturnAt,
              nextClientId,
              nextCaseId,
              now,
              calendarEventId,
            );
        } else {
          calendarEventId = crypto.randomUUID();
          sqlite
            .prepare(
              `INSERT INTO calendar_events (
                id, event_kind, title, description, start_at, end_at, all_day,
                client_id, case_id, process_id, deadline_id, hearing_id,
                created_at, updated_at, deleted_at
              ) VALUES (?, 'appointment_followup', ?, ?, ?, NULL, 0, ?, ?, NULL, NULL, NULL, ?, ?, NULL)`,
            )
            .run(
              calendarEventId,
              `Retorno: ${nextTitle}`,
              nextSteps || nextSummary,
              nextReturnAt,
              nextClientId,
              nextCaseId,
              now,
              now,
            );
        }
      } else if (calendarEventId) {
        sqlite
          .prepare('UPDATE calendar_events SET deleted_at = ?, updated_at = ? WHERE id = ?')
          .run(now, now, calendarEventId);
        calendarEventId = null;
      }

      sqlite
        .prepare(
          `UPDATE appointments
           SET client_id = ?, case_id = ?, legal_area_id = ?, title = ?,
               prospect_name = ?, prospect_phone = ?, channel = ?, attendance_at = ?,
               summary = ?, facts_text = ?, client_goal = ?, pending_documents_json = ?,
               next_steps = ?, next_attendance_at = ?, calendar_event_id = ?, status = ?, updated_at = ?
           WHERE id = ?`,
        )
        .run(
          nextClientId,
          nextCaseId,
          nextAreaId,
          nextTitle,
          input.prospectName !== undefined ? input.prospectName.trim() : existing.prospectName,
          input.prospectPhone !== undefined ? input.prospectPhone.trim() : existing.prospectPhone,
          input.channel ?? existing.channel,
          input.attendanceAt !== undefined ? input.attendanceAt.trim() : existing.attendanceAt,
          nextSummary,
          input.factsText !== undefined ? input.factsText.trim() : existing.factsText,
          input.clientGoal !== undefined ? input.clientGoal.trim() : existing.clientGoal,
          JSON.stringify(input.pendingDocuments ?? existing.pendingDocuments),
          nextSteps,
          nextReturnAt,
          calendarEventId,
          input.status ?? existing.status,
          now,
          input.id,
        );

      this.audit.append(sqlite, {
        userId,
        action: 'appointment.update',
        entityType: 'appointment',
        entityId: input.id,
        summary: { message: `Atendimento atualizado: ${nextTitle}` },
      });
    });

    tx();
    return this.getById(sqlite, input.id);
  }

  /**
   * Anexa áudio/transcrição de atendimento estritamente sob opt-in com consentimento registrado.
   */
  public attachOptInAudio(
    sqlite: Database.Database,
    vaultRootPath: string,
    dek: Buffer,
    userId: string,
    input: {
      appointmentId: string;
      filePath?: string;
      audioBase64?: string;
      originalName?: string;
      consentConfirmed: boolean;
      consentText: string;
      transcript?: string;
    },
  ): AppointmentRecordDto {
    if (!input.consentConfirmed || input.consentText.trim().length < 10) {
      throw new AppError(
        'VALIDATION_ERROR',
        'Consentimento explícito do cliente é obrigatório para armazenar áudio de atendimento.',
      );
    }

    const existing = this.getById(sqlite, input.appointmentId);

    let buffer: Buffer;
    let filename: string;
    if (input.filePath) {
      if (!fs.existsSync(input.filePath)) {
        throw new AppError('NOT_FOUND', 'Arquivo de áudio não encontrado no caminho informado.');
      }
      const stat = fs.statSync(input.filePath);
      if (!stat.isFile() || stat.size <= 0 || stat.size > MAX_AUDIO_BYTES) {
        throw new AppError('VALIDATION_ERROR', 'Áudio vazio, inválido ou excede o limite de 50 MB.');
      }
      buffer = fs.readFileSync(input.filePath);
      filename = path.basename(input.filePath);
    } else if (input.audioBase64) {
      buffer = Buffer.from(input.audioBase64, 'base64');
      filename = input.originalName?.trim() || `atendimento-${existing.id}.wav`;
    } else {
      throw new AppError('VALIDATION_ERROR', 'Informe o arquivo de áudio ou conteúdo em base64.');
    }

    if (buffer.length === 0 || buffer.length > MAX_AUDIO_BYTES) {
      throw new AppError('VALIDATION_ERROR', 'Áudio vazio ou excede o limite de 50 MB.');
    }

    const ext = path.extname(filename).toLowerCase();
    if (!ALLOWED_AUDIO_EXTENSIONS.has(ext)) {
      throw new AppError(
        'VALIDATION_ERROR',
        `Formato de áudio não suportado (${ext || 'sem extensão'}). Use WAV, MP3, M4A, OGG ou WEBM.`,
      );
    }

    if (!hasValidAudioMagic(ext, buffer)) {
      throw new AppError(
        'SECURITY_ERROR',
        'A assinatura binária do arquivo não corresponde a um áudio válido.',
      );
    }

    const mimeType = AUDIO_MIME_MAP[ext] ?? 'audio/wav';
    const sha256 = sha256Hex(buffer);
    const documentId = crypto.randomUUID();
    const versionId = crypto.randomUUID();
    const now = new Date().toISOString();

    const relPath = this.vault.storeOriginal(vaultRootPath, dek, buffer, documentId, sha256);

    const tx = sqlite.transaction(() => {
      sqlite
        .prepare(
          `INSERT INTO documents (
            id, import_batch_id, original_filename, mime_type, extension, byte_size, sha256,
            vault_original_relpath, is_encrypted, has_digital_signature, has_searchable_text,
            page_count, status, created_at, updated_at, deleted_at
          ) VALUES (?, NULL, ?, ?, ?, ?, ?, ?, 1, 0, 0, 1, 'stored', ?, ?, NULL)`,
        )
        .run(
          documentId,
          filename,
          mimeType,
          ext,
          buffer.length,
          sha256,
          relPath,
          now,
          now,
        );

      sqlite
        .prepare(
          `INSERT INTO document_versions (
            id, document_id, version_number, version_kind, vault_relpath, sha256,
            byte_size, preserves_signature, notes, created_by, created_at
          ) VALUES (?, ?, 1, 'original', ?, ?, ?, 1, ?, ?, ?)`,
        )
        .run(
          versionId,
          documentId,
          relPath,
          sha256,
          buffer.length,
          `Áudio de atendimento com consentimento expresso: ${input.consentText.trim()}`,
          userId,
          now,
        );

      if (existing.clientId) {
        sqlite
          .prepare(
            `INSERT INTO document_links (
              id, document_id, client_id, case_id, process_id, legal_area_id,
              subfolder_code, standardized_name, is_primary, linked_by, created_at, deleted_at
            ) VALUES (?, ?, ?, ?, NULL, ?, '01', ?, 1, ?, ?, NULL)`,
          )
          .run(
            crypto.randomUUID(),
            documentId,
            existing.clientId,
            existing.caseId,
            existing.legalAreaId,
            filename,
            userId,
            now,
          );
      }

      sqlite
        .prepare(
          `UPDATE appointments
           SET audio_consent_recorded = 1, audio_consent_text = ?,
               audio_document_id = ?, audio_transcript = ?, updated_at = ?
           WHERE id = ?`,
        )
        .run(
          input.consentText.trim(),
          documentId,
          (input.transcript ?? '').trim(),
          now,
          existing.id,
        );

      this.audit.append(sqlite, {
        userId,
        action: 'appointment.audio_attach',
        entityType: 'appointment',
        entityId: existing.id,
        summary: { message: `Áudio anexado com consentimento explícito (${filename})` },
      });
    });

    tx();
    return this.getById(sqlite, existing.id);
  }
}
