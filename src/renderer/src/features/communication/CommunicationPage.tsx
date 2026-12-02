import { useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CheckCheck,
  Copy,
  ExternalLink,
  FileText,
  FolderOpen,
  MessageSquarePlus,
  Send,
} from 'lucide-react';
import type { CommunicationRecordDto } from '@shared/schemas/productivity';
import { Alert, Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardHeader } from '../../components/ui/Card';
import { FieldLabel, Input, Select } from '../../components/ui/Input';
import { unwrapIpc } from '../../lib/ipc';

const STATUS_LABEL: Record<CommunicationRecordDto['status'], string> = {
  rascunho: 'Preparada',
  aberto: 'Aberta no app externo',
  enviado_confirmado: 'Envio confirmado',
};

export function CommunicationPage() {
  const queryClient = useQueryClient();
  const [clientId, setClientId] = useState('');
  const [caseId, setCaseId] = useState('');
  const [channel, setChannel] = useState<'whatsapp' | 'email'>('whatsapp');
  const [templateCode, setTemplateCode] = useState('custom');
  const [recipient, setRecipient] = useState('');
  const [subject, setSubject] = useState('');
  const [messageBody, setMessageBody] = useState('');
  const [selectedReportProcessId, setSelectedReportProcessId] = useState('');
  const [generatingPdfShortcut, setGeneratingPdfShortcut] = useState(false);
  const [lastGeneratedPdfPath, setLastGeneratedPdfPath] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'danger'; msg: string } | null>(null);

  const clientsQuery = useQuery({
    queryKey: ['clients-mini'],
    queryFn: () => unwrapIpc(window.jurisflow.clients.list({ search: '', status: 'active' })),
  });

  const casesQuery = useQuery({
    queryKey: ['cases-mini'],
    queryFn: () => unwrapIpc(window.jurisflow.cases.list({ search: '', status: 'all' })),
  });

  const processesQuery = useQuery({
    queryKey: ['processes-mini'],
    queryFn: () =>
      unwrapIpc(
        window.jurisflow.processes.list({ processKind: 'all', search: '', status: 'all' }),
      ),
  });

  const templatesQuery = useQuery({
    queryKey: ['communication-templates'],
    queryFn: () => unwrapIpc(window.jurisflow.communications.listTemplates()),
  });

  const historyQuery = useQuery({
    queryKey: ['communications-history'],
    queryFn: () => unwrapIpc(window.jurisflow.communications.list()),
  });

  const applyTemplate = (code: string) => {
    setTemplateCode(code);
    const tpl = templatesQuery.data?.find((t) => t.code === code);
    if (!tpl) return;
    const selectedClient = clientsQuery.data?.find((c) => c.id === clientId);
    const selectedCase = casesQuery.data?.find((c) => c.id === caseId);
    const body = tpl.body
      .replace(/\{\{client_name\}\}/g, selectedClient?.fullName || '[Nome do Cliente]')
      .replace(/\{\{case_title\}\}/g, selectedCase?.title || '[Caso Jurídico]');
    setChannel(tpl.channel);
    setSubject(
      tpl.subject
        .replace(/\{\{client_name\}\}/g, selectedClient?.fullName || '[Nome do Cliente]')
        .replace(/\{\{case_title\}\}/g, selectedCase?.title || '[Caso Jurídico]'),
    );
    setMessageBody(body);
  };

  const handlePrepare = async (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    if (!clientId) {
      setFeedback({ type: 'danger', msg: 'Selecione o cliente destinatário.' });
      return;
    }
    try {
      await unwrapIpc(
        window.jurisflow.communications.prepare({
          clientId,
          caseId: caseId || null,
          channel,
          templateCode,
          recipient: recipient.trim() || undefined,
          subject,
          messageBody,
        }),
      );
      setMessageBody('');
      setSubject('');
      await queryClient.invalidateQueries({ queryKey: ['communications-history'] });
      setFeedback({
        type: 'success',
        msg: 'Mensagem preparada e registrada no histórico. Clique em abrir WhatsApp/E-mail apenas quando desejar enviar manualmente.',
      });
    } catch (err) {
      setFeedback({
        type: 'danger',
        msg: err instanceof Error ? err.message : 'Erro ao preparar mensagem.',
      });
    }
  };

  const handleCopy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setFeedback({ type: 'success', msg: 'Texto copiado para a área de transferência.' });
    } catch {
      setFeedback({ type: 'danger', msg: 'Não foi possível copiar automaticamente.' });
    }
  };

  const handleOpenExternal = async (item: CommunicationRecordDto) => {
    setFeedback(null);
    try {
      if (item.externalUrl) {
        await unwrapIpc(window.jurisflow.system.openExternalUrl(item.externalUrl));
      }
      await unwrapIpc(
        window.jurisflow.communications.markStatus({ id: item.id, status: 'aberto' }),
      );
      await queryClient.invalidateQueries({ queryKey: ['communications-history'] });
    } catch (err) {
      setFeedback({
        type: 'danger',
        msg: err instanceof Error ? err.message : 'Erro ao abrir aplicativo externo.',
      });
    }
  };

  const handleConfirmSent = async (id: string) => {
    setFeedback(null);
    try {
      await unwrapIpc(
        window.jurisflow.communications.markStatus({ id, status: 'enviado_confirmado' }),
      );
      await queryClient.invalidateQueries({ queryKey: ['communications-history'] });
    } catch (err) {
      setFeedback({
        type: 'danger',
        msg: err instanceof Error ? err.message : 'Erro ao confirmar envio.',
      });
    }
  };

  const clientProcesses = (processesQuery.data ?? []).filter((p) => p.clientId === clientId);
  const effectiveReportProcessId =
    selectedReportProcessId && clientProcesses.some((p) => p.id === selectedReportProcessId)
      ? selectedReportProcessId
      : clientProcesses[0]?.id ?? '';

  const handleGeneratePdfShortcut = async () => {
    const proc = clientProcesses.find((p) => p.id === effectiveReportProcessId);
    if (!proc) return;
    setFeedback(null);
    const dateStr = new Date().toISOString().slice(0, 10);
    const savePath = await unwrapIpc(
      window.jurisflow.system.selectSaveFile(
        `Relatorio Andamento - ${proc.clientName} - ${dateStr}.pdf`,
        'pdf',
      ),
    );
    setGeneratingPdfShortcut(true);
    try {
      const res = await unwrapIpc(
        window.jurisflow.processes.generateClientReport({
          processId: proc.id,
          maxMovements: 12,
          includeUpcomingHearings: true,
          includeTechnicalReference: true,
          saveToVault: true,
          exportTargetPath: savePath,
          prepareCommunicationChannel: null,
        }),
      );
      if (!caseId) setCaseId(proc.caseId);
      setTemplateCode('relatorio_andamento_cliente');
      setSubject(`Atualização do seu processo — ${proc.caseTitle}`);
      setMessageBody(res.plainSummaryText);
      setLastGeneratedPdfPath(res.exportedPath);
      await queryClient.invalidateQueries({ queryKey: ['documents-list'] });
      setFeedback({
        type: 'success',
        msg: `Relatório PDF "${res.filename}" gerado no cofre e resumo em linguagem simples preenchido na mensagem.`,
      });
    } catch (err) {
      setFeedback({
        type: 'danger',
        msg: err instanceof Error ? err.message : 'Erro ao gerar relatório do processo.',
      });
    } finally {
      setGeneratingPdfShortcut(false);
    }
  };

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-lg font-semibold">Comunicação Assistida com Cliente</h1>
        <p className="text-xs text-[var(--text-secondary)]">
          Prepara mensagens jurídicas para WhatsApp (link oficial wa.me) ou E-mail com registro de
          atendimento, sem automação clandestina ou envio automático sem revisão.
        </p>
      </div>

      {feedback && (
        <Alert variant={feedback.type === 'success' ? 'success' : 'danger'}>{feedback.msg}</Alert>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <Card className="lg:col-span-5">
          <CardHeader>
            <span className="text-sm font-semibold">Preparar Mensagem</span>
          </CardHeader>
          <CardContent>
            <form onSubmit={(e) => void handlePrepare(e)} className="space-y-2.5">
              <div>
                <FieldLabel required>Cliente</FieldLabel>
                <Select
                  value={clientId}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    setClientId(nextId);
                    setSelectedReportProcessId('');
                    setLastGeneratedPdfPath(null);
                    const cli = clientsQuery.data?.find((c) => c.id === nextId);
                    if (cli) {
                      setRecipient(channel === 'email' ? cli.primaryEmail : cli.primaryPhone);
                    }
                  }}
                  required
                >
                  <option value="">Selecione um cliente...</option>
                  {(clientsQuery.data ?? []).map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.fullName}
                    </option>
                  ))}
                </Select>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <FieldLabel>Caso (opcional)</FieldLabel>
                  <Select value={caseId} onChange={(e) => setCaseId(e.target.value)}>
                    <option value="">Nenhum</option>
                    {(casesQuery.data ?? []).map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.caseCode} — {c.title}
                      </option>
                    ))}
                  </Select>
                </div>
                <div>
                  <FieldLabel>Modelo pronto</FieldLabel>
                  <Select value={templateCode} onChange={(e) => applyTemplate(e.target.value)}>
                    <option value="custom">Mensagem livre</option>
                    {(templatesQuery.data ?? []).map((t) => (
                      <option key={t.code} value={t.code}>
                        {t.title}
                      </option>
                    ))}
                  </Select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <FieldLabel>Canal</FieldLabel>
                  <Select
                    value={channel}
                    onChange={(e) => setChannel(e.target.value as 'whatsapp' | 'email')}
                  >
                    <option value="whatsapp">WhatsApp (wa.me)</option>
                    <option value="email">E-mail (mailto)</option>
                  </Select>
                </div>
                <div>
                  <FieldLabel>Destinatário</FieldLabel>
                  <Input
                    value={recipient}
                    onChange={(e) => setRecipient(e.target.value)}
                    placeholder="Telefone ou e-mail"
                  />
                </div>
              </div>

              {channel === 'email' && (
                <div>
                  <FieldLabel>Assunto</FieldLabel>
                  <Input value={subject} onChange={(e) => setSubject(e.target.value)} />
                </div>
              )}

              {clientProcesses.length > 0 && (
                <div className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 p-2.5 space-y-2">
                  <div className="text-[11px] font-semibold flex items-center gap-1.5 text-[#14263D] dark:text-[#D6B47A]">
                    <FileText className="h-3.5 w-3.5" />
                    Relatório de Andamento em 1 Clique (Linguagem Simples)
                  </div>
                  <div className="flex flex-wrap gap-2 items-center">
                    <Select
                      value={effectiveReportProcessId}
                      onChange={(e) => setSelectedReportProcessId(e.target.value)}
                      className="flex-1 min-w-[180px]"
                    >
                      {clientProcesses.map((p) => (
                        <option key={p.id} value={p.id}>
                          {(p.cnjNumber || p.adminNumber || p.caseTitle).slice(0, 48)}
                        </option>
                      ))}
                    </Select>
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      disabled={generatingPdfShortcut}
                      onClick={() => void handleGeneratePdfShortcut()}
                    >
                      {generatingPdfShortcut ? 'Gerando...' : 'Gerar PDF & Preencher'}
                    </Button>
                    {lastGeneratedPdfPath && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          const parent = lastGeneratedPdfPath.replace(/[\\/][^\\/]+$/, '');
                          if (parent) void unwrapIpc(window.jurisflow.system.openFolder(parent));
                        }}
                      >
                        <FolderOpen className="h-3.5 w-3.5" />
                        Abrir Pasta
                      </Button>
                    )}
                  </div>
                </div>
              )}

              <div>
                <FieldLabel required>Texto da mensagem</FieldLabel>
                <textarea
                  rows={6}
                  value={messageBody}
                  onChange={(e) => setMessageBody(e.target.value)}
                  required
                  className="w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5 text-xs"
                />
              </div>

              <Button type="submit" className="w-full">
                <MessageSquarePlus className="h-3.5 w-3.5" />
                Preparar e Registrar Mensagem
              </Button>
            </form>
          </CardContent>
        </Card>

        <Card className="lg:col-span-7">
          <CardHeader>
            <span className="text-sm font-semibold">Histórico de Comunicações</span>
          </CardHeader>
          <CardContent className="space-y-2.5 max-h-[34rem] overflow-y-auto">
            {(historyQuery.data ?? []).length === 0 ? (
              <div className="text-xs text-[var(--text-secondary)] py-6 text-center">
                Nenhuma comunicação preparada até o momento.
              </div>
            ) : (
              (historyQuery.data ?? []).map((item) => (
                <div
                  key={item.id}
                  className="p-3 rounded-md border border-[var(--border-subtle)] space-y-2 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="font-semibold">{item.clientName}</span>
                      {item.caseTitle && (
                        <span className="text-[var(--text-secondary)]"> • {item.caseTitle}</span>
                      )}
                      <div className="text-[11px] text-[var(--text-secondary)]">
                        {item.channel.toUpperCase()} • {item.recipient || 'Sem destinatário'} •{' '}
                        {new Date(item.createdAt).toLocaleString('pt-BR')}
                      </div>
                    </div>
                    <Badge
                      variant={
                        item.status === 'enviado_confirmado'
                          ? 'success'
                          : item.status === 'aberto'
                            ? 'accent'
                            : 'neutral'
                      }
                    >
                      {STATUS_LABEL[item.status]}
                    </Badge>
                  </div>

                  <div className="p-2 rounded bg-[var(--bg-elevated)] whitespace-pre-wrap text-[11px]">
                    {item.messageBody}
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => void handleCopy(item.messageBody)}
                    >
                      <Copy className="h-3 w-3" />
                      Copiar
                    </Button>
                    {item.externalUrl && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => void handleOpenExternal(item)}
                      >
                        <ExternalLink className="h-3 w-3" />
                        Abrir {item.channel === 'whatsapp' ? 'WhatsApp' : 'E-mail'}
                      </Button>
                    )}
                    {item.status !== 'enviado_confirmado' && (
                      <Button size="sm" onClick={() => void handleConfirmSent(item.id)}>
                        {item.status === 'aberto' ? (
                          <CheckCheck className="h-3 w-3" />
                        ) : (
                          <Send className="h-3 w-3" />
                        )}
                        Confirmar Envio Manual
                      </Button>
                    )}
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
