import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { openEncryptedDatabase } from '@database/connection';
import { runDatabaseMigrations } from '@database/migrations';
import { runDatabaseSeeds } from '@database/seed';
import { CasesService } from '@modules/casesService';
import { ClientsService } from '@modules/clientsService';
import { DatajudService } from '@modules/datajudService';
import { cleanDjenText, safeJudiciaryLink } from '@integrations/djen/client';
import { ProcessesService } from '@modules/processesService';
import { AuditService } from '@services/auditService';

const tempDirs: string[] = [];

/** Comunicação 100% sintética no formato da API Comunica (DJEN). */
function syntheticDjenPayload(): unknown {
  return {
    status: 'success',
    count: 2,
    items: [
      {
        id: 900001,
        data_disponibilizacao: '2026-11-30',
        siglaTribunal: 'TJSP',
        tipoComunicacao: 'Intimação',
        nomeOrgao: '2ª Vara Cível Central',
        nomeClasse: 'PROCEDIMENTO COMUM CÍVEL',
        tipoDocumento: 'Despacho',
        texto: '<p>PROCESSO SINTÉTICO</p><b>Intimo a parte autora</b> para manifestação no prazo de 15 dias &amp; demais termos.',
        link: 'https://pje.tribunal-sintetico.jus.br/doc?x=1',
        ativo: true,
        data_cancelamento: null,
      },
      {
        id: 900002,
        data_disponibilizacao: '2026-11-01',
        siglaTribunal: 'TJSP',
        tipoComunicacao: 'Intimação',
        nomeOrgao: '2ª Vara Cível Central',
        texto: 'Comunicação cancelada (não deve entrar).',
        ativo: false,
        data_cancelamento: '2026-11-02',
      },
    ],
  };
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      try {
        fs.rmSync(dir, { recursive: true, force: true });
      } catch {
        // ignora lock residual Windows
      }
    }
  }
});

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

const noWait = { retryDelaysMs: [0, 0], sleepFn: async () => undefined };

describe('Diário de Justiça Eletrônico Nacional (Comunica) como segunda fonte do CNJ', () => {
  it('DataJud sobrecarregado (429): importa as intimações do DJEN e completa só campos vazios', async () => {
    const env = setupEnv();
    try {
      let datajudCalls = 0;
      const fetchFn = async (url: string | URL | Request) => {
        if (String(url).startsWith('https://comunicaapi.pje.jus.br/')) {
          expect(String(url)).toContain('numeroProcesso=00012345620268260100');
          return new Response(JSON.stringify(syntheticDjenPayload()), { status: 200 });
        }
        datajudCalls += 1;
        return new Response('{"error":{"type":"es_rejected_execution_exception"}}', { status: 429 });
      };
      const service = new DatajudService(env.processesService, env.audit, fetchFn, noWait);
      const result = await service.syncProcess(env.conn.sqlite, env.userId, { processId: env.procId, consentConfirmed: true });
      expect(datajudCalls).toBe(2);
      expect(result.found).toBe(true);
      expect(result.importedCount).toBe(1);
      expect(result.deadlineSuggestionsCount).toBe(1);
      expect(result.message).toContain('DataJud indisponível');
      expect(result.process.courtOrOrgan).toBe('TJSP (Cadastro Manual)');
      expect(result.process.varaOrUnit).toBe('2ª Vara Cível Central');
      expect(result.process.legalClass).toBe('PROCEDIMENTO COMUM CÍVEL');
      const mov = result.process.movements[0];
      expect(mov?.source).toBe('djen');
      expect(mov?.description).toContain('https://pje.tribunal-sintetico.jus.br/doc?x=1');
      expect(env.audit.verifyChain(env.conn.sqlite).valid).toBe(true);
    } finally {
      env.conn.close();
    }
  });

  it('as duas fontes fora do ar: erro claro e nada gravado', async () => {
    const env = setupEnv();
    try {
      const fetchFn = async () => new Response('indisponível', { status: 503 });
      const service = new DatajudService(env.processesService, env.audit, fetchFn, noWait);
      await expect(
        service.syncProcess(env.conn.sqlite, env.userId, { processId: env.procId, consentConfirmed: true }),
      ).rejects.toThrow(/Não foi possível consultar o CNJ agora/);
      expect(env.processesService.getById(env.conn.sqlite, env.procId).movements).toHaveLength(0);
    } finally {
      env.conn.close();
    }
  });

  it('nenhuma fonte encontra o processo: mensagem explica DataJud e DJEN', async () => {
    const env = setupEnv();
    try {
      const fetchFn = async (url: string | URL | Request) =>
        String(url).startsWith('https://comunicaapi.pje.jus.br/')
          ? new Response(JSON.stringify({ status: 'success', count: 0, items: [] }), { status: 200 })
          : new Response(JSON.stringify({ hits: { hits: [] } }), { status: 200 });
      const service = new DatajudService(env.processesService, env.audit, fetchFn, noWait);
      const result = await service.syncProcess(env.conn.sqlite, env.userId, { processId: env.procId, consentConfirmed: true });
      expect(result.found).toBe(false);
      expect(result.message).toContain('ainda não está no índice público');
      expect(result.message).toContain('nenhuma comunicação publicada');
    } finally {
      env.conn.close();
    }
  });
});

describe('cliente DJEN: limpeza do texto e links seguros', () => {
  it('remove HTML, decodifica entidades e só aceita https de .jus.br', () => {
    expect(cleanDjenText('<p>Intimo</p><b>as partes</b> &amp; &#233;')).toBe('Intimo\nas partes & é');
    expect(safeJudiciaryLink('https://pje.tjpi.jus.br/1g/x?y=1')).toBe('https://pje.tjpi.jus.br/1g/x?y=1');
    expect(safeJudiciaryLink('http://pje.tjpi.jus.br/x')).toBeNull();
    expect(safeJudiciaryLink('https://jus.br.exemplo-malicioso.com/x')).toBeNull();
    expect(safeJudiciaryLink('javascript:alert(1)')).toBeNull();
  });
});
