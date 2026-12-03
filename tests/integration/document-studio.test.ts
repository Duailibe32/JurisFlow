import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type Database from 'better-sqlite3-multiple-ciphers';
import { afterEach, describe, expect, it } from 'vitest';
import { Document, Packer, Paragraph, TextRun } from 'docx';
import mammoth from 'mammoth';
import { PDFDocument } from 'pdf-lib';
import PizZip from 'pizzip';
import sharp from 'sharp';
import { openEncryptedDatabase } from '@database/connection';
import { PHASE1_MIGRATIONS, runDatabaseMigrations } from '@database/migrations';
import { runDatabaseSeeds } from '@database/seed';
import { extractPdfTextPages } from '@services/ocrService';
import { ClientsService } from '@modules/clientsService';
import { CasesService } from '@modules/casesService';
import { ProcessesService } from '@modules/processesService';
import { TemplatesService } from '@modules/templatesService';
import { DocumentStudioService } from '@modules/documentStudioService';
import { generateQrMatrix } from '@shared/templates/qrMatrix';
import {
  DEFAULT_STUDIO_PAGE_CONFIG,
  plainTextToStudioAst,
} from '@shared/templates/studioDocument';
import { readBoundedFile, validateSafeDocxBuffer } from '@security/studioAssetGuard';
import { sha256Hex } from '@security/crypto';
import { caseCreateSchema, clientCreateSchema, processCreateSchema } from '@shared/schemas/legal';
import { AuditService } from '@services/auditService';
import { AuthService } from '@services/authService';
import { BackupService } from '@services/backupService';
import { BootstrapConfigStore } from '@services/bootstrapConfig';
import { VaultService } from '@services/vaultService';
import { SessionManager } from '@security/session';
import { createHandlersRegistry } from '@main/ipc/handlers';
import { executeSecureHandler, type SecureHandlerOptions } from '@main/ipc/router';
import { IPC_CHANNELS } from '@shared/schemas/ipc';
import { generateRecoveryKey } from '@security/crypto';

const tempDirs: string[] = [];

function civelAreaId(sqlite: Database.Database): string {
  const row = (sqlite.prepare("SELECT id FROM legal_areas WHERE code = 'civel' LIMIT 1").get() ??
    sqlite.prepare('SELECT id FROM legal_areas LIMIT 1').get()) as { id: string } | undefined;
  if (!row) throw new Error('Nenhuma área jurídica semeada no banco de teste.');
  return row.id;
}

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

function createStudioTestContext() {
  const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jurisflow-studio-test-'));
  tempDirs.push(baseDir);
  const vaultRoot = path.join(baseDir, 'vaultRoot');
  const dbDir = path.join(vaultRoot, 'db');
  fs.mkdirSync(dbDir, { recursive: true });
  const dbPath = path.join(dbDir, 'jurisflow.db');
  const dek = crypto.randomBytes(32);

  const conn = openEncryptedDatabase(dbPath, dek);
  runDatabaseMigrations(conn.sqlite, dbPath, PHASE1_MIGRATIONS);
  runDatabaseSeeds(conn.sqlite, ['civel', 'previdenciario']);

  const adminId = crypto.randomUUID();
  const roleRow = conn.sqlite.prepare("SELECT id FROM roles WHERE code = 'admin'").get() as { id: string };
  const now = new Date().toISOString();
  conn.sqlite
    .prepare(
      `INSERT INTO users (
         id, role_id, username, full_name, password_hash, password_salt,
         wrapped_dek, recovery_wrapped_dek, is_active, created_at, updated_at
       ) VALUES (?, ?, 'adv_teste', 'Advogado Teste Sintético', 'hash', 'salt', 'wd', 'rwd', 1, ?, ?)`,
    )
    .run(adminId, roleRow.id, now, now);

  conn.sqlite
    .prepare(
      `INSERT OR IGNORE INTO office_settings (
        id, lawyer_name, oab_number, oab_uf, office_name, cpf_cnpj, address_json,
        phone, whatsapp, email, logo_path, doc_header_text, doc_footer_text,
        timezone, client_code_format, vault_root_path, backup_root_path, updated_at
      ) VALUES ('default-office', 'Dra. Helena Duarte Sintética', '99999', 'MA', 'Duarte & Associados Sintético', '', '"Rua Modelo, 100 - São Luís/MA"', '(98) 99999-0000', '(98) 99999-0000', 'contato@sintetico.local', NULL, 'Cabeçalho Padrão', 'Rodapé Padrão', 'America/Sao_Paulo', 'CLI-0001', ?, ?, ?)`,
    )
    .run(vaultRoot, path.join(baseDir, 'backups'), now);

  const vault = new VaultService();
  const audit = new AuditService();
  const templates = new TemplatesService(vault, audit);
  const studio = new DocumentStudioService(vault, audit, templates);
  const clients = new ClientsService(audit);
  const cases = new CasesService(audit);
  const processes = new ProcessesService(audit);

  return {
    baseDir,
    vaultRoot,
    dbPath,
    dek,
    conn,
    adminId,
    vault,
    audit,
    templates,
    studio,
    clients,
    cases,
    processes,
  };
}

