import crypto from 'node:crypto';
import type Database from 'better-sqlite3-multiple-ciphers';
import { AppError } from '@shared/errors';
import type {
  CommunicationRecordDto,
  CommunicationTemplateDto,
} from '@shared/schemas/productivity';
import type { AuditService } from '@services/auditService';

const COMMUNICATION_TEMPLATES: CommunicationTemplateDto[] = [
  {
    code: 'docs_solicitacao',
    title: 'Solicitação de documentos pendentes',
    channel: 'whatsapp',
    subject: 'Documentos pendentes para continuidade do atendimento',
    body: 'Olá, {{client_name}}! Para darmos andamento em {{case_title}}, precisamos que nos envie os documentos pendentes combinados no atendimento. Qualquer dúvida, estamos à disposição.',
  },
  {
    code: 'docs_recebidos',
    title: 'Confirmação de documentos recebidos',
    channel: 'whatsapp',
    subject: 'Confirmação de recebimento de documentos',
    body: 'Olá, {{client_name}}! Confirmamos o recebimento e a conferência dos documentos referentes a {{case_title}}. Avisaremos assim que houver nova movimentação.',
  },
  {
    code: 'audiencia_lembrete',
    title: 'Lembrete de audiência / atendimento',
    channel: 'whatsapp',
    subject: 'Lembrete de audiência agendada',
    body: 'Olá, {{client_name}}! Lembramos de nossa audiência/atendimento referente a {{case_title}}. Lembre-se de levar documento oficial com foto (RG ou CNH).',
  },
  {
    code: 'atualizacao_andamento',
    title: 'Atualização de andamento processual',
    channel: 'whatsapp',
    subject: 'Atualização sobre seu processo',
    body: 'Olá, {{client_name}}! Há uma atualização importante sobre {{case_title}}. Em resumo: [descrever andamento]. Fale conosco se precisar esclarecer algum ponto.',
  },
  {
    code: 'email_encaminhamento',
    title: 'Encaminhamento formal por e-mail',
    channel: 'email',
    subject: 'JurisFlow — Informações sobre {{case_title}}',
    body: 'Prezado(a) {{client_name}},\n\nEncaminhamos as informações atualizadas referentes ao caso {{case_title}}.\n\nAtenciosamente,\nEscritório Jurídico',
  },
];

function normalizeWhatsAppBrazil(phoneRaw: string): string {
  const digits = phoneRaw.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('55') && digits.length >= 12) {
    return digits;
  }
  return `55${digits}`;
}

interface RawCommunicationRow {
  id: string;
  client_id: string;
  client_name: string;
  case_id: string | null;
  case_title: string | null;
  channel: 'whatsapp' | 'email' | 'telefone' | 'presencial';
  template_code: string;
  recipient: string;
  subject: string;
  message_body: string;
  external_url: string;
  status: 'rascunho' | 'aberto' | 'enviado_confirmado';
  sent_at: string | null;
  created_at: string;
  updated_at: string;
}

