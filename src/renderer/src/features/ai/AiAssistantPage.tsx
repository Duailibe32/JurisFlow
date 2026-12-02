import { useEffect, useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  Bot,
  Cpu,
  Download,
  ExternalLink,
  FileSearch,
  History,
  KeyRound,
  Play,
  RefreshCw,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type {
  AiConfigDto,
  AiProgressEventDto,
  AiRequestRecordDto,
} from '@shared/schemas/ai';
import { Alert, Badge, Switch } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardHeader } from '../../components/ui/Card';
import { FieldLabel, Input, Select } from '../../components/ui/Input';
import { unwrapIpc } from '../../lib/ipc';

type AiTab = 'analyze' | 'deps' | 'settings' | 'history';

const MODEL_PRESETS: Record<AiConfigDto['activeProvider'], readonly string[]> = {
  ollama: ['qwen2.5:7b', 'llama3.2:3b', 'llama3.1:8b', 'gemma2:9b'],
  gemini: ['gemini-2.5-flash', 'gemini-2.5-pro'],
  openai: ['gpt-4o-mini', 'gpt-4o'],
  anthropic: ['claude-sonnet-4-5', 'claude-3-5-haiku-latest'],
};

const PROVIDER_LABELS: Record<AiConfigDto['activeProvider'], string> = {
  ollama: 'Ollama Local (100% offline / localhost)',
  gemini: 'Google Gemini (Nuvem — Opt-in)',
  openai: 'OpenAI GPT (Nuvem — Opt-in)',
  anthropic: 'Anthropic Claude (Nuvem — Opt-in)',
};

const PURPOSE_LABELS: Record<AiRequestRecordDto['promptPurpose'], string> = {
  case_summary: 'Resumo Estruturado do Caso',
  chronology: 'Cronologia Fática',
  contradictions: 'Análise de Contradições e Riscos',
  hearing_script: 'Roteiro de Audiência',
  petition_review: 'Revisão Crítica de Peça',
  pericia_quesitos: 'Gerar Quesitos de Perícia',
  contestacao_impugnacao: 'Checklist de Impugnação à Contestação',
  client_meeting_brief: 'Resumo para Reunião com Cliente',
  free_question: 'Pergunta Jurídica Livre',
};

const QUICK_AI_PRESETS: Array<{
  purpose: AiRequestRecordDto['promptPurpose'];
  title: string;
  subtitle: string;
  prompt: string;
}> = [
  {
    purpose: 'pericia_quesitos',
    title: 'Gerar Quesitos de Perícia',
    subtitle: 'Quesitos médicos/técnicos ancorados nos laudos citados [Arquivo, p. X]',
    prompt:
      'Com base exclusiva nos documentos anexados, elabore de 8 a 12 quesitos objetivos para a perícia técnica/médica (nexo causal, início da incapacidade/dano, limitações funcionais e quesitos complementares), indicando sempre a fonte [Arquivo, p. X].',
  },
  {
    purpose: 'contestacao_impugnacao',
    title: 'Checklist de Impugnação à Contestação',
    subtitle: 'Preliminares a rebater, fatos controvertidos e provas faltantes',
    prompt:
      'Analise os documentos do caso e estruture um checklist prático para a réplica/impugnação à contestação: (1) preliminares a rebater, (2) fatos admitidos vs controvertidos, (3) pontos fracos ou contradições e (4) provas/diligências requeridas com citação [Arquivo, p. X].',
  },
  {
    purpose: 'client_meeting_brief',
    title: 'Resumo para Reunião com Cliente',
    subtitle: 'Roteiro claro e sem juridiquês para alinhamento presencial ou chamada',
    prompt:
      'Monte um roteiro estruturado e em linguagem acessível (sem juridiquês) para reunião com o cliente: resumo do que já foi provado, documentos ainda pendentes, decisões que o cliente precisa tomar e próximos prazos/etapas, sempre citando [Arquivo, p. X].',
  },
];

