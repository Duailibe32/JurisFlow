import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { openEncryptedDatabase } from '@database/connection';
import { runDatabaseMigrations } from '@database/migrations';
import { runDatabaseSeeds } from '@database/seed';
import { CasesService } from '@modules/casesService';
import { ClientsService } from '@modules/clientsService';
import { DatajudService } from '@modules/datajudService';
import { CnjMonitorService } from '@modules/cnjMonitorService';
import { ProcessesService } from '@modules/processesService';
import { AuditService } from '@services/auditService';

const tempDirs: string[] = [];

type Env = { conn: ReturnType<typeof openEncryptedDatabase>; userId: string; processesService: ProcessesService; audit: AuditService; procId: string };

function setupEnv(): Env {
  const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jurisflow-djen-'));
  tempDirs.push(baseDir);
  const dbPath = path.join(baseDir, 'jurisflow.db');
  const conn = openEncryptedDatabase(dbPath, Buffer.alloc(32, 0x44));
    runDatabaseMigrations(conn.sqlite, dbPath);
    runDatabaseSeeds(conn.sqlite, ['civel']);

    const roleRow = conn.sqlite
      .prepare("SELECT id FROM roles WHERE code = 'admin'")
      .get() as { id: string };
    const userId = 'usr-datajud-test';
    conn.sqlite
      .prepare(
        `INSERT INTO users (
          id, role_id, username, full_name, oab_number, oab_uf, email,
          password_hash, password_salt, wrapped_dek, recovery_wrapped_dek,
          is_active, created_at, updated_at
        ) VALUES (?, ?, 'admin', 'Advogado Teste', '12345', 'SP', '', 'h', 's', 'w', 'r', 1, '2026-12-01T00:00:00Z', '2026-12-01T00:00:00Z')`,
      )
      .run(userId, roleRow.id);

    const area = conn.sqlite
      .prepare("SELECT id FROM legal_areas WHERE code = 'civel'")
      .get() as { id: string };

    const audit = new AuditService();
    const clientsService = new ClientsService(audit);
    const casesService = new CasesService(audit);
    const processesService = new ProcessesService(audit);

    const client = clientsService.create(conn.sqlite, userId, {
      personType: 'PF',
      fullName: 'Antônio Duailibe',
      socialName: '',
      cpfCnpj: '11144477735',
      rg: '',
      rgIssuer: '',
      birthDate: null,
      nationality: 'Brasileira',
      maritalStatus: '',
      profession: '',
      address: '',
      cep: '',
      legalRepresentative: '',
      leadSource: '',
      firstAttendanceAt: null,
      status: 'active',
      notes: '',
      contacts: [],
    });

    const createdCase = casesService.create(conn.sqlite, userId, {
      clientId: client.id,
      legalAreaId: area.id,
      title: 'Ação de Cobrança Indevida',
      demandType: 'Cível',
      factsSummary: '',
      clientGoal: '',
      preliminaryBasis: '',
      existingEvidence: '',
      missingEvidence: '',
      strategy: '',
      risks: '',
      estimatedValueCents: 1500000,
      stage: 'new_attendance',
      priority: 'high',
      nextAction: '',
      parties: [],
      createKanbanCard: false,
    });

    // Processo com campo courtOrOrgan manual já preenchido (não deve ser sobrescrito!) e legalClass/vara vazios
    const proc = processesService.create(conn.sqlite, userId, {
      caseId: createdCase.caseItem.id,
      processKind: 'judicial',
      cnjNumber: '0001234-56.2026.8.26.0100',
      adminNumber: '',
      courtOrOrgan: 'TJSP (Cadastro Manual)',
      comarca: 'São Paulo',
      varaOrUnit: '',
      instance: '1º Grau',
      legalClass: '',
      subject: '',
      partiesSummary: '',
      lawyersSummary: '',
      causeValueCents: 1500000,
      filedAt: null,
      status: 'awaiting_filing',
      nextAction: '',
      officialUrl: '',
    });

  return { conn, userId, processesService, audit, procId: proc.id };
}


const noWait = { retryDelaysMs: [0, 0], sleepFn: async () => undefined, pauseBetweenProcessesMs: 0 };

/** Processo cadastrado no setup: 0001234-56.2026.8.26.0100 (sintético). */
const REGISTERED_CNJ = '00012345620268260100';

