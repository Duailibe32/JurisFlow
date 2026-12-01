import { z } from 'zod';

export const aiProviderSchema = z.enum(['ollama', 'gemini', 'openai', 'anthropic']);
export const aiPromptPurposeSchema = z.enum([
  'case_summary',
  'chronology',
  'contradictions',
  'hearing_script',
  'petition_review',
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
