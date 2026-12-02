import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type Database from 'better-sqlite3-multiple-ciphers';
import fontkit from '@pdf-lib/fontkit';
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import sharp from 'sharp';
import {
  buildClientSummaryMessage,
  formatDateBr,
  translateMovementToPlainLanguage,
  translateProcessStatus,
  type PlainMovementCategory,
  type TranslatedMovement,
} from '@core/legal/plainLanguageTranslator';
import { sha256Hex } from '@security/crypto';
import { sanitizeWindowsFilename } from '@security/pathGuard';
import type { AuditService } from '@services/auditService';
import type { OfficeService } from '@services/officeService';
import type { VaultService } from '@services/vaultService';
import type { ClientReportGenerateInput, ClientReportResultDto } from '@shared/schemas/legal';
import type { CommunicationRecordDto } from '@shared/schemas/productivity';
import type { CommunicationsService } from './communicationsService';
import type { ProcessesService } from './processesService';

interface EmbeddedFonts {
  regular: PDFFont;
  bold: PDFFont;
  usingCustomTrueType: boolean;
}

async function embedReportFonts(pdfDoc: PDFDocument): Promise<EmbeddedFonts> {
  const pairs: Array<[string, string]> = [
    ['C:\\Windows\\Fonts\\arial.ttf', 'C:\\Windows\\Fonts\\arialbd.ttf'],
    ['C:\\Windows\\Fonts\\segoeui.ttf', 'C:\\Windows\\Fonts\\segoeuib.ttf'],
  ];

  for (const [regPath, boldPath] of pairs) {
    if (fs.existsSync(regPath)) {
      try {
        pdfDoc.registerFontkit(fontkit);
        const regular = await pdfDoc.embedFont(fs.readFileSync(regPath), { features: { liga: false } });
        const bold = fs.existsSync(boldPath)
          ? await pdfDoc.embedFont(fs.readFileSync(boldPath), { features: { liga: false } })
          : regular;
        return { regular, bold, usingCustomTrueType: true };
      } catch {
        // Fallback para fonte padrão caso falhe leitura TTF
      }
    }
  }

  return {
    regular: await pdfDoc.embedFont(StandardFonts.Helvetica),
    bold: await pdfDoc.embedFont(StandardFonts.HelveticaBold),
    usingCustomTrueType: false,
  };
}

function pdfText(text: string, usingCustomTrueType: boolean): string {
  const singleLine = text.replace(/[\r\n\t]+/g, ' ').trim();
  if (usingCustomTrueType) return singleLine;
  return singleLine.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

function wrapTextLines(
  text: string,
  font: PDFFont,
  fontSize: number,
  maxWidth: number,
  usingCustomTrueType: boolean,
): string[] {
  const safe = pdfText(text, usingCustomTrueType);
  if (!safe) return [];
  const words = safe.split(/\s+/);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (font.widthOfTextAtSize(candidate, fontSize) <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      if (font.widthOfTextAtSize(word, fontSize) <= maxWidth) {
        current = word;
      } else {
        // Quebra palavra muito longa (ex.: protocolo contínuo)
        let chunk = '';
        for (const ch of word) {
          if (font.widthOfTextAtSize(chunk + ch, fontSize) > maxWidth && chunk) {
            lines.push(chunk);
            chunk = ch;
          } else {
            chunk += ch;
          }
        }
        current = chunk;
      }
    }
  }
  if (current) lines.push(current);
  return lines;
}

const CATEGORY_COLORS: Record<PlainMovementCategory, [number, number, number]> = {
  milestone: [0.086, 0.545, 0.463], // #168B76
  analysis: [0.706, 0.325, 0.035], // #B45309
  action: [0.145, 0.388, 0.922], // #2563EB
  document: [0.31, 0.275, 0.898], // #4F46E5
  info: [0.392, 0.455, 0.545], // #64748B
};

export class ClientReportService {
  private readonly processes: ProcessesService;
  private readonly office: OfficeService;
  private readonly vault: VaultService;
  private readonly communications: CommunicationsService;
  private readonly audit: AuditService;

  public constructor(
    processes: ProcessesService,
    office: OfficeService,
    vault: VaultService,
    communications: CommunicationsService,
    audit: AuditService,
  ) {
    this.processes = processes;
    this.office = office;
    this.vault = vault;
    this.communications = communications;
    this.audit = audit;
  }

