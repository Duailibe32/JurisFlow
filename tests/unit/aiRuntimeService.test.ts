import { describe, expect, it } from 'vitest';
import { aiModelNameSchema } from '@shared/schemas/ai';
import { AiRuntimeService } from '@services/aiRuntimeService';

describe('AiRuntimeService & Central de Dependências de IA', () => {
  it('valida nomes seguros de modelos e bloqueia caracteres de injeção', () => {
    expect(aiModelNameSchema.safeParse('qwen2.5:7b').success).toBe(true);
    expect(aiModelNameSchema.safeParse('llama3.2:3b').success).toBe(true);
    expect(aiModelNameSchema.safeParse('llama3.1:8b; rm -rf /').success).toBe(false);
    expect(aiModelNameSchema.safeParse('modelo com espaco').success).toBe(false);
  });

  it('inspeciona ambiente local com fetch mockado e bloqueia SSRF externo', async () => {
    const mockFetch = async () =>
      new Response(
        JSON.stringify({
          models: [{ name: 'qwen2.5:7b', size: 4_700_000_000, modified_at: '2026-12-01T00:00:00Z' }],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );

    const runtime = new AiRuntimeService(mockFetch);
    const status = await runtime.inspectEnvironment('http://127.0.0.1:11434');

    expect(status.totalRamGb).toBeGreaterThanOrEqual(1);
    expect(status.ollamaRunning).toBe(true);
    expect(status.ollamaInstalled).toBe(true);
    expect(status.installedModels).toHaveLength(1);
    expect(status.installedModels[0]?.name).toBe('qwen2.5:7b');
    expect(status.recommendedModels.some((m) => m.name === 'qwen2.5:7b')).toBe(true);

    await expect(runtime.inspectEnvironment('https://evil.example.com:11434')).rejects.toThrow();
  });

  it('executa streaming de pullModel com progresso percentual e remove modelo via deleteModel', async () => {
    const events: Array<{ percent: number | null; status: string; done: boolean }> = [];
    const encoder = new TextEncoder();

    const mockFetch = async (url: string | URL | Request, init?: RequestInit) => {
      const target = String(url);
      if (target.endsWith('/api/pull') && init?.method === 'POST') {
        const stream = new ReadableStream({
          start(controller) {
            controller.enqueue(
              encoder.encode('{"status":"baixando modelo","completed":50,"total":100}\n'),
            );
            controller.enqueue(
              encoder.encode('{"status":"verificando sha256","completed":100,"total":100}\n'),
            );
            controller.close();
          },
        });
        return new Response(stream, { status: 200 });
      }
      if (target.endsWith('/api/delete') && init?.method === 'DELETE') {
        return new Response('', { status: 200 });
      }
      return new Response('not found', { status: 404 });
    };

    const runtime = new AiRuntimeService(mockFetch);
    const pullRes = await runtime.pullModel('qwen2.5:7b', 'http://127.0.0.1:11434', (evt) => {
      events.push({ percent: evt.percent, status: evt.status, done: evt.done });
    });

    expect(pullRes.completed).toBe(true);
    expect(events.some((e) => e.percent === 50)).toBe(true);
    expect(events.some((e) => e.percent === 100 && e.done)).toBe(true);

    const delOk = await runtime.deleteModel('qwen2.5:7b', 'http://127.0.0.1:11434');
    expect(delOk).toBe(true);
  });
});
