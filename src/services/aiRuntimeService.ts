import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { validateOllamaBaseUrl, type FetchLike } from '@integrations/ai/adapters';
import { AppError } from '@shared/errors';
import type {
  AiInstalledModelDto,
  AiProgressEventDto,
  AiRecommendedModelDto,
  AiRuntimeStatusDto,
} from '@shared/schemas/ai';

const execFileAsync = promisify(execFile);

export const RECOMMENDED_LOCAL_MODELS: readonly AiRecommendedModelDto[] = [
  {
    name: 'llama3.2:3b',
    title: 'Llama 3.2 (3B) — Compacto',
    sizeLabel: '~2,0 GB',
    minRamGb: 8,
    badge: 'Leve / 8 GB+ RAM',
    description: 'Respostas rápidas para resumos curtos e triagem em notebooks com 8 GB de RAM.',
    recommendedForPtBr: false,
  },
  {
    name: 'qwen2.5:7b',
    title: 'Qwen 2.5 (7B) — Jurídico PT-BR',
    sizeLabel: '~4,7 GB',
    minRamGb: 16,
    badge: 'Recomendado PT-BR',
    description: 'Excelente compreensão de texto jurídico em português, cronologias e citações estruturadas.',
    recommendedForPtBr: true,
  },
  {
    name: 'llama3.1:8b',
    title: 'Llama 3.1 (8B) — Versátil',
    sizeLabel: '~4,9 GB',
    minRamGb: 16,
    badge: 'Equilibrado',
    description: 'Bom equilíbrio entre raciocínio jurídico, síntese documental e revisão crítica.',
    recommendedForPtBr: true,
  },
  {
    name: 'gemma2:9b',
    title: 'Gemma 2 (9B) — Alta Precisão',
    sizeLabel: '~5,4 GB',
    minRamGb: 16,
    badge: 'Avançado',
    description: 'Maior precisão argumentativa para análise de contradições e preparação de audiências.',
    recommendedForPtBr: true,
  },
];

async function findExecutablePath(commandName: string, extraCandidates: string[] = []): Promise<string | null> {
  // Prioriza caminhos canônicos confiáveis antes de consultar %PATH% (previne CWD/PATH hijacking no Windows)
  for (const candidate of extraCandidates) {
    if (candidate && fs.existsSync(candidate)) {
      return candidate;
    }
  }

  try {
    const checker = process.platform === 'win32' ? 'where' : 'which';
    const target = process.platform === 'win32' ? `$PATH:${commandName}` : commandName;
    const { stdout } = await execFileAsync(checker, [target], {
      windowsHide: true,
      timeout: 3000,
    });
    const first = stdout
      .split(/\r?\n/)
      .map((l) => l.trim())
      .find(Boolean);
    if (first && fs.existsSync(first)) {
      return first;
    }
  } catch {
    // binário ausente no PATH
  }

  return null;
}

export class AiRuntimeService {
  private readonly fetchFn: FetchLike;

  public constructor(fetchFn: FetchLike = globalThis.fetch) {
    this.fetchFn = fetchFn;
  }

