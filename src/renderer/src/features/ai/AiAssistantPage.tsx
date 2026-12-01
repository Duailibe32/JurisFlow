import { useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  Bot,
  FileSearch,
  History,
  KeyRound,
  Send,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import type { AiConfigDto, AiRequestRecordDto } from '@shared/schemas/ai';
import { Alert, Badge, Switch } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardHeader } from '../../components/ui/Card';
import { FieldLabel, Input, Select } from '../../components/ui/Input';
import { unwrapIpc } from '../../lib/ipc';

type AiTab = 'analyze' | 'settings' | 'history';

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
  free_question: 'Pergunta Jurídica Livre',
};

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
              if (next === 'anthropic') setModelName('claude-3-5-sonnet-latest');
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

  const configQuery = useQuery({
    queryKey: ['ai-config'],
    queryFn: () => unwrapIpc(window.jurisflow.ai.getConfig()),
  });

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

  const handleRun = async (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    if (!caseId) {
      setFeedback({ type: 'danger', msg: 'Selecione um caso jurídico para contextualizar a análise.' });
      return;
    }
    setIsRunning(true);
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
                      Autorizo explicitamente enviar o prompt e os trechos selecionados acima para o
                      provedor externo <strong>{config?.activeProvider}</strong>.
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
