import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { PDFDocument, rgb } from 'pdf-lib';
import PizZip from 'pizzip';
import sharp from 'sharp';
import { openEncryptedDatabase } from '@database/connection';
import { PHASE1_MIGRATIONS, runDatabaseMigrations } from '@database/migrations';
import { runDatabaseSeeds } from '@database/seed';
import { ClientsService } from '@modules/clientsService';
import { CasesService } from '@modules/casesService';
import { ProcessesService } from '@modules/processesService';
import { TemplatesService } from '@modules/templatesService';
import { DocumentStudioService } from '@modules/documentStudioService';
import { plainTextToStudioAst } from '@shared/templates/studioDocument';
import { AuditService } from '@services/auditService';
import { VaultService } from '@services/vaultService';
import { buildSyntheticLetterheadDocx } from '../fixtures/syntheticLetterhead';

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

describe('Papel timbrado importado do Word, PDF e imagem (1.5.1)', () => {
  it('importa o timbrado do Word com imagens posicionadas e aplica no PDF e no Word', async () => {
    const ctx = createStudioTestContext();
    try {
      const img = await sharp({
        create: { width: 400, height: 80, channels: 4, background: { r: 20, g: 38, b: 61, alpha: 1 } },
      })
        .png()
        .toBuffer();
      const docxPath = path.join(ctx.baseDir, 'timbrado-sintetico.docx');
      const original = buildSyntheticLetterheadDocx(img);
      fs.writeFileSync(docxPath, original);

      const lh = await ctx.studio.importCustomLetterhead(ctx.conn.sqlite, ctx.vaultRoot, ctx.dek, ctx.adminId, {
        filePath: docxPath,
      });
      expect(lh.sourceFormat).toBe('docx');
      expect(lh.margins.topMm).toBeCloseTo(45, 0);
      expect(lh.elements.map((e) => e.type).sort()).toEqual(['image', 'watermark']);
      expect(lh.footerElements).toHaveLength(1);
      expect([...lh.elements, ...lh.footerElements].every((e) => Boolean(e.assetId))).toBe(true);
      // Original preservado
      expect(fs.readFileSync(docxPath).equals(original)).toBe(true);

      const body = plainTextToStudioAst(Array.from({ length: 40 }, (_, i) => `Parágrafo sintético ${i + 1}.`).join('\n\n'));
      const pdfOut = path.join(ctx.baseDir, 'out', 'doc.pdf');
      await ctx.studio.generateStudioDocument(ctx.conn.sqlite, ctx.vaultRoot, ctx.dek, ctx.adminId, {
        title: 'Timbrado Word em PDF',
        outputFormat: 'pdf',
        letterheadId: lh.id,
        ast: body,
        authorizeVisualSignature: false,
        exportToPath: pdfOut,
      });
      const pdf = await PDFDocument.load(fs.readFileSync(pdfOut));
      expect(pdf.getPageCount()).toBeGreaterThanOrEqual(2);

      const docxOut = path.join(ctx.baseDir, 'out', 'doc.docx');
      const gen = await ctx.studio.generateStudioDocument(ctx.conn.sqlite, ctx.vaultRoot, ctx.dek, ctx.adminId, {
        title: 'Timbrado Word em Word',
        outputFormat: 'docx',
        letterheadId: lh.id,
        ast: body,
        authorizeVisualSignature: false,
        exportToPath: docxOut,
      });
      expect(gen.warnings.some((w) => w.code === 'LETTERHEAD_PDF_IN_WORD')).toBe(false);
      const zip = new PizZip(fs.readFileSync(docxOut));
      const headerXml = Object.keys(zip.files)
        .filter((f) => /^word\/header\d*\.xml$/.test(f))
        .map((f) => zip.file(f)!.asText())
        .join('');
      expect((headerXml.match(/behindDoc="1"/g) ?? []).length).toBeGreaterThanOrEqual(3);
      const pgMar = /<w:pgMar[^>]*w:top="(\d+)"/.exec(zip.file('word/document.xml')!.asText());
      expect(Number(pgMar?.[1])).toBeGreaterThanOrEqual(2540); // >= 45 mm
    } finally {
      ctx.conn.close();
    }
  });

  it('mede as margens de um timbrado em PDF e avisa que o Word não leva fundo em PDF', async () => {
    const ctx = createStudioTestContext();
    try {
      const bg = await PDFDocument.create();
      const page = bg.addPage([595.28, 841.89]);
      const mm = (v: number) => (v * 72) / 25.4;
      page.drawRectangle({ x: mm(20), y: 841.89 - mm(40), width: mm(170), height: mm(30), color: rgb(0.1, 0.15, 0.25) });
      page.drawRectangle({ x: mm(20), y: mm(5), width: mm(170), height: mm(10), color: rgb(0.1, 0.15, 0.25) });
      const bgPath = path.join(ctx.baseDir, 'timbrado-sintetico.pdf');
      fs.writeFileSync(bgPath, await bg.save());

      const lh = await ctx.studio.importCustomLetterhead(ctx.conn.sqlite, ctx.vaultRoot, ctx.dek, ctx.adminId, {
        filePath: bgPath,
      });
      expect(lh.margins.topMm).toBeGreaterThanOrEqual(44);
      expect(lh.margins.topMm).toBeLessThanOrEqual(49);
      expect(lh.margins.bottomMm).toBeGreaterThanOrEqual(19);
      expect(lh.margins.bottomMm).toBeLessThanOrEqual(24);

      const gen = await ctx.studio.generateStudioDocument(ctx.conn.sqlite, ctx.vaultRoot, ctx.dek, ctx.adminId, {
        title: 'Timbrado PDF em Word',
        outputFormat: 'docx',
        letterheadId: lh.id,
        ast: plainTextToStudioAst('Texto sintético.'),
        authorizeVisualSignature: false,
      });
      expect(gen.warnings.some((w) => w.code === 'LETTERHEAD_PDF_IN_WORD')).toBe(true);
    } finally {
      ctx.conn.close();
    }
  });
});
