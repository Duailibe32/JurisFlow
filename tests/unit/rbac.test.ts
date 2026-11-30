import { describe, expect, it } from 'vitest';
import { assertPermission, hasPermission } from '@security/rbac';
import { sanitizeAuditSummary } from '@security/audit';

describe('RBAC e Sanitização de Logs', () => {
  it('aplica permissões corretas por perfil jurídico', () => {
    expect(hasPermission('admin', 'security:manage')).toBe(true);
    expect(hasPermission('lawyer', 'deadlines:write')).toBe(true);
    expect(hasPermission('lawyer', 'security:manage')).toBe(false);
    expect(hasPermission('viewer', 'clients:write')).toBe(false);

    expect(() => assertPermission('viewer', 'office:write')).toThrow();
    expect(() => assertPermission('admin', 'office:write')).not.toThrow();
  });

  it('mascara CPFs, e-mails e remove segredos do resumo de auditoria', () => {
    const json = sanitizeAuditSummary({
      masterPassword: 'secret-value',
      description: 'Cliente CPF 123.456.789-01 e email advogado@escritorio.adv.br',
    });

    expect(json).not.toContain('secret-value');
    expect(json).toContain('[REDACTED]');
    expect(json).not.toContain('123.456.789-01');
    expect(json).toContain('123.***.***-01');
    expect(json).not.toContain('advogado@escritorio.adv.br');
  });
});
