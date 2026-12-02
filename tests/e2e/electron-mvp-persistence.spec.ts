import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { _electron as electron, expect, test } from '@playwright/test';

const electronExecutablePath = path.resolve('node_modules/electron/dist/electron.exe');

test('E2E Electron: onboarding, segurança IPC, cadastro de Antônio Duailibe, backup e persistência após fechar/reabrir', async () => {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'jurisflow-e2e-'));
  const mainEntry = path.resolve(JSON.parse(fs.readFileSync('package.json', 'utf8')).main);

  try {
    // 1. Primeira abertura: Onboarding Wizard -> Cadastro -> Backup
    const app1 = await electron.launch({
      executablePath: electronExecutablePath,
      args: [mainEntry],
      env: {
        ...process.env,
        JURISFLOW_TEST_USER_DATA_DIR: tempRoot,
        JURISFLOW_DISABLE_TRAY: '1',
      },
    });

    try {
      const win1 = await app1.firstWindow();
      await win1.waitForLoadState('domcontentloaded');

      // Validação de isolamento de contexto (contextIsolation: true, nodeIntegration: false)
      const securityCheck = await win1.evaluate(() => {
        const g = globalThis as Record<string, unknown>;
        return {
          hasJurisflowApi: typeof g['jurisflow'] === 'object',
          hasNodeRequire: typeof g['require'] !== 'undefined',
          hasProcessGlobal: typeof g['process'] !== 'undefined',
        };
      });
      expect(securityCheck.hasJurisflowApi).toBe(true);
      expect(securityCheck.hasNodeRequire).toBe(false);
      expect(securityCheck.hasProcessGlobal).toBe(false);

      // Etapa 1 do Onboarding
      await win1.locator('#lawyerName').fill('Dr. E2E JurisFlow');
      await win1.locator('#oabNumber').fill('11111');
      await win1.locator('#oabUf').fill('MA');
      await win1.locator('#officeName').fill('Escritório E2E');
      await win1.getByRole('button', { name: 'Avançar' }).click();

      // Etapa 2 do Onboarding
      await win1.getByRole('button', { name: 'Avançar' }).click();

      // Etapa 3 do Onboarding
      await win1.locator('#masterPassword').fill('SenhaE2e#2026');
      await win1.locator('#confirmPassword').fill('SenhaE2e#2026');
      await win1
        .getByLabel(/Confirmo que salvei este Kit de Recuperação Offline/i)
        .check();
      await win1.getByRole('button', { name: 'Concluir Configuração' }).click();

      // Shell principal carregado
      await expect(win1.getByText('Escritório E2E')).toBeVisible({ timeout: 15_000 });

      // Cadastrar Antônio Duailibe no módulo Clientes
      await win1.getByRole('button', { name: 'Clientes' }).first().click();
      await win1.getByRole('button', { name: 'Novo Cliente' }).first().click(); // cabeçalho (o estado vazio também oferece o atalho)
      await win1.getByPlaceholder('Ex.: Antônio Duailibe').fill('Antônio Duailibe');
      await win1.getByPlaceholder('000.000.000-00').fill('11144477735');
      await win1.getByRole('button', { name: 'Cadastrar Cliente' }).click();
      await expect(win1.getByText('Antônio Duailibe')).toBeVisible({ timeout: 10_000 });

      // Gerar backup criptografado completo pela interface
      await win1.getByRole('button', { name: 'Backup e recuperação' }).first().click();
      await win1.getByRole('button', { name: 'Criar Backup Completo' }).click();
      await expect(win1.getByText(/Backup criptografado criado e verificado/i)).toBeVisible({
        timeout: 15_000,
      });
    } finally {
      await app1.close();
    }

    // 2. Segunda abertura completa: LockScreen -> Desbloquear -> Validar persistência
    const app2 = await electron.launch({
      executablePath: electronExecutablePath,
      args: [mainEntry],
      env: {
        ...process.env,
        JURISFLOW_TEST_USER_DATA_DIR: tempRoot,
        JURISFLOW_DISABLE_TRAY: '1',
      },
    });

    try {
      const win2 = await app2.firstWindow();
      await win2.waitForLoadState('domcontentloaded');

      await win2.locator('#loginPassword').fill('SenhaE2e#2026');
      await win2.getByRole('button', { name: 'Desbloquear Cofre' }).click();

      await expect(win2.getByText('Escritório E2E')).toBeVisible({ timeout: 15_000 });
      await expect(win2.getByText(/Último backup:/i)).toBeVisible();

      await win2.getByRole('button', { name: 'Clientes' }).first().click();
      await expect(win2.getByText('Antônio Duailibe')).toBeVisible({ timeout: 10_000 });
    } finally {
      await app2.close();
    }
  } finally {
    try {
      fs.rmSync(tempRoot, { recursive: true, force: true });
    } catch {
      // ignora lock residual de filesystem Windows no cleanup
    }
  }
});
