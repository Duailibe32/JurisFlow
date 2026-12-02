import fs from 'node:fs';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { AppError } from '@shared/errors';
import type { CloudPathCheckDto } from '@shared/schemas/ipc';

const DANGEROUS_EXPORT_EXTS = new Set(['.exe', '.bat', '.cmd', '.ps1', '.vbs', '.js', '.mjs', '.lnk', '.msi', '.dll']);

function findDeepestExistingAncestor(target: string): string | null {
  let curr = target;
  for (let i = 0; i < 64; i += 1) {
    if (fs.existsSync(curr)) return curr;
    const parent = path.dirname(curr);
    if (parent === curr) break;
    curr = parent;
  }
  return null;
}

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

  // Se o diretório raiz já existe em disco, valida também via realpath contra symlinks/junctions
  if (fs.existsSync(resolvedRoot)) {
    const existingAncestor = findDeepestExistingAncestor(resolvedTarget);
    if (existingAncestor) {
      const realRoot = fs.realpathSync(resolvedRoot);
      const realAncestor = fs.realpathSync(existingAncestor);
      const normRealRoot = process.platform === 'win32' ? realRoot.toLowerCase() : realRoot;
      const normRealAnc = process.platform === 'win32' ? realAncestor.toLowerCase() : realAncestor;
      const realRootSep = normRealRoot.endsWith(path.sep) ? normRealRoot : normRealRoot + path.sep;
      if (normRealAnc !== normRealRoot && !normRealAnc.startsWith(realRootSep)) {
        throw new AppError(
          'SECURITY_ERROR',
          'Acesso negado: symlink ou junction aponta para fora do diretório permitido.',
        );
      }
    }
  }

  return resolvedTarget;
}

/**
 * Valida caminho de exportação solicitado pela interface, bloqueando UNC, extensões executáveis e pastas internas protegidas.
 */
export function assertSafeExportPath(targetPath: string, forbiddenRoots: string[] = []): string {
  const trimmed = targetPath.trim();
  if (!trimmed || trimmed.includes('\0')) {
    throw new AppError('VALIDATION_ERROR', 'Caminho de exportação inválido.');
  }
  if (/^[\\/]{2}/.test(trimmed)) {
    throw new AppError('SECURITY_ERROR', 'Caminhos de rede UNC não são permitidos para exportação direta.');
  }
  const resolved = path.resolve(trimmed);
  const ext = path.extname(resolved).toLowerCase();
  if (DANGEROUS_EXPORT_EXTS.has(ext)) {
    throw new AppError('SECURITY_ERROR', `Extensão não permitida para exportação (${ext}).`);
  }
  const realCandidate = (candidate: string) => {
    const ancestor = findDeepestExistingAncestor(candidate);
    return ancestor
      ? path.resolve(fs.realpathSync(ancestor), path.relative(ancestor, candidate))
      : candidate;
  };
  const realTarget = realCandidate(resolved);
  if (/^[\\/]{2}/.test(realTarget) || (process.platform === 'win32' && resolved.slice(2).includes(':'))) {
    throw new AppError('SECURITY_ERROR', 'Destino de exportação não permitido.');
  }
  for (const root of forbiddenRoots) {
    if (!root) continue;
    const resolvedRoot = path.resolve(root);
    const contains = (parent: string, candidate: string) => {
      const relative = path.relative(parent, candidate);
      return relative === '' || (relative !== '..' &&
        !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative));
    };
    if (contains(resolvedRoot, resolved) || contains(realCandidate(resolvedRoot), realTarget)) {
      throw new AppError(
        'SECURITY_ERROR',
        'Não é permitido exportar diretamente para diretórios internos protegidos do cofre.',
      );
    }
  }
  return resolved;
}

export function publishNewFile(targetPath: string, data: Buffer, forbiddenRoots: string[] = []): void {
  const target = assertSafeExportPath(targetPath, forbiddenRoots);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  const temporary = path.join(path.dirname(target), '.jurisflow-' + randomUUID() + '.tmp');
  try {
    fs.writeFileSync(temporary, data, { flag: 'wx' });
    fs.linkSync(temporary, assertSafeExportPath(target, forbiddenRoots));
  } finally {
    fs.rmSync(temporary, { force: true, recursive: false });
  }
}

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