function mapCommRow(row: RawCommunicationRow): CommunicationRecordDto {
  return {
    id: row.id,
    clientId: row.client_id,
    clientName: row.client_name,
    caseId: row.case_id,
    caseTitle: row.case_title,
    channel: row.channel,
    templateCode: row.template_code,
    recipient: row.recipient,
    subject: row.subject,
    messageBody: row.message_body,
    externalUrl: row.external_url,
    status: row.status,
    sentAt: row.sent_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export class CommunicationsService {
  private readonly audit: AuditService;

  public constructor(audit: AuditService) {
    this.audit = audit;
  }

  public listTemplates(): CommunicationTemplateDto[] {
    return COMMUNICATION_TEMPLATES;
  }

  public list(
    sqlite: Database.Database,
    filters: { clientId?: string; caseId?: string } = {},
  ): CommunicationRecordDto[] {
    const rows = sqlite
      .prepare(
        `SELECT cm.*, c.full_name AS client_name, lc.title AS case_title
         FROM communications cm
         JOIN clients c ON c.id = cm.client_id
         LEFT JOIN legal_cases lc ON lc.id = cm.case_id
         ORDER BY cm.created_at DESC`,
      )
      .all() as RawCommunicationRow[];

    return rows
      .filter((r) => {
        if (filters.clientId && r.client_id !== filters.clientId) return false;
        if (filters.caseId && r.case_id !== filters.caseId) return false;
        return true;
      })
      .map(mapCommRow);
  }

  /**
   * Prepara mensagem e URL segura (wa.me ou mailto), sem qualquer envio silencioso.
   */
  public prepare(
    sqlite: Database.Database,
    userId: string,
    input: {
      clientId: string;
      caseId?: string | null;
      channel?: 'whatsapp' | 'email' | 'telefone' | 'presencial';
      templateCode?: string;
      recipient?: string;
      subject?: string;
      messageBody: string;
    },
  ): CommunicationRecordDto {
    const client = sqlite
      .prepare('SELECT id, full_name FROM clients WHERE id = ? AND deleted_at IS NULL')
      .get(input.clientId) as { id: string; full_name: string } | undefined;

    if (!client) {
      throw new AppError('NOT_FOUND', 'Cliente não encontrado para registrar comunicação.');
    }

    const contacts = sqlite
      .prepare(
        'SELECT contact_type, value FROM client_contacts WHERE client_id = ? ORDER BY is_primary DESC',
      )
      .all(client.id) as Array<{ contact_type: string; value: string }>;

    const channel = input.channel ?? 'whatsapp';
    const defaultPhone =
      contacts.find((c) => c.contact_type === 'whatsapp')?.value ??
      contacts.find((c) => c.contact_type === 'phone')?.value ??
      '';
    const defaultEmail = contacts.find((c) => c.contact_type === 'email')?.value ?? '';

    const recipient =
      input.recipient?.trim() || (channel === 'email' ? defaultEmail : defaultPhone);

    let externalUrl = '';
    if (channel === 'whatsapp') {
      const normalizedPhone = normalizeWhatsAppBrazil(recipient);
      const encodedText = encodeURIComponent(input.messageBody);
      externalUrl = normalizedPhone
        ? `https://wa.me/${normalizedPhone}?text=${encodedText}`
        : `https://wa.me/?text=${encodedText}`;
    } else if (channel === 'email' && recipient.includes('@')) {
      const subject = encodeURIComponent(input.subject?.trim() || 'Contato Jurídico');
      const body = encodeURIComponent(input.messageBody);
      externalUrl = `mailto:${encodeURIComponent(recipient)}?subject=${subject}&body=${body}`;
    }

    const id = crypto.randomUUID();
    const now = new Date().toISOString();

    sqlite
      .prepare(
        `INSERT INTO communications (
          id, client_id, case_id, channel, template_code, recipient, subject,
          message_body, external_url, status, sent_at, created_by_user_id, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'rascunho', NULL, ?, ?, ?)`,
      )
      .run(
        id,
        client.id,
        input.caseId ?? null,
        channel,
        input.templateCode ?? 'custom',
        recipient,
        (input.subject ?? '').trim(),
        input.messageBody,
        externalUrl,
        userId,
        now,
        now,
      );

    this.audit.append(sqlite, {
      userId,
      action: 'communication.prepare',
      entityType: 'communication',
      entityId: id,
      summary: { message: `Mensagem preparada (${channel}) para ${client.full_name}` },
    });

    const created = this.list(sqlite, { clientId: client.id }).find((c) => c.id === id);
    if (!created) {
      throw new AppError('INTERNAL_ERROR', 'Falha ao recuperar comunicação recém-criada.');
    }
    return created;
  }

  public markStatus(
    sqlite: Database.Database,
    userId: string,
    input: { id: string; status: 'rascunho' | 'aberto' | 'enviado_confirmado' },
  ): CommunicationRecordDto {
    const existing = sqlite
      .prepare(
        `SELECT cm.*, c.full_name AS client_name, lc.title AS case_title
         FROM communications cm
         JOIN clients c ON c.id = cm.client_id
         LEFT JOIN legal_cases lc ON lc.id = cm.case_id
         WHERE cm.id = ?`,
      )
      .get(input.id) as RawCommunicationRow | undefined;

    if (!existing) {
      throw new AppError('NOT_FOUND', 'Registro de comunicação não encontrado.');
    }

    const now = new Date().toISOString();
    const sentAt = input.status === 'enviado_confirmado' ? now : existing.sent_at;

    sqlite
      .prepare(
        `UPDATE communications
         SET status = ?, sent_at = ?, updated_at = ?
         WHERE id = ?`,
      )
      .run(input.status, sentAt, now, input.id);

    this.audit.append(sqlite, {
      userId,
      action: 'communication.status',
      entityType: 'communication',
      entityId: input.id,
      summary: { message: `Comunicação marcada como ${input.status} (${existing.client_name})` },
    });

    const updated = sqlite
      .prepare(
        `SELECT cm.*, c.full_name AS client_name, lc.title AS case_title
         FROM communications cm
         JOIN clients c ON c.id = cm.client_id
         LEFT JOIN legal_cases lc ON lc.id = cm.case_id
         WHERE cm.id = ?`,
      )
      .get(input.id) as RawCommunicationRow;

    return mapCommRow(updated);
  }
}
