import fs from 'node:fs';
import fontkit from '@pdf-lib/fontkit';
import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  Header,
  HorizontalPositionRelativeFrom,
  ImageRun,
  Packer,
  PageBreak,
  PageNumber,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  TextWrappingType,
  VerticalPositionRelativeFrom,
  WidthType,
} from 'docx';
import {
  PDFDocument,
  StandardFonts,
  rgb,
  type PDFEmbeddedPage,
  type PDFFont,
  type PDFImage,
  type PDFPage,
  type RGB,
} from 'pdf-lib';
import type { LetterheadElement } from '@shared/templates/letterheadModel';
import type {
  StudioDocumentAst,
  StudioInlineRun,
  StudioPageConfig,
} from '@shared/templates/studioDocument';
import type { LetterheadTemplateDto, VisualIdentityDto } from '@shared/schemas/studio';
import { generateQrMatrix } from './qrMatrix';

export interface StudioExportAssetBinary {
  buffer: Buffer;
  mimeType: string;
  extension: string;
}

export interface StudioExportOptions {
  title: string;
  ast: StudioDocumentAst;
  pageConfig: StudioPageConfig;
  letterhead: LetterheadTemplateDto | null;
  visualIdentity: VisualIdentityDto | null;
  resolvedVariables: Record<string, string>;
  authorizeVisualSignature: boolean;
  assetsById: Map<string, StudioExportAssetBinary>;
}

const PT_PER_MM = 72 / 25.4; // ~2.83464567
const TWIPS_PER_MM = 56.6929;
const A4_W_PT = 595.28;
const A4_H_PT = 841.89;

function mmToPt(mm: number): number {
  return mm * PT_PER_MM;
}

