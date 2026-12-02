import { z } from 'zod';

export const aiProviderSchema = z.enum(['ollama', 'gemini', 'openai', 'anthropic']);
export const aiPromptPurposeSchema = z.enum([
  'case_summary',
  'chronology',
  'contradictions',
  'hearing_script',
  'petition_review',
  'pericia_quesitos',
  'contestacao_impugnacao',
  'client_meeting_brief',
  'free_question',
]);

export const aiConfigSaveSchema = z.object({
  enabled: z.boolean(),
  activeProvider: aiProviderSchema,
  modelName: z.string().trim().min(1).max(120),
  ollamaBaseUrl: z.string().trim().min(7).max(200).default('http://127.0.0.1:11434'),
  allowExternalCloud: z.boolean(),
  apiKeyUpdates: z
    .partialRecord(aiProviderSchema, z.string().max(400).nullable())
    .optional(),
});

export const aiTestConnectionSchema = z.object({
  provider: aiProviderSchema,
});

export const aiModelNameSchema = z
  .string()
  .trim()
  .regex(/^[a-zA-Z0-9._:/-]{2,80}$/, 'Nome de modelo inválido.');

export const aiPullModelSchema = z.object({
  modelName: aiModelNameSchema,
  ollamaBaseUrl: z.string().trim().optional(),
});

export const aiDeleteModelSchema = z.object({
  modelName: aiModelNameSchema,
  ollamaBaseUrl: z.string().trim().optional(),
});

export const aiRuntimeStatusQuerySchema = z
  .object({
    ollamaBaseUrl: z.string().trim().optional(),
  })
  .optional();

export interface AiInstalledModelDto {
  name: string;
  sizeBytes: number;
  modifiedAt: string;
}

export interface AiRecommendedModelDto {
  name: string;
  title: string;
  sizeLabel: string;
  minRamGb: number;
  badge: string;
  description: string;
  recommendedForPtBr: boolean;
}

export interface AiRuntimeStatusDto {
  totalRamGb: number;
  wingetAvailable: boolean;
  ollamaInstalled: boolean;
  ollamaExecutablePath: string | null;
  ollamaRunning: boolean;
  ollamaBaseUrl: string;
  installedModels: AiInstalledModelDto[];
  recommendedModels: AiRecommendedModelDto[];
}

export interface AiProgressEventDto {
  kind: 'ollama_install' | 'model_pull';
  modelName?: string;
  status: string;
  percent: number | null;
  completedBytes?: number;
  totalBytes?: number;
  done: boolean;
  error?: string;
}

export const aiRunAnalysisSchema = z.object({
  caseId: z.string().min(1, 'Selecione o caso jurídico.'),
  purpose: aiPromptPurposeSchema,
  userPrompt: z.string().trim().min(2, 'Informe a instrução ou pergunta jurídica.').max(4000),
  authorizedDocumentIds: z.array(z.string().min(1)).max(30).default([]),
  externalConsentConfirmed: z.boolean().default(false),
});

export interface AiProviderKeyStatusDto {
  provider: z.infer<typeof aiProviderSchema>;
  hasApiKey: boolean;
  apiKeyHint: string;
}

export interface AiConfigDto {
  enabled: boolean;
  activeProvider: z.infer<typeof aiProviderSchema>;
  modelName: string;
  ollamaBaseUrl: string;
  allowExternalCloud: boolean;
  providers: AiProviderKeyStatusDto[];
}

export interface AiAuthorizedDocumentDto {
  documentId: string;
  filename: string;
  docTypeCode: string;
  pageCount: number;
  hasText: boolean;
}

export interface AiCitationDto {
  documentId: string;
  filename: string;
  pageNumber: number;
  excerpt: string;
}

export interface AiInjectionAlertDto {
  sourceLabel: string;
  category: 'instruction_override' | 'secret_exfiltration' | 'boundary_breakout';
  matchedPattern: string;
  severity: 'high' | 'medium';
}

export interface AiRequestRecordDto {
  id: string;
  provider: z.infer<typeof aiProviderSchema>;
  modelName: string;
  caseId: string | null;
  caseTitle: string | null;
  promptPurpose: z.infer<typeof aiPromptPurposeSchema>;
  userPrompt: string;
  referencedDocumentIds: string[];
  citations: AiCitationDto[];
  injectionAlerts: AiInjectionAlertDto[];
  externalConsentConfirmed: boolean;
  responseText: string;
  status: 'completed' | 'blocked' | 'error';
  errorMessage: string;
  createdAt: string;
}
