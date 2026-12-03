import crypto from 'node:crypto';
import type Database from 'better-sqlite3-multiple-ciphers';
import { AppError } from '@shared/errors';
import { normalizeNameForSearch, onlyDigits } from '@core/validators';
import { extractHearingFromText, type ExtractedHearing } from '@core/deadlines/hearingExtractor';
import { parseIntimationText } from '@core/deadlines/intimationParser';
import type { FetchLike } from '@integrations/ai/adapters';
import {
  djenCommunicationToMovement,
  normalizeOab,
  queryDjenCommunications,
  type DjenCommunication,
} from '@integrations/djen/client';
import type { AuditService } from '@services/auditService';
import type { DatajudService } from '@modules/datajudService';
import type {
  CnjMonitorConfigDto,
  CnjMonitorConfigUpdateInput,
  CnjMonitorRunResultDto,
  DjenCommunicationDto,
  DjenListInput,
  DjenSuggestedDeadlineDto,
  OabEntry,
} from '@shared/schemas/cnjMonitor';

const SETTINGS_KEY = 'cnj_monitor';
/** Na primeira consulta pela OAB, busca as intimações dos últimos 30 dias. */
const FIRST_RUN_LOOKBACK_DAYS = 30;
/** Nas seguintes, volta 3 dias para não perder publicações tardias do fim de semana. */
const OVERLAP_DAYS = 3;
/** Processos sincronizados (DataJud + DJEN) por checagem diária, revezando os mais antigos primeiro. */
const PROCESSES_PER_DAILY_RUN = 10;
/** Depois de uma tentativa diária, espera este tempo antes de tentar de novo no mesmo dia. */
const RETRY_AFTER_MS = 30 * 60_000;

interface StoredConfig {
  enabled: boolean;
  autoDaily: boolean;
  oabs: OabEntry[];
  lastRunAt: string | null;
  lastRunMessage: string;
  lastRunError: string;
  lastOabCheckDate: string | null;
  lastDailyRunDate: string | null;
  lastDailyAttemptAt: string | null;
}

const DEFAULT_CONFIG: StoredConfig = {
  enabled: false,
  autoDaily: true,
  oabs: [],
  lastRunAt: null,
  lastRunMessage: '',
  lastRunError: '',
  lastOabCheckDate: null,
  lastDailyRunDate: null,
  lastDailyAttemptAt: null,
};

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

