import { AppError } from '@shared/errors';
import type { RoleCode } from '@shared/schemas/auth';

export const SYSTEM_PERMISSIONS = [
  { code: 'office:read', module: 'office', description: 'Visualizar dados do escritório' },
  { code: 'office:write', module: 'office', description: 'Editar dados e logotipo do escritório' },
  { code: 'areas:read', module: 'areas', description: 'Listar áreas jurídicas' },
  { code: 'areas:write', module: 'areas', description: 'Ativar, desativar e criar áreas jurídicas' },
  { code: 'settings:read', module: 'settings', description: 'Visualizar preferências do sistema' },
  { code: 'settings:write', module: 'settings', description: 'Alterar preferências e aparência' },
  { code: 'security:manage', module: 'security', description: 'Alterar senha, DPAPI e tempo de bloqueio' },
  { code: 'ai:external', module: 'ai', description: 'Enviar solicitação a um provedor externo de IA' },
  { code: 'audit:read', module: 'audit', description: 'Consultar e verificar logs de auditoria' },
  { code: 'clients:read', module: 'clients', description: 'Visualizar clientes' },
  { code: 'clients:write', module: 'clients', description: 'Cadastrar e editar clientes' },
  { code: 'cases:read', module: 'cases', description: 'Visualizar casos jurídicos' },
  { code: 'cases:write', module: 'cases', description: 'Cadastrar, editar e gerenciar partes de casos' },
  { code: 'processes:read', module: 'processes', description: 'Visualizar processos judiciais e administrativos' },
  { code: 'processes:write', module: 'processes', description: 'Cadastrar processos, protocolos e movimentações' },
  { code: 'kanban:read', module: 'kanban', description: 'Visualizar quadros e cartões Kanban' },
  { code: 'kanban:write', module: 'kanban', description: 'Criar quadros, mover, editar e arquivar cartões' },
  { code: 'tasks:read', module: 'tasks', description: 'Visualizar tarefas e subtarefas' },
  { code: 'tasks:write', module: 'tasks', description: 'Criar, concluir e editar tarefas' },
  { code: 'documents:read', module: 'documents', description: 'Visualizar documentos' },
  { code: 'documents:write', module: 'documents', description: 'Importar, aprovar e gerar documentos' },
  { code: 'deadlines:read', module: 'deadlines', description: 'Visualizar prazos e agenda' },
  { code: 'deadlines:write', module: 'deadlines', description: 'Cadastrar e confirmar prazos' },
  { code: 'finance:read', module: 'finance', description: 'Visualizar financeiro' },
  { code: 'finance:write', module: 'finance', description: 'Lançar honorários e pagamentos' },
  { code: 'backup:manage', module: 'backup', description: 'Executar e restaurar backups' },
  { code: 'calculations:read', module: 'calculations', description: 'Consultar e exportar cálculos jurídicos' },
  { code: 'calculations:write', module: 'calculations', description: 'Salvar cálculos jurídicos e atualizar índices' },
] as const;

export type PermissionCode = (typeof SYSTEM_PERMISSIONS)[number]['code'];

const ALL_PERMISSION_CODES: PermissionCode[] = SYSTEM_PERMISSIONS.map((p) => p.code);

export const ROLE_DEFINITIONS: Record<
  RoleCode,
  { name: string; description: string; permissions: readonly PermissionCode[] }
> = {
  admin: {
    name: 'Administrador',
    description: 'Acesso completo à configuração, segurança, auditoria e operação jurídica.',
    permissions: ALL_PERMISSION_CODES,
  },
  lawyer: {
    name: 'Advogado',
    description: 'Gestão jurídica completa, aprovação documental e confirmação de prazos.',
    permissions: [
      'office:read',
      'areas:read',
      'areas:write',
      'settings:read',
      'settings:write',
      'audit:read',
      'ai:external',
      'clients:read',
      'clients:write',
      'cases:read',
      'cases:write',
      'processes:read',
      'processes:write',
      'kanban:read',
      'kanban:write',
      'tasks:read',
      'tasks:write',
      'documents:read',
      'documents:write',
      'deadlines:read',
      'deadlines:write',
      'finance:read',
      'calculations:read',
      'calculations:write',
    ],
  },
  intern: {
    name: 'Estagiário',
    description: 'Auxílio operacional em clientes, casos, Kanban, documentos e prazos preliminares.',
    permissions: [
      'office:read',
      'areas:read',
      'settings:read',
      'clients:read',
      'clients:write',
      'cases:read',
      'cases:write',
      'processes:read',
      'processes:write',
      'kanban:read',
      'kanban:write',
      'tasks:read',
      'tasks:write',
      'documents:read',
      'documents:write',
      'deadlines:read',
      'calculations:read',
      'calculations:write',
    ],
  },
  secretary: {
    name: 'Secretária',
    description: 'Atendimento inicial, organização de agenda, Kanban e triagem.',
    permissions: [
      'office:read',
      'areas:read',
      'settings:read',
      'clients:read',
      'clients:write',
      'cases:read',
      'processes:read',
      'kanban:read',
      'kanban:write',
      'tasks:read',
      'tasks:write',
      'documents:read',
      'deadlines:read',
    ],
  },
  finance: {
    name: 'Financeiro',
    description: 'Gestão de honorários, parcelas, custas e fluxo de caixa.',
    permissions: [
      'office:read',
      'areas:read',
      'settings:read',
      'clients:read',
      'cases:read',
      'processes:read',
      'tasks:read',
      'finance:read',
      'finance:write',
      'calculations:read',
      'calculations:write',
    ],
  },
  viewer: {
    name: 'Visualizador',
    description: 'Somente leitura de informações autorizadas.',
    permissions: [
      'office:read',
      'areas:read',
      'settings:read',
      'clients:read',
      'cases:read',
      'processes:read',
      'kanban:read',
      'tasks:read',
      'documents:read',
      'deadlines:read',
      'calculations:read',
    ],
  },
};

export function hasPermission(roleCode: RoleCode, permission: PermissionCode): boolean {
  const role = ROLE_DEFINITIONS[roleCode];
  return role.permissions.includes(permission);
}

export function assertPermission(roleCode: RoleCode, permission: PermissionCode): void {
  if (!hasPermission(roleCode, permission)) {
    throw new AppError(
      'FORBIDDEN',
      `Permissão insuficiente para executar esta operação (${permission}).`,
    );
  }
}
