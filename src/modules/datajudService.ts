import crypto from 'node:crypto';
import type Database from 'better-sqlite3-multiple-ciphers';
import { AppError } from '@shared/errors';
import { normalizeNameForSearch } from '@core/validators';
import { decryptBuffer, encryptBuffer } from '@security/crypto';
import type {
  DatajudConfigDto,
  DatajudConfigUpdateInput,
  DatajudSyncProcessInput,
  DatajudSyncResultDto,
} from '@shared/schemas/legal';
import type { FetchLike } from '@integrations/ai/adapters';
import {
  DEFAULT_DATAJUD_PUBLIC_API_KEY,
  queryDatajudByCnj,
} from '@integrations/datajud/client';
import type { AuditService } from '@services/auditService';
import type { ProcessesService } from '@modules/processesService';

interface StoredDatajudConfig {
  enabled: boolean;
  customApiKey: string;
  lastSyncedAt: string | null;
}

function maskKey(key: string): string {
  const trimmed = key.trim();
  if (!trimmed) return 'Padrão CNJ';
  if (trimmed.length <= 10) return 'Configurada';
  return `${trimmed.slice(0, 6)}...${trimmed.slice(-4)}`;
}

export class DatajudService {
  private readonly processesService: ProcessesService;
  private readonly audit: AuditService;
  private readonly fetchFn: FetchLike;

  public constructor(
    processesService: ProcessesService,
    audit: AuditService,
    fetchFn: FetchLike = globalThis.fetch,
  ) {
    this.processesService = processesService;
    this.audit = audit;
    this.fetchFn = fetchFn;
  }

  private decodeApiKey(raw: string, dek?: Buffer | null): string {
    const trimmed = raw.trim();
    if (!trimmed) return '';
    if (!trimmed.startsWith('enc:v1:')) {
      return trimmed;
    }
    if (!dek) return '';
    try {
      const payload = Buffer.from(trimmed.slice('enc:v1:'.length), 'base64');
      const plain = decryptBuffer(payload, dek);
      try {
        return plain.toString('utf8').trim();
      } finally {
        plain.fill(0);
      }
    } catch {
      return '';
    }
  }

  private encodeApiKey(rawKey: string, dek?: Buffer | null): string {
    const trimmed = rawKey.trim();
    if (!trimmed) return '';
    if (!dek) throw new AppError('SECURITY_ERROR', 'Chave do cofre indisponível para proteger a credencial.');
    const rawBuf = Buffer.from(trimmed, 'utf8');
    try {
      const encrypted = encryptBuffer(rawBuf, dek);
      return `enc:v1:${encrypted.toString('base64')}`;
    } finally {
      rawBuf.fill(0);
    }
  }

  private readStoredConfig(sqlite: Database.Database, dek?: Buffer | null): StoredDatajudConfig {
    const row = sqlite
      .prepare("SELECT value_json FROM app_settings WHERE key = 'datajud_config'")
      .get() as { value_json: string } | undefined;

    if (!row) {
      return { enabled: false, customApiKey: '', lastSyncedAt: null };
    }

    try {
      const parsed = JSON.parse(row.value_json) as Partial<StoredDatajudConfig>;
      const rawKey = typeof parsed.customApiKey === 'string' ? parsed.customApiKey : '';
      return {
        enabled: Boolean(parsed.enabled),
        customApiKey: this.decodeApiKey(rawKey, dek),
        lastSyncedAt: typeof parsed.lastSyncedAt === 'string' ? parsed.lastSyncedAt : null,
      };
    } catch {
      return { enabled: false, customApiKey: '', lastSyncedAt: null };
    }
  }

  private writeStoredConfig(
    sqlite: Database.Database,
    userId: string,
    next: StoredDatajudConfig,
    dek?: Buffer | null,
  ): void {
    const now = new Date().toISOString();
    const persisted: StoredDatajudConfig = {
      enabled: next.enabled,
      customApiKey: this.encodeApiKey(next.customApiKey, dek),
      lastSyncedAt: next.lastSyncedAt,
    };
    sqlite
      .prepare(
        `INSERT INTO app_settings (key, value_json, is_sensitive, updated_by, updated_at)
         VALUES ('datajud_config', ?, 1, ?, ?)
         ON CONFLICT(key) DO UPDATE SET
           value_json = excluded.value_json,
           is_sensitive = 1,
           updated_by = excluded.updated_by,
           updated_at = excluded.updated_at`,
      )
      .run(JSON.stringify(persisted), userId, now);
  }

  public getConfig(sqlite: Database.Database, dek?: Buffer | null): DatajudConfigDto {
    const cfg = this.readStoredConfig(sqlite, dek);
    const activeKey = cfg.customApiKey || DEFAULT_DATAJUD_PUBLIC_API_KEY;
    return {
      enabled: cfg.enabled,
      usingCustomKey: Boolean(cfg.customApiKey),
      apiKeyHint: maskKey(activeKey),
      lastSyncedAt: cfg.lastSyncedAt,
    };
  }