function AiConfigPanel({
  initial,
  onFeedback,
}: {
  initial: AiConfigDto;
  onFeedback: (fb: { type: 'success' | 'danger'; msg: string }) => void;
}) {
  const queryClient = useQueryClient();
  const [enabled, setEnabled] = useState(initial.enabled);
  const [activeProvider, setActiveProvider] = useState(initial.activeProvider);
  const [modelName, setModelName] = useState(initial.modelName);
  const [ollamaBaseUrl, setOllamaBaseUrl] = useState(initial.ollamaBaseUrl);
  const [allowExternalCloud, setAllowExternalCloud] = useState(initial.allowExternalCloud);
  const [apiKeyInput, setApiKeyInput] = useState('');

  const providerKeyStatus = initial.providers.find((p) => p.provider === activeProvider);

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    try {
      const apiKeyUpdates =
        activeProvider !== 'ollama' && apiKeyInput.trim()
          ? { [activeProvider]: apiKeyInput.trim() }
          : undefined;
      await unwrapIpc(
        window.jurisflow.ai.saveConfig({
          enabled,
          activeProvider,
          modelName,
          ollamaBaseUrl,
          allowExternalCloud,
          apiKeyUpdates,
        }),
      );
      setApiKeyInput('');
      await queryClient.invalidateQueries({ queryKey: ['ai-config'] });
      onFeedback({
        type: 'success',
        msg: 'Configurações de IA salvas com proteção criptográfica local.',
      });
    } catch (err) {
      onFeedback({
        type: 'danger',
        msg: err instanceof Error ? err.message : 'Erro ao salvar configuração de IA.',
      });
    }
  };

  const handleClearKey = async () => {
    try {
      await unwrapIpc(
        window.jurisflow.ai.saveConfig({
          enabled,
          activeProvider,
          modelName,
          ollamaBaseUrl,
          allowExternalCloud,
          apiKeyUpdates: { [activeProvider]: null },
        }),
      );
      await queryClient.invalidateQueries({ queryKey: ['ai-config'] });
      onFeedback({ type: 'success', msg: `Chave do provedor ${activeProvider} removida.` });
    } catch (err) {
      onFeedback({
        type: 'danger',
        msg: err instanceof Error ? err.message : 'Erro ao remover chave.',
      });
    }
  };

  const handleTest = async () => {
    try {
      const res = await unwrapIpc(window.jurisflow.ai.testConnection(activeProvider));
      onFeedback({
        type: 'success',
        msg: `Conexão validada (${res.modelUsed}): "${res.preview}"`,
      });
    } catch (err) {
      onFeedback({
        type: 'danger',
        msg: err instanceof Error ? err.message : 'Falha ao testar provedor de IA.',
      });
    }
  };

  return (
    <form onSubmit={(e) => void handleSave(e)} className="space-y-4 text-xs">
      <div className="p-3 rounded border border-[var(--border-subtle)] flex items-center justify-between">
        <div>
          <div className="font-semibold">Habilitar Assistente Jurídico de IA</div>
          <div className="text-[11px] text-[var(--text-secondary)]">
            Quando desligado, nenhuma chamada ou envio de dados pode ocorrer em qualquer módulo.
          </div>
        </div>
        <Switch checked={enabled} onChange={setEnabled} label="Habilitar IA" />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div>
          <FieldLabel>Provedor Ativo</FieldLabel>
          <Select
            value={activeProvider}
            onChange={(e) => {
              const next = e.target.value as AiConfigDto['activeProvider'];
              setActiveProvider(next);
              if (next === 'ollama') setModelName('llama3.1:8b');
              if (next === 'gemini') setModelName('gemini-2.5-flash');
              if (next === 'openai') setModelName('gpt-4o-mini');
              if (next === 'anthropic') setModelName('claude-sonnet-4-5');
            }}
          >
            {Object.entries(PROVIDER_LABELS).map(([k, lbl]) => (
              <option key={k} value={k}>
                {lbl}
              </option>
            ))}
          </Select>
        </div>
        <div>
          <FieldLabel required>Nome do Modelo</FieldLabel>
          <Input value={modelName} onChange={(e) => setModelName(e.target.value)} required />
          <div className="flex flex-wrap gap-1 mt-1.5">
            {MODEL_PRESETS[activeProvider].map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setModelName(preset)}
                className={`px-2 py-0.5 rounded text-[10px] border cursor-pointer transition-colors ${
                  modelName === preset
                    ? 'bg-[#14263D] text-[#D6B47A] border-[#14263D] dark:bg-[#D6B47A] dark:text-[#0E1726]'
                    : 'border-[var(--border-subtle)] text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]'
                }`}
              >
                {preset}
              </button>
            ))}
          </div>
        </div>
      </div>

      {activeProvider === 'ollama' ? (
        <div>
          <FieldLabel>URL do Servidor Ollama (somente localhost / 127.0.0.1)</FieldLabel>
          <Input value={ollamaBaseUrl} onChange={(e) => setOllamaBaseUrl(e.target.value)} />
        </div>
      ) : (
        <div className="space-y-3 p-3 rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/40">
          <div className="flex items-center justify-between">
            <div>
              <div className="font-semibold">Autorizar envio eventual para Nuvem Externa</div>
              <div className="text-[11px] text-[var(--text-secondary)]">
                Mesmo ligado aqui, cada análise exigirá confirmação explícita dos documentos
                enviados.
              </div>
            </div>
            <Switch
              checked={allowExternalCloud}
              onChange={setAllowExternalCloud}
              label="Permitir nuvem"
            />
          </div>

          <div>
            <FieldLabel>
              Chave de API ({activeProvider}){' '}
              {providerKeyStatus?.hasApiKey && (
                <Badge variant="success">Salva: {providerKeyStatus.apiKeyHint}</Badge>
              )}
            </FieldLabel>
            <div className="flex gap-2">
              <Input
                type="password"
                value={apiKeyInput}
                onChange={(e) => setApiKeyInput(e.target.value)}
                placeholder={
                  providerKeyStatus?.hasApiKey
                    ? 'Preencha apenas se desejar substituir a chave armazenada'
                    : 'Cole a chave da API (armazenada com DPAPI + AES-256-GCM)'
                }
              />
              {providerKeyStatus?.hasApiKey && (
                <Button type="button" size="sm" variant="outline" onClick={() => void handleClearKey()}>
                  Limpar
                </Button>
              )}
            </div>
          </div>
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        <Button type="submit">
          <KeyRound className="h-3.5 w-3.5" />
          Salvar Preferências de IA
        </Button>
        <Button type="button" variant="outline" onClick={() => void handleTest()}>
          Testar Conexão
        </Button>
      </div>
    </form>
  );
}

