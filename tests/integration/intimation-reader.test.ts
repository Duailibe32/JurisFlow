import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { afterEach, describe, expect, it } from 'vitest';
import { openEncryptedDatabase } from '@database/connection';
import { runDatabaseMigrations } from '@database/migrations';
import { runDatabaseSeeds } from '@database/seed';
import { CasesService } from '@modules/casesService';
import { ClientsService } from '@modules/clientsService';
import { DeadlinesService } from '@modules/deadlinesService';
import { IntimationReaderService } from '@modules/intimationReaderService';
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
        // fallback Windows
      }
    }
  }
});

describe('Integração Leitor de Intimações (Texto & PDF Offline -> Match Local -> Prazo)', () => {
  it('lê recorte TXT e PDF sintético, localiza Antônio Duailibe no SQLCipher, gera prazo preliminar e mantém audit_logs íntegro', async () => {
    const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jurisflow-intimation-'));
    tempDirs.push(baseDir);
    const dbPath = path.join(baseDir, 'jurisflow.db');
    const dek = Buffer.alloc(32, 0x55);

    const conn = openEncryptedDatabase(dbPath, dek);
    try {
      runDatabaseMigrations(conn.sqlite, dbPath);
      runDatabaseSeeds(conn.sqlite, ['civel']);

      const roleRow = conn.sqlite
        .prepare("SELECT id FROM roles WHERE code = 'admin'")
        .get() as { id: string };
      const userId = 'usr-intim-test';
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
      const deadlinesService = new DeadlinesService(audit);
      const readerService = new IntimationReaderService(audit);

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
        title: 'Ação Declaratória Sintética',
        demandType: 'Cível',
        factsSummary: '',
        clientGoal: '',
        preliminaryBasis: '',
        existingEvidence: '',
        missingEvidence: '',
        strategy: '',
        risks: '',
        estimatedValueCents: 2000000,
        stage: 'protocolado',
        priority: 'high',
        nextAction: '',
        parties: [],
        createKanbanCard: false,
      });

      const proc = processesService.create(conn.sqlite, userId, {
        caseId: createdCase.caseItem.id,
        processKind: 'judicial',
        cnjNumber: '0009876-54.2026.8.26.0100',
        adminNumber: '',
        courtOrOrgan: 'TJSP',
        comarca: 'São Paulo',
        varaOrUnit: '5ª Vara Cível',
        instance: '1º Grau',
        legalClass: '',
        subject: '',
        partiesSummary: '',
        lawyersSummary: '',
        causeValueCents: 2000000,
        filedAt: '2026-10-01',
        status: 'active',
        nextAction: '',
        officialUrl: '',
      });

      // 1. Leitura via texto colado
      const txtParsed = readerService.parseTextAndMatch(
        conn.sqlite,
        userId,
        'DJEN - Processo 0009876-54.2026.8.26.0100. Publicado em 01/12/2026. Intimacao para apresentar Replica a Contestacao no prazo de 15 dias uteis.',
      );
      expect(txtParsed.matchedProcess?.processId).toBe(proc.id);
      expect(txtParsed.matchedProcess?.clientName).toBe('Antônio Duailibe');
      expect(txtParsed.suggestedInitialEventDate).toBe('2026-12-01');
      expect(txtParsed.suggestedAmount).toBe(15);

      // 2. Leitura via PDF sintético gerado offline sem alterar o original
      const pdfDoc = await PDFDocument.create();
      const page = pdfDoc.addPage([595, 842]);
      const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
      page.drawText('PJe TJSP - Processo 0009876-54.2026.8.26.0100', { x: 40, y: 760, size: 12, font });
      page.drawText('Publicado em 02/12/2026. Intimacao para Contrarrazoes em 15 dias uteis.', {
        x: 40,
        y: 735,
        size: 12,
        font,
      });
      const pdfBytes = Buffer.from(await pdfDoc.save());
      const pdfPath = path.join(baseDir, 'intimacao-sintetica.pdf');
      fs.writeFileSync(pdfPath, pdfBytes);

      const pdfParsed = await readerService.parseFileAndMatch(conn.sqlite, userId, pdfPath);
      expect(pdfParsed.sourceFileName).toBe('intimacao-sintetica.pdf');
      expect(pdfParsed.extractionEngine).toBe('pdf_text');
      expect(pdfParsed.matchedProcess?.caseId).toBe(createdCase.caseItem.id);
      expect(pdfParsed.publicationDate).toBe('2026-12-02');
      expect(pdfParsed.suggestedAmount).toBe(15);

      // Arquivo original intacto
      expect(fs.readFileSync(pdfPath).equals(pdfBytes)).toBe(true);

      // 3. Criar prazo preliminar a partir do resultado extraído
      const dl = deadlinesService.createDeadline(conn.sqlite, userId, {
        title: pdfParsed.suggestedTitle,
        deadlineType: pdfParsed.suggestedDeadlineType,
        processId: pdfParsed.matchedProcess!.processId,
        caseId: pdfParsed.matchedProcess!.caseId,
        clientId: pdfParsed.matchedProcess!.clientId,
        initialEventDate: pdfParsed.suggestedInitialEventDate!,
        countingRegime: pdfParsed.suggestedRegime,
        amount: pdfParsed.suggestedAmount,
        unit: pdfParsed.suggestedUnit,
        courtCalendarId: 'cal-br-nacional-base',
        publicationDate: pdfParsed.publicationDate,
        serviceDate: pdfParsed.serviceDate,
        infoSource: `${pdfParsed.sourceSystem} (${pdfParsed.sourceFileName})`,
        priority: 'high',
        notes: pdfParsed.excerpt,
      });
      expect(dl.status).toBe('pending_confirmation');
      expect(audit.verifyChain(conn.sqlite).valid).toBe(true);
    } finally {
      conn.close();
    }
  });
});