  public async inspectEnvironment(
    rawOllamaBaseUrl = 'http://127.0.0.1:11434',
  ): Promise<AiRuntimeStatusDto> {
    const baseUrl = validateOllamaBaseUrl(rawOllamaBaseUrl || 'http://127.0.0.1:11434');
    const totalRamGb = Math.max(1, Math.round(os.totalmem() / 1024 ** 3));

    const localAppData = process.env['LOCALAPPDATA'] ?? '';
    const programFiles = process.env['ProgramFiles'] ?? '';
    const ollamaCandidates =
      process.platform === 'win32'
        ? [
            path.join(localAppData, 'Programs', 'Ollama', 'ollama.exe'),
            path.join(programFiles, 'Ollama', 'ollama.exe'),
          ]
        : [];

    const [ollamaExe, wingetExe] = await Promise.all([
      findExecutablePath('ollama', ollamaCandidates),
      process.platform === 'win32' ? findExecutablePath('winget') : Promise.resolve(null),
    ]);

    let ollamaRunning = false;
    let installedModels: AiInstalledModelDto[] = [];

    try {
      const response = await this.fetchFn(`${baseUrl}/api/tags`, {
        method: 'GET',
        headers: { 'Content-Type': 'application/json' },
        redirect: 'error',
        signal: AbortSignal.timeout(2000),
      });
      if (response.ok) {
        const data = (await response.json()) as {
          models?: Array<{ name?: string; size?: number; modified_at?: string }>;
        };
        ollamaRunning = true;
        installedModels = Array.isArray(data.models)
          ? data.models
              .filter((m) => typeof m.name === 'string' && m.name.trim().length > 0)
              .map((m) => ({
                name: String(m.name),
                sizeBytes: typeof m.size === 'number' ? m.size : 0,
                modifiedAt: typeof m.modified_at === 'string' ? m.modified_at : '',
              }))
          : [];
      }
    } catch {
      ollamaRunning = false;
      installedModels = [];
    }

    return {
      totalRamGb,
      wingetAvailable: Boolean(wingetExe),
      ollamaInstalled: Boolean(ollamaExe) || ollamaRunning,
      ollamaExecutablePath: ollamaExe,
      ollamaRunning,
      ollamaBaseUrl: baseUrl,
      installedModels,
      recommendedModels: [...RECOMMENDED_LOCAL_MODELS],
    };
  }

  public async installOllama(
    onProgress?: (event: AiProgressEventDto) => void,
  ): Promise<{ started: boolean; message: string }> {
    if (process.platform !== 'win32') {
      throw new AppError(
        'VALIDATION_ERROR',
        'A instalação automática via Winget é suportada apenas no Windows.',
      );
    }

    const wingetExe = await findExecutablePath('winget');
    if (!wingetExe) {
      throw new AppError(
        'VALIDATION_ERROR',
        'Gerenciador Winget indisponível neste Windows. Baixe manualmente em https://ollama.com/download/windows.',
      );
    }

    onProgress?.({
      kind: 'ollama_install',
      status: 'Iniciando instalação oficial do Ollama via Winget...',
      percent: 15,
      done: false,
    });

    return await new Promise((resolve, reject) => {
      const child = spawn(
        wingetExe,
        [
          'install',
          '-e',
          '--id',
          'Ollama.Ollama',
          '--accept-source-agreements',
          '--accept-package-agreements',
        ],
        {
          shell: false,
          windowsHide: true,
        },
      );

      let lastLine = '';
      const emitChunk = (buf: Buffer) => {
        const text = buf.toString('utf8').trim();
        if (!text) return;
        const clean = text.split(/\r?\n/).pop()?.trim() ?? text;
        if (clean) {
          lastLine = clean.slice(0, 140);
          onProgress?.({
            kind: 'ollama_install',
            status: lastLine,
            percent: null,
            done: false,
          });
        }
      };

      child.stdout?.on('data', emitChunk);
      child.stderr?.on('data', emitChunk);

      child.on('error', (err) => {
        onProgress?.({
          kind: 'ollama_install',
          status: 'Falha ao iniciar instalação do Ollama.',
          percent: 0,
          done: true,
          error: err.message,
        });
        reject(new AppError('INTERNAL_ERROR', `Falha ao executar Winget: ${err.message}`));
      });

      child.on('close', (code) => {
        if (code === 0) {
          onProgress?.({
            kind: 'ollama_install',
            status: 'Ollama instalado com sucesso.',
            percent: 100,
            done: true,
          });
          resolve({ started: true, message: 'Ollama instalado com sucesso via Winget.' });
        } else {
          const msg = `Instalação do Ollama finalizou com código ${code ?? -1}. ${lastLine}`.trim();
          onProgress?.({
            kind: 'ollama_install',
            status: msg,
            percent: 0,
            done: true,
            error: msg,
          });
          reject(new AppError('INTERNAL_ERROR', msg));
        }
      });
    });
  }

