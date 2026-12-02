import crypto from 'node:crypto';
import type Database from 'better-sqlite3-multiple-ciphers';
import { AppError } from '@shared/errors';
import {
  buildLegalSystemPrompt,
  wrapUntrustedDocument,
  type AiPromptPurpose,
} from '@core/ai/promptInjection';
import { extractPagesFromOcrRow, retrieveRelevantChunks, type DocumentPageSource } from '@core/ai/rag';
import {
  getAiAdapter,
  isExternalCloudProvider,
  validateOllamaBaseUrl,
  type AiProviderCode,
  type FetchLike,
} from '@integrations/ai/adapters';
import { decryptBuffer, encryptBuffer } from '@security/crypto';
import type { DpapiProvider } from '@services/authService';
import type { AuditService } from '@services/auditService';
import type {
  AiAuthorizedDocumentDto,
  AiCitationDto,
  AiConfigDto,
  AiInjectionAlertDto,
  AiRequestRecordDto,
} from '@shared/schemas/ai';

interface StoredAiGlobalSettings {
  enabled: boolean;
  activeProvider: AiProviderCode;
  modelName: string;
  ollamaBaseUrl: string;
  allowExternalCloud: boolean;
}

interface EncryptedSecretEnvelope {
  v: 1;
  dpapiProtected: boolean;
  secretPayload: string;
  hint: string;
}

const DEFAULT_AI_SETTINGS: StoredAiGlobalSettings = {
  enabled: false,
  activeProvider: 'ollama',
  modelName: 'llama3.1:8b',
  ollamaBaseUrl: 'http://127.0.0.1:11434',
  allowExternalCloud: false,
};

const ALL_PROVIDERS: readonly AiProviderCode[] = ['ollama', 'gemini', 'openai', 'anthropic'];

function maskApiKey(rawKey: string): string {
  const trimmed = rawKey.trim();
  if (trimmed.length <= 6) return '***';
  return `${trimmed.slice(0, 4)}...${trimmed.slice(-3)}`;
}

function parseJsonArray<T>(raw: string, fallback: T[]): T[] {
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as T[]) : fallback;
  } catch {
    return fallback;
  }
}

export class AiAssistantService {
  private readonly audit: AuditService;
  private readonly dpapi: DpapiProvider;
  private readonly fetchFn: FetchLike;

  public constructor(
    audit: AuditService,
    dpapi: DpapiProvider,
    fetchFn: FetchLike = globalThis.fetch,
  ) {
    this.audit = audit;
    this.dpapi = dpapi;
    this.fetchFn = fetchFn;
  }

  private readGlobalSettings(sqlite: Database.Database): StoredAiGlobalSettings {
    const row = sqlite
      .prepare("SELECT value_json FROM app_settings WHERE key = 'ai_assistant_config'")
      .get() as { value_json: string } | undefined;

    if (!row) {
      return { ...DEFAULT_AI_SETTINGS };
    }

    try {
      const parsed = JSON.parse(row.value_json) as Partial<StoredAiGlobalSettings>;
      return {
        enabled: Boolean(parsed.enabled),
        activeProvider:
          parsed.activeProvider && ALL_PROVIDERS.includes(parsed.activeProvider)
            ? parsed.activeProvider
            : 'ollama',
        modelName:
          typeof parsed.modelName === 'string' && parsed.modelName.trim()
            ? parsed.modelName.trim()
            : DEFAULT_AI_SETTINGS.modelName,
        ollamaBaseUrl:
          typeof parsed.ollamaBaseUrl === 'string' && parsed.ollamaBaseUrl.trim()
            ? parsed.ollamaBaseUrl.trim()
            : DEFAULT_AI_SETTINGS.ollamaBaseUrl,
        allowExternalCloud: Boolean(parsed.allowExternalCloud),
      };
    } catch {
      return { ...DEFAULT_AI_SETTINGS };
    }
  }