function hexToRgb(hex: string | undefined, fallback: RGB = rgb(0.08, 0.15, 0.24)): RGB {
  if (!hex || !/^#[0-9A-Fa-f]{6}$/.test(hex)) return fallback;
  const r = parseInt(hex.slice(1, 3), 16) / 255;
  const g = parseInt(hex.slice(3, 5), 16) / 255;
  const b = parseInt(hex.slice(5, 7), 16) / 255;
  return rgb(r, g, b);
}

function interpolateText(raw: string | undefined, vars: Record<string, string>): string {
  if (!raw) return '';
  return raw.replace(/\{\{\s*([a-zA-Z0-9_.]+)\s*\}\}/g, (_m, key: string) => vars[key] ?? '');
}

async function embedStudioPdfFonts(
  pdfDoc: PDFDocument,
  preferredFamily?: string,
): Promise<{ regular: PDFFont; bold: PDFFont; trueType: boolean }> {
  const family = (preferredFamily ?? '').toLowerCase();
  const candidates: Array<[string, string]> = [];
  if (family.includes('georgia') || family.includes('times')) {
    candidates.push(['C:\\Windows\\Fonts\\times.ttf', 'C:\\Windows\\Fonts\\timesbd.ttf']);
    candidates.push(['C:\\Windows\\Fonts\\georgia.ttf', 'C:\\Windows\\Fonts\\georgiab.ttf']);
  } else if (family.includes('calibri')) {
    candidates.push(['C:\\Windows\\Fonts\\calibri.ttf', 'C:\\Windows\\Fonts\\calibrib.ttf']);
  }
  candidates.push(['C:\\Windows\\Fonts\\arial.ttf', 'C:\\Windows\\Fonts\\arialbd.ttf']);
  candidates.push(['C:\\Windows\\Fonts\\segoeui.ttf', 'C:\\Windows\\Fonts\\segoeuib.ttf']);

  for (const [regPath, boldPath] of candidates) {
    if (fs.existsSync(regPath)) {
      try {
        pdfDoc.registerFontkit(fontkit);
        const regular = await pdfDoc.embedFont(fs.readFileSync(regPath), { features: { liga: false } });
        const bold = fs.existsSync(boldPath)
          ? await pdfDoc.embedFont(fs.readFileSync(boldPath), { features: { liga: false } })
          : regular;
        return { regular, bold, trueType: true };
      } catch {
        // tenta próxima
      }
    }
  }
  return {
    regular: await pdfDoc.embedFont(StandardFonts.Helvetica),
    bold: await pdfDoc.embedFont(StandardFonts.HelveticaBold),
    trueType: false,
  };
}

function cleanPdfText(txt: string, trueType: boolean): string {
  if (trueType) return txt;
  return txt.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

function wrapWords(
  text: string,
  font: PDFFont,
  fontSize: number,
  maxWidth: number,
): string[] {
  if (!text.trim()) return [''];
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    const test = cur ? `${cur} ${w}` : w;
    if (font.widthOfTextAtSize(test, fontSize) <= maxWidth) {
      cur = test;
    } else {
      if (cur) lines.push(cur);
      if (font.widthOfTextAtSize(w, fontSize) > maxWidth) {
        let piece = '';
        for (const ch of w) {
          if (font.widthOfTextAtSize(piece + ch, fontSize) > maxWidth && piece) {
            lines.push(piece);
            piece = ch;
          } else {
            piece += ch;
          }
        }
        cur = piece;
      } else {
        cur = w;
      }
    }
  }
  if (cur) lines.push(cur);
  return lines;
}

function drawAlignedPdfLine(
  page: PDFPage,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  font: PDFFont,
  fontSize: number,
  color: RGB,
  align: 'left' | 'center' | 'right' | 'justify' = 'left',
  isLastLine = true,
  underline = false,
): void {
  if (!text) return;
  const width = font.widthOfTextAtSize(text, fontSize);
  let drawX = x;

  if (align === 'center') {
    drawX = x + Math.max(0, (maxWidth - width) / 2);
  } else if (align === 'right') {
    drawX = x + Math.max(0, maxWidth - width);
  } else if (align === 'justify' && !isLastLine) {
    const words = text.trim().split(/\s+/);
    if (words.length > 1) {
      const wordsWidth = words.reduce((acc, w) => acc + font.widthOfTextAtSize(w, fontSize), 0);
      const extraSpace = maxWidth - wordsWidth;
      if (extraSpace > 0 && extraSpace < maxWidth * 0.45) {
        const gap = extraSpace / (words.length - 1);
        let cx = x;
        for (const word of words) {
          page.drawText(word, { x: cx, y, size: fontSize, font, color });
          cx += font.widthOfTextAtSize(word, fontSize) + gap;
        }
        if (underline) {
          page.drawLine({
            start: { x, y: y - 1.5 },
            end: { x: x + maxWidth, y: y - 1.5 },
            thickness: 0.6,
            color,
          });
        }
        return;
      }
    }
  }

  page.drawText(text, { x: drawX, y, size: fontSize, font, color });
  if (underline) {
    page.drawLine({
      start: { x: drawX, y: y - 1.5 },
      end: { x: drawX + width, y: y - 1.5 },
      thickness: 0.6,
      color,
    });
  }
}

function resolveIdentityAssetId(
  element: LetterheadElement,
  identity: VisualIdentityDto | null,
): string | null {
  if (element.assetId) return element.assetId;
  if (!identity) return null;
  switch (element.assetKind) {
    case 'primary_logo':
      return identity.primaryLogoAssetId ?? identity.transparentLogoAssetId ?? identity.secondaryLogoAssetId;
    case 'secondary_logo':
      return identity.secondaryLogoAssetId ?? identity.primaryLogoAssetId;
    case 'transparent_logo':
      return identity.transparentLogoAssetId ?? identity.primaryLogoAssetId;
    case 'watermark':
      return identity.watermarkAssetId ?? identity.transparentLogoAssetId;
    case 'signature':
      return identity.signatureAssetId;
    default:
      return element.type === 'logo'
        ? identity.primaryLogoAssetId
        : element.type === 'watermark'
          ? identity.watermarkAssetId
          : element.type === 'signature'
            ? identity.signatureAssetId
            : null;
  }
}

type MarginsMm = { top: number; right: number; bottom: number; left: number };

/**
 * Com papel timbrado, o texto nunca começa em cima do cabeçalho nem termina em cima do rodapé:
 * topo e base usam o MAIOR valor entre a configuração do documento e a margem do timbrado.
 */
export function mergeLetterheadMargins(page: MarginsMm | undefined | null, letterhead: MarginsMm | null): MarginsMm {
  const base = page ?? letterhead ?? { top: 28, right: 22, bottom: 24, left: 25 };
  if (!letterhead) return base;
  return {
    ...base,
    top: Math.max(base.top, letterhead.top),
    bottom: Math.max(base.bottom, letterhead.bottom),
  };
}

export async function exportStudioPdf(
  options: StudioExportOptions,
  mode: 'pdf' | 'pdf_print',
): Promise<Buffer> {
  const pdfDoc = await PDFDocument.create();
  pdfDoc.setTitle(options.title);
  pdfDoc.setCreator('JurisFlow Document Studio 1.4');
  pdfDoc.setProducer(mode === 'pdf_print' ? 'JurisFlow Print-Ready PDF Engine' : 'JurisFlow PDF Engine');

  const preferredFont = options.pageConfig.fontFamily || options.visualIdentity?.fontFamily || 'Calibri';
  const { regular, bold, trueType } = await embedStudioPdfFonts(pdfDoc, preferredFont);

  const imageCache = new Map<string, PDFImage>();
  const getEmbeddedImage = async (assetId: string | null | undefined): Promise<PDFImage | null> => {
    if (!assetId) return null;
    if (imageCache.has(assetId)) return imageCache.get(assetId)!;
    const bin = options.assetsById.get(assetId);
    if (!bin) return null;
    try {
      const img =
        bin.mimeType === 'image/jpeg' || bin.extension === '.jpg' || bin.extension === '.jpeg'
          ? await pdfDoc.embedJpg(bin.buffer)
          : await pdfDoc.embedPng(bin.buffer);
      imageCache.set(assetId, img);
      return img;
    } catch {
      return null;
    }
  };

  let embeddedBgPdfPage: PDFEmbeddedPage | null = null;
  if (options.letterhead?.backgroundAssetId) {
    const bgAsset = options.assetsById.get(options.letterhead.backgroundAssetId);
    if (bgAsset && (bgAsset.mimeType === 'application/pdf' || bgAsset.extension === '.pdf')) {
      try {
        const bgPdf = await PDFDocument.load(bgAsset.buffer);
        const first = bgPdf.getPage(0);
        if (first) {
          embeddedBgPdfPage = await pdfDoc.embedPage(first);
        }
      } catch {
        embeddedBgPdfPage = null;
      }
    }
  }

  const lhMargins = options.letterhead?.margins
    ? {
        top: options.letterhead.margins.topMm,
        right: options.letterhead.margins.rightMm,
        bottom: options.letterhead.margins.bottomMm,
        left: options.letterhead.margins.leftMm,
      }
    : null;
  const effectiveMargins = mergeLetterheadMargins(options.pageConfig.marginsMm, lhMargins);

  const hasAnyHeader = Boolean(
    options.pageConfig.headerText ||
      (options.letterhead && (options.letterhead.elements.length > 0 || options.letterhead.continuationElements.length > 0)),
  );
  const hasAnyFooter = Boolean(
    options.pageConfig.footerText ||
      options.pageConfig.showPageNumbers ||
      (options.letterhead && (options.letterhead.footerElements.length > 0 || options.letterhead.showPageNumbers)),
  );

  const marginLeft = mmToPt(effectiveMargins.left);
  const marginRight = mmToPt(effectiveMargins.right);
  const marginTop = Math.max(mmToPt(effectiveMargins.top), hasAnyHeader ? 42 : 20);
  const marginBottom = Math.max(mmToPt(effectiveMargins.bottom), hasAnyFooter ? 36 : 20);
  const contentWidth = Math.max(140, A4_W_PT - marginLeft - marginRight);
  const topStartY = A4_H_PT - marginTop;
  const bottomLimitY = marginBottom;

  // Papel timbrado desenhado ANTES do texto de cada página (fica atrás do conteúdo).
  const lh = options.letterhead;
  if (lh) {
    await getEmbeddedImage(lh.backgroundAssetId);
    for (const el of [...lh.elements, ...lh.continuationElements, ...lh.footerElements]) {
      if (el.type === 'logo' || el.type === 'image' || el.type === 'watermark' || el.type === 'signature') {
        await getEmbeddedImage(resolveIdentityAssetId(el, options.visualIdentity));
      }
    }
  }
  const getCachedImage = (assetId: string | null | undefined): PDFImage | null =>
    assetId ? (imageCache.get(assetId) ?? null) : null;

  const drawLetterheadLayer = (pg: PDFPage, isFirstPage: boolean): void => {
    if (!lh) return;
    // 1. Fundo importado (PDF ou PNG/JPG)
    if (embeddedBgPdfPage) {
      pg.drawPage(embeddedBgPdfPage, {
        x: 0,
        y: 0,
        width: A4_W_PT,
        height: A4_H_PT,
        opacity: lh.backgroundOpacity,
      });
    } else if (lh.backgroundAssetId) {
      const bgImg = getCachedImage(lh.backgroundAssetId);
      if (bgImg) {
        if (lh.backgroundFit === 'header_only') {
          const hPt = Math.min(mmToPt(65), A4_W_PT * (bgImg.height / Math.max(1, bgImg.width)));
          pg.drawImage(bgImg, {
            x: 0,
            y: A4_H_PT - hPt,
            width: A4_W_PT,
            height: hPt,
            opacity: lh.backgroundOpacity,
          });
        } else {
          pg.drawImage(bgImg, {
            x: 0,
            y: 0,
            width: A4_W_PT,
            height: A4_H_PT,
            opacity: lh.backgroundOpacity,
          });
        }
      }
    }

    // 2. Elementos de Cabeçalho (1ª página vs continuação)
    const headerEls: LetterheadElement[] = [];
    if (isFirstPage) {
      headerEls.push(...lh.elements);
    } else if (!lh.headerFirstPageOnly) {
      if (lh.differentContinuationHeader && lh.continuationElements.length > 0) {
        headerEls.push(...lh.continuationElements);
      } else {
        headerEls.push(...lh.elements);
      }
    }

    const allRenderEls = [...headerEls, ...lh.footerElements].sort((a, b) => a.zIndex - b.zIndex);

    for (const el of allRenderEls) {
      const xPt = mmToPt(el.xMm);
      const wPt = mmToPt(el.widthMm);
      const hPt = mmToPt(el.heightMm);
      const yBottomPt = A4_H_PT - mmToPt(el.yMm + el.heightMm);
      const yTopPt = A4_H_PT - mmToPt(el.yMm);

      if (el.type === 'accent_bar' || el.type === 'rect') {
        const fill = el.fillColor && el.fillColor !== 'transparent' ? hexToRgb(el.fillColor) : undefined;
        const border = el.strokeColor ? hexToRgb(el.strokeColor) : undefined;
        pg.drawRectangle({
          x: xPt,
          y: yBottomPt,
          width: wPt,
          height: hPt,
          color: fill,
          borderColor: border,
          borderWidth: el.strokeWidthPt ?? (border ? 0.75 : 0),
          opacity: el.opacity,
        });
        continue;
      }

      if (el.type === 'circle') {
        const fill = el.fillColor && el.fillColor !== 'transparent' ? hexToRgb(el.fillColor) : undefined;
        const border = el.strokeColor ? hexToRgb(el.strokeColor) : undefined;
        pg.drawEllipse({
          x: xPt + wPt / 2,
          y: yBottomPt + hPt / 2,
          xScale: wPt / 2,
          yScale: hPt / 2,
          color: fill,
          borderColor: border,
          borderWidth: el.strokeWidthPt ?? 0.75,
          opacity: el.opacity,
        });
        continue;
      }

      if (el.type === 'line') {
        pg.drawLine({
          start: { x: xPt, y: yTopPt - hPt / 2 },
          end: { x: xPt + wPt, y: yTopPt - hPt / 2 },
          thickness: el.strokeWidthPt ?? 0.75,
          color: hexToRgb(el.strokeColor, rgb(0.75, 0.78, 0.82)),
          opacity: el.opacity,
        });
        continue;
      }

      if (el.type === 'qrcode') {
        const content = interpolateText(el.qrContent || options.visualIdentity?.website || options.visualIdentity?.officeName, options.resolvedVariables);
        const matrix = generateQrMatrix(content);
        const n = matrix.length;
        const sidePt = Math.min(wPt, hPt);
        const modPt = sidePt / n;
        const qrColor = hexToRgb(el.color, rgb(0.08, 0.14, 0.22));
        for (let r = 0; r < n; r += 1) {
          for (let c = 0; c < n; c += 1) {
            if (matrix[r]![c]) {
              pg.drawRectangle({
                x: xPt + c * modPt,
                y: yTopPt - (r + 1) * modPt,
                width: modPt,
                height: modPt,
                color: qrColor,
                opacity: el.opacity,
              });
            }
          }
        }
        continue;
      }

      if (el.type === 'logo' || el.type === 'image' || el.type === 'watermark' || el.type === 'signature') {
        if (el.type === 'signature' && !options.authorizeVisualSignature) {
          continue;
        }
        const assetId = resolveIdentityAssetId(el, options.visualIdentity);
        const img = getCachedImage(assetId);
        if (img) {
          const scale = Math.min(wPt / Math.max(1, img.width), hPt / Math.max(1, img.height));
          const drawW = img.width * scale;
          const drawH = img.height * scale;
          pg.drawImage(img, {
            x: xPt + (wPt - drawW) / 2,
            y: yBottomPt + (hPt - drawH) / 2,
            width: drawW,
            height: drawH,
            opacity: el.opacity,
          });
        }
        continue;
      }

      if (el.type === 'text' || el.type === 'contact_block') {
        const txt = cleanPdfText(interpolateText(el.text, options.resolvedVariables), trueType);
        if (!txt.trim()) continue;
        const font = el.fontWeight === 'bold' ? bold : regular;
        const fSize = el.fontSizePt ?? 9;
        const col = hexToRgb(el.color, rgb(0.15, 0.2, 0.28));
        const wrapped = wrapWords(txt, font, fSize, wPt);
        wrapped.slice(0, 3).forEach((ln, idx) => {
          drawAlignedPdfLine(
            pg,
            ln,
            xPt,
            yTopPt - fSize - idx * (fSize * 1.25),
            wPt,
            font,
            fSize,
            col,
            el.align ?? 'left',
            true,
          );
        });
      }
    }
  
  };

  const newPage = (): PDFPage => {
    const pg = pdfDoc.addPage([A4_W_PT, A4_H_PT]);
    drawLetterheadLayer(pg, pdfDoc.getPageCount() === 1);
    return pg;
  };

  let page = newPage();
  let cursorY = topStartY;

  const ensureSpace = (neededPt: number) => {
    if (cursorY - neededPt < bottomLimitY) {
      page = newPage();
      cursorY = topStartY;
    }
  };

  const baseColor = hexToRgb(options.visualIdentity?.textColor, rgb(0.08, 0.14, 0.22));
  const headingColor = hexToRgb(options.visualIdentity?.primaryColor, rgb(0.08, 0.15, 0.24));
  const defaultFontSize = options.pageConfig.fontSizePt || 11.5;
  const defaultLineHeightFactor = options.pageConfig.lineHeight || 1.4;

  for (const blk of options.ast.blocks) {
    if (blk.type === 'page_break') {
      page = newPage();
      cursorY = topStartY;
      continue;
    }

    if (blk.type === 'divider') {
      ensureSpace(14);
      const col = hexToRgb(blk.color ?? options.visualIdentity?.secondaryColor, rgb(0.75, 0.78, 0.82));
      page.drawLine({
        start: { x: marginLeft, y: cursorY - 4 },
        end: { x: A4_W_PT - marginRight, y: cursorY - 4 },
        thickness: blk.thicknessPt ?? 0.75,
        color: col,
      });
      cursorY -= 14;
      continue;
    }

    if (blk.type === 'image') {
      const img = await getEmbeddedImage(blk.assetId);
      if (img) {
        const targetW = Math.min(contentWidth, mmToPt(blk.widthMm || 60));
        const ratio = img.height / Math.max(1, img.width);
        const targetH = targetW * ratio;
        ensureSpace(targetH + 18);
        let drawX = marginLeft;
        if (blk.align === 'center') drawX = marginLeft + (contentWidth - targetW) / 2;
        else if (blk.align === 'right') drawX = marginLeft + contentWidth - targetW;
        page.drawImage(img, {
          x: drawX,
          y: cursorY - targetH,
          width: targetW,
          height: targetH,
        });
        cursorY -= targetH + 6;
        if (blk.caption) {
          const cap = cleanPdfText(blk.caption, trueType);
          drawAlignedPdfLine(page, cap, marginLeft, cursorY, contentWidth, regular, 9, rgb(0.4, 0.44, 0.5), blk.align ?? 'center', true);
          cursorY -= 14;
        } else {
          cursorY -= 6;
        }
      }
      continue;
    }

    if (blk.type === 'table') {
      const rows = blk.table.rows;
      if (rows.length === 0) continue;
      const colCount = Math.max(...rows.map((r) => r.length), 1);
      const colW = contentWidth / colCount;
      const borderCol = hexToRgb(blk.table.borderColor, rgb(0.75, 0.79, 0.85));

      for (let rIdx = 0; rIdx < rows.length; rIdx += 1) {
        const row = rows[rIdx]!;
        const isHeader = Boolean(blk.table.hasHeaderRow && rIdx === 0);
        const cellFont = isHeader ? bold : regular;
        const cellWrapped = row.map((c) =>
          wrapWords(cleanPdfText(c.text, trueType), cellFont, 10, Math.max(20, colW - 8)),
        );
        const maxLines = Math.max(...cellWrapped.map((l) => l.length), 1);
        const rowH = maxLines * 13 + 8;
        ensureSpace(rowH + 2);

        for (let cIdx = 0; cIdx < colCount; cIdx += 1) {
          const cellX = marginLeft + cIdx * colW;
          const cellTopY = cursorY;
          if (isHeader) {
            page.drawRectangle({
              x: cellX,
              y: cellTopY - rowH,
              width: colW,
              height: rowH,
              color: rgb(0.94, 0.96, 0.98),
              borderColor: borderCol,
              borderWidth: 0.6,
            });
          } else {
            page.drawRectangle({
              x: cellX,
              y: cellTopY - rowH,
              width: colW,
              height: rowH,
              borderColor: borderCol,
              borderWidth: 0.5,
            });
          }
          const lines = cellWrapped[cIdx] ?? [''];
          const cellAlign = row[cIdx]?.align ?? 'left';
          lines.forEach((ln, lIdx) => {
            drawAlignedPdfLine(
              page,
              ln,
              cellX + 4,
              cellTopY - 12 - lIdx * 13,
              colW - 8,
              cellFont,
              9.8,
              baseColor,
              cellAlign,
              true,
            );
          });
        }
        cursorY -= rowH;
      }
      cursorY -= 8;
      continue;
    }

    if (blk.type === 'signature_block') {
      const sig = blk.signature;
      const needH = sig.showWitnesses ? 125 : 85;
      ensureSpace(needH);

      if (sig.useVisualSignatureAssetId && options.authorizeVisualSignature) {
        const sigImg = await getEmbeddedImage(sig.useVisualSignatureAssetId);
        if (sigImg) {
          const wPt = mmToPt(sig.signatureWidthMm ?? 42);
          const hPt = Math.min(48, wPt * (sigImg.height / Math.max(1, sigImg.width)));
          page.drawImage(sigImg, {
            x: marginLeft + (contentWidth - wPt) / 2,
            y: cursorY - hPt,
            width: wPt,
            height: hPt,
            opacity: sig.signatureOpacity ?? 0.95,
          });
          cursorY -= hPt + 2;
        }
      } else {
        cursorY -= 26;
      }

      const lineW = Math.min(260, contentWidth * 0.65);
      const lineStart = marginLeft + (contentWidth - lineW) / 2;
      page.drawLine({
        start: { x: lineStart, y: cursorY },
        end: { x: lineStart + lineW, y: cursorY },
        thickness: 0.8,
        color: baseColor,
      });
      cursorY -= 14;
      drawAlignedPdfLine(page, cleanPdfText(sig.signerName, trueType), marginLeft, cursorY, contentWidth, bold, 10.5, baseColor, 'center', true);
      cursorY -= 13;
      drawAlignedPdfLine(page, cleanPdfText(sig.signerRole, trueType), marginLeft, cursorY, contentWidth, regular, 9.5, rgb(0.35, 0.4, 0.48), 'center', true);
      cursorY -= 12;
      if (sig.oabOrDoc) {
        drawAlignedPdfLine(page, cleanPdfText(sig.oabOrDoc, trueType), marginLeft, cursorY, contentWidth, regular, 9, rgb(0.35, 0.4, 0.48), 'center', true);
        cursorY -= 12;
      }
      if (sig.useVisualSignatureAssetId && options.authorizeVisualSignature) {
        drawAlignedPdfLine(
          page,
          cleanPdfText('Representação gráfica autorizada — não substitui assinatura digital ICP-Brasil.', trueType),
          marginLeft,
          cursorY,
          contentWidth,
          regular,
          7.2,
          rgb(0.45, 0.5, 0.56),
          'center',
          true,
        );
        cursorY -= 10;
      }

      if (sig.showWitnesses) {
        cursorY -= 14;
        const halfW = (contentWidth - 24) / 2;
        page.drawLine({ start: { x: marginLeft, y: cursorY }, end: { x: marginLeft + halfW, y: cursorY }, thickness: 0.6, color: baseColor });
        page.drawLine({ start: { x: marginLeft + halfW + 24, y: cursorY }, end: { x: marginLeft + contentWidth, y: cursorY }, thickness: 0.6, color: baseColor });
        cursorY -= 12;
        page.drawText(cleanPdfText(sig.witness1Label || 'Testemunha 1 (Nome / CPF):', trueType), { x: marginLeft, y: cursorY, size: 8.5, font: regular, color: baseColor });
        page.drawText(cleanPdfText(sig.witness2Label || 'Testemunha 2 (Nome / CPF):', trueType), { x: marginLeft + halfW + 24, y: cursorY, size: 8.5, font: regular, color: baseColor });
        cursorY -= 14;
      }
      cursorY -= 6;
      continue;
    }

    if (blk.type === 'ordered_list' || blk.type === 'bullet_list') {
      const listLeft = marginLeft + 18;
      const listMaxW = contentWidth - 18;
      const lineStep = defaultFontSize * defaultLineHeightFactor;

      blk.items.forEach((runs, idx) => {
        const marker = blk.type === 'ordered_list' ? `${idx + 1}.` : '•';
        const fullText = cleanPdfText(runs.map((r) => r.text).join(''), trueType);
        const itemBold = runs.length > 0 && runs.every((r) => r.bold);
        const font = itemBold ? bold : regular;
        const lines = wrapWords(fullText, font, defaultFontSize, listMaxW);
        lines.forEach((ln, lIdx) => {
          ensureSpace(lineStep + 2);
          if (lIdx === 0) {
            page.drawText(marker, { x: marginLeft + 4, y: cursorY, size: defaultFontSize, font: bold, color: baseColor });
          }
          drawAlignedPdfLine(
            page,
            ln,
            listLeft,
            cursorY,
            listMaxW,
            font,
            defaultFontSize,
            baseColor,
            blk.align ?? 'justify',
            lIdx === lines.length - 1,
          );
          cursorY -= lineStep;
        });
        cursorY -= 3;
      });
      cursorY -= 4;
      continue;
    }

    // heading1 | heading2 | heading3 | paragraph | quote_4cm
    if (
      blk.type !== 'heading1' &&
      blk.type !== 'heading2' &&
      blk.type !== 'heading3' &&
      blk.type !== 'paragraph' &&
      blk.type !== 'quote_4cm'
    ) {
      continue;
    }
    const runs: StudioInlineRun[] = blk.runs;
    const rawText = runs.map((r) => r.text).join('');
    if (
      blk.type !== 'heading1' &&
      blk.type !== 'heading2' &&
      blk.type !== 'heading3' &&
      blk.type !== 'paragraph' &&
      blk.type !== 'quote_4cm'
    ) {
      continue;
    }
    const isQuote = blk.type === 'quote_4cm';
    const isH1 = blk.type === 'heading1';
    const isH2 = blk.type === 'heading2';
    const isH3 = blk.type === 'heading3';

    const leftExtraPt = isQuote ? mmToPt(blk.indentLeftMm ?? 40) : mmToPt(blk.indentLeftMm ?? 0);
    const drawX = marginLeft + leftExtraPt;
    const drawMaxW = Math.max(80, contentWidth - leftExtraPt);
    const fSize = isH1 ? 13 : isH2 ? 12 : isH3 ? 11.5 : isQuote ? 10 : runs[0]?.fontSizePt || defaultFontSize;
    const lFactor = blk.lineHeight || (isQuote ? 1.25 : defaultLineHeightFactor);
    const lineStep = fSize * lFactor;

    const allBold = isH1 || isH2 || isH3 || (runs.length > 0 && runs.every((r) => r.bold));
    const hasUnderline = runs.some((r) => r.underline);
    const activeColor =
      runs[0]?.color ? hexToRgb(runs[0].color, baseColor) : isH1 || isH2 ? headingColor : baseColor;
    const activeFont = allBold ? bold : regular;

    if (blk.spacingBeforePt) cursorY -= blk.spacingBeforePt;
    else if (isH1 || isH2) cursorY -= 4;

    const wrapped = wrapWords(cleanPdfText(rawText, trueType), activeFont, fSize, drawMaxW);
    const align = blk.align ?? (isH1 ? 'center' : 'justify');

    wrapped.forEach((ln, idx) => {
      ensureSpace(lineStep + 2);
      drawAlignedPdfLine(
        page,
        ln,
        drawX,
        cursorY,
        drawMaxW,
        activeFont,
        fSize,
        activeColor,
        align,
        idx === wrapped.length - 1,
        hasUnderline,
      );
      cursorY -= lineStep;
    });

    cursorY -= blk.spacingAfterPt ?? (isH1 ? 8 : 5);
  }

  // Renderizar Papel Timbrado e numeração em TODAS as páginas
  const pages = pdfDoc.getPages();
  const totalPages = pages.length;

  for (let pIdx = 0; pIdx < totalPages; pIdx += 1) {
    const pg = pages[pIdx]!;
    const isFirstPage = pIdx === 0;

    // Cabeçalho / Rodapé adicional configurado diretamente no PageConfig do documento
    if (options.pageConfig.headerText && (isFirstPage || !options.pageConfig.headerFirstPageOnly)) {
      const hTxt = cleanPdfText(interpolateText(options.pageConfig.headerText, options.resolvedVariables), trueType);
      if (hTxt) {
        drawAlignedPdfLine(
          pg,
          hTxt.slice(0, 110),
          marginLeft,
          A4_H_PT - 22,
          contentWidth,
          regular,
          8,
          rgb(0.4, 0.45, 0.52),
          'center',
          true,
        );
      }
    }
    if (options.pageConfig.footerText) {
      const fTxt = cleanPdfText(interpolateText(options.pageConfig.footerText, options.resolvedVariables), trueType);
      if (fTxt) {
        drawAlignedPdfLine(
          pg,
          fTxt.slice(0, 110),
          marginLeft,
          18,
          contentWidth,
          regular,
          7.8,
          rgb(0.4, 0.45, 0.52),
          'left',
          true,
        );
      }
    }

    const showNums = options.pageConfig.showPageNumbers || Boolean(lh?.showPageNumbers);
    if (showNums) {
      const pageLabel = cleanPdfText(`Página ${pIdx + 1} de ${totalPages}`, trueType);
      const pos = options.pageConfig.pageNumberPosition ?? 'bottom-right';
      // Com papel timbrado, o número fica logo acima do rodapé do timbrado (não por cima dele).
      const yNum = pos === 'top-right' ? A4_H_PT - 22 : lh ? Math.max(18, marginBottom - 12) : 18;
      const align = pos === 'bottom-center' ? 'center' : 'right';
      drawAlignedPdfLine(
        pg,
        pageLabel,
        marginLeft,
        yNum,
        contentWidth,
        regular,
        7.8,
        rgb(0.42, 0.46, 0.52),
        align,
        true,
      );
    }
  }

  return Buffer.from(await pdfDoc.save());
}

function docxAlignment(align?: string): (typeof AlignmentType)[keyof typeof AlignmentType] {
  switch (align) {
    case 'center':
      return AlignmentType.CENTER;
    case 'right':
      return AlignmentType.RIGHT;
    case 'justify':
      return AlignmentType.JUSTIFIED;
    default:
      return AlignmentType.LEFT;
  }
}

/** Largura/altura em pixels de um PNG ou JPEG (lido do cabeçalho do arquivo). */
export function readImagePixelSize(buf: Buffer): { width: number; height: number } | null {
  if (buf.length >= 24 && buf.readUInt32BE(0) === 0x89504e47) {
    return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
  }
  if (buf.length >= 4 && buf[0] === 0xff && buf[1] === 0xd8) {
    let off = 2;
    while (off + 9 < buf.length) {
      if (buf[off] !== 0xff) return null;
      const marker = buf[off + 1]!;
      const len = buf.readUInt16BE(off + 2);
      if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
        return { height: buf.readUInt16BE(off + 5), width: buf.readUInt16BE(off + 7) };
      }
      off += 2 + len;
    }
  }
  return null;
}

