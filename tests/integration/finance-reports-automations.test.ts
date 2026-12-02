import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { DatabaseConnection } from '@database/connection';
import { parseXlsxRows } from '@core/spreadsheets/xlsxLite';
import { AutomationsService } from '@modules/automationsService';
import { CasesService } from '@modules/casesService';
import { ClientsService } from '@modules/clientsService';
import { FinanceService } from '@modules/financeService';
import { ReportsService } from '@modules/reportsService';
import { generateRecoveryKey } from '@security/crypto';
import { SessionManager } from '@security/session';
import { AuditService } from '@services/auditService';
import { AuthService } from '@services/authService';
import { BootstrapConfigStore } from '@services/bootstrapConfig';
import { OfficeService } from '@services/officeService';
import { VaultService } from '@services/vaultService';

const tempDirs: string[] = [];
const cleanups: Array<() => void> = [];

afterEach(() => {
  while (cleanups.length > 0) {
    try {
      cleanups.pop()?.();
    } catch {
      // ignora erro de encerramento no Windows
    }
  }
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      try {
        fs.rmSync(dir, { recursive: true, force: true });
      } catch {
        // fallback silencioso
      }
    }
  }
});

describe('Integração Fase 7: Financeiro em Centavos, Relatórios e Automações Locais', () => {
  it('separa contas Escritório vs Terceiros, gera recibos PDF cifrados, exporta relatórios e aplica idempotência em automações', async () => {
    const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jurisflow-phase7-'));
    tempDirs.push(baseDir);

    const vaultRootPath = path.join(baseDir, 'data');
    const configStore = new BootstrapConfigStore(path.join(baseDir, 'cfg'));
    const session = new SessionManager();
    const audit = new AuditService();
    let conn: DatabaseConnection | null = null;

    const authService = new AuthService({
      configStore,
      session,
      audit,
      dpapi: {
        isAvailable: () => false,
        encrypt: () => '',
        decrypt: () => Buffer.alloc(0),
      },
      defaultVaultRootPath: vaultRootPath,
      defaultBackupRootPath: path.join(baseDir, 'backups'),
      appVersion: '0.7.0-test',
      getConnection: () => conn,
      setConnection: (c) => {
        conn = c;
      },
    });
    cleanups.push(() => authService.lock());

    authService.completeOnboarding({
      lawyerName: 'Dr. Sintético Fase 7',
      oabNumber: '24680',
      oabUf: 'MA',
      officeName: 'Escritório Sintético Fase 7',
      cpfCnpj: '',
      phone: '(98) 3200-0000',
      whatsapp: '(98) 98888-0000',
      email: 'financeiro@sintetico.test',
      address: 'Av. Exemplo, 200, São Luís - MA',
      docHeaderText: '',
      docFooterText: '',
      timezone: 'America/Sao_Paulo',
      clientCodeFormat: 'CLI-0001',
      vaultRootPath,
      backupRootPath: path.join(baseDir, 'backups'),
      allowCloudSyncOverride: false,
      activeAreaCodes: ['previdenciario', 'consumidor'],
      masterPassword: 'SenhaFase7#2026',
      enableDpapiQuickUnlock: false,
      recoveryKey: generateRecoveryKey(),
      recoveryKeyConfirmed: true,
      theme: 'system',
      inactivityMinutes: 15,
    });

    const officeService = new OfficeService(configStore, audit);
    const clientsService = new ClientsService(audit);
    const casesService = new CasesService(audit);
    const vaultService = new VaultService();
    const financeService = new FinanceService(vaultService, audit);
    const reportsService = new ReportsService(financeService, audit);
    const automationsService = new AutomationsService(audit);

    const userId = session.getUser()!.id;
    const sqlite = conn!.sqlite;
    const dek = session.getDekCopy()!;
    cleanups.push(() => dek.fill(0));

    const areas = officeService.listLegalAreas(sqlite);
    const prevArea = areas.find((a) => a.code === 'previdenciario')!;

    const antonio = clientsService.create(sqlite, userId, {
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
      leadSource: 'Teste',
      firstAttendanceAt: null,
      status: 'active',
      notes: '',
      contacts: [],
    });

    const { caseItem: antonioCase } = casesService.create(sqlite, userId, {
      clientId: antonio.id,
      legalAreaId: prevArea.id,
      title: 'Benefício Previdenciário',
      demandType: 'previdenciario',
      factsSummary: '',
      clientGoal: '',
      preliminaryBasis: '',
      existingEvidence: '',
      missingEvidence: '',
      strategy: '',
      risks: '',
      estimatedValueCents: 300_000,
      stage: 'new_attendance',
      priority: 'high',
      nextAction: '',
      parties: [],
      createKanbanCard: false,
    });

    // 1. Contrato de honorários R$ 3.000,00 em 3x (conta Escritório)
    const todayIso = new Date().toISOString().slice(0, 10);
    const contract = financeService.createContract(sqlite, userId, {
      clientId: antonio.id,
      caseId: antonioCase.id,
      title: 'Honorários Contratuais Previdenciários',
      feeType: 'contractual',
      ownershipType: 'office',
      totalAmountCents: 300_000,
      installmentsCount: 3,
      firstDueDate: todayIso,
    });
    expect(contract.installments).toHaveLength(3);
    expect(contract.installments[0]!.amountCents).toBe(100_000);

    // 2. Despesa do escritório R$ 450,00 (liquidada hoje)
    financeService.createEntry(sqlite, userId, {
      clientId: antonio.id,
      caseId: antonioCase.id,
      entryKind: 'expense',
      ownershipType: 'office',
      category: 'Perícia',
      description: 'Taxa de cópia e protocolo',
      amountCents: 45_000,
      dueDate: todayIso,
      settledImmediately: true,
    });

    // 3. Valor de cliente separado (Alvará R$ 15.000,00 — client_funds)
    financeService.createEntry(sqlite, userId, {
      clientId: antonio.id,
      caseId: antonioCase.id,
      entryKind: 'income',
      ownershipType: 'client_funds',
      category: 'Alvará Judicial',
      description: 'Alvará depositado para repasse ao cliente',
      amountCents: 1_500_000,
      dueDate: todayIso,
      settledImmediately: true,
    });

    // 4. Registrar pagamento da 1ª parcela (R$ 1.000,00) + gerar Recibo PDF cifrado
    const exportedReceiptPath = path.join(baseDir, 'exports', 'recibo_01.pdf');
    const requestId = '1b97c3b1-75d7-41a1-bce6-94f98ef7e770';
    const payment = await financeService.recordPayment(sqlite, vaultRootPath, dek, userId, {
      requestId,
      installmentId: contract.installments[0]!.id,
      amountCents: 100_000,
      paidAt: todayIso,
      paymentMethod: 'pix',
      exportReceiptPath: exportedReceiptPath,
    });

    expect(payment.receiptDocumentId).toBeTruthy();
    const repeated = await financeService.recordPayment(sqlite, vaultRootPath, dek, userId, {
      requestId,
      installmentId: contract.installments[0]!.id,
      amountCents: 100_000,
      paymentMethod: 'pix',
    });
    expect(repeated.id).toBe(payment.id);
    expect(financeService.listPayments(sqlite)).toHaveLength(1);
    expect(fs.readFileSync(exportedReceiptPath).subarray(0, 5).toString('latin1')).toBe('%PDF-');

    // Conferir separação contábil estrita
    const summary = financeService.getSummary(sqlite);
    expect(summary.office.receivableCents).toBe(200_000);
    expect(summary.office.receivedMonthCents).toBe(100_000);
    expect(summary.office.expensesMonthCents).toBe(45_000);
    expect(summary.office.netMonthCents).toBe(55_000);
    expect(summary.clientFunds.balanceCents).toBe(1_500_000);

    // 5. Exportar Livro-Caixa XLSX e CSV
    const ledgerXlsxPath = path.join(baseDir, 'exports', 'livro_caixa.xlsx');
    const ledgerCsvPath = path.join(baseDir, 'exports', 'livro_caixa.csv');
    financeService.exportLedger(sqlite, userId, { format: 'xlsx', targetPath: ledgerXlsxPath });
    financeService.exportLedger(sqlite, userId, { format: 'csv', targetPath: ledgerCsvPath });
    const parsedLedger = parseXlsxRows(fs.readFileSync(ledgerXlsxPath));
    expect(parsedLedger.totalRows).toBeGreaterThanOrEqual(3);
    expect(fs.readFileSync(ledgerCsvPath, 'utf8')).toContain('Honorários Contratuais Previdenciários');

    // 6. Relatórios Gerenciais + RBAC + Exportação PDF/XLSX
    expect(() =>
      reportsService.generateReportData(sqlite, 'intern', { kind: 'financial_summary' }),
    ).toThrow();

    const finReport = reportsService.generateReportData(sqlite, 'admin', {
      kind: 'financial_summary',
    });
    expect(finReport.kpis.some((k) => k.label === 'Honorários a Receber')).toBe(true);

    const reportPdfPath = path.join(baseDir, 'exports', 'relatorio_casos.pdf');
    await reportsService.exportReport(sqlite, 'admin', userId, {
      kind: 'cases_by_area',
      format: 'pdf',
      targetPath: reportPdfPath,
    });
    expect(fs.readFileSync(reportPdfPath).subarray(0, 5).toString('latin1')).toBe('%PDF-');

    // 7. Motor de Automações Locais: Dry-Run, Execução Real e Idempotência
    const rules = automationsService.listRules(sqlite);
    expect(rules.length).toBeGreaterThanOrEqual(3);
    const prevRule = rules.find((r) => r.id === 'auto-sys-01')!;
    expect(prevRule.isEnabled).toBe(false);
    expect(prevRule.testMode).toBe(true);

    // Dry-run não cria tarefa
    const dryRun = automationsService.testRule(sqlite, userId, {
      automationId: prevRule.id,
      samplePayload: {
        title: 'Teste Dry-Run',
        clientName: 'Antônio Duailibe',
        legalAreaCode: 'previdenciario',
      },
    });
    expect(dryRun.status).toBe('dry_run');
    const tasksAfterDry = sqlite
      .prepare('SELECT COUNT(*) AS total FROM tasks WHERE deleted_at IS NULL')
      .get() as { total: number };
    expect(tasksAfterDry.total).toBe(0);

    // Ativar em produção local e disparar duas vezes com mesmo entityId -> idempotência cria apenas 1 tarefa
    automationsService.updateRule(sqlite, userId, {
      id: prevRule.id,
      isEnabled: true,
      testMode: false,
    });

    const firstDispatch = automationsService.dispatchEvent(sqlite, userId, {
      triggerEvent: 'case.created',
      entityId: antonioCase.id,
      payload: {
        caseId: antonioCase.id,
        clientId: antonio.id,
        clientName: antonio.fullName,
        title: antonioCase.title,
        legalAreaCode: 'previdenciario',
      },
    });
    expect(firstDispatch).toHaveLength(1);
    expect(firstDispatch[0]!.status).toBe('success');

    const secondDispatch = automationsService.dispatchEvent(sqlite, userId, {
      triggerEvent: 'case.created',
      entityId: antonioCase.id,
      payload: {
        caseId: antonioCase.id,
        clientId: antonio.id,
        clientName: antonio.fullName,
        title: antonioCase.title,
        legalAreaCode: 'previdenciario',
      },
    });
    expect(secondDispatch).toHaveLength(0);

    const tasksAfterReal = sqlite
      .prepare('SELECT COUNT(*) AS total FROM tasks WHERE deleted_at IS NULL')
      .get() as { total: number };
    expect(tasksAfterReal.total).toBe(1);

    // 8. Integridade da cadeia de auditoria
    expect(audit.verifyChain(sqlite).valid).toBe(true);
  });
});
