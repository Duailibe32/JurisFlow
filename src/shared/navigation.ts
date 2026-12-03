export type ModuleGroupId =
  | 'overview'
  | 'workflow'
  | 'docs_deadlines'
  | 'production_mgmt'
  | 'system';

export type ModuleId =
  | 'dashboard'
  | 'my_day'
  | 'inbox'
  | 'agenda'
  | 'kanban'
  | 'clients'
  | 'appointments'
  | 'cases'
  | 'judicial_processes'
  | 'admin_processes'
  | 'documents'
  | 'triage'
  | 'deadlines'
  | 'hearings'
  | 'tasks'
  | 'petitions'
  | 'ai_assistant'
  | 'communication'
  | 'financial'
  | 'calculators'
  | 'reports'
  | 'automations'
  | 'vault'
  | 'backup'
  | 'settings';

export interface NavigationGroup {
  id: ModuleGroupId;
  label: string;
}

export interface NavigationModule {
  id: ModuleId;
  group: ModuleGroupId;
  label: string;
  description: string;
  plannedPhase: number;
  isReady: boolean;
  shortcut?: string;
}

export const NAVIGATION_GROUPS: readonly NavigationGroup[] = [
  { id: 'overview', label: 'Visão Geral & Rotina' },
  { id: 'workflow', label: 'Fluxo & Contencioso' },
  { id: 'docs_deadlines', label: 'Documentos & Prazos' },
  { id: 'production_mgmt', label: 'Produção & Gestão' },
  { id: 'system', label: 'Sistema & Segurança' },
];

export const NAVIGATION_MODULES: readonly NavigationModule[] = [
  {
    id: 'dashboard',
    group: 'overview',
    label: 'Dashboard',
    description: 'Visão consolidada do escritório, status do cofre e resumo da fundação.',
    plannedPhase: 1,
    isReady: true,
  },
  {
    id: 'my_day',
    group: 'overview',
    label: 'Meu dia',
    description: 'Prazos urgentes, compromissos, pendências de revisão e ações do dia.',
    plannedPhase: 2,
    isReady: true,
  },
  {
    id: 'inbox',
    group: 'overview',
    label: 'Caixa de entrada',
    description: 'Recebimento rápido de documentos, alertas recuperados e pendências.',
    plannedPhase: 3,
    isReady: true,
  },
  {
    id: 'agenda',
    group: 'overview',
    label: 'Agenda',
    description: 'Calendário mensal, semanal, diário e linha do tempo do escritório.',
    plannedPhase: 4,
    isReady: true,
  },
  {
    id: 'kanban',
    group: 'workflow',
    label: 'Quadros Kanban',
    description: 'Fluxo jurídico visual estilo Trello com listas, cartões e etiquetas.',
    plannedPhase: 2,
    isReady: true,
  },
  {
    id: 'clients',
    group: 'workflow',
    label: 'Clientes',
    description: 'Cadastro PF/PJ, validação CPF/CNPJ, duplicidade e conflito de interesses.',
    plannedPhase: 2,
    isReady: true,
  },
  {
    id: 'appointments',
    group: 'workflow',
    label: 'Atendimentos',
    description: 'Fichas estruturadas de atendimento inicial e retorno ao cliente.',
    plannedPhase: 6,
    isReady: true,
  },
  {
    id: 'cases',
    group: 'workflow',
    label: 'Casos jurídicos',
    description: 'Demandas, fatos, provas, estratégia e vínculo com clientes e processos.',
    plannedPhase: 2,
    isReady: true,
  },
  {
    id: 'judicial_processes',
    group: 'workflow',
    label: 'Processos judiciais',
    description: 'Acompanhamento CNJ, protocolos, movimentações e instâncias.',
    plannedPhase: 2,
    isReady: true,
  },
  {
    id: 'admin_processes',
    group: 'workflow',
    label: 'Processos administrativos',
    description: 'Requerimentos INSS, PROCON e órgãos administrativos.',
    plannedPhase: 2,
    isReady: true,
  },
  {
    id: 'documents',
    group: 'docs_deadlines',
    label: 'Documentos',
    description: 'Árvore lógica por área, cliente e caso, exportação de pastas e PDFs.',
    plannedPhase: 3,
    isReady: true,
  },
  {
    id: 'triage',
    group: 'docs_deadlines',
    label: 'Triagem inteligente',
    description: 'Importação em lote, OCR local offline, classificação e revisão humana.',
    plannedPhase: 3,
    isReady: true,
    shortcut: 'Ctrl+Shift+D',
  },
  {
    id: 'deadlines',
    group: 'docs_deadlines',
    label: 'Central de prazos',
    description: 'Calculadora multi-regime (CPC, Penal, CLT, Adm) com confirmação humana.',
    plannedPhase: 4,
    isReady: true,
  },
  {
    id: 'hearings',
    group: 'docs_deadlines',
    label: 'Audiências',
    description: 'Controle de audiências, perícias, links virtuais e roteiros.',
    plannedPhase: 4,
    isReady: true,
  },
  {
    id: 'tasks',
    group: 'docs_deadlines',
    label: 'Tarefas',
    description: 'Atividades internas, subtarefas e checklists operacionais.',
    plannedPhase: 2,
    isReady: true,
  },
  {
    id: 'petitions',
    group: 'production_mgmt',
    label: 'Petições e modelos',
    description: 'Modelos DOCX/PDF editáveis, biblioteca de peças e revisão de consistência.',
    plannedPhase: 6,
    isReady: true,
  },
  {
    id: 'ai_assistant',
    group: 'production_mgmt',
    label: 'Assistente jurídico',
    description: 'Análise contextual opcional (Ollama/nuvem) com citações e proteção anti-injeção.',
    plannedPhase: 8,
    isReady: true,
  },
  {
    id: 'communication',
    group: 'production_mgmt',
    label: 'Comunicação',
    description: 'Modelos prontos de mensagens e abertura assistida de conversa.',
    plannedPhase: 6,
    isReady: true,
  },
  {
    id: 'financial',
    group: 'production_mgmt',
    label: 'Financeiro',
    description: 'Honorários, parcelas, custas, recibos e fluxo de caixa em centavos.',
    plannedPhase: 7,
    isReady: true,
  },
  {
    id: 'calculators',
    group: 'production_mgmt',
    label: 'Calculadoras',
    description: 'Cálculos trabalhistas, financeiros e previdenciários com memória de cálculo.',
    plannedPhase: 8,
    isReady: true,
  },
  {
    id: 'reports',
    group: 'production_mgmt',
    label: 'Relatórios',
    description: 'Indicadores por área, prazos, produtividade e exportação PDF/Excel.',
    plannedPhase: 7,
    isReady: true,
  },
  {
    id: 'automations',
    group: 'system',
    label: 'Automações',
    description: 'Gatilhos locais, condições, ações idempotentes e modo de teste.',
    plannedPhase: 7,
    isReady: true,
  },
  {
    id: 'vault',
    group: 'system',
    label: 'Cofre digital',
    description: 'Integridade dos originais cifrados, lixeira recuperável e assinaturas.',
    plannedPhase: 3,
    isReady: true,
  },
  {
    id: 'backup',
    group: 'system',
    label: 'Backup e recuperação',
    description: 'Cópia criptografada completa e restauração validada.',
    plannedPhase: 5,
    isReady: true,
  },
  {
    id: 'settings',
    group: 'system',
    label: 'Configurações',
    description: 'Dados do escritório, aparência, segurança, áreas jurídicas e auditoria.',
    plannedPhase: 1,
    isReady: true,
  },
];
