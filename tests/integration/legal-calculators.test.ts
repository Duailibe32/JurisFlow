/**
 * Integração das calculadoras jurídicas: salvar e vincular a cliente/caso/processo, listar, auditar,
 * excluir/restaurar, exportar CSV/XLSX/PDF e atualizar índices (com resposta simulada do Banco Central).
 * Dados 100% sintéticos.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { openEncryptedDatabase } from '@database/connection';
import { runDatabaseMigrations } from '@database/migrations';
import { runDatabaseSeeds } from '@database/seed';
import { CasesService } from '@modules/casesService';
import { ClientsService } from '@modules/clientsService';
import { ProcessesService } from '@modules/processesService';
import { CalculatorsService } from '@modules/calculatorsService';
import { AuditService } from '@services/auditService';
import { parseXlsxRows } from '@core/spreadsheets/xlsxLite';
import { calculationSaveSchema } from '@shared/schemas/calculators';
import { hasPermission } from '@security/rbac';
import type { FetchLike } from '@integrations/ai/adapters';

const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      try {
        fs.rmSync(dir, { recursive: true, force: true });
      } catch {
        // ignora lock residual do Windows
      }
    }
  }
});

function setup() {
  const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jurisflow-calc-'));
  tempDirs.push(baseDir);
  const dbPath = path.join(baseDir, 'jurisflow.db');
  const conn = openEncryptedDatabase(dbPath, Buffer.alloc(32, 0x5a));
  runDatabaseMigrations(conn.sqlite, dbPath);
  runDatabaseSeeds(conn.sqlite, ['trabalhista']);
  const roleRow = conn.sqlite.prepare("SELECT id FROM roles WHERE code = 'lawyer'").get() as { id: string };
  const userId = 'usr-calc-test';
  conn.sqlite
    .prepare(
      `INSERT INTO users (id, role_id, username, full_name, oab_number, oab_uf, email, password_hash, password_salt,
        wrapped_dek, recovery_wrapped_dek, is_active, created_at, updated_at)
       VALUES (?, ?, 'adv', 'Advogada Fictícia', '99999', 'SP', '', 'h', 's', 'w', 'r', 1, '2026-12-01T00:00:00Z', '2026-12-01T00:00:00Z')`,
    )
    .run(userId, roleRow.id);
  const area = conn.sqlite.prepare("SELECT id FROM legal_areas WHERE code = 'trabalhista'").get() as { id: string };
  const audit = new AuditService();
  const clients = new ClientsService(audit);
  const cases = new CasesService(audit);
  const processes = new ProcessesService(audit);
  const client = clients.create(conn.sqlite, userId, {
    personType: 'PF',
    fullName: 'João Fictício da Silva',
    socialName: '',
    cpfCnpj: '52998224725',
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
  const createdCase = cases.create(conn.sqlite, userId, {
    clientId: client.id,
    legalAreaId: area.id,
    title: 'Reclamação trabalhista sintética',
    demandType: 'Trabalhista',
    factsSummary: '',
    clientGoal: '',
    preliminaryBasis: '',
    existingEvidence: '',
    missingEvidence: '',
    strategy: '',
    risks: '',
    estimatedValueCents: 0,
    stage: 'new_attendance',
    priority: 'medium',
    nextAction: '',
    parties: [],
    createKanbanCard: false,
  });
  const proc = processes.create(conn.sqlite, userId, {
    caseId: createdCase.caseItem.id,
    processKind: 'judicial',
    cnjNumber: '0001234-56.2026.5.02.0001',
    adminNumber: '',
    courtOrOrgan: 'TRT-2 (sintético)',
    comarca: 'São Paulo',
    varaOrUnit: '',
    instance: '1º Grau',
    legalClass: '',
    subject: '',
    partiesSummary: '',
    lawyersSummary: '',
    causeValueCents: 0,
    filedAt: null,
    status: 'awaiting_filing',
    nextAction: '',
    officialUrl: '',
  });
  return { conn, baseDir, userId, audit, clientId: client.id, caseId: createdCase.caseItem.id, processId: proc.id };
}

const laborRequest = {
  kind: 'labor' as const,
  input: {
    baseDate: '2026-11-30',
    admissionDate: '2022-03-01',
    terminationDate: '2024-08-20',
    monthlySalaryCents: 300000,
    includeRescission: true,
    terminationType: 'without_cause' as const,
    noticeMode: 'indemnified' as const,
    expiredVacationPeriods: 0,
    doubleVacationPeriods: 0,
    fgtsBalanceCents: 1000000,
    correction: { enabled: true, filingDate: '2024-10-01', regime: 'tst_2024' as const, preJudicialTrInterest: true },
  },
};

describe('calculadoras jurídicas — persistência e vínculos', () => {
  it('salva vinculado ao processo, deduz caso e cliente, lista, audita, exclui e restaura', () => {
    const { conn, userId, clientId, caseId, processId } = setup();
    try {
      const svc = new CalculatorsService(new AuditService());
      const payload = calculationSaveSchema.parse({ title: 'Rescisão — João Fictício', request: laborRequest, processId });
      const saved = svc.save(conn.sqlite, userId, payload);
      expect(saved).toMatchObject({ clientId, caseId, processId, kind: 'labor', processNumber: '0001234-56.2026.5.02.0001' });
      expect(saved.result.requiresLawyerReview).toBe(true);
      expect(saved.totalCents).toBeGreaterThan(1506253); // total atualizado supera o valor sem correção
      expect(saved.indicesVersion).toMatch(/^bcb-sgs-/);

      expect(svc.list(conn.sqlite, { clientId }).map((c) => c.id)).toEqual([saved.id]);
      expect(svc.list(conn.sqlite, { kind: 'financial' })).toHaveLength(0);
      expect(svc.list(conn.sqlite, { search: 'joão' })).toHaveLength(1);

      const updated = svc.save(conn.sqlite, userId, { ...payload, id: saved.id, title: 'Rescisão revisada', notes: 'Conferir FGTS' });
      expect(updated).toMatchObject({ title: 'Rescisão revisada', notes: 'Conferir FGTS' });

      svc.softDelete(conn.sqlite, userId, saved.id);
      expect(svc.list(conn.sqlite)).toHaveLength(0);
      expect(() => svc.get(conn.sqlite, saved.id)).toThrow(/não encontrado/);
      svc.restore(conn.sqlite, userId, saved.id);
      expect(svc.list(conn.sqlite)).toHaveLength(1);

      const actions = (conn.sqlite.prepare("SELECT action FROM audit_logs WHERE entity_type = 'legal_calculations' ORDER BY rowid").all() as Array<{ action: string }>).map(
        (r) => r.action,
      );
      expect(actions).toEqual(['calculations.created', 'calculations.updated', 'calculations.deleted', 'calculations.restored']);
      const auditText = JSON.stringify(conn.sqlite.prepare("SELECT * FROM audit_logs WHERE entity_type = 'legal_calculations'").all());
      expect(auditText).not.toContain('João');
    } finally {
      conn.sqlite.close();
    }
  });

  it('recusa vínculo inconsistente entre cliente e processo', () => {
    const { conn, userId, processId } = setup();
    try {
      const svc = new CalculatorsService(new AuditService());
      expect(() =>
        svc.save(conn.sqlite, userId, calculationSaveSchema.parse({ title: 'X', request: laborRequest, processId, clientId: 'outro-cliente' })),
      ).toThrow(/não pertence ao cliente/);
      expect(() => svc.compute(conn.sqlite, { ...laborRequest, input: { ...laborRequest.input, terminationDate: '2021-01-01' } })).toThrow(
        /anterior à admissão/,
      );
    } finally {
      conn.sqlite.close();
    }
  });

  it('exporta CSV, XLSX e PDF com memória de cálculo e aviso de conferência', async () => {
    const { conn, baseDir, userId } = setup();
    try {
      const svc = new CalculatorsService(new AuditService());
      const saved = svc.save(
        conn.sqlite,
        userId,
        calculationSaveSchema.parse({
          title: 'Débito judicial sintético',
          request: {
            kind: 'financial',
            input: {
              mode: 'update',
              baseDate: '2026-10-15',
              index: 'INPC',
              installments: [{ description: 'Condenação', dueDate: '2025-01-15', amountCents: 1000000 }],
              interest: { type: 'simple', monthlyRatePercent: 1, startRule: 'due_date' },
              finePercent: 0,
              feesPercent: 10,
              art523: true,
            },
          },
        }),
      );
      const csvPath = await svc.exportFile(conn.sqlite, userId, { id: saved.id, format: 'csv', targetPath: path.join(baseDir, 'out', 'calc.csv') }, null);
      const csv = fs.readFileSync(csvPath, 'utf8');
      expect(csv.charCodeAt(0)).toBe(0xfeff);
      expect(csv).toContain('Exige conferência do advogado');
      expect(csv).toContain('CPC, art. 523');

      const xlsxPath = await svc.exportFile(conn.sqlite, userId, { id: saved.id, format: 'xlsx', targetPath: path.join(baseDir, 'out', 'calc.xlsx') }, null);
      const parsed = parseXlsxRows(fs.readFileSync(xlsxPath));
      expect(JSON.stringify(parsed)).toContain('Atualização parcela a parcela');

      let renderedTitle = '';
      let blockCount = 0;
      const pdfPath = await svc.exportFile(
        conn.sqlite,
        userId,
        { id: saved.id, format: 'pdf', targetPath: path.join(baseDir, 'out', 'calc.pdf') },
        async (pdfInput) => {
          renderedTitle = pdfInput.title;
          blockCount = pdfInput.ast.blocks.length;
          return Buffer.from('%PDF-1.7 sintético');
        },
      );
      expect(fs.readFileSync(pdfPath, 'utf8')).toContain('%PDF');
      expect(renderedTitle).toBe('Débito judicial sintético');
      expect(blockCount).toBeGreaterThan(8);
      await expect(
        svc.exportFile(conn.sqlite, userId, { id: saved.id, format: 'pdf', targetPath: path.join(baseDir, 'x.pdf') }, null),
      ).rejects.toThrow(/Cofre/);
      const exported = conn.sqlite.prepare("SELECT COUNT(*) AS n FROM audit_logs WHERE action = 'calculations.exported'").get() as { n: number };
      expect(exported.n).toBe(3);
    } finally {
      conn.sqlite.close();
    }
  });

  it('atualiza índices só pelo serviço explícito e mantém a tabela embutida como base', async () => {
    const { conn, userId } = setup();
    try {
      const calls: string[] = [];
      const fakeFetch: FetchLike = async (url) => {
        calls.push(String(url));
        return new Response(
          JSON.stringify([
            { data: '01/10/2026', valor: '0.11' },
            { data: '01/11/2026', valor: '0.22' },
          ]),
          { status: 200 },
        );
      };
      const svc = new CalculatorsService(new AuditService(), fakeFetch);
      const before = svc.indexStatus(conn.sqlite);
      expect(before.origin).toBe('embedded');
      expect(calls).toHaveLength(0); // consultar o status nunca acessa a internet

      const after = await svc.updateIndices(conn.sqlite, userId, new Date('2026-12-02T12:00:00Z'));
      expect(after.origin).toBe('downloaded');
      expect(after.version).toBe('bcb-sgs-2026-12-02');
      expect(calls.every((u) => u.startsWith('https://api.bcb.gov.br/dados/serie/bcdata.sgs.'))).toBe(true);
      expect(calls.some((u) => /[?&](cpf|nome|client)/i.test(u))).toBe(false);
      const table = svc.getIndexTable(conn.sqlite);
      expect(table.rate('IPCA', '2026-11')).toBe(0.22); // mês da atualização
      expect(table.rate('IPCA', '2023-01')).toBeCloseTo(0.53, 2); // continua vindo da tabela embutida
    } finally {
      conn.sqlite.close();
    }
  });

  it('permissões: advogado e financeiro salvam; visualizador só consulta', () => {
    expect(hasPermission('lawyer', 'calculations:write')).toBe(true);
    expect(hasPermission('finance', 'calculations:write')).toBe(true);
    expect(hasPermission('viewer', 'calculations:read')).toBe(true);
    expect(hasPermission('viewer', 'calculations:write')).toBe(false);
  });
});