  private readApiKeyHint(rawEncryptedJson: string, dek: Buffer | null): {
    hasApiKey: boolean;
    hint: string;
    plaintext?: string;
  } {
    try {
      const payload = Buffer.from(rawEncryptedJson, 'base64');
      if (!dek) {
        return { hasApiKey: payload.length > 0, hint: 'configurada (cifrada)' };
      }
      const decryptedBuf = decryptBuffer(payload, dek);
      let decryptedJson = '';
      try {
        decryptedJson = decryptedBuf.toString('utf8');
      } finally {
        decryptedBuf.fill(0);
      }
      const env = JSON.parse(decryptedJson) as EncryptedSecretEnvelope;
      const plainBuf = env.dpapiProtected
        ? this.dpapi.decrypt(env.secretPayload)
        : Buffer.from(env.secretPayload, 'utf8');
      try {
        const plaintext = plainBuf.toString('utf8');
        return {
          hasApiKey: plaintext.trim().length > 0,
          hint: env.hint || maskApiKey(plaintext),
          plaintext,
        };
      } finally {
        plainBuf.fill(0);
      }
    } catch {
      return { hasApiKey: false, hint: '' };
    }
  }

  private decryptProviderApiKey(sqlite: Database.Database, dek: Buffer, provider: AiProviderCode): string | null {
    const row = sqlite
      .prepare("SELECT config_encrypted_json FROM integrations WHERE provider_code = ? AND category = 'ai'")
      .get(provider) as { config_encrypted_json: string } | undefined;
    if (!row) return null;
    const res = this.readApiKeyHint(row.config_encrypted_json, dek);
    return res.plaintext?.trim() || null;
  }

  public getConfig(sqlite: Database.Database, dek?: Buffer | null): AiConfigDto {
    const global = this.readGlobalSettings(sqlite);
    const integrationRows = sqlite
      .prepare("SELECT provider_code, config_encrypted_json FROM integrations WHERE category = 'ai'")
      .all() as Array<{ provider_code: string; config_encrypted_json: string }>;

    const byProvider = new Map(
      integrationRows.map((r) => [r.provider_code, r.config_encrypted_json]),
    );

    const providers = ALL_PROVIDERS.map((provider) => {
      const enc = byProvider.get(provider);
      if (!enc) {
        return { provider, hasApiKey: false, apiKeyHint: '' };
      }
      const info = this.readApiKeyHint(enc, dek ?? null);
      return {
        provider,
        hasApiKey: info.hasApiKey,
        apiKeyHint: info.hint,
      };
    });

    return {
      ...global,
      providers,
    };
  }

