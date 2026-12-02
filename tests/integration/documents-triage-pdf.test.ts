import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import sharp from 'sharp';
import { afterEach, describe, expect, it } from 'vitest';
import type { DatabaseConnection } from '@database/connection';
import { CasesService } from '@modules/casesService';
import { ChecklistsService } from '@modules/checklistsService';
import { ClientsService } from '@modules/clientsService';
import { DocumentsService } from '@modules/documentsService';
import { TriageService } from '@modules/triageService';
import { generateRecoveryKey } from '@security/crypto';
import { SessionManager } from '@security/session';
import { AuditService } from '@services/auditService';
import { AuthService } from '@services/authService';
import { BootstrapConfigStore } from '@services/bootstrapConfig';
import { OfficeService } from '@services/officeService';
import { extractPdfTextPages } from '@services/ocrService';
import { PdfService } from '@services/pdfService';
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
        // fallback silencioso se handle SQLCipher ainda estiver fechando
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
  const bytes = await doc.save();
  fs.writeFileSync(targetPath, Buffer.from(bytes));
}

async function createSyntheticSignedPdf(targetPath: string, lines: string[]): Promise<void> {
  await createSyntheticPdf(targetPath, lines);
  const orig = fs.readFileSync(targetPath);
  const marker = Buffer.from('\n% /Type /Sig /ByteRange [0 100 200 50]\n', 'latin1');
  fs.writeFileSync(targetPath, Buffer.concat([orig, marker]));
}

