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
import { AuditService } from '@services/auditService';

const tempDirs: string[] = [];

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

describe('Exclusão de processo (lixeira) com auditoria e desfazer', () => {
  it('exclui logicamente, mantém vínculos, audita e permite restaurar', () => {
    const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jurisflow-procdel-'));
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
      const userId = 'usr-procdel-test';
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
        fullName: 'Maria Sintética de Teste',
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

      processesService.addMovement(conn.sqlite, userId, {
        processId: proc.id,
        movementDate: '2026-11-10',
        title: 'Despacho sintético',
        description: '',
        requiresDeadline: false,
      });

      const impact = processesService.getDeletionImpact(conn.sqlite, proc.id);
      expect(impact.movements).toBe(1);
      expect(impact.pendingDeadlines).toBe(0);
      expect(impact.linkedDocuments).toBe(0);

      processesService.softDelete(conn.sqlite, userId, proc.id);

      // Sai da lista e não pode mais ser aberto nem excluído de novo
      expect(processesService.list(conn.sqlite, { processKind: 'judicial', search: '', status: 'all' }).map((p) => p.id)).not.toContain(proc.id);
      expect(() => processesService.getById(conn.sqlite, proc.id)).toThrow();
      expect(() => processesService.softDelete(conn.sqlite, userId, proc.id)).toThrow();

      // Nada foi apagado do banco
      const row = conn.sqlite.prepare('SELECT deleted_at FROM processes WHERE id = ?').get(proc.id) as {
        deleted_at: string | null;
      };
      expect(row.deleted_at).toBeTruthy();
      const movs = conn.sqlite
        .prepare('SELECT COUNT(*) AS total FROM process_movements WHERE process_id = ?')
        .get(proc.id) as { total: number };
      expect(movs.total).toBe(1);

      const restored = processesService.restore(conn.sqlite, userId, proc.id);
      expect(restored.id).toBe(proc.id);
      expect(processesService.list(conn.sqlite, { processKind: 'judicial', search: '', status: 'all' }).map((p) => p.id)).toContain(proc.id);
      expect(() => processesService.restore(conn.sqlite, userId, proc.id)).toThrow();

      const actions = (
        conn.sqlite
          .prepare("SELECT action FROM audit_logs WHERE entity_id = ? AND action LIKE 'process.%' ORDER BY rowid")
          .all(proc.id) as Array<{ action: string }>
      ).map((r) => r.action);
      expect(actions).toEqual(expect.arrayContaining(['process.deleted', 'process.restored']));
      expect(audit.verifyChain(conn.sqlite).valid).toBe(true);
    } finally {
      conn.close();
    }
  });
});
