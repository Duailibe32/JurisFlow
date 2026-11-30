import { useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarPlus, Mic, Plus, Search, ShieldCheck } from 'lucide-react';
import type { AppointmentRecordDto } from '@shared/schemas/productivity';
import { Alert, Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardHeader } from '../../components/ui/Card';
import { FieldLabel, Input, Select } from '../../components/ui/Input';
import { unwrapIpc } from '../../lib/ipc';

const CHANNEL_LABEL: Record<AppointmentRecordDto['channel'], string> = {
  presencial: 'Presencial',
  video: 'Videoconferência',
  telefone: 'Telefone',
  whatsapp: 'WhatsApp',
};

const STATUS_BADGE: Record<
  AppointmentRecordDto['status'],
  { label: string; variant: 'neutral' | 'accent' | 'success' | 'danger' }
> = {
  agendado: { label: 'Agendado', variant: 'neutral' },
  em_andamento: { label: 'Em andamento', variant: 'accent' },
  realizado: { label: 'Realizado', variant: 'success' },
  convertido: { label: 'Convertido em caso', variant: 'success' },
  cancelado: { label: 'Cancelado', variant: 'danger' },
};

export function AppointmentsPage() {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'danger'; msg: string } | null>(null);

  // Formulário de atendimento estruturado
  const [title, setTitle] = useState('');
  const [clientId, setClientId] = useState('');
  const [caseId, setCaseId] = useState('');
  const [legalAreaId, setLegalAreaId] = useState('');
  const [prospectName, setProspectName] = useState('');
  const [prospectPhone, setProspectPhone] = useState('');
  const [channel, setChannel] = useState<AppointmentRecordDto['channel']>('presencial');
  const [attendanceAt, setAttendanceAt] = useState(() => new Date().toISOString().slice(0, 16));
  const [summary, setSummary] = useState('');
  const [factsText, setFactsText] = useState('');
  const [clientGoal, setClientGoal] = useState('');
  const [pendingDocsRaw, setPendingDocsRaw] = useState('');
  const [nextSteps, setNextSteps] = useState('');
  const [nextAttendanceAt, setNextAttendanceAt] = useState('');
  const [status, setStatus] = useState<AppointmentRecordDto['status']>('realizado');

  // Áudio opt-in com consentimento expresso
  const [audioFilePath, setAudioFilePath] = useState('');
  const [consentConfirmed, setConsentConfirmed] = useState(false);
  const [consentText, setConsentText] = useState('');
  const [audioTranscript, setAudioTranscript] = useState('');

  const appointmentsQuery = useQuery({
    queryKey: ['appointments-list', statusFilter, search],
    queryFn: () =>
      unwrapIpc(
        window.jurisflow.appointments.list({
          status: statusFilter,
          search: search.trim() || undefined,
        }),
      ),
  });

  const clientsQuery = useQuery({
    queryKey: ['clients-mini'],
    queryFn: () => unwrapIpc(window.jurisflow.clients.list({ search: '', status: 'active' })),
  });

  const casesQuery = useQuery({
    queryKey: ['cases-mini'],
    queryFn: () => unwrapIpc(window.jurisflow.cases.list({ search: '', status: 'all' })),
  });

  const areasQuery = useQuery({
    queryKey: ['legal-areas'],
    queryFn: () => unwrapIpc(window.jurisflow.areas.list()),
  });

  const selectedAppointment =
    appointmentsQuery.data?.find((a) => a.id === selectedId) ?? appointmentsQuery.data?.[0] ?? null;

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    try {
      const pendingDocuments = pendingDocsRaw
        .split('\n')
        .map((s) => s.trim())
        .filter((s) => s.length > 0);

      const created = await unwrapIpc(
        window.jurisflow.appointments.create({
          title,
          clientId: clientId || null,
          caseId: caseId || null,
          legalAreaId: legalAreaId || null,
          prospectName,
          prospectPhone,
          channel,
          attendanceAt: attendanceAt || new Date().toISOString(),
          summary,
          factsText,
          clientGoal,
          pendingDocuments,
          nextSteps,
          nextAttendanceAt: nextAttendanceAt.trim() || null,
          status,
        }),
      );

      setTitle('');
      setProspectName('');
      setProspectPhone('');
      setSummary('');
      setFactsText('');
      setClientGoal('');
      setPendingDocsRaw('');
      setNextSteps('');
      setNextAttendanceAt('');
      setSelectedId(created.id);
      await queryClient.invalidateQueries({ queryKey: ['appointments-list'] });
      await queryClient.invalidateQueries({ queryKey: ['agenda-range'] });
      setFeedback({
        type: 'success',
        msg: nextAttendanceAt
          ? 'Atendimento salvo e retorno sincronizado na Agenda.'
          : 'Ficha de atendimento registrada.',
      });
    } catch (err) {
      setFeedback({
        type: 'danger',
        msg: err instanceof Error ? err.message : 'Erro ao registrar atendimento.',
      });
    }
  };

  const handleSelectAudio = async () => {
    const picked = await unwrapIpc(window.jurisflow.system.selectProductivityFile('audio'));
    if (picked) {
      setAudioFilePath(picked);
    }
  };

  const handleAttachAudio = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedAppointment) return;
    setFeedback(null);
    try {
      await unwrapIpc(
        window.jurisflow.appointments.attachAudio({
          appointmentId: selectedAppointment.id,
          filePath: audioFilePath || undefined,
          consentConfirmed: true,
          consentText,
          transcript: audioTranscript,
        }),
      );
      setAudioFilePath('');
      setConsentConfirmed(false);
      setConsentText('');
      setAudioTranscript('');
      await queryClient.invalidateQueries({ queryKey: ['appointments-list'] });
      setFeedback({
        type: 'success',
        msg: 'Áudio criptografado no cofre com termo de consentimento registrado.',
      });
    } catch (err) {
      setFeedback({
        type: 'danger',
        msg: err instanceof Error ? err.message : 'Erro ao anexar áudio.',
      });
    }
  };

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-lg font-semibold">Atendimentos ao Cliente</h1>
        <p className="text-xs text-[var(--text-secondary)]">
          Fichas estruturadas de triagem inicial, checklist de pendências, retorno sincronizado à
          Agenda e áudio estritamente opt-in com consentimento expresso.
        </p>
      </div>

      {feedback && (
        <Alert variant={feedback.type === 'success' ? 'success' : 'danger'}>{feedback.msg}</Alert>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <Card className="lg:col-span-5">
          <CardHeader className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold">Novo Atendimento</span>
              <Badge variant="accent">Ficha Estruturada</Badge>
            </div>
          </CardHeader>
          <CardContent>
            <form onSubmit={(e) => void handleCreate(e)} className="space-y-2.5">
              <div>
                <FieldLabel required>Título / Assunto</FieldLabel>
                <Input
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Ex.: Triagem inicial BPC/LOAS"
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <FieldLabel>Cliente cadastrado</FieldLabel>
                  <Select value={clientId} onChange={(e) => setClientId(e.target.value)}>
                    <option value="">Prospect / Sem vínculo</option>
                    {(clientsQuery.data ?? []).map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.fullName}
                      </option>
                    ))}
                  </Select>
                </div>
                <div>
                  <FieldLabel>Área Jurídica</FieldLabel>
                  <Select value={legalAreaId} onChange={(e) => setLegalAreaId(e.target.value)}>
                    <option value="">Não definida</option>
                    {(areasQuery.data ?? []).map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </Select>
                </div>
              </div>

              {!clientId && (
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <FieldLabel>Nome do interessado</FieldLabel>
                    <Input
                      value={prospectName}
                      onChange={(e) => setProspectName(e.target.value)}
                      placeholder="Nome completo"
                    />
                  </div>
                  <div>
                    <FieldLabel>Telefone / WhatsApp</FieldLabel>
                    <Input
                      value={prospectPhone}
                      onChange={(e) => setProspectPhone(e.target.value)}
                      placeholder="(00) 90000-0000"
                    />
                  </div>
                </div>
              )}

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <FieldLabel>Canal</FieldLabel>
                  <Select
                    value={channel}
                    onChange={(e) => setChannel(e.target.value as AppointmentRecordDto['channel'])}
                  >
                    <option value="presencial">Presencial</option>
                    <option value="video">Vídeo</option>
                    <option value="telefone">Telefone</option>
                    <option value="whatsapp">WhatsApp</option>
                  </Select>
                </div>
                <div>
                  <FieldLabel>Data/Hora</FieldLabel>
                  <Input
                    type="datetime-local"
                    value={attendanceAt}
                    onChange={(e) => setAttendanceAt(e.target.value)}
                  />
                </div>
                <div>
                  <FieldLabel>Situação</FieldLabel>
                  <Select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as AppointmentRecordDto['status'])}
                  >
                    <option value="realizado">Realizado</option>
                    <option value="agendado">Agendado</option>
                    <option value="em_andamento">Em andamento</option>
                    <option value="convertido">Convertido</option>
                  </Select>
                </div>
              </div>

              <div>
                <FieldLabel>Caso Jurídico vinculado (opcional)</FieldLabel>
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
                <FieldLabel>Resumo e Objetivo do Cliente</FieldLabel>
                <Input
                  value={clientGoal}
                  onChange={(e) => setClientGoal(e.target.value)}
                  placeholder="Objetivo principal pretendido"
                />
              </div>

              <div>
                <FieldLabel>Relato Fático Estruturado</FieldLabel>
                <textarea
                  rows={3}
                  value={factsText}
                  onChange={(e) => setFactsText(e.target.value)}
                  placeholder="Cronologia dos fatos narrados no atendimento..."
                  className="w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D6B47A]"
                />
              </div>

              <div>
                <FieldLabel>Documentos pendentes solicitados (1 por linha)</FieldLabel>
                <textarea
                  rows={2}
                  value={pendingDocsRaw}
                  onChange={(e) => setPendingDocsRaw(e.target.value)}
                  placeholder="RG e CPF&#10;Comprovante de residência"
                  className="w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D6B47A]"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <FieldLabel>Próximos passos</FieldLabel>
                  <Input
                    value={nextSteps}
                    onChange={(e) => setNextSteps(e.target.value)}
                    placeholder="Ex.: Aguardar envio do CNIS"
                  />
                </div>
                <div>
                  <FieldLabel>Retorno (sincroniza Agenda)</FieldLabel>
                  <Input
                    type="datetime-local"
                    value={nextAttendanceAt}
                    onChange={(e) => setNextAttendanceAt(e.target.value)}
                  />
                </div>
              </div>

              <Button type="submit" className="w-full">
                <Plus className="h-3.5 w-3.5" />
                Registrar Atendimento
              </Button>
            </form>
          </CardContent>
        </Card>

        <div className="lg:col-span-7 space-y-4">
          <Card>
            <CardHeader className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm font-semibold">Histórico de Atendimentos</span>
              <div className="flex items-center gap-2">
                <div className="relative">
                  <Search className="h-3.5 w-3.5 absolute left-2.5 top-2.5 text-[var(--text-secondary)]" />
                  <Input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Buscar atendimento..."
                    className="pl-8 h-8 w-44 text-xs"
                  />
                </div>
                <Select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="h-8 w-36 text-xs"
                >
                  <option value="all">Todos status</option>
                  <option value="realizado">Realizado</option>
                  <option value="agendado">Agendado</option>
                  <option value="convertido">Convertido</option>
                </Select>
              </div>
            </CardHeader>
            <CardContent className="space-y-2 max-h-72 overflow-y-auto">
              {(appointmentsQuery.data ?? []).length === 0 ? (
                <div className="text-xs text-[var(--text-secondary)] py-6 text-center">
                  Nenhum atendimento registrado até o momento.
                </div>
              ) : (
                (appointmentsQuery.data ?? []).map((item) => {
                  const badge = STATUS_BADGE[item.status];
                  const isSel = selectedAppointment?.id === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setSelectedId(item.id)}
                      className={`w-full text-left p-2.5 rounded-md border text-xs transition-colors cursor-pointer ${
                        isSel
                          ? 'border-[#D6B47A] bg-[var(--bg-elevated)]'
                          : 'border-[var(--border-subtle)] hover:bg-[var(--bg-elevated)]/60'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold">{item.title}</span>
                        <div className="flex items-center gap-1.5">
                          {item.audioConsentRecorded && (
                            <Badge variant="success">Áudio (Consentido)</Badge>
                          )}
                          <Badge variant={badge.variant}>{badge.label}</Badge>
                        </div>
                      </div>
                      <div className="text-[11px] text-[var(--text-secondary)] mt-0.5 flex flex-wrap gap-2">
                        <span>{item.clientName || item.prospectName || 'Sem nome'}</span>
                        <span>• {CHANNEL_LABEL[item.channel]}</span>
                        <span>• {new Date(item.attendanceAt).toLocaleString('pt-BR')}</span>
                      </div>
                    </button>
                  );
                })
              )}
            </CardContent>
          </Card>

          {selectedAppointment && (
            <Card>
              <CardHeader className="flex items-center justify-between">
                <div>
                  <span className="text-sm font-semibold">{selectedAppointment.title}</span>
                  <div className="text-[11px] text-[var(--text-secondary)]">
                    {selectedAppointment.clientName || selectedAppointment.prospectName || 'Prospect'}{' '}
                    {selectedAppointment.legalAreaName ? `• ${selectedAppointment.legalAreaName}` : ''}
                  </div>
                </div>
                {selectedAppointment.nextAttendanceAt && (
                  <Badge variant="accent">
                    <CalendarPlus className="h-3 w-3 mr-1" />
                    Retorno: {new Date(selectedAppointment.nextAttendanceAt).toLocaleString('pt-BR')}
                  </Badge>
                )}
              </CardHeader>
              <CardContent className="space-y-3 text-xs">
                {selectedAppointment.clientGoal && (
                  <div>
                    <span className="font-semibold">Objetivo: </span>
                    {selectedAppointment.clientGoal}
                  </div>
                )}
                {selectedAppointment.factsText && (
                  <div className="p-2.5 rounded bg-[var(--bg-elevated)] whitespace-pre-wrap">
                    {selectedAppointment.factsText}
                  </div>
                )}
                {selectedAppointment.pendingDocuments.length > 0 && (
                  <div>
                    <div className="font-semibold mb-1">Documentos pendentes:</div>
                    <ul className="list-disc pl-4 space-y-0.5">
                      {selectedAppointment.pendingDocuments.map((doc, idx) => (
                        <li key={idx}>{doc}</li>
                      ))}
                    </ul>
                  </div>
                )}

                <div className="border-t border-[var(--border-subtle)] pt-3">
                  <div className="flex items-center gap-2 font-semibold mb-2">
                    <Mic className="h-3.5 w-3.5 text-[#D6B47A]" />
                    <span>Áudio e Transcrição (Estritamente Opt-in)</span>
                  </div>

                  {selectedAppointment.audioConsentRecorded ? (
                    <Alert variant="success">
                      <ShieldCheck className="h-3.5 w-3.5 inline mr-1" />
                      Áudio cifrado no cofre. Termo: {selectedAppointment.audioConsentText}
                    </Alert>
                  ) : (
                    <form onSubmit={(e) => void handleAttachAudio(e)} className="space-y-2">
                      <div className="flex items-center gap-2">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => void handleSelectAudio()}
                        >
                          Selecionar Arquivo de Áudio (.wav/.mp3/.m4a)
                        </Button>
                        <span className="text-[11px] text-[var(--text-secondary)] truncate">
                          {audioFilePath || 'Nenhum arquivo selecionado'}
                        </span>
                      </div>

                      <label className="flex items-start gap-2 text-[11px] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={consentConfirmed}
                          onChange={(e) => setConsentConfirmed(e.target.checked)}
                          className="mt-0.5"
                        />
                        <span>
                          Confirmo que o cliente foi informado e autorizou expressamente a guarda
                          deste áudio criptografado no prontuário local (LGPD).
                        </span>
                      </label>

                      <Input
                        value={consentText}
                        onChange={(e) => setConsentText(e.target.value)}
                        placeholder="Registro do consentimento (ex.: Cliente autorizou verbalmente na presença do advogado em ...)"
                      />

                      <textarea
                        rows={2}
                        value={audioTranscript}
                        onChange={(e) => setAudioTranscript(e.target.value)}
                        placeholder="Transcrição ou anotações do áudio (opcional)"
                        className="w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs"
                      />

                      <Button
                        type="submit"
                        size="sm"
                        disabled={!consentConfirmed || !audioFilePath || consentText.trim().length < 10}
                      >
                        Anexar Áudio com Consentimento
                      </Button>
                    </form>
                  )}
                </div>
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
