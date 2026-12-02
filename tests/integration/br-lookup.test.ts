import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { DatabaseConnection } from '@database/connection';
import type { FetchLike } from '@integrations/brLookup/client';
import { BrLookupService } from '@modules/brLookupService';
import { generateRecoveryKey } from '@security/crypto';
import { SessionManager } from '@security/session';
import { AuditService } from '@services/auditService';
import { AuthService } from '@services/authService';
import { BootstrapConfigStore } from '@services/bootstrapConfig';

const tempDirs: string[] = [];
const cleanups: Array<() => void> = [];

afterEach(() => {
  while (cleanups.length > 0) {
    try {
      cleanups.pop()?.();
    } catch {
      // ignora erro de encerramento no Windows
    }
  }
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      try {
        fs.rmSync(dir, { recursive: true, force: true });
      } catch {
        // fallback Windows
      }
    }
  }
});

describe('Integração: Auto-preenchimento Opt-in CEP e CNPJ com Auditoria SQLCipher', () => {
  it('executa consultas opt-in via fetch mockado e registra trilha auditável íntegra', async () => {
    const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jurisflow-br-lookup-'));
    tempDirs.push(baseDir);

    const configStore = new BootstrapConfigStore(path.join(baseDir, 'cfg'));
    const session = new SessionManager();
    const audit = new AuditService();
    let conn: DatabaseConnection | null = null;

    const authService = new AuthService({
      configStore,
      session,
      audit,
      dpapi: {
        isAvailable: () => false,
        encrypt: () => '',
        decrypt: () => Buffer.alloc(0),
      },
      defaultVaultRootPath: path.join(baseDir, 'data'),
      defaultBackupRootPath: path.join(baseDir, 'backups'),
      appVersion: '1.2.0-test',
      getConnection: () => conn,
      setConnection: (c) => {
        conn = c;
      },
    });
    cleanups.push(() => authService.lock());

    authService.completeOnboarding({
      lawyerName: 'Dra. Carla Nogueira',
      oabNumber: '88776',
      oabUf: 'MA',
      officeName: 'Escritório Sintético Lookup',
      cpfCnpj: '',
      phone: '',
      whatsapp: '',
      email: '',
      address: '',
      docHeaderText: '',
      docFooterText: '',
      timezone: 'America/Sao_Paulo',
      clientCodeFormat: 'CLI-0001',
      vaultRootPath: path.join(baseDir, 'data'),
      backupRootPath: path.join(baseDir, 'backups'),
      allowCloudSyncOverride: false,
      activeAreaCodes: ['civel'],
      masterPassword: 'SenhaLookup!2026',
      enableDpapiQuickUnlock: false,
      recoveryKey: generateRecoveryKey(),
      recoveryKeyConfirmed: true,
      theme: 'system',
      inactivityMinutes: 15,
    });

    const userId = session.getUser()!.id;
    const sqlite = conn!.sqlite;

    const fetchMock: FetchLike = async (input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('/api/cep/v2/')) {
        return new Response(
          JSON.stringify({
            cep: '65075441',
            state: 'MA',
            city: 'São Luís',
            neighborhood: 'Renascença',
            street: 'Av. Colares Moreira',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.includes('/api/cnpj/v1/')) {
        return new Response(
          JSON.stringify({
            razao_social: 'DUAILIBE SERVICOS SINTETICOS LTDA',
            nome_fantasia: 'DUAILIBE SINTETICOS',
            descricao_situacao_cadastral: 'ATIVA',
            cnae_fiscal_descricao: 'Serviços administrativos sintéticos',
            cep: '65075441',
            descricao_tipo_de_logradouro: 'AV',
            logradouro: 'COLARES MOREIRA',
            numero: '250',
            complemento: '',
            bairro: 'RENASCENCA',
            municipio: 'SAO LUIS',
            uf: 'MA',
            ddd_telefone_1: '9832001122',
            email: 'contato@sintetico.test',
            qsa: [{ nome_socio: 'ANTÔNIO DUAILIBE' }],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response('{}', { status: 404 });
    };

    const service = new BrLookupService(audit, fetchMock);
    const cepRes = await service.lookupCep(sqlite, userId, '65075-441');
    expect(cepRes.formattedAddress).toBe('Av. Colares Moreira, Renascença, São Luís/MA');

    const cnpjRes = await service.lookupCnpj(sqlite, userId, '11.222.333/0001-81');
    expect(cnpjRes.legalName).toBe('DUAILIBE SERVICOS SINTETICOS LTDA');
    expect(cnpjRes.registrationStatus).toBe('ATIVA');

    const verify = audit.verifyChain(sqlite);
    expect(verify.valid).toBe(true);

    const actions = sqlite
      .prepare('SELECT action FROM audit_logs ORDER BY occurred_at ASC')
      .all() as Array<{ action: string }>;
    const actionNames = actions.map((a) => a.action);
    expect(actionNames).toContain('clients.lookup_cep');
    expect(actionNames).toContain('clients.lookup_cnpj');
  });
});