  public async startOllamaServer(rawOllamaBaseUrl = 'http://127.0.0.1:11434'): Promise<AiRuntimeStatusDto> {
    const initial = await this.inspectEnvironment(rawOllamaBaseUrl);
    if (initial.ollamaRunning) {
      return initial;
    }
    if (!initial.ollamaExecutablePath) {
      throw new AppError(
        'NOT_FOUND',
        'Executável do Ollama não encontrado. Instale o Ollama primeiro.',
      );
    }

    const child = spawn(initial.ollamaExecutablePath, ['serve'], {
      detached: true,
      stdio: 'ignore',
      windowsHide: true,
      shell: false,
    });
    child.unref();

    for (let attempt = 0; attempt < 8; attempt++) {
      await new Promise((r) => setTimeout(r, 500));
      const status = await this.inspectEnvironment(initial.ollamaBaseUrl);
      if (status.ollamaRunning) {
        return status;
      }
    }

    throw new AppError(
      'INTERNAL_ERROR',
      'O servidor Ollama foi iniciado, mas não respondeu em http://127.0.0.1:11434 dentro de 4 segundos.',
    );
  }

  public async pullModel(
    modelName: string,
    rawOllamaBaseUrl = 'http://127.0.0.1:11434',
    onProgress?: (event: AiProgressEventDto) => void,
  ): Promise<{ modelName: string; completed: boolean }> {
    const baseUrl = validateOllamaBaseUrl(rawOllamaBaseUrl || 'http://127.0.0.1:11434');
    const cleanModel = modelName.trim();

    onProgress?.({
      kind: 'model_pull',
      modelName: cleanModel,
      status: `Solicitando download de ${cleanModel}...`,
      percent: 0,
      done: false,
    });

    const response = await this.fetchFn(`${baseUrl}/api/pull`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: cleanModel, stream: true }),
    });

    if (!response.ok) {
      const errText = await response.text().catch(() => '');
      throw new AppError(
        'INTERNAL_ERROR',
        `Ollama rejeitou o download (${response.status}): ${errText.slice(0, 180)}`,
      );
    }

    if (response.body) {
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split(/\r?\n/);
        buffer = lines.pop() ?? '';

        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed) continue;
          try {
            const parsed = JSON.parse(trimmed) as {
              status?: string;
              completed?: number;
              total?: number;
              error?: string;
            };
            if (parsed.error) {
              throw new AppError('INTERNAL_ERROR', parsed.error);
            }
            const percent =
              typeof parsed.total === 'number' &&
              parsed.total > 0 &&
              typeof parsed.completed === 'number'
                ? Math.min(100, Math.round((parsed.completed / parsed.total) * 100))
                : null;
            onProgress?.({
              kind: 'model_pull',
              modelName: cleanModel,
              status: parsed.status ?? 'Baixando camadas do modelo...',
              percent,
              completedBytes: parsed.completed,
              totalBytes: parsed.total,
              done: false,
            });
          } catch (err) {
            if (err instanceof AppError) throw err;
          }
        }
      }
    }

    onProgress?.({
      kind: 'model_pull',
      modelName: cleanModel,
      status: `Modelo ${cleanModel} pronto para uso offline.`,
      percent: 100,
      done: true,
    });

    return { modelName: cleanModel, completed: true };
  }

  public async deleteModel(
    modelName: string,
    rawOllamaBaseUrl = 'http://127.0.0.1:11434',
  ): Promise<boolean> {
    const baseUrl = validateOllamaBaseUrl(rawOllamaBaseUrl || 'http://127.0.0.1:11434');
    const cleanModel = modelName.trim();

    const response = await this.fetchFn(`${baseUrl}/api/delete`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: cleanModel }),
    });

    if (!response.ok) {
      const errText = await response.text().catch(() => '');
      throw new AppError(
        'INTERNAL_ERROR',
        `Não foi possível remover o modelo (${response.status}): ${errText.slice(0, 160)}`,
      );
    }

    return true;
  }
}
