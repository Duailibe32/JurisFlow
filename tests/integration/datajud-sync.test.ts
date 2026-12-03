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

describe('Integração DataJud CNJ: Opt-in, Deduplicação, Preservação e Sugestão de Prazos', () => {
  it('bloqueia consulta sem consentimento, sincroniza movimentações reais mockadas sem duplicar e mantém cadeia audit_logs íntegra', async () => {
    const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jurisflow-datajud-'));
    tempDirs.push(baseDir);
    const dbPath = path.join(baseDir, 'jurisflow.db');
    const dek = Buffer.alloc(32, 0x33);

    const conn = openEncryptedDatabase(dbPath, dek);
    try {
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

      let fetchCalls = 0;
      let djenCalls = 0;
      const mockFetch = async (url: string | URL | Request) => {
        if (String(url).startsWith('https://comunicaapi.pje.jus.br/')) {
          djenCalls += 1;
          return new Response(JSON.stringify(syntheticDjenPayload()), { status: 200 });
        }
        fetchCalls += 1;
        return new Response(
          JSON.stringify({
            hits: {
              hits: [
                {
                  _source: {
                    tribunal: 'TJSP',
                    dataAjuizamento: '2026-10-05T12:00:00Z',
                    classe: { codigo: 1116, nome: 'Procedimento Comum Cível' },
                    assuntos: [{ codigo: 777, nome: 'Repetição de Indébito' }],
                    orgaoJulgador: { codigo: 12, nome: '2ª Vara Cível Central' },
                    movimentos: [
                      {
                        codigo: 51,
                        nome: 'Distribuição por Sorteio',
                        dataHora: '2026-10-05T12:10:00Z',
                      },
                      {
                        codigo: 11009,
                        nome: 'Publicação de Despacho de Citação',
                        dataHora: '2026-11-28T09:00:00Z',
                      },
                      { codigo: 11009, nome: 'Citação sem data na resposta' },
                    ],
                  },
                },
              ],
            },
          }),
          { status: 200 },
        );
      };

      const datajudService = new DatajudService(processesService, audit, mockFetch);
      expect(datajudService.getConfig(conn.sqlite).enabled).toBe(false);

      // 1. Sem opt-in e sem consentConfirmed: bloqueado com ZERO chamadas HTTP
      await expect(
        datajudService.syncProcess(conn.sqlite, userId, {
          processId: proc.id,
          consentConfirmed: false,
        }),
      ).rejects.toThrow(/desabilitada/i);
      expect(fetchCalls).toBe(0);

      // 2. Com consentimento explícito: importa movimentações, sugere prazo e preserva courtOrOrgan manual
      const sync1 = await datajudService.syncProcess(conn.sqlite, userId, {
        processId: proc.id,
        consentConfirmed: true,
      });
      expect(fetchCalls).toBe(1);
      expect(sync1.found).toBe(true);
      expect(sync1.tribunalCode).toBe('TJSP');
      expect(djenCalls).toBe(1);
      expect(sync1.importedCount).toBe(3);
      expect(sync1.deadlineSuggestionsCount).toBe(2);
      expect(sync1.message).toContain('1 comunicação(ões) do Diário de Justiça Eletrônico');
      expect(sync1.message).toContain('Movimentações sem data válida ignoradas: 1');
      expect(sync1.skippedDuplicatesCount).toBe(0);
      expect(sync1.process.courtOrOrgan).toBe('TJSP (Cadastro Manual)');
      expect(sync1.process.legalClass).toBe('Procedimento Comum Cível');
      expect(sync1.process.varaOrUnit).toBe('2ª Vara Cível Central');
      expect(sync1.process.filedAt).toBe('2026-10-05');
      expect(sync1.process.status).toBe('active');
      const fromDatajud = sync1.process.movements.find((m) => m.source === 'datajud' && m.requiresDeadline);
      expect(fromDatajud?.title).toBe('Publicação de Despacho de Citação');
      const fromDjen = sync1.process.movements.find((m) => m.source === 'djen');
      expect(fromDjen?.movementDate).toBe('2026-11-30');
      expect(fromDjen?.title).toContain('Intimação publicada no DJEN');
      expect(fromDjen?.requiresDeadline).toBe(true);
      expect(fromDjen?.description).toContain('Intimo a parte autora');
      expect(fromDjen?.description).not.toContain('<b>');

      // 3. Re-sincronização: 0 duplicatas importadas
      const sync2 = await datajudService.syncProcess(conn.sqlite, userId, {
        processId: proc.id,
        consentConfirmed: true,
      });
      expect(fetchCalls).toBe(2);
      expect(sync2.importedCount).toBe(0);
      expect(sync2.skippedDuplicatesCount).toBe(3);
      expect(sync2.process.movements).toHaveLength(3);

      // Cadeia criptográfica de auditoria intacta
      expect(audit.verifyChain(conn.sqlite).valid).toBe(true);
    } finally {
      conn.close();
    }
  });
});
