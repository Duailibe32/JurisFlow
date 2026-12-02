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
import { generateRecoveryKey, sha256Hex } from '@security/crypto';
import { SessionManager } from '@security/session';
import { AuditService } from '@services/auditService';
import { AuthService } from '@services/authService';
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

async function createHeavySyntheticPdfFile(targetPath: string, pages: number): Promise<Buffer> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);

  for (let p = 0; p < pages; p += 1) {
    const width = 950;
    const height = 700;
    const raw = Buffer.allocUnsafe(width * height * 3);
    let seed = 4096 + p * 131;
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        const idx = (y * width + x) * 3;
        const grain = (seed >>> 26) & 0x3f;
        raw[idx] = Math.min(255, 70 + ((x >> 2) & 0x3f) + grain);
        raw[idx + 1] = Math.min(255, 95 + ((y >> 2) & 0x3f) + grain);
        raw[idx + 2] = Math.min(255, 110 + (((x + y) >> 3) & 0x3f) + grain);
      }
    }
    const pngBuf = await sharp(raw, { raw: { width, height, channels: 3 } }).png().toBuffer();
    const img = await doc.embedPng(pngBuf);
    const page = doc.addPage([595.28, 841.89]);
    page.drawText(`Prova sintetica pagina ${p + 1}`, { x: 42, y: 800, size: 12, font });
    page.drawImage(img, { x: 40, y: 120, width: 515, height: 640 });
  }

  const out = Buffer.from(await doc.save());
  fs.writeFileSync(targetPath, out);
  return out;
}

