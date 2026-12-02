import fs from 'node:fs';
import zlib from 'node:zlib';
import { PDFDocument } from 'pdf-lib';
import PizZip from 'pizzip';
import sharp from 'sharp';
import { AppError } from '@shared/errors';

export const MAX_STUDIO_IMAGE_BYTES = 15 * 1024 * 1024; // 15 MB
export const MAX_STUDIO_DOC_BYTES = 25 * 1024 * 1024; // 25 MB
export const MAX_SVG_BYTES = 2 * 1024 * 1024; // 2 MB
export const MAX_DOCX_UNCOMPRESSED_BYTES = 50 * 1024 * 1024; // 50 MB anti zip-bomb
export const MAX_DOCX_ENTRIES = 500;
export const MAX_ZIP_COMPRESSION_RATIO = 100;

export interface ValidatedRasterAsset {
  format: 'png' | 'jpeg';
  mimeType: 'image/png' | 'image/jpeg';
  extension: '.png' | '.jpg';
  buffer: Buffer;
  widthPx: number;
  heightPx: number;
  sanitizedFromSvg: boolean;
}

/**
 * Lê arquivo verificando existência, tipo regular e limite de bytes ANTES de alocar em memória.
 */
export function readBoundedFile(filePath: string, maxBytes: number, label = 'Arquivo'): Buffer {
  let lstat: fs.Stats;
  try {
    lstat = fs.lstatSync(filePath);
  } catch {
    throw new AppError('NOT_FOUND', `${label} não encontrado.`);
  }
  if (lstat.isSymbolicLink()) {
    throw new AppError('SECURITY_ERROR', `${label} simbólico (symlink) não é permitido.`);
  }
  if (!lstat.isFile()) {
    throw new AppError('VALIDATION_ERROR', `O caminho selecionado para ${label.toLowerCase()} não é um arquivo regular.`);
  }
  if (lstat.size <= 0 || lstat.size > maxBytes) {
    const maxMb = Math.max(1, Math.round(maxBytes / (1024 * 1024)));
    throw new AppError(
      'VALIDATION_ERROR',
      `${label} vazio ou excede o limite de ${maxMb} MB antes da leitura.`,
    );
  }
  const fd = fs.openSync(filePath, 'r');
  try {
    const buf = Buffer.allocUnsafe(lstat.size);
    let offset = 0;
    while (offset < lstat.size) {
      const read = fs.readSync(fd, buf, offset, lstat.size - offset, offset);
      if (read === 0) break;
      offset += read;
    }
    if (offset !== lstat.size) {
      throw new AppError('VALIDATION_ERROR', `Falha ao ler completamente ${label.toLowerCase()}.`);
    }
    return buf;
  } finally {
    fs.closeSync(fd);
  }
}

