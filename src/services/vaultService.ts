import fs from 'node:fs';
import path from 'node:path';
import { AppError } from '@shared/errors';
import { decryptBuffer, encryptBuffer, sha256Hex } from '@security/crypto';
import { assertPathInsideRoot } from '@security/pathGuard';

export const DEFAULT_MAX_FILE_BYTES = 100 * 1024 * 1024; // 100 MB

export const SUPPORTED_EXTENSIONS = new Set([
  '.pdf',
  '.jpg',
  '.jpeg',
  '.png',
  '.tif',
  '.tiff',
  '.webp',
  '.docx',
  '.txt',
]);

const MIME_BY_EXT: Record<string, string> = {
  '.pdf': 'application/pdf',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.tif': 'image/tiff',
  '.tiff': 'image/tiff',
  '.webp': 'image/webp',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.txt': 'text/plain',
};

export interface ValidatedFileInfo {
  extension: string;
  mimeType: string;
  byteSize: number;
  sha256: string;
  hasDigitalSignature: boolean;
}

export function detectPdfDigitalSignature(buffer: Buffer): boolean {
  const sample = buffer.toString('latin1');
  const hasSigDict = /\/Type\s*\/Sig\b/.test(sample) || /\/FT\s*\/Sig\b/.test(sample);
  const hasByteRange = /\/ByteRange\s*\[/.test(sample);
  return hasSigDict && hasByteRange;
}

function verifyMagicBytes(ext: string, buf: Buffer): void {
  if (buf.length === 0) {
    throw new AppError('VALIDATION_ERROR', 'O arquivo está vazio (0 bytes).');
  }

  switch (ext) {
    case '.pdf': {
      const header = buf.subarray(0, 1024).toString('latin1');
      if (!header.includes('%PDF-')) {
        throw new AppError('VALIDATION_ERROR', 'Arquivo PDF inválido ou corrompido.');
      }
      break;
    }
    case '.png': {
      const sig = [0x89, 0x50, 0x4e, 0x47];
      if (!sig.every((b, idx) => buf[idx] === b)) {
        throw new AppError('VALIDATION_ERROR', 'Arquivo PNG inválido ou corrompido.');
      }
      break;
    }
    case '.jpg':
    case '.jpeg': {
      if (buf[0] !== 0xff || buf[1] !== 0xd8 || buf[2] !== 0xff) {
        throw new AppError('VALIDATION_ERROR', 'Arquivo JPEG inválido ou corrompido.');
      }
      break;
    }
    case '.webp': {
      if (
        buf.subarray(0, 4).toString('ascii') !== 'RIFF' ||
        buf.subarray(8, 12).toString('ascii') !== 'WEBP'
      ) {
        throw new AppError('VALIDATION_ERROR', 'Arquivo WEBP inválido ou corrompido.');
      }
      break;
    }
    case '.tif':
    case '.tiff': {
      const le = buf[0] === 0x49 && buf[1] === 0x49 && buf[2] === 0x2a && buf[3] === 0x00;
      const be = buf[0] === 0x4d && buf[1] === 0x4d && buf[2] === 0x00 && buf[3] === 0x2a;
      if (!le && !be) {
        throw new AppError('VALIDATION_ERROR', 'Arquivo TIFF inválido ou corrompido.');
      }
      break;
    }
    case '.docx': {
      // DOCX é um arquivo ZIP (PK\x03\x04)
      if (buf[0] !== 0x50 || buf[1] !== 0x4b) {
        throw new AppError('VALIDATION_ERROR', 'Arquivo DOCX inválido ou corrompido.');
      }
      break;
    }
    case '.txt': {
      // Rejeitar bytes nulos típicos de binário disfarçado de .txt
      if (buf.subarray(0, 4096).includes(0x00)) {
        throw new AppError('VALIDATION_ERROR', 'Arquivo TXT contém conteúdo binário inválido.');
      }
      break;
    }
    default:
      throw new AppError('VALIDATION_ERROR', `Extensão não suportada: ${ext}`);
  }
}

export class VaultService {
  public validateFileBuffer(
    filename: string,
    buffer: Buffer,
    maxBytes = DEFAULT_MAX_FILE_BYTES,
  ): ValidatedFileInfo {
    const ext = path.extname(filename).toLowerCase();
    if (!SUPPORTED_EXTENSIONS.has(ext)) {
      throw new AppError(
        'VALIDATION_ERROR',
        `Formato não aceito (${ext || 'sem extensão'}). Formatos aceitos: PDF, JPG, PNG, TIFF, WEBP, DOCX e TXT.`,
      );
    }

    if (buffer.length > maxBytes) {
      throw new AppError(
        'VALIDATION_ERROR',
        `Arquivo excede o limite configurado (${Math.round(maxBytes / (1024 * 1024))} MB).`,
      );
    }

    verifyMagicBytes(ext, buffer);

    return {
      extension: ext,
      mimeType: MIME_BY_EXT[ext] ?? 'application/octet-stream',
      byteSize: buffer.length,
      sha256: sha256Hex(buffer),
      hasDigitalSignature: ext === '.pdf' ? detectPdfDigitalSignature(buffer) : false,
    };
  }

  public storeOriginal(
    vaultRootPath: string,
    dek: Buffer,
    plainBuffer: Buffer,
    documentId: string,
    sha256: string,
  ): string {
    const relPath = path.join('vault', 'originals', sha256.slice(0, 2), `${documentId}.enc`);
    const absPath = assertPathInsideRoot(vaultRootPath, relPath);
    if (fs.existsSync(absPath)) {
      throw new AppError(
        'CONFLICT',
        'Operação bloqueada: tentativa de sobrescrever documento original no cofre.',
      );
    }
    fs.mkdirSync(path.dirname(absPath), { recursive: true });
    const encrypted = encryptBuffer(plainBuffer, dek);
    const tmpPath = `${absPath}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(tmpPath, encrypted);
    fs.renameSync(tmpPath, absPath);
    return relPath.replace(/\\/g, '/');
  }

  public storeDerived(
    vaultRootPath: string,
    dek: Buffer,
    plainBuffer: Buffer,
    versionId: string,
  ): string {
    const relPath = path.join('vault', 'derived', versionId.slice(0, 2), `${versionId}.enc`);
    const absPath = assertPathInsideRoot(vaultRootPath, relPath);
    fs.mkdirSync(path.dirname(absPath), { recursive: true });
    const encrypted = encryptBuffer(plainBuffer, dek);
    const tmpPath = `${absPath}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(tmpPath, encrypted);
    fs.renameSync(tmpPath, absPath);
    return relPath.replace(/\\/g, '/');
  }

  public storeStudioAsset(
    vaultRootPath: string,
    dek: Buffer,
    plainBuffer: Buffer,
    assetKind: string,
    assetId: string,
  ): string {
    const safeKind = assetKind.replace(/[^a-zA-Z0-9_-]/g, '_');
    const relPath = path.join('vault', 'studio', safeKind, `${assetId}.enc`);
    const absPath = assertPathInsideRoot(vaultRootPath, relPath);
    fs.mkdirSync(path.dirname(absPath), { recursive: true });
    const encrypted = encryptBuffer(plainBuffer, dek);
    const tmpPath = `${absPath}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(tmpPath, encrypted);
    fs.renameSync(tmpPath, absPath);
    return relPath.replace(/\\/g, '/');
  }

  public readDecrypted(vaultRootPath: string, dek: Buffer, relPath: string, expectedHash?: string): Buffer {
    const absPath = assertPathInsideRoot(vaultRootPath, relPath);
    if (!fs.existsSync(absPath)) {
      throw new AppError('NOT_FOUND', 'Arquivo cifrado não encontrado no cofre.');
    }
    const encrypted = fs.readFileSync(absPath);
    const plaintext = decryptBuffer(encrypted, dek);
    if (expectedHash && sha256Hex(plaintext) !== expectedHash) {
      plaintext.fill(0);
      throw new AppError('SECURITY_ERROR', 'O conteúdo do arquivo não corresponde ao registro do cofre.');
    }
    return plaintext;
  }
}
