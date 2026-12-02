import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { _electron as electron, expect, type ElectronApplication, type Page } from '@playwright/test';

export const electronExecutablePath = path.resolve('node_modules/electron/dist/electron.exe');

export function mainEntry(): string {
  return path.resolve(JSON.parse(fs.readFileSync('package.json', 'utf8')).main as string);
}

export function makeTempRoot(prefix: string): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

export async function launchApp(tempRoot: string): Promise<{ app: ElectronApplication; win: Page }> {
  const app = await electron.launch({
    executablePath: electronExecutablePath,
    args: [mainEntry()],
    env: {
      ...process.env,
      JURISFLOW_TEST_USER_DATA_DIR: tempRoot,
      JURISFLOW_DISABLE_TRAY: '1',
    },
  });
  const win = await app.firstWindow();
  await win.waitForLoadState('domcontentloaded');
  return { app, win };
}

/** Onboarding sintético (dados 100% fictícios). */
export async function completeOnboarding(win: Page): Promise<void> {
  await win.locator('#lawyerName').fill('Dra. Sintética E2E');
  await win.locator('#oabNumber').fill('22222');
  await win.locator('#oabUf').fill('MA');
  await win.locator('#officeName').fill('Escritório Sintético E2E');
  await win.getByRole('button', { name: 'Avançar' }).click();
  await win.getByRole('button', { name: 'Avançar' }).click();
  await win.locator('#masterPassword').fill('SenhaE2e#2026');
  await win.locator('#confirmPassword').fill('SenhaE2e#2026');
  await win.getByLabel(/Confirmo que salvei este Kit de Recuperação Offline/i).check();
  await win.getByRole('button', { name: 'Concluir Configuração' }).click();
  await expect(win.getByText('Escritório Sintético E2E')).toBeVisible({ timeout: 20_000 });
}

export async function openModule(win: Page, label: string): Promise<void> {
  await win.getByRole('button', { name: label }).first().click();
}

export function cleanupTemp(tempRoot: string): void {
  try {
    fs.rmSync(tempRoot, { recursive: true, force: true });
  } catch {
    // Windows pode manter lock breve sobre o banco; não é falha do teste.
  }
}