describe('Estúdio de Documentos e Identidade Visual (1.4.0-rc.1)', () => {
  it('gerencia múltiplas identidades visuais, importa ativos com segurança e bloqueia SVG/DOCX maliciosos', async () => {
    const ctx = createStudioTestContext();
    try {
      const pngPath = path.join(ctx.baseDir, 'logo.png');
      const pngBuf = await sharp({
        create: { width: 120, height: 60, channels: 4, background: { r: 20, g: 38, b: 61, alpha: 1 } },
      })
        .png()
        .toBuffer();
      fs.writeFileSync(pngPath, pngBuf);

      const safeSvgPath = path.join(ctx.baseDir, 'selo.svg');
      fs.writeFileSync(
        safeSvgPath,
        '<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80"><rect x="4" y="4" width="72" height="72" fill="#D7B57A"/></svg>',
      );

      const xssSvgPath = path.join(ctx.baseDir, 'malicioso.svg');
      fs.writeFileSync(
        xssSvgPath,
        '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script><rect onload="fetch(\'http://evil\')" width="10" height="10"/></svg>',
      );

      const sigPath = path.join(ctx.baseDir, 'assinatura.png');
      fs.writeFileSync(sigPath, pngBuf);

      const logoAsset = await ctx.studio.importStudioAsset(
        ctx.conn.sqlite,
        ctx.vaultRoot,
        ctx.dek,
        ctx.adminId,
        { filePath: pngPath, assetKind: 'logo_primary', name: 'Logotipo Principal' },
      );
      expect(logoAsset.mimeType).toBe('image/png');
      expect(logoAsset.widthPx).toBe(120);

      const svgAsset = await ctx.studio.importStudioAsset(
        ctx.conn.sqlite,
        ctx.vaultRoot,
        ctx.dek,
        ctx.adminId,
        { filePath: safeSvgPath, assetKind: 'logo_transparent', name: 'Selo Vetorial' },
      );
      expect(svgAsset.mimeType).toBe('image/png');
      expect(svgAsset.extension).toBe('.png');

      const sigAsset = await ctx.studio.importStudioAsset(
        ctx.conn.sqlite,
        ctx.vaultRoot,
        ctx.dek,
        ctx.adminId,
        { filePath: sigPath, assetKind: 'signature', name: 'Assinatura Dra. Helena' },
      );

      await expect(
        ctx.studio.importStudioAsset(ctx.conn.sqlite, ctx.vaultRoot, ctx.dek, ctx.adminId, {
          filePath: xssSvgPath,
          assetKind: 'logo_primary',
        }),
      ).rejects.toThrow(/política de segurança/i);

      // DOCX com macro VBA embutido deve ser rejeitado
      const doc = new Document({
        sections: [{ children: [new Paragraph({ children: [new TextRun('Modelo com macro')] })] }],
      });
      const validDocxBuf = await Packer.toBuffer(doc);
      const zip = new PizZip(validDocxBuf);
      zip.file('word/vbaProject.bin', Buffer.from('FAKE_MACRO_BINARY'));
      const macroDocxPath = path.join(ctx.baseDir, 'macro.docx');
      fs.writeFileSync(macroDocxPath, zip.generate({ type: 'nodebuffer' }));

      await expect(
        ctx.studio.importPersonalTemplate(ctx.conn.sqlite, ctx.adminId, {
          filePath: macroDocxPath,
          category: 'peticao',
        }),
      ).rejects.toThrow(/macros/i);

      // Criar segunda identidade visual e alternar padrão sem apagar a primeira
      const id2 = ctx.studio.saveVisualIdentity(ctx.conn.sqlite, ctx.adminId, {
        name: 'Identidade Tributária Premium',
        isDefault: true,
        officeName: 'Duarte Tributário Sintético',
        lawyerName: 'Dr. Carlos Mendes Sintético',
        oabDisplay: 'OAB/SP 888.888',
        primaryColor: '#111111',
        secondaryColor: '#C9A227',
        primaryLogoAssetId: logoAsset.id,
        transparentLogoAssetId: svgAsset.id,
        signatureAssetId: sigAsset.id,
      });
      const identities = ctx.studio.listVisualIdentities(ctx.conn.sqlite);
      expect(identities.length).toBeGreaterThanOrEqual(2);
      expect(identities.find((i) => i.id === id2.id)?.isDefault).toBe(true);

      const assetPreview = ctx.studio.getStudioAssetDataUrl(
        ctx.conn.sqlite,
        ctx.vaultRoot,
        ctx.dek,
        logoAsset.id,
      );
      expect(assetPreview.dataUrl.startsWith('data:image/png;base64,')).toBe(true);
    } finally {
      ctx.conn.close();
    }
  });

  it('oferece 12+ papéis timbrados editáveis, importa PDF/PNG/DOCX e gera QR offline determinístico', async () => {
    const ctx = createStudioTestContext();
    try {
      const letterheads = ctx.studio.listLetterheads(ctx.conn.sqlite);
      expect(letterheads.length).toBeGreaterThanOrEqual(12);
      const styles = new Set(letterheads.map((l) => l.styleKey));
      expect(styles.has('minimalista')).toBe(true);
      expect(styles.has('preto_dourado')).toBe(true);
      expect(styles.has('azul_marinho')).toBe(true);
      expect(styles.has('institucional')).toBe(true);

      // QR Matrix determinístico offline
      const qr = generateQrMatrix('https://sintetico.jurisflow.local');
      expect(qr.length).toBeGreaterThanOrEqual(21);
      expect(qr.length).toBe(qr[0]!.length);

      // Importar PDF como papel timbrado
      const bgPdf = await PDFDocument.create();
      bgPdf.addPage([595.28, 841.89]);
      const bgPdfPath = path.join(ctx.baseDir, 'timbrado.pdf');
      fs.writeFileSync(bgPdfPath, Buffer.from(await bgPdf.save()));

      const lhPdf = await ctx.studio.importCustomLetterhead(
        ctx.conn.sqlite,
        ctx.vaultRoot,
        ctx.dek,
        ctx.adminId,
        { filePath: bgPdfPath, name: 'Timbrado PDF Personalizado', backgroundOpacity: 0.9 },
      );
      expect(lhPdf.sourceFormat).toBe('pdf');
      expect(lhPdf.backgroundAssetId).toBeTruthy();

      // Importar DOCX como papel timbrado
      const lhDocx = new Document({
        sections: [
          {
            children: [
              new Paragraph({ children: [new TextRun('ESCRITÓRIO MODELO SINTÉTICO')] }),
              new Paragraph({ children: [new TextRun('Rua Exemplo 123 • (98) 90000-0000')] }),
            ],
          },
        ],
      });
      const lhDocxPath = path.join(ctx.baseDir, 'timbrado.docx');
      fs.writeFileSync(lhDocxPath, await Packer.toBuffer(lhDocx));

      const importedLhDocx = await ctx.studio.importCustomLetterhead(
        ctx.conn.sqlite,
        ctx.vaultRoot,
        ctx.dek,
        ctx.adminId,
        { filePath: lhDocxPath, name: 'Timbrado DOCX' },
      );
      expect(importedLhDocx.sourceFormat).toBe('docx');
      expect(importedLhDocx.elements.length).toBeGreaterThanOrEqual(1);
    } finally {
      ctx.conn.close();
    }
  });

  it('semeia 42+ modelos nas 14 categorias, mantém versões/rascunhos, impõe gate de assinatura visual e isolamento N01', async () => {
    const ctx = createStudioTestContext();
    try {
      const studioTemplates = ctx.studio.listStudioTemplates(ctx.conn.sqlite, { kind: 'template' });
      expect(studioTemplates.length).toBeGreaterThanOrEqual(56);

      const expectedCategories = [
        'procuracao',
        'substabelecimento',
        'declaracao',
        'contrato',
        'honorarios',
        'peticao',
        'requerimento',
        'notificar',
        'administrativo',
        'financeiro',
        'atendimento',
        'relatorio',
        'checklist',
        'termo_acordo',
      ];
      for (const cat of expectedCategories) {
        const count = studioTemplates.filter((t) => t.category === cat).length;
        expect(count, `Categoria ${cat} deve possuir modelos nativos`).toBeGreaterThanOrEqual(3);
      }

      // Versionamento + restauração
      const customTpl = ctx.studio.saveTemplateWithVersion(ctx.conn.sqlite, ctx.adminId, {
        name: 'Minuta Personalizada v1',
        category: 'peticao',
        bodyTemplate: 'Texto inicial {{cliente.nome}} com acentuação: ação, petição, órgão.',
        changeNote: 'Versão 1',
      });
      ctx.studio.saveTemplateWithVersion(ctx.conn.sqlite, ctx.adminId, {
        id: customTpl.id,
        name: 'Minuta Personalizada v2',
        category: 'peticao',
        bodyTemplate: 'Texto revisado v2 {{cliente.nome}}',
        changeNote: 'Versão 2',
      });
      const versions = ctx.studio.listTemplateVersions(ctx.conn.sqlite, customTpl.id);
      expect(versions.length).toBe(2);
      const v1 = versions.find((v) => v.versionNumber === 1)!;
      const restored = ctx.studio.restoreTemplateVersion(
        ctx.conn.sqlite,
        ctx.adminId,
        customTpl.id,
        v1.id,
      );
      expect(restored.versionNumber).toBe(3);
      expect(restored.bodyTemplate).toContain('Texto inicial');

      // Clientes sintéticos A e B para validação de isolamento e variáveis
      const clientA = ctx.clients.create(
        ctx.conn.sqlite,
        ctx.adminId,
        clientCreateSchema.parse({
          personType: 'PF',
          fullName: 'Mariana Costa Sintética',
          cpfCnpj: '52998224725',
          rg: '00112233-4',
          nationality: 'brasileira',
          maritalStatus: 'solteira',
          profession: 'professora',
          address: 'Av. dos Holandeses, 500 - São Luís/MA',
          leadSource: 'Indicação',
        }),
      );
      const clientB = ctx.clients.create(
        ctx.conn.sqlite,
        ctx.adminId,
        clientCreateSchema.parse({
          personType: 'PF',
          fullName: 'Roberto Alves Sintético',
          cpfCnpj: '11144477735',
          nationality: 'brasileiro',
          address: 'Rua B, 20',
          leadSource: 'Direto',
        }),
      );
      const areaRow = ctx.conn.sqlite.prepare('SELECT id FROM legal_areas LIMIT 1').get() as { id: string };
      const caseB = ctx.cases.create(
        ctx.conn.sqlite,
        ctx.adminId,
        caseCreateSchema.parse({
          clientId: clientB.id,
          legalAreaId: areaRow.id,
          title: 'Demanda exclusiva do Cliente B',
          demandType: 'civel',
          createKanbanCard: false,
        }),
      );

      // Isolamento cross-client deve rejeitar clientA + caseB
      await expect(
        ctx.studio.generateStudioDocument(ctx.conn.sqlite, ctx.vaultRoot, ctx.dek, ctx.adminId, {
          title: 'Tentativa Cruzada',
          clientId: clientA.id,
          caseId: caseB.caseItem.id,
          outputFormat: 'pdf',
          ast: plainTextToStudioAst('Teste {{cliente.nome}}'),
          authorizeVisualSignature: false,
        }),
      ).rejects.toThrow(/outro cliente/i);

      // Gate de Assinatura Visual: importar assinatura e testar bloqueio sem autorização explícita
      const sigPng = await sharp({
        create: { width: 100, height: 40, channels: 4, background: { r: 10, g: 10, b: 10, alpha: 1 } },
      })
        .png()
        .toBuffer();
      const sigFile = path.join(ctx.baseDir, 'sig.png');
      fs.writeFileSync(sigFile, sigPng);
      const sigAsset = await ctx.studio.importStudioAsset(
        ctx.conn.sqlite,
        ctx.vaultRoot,
        ctx.dek,
        ctx.adminId,
        { filePath: sigFile, assetKind: 'signature', name: 'Assinatura Teste' },
      );

      const astWithSig = plainTextToStudioAst('PROCURAÇÃO\n\nOutorgante: {{cliente.nome}} ({{cliente.cpf}}).');
      astWithSig.blocks.push({
        id: 'sig-blk-1',
        type: 'signature_block',
        signature: {
          label: 'Assinatura',
          signerName: '{{advogado.nome}}',
          signerRole: 'Advogado',
          oabOrDoc: '{{advogado.oab}}',
          useVisualSignatureAssetId: sigAsset.id,
          signatureWidthMm: 42,
        },
      });

      await expect(
        ctx.studio.generateStudioDocument(ctx.conn.sqlite, ctx.vaultRoot, ctx.dek, ctx.adminId, {
          title: 'Sem Autorização',
          clientId: clientA.id,
          outputFormat: 'pdf',
          ast: astWithSig,
          authorizeVisualSignature: false,
        }),
      ).rejects.toThrow(/Autorização explícita/i);

      // Com autorização explícita e tabela + citação 4cm + acentuação PT-BR -> gera PDF, PDF Impressão e DOCX
      astWithSig.blocks.splice(1, 0, {
        id: 'tbl-1',
        type: 'table',
        table: {
          hasHeaderRow: true,
          rows: [
            [{ text: 'Parte', bold: true }, { text: 'Identificação', bold: true }],
            [{ text: '{{cliente.nome}}' }, { text: 'CPF {{cliente.cpf}}' }],
          ],
        },
      });

      const outPdfPath = path.join(ctx.baseDir, 'exports', 'procuracao-final.pdf');
      const outPrintPath = path.join(ctx.baseDir, 'exports', 'procuracao-impressao.pdf');
      const outDocxPath = path.join(ctx.baseDir, 'exports', 'procuracao-final.docx');

      const genPdf = await ctx.studio.generateStudioDocument(
        ctx.conn.sqlite,
        ctx.vaultRoot,
        ctx.dek,
        ctx.adminId,
        {
          title: 'Procuração Ação Cível',
          clientId: clientA.id,
          letterheadId: 'lh-sys-preto-dourado',
          outputFormat: 'pdf',
          ast: astWithSig,
          authorizeVisualSignature: true,
          exportToPath: outPdfPath,
        },
      );
      expect(genPdf.exportedPath).toBe(path.resolve(outPdfPath));
      const pdfBytes = fs.readFileSync(outPdfPath);
      const pdfParsed = await PDFDocument.load(pdfBytes);
      expect(pdfParsed.getPageCount()).toBeGreaterThanOrEqual(1);
      const extractedPdf = await extractPdfTextPages(pdfBytes);
      const pdfText = extractedPdf.pages.map((p) => p.text).join('\n');
      expect(pdfText).toContain('Mariana Costa');

      const genPrint = await ctx.studio.generateStudioDocument(
        ctx.conn.sqlite,
        ctx.vaultRoot,
        ctx.dek,
        ctx.adminId,
        {
          title: 'Procuração Impressão',
          clientId: clientA.id,
          letterheadId: 'lh-sys-azul-marinho',
          outputFormat: 'pdf_print',
          ast: astWithSig,
          authorizeVisualSignature: true,
          exportToPath: outPrintPath,
        },
      );
      expect(fs.existsSync(genPrint.exportedPath!)).toBe(true);

      const genDocx = await ctx.studio.generateStudioDocument(
        ctx.conn.sqlite,
        ctx.vaultRoot,
        ctx.dek,
        ctx.adminId,
        {
          title: 'Procuração Word',
          clientId: clientA.id,
          letterheadId: 'lh-sys-minimalista',
          outputFormat: 'docx',
          ast: astWithSig,
          authorizeVisualSignature: true,
          exportToPath: outDocxPath,
        },
      );
      expect(fs.existsSync(genDocx.exportedPath!)).toBe(true);
      const docxText = (await mammoth.extractRawText({ path: outDocxPath })).value;
      expect(docxText).toContain('Mariana Costa Sintética');
      expect(docxText).toContain('PROCURAÇÃO');

      // Rascunho (autosave & recuperação)
      const draft = ctx.studio.saveDraft(ctx.conn.sqlite, ctx.adminId, {
        title: 'Minuta em andamento',
        clientId: clientA.id,
        bodyText: 'Conteúdo salvo automaticamente',
      });
      expect(ctx.studio.listDrafts(ctx.conn.sqlite).some((d) => d.id === draft.id)).toBe(true);

      // Kit Documental + Geração em Lote + PDF Único Mesclado
      const kits = ctx.studio.listDocumentKits(ctx.conn.sqlite);
      expect(kits.length).toBeGreaterThanOrEqual(3);
      const initialKit = kits.find((k) => k.id === 'kit-sys-atendimento-inicial')!;
      const previewBatch = ctx.studio.previewBatchGeneration(ctx.conn.sqlite, {
        kitId: initialKit.id,
        clientId: clientA.id,
      });
      expect(previewBatch.items.length).toBe(4);

      const mergedBatchPath = path.join(ctx.baseDir, 'exports', 'kit-unificado.pdf');
      const batchResult = await ctx.studio.generateBatchDocuments(
        ctx.conn.sqlite,
        ctx.vaultRoot,
        ctx.dek,
        ctx.adminId,
        {
          kitId: initialKit.id,
          templateIds: initialKit.templateIds,
          clientId: clientA.id,
          outputFormat: 'pdf',
          mergeIntoSinglePdf: true,
          exportMergedPath: mergedBatchPath,
        },
      );
      expect(batchResult.generatedCount).toBe(4);
      expect(batchResult.mergedDocumentId).toBeTruthy();
      const mergedPdf = await PDFDocument.load(fs.readFileSync(mergedBatchPath));
      expect(mergedPdf.getPageCount()).toBeGreaterThanOrEqual(4);
    } finally {
      ctx.conn.close();
    }
  });

  it('preserva ativos do Estúdio em Backup .jfbackup / Restore com verificação de SHA-256 e impõe RBAC em todos os novos canais', async () => {
    const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jurisflow-studio-rbac-'));
    tempDirs.push(baseDir);
    const vaultRootPath = path.join(baseDir, 'data');
    const backupRootPath = path.join(baseDir, 'backups');

    const configStore = new BootstrapConfigStore(path.join(baseDir, 'cfg'));
    const session = new SessionManager();
    const audit = new AuditService();
    let conn = null as ReturnType<typeof openEncryptedDatabase> | null;

    const authService = new AuthService({
      configStore,
      session,
      audit,
      dpapi: { isAvailable: () => false, encrypt: () => '', decrypt: () => Buffer.alloc(0) },
      defaultVaultRootPath: vaultRootPath,
      defaultBackupRootPath: backupRootPath,
      appVersion: '1.4.0-rc.1',
      getConnection: () => conn,
      setConnection: (c) => {
        conn = c;
      },
    });

    const masterPassword = 'Studio@Test2026!Strong';
    const recoveryKey = generateRecoveryKey();
    authService.completeOnboarding({
      lawyerName: 'Dr. Backup Sintético',
      oabNumber: '12345',
      oabUf: 'MA',
      officeName: 'Escritório Backup Sintético',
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
      activeAreaCodes: ['civel'],
      masterPassword,
      enableDpapiQuickUnlock: false,
      recoveryKey,
      recoveryKeyConfirmed: true,
      theme: 'system',
      inactivityMinutes: 15,
    });

    const vault = new VaultService();
    const templates = new TemplatesService(vault, audit);
    const studio = new DocumentStudioService(vault, audit, templates);
    const backup = new BackupService(audit);

    const pngBuf = await sharp({
      create: { width: 64, height: 64, channels: 4, background: { r: 215, g: 181, b: 122, alpha: 1 } },
    })
      .png()
      .toBuffer();
    const imgPath = path.join(baseDir, 'logo-backup.png');
    fs.writeFileSync(imgPath, pngBuf);

    const status = authService.getStatus();
    const dek = session.getDekCopy()!;
    const admin = session.getUser()!;
    const asset = await studio.importStudioAsset(conn!.sqlite, status.vaultRootPath!, dek, admin.id, {
      filePath: imgPath,
      assetKind: 'logo_primary',
      name: 'Logo Backup',
    });

    const envelope = configStore.getVaultEnvelope(vaultRootPath)!;
    const createdBackup = backup.createBackup(conn!.sqlite, dek, {
      vaultRootPath: status.vaultRootPath!,
      targetDir: backupRootPath,
      userId: admin.id,
      appVersion: '1.4.0-rc.1',
      envelope,
    });
    expect(createdBackup.status).toBe('completed');

    const validation = backup.validateBackupDryRun({
      backupFilePath: createdBackup.filePath,
      currentDek: dek,
    });
    expect(validation.valid).toBe(true);
    expect(validation.fileCount).toBeGreaterThanOrEqual(2);

    // Verificar RBAC no handlersRegistry para todos os canais studio:*
    const registry = createHandlersRegistry({
      session,
      getConnection: () => conn,
      authService,
      officeService: {} as never,
      auditService: audit,
      clientsService: {} as never,
      casesService: {} as never,
      processesService: {} as never,
      kanbanService: {} as never,
      tasksService: {} as never,
      dashboardService: {} as never,
      triageService: {} as never,
      documentsService: {} as never,
      checklistsService: {} as never,
      deadlinesService: {} as never,
      agendaService: {} as never,
      notificationService: {} as never,
      backupService: backup,
      configStore,
      templatesService: templates,
      documentStudioService: studio,
      selectDirectory: async () => null,
      selectImageFile: async () => null,
      selectImportFiles: async () => [],
      selectBackupFile: async () => null,
      openFolderInExplorer: async () => {},
      openExportedDocument: async () => {},
      getWatchedFolder: () => null,
      setWatchedFolder: () => null,
      applyNativeTheme: () => {},
    });

    const studioChannels = Object.values(IPC_CHANNELS).filter((ch) => ch.startsWith('studio:'));
    expect(studioChannels.length).toBeGreaterThanOrEqual(24);
    const registryMap = registry as unknown as Record<string, SecureHandlerOptions<never, unknown>>;
    for (const ch of studioChannels) {
      const def = registryMap[ch];
      expect(def, `Canal ${ch} deve estar registrado`).toBeDefined();
      expect(def!.requireAuth).toBe(true);
      expect(def!.permission).toBeTruthy();
    }

    // Secretária (sem documents:write nem office:write) não pode salvar identidade ou gerar documento
    session.startSession(
      { id: 'sec-1', fullName: 'Secretária', username: 'sec', oabDisplay: '', roleCode: 'secretary' },
      dek,
      15,
    );
    const secSaveRes = await executeSecureHandler(
      { session, getConnection: () => conn },
      registryMap[IPC_CHANNELS.STUDIO_IDENTITIES_SAVE]!,
      { name: 'Tentativa' },
    );
    expect(secSaveRes.ok).toBe(false);

    // Restaurar backup e confirmar ativo decifrado intacto
    const restoreTarget = path.join(baseDir, 'restored-data');
    const restored = backup.restoreBackupToDirectory({
      backupFilePath: createdBackup.filePath,
      targetVaultRootPath: restoreTarget,
      currentDek: dek,
      masterPassword,
    });
    expect(restored.fileCount).toBeGreaterThanOrEqual(2);
    expect(restored.auditChainValid).toBe(true);

    const restoredAssetUrl = studio.getStudioAssetDataUrl(
      conn!.sqlite,
      restoreTarget,
      dek,
      asset.id,
    );
    expect(restoredAssetUrl.dataUrl.startsWith('data:image/png;base64,')).toBe(true);
    expect(asset.sha256).toHaveLength(64);

    dek.fill(0);
    conn?.close();
    conn = null;
    session.lock();
  });

  it('decodifica matriz QR ISO/IEC 18004 (versões 1, 2, 3 e 6) diretamente e após rasterização PNG via sharp', async () => {
    const gfExp = new Uint8Array(512);
    const gfLog = new Uint8Array(256);
    let x = 1;
    for (let i = 0; i < 255; i += 1) {
      gfExp[i] = x;
      gfLog[x] = i;
      x <<= 1;
      if (x & 0x100) x ^= 0x11d;
    }
    for (let i = 255; i < 512; i += 1) gfExp[i] = gfExp[i - 255]!;
    const gfMul = (a: number, b: number) => (a === 0 || b === 0 ? 0 : gfExp[gfLog[a]! + gfLog[b]!]!);

    function maskPredicate(mask: number, r: number, c: number): boolean {
      switch (mask) {
        case 0: return (r + c) % 2 === 0;
        case 1: return r % 2 === 0;
        case 2: return c % 3 === 0;
        case 3: return (r + c) % 3 === 0;
        case 4: return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
        case 5: return ((r * c) % 2) + ((r * c) % 3) === 0;
        case 6: return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
        case 7: return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
        default: throw new Error(`Máscara inválida: ${mask}`);
      }
    }

    function decodeQrMatrix(matrix: boolean[][]): string {
      const size = matrix.length;
      const version = (size - 17) / 4;
      expect(Number.isInteger(version) && version >= 1 && version <= 6).toBe(true);

      let fmt1 = 0;
      for (let i = 0; i < 6; i += 1) fmt1 = (fmt1 << 1) | (matrix[8]![i] ? 1 : 0);
      fmt1 = (fmt1 << 1) | (matrix[8]![7] ? 1 : 0);
      fmt1 = (fmt1 << 1) | (matrix[8]![8] ? 1 : 0);
      fmt1 = (fmt1 << 1) | (matrix[7]![8] ? 1 : 0);
      for (let r = 5; r >= 0; r -= 1) fmt1 = (fmt1 << 1) | (matrix[r]![8] ? 1 : 0);

      let fmt2 = 0;
      for (let r = size - 1; r >= size - 7; r -= 1) fmt2 = (fmt2 << 1) | (matrix[r]![8] ? 1 : 0);
      for (let c = size - 8; c < size; c += 1) fmt2 = (fmt2 << 1) | (matrix[8]![c] ? 1 : 0);

      expect(fmt1).toBe(fmt2);
      const unmaskedFmt = fmt1 ^ 0b101010000010010;
      let rem = (unmaskedFmt >> 10) << 10;
      for (let bit = 14; bit >= 10; bit -= 1) {
        if ((rem >> bit) & 1) rem ^= 0x537 << (bit - 10);
      }
      expect(rem).toBe(unmaskedFmt & 0x3ff);
      expect((unmaskedFmt >> 13) & 0x3).toBe(0b01); // ECC Level L
      const maskPattern = (unmaskedFmt >> 10) & 0x7;

      const isFunc = Array.from({ length: size }, () => Array<boolean>(size).fill(false));
      for (let r = 0; r < size; r += 1) {
        for (let c = 0; c < size; c += 1) {
          if (
            (r < 9 && c < 9) ||
            (r < 9 && c >= size - 8) ||
            (r >= size - 8 && c < 9) ||
            r === 6 ||
            c === 6
          ) {
            isFunc[r]![c] = true;
          }
        }
      }
      const alignCenters: Record<number, number[]> = {
        1: [],
        2: [6, 18],
        3: [6, 22],
        4: [6, 26],
        5: [6, 30],
        6: [6, 34],
      };
      const centers = alignCenters[version]!;
      for (const ar of centers) {
        for (const ac of centers) {
          if (
            (ar < 9 && ac < 9) ||
            (ar < 9 && ac >= size - 8) ||
            (ar >= size - 8 && ac < 9)
          ) {
            continue;
          }
          for (let dr = -2; dr <= 2; dr += 1) {
            for (let dc = -2; dc <= 2; dc += 1) {
              isFunc[ar + dr]![ac + dc] = true;
            }
          }
        }
      }

      const bits: number[] = [];
      let col = size - 1;
      let dir = -1;
      while (col > 0) {
        if (col === 6) col -= 1;
        for (let step = 0; step < size; step += 1) {
          const r = dir === -1 ? size - 1 - step : step;
          for (const c of [col, col - 1]) {
            if (!isFunc[r]![c]) {
              let bit = matrix[r]![c] ? 1 : 0;
              if (maskPredicate(maskPattern, r, c)) bit ^= 1;
              bits.push(bit);
            }
          }
        }
        col -= 2;
        dir *= -1;
      }

      const specs: Record<number, { data: number; ecPerBlock: number; blocks: number }> = {
        1: { data: 19, ecPerBlock: 7, blocks: 1 },
        2: { data: 34, ecPerBlock: 10, blocks: 1 },
        3: { data: 55, ecPerBlock: 15, blocks: 1 },
        4: { data: 80, ecPerBlock: 20, blocks: 1 },
        5: { data: 108, ecPerBlock: 26, blocks: 1 },
        6: { data: 136, ecPerBlock: 18, blocks: 2 },
      };
      const spec = specs[version]!;
      const totalBytes = spec.data + spec.ecPerBlock * spec.blocks;
      const cw: number[] = [];
      for (let i = 0; i < totalBytes; i += 1) {
        let byte = 0;
        for (let b = 0; b < 8; b += 1) {
          byte = (byte << 1) | (bits[i * 8 + b] ?? 0);
        }
        cw.push(byte);
      }

      const dataBlocks: number[][] = Array.from({ length: spec.blocks }, () => []);
      const ecBlocks: number[][] = Array.from({ length: spec.blocks }, () => []);
      const dataPerBlock = spec.data / spec.blocks;
      for (let i = 0; i < dataPerBlock; i += 1) {
        for (let b = 0; b < spec.blocks; b += 1) {
          dataBlocks[b]!.push(cw[i * spec.blocks + b]!);
        }
      }
      for (let i = 0; i < spec.ecPerBlock; i += 1) {
        for (let b = 0; b < spec.blocks; b += 1) {
          ecBlocks[b]!.push(cw[spec.data + i * spec.blocks + b]!);
        }
      }

      for (let b = 0; b < spec.blocks; b += 1) {
        const block = [...dataBlocks[b]!, ...ecBlocks[b]!];
        for (let j = 0; j < spec.ecPerBlock; j += 1) {
          let syn = 0;
          const root = gfExp[j]!;
          for (const coeff of block) {
            syn = gfMul(syn, root) ^ coeff;
          }
          expect(syn).toBe(0);
        }
      }

      const dataBytes = dataBlocks.flat();
      const dataBits: number[] = [];
      for (const byte of dataBytes) {
        for (let b = 7; b >= 0; b -= 1) dataBits.push((byte >> b) & 1);
      }
      const mode = (dataBits[0]! << 3) | (dataBits[1]! << 2) | (dataBits[2]! << 1) | dataBits[3]!;
      expect(mode).toBe(0b0100);
      let len = 0;
      for (let b = 4; b < 12; b += 1) len = (len << 1) | dataBits[b]!;
      const outBytes: number[] = [];
      for (let i = 0; i < len; i += 1) {
        let byte = 0;
        for (let b = 0; b < 8; b += 1) byte = (byte << 1) | dataBits[12 + i * 8 + b]!;
        outBytes.push(byte);
      }
      return Buffer.from(outBytes).toString('utf8');
    }

    const payloads = [
      'JF-V1:OK', // Version 1 (<=17 bytes)
      'JF:DOC-2026:AcaoCivel-99', // Version 2 (<=32 bytes)
      'jurisflow://doc/verif/CLI-0042/proc-0001234', // Version 3
      'jurisflow://verificacao/sintetica/escritorio-modelo/documento-extenso-acentos-ção-áéíóú/0000123-45.2026.8.10.0001', // Version 6 (2 blocos RS)
    ];

    for (const payload of payloads) {
      const matrix = generateQrMatrix(payload);
      expect(decodeQrMatrix(matrix)).toBe(payload);

      // Rasteriza via SVG -> PNG (sharp) com quiet-zone de 2 módulos e lê pixels de volta
      const modSize = 4;
      const q = 2;
      const pxSize = (matrix.length + q * 2) * modSize;
      const rects: string[] = [];
      for (let r = 0; r < matrix.length; r += 1) {
        for (let c = 0; c < matrix.length; c += 1) {
          if (matrix[r]![c]) {
            rects.push(
              `<rect x="${(c + q) * modSize}" y="${(r + q) * modSize}" width="${modSize}" height="${modSize}" fill="#000"/>`,
            );
          }
        }
      }
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${pxSize}" height="${pxSize}"><rect width="${pxSize}" height="${pxSize}" fill="#fff"/>${rects.join('')}</svg>`;
      const { data } = await sharp(Buffer.from(svg)).greyscale().raw().toBuffer({ resolveWithObject: true });
      const sampled = matrix.map((row, r) =>
        row.map((_, c) => {
          const py = (r + q) * modSize + Math.floor(modSize / 2);
          const px = (c + q) * modSize + Math.floor(modSize / 2);
          return (data[py * pxSize + px] ?? 255) < 128;
        }),
      );
      expect(decodeQrMatrix(sampled)).toBe(payload);
    }
  });

  it('isola homônimos, exige confirmação explícita de lacunas, limpa autorização ao salvar rascunho e mantém PDF já gerado imutável', async () => {
    const ctx = createStudioTestContext();
    try {
      function makeValidCpf(base9: string): string {
        const digits = base9.split('').map(Number);
        const calcDigit = (len: number) => {
          const sum = digits.slice(0, len).reduce((acc, d, idx) => acc + d * (len + 1 - idx), 0);
          const mod = (sum * 10) % 11;
          return mod === 10 ? 0 : mod;
        };
        digits.push(calcDigit(9));
        digits.push(calcDigit(10));
        return digits.join('');
      }

      const cpf1 = makeValidCpf('123456789');
      const cpf2 = makeValidCpf('987654321');
      const c1 = ctx.clients.create(
        ctx.conn.sqlite,
        ctx.adminId,
        clientCreateSchema.parse({
          clientCode: 'CLI-1001',
          personType: 'PF',
          fullName: 'João Silva Sintético',
          cpfCnpj: cpf1,
          address: 'Rua Alpha Fictícia, 10 - São Luís/MA',
        }),
      );
      const c2 = ctx.clients.create(
        ctx.conn.sqlite,
        ctx.adminId,
        clientCreateSchema.parse({
          clientCode: 'CLI-1002',
          personType: 'PF',
          fullName: 'João Silva Sintético',
          cpfCnpj: cpf2,
          address: 'Rua Beta Fictícia, 999 - Imperatriz/MA',
        }),
      );

      const case1 = ctx.cases.create(
        ctx.conn.sqlite,
        ctx.adminId,
        caseCreateSchema.parse({ clientId: c1.id, legalAreaId: civelAreaId(ctx.conn.sqlite), title: 'Caso Homônimo A' }),
      );
      const case2 = ctx.cases.create(
        ctx.conn.sqlite,
        ctx.adminId,
        caseCreateSchema.parse({ clientId: c2.id, legalAreaId: civelAreaId(ctx.conn.sqlite), title: 'Caso Homônimo B' }),
      );
      const p1 = ctx.processes.create(
        ctx.conn.sqlite,
        ctx.adminId,
        processCreateSchema.parse({
          caseId: case1.caseItem.id,
          processKind: 'judicial',
          cnjNumber: '0801111-11.2026.8.10.0001',
          courtOrOrgan: 'TJMA - Vara Alpha',
        }),
      );
      const p2 = ctx.processes.create(
        ctx.conn.sqlite,
        ctx.adminId,
        processCreateSchema.parse({
          caseId: case2.caseItem.id,
          processKind: 'judicial',
          cnjNumber: '0802222-22.2026.8.10.0001',
          courtOrOrgan: 'TJMA - Vara Beta',
        }),
      );

      const tpl = ctx.templates.createTemplate(ctx.conn.sqlite, ctx.adminId, {
        name: 'Modelo Homônimo & Lacuna',
        category: 'peticao',
        legalAreaCode: 'civel',
        bodyTemplate:
          'Cliente {{cliente.nome}} | CPF {{cliente.cpf}} | Proc {{processo.numero}} | Lacuna: {{campo_inexistente_teste}}',
      });
      const originalTplBody = tpl.bodyTemplate;
      const astTpl = plainTextToStudioAst(tpl.bodyTemplate);

      // Bloqueia geração se houver campo ausente e allowMissingFields=false
      await expect(
        ctx.studio.generateStudioDocument(ctx.conn.sqlite, ctx.vaultRoot, ctx.dek, ctx.adminId, {
          templateId: tpl.id,
          title: 'Doc Bloqueado',
          outputFormat: 'pdf',
          clientId: c1.id,
          caseId: case1.caseItem.id,
          processId: p1.id,
          ast: astTpl,
          allowMissingFields: false,
        }),
      ).rejects.toThrow(/lacunas sem preenchimento/i);

      // Com confirmação explícita gera separado para homônimo 1 e homônimo 2
      const export1 = path.join(ctx.baseDir, 'homonimo-1.pdf');
      const export2 = path.join(ctx.baseDir, 'homonimo-2.pdf');

      const gen1 = await ctx.studio.generateStudioDocument(ctx.conn.sqlite, ctx.vaultRoot, ctx.dek, ctx.adminId, {
        templateId: tpl.id,
        title: 'Declaração Homônimo 1',
        outputFormat: 'pdf',
        clientId: c1.id,
        caseId: case1.caseItem.id,
        processId: p1.id,
        ast: astTpl,
        allowMissingFields: true,
        exportToPath: export1,
      });
      const gen2 = await ctx.studio.generateStudioDocument(ctx.conn.sqlite, ctx.vaultRoot, ctx.dek, ctx.adminId, {
        templateId: tpl.id,
        title: 'Declaração Homônimo 2',
        outputFormat: 'pdf',
        clientId: c2.id,
        caseId: case2.caseItem.id,
        processId: p2.id,
        ast: astTpl,
        allowMissingFields: true,
        exportToPath: export2,
      });

      const pdf1Text = (await extractPdfTextPages(fs.readFileSync(export1))).pages.map((p) => p.text).join('\n');
      const pdf2Text = (await extractPdfTextPages(fs.readFileSync(export2))).pages.map((p) => p.text).join('\n');
      expect(pdf1Text).toContain('0801111-11.2026.8.10.0001');
      expect(pdf1Text).not.toContain('0802222-22.2026.8.10.0001');
      expect(pdf2Text).toContain('0802222-22.2026.8.10.0001');
      expect(pdf2Text).not.toContain('0801111-11.2026.8.10.0001');

      // Template original permanece inalterado
      const tplAfter = ctx.templates.listTemplates(ctx.conn.sqlite).find((t) => t.id === tpl.id)!;
      expect(tplAfter.bodyTemplate).toBe(originalTplBody);

      // Alterar Identidade Visual NÃO modifica o documento já emitido
      const shaBefore = crypto.createHash('sha256').update(fs.readFileSync(export1)).digest('hex');
      const activeId = ctx.studio.listVisualIdentities(ctx.conn.sqlite)[0]!;
      ctx.studio.saveVisualIdentity(ctx.conn.sqlite, ctx.adminId, {
        id: activeId.id,
        name: `${activeId.name} Alterado`,
        officeName: 'Novo Nome Alterado',
        lawyerName: activeId.lawyerName,
        oabDisplay: activeId.oabDisplay,
        primaryColor: '#5B1A18',
      });
      const shaAfter = crypto.createHash('sha256').update(fs.readFileSync(export1)).digest('hex');
      expect(shaAfter).toBe(shaBefore);
      expect(gen1.documentId).not.toBe(gen2.documentId);

      // saveDraft força signatureAuthorized = false mesmo se recebido true
      const draft = ctx.studio.saveDraft(ctx.conn.sqlite, ctx.adminId, {
        title: 'Rascunho Escopado',
        clientId: c1.id,
        bodyText: 'Conteúdo do rascunho',
        signatureAuthorized: true,
      });
      expect(draft.signatureAuthorized).toBe(false);
    } finally {
      ctx.conn.close();
    }
  });

  it('endurece limites contra arquivos gigantes, SVG com use/image, zip-bomb e sobrescrita/exportação no cofre', async () => {
    const ctx = createStudioTestContext();
    try {
      // Arquivo acima do limite rejeitado antes de alocar em RAM
      const hugePath = path.join(ctx.baseDir, 'huge-bin.png');
      const fd = fs.openSync(hugePath, 'w');
      fs.ftruncateSync(fd, 16 * 1024 * 1024);
      fs.closeSync(fd);
      expect(() => readBoundedFile(hugePath, 15 * 1024 * 1024, 'Imagem')).toThrow(/excede o limite/i);

      // SVG com <use> / <image> bloqueado
      const badSvg = path.join(ctx.baseDir, 'embed.svg');
      fs.writeFileSync(badSvg, '<svg xmlns="http://www.w3.org/2000/svg"><image href="file:///c:/secret.png" width="10" height="10"/></svg>');
      await expect(
        ctx.studio.importStudioAsset(ctx.conn.sqlite, ctx.vaultRoot, ctx.dek, ctx.adminId, {
          filePath: badSvg,
          assetKind: 'logo_primary',
          name: 'SVG Inseguro',
        }),
      ).rejects.toThrow(/não permitidas/i);

      // Zip bomb sintético (alta razão de compressão antes de PizZip)
      const bombZip = new PizZip();
      bombZip.file('word/document.xml', 'A'.repeat(2_500_000));
      const bombBuf = bombZip.generate({ type: 'nodebuffer', compression: 'DEFLATE' });
      expect(() => validateSafeDocxBuffer(bombBuf, 'bomb.docx')).toThrow(/razão de compressão|anti zip-bomb/i);

      // Bloqueia sobrescrita de arquivo existente e exportação dentro do cofre
      const existingOut = path.join(ctx.baseDir, 'ja-existe.pdf');
      fs.writeFileSync(existingOut, 'ORIGINAL-UNTOUCHED');
      await expect(
        ctx.studio.generateStudioDocument(ctx.conn.sqlite, ctx.vaultRoot, ctx.dek, ctx.adminId, {
          title: 'Tentativa Sobrescrita',
          outputFormat: 'pdf',
          ast: plainTextToStudioAst('Texto simples sem variáveis.'),
          exportToPath: existingOut,
        }),
      ).rejects.toThrow(/já existe/i);
      expect(fs.readFileSync(existingOut, 'utf8')).toBe('ORIGINAL-UNTOUCHED');

      const insideVaultOut = path.join(ctx.vaultRoot, 'leak.pdf');
      await expect(
        ctx.studio.generateStudioDocument(ctx.conn.sqlite, ctx.vaultRoot, ctx.dek, ctx.adminId, {
          title: 'Tentativa no Cofre',
          outputFormat: 'pdf',
          ast: plainTextToStudioAst('Texto simples sem variáveis.'),
          exportToPath: insideVaultOut,
        }),
      ).rejects.toThrow(/internos protegidos do cofre/i);
    } finally {
      ctx.conn.close();
    }
  });

  it('exporta documento extenso multipágina (4+ páginas) em PDF e DOCX com tabela, acentuação PT-BR e cabeçalho/rodapé', async () => {
    const ctx = createStudioTestContext();
    try {
      const longParas = Array.from({ length: 140 }, (_, idx) =>
        `Parágrafo jurídico sintético nº ${idx + 1}: trata-se de exposição detalhada com acentuação (ação, citação, obrigação, indenização, súmula, órgão julgador) garantindo paginação contínua e segura em múltiplas folhas A4.`,
      );
      const ast = plainTextToStudioAst(longParas.join('\n\n'));
      ast.blocks.push({
        id: 'tbl-long',
        type: 'table',
        table: {
          hasHeaderRow: true,
          rows: [
            [{ text: 'Item', bold: true }, { text: 'Descrição Jurídica', bold: true }, { text: 'Valor', bold: true }],
            [{ text: '01' }, { text: 'Dano Material Sintético' }, { text: 'R$ 15.000,00' }],
            [{ text: '02' }, { text: 'Honorários Contratuais' }, { text: 'R$ 3.000,00' }],
          ],
        },
      });

      const pdfOut = path.join(ctx.baseDir, 'extenso.pdf');
      const docxOut = path.join(ctx.baseDir, 'extenso.docx');
      const letterheads = ctx.studio.listLetterheads(ctx.conn.sqlite);
      const pageConfig = {
        ...DEFAULT_STUDIO_PAGE_CONFIG,
        marginsMm: { top: 25, right: 20, bottom: 22, left: 25 },
        showPageNumbers: true,
        headerText: 'ESCRITÓRIO SINTÉTICO MULTIPÁGINA',
        footerText: 'Rodapé Institucional Verificado',
      };

      await ctx.studio.generateStudioDocument(ctx.conn.sqlite, ctx.vaultRoot, ctx.dek, ctx.adminId, {
        title: 'Petição Extensa Multipágina',
        outputFormat: 'pdf',
        letterheadId: letterheads[0]?.id,
        ast,
        pageConfig,
        exportToPath: pdfOut,
      });

      await ctx.studio.generateStudioDocument(ctx.conn.sqlite, ctx.vaultRoot, ctx.dek, ctx.adminId, {
        title: 'Petição Extensa Multipágina DOCX',
        outputFormat: 'docx',
        letterheadId: letterheads[0]?.id,
        ast,
        pageConfig,
        exportToPath: docxOut,
      });

      const pdfBytes = fs.readFileSync(pdfOut);
      const pdfDoc = await PDFDocument.load(pdfBytes);
      expect(pdfDoc.getPageCount()).toBeGreaterThanOrEqual(4);
      const extractedPages = await extractPdfTextPages(pdfBytes);
      const pagesText = extractedPages.pages.map((p) => p.text);
      expect(pagesText[0]).toContain('ESCRITÓRIO SINTÉTICO MULTIPÁGINA');
      expect(pagesText[0]).toContain('Página 1 de');
      // pdfjs extrai a ligadura "ti" como U+0186 ("SintéƟco"); a grafia exata é conferida no DOCX via mammoth.
      expect(pagesText.join('\n')).toContain('Dano Material');
      expect(pagesText.join('\n')).toContain('Honorários Contratuais');

      const docxBuf = fs.readFileSync(docxOut);
      const zip = new PizZip(docxBuf);
      const docXml = zip.file('word/document.xml')?.asText() ?? '';
      expect(docXml).toContain('<w:tbl');
      expect(Object.keys(zip.files).some((k) => /^word\/header\d+\.xml$/.test(k))).toBe(true);
      expect(Object.keys(zip.files).some((k) => /^word\/footer\d+\.xml$/.test(k))).toBe(true);
      const extracted = await mammoth.extractRawText({ buffer: docxBuf });
      expect(extracted.value).toContain('obrigação, indenização');
      expect(extracted.value).toContain('Dano Material Sintético');
    } finally {
      ctx.conn.close();
    }
  });

  it('migra banco v1.3.0 (0001..0011) para v1.4.0 (0012) criando backup .jfbackup pré-migração automático e restaurável', async () => {
    const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jurisflow-upgrade-140-'));
    tempDirs.push(baseDir);
    const vaultRootPath = path.join(baseDir, 'data');
    const backupRootPath = path.join(baseDir, 'backups');
    const configStore = new BootstrapConfigStore(path.join(baseDir, 'cfg'));
    const session = new SessionManager();
    const audit = new AuditService();
    const holder: { conn: ReturnType<typeof openEncryptedDatabase> | null } = { conn: null };

    const masterPassword = 'Upgrade@v130To140#Strong';
    const recoveryKey = generateRecoveryKey();

    // Fase 1: Criar cofre/onboarding com AuthService, regredindo schema para v1.3.0 (0001..0011)
    const authService = new AuthService({
      configStore,
      session,
      audit,
      dpapi: { isAvailable: () => false, encrypt: () => '', decrypt: () => Buffer.alloc(0) },
      defaultVaultRootPath: vaultRootPath,
      defaultBackupRootPath: backupRootPath,
      appVersion: '1.3.0',
      getConnection: () => holder.conn,
      setConnection: (c) => {
        holder.conn = c;
      },
    });

    authService.completeOnboarding({
      lawyerName: 'Dra. Clara Upgrade Sintética',
      oabNumber: '77777',
      oabUf: 'MA',
      officeName: 'Duailibe Upgrade Sintético',
      cpfCnpj: '',
      phone: '',
      whatsapp: '',
      email: 'clara@sintetico.local',
      address: 'Rua Upgrade, 130',
      docHeaderText: 'Cabeçalho v1.3.0',
      docFooterText: 'Rodapé v1.3.0',
      timezone: 'America/Sao_Paulo',
      clientCodeFormat: 'CLI-0001',
      vaultRootPath,
      backupRootPath,
      allowCloudSyncOverride: false,
      activeAreaCodes: ['civel'],
      masterPassword,
      enableDpapiQuickUnlock: false,
      recoveryKey,
      recoveryKeyConfirmed: true,
      theme: 'system',
      inactivityMinutes: 15,
    });

    const dek = session.getDekCopy()!;
    const admin = session.getUser()!;
    const vault = new VaultService();
    const clients = new ClientsService(audit);
    const cases = new CasesService(audit);
    const processes = new ProcessesService(audit);
    const templates = new TemplatesService(vault, audit);

    // Semeia dados sintéticos da v1.3.0 (cliente, caso, processo, arquivo no cofre, prazo, financeiro e modelo próprio)
    const legacyClient = clients.create(
      holder.conn!.sqlite,
      admin.id,
      clientCreateSchema.parse({
        clientCode: 'CLI-0130',
        personType: 'PF',
        fullName: 'Marcos Legado Sintético',
      }),
    );
    const legacyCase = cases.create(
      holder.conn!.sqlite,
      admin.id,
      caseCreateSchema.parse({
        clientId: legacyClient.id,
        legalAreaId: civelAreaId(holder.conn!.sqlite),
        title: 'Caso Legado 1.3.0',
      }),
    );
    const legacyProc = processes.create(
      holder.conn!.sqlite,
      admin.id,
      processCreateSchema.parse({
        caseId: legacyCase.caseItem.id,
        processKind: 'judicial',
        cnjNumber: '0000130-13.2025.8.10.0001',
        courtOrOrgan: 'TJMA Legado',
      }),
    );
    const legacyBuf = Buffer.from('Documento original v1.3.0 preservado', 'utf8');
    const legacySha = sha256Hex(legacyBuf);
    const legacyDocId = crypto.randomUUID();
    const legacyRelPath = vault.storeOriginal(vaultRootPath, dek, legacyBuf, legacyDocId, legacySha);
    const now = new Date().toISOString();
    holder.conn!.sqlite
      .prepare(
        `INSERT INTO documents (id, original_filename, mime_type, extension, byte_size, sha256, vault_original_relpath, is_encrypted, status, created_at, updated_at)
         VALUES (?, 'legado.txt', 'text/plain', '.txt', ?, ?, ?, 1, 'filed', ?, ?)`,
      )
      .run(legacyDocId, legacyBuf.length, legacySha, legacyRelPath, now, now);

    const legacyTpl = templates.createTemplate(holder.conn!.sqlite, admin.id, {
      name: 'Modelo Customizado v1.3.0',
      category: 'declaracao',
      legalAreaCode: 'civel',
      bodyTemplate: 'Eu, {{cliente.nome}}, declaro em 1.3.0.',
    });
    holder.conn!.sqlite
      .prepare(
        `INSERT INTO deadlines (id, process_id, case_id, client_id, title, initial_event_date, counting_regime, amount, calculated_due_at, priority, responsible_user_id, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'Prazo Legado 1.3.0', '2026-01-05', 'cpc', 15, '2026-01-26', 'high', ?, 'pending_confirmation', ?, ?)`,
      )
      .run(crypto.randomUUID(), legacyProc.id, legacyCase.caseItem.id, legacyClient.id, admin.id, now, now);
    holder.conn!.sqlite
      .prepare(
        `INSERT INTO financial_entries (id, client_id, case_id, entry_kind, ownership_type, category, description, amount_cents, due_date, status, created_at, updated_at)
         VALUES (?, ?, ?, 'income', 'office', 'honorarios', 'Honorário Legado 1.3.0', 250000, '2026-02-01', 'pending', ?, ?)`,
      )
      .run(crypto.randomUUID(), legacyClient.id, legacyCase.caseItem.id, now, now);

    // Simula banco exatamente em 0011 removendo tabelas e registro da migration 0012
    holder.conn!.sqlite.exec(`
      DROP TABLE IF EXISTS document_kits;
      DROP TABLE IF EXISTS document_drafts;
      DROP TABLE IF EXISTS document_template_versions;
      DROP TABLE IF EXISTS letterhead_templates;
      DROP TABLE IF EXISTS visual_identities;
      DROP TABLE IF EXISTS studio_assets;
      ALTER TABLE document_templates DROP COLUMN purpose;
      ALTER TABLE document_templates DROP COLUMN is_favorite;
      ALTER TABLE document_templates DROP COLUMN is_archived;
      ALTER TABLE document_templates DROP COLUMN version_number;
      ALTER TABLE document_templates DROP COLUMN default_letterhead_id;
      ALTER TABLE document_templates DROP COLUMN rich_content_json;
      ALTER TABLE document_templates DROP COLUMN page_config_json;
      DROP TRIGGER IF EXISTS trg_ocr_results_content_fts_ai;
      DROP TRIGGER IF EXISTS trg_ocr_results_content_fts_ad;
      DROP TABLE IF EXISTS document_content_fts;
      DROP TABLE IF EXISTS explorer_thumbnails;
      DROP TABLE IF EXISTS review_field_memory;
      DROP TABLE IF EXISTS explorer_document_favorites;
      DROP TABLE IF EXISTS explorer_folder_items;
      DROP TABLE IF EXISTS explorer_folders;
      DELETE FROM _jurisflow_migrations WHERE version IN ('0012', '0013', '0014', '0015', '0016');
    `);
    const vCountBefore = holder.conn!.sqlite
      .prepare('SELECT COUNT(*) as cnt FROM _jurisflow_migrations')
      .get() as { cnt: number };
    expect(vCountBefore.cnt).toBe(11);

    holder.conn!.close();
    holder.conn = null;
    session.lock();

    // Fase 2: Abrir com AuthService v1.4.0 -> deve criar .jfbackup pré-migração ANTES de aplicar 0012
    const auth140 = new AuthService({
      configStore,
      session,
      audit,
      dpapi: { isAvailable: () => false, encrypt: () => '', decrypt: () => Buffer.alloc(0) },
      defaultVaultRootPath: vaultRootPath,
      defaultBackupRootPath: backupRootPath,
      appVersion: '1.4.0',
      getConnection: () => holder.conn,
      setConnection: (c) => {
        holder.conn = c;
      },
    });
    const unlockRes = auth140.loginWithPassword(masterPassword);
    expect(unlockRes.currentUser?.fullName).toBe('Dra. Clara Upgrade Sintética');

    const preMigDir = path.join(backupRootPath, 'pre-migration');
    expect(fs.existsSync(preMigDir)).toBe(true);
    const preMigFiles = fs.readdirSync(preMigDir).filter((f) => f.endsWith('.jfbackup'));
    expect(preMigFiles.length).toBeGreaterThanOrEqual(1);

    const backupSvc = new BackupService(audit);
    const preMigBackupPath = path.join(preMigDir, preMigFiles[0]!);
    const dryRun = backupSvc.validateBackupDryRun({
      backupFilePath: preMigBackupPath,
      masterPassword,
    });
    expect(dryRun.valid).toBe(true);
    expect(dryRun.hasDatabase).toBe(true);

    // Preservação 100% dos registros v1.3.0 + zero duplicatas após seed 1.4.0
    const migAfter = holder.conn!.sqlite
      .prepare('SELECT COUNT(*) as cnt FROM _jurisflow_migrations')
      .get() as { cnt: number };
    expect(migAfter.cnt).toBe(PHASE1_MIGRATIONS.length);
    expect(
      (
        holder.conn!.sqlite
          .prepare('SELECT full_name FROM clients WHERE id = ?')
          .get(legacyClient.id) as { full_name: string }
      ).full_name,
    ).toBe('Marcos Legado Sintético');
    expect(
      (
        holder.conn!.sqlite
          .prepare('SELECT cnj_number FROM processes WHERE id = ?')
          .get(legacyProc.id) as { cnj_number: string }
      ).cnj_number,
    ).toBe('0000130-13.2025.8.10.0001');
    expect(
      (
        holder.conn!.sqlite
          .prepare("SELECT COUNT(*) as cnt FROM deadlines WHERE title = 'Prazo Legado 1.3.0'")
          .get() as { cnt: number }
      ).cnt,
    ).toBe(1);
    expect(
      (
        holder.conn!.sqlite
          .prepare("SELECT amount_cents FROM financial_entries WHERE description = 'Honorário Legado 1.3.0'")
          .get() as { amount_cents: number }
      ).amount_cents,
    ).toBe(250000);
    expect(templates.listTemplates(holder.conn!.sqlite).some((t) => t.id === legacyTpl.id)).toBe(true);
    const dupNames = holder.conn!.sqlite
      .prepare('SELECT name, COUNT(*) as cnt FROM document_templates GROUP BY name HAVING cnt > 1')
      .all() as Array<{ name: string; cnt: number }>;
    expect(dupNames).toHaveLength(0);

    // Usar recursos 1.4.0 e validar backup + restore integral pós-upgrade
    const studio140 = new DocumentStudioService(vault, audit, templates);
    expect(studio140.listVisualIdentities(holder.conn!.sqlite).length).toBeGreaterThanOrEqual(1);
    expect(studio140.listLetterheads(holder.conn!.sqlite).length).toBeGreaterThanOrEqual(12);
    expect(studio140.listDocumentKits(holder.conn!.sqlite).length).toBeGreaterThanOrEqual(3);

    const pngUpPath = path.join(baseDir, 'logo-140.png');
    fs.writeFileSync(
      pngUpPath,
      await sharp({ create: { width: 40, height: 40, channels: 4, background: { r: 22, g: 45, b: 80, alpha: 1 } } })
        .png()
        .toBuffer(),
    );
    const dek140 = session.getDekCopy()!;
    const asset140 = await studio140.importStudioAsset(holder.conn!.sqlite, vaultRootPath, dek140, admin.id, {
      filePath: pngUpPath,
      assetKind: 'logo_primary',
      name: 'Logo 1.4.0',
    });

    const envelope = configStore.getVaultEnvelope(vaultRootPath)!;
    const postUpgradeBackup = backupSvc.createBackup(holder.conn!.sqlite, dek140, {
      vaultRootPath,
      targetDir: backupRootPath,
      userId: admin.id,
      appVersion: '1.4.0',
      envelope,
    });
    const restoredDir = path.join(baseDir, 'restored-140');
    const restored140 = backupSvc.restoreBackupToDirectory({
      backupFilePath: postUpgradeBackup.filePath,
      targetVaultRootPath: restoredDir,
      masterPassword,
    });
    expect(restored140.auditChainValid).toBe(true);
    expect(
      studio140.getStudioAssetDataUrl(holder.conn!.sqlite, restoredDir, dek140, asset140.id).dataUrl,
    ).toContain('data:image/png;base64,');
    expect(vault.readDecrypted(restoredDir, dek140, legacyRelPath, legacySha).toString('utf8')).toBe(
      'Documento original v1.3.0 preservado',
    );

    dek.fill(0);
    dek140.fill(0);
    if (holder.conn) {
      (holder.conn as ReturnType<typeof openEncryptedDatabase>).close();
      holder.conn = null;
    }
    session.lock();
  });
});
