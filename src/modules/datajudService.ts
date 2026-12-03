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
  resolveDatajudEndpointFromCnj,
} from '@integrations/datajud/client';
import { queryDjenByCnj } from '@integrations/djen/client';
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
  /** Ajustes de tempo usados só em testes (sem esperas reais entre tentativas). */
  private readonly queryOverrides: { retryDelaysMs?: number[]; sleepFn?: (ms: number) => Promise<void> };

  public constructor(
    processesService: ProcessesService,
    audit: AuditService,
    fetchFn: FetchLike = globalThis.fetch,
    queryOverrides: { retryDelaysMs?: number[]; sleepFn?: (ms: number) => Promise<void> } = {},
  ) {
    this.processesService = processesService;
    this.audit = audit;
    this.fetchFn = fetchFn;
    this.queryOverrides = queryOverrides;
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

    const resolved = resolveDatajudEndpointFromCnj(proc.cnjNumber);
    // Duas fontes oficiais do CNJ em paralelo: o DataJud (andamentos) costuma ficar sobrecarregado
    // (HTTP 429) e demora dias para receber processos novos; o DJEN (Comunica) traz as intimações
    // publicadas, normalmente no mesmo dia. Só o número CNJ é enviado às duas.
    const [datajudSettled, djenSettled] = await Promise.allSettled([
      queryDatajudByCnj(proc.cnjNumber, {
        apiKey: cfg.customApiKey || DEFAULT_DATAJUD_PUBLIC_API_KEY,
        fetchFn: this.fetchFn,
        timeoutMs: 45_000,
        maxAttempts: 2,
        ...this.queryOverrides,
      }),
      queryDjenByCnj(proc.cnjNumber, { fetchFn: this.fetchFn, ...this.queryOverrides }),
    ]);

    const datajud = datajudSettled.status === 'fulfilled' ? datajudSettled.value : null;
    const djen = djenSettled.status === 'fulfilled' ? djenSettled.value : null;
    const errorMessage = (r: PromiseSettledResult<unknown>): string =>
      r.status === 'rejected' ? (r.reason instanceof Error ? r.reason.message : 'falha desconhecida') : '';

    if (!datajud && !djen) {
      throw new AppError(
        'INTERNAL_ERROR',
        `Não foi possível consultar o CNJ agora. DataJud: ${errorMessage(datajudSettled)} Diário de Justiça Eletrônico: ${errorMessage(djenSettled)}`,
      );
    }

    const incoming: Array<{
      movementDate: string;
      title: string;
      description: string;
      requiresDeadline: boolean;
      source: 'datajud' | 'djen';
    }> = [];
    if (datajud?.found) {
      for (const mov of datajud.movements) incoming.push({ ...mov, source: 'datajud' });
    }
    for (const c of djen?.communications ?? []) {
      const header = [c.documentType && c.documentType !== c.kind ? c.documentType : '', c.organ].filter(Boolean).join(' · ');
      incoming.push({
        movementDate: c.publishedAt,
        title: `${c.kind} publicada no DJEN${header ? ` — ${header}` : ''}`,
        description: `${c.text}${c.link ? `\n\nDocumento no tribunal: ${c.link}` : ''}`,
        requiresDeadline: c.requiresDeadline,
        source: 'djen',
      });
    }
    const firstDjen = djen?.communications[0] ?? null;
    const found = Boolean(datajud?.found) || incoming.length > 0;

    const sourceNotes: string[] = [];
    if (!datajud) sourceNotes.push(`DataJud indisponível: ${errorMessage(datajudSettled)}`);
    else if (!datajud.found) sourceNotes.push('DataJud: processo ainda não está no índice público (comum em processos recentes).');
    if (!djen) sourceNotes.push(`Diário de Justiça Eletrônico indisponível: ${errorMessage(djenSettled)}`);
    else if (djen.communications.length === 0) sourceNotes.push('Diário de Justiça Eletrônico: nenhuma comunicação publicada para este número.');

    const now = new Date().toISOString();

    if (!found) {
      const txNotFound = sqlite.transaction(() => {
        this.writeStoredConfig(sqlite, userId, {
          ...cfg,
          enabled: cfg.enabled || input.consentConfirmed === true,
          lastSyncedAt: now,
        }, dek);
        this.audit.append(sqlite, {
          userId,
          action: 'datajud.sync_not_found',
          entityType: 'processes',
          entityId: proc.id,
          summary: {
            tribunalCode: resolved.tribunalCode,
            alias: resolved.alias,
            datajudAvailable: Boolean(datajud),
            djenAvailable: Boolean(djen),
          },
        });
      });
      txNotFound();

      return {
        process: this.processesService.getById(sqlite, proc.id),
        found: false,
        tribunalCode: resolved.tribunalCode,
        alias: resolved.alias,
        suggestedRegime: resolved.suggestedRegime,
        importedCount: 0,
        skippedDuplicatesCount: 0,
        deadlineSuggestionsCount: 0,
        updatedMetadataFields: [],
        message: `Processo não localizado nas fontes públicas do CNJ (${resolved.tribunalCode}). ${sourceNotes.join(' ')} Também pode estar em segredo de justiça ou ainda não protocolado. Confira o número CNJ e tente de novo mais tarde.`,
      };
    }

    let importedCount = 0;
    let skippedDuplicatesCount = 0;
    let deadlineSuggestionsCount = 0;
    const importedBySource = { datajud: 0, djen: 0 };
    const updatedMetadataFields: string[] = [];

    const tx = sqlite.transaction(() => {
      const latest = this.processesService.getById(sqlite, proc.id);
      if (latest.cnjNumber !== proc.cnjNumber || latest.processKind !== 'judicial') {
        throw new AppError('CONFLICT', 'O processo mudou durante a consulta ao CNJ.');
      }
      const currentConfig = this.readStoredConfig(sqlite, dek);
      if (!currentConfig.enabled && !input.consentConfirmed) {
        throw new AppError('FORBIDDEN', 'A consulta ao CNJ foi desabilitada durante a sincronização.');
      }
      this.writeStoredConfig(sqlite, userId, {
        ...currentConfig,
        enabled: currentConfig.enabled || input.consentConfirmed === true,
        lastSyncedAt: now,
      }, dek);

      const existingRows = sqlite
        .prepare('SELECT movement_date, title FROM process_movements WHERE process_id = ?')
        .all(proc.id) as Array<{ movement_date: string; title: string }>;

      const seenKeys = new Set<string>(
        existingRows.map((r) => `${r.movement_date}|${normalizeNameForSearch(r.title)}`),
      );

      const insertStmt = sqlite.prepare(
        `INSERT INTO process_movements (
          id, process_id, movement_date, title, description, source, requires_deadline, created_by, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      );

      let newestMovementDate = latest.lastMovementAt;

      for (const mov of incoming) {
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
          mov.source,
          mov.requiresDeadline ? 1 : 0,
          userId,
          now,
        );
        importedCount += 1;
        importedBySource[mov.source] += 1;
        if (mov.requiresDeadline) {
          deadlineSuggestionsCount += 1;
        }
        if (!newestMovementDate || mov.movementDate > newestMovementDate) {
          newestMovementDate = mov.movementDate;
        }
      }

      // Enriquecer apenas campos vazios (nunca sobrescrever preenchimento manual do advogado).
      // DataJud tem prioridade; o DJEN completa o que faltar.
      const fromDatajud = datajud?.found ? datajud : null;
      const candidates = {
        court: fromDatajud?.tribunal || firstDjen?.tribunal || '',
        legalClass: fromDatajud?.legalClass || firstDjen?.legalClass || '',
        subject: fromDatajud?.subject || '',
        vara: fromDatajud?.varaOrUnit || firstDjen?.organ || '',
        filedAt: fromDatajud?.filedAt ?? null,
      };

      const pick = (current: string, candidate: string, field: string): string => {
        if (current.trim() || !candidate) return current;
        updatedMetadataFields.push(field);
        return candidate;
      };
      const nextCourt = pick(latest.courtOrOrgan, candidates.court, 'court_or_organ');
      const nextLegalClass = pick(latest.legalClass, candidates.legalClass, 'legal_class');
      const nextSubject = pick(latest.subject, candidates.subject, 'subject');
      const nextVara = pick(latest.varaOrUnit, candidates.vara, 'vara_or_unit');

      const nextFiledAt = latest.filedAt ?? candidates.filedAt;
      if (!latest.filedAt && candidates.filedAt) {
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
          tribunalCode: resolved.tribunalCode,
          importedCount,
          importedFromDatajud: importedBySource.datajud,
          importedFromDjen: importedBySource.djen,
          skippedDuplicatesCount,
          deadlineSuggestionsCount,
          updatedMetadataFields,
          datajudAvailable: Boolean(datajud),
          djenAvailable: Boolean(djen),
        },
      });
    });

    tx();

    const updated = this.processesService.getById(sqlite, proc.id);
    const parts: string[] = [];
    if (importedBySource.datajud > 0) parts.push(`${importedBySource.datajud} andamento(s) do DataJud`);
    if (importedBySource.djen > 0) parts.push(`${importedBySource.djen} comunicação(ões) do Diário de Justiça Eletrônico`);
    const head =
      importedCount > 0
        ? `${resolved.tribunalCode} consultado: ${parts.join(' e ')} importado(s), ${deadlineSuggestionsCount} sugestão(ões) de prazo e ${skippedDuplicatesCount} duplicata(s) ignorada(s).`
        : `${resolved.tribunalCode} consultado: nenhuma movimentação inédita (${skippedDuplicatesCount} já registrada(s) no histórico).`;
    const incomplete = datajud?.incompleteMovements ? ` Movimentações sem data válida ignoradas: ${datajud.incompleteMovements}.` : '';

    return {
      process: updated,
      found: true,
      tribunalCode: resolved.tribunalCode,
      alias: resolved.alias,
      suggestedRegime: resolved.suggestedRegime,
      importedCount,
      skippedDuplicatesCount,
      deadlineSuggestionsCount,
      updatedMetadataFields,
      message: `${head}${incomplete}${sourceNotes.length ? ` ${sourceNotes.join(' ')}` : ''}`,
    };
  }
}
