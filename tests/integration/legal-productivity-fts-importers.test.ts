import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Document, Packer, Paragraph, TextRun } from 'docx';
import { afterEach, describe, expect, it } from 'vitest';
import type { DatabaseConnection } from '@database/connection';
import { buildXlsxBuffer } from '@core/spreadsheets/xlsxLite';
import { AppointmentsService } from '@modules/appointmentsService';
import { CasesService } from '@modules/casesService';
import { ClientsService } from '@modules/clientsService';
import { CommunicationsService } from '@modules/communicationsService';
import { ImportersService } from '@modules/importersService';
import { ProcessesService } from '@modules/processesService';
import { SearchService } from '@modules/searchService';
import { TemplatesService } from '@modules/templatesService';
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
        // fallback silencioso se handle SQLCipher ainda estiver fechando
      }
    }
  }
});

async function createSyntheticDocxFile(targetPath: string, text: string): Promise<void> {
  const doc = new Document({
    sections: [
      {
        children: [
          new Paragraph({
            children: [new TextRun({ text })],
          }),
        ],
      },
    ],
  });
  const buf = await Packer.toBuffer(doc);
  fs.writeFileSync(targetPath, buf);
}

describe('Integração Fase 6: Atendimentos, Modelos DOCX/PDF, Busca FTS5, Comunicação e Importadores', () => {
  it('executa fluxo completo da Fase 6 com zero dados reais, RBAC, Undo e trilha de auditoria íntegra', async () => {
    const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jurisflow-phase6-'));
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
      appVersion: '0.6.0-test',
      getConnection: () => conn,
      setConnection: (c) => {
        conn = c;
      },
    });
    cleanups.push(() => authService.lock());

    authService.completeOnboarding({
      lawyerName: 'Dr. Sintético Fase 6',
      oabNumber: '98765',
      oabUf: 'MA',
      officeName: 'Escritório Sintético Fase 6',
      cpfCnpj: '',
      phone: '(98) 3200-0000',
      whatsapp: '(98) 98888-0000',
      email: 'contato@sintetico.test',
      address: 'Rua Fictícia, 100, São Luís - MA',
      docHeaderText: '',
      docFooterText: '',
      timezone: 'America/Sao_Paulo',
      clientCodeFormat: 'CLI-0001',
      vaultRootPath,
      backupRootPath: path.join(baseDir, 'backups'),
      allowCloudSyncOverride: false,
      activeAreaCodes: ['previdenciario', 'consumidor', 'civel'],
      masterPassword: 'SenhaFase6#2026',
      enableDpapiQuickUnlock: false,
      recoveryKey: generateRecoveryKey(),
      recoveryKeyConfirmed: true,
      theme: 'system',
      inactivityMinutes: 15,
    });

    const officeService = new OfficeService(configStore, audit);
    const clientsService = new ClientsService(audit);
    const casesService = new CasesService(audit);
    const processesService = new ProcessesService(audit);
    const vaultService = new VaultService();
    const appointmentsService = new AppointmentsService(vaultService, audit);
    const templatesService = new TemplatesService(vaultService, audit);
    const searchService = new SearchService();
    const communicationsService = new CommunicationsService(audit);
    const importersService = new ImportersService(clientsService, audit);

    const userId = session.getUser()!.id;
    const sqlite = conn!.sqlite;
    const dek = session.getDekCopy()!;
    cleanups.push(() => dek.fill(0));

    // 1. Verificar seed de 14 modelos + 4 blocos reutilizáveis
    const seededTemplates = templatesService.listTemplates(sqlite, { kind: 'template' });
    const seededSnippets = templatesService.listTemplates(sqlite, { kind: 'snippet' });
    expect(seededTemplates.length).toBeGreaterThanOrEqual(14);
    expect(seededSnippets.length).toBeGreaterThanOrEqual(4);

    // 2. Criar cliente, caso e processo sintéticos
    const areas = officeService.listLegalAreas(sqlite);
    const prevArea = areas.find((a) => a.code === 'previdenciario')!;
    const antonio = clientsService.create(sqlite, userId, {
      personType: 'PF',
      fullName: 'Antônio Duailibe',
      socialName: '',
      cpfCnpj: '11144477735',
      rg: '123456-SSP',
      rgIssuer: 'SSP/MA',
      birthDate: '1965-05-10',
      nationality: 'Brasileira',
      maritalStatus: 'Casado',
      profession: 'Aposentado',
      address: 'Av. Exemplo, 42, São Luís - MA',
      cep: '65000-000',
      legalRepresentative: '',
      leadSource: 'Teste',
      firstAttendanceAt: '2026-11-30',
      status: 'active',
      notes: 'Cliente sintético previdenciário',
      contacts: [
        { contactType: 'whatsapp', value: '(98) 99999-1111', label: 'WhatsApp', isPrimary: true },
      ],
    });

    const { caseItem: antonioCase } = casesService.create(sqlite, userId, {
      clientId: antonio.id,
      legalAreaId: prevArea.id,
      title: 'Aposentadoria por Idade Urbana',
      demandType: 'previdenciario',
      factsSummary: 'Requerente completou idade mínima e carência contributiva no RGPS.',
      clientGoal: 'Concessão de aposentadoria desde a DER.',
      preliminaryBasis: 'Lei 8.213/1991',
      existingEvidence: 'CNIS e CTPS',
      missingEvidence: '',
      strategy: 'Protocolo administrativo e ação revisional se necessário',
      risks: 'Baixo',
      estimatedValueCents: 450000,
      stage: 'new_attendance',
      priority: 'high',
      nextAction: 'Emitir procuração e requerimento',
      parties: [
        { roleInCase: 'adverse', name: 'Instituto Nacional do Seguro Social — INSS', cpfCnpj: '', notes: '' },
      ],
      createKanbanCard: false,
    });

    const proc = processesService.create(sqlite, userId, {
      caseId: antonioCase.id,
      processKind: 'judicial',
      cnjNumber: '0001234-56.2026.8.10.0001',
      adminNumber: '',
      courtOrOrgan: 'TRF1 / SJMA',
      comarca: 'São Luís',
      varaOrUnit: '1ª Vara Federal Previdenciária',
      instance: '1º Grau',
      legalClass: 'Procedimento Comum Cível',
      subject: 'Benefício Previdenciário',
      partiesSummary: 'Antônio Duailibe x INSS',
      lawyersSummary: 'Dr. Sintético Fase 6',
      causeValueCents: 450000,
      filedAt: null,
      status: 'awaiting_filing',
      nextAction: 'Protocolar inicial',
      officialUrl: '',
    });

    // 3. F6-01 Atendimentos + Agenda + Áudio Opt-in com Consentimento
    const appointment = appointmentsService.create(sqlite, userId, {
      clientId: antonio.id,
      caseId: antonioCase.id,
      legalAreaId: prevArea.id,
      title: 'Atendimento Inicial — Aposentadoria',
      channel: 'presencial',
      attendanceAt: '2026-11-30T10:00',
      summary: 'Cliente trouxe CTPS original e senha Meu INSS.',
      factsText: 'Trabalhou de 1995 a 2025 com vínculos urbanos registrados.',
      clientGoal: 'Protocolo administrativo do benefício previdenciário.',
      pendingDocuments: ['Extrato CNIS atualizado', 'Comprovante de residência recente'],
      nextSteps: 'Conferir vínculos e agendar retorno',
      nextAttendanceAt: '2026-12-07T14:30',
      status: 'realizado',
    });

    expect(appointment.calendarEventId).toBeTruthy();
    const calRow = sqlite
      .prepare('SELECT id, event_kind FROM calendar_events WHERE id = ?')
      .get(appointment.calendarEventId!) as { id: string; event_kind: string } | undefined;
    expect(calRow?.event_kind).toBe('appointment_followup');

    // Rejeitar áudio sem consentimento expresso
    const fakeWav = Buffer.from('RIFF\x24\x00\x00\x00WAVEfmt \x10\x00\x00\x00', 'latin1');
    expect(() =>
      appointmentsService.attachOptInAudio(sqlite, vaultRootPath, dek, userId, {
        appointmentId: appointment.id,
        audioBase64: fakeWav.toString('base64'),
        originalName: 'entrevista.wav',
        consentConfirmed: false,
        consentText: 'Texto ignorado pois flag é falsa',
      }),
    ).toThrow();

    // Aceitar áudio com consentimento expresso + criptografia no cofre
    const withAudio = appointmentsService.attachOptInAudio(sqlite, vaultRootPath, dek, userId, {
      appointmentId: appointment.id,
      audioBase64: fakeWav.toString('base64'),
      originalName: 'entrevista.wav',
      consentConfirmed: true,
      consentText: 'Cliente Antônio autorizou expressamente a gravação local para registro do atendimento.',
      transcript: 'Relato sobre benefício previdenciário e carência urbana.',
    });
    expect(withAudio.audioConsentRecorded).toBe(true);
    expect(withAudio.audioDocumentId).toBeTruthy();

    // 4. F6-02 / F6-03 Importar modelo .docx, sinalizar campo faltante, verificar consistência e gerar .docx/.pdf
    const sampleDocxPath = path.join(baseDir, 'modelo_procuracao_custom.docx');
    await createSyntheticDocxFile(
      sampleDocxPath,
      'PROCURACAO ESPECIAL: Outorgante {{client_name}}, CPF {{client_cpf_cnpj}}, processo {{process_number}}, observacao extra {{missing_custom_field}}.',
    );

    const importedTpl = await templatesService.importDocxTemplate(
      sqlite,
      vaultRootPath,
      dek,
      userId,
      {
        filePath: sampleDocxPath,
        name: 'Procuração Custom DOCX',
        category: 'procuracao',
      },
    );
    expect(importedTpl.variables).toContain('missing_custom_field');

    const exportDocxPath = path.join(baseDir, 'saida', 'procuracao_antonio.docx');
    const generatedDocx = await templatesService.generateDocument(
      sqlite,
      vaultRootPath,
      dek,
      userId,
      {
        templateId: importedTpl.id,
        clientId: antonio.id,
        caseId: antonioCase.id,
        processId: proc.id,
        outputFormat: 'docx',
        exportToPath: exportDocxPath,
      },
    );

    expect(generatedDocx.missingFields).toEqual(['missing_custom_field']);
    expect(generatedDocx.renderedPreview).toContain('[CAMPO FALTANTE: missing_custom_field]');
    expect(fs.readFileSync(exportDocxPath).subarray(0, 2).toString('latin1')).toBe('PK');

    const generatedPdf = await templatesService.generateDocument(
      sqlite,
      vaultRootPath,
      dek,
      userId,
      {
        templateId: 'tpl-sys-01',
        clientId: antonio.id,
        caseId: antonioCase.id,
        processId: proc.id,
        outputFormat: 'pdf',
      },
    );
    const pdfDocRow = sqlite
      .prepare('SELECT vault_original_relpath FROM documents WHERE id = ?')
      .get(generatedPdf.documentId!) as { vault_original_relpath: string };
    const decryptedPdf = vaultService.readDecrypted(
      vaultRootPath,
      dek,
      pdfDocRow.vault_original_relpath,
    );
    expect(decryptedPdf.subarray(0, 5).toString('latin1')).toBe('%PDF-');

    const consistencyWarnings = templatesService.checkConsistency(sqlite, {
      bodyText: 'Petição citando processo incorreto 9999999-88.2026.8.10.0001 sem nome.',
      clientId: antonio.id,
      processId: proc.id,
    });
    expect(consistencyWarnings.some((w) => w.code === 'PROCESS_NUMBER_MISMATCH')).toBe(true);

    // 5. F6-04 Busca Global FTS5 sobre OCR + acentuação + filtro RBAC
    const ocrDocId = crypto.randomUUID();
    const nowIso = new Date().toISOString();
    const syntheticOcrBuffer = Buffer.from('Documento de texto OCR simulado');
    const ocrRelPath = vaultService.storeOriginal(
      vaultRootPath,
      dek,
      syntheticOcrBuffer,
      ocrDocId,
      'ocr-sha-sintetico-' + ocrDocId,
    );
    sqlite
      .prepare(
        `INSERT INTO documents (
          id, import_batch_id, original_filename, mime_type, extension, byte_size, sha256,
          vault_original_relpath, is_encrypted, has_digital_signature, has_searchable_text,
          page_count, status, created_at, updated_at, deleted_at
        ) VALUES (?, NULL, 'cnis_antonio.txt', 'text/plain', '.txt', ?, ?, ?, 1, 0, 1, 1, 'stored', ?, ?, NULL)`,
      )
      .run(ocrDocId, syntheticOcrBuffer.length, `sha-${ocrDocId}`, ocrRelPath, nowIso, nowIso);
    sqlite
      .prepare(
        `INSERT INTO ocr_results (
          id, document_id, engine, language, full_text, pages_json, avg_confidence, processing_ms, created_at
        ) VALUES (?, ?, 'tesseract', 'por', ?, '[]', 96, 120, ?)`,
      )
      .run(
        crypto.randomUUID(),
        ocrDocId,
        'Extrato CNIS com requerimento de Benefício Previdenciário especial e contribuição urbana.',
        nowIso,
      );

    const indexedTotal = searchService.rebuildIndex(sqlite);
    expect(indexedTotal).toBeGreaterThan(0);

    // Busca sem acento ("beneficio" -> "Benefício Previdenciário")
    const adminHits = searchService.search(sqlite, 'admin', { query: 'beneficio' });
    expect(adminHits.some((h) => h.entityType === 'document' && h.entityId === ocrDocId)).toBe(
      true,
    );

    // RBAC: perfil financeiro não tem permissão documents:read
    const financeHits = searchService.search(sqlite, 'finance', { query: 'beneficio' });
    expect(financeHits.some((h) => h.entityType === 'document')).toBe(false);

    // 6. F6-05 Comunicação assistida (WhatsApp wa.me sem automação clandestina)
    const commPrepared = communicationsService.prepare(sqlite, userId, {
      clientId: antonio.id,
      caseId: antonioCase.id,
      channel: 'whatsapp',
      templateCode: 'docs_solicitacao',
      messageBody: 'Olá Antônio, confirme o envio do extrato CNIS.',
    });
    expect(commPrepared.status).toBe('rascunho');
    expect(commPrepared.externalUrl.startsWith('https://wa.me/5598999991111?text=')).toBe(true);

    const commConfirmed = communicationsService.markStatus(sqlite, userId, {
      id: commPrepared.id,
      status: 'enviado_confirmado',
    });
    expect(commConfirmed.status).toBe('enviado_confirmado');
    expect(commConfirmed.sentAt).toBeTruthy();

    // 7. F6-06 Importador Trello com Deduplicação + Undo Transacional
    const trelloPayload = JSON.stringify({
      name: 'Quadro Previdenciário Externo',
      lists: [
        { id: 'tl1', name: 'Para Protocolar', closed: false, pos: 1 },
        { id: 'tl2', name: 'Em Análise', closed: false, pos: 2 },
      ],
      labels: [{ id: 'lb-prev', name: 'INSS', color: 'green' }],
      cards: [
        {
          id: 'tc1',
          idList: 'tl1',
          name: 'Maria Sintética — BPC',
          desc: 'Revisar laudos',
          closed: false,
          idLabels: ['lb-prev'],
        },
        {
          id: 'tc2',
          idList: 'tl2',
          name: 'João Fictício — Auxílio',
          desc: 'Aguardar perícia',
          closed: false,
        },
      ],
    });

    const trelloBatch = importersService.importTrello(sqlite, userId, {
      rawContent: trelloPayload,
      fileName: 'quadro_trello.json',
      sourceFormat: 'trello_json',
    });
    expect(trelloBatch.importedCount).toBe(2);
    expect(trelloBatch.boardId).toBeTruthy();

    // Reimportar no mesmo quadro deve deduplicar os 2 cartões
    const dupBatch = importersService.importTrello(sqlite, userId, {
      rawContent: trelloPayload,
      fileName: 'quadro_trello.json',
      sourceFormat: 'trello_json',
      targetBoardId: trelloBatch.boardId,
    });
    expect(dupBatch.importedCount).toBe(0);
    expect(dupBatch.skippedCount).toBe(2);

    // Desfazer o primeiro lote remove os cartões e quadro criado
    const undoneTrello = importersService.undoImportBatch(sqlite, userId, trelloBatch.id);
    expect(undoneTrello.status).toBe('undone');
    const activeImportedCards = sqlite
      .prepare('SELECT COUNT(*) AS total FROM cards WHERE board_id = ? AND deleted_at IS NULL')
      .get(trelloBatch.boardId!) as { total: number };
    expect(activeImportedCards.total).toBe(0);

    // 8. F6-06 Importador de Clientes CSV e XLSX + Undo
    const csvContent = 'Nome Completo;CPF;WhatsApp\nVanessa Lima;52998224725;(98) 98888-2222';
    const csvPreview = importersService.previewClients({
      rawBase64: Buffer.from(csvContent, 'utf8').toString('base64'),
      fileName: 'clientes.csv',
      sourceFormat: 'csv',
    });
    expect(csvPreview.totalRows).toBe(1);

    const csvBatch = importersService.importClients(sqlite, userId, {
      rawBase64: Buffer.from(csvContent, 'utf8').toString('base64'),
      fileName: 'clientes.csv',
      sourceFormat: 'csv',
    });
    expect(csvBatch.importedCount).toBe(1);

    const xlsxBuf = buildXlsxBuffer(
      'Clientes',
      ['Nome Completo', 'CPF', 'E-mail'],
      [
        // Vanessa duplicada (mesmo CPF) deve ser ignorada; Lucas sintético (CPF válido sintético) importado
        ['Vanessa Lima', '52998224725', 'vanessa@sintetico.test'],
        ['Lucas Fictício', '16899535009', 'lucas@sintetico.test'],
      ],
    );
    const xlsxBatch = importersService.importClients(sqlite, userId, {
      rawBase64: xlsxBuf.toString('base64'),
      fileName: 'clientes.xlsx',
      sourceFormat: 'xlsx',
    });
    expect(xlsxBatch.importedCount).toBe(1);
    expect(xlsxBatch.skippedCount).toBe(1);

    // Desfazer lote XLSX e verificar soft-delete de Lucas Fictício
    importersService.undoImportBatch(sqlite, userId, xlsxBatch.id);
    const lucasRow = sqlite
      .prepare("SELECT deleted_at FROM clients WHERE full_name = 'Lucas Fictício'")
      .get() as { deleted_at: string | null } | undefined;
    expect(lucasRow?.deleted_at).toBeTruthy();

    // 9. Verificar integridade da cadeia de auditoria
    expect(audit.verifyChain(sqlite).valid).toBe(true);
  });
});