const DOCX_PX_PER_MM = 96 / 25.4;
const EMU_PER_MM = 36_000;

function isRasterBinary(bin: StudioExportAssetBinary | undefined): bin is StudioExportAssetBinary {
  return Boolean(
    bin &&
      (bin.mimeType === 'image/png' ||
        bin.mimeType === 'image/jpeg' ||
        ['.png', '.jpg', '.jpeg'].includes(bin.extension.toLowerCase())),
  );
}

/** Imagem flutuante "atrás do texto", posicionada em relação à página (mm). */
function docxFloatingImage(
  bin: StudioExportAssetBinary,
  box: { xMm: number; yMm: number; widthMm: number; heightMm: number },
  zIndex: number,
  fit: 'contain' | 'stretch',
): ImageRun {
  let { xMm, yMm, widthMm, heightMm } = box;
  const px = fit === 'contain' ? readImagePixelSize(bin.buffer) : null;
  if (px && px.width > 0 && px.height > 0) {
    const scale = Math.min(widthMm / px.width, heightMm / px.height);
    const w = px.width * scale;
    const h = px.height * scale;
    xMm += (widthMm - w) / 2;
    yMm += (heightMm - h) / 2;
    widthMm = w;
    heightMm = h;
  }
  const isJpg = bin.mimeType === 'image/jpeg' || /\.jpe?g$/i.test(bin.extension);
  return new ImageRun({
    data: bin.buffer,
    type: isJpg ? 'jpg' : 'png',
    transformation: {
      width: Math.max(1, Math.round(widthMm * DOCX_PX_PER_MM)),
      height: Math.max(1, Math.round(heightMm * DOCX_PX_PER_MM)),
    },
    floating: {
      horizontalPosition: { relative: HorizontalPositionRelativeFrom.PAGE, offset: Math.round(xMm * EMU_PER_MM) },
      verticalPosition: { relative: VerticalPositionRelativeFrom.PAGE, offset: Math.round(yMm * EMU_PER_MM) },
      behindDocument: true,
      allowOverlap: true,
      lockAnchor: true,
      wrap: { type: TextWrappingType.NONE },
      zIndex,
    },
  });
}

