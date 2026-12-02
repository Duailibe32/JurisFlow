import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { inflateSync } from 'node:zlib';
import fontkit from '@pdf-lib/fontkit';
import yazl from 'yazl';
import {
  PDFArray,
  PDFDocument,
  PDFName,
  PDFNumber,
  PDFRawStream,
  StandardFonts,
  degrees,
  rgb,
  type PDFDict,
  type PDFFont,
} from 'pdf-lib';
import sharp from 'sharp';
import { AppError } from '@shared/errors';
import type { PdfFilingPreset } from '@shared/schemas/documents';
import { sanitizeWindowsFilename } from '@security/pathGuard';
import { extractPdfTextPages } from './ocrService';
import { detectPdfDigitalSignature } from './vaultService';

const require = createRequire(import.meta.url);

export interface DossierSourceItem {
  documentId: string;
  title: string;
  extension: string;
  buffer: Buffer;
  hasDigitalSignature: boolean;
}

export interface DossierBuildInput {
  title: string;
  officeName: string;
  lawyerDisplay: string;
  clientName: string | null;
  caseTitle: string | null;
  items: DossierSourceItem[];
  includeCover: boolean;
  includeIndex: boolean;
  includePageNumbers: boolean;
  maxVolumeSizeMb: number | null;
}

export interface DossierBuildOutput {
  volumes: Array<{ filename: string; buffer: Buffer; pageCount: number }>;
  signatureWarnings: string[];
}

export interface PdfOptimizeOptions {
  preset: PdfFilingPreset;
  customMaxSizeMb?: number | null;
  splitIfExceedsLimit: boolean;
  convertToGrayscale: boolean;
  outputBaseName: string;
}

export interface PdfOptimizeOutput {
  targetMaxMb: number;
  targetMaxBytes: number;
  originalBytes: number;
  finalTotalBytes: number;
  reductionPercent: number;
  meetsLimit: boolean;
  strategyApplied: string;
  signatureWarning: string | null;
  volumes: Array<{
    filename: string;
    buffer: Buffer;
    byteSize: number;
    pageCount: number;
    withinLimit: boolean;
  }>;
}

const PRESET_LIMIT_MB: Record<Exclude<PdfFilingPreset, 'custom'>, number> = {
  pje_1_5mb: 1.5,
  eproc_3mb: 3,
  inss_5mb: 5,
};

function resolvePresetLimitMb(preset: PdfFilingPreset, customMaxSizeMb?: number | null): number {
  if (preset === 'custom') {
    const val = customMaxSizeMb ?? 3;
    return Math.min(50, Math.max(0.2, val));
  }
  return PRESET_LIMIT_MB[preset];
}

function getNumericValue(doc: PDFDocument, value: unknown): number | null {
  const looked = doc.context.lookup(value as never);
  return looked instanceof PDFNumber ? looked.asNumber() : null;
}

function resolveSingleFilterName(doc: PDFDocument, dict: PDFDict): string | null {
  const filterObj = doc.context.lookup(dict.get(PDFName.of('Filter')));
  if (filterObj instanceof PDFName) {
    return filterObj.asString();
  }
  if (filterObj instanceof PDFArray && filterObj.size() === 1) {
    const first = doc.context.lookup(filterObj.get(0));
    if (first instanceof PDFName) {
      return first.asString();
    }
  }
  return null;
}

function resolveSimpleColorChannels(doc: PDFDocument, dict: PDFDict): 1 | 3 | null {
  const cs = doc.context.lookup(dict.get(PDFName.of('ColorSpace')));
  if (cs instanceof PDFName) {
    const name = cs.asString();
    if (name === '/DeviceRGB') return 3;
    if (name === '/DeviceGray') return 1;
  }
  return null;
}

async function embedBestPortugueseFont(pdfDoc: PDFDocument): Promise<PDFFont> {
  const candidates = [
    'C:\\Windows\\Fonts\\arial.ttf',
    'C:\\Windows\\Fonts\\segoeui.ttf',
  ];
  for (const fontPath of candidates) {
    if (fs.existsSync(fontPath)) {
      try {
        pdfDoc.registerFontkit(fontkit);
        const fontBytes = fs.readFileSync(fontPath);
        return await pdfDoc.embedFont(fontBytes);
      } catch {
        // Continua para próxima opção
      }
    }
  }
  return pdfDoc.embedFont(StandardFonts.Helvetica);
}