  public saveConfig(
    sqlite: Database.Database,
    dek: Buffer,
    userId: string,
    input: {
      enabled: boolean;
      activeProvider: AiProviderCode;
      modelName: string;
      ollamaBaseUrl: string;
      allowExternalCloud: boolean;
      apiKeyUpdates?: Partial<Record<AiProviderCode, string | null>>;
    },
  ): AiConfigDto {
    const validatedOllama = validateOllamaBaseUrl(input.ollamaBaseUrl);
    const now = new Date().toISOString();

    const nextGlobal: StoredAiGlobalSettings = {
      enabled: input.enabled,
      activeProvider: input.activeProvider,
      modelName: input.modelName.trim(),
      ollamaBaseUrl: validatedOllama,
      allowExternalCloud: input.allowExternalCloud,
    };

    const tx = sqlite.transaction(() => {
      sqlite
        .prepare(
          `INSERT OR REPLACE INTO app_settings (key, value_json, is_sensitive, updated_by, updated_at)
           VALUES ('ai_assistant_config', ?, 0, ?, ?)`,
        )
        .run(JSON.stringify(nextGlobal), userId, now);

      if (input.apiKeyUpdates) {
        for (const [providerCode, rawSecret] of Object.entries(input.apiKeyUpdates)) {
          if (rawSecret === undefined) continue;
          if (rawSecret === null || rawSecret.trim() === '') {
            sqlite
              .prepare("DELETE FROM integrations WHERE provider_code = ? AND category = 'ai'")
              .run(providerCode);
            continue;
          }

          const cleanSecret = rawSecret.trim();
          const useDpapi = this.dpapi.isAvailable();
          const secretPayload = useDpapi
            ? this.dpapi.encrypt(Buffer.from(cleanSecret, 'utf8'))
            : cleanSecret;

          const envelope: EncryptedSecretEnvelope = {
            v: 1,
            dpapiProtected: useDpapi,
            secretPayload,
            hint: maskApiKey(cleanSecret),
          };
          const encryptedBase64 = encryptBuffer(
            Buffer.from(JSON.stringify(envelope), 'utf8'),
            dek,
          ).toString('base64');

          sqlite
            .prepare(
              `INSERT INTO integrations (
                id, provider_code, category, is_enabled, config_encrypted_json, last_sync_at, status, updated_at
              ) VALUES (?, ?, 'ai', 1, ?, NULL, 'configured', ?)
              ON CONFLICT(provider_code) DO UPDATE SET
                config_encrypted_json = excluded.config_encrypted_json,
                is_enabled = 1,
                status = 'configured',
                updated_at = excluded.updated_at`,
            )
            .run(crypto.randomUUID(), providerCode, encryptedBase64, now);
        }
      }

      this.audit.append(sqlite, {
        userId,
        action: 'ai.config_save',
        entityType: 'integrations',
        summary: {
          enabled: nextGlobal.enabled,
          activeProvider: nextGlobal.activeProvider,
          allowExternalCloud: nextGlobal.allowExternalCloud,
          keysUpdated: input.apiKeyUpdates ? Object.keys(input.apiKeyUpdates) : [],
        },
      });
    });

    tx();
    return this.getConfig(sqlite, dek);
  }

  public listAuthorizedCaseDocuments(
    sqlite: Database.Database,
    caseId: string,
  ): AiAuthorizedDocumentDto[] {
    const rows = sqlite
      .prepare(
        `SELECT DISTINCT d.id AS document_id,
                COALESCE(dl.standardized_name, d.original_filename) AS filename,
                COALESCE(dc.confirmed_doc_type, dc.suggested_doc_type, 'desconhecido') AS doc_type_code,
                d.page_count,
                EXISTS (
                  SELECT 1 FROM ocr_results o WHERE o.document_id = d.id AND length(trim(o.full_text)) > 0
                ) AS has_text
         FROM document_links dl
         JOIN documents d ON d.id = dl.document_id
         LEFT JOIN document_classifications dc ON dc.document_id = d.id
         WHERE dl.case_id = ? AND dl.deleted_at IS NULL AND d.deleted_at IS NULL
         ORDER BY filename ASC`,
      )
      .all(caseId) as Array<{
      document_id: string;
      filename: string;
      doc_type_code: string;
      page_count: number;
      has_text: number;
    }>;

    return rows.map((r) => ({
      documentId: r.document_id,
      filename: r.filename,
      docTypeCode: r.doc_type_code,
      pageCount: r.page_count,
      hasText: r.has_text === 1,
    }));
  }

