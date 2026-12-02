import fs from 'node:fs';
import { expect, test } from '@playwright/test';
import { cleanupTemp, completeOnboarding, launchApp, makeTempRoot, openModule } from './helpers';

/**
 * Comparação automática de telas (JurisFlow 1.5.0).
 *
 * Fotografa telas estáveis (dados 100% sintéticos e determinísticos) nos temas claro e escuro e compara
 * com as imagens de referência aprovadas em `tests/e2e/electron-visual-regression.spec.ts-snapshots/`.
 * Falha se o layout mudar além da tolerância — mudança intencional de design exige atualizar as
 * referências conscientemente:  npx playwright test electron-visual-regression --update-snapshots
 */

const SCREENS = [
  { module: 'Clientes', name: 'clientes', ready: 'Helena Sintética Visual' },
  { module: 'Casos jurídicos', name: 'casos', ready: 'Nenhum caso jurídico cadastrado' },
  { module: 'Processos judiciais', name: 'processos', ready: 'Nenhum processo cadastrado' },
  { module: 'Documentos', name: 'documentos', ready: 'Nenhum documento no repositório' },
] as const;

test('Comparação visual: telas principais nos temas claro e escuro', async () => {
  test.setTimeout(180_000);
  const tempRoot = makeTempRoot('jurisflow-e2e-visual-');
  const { app, win } = await launchApp(tempRoot);
  try {
    await win.setViewportSize({ width: 1440, height: 900 });
    await completeOnboarding(win);

    // Versão exibida no rodapé é a do JurisFlow (regressão: exibia a versão do Electron fora do pacote).
    const pkgVersion = (JSON.parse(fs.readFileSync('package.json', 'utf8')) as { version: string }).version;
    await expect(win.getByText(`v${pkgVersion} • Local-First`)).toBeVisible();

    await openModule(win, 'Clientes');
    await win.getByRole('button', { name: 'Novo Cliente' }).first().click();
    await win.getByPlaceholder('Ex.: Antônio Duailibe').fill('Helena Sintética Visual');
    await win.getByPlaceholder('000.000.000-00').fill('529.982.247-25');
    await win.getByRole('button', { name: 'Cadastrar Cliente' }).click();
    await expect(win.getByText('Helena Sintética Visual').first()).toBeVisible({ timeout: 15_000 });

    for (const theme of ['light', 'dark'] as const) {
      await win.locator('html').evaluate((el, t) => {
        el.classList.toggle('dark', t === 'dark');
      }, theme);
      for (const screen of SCREENS) {
        await openModule(win, screen.module);
        await expect(win.getByText(screen.ready).first()).toBeVisible({ timeout: 15_000 });
        // Só a área de conteúdo: barra superior/rodapé têm relógio, notificações e abas dinâmicas.
        await expect(win.locator('main').first()).toHaveScreenshot(`${screen.name}-${theme}.png`, {
          animations: 'disabled',
          caret: 'hide',
          maxDiffPixelRatio: 0.02,
        });
      }
    }
  } finally {
    await app.close();
    cleanupTemp(tempRoot);
  }
});