  public saveConfig(
    sqlite: Database.Database,
    userId: string,
    input: DatajudConfigUpdateInput,
    dek?: Buffer | null,
  ): DatajudConfigDto {
    const current = this.readStoredConfig(sqlite, dek);
    let nextCustomKey = current.customApiKey;
    if (input.customApiKey === null) {
      nextCustomKey = '';
    } else if (typeof input.customApiKey === 'string' && input.customApiKey.trim().length > 0) {
      nextCustomKey = input.customApiKey.trim();
    }

    const next: StoredDatajudConfig = {
      enabled: input.enabled,
      customApiKey: nextCustomKey,
      lastSyncedAt: current.lastSyncedAt,
    };

    const tx = sqlite.transaction(() => {
      this.writeStoredConfig(sqlite, userId, next, dek);
      this.audit.append(sqlite, {
        userId,
        action: 'datajud.config_updated',
        entityType: 'app_settings',
        entityId: 'datajud_config',
        summary: {
          enabled: next.enabled,
          usingCustomKey: Boolean(next.customApiKey),
        },
      });
    });

    tx();
    return this.getConfig(sqlite, dek);
  }

  public async syncProcess(
    sqlite: Database.Database,
    userId: string,
    input: DatajudSyncProcessInput,
    dek?: Buffer | null,
  ): Promise<DatajudSyncResultDto> {
    const cfg = this.readStoredConfig(sqlite, dek);
    if (!cfg.enabled && !input.consentConfirmed) {
      throw new AppError(
        'FORBIDDEN',
        'Consulta externa ao DataJud desabilitada (opt-in). Confirme explicitamente antes de consultar o CNJ.',
      );
    }

    const proc = this.processesService.getById(sqlite, input.processId);
    if (proc.processKind !== 'judicial') {
      throw new AppError(
        'VALIDATION_ERROR',
        'A consulta oficial ao DataJud aplica-se apenas a processos judiciais com numeração CNJ.',
      );
    }

    if (!proc.cnjNumber.trim()) {
      throw new AppError(
        'VALIDATION_ERROR',
        'Cadastre o número CNJ completo (20 dígitos) antes de consultar o DataJud.',
      );
    }

    const result = await queryDatajudByCnj(proc.cnjNumber, {
      apiKey: cfg.customApiKey || DEFAULT_DATAJUD_PUBLIC_API_KEY,
      fetchFn: this.fetchFn,
    });

    const now = new Date().toISOString();

    if (!result.found) {
      const txNotFound = sqlite.transaction(() => {
        if (!cfg.enabled && input.consentConfirmed) {
          this.writeStoredConfig(sqlite, userId, {
            ...cfg,
            enabled: true,
            lastSyncedAt: now,
          }, dek);
        } else {
          this.writeStoredConfig(sqlite, userId, {
            ...cfg,
            lastSyncedAt: now,
          }, dek);
        }
        this.audit.append(sqlite, {
          userId,
          action: 'datajud.sync_not_found',
          entityType: 'processes',
          entityId: proc.id,
          summary: {
            tribunalCode: result.resolved.tribunalCode,
            alias: result.resolved.alias,
          },
        });
      });
      txNotFound();

      return {
        process: this.processesService.getById(sqlite, proc.id),
        found: false,
        tribunalCode: result.resolved.tribunalCode,
        alias: result.resolved.alias,
        suggestedRegime: result.resolved.suggestedRegime,
        importedCount: 0,
        skippedDuplicatesCount: 0,
        deadlineSuggestionsCount: 0,
        updatedMetadataFields: [],
        message: `Processo não localizado no índice público ${result.resolved.tribunalCode} Isso é comum em processos recém-distribuídos (o tribunal leva alguns dias para enviar ao CNJ), em processos ainda não protocolados ou em segredo de justiça. Confira o número CNJ e tente de novo mais tarde.`,
      };
    }

    let importedCount = 0;
    let skippedDuplicatesCount = 0;
    let deadlineSuggestionsCount = 0;
    const updatedMetadataFields: string[] = [];

    const tx = sqlite.transaction(() => {
      const latest = this.processesService.getById(sqlite, proc.id);
      if (latest.cnjNumber !== proc.cnjNumber || latest.processKind !== 'judicial') {
        throw new AppError('CONFLICT', 'O processo mudou durante a consulta ao DataJud.');
      }
      const currentConfig = this.readStoredConfig(sqlite, dek);
      if (!currentConfig.enabled && !input.consentConfirmed) {
        throw new AppError('FORBIDDEN', 'A consulta DataJud foi desabilitada durante a sincronização.');
      }
      if (!currentConfig.enabled && input.consentConfirmed) {
        this.writeStoredConfig(sqlite, userId, {
          ...currentConfig,
          enabled: true,
          lastSyncedAt: now,
        }, dek);
      } else {
        this.writeStoredConfig(sqlite, userId, {
          ...currentConfig,
          lastSyncedAt: now,
        }, dek);
      }

      const existingRows = sqlite
        .prepare('SELECT movement_date, title FROM process_movements WHERE process_id = ?')
        .all(proc.id) as Array<{ movement_date: string; title: string }>;

      const seenKeys = new Set<string>(
        existingRows.map((r) => `${r.movement_date}|${normalizeNameForSearch(r.title)}`),
      );

      const insertStmt = sqlite.prepare(
        `INSERT INTO process_movements (
          id, process_id, movement_date, title, description, source, requires_deadline, created_by, created_at
        ) VALUES (?, ?, ?, ?, ?, 'datajud', ?, ?, ?)`,
      );

      let newestMovementDate = latest.lastMovementAt;

      for (const mov of result.movements) {
        const key = `${mov.movementDate}|${normalizeNameForSearch(mov.title)}`;
        if (seenKeys.has(key)) {
          skippedDuplicatesCount += 1;
          continue;
        }
        seenKeys.add(key);

        insertStmt.run(
          crypto.randomUUID(),
          proc.id,
          mov.movementDate,
          mov.title,
          mov.description,
          mov.requiresDeadline ? 1 : 0,
          userId,
          now,
        );
        importedCount += 1;
        if (mov.requiresDeadline) {
          deadlineSuggestionsCount += 1;
        }
        if (!newestMovementDate || mov.movementDate > newestMovementDate) {
          newestMovementDate = mov.movementDate;
        }
      }

      // Enriquecer apenas campos vazios (nunca sobrescrever preenchimento manual do advogado)
      const nextCourt = latest.courtOrOrgan.trim() ? latest.courtOrOrgan : result.tribunal;
      if (!latest.courtOrOrgan.trim() && result.tribunal) {
        updatedMetadataFields.push('court_or_organ');
      }

      const nextLegalClass = latest.legalClass.trim() ? latest.legalClass : result.legalClass;
      if (!latest.legalClass.trim() && result.legalClass) {
        updatedMetadataFields.push('legal_class');
      }

      const nextSubject = latest.subject.trim() ? latest.subject : result.subject;
      if (!latest.subject.trim() && result.subject) {
        updatedMetadataFields.push('subject');
      }

      const nextVara = latest.varaOrUnit.trim() ? latest.varaOrUnit : result.varaOrUnit;
      if (!latest.varaOrUnit.trim() && result.varaOrUnit) {
        updatedMetadataFields.push('vara_or_unit');
      }

      const nextFiledAt = latest.filedAt ?? result.filedAt;
      if (!latest.filedAt && result.filedAt) {
        updatedMetadataFields.push('filed_at');
      }

      const nextStatus =
        latest.status === 'awaiting_filing' ? 'active' : latest.status;
      if (nextStatus !== latest.status) {
        updatedMetadataFields.push('status');
      }

      sqlite
        .prepare(
          `UPDATE processes
           SET court_or_organ = ?, legal_class = ?, subject = ?, vara_or_unit = ?,
               filed_at = ?, last_movement_at = ?, status = ?, updated_at = ?
           WHERE id = ?`,
        )
        .run(
          nextCourt,
          nextLegalClass,
          nextSubject,
          nextVara,
          nextFiledAt,
          newestMovementDate,
          nextStatus,
          now,
          proc.id,
        );

      this.audit.append(sqlite, {
        userId,
        action: 'datajud.process_synced',
        entityType: 'processes',
        entityId: proc.id,
        summary: {
          tribunalCode: result.resolved.tribunalCode,
          importedCount,
          skippedDuplicatesCount,
          deadlineSuggestionsCount,
          updatedMetadataFields,
        },
      });
    });

    tx();

    const updated = this.processesService.getById(sqlite, proc.id);
    const message =
      importedCount > 0
        ? `${result.resolved.tribunalCode} consultado: ${importedCount} movimentação(ões) importada(s), ${deadlineSuggestionsCount} sugestão(ões) de prazo e ${skippedDuplicatesCount} duplicata(s) ignorada(s).`
        : `${result.resolved.tribunalCode} consultado: nenhuma movimentação inédita (${skippedDuplicatesCount} já registrada(s) no histórico).`;

    return {
      process: updated,
      found: true,
      tribunalCode: result.resolved.tribunalCode,
      alias: result.resolved.alias,
      suggestedRegime: result.resolved.suggestedRegime,
      importedCount,
      skippedDuplicatesCount,
      deadlineSuggestionsCount,
      updatedMetadataFields,
      message: message + (result.incompleteMovements ? ' Movimentações sem data válida ignoradas: ' + result.incompleteMovements + '.' : ''),
    };
  }
}