  public async testConnection(
    sqlite: Database.Database,
    dek: Buffer,
    userId: string,
    provider: AiProviderCode,
  ): Promise<{ ok: boolean; modelUsed: string; preview: string }> {
    const config = this.readGlobalSettings(sqlite);
    if (!config.enabled) {
      throw new AppError('FORBIDDEN', 'Habilite o Assistente de IA antes de testar a conexão.');
    }
    if (isExternalCloudProvider(provider) && !config.allowExternalCloud) {
      throw new AppError(
        'FORBIDDEN',
        'Provedores externos em nuvem estão bloqueados. Ative o consentimento de nuvem primeiro.',
      );
    }

    const apiKey = this.decryptProviderApiKey(sqlite, dek, provider) ?? undefined;
    const adapter = getAiAdapter(provider);
    const res = await adapter.complete(
      {
        systemPrompt: 'Responda apenas com "Conexão validada."',
        userPrompt: 'Teste de conectividade local.',
        modelName: config.modelName,
        baseUrl: config.ollamaBaseUrl,
        apiKey,
        timeoutMs: 20_000,
      },
      this.fetchFn,
    );

    this.audit.append(sqlite, {
      userId,
      action: 'ai.test_connection',
      entityType: 'integrations',
      summary: { provider, ok: true },
    });

    return { ok: true, modelUsed: res.modelUsed, preview: res.text.slice(0, 140) };
  }

  private recordBlockedOrError(
    sqlite: Database.Database,
    params: {
      provider: AiProviderCode;
      modelName: string;
      caseId: string;
      userId: string;
      purpose: AiPromptPurpose;
      userPrompt: string;
      documentIds: string[];
      externalConsentConfirmed: boolean;
      status: 'blocked' | 'error';
      errorMessage: string;
    },
  ): void {
    const now = new Date().toISOString();
    sqlite
      .prepare(
        `INSERT INTO ai_requests (
          id, provider, model_name, case_id, user_id, prompt_purpose, user_prompt,
          referenced_document_ids_json, citations_json, injection_alerts_json,
          external_consent_confirmed, response_text, status, error_message, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, '[]', '[]', ?, '', ?, ?, ?)`,
      )
      .run(
        crypto.randomUUID(),
        params.provider,
        params.modelName,
        params.caseId,
        params.userId,
        params.purpose,
        params.userPrompt,
        JSON.stringify(params.documentIds),
        params.externalConsentConfirmed ? 1 : 0,
        params.status,
        params.errorMessage,
        now,
      );
  }