async function createSyntheticPngWithText(targetPath: string, lines: string[]): Promise<void> {
  const textSvg = lines
    .map(
      (line, idx) =>
        `<text x="60" y="${90 + idx * 64}" font-family="Arial, sans-serif" font-size="38" font-weight="bold" fill="#000000">${line}</text>`,
    )
    .join('\n');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1400" height="420">
    <rect width="100%" height="100%" fill="#ffffff" />
    ${textSvg}
  </svg>`;
  await sharp(Buffer.from(svg)).png().toFile(targetPath);
}

describe('Integração Fase 3: Cofre, OCR offline, Triagem, Pastas, Checklists e PDF/Dossiês', () => {
  it(
    'executa fluxo completo de importação, OCR offline pt-BR, revisão humana, checklists, exportação de pastas, dossiês, ZIP, tarja verificada e auditoria',
    async () => {
      const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jurisflow-phase3-'));
      tempDirs.push(baseDir);

      const vaultRootPath = path.join(baseDir, 'data');
      const sourceDocsDir = path.join(baseDir, 'entrada');
      const exportFoldersDir = path.join(baseDir, 'export_pastas');
      const exportDossierDir = path.join(baseDir, 'export_dossies');
      fs.mkdirSync(sourceDocsDir, { recursive: true });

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
        appVersion: '0.3.0-test',
        getConnection: () => conn,
        setConnection: (c) => {
          conn = c;
        },
      });
      cleanups.push(() => authService.lock());

      const masterPassword = 'SenhaFase3#2026';
      authService.completeOnboarding({
        lawyerName: 'Dr. Teste Fase 3',
        oabNumber: '54321',
        oabUf: 'MA',
        officeName: 'Escritório Sintético Fase 3',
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
        backupRootPath: path.join(baseDir, 'backups'),
        allowCloudSyncOverride: false,
        activeAreaCodes: ['previdenciario', 'consumidor', 'civel'],
        masterPassword,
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
      const pdfService = new PdfService();
      const checklistsService = new ChecklistsService(audit);
      const triageService = new TriageService(vaultService, checklistsService, audit);
      const documentsService = new DocumentsService(vaultService, pdfService, audit);

      const userId = session.getUser()!.id;
      const sqlite = conn!.sqlite;
      const dek = session.getDekCopy()!;
      const areas = officeService.listLegalAreas(sqlite);
      const prevId = areas.find((a) => a.code === 'previdenciario')!.id;
      const consId = areas.find((a) => a.code === 'consumidor')!.id;

      // 1. Verificar os 19 modelos iniciais de checklist
      const templates = checklistsService.listTemplates(sqlite);
      expect(templates.length).toBe(19);
      const prevTpl = templates.find((t) => t.legalAreaId === prevId);
      expect(prevTpl).toBeDefined();

      // 2. Criar clientes e casos sintéticos
      const antonio = clientsService.create(sqlite, userId, {
        personType: 'PF',
        fullName: 'Antônio Duailibe',
        socialName: '',
        cpfCnpj: '111.444.777-35',
        rg: '123456',
        rgIssuer: 'SSP/MA',
        birthDate: '1958-05-10',
        nationality: 'Brasileira',
        maritalStatus: 'Casado',
        profession: 'Lavrador',
        address: 'Rua Sintética, 10',
        cep: '65000-000',
        legalRepresentative: '',
        leadSource: 'Indicação',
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
        rg: '654321',
        rgIssuer: 'SSP/SP',
        birthDate: '1991-09-20',
        nationality: 'Brasileira',
        maritalStatus: 'Solteira',
        profession: 'Professora',
        address: 'Av. Sintética, 200',
        cep: '01000-000',
        legalRepresentative: '',
        leadSource: 'WhatsApp',
        firstAttendanceAt: null,
        status: 'active',
        notes: '',
        contacts: [],
      });

      const casoAntonio = casesService.create(sqlite, userId, {
        clientId: antonio.id,
        legalAreaId: prevId,
        title: 'Aposentadoria por tempo de contribuição',
        demandType: 'Aposentadoria por Idade/Tempo',
        factsSummary: 'Requerimento previdenciário.',
        clientGoal: 'Concessão do benefício.',
        preliminaryBasis: 'Lei 8.213/91',
        existingEvidence: '',
        missingEvidence: '',
        strategy: 'Administrativo e judicial',
        risks: 'Baixo',
        estimatedValueCents: 3000000,
        stage: 'collecting_docs',
        priority: 'high',
        nextAction: 'Triar documentos',
        parties: [],
        createKanbanCard: false,
      });

      const casoVanessa = casesService.create(sqlite, userId, {
        clientId: vanessa.id,
        legalAreaId: consId,
        title: 'Cobrança indevida cartão',
        demandType: 'Repetição de indébito',
        factsSummary: 'Cobrança indevida.',
        clientGoal: 'Estorno e indenização.',
        preliminaryBasis: 'CDC Art. 42',
        existingEvidence: '',
        missingEvidence: '',
        strategy: 'Juizado Especial',
        risks: 'Baixo',
        estimatedValueCents: 800000,
        stage: 'collecting_docs',
        priority: 'medium',
        nextAction: 'Conferir contrato',
        parties: [],
        createKanbanCard: false,
      });

      const initialChecklist = checklistsService.applyTemplateToCase(
        sqlite,
        userId,
        casoAntonio.caseItem.id,
        prevTpl!.id,
      );
      expect(initialChecklist.completionPercent).toBe(0);

      // 3. Gerar documentos sintéticos em os.tmpdir()
      const fAntRg = path.join(sourceDocsDir, 'scan_rg_ant.pdf');
      const fAntCpf = path.join(sourceDocsDir, 'cpf_ant.pdf');
      const fAntProcPng = path.join(sourceDocsDir, 'procuracao_img_ant.png');
      const fAntHipo = path.join(sourceDocsDir, 'hipo_ant.pdf');
      const fAntRes = path.join(sourceDocsDir, 'residencia_ant.pdf');
      const fAntCnis = path.join(sourceDocsDir, 'cnis_ant.pdf');

      const fVanRg = path.join(sourceDocsDir, 'rg_vanessa.pdf');
      const fVanProc = path.join(sourceDocsDir, 'procuracao_vanessa.pdf');
      const fVanContrato = path.join(sourceDocsDir, 'contrato_vanessa.pdf');
      const fVanPag = path.join(sourceDocsDir, 'extrato_vanessa.pdf');

      const fAmbiguo = path.join(sourceDocsDir, 'documento_misto.pdf');
      const fDuplicado = path.join(sourceDocsDir, 'zz_copia_rg_antonio.pdf');
      const fCorrompido = path.join(sourceDocsDir, 'arquivo_corrompido.pdf');
      const fAssinado = path.join(sourceDocsDir, 'peticao_assinada.pdf');
      const fTarjaFonte = path.join(sourceDocsDir, 'documento_sensivel_ant.pdf');

      await createSyntheticPdf(fAntRg, [
        'REGISTRO GERAL CARTEIRA DE IDENTIDADE',
        'SECRETARIA DE SEGURANCA SSP ORGAO EXPEDIDOR FILIACAO',
        'TITULAR: ANTONIO DUAILIBE',
        'CPF 111.444.777-35',
      ]);
      await createSyntheticPdf(fAntCpf, [
        'MINISTERIO DA FAZENDA RECEITA FEDERAL',
        'CADASTRO DE PESSOAS FISICAS COMPROVANTE DE INSCRICAO E DE SITUACAO CADASTRAL',
        'NOME: ANTONIO DUAILIBE',
        'CPF: 111.444.777-35',
      ]);
      await createSyntheticPngWithText(fAntProcPng, [
        'PROCURACAO AD JUDICIA ET EXTRA',
        'OUTORGANTE ANTONIO DUAILIBE',
        'CPF 111.444.777-35 AMPLOS PODERES',
      ]);
      await createSyntheticPdf(fAntHipo, [
        'DECLARACAO DE HIPOSSUFICIENCIA PARA GRATUIDADE DA JUSTICA',
        'NAO POSSUO CONDICOES FINANCEIRAS ART. 98 CPC',
        'DECLARANTE ANTONIO DUAILIBE CPF 111.444.777-35',
      ]);
      await createSyntheticPdf(fAntRes, [
        'COMPROVANTE DE RESIDENCIA CONTA DE ENERGIA ELETRICA',
        'UNIDADE CONSUMIDORA CEP 65000-000',
        'CLIENTE ANTONIO DUAILIBE CPF 111.444.777-35',
      ]);
      await createSyntheticPdf(fAntCnis, [
        'INSS CADASTRO NACIONAL DE INFORMACOES SOCIAIS CNIS',
        'RELACAO DE VINCULOS E REMUNERACOES NIT DATA INICIO',
        'SEGURADO ANTONIO DUAILIBE CPF 111.444.777-35',
      ]);

      await createSyntheticPdf(fVanRg, [
        'REGISTRO GERAL CARTEIRA DE IDENTIDADE SSP ORGAO EXPEDIDOR FILIACAO',
        'VANESSA LIMA CPF 529.982.247-25',
      ]);
      await createSyntheticPdf(fVanProc, [
        'PROCURACAO AD JUDICIA ET EXTRA OUTORGANTE OUTORGADO AMPLOS PODERES',
        'VANESSA LIMA CPF 529.982.247-25',
      ]);
      await createSyntheticPdf(fVanContrato, [
        'CONTRATO DE PRESTACAO DE SERVICOS CLAUSULA PRIMEIRA PARTES CONTRATANTES FORO DE ELEICAO',
        'CONTRATANTE VANESSA LIMA CPF 529.982.247-25',
      ]);
      await createSyntheticPdf(fVanPag, [
        'COMPROVANTE DE PAGAMENTO EXTRATO BANCARIO CONTA CORRENTE FATURA',
        'TITULAR VANESSA LIMA CPF 529.982.247-25',
      ]);

      await createSyntheticPdf(fAmbiguo, [
        'PROCURACAO AD JUDICIA AMPLOS PODERES OUTORGANTE',
        'ANTONIO DUAILIBE CPF 111.444.777-35 E VANESSA LIMA CPF 529.982.247-25',
      ]);
      fs.copyFileSync(fAntRg, fDuplicado);
      fs.writeFileSync(fCorrompido, Buffer.from('ISTO NAO E UM PDF VALIDO %%FAKE', 'utf8'));
      await createSyntheticSignedPdf(fAssinado, [
        'EXCELENTISSIMO SENHOR DOUTOR JUIZ PETICAO INICIAL DOS FATOS DOS PEDIDOS',
        'AUTOR ANTONIO DUAILIBE CPF 111.444.777-35 NESTES TERMOS PEDE DEFERIMENTO',
      ]);
      await createSyntheticPdf(fTarjaFonte, [
        'SENHA-CONFIDENCIAL-9988 DADO SENSIVEL DO PROCESSO',
        'RELATORIO MEDICO LAUDO MEDICO CRM ANTONIO DUAILIBE CPF 111.444.777-35',
      ]);

      // 4. Importar lote e validar falhas, duplicata, assinatura, OCR offline PNG e ambiguidade
      const batch = await triageService.importPaths(sqlite, dek, vaultRootPath, userId, {
        paths: [sourceDocsDir],
        sourceType: 'drag_drop',
      });

      expect(batch.totalFiles).toBe(15);
      expect(batch.failedFiles).toBe(1);
      expect(batch.processedFiles).toBe(14);
      expect(batch.failures[0]?.filename).toBe('arquivo_corrompido.pdf');

      const pendingQueue = triageService.listReviewQueue(sqlite, 'pending');
      expect(pendingQueue.length).toBe(14);

      const pngItem = pendingQueue.find((r) => r.originalFilename === 'procuracao_img_ant.png');
      expect(pngItem).toBeDefined();
      expect(pngItem!.ocrEngine).toBe('tesseract_por');
      const pngDetail = triageService.getReviewDetail(sqlite, pngItem!.reviewId);
      expect(pngDetail.ocrText.toUpperCase()).toContain('PROCURACAO');

      const ambItem = pendingQueue.find((r) => r.originalFilename === 'documento_misto.pdf');
      expect(ambItem).toBeDefined();
      expect(ambItem!.isAmbiguous).toBe(true);
      expect(ambItem!.suggestedClientId).toBeNull();
      const ambDetail = triageService.getReviewDetail(sqlite, ambItem!.reviewId);
      expect(ambDetail.candidateHolders.length).toBeGreaterThanOrEqual(2);

      const dupItem = pendingQueue.find((r) => r.originalFilename === 'zz_copia_rg_antonio.pdf');
      expect(dupItem).toBeDefined();
      expect(dupItem!.duplicateOfDocumentId).not.toBeNull();

      const signedItem = pendingQueue.find((r) => r.originalFilename === 'peticao_assinada.pdf');
      expect(signedItem).toBeDefined();
      expect(signedItem!.hasDigitalSignature).toBe(true);

      // 5. Aprovação em lote (deve pular ambíguo e duplicata)
      const allPendingIds = pendingQueue.map((r) => r.reviewId);
      const batchApprove = triageService.batchApproveLowRisk(sqlite, userId, allPendingIds);
      expect(batchApprove.skippedIds).toContain(ambItem!.reviewId);
      expect(batchApprove.skippedIds).toContain(dupItem!.reviewId);
      expect(batchApprove.approvedCount).toBeGreaterThanOrEqual(8);

      // Aprovar manualmente quaisquer itens restantes de Antônio (exceto ambíguo e duplicata, que serão mantidos/rejeitados)
      const remaining = triageService.listReviewQueue(sqlite, 'pending');
      for (const rem of remaining) {
        if (rem.reviewId === ambItem!.reviewId || rem.reviewId === dupItem!.reviewId) {
          triageService.rejectReviewItem(
            sqlite,
            userId,
            rem.reviewId,
            'Teste de bloqueio/duplicata',
          );
          continue;
        }
        triageService.approveReviewItem(sqlite, userId, {
          reviewId: rem.reviewId,
          docTypeCode: rem.suggestedDocType === 'desconhecido' ? 'procuracao' : rem.suggestedDocType,
          clientId: rem.suggestedClientId ?? antonio.id,
          caseId: rem.suggestedCaseId ?? casoAntonio.caseItem.id,
          legalAreaId: rem.suggestedAreaId ?? prevId,
          subfolderCode: rem.suggestedSubfolderCode,
          standardizedName: rem.suggestedFilename,
          processId: null,
        });
      }

      // 6. Checklist automático deve ter avançado com os documentos de Antônio
      const updatedChecklist = checklistsService.getCaseChecklist(sqlite, casoAntonio.caseItem.id);
      expect(updatedChecklist).not.toBeNull();
      expect(updatedChecklist!.completionPercent).toBeGreaterThan(initialChecklist.completionPercent);
      expect(updatedChecklist!.items.some((i) => i.status === 'provided')).toBe(true);

      // 7. Exportação para estrutura real de pastas do Windows
      const exportRes = documentsService.exportFolderStructure(sqlite, dek, vaultRootPath, userId, {
        targetDir: exportFoldersDir,
      });
      expect(exportRes.exportedCount).toBeGreaterThanOrEqual(10);
      expect(exportRes.files.some((p) => p.includes('Previdenci') && p.includes('Ant'))).toBe(true);
      expect(exportRes.files.some((p) => p.includes('Consumidor') && p.includes('Vanessa'))).toBe(true);
      for (const exportedFile of exportRes.files) {
        expect(fs.existsSync(exportedFile)).toBe(true);
      }

      // 8. Montagem de Dossiê para Antônio (com documento assinado gerando aviso) + pacote ZIP
      const antonioDocs = documentsService.listDocuments(sqlite, { clientId: antonio.id });
      const vanessaDocs = documentsService.listDocuments(sqlite, { clientId: vanessa.id });
      expect(antonioDocs.length).toBeGreaterThanOrEqual(5);
      expect(vanessaDocs.length).toBeGreaterThanOrEqual(4);

      const dossierAnt = await documentsService.buildDossier(sqlite, dek, vaultRootPath, userId, {
        documentIds: antonioDocs.map((d) => d.id),
        title: 'Dossiê Previdenciário Antônio',
        preset: 'complete',
        clientId: antonio.id,
        caseId: casoAntonio.caseItem.id,
        includeCover: true,
        includeIndex: true,
        includePageNumbers: true,
        maxVolumeSizeMb: null,
        saveToCaseVault: true,
        exportTargetDir: exportDossierDir,
      });
      expect(dossierAnt.volumesCount).toBeGreaterThanOrEqual(1);
      expect(dossierAnt.signatureWarnings.length).toBeGreaterThan(0);
      expect(fs.existsSync(dossierAnt.exportedPaths[0]!)).toBe(true);

      const dossierZip = await documentsService.buildDossier(sqlite, dek, vaultRootPath, userId, {
        documentIds: vanessaDocs.map((d) => d.id),
        title: 'Pacote Consumidor Vanessa',
        preset: 'zip_package',
        clientId: vanessa.id,
        caseId: casoVanessa.caseItem.id,
        includeCover: true,
        includeIndex: true,
        includePageNumbers: true,
        maxVolumeSizeMb: null,
        saveToCaseVault: false,
        exportTargetDir: exportDossierDir,
      });
      expect(dossierZip.zipPath).not.toBeNull();
      expect(fs.existsSync(dossierZip.zipPath!)).toBe(true);

      // 9. Extração/rotação preservando original + aviso de perda de assinatura em PDF assinado
      const signedDocRecord = antonioDocs.find((d) => d.hasDigitalSignature);
      expect(signedDocRecord).toBeDefined();
      const rotatedSigned = await documentsService.extractOrRotatePdf(
        sqlite,
        dek,
        vaultRootPath,
        userId,
        {
          documentId: signedDocRecord!.id,
          pages: [1],
          rotationDegrees: 90,
          outputName: 'Peticao_Derivada_Girada',
        },
      );
      expect(rotatedSigned.preservesSignature).toBe(false);

      // 10. Tarja definitiva verificada removendo texto sensível
      const sensitiveDoc = antonioDocs.find(
        (d) => d.originalFilename === 'documento_sensivel_ant.pdf',
      );
      expect(sensitiveDoc).toBeDefined();
      await expect(documentsService.applyVerifiedRedaction(sqlite, dek, vaultRootPath, userId, {
        documentId: sensitiveDoc!.id,
        redactions: [{ page: 99, xRatio: 0, yRatio: 0, widthRatio: 1, heightRatio: 1 }],
        outputName: 'Página inexistente',
      })).rejects.toThrow(/regiões de tarja/);
      const redactedRes = await documentsService.applyVerifiedRedaction(
        sqlite,
        dek,
        vaultRootPath,
        userId,
        {
          documentId: sensitiveDoc!.id,
          redactions: [{ page: 1, xRatio: 0, yRatio: 0.05, widthRatio: 1, heightRatio: 0.3 }],
          outputName: 'Laudo_Tarjado_Seguro',
        },
      );
      expect(redactedRes.verifiedTextRemoved).toBe(true);

      const redactedRow = sqlite
        .prepare('SELECT vault_original_relpath FROM documents WHERE id = ?')
        .get(redactedRes.newDocumentId) as { vault_original_relpath: string };
      const redactedBytes = vaultService.readDecrypted(
        vaultRootPath,
        dek,
        redactedRow.vault_original_relpath,
      );
      const extractedRedacted = await extractPdfTextPages(redactedBytes);
      expect(extractedRedacted.pages[0]?.text ?? '').not.toContain('SENHA-CONFIDENCIAL-9988');

      // Verificar que o arquivo no cofre é cifrado em disco e o documento original foi preservado intacto
      const vaultFilePath = path.join(vaultRootPath, redactedRow.vault_original_relpath);
      expect(fs.existsSync(vaultFilePath)).toBe(true);
      expect(fs.readFileSync(vaultFilePath).toString('utf8')).not.toContain('Laudo_Tarjado');
      const origSensitiveRow = sqlite
        .prepare('SELECT vault_original_relpath FROM documents WHERE id = ?')
        .get(sensitiveDoc!.id) as { vault_original_relpath: string };
      const origSensitiveBytes = vaultService.readDecrypted(
        vaultRootPath,
        dek,
        origSensitiveRow.vault_original_relpath,
      );
      const extractedOrigSensitive = await extractPdfTextPages(origSensitiveBytes);
      expect(extractedOrigSensitive.pages[0]?.text ?? '').toContain('SENHA-CONFIDENCIAL-9988');

      // 11. Recuperação de lote interrompido
      sqlite
        .prepare(
          `INSERT INTO import_batches (
            id, source_type, total_files, processed_files, pending_review_files, failed_files, status, started_by, started_at
          ) VALUES ('batch-sim-crash', 'folder_import', 5, 2, 0, 0, 'running', ?, ?)`,
        )
        .run(userId, new Date().toISOString());
      const recovered = triageService.recoverInterruptedBatches(sqlite);
      expect(recovered).toBe(1);

      // 12. Bloquear, reabrir e verificar persistência e cadeia de auditoria
      dek.fill(0);
      authService.lock();
      authService.loginWithPassword(masterPassword);

      const reopenedSqlite = conn!.sqlite;
      expect(audit.verifyChain(reopenedSqlite).valid).toBe(true);
      const persistedDocs = documentsService.listDocuments(reopenedSqlite, {
        clientId: antonio.id,
      });
      expect(persistedDocs.length).toBeGreaterThanOrEqual(6);

      authService.lock();
    },
    30_000,
  );
});