  public async generateClientReport(
    sqlite: Database.Database,
    dek: Buffer,
    vaultRootPath: string,
    userId: string,
    input: ClientReportGenerateInput,
  ): Promise<ClientReportResultDto> {
    const proc = this.processes.getById(sqlite, input.processId);
    const office = this.office.getOfficeSettings(sqlite);

    const caseRow = sqlite
      .prepare('SELECT legal_area_id FROM legal_cases WHERE id = ?')
      .get(proc.caseId) as { legal_area_id: string } | undefined;

    const maxMovements = input.maxMovements ?? 12;
    const includeUpcomingHearings = input.includeUpcomingHearings ?? true;
    const includeTechnicalReference = input.includeTechnicalReference ?? true;
    const customNote = (input.customNote ?? '').trim();
    const saveToVault = input.saveToVault ?? true;

    const statusInfo = translateProcessStatus(proc.status);
    const translatedMovements: TranslatedMovement[] = proc.movements
      .slice(0, maxMovements)
      .map((m) => ({
        movementDate: m.movementDate,
        ...translateMovementToPlainLanguage(m.title, m.description),
      }));

    const todayIso = new Date().toISOString().slice(0, 10);
    const upcomingHearings = includeUpcomingHearings
      ? (sqlite
          .prepare(
            `SELECT title, hearing_type, scheduled_at, location_or_link, modality
             FROM hearings
             WHERE (process_id = ? OR case_id = ?)
               AND deleted_at IS NULL
               AND status = 'scheduled'
               AND substr(scheduled_at, 1, 10) >= ?
             ORDER BY scheduled_at ASC
             LIMIT 5`,
          )
          .all(proc.id, proc.caseId, todayIso) as Array<{
          title: string;
          hearing_type: string;
          scheduled_at: string;
          location_or_link: string;
          modality: string;
        }>)
      : [];

    const lawyerDisplay = office.oabNumber
      ? `${office.lawyerName} • OAB/${office.oabUf} ${office.oabNumber}`
      : office.lawyerName;
    const processNumberDisplay =
      proc.cnjNumber || proc.adminNumber || 'Em fase de preparação / protocolo';

    const pdfBuffer = await this.renderVisualPdf({
      officeName: office.officeName,
      lawyerDisplay,
      officePhone: office.whatsapp || office.phone,
      officeEmail: office.email,
      logoPath: office.logoPath,
      clientName: proc.clientName,
      caseTitle: proc.caseTitle,
      legalAreaName: proc.legalAreaName,
      processNumber: processNumberDisplay,
      courtOrOrgan: [proc.courtOrOrgan, proc.comarca, proc.varaOrUnit].filter(Boolean).join(' • '),
      filedAt: proc.filedAt,
      statusInfo,
      nextAction: proc.nextAction,
      upcomingHearings,
      customNote,
      translatedMovements,
      includeTechnicalReference,
    });

    const loadedCheck = await PDFDocument.load(pdfBuffer);
    const pageCount = loadedCheck.getPageCount();
    const dateStamp = new Date().toISOString().slice(0, 10);
    const filename = sanitizeWindowsFilename(
      `Relatorio Andamento - ${proc.clientName} - ${dateStamp}.pdf`,
      120,
    );
    const hash = sha256Hex(pdfBuffer);

    let documentId: string | null = null;
    let relPath: string | null = null;
    if (saveToVault) {
      documentId = crypto.randomUUID();
      relPath = this.vault.storeOriginal(vaultRootPath, dek, pdfBuffer, documentId, hash);
    }

    let exportedPath: string | null = null;
    if (input.exportTargetPath?.trim()) {
      const target = path.resolve(input.exportTargetPath.trim());
      fs.mkdirSync(path.dirname(target), { recursive: true });
      const tmp = `${target}.${process.pid}.tmp`;
      fs.writeFileSync(tmp, pdfBuffer);
      fs.renameSync(tmp, target);
      exportedPath = target;
    }

    const firstHearing = upcomingHearings[0]
      ? {
          title: upcomingHearings[0].title,
          scheduledAt: upcomingHearings[0].scheduled_at,
          locationOrLink: upcomingHearings[0].location_or_link,
          modality: upcomingHearings[0].modality,
        }
      : null;

    const plainSummaryText = buildClientSummaryMessage({
      clientName: proc.clientName,
      processNumber: processNumberDisplay,
      caseTitle: proc.caseTitle,
      courtOrOrgan: proc.courtOrOrgan || proc.legalAreaName,
      statusInfo,
      recentMovements: translatedMovements,
      nextAction: proc.nextAction,
      nextHearing: firstHearing,
      customNote,
      officeName: office.officeName,
      lawyerDisplay,
    });

    let communication: CommunicationRecordDto | null = null;

    const persistTx = sqlite.transaction(() => {
      const now = new Date().toISOString();

      if (saveToVault && documentId && relPath) {
        sqlite
          .prepare(
            `INSERT INTO documents (
              id, original_filename, mime_type, extension, byte_size, sha256,
              vault_original_relpath, is_encrypted, has_digital_signature, has_searchable_text,
              page_count, status, created_at, updated_at
            ) VALUES (?, ?, 'application/pdf', '.pdf', ?, ?, ?, 1, 0, 1, ?, 'approved', ?, ?)`,
          )
          .run(documentId, filename, pdfBuffer.length, hash, relPath, pageCount, now, now);

        sqlite
          .prepare(
            `INSERT INTO document_versions (
              id, document_id, version_number, version_kind, vault_relpath, sha256,
              byte_size, preserves_signature, notes, created_by, created_at
            ) VALUES (?, ?, 1, 'client_progress_report', ?, ?, ?, 1, ?, ?, ?)`,
          )
          .run(
            crypto.randomUUID(),
            documentId,
            relPath,
            hash,
            pdfBuffer.length,
            `Relatório de andamento em linguagem simples (${translatedMovements.length} movimentação(ões)).`,
            userId,
            now,
          );

        sqlite
          .prepare(
            `INSERT INTO document_links (
              id, document_id, client_id, case_id, legal_area_id, subfolder_code,
              standardized_name, is_primary, linked_by, created_at
            ) VALUES (?, ?, ?, ?, ?, '10', ?, 1, ?, ?)`,
          )
          .run(
            crypto.randomUUID(),
            documentId,
            proc.clientId,
            proc.caseId,
            caseRow?.legal_area_id ?? null,
            filename,
            userId,
            now,
          );
      }

      if (input.prepareCommunicationChannel) {
        communication = this.communications.prepare(sqlite, userId, {
          clientId: proc.clientId,
          caseId: proc.caseId,
          channel: input.prepareCommunicationChannel,
          templateCode: 'relatorio_andamento_cliente',
          subject: `Atualização do seu processo — ${proc.caseTitle}`,
          messageBody: plainSummaryText,
        });
      }

      this.audit.append(sqlite, {
        userId,
        action: 'process.client_report_generated',
        entityType: 'processes',
        entityId: proc.id,
        summary: {
          clientId: proc.clientId,
          caseId: proc.caseId,
          documentId,
          exportedPath,
          translatedMovementsCount: translatedMovements.length,
          prepareCommunicationChannel: input.prepareCommunicationChannel ?? null,
        },
      });
    });

    persistTx();

    return {
      processId: proc.id,
      clientId: proc.clientId,
      caseId: proc.caseId,
      filename,
      byteSize: pdfBuffer.length,
      pageCount,
      documentId,
      exportedPath,
      plainSummaryText,
      translatedMovementsCount: translatedMovements.length,
      upcomingHearingsCount: upcomingHearings.length,
      communication,
    };
  }

