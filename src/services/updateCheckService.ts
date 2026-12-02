import { AppError } from '@shared/errors';
import type { UpdateCheckResultDto } from '@shared/schemas/ipc';

interface SemverParts {
  major: number;
  minor: number;
  patch: number;
  pre: string;
}

function parseSemver(raw: string): SemverParts {
  const cleaned = raw.trim().replace(/^v/i, '');
  const [corePart = '0.0.0', prePart = ''] = cleaned.split('-', 2);
  const [majStr = '0', minStr = '0', patStr = '0'] = corePart.split('.');
  return {
    major: Number.parseInt(majStr, 10) || 0,
    minor: Number.parseInt(minStr, 10) || 0,
    patch: Number.parseInt(patStr, 10) || 0,
    pre: prePart,
  };
}

/**
 * Compara duas versões SemVer (`a` e `b`), retornando `1` se `a > b`, `-1` se `a < b` e `0` se iguais.
 */
export function compareSemver(a: string, b: string): -1 | 0 | 1 {
  const pa = parseSemver(a);
  const pb = parseSemver(b);
  if (pa.major !== pb.major) return pa.major > pb.major ? 1 : -1;
  if (pa.minor !== pb.minor) return pa.minor > pb.minor ? 1 : -1;
  if (pa.patch !== pb.patch) return pa.patch > pb.patch ? 1 : -1;
  if (pa.pre === pb.pre) return 0;
  // Versão estável sem sufixo é maior que pré-release com mesmos números
  if (pa.pre === '' && pb.pre !== '') return 1;
  if (pa.pre !== '' && pb.pre === '') return -1;
  return pa.pre > pb.pre ? 1 : -1;
}

interface GitHubReleaseAssetPayload {
  name?: string;
  browser_download_url?: string;
  size?: number;
}

interface GitHubReleasePayload {
  tag_name?: string;
  name?: string;
  body?: string;
  html_url?: string;
  published_at?: string | null;
  draft?: boolean;
  assets?: GitHubReleaseAssetPayload[];
}

export class UpdateCheckService {
  private readonly repo: string;
  private readonly fetchImpl: typeof fetch;

  public constructor(options?: { repo?: string; fetchImpl?: typeof fetch }) {
    this.repo = options?.repo ?? 'Duailibe32/JurisFlow';
    this.fetchImpl = options?.fetchImpl ?? fetch;
  }

  public async checkLatestRelease(currentVersion: string): Promise<UpdateCheckResultDto> {
    const endpoint = `https://api.github.com/repos/${this.repo}/releases/latest`;
    let response: Response;
    try {
      response = await this.fetchImpl(endpoint, {
        method: 'GET',
        headers: {
          Accept: 'application/vnd.github+json',
          'User-Agent': `JurisFlow-Desktop/${currentVersion}`,
        },
        signal: AbortSignal.timeout(10_000),
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Falha de conexão com o GitHub.';
      throw new AppError(
        'INTERNAL_ERROR',
        `Não foi possível consultar atualizações no GitHub (${msg}). Verifique sua conexão com a internet.`,
      );
    }

    if (response.status === 404) {
      throw new AppError(
        'NOT_FOUND',
        'Nenhuma release pública encontrada no repositório GitHub (ou repositório configurado como privado).',
      );
    }

    if (!response.ok) {
      throw new AppError(
        'INTERNAL_ERROR',
        `O GitHub retornou HTTP ${response.status} ao verificar atualizações.`,
      );
    }

    const data = (await response.json()) as GitHubReleasePayload;
    const rawTag = (data.tag_name ?? '').trim();
    if (!rawTag) {
      throw new AppError(
        'INTERNAL_ERROR',
        'Resposta inválida do GitHub Releases (tag_name ausente).',
      );
    }

    const latestVersion = rawTag.replace(/^v/i, '');
    const updateAvailable = compareSemver(latestVersion, currentVersion) > 0;
    const rawUrl = (data.html_url ?? '').trim();
    const releaseUrl = rawUrl.startsWith('https://')
      ? rawUrl
      : `https://github.com/${this.repo}/releases/latest`;

    const assetUrls = Array.isArray(data.assets)
      ? data.assets
          .filter(
            (a) =>
              typeof a.name === 'string' &&
              typeof a.browser_download_url === 'string' &&
              a.browser_download_url.startsWith('https://'),
          )
          .map((a) => ({
            name: a.name ?? 'arquivo',
            downloadUrl: a.browser_download_url ?? '',
            sizeBytes: typeof a.size === 'number' ? a.size : 0,
          }))
      : [];

    return {
      currentVersion: currentVersion.replace(/^v/i, ''),
      latestVersion,
      updateAvailable,
      releaseName: (data.name ?? rawTag).trim(),
      releaseNotes: (data.body ?? '').trim(),
      releaseUrl,
      publishedAt: data.published_at ?? null,
      assetUrls,
      requiresPreUpdateBackup: true,
      checkedAt: new Date().toISOString(),
    };
  }
}