/**
 * Monta as imagens do papel timbrado (fundo PNG/JPG + elementos de imagem) para o Word.
 * Devolve null quando o timbrado não tem nada visual que o Word consiga mostrar.
 */
function buildDocxLetterheadRuns(
  options: StudioExportOptions,
): { first: ImageRun[]; continuation: ImageRun[]; pdfBackgroundSkipped: boolean } | null {
  const lh = options.letterhead;
  if (!lh) return null;
  const bgBin = lh.backgroundAssetId ? options.assetsById.get(lh.backgroundAssetId) : undefined;
  const pdfBackgroundSkipped = Boolean(
    bgBin && (bgBin.mimeType === 'application/pdf' || bgBin.extension.toLowerCase() === '.pdf'),
  );
  // Uma ImageRun só pode aparecer em um lugar do documento: cria uma nova para cada cabeçalho.
  const makeBgRuns = (): ImageRun[] => {
    if (!isRasterBinary(bgBin)) return [];
    let heightMm = 297;
    if (lh.backgroundFit === 'header_only') {
      const px = readImagePixelSize(bgBin.buffer);
      heightMm = Math.min(65, 210 * ((px?.height ?? 1) / Math.max(1, px?.width ?? 1)));
    }
    return [docxFloatingImage(bgBin, { xMm: 0, yMm: 0, widthMm: 210, heightMm }, 0, 'stretch')];
  };
  const toRuns = (els: LetterheadElement[]): ImageRun[] =>
    [...els]
      .filter((el) => el.type === 'logo' || el.type === 'image' || el.type === 'watermark')
      .sort((a, b) => a.zIndex - b.zIndex)
      .flatMap((el) => {
        const bin = options.assetsById.get(resolveIdentityAssetId(el, options.visualIdentity) ?? '');
        return isRasterBinary(bin) ? [docxFloatingImage(bin, el, 1 + el.zIndex, 'contain')] : [];
      });
  const continuationHeaderEls = lh.headerFirstPageOnly
    ? []
    : lh.differentContinuationHeader && lh.continuationElements.length > 0
      ? lh.continuationElements
      : lh.elements;
  const first = [...makeBgRuns(), ...toRuns([...lh.elements, ...lh.footerElements])];
  const continuation = [...makeBgRuns(), ...toRuns([...continuationHeaderEls, ...lh.footerElements])];
  if (first.length === 0 && continuation.length === 0) return pdfBackgroundSkipped ? { first, continuation, pdfBackgroundSkipped } : null;
  return { first, continuation, pdfBackgroundSkipped };
}