export function validateAndSanitizeSvg(rawSvg: string): string {
  if (!rawSvg || !rawSvg.toLowerCase().includes('<svg')) {
    throw new AppError('VALIDATION_ERROR', 'Arquivo SVG inválido: elemento <svg> ausente.');
  }
  if (Buffer.byteLength(rawSvg, 'utf8') > MAX_SVG_BYTES) {
    throw new AppError('VALIDATION_ERROR', 'Arquivo SVG excede o limite máximo de 2 MB.');
  }
  const elementMatches = rawSvg.match(/<[a-zA-Z]/g);
  if (elementMatches && elementMatches.length > 5000) {
    throw new AppError('SECURITY_ERROR', 'Arquivo SVG excede o limite seguro de complexidade vetorial.');
  }

  const dangerousPatterns: Array<{ pattern: RegExp; reason: string }> = [
    { pattern: /<\s*script\b/i, reason: 'scripts embutidos (<script>)' },
    { pattern: /<\s*foreignObject\b/i, reason: 'objetos HTML externos (<foreignObject>)' },
    { pattern: /<\s*(?:iframe|object|embed|use|image|feImage|animate|set)\b/i, reason: 'tags embutidas ou dinâmicas não permitidas' },
    { pattern: /<!ENTITY\b/i, reason: 'declarações XML ENTITY (risco XXE)' },
    { pattern: /\bon[a-z]+\s*=/i, reason: 'atributos de evento JavaScript (on*=)' },
    { pattern: /(?:javascript|vbscript|data:)\s*/i, reason: 'URIs executáveis ou embutidas não permitidas' },
    { pattern: /(?:href|xlink:href|src)\s*=\s*["']\s*(?:https?:|file:|\/\/)/i, reason: 'referências externas remotas ou locais' },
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
      const pngBuffer = await sharp(Buffer.from(cleanSvg, 'utf8'), {
        density: 200,
        limitInputPixels: 25_000_000,
      })
        .png({ compressionLevel: 9 })
        .toBuffer();
      const meta = await sharp(pngBuffer, { limitInputPixels: 25_000_000 }).metadata();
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
    const meta = await sharp(rawBuffer, { limitInputPixels: 40_000_000 }).metadata();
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
    const meta = await sharp(rawBuffer, { limitInputPixels: 40_000_000 }).metadata();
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

/**
 * Inspeciona o Central Directory do ZIP ANTES de descomprimir qualquer stream,
 * bloqueando macros, path traversal e zip bombs antes de alocar memória.
 */
function inspectZipCentralDirectoryBeforeInflate(rawBuffer: Buffer): void {
  // Localiza End of Central Directory (PK\x05\x06) nos últimos 65 KB
  const minOffset = Math.max(0, rawBuffer.length - 65560);
  let eocdOffset = -1;
  for (let i = rawBuffer.length - 22; i >= minOffset; i -= 1) {
    if (
      rawBuffer[i] === 0x50 &&
      rawBuffer[i + 1] === 0x4b &&
      rawBuffer[i + 2] === 0x05 &&
      rawBuffer[i + 3] === 0x06
    ) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) {
    throw new AppError('SECURITY_ERROR', 'Estrutura ZIP/DOCX inválida (EOCD ausente).');
  }

  const totalEntries = rawBuffer.readUInt16LE(eocdOffset + 10);
  const cdSize = rawBuffer.readUInt32LE(eocdOffset + 12);
  const cdOffset = rawBuffer.readUInt32LE(eocdOffset + 16);

  if (totalEntries > MAX_DOCX_ENTRIES) {
    throw new AppError('SECURITY_ERROR', 'DOCX rejeitado por excesso de entradas ZIP.');
  }
  if (cdOffset + cdSize > rawBuffer.length) {
    throw new AppError('SECURITY_ERROR', 'Diretório central do DOCX inválido ou truncado.');
  }

  let cursor = cdOffset;
  let declaredUncompressedSum = 0;
  let totalActualInflated = 0;
  let hasDocumentXml = false;

  for (let idx = 0; idx < totalEntries; idx += 1) {
    if (cursor + 46 > rawBuffer.length || rawBuffer.readUInt32LE(cursor) !== 0x02014b50) {
      throw new AppError('SECURITY_ERROR', 'Registro central ZIP inválido.');
    }
    const method = rawBuffer.readUInt16LE(cursor + 10);
    const compSize = rawBuffer.readUInt32LE(cursor + 20);
    const uncompSize = rawBuffer.readUInt32LE(cursor + 24);
    const nameLen = rawBuffer.readUInt16LE(cursor + 28);
    const extraLen = rawBuffer.readUInt16LE(cursor + 30);
    const commentLen = rawBuffer.readUInt16LE(cursor + 32);
    const localHeaderOffset = rawBuffer.readUInt32LE(cursor + 42);

    const entryName = rawBuffer.subarray(cursor + 46, cursor + 46 + nameLen).toString('utf8');
    cursor += 46 + nameLen + extraLen + commentLen;

    const lowerName = entryName.toLowerCase();
    if (
      entryName.startsWith('/') ||
      entryName.startsWith('\\') ||
      entryName.includes('..') ||
      /^[a-zA-Z]:/.test(entryName)
    ) {
      throw new AppError('SECURITY_ERROR', 'DOCX rejeitado por caminho inválido em entrada ZIP.');
    }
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

    declaredUncompressedSum += uncompSize;
    if (
      uncompSize > MAX_DOCX_UNCOMPRESSED_BYTES ||
      declaredUncompressedSum > MAX_DOCX_UNCOMPRESSED_BYTES ||
      (uncompSize > 1024 * 1024 && uncompSize / Math.max(1, compSize) > MAX_ZIP_COMPRESSION_RATIO)
    ) {
      throw new AppError(
        'SECURITY_ERROR',
        'Arquivo DOCX rejeitado preventivamente pela proteção anti zip-bomb.',
      );
    }

    // Valida também o tamanho real descomprimido contra size spoofing com maxOutputLength limitado
    if (!entryName.endsWith('/') && localHeaderOffset + 30 <= rawBuffer.length) {
      if (rawBuffer.readUInt32LE(localHeaderOffset) !== 0x04034b50) {
        throw new AppError('SECURITY_ERROR', 'Cabeçalho local ZIP inválido.');
      }
      const lNameLen = rawBuffer.readUInt16LE(localHeaderOffset + 26);
      const lExtraLen = rawBuffer.readUInt16LE(localHeaderOffset + 28);
      const dataStart = localHeaderOffset + 30 + lNameLen + lExtraLen;
      const payload = rawBuffer.subarray(dataStart, dataStart + compSize);
      const remainingBudget = MAX_DOCX_UNCOMPRESSED_BYTES - totalActualInflated;

      if (method === 0) {
        if (payload.length > remainingBudget) {
          throw new AppError('SECURITY_ERROR', 'DOCX excede o limite de descompressão.');
        }
        totalActualInflated += payload.length;
      } else if (method === 8) {
        try {
          const inflated = zlib.inflateRawSync(payload, { maxOutputLength: remainingBudget });
          if (
            inflated.length > 1024 * 1024 &&
            inflated.length / Math.max(1, payload.length) > MAX_ZIP_COMPRESSION_RATIO
          ) {
            throw new AppError('SECURITY_ERROR', 'Taxa de compressão suspeita (anti zip-bomb).');
          }
          totalActualInflated += inflated.length;
        } catch (err) {
          if (err instanceof AppError) throw err;
          throw new AppError(
            'SECURITY_ERROR',
            'Arquivo DOCX rejeitado por exceder limite seguro de descompressão ou estar corrompido.',
          );
        }
      }
    }
  }

  if (!hasDocumentXml) {
    throw new AppError('VALIDATION_ERROR', 'O arquivo não possui estrutura válida word/document.xml.');
  }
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

  inspectZipCentralDirectoryBeforeInflate(rawBuffer);

  try {
    return new PizZip(rawBuffer);
  } catch {
    throw new AppError('VALIDATION_ERROR', 'Arquivo DOCX corrompido ou ilegível.');
  }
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
