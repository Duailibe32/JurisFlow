import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { afterEach, describe, expect, it } from 'vitest';
import { openEncryptedDatabase, type DatabaseConnection } from '@database/connection';
import { CasesService } from '@modules/casesService';
import { ChecklistsService } from '@modules/checklistsService';
import { ClientsService } from '@modules/clientsService';
import { DeadlinesService } from '@modules/deadlinesService';
import { DocumentsService } from '@modules/documentsService';
import { KanbanService } from '@modules/kanbanService';
import { TriageService } from '@modules/triageService';
import {
  generateRecoveryKey,
  normalizeRecoveryKey,
  unwrapDekWithSecret,
} from '@security/crypto';
import { SessionManager } from '@security/session';
import { AuditService } from '@services/auditService';
import { AuthService } from '@services/authService';
import { BackupService } from '@services/backupService';
import { BootstrapConfigStore } from '@services/bootstrapConfig';
import { OfficeService } from '@services/officeService';
import { PdfService } from '@services/pdfService';
import { VaultService } from '@services/vaultService';

const tempDirs: string[] = [];
const cleanups: Array<() => void> = [];

afterEach(() => {
  while (cleanups.length > 0) {
    try {
      cleanups.pop()?.();
    } catch {
      // ignora erro de encerramento
    }
  }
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

async function createSyntheticPdf(targetPath: string, lines: string[]): Promise<void> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const page = doc.addPage([595.28, 841.89]);
  let y = 760;
  for (const line of lines) {
    page.drawText(line, { x: 48, y, size: 12, font });
    y -= 24;
  }
  fs.writeFileSync(targetPath, Buffer.from(await doc.save()));
}

describe('Cenário Integrado MVP (Seção 42): Antônio Duailibe & Vanessa Lima + Backup + Restauração Limpa', () => {
  it('executa toda a jornada jurídica do MVP, cria backup criptografado e restaura 100% em diretório limpo via Kit de Recuperação Offline', async () => {
    const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jurisflow-mvp-s42-'));
    tempDirs.push(baseDir);

    const vaultRootPath = path.join(baseDir, 'data');
    const backupRootPath = path.join(baseDir, 'backups');
    const loteDir = path.join(baseDir, 'lote_misto');
    const exportFoldersDir = path.join(baseDir, 'pastas_windows');
    const restoreCleanDir = path.join(baseDir, 'restaurado_limpo');
    fs.mkdirSync(loteDir, { recursive: true });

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
      defaultBackupRootPath: backupRootPath,
      appVersion: '0.5.0-mvp',
      getConnection: () => conn,
      setConnection: (c) => {
        conn = c;
      },
    });
    cleanups.push(() => authService.lock());

    const masterPassword = 'SenhaMvpCompleta#2026';
    const recoveryKey = generateRecoveryKey();

    authService.completeOnboarding({
      lawyerName: 'Dr. Rogério Júnior (Sintético)',
      oabNumber: '10101',
      oabUf: 'MA',
      officeName: 'Escritório Modelo MVP',
      cpfCnpj: '',
      phone: '',
      whatsapp: '',
      email: '',
      address: '',
      docHeaderText: '',
      docFooterText: '',
      timezone: 'America/Sao_Paulo',
      clientCodeFormat: 'CLI-0001',
      vaultRootPath,
      backupRootPath,
      allowCloudSyncOverride: false,
      activeAreaCodes: ['previdenciario', 'consumidor', 'civel'],
      masterPassword,
      enableDpapiQuickUnlock: false,
      recoveryKey,
      recoveryKeyConfirmed: true,
      theme: 'system',
      inactivityMinutes: 15,
    });

    const officeService = new OfficeService(configStore, audit);
    const clientsService = new ClientsService(audit);
    const casesService = new CasesService(audit);
    const kanbanService = new KanbanService(audit);
    const vaultService = new VaultService();
    const pdfService = new PdfService();
    const checklistsService = new ChecklistsService(audit);
    const triageService = new TriageService(vaultService, checklistsService, audit);
    const documentsService = new DocumentsService(vaultService, pdfService, audit);
    const deadlinesService = new DeadlinesService(audit);
    const backupService = new BackupService(audit);

    const userId = session.getUser()!.id;
    const sqlite = conn!.sqlite;
    const dek = session.getDekCopy()!;
    const areas = officeService.listLegalAreas(sqlite);
    const prevId = areas.find((a) => a.code === 'previdenciario')!.id;
    const consId = areas.find((a) => a.code === 'consumidor')!.id;

    // 1 & 2. Clientes e Casos (Antônio Duailibe + Vanessa Lima)
    const antonio = clientsService.create(sqlite, userId, {
      personType: 'PF',
      fullName: 'Antônio Duailibe',
      socialName: '',
      cpfCnpj: '111.444.777-35',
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
    const vanessa = clientsService.create(sqlite, userId, {
      personType: 'PF',
      fullName: 'Vanessa Lima',
      socialName: '',
      cpfCnpj: '529.982.247-25',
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

    const casoAnt = casesService.create(sqlite, userId, {
      clientId: antonio.id,
      legalAreaId: prevId,
      title: 'Aposentadoria',
      demandType: 'Aposentadoria',
      factsSummary: '',
      clientGoal: '',
      preliminaryBasis: '',
      existingEvidence: '',
      missingEvidence: '',
      strategy: '',
      risks: '',
      estimatedValueCents: 3500000,
      stage: 'awaiting_docs',
      priority: 'high',
      nextAction: 'Triar documentos',
      parties: [],
      createKanbanCard: true,
    });
    const casoVan = casesService.create(sqlite, userId, {
      clientId: vanessa.id,
      legalAreaId: consId,
      title: 'Cobrança indevida',
      demandType: 'Cobrança indevida',
      factsSummary: '',
      clientGoal: '',
      preliminaryBasis: '',
      existingEvidence: '',
      missingEvidence: '',
      strategy: '',
      risks: '',
      estimatedValueCents: 750000,
      stage: 'awaiting_docs',
      priority: 'medium',
      nextAction: 'Triar documentos',
      parties: [],
      createKanbanCard: true,
    });

    const templates = checklistsService.listTemplates(sqlite);
    checklistsService.applyTemplateToCase(
      sqlite,
      userId,
      casoAnt.caseItem.id,
      templates.find((t) => t.legalAreaId === prevId)!.id,
    );
    checklistsService.applyTemplateToCase(
      sqlite,
      userId,
      casoVan.caseItem.id,
      templates.find((t) => t.legalAreaId === consId)!.id,
    );

    // 3. Gerar lote único: 6 docs Antônio + 5 docs Vanessa + 1 ambíguo
    await createSyntheticPdf(path.join(loteDir, 'ant_rg.pdf'), [
      'REGISTRO GERAL CARTEIRA DE IDENTIDADE SECRETARIA DE SEGURANCA SSP ORGAO EXPEDIDOR',
      'ANTONIO DUAILIBE CPF 111.444.777-35',
    ]);
    await createSyntheticPdf(path.join(loteDir, 'ant_cpf.pdf'), [
      'RECEITA FEDERAL CADASTRO DE PESSOAS FISICAS COMPROVANTE DE INSCRICAO E DE SITUACAO CADASTRAL',
      'ANTONIO DUAILIBE CPF 111.444.777-35',
    ]);
    await createSyntheticPdf(path.join(loteDir, 'ant_proc.pdf'), [
      'PROCURACAO AD JUDICIA ET EXTRA OUTORGANTE OUTORGADO AMPLOS PODERES',
      'ANTONIO DUAILIBE CPF 111.444.777-35',
    ]);
    await createSyntheticPdf(path.join(loteDir, 'ant_hipo.pdf'), [
      'DECLARACAO DE HIPOSSUFICIENCIA JUSTICA GRATUITA NAO POSSUO CONDICOES FINANCEIRAS ART. 98',
      'ANTONIO DUAILIBE CPF 111.444.777-35',
    ]);
    await createSyntheticPdf(path.join(loteDir, 'ant_res.pdf'), [
      'COMPROVANTE DE RESIDENCIA CONTA DE ENERGIA ELETRICA UNIDADE CONSUMIDORA CEP 65000-000',
      'ANTONIO DUAILIBE CPF 111.444.777-35',
    ]);
    await createSyntheticPdf(path.join(loteDir, 'ant_cnis.pdf'), [
      'INSS CADASTRO NACIONAL DE INFORMACOES SOCIAIS CNIS RELACAO DE VINCULOS E REMUNERACOES',
      'ANTONIO DUAILIBE CPF 111.444.777-35',
    ]);

    await createSyntheticPdf(path.join(loteDir, 'van_rg.pdf'), [
      'REGISTRO GERAL CARTEIRA DE IDENTIDADE SSP ORGAO EXPEDIDOR FILIACAO',
      'VANESSA LIMA CPF 529.982.247-25',
    ]);
    await createSyntheticPdf(path.join(loteDir, 'van_cpf.pdf'), [
      'MINISTERIO DA FAZENDA RECEITA FEDERAL CADASTRO DE PESSOAS FISICAS',
      'VANESSA LIMA CPF 529.982.247-25',
    ]);
    await createSyntheticPdf(path.join(loteDir, 'van_proc.pdf'), [
      'PROCURACAO AD JUDICIA ET EXTRA OUTORGANTE OUTORGADO AMPLOS PODERES',
      'VANESSA LIMA CPF 529.982.247-25',
    ]);
    await createSyntheticPdf(path.join(loteDir, 'van_contrato.pdf'), [
      'CONTRATO DE PRESTACAO DE SERVICOS CLAUSULA PRIMEIRA PARTES CONTRATANTES FORO DE ELEICAO',
      'VANESSA LIMA CPF 529.982.247-25',
    ]);
    await createSyntheticPdf(path.join(loteDir, 'van_pag.pdf'), [
      'COMPROVANTE DE PAGAMENTO EXTRATO BANCARIO CONTA CORRENTE FATURA',
      'VANESSA LIMA CPF 529.982.247-25',
    ]);

    await createSyntheticPdf(path.join(loteDir, 'misto_ambiguo.pdf'), [
      'PROCURACAO AD JUDICIA OUTORGANTE',
      'ANTONIO DUAILIBE CPF 111.444.777-35 E VANESSA LIMA CPF 529.982.247-25',
    ]);

    const batch = await triageService.importPaths(sqlite, dek, vaultRootPath, userId, {
      paths: [loteDir],
      sourceType: 'drag_drop',
    });
    expect(batch.totalFiles).toBe(12);
    expect(batch.processedFiles).toBe(12);

    const queue = triageService.listReviewQueue(sqlite, 'pending');
    const ambig = queue.find((q) => q.originalFilename === 'misto_ambiguo.pdf');
    expect(ambig?.isAmbiguous).toBe(true);
    expect(ambig?.suggestedClientId).toBeNull();

    // Aprova os 11 inequívocos em lote; o ambíguo deve ser pulado e permanecer pendente
    const approvedRes = triageService.batchApproveLowRisk(
      sqlite,
      userId,
      queue.map((q) => q.reviewId),
    );
    expect(approvedRes.approvedCount).toBe(11);
    expect(approvedRes.skippedIds).toEqual([ambig!.reviewId]);

    // 4. Dossiês individuais + Exportação de pastas reais
    const antDocs = documentsService.listDocuments(sqlite, { clientId: antonio.id });
    const vanDocs = documentsService.listDocuments(sqlite, { clientId: vanessa.id });
    expect(antDocs.length).toBe(6);
    expect(vanDocs.length).toBe(5);

    const dossAnt = await documentsService.buildDossier(sqlite, dek, vaultRootPath, userId, {
      documentIds: antDocs.map((d) => d.id),
      title: 'Dossiê Antônio Duailibe',
      preset: 'previdenciario',
      clientId: antonio.id,
      caseId: casoAnt.caseItem.id,
      includeCover: true,
      includeIndex: true,
      includePageNumbers: true,
      maxVolumeSizeMb: null,
      saveToCaseVault: true,
      exportTargetDir: null,
    });
    expect(dossAnt.outputDocumentIds.length).toBe(1);

    const dossVan = await documentsService.buildDossier(sqlite, dek, vaultRootPath, userId, {
      documentIds: vanDocs.map((d) => d.id),
      title: 'Dossiê Vanessa Lima',
      preset: 'complete',
      clientId: vanessa.id,
      caseId: casoVan.caseItem.id,
      includeCover: true,
      includeIndex: true,
      includePageNumbers: true,
      maxVolumeSizeMb: null,
      saveToCaseVault: true,
      exportTargetDir: null,
    });
    expect(dossVan.outputDocumentIds.length).toBe(1);

    const exported = documentsService.exportFolderStructure(sqlite, dek, vaultRootPath, userId, {
      targetDir: exportFoldersDir,
    });
    expect(exported.exportedCount).toBeGreaterThanOrEqual(13);

    // 5. Cadastrar e confirmar prazo + movimentar cartão Kanban
    const dl = deadlinesService.createDeadline(sqlite, userId, {
      title: 'Protocolo Inicial Aposentadoria',
      deadlineType: 'Protocolo',
      processId: null,
      caseId: casoAnt.caseItem.id,
      clientId: antonio.id,
      initialEventDate: new Date().toISOString().slice(0, 10),
      infoSource: 'Planejamento',
      publicationDate: null,
      serviceDate: null,
      countingRegime: 'cpc_dias_uteis',
      amount: 10,
      unit: 'days',
      courtCalendarId: 'cal-br-nacional-base',
      priority: 'high',
      notes: '',
    });
    deadlinesService.confirmDeadline(sqlite, userId, {
      deadlineId: dl.id,
      confirmedDueAt: dl.calculatedDueAt,
    });

    const boards = kanbanService.listBoards(sqlite);
    const boardData = kanbanService.getBoardData(sqlite, boards[0]!.id);
    const targetCol = boardData.columns.find((c) => c.stageKey === 'ready_for_filing')!;
    const antCard = boardData.cards.find((c) => c.caseId === casoAnt.caseItem.id)!;
    kanbanService.moveCard(sqlite, userId, {
      cardId: antCard.id,
      targetColumnId: targetCol.id,
      targetPosition: 0,
    });

    // 6. Criar Backup completo criptografado e restaurar em diretório limpo via Kit de Recuperação Offline
    const envelope = configStore.getVaultEnvelope(vaultRootPath)!;
    const backup = backupService.createBackup(sqlite, dek, {
      vaultRootPath,
      targetDir: backupRootPath,
      userId,
      appVersion: '0.5.0-mvp',
      envelope,
    });
    const container = fs.readFileSync(backup.filePath);
    expect(container.subarray(0, 8).toString('ascii')).toBe('JFBK0002');
    const backupHeader = container.subarray(12, 12 + container.readUInt32BE(8)).toString('utf8');
    expect(backupHeader).not.toContain('passwordHash');
    expect(backupHeader).not.toContain('fullName');
    dek.fill(0);

    // Encerrar banco original e restaurar em pasta limpa sem usar sessão ativa
    authService.lock();

    const restored = backupService.restoreBackupToDirectory({
      backupFilePath: backup.filePath,
      targetVaultRootPath: restoreCleanDir,
      recoveryKey,
      recoveryBackupRoot: path.join(baseDir, 'novos-backups'),
    });
    expect(restored.auditChainValid).toBe(true);
    expect(restored.fileCount).toBeGreaterThanOrEqual(14); // jurisflow.db + 12 originais + 2 dossiês

    // Abrir o banco restaurado de forma independente e confirmar 100% de persistência
    const restoredEnvelope = new BootstrapConfigStore(path.join(baseDir, 'cfg')).getVaultEnvelope(
      restoreCleanDir,
    )!;
    const restoredDek = unwrapDekWithSecret(
      restoredEnvelope.recoveryWrappedDek,
      normalizeRecoveryKey(recoveryKey),
    );
    const restoredConn = openEncryptedDatabase(
      path.join(restoreCleanDir, 'db', 'jurisflow.db'),
      restoredDek,
    );
    try {
      const restoredSettings = restoredConn.sqlite
        .prepare('SELECT vault_root_path, backup_root_path FROM office_settings WHERE id = ?')
        .get('default-office');
      expect(restoredSettings).toEqual({
        vault_root_path: restoreCleanDir,
        backup_root_path: path.join(baseDir, 'novos-backups'),
      });
      expect(clientsService.list(restoredConn.sqlite, { search: '', status: 'all' }).length).toBe(2);
      expect(documentsService.listDocuments(restoredConn.sqlite).length).toBeGreaterThanOrEqual(13);
      expect(checklistsService.getCaseChecklist(restoredConn.sqlite, casoAnt.caseItem.id)!.completionPercent).toBeGreaterThan(50);
      expect(deadlinesService.listDeadlines(restoredConn.sqlite)[0]?.status).toBe('active');
      const restoredBoard = kanbanService.getBoardData(restoredConn.sqlite, boards[0]!.id);
      const movedCard = restoredBoard.cards.find((c) => c.id === antCard.id)!;
      expect(movedCard.columnId).toBe(targetCol.id);
      expect(audit.verifyChain(restoredConn.sqlite).valid).toBe(true);
    } finally {
      restoredDek.fill(0);
      restoredConn.close();
    }
  });
});
