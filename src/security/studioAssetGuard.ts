import { PDFDocument } from 'pdf-lib';
import PizZip from 'pizzip';
import sharp from 'sharp';
import { AppError } from '@shared/errors';

export const MAX_STUDIO_IMAGE_BYTES = 15 * 1024 * 1024; // 15 MB
export const MAX_STUDIO_DOC_BYTES = 25 * 1024 * 1024; // 25 MB
export const MAX_DOCX_UNCOMPRESSED_BYTES = 50 * 1024 * 1024; // 50 MB anti zip-bomb

export interface ValidatedRasterAsset {
  format: 'png' | 'jpeg';
  mimeType: 'image/png' | 'image/jpeg';
  extension: '.png' | '.jpg';
  buffer: Buffer;
  widthPx: number;
  heightPx: number;
  sanitizedFromSvg: boolean;
}

export function validateAndSanitizeSvg(rawSvg: string): string {
  if (!rawSvg || !rawSvg.toLowerCase().includes('<svg')) {
    throw new AppError('VALIDATION_ERROR', 'Arquivo SVG inválido: elemento <svg> ausente.');
  }

  const dangerousPatterns: Array<{ pattern: RegExp; reason: string }> = [
    { pattern: /<\s*script\b/i, reason: 'scripts embutidos (<script>)' },
    { pattern: /<\s*foreignObject\b/i, reason: 'objetos HTML externos (<foreignObject>)' },
    { pattern: /<\s*iframe\b|<\s*object\b|<\s*embed\b/i, reason: 'tags embutidas não permitidas' },
    { pattern: /<!ENTITY\b/i, reason: 'declarações XML ENTITY (risco XXE)' },
    { pattern: /\bon[a-z]+\s*=/i, reason: 'atributos de evento JavaScript (on*=)' },
    { pattern: /(?:javascript|vbscript|data:text\/html)\s*:/i, reason: 'URIs executáveis (javascript:/vbscript:)' },
    { pattern: /(?:href|xlink:href)\s*=\s*["']\s*(?:https?:|file:|\/\/)/i, reason: 'referências externas remotas ou locais' },
    { pattern: /@import\b|url\s*\(\s*["']?\s*(?:https?:|file:|\/\/)/i, reason: 'importação CSS externa' },
  ];

  for (const rule of dangerousPatterns) {
    if (rule.pattern.test(rawSvg)) {
      throw new AppError(
        'SECURITY_ERROR',
        `SVG rejeitado pela política de segurança por conter ${rule.reason}.`,
      );
    }
  }

  // Remove DOCTYPE e comentários potencialmente malformados mantendo apenas geometria segura
  return rawSvg
    .replace(/<!DOCTYPE[\s\S]*?>/gi, '')
    .replace(/<\?xml[\s\S]*?\?>/gi, '')
    .trim();
}

export async function sanitizeImageOrSvgBuffer(
  rawBuffer: Buffer,
  ext: string,
): Promise<ValidatedRasterAsset> {
  const lower = ext.toLowerCase();
  if (rawBuffer.length === 0 || rawBuffer.length > MAX_STUDIO_IMAGE_BYTES) {
    throw new AppError(
      'VALIDATION_ERROR',
      'Imagem vazia ou excede o limite de 15 MB para identidade visual.',
    );
  }

  if (lower === '.svg') {
    const cleanSvg = validateAndSanitizeSvg(rawBuffer.toString('utf8'));
    try {
      const pngBuffer = await sharp(Buffer.from(cleanSvg, 'utf8'), { density: 200 })
        .png({ compressionLevel: 9 })
        .toBuffer();
      const meta = await sharp(pngBuffer).metadata();
      if (!meta.width || !meta.height) {
        throw new Error('SVG sem dimensões válidas após rasterização.');
      }
      return {
        format: 'png',
        mimeType: 'image/png',
        extension: '.png',
        buffer: pngBuffer,
        widthPx: meta.width,
        heightPx: meta.height,
        sanitizedFromSvg: true,
      };
    } catch (err) {
      if (err instanceof AppError) throw err;
      throw new AppError(
        'VALIDATION_ERROR',
        'Não foi possível processar o arquivo SVG com segurança. Converta para PNG ou revise a estrutura vetorial.',
      );
    }
  }

  if (lower === '.png') {
    const isPng =
      rawBuffer.length >= 8 &&
      rawBuffer[0] === 0x89 &&
      rawBuffer[1] === 0x50 &&
      rawBuffer[2] === 0x4e &&
      rawBuffer[3] === 0x47;
    if (!isPng) {
      throw new AppError('SECURITY_ERROR', 'Assinatura binária PNG inválida.');
    }
    const meta = await sharp(rawBuffer).metadata();
    if (meta.format !== 'png' || !meta.width || !meta.height) {
      throw new AppError('VALIDATION_ERROR', 'Arquivo PNG corrompido ou ilegível.');
    }
    return {
      format: 'png',
      mimeType: 'image/png',
      extension: '.png',
      buffer: rawBuffer,
      widthPx: meta.width,
      heightPx: meta.height,
      sanitizedFromSvg: false,
    };
  }

  if (lower === '.jpg' || lower === '.jpeg') {
    const isJpg =
      rawBuffer.length >= 3 &&
      rawBuffer[0] === 0xff &&
      rawBuffer[1] === 0xd8 &&
      rawBuffer[2] === 0xff;
    if (!isJpg) {
      throw new AppError('SECURITY_ERROR', 'Assinatura binária JPEG inválida.');
    }
    const meta = await sharp(rawBuffer).metadata();
    if (meta.format !== 'jpeg' || !meta.width || !meta.height) {
      throw new AppError('VALIDATION_ERROR', 'Arquivo JPEG corrompido ou ilegível.');
    }
    return {
      format: 'jpeg',
      mimeType: 'image/jpeg',
      extension: '.jpg',
      buffer: rawBuffer,
      widthPx: meta.width,
      heightPx: meta.height,
      sanitizedFromSvg: false,
    };
  }

  throw new AppError('VALIDATION_ERROR', `Formato de imagem não suportado: ${ext}. Use PNG, JPG ou SVG.`);
}

export function validateSafeDocxBuffer(rawBuffer: Buffer, fileName = ''): PizZip {
  if (fileName.toLowerCase().endsWith('.docm')) {
    throw new AppError('SECURITY_ERROR', 'Arquivos .docm com suporte a macros não são permitidos.');
  }
  if (rawBuffer.length === 0 || rawBuffer.length > MAX_STUDIO_DOC_BYTES) {
    throw new AppError('VALIDATION_ERROR', 'Arquivo DOCX vazio ou acima do limite de 25 MB.');
  }
  const hasZipMagic =
    rawBuffer.length >= 4 &&
    rawBuffer[0] === 0x50 &&
    rawBuffer[1] === 0x4b &&
    rawBuffer[2] === 0x03 &&
    rawBuffer[3] === 0x04;
  if (!hasZipMagic) {
    throw new AppError('SECURITY_ERROR', 'Assinatura ZIP/DOCX inválida.');
  }

  let zip: PizZip;
  try {
    zip = new PizZip(rawBuffer);
  } catch {
    throw new AppError('VALIDATION_ERROR', 'Arquivo DOCX corrompido ou ilegível.');
  }

  let totalUncompressed = 0;
  let hasDocumentXml = false;

  for (const [entryName, entry] of Object.entries(zip.files)) {
    const lowerName = entryName.toLowerCase();
    if (
      lowerName.includes('vbaproject.bin') ||
      lowerName.includes('vbadata.xml') ||
      lowerName.includes('activex/') ||
      lowerName.endsWith('.bin')
    ) {
      throw new AppError(
        'SECURITY_ERROR',
        'Arquivo DOCX rejeitado por conter macros, ActiveX ou binários embutidos.',
      );
    }
    if (lowerName === 'word/document.xml') hasDocumentXml = true;
    if (!entry.dir) {
      const uncompressedSize = entry.asUint8Array().byteLength;
      totalUncompressed += uncompressedSize;
      if (totalUncompressed > MAX_DOCX_UNCOMPRESSED_BYTES) {
        throw new AppError(
          'SECURITY_ERROR',
          'Arquivo DOCX rejeitado por exceder o limite seguro de descompressão (anti zip-bomb).',
        );
      }
    }
  }

  if (!hasDocumentXml) {
    throw new AppError('VALIDATION_ERROR', 'O arquivo não possui estrutura válida word/document.xml.');
  }

  return zip;
}

export async function validateSafePdfBuffer(rawBuffer: Buffer): Promise<{ pageCount: number }> {
  if (rawBuffer.length === 0 || rawBuffer.length > MAX_STUDIO_DOC_BYTES) {
    throw new AppError('VALIDATION_ERROR', 'Arquivo PDF vazio ou acima do limite de 25 MB.');
  }
  const hasPdfMagic = rawBuffer.subarray(0, 5).toString('latin1') === '%PDF-';
  if (!hasPdfMagic) {
    throw new AppError('SECURITY_ERROR', 'Assinatura %PDF- inválida.');
  }
  try {
    const pdf = await PDFDocument.load(rawBuffer, { ignoreEncryption: false });
    const pageCount = pdf.getPageCount();
    if (pageCount <= 0) {
      throw new Error('PDF sem páginas.');
    }
    return { pageCount };
  } catch (err) {
    if (err instanceof AppError) throw err;
    throw new AppError(
      'VALIDATION_ERROR',
      'Não foi possível abrir o PDF com segurança (verifique se não está protegido por senha ou corrompido).',
    );
  }
}
