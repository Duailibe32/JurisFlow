import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { afterEach, describe, expect, it } from 'vitest';
import { openEncryptedDatabase } from '@database/connection';
import { PHASE1_MIGRATIONS, runDatabaseMigrations } from '@database/migrations';
import { runDatabaseSeeds } from '@database/seed';
import { ChecklistsService } from '@modules/checklistsService';
import { ClientsService } from '@modules/clientsService';
import { DocumentsService } from '@modules/documentsService';
import { ExplorerService } from '@modules/explorerService';
import { ReviewMemoryService } from '@modules/reviewMemoryService';
import { TriageService } from '@modules/triageService';
import { AuditService } from '@services/auditService';
import { PdfService } from '@services/pdfService';
import { VaultService } from '@services/vaultService';
import { clientCreateSchema } from '@shared/schemas/legal';
import {
  explorerContentSearchSchema,
  explorerThumbnailSaveSchema,
  reviewMemoryRememberSchema,
} from '@shared/schemas/explorer';
import { isRememberableReviewToken } from '@shared/templates/reviewFields';

/**
 * JurisFlow 1.5.0 — busca pelo conteúdo, miniaturas persistidas, sugestão de pasta por hábito
 * e memória de campos do modal de revisão. Dados 100% sintéticos.
 */

const tempDirs: string[] = [];
afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      try {
        fs.rmSync(dir, { recursive: true, force: true });
      } catch {
        // Windows pode manter o handle do SQLCipher por alguns ms
      }
    }
  }
});

async function makeTextPdf(target: string, lines: string[]): Promise<void> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const page = doc.addPage([595.28, 841.89]);
  lines.forEach((line, i) => page.drawText(line, { x: 40, y: 780 - i * 18, size: 11, font }));
  fs.writeFileSync(target, Buffer.from(await doc.save()));
}

function setup() {
  const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jurisflow-content-'));
  tempDirs.push(baseDir);
  const vaultRoot = path.join(baseDir, 'vault');
  fs.mkdirSync(path.join(vaultRoot, 'db'), { recursive: true });
  const dbPath = path.join(vaultRoot, 'db', 'jurisflow.db');
  const dek = crypto.randomBytes(32);
  const conn = openEncryptedDatabase(dbPath, dek);
  runDatabaseMigrations(conn.sqlite, dbPath, PHASE1_MIGRATIONS);
  runDatabaseSeeds(conn.sqlite, ['civel']);
  const userId = crypto.randomUUID();
  const roleRow = conn.sqlite.prepare("SELECT id FROM roles WHERE code = 'admin'").get() as { id: string };
  const now = new Date().toISOString();
  conn.sqlite
    .prepare(
      `INSERT INTO users (id, role_id, username, full_name, password_hash, password_salt,
         wrapped_dek, recovery_wrapped_dek, is_active, created_at, updated_at)
       VALUES (?, ?, 'adv_conteudo', 'Advogada Conteúdo Sintética', 'hash', 'salt', 'wd', 'rwd', 1, ?, ?)`,
    )
    .run(userId, roleRow.id, now, now);
  const audit = new AuditService();
  const vault = new VaultService();
  const areaId = (conn.sqlite.prepare("SELECT id FROM legal_areas WHERE code = 'civel' LIMIT 1").get() as { id: string }).id;
  return {
    baseDir,
    vaultRoot,
    dek,
    conn,
    userId,
    areaId,
    clients: new ClientsService(audit),
    triage: new TriageService(vault, new ChecklistsService(audit), audit),
    documents: new DocumentsService(vault, new PdfService(), audit),
    explorer: new ExplorerService(vault, audit),
  };
}

