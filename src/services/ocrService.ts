import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import mammoth from 'mammoth';
import sharp from 'sharp';
import { createWorker } from 'tesseract.js';
import { AppError } from '@shared/errors';

const require = createRequire(import.meta.url);

export interface ExtractedPageText {
  page: number;
  text: string;
}

export interface TextExtractionResult {
  engine: 'pdf_text' | 'tesseract_por' | 'docx_mammoth' | 'plain_txt';
  language: string;
  fullText: string;
  pages: ExtractedPageText[];
  hasSearchableText: boolean;
  pageCount: number;
  avgConfidence: number;
  processingMs: number;
}

function toUnpackedAsarPath(targetPath: string): string {
  const unpacked = targetPath.replace(/app\.asar([\\/])/i, 'app.asar.unpacked$1');
  return fs.existsSync(unpacked) ? unpacked : targetPath;
}

function resolvePorLangPath(): string {
  try {
    const porPkg = require('@tesseract.js-data/por') as { langPath: string };
    if (porPkg?.langPath) {
      return toUnpackedAsarPath(porPkg.langPath);
    }
  } catch {
    // Fallback para resources/tessdata empacotado
  }
  const resourcesBase =
    typeof (process as { resourcesPath?: string }).resourcesPath === 'string'
      ? path.join((process as { resourcesPath: string }).resourcesPath, 'tessdata')
      : path.resolve(process.cwd(), 'resources', 'tessdata');
  return fs.existsSync(resourcesBase)
    ? resourcesBase
    : path.resolve(process.cwd(), 'resources', 'tessdata');
}

export async function extractPdfTextPages(pdfBuffer: Buffer): Promise<{
  pages: ExtractedPageText[];
  pageCount: number;
  hasSearchableText: boolean;
}> {
  const pdfjsLib = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const workerFile = toUnpackedAsarPath(require.resolve('pdfjs-dist/legacy/build/pdf.worker.mjs'));
  pdfjsLib.GlobalWorkerOptions.workerSrc = pathToFileURL(workerFile).href;

  const loadingTask = pdfjsLib.getDocument({
    data: new Uint8Array(pdfBuffer),
    useSystemFonts: true,
    disableFontFace: true,
  });

  const pdfDoc = await loadingTask.promise;
  try {
    const pages: ExtractedPageText[] = [];
    let totalChars = 0;

    for (let pageNum = 1; pageNum <= pdfDoc.numPages; pageNum += 1) {
      const page = await pdfDoc.getPage(pageNum);
      const textContent = await page.getTextContent();
      const strings = textContent.items
        .map((item) => ('str' in item && typeof item.str === 'string' ? item.str : ''))
        .filter(Boolean);
      const pageText = strings.join(' ').replace(/\s+/g, ' ').trim();
      totalChars += pageText.length;
      pages.push({ page: pageNum, text: pageText });
    }

    return {
      pages,
      pageCount: pdfDoc.numPages,
      hasSearchableText: totalChars >= 15,
    };
  } finally {
    await loadingTask.destroy();
  }
}

export async function runOfflinePortugueseOcrOnImage(
  imageBuffer: Buffer,
): Promise<{ text: string; confidence: number }> {
  // Pré-processa com sharp para PNG limpo em escala de cinza melhorando precisão OCR
  const normalizedPng = await sharp(imageBuffer)
    .rotate()
    .grayscale()
    .normalize()
    .png()
    .toBuffer();

  const langPath = resolvePorLangPath();
  const worker = await createWorker('por', 1, {
    langPath,
    gzip: true,
    cacheMethod: 'none',
    logger: () => {
      // Silencioso para evitar ruído no stdout
    },
  });

  try {
    const result = await worker.recognize(normalizedPng);
    return {
      text: result.data.text.trim(),
      confidence: Math.round(result.data.confidence),
    };
  } finally {
    await worker.terminate();
  }
}

export async function extractDocumentText(
  buffer: Buffer,
  extension: string,
): Promise<TextExtractionResult> {
  const started = Date.now();
  const ext = extension.toLowerCase();

  if (ext === '.txt') {
    const text = buffer.toString('utf8').trim();
    return {
      engine: 'plain_txt',
      language: 'por',
      fullText: text,
      pages: [{ page: 1, text }],
      hasSearchableText: text.length > 0,
      pageCount: 1,
      avgConfidence: 100,
      processingMs: Date.now() - started,
    };
  }

  if (ext === '.docx') {
    const res = await mammoth.extractRawText({ buffer });
    const text = res.value.trim();
    return {
      engine: 'docx_mammoth',
      language: 'por',
      fullText: text,
      pages: [{ page: 1, text }],
      hasSearchableText: text.length > 0,
      pageCount: 1,
      avgConfidence: 100,
      processingMs: Date.now() - started,
    };
  }

  if (ext === '.pdf') {
    try {
      const pdfInfo = await extractPdfTextPages(buffer);
      const fullText = pdfInfo.pages.map((p) => p.text).join('\n').trim();
      return {
        engine: 'pdf_text',
        language: 'por',
        fullText,
        pages: pdfInfo.pages,
        hasSearchableText: pdfInfo.hasSearchableText,
        pageCount: pdfInfo.pageCount,
        avgConfidence: pdfInfo.hasSearchableText ? 98 : 0,
        processingMs: Date.now() - started,
      };
    } catch {
      throw new AppError('VALIDATION_ERROR', 'Não foi possível ler o arquivo PDF (corrompido ou protegido).');
    }
  }

  if (['.png', '.jpg', '.jpeg', '.tif', '.tiff', '.webp'].includes(ext)) {
    const ocr = await runOfflinePortugueseOcrOnImage(buffer);
    return {
      engine: 'tesseract_por',
      language: 'por',
      fullText: ocr.text,
      pages: [{ page: 1, text: ocr.text }],
      hasSearchableText: ocr.text.length > 0,
      pageCount: 1,
      avgConfidence: ocr.confidence,
      processingMs: Date.now() - started,
    };
  }

  throw new AppError('VALIDATION_ERROR', `Tipo não suportado para extração: ${ext}`);
}
