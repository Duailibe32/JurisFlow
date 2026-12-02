export type PlainMovementCategory = 'milestone' | 'analysis' | 'action' | 'document' | 'info';

export interface TranslatedMovement {
  movementDate: string;
  plainTitle: string;
  plainExplanation: string;
  technicalReference: string;
  category: PlainMovementCategory;
}

export interface TranslatedProcessStatus {
  label: string;
  description: string;
  tone: 'neutral' | 'info' | 'success' | 'warning';
}

function normalizeForMatch(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export function formatDateBr(isoOrDate: string | null | undefined): string {
  if (!isoOrDate) return 'Data não informada';
  const trimmed = isoOrDate.trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(trimmed);
  if (match) {
    return `${match[3]}/${match[2]}/${match[1]}`;
  }
  const parsed = new Date(trimmed);
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toLocaleDateString('pt-BR');
  }
  return trimmed;
}

export function translateProcessStatus(status: string): TranslatedProcessStatus {
  const norm = normalizeForMatch(status);
  if (norm === 'awaiting_filing' || norm.includes('aguardando protocolo')) {
    return {
      label: 'Em preparação para protocolo',
      description:
        'Estamos conferindo e organizando os documentos e a petição inicial antes de enviar ao tribunal ou órgão.',
      tone: 'neutral',
    };
  }
  if (norm === 'filed' || norm === 'active' || norm === 'in_progress') {
    return {
      label: 'Em andamento normal',
      description:
        'O processo está tramitando normalmente e nossa equipe acompanha cada movimentação oficial.',
      tone: 'info',
    };
  }
  if (norm === 'suspended' || norm.includes('suspens')) {
    return {
      label: 'Temporariamente pausado',
      description:
        'O andamento aguarda o cumprimento de uma etapa externa, decisão superior ou prazo combinado.',
      tone: 'warning',
    };
  }
  if (norm === 'appealing' || norm.includes('recurso')) {
    return {
      label: 'Em fase de recurso',
      description:
        'Uma decisão está sendo reanalisada por instância superior ou turma recursal.',
      tone: 'info',
    };
  }
  if (norm === 'execution' || norm.includes('cumprimento') || norm.includes('execucao')) {
    return {
      label: 'Fase de cumprimento / liberação',
      description:
        'O processo já passou para a etapa de cumprimento da decisão ou cálculo de pagamento.',
      tone: 'success',
    };
  }
  if (norm === 'settled' || norm.includes('acordo')) {
    return {
      label: 'Acordo firmado',
      description:
        'As partes chegaram a um acordo e acompanhamos o cumprimento do que foi combinado.',
      tone: 'success',
    };
  }
  if (norm === 'archived' || norm === 'closed' || norm.includes('arquiv') || norm.includes('encerr')) {
    return {
      label: 'Processo encerrado',
      description:
        'Todas as etapas principais foram concluídas e o processo encontra-se finalizado.',
      tone: 'neutral',
    };
  }
  return {
    label: status ? status : 'Em acompanhamento',
    description:
      'O processo segue ativo sob monitoramento contínuo do nosso escritório.',
    tone: 'info',
  };
}

interface TranslationRule {
  test: (norm: string) => boolean;
  plainTitle: string;
  plainExplanation: string;
  category: PlainMovementCategory;
}