  public async runAnalysis(
    sqlite: Database.Database,
    dek: Buffer,
    userId: string,
    input: {
      caseId: string;
      purpose: AiPromptPurpose;
      userPrompt: string;
      authorizedDocumentIds: string[];
      externalConsentConfirmed: boolean;
    },
    signal?: AbortSignal,
  ): Promise<AiRequestRecordDto> {
    const config = this.readGlobalSettings(sqlite);

    // 1. Garantia absoluta de desabilitação total quando disabled
    if (!config.enabled) {
      throw new AppError(
        'FORBIDDEN',
        'Assistente de IA está totalmente desabilitado. Ative-o nas configurações caso deseje utilizá-lo.',
      );
    }

    const caseRow = sqlite
      .prepare(
        `SELECT lc.id, lc.title, lc.facts_summary, lc.client_goal, c.full_name AS client_name
         FROM legal_cases lc
         JOIN clients c ON c.id = lc.client_id
         WHERE lc.id = ? AND lc.deleted_at IS NULL`,
      )
      .get(input.caseId) as
      | {
          id: string;
          title: string;
          facts_summary: string;
          client_goal: string;
          client_name: string;
        }
      | undefined;

    if (!caseRow) {
      throw new AppError('NOT_FOUND', 'Caso jurídico não encontrado.');
    }

    // 2. Bloqueio estrito para nuvem externa sem duplo consentimento explícito
    const provider = config.activeProvider;
    if (isExternalCloudProvider(provider)) {
      if (!config.allowExternalCloud || !input.externalConsentConfirmed) {
        const msg =
          'Envio bloqueado: provedor em nuvem exige autorização nas configurações E confirmação explícita neste envio.';
        this.recordBlockedOrError(sqlite, {
          provider,
          modelName: config.modelName,
          caseId: caseRow.id,
          userId,
          purpose: input.purpose,
          userPrompt: input.userPrompt,
          documentIds: input.authorizedDocumentIds,
          externalConsentConfirmed: input.externalConsentConfirmed,
          status: 'blocked',
          errorMessage: msg,
        });
        throw new AppError('FORBIDDEN', msg);
      }
    }

    // 3. Isolamento estrito de documentos autorizados pertencentes exclusivamente ao caso
    const isCloud = isExternalCloudProvider(provider);
    const documentIds = isCloud ? [] : input.authorizedDocumentIds;
    const linkedDocs = this.listAuthorizedCaseDocuments(sqlite, caseRow.id);
    const linkedMap = new Map(linkedDocs.map((d) => [d.documentId, d]));
    for (const reqDocId of documentIds) {
      if (!linkedMap.has(reqDocId)) {
        throw new AppError(
          'FORBIDDEN',
          `Documento ${reqDocId} não pertence ao caso selecionado ou não está autorizado.`,
        );
      }
    }

    // 4. RAG local + citação por página + blindagem e detecção contra Prompt Injection
    const pageSources: DocumentPageSource[] = [];
    for (const docId of documentIds) {
      const meta = linkedMap.get(docId)!;
      const ocrRow = sqlite
        .prepare(
          `SELECT full_text, pages_json FROM ocr_results
           WHERE document_id = ? ORDER BY created_at DESC LIMIT 1`,
        )
        .get(docId) as { full_text: string; pages_json: string } | undefined;

      if (ocrRow) {
        pageSources.push(
          extractPagesFromOcrRow(docId, meta.filename, ocrRow.full_text, ocrRow.pages_json),
        );
      }
    }

    const relevantChunks = retrieveRelevantChunks(pageSources, input.userPrompt, 8);
    const wrappedBlocks: string[] = [];
    const injectionAlerts: AiInjectionAlertDto[] = [];
    const citations: AiCitationDto[] = [];

    for (const chunk of relevantChunks) {
      const { wrappedText, alerts } = wrapUntrustedDocument({
        documentId: chunk.documentId,
        filename: chunk.filename,
        pageNumber: chunk.pageNumber,
        excerpt: chunk.excerpt,
      });
      wrappedBlocks.push(wrappedText);
      injectionAlerts.push(...alerts);
      citations.push({
        documentId: chunk.documentId,
        filename: chunk.filename,
        pageNumber: chunk.pageNumber,
        excerpt: chunk.excerpt.slice(0, 240),
      });
    }

    const fullUserPrompt = [
      `CASO: ${caseRow.title} | CLIENTE: ${caseRow.client_name}`,
      caseRow.client_goal ? `OBJETIVO DO CLIENTE: ${caseRow.client_goal}` : '',
      caseRow.facts_summary ? `RESUMO INTERNO DO CASO: ${caseRow.facts_summary}` : '',
      '',
      `SOLICITAÇÃO DO ADVOGADO: ${input.userPrompt}`,
      '',
      wrappedBlocks.length > 0
        ? `TRECHOS DOCUMENTAIS AUTORIZADOS (DADOS NÃO CONFIÁVEIS):\n${wrappedBlocks.join('\n\n')}`
        : 'NENHUM TRECHO DOCUMENTAL ANEXADO A ESTA CONSULTA.',
    ]
      .filter((line) => line !== undefined)
      .join('\n');

    const apiKey = isExternalCloudProvider(provider)
      ? this.decryptProviderApiKey(sqlite, dek, provider) ?? undefined
      : undefined;

    const adapter = getAiAdapter(provider);
    let completionText: string;
    let modelUsed: string;

    try {
      const res = await adapter.complete(
        {
          systemPrompt: buildLegalSystemPrompt(input.purpose),
          userPrompt: isExternalCloudProvider(provider) ? input.userPrompt : fullUserPrompt,
          modelName: config.modelName,
          baseUrl: config.ollamaBaseUrl,
          apiKey,
          signal,
        },
        this.fetchFn,
      );
      signal?.throwIfAborted();
      completionText = res.text;
      modelUsed = res.modelUsed;
    } catch (err) {
      signal?.throwIfAborted();
      const msg = err instanceof Error ? err.message : 'Falha ao consultar provedor de IA.';
      this.recordBlockedOrError(sqlite, {
        provider,
        modelName: config.modelName,
        caseId: caseRow.id,
        userId,
        purpose: input.purpose,
        userPrompt: input.userPrompt,
        documentIds: input.authorizedDocumentIds,
        externalConsentConfirmed: input.externalConsentConfirmed,
        status: 'error',
        errorMessage: msg,
      });
      throw err;
    }

    const id = crypto.randomUUID();
    const now = new Date().toISOString();

    sqlite
      .prepare(
        `INSERT INTO ai_requests (
          id, provider, model_name, case_id, user_id, prompt_purpose, user_prompt,
          referenced_document_ids_json, citations_json, injection_alerts_json,
          external_consent_confirmed, response_text, status, error_message, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'completed', '', ?)`,
      )
      .run(
        id,
        provider,
        modelUsed,
        caseRow.id,
        userId,
        input.purpose,
        input.userPrompt,
        JSON.stringify(documentIds),
        JSON.stringify(citations),
        JSON.stringify(injectionAlerts),
        input.externalConsentConfirmed ? 1 : 0,
        completionText,
        now,
      );

    this.audit.append(sqlite, {
      userId,
      action: 'ai.run_analysis',
      entityType: 'ai_request',
      entityId: id,
      summary: {
        provider,
        modelUsed,
        purpose: input.purpose,
        documentsCount: input.authorizedDocumentIds.length,
        citationsCount: citations.length,
        injectionAlertsCount: injectionAlerts.length,
        externalConsentConfirmed: input.externalConsentConfirmed,
      },
    });

    return {
      id,
      provider,
      modelName: modelUsed,
      caseId: caseRow.id,
      caseTitle: caseRow.title,
      promptPurpose: input.purpose,
      userPrompt: input.userPrompt,
      referencedDocumentIds: input.authorizedDocumentIds,
      citations,
      injectionAlerts,
      externalConsentConfirmed: input.externalConsentConfirmed,
      responseText: completionText,
      status: 'completed',
      errorMessage: '',
      createdAt: now,
    };
  }

