import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { cleanupTemp, completeOnboarding, launchApp, makeTempRoot, openModule } from './helpers';

/**
 * Fluxo completo do Document Studio (JurisFlow 1.5.0), com dados 100% sintéticos:
 * cliente → identidade visual → editor com barra guiada e prévia → 12 papéis timbrados →
 * biblioteca (56+ modelos) → 3 kits → Revisar e Gerar → documento em "Gerados".
 */

const CLIENT_NAME = 'Helena Sintética Studio';
const CLIENT_CPF = '529.982.247-25';

test('Document Studio: identidade, papéis timbrados, biblioteca, kits, revisão e geração', async () => {
  test.setTimeout(180_000);
  const tempRoot = makeTempRoot('jurisflow-e2e-studio-');
  const shots = path.resolve('test-results', 'screenshots-1.5.0');
  fs.mkdirSync(shots, { recursive: true });
  const { app, win } = await launchApp(tempRoot);
  try {
    await completeOnboarding(win);

    // 1. Cliente sintético pelo cadastro de Clientes
    await openModule(win, 'Clientes');
    await win.getByRole('button', { name: 'Novo Cliente' }).first().click();
    await win.getByPlaceholder('Ex.: Antônio Duailibe').fill(CLIENT_NAME);
    await win.getByPlaceholder('000.000.000-00').fill(CLIENT_CPF);
    await win.locator('div:has(> label:text-is("Endereço completo")) input').fill('Rua das Hortênsias Sintéticas, 45 - São Luís/MA');
    await win.getByRole('button', { name: 'Cadastrar Cliente' }).click();
    await expect(win.getByText(CLIENT_NAME).first()).toBeVisible({ timeout: 15_000 });

    // 2. Configurações > Identidade Visual: salvar um perfil
    await openModule(win, 'Configurações');
    await win.getByRole('button', { name: 'Identidade Visual' }).first().click();
    const nameInput = win.getByPlaceholder('Ex.: Padrão Contencioso / Consultivo');
    await expect(nameInput).toBeVisible({ timeout: 15_000 });
    await nameInput.fill('Identidade E2E Sintética');
    await win.getByRole('button', { name: 'Salvar Identidade Visual' }).click();
    const savedMsg = win.getByText('Identidade visual "Identidade E2E Sintética" salva', { exact: false });
    await expect(savedMsg.first()).toBeVisible({ timeout: 15_000 });
    // Regressão: a confirmação aparece uma única vez (antes era exibida pelo painel e pela página).
    await expect(savedMsg).toHaveCount(1);

    // 3. Petições e modelos: barra guiada + Prévia Preenchida
    await openModule(win, 'Petições e modelos');
    await expect(win.getByText('2. Edite diretamente na folha A4')).toBeVisible({ timeout: 15_000 });
    await win.getByRole('button', { name: 'Prévia Preenchida' }).click();
    await expect(win.getByRole('button', { name: 'Voltar ao Modo Edição' })).toBeVisible();
    await win.getByRole('button', { name: 'Voltar ao Modo Edição' }).click();

    // 4. Papel Timbrado: 12 estilos editáveis
    await win.getByRole('button', { name: 'Papel Timbrado', exact: true }).click();
    await expect(win.getByTestId('letterhead-card').first()).toBeVisible({ timeout: 15_000 });
    expect(await win.getByTestId('letterhead-card').count()).toBeGreaterThanOrEqual(12);

    // 5. Biblioteca: 56+ modelos
    await win.getByRole('button', { name: /^Biblioteca \(\d+\)$/ }).click();
    await expect(win.getByTestId('template-card').first()).toBeVisible({ timeout: 15_000 });
    const templateCount = await win.getByTestId('template-card').count();
    expect(templateCount).toBeGreaterThanOrEqual(56);

    // 6. Kits & Lote: 3 kits documentais
    await win.getByRole('button', { name: 'Kits & Lote' }).click();
    await expect(win.getByTestId('kit-card').first()).toBeVisible({ timeout: 15_000 });
    expect(await win.getByTestId('kit-card').count()).toBe(3);

    // 7. Editor Visual: vincular cliente e Revisar e Gerar
    await win.getByRole('button', { name: 'Editor Visual', exact: true }).click();
    const clientSelect = win.locator('select:has(option:text-is("Sem vínculo específico"))').first();
    await expect(clientSelect).toBeVisible({ timeout: 15_000 });
    await clientSelect.selectOption({ label: CLIENT_NAME });
    await expect(win.getByText('1. Cliente vinculado')).toBeVisible();
    await win.getByRole('button', { name: 'Revisar e Gerar' }).click();
    const dialog = win.getByTestId('review-dialog');
    await expect(dialog).toBeVisible();
    // Dados do cadastro chegam automaticamente (CPF do cliente sintético) como valor-base do campo;
    // digitar substituiria apenas neste documento.
    const cpfField = dialog.locator('input[data-token="cliente.cpf"]');
    await expect(cpfField).toHaveAttribute('placeholder', CLIENT_CPF);
    await expect(cpfField).toHaveValue('');
    await expect(dialog.locator('#rv-cliente-cpf-help')).toContainText('Valor do cadastro');
    await win.screenshot({ path: path.join(shots, 'review-dialog.png') });

    // Lacunas opcionais exigem confirmação explícita; obrigatórios já vêm do cadastro.
    const optionalConfirm = dialog.getByLabel(/opcional\(is\) em branco/i);
    if (await optionalConfirm.count()) await optionalConfirm.check();
    await expect(win.getByTestId('review-generate')).toBeEnabled();
    await win.getByTestId('review-generate').click();
    await expect(dialog.getByText('Documento gerado com sucesso')).toBeVisible({ timeout: 30_000 });
    await win.keyboard.press('Escape');
    await expect(dialog).toBeHidden();

    // 8. Gerados: o documento aparece no histórico do cofre
    await win.getByRole('button', { name: /^Gerados \(\d+\)$/ }).click();
    await expect(win.getByRole('button', { name: /^Gerados \([1-9]\d*\)$/ })).toBeVisible({ timeout: 15_000 });
    await expect(win.getByText('Documentos Gerados no Cofre')).toBeVisible();
    await win.screenshot({ path: path.join(shots, 'studio-generated.png') });
  } finally {
    await app.close();
    cleanupTemp(tempRoot);
  }
});
