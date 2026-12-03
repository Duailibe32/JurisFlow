import { expect, test } from '@playwright/test';
import { cleanupTemp, completeOnboarding, launchApp, makeTempRoot, openModule } from './helpers';

/**
 * Calculadoras jurídicas — fluxo real na interface Electron, com dados 100% sintéticos.
 * A atualização de índices é aberta e cancelada: o teste nunca acessa a internet.
 */
test('calculadoras: trabalhista, financeira, previdenciária, salvar, excluir e desfazer', async () => {
  const tempRoot = makeTempRoot('jurisflow-e2e-calc-');
  const { app, win } = await launchApp(tempRoot);
  try {
    await completeOnboarding(win);
    await openModule(win, 'Calculadoras');
    await expect(win.getByTestId('calculators-page')).toBeVisible();
    await expect(win.getByTestId('calc-indices-version')).toContainText('bcb-sgs-');

    // Consentimento explícito: o botão só habilita após marcar a autorização; cancelamos sem consultar.
    await win.getByTestId('calc-update-indices').click();
    await expect(win.getByTestId('calc-update-confirm')).toBeDisabled();
    await win.getByTestId('calc-update-consent').check();
    await expect(win.getByTestId('calc-update-confirm')).toBeEnabled();
    await win.getByRole('button', { name: 'Cancelar' }).click();
    await expect(win.getByTestId('calc-update-dialog')).toBeHidden();

    // Trabalhista — rescisão sem justa causa.
    await win.getByTestId('calc-tab-labor').click();
    await win.getByTestId('lab-admission').fill('2022-03-01');
    await win.getByTestId('lab-termination').fill('2024-08-15');
    await win.getByTestId('lab-salary').fill('3.000,00');
    await win.getByTestId('lab-base-date').fill('2024-08-25');
    await win.getByTestId('calc-run').click();
    await expect(win.getByTestId('calc-section-rescisao')).toBeVisible();
    await expect(win.getByTestId('calc-headline-total')).toContainText('R$');
    await expect(win.getByTestId('calc-review-notice')).toBeVisible();
    await win.getByTestId('calc-save-title').fill('Rescisão sintética E2E');
    await win.getByTestId('calc-save').click();
    await expect(win.getByTestId('calc-save-feedback')).toContainText('Cálculo salvo');
    await expect(win.getByTestId('calc-export-pdf')).toBeEnabled();

    // Financeira — atualização por IPCA com juros.
    await win.getByTestId('calc-tab-financial').click();
    await win.getByTestId('fin-due-0').fill('2023-01-10');
    await win.getByTestId('fin-amount-0').fill('1.000,00');
    await win.getByTestId('fin-base-date').fill('2024-01-10');
    await win.getByTestId('calc-run').click();
    await expect(win.getByTestId('calc-headline-total')).toContainText('R$');
    await expect(win.getByTestId('calc-rules')).toBeVisible();

    // Previdenciária — tempo de contribuição e regras da EC 103.
    await win.getByTestId('calc-tab-social_security').click();
    await win.getByTestId('prev-birth').fill('1965-05-10');
    await win.getByTestId('prev-der').fill('2024-06-01');
    await win.getByTestId('prev-start-0').fill('1990-01-01');
    await win.getByTestId('prev-end-0').fill('2024-05-31');
    await win.getByTestId('calc-run').click();
    await expect(win.getByTestId('calc-section-regras')).toBeVisible();
    await expect(win.getByTestId('calc-section-resumo-tempo')).toBeVisible();

    // Cálculos salvos — abrir, excluir e desfazer.
    await win.getByTestId('calc-tab-saved').click();
    const list = win.getByTestId('calc-saved-list');
    await expect(list).toContainText('Rescisão sintética E2E');
    await win.getByRole('button', { name: 'Excluir Rescisão sintética E2E' }).click();
    await expect(win.getByText('Nenhum cálculo salvo ainda.')).toBeVisible();
    await win.getByTestId('calc-undo-delete').click();
    await expect(list).toContainText('Rescisão sintética E2E');
    await win.getByRole('button', { name: 'Abrir Rescisão sintética E2E' }).click();
    await expect(win.getByTestId('calc-section-rescisao')).toBeVisible();
    await expect(win.getByRole('button', { name: 'Salvar alterações' })).toBeVisible();
  } finally {
    await app.close();
    cleanupTemp(tempRoot);
  }
});
