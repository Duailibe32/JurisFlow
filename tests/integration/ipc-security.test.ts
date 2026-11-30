import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { executeSecureHandler } from '@main/ipc/router';
import { generateRecoveryKey } from '@security/crypto';
import { SessionManager } from '@security/session';
import type { DatabaseConnection } from '@database/connection';
import { AuditService } from '@services/auditService';
import { AuthService } from '@services/authService';
import { BootstrapConfigStore } from '@services/bootstrapConfig';

const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('Segurança IPC (Sessão, RBAC e Validação Zod)', () => {
  it('bloqueia acesso sem sessão, valida RBAC e rejeita payloads inválidos', async () => {
    const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jurisflow-ipc-'));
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
      appVersion: '0.1.0-test',
      getConnection: () => conn,
      setConnection: (c) => {
        conn = c;
      },
    });

    const protectedOptions = {
      requireAuth: true,
      permission: 'security:manage' as const,
      schema: z.object({ inactivityMinutes: z.number().int().min(1) }),
      handler: ({ input }: { input: { inactivityMinutes: number } }) => input.inactivityMinutes,
    };

    // 1. Sem sessão -> UNAUTHORIZED
    const unauth = await executeSecureHandler(
      { session, getConnection: () => conn },
      protectedOptions,
      { inactivityMinutes: 10 },
    );
    expect(unauth.ok).toBe(false);
    if (!unauth.ok) {
      expect(unauth.error.code).toBe('UNAUTHORIZED');
    }

    // Configurar e iniciar sessão como admin
    authService.completeOnboarding({
      lawyerName: 'Dr. IPC Teste',
      oabNumber: '55443',
      oabUf: 'RJ',
      officeName: 'Escritório IPC',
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
      masterPassword: 'SenhaSegura#IPC',
      enableDpapiQuickUnlock: false,
      recoveryKey: generateRecoveryKey(),
      recoveryKeyConfirmed: true,
      theme: 'system',
      inactivityMinutes: 15,
    });

    // 2. Payload inválido -> VALIDATION_ERROR
    const invalidPayload = await executeSecureHandler(
      { session, getConnection: () => conn },
      protectedOptions,
      { inactivityMinutes: -5 },
    );
    expect(invalidPayload.ok).toBe(false);
    if (!invalidPayload.ok) {
      expect(invalidPayload.error.code).toBe('VALIDATION_ERROR');
    }

    // 3. Payload válido com permissão -> ok: true
    const validCall = await executeSecureHandler(
      { session, getConnection: () => conn },
      protectedOptions,
      { inactivityMinutes: 20 },
    );
    expect(validCall).toEqual({ ok: true, data: 20 });

    // 4. Sessão com perfil restrito ('viewer') -> FORBIDDEN
    const dek = session.getDekCopy()!;
    session.startSession(
      {
        id: 'viewer-1',
        username: 'visualizador',
        fullName: 'Leitor Restrito',
        oabDisplay: 'N/A',
        roleCode: 'viewer',
      },
      dek,
      15,
    );
    dek.fill(0);

    const forbiddenCall = await executeSecureHandler(
      { session, getConnection: () => conn },
      protectedOptions,
      { inactivityMinutes: 20 },
    );
    expect(forbiddenCall.ok).toBe(false);
    if (!forbiddenCall.ok) {
      expect(forbiddenCall.error.code).toBe('FORBIDDEN');
    }

    authService.lock('manual');
  });
});
