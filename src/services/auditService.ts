import crypto from 'node:crypto';
import type Database from 'better-sqlite3-multiple-ciphers';
import {
  AUDIT_GENESIS_HASH,
  computeAuditEntryHash,
  sanitizeAuditSummary,
  verifyAuditEntries,
  type AuditVerifyResult,
} from '@security/audit';
import type { AuditLogDto } from '@shared/schemas/ipc';

interface RawAuditRow {
  id: string;
  user_id: string | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  summary_json: string;
  prev_hash: string;
  entry_hash: string;
  occurred_at: string;
}

export class AuditService {
  public append(
    sqlite: Database.Database,
    params: {
      userId: string | null;
      action: string;
      entityType: string;
      entityId?: string | null;
      summary?: Record<string, unknown>;
    },
  ): AuditLogDto {
    const id = crypto.randomUUID();
    const occurredAt = new Date().toISOString();
    const summaryJson = sanitizeAuditSummary(params.summary ?? {});

    const insertTx = sqlite.transaction(() => {
      const lastRow = sqlite
        .prepare('SELECT entry_hash FROM audit_logs ORDER BY rowid DESC LIMIT 1')
        .get() as { entry_hash: string } | undefined;

      const prevHash = lastRow?.entry_hash ?? AUDIT_GENESIS_HASH;
      const entryHash = computeAuditEntryHash({
        id,
        userId: params.userId,
        action: params.action,
        entityType: params.entityType,
        entityId: params.entityId ?? null,
        summaryJson,
        occurredAt,
        prevHash,
      });

      sqlite
        .prepare(
          `INSERT INTO audit_logs (
            id, user_id, action, entity_type, entity_id, summary_json, prev_hash, entry_hash, occurred_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          id,
          params.userId,
          params.action,
          params.entityType,
          params.entityId ?? null,
          summaryJson,
          prevHash,
          entryHash,
          occurredAt,
        );

      return {
        id,
        userId: params.userId,
        action: params.action,
        entityType: params.entityType,
        entityId: params.entityId ?? null,
        summaryJson,
        prevHash,
        entryHash,
        occurredAt,
      };
    });

    return insertTx();
  }

  public list(sqlite: Database.Database, limit = 50, offset = 0): AuditLogDto[] {
    const rows = sqlite
      .prepare(
        `SELECT id, user_id, action, entity_type, entity_id, summary_json, prev_hash, entry_hash, occurred_at
         FROM audit_logs
         ORDER BY rowid DESC
         LIMIT ? OFFSET ?`,
      )
      .all(limit, offset) as RawAuditRow[];

    return rows.map((row) => ({
      id: row.id,
      userId: row.user_id,
      action: row.action,
      entityType: row.entity_type,
      entityId: row.entity_id,
      summaryJson: row.summary_json,
      prevHash: row.prev_hash,
      entryHash: row.entry_hash,
      occurredAt: row.occurred_at,
    }));
  }

  public verifyChain(sqlite: Database.Database): AuditVerifyResult {
    const rows = sqlite
      .prepare(
        `SELECT id, user_id, action, entity_type, entity_id, summary_json, prev_hash, entry_hash, occurred_at
         FROM audit_logs
         ORDER BY rowid ASC`,
      )
      .all() as RawAuditRow[];

    return verifyAuditEntries(
      rows.map((r) => ({
        id: r.id,
        userId: r.user_id,
        action: r.action,
        entityType: r.entity_type,
        entityId: r.entity_id,
        summaryJson: r.summary_json,
        prevHash: r.prev_hash,
        entryHash: r.entry_hash,
        occurredAt: r.occurred_at,
      })),
    );
  }
}