  private async renderVisualPdf(data: {
    officeName: string;
    lawyerDisplay: string;
    officePhone: string;
    officeEmail: string;
    logoPath: string | null;
    clientName: string;
    caseTitle: string;
    legalAreaName: string;
    processNumber: string;
    courtOrOrgan: string;
    filedAt: string | null;
    statusInfo: ReturnType<typeof translateProcessStatus>;
    nextAction: string;
    upcomingHearings: Array<{
      title: string;
      hearing_type: string;
      scheduled_at: string;
      location_or_link: string;
      modality: string;
    }>;
    customNote: string;
    translatedMovements: TranslatedMovement[];
    includeTechnicalReference: boolean;
  }): Promise<Buffer> {
    const pdfDoc = await PDFDocument.create();
    const { regular, bold, usingCustomTrueType } = await embedReportFonts(pdfDoc);
    const pageW = 595.28;
    const pageH = 841.89;
    const marginX = 44;
    const contentW = pageW - marginX * 2;

    const navy = rgb(0.078, 0.149, 0.239); // #14263D
    const gold = rgb(0.839, 0.706, 0.478); // #D6B47A
    const textPrimary = rgb(0.11, 0.15, 0.22);
    const textMuted = rgb(0.38, 0.44, 0.52);
    const cardBg = rgb(0.955, 0.965, 0.98);
    const borderSoft = rgb(0.85, 0.88, 0.92);

    let embeddedLogo: Awaited<ReturnType<PDFDocument['embedPng']>> | null = null;
    if (data.logoPath && fs.existsSync(data.logoPath)) {
      try {
        const logoPng = await sharp(data.logoPath)
          .resize({ width: 96, height: 48, fit: 'inside', withoutEnlargement: true })
          .png()
          .toBuffer();
        embeddedLogo = await pdfDoc.embedPng(logoPng);
      } catch {
        embeddedLogo = null;
      }
    }

    let page: PDFPage = pdfDoc.addPage([pageW, pageH]);
    let y = pageH;

    const drawContinuationHeader = () => {
      page.drawRectangle({ x: 0, y: pageH - 46, width: pageW, height: 46, color: navy });
      page.drawRectangle({ x: 0, y: pageH - 49, width: pageW, height: 3, color: gold });
      page.drawText(
        pdfText(
          `${data.officeName}  •  Relatório de Andamento (${data.clientName})`,
          usingCustomTrueType,
        ),
        { x: marginX, y: pageH - 28, size: 10, font: bold, color: rgb(1, 1, 1) },
      );
      y = pageH - 72;
    };

    const ensureSpace = (neededHeight: number) => {
      if (y - neededHeight < 64) {
        page = pdfDoc.addPage([pageW, pageH]);
        drawContinuationHeader();
      }
    };

    // === 1. Cabeçalho principal ===
    const headerHeight = 96;
    page.drawRectangle({ x: 0, y: pageH - headerHeight, width: pageW, height: headerHeight, color: navy });
    page.drawRectangle({ x: 0, y: pageH - headerHeight - 3, width: pageW, height: 3, color: gold });

    let titleX = marginX;
    if (embeddedLogo) {
      const scaled = embeddedLogo.scale(1);
      const scale = Math.min(82 / scaled.width, 42 / scaled.height);
      const drawW = scaled.width * scale;
      const drawH = scaled.height * scale;
      page.drawRectangle({
        x: marginX,
        y: pageH - headerHeight + 24,
        width: drawW + 10,
        height: drawH + 10,
        color: rgb(1, 1, 1),
      });
      page.drawImage(embeddedLogo, {
        x: marginX + 5,
        y: pageH - headerHeight + 29,
        width: drawW,
        height: drawH,
      });
      titleX = marginX + drawW + 22;
    }

    page.drawText(pdfText(data.officeName, usingCustomTrueType), {
      x: titleX,
      y: pageH - 34,
      size: 13,
      font: bold,
      color: gold,
    });
    page.drawText(pdfText(data.lawyerDisplay, usingCustomTrueType), {
      x: titleX,
      y: pageH - 50,
      size: 9.5,
      font: regular,
      color: rgb(0.92, 0.94, 0.97),
    });
    page.drawText(pdfText('Relatório de Andamento do Seu Processo', usingCustomTrueType), {
      x: titleX,
      y: pageH - 74,
      size: 15,
      font: bold,
      color: rgb(1, 1, 1),
    });

    const todayStr = `Emitido em ${new Date().toLocaleDateString('pt-BR')}`;
    const todayW = regular.widthOfTextAtSize(pdfText(todayStr, usingCustomTrueType), 8.5);
    page.drawText(pdfText(todayStr, usingCustomTrueType), {
      x: pageW - marginX - todayW,
      y: pageH - 34,
      size: 8.5,
      font: regular,
      color: rgb(0.85, 0.88, 0.93),
    });

    y = pageH - headerHeight - 24;

    // === 2. Cartão de Boas-vindas & Dados do Processo ===
    const statusDescLines = wrapTextLines(
      data.statusInfo.description,
      regular,
      9.5,
      contentW - 28,
      usingCustomTrueType,
    );
    const caseTitleLines = wrapTextLines(
      `${data.caseTitle} (${data.legalAreaName})`,
      bold,
      10.5,
      contentW - 28,
      usingCustomTrueType,
    );
    const cardHeight = 104 + statusDescLines.length * 13 + Math.max(0, caseTitleLines.length - 1) * 14;

    page.drawRectangle({
      x: marginX,
      y: y - cardHeight,
      width: contentW,
      height: cardHeight,
      color: cardBg,
      borderColor: borderSoft,
      borderWidth: 1,
    });

    let cy = y - 22;
    page.drawText(pdfText(`Olá, ${data.clientName}`, usingCustomTrueType), {
      x: marginX + 14,
      y: cy,
      size: 13,
      font: bold,
      color: navy,
    });
    cy -= 18;

    for (const line of caseTitleLines) {
      page.drawText(line, { x: marginX + 14, y: cy, size: 10.5, font: bold, color: textPrimary });
      cy -= 14;
    }

    page.drawText(
      pdfText(
        `Número do processo: ${data.processNumber}  •  Início: ${formatDateBr(data.filedAt)}`,
        usingCustomTrueType,
      ),
      { x: marginX + 14, y: cy, size: 9, font: regular, color: textMuted },
    );
    cy -= 14;

    if (data.courtOrOrgan) {
      const organLines = wrapTextLines(
        `Local de tramitação: ${data.courtOrOrgan}`,
        regular,
        9,
        contentW - 28,
        usingCustomTrueType,
      );
      page.drawText(organLines[0] ?? '', {
        x: marginX + 14,
        y: cy,
        size: 9,
        font: regular,
        color: textMuted,
      });
    }
    cy -= 20;

    // Badge de situação atual
    const statusLabelText = pdfText(
      `Situação atual: ${data.statusInfo.label}`,
      usingCustomTrueType,
    );
    const badgeColor =
      data.statusInfo.tone === 'success'
        ? rgb(0.086, 0.545, 0.463)
        : data.statusInfo.tone === 'warning'
          ? rgb(0.706, 0.325, 0.035)
          : rgb(0.145, 0.388, 0.922);
    const badgeW = Math.min(contentW - 28, bold.widthOfTextAtSize(statusLabelText, 9.5) + 18);
    page.drawRectangle({
      x: marginX + 14,
      y: cy - 5,
      width: badgeW,
      height: 18,
      color: badgeColor,
    });
    page.drawText(statusLabelText, {
      x: marginX + 23,
      y: cy,
      size: 9.5,
      font: bold,
      color: rgb(1, 1, 1),
    });
    cy -= 20;

    for (const line of statusDescLines) {
      page.drawText(line, { x: marginX + 14, y: cy, size: 9.5, font: regular, color: textPrimary });
      cy -= 13;
    }

    y -= cardHeight + 18;

    // === 3. Bloco "O que acontece agora?" ===
    const hasHighlights =
      Boolean(data.nextAction.trim()) ||
      data.upcomingHearings.length > 0 ||
      Boolean(data.customNote.trim());

    if (hasHighlights) {
      const highlightLines: Array<{ label: string; body: string }> = [];
      if (data.nextAction.trim()) {
        highlightLines.push({
          label: 'Próxima providência do escritório:',
          body: data.nextAction.trim(),
        });
      }
      for (const h of data.upcomingHearings) {
        const dt = h.scheduled_at.replace('T', ' ').slice(0, 16);
        const mod = h.modality === 'virtual' ? 'Online/Virtual' : 'Presencial';
        highlightLines.push({
          label: `Audiência agendada (${dt} — ${mod}):`,
          body: `${h.title}${h.location_or_link ? ` • Local/Link: ${h.location_or_link}` : ''}`,
        });
      }
      if (data.customNote.trim()) {
        highlightLines.push({
          label: 'Recado da sua advocacia:',
          body: data.customNote.trim(),
        });
      }

      const wrappedHighlights = highlightLines.map((item) => ({
        label: item.label,
        lines: wrapTextLines(item.body, regular, 9.5, contentW - 30, usingCustomTrueType),
      }));

      const boxHeight =
        34 +
        wrappedHighlights.reduce((acc, item) => acc + 14 + item.lines.length * 13 + 6, 0);

      ensureSpace(boxHeight + 12);
      page.drawRectangle({
        x: marginX,
        y: y - boxHeight,
        width: contentW,
        height: boxHeight,
        color: rgb(0.992, 0.976, 0.935),
        borderColor: gold,
        borderWidth: 1,
      });

      let hy = y - 20;
      page.drawText(pdfText('O que acontece agora', usingCustomTrueType), {
        x: marginX + 14,
        y: hy,
        size: 11,
        font: bold,
        color: navy,
      });
      hy -= 18;

      for (const item of wrappedHighlights) {
        page.drawText(pdfText(item.label, usingCustomTrueType), {
          x: marginX + 14,
          y: hy,
          size: 9.5,
          font: bold,
          color: textPrimary,
        });
        hy -= 13;
        for (const l of item.lines) {
          page.drawText(l, { x: marginX + 14, y: hy, size: 9.5, font: regular, color: textPrimary });
          hy -= 13;
        }
        hy -= 6;
      }

      y -= boxHeight + 18;
    }

    // === 4. Linha do Tempo em Linguagem Simples ===
    ensureSpace(48);
    page.drawText(
      pdfText('Linha do Tempo Explicada (do mais recente ao anterior)', usingCustomTrueType),
      { x: marginX, y, size: 11.5, font: bold, color: navy },
    );
    y -= 20;

    if (data.translatedMovements.length === 0) {
      page.drawText(
        pdfText(
          'Ainda não há movimentações oficiais lançadas neste processo. Assim que houver novidade, atualizaremos este relatório.',
          usingCustomTrueType,
        ),
        { x: marginX, y, size: 9.5, font: regular, color: textMuted },
      );
      y -= 24;
    } else {
      for (const mov of data.translatedMovements) {
        const explainLines = wrapTextLines(
          mov.plainExplanation,
          regular,
          9.5,
          contentW - 34,
          usingCustomTrueType,
        );
        const refLines = data.includeTechnicalReference
          ? wrapTextLines(
              `Registro oficial: ${mov.technicalReference}`,
              regular,
              8,
              contentW - 34,
              usingCustomTrueType,
            )
          : [];

        const itemHeight = 20 + explainLines.length * 13 + refLines.length * 11 + 14;
        ensureSpace(itemHeight);

        const dotColor = CATEGORY_COLORS[mov.category];
        const [cr, cg, cb] = dotColor;
        const axisX = marginX + 8;

        // Linha guia vertical discreta
        page.drawLine({
          start: { x: axisX, y: y - 4 },
          end: { x: axisX, y: y - itemHeight + 8 },
          thickness: 1.2,
          color: borderSoft,
        });

        // Marcador circular da etapa
        page.drawCircle({
          x: axisX,
          y: y + 3,
          size: 4.5,
          color: rgb(cr, cg, cb),
        });

        const textX = marginX + 24;
        const dateStr = formatDateBr(mov.movementDate);
        page.drawText(pdfText(dateStr, usingCustomTrueType), {
          x: textX,
          y,
          size: 8.5,
          font: bold,
          color: rgb(cr, cg, cb),
        });

        const dateWidth = bold.widthOfTextAtSize(pdfText(dateStr, usingCustomTrueType), 8.5);
        page.drawText(pdfText(`  •  ${mov.plainTitle}`, usingCustomTrueType), {
          x: textX + dateWidth,
          y,
          size: 10,
          font: bold,
          color: textPrimary,
        });

        let ty = y - 15;
        for (const l of explainLines) {
          page.drawText(l, { x: textX, y: ty, size: 9.5, font: regular, color: textPrimary });
          ty -= 13;
        }
        for (const rl of refLines) {
          page.drawText(rl, { x: textX, y: ty, size: 8, font: regular, color: textMuted });
          ty -= 11;
        }

        y -= itemHeight;
      }
    }

    // === 5. Rodapé com paginação em todas as páginas ===
    const pages = pdfDoc.getPages();
    const total = pages.length;
    const footerContact = [data.officePhone, data.officeEmail].filter(Boolean).join('  •  ');
    pages.forEach((pg, idx) => {
      pg.drawLine({
        start: { x: marginX, y: 36 },
        end: { x: pageW - marginX, y: 36 },
        thickness: 0.7,
        color: borderSoft,
      });
      pg.drawText(
        pdfText(
          footerContact
            ? `Dúvidas? Fale conosco: ${footerContact}`
            : `${data.officeName} — Documento informativo para acompanhamento do cliente`,
          usingCustomTrueType,
        ),
        { x: marginX, y: 22, size: 8, font: regular, color: textMuted },
      );
      const pLabel = pdfText(`Página ${idx + 1} de ${total}`, usingCustomTrueType);
      const pw = regular.widthOfTextAtSize(pLabel, 8);
      pg.drawText(pLabel, {
        x: pageW - marginX - pw,
        y: 22,
        size: 8,
        font: regular,
        color: textMuted,
      });
    });

    return Buffer.from(await pdfDoc.save({ useObjectStreams: true }));
  }
}