export function AiAssistantPage() {
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState<AiTab>('analyze');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'danger'; msg: string } | null>(null);

  const [caseId, setCaseId] = useState('');
  const [purpose, setPurpose] = useState<AiRequestRecordDto['promptPurpose']>('case_summary');
  const [userPrompt, setUserPrompt] = useState(
    'Elabore resumo objetivo dos fatos documentados, pendências probatórias e citações.',
  );
  const [selectedDocIds, setSelectedDocIds] = useState<string[]>([]);
  const [externalConsentConfirmed, setExternalConsentConfirmed] = useState(false);
  const [latestResult, setLatestResult] = useState<AiRequestRecordDto | null>(null);
  const [isRunning, setIsRunning] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [progressEvent, setProgressEvent] = useState<AiProgressEventDto | null>(null);

  const configQuery = useQuery({
    queryKey: ['ai-config'],
    queryFn: () => unwrapIpc(window.jurisflow.ai.getConfig()),
  });

  const envQuery = useQuery({
    queryKey: ['ai-env', configQuery.data?.ollamaBaseUrl ?? 'http://127.0.0.1:11434'],
    queryFn: () => unwrapIpc(window.jurisflow.ai.getEnvironment(configQuery.data?.ollamaBaseUrl)),
  });

  useEffect(() => {
    return window.jurisflow.ai.onProgress((evt) => {
      setProgressEvent(evt);
    });
  }, []);

  const casesQuery = useQuery({
    queryKey: ['cases-mini'],
    queryFn: () => unwrapIpc(window.jurisflow.cases.list({ search: '', status: 'all' })),
  });

  const docsQuery = useQuery({
    queryKey: ['ai-case-docs', caseId],
    queryFn: () => unwrapIpc(window.jurisflow.ai.listCaseDocuments(caseId)),
    enabled: Boolean(caseId),
  });

  const historyQuery = useQuery({
    queryKey: ['ai-history'],
    queryFn: () => unwrapIpc(window.jurisflow.ai.listHistory()),
  });

  const config = configQuery.data;
  const isCloud = config ? config.activeProvider !== 'ollama' : false;

  const toggleDoc = (docId: string) => {
    setSelectedDocIds((prev) =>
      prev.includes(docId) ? prev.filter((id) => id !== docId) : [...prev, docId],
    );
  };

  const applyQuickPreset = (preset: (typeof QUICK_AI_PRESETS)[number]) => {
    setPurpose(preset.purpose);
    setUserPrompt(preset.prompt);
    if (selectedDocIds.length === 0 && (docsQuery.data ?? []).length > 0) {
      setSelectedDocIds(
        (docsQuery.data ?? [])
          .filter((d) => d.hasText)
          .slice(0, 12)
          .map((d) => d.documentId),
      );
    }
    setFeedback({
      type: 'success',
      msg: `Preset "${preset.title}" aplicado. Confira os documentos autorizados e clique em Executar Análise.`,
    });
  };

  const handleRun = async (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    if (!caseId) {
      setFeedback({ type: 'danger', msg: 'Selecione um caso jurídico para contextualizar a análise.' });
      return;
    }
    setIsRunning(true);
    setExternalConsentConfirmed(false);
    try {
      const result = await unwrapIpc(
        window.jurisflow.ai.runAnalysis({
          caseId,
          purpose,
          userPrompt,
          authorizedDocumentIds: selectedDocIds,
          externalConsentConfirmed,
        }),
      );
      setLatestResult(result);
      await queryClient.invalidateQueries({ queryKey: ['ai-history'] });
      setFeedback({
        type: result.injectionAlerts.length > 0 ? 'danger' : 'success',
        msg:
          result.injectionAlerts.length > 0
            ? `Análise concluída com ${result.injectionAlerts.length} alerta(s) de Prompt Injection neutralizado(s).`
            : 'Análise contextual concluída com citações verificáveis.',
      });
    } catch (err) {
      setFeedback({
        type: 'danger',
        msg: err instanceof Error ? err.message : 'Erro ao executar análise de IA.',
      });
    } finally {
      setIsRunning(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-semibold">Assistente Jurídico (IA Opcional & RAG Local)</h1>
          <p className="text-xs text-[var(--text-secondary)]">
            100% opt-in e desabilitável. Recuperação RAG local sobre documentos autorizados do caso,
            citações de página e proteção contra Prompt Injection.
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          <Button
            size="sm"
            variant={activeTab === 'analyze' ? 'primary' : 'outline'}
            onClick={() => setActiveTab('analyze')}
          >
            <Sparkles className="h-3.5 w-3.5" />
            Análise do Caso
          </Button>
          <Button
            size="sm"
            variant={activeTab === 'deps' ? 'primary' : 'outline'}
            onClick={() => setActiveTab('deps')}
          >
            <Cpu className="h-3.5 w-3.5" />
            Dependências & Modelos
          </Button>
          <Button
            size="sm"
            variant={activeTab === 'settings' ? 'primary' : 'outline'}
            onClick={() => setActiveTab('settings')}
          >
            <Bot className="h-3.5 w-3.5" />
            Provedores & Chaves
          </Button>
          <Button
            size="sm"
            variant={activeTab === 'history' ? 'primary' : 'outline'}
            onClick={() => setActiveTab('history')}
          >
            <History className="h-3.5 w-3.5" />
            Histórico ({historyQuery.data?.length ?? 0})
          </Button>
        </div>
      </div>

      {config && !config.enabled && (
        <Alert variant="warning">
          Assistente de IA está <strong>desabilitado</strong> por padrão. Nenhuma informação sai da
          máquina ou é processada por modelos até que você o ative na aba{' '}
          <strong>Provedores &amp; Chaves</strong>.
        </Alert>
      )}

      {feedback && (
        <Alert variant={feedback.type === 'success' ? 'success' : 'danger'}>{feedback.msg}</Alert>
      )}

      {activeTab === 'analyze' && (
        <div className="space-y-4">
          <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold flex items-center gap-1.5">
                <Sparkles className="h-3.5 w-3.5 text-[#D6B47A]" />
                Presets Jurídicos Prontos (RAG Citado + Anti-Prompt Injection)
              </span>
              <span className="text-[11px] text-[var(--text-secondary)]">
                Preenche finalidade, roteiro e documentos do caso em 1 clique
              </span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
              {QUICK_AI_PRESETS.map((preset) => (
                <button
                  key={preset.purpose}
                  type="button"
                  onClick={() => applyQuickPreset(preset)}
                  className={`text-left p-2.5 rounded-md border transition-colors cursor-pointer ${
                    purpose === preset.purpose
                      ? 'border-[#14263D] bg-[#14263D]/5 dark:border-[#D6B47A] dark:bg-[#D6B47A]/10'
                      : 'border-[var(--border-subtle)] hover:bg-[var(--bg-elevated)]'
                  }`}
                >
                  <div className="text-xs font-semibold">{preset.title}</div>
                  <div className="text-[11px] text-[var(--text-secondary)] mt-0.5">
                    {preset.subtitle}
                  </div>
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <Card className="lg:col-span-5">
            <CardHeader>
              <span className="text-sm font-semibold">Consulta Assistida Contextual</span>
            </CardHeader>
            <CardContent>
              <form onSubmit={(e) => void handleRun(e)} className="space-y-3 text-xs">
                <div>
                  <FieldLabel required>Caso Jurídico</FieldLabel>
                  <Select
                    value={caseId}
                    onChange={(e) => {
                      setCaseId(e.target.value);
                      setSelectedDocIds([]);
                    }}
                    required
                  >
                    <option value="">Selecionar caso...</option>
                    {(casesQuery.data ?? []).map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.caseCode} — {c.title}
                      </option>
                    ))}
                  </Select>
                </div>

                <div>
                  <FieldLabel>Finalidade</FieldLabel>
                  <Select
                    value={purpose}
                    onChange={(e) =>
                      setPurpose(e.target.value as AiRequestRecordDto['promptPurpose'])
                    }
                  >
                    {Object.entries(PURPOSE_LABELS).map(([k, lbl]) => (
                      <option key={k} value={k}>
                        {lbl}
                      </option>
                    ))}
                  </Select>
                </div>

                <div>
                  <FieldLabel>Documentos do Caso Autorizados para esta Consulta</FieldLabel>
                  <div className="max-h-36 overflow-y-auto border border-[var(--border-subtle)] rounded p-2 space-y-1.5">
                    {!caseId ? (
                      <div className="text-[var(--text-secondary)]">
                        Selecione um caso para listar os documentos disponíveis.
                      </div>
                    ) : (docsQuery.data ?? []).length === 0 ? (
                      <div className="text-[var(--text-secondary)]">
                        Nenhum documento vinculado a este caso.
                      </div>
                    ) : (
                      (docsQuery.data ?? []).map((doc) => (
                        <label key={doc.documentId} className="flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={selectedDocIds.includes(doc.documentId)}
                            onChange={() => toggleDoc(doc.documentId)}
                          />
                          <span className="truncate">{doc.filename}</span>
                          <Badge variant={doc.hasText ? 'success' : 'neutral'}>
                            {doc.hasText ? `${doc.pageCount} pág.` : 'Sem OCR'}
                          </Badge>
                        </label>
                      ))
                    )}
                  </div>
                </div>

                <div>
                  <FieldLabel required>Solicitação ao Assistente</FieldLabel>
                  <textarea
                    rows={4}
                    value={userPrompt}
                    onChange={(e) => setUserPrompt(e.target.value)}
                    required
                    className="w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5 text-xs"
                  />
                </div>

                {isCloud && (
                  <label className="flex items-start gap-2 p-2.5 rounded border border-amber-500/40 bg-amber-500/10 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={externalConsentConfirmed}
                      onChange={(e) => setExternalConsentConfirmed(e.target.checked)}
                      className="mt-0.5"
                    />
                    <span>
                      Autorizo enviar somente o texto do campo Solicitação, junto das instruções do tipo
                      de análise, ao provedor externo <strong>{config?.activeProvider}</strong>.
                      Documentos, nomes e resumos do caso não são anexados automaticamente.
                    </span>
                  </label>
                )}

                <Button type="submit" className="w-full" disabled={!config?.enabled || isRunning}>
                  <Send className="h-3.5 w-3.5" />
                  {isRunning ? 'Analisando...' : 'Executar Análise com Citações'}
                </Button>
              </form>
            </CardContent>
          </Card>

          <Card className="lg:col-span-7">
            <CardHeader className="flex items-center justify-between">
              <span className="text-sm font-semibold">Resultado Auditável (Revisão Humana Obrigatória)</span>
              {latestResult && <Badge variant="accent">{latestResult.provider}</Badge>}
            </CardHeader>
            <CardContent className="space-y-3 text-xs">
              {!latestResult ? (
                <div className="py-10 text-center text-[var(--text-secondary)]">
                  <ShieldCheck className="h-6 w-6 mx-auto mb-2 text-[#168B76]" />
                  Selecione um caso, marque apenas os documentos desejados e execute a consulta.
                </div>
              ) : (
                <>
                  {latestResult.injectionAlerts.length > 0 && (
                    <Alert variant="danger">
                      <AlertTriangle className="h-3.5 w-3.5 inline mr-1.5" />
                      <strong>Alertas de Prompt Injection neutralizados:</strong>{' '}
                      {latestResult.injectionAlerts
                        .map((a) => `${a.sourceLabel}: ${a.matchedPattern}`)
                        .join(' | ')}
                    </Alert>
                  )}

                  <div className="p-3 rounded bg-[var(--bg-elevated)] whitespace-pre-wrap leading-relaxed">
                    {latestResult.responseText}
                  </div>

                  {latestResult.citations.length > 0 && (
                    <div className="space-y-1.5 pt-2 border-t border-[var(--border-subtle)]">
                      <div className="font-semibold flex items-center gap-1.5">
                        <FileSearch className="h-3.5 w-3.5 text-[#D6B47A]" />
                        <span>Fontes Citadas (RAG Local)</span>
                      </div>
                      {latestResult.citations.map((cit, idx) => (
                        <div
                          key={`${cit.documentId}-${idx}`}
                          className="p-2 rounded border border-[var(--border-subtle)] text-[11px]"
                        >
                          <strong>
                            {cit.filename} — p. {cit.pageNumber}
                          </strong>
                          <div className="text-[var(--text-secondary)] truncate">{cit.excerpt}</div>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}
            </CardContent>
          </Card>
          </div>
        </div>
      )}

      {activeTab === 'deps' && (
        <div className="space-y-4">
          <Card>
            <CardHeader className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-sm font-semibold">Motor de IA Local (Ollama — 100% Privado)</div>
                <div className="text-[11px] text-[var(--text-secondary)]">
                  Execute modelos jurídicos localmente sem enviar documentos pela internet. Instalação totalmente opcional.
                </div>
              </div>
              <Button
                size="sm"
                variant="outline"
                disabled={busyAction !== null}
                onClick={() => void envQuery.refetch()}
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Atualizar Diagnóstico
              </Button>
            </CardHeader>
            <CardContent className="space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="p-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/40">
                  <div className="text-[11px] text-[var(--text-secondary)]">Instalação Ollama</div>
                  <div className="mt-1 flex items-center gap-2 font-semibold">
                    <Badge variant={envQuery.data?.ollamaInstalled ? 'success' : 'warning'}>
                      {envQuery.data?.ollamaInstalled ? 'Instalado' : 'Não detectado'}
                    </Badge>
                  </div>
                </div>
                <div className="p-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/40">
                  <div className="text-[11px] text-[var(--text-secondary)]">Serviço Localhost</div>
                  <div className="mt-1 flex items-center gap-2 font-semibold">
                    <Badge variant={envQuery.data?.ollamaRunning ? 'success' : 'neutral'}>
                      {envQuery.data?.ollamaRunning ? 'Online (11434)' : 'Parado'}
                    </Badge>
                  </div>
                </div>
                <div className="p-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/40">
                  <div className="text-[11px] text-[var(--text-secondary)]">Memória RAM do PC</div>
                  <div className="mt-1 text-sm font-semibold tabular-nums">
                    {envQuery.data ? `${envQuery.data.totalRamGb} GB` : 'Detectando...'}
                  </div>
                </div>
                <div className="p-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/40">
                  <div className="text-[11px] text-[var(--text-secondary)]">Modelos Locais</div>
                  <div className="mt-1 text-sm font-semibold tabular-nums">
                    {envQuery.data?.installedModels.length ?? 0} instalado(s)
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {!envQuery.data?.ollamaInstalled && (
                  <Button
                    size="sm"
                    disabled={busyAction !== null}
                    onClick={() => {
                      setFeedback(null);
                      setBusyAction('install-ollama');
                      void unwrapIpc(window.jurisflow.ai.installOllama())
                        .then(async (res) => {
                          await envQuery.refetch();
                          setFeedback({ type: 'success', msg: res.message });
                        })
                        .catch((err) => {
                          setFeedback({
                            type: 'danger',
                            msg: err instanceof Error ? err.message : 'Falha ao instalar Ollama.',
                          });
                        })
                        .finally(() => setBusyAction(null));
                    }}
                  >
                    <Download className="h-3.5 w-3.5" />
                    {busyAction === 'install-ollama'
                      ? 'Instalando Ollama...'
                      : 'Instalar Ollama Local (1 Clique)'}
                  </Button>
                )}

                {envQuery.data?.ollamaInstalled && !envQuery.data?.ollamaRunning && (
                  <Button
                    size="sm"
                    disabled={busyAction !== null}
                    onClick={() => {
                      setFeedback(null);
                      setBusyAction('start-ollama');
                      void unwrapIpc(window.jurisflow.ai.startOllama(config?.ollamaBaseUrl))
                        .then(async () => {
                          await envQuery.refetch();
                          setFeedback({
                            type: 'success',
                            msg: 'Servidor Ollama iniciado localmente em http://127.0.0.1:11434.',
                          });
                        })
                        .catch((err) => {
                          setFeedback({
                            type: 'danger',
                            msg: err instanceof Error ? err.message : 'Erro ao iniciar Ollama.',
                          });
                        })
                        .finally(() => setBusyAction(null));
                    }}
                  >
                    <Play className="h-3.5 w-3.5" />
                    {busyAction === 'start-ollama' ? 'Iniciando...' : 'Iniciar Servidor Ollama'}
                  </Button>
                )}

                <Button
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    void unwrapIpc(
                      window.jurisflow.system.openExternalUrl('https://ollama.com/download/windows'),
                    )
                  }
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  Site Oficial Ollama (Download Manual)
                </Button>
              </div>

              {progressEvent && (
                <div className="p-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 space-y-1.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-semibold">
                      {progressEvent.modelName ? `${progressEvent.modelName} — ` : ''}
                      {progressEvent.status}
                    </span>
                    {progressEvent.percent !== null && (
                      <span className="font-mono font-semibold">{progressEvent.percent}%</span>
                    )}
                  </div>
                  <div className="h-2 w-full rounded-full bg-[var(--border-subtle)] overflow-hidden">
                    <div
                      className="h-full bg-[#168B76] transition-all duration-200"
                      style={{ width: `${progressEvent.percent ?? (progressEvent.done ? 100 : 35)}%` }}
                    />
                  </div>
                </div>
              )}

              {(envQuery.data?.installedModels.length ?? 0) > 0 && (
                <div className="space-y-2 pt-2 border-t border-[var(--border-subtle)]">
                  <div className="font-semibold">Modelos Disponíveis Offline neste Computador</div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                    {envQuery.data?.installedModels.map((mod) => {
                      const sizeGb = (mod.sizeBytes / 1024 ** 3).toFixed(1);
                      const isActiveModel =
                        config?.activeProvider === 'ollama' && config?.modelName === mod.name;
                      return (
                        <div
                          key={mod.name}
                          className="p-3 rounded-lg border border-[var(--border-subtle)] flex items-center justify-between gap-2"
                        >
                          <div>
                            <div className="font-semibold flex items-center gap-1.5">
                              <span>{mod.name}</span>
                              {isActiveModel && <Badge variant="success">Ativo</Badge>}
                            </div>
                            <div className="text-[11px] text-[var(--text-secondary)]">
                              {sizeGb} GB em disco • Execução 100% local
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <Button
                              size="sm"
                              variant={isActiveModel ? 'secondary' : 'primary'}
                              disabled={busyAction !== null}
                              onClick={() => {
                                void unwrapIpc(
                                  window.jurisflow.ai.saveConfig({
                                    enabled: true,
                                    activeProvider: 'ollama',
                                    modelName: mod.name,
                                    ollamaBaseUrl: config?.ollamaBaseUrl ?? 'http://127.0.0.1:11434',
                                    allowExternalCloud: config?.allowExternalCloud ?? false,
                                  }),
                                ).then(async () => {
                                  await queryClient.invalidateQueries({ queryKey: ['ai-config'] });
                                  setFeedback({
                                    type: 'success',
                                    msg: `Modelo ${mod.name} ativado no Assistente Jurídico.`,
                                  });
                                });
                              }}
                            >
                              Usar
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              disabled={busyAction !== null}
                              title="Remover modelo do disco"
                              onClick={() => {
                                setBusyAction(`del-${mod.name}`);
                                void unwrapIpc(
                                  window.jurisflow.ai.deleteModel(mod.name, config?.ollamaBaseUrl),
                                )
                                  .then(async () => {
                                    await envQuery.refetch();
                                    setFeedback({
                                      type: 'success',
                                      msg: `Modelo ${mod.name} removido.`,
                                    });
                                  })
                                  .catch((err) => {
                                    setFeedback({
                                      type: 'danger',
                                      msg: err instanceof Error ? err.message : 'Erro ao remover modelo.',
                                    });
                                  })
                                  .finally(() => setBusyAction(null));
                              }}
                            >
                              <Trash2 className="h-3.5 w-3.5 text-[#B91C1C]" />
                            </Button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="space-y-2 pt-2 border-t border-[var(--border-subtle)]">
                <div className="font-semibold">Catálogo Recomendado para Direito Brasileiro</div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {(envQuery.data?.recommendedModels ?? []).map((rec) => {
                    const installed = envQuery.data?.installedModels.some((m) => m.name === rec.name);
                    const compatible = (envQuery.data?.totalRamGb ?? 8) >= rec.minRamGb;
                    return (
                      <div
                        key={rec.name}
                        className="p-3 rounded-lg border border-[var(--border-subtle)] space-y-2 flex flex-col justify-between"
                      >
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center justify-between gap-1">
                            <span className="font-semibold">{rec.title}</span>
                            <Badge variant={rec.recommendedForPtBr ? 'accent' : 'neutral'}>
                              {rec.badge}
                            </Badge>
                          </div>
                          <div className="text-[11px] text-[var(--text-secondary)]">
                            {rec.description}
                          </div>
                          <div className="flex flex-wrap items-center gap-2 text-[10px] text-[var(--text-secondary)]">
                            <span>Download: {rec.sizeLabel}</span>
                            <span>•</span>
                            <span className={compatible ? 'text-[#168B76]' : 'text-[#B45309]'}>
                              Mín. {rec.minRamGb} GB RAM ({compatible ? 'Compatível' : 'RAM justa'})
                            </span>
                          </div>
                        </div>
                        <div className="flex justify-end">
                          <Button
                            size="sm"
                            variant={installed ? 'secondary' : 'outline'}
                            disabled={
                              busyAction !== null || !envQuery.data?.ollamaRunning || installed
                            }
                            onClick={() => {
                              setFeedback(null);
                              setBusyAction(`pull-${rec.name}`);
                              void unwrapIpc(
                                window.jurisflow.ai.pullModel(rec.name, config?.ollamaBaseUrl),
                              )
                                .then(async () => {
                                  await envQuery.refetch();
                                  setFeedback({
                                    type: 'success',
                                    msg: `Modelo ${rec.name} baixado e pronto para uso offline.`,
                                  });
                                })
                                .catch((err) => {
                                  setFeedback({
                                    type: 'danger',
                                    msg: err instanceof Error ? err.message : 'Erro ao baixar modelo.',
                                  });
                                })
                                .finally(() => setBusyAction(null));
                            }}
                          >
                            <Download className="h-3.5 w-3.5" />
                            {installed
                              ? 'Já instalado'
                              : busyAction === `pull-${rec.name}`
                                ? 'Baixando...'
                                : 'Baixar Modelo'}
                          </Button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {activeTab === 'settings' && (
        <Card>
          <CardHeader>
            <span className="text-sm font-semibold">Configuração de Provedores &amp; Privacidade</span>
          </CardHeader>
          <CardContent>
            {config ? (
              <AiConfigPanel
                key={JSON.stringify(config)}
                initial={config}
                onFeedback={setFeedback}
              />
            ) : (
              <div className="text-xs text-[var(--text-secondary)]">Carregando...</div>
            )}
          </CardContent>
        </Card>
      )}

      {activeTab === 'history' && (
        <Card>
          <CardHeader>
            <span className="text-sm font-semibold">Registro Histórico de Consultas de IA</span>
          </CardHeader>
          <CardContent className="space-y-2 text-xs">
            {(historyQuery.data ?? []).map((item) => (
              <div
                key={item.id}
                className="p-2.5 rounded border border-[var(--border-subtle)] space-y-1"
              >
                <div className="flex items-center justify-between">
                  <span className="font-semibold">
                    {PURPOSE_LABELS[item.promptPurpose]} {item.caseTitle ? `• ${item.caseTitle}` : ''}
                  </span>
                  <div className="flex items-center gap-2">
                    <Badge variant={item.status === 'completed' ? 'success' : 'danger'}>
                      {item.status}
                    </Badge>
                    <Badge variant="neutral">{item.provider}</Badge>
                  </div>
                </div>
                <div className="text-[11px] text-[var(--text-secondary)]">{item.userPrompt}</div>
              </div>
            ))}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
