import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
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
import { plainTextToStudioAst } from '@shared/templates/studioDocument';
import { AuditService } from '@services/auditService';
import { AuthService } from '@services/authService';
import { BackupService } from '@services/backupService';
import { BootstrapConfigStore } from '@services/bootstrapConfig';
import { VaultService } from '@services/vaultService';
import { SessionManager } from '@security/session';
import { createHandlersRegistry } from '@main/ipc/handlers';
import { executeSecureHandler, type SecureHandlerOptions } from '@main/ipc/router';
import { IPC_CHANNELS } from '@shared/schemas/ipc';
import { caseCreateSchema, clientCreateSchema } from '@shared/schemas/legal';
import { generateRecoveryKey } from '@security/crypto';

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
});