describe('Integração: Compactador e Otimizador de PDF para Protocolo (PJe/e-Proc/INSS)', () => {
  it('otimiza PDF no cofre, preserva original intacto, exporta para pasta e registra auditoria', async () => {
    const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jurisflow-pdf-opt-'));
    tempDirs.push(baseDir);

    const vaultRootPath = path.join(baseDir, 'data');
    const importDir = path.join(baseDir, 'entrada');
    const exportDir = path.join(baseDir, 'protocolo_pje');
    fs.mkdirSync(importDir, { recursive: true });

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
      appVersion: '1.2.0-test',
      getConnection: () => conn,
      setConnection: (c) => {
        conn = c;
      },
    });
    cleanups.push(() => authService.lock());

    authService.completeOnboarding({
      lawyerName: 'Dra. Carla Nogueira',
      oabNumber: '88776',
      oabUf: 'SP',
      officeName: 'Nogueira & Associados Sintético',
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
      activeAreaCodes: ['previdenciario', 'civel'],
      masterPassword: 'SenhaForte!Pdf2026',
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
    cleanups.push(() => dek.fill(0));

    const prevId = officeService.listLegalAreas(sqlite).find((a) => a.code === 'previdenciario')!.id;

    const client = clientsService.create(sqlite, userId, {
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
      leadSource: 'Direto',
      firstAttendanceAt: null,
      status: 'active',
      notes: '',
      contacts: [],
    });

    const createdCase = casesService.create(sqlite, userId, {
      clientId: client.id,
      legalAreaId: prevId,
      title: 'Benefício por Incapacidade - Laudos Pesados',
      demandType: 'Auxílio-Doença',
      factsSummary: 'Exames e laudos para protocolo.',
      clientGoal: 'Concessão.',
      preliminaryBasis: 'Lei 8.213/91',
      existingEvidence: '',
      missingEvidence: '',
      strategy: '',
      risks: '',
      estimatedValueCents: 2000000,
      stage: 'collecting_docs',
      priority: 'high',
      nextAction: 'Protocolar no PJe',
      parties: [],
      createKanbanCard: false,
    });
    const legalCase = createdCase.caseItem;

    const sourcePdfPath = path.join(importDir, 'laudo_medico_pesado.pdf');
    const origBytes = await createHeavySyntheticPdfFile(sourcePdfPath, 2);
    const origHash = sha256Hex(origBytes);

    const batch = await triageService.importPaths(sqlite, dek, vaultRootPath, userId, {
      paths: [sourcePdfPath],
      sourceType: 'drag_drop',
    });
    expect(batch.processedFiles).toBe(1);

    const queue = triageService.listReviewQueue(sqlite, 'pending');
    expect(queue).toHaveLength(1);
    const reviewItem = queue[0]!;

    triageService.approveReviewItem(sqlite, userId, {
      reviewId: reviewItem.reviewId,
      docTypeCode: 'laudo_medico',
      clientId: client.id,
      caseId: legalCase.id,
      legalAreaId: prevId,
      subfolderCode: '04',
      standardizedName: '04 - Laudo Medico Pesado.pdf',
      processId: null,
    });

    const beforeRow = sqlite
      .prepare('SELECT id, sha256, byte_size, vault_original_relpath FROM documents WHERE id = ?')
      .get(reviewItem.documentId) as {
      id: string;
      sha256: string;
      byte_size: number;
      vault_original_relpath: string;
    };
    expect(beforeRow.sha256).toBe(origHash);

    const result = await documentsService.optimizePdfForFiling(sqlite, dek, vaultRootPath, userId, {
      documentId: reviewItem.documentId,
      preset: 'pje_1_5mb',
      splitIfExceedsLimit: true,
      convertToGrayscale: false,
      saveToVault: true,
      exportTargetDir: exportDir,
    });

    expect(result.meetsLimit).toBe(true);
    expect(result.finalTotalBytes).toBeLessThan(result.originalBytes);
    expect(result.volumes.length).toBeGreaterThanOrEqual(1);
    expect(result.volumes[0]!.documentId).toBeTruthy();
    expect(result.volumes[0]!.exportedPath).toBeTruthy();

    // 1. Verificar que o original no cofre não sofreu nenhuma alteração
    const afterOrigRow = sqlite
      .prepare('SELECT sha256, byte_size, vault_original_relpath FROM documents WHERE id = ?')
      .get(reviewItem.documentId) as {
      sha256: string;
      byte_size: number;
      vault_original_relpath: string;
    };
    expect(afterOrigRow.sha256).toBe(origHash);
    expect(afterOrigRow.byte_size).toBe(origBytes.length);
    const decryptedOrig = vaultService.readDecrypted(
      vaultRootPath,
      dek,
      afterOrigRow.vault_original_relpath,
    );
    expect(sha256Hex(decryptedOrig)).toBe(origHash);

    // 2. Verificar vínculo, versão e exportação em disco
    const newDocId = result.volumes[0]!.documentId!;
    const versions = documentsService.listVersions(sqlite, newDocId);
    expect(versions).toHaveLength(1);
    expect(versions[0]!.versionKind).toBe('optimized_filing');

    const linkRow = sqlite
      .prepare('SELECT client_id, case_id, legal_area_id, subfolder_code FROM document_links WHERE document_id = ?')
      .get(newDocId) as {
      client_id: string | null;
      case_id: string | null;
      legal_area_id: string | null;
      subfolder_code: string;
    };
    expect(linkRow.client_id).toBe(client.id);
    expect(linkRow.case_id).toBe(legalCase.id);
    expect(linkRow.legal_area_id).toBe(prevId);
    expect(linkRow.subfolder_code).toBe('04');

    const exportedFile = result.volumes[0]!.exportedPath!;
    expect(fs.existsSync(exportedFile)).toBe(true);
    const loadedExported = await PDFDocument.load(fs.readFileSync(exportedFile));
    expect(loadedExported.getPageCount()).toBe(2);

    // 3. Verificar cadeia de auditoria íntegra
    const verify = audit.verifyChain(sqlite);
    expect(verify.valid).toBe(true);
    const auditRow = sqlite
      .prepare("SELECT action, summary_json FROM audit_logs WHERE action = 'pdf.optimized_for_filing'")
      .get() as { action: string; summary_json: string } | undefined;
    expect(auditRow).toBeDefined();
    expect(auditRow!.summary_json).toContain('pje_1_5mb');
  }, 30_000);
});