export async function exportStudioDocx(options: StudioExportOptions): Promise<Buffer> {
  const lhMargins = options.letterhead?.margins
    ? {
        top: options.letterhead.margins.topMm,
        right: options.letterhead.margins.rightMm,
        bottom: options.letterhead.margins.bottomMm,
        left: options.letterhead.margins.leftMm,
      }
    : null;
  const margins = mergeLetterheadMargins(options.pageConfig.marginsMm, lhMargins);
  const fontFamily = options.pageConfig.fontFamily || options.visualIdentity?.fontFamily || 'Calibri';
  const baseSizeHalfPt = Math.round((options.pageConfig.fontSizePt || 11.5) * 2);
  const lineSpacing = Math.round((options.pageConfig.lineHeight || 1.4) * 240);
  const primaryHex = (options.visualIdentity?.primaryColor ?? '#14263D').replace('#', '');
  const textHex = (options.visualIdentity?.textColor ?? '#1E293B').replace('#', '');
  const children: Array<Paragraph | Table> = [];

  for (const blk of options.ast.blocks) {
    if (blk.type === 'page_break') {
      children.push(new Paragraph({ children: [new PageBreak()] }));
      continue;
    }

    if (blk.type === 'divider') {
      children.push(
        new Paragraph({
          border: {
            bottom: {
              color: (blk.color ?? options.visualIdentity?.secondaryColor ?? '#CBD5E1').replace('#', ''),
              space: 4,
              style: BorderStyle.SINGLE,
              size: 6,
            },
          },
          spacing: { before: 120, after: 120 },
          children: [],
        }),
      );
      continue;
    }

    if (blk.type === 'image') {
      const bin = options.assetsById.get(blk.assetId);
      if (bin && (bin.mimeType === 'image/png' || bin.mimeType === 'image/jpeg')) {
        const widthPx = Math.max(40, Math.round((blk.widthMm || 60) * 3.78));
        const heightPx = Math.round(widthPx * 0.65);
        children.push(
          new Paragraph({
            alignment: docxAlignment(blk.align ?? 'center'),
            spacing: { before: 120, after: blk.caption ? 40 : 140 },
            children: [
              new ImageRun({
                data: bin.buffer,
                transformation: { width: widthPx, height: heightPx },
                type: bin.mimeType === 'image/jpeg' ? 'jpg' : 'png',
              }),
            ],
          }),
        );
        if (blk.caption) {
          children.push(
            new Paragraph({
              alignment: docxAlignment(blk.align ?? 'center'),
              spacing: { after: 140 },
              children: [new TextRun({ text: blk.caption, font: fontFamily, size: 18, italics: true, color: '64748B' })],
            }),
          );
        }
      }
      continue;
    }

    if (blk.type === 'table') {
      const rows = blk.table.rows;
      if (rows.length === 0) continue;
      const borderColor = (blk.table.borderColor ?? '#CBD5E1').replace('#', '');
      children.push(
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: rows.map(
            (row, rIdx) =>
              new TableRow({
                children: row.map(
                  (cell) =>
                    new TableCell({
                      shading:
                        blk.table.hasHeaderRow && rIdx === 0
                          ? { type: ShadingType.CLEAR, fill: 'F1F5F9' }
                          : undefined,
                      borders: {
                        top: { style: BorderStyle.SINGLE, size: 4, color: borderColor },
                        bottom: { style: BorderStyle.SINGLE, size: 4, color: borderColor },
                        left: { style: BorderStyle.SINGLE, size: 4, color: borderColor },
                        right: { style: BorderStyle.SINGLE, size: 4, color: borderColor },
                      },
                      children: [
                        new Paragraph({
                          alignment: docxAlignment(cell.align ?? 'left'),
                          children: [
                            new TextRun({
                              text: cell.text,
                              font: fontFamily,
                              size: 20,
                              bold: Boolean(cell.bold || (blk.table.hasHeaderRow && rIdx === 0)),
                              color: textHex,
                            }),
                          ],
                        }),
                      ],
                    }),
                ),
              }),
          ),
        }),
      );
      children.push(new Paragraph({ spacing: { after: 120 }, children: [] }));
      continue;
    }

    if (blk.type === 'signature_block') {
      const sig = blk.signature;
      if (sig.useVisualSignatureAssetId && options.authorizeVisualSignature) {
        const bin = options.assetsById.get(sig.useVisualSignatureAssetId);
        if (bin && (bin.mimeType === 'image/png' || bin.mimeType === 'image/jpeg')) {
          const widthPx = Math.max(60, Math.round((sig.signatureWidthMm ?? 42) * 3.78));
          children.push(
            new Paragraph({
              alignment: AlignmentType.CENTER,
              spacing: { before: 160, after: 40 },
              children: [
                new ImageRun({
                  data: bin.buffer,
                  transformation: { width: widthPx, height: Math.round(widthPx * 0.45) },
                  type: bin.mimeType === 'image/jpeg' ? 'jpg' : 'png',
                }),
              ],
            }),
          );
        }
      }
      children.push(
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { before: sig.useVisualSignatureAssetId && options.authorizeVisualSignature ? 40 : 320, after: 40 },
          children: [new TextRun({ text: '__________________________________________', font: fontFamily, size: 22, color: textHex })],
        }),
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { after: 40 },
          children: [new TextRun({ text: sig.signerName, font: fontFamily, size: 22, bold: true, color: textHex })],
        }),
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { after: 80 },
          children: [
            new TextRun({
              text: `${sig.signerRole}${sig.oabOrDoc ? ` — ${sig.oabOrDoc}` : ''}`,
              font: fontFamily,
              size: 19,
              color: '475569',
            }),
          ],
        }),
      );
      if (sig.useVisualSignatureAssetId && options.authorizeVisualSignature) {
        children.push(
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { after: 120 },
            children: [
              new TextRun({
                text: 'Assinatura visual autorizada — não substitui assinatura digital ICP-Brasil.',
                font: fontFamily,
                size: 15,
                italics: true,
                color: '64748B',
              }),
            ],
          }),
        );
      }
      continue;
    }

    if (blk.type === 'ordered_list' || blk.type === 'bullet_list') {
      blk.items.forEach((runs, idx) => {
        const marker = blk.type === 'ordered_list' ? `${idx + 1}. ` : '• ';
        children.push(
          new Paragraph({
            alignment: docxAlignment(blk.align ?? 'justify'),
            indent: { left: 720, hanging: 360 },
            spacing: { after: 100, line: lineSpacing },
            children: [
              new TextRun({ text: marker, font: fontFamily, size: baseSizeHalfPt, bold: true, color: textHex }),
              ...runs.map(
                (r) =>
                  new TextRun({
                    text: r.text,
                    font: r.fontFamily || fontFamily,
                    size: r.fontSizePt ? Math.round(r.fontSizePt * 2) : baseSizeHalfPt,
                    bold: r.bold,
                    italics: r.italic,
                    underline: r.underline ? {} : undefined,
                    color: (r.color ?? `#${textHex}`).replace('#', ''),
                  }),
              ),
            ],
          }),
        );
      });
      continue;
    }

    if (
      blk.type !== 'heading1' &&
      blk.type !== 'heading2' &&
      blk.type !== 'heading3' &&
      blk.type !== 'paragraph' &&
      blk.type !== 'quote_4cm'
    ) {
      continue;
    }
    const isQuote = blk.type === 'quote_4cm';
    const isH1 = blk.type === 'heading1';
    const isH2 = blk.type === 'heading2';
    const isH3 = blk.type === 'heading3';
    const runSize = isH1 ? 26 : isH2 ? 24 : isH3 ? 23 : isQuote ? 20 : baseSizeHalfPt;
    const indentLeftTwips = isQuote
      ? Math.round((blk.indentLeftMm ?? 40) * TWIPS_PER_MM)
      : blk.indentLeftMm
        ? Math.round(blk.indentLeftMm * TWIPS_PER_MM)
        : undefined;

    children.push(
      new Paragraph({
        alignment: docxAlignment(blk.align ?? (isH1 ? 'center' : 'justify')),
        indent: indentLeftTwips ? { left: indentLeftTwips } : undefined,
        spacing: {
          before: (blk.spacingBeforePt ?? (isH1 || isH2 ? 8 : 0)) * 20,
          after: (blk.spacingAfterPt ?? (isH1 ? 8 : 6)) * 20,
          line: Math.round((blk.lineHeight ?? (isQuote ? 1.2 : options.pageConfig.lineHeight || 1.4)) * 240),
        },
        children: blk.runs.map(
          (r) =>
            new TextRun({
              text: r.text,
              font: r.fontFamily || fontFamily,
              size: r.fontSizePt ? Math.round(r.fontSizePt * 2) : runSize,
              bold: isH1 || isH2 || isH3 ? true : r.bold,
              italics: r.italic,
              underline: r.underline ? {} : undefined,
              color: (r.color ?? (isH1 || isH2 ? `#${primaryHex}` : `#${textHex}`)).replace('#', ''),
            }),
        ),
      }),
    );
  }

  // Cabeçalho e rodapé para DOCX a partir do Papel Timbrado + Identidade Visual
  const headerParagraphs: Paragraph[] = [];
  // Timbrado com imagens (Word importado, PNG/JPG): as imagens substituem o logo e a linha do escritório.
  const lhRuns = buildDocxLetterheadRuns(options);
  const visualLetterhead = Boolean(lhRuns && (lhRuns.first.length > 0 || lhRuns.continuation.length > 0));
  const logoAssetId =
    options.visualIdentity?.primaryLogoAssetId ??
    options.visualIdentity?.transparentLogoAssetId ??
    options.visualIdentity?.secondaryLogoAssetId ??
    null;
  const logoBin = logoAssetId ? options.assetsById.get(logoAssetId) : undefined;

  if (!visualLetterhead && logoBin && (logoBin.mimeType === 'image/png' || logoBin.mimeType === 'image/jpeg')) {
    headerParagraphs.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: 60 },
        children: [
          new ImageRun({
            data: logoBin.buffer,
            transformation: { width: 110, height: 48 },
            type: logoBin.mimeType === 'image/jpeg' ? 'jpg' : 'png',
          }),
        ],
      }),
    );
  }

  const explicitHeaderLine = interpolateText(options.pageConfig.headerText, options.resolvedVariables);
  const officeHeaderLine = visualLetterhead
    ? explicitHeaderLine
    : explicitHeaderLine ||
    [
      options.resolvedVariables['escritorio.nome'] || options.visualIdentity?.officeName,
      options.resolvedVariables['advogado.nome'] || options.visualIdentity?.lawyerName,
      options.resolvedVariables['advogado.oab'] || options.visualIdentity?.oabDisplay,
    ]
      .filter(Boolean)
      .join(' • ');

  if (officeHeaderLine) {
    headerParagraphs.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        border: {
          bottom: {
            color: (options.visualIdentity?.secondaryColor ?? '#D7B57A').replace('#', ''),
            space: 4,
            style: BorderStyle.SINGLE,
            size: 6,
          },
        },
        children: [
          new TextRun({
            text: officeHeaderLine,
            font: fontFamily,
            size: 18,
            bold: true,
            color: primaryHex,
          }),
        ],
      }),
    );
  }

  const explicitFooterLine = interpolateText(options.pageConfig.footerText, options.resolvedVariables);
  const officeFooterLine = visualLetterhead
    ? explicitFooterLine
    : explicitFooterLine ||
    [
      options.resolvedVariables['escritorio.endereco'] || options.visualIdentity?.address,
      options.resolvedVariables['escritorio.telefone'] || options.visualIdentity?.phone,
      options.visualIdentity?.email,
    ]
      .filter(Boolean)
      .join(' • ');

  const footerParagraph = new Paragraph({
    alignment: AlignmentType.CENTER,
    border: visualLetterhead ? undefined : {
      top: {
        color: 'CBD5E1',
        space: 4,
        style: BorderStyle.SINGLE,
        size: 4,
      },
    },
    children: [
      ...(officeFooterLine
        ? [new TextRun({ text: `${officeFooterLine}   `, font: fontFamily, size: 16, color: '64748B' })]
        : []),
      ...(options.pageConfig.showPageNumbers || options.letterhead?.showPageNumbers
        ? [
            new TextRun({ text: 'Página ', font: fontFamily, size: 16, color: '64748B' }),
            new TextRun({ children: [PageNumber.CURRENT], font: fontFamily, size: 16, color: '64748B' }),
            new TextRun({ text: ' de ', font: fontFamily, size: 16, color: '64748B' }),
            new TextRun({ children: [PageNumber.TOTAL_PAGES], font: fontFamily, size: 16, color: '64748B' }),
          ]
        : []),
    ],
  });

  const useFirstPageOnly = Boolean(
    options.pageConfig.headerFirstPageOnly || options.letterhead?.headerFirstPageOnly,
  );
  const useContinuationHeader = Boolean(
    options.pageConfig.differentContinuationHeader || options.letterhead?.differentContinuationHeader,
  );

  const continuationHeader = new Header({
    children: useFirstPageOnly
      ? []
      : [
          new Paragraph({
            alignment: AlignmentType.RIGHT,
            children: [
              new TextRun({
                text: officeHeaderLine || options.title,
                font: fontFamily,
                size: 16,
                color: '64748B',
              }),
            ],
          }),
        ],
  });

  const doc = new Document({
    title: options.title,
    creator: 'JurisFlow Document Studio 1.4',
    sections: [
      {
        properties: {
          titlePage: useFirstPageOnly || useContinuationHeader,
          page: {
            margin: {
              top: Math.round(margins.top * TWIPS_PER_MM),
              right: Math.round(margins.right * TWIPS_PER_MM),
              bottom: Math.round(margins.bottom * TWIPS_PER_MM),
              left: Math.round(margins.left * TWIPS_PER_MM),
            },
          },
        },
        headers: lhRuns && visualLetterhead
          ? {
              default: new Header({
                children: [
                  new Paragraph({ children: lhRuns.continuation }),
                  ...(useFirstPageOnly ? [] : headerParagraphs),
                ],
              }),
              first: new Header({
                children: [new Paragraph({ children: lhRuns.first }), ...headerParagraphs],
              }),
            }
          : headerParagraphs.length > 0
            ? {
                default: useFirstPageOnly || useContinuationHeader
                  ? continuationHeader
                  : new Header({ children: headerParagraphs }),
                first: new Header({ children: headerParagraphs }),
              }
            : undefined,
        footers: {
          default: new Footer({ children: [footerParagraph] }),
          first: new Footer({ children: [footerParagraph] }),
        },
        children,
      },
    ],
  });

  return Packer.toBuffer(doc);
}