/** Data local (fuso do computador) em AAAA-MM-DD. */
export function localIsoDate(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function addDaysIso(iso: string, days: number): string {
  const [y, m, d] = iso.split('-').map(Number) as [number, number, number];
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + days);
  return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`;
}

function isoToBr(iso: string): string {
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}

interface CommunicationRow {
  id: string;
  external_id: string;
  cnj_digits: string;
  cnj_masked: string;
  tribunal: string;
  kind: string;
  organ: string;
  legal_class: string;
  document_type: string;
  published_at: string;
  body: string;
  link: string | null;
  matched_oab: string;
  requires_deadline: number;
  hearing_json: string | null;
  process_id: string | null;
  status: 'new' | 'read' | 'dismissed';
  deadline_id: string | null;
  hearing_id: string | null;
  process_number: string | null;
  case_id: string | null;
  case_title: string | null;
  client_id: string | null;
  client_name: string | null;
}

export interface CnjMonitorTestOverrides {
  retryDelaysMs?: number[];
  sleepFn?: (ms: number) => Promise<void>;
  /** Pausa entre processos na checagem diária (padrão 1,5 s). */
  pauseBetweenProcessesMs?: number;
}

/**
 * Monitoramento de intimações e andamentos no CNJ.
 *
 * - Consulta o Diário de Justiça Eletrônico Nacional pela OAB (envia só número + UF da OAB).
 * - Vincula cada intimação ao processo cadastrado com o mesmo número CNJ e registra a movimentação.
 * - Sugere prazo (leitor de intimações) e audiência (extrator), sem criar nada sozinho.
 * - Checagem diária automática, revezando os processos ativos no DataJud + DJEN.
 * Tudo exige consentimento explícito (opt-in) e fica registrado na auditoria.
 */
export class CnjMonitorService {
  private readonly audit: AuditService;
  private readonly datajud: DatajudService | null;
  private readonly fetchFn: FetchLike;
  private readonly overrides: CnjMonitorTestOverrides;

  public constructor(
    audit: AuditService,
    datajud: DatajudService | null,
    fetchFn: FetchLike = globalThis.fetch,
    overrides: CnjMonitorTestOverrides = {},
  ) {
    this.audit = audit;
    this.datajud = datajud;
    this.fetchFn = fetchFn;
    this.overrides = overrides;
  }

  // ---------------------------------------------------------------- configuração

  private readConfig(sqlite: Database.Database): StoredConfig {
    const row = sqlite.prepare('SELECT value_json FROM app_settings WHERE key = ?').get(SETTINGS_KEY) as
      | { value_json: string }
      | undefined;
    if (!row) return { ...DEFAULT_CONFIG };
    try {
      const parsed = JSON.parse(row.value_json) as Partial<StoredConfig>;
      return {
        ...DEFAULT_CONFIG,
        ...parsed,
        oabs: Array.isArray(parsed.oabs)
          ? parsed.oabs
              .map((o) => normalizeOab(String(o?.numero ?? ''), String(o?.uf ?? '')))
              .filter((o): o is { numero: string; uf: string } => o !== null)
              .map((o) => ({ numero: o.numero, uf: o.uf as OabEntry['uf'] }))
          : [],
      };
    } catch {
      return { ...DEFAULT_CONFIG };
    }
  }

  private writeConfig(sqlite: Database.Database, userId: string | null, cfg: StoredConfig): void {
    sqlite
      .prepare(
        `INSERT INTO app_settings (key, value_json, is_sensitive, updated_by, updated_at)
         VALUES (?, ?, 0, ?, ?)
         ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_by = excluded.updated_by, updated_at = excluded.updated_at`,
      )
      .run(SETTINGS_KEY, JSON.stringify(cfg), userId, new Date().toISOString());
  }

  private suggestedOabs(sqlite: Database.Database, current: OabEntry[]): OabEntry[] {
    const rows = sqlite
      .prepare(
        `SELECT oab_number AS n, oab_uf AS u FROM office_settings
         UNION SELECT oab_number, oab_uf FROM users WHERE is_active = 1 AND oab_number IS NOT NULL AND oab_number != ''`,
      )
      .all() as Array<{ n: string | null; u: string | null }>;
    const have = new Set(current.map((o) => `${o.numero}/${o.uf}`));
    const out: OabEntry[] = [];
    for (const r of rows) {
      const o = normalizeOab(r.n ?? '', r.u ?? '');
      if (!o) continue;
      const key = `${o.numero}/${o.uf}`;
      if (have.has(key)) continue;
      have.add(key);
      out.push({ numero: o.numero, uf: o.uf as OabEntry['uf'] });
    }
    return out;
  }

  private countMonitoredProcesses(sqlite: Database.Database): number {
    const r = sqlite
      .prepare(
        `SELECT COUNT(*) AS n FROM processes
         WHERE deleted_at IS NULL AND process_kind = 'judicial' AND cnj_number != ''
           AND status NOT IN ('finished', 'archived')`,
      )
      .get() as { n: number };
    return r.n;
  }

  public getConfig(sqlite: Database.Database): CnjMonitorConfigDto {
    const cfg = this.readConfig(sqlite);
    return {
      enabled: cfg.enabled,
      autoDaily: cfg.autoDaily,
      oabs: cfg.oabs,
      suggestedOabs: this.suggestedOabs(sqlite, cfg.oabs),
      lastRunAt: cfg.lastRunAt,
      lastRunMessage: cfg.lastRunMessage,
      lastRunError: cfg.lastRunError,
      lastOabCheckDate: cfg.lastOabCheckDate,
      lastDailyRunDate: cfg.lastDailyRunDate,
      monitoredProcesses: this.countMonitoredProcesses(sqlite),
    };
  }

  public updateConfig(sqlite: Database.Database, userId: string, input: CnjMonitorConfigUpdateInput): CnjMonitorConfigDto {
    if (input.enabled && !input.consentConfirmed) {
      throw new AppError('FORBIDDEN', 'Para ligar o monitoramento é preciso autorizar a consulta ao CNJ.');
    }
    const current = this.readConfig(sqlite);
    const seen = new Set<string>();
    const oabs = input.oabs.filter((o) => {
      const key = `${o.numero}/${o.uf}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    const next: StoredConfig = { ...current, enabled: input.enabled, autoDaily: input.autoDaily, oabs };
    // OAB nova: a próxima consulta volta 30 dias para trazer o histórico recente dela.
    const before = new Set(current.oabs.map((o) => `${o.numero}/${o.uf}`));
    if (oabs.some((o) => !before.has(`${o.numero}/${o.uf}`))) next.lastOabCheckDate = null;
    const tx = sqlite.transaction(() => {
      this.writeConfig(sqlite, userId, next);
      this.audit.append(sqlite, {
        userId,
        action: input.enabled === current.enabled ? 'cnj_monitor.config_updated' : input.enabled ? 'cnj_monitor.enabled' : 'cnj_monitor.disabled',
        entityType: 'app_settings',
        entityId: SETTINGS_KEY,
        summary: { enabled: input.enabled, autoDaily: input.autoDaily, oabCount: oabs.length, consentConfirmed: input.consentConfirmed },
      });
    });
    tx();
    return this.getConfig(sqlite);
  }

  /** A checagem diária automática deve rodar agora? (uma vez por dia; nova tentativa após 30 min se falhar). */
  public isDailyDue(sqlite: Database.Database, now: Date = new Date()): boolean {
    const cfg = this.readConfig(sqlite);
    if (!cfg.enabled || !cfg.autoDaily) return false;
    if (cfg.oabs.length === 0 && this.countMonitoredProcesses(sqlite) === 0) return false;
    if (cfg.lastDailyRunDate === localIsoDate(now)) return false;
    if (cfg.lastDailyAttemptAt && now.getTime() - Date.parse(cfg.lastDailyAttemptAt) < RETRY_AFTER_MS) return false;
    return true;
  }

  // ---------------------------------------------------------------- consulta

  public async runCheck(
    sqlite: Database.Database,
    userId: string,
    dek: Buffer | null,
    opts: { mode: 'manual' | 'daily' },
    now: Date = new Date(),
  ): Promise<CnjMonitorRunResultDto> {
    const cfg = this.readConfig(sqlite);
    if (!cfg.enabled) {
      throw new AppError('FORBIDDEN', 'O monitoramento do CNJ está desligado. Ligue-o e autorize a consulta antes.');
    }
    const today = localIsoDate(now);
    if (opts.mode === 'daily') {
      this.writeConfig(sqlite, userId, { ...cfg, lastDailyAttemptAt: now.toISOString() });
    }

    const errors: string[] = [];
    const fetched: Array<{ comm: DjenCommunication; oab: string }> = [];
    let oabFailures = 0;
    const from = cfg.lastOabCheckDate
      ? addDaysIso(cfg.lastOabCheckDate, -OVERLAP_DAYS)
      : addDaysIso(today, -FIRST_RUN_LOOKBACK_DAYS);
    for (const oab of cfg.oabs) {
      try {
        const r = await queryDjenCommunications(
          { numeroOab: oab.numero, ufOab: oab.uf, dataDisponibilizacaoInicio: from, dataDisponibilizacaoFim: today },
          { fetchFn: this.fetchFn, maxPages: 20, retryDelaysMs: this.overrides.retryDelaysMs, sleepFn: this.overrides.sleepFn },
        );
        for (const comm of r.communications) fetched.push({ comm, oab: `${oab.numero}/${oab.uf}` });
        if (r.truncated) errors.push(`OAB ${oab.numero}/${oab.uf}: mais de 2.000 comunicações no período; as mais antigas ficaram de fora.`);
      } catch (err) {
        oabFailures += 1;
        errors.push(`OAB ${oab.numero}/${oab.uf}: ${err instanceof Error ? err.message : 'falha na consulta'}`);
      }
    }

    const stored = this.storeCommunications(sqlite, userId, fetched, today);

    // Checagem diária: reveza os processos ativos no DataJud + DJEN (os mais antigos primeiro).
    let processesSynced = 0;
    let processesFailed = 0;
    if (opts.mode === 'daily' && this.datajud) {
      const sleep = this.overrides.sleepFn ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
      const pause = this.overrides.pauseBetweenProcessesMs ?? 1_500;
      const cutoff = new Date(now.getTime() - 20 * 3_600_000).toISOString();
      const due = sqlite
        .prepare(
          `SELECT p.id FROM processes p
           LEFT JOIN process_sync_state s ON s.process_id = p.id
           WHERE p.deleted_at IS NULL AND p.process_kind = 'judicial' AND p.cnj_number != ''
             AND p.status NOT IN ('finished', 'archived')
             AND (s.last_success_at IS NULL OR s.last_success_at < ?)
           ORDER BY COALESCE(s.last_success_at, '') ASC, COALESCE(s.consecutive_failures, 0) ASC
           LIMIT ?`,
        )
        .all(cutoff, PROCESSES_PER_DAILY_RUN) as Array<{ id: string }>;
      for (const [i, p] of due.entries()) {
        if (i > 0 && pause > 0) await sleep(pause);
        const attemptAt = new Date().toISOString();
        try {
          await this.datajud.syncProcess(sqlite, userId, { processId: p.id, consentConfirmed: true }, dek);
          processesSynced += 1;
          sqlite
            .prepare(
              `INSERT INTO process_sync_state (process_id, last_attempt_at, last_success_at, last_error, consecutive_failures)
               VALUES (?, ?, ?, '', 0)
               ON CONFLICT(process_id) DO UPDATE SET last_attempt_at = excluded.last_attempt_at,
                 last_success_at = excluded.last_success_at, last_error = '', consecutive_failures = 0`,
            )
            .run(p.id, attemptAt, attemptAt);
        } catch (err) {
          processesFailed += 1;
          const msg = (err instanceof Error ? err.message : 'falha').slice(0, 400);
          sqlite
            .prepare(
              `INSERT INTO process_sync_state (process_id, last_attempt_at, last_success_at, last_error, consecutive_failures)
               VALUES (?, ?, NULL, ?, 1)
               ON CONFLICT(process_id) DO UPDATE SET last_attempt_at = excluded.last_attempt_at,
                 last_error = excluded.last_error, consecutive_failures = process_sync_state.consecutive_failures + 1`,
            )
            .run(p.id, attemptAt, msg);
        }
      }
      if (processesFailed > 0) errors.push(`${processesFailed} processo(s) não puderam ser atualizados agora; o app tenta de novo na próxima checagem.`);
    }

    const allOabFailed = cfg.oabs.length > 0 && oabFailures === cfg.oabs.length;
    const parts: string[] = [];
    if (cfg.oabs.length > 0) {
      parts.push(
        stored.newCount > 0
          ? `${stored.newCount} intimação(ões) nova(s) no Diário de Justiça Eletrônico (${stored.linkedCount} vinculada(s) a processos cadastrados)`
          : allOabFailed
            ? 'Diário de Justiça Eletrônico indisponível agora'
            : 'Nenhuma intimação nova no Diário de Justiça Eletrônico',
      );
    }
    if (opts.mode === 'daily' && (processesSynced || processesFailed)) {
      parts.push(`${processesSynced} processo(s) atualizado(s) no DataJud/DJEN`);
    }
    const message = parts.length ? `${parts.join('; ')}.` : 'Cadastre ao menos uma OAB para receber as intimações.';

    const latest = this.readConfig(sqlite);
    const finalCfg: StoredConfig = {
      ...latest,
      lastRunAt: now.toISOString(),
      lastRunMessage: message,
      lastRunError: errors.join(' '),
      lastOabCheckDate: cfg.oabs.length > 0 && oabFailures === 0 ? today : latest.lastOabCheckDate,
      lastDailyRunDate: opts.mode === 'daily' && !allOabFailed ? today : latest.lastDailyRunDate,
    };
    const tx = sqlite.transaction(() => {
      this.writeConfig(sqlite, userId, finalCfg);
      this.audit.append(sqlite, {
        userId,
        action: 'cnj_monitor.run',
        entityType: 'app_settings',
        entityId: SETTINGS_KEY,
        summary: {
          mode: opts.mode,
          oabCount: cfg.oabs.length,
          newCount: stored.newCount,
          duplicateCount: stored.duplicateCount,
          linkedCount: stored.linkedCount,
          processesSynced,
          processesFailed,
          errorCount: errors.length,
        },
      });
    });
    tx();

    return {
      mode: opts.mode,
      newCount: stored.newCount,
      duplicateCount: stored.duplicateCount,
      linkedCount: stored.linkedCount,
      hearingSuggestions: stored.hearingSuggestions,
      processesSynced,
      processesFailed,
      errors,
      message,
    };
  }

  private processByCnj(sqlite: Database.Database): Map<string, string> {
    const rows = sqlite
      .prepare(`SELECT id, cnj_number FROM processes WHERE deleted_at IS NULL AND cnj_number != ''`)
      .all() as Array<{ id: string; cnj_number: string }>;
    const map = new Map<string, string>();
    for (const r of rows) {
      const d = onlyDigits(r.cnj_number);
      if (d.length === 20 && !map.has(d)) map.set(d, r.id);
    }
    return map;
  }

  /** Registra a intimação como movimentação do processo (mesma chave de deduplicação do DataJud/DJEN). */
  private addMovement(sqlite: Database.Database, userId: string, processId: string, comm: DjenCommunication): boolean {
    const mov = djenCommunicationToMovement(comm);
    const existing = sqlite
      .prepare('SELECT movement_date, title FROM process_movements WHERE process_id = ? AND movement_date = ?')
      .all(processId, mov.movementDate) as Array<{ movement_date: string; title: string }>;
    const key = normalizeNameForSearch(mov.title);
    if (existing.some((r) => normalizeNameForSearch(r.title) === key)) return false;
    const now = new Date().toISOString();
    sqlite
      .prepare(
        `INSERT INTO process_movements (id, process_id, movement_date, title, description, source, requires_deadline, created_by, created_at)
         VALUES (?, ?, ?, ?, ?, 'djen', ?, ?, ?)`,
      )
      .run(crypto.randomUUID(), processId, mov.movementDate, mov.title, mov.description, mov.requiresDeadline ? 1 : 0, userId, now);
    sqlite
      .prepare(
        `UPDATE processes SET last_movement_at = CASE WHEN last_movement_at IS NULL OR last_movement_at < ? THEN ? ELSE last_movement_at END,
           updated_at = ? WHERE id = ?`,
      )
      .run(mov.movementDate, mov.movementDate, now, processId);
    return true;
  }

  private storeCommunications(
    sqlite: Database.Database,
    userId: string,
    fetched: Array<{ comm: DjenCommunication; oab: string }>,
    today: string,
  ): { newCount: number; duplicateCount: number; linkedCount: number; hearingSuggestions: number } {
    let newCount = 0;
    let duplicateCount = 0;
    let linkedCount = 0;
    let hearingSuggestions = 0;
    const tx = sqlite.transaction(() => {
      const byCnj = this.processByCnj(sqlite);
      const exists = sqlite.prepare('SELECT 1 FROM djen_communications WHERE external_id = ?');
      const insert = sqlite.prepare(
        `INSERT INTO djen_communications (
           id, external_id, cnj_digits, cnj_masked, tribunal, kind, organ, legal_class, document_type,
           published_at, body, link, matched_oab, requires_deadline, hearing_json, process_id, status, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'new', ?, ?)`,
      );
      const now = new Date().toISOString();
      for (const { comm, oab } of fetched) {
        if (exists.get(comm.id)) {
          duplicateCount += 1;
          continue;
        }
        const processId = byCnj.get(comm.cnjDigits) ?? null;
        const hearing = extractHearingFromText(comm.text, today);
        if (hearing && !hearing.isPast && !hearing.mentionsCancellation) hearingSuggestions += 1;
        insert.run(
          crypto.randomUUID(),
          comm.id,
          comm.cnjDigits,
          comm.cnjMasked,
          comm.tribunal,
          comm.kind,
          comm.organ,
          comm.legalClass,
          comm.documentType,
          comm.publishedAt,
          comm.text,
          comm.link,
          oab,
          comm.requiresDeadline ? 1 : 0,
          hearing ? JSON.stringify(hearing) : null,
          processId,
          now,
          now,
        );
        newCount += 1;
        if (processId) {
          linkedCount += 1;
          this.addMovement(sqlite, userId, processId, comm);
        }
      }
    });
    tx();
    return { newCount, duplicateCount, linkedCount, hearingSuggestions };
  }

  // ---------------------------------------------------------------- caixa de entrada

  private toDto(row: CommunicationRow, today: string): DjenCommunicationDto {
    let hearing: ExtractedHearing | null = null;
    if (row.hearing_json) {
      try {
        const h = JSON.parse(row.hearing_json) as ExtractedHearing;
        hearing = { ...h, isPast: h.date < today };
      } catch {
        hearing = null;
      }
    }
    let suggestedDeadline: DjenSuggestedDeadlineDto | null = null;
    if (row.requires_deadline) {
      const parsed = parseIntimationText(`Disponibilizado em ${isoToBr(row.published_at)}. ${row.body}`);
      suggestedDeadline = {
        title: parsed.suggestedTitle,
        deadlineType: parsed.suggestedDeadlineType,
        initialEventDate: parsed.suggestedInitialEventDate,
        amount: parsed.suggestedAmount,
        unit: parsed.suggestedUnit,
        regime: parsed.suggestedRegime,
        warnings: parsed.warnings,
      };
    }
    return {
      id: row.id,
      externalId: row.external_id,
      cnjDigits: row.cnj_digits,
      cnjMasked: row.cnj_masked,
      tribunal: row.tribunal,
      kind: row.kind,
      organ: row.organ,
      legalClass: row.legal_class,
      documentType: row.document_type,
      publishedAt: row.published_at,
      body: row.body,
      link: row.link,
      matchedOab: row.matched_oab,
      requiresDeadline: row.requires_deadline === 1,
      hearing,
      suggestedDeadline,
      status: row.status,
      processId: row.process_id,
      processNumber: row.process_number,
      caseId: row.case_id,
      caseTitle: row.case_title,
      clientId: row.client_id,
      clientName: row.client_name,
      deadlineId: row.deadline_id,
      hearingId: row.hearing_id,
    };
  }

  private selectSql(where: string): string {
    return `SELECT d.*, p.cnj_number AS process_number, lc.id AS case_id, lc.title AS case_title,
                   c.id AS client_id, c.full_name AS client_name
            FROM djen_communications d
            LEFT JOIN processes p ON p.id = d.process_id AND p.deleted_at IS NULL
            LEFT JOIN legal_cases lc ON lc.id = p.case_id
            LEFT JOIN clients c ON c.id = lc.client_id
            ${where}`;
  }

  public list(sqlite: Database.Database, input: DjenListInput, now: Date = new Date()): DjenCommunicationDto[] {
    const clauses: string[] = [];
    const params: unknown[] = [];
    if (input.status === 'open') clauses.push("d.status != 'dismissed'");
    else if (input.status !== 'all') {
      clauses.push('d.status = ?');
      params.push(input.status);
    }
    const search = input.search?.trim();
    if (search) {
      const digits = onlyDigits(search);
      const like = `%${search.toLowerCase()}%`;
      clauses.push(
        `(lower(d.body) LIKE ? OR lower(d.organ) LIKE ? OR lower(d.tribunal) LIKE ? OR lower(COALESCE(c.full_name, '')) LIKE ?${digits.length >= 4 ? ' OR d.cnj_digits LIKE ?' : ''})`,
      );
      params.push(like, like, like, like);
      if (digits.length >= 4) params.push(`%${digits}%`);
    }
    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    const rows = sqlite
      .prepare(`${this.selectSql(where)} ORDER BY d.published_at DESC, d.created_at DESC LIMIT ?`)
      .all(...params, input.limit) as CommunicationRow[];
    const today = localIsoDate(now);
    return rows.map((r) => this.toDto(r, today));
  }

  public get(sqlite: Database.Database, id: string, now: Date = new Date()): DjenCommunicationDto {
    const row = sqlite.prepare(this.selectSql('WHERE d.id = ?')).get(id) as CommunicationRow | undefined;
    if (!row) throw new AppError('NOT_FOUND', 'Intimação não encontrada.');
    return this.toDto(row, localIsoDate(now));
  }

  public countNew(sqlite: Database.Database): number {
    const r = sqlite.prepare("SELECT COUNT(*) AS n FROM djen_communications WHERE status = 'new'").get() as { n: number };
    return r.n;
  }

  public link(sqlite: Database.Database, userId: string, id: string, processId: string | null): DjenCommunicationDto {
    const current = this.get(sqlite, id);
    const tx = sqlite.transaction(() => {
      if (processId) {
        const proc = sqlite
          .prepare('SELECT id, cnj_number FROM processes WHERE id = ? AND deleted_at IS NULL')
          .get(processId) as { id: string; cnj_number: string } | undefined;
        if (!proc) throw new AppError('NOT_FOUND', 'Processo não encontrado.');
        const procDigits = onlyDigits(proc.cnj_number);
        if (current.cnjDigits && procDigits && procDigits !== current.cnjDigits) {
          throw new AppError(
            'VALIDATION_ERROR',
            `O número do processo escolhido (${proc.cnj_number}) é diferente do número da intimação (${current.cnjMasked || current.cnjDigits}).`,
          );
        }
        this.addMovement(sqlite, userId, processId, {
          id: current.externalId,
          cnjDigits: current.cnjDigits,
          cnjMasked: current.cnjMasked,
          lawyers: [],
          publishedAt: current.publishedAt,
          tribunal: current.tribunal,
          kind: current.kind,
          organ: current.organ,
          legalClass: current.legalClass,
          documentType: current.documentType,
          text: current.body,
          link: current.link,
          requiresDeadline: current.requiresDeadline,
        });
      }
      sqlite
        .prepare('UPDATE djen_communications SET process_id = ?, updated_at = ? WHERE id = ?')
        .run(processId, new Date().toISOString(), id);
      this.audit.append(sqlite, {
        userId,
        action: processId ? 'djen.linked' : 'djen.unlinked',
        entityType: 'djen_communications',
        entityId: id,
        summary: { processId, previousProcessId: current.processId },
      });
    });
    tx();
    return this.get(sqlite, id);
  }

  public setStatus(sqlite: Database.Database, userId: string, id: string, status: 'new' | 'read' | 'dismissed'): DjenCommunicationDto {
    this.get(sqlite, id);
    const tx = sqlite.transaction(() => {
      sqlite.prepare('UPDATE djen_communications SET status = ?, updated_at = ? WHERE id = ?').run(status, new Date().toISOString(), id);
      this.audit.append(sqlite, {
        userId,
        action: `djen.${status === 'dismissed' ? 'archived' : status === 'read' ? 'read' : 'reopened'}`,
        entityType: 'djen_communications',
        entityId: id,
        summary: { status },
      });
    });
    tx();
    return this.get(sqlite, id);
  }

  /** Registra que o advogado criou (e confirmou) o prazo ou a audiência a partir da intimação. */
  public markAction(
    sqlite: Database.Database,
    userId: string,
    input: { id: string; deadlineId?: string; hearingId?: string },
  ): DjenCommunicationDto {
    this.get(sqlite, input.id);
    if (input.deadlineId) {
      const ok = sqlite.prepare('SELECT 1 FROM deadlines WHERE id = ?').get(input.deadlineId);
      if (!ok) throw new AppError('NOT_FOUND', 'Prazo não encontrado.');
    }
    if (input.hearingId) {
      const ok = sqlite.prepare('SELECT 1 FROM hearings WHERE id = ?').get(input.hearingId);
      if (!ok) throw new AppError('NOT_FOUND', 'Audiência não encontrada.');
    }
    const tx = sqlite.transaction(() => {
      sqlite
        .prepare(
          `UPDATE djen_communications SET deadline_id = COALESCE(?, deadline_id), hearing_id = COALESCE(?, hearing_id),
             status = CASE WHEN status = 'new' THEN 'read' ELSE status END, updated_at = ? WHERE id = ?`,
        )
        .run(input.deadlineId ?? null, input.hearingId ?? null, new Date().toISOString(), input.id);
      this.audit.append(sqlite, {
        userId,
        action: 'djen.action_recorded',
        entityType: 'djen_communications',
        entityId: input.id,
        summary: { deadlineId: input.deadlineId ?? null, hearingId: input.hearingId ?? null },
      });
    });
    tx();
    return this.get(sqlite, input.id);
  }
}