describe('Explorador 1.5.0 — conteúdo, miniaturas, hábito de organização e memória de campos', () => {
  it('encontra documentos pelo texto, ignora a Lixeira e mantém o índice atualizado na importação', async () => {
    const ctx = setup();
    const sqlite = ctx.conn.sqlite;
    try {
      const client = ctx.clients.create(
        sqlite,
        ctx.userId,
        clientCreateSchema.parse({ personType: 'PF', fullName: 'Joana Sintética Conteúdo', cpfCnpj: '52998224725', address: 'Rua C, 3' }),
      );
      const src = path.join(ctx.baseDir, 'entrada');
      fs.mkdirSync(src, { recursive: true });
      await makeTextPdf(path.join(src, 'contrato_locacao.pdf'), [
        'CONTRATO DE LOCACAO RESIDENCIAL SINTETICO',
        'Clausula decima: multa rescisoria equivalente a tres alugueis.',
      ]);
      await makeTextPdf(path.join(src, 'procuracao.pdf'), ['PROCURACAO AD JUDICIA SINTETICA', 'Poderes gerais para o foro.']);

      await ctx.triage.importPaths(sqlite, ctx.dek, ctx.vaultRoot, ctx.userId, { paths: [src], sourceType: 'folder_import' });
      for (const item of ctx.triage.listReviewQueue(sqlite, 'pending')) {
        ctx.triage.approveReviewItem(sqlite, ctx.userId, {
          reviewId: item.reviewId,
          docTypeCode: item.suggestedDocType === 'desconhecido' ? 'peticao' : item.suggestedDocType,
          clientId: client.id,
          caseId: null,
          legalAreaId: ctx.areaId,
          subfolderCode: item.suggestedSubfolderCode,
          standardizedName: item.suggestedFilename,
          processId: null,
        });
      }
      const docs = ctx.documents.listDocuments(sqlite);
      const contrato = docs.find((d) => d.originalFilename === 'contrato_locacao.pdf')!;
      expect(contrato).toBeTruthy();

      // Índice preenchido automaticamente pelo gatilho de ocr_results (sem reconstrução manual).
      const hits = ctx.explorer.searchContent(sqlite, { query: 'rescisoria' });
      expect(hits.map((h) => h.documentId)).toEqual([contrato.id]);
      expect(hits[0]!.snippet.toLowerCase()).toContain('[rescisoria]');
      // Acentos são ignorados (remove_diacritics) e prefixos funcionam.
      expect(ctx.explorer.searchContent(sqlite, { query: 'rescisória' })).toHaveLength(1);
      expect(ctx.explorer.searchContent(sqlite, { query: 'clausul' })).toHaveLength(1);
      // Vários termos = todos precisam existir.
      expect(ctx.explorer.searchContent(sqlite, { query: 'multa procuracao' })).toHaveLength(0);
      // Entrada maliciosa para FTS5 não quebra a consulta.
      expect(() => ctx.explorer.searchContent(sqlite, { query: '"; DROP TABLE documents; --' })).not.toThrow();
      expect(explorerContentSearchSchema.safeParse({ query: 'a' }).success).toBe(false);

      // Documento na Lixeira não aparece na busca.
      ctx.documents.moveToTrash(sqlite, ctx.userId, contrato.id);
      expect(ctx.explorer.searchContent(sqlite, { query: 'rescisoria' })).toHaveLength(0);
    } finally {
      ctx.conn.close();
    }
  });

  it('persiste miniaturas, invalida pelo SHA-256 e sugere pasta pelo hábito do mesmo cliente', async () => {
    const ctx = setup();
    const sqlite = ctx.conn.sqlite;
    try {
      const ana = ctx.clients.create(
        sqlite,
        ctx.userId,
        clientCreateSchema.parse({ personType: 'PF', fullName: 'Ana Sintética Hábito', cpfCnpj: '52998224725', address: 'Rua D, 4' }),
      );
      const bia = ctx.clients.create(
        sqlite,
        ctx.userId,
        clientCreateSchema.parse({ personType: 'PF', fullName: 'Bia Sintética Hábito', cpfCnpj: '11144477735', address: 'Rua E, 5' }),
      );
      const src = path.join(ctx.baseDir, 'lote');
      fs.mkdirSync(src, { recursive: true });
      for (let i = 1; i <= 5; i++) await makeTextPdf(path.join(src, `comprovante_${i}.pdf`), [`Comprovante sintetico numero ${i}`]);
      await ctx.triage.importPaths(sqlite, ctx.dek, ctx.vaultRoot, ctx.userId, { paths: [src], sourceType: 'folder_import' });
      const queue = ctx.triage.listReviewQueue(sqlite, 'pending');
      for (const item of queue) {
        ctx.triage.approveReviewItem(sqlite, ctx.userId, {
          reviewId: item.reviewId,
          docTypeCode: 'peticao',
          clientId: item.originalFilename === 'comprovante_5.pdf' ? bia.id : ana.id,
          caseId: null,
          legalAreaId: ctx.areaId,
          subfolderCode: '03',
          standardizedName: item.suggestedFilename,
          processId: null,
        });
      }
      const docs = ctx.documents.listDocuments(sqlite);
      const anaDocs = docs.filter((d) => d.clientId === ana.id).sort((a, b) => a.originalFilename.localeCompare(b.originalFilename));
      const biaDoc = docs.find((d) => d.clientId === bia.id)!;
      expect(anaDocs).toHaveLength(4);

      // --- Miniaturas -----------------------------------------------------------------------------
      const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
      expect(explorerThumbnailSaveSchema.safeParse({ documentId: anaDocs[0]!.id, width: 180, dataUrl: 'javascript:alert(1)' }).success).toBe(false);
      expect(explorerThumbnailSaveSchema.safeParse({ documentId: anaDocs[0]!.id, width: 180, dataUrl: png }).success).toBe(true);
      ctx.explorer.saveThumbnail(sqlite, { documentId: anaDocs[0]!.id, width: 180, dataUrl: png });
      expect(ctx.explorer.getThumbnails(sqlite, [anaDocs[0]!.id, anaDocs[1]!.id], 180)).toEqual({ [anaDocs[0]!.id]: png });
      expect(ctx.explorer.getThumbnails(sqlite, [anaDocs[0]!.id], 320)).toEqual({});
      // Se o original mudar (SHA diferente), a miniatura antiga deixa de valer.
      sqlite.prepare('UPDATE documents SET sha256 = ? WHERE id = ?').run('f'.repeat(64), anaDocs[0]!.id);
      expect(ctx.explorer.getThumbnails(sqlite, [anaDocs[0]!.id], 180)).toEqual({});

      // --- Hábito: 3 comprovantes da Ana guardados em "Financeiro Ana" ----------------------------
      const pastaAna = ctx.explorer.createFolder(sqlite, ctx.userId, { name: 'Financeiro Ana', clientId: ana.id });
      const pastaGeral = ctx.explorer.createFolder(sqlite, ctx.userId, { name: 'Diversos' });
      const pastaBia = ctx.explorer.createFolder(sqlite, ctx.userId, { name: 'Financeiro Bia', clientId: bia.id });
      ctx.explorer.transferDocuments(sqlite, ctx.userId, {
        fromFolderId: null,
        toFolderId: pastaAna.id,
        documentIds: anaDocs.slice(0, 3).map((d) => d.id),
        mode: 'copy',
      });
      const sug = ctx.explorer.suggestFolders(sqlite, anaDocs[3]!.id);
      expect(sug[0]?.folderId).toBe(pastaAna.id);
      expect(sug[0]?.confidence).toBe('alta');
      expect(sug[0]?.reason).toMatch(/costuma guardar/);
      // Nunca sugere pasta de outro cliente; pasta geral sem hábito não aparece.
      expect(sug.some((s) => s.folderId === pastaBia.id)).toBe(false);
      expect(sug.some((s) => s.folderId === pastaGeral.id)).toBe(false);
      // O hábito da Ana não vira sugestão para a Bia.
      expect(ctx.explorer.suggestFolders(sqlite, biaDoc.id).some((s) => s.folderId === pastaAna.id)).toBe(false);
      // Documento já na pasta não recebe sugestão da própria pasta.
      expect(ctx.explorer.suggestFolders(sqlite, anaDocs[0]!.id).some((s) => s.folderId === pastaAna.id)).toBe(false);
    } finally {
      ctx.conn.close();
    }
  });

  it('memória de campos: escopo exato cliente+processo, sem CPF/CNPJ/RG/datas, sem vazamento', () => {
    const ctx = setup();
    const sqlite = ctx.conn.sqlite;
    try {
      const mem = new ReviewMemoryService();
      const c1 = ctx.clients.create(
        sqlite,
        ctx.userId,
        clientCreateSchema.parse({ personType: 'PF', fullName: 'Carla Sintética Memória', cpfCnpj: '52998224725', address: 'Rua F, 6' }),
      );
      expect(isRememberableReviewToken('processo.vara')).toBe(true);
      expect(isRememberableReviewToken('parte_contraria')).toBe(true);
      expect(isRememberableReviewToken('cliente.cpf')).toBe(false);
      expect(isRememberableReviewToken('cliente.cpf_cnpj')).toBe(false);
      expect(isRememberableReviewToken('cliente.rg')).toBe(false);
      expect(isRememberableReviewToken('data.atual')).toBe(false);

      const c2 = ctx.clients.create(
        sqlite,
        ctx.userId,
        clientCreateSchema.parse({ personType: 'PF', fullName: 'Davi Sintético Memória', cpfCnpj: '11144477735', address: 'Rua G, 7' }),
      );
      const procA = 'processo-sintetico-a';
      const procB = 'processo-sintetico-b';

      const saved = mem.remember(sqlite, c1.id, procA, {
        'processo.vara': '2ª Vara Cível Sintética',
        parte_contraria: 'Empresa Fictícia Ltda.',
        'cliente.cpf': '529.982.247-25',
        'cliente.rg': '1234567',
        'data.atual': '02/12/2026',
        vazio: '   ',
      });
      expect(saved).toBe(2);
      // Processo B do mesmo cliente, cliente sem processo e escopo geral.
      mem.remember(sqlite, c1.id, procB, { 'processo.vara': '5ª Vara do Trabalho Sintética' });
      expect(mem.remember(sqlite, c1.id, null, { 'processo.vara': 'Não deve ser lembrado', cidade: 'Imperatriz' })).toBe(1);
      mem.remember(sqlite, null, null, { cidade: 'São Luís' });

      expect(mem.get(sqlite, c1.id, procA)).toEqual({
        'processo.vara': '2ª Vara Cível Sintética',
        parte_contraria: 'Empresa Fictícia Ltda.',
      });
      // Processo distinto do mesmo cliente: nada herdado do processo A.
      expect(mem.get(sqlite, c1.id, procB)).toEqual({ 'processo.vara': '5ª Vara do Trabalho Sintética' });
      // Cliente sem processo: só o que foi digitado nesse escopo, sem campos processo.*.
      expect(mem.get(sqlite, c1.id, null)).toEqual({ cidade: 'Imperatriz' });
      // Outro cliente (com ou sem o mesmo id de processo) não vê nada da Carla nem do escopo geral.
      expect(mem.get(sqlite, c2.id, procA)).toEqual({});
      expect(mem.get(sqlite, c2.id, null)).toEqual({});
      expect(mem.get(sqlite, null, null)).toEqual({ cidade: 'São Luís' });
      // Nada de identificadores pessoais armazenado.
      const stored = sqlite.prepare('SELECT token FROM review_field_memory').all() as Array<{ token: string }>;
      expect(stored.map((r) => r.token).some((t) => /cpf|rg|data\./.test(t))).toBe(false);

      // Atualização mantém um único registro por (cliente, processo, campo).
      mem.remember(sqlite, c1.id, procA, { 'processo.vara': '3ª Vara Cível Sintética' });
      expect(mem.get(sqlite, c1.id, procA)['processo.vara']).toBe('3ª Vara Cível Sintética');
      expect(mem.get(sqlite, c1.id, procB)['processo.vara']).toBe('5ª Vara do Trabalho Sintética');
      expect(
        reviewMemoryRememberSchema.safeParse({ clientId: c1.id, processId: procA, values: { x: 'a'.repeat(501) } }).success,
      ).toBe(false);
      expect(reviewMemoryRememberSchema.safeParse({ clientId: c1.id, values: { x: 'a' } }).success).toBe(false);
      expect(mem.forget(sqlite, c1.id, procA)).toBe(2);
      expect(mem.get(sqlite, c1.id, procB)).toEqual({ 'processo.vara': '5ª Vara do Trabalho Sintética' });
    } finally {
      ctx.conn.close();
    }
  });
});
