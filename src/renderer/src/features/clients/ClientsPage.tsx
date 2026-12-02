import { useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Building2, Eye, MapPin, Plus, Search, ShieldAlert, UserPlus, Users, X } from 'lucide-react';
import { formatCep, formatCpfOrCnpj } from '@core/validators';
import type { ModuleId } from '@shared/navigation';
import type { ClientDetailDto, ConflictAlertDto } from '@shared/schemas/legal';
import { Button } from '../../components/ui/Button';
import { PageHeader } from '../../components/ui/PageHeader';
import { EmptyState } from '../../components/ui/EmptyState';
import { Card, CardContent } from '../../components/ui/Card';
import { FieldLabel, Input } from '../../components/ui/Input';
import { Alert, Badge } from '../../components/ui/Badge';
import { unwrapIpc } from '../../lib/ipc';
import { ClientDetailView } from './ClientDetailView';

export function ClientsPage({ onNavigate }: { onNavigate: (moduleId: ModuleId) => void }) {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive' | 'archived'>('active');
  const [selectedClientId, setSelectedClientId] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingClient, setEditingClient] = useState<ClientDetailDto | null>(null);

  // Campos do formulário
  const [personType, setPersonType] = useState<'PF' | 'PJ'>('PF');
  const [fullName, setFullName] = useState('');
  const [socialName, setSocialName] = useState('');
  const [cpfCnpj, setCpfCnpj] = useState('');
  const [rg, setRg] = useState('');
  const [rgIssuer, setRgIssuer] = useState('');
  const [birthDate, setBirthDate] = useState('');
  const [maritalStatus, setMaritalStatus] = useState('');
  const [profession, setProfession] = useState('');
  const [phone, setPhone] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [email, setEmail] = useState('');
  const [address, setAddress] = useState('');
  const [cep, setCep] = useState('');
  const [legalRepresentative, setLegalRepresentative] = useState('');
  const [leadSource, setLeadSource] = useState('');
  const [notes, setNotes] = useState('');
  const [conflictAlerts, setConflictAlerts] = useState<ConflictAlertDto[]>([]);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [lookingUpCep, setLookingUpCep] = useState(false);
  const [lookingUpCnpj, setLookingUpCnpj] = useState(false);
  const [lookupFeedback, setLookupFeedback] = useState<{
    type: 'success' | 'warning' | 'danger';
    msg: string;
  } | null>(null);

  const clientsQuery = useQuery({
    queryKey: ['clients', search, statusFilter],
    queryFn: () => unwrapIpc(window.jurisflow.clients.list({ search, status: statusFilter })),
  });

  const openCreateModal = () => {
    setEditingClient(null);
    setPersonType('PF');
    setFullName('');
    setSocialName('');
    setCpfCnpj('');
    setRg('');
    setRgIssuer('');
    setBirthDate('');
    setMaritalStatus('');
    setProfession('');
    setPhone('');
    setWhatsapp('');
    setEmail('');
    setAddress('');
    setCep('');
    setLegalRepresentative('');
    setLeadSource('');
    setNotes('');
    setConflictAlerts([]);
    setFormError(null);
    setLookupFeedback(null);
    setModalOpen(true);
  };

  const openEditModal = async (clientId: string) => {
    const detail = await unwrapIpc(window.jurisflow.clients.get(clientId));
    setEditingClient(detail);
    setPersonType(detail.personType);
    setFullName(detail.fullName);
    setSocialName(detail.socialName);
    setCpfCnpj(detail.cpfCnpjFormatted);
    setRg(detail.rg);
    setRgIssuer(detail.rgIssuer);
    setBirthDate(detail.birthDate ?? '');
    setMaritalStatus(detail.maritalStatus);
    setProfession(detail.profession);
    setPhone(detail.contacts.find((c) => c.contactType === 'phone')?.value ?? '');
    setWhatsapp(detail.contacts.find((c) => c.contactType === 'whatsapp')?.value ?? '');
    setEmail(detail.contacts.find((c) => c.contactType === 'email')?.value ?? '');
    setAddress(detail.address);
    setCep(detail.cep);
    setLegalRepresentative(detail.legalRepresentative);
    setLeadSource(detail.leadSource);
    setNotes(detail.notes);
    setConflictAlerts(detail.conflicts);
    setFormError(null);
    setLookupFeedback(null);
    setModalOpen(true);
  };

  const runConflictCheck = async (nextName: string, nextCpf: string) => {
    if (nextName.trim().length < 4 && nextCpf.replace(/\D/g, '').length < 11) {
      setConflictAlerts([]);
      return;
    }
    try {
      const alerts = await unwrapIpc(
        window.jurisflow.clients.checkConflicts({
          fullName: nextName,
          cpfCnpj: nextCpf,
          excludeClientId: editingClient?.id,
        }),
      );
      setConflictAlerts(alerts);
    } catch {
      // Silencioso em checagem auxiliar
    }
  };

  const handleLookupCep = async () => {
    setLookupFeedback(null);
    setLookingUpCep(true);
    try {
      const res = await unwrapIpc(window.jurisflow.clients.lookupCep(cep));
      setCep(res.cep);
      if (res.formattedAddress) {
        setAddress(res.formattedAddress);
      }
      setLookupFeedback({
        type: 'success',
        msg: `CEP ${res.cep} localizado (${res.provider}): endereço preenchido. Confira ou adicione número/complemento.`,
      });
    } catch (err) {
      setLookupFeedback({
        type: 'danger',
        msg: err instanceof Error ? err.message : 'Não foi possível consultar o CEP.',
      });
    } finally {
      setLookingUpCep(false);
    }
  };

  const handleLookupCnpj = async () => {
    setLookupFeedback(null);
    setLookingUpCnpj(true);
    try {
      const res = await unwrapIpc(window.jurisflow.clients.lookupCnpj(cpfCnpj));
      setPersonType('PJ');
      setCpfCnpj(res.cnpj);
      if (res.legalName) setFullName(res.legalName);
      if (res.tradeName && !socialName.trim()) setSocialName(res.tradeName);
      if (res.cep) setCep(res.cep);
      if (res.formattedAddress) setAddress(res.formattedAddress);
      if (res.phone && !phone.trim()) setPhone(res.phone);
      if (res.email && !email.trim()) setEmail(res.email);
      if (res.legalRepresentative && !legalRepresentative.trim()) {
        setLegalRepresentative(res.legalRepresentative);
      }
      await runConflictCheck(res.legalName || fullName, res.cnpj);
      setLookupFeedback({
        type: 'success',
        msg: `CNPJ consultado (${res.provider}) — Situação: ${res.registrationStatus || 'Informada'}${
          res.mainActivity ? ` • CNAE: ${res.mainActivity}` : ''
        }.`,
      });
    } catch (err) {
      setLookupFeedback({
        type: 'danger',
        msg: err instanceof Error ? err.message : 'Não foi possível consultar o CNPJ.',
      });
    } finally {
      setLookingUpCnpj(false);
    }
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSaving(true);
    try {
      const contacts = [
        whatsapp.trim()
          ? { contactType: 'whatsapp' as const, value: whatsapp.trim(), label: 'WhatsApp', isPrimary: true }
          : null,
        phone.trim()
          ? { contactType: 'phone' as const, value: phone.trim(), label: 'Telefone', isPrimary: !whatsapp.trim() }
          : null,
        email.trim()
          ? { contactType: 'email' as const, value: email.trim(), label: 'E-mail', isPrimary: true }
          : null,
      ].filter((c): c is NonNullable<typeof c> => c !== null);

      const payload = {
        personType,
        fullName: fullName.trim(),
        socialName: socialName.trim(),
        cpfCnpj: cpfCnpj.trim(),
        rg: rg.trim(),
        rgIssuer: rgIssuer.trim(),
        birthDate: birthDate.trim() || null,
        nationality: 'Brasileira',
        maritalStatus: maritalStatus.trim(),
        profession: profession.trim(),
        address: address.trim(),
        cep: cep.trim(),
        legalRepresentative: legalRepresentative.trim(),
        leadSource: leadSource.trim(),
        firstAttendanceAt: null,
        status: editingClient ? (editingClient.status as 'active' | 'inactive' | 'archived') : ('active' as const),
        notes: notes.trim(),
        contacts,
      };

      if (editingClient) {
        await unwrapIpc(window.jurisflow.clients.update({ ...payload, id: editingClient.id }));
        await queryClient.invalidateQueries({ queryKey: ['client', editingClient.id] });
      } else {
        await unwrapIpc(window.jurisflow.clients.create(payload));
      }

      await queryClient.invalidateQueries({ queryKey: ['clients'] });
      await queryClient.invalidateQueries({ queryKey: ['dashboard-summary'] });
      setModalOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Erro ao salvar cliente.');
    } finally {
      setSaving(false);
    }
  };

  if (selectedClientId && !modalOpen) {
    return (
      <ClientDetailView
        clientId={selectedClientId}
        onBack={() => setSelectedClientId(null)}
        onEdit={(id) => void openEditModal(id)}
        onNavigate={onNavigate}
      />
    );
  }

  return (
    <div className="jf-page-enter space-y-4">
      <PageHeader
        icon={Users}
        title="Clientes"
        description="Cadastro único PF/PJ com validação CPF/CNPJ, detecção de duplicidade e conflito de interesses. Casos, processos e documentos ficam vinculados a cada cliente."
        actions={
          <Button size="sm" onClick={openCreateModal}>
            <UserPlus className="h-3.5 w-3.5" />
            Novo Cliente
          </Button>
        }
      />

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-60 max-w-md">
          <Search className="h-3.5 w-3.5 absolute left-3 top-2.5 text-[var(--text-secondary)]" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por nome, CPF/CNPJ, código ou telefone..."
            className="pl-8"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
          className="h-9 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 text-xs"
        >
          <option value="active">Somente ativos</option>
          <option value="all">Todos os status</option>
          <option value="inactive">Inativos</option>
          <option value="archived">Arquivados</option>
        </select>
      </div>

      <Card>
        <CardContent className="p-0 overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-[var(--bg-elevated)] text-[var(--text-secondary)]">
              <tr>
                <th className="px-4 py-2.5 font-medium">Código</th>
                <th className="px-4 py-2.5 font-medium">Nome / Razão Social</th>
                <th className="px-4 py-2.5 font-medium">CPF / CNPJ</th>
                <th className="px-4 py-2.5 font-medium">Contato</th>
                <th className="px-4 py-2.5 font-medium">Áreas / Casos</th>
                <th className="px-4 py-2.5 font-medium text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]">
              {(clientsQuery.data ?? []).length === 0 ? (
                <tr>
                  <td colSpan={6}>
                    <EmptyState
                      icon={Users}
                      title={search.trim() ? 'Nenhum cliente encontrado' : 'Nenhum cliente cadastrado'}
                      description={
                        search.trim()
                          ? 'Revise o termo da busca ou o filtro de situação.'
                          : 'Cadastre o primeiro cliente para vincular casos, processos e documentos.'
                      }
                      action={
                        !search.trim() && (
                          <Button size="sm" onClick={openCreateModal}>
                            <UserPlus className="h-3.5 w-3.5" /> Novo Cliente
                          </Button>
                        )
                      }
                    />
                  </td>
                </tr>
              ) : (
                (clientsQuery.data ?? []).map((c) => (
                  <tr
                    key={c.id}
                    className="hover:bg-[var(--bg-elevated)]/40 cursor-pointer"
                    onClick={() => setSelectedClientId(c.id)}
                  >
                    <td className="px-4 py-2.5 font-mono text-[11px]">{c.internalCode}</td>
                    <td className="px-4 py-2.5">
                      <span className="flex items-center gap-2 font-medium">
                        <span
                          aria-hidden="true"
                          className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#D6B47A]/20 text-[10px] font-semibold text-[#8A6A35] dark:text-[#E5C993]"
                        >
                          {c.fullName
                            .split(/s+/)
                            .filter(Boolean)
                            .slice(0, 2)
                            .map((p) => p.charAt(0).toUpperCase())
                            .join('')}
                        </span>
                        <span className="truncate">{c.fullName}</span>
                      </span>
                    </td>
                    <td className="px-4 py-2.5 font-mono text-[11px]">
                      {c.cpfCnpjFormatted || '—'}
                    </td>
                    <td className="px-4 py-2.5 text-[var(--text-secondary)]">
                      {c.primaryPhone || c.primaryEmail || '—'}
                    </td>
                    <td className="px-4 py-2.5">
                      <div className="flex flex-wrap gap-1">
                        <Badge variant="neutral">{c.casesCount} caso(s)</Badge>
                        {c.areas.map((a) => (
                          <Badge key={a.id} variant="accent">
                            {a.name}
                          </Badge>
                        ))}
                      </div>
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedClientId(c.id);
                        }}
                      >
                        <Eye className="h-3.5 w-3.5" />
                        Ficha
                      </Button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </CardContent>
      </Card>

      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-xl">
            <div className="px-5 py-3.5 border-b border-[var(--border-subtle)] flex items-center justify-between">
              <h3 className="text-sm font-semibold">
                {editingClient ? `Editar Cliente — ${editingClient.internalCode}` : 'Cadastrar Novo Cliente'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={(e) => void handleSave(e)} className="p-5 space-y-4">
              {formError && <Alert variant="danger">{formError}</Alert>}
              {lookupFeedback && (
                <Alert variant={lookupFeedback.type}>{lookupFeedback.msg}</Alert>
              )}

              {conflictAlerts.length > 0 && (
                <Alert variant="warning" title="Possível Duplicidade ou Conflito de Interesses">
                  <ul className="space-y-1">
                    {conflictAlerts.map((a, idx) => (
                      <li key={idx} className="flex items-start gap-1.5">
                        <ShieldAlert className="h-3.5 w-3.5 mt-0.5 shrink-0 text-[#B45309]" />
                        <span>{a.message}</span>
                      </li>
                    ))}
                  </ul>
                </Alert>
              )}

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div>
                  <FieldLabel>Tipo de Pessoa</FieldLabel>
                  <select
                    value={personType}
                    onChange={(e) => setPersonType(e.target.value as 'PF' | 'PJ')}
                    className="flex h-9 w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 text-sm"
                  >
                    <option value="PF">Pessoa Física (PF)</option>
                    <option value="PJ">Pessoa Jurídica (PJ)</option>
                  </select>
                </div>
                <div className="md:col-span-2">
                  <FieldLabel required>
                    {personType === 'PF' ? 'Nome completo' : 'Razão social'}
                  </FieldLabel>
                  <Input
                    value={fullName}
                    onChange={(e) => {
                      setFullName(e.target.value);
                      void runConflictCheck(e.target.value, cpfCnpj);
                    }}
                    placeholder="Ex.: Antônio Duailibe"
                  />
                </div>
                <div>
                  <FieldLabel>{personType === 'PF' ? 'CPF' : 'CNPJ'}</FieldLabel>
                  <div className="flex gap-1.5">
                    <Input
                      value={cpfCnpj}
                      onChange={(e) => {
                        const formatted = formatCpfOrCnpj(e.target.value);
                        setCpfCnpj(formatted);
                        void runConflictCheck(fullName, formatted);
                      }}
                      placeholder={personType === 'PF' ? '000.000.000-00' : '00.000.000/0000-00'}
                    />
                    {(personType === 'PJ' || cpfCnpj.replace(/\D/g, '').length > 11) && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={lookingUpCnpj || cpfCnpj.replace(/\D/g, '').length < 14}
                        onClick={() => void handleLookupCnpj()}
                        title="Consulta opt-in em base pública brasileira (BrasilAPI / ReceitaWS)"
                      >
                        <Building2 className="h-3.5 w-3.5" />
                        {lookingUpCnpj ? 'Buscando...' : 'Consultar CNPJ'}
                      </Button>
                    )}
                  </div>
                </div>
                <div>
                  <FieldLabel>RG</FieldLabel>
                  <Input value={rg} onChange={(e) => setRg(e.target.value)} />
                </div>
                <div>
                  <FieldLabel>Órgão Emissor</FieldLabel>
                  <Input value={rgIssuer} onChange={(e) => setRgIssuer(e.target.value)} />
                </div>
                <div>
                  <FieldLabel>WhatsApp</FieldLabel>
                  <Input
                    value={whatsapp}
                    onChange={(e) => setWhatsapp(e.target.value)}
                    placeholder="(98) 99000-0000"
                  />
                </div>
                <div>
                  <FieldLabel>Telefone</FieldLabel>
                  <Input value={phone} onChange={(e) => setPhone(e.target.value)} />
                </div>
                <div>
                  <FieldLabel>E-mail</FieldLabel>
                  <Input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </div>
                <div>
                  <FieldLabel>Estado Civil</FieldLabel>
                  <Input value={maritalStatus} onChange={(e) => setMaritalStatus(e.target.value)} />
                </div>
                <div>
                  <FieldLabel>Profissão</FieldLabel>
                  <Input value={profession} onChange={(e) => setProfession(e.target.value)} />
                </div>
                <div>
                  <FieldLabel>Data de Nascimento</FieldLabel>
                  <Input
                    type="date"
                    value={birthDate}
                    onChange={(e) => setBirthDate(e.target.value)}
                  />
                </div>
                <div className="md:col-span-2">
                  <FieldLabel>Endereço completo</FieldLabel>
                  <Input value={address} onChange={(e) => setAddress(e.target.value)} />
                </div>
                <div>
                  <FieldLabel>CEP</FieldLabel>
                  <div className="flex gap-1.5">
                    <Input
                      value={cep}
                      onChange={(e) => setCep(formatCep(e.target.value))}
                      placeholder="00000-000"
                    />
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={lookingUpCep || cep.replace(/\D/g, '').length < 8}
                      onClick={() => void handleLookupCep()}
                      title="Consulta opt-in de CEP (BrasilAPI / ViaCEP)"
                    >
                      <MapPin className="h-3.5 w-3.5" />
                      {lookingUpCep ? 'Buscando...' : 'Buscar CEP'}
                    </Button>
                  </div>
                </div>
                <div>
                  <FieldLabel>Nome Social (opcional)</FieldLabel>
                  <Input value={socialName} onChange={(e) => setSocialName(e.target.value)} />
                </div>
                <div>
                  <FieldLabel>Representante Legal</FieldLabel>
                  <Input
                    value={legalRepresentative}
                    onChange={(e) => setLegalRepresentative(e.target.value)}
                  />
                </div>
                <div>
                  <FieldLabel>Origem do Contato</FieldLabel>
                  <Input
                    value={leadSource}
                    onChange={(e) => setLeadSource(e.target.value)}
                    placeholder="Indicação, Google, Retorno..."
                  />
                </div>
                <div className="md:col-span-3">
                  <FieldLabel>Observações</FieldLabel>
                  <textarea
                    rows={3}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    className="w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5 text-sm"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-[var(--border-subtle)]">
                <Button variant="outline" onClick={() => setModalOpen(false)}>
                  Cancelar
                </Button>
                <Button type="submit" disabled={saving}>
                  <Plus className="h-3.5 w-3.5" />
                  {saving ? 'Salvando...' : editingClient ? 'Salvar Alterações' : 'Cadastrar Cliente'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
