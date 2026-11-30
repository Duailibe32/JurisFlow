import { useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Gavel, MapPin, Plus, Trash2, Video } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardHeader } from '../../components/ui/Card';
import { FieldLabel, Input, Select } from '../../components/ui/Input';
import { Alert, Badge } from '../../components/ui/Badge';
import { unwrapIpc } from '../../lib/ipc';

export function HearingsPage() {
  const queryClient = useQueryClient();
  const [title, setTitle] = useState('');
  const [hearingType, setHearingType] = useState<
    'conciliation' | 'instruction' | 'initial' | 'pericia' | 'other'
  >('conciliation');
  const [scheduledDate, setScheduledDate] = useState(new Date().toISOString().slice(0, 10));
  const [scheduledTime, setScheduledTime] = useState('14:00');
  const [modality, setModality] = useState<'presencial' | 'virtual' | 'hibrida'>('virtual');
  const [locationOrLink, setLocationOrLink] = useState('');
  const [clientId, setClientId] = useState('');
  const [caseId, setCaseId] = useState('');
  const [scriptNotes, setScriptNotes] = useState('');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'danger'; msg: string } | null>(null);

  const hearingsQuery = useQuery({
    queryKey: ['hearings'],
    queryFn: () => unwrapIpc(window.jurisflow.hearings.list()),
  });

  const clientsQuery = useQuery({
    queryKey: ['clients'],
    queryFn: () => unwrapIpc(window.jurisflow.clients.list()),
  });

  const casesQuery = useQuery({
    queryKey: ['cases'],
    queryFn: () => unwrapIpc(window.jurisflow.cases.list()),
  });

  const invalidateAll = async () => {
    await queryClient.invalidateQueries({ queryKey: ['hearings'] });
    await queryClient.invalidateQueries({ queryKey: ['agenda'] });
    await queryClient.invalidateQueries({ queryKey: ['dashboard-summary'] });
    await queryClient.invalidateQueries({ queryKey: ['my-day'] });
  };

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setFeedback(null);
    try {
      await unwrapIpc(
        window.jurisflow.hearings.create({
          title: title.trim(),
          hearingType,
          scheduledAt: `${scheduledDate}T${scheduledTime}`,
          modality,
          locationOrLink: locationOrLink.trim(),
          clientId: clientId || null,
          caseId: caseId || null,
          scriptNotes: scriptNotes.trim(),
        }),
      );
      setTitle('');
      setLocationOrLink('');
      setScriptNotes('');
      await invalidateAll();
      setFeedback({ type: 'success', msg: 'Audiência agendada e sincronizada na Agenda.' });
    } catch (err) {
      setFeedback({
        type: 'danger',
        msg: err instanceof Error ? err.message : 'Erro ao agendar audiência.',
      });
    }
  };

  const handleStatusChange = async (
    id: string,
    status: 'scheduled' | 'completed' | 'postponed' | 'canceled',
  ) => {
    await unwrapIpc(window.jurisflow.hearings.update({ id, status }));
    await invalidateAll();
  };

  const handleDelete = async (id: string) => {
    await unwrapIpc(window.jurisflow.hearings.delete(id));
    await invalidateAll();
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <Gavel className="h-5 w-5 text-[#D6B47A]" />
        <div>
          <h2 className="text-lg font-semibold">Audiências e Perícias</h2>
          <p className="text-xs text-[var(--text-secondary)]">
            Controle de atos presenciais ou virtuais, links de videoconferência, roteiros e lembretes automáticos.
          </p>
        </div>
      </div>

      {feedback && (
        <Alert variant={feedback.type === 'success' ? 'success' : 'danger'}>{feedback.msg}</Alert>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <Card className="lg:col-span-5">
          <CardHeader>
            <span className="text-sm font-semibold">Agendar Nova Audiência</span>
          </CardHeader>
          <CardContent>
            <form onSubmit={(e) => void handleCreate(e)} className="space-y-2.5">
              <div>
                <FieldLabel required>Título</FieldLabel>
                <Input
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Ex.: Audiência de Conciliação — JEC"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <FieldLabel>Tipo</FieldLabel>
                  <Select
                    value={hearingType}
                    onChange={(e) =>
                      setHearingType(
                        e.target.value as
                          | 'conciliation'
                          | 'instruction'
                          | 'initial'
                          | 'pericia'
                          | 'other',
                      )
                    }
                  >
                    <option value="conciliation">Conciliação</option>
                    <option value="instruction">Instrução</option>
                    <option value="initial">Inicial / Una</option>
                    <option value="pericia">Perícia</option>
                    <option value="other">Outra</option>
                  </Select>
                </div>
                <div>
                  <FieldLabel>Modalidade</FieldLabel>
                  <Select
                    value={modality}
                    onChange={(e) =>
                      setModality(e.target.value as 'presencial' | 'virtual' | 'hibrida')
                    }
                  >
                    <option value="virtual">Virtual</option>
                    <option value="presencial">Presencial</option>
                    <option value="hibrida">Híbrida</option>
                  </Select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <FieldLabel required>Data</FieldLabel>
                  <Input
                    type="date"
                    value={scheduledDate}
                    onChange={(e) => setScheduledDate(e.target.value)}
                  />
                </div>
                <div>
                  <FieldLabel required>Hora</FieldLabel>
                  <Input
                    type="time"
                    value={scheduledTime}
                    onChange={(e) => setScheduledTime(e.target.value)}
                  />
                </div>
              </div>
              <div>
                <FieldLabel>Local / Link de Videoconferência</FieldLabel>
                <Input
                  value={locationOrLink}
                  onChange={(e) => setLocationOrLink(e.target.value)}
                  placeholder="Sala 2, Fórum Central ou URL Teams/Zoom"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <FieldLabel>Cliente</FieldLabel>
                  <Select value={clientId} onChange={(e) => setClientId(e.target.value)}>
                    <option value="">Sem cliente</option>
                    {(clientsQuery.data ?? []).map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.fullName}
                      </option>
                    ))}
                  </Select>
                </div>
                <div>
                  <FieldLabel>Caso</FieldLabel>
                  <Select value={caseId} onChange={(e) => setCaseId(e.target.value)}>
                    <option value="">Sem caso</option>
                    {(casesQuery.data ?? []).map((cs) => (
                      <option key={cs.id} value={cs.id}>
                        {cs.caseCode} — {cs.title}
                      </option>
                    ))}
                  </Select>
                </div>
              </div>
              <div>
                <FieldLabel>Roteiro / Pontos de Perguntas</FieldLabel>
                <textarea
                  rows={3}
                  value={scriptNotes}
                  onChange={(e) => setScriptNotes(e.target.value)}
                  className="w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-[#D6B47A]"
                  placeholder="Tópicos principais, testemunhas, proposta de acordo..."
                />
              </div>
              <Button type="submit" size="sm">
                <Plus className="h-3.5 w-3.5" />
                Agendar Audiência
              </Button>
            </form>
          </CardContent>
        </Card>

        <Card className="lg:col-span-7">
          <CardHeader>
            <span className="text-sm font-semibold">
              Audiências Registradas ({hearingsQuery.data?.length ?? 0})
            </span>
          </CardHeader>
          <CardContent className="divide-y divide-[var(--border-subtle)] p-0">
            {!hearingsQuery.data || hearingsQuery.data.length === 0 ? (
              <div className="p-6 text-xs text-[var(--text-secondary)]">
                Nenhuma audiência cadastrada.
              </div>
            ) : (
              hearingsQuery.data.map((h) => (
                <div key={h.id} className="p-3 space-y-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-xs font-semibold">{h.title}</div>
                      <div className="text-[11px] text-[var(--text-secondary)]">
                        {h.scheduledAt.replace('T', ' às ')}
                        {h.clientName ? ` • ${h.clientName}` : ''}
                        {h.caseTitle ? ` • ${h.caseTitle}` : ''}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Badge variant="accent">{h.modality}</Badge>
                      <Badge
                        variant={
                          h.status === 'completed'
                            ? 'success'
                            : h.status === 'canceled'
                              ? 'danger'
                              : 'warning'
                        }
                      >
                        {h.status}
                      </Badge>
                    </div>
                  </div>
                  {h.locationOrLink && (
                    <div className="text-[11px] flex items-center gap-1 text-[var(--text-secondary)]">
                      {h.modality === 'virtual' ? (
                        <Video className="h-3.5 w-3.5" />
                      ) : (
                        <MapPin className="h-3.5 w-3.5" />
                      )}
                      <span>{h.locationOrLink}</span>
                    </div>
                  )}
                  {h.scriptNotes && (
                    <div className="text-[11px] p-2 rounded bg-[var(--bg-elevated)]/60">
                      {h.scriptNotes}
                    </div>
                  )}
                  <div className="flex items-center gap-2 pt-1">
                    {h.status === 'scheduled' && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => void handleStatusChange(h.id, 'completed')}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5 text-[#168B76]" />
                        Realizada
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => void handleDelete(h.id)}
                    >
                      <Trash2 className="h-3.5 w-3.5 text-[#B91C1C]" />
                    </Button>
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