function safePdfText(text: string, usingCustomTrueType: boolean): string {
  if (usingCustomTrueType) return text;
  // Fallback caso não exista fonte TTF no sistema
  return text.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

export class PdfService {
  public async imageBufferToPdf(imageBuffer: Buffer): Promise<Buffer> {
    const pngBuffer = await sharp(imageBuffer).rotate().png().toBuffer();
    const meta = await sharp(pngBuffer).metadata();
    const imgWidth = meta.width ?? 800;
    const imgHeight = meta.height ?? 1100;

    const pdfDoc = await PDFDocument.create();
    const embedded = await pdfDoc.embedPng(pngBuffer);
    // Ajustar dentro de página A4 (595 x 842 pt) preservando proporção
    const a4W = 595.28;
    const a4H = 841.89;
    const margin = 24;
    const scale = Math.min((a4W - margin * 2) / imgWidth, (a4H - margin * 2) / imgHeight);
    const drawW = imgWidth * scale;
    const drawH = imgHeight * scale;

    const page = pdfDoc.addPage([a4W, a4H]);
    page.drawImage(embedded, {
      x: (a4W - drawW) / 2,
      y: (a4H - drawH) / 2,
      width: drawW,
      height: drawH,
    });

    const bytes = await pdfDoc.save();
    return Buffer.from(bytes);
  }

  public async createSearchablePdfFromImage(
    imageBuffer: Buffer,
    ocrText: string,
  ): Promise<Buffer> {
    const pngBuffer = await sharp(imageBuffer).rotate().png().toBuffer();
    const meta = await sharp(pngBuffer).metadata();
    const imgWidth = meta.width ?? 800;
    const imgHeight = meta.height ?? 1100;

    const pdfDoc = await PDFDocument.create();
    const font = await embedBestPortugueseFont(pdfDoc);
    const embedded = await pdfDoc.embedPng(pngBuffer);

    const a4W = 595.28;
    const a4H = 841.89;
    const margin = 20;
    const scale = Math.min((a4W - margin * 2) / imgWidth, (a4H - margin * 2) / imgHeight);
    const drawW = imgWidth * scale;
    const drawH = imgHeight * scale;

    const page = pdfDoc.addPage([a4W, a4H]);
    // Camada de texto pesquisável (opacidade 0) sob a imagem
    const lines = ocrText.split(/\r?\n/).filter((l) => l.trim().length > 0);
    let yCursor = a4H - 40;
    for (const line of lines.slice(0, 60)) {
      page.drawText(safePdfText(line.slice(0, 120), true), {
        x: 28,
        y: Math.max(24, yCursor),
        size: 9,
        font,
        color: rgb(0, 0, 0),
        opacity: 0,
      });
      yCursor -= 12;
    }

    page.drawImage(embedded, {
      x: (a4W - drawW) / 2,
      y: (a4H - drawH) / 2,
      width: drawW,
      height: drawH,
    });

    return Buffer.from(await pdfDoc.save());
  }

  public async extractOrRotatePages(
    pdfBuffer: Buffer,
    pageNumbers1Based: number[],
    rotationDegrees: number,
  ): Promise<{ buffer: Buffer; preservesSignature: boolean }> {
    const hasSig = detectPdfDigitalSignature(pdfBuffer);
    const srcDoc = await PDFDocument.load(pdfBuffer);
    const outDoc = await PDFDocument.create();

    const validIndices = pageNumbers1Based
      .map((n) => n - 1)
      .filter((idx) => idx >= 0 && idx < srcDoc.getPageCount());

    if (validIndices.length === 0) {
      throw new AppError('VALIDATION_ERROR', 'Nenhuma página válida selecionada.');
    }

    const copied = await outDoc.copyPages(srcDoc, validIndices);
    for (const p of copied) {
      if (rotationDegrees !== 0) {
        const currentAngle = p.getRotation().angle;
        p.setRotation(degrees((currentAngle + rotationDegrees) % 360));
      }
      outDoc.addPage(p);
    }

    return {
      buffer: Buffer.from(await outDoc.save()),
      preservesSignature: !hasSig,
    };
  }

  public async buildDossier(input: DossierBuildInput): Promise<DossierBuildOutput> {
    const signatureWarnings: string[] = [];
    const preparedDocs: Array<{ title: string; pdfBuffer: Buffer; pageCount: number }> = [];

    for (const item of input.items) {
      const ext = item.extension.toLowerCase();
      if (item.hasDigitalSignature || (ext === '.pdf' && detectPdfDigitalSignature(item.buffer))) {
        signatureWarnings.push(
          `O documento "${item.title}" possui assinatura digital original; a versão consolidada no dossiê não preserva a assinatura criptográfica original.`,
        );
      }

      let pdfBuffer: Buffer;
      if (ext === '.pdf') {
        pdfBuffer = item.buffer;
      } else if (['.png', '.jpg', '.jpeg', '.tif', '.tiff', '.webp'].includes(ext)) {
        pdfBuffer = await this.imageBufferToPdf(item.buffer);
      } else {
        throw new AppError(
          'VALIDATION_ERROR',
          `O item "${item.title}" (${ext}) não pode ser convertido diretamente em PDF neste montador.`,
        );
      }

      const loaded = await PDFDocument.load(pdfBuffer);
      preparedDocs.push({
        title: item.title,
        pdfBuffer,
        pageCount: loaded.getPageCount(),
      });
    }

    const assembleSinglePdf = async (
      docsSlice: typeof preparedDocs,
      volumeLabel?: string,
    ): Promise<{ buffer: Buffer; pageCount: number }> => {
      const outDoc = await PDFDocument.create();
      const font = await embedBestPortugueseFont(outDoc);
      const isCustomFont = fs.existsSync('C:\\Windows\\Fonts\\arial.ttf') || fs.existsSync('C:\\Windows\\Fonts\\segoeui.ttf');

      const indexEntries: Array<{ title: string; startPage: number; pages: number }> = [];
      let currentPageCounter = 1;
      if (input.includeCover) currentPageCounter += 1;
      if (input.includeIndex) currentPageCounter += 1;

      if (input.includeCover) {
        const cover = outDoc.addPage([595.28, 841.89]);
        cover.drawRectangle({
          x: 0,
          y: 730,
          width: 595.28,
          height: 112,
          color: rgb(0.078, 0.149, 0.239),
        });
        cover.drawText(safePdfText(input.officeName, isCustomFont), {
          x: 48,
          y: 785,
          size: 18,
          font,
          color: rgb(0.839, 0.706, 0.478),
        });
        cover.drawText(safePdfText(input.lawyerDisplay, isCustomFont), {
          x: 48,
          y: 760,
          size: 11,
          font,
          color: rgb(1, 1, 1),
        });

        cover.drawText(safePdfText(input.title, isCustomFont), {
          x: 48,
          y: 620,
          size: 22,
          font,
          color: rgb(0.078, 0.149, 0.239),
        });

        if (volumeLabel) {
          cover.drawText(safePdfText(volumeLabel, isCustomFont), {
            x: 48,
            y: 590,
            size: 13,
            font,
            color: rgb(0.3, 0.35, 0.4),
          });
        }

        if (input.clientName) {
          cover.drawText(safePdfText(`Cliente: ${input.clientName}`, isCustomFont), {
            x: 48,
            y: 520,
            size: 13,
            font,
            color: rgb(0.15, 0.18, 0.22),
          });
        }

        if (input.caseTitle) {
          cover.drawText(safePdfText(`Caso: ${input.caseTitle}`, isCustomFont), {
            x: 48,
            y: 495,
            size: 12,
            font,
            color: rgb(0.25, 0.3, 0.35),
          });
        }

        cover.drawText(
          safePdfText(`Gerado em ${new Date().toLocaleDateString('pt-BR')} via JurisFlow`, isCustomFont),
          {
            x: 48,
            y: 72,
            size: 10,
            font,
            color: rgb(0.4, 0.45, 0.5),
          },
        );
      }

      const indexPage = input.includeIndex ? outDoc.addPage([595.28, 841.89]) : null;

      for (const docItem of docsSlice) {
        const src = await PDFDocument.load(docItem.pdfBuffer);
        const copied = await outDoc.copyPages(src, src.getPageIndices());
        indexEntries.push({
          title: docItem.title,
          startPage: currentPageCounter,
          pages: copied.length,
        });
        for (const p of copied) {
          outDoc.addPage(p);
          currentPageCounter += 1;
        }
      }

      if (indexPage) {
        indexPage.drawText(safePdfText('Índice do Dossiê', isCustomFont), {
          x: 48,
          y: 780,
          size: 16,
          font,
          color: rgb(0.078, 0.149, 0.239),
        });
        let y = 740;
        indexEntries.forEach((entry, i) => {
          if (y < 70) return;
          const line = `${i + 1}. ${entry.title} — Pág. ${entry.startPage} (${entry.pages} pág.)`;
          indexPage.drawText(safePdfText(line.slice(0, 88), isCustomFont), {
            x: 48,
            y,
            size: 10,
            font,
            color: rgb(0.15, 0.18, 0.22),
          });
          y -= 20;
        });
      }

      if (input.includePageNumbers) {
        const allPages = outDoc.getPages();
        const total = allPages.length;
        allPages.forEach((p, idx) => {
          const { width } = p.getSize();
          p.drawText(safePdfText(`Página ${idx + 1} de ${total}`, isCustomFont), {
            x: Math.max(24, width - 110),
            y: 16,
            size: 8.5,
            font,
            color: rgb(0.35, 0.38, 0.42),
          });
        });
      }

      const finalBytes = Buffer.from(await outDoc.save());
      return { buffer: finalBytes, pageCount: outDoc.getPageCount() };
    };

    const baseName = sanitizeWindowsFilename(input.title, 80).replace(/\.pdf$/i, '');

    if (!input.maxVolumeSizeMb) {
      const single = await assembleSinglePdf(preparedDocs);
      return {
        volumes: [
          {
            filename: `${baseName}.pdf`,
            buffer: single.buffer,
            pageCount: single.pageCount,
          },
        ],
        signatureWarnings,
      };
    }

    const maxBytes = input.maxVolumeSizeMb * 1024 * 1024;
    const volumes: DossierBuildOutput['volumes'] = [];
    let currentSlice: typeof preparedDocs = [];

    for (const item of preparedDocs) {
      const candidateSlice = [...currentSlice, item];
      const testBuilt = await assembleSinglePdf(
        candidateSlice,
        `Volume ${volumes.length + 1}`,
      );
      if (currentSlice.length > 0 && testBuilt.buffer.length > maxBytes) {
        const finalized = await assembleSinglePdf(
          currentSlice,
          `Volume ${volumes.length + 1}`,
        );
        volumes.push({
          filename: `${baseName} - Vol ${volumes.length + 1}.pdf`,
          buffer: finalized.buffer,
          pageCount: finalized.pageCount,
        });
        currentSlice = [item];
      } else {
        currentSlice = candidateSlice;
      }
    }

    if (currentSlice.length > 0) {
      const finalized = await assembleSinglePdf(
        currentSlice,
        volumes.length > 0 ? `Volume ${volumes.length + 1}` : undefined,
      );
      volumes.push({
        filename:
          volumes.length > 0
            ? `${baseName} - Vol ${volumes.length + 1}.pdf`
            : `${baseName}.pdf`,
        buffer: finalized.buffer,
        pageCount: finalized.pageCount,
      });
    }

    return { volumes, signatureWarnings };
  }

  /**
   * Tarja definitiva verificada:
   * Reconstrói as páginas atingidas rasterizando o conteúdo textual + retângulos opacos em PNG via sharp
   * e verifica via pdfjs-dist que zero texto extraível permanece nas páginas tarjadas.
   */
  public async applyVerifiedRedaction(
    pdfBuffer: Buffer,
    redactions: Array<{
      page: number;
      xRatio: number;
      yRatio: number;
      widthRatio: number;
      heightRatio: number;
    }>,
  ): Promise<{
    buffer: Buffer;
    verifiedTextRemoved: boolean;
    preservesSignature: boolean;
  }> {
    const hasSig = detectPdfDigitalSignature(pdfBuffer);
    const pdfjsLib = await import('pdfjs-dist/legacy/build/pdf.mjs');
    const rawWorkerFile = require.resolve('pdfjs-dist/legacy/build/pdf.worker.mjs');
    const unpackedWorkerFile = rawWorkerFile.replace(/app\.asar([\\/])/i, 'app.asar.unpacked$1');
    const workerFile = fs.existsSync(unpackedWorkerFile) ? unpackedWorkerFile : rawWorkerFile;
    pdfjsLib.GlobalWorkerOptions.workerSrc = pathToFileURL(workerFile).href;

    const srcPdfLib = await PDFDocument.load(pdfBuffer);
    const outPdf = await PDFDocument.create();

    const loadingTask = pdfjsLib.getDocument({
      data: new Uint8Array(pdfBuffer),
      useSystemFonts: true,
      disableFontFace: true,
    });
    const jsPdf = await loadingTask.promise;

    const targetPages = new Set(redactions.map((r) => r.page));

    try {
      for (let pageNum = 1; pageNum <= srcPdfLib.getPageCount(); pageNum += 1) {
        if (!targetPages.has(pageNum)) {
          const [copied] = await outPdf.copyPages(srcPdfLib, [pageNum - 1]);
          if (copied) outPdf.addPage(copied);
          continue;
        }

        const jsPage = await jsPdf.getPage(pageNum);
        const viewport = jsPage.getViewport({ scale: 2.0 });
        const w = Math.max(400, Math.round(viewport.width));
        const h = Math.max(600, Math.round(viewport.height));

        const textContent = await jsPage.getTextContent();
        const textElements: string[] = [];

        for (const item of textContent.items) {
          if (!('str' in item) || typeof item.str !== 'string' || !item.str.trim()) continue;
          const tx = (item.transform[4] ?? 40) * 2.0;
          const ty = h - (item.transform[5] ?? 40) * 2.0;
          const fontSize = Math.max(12, Math.round(Math.abs(item.transform[0] ?? 10) * 2.0));
          const escaped = item.str
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;');
          textElements.push(
            `<text x="${tx.toFixed(1)}" y="${ty.toFixed(1)}" font-family="Arial, sans-serif" font-size="${fontSize}" fill="#111111">${escaped}</text>`,
          );
        }

        const pageRedactions = redactions.filter((r) => r.page === pageNum);
        const rectElements = pageRedactions.map((r) => {
          const rx = r.xRatio * w;
          const ry = r.yRatio * h;
          const rw = r.widthRatio * w;
          const rh = r.heightRatio * h;
          return `<rect x="${rx.toFixed(1)}" y="${ry.toFixed(1)}" width="${rw.toFixed(1)}" height="${rh.toFixed(1)}" fill="#000000" />`;
        });

        const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">
          <rect width="100%" height="100%" fill="#ffffff" />
          ${textElements.join('\n')}
          ${rectElements.join('\n')}
        </svg>`;

        const rasterPng = await sharp(Buffer.from(svg)).png().toBuffer();
        const embeddedImg = await outPdf.embedPng(rasterPng);
        const origSize = srcPdfLib.getPage(pageNum - 1).getSize();
        const newPage = outPdf.addPage([origSize.width, origSize.height]);
        newPage.drawImage(embeddedImg, {
          x: 0,
          y: 0,
          width: origSize.width,
          height: origSize.height,
        });
      }
    } finally {
      await loadingTask.destroy();
    }

    const outBuffer = Buffer.from(await outPdf.save());

    // Verificação pós-tarja: confirmar que zero texto extraível permanece nas páginas tarjadas
    const verification = await extractPdfTextPages(outBuffer);
    let residualTextFound = false;
    for (const pNum of targetPages) {
      const pageInfo = verification.pages.find((p) => p.page === pNum);
      if (pageInfo && pageInfo.text.trim().length > 0) {
        residualTextFound = true;
      }
    }

    return {
      buffer: outBuffer,
      verifiedTextRemoved: !residualTextFound,
      preservesSignature: !hasSig,
    };
  }

  public async createZipPackage(
    entries: Array<{ archivePath: string; buffer: Buffer }>,
    outputZipPath: string,
  ): Promise<string> {
    fs.mkdirSync(path.dirname(outputZipPath), { recursive: true });
    const tmpZipPath = `${outputZipPath}.${process.pid}.tmp`;

    await new Promise<void>((resolve, reject) => {
      const output = fs.createWriteStream(tmpZipPath);
      const zipfile = new yazl.ZipFile();

      output.on('close', () => resolve());
      output.on('error', (err) => reject(err));
      zipfile.outputStream.on('error', (err) => reject(err));

      zipfile.outputStream.pipe(output);
      for (const entry of entries) {
        const normalized = entry.archivePath.replace(/\\/g, '/').replace(/^\/+/, '');
        zipfile.addBuffer(entry.buffer, normalized);
      }
      zipfile.end();
    });

    fs.renameSync(tmpZipPath, outputZipPath);
    return outputZipPath;
  }

  private async recompressPdfPass(
    sourceBuf: Buffer,
    maxDim: number,
    jpegQuality: number,
    grayscale: boolean,
  ): Promise<{ buffer: Buffer; imagesOptimized: number; pageCount: number }> {
    const srcDoc = await PDFDocument.load(sourceBuf, { ignoreEncryption: true });
    const cleanDoc = await PDFDocument.create();
    const indices = srcDoc.getPageIndices();
    const copied = await cleanDoc.copyPages(srcDoc, indices);
    for (const p of copied) {
      cleanDoc.addPage(p);
    }

    let imagesOptimized = 0;

    for (const [ref, obj] of cleanDoc.context.enumerateIndirectObjects()) {
      if (!(obj instanceof PDFRawStream)) continue;
      const dict = obj.dict;
      if (dict.get(PDFName.of('Subtype')) !== PDFName.of('Image')) continue;

      // Preservar máscaras de imagem / canais alfa para não corromper transparências
      if (
        dict.get(PDFName.of('ImageMask')) ||
        dict.get(PDFName.of('Mask')) ||
        dict.get(PDFName.of('SMask'))
      ) {
        continue;
      }

      const filterName = resolveSingleFilterName(cleanDoc, dict);
      const width = getNumericValue(cleanDoc, dict.get(PDFName.of('Width')));
      const height = getNumericValue(cleanDoc, dict.get(PDFName.of('Height')));
      if (!filterName || !width || !height || width < 32 || height < 32) continue;

      try {
        if (filterName === '/DCTDecode') {
          if (obj.contents.length < 8_192 && !grayscale) continue;
          let pipeline = sharp(Buffer.from(obj.contents)).resize({
            width: maxDim,
            height: maxDim,
            fit: 'inside',
            withoutEnlargement: true,
          });
          if (grayscale) {
            pipeline = pipeline.grayscale();
          }
          const { data, info } = await pipeline
            .jpeg({ quality: jpegQuality, mozjpeg: true })
            .toBuffer({ resolveWithObject: true });

          if (data.length < obj.contents.length) {
            dict.set(PDFName.of('Width'), PDFNumber.of(info.width));
            dict.set(PDFName.of('Height'), PDFNumber.of(info.height));
            dict.set(PDFName.of('BitsPerComponent'), PDFNumber.of(8));
            dict.set(
              PDFName.of('ColorSpace'),
              PDFName.of(info.channels === 1 ? 'DeviceGray' : 'DeviceRGB'),
            );
            dict.set(PDFName.of('Filter'), PDFName.of('DCTDecode'));
            dict.set(PDFName.of('Length'), PDFNumber.of(data.length));
            dict.delete(PDFName.of('DecodeParms'));
            cleanDoc.context.assign(ref, PDFRawStream.of(dict, data));
            imagesOptimized += 1;
          }
        } else if (filterName === '/FlateDecode') {
          const bpc = getNumericValue(cleanDoc, dict.get(PDFName.of('BitsPerComponent'))) ?? 8;
          const channels = resolveSimpleColorChannels(cleanDoc, dict);
          if (bpc !== 8 || !channels || dict.get(PDFName.of('DecodeParms'))) {
            continue;
          }

          const raw = inflateSync(Buffer.from(obj.contents));
          if (raw.length !== width * height * channels) {
            continue;
          }

          let pipeline = sharp(raw, { raw: { width, height, channels } }).resize({
            width: maxDim,
            height: maxDim,
            fit: 'inside',
            withoutEnlargement: true,
          });
          if (grayscale) {
            pipeline = pipeline.grayscale();
          }
          const { data, info } = await pipeline
            .jpeg({ quality: jpegQuality, mozjpeg: true })
            .toBuffer({ resolveWithObject: true });

          if (data.length < obj.contents.length) {
            dict.set(PDFName.of('Width'), PDFNumber.of(info.width));
            dict.set(PDFName.of('Height'), PDFNumber.of(info.height));
            dict.set(PDFName.of('BitsPerComponent'), PDFNumber.of(8));
            dict.set(
              PDFName.of('ColorSpace'),
              PDFName.of(info.channels === 1 ? 'DeviceGray' : 'DeviceRGB'),
            );
            dict.set(PDFName.of('Filter'), PDFName.of('DCTDecode'));
            dict.set(PDFName.of('Length'), PDFNumber.of(data.length));
            dict.delete(PDFName.of('DecodeParms'));
            cleanDoc.context.assign(ref, PDFRawStream.of(dict, data));
            imagesOptimized += 1;
          }
        }
      } catch {
        // Ignora streams de imagem com parâmetros específicos não suportados e mantém original
      }
    }

    const outBytes = await cleanDoc.save({ useObjectStreams: true, addDefaultPage: false });
    return {
      buffer: Buffer.from(outBytes),
      imagesOptimized,
      pageCount: cleanDoc.getPageCount(),
    };
  }

  private async splitPdfBySizeLimit(
    pdfBuffer: Buffer,
    targetBytes: number,
    safeBaseName: string,
  ): Promise<PdfOptimizeOutput['volumes']> {
    const srcDoc = await PDFDocument.load(pdfBuffer, { ignoreEncryption: true });
    const totalPages = srcDoc.getPageCount();
    const volumes: PdfOptimizeOutput['volumes'] = [];
    const avgBytesPerPage = Math.max(1, Math.floor(pdfBuffer.length / Math.max(1, totalPages)));

    const buildRange = async (startIdx: number, count: number): Promise<Buffer> => {
      const partDoc = await PDFDocument.create();
      const range = Array.from({ length: count }, (_, i) => startIdx + i);
      const copied = await partDoc.copyPages(srcDoc, range);
      for (const p of copied) {
        partDoc.addPage(p);
      }
      return Buffer.from(await partDoc.save({ useObjectStreams: true, addDefaultPage: false }));
    };

    let cursor = 0;
    while (cursor < totalPages) {
      const remaining = totalPages - cursor;
      let count = Math.min(
        remaining,
        Math.max(1, Math.floor((targetBytes * 0.88) / avgBytesPerPage)),
      );
      let candidateBuf = await buildRange(cursor, count);

      while (candidateBuf.length > targetBytes && count > 1) {
        count -= 1;
        candidateBuf = await buildRange(cursor, count);
      }

      while (candidateBuf.length <= targetBytes && cursor + count < totalPages) {
        const nextBuf = await buildRange(cursor, count + 1);
        if (nextBuf.length <= targetBytes) {
          count += 1;
          candidateBuf = nextBuf;
        } else {
          break;
        }
      }

      const partNum = volumes.length + 1;
      const suffix = ` - Parte ${String(partNum).padStart(2, '0')}.pdf`;
      volumes.push({
        filename: `${safeBaseName.slice(0, 100)}${suffix}`,
        buffer: candidateBuf,
        byteSize: candidateBuf.length,
        pageCount: count,
        withinLimit: candidateBuf.length <= targetBytes,
      });

      cursor += count;
    }

    return volumes;
  }

  /**
   * Compacta e otimiza um PDF para protocolo em sistemas judiciais/administrativos
   * (PJe 1,5 MB, e-Proc 3 MB, Meu INSS 5 MB ou limite customizado), podendo dividir
   * automaticamente em volumes sem alterar o arquivo original.
   */
  public async optimizePdfForFiling(
    pdfBuffer: Buffer,
    options: PdfOptimizeOptions,
  ): Promise<PdfOptimizeOutput> {
    const hasSig = detectPdfDigitalSignature(pdfBuffer);
    const targetMaxMb = resolvePresetLimitMb(options.preset, options.customMaxSizeMb);
    const targetBytes = Math.floor(targetMaxMb * 1_000_000);
    const originalBytes = pdfBuffer.length;
    const safeBaseName = sanitizeWindowsFilename(options.outputBaseName, 96).replace(/\.pdf$/i, '');

    const signatureWarning = hasSig
      ? 'O PDF original possui assinatura digital; a cópia otimizada para protocolo não preserva a assinatura criptográfica original (que permanece intacta no cofre).'
      : null;

    const srcCheck = await PDFDocument.load(pdfBuffer, { ignoreEncryption: true });
    const srcPageCount = srcCheck.getPageCount();
    if (srcPageCount === 0) {
      throw new AppError('VALIDATION_ERROR', 'O PDF selecionado não possui páginas válidas.');
    }

    let bestBuffer = pdfBuffer;
    let totalImagesOptimized = 0;
    let strategyApplied = 'reempacotamento_estrutural';

    const passes: Array<{ label: string; maxDim: number; quality: number }> = [
      { label: 'compactacao_equilibrada', maxDim: 1650, quality: 78 },
      { label: 'compactacao_media', maxDim: 1300, quality: 60 },
      { label: 'compactacao_alta', maxDim: 1000, quality: 45 },
    ];

    for (const pass of passes) {
      const result = await this.recompressPdfPass(
        pdfBuffer,
        pass.maxDim,
        pass.quality,
        options.convertToGrayscale,
      );
      if (
        result.buffer.length < bestBuffer.length ||
        (bestBuffer === pdfBuffer && options.convertToGrayscale && result.imagesOptimized > 0)
      ) {
        bestBuffer = result.buffer;
        totalImagesOptimized = Math.max(totalImagesOptimized, result.imagesOptimized);
        strategyApplied = pass.label;
      }
      if (bestBuffer.length <= targetBytes) {
        break;
      }
    }

    if (totalImagesOptimized > 0) {
      strategyApplied = `${strategyApplied}_imagens_otimizadas(${totalImagesOptimized})`;
    }

    let volumes: PdfOptimizeOutput['volumes'];
    if (bestBuffer.length > targetBytes && options.splitIfExceedsLimit && srcPageCount > 1) {
      volumes = await this.splitPdfBySizeLimit(bestBuffer, targetBytes, safeBaseName);
      strategyApplied = `${strategyApplied}_divisao_volumes(${volumes.length})`;
    } else {
      volumes = [
        {
          filename: `${safeBaseName}.pdf`,
          buffer: bestBuffer,
          byteSize: bestBuffer.length,
          pageCount: srcPageCount,
          withinLimit: bestBuffer.length <= targetBytes,
        },
      ];
    }

    const finalTotalBytes = volumes.reduce((acc, v) => acc + v.byteSize, 0);
    const reductionPercent =
      originalBytes > 0
        ? Math.max(0, Math.round(((originalBytes - finalTotalBytes) / originalBytes) * 1000) / 10)
        : 0;

    return {
      targetMaxMb,
      targetMaxBytes: targetBytes,
      originalBytes,
      finalTotalBytes,
      reductionPercent,
      meetsLimit: volumes.every((v) => v.withinLimit),
      strategyApplied,
      signatureWarning,
      volumes,
    };
  }
}
