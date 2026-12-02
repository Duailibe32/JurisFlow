import { AppError } from '@shared/errors';

export type AiProviderCode = 'ollama' | 'gemini' | 'openai' | 'anthropic';

export interface AiCompletionRequest {
  systemPrompt: string;
  userPrompt: string;
  modelName: string;
  baseUrl?: string;
  apiKey?: string;
  timeoutMs?: number;
  signal?: AbortSignal;
}

export interface AiCompletionResult {
  text: string;
  modelUsed: string;
}

export type FetchLike = typeof fetch;

function requestSignal(req: AiCompletionRequest): AbortSignal {
  const timeout = AbortSignal.timeout(req.timeoutMs ?? 45_000);
  return req.signal ? AbortSignal.any([timeout, req.signal]) : timeout;
}

export function isExternalCloudProvider(provider: AiProviderCode): boolean {
  return provider !== 'ollama';
}

/**
 * Garante que a URL do servidor Ollama aponte exclusivamente para loopback local (anti-SSRF).
 */
export function validateOllamaBaseUrl(rawUrl: string): string {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim() || 'http://127.0.0.1:11434');
  } catch (err) {
    throw new AppError('VALIDATION_ERROR', 'URL do Ollama inválida.', {
      reason: err instanceof Error ? err.message : String(err),
    });
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new AppError('VALIDATION_ERROR', 'Protocolo do Ollama deve ser HTTP ou HTTPS.');
  }

  if (parsed.username || parsed.password) {
    throw new AppError('VALIDATION_ERROR', 'URL do Ollama não deve conter credenciais embutidas.');
  }

  const host = parsed.hostname.toLowerCase();
  if (host !== '127.0.0.1' && host !== 'localhost' && host !== '::1' && host !== '[::1]') {
    throw new AppError(
      'FORBIDDEN',
      'Por segurança local-first, o Ollama aceita apenas endereço local (127.0.0.1 ou localhost).',
    );
  }

  return parsed.origin;
}

export interface AiProviderAdapter {
  readonly code: AiProviderCode;
  complete(req: AiCompletionRequest, fetchFn: FetchLike): Promise<AiCompletionResult>;
}

export class OllamaAdapter implements AiProviderAdapter {
  public readonly code = 'ollama' as const;

  public async complete(req: AiCompletionRequest, fetchFn: FetchLike): Promise<AiCompletionResult> {
    const baseUrl = validateOllamaBaseUrl(req.baseUrl ?? 'http://127.0.0.1:11434');
    const resp = await fetchFn(`${baseUrl}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      redirect: 'error',
      signal: requestSignal(req),
      body: JSON.stringify({
        model: req.modelName,
        stream: false,
        messages: [
          { role: 'system', content: req.systemPrompt },
          { role: 'user', content: req.userPrompt },
        ],
      }),
    });

    if (!resp.ok) {
      throw new AppError('INTERNAL_ERROR', `Ollama respondeu HTTP ${resp.status}.`);
    }

    const data = (await resp.json()) as { message?: { content?: string }; response?: string };
    const text = data.message?.content?.trim() || data.response?.trim() || '';
    if (!text) {
      throw new AppError('INTERNAL_ERROR', 'Resposta vazia recebida do servidor Ollama.');
    }
    return { text, modelUsed: req.modelName };
  }
}

export class GeminiAdapter implements AiProviderAdapter {
  public readonly code = 'gemini' as const;

  public async complete(req: AiCompletionRequest, fetchFn: FetchLike): Promise<AiCompletionResult> {
    if (!req.apiKey) {
      throw new AppError('VALIDATION_ERROR', 'Chave da API Google Gemini não configurada.');
    }
    const model = encodeURIComponent(req.modelName || 'gemini-2.5-flash');
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;

    const resp = await fetchFn(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': req.apiKey,
      },
      signal: requestSignal(req),
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: req.systemPrompt }] },
        contents: [{ role: 'user', parts: [{ text: req.userPrompt }] }],
        generationConfig: { temperature: 0.2 },
      }),
    });

    if (!resp.ok) {
      throw new AppError('INTERNAL_ERROR', `Google Gemini respondeu HTTP ${resp.status}.`);
    }

    const data = (await resp.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const text =
      data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('').trim() ?? '';
    if (!text) {
      throw new AppError('INTERNAL_ERROR', 'Resposta vazia recebida do Google Gemini.');
    }
    return { text, modelUsed: req.modelName || 'gemini-2.5-flash' };
  }
}

export class OpenAiAdapter implements AiProviderAdapter {
  public readonly code = 'openai' as const;

  public async complete(req: AiCompletionRequest, fetchFn: FetchLike): Promise<AiCompletionResult> {
    if (!req.apiKey) {
      throw new AppError('VALIDATION_ERROR', 'Chave da API OpenAI não configurada.');
    }
    const model = req.modelName || 'gpt-4o-mini';
    const resp = await fetchFn('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${req.apiKey}`,
      },
      signal: requestSignal(req),
      body: JSON.stringify({
        model,
        temperature: 0.2,
        messages: [
          { role: 'system', content: req.systemPrompt },
          { role: 'user', content: req.userPrompt },
        ],
      }),
    });

    if (!resp.ok) {
      throw new AppError('INTERNAL_ERROR', `OpenAI respondeu HTTP ${resp.status}.`);
    }

    const data = (await resp.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const text = data.choices?.[0]?.message?.content?.trim() ?? '';
    if (!text) {
      throw new AppError('INTERNAL_ERROR', 'Resposta vazia recebida da OpenAI.');
    }
    return { text, modelUsed: model };
  }
}

export class AnthropicAdapter implements AiProviderAdapter {
  public readonly code = 'anthropic' as const;

  public async complete(req: AiCompletionRequest, fetchFn: FetchLike): Promise<AiCompletionResult> {
    if (!req.apiKey) {
      throw new AppError('VALIDATION_ERROR', 'Chave da API Anthropic Claude não configurada.');
    }
    const model = req.modelName || 'claude-3-5-sonnet-latest';
    const resp = await fetchFn('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': req.apiKey,
        'anthropic-version': '2023-06-01',
      },
      signal: requestSignal(req),
      body: JSON.stringify({
        model,
        max_tokens: 2048,
        temperature: 0.2,
        system: req.systemPrompt,
        messages: [{ role: 'user', content: req.userPrompt }],
      }),
    });

    if (!resp.ok) {
      throw new AppError('INTERNAL_ERROR', `Anthropic Claude respondeu HTTP ${resp.status}.`);
    }

    const data = (await resp.json()) as {
      content?: Array<{ type?: string; text?: string }>;
    };
    const text =
      data.content
        ?.filter((c) => c.type === 'text')
        .map((c) => c.text ?? '')
        .join('')
        .trim() ?? '';
    if (!text) {
      throw new AppError('INTERNAL_ERROR', 'Resposta vazia recebida da Anthropic Claude.');
    }
    return { text, modelUsed: model };
  }
}

export function getAiAdapter(code: AiProviderCode): AiProviderAdapter {
  switch (code) {
    case 'ollama':
      return new OllamaAdapter();
    case 'gemini':
      return new GeminiAdapter();
    case 'openai':
      return new OpenAiAdapter();
    case 'anthropic':
      return new AnthropicAdapter();
  }
}