function djenItem(id: number, cnj: string, date: string, texto: string, extra: Record<string, unknown> = {}) {
  return {
    id,
    data_disponibilizacao: date,
    siglaTribunal: 'TJSP',
    tipoComunicacao: 'Intimação',
    nomeOrgao: 'Juizado Especial Cível Sintético',
    nomeClasse: 'PROCEDIMENTO DO JUIZADO ESPECIAL CÍVEL',
    tipoDocumento: 'Ato ordinatório',
    texto,
    link: 'https://pje.tribunal-sintetico.jus.br/doc?x=' + id,
    numero_processo: cnj,
    numeroprocessocommascara: `${cnj.slice(0, 7)}-${cnj.slice(7, 9)}.${cnj.slice(9, 13)}.${cnj.slice(13, 14)}.${cnj.slice(14, 16)}.${cnj.slice(16)}`,
    destinatarioadvogados: [{ advogado: { nome: 'Advogada Sintética', numero_oab: '12345', uf_oab: 'SP' } }],
    ativo: true,
    data_cancelamento: null,
    ...extra,
  };
}

describe('Monitoramento do CNJ: intimações pela OAB, vínculo, sugestões e checagem diária', () => {
  it('exige consentimento, consulta pela OAB, vincula pelo CNJ, deduplica e sugere prazo e audiência', async () => {
    const env = setupEnv();
    try {
      const urls: string[] = [];
      const fetchFn = async (url: string | URL | Request) => {
        const u = String(url);
        urls.push(u);
        if (u.includes('numeroOab=12345')) {
          return new Response(
            JSON.stringify({
              status: 'success',
              count: 3,
              items: [
                djenItem(
                  700001,
                  REGISTERED_CNJ,
                  '2026-11-30',
                  'INTIMO as partes para comparecerem à AUDIÊNCIA UNA designada para o dia 15/12/2026 10:00H, presencialmente.',
                ),
                djenItem(700002, '00099998820268260001', '2026-11-28', 'Intimo a parte autora para, no prazo de 15 dias, manifestar-se sobre a contestação.'),
                djenItem(700003, '00099998820268260001', '2026-11-27', 'Comunicação cancelada.', { ativo: false, data_cancelamento: '2026-11-28' }),
              ],
            }),
            { status: 200 },
          );
        }
        throw new Error(`URL inesperada no teste: ${u}`);
      };
      const service = new CnjMonitorService(env.audit, null, fetchFn, noWait);
      const sqlite = env.conn.sqlite;

      // Sem consentimento: não liga e não consulta.
      expect(() => service.updateConfig(sqlite, env.userId, { enabled: true, autoDaily: true, oabs: [{ numero: '12345', uf: 'SP' }], consentConfirmed: false })).toThrow(/autorizar/);
      await expect(service.runCheck(sqlite, env.userId, null, { mode: 'manual' })).rejects.toThrow(/desligado/);
      expect(urls).toHaveLength(0);
      expect(service.getConfig(sqlite).suggestedOabs).toContainEqual({ numero: '12345', uf: 'SP' });

      service.updateConfig(sqlite, env.userId, { enabled: true, autoDaily: true, oabs: [{ numero: '12345', uf: 'SP' }], consentConfirmed: true });
      const now = new Date(2026, 11, 2, 9, 0, 0);
      const run1 = await service.runCheck(sqlite, env.userId, null, { mode: 'manual' }, now);
      expect(urls).toHaveLength(1);
      expect(urls[0]).toContain('numeroOab=12345');
      expect(urls[0]).toContain('ufOab=SP');
      expect(urls[0]).toContain('dataDisponibilizacaoInicio=2026-11-02');
      expect(urls[0]).toContain('dataDisponibilizacaoFim=2026-12-02');
      expect(urls[0]).not.toContain('Sint'); // nenhum nome sai da máquina
      expect(run1.newCount).toBe(2);
      expect(run1.linkedCount).toBe(1);
      expect(run1.hearingSuggestions).toBe(1);

      // A intimação do processo cadastrado virou movimentação (sem duplicar com o DJEN por processo).
      const proc = env.processesService.getById(sqlite, env.procId);
      expect(proc.movements.filter((m) => m.source === 'djen')).toHaveLength(1);

      const open = service.list(sqlite, { status: 'open', limit: 200 }, now);
      expect(open).toHaveLength(2);
      const linked = open.find((c) => c.processId === env.procId);
      expect(linked?.hearing?.scheduledAt).toBe('2026-12-15T10:00');
      expect(linked?.hearing?.title).toBe('Audiência UNA');
      expect(linked?.clientName).toBe('Antônio Duailibe');
      const unlinked = open.find((c) => c.processId === null);
      expect(unlinked?.suggestedDeadline?.amount).toBe(15);
      expect(unlinked?.suggestedDeadline?.initialEventDate).toBe('2026-11-30'); // dia útil seguinte à disponibilização (sábado 28 → segunda 30)
      expect(service.countNew(sqlite)).toBe(2);

      // Segunda consulta no dia seguinte: volta 3 dias e não duplica nada.
      const run2 = await service.runCheck(sqlite, env.userId, null, { mode: 'manual' }, new Date(2026, 11, 3, 9, 0, 0));
      expect(urls[1]).toContain('dataDisponibilizacaoInicio=2026-11-29');
      expect(run2.newCount).toBe(0);
      expect(run2.duplicateCount).toBe(2);

      // Vincular a processo de outro número é bloqueado; arquivar e reabrir funcionam.
      await expect(async () => service.link(sqlite, env.userId, unlinked!.id, env.procId)).rejects.toThrow(/diferente do número da intimação/);
      expect(service.setStatus(sqlite, env.userId, unlinked!.id, 'dismissed').status).toBe('dismissed');
      expect(service.list(sqlite, { status: 'open', limit: 200 }, now)).toHaveLength(1);
      expect(service.setStatus(sqlite, env.userId, unlinked!.id, 'read').status).toBe('read');

      // Registro da audiência criada pelo advogado.
      sqlite
        .prepare(
          `INSERT INTO hearings (id, process_id, title, scheduled_at, created_at, updated_at)
           VALUES ('hear-sint-1', ?, 'Audiência UNA', '2026-12-15T10:00', '2026-12-02T00:00:00Z', '2026-12-02T00:00:00Z')`,
        )
        .run(env.procId);
      const marked = service.markAction(sqlite, env.userId, { id: linked!.id, hearingId: 'hear-sint-1' });
      expect(marked.hearingId).toBe('hear-sint-1');
      expect(marked.status).toBe('read');
      expect(() => service.markAction(sqlite, env.userId, { id: linked!.id, deadlineId: 'nao-existe' })).toThrow(/Prazo não encontrado/);

      expect(env.audit.verifyChain(sqlite).valid).toBe(true);
    } finally {
      env.conn.close();
    }
  });

  it('checagem diária: roda uma vez por dia, reveza processos no DataJud/DJEN e registra falhas para repetir', async () => {
    const env = setupEnv();
    try {
      const fetchFn = async (url: string | URL | Request) => {
        const u = String(url);
        if (u.startsWith('https://comunicaapi.pje.jus.br/')) {
          return new Response(JSON.stringify({ status: 'success', count: 0, items: [] }), { status: 200 });
        }
        return new Response('{"error":{"type":"es_rejected_execution_exception"}}', { status: 429 });
      };
      const datajud = new DatajudService(env.processesService, env.audit, fetchFn, noWait);
      const service = new CnjMonitorService(env.audit, datajud, fetchFn, noWait);
      const sqlite = env.conn.sqlite;
      const morning = new Date(2026, 11, 2, 8, 0, 0);

      expect(service.isDailyDue(sqlite, morning)).toBe(false); // desligado
      service.updateConfig(sqlite, env.userId, { enabled: true, autoDaily: true, oabs: [{ numero: '12345', uf: 'SP' }], consentConfirmed: true });
      expect(service.isDailyDue(sqlite, morning)).toBe(true);

      const run = await service.runCheck(sqlite, env.userId, null, { mode: 'daily' }, morning);
      // DataJud com 429, mas o DJEN respondeu (sem registros): o processo conta como consultado sem achado.
      expect(run.processesSynced + run.processesFailed).toBe(1);
      const state = sqlite.prepare('SELECT * FROM process_sync_state WHERE process_id = ?').get(env.procId) as {
        last_attempt_at: string | null;
      };
      expect(state.last_attempt_at).not.toBeNull();

      expect(service.isDailyDue(sqlite, new Date(2026, 11, 2, 15, 0, 0))).toBe(false); // já rodou hoje
      expect(service.isDailyDue(sqlite, new Date(2026, 11, 3, 8, 0, 0))).toBe(true); // amanhã de novo

      service.updateConfig(sqlite, env.userId, { enabled: true, autoDaily: false, oabs: [{ numero: '12345', uf: 'SP' }], consentConfirmed: true });
      expect(service.isDailyDue(sqlite, new Date(2026, 11, 3, 8, 0, 0))).toBe(false); // diária desligada

      const actions = (sqlite.prepare("SELECT action FROM audit_logs WHERE action LIKE 'cnj_monitor.%'").all() as Array<{ action: string }>).map((r) => r.action);
      expect(actions).toEqual(expect.arrayContaining(['cnj_monitor.enabled', 'cnj_monitor.run', 'cnj_monitor.config_updated']));
      expect(env.audit.verifyChain(sqlite).valid).toBe(true);
    } finally {
      env.conn.close();
    }
  });
});