const MOVEMENT_RULES: TranslationRule[] = [
  {
    test: (n) => /conclus[oa]s?\s*(para|ao?)?\s*sentenc/.test(n),
    plainTitle: 'Processo com o juiz para decisão final',
    plainExplanation:
      'Os autos foram entregues ao juiz para analisar todas as provas e proferir a sentença. Não é necessária nenhuma ação sua neste momento.',
    category: 'analysis',
  },
  {
    test: (n) => /conclus[oa]s?/.test(n),
    plainTitle: 'Processo na mesa do juiz para análise',
    plainExplanation:
      'O juiz está analisando o próximo passo ou pedido feito no processo. Assim que houver resposta, avisaremos você.',
    category: 'analysis',
  },
  {
    test: (n) =>
      /(sentenc|julgad[oa])/.test(n) &&
      /(procedente|parcialmente procedente|deferid|favoravel)/.test(n) &&
      !/improcedente/.test(n),
    plainTitle: 'Decisão favorável do juiz (Sentença)',
    plainExplanation:
      'O juiz decidiu favoravelmente (no todo ou em parte) ao pedido. Vamos conferir os prazos e próximos passos para cumprimento.',
    category: 'milestone',
  },
  {
    test: (n) => /(sentenc|julgad[oa])/.test(n) && /improcedente/.test(n),
    plainTitle: 'Decisão do juiz publicada — analisando recurso',
    plainExplanation:
      'Foi publicada uma decisão que não acolheu o pedido nesta fase. Nossa equipe já está analisando os fundamentos e a possibilidade de recurso.',
    category: 'milestone',
  },
  {
    test: (n) => /(sentenc|julgamento|acordao)/.test(n),
    plainTitle: 'Decisão do juiz / tribunal publicada',
    plainExplanation:
      'Uma decisão importante foi registrada no processo. Nossa equipe está analisando o conteúdo para definir os próximos encaminhamentos.',
    category: 'milestone',
  },
  {
    test: (n) => /(tutela|liminar|antecipacao de tutela|decisao interlocutoria)/.test(n),
    plainTitle: 'Decisão provisória do juiz analisada',
    plainExplanation:
      'O juiz analisou um pedido urgente ou questão intermediária durante o andamento do processo.',
    category: 'milestone',
  },
  {
    test: (n) => /(alvara|rpv|precatorio|levantamento|deposito judicial|liberacao de valor)/.test(n),
    plainTitle: 'Liberação de valores em andamento',
    plainExplanation:
      'Há registro de expedição de ordem de pagamento, RPV ou alvará para liberação de valores no processo.',
    category: 'milestone',
  },
  {
    test: (n) => /audienc/.test(n),
    plainTitle: 'Audiência registrada / agendada',
    plainExplanation:
      'Existe movimentação sobre audiência (conciliação ou instrução). Caso sua presença seja necessária, orientaremos com antecedência sobre data e documentos.',
    category: 'action',
  },
  {
    test: (n) => /(pericia|perito|laudo pericial)/.test(n),
    plainTitle: 'Etapa de perícia técnica ou médica',
    plainExplanation:
      'O processo está na fase de avaliação por perito nomeado pelo juiz ou órgão. Avisaremos se houver exame agendado ou manifestação sobre o laudo.',
    category: 'action',
  },
  {
    test: (n) => /(exigencia|carta de exigencia|cumprimento de exigencia)/.test(n),
    plainTitle: 'Órgão solicitou documentos ou esclarecimentos',
    plainExplanation:
      'O órgão administrativo abriu prazo para entrega de documentos complementares ou resposta. Estamos providenciando o atendimento dentro do prazo.',
    category: 'action',
  },
  {
    test: (n) => /(concessao do beneficio|pedido deferido|beneficio concedido|deferimento)/.test(n),
    plainTitle: 'Pedido aprovado pelo órgão',
    plainExplanation:
      'O pedido administrativo foi analisado favoravelmente pelo órgão responsável.',
    category: 'milestone',
  },
  {
    test: (n) => /(intimac|intime-se|disponibilizad|publicad|abertura de vista|vista a)/.test(n),
    plainTitle: 'Nosso escritório foi avisado para se manifestar',
    plainExplanation:
      'O tribunal enviou uma notificação oficial ao advogado para apresentar manifestação ou cumprir uma etapa dentro do prazo legal.',
    category: 'action',
  },
  {
    test: (n) => /(citac|mandado|aviso de recebimento|\bar\b)/.test(n),
    plainTitle: 'A outra parte está sendo comunicada oficialmente',
    plainExplanation:
      'O tribunal expediu comunicação oficial para informar a outra parte sobre o processo e abrir prazo de defesa.',
    category: 'info',
  },
  {
    test: (n) => /despacho/.test(n),
    plainTitle: 'Orientação do juiz sobre os próximos passos',
    plainExplanation:
      'O juiz deu um comando de organização para dar continuidade ao andamento do processo.',
    category: 'analysis',
  },
  {
    test: (n) => /(recurso|apelac|agravo|embargos|contrarrazoes)/.test(n),
    plainTitle: 'Pedido de revisão da decisão (Recurso)',
    plainExplanation:
      'Foi registrado recurso ou manifestação recursal para reanálise de ponto da decisão pelo juiz ou tribunal superior.',
    category: 'action',
  },
  {
    test: (n) => /transito em julgado/.test(n),
    plainTitle: 'Decisão definitiva (sem novos recursos)',
    plainExplanation:
      'Não cabem mais recursos contra a decisão principal. Agora o processo segue para encerramento ou cumprimento do resultado.',
    category: 'milestone',
  },
  {
    test: (n) => /(juntada|petic|contestac|replica|manifestac|documento)/.test(n),
    plainTitle: 'Novos documentos enviados ao processo',
    plainExplanation:
      'Uma petição, comprovante ou documento foi anexado oficialmente aos autos eletrônicos.',
    category: 'document',
  },
  {
    test: (n) => /(distribuic|protocolo|autuac|recebida a peticao inicial)/.test(n),
    plainTitle: 'Processo registrado oficialmente',
    plainExplanation:
      'O processo foi protocolado e distribuído no órgão/vara responsável para começar a tramitar.',
    category: 'milestone',
  },
  {
    test: (n) => /(baixa|arquiv)/.test(n),
    plainTitle: 'Processo finalizado e arquivado',
    plainExplanation:
      'As etapas finais foram concluídas e o processo recebeu baixa/arquivamento oficial.',
    category: 'info',
  },
];

