import path from 'node:path';
import { AppError } from '@shared/errors';
import type { CloudPathCheckDto } from '@shared/schemas/ipc';

const WINDOWS_RESERVED_NAMES = new Set([
  'CON',
  'PRN',
  'AUX',
  'NUL',
  'COM1',
  'COM2',
  'COM3',
  'COM4',
  'COM5',
  'COM6',
  'COM7',
  'COM8',
  'COM9',
  'LPT1',
  'LPT2',
  'LPT3',
  'LPT4',
  'LPT5',
  'LPT6',
  'LPT7',
  'LPT8',
  'LPT9',
]);

/**
 * Garante que targetPath esteja estritamente contido dentro de rootDir (prevenção a Path Traversal / Zip-Slip).
 */
export function assertPathInsideRoot(rootDir: string, targetPath: string): string {
  if (targetPath.includes('\0') || rootDir.includes('\0')) {
    throw new AppError('SECURITY_ERROR', 'Caminho contém caractere nulo proibido.');
  }

  const resolvedRoot = path.resolve(rootDir);
  const resolvedTarget = path.resolve(resolvedRoot, targetPath);

  const normalizedRoot =
    process.platform === 'win32' ? resolvedRoot.toLowerCase() : resolvedRoot;
  const normalizedTarget =
    process.platform === 'win32' ? resolvedTarget.toLowerCase() : resolvedTarget;

  const rootWithSep = normalizedRoot.endsWith(path.sep)
    ? normalizedRoot
    : normalizedRoot + path.sep;

  if (normalizedTarget !== normalizedRoot && !normalizedTarget.startsWith(rootWithSep)) {
    throw new AppError(
      'SECURITY_ERROR',
      'Acesso negado: tentativa de saída do diretório permitido.',
    );
  }

  return resolvedTarget;
}

/**
 * Sanitiza nomes de arquivos e pastas para compatibilidade estrita com Windows.
 */
export function sanitizeWindowsFilename(rawName: string, maxLength = 120): string {
  const withoutControl = Array.from(rawName)
    .filter((ch) => ch.charCodeAt(0) >= 32)
    .join('');

  let cleaned = withoutControl
    .replace(/[<>:"/\\|?*]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  // Remover pontos e espaços finais proibidos pelo Windows
  cleaned = cleaned.replace(/[. ]+$/, '');

  if (!cleaned) {
    cleaned = 'arquivo';
  }

  const dotIdx = cleaned.lastIndexOf('.');
  const base = dotIdx > 0 ? cleaned.slice(0, dotIdx) : cleaned;
  const ext = dotIdx > 0 ? cleaned.slice(dotIdx) : '';

  const safeBase = WINDOWS_RESERVED_NAMES.has(base.toUpperCase()) ? `_${base}` : base;

  const maxBaseLen = Math.max(8, maxLength - ext.length);
  const truncatedBase = safeBase.slice(0, maxBaseLen).replace(/[. ]+$/, '');

  return `${truncatedBase || 'arquivo'}${ext}`;
}

/**
 * Detecta diretórios sincronizados por serviços em nuvem que oferecem risco de corrupção a bancos SQLite ativos.
 */
export function detectCloudSyncPath(dirPath: string): CloudPathCheckDto {
  const normalized = path.resolve(dirPath).replace(/\//g, '\\').toLowerCase();

  const providers: Array<{ match: RegExp; name: string }> = [
    { match: /\\onedrive(\s*-\s*[^\\]+)?(\\|$)/i, name: 'OneDrive' },
    { match: /\\dropbox(\\|$)/i, name: 'Dropbox' },
    { match: /\\google\s*drive(\\|$)|\\meu\s*drive(\\|$)|\\my\s*drive(\\|$)/i, name: 'Google Drive' },
    { match: /\\iclouddrive(\\|$)/i, name: 'iCloud Drive' },
  ];

  for (const p of providers) {
    if (p.match.test(normalized)) {
      return {
        isCloudSynced: true,
        provider: p.name,
        warning: `A pasta selecionada está dentro do ${p.name}. Nunca armazene o banco SQLite ativo em pastas sincronizadas em nuvem, pois há risco de bloqueio de arquivo, corrupção e exposição externa de dados sigilosos.`,
      };
    }
  }

  return { isCloudSynced: false };
}