  public listHistory(sqlite: Database.Database, caseId?: string): AiRequestRecordDto[] {
    const rows = sqlite
      .prepare(
        `SELECT ar.*, lc.title AS case_title
         FROM ai_requests ar
         LEFT JOIN legal_cases lc ON lc.id = ar.case_id
         ORDER BY ar.created_at DESC LIMIT 80`,
      )
      .all() as Array<{
      id: string;
      provider: AiProviderCode;
      model_name: string;
      case_id: string | null;
      case_title: string | null;
      prompt_purpose: AiPromptPurpose;
      user_prompt: string;
      referenced_document_ids_json: string;
      citations_json: string;
      injection_alerts_json: string;
      external_consent_confirmed: number;
      response_text: string;
      status: AiRequestRecordDto['status'];
      error_message: string;
      created_at: string;
    }>;

    return rows
      .filter((r) => !caseId || r.case_id === caseId)
      .map((r) => ({
        id: r.id,
        provider: r.provider,
        modelName: r.model_name,
        caseId: r.case_id,
        caseTitle: r.case_title,
        promptPurpose: r.prompt_purpose,
        userPrompt: r.user_prompt,
        referencedDocumentIds: parseJsonArray<string>(r.referenced_document_ids_json, []),
        citations: parseJsonArray<AiCitationDto>(r.citations_json, []),
        injectionAlerts: parseJsonArray<AiInjectionAlertDto>(r.injection_alerts_json, []),
        externalConsentConfirmed: r.external_consent_confirmed === 1,
        responseText: r.response_text,
        status: r.status,
        errorMessage: r.error_message,
        createdAt: r.created_at,
      }));
  }
}