function cleanTechnicalTitle(rawTitle: string): string {
  return rawTitle
    .replace(/\bautos\b/gi, 'processo')
    .replace(/\bjuntada de\b/gi, 'Envio de')
    .replace(/\bexpedido\(a\)\b/gi, 'Emitido')
    .trim();
}

export function translateMovementToPlainLanguage(
  title: string,
  description = '',
): Omit<TranslatedMovement, 'movementDate'> {
  const combined = `${title} ${description}`.trim();
  const norm = normalizeForMatch(combined);
  const technicalReference = title.trim() || description.trim() || 'Registro processual';

  for (const rule of MOVEMENT_RULES) {
    if (rule.test(norm)) {
      return {
        plainTitle: rule.plainTitle,
        plainExplanation: rule.plainExplanation,
        technicalReference,
        category: rule.category,
      };
    }
  }

  const cleaned = cleanTechnicalTitle(title);
  const descTrim = description.trim();
  return {
    plainTitle: cleaned || 'Atualização registrada no processo',
    plainExplanation: descTrim
      ? `Movimentação oficial anotada pelo órgão/tribunal: ${descTrim.slice(0, 180)}${descTrim.length > 180 ? '...' : ''}`
      : 'Nova atualização oficial registrada no andamento do processo. Nossa equipe acompanha os desdobramentos.',
    technicalReference,
    category: 'info',
  };
}

export interface ClientSummaryMessageParams {
  clientName: string;
  processNumber: string;
  caseTitle: string;
  courtOrOrgan: string;
  statusInfo: TranslatedProcessStatus;
  recentMovements: TranslatedMovement[];
  nextAction?: string;
  nextHearing?: { title: string; scheduledAt: string; locationOrLink: string; modality: string } | null;
  customNote?: string;
  officeName: string;
  lawyerDisplay: string;
}

export function buildClientSummaryMessage(params: ClientSummaryMessageParams): string {
  const firstName = params.clientName.trim().split(/\s+/)[0] || params.clientName;
  const lines: string[] = [
    `Olá, ${firstName}! Preparamos um resumo atualizado e em linguagem simples sobre o seu processo.`,
    '',
    `📌 *Caso:* ${params.caseTitle}`,
    `📄 *Número:* ${params.processNumber || 'Em preparação'} (${params.courtOrOrgan || 'Órgão responsável'})`,
    `✅ *Situação atual:* ${params.statusInfo.label} — ${params.statusInfo.description}`,
  ];

  if (params.recentMovements.length > 0) {
    lines.push('', '🕒 *Últimos acontecimentos:*');
    for (const mov of params.recentMovements.slice(0, 3)) {
      lines.push(`• ${formatDateBr(mov.movementDate)} — ${mov.plainTitle}`);
    }
  }

  if (params.nextHearing) {
    const dt = params.nextHearing.scheduledAt.replace('T', ' ').slice(0, 16);
    const mod = params.nextHearing.modality === 'virtual' ? 'Online/Virtual' : 'Presencial';
    lines.push(
      '',
      `📅 *Próxima audiência:* ${params.nextHearing.title} em ${dt} (${mod})${
        params.nextHearing.locationOrLink ? ` — ${params.nextHearing.locationOrLink}` : ''
      }`,
    );
  }

  if (params.nextAction?.trim()) {
    lines.push('', `➡️ *Próximo passo do escritório:* ${params.nextAction.trim()}`);
  }

  if (params.customNote?.trim()) {
    lines.push('', `💬 *Observação:* ${params.customNote.trim()}`);
  }

  lines.push(
    '',
    '📎 Segue em anexo o relatório completo em PDF com toda a linha do tempo explicada de forma clara. Qualquer dúvida, estamos à disposição!',
    '',
    `Atenciosamente,`,
    `${params.lawyerDisplay} — ${params.officeName}`,
  );

  return lines.join('\n');
}
