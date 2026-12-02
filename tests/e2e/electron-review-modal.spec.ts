import fs from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { cleanupTemp, completeOnboarding, launchApp, makeTempRoot, openModule } from './helpers';

// Dados 100% sintéticos: CPF e CNJ matematicamente válidos, sem correspondência real.
const SYNTH_CPF = '529.982.247-25';
const SYNTH_CNJ = '0801234-20.2026.8.10.0001';

async function extractPdfText(bytes: Uint8Array): Promise<string> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const doc = await pdfjs.getDocument({ data: bytes, useSystemFonts: false }).promise;
  const parts: string[] = [];
  for (let i = 1; i <= doc.numPages; i += 1) {
    const page = await doc.getPage(i);
    const content = await page.getTextContent();
    parts.push(content.items.map((it) => ('str' in it ? it.str : '')).join(' '));
  }
  await doc.cleanup();
  return parts.join('\n');
}

async function field(win: Page, token: string) {
  return win.locator(`[data-testid="review-dialog"] input[data-token="${token}"]`);
}

test('Revisão obrigatória: modal permanece aberto ao clicar, digitar, tabular e alternar formato; dados chegam ao PDF', async () => {
  const tempRoot = makeTempRoot('jurisflow-e2e-review-');
  const { app, win } = await launchApp(tempRoot);
  try {
    await completeOnboarding(win);

    // 1. Abrir o editor
    await openModule(win, 'Petições e modelos');
    await expect(win.getByRole('button', { name: 'Revisar e Gerar' })).toBeVisible({ timeout: 15_000 });

    // 2. Modelo com campos pendentes: o documento padrão usa nome/CPF/endereço/cidade;
    //    inserimos o número do processo pela biblioteca de variáveis.
    await win.getByRole('button', { name: /\{\{processo\.numero\}\}/ }).click();

    // 3. Abrir a revisão obrigatória
    await win.getByRole('button', { name: 'Revisar e Gerar' }).click();
    const dialog = win.getByTestId('review-dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('heading', { name: 'Revisar documento' })).toBeVisible();
    // Rótulos amigáveis, nunca identificadores técnicos
    await expect(dialog.getByRole('textbox', { name: 'CPF ou CNPJ do cliente' })).toBeVisible();
    await expect(dialog.getByRole('textbox', { name: 'Número do processo' })).toBeVisible();
    await expect(dialog.getByText('cliente.cpf', { exact: true })).toHaveCount(0);

    // Gerar bloqueado com obrigatórios pendentes
    await expect(win.getByTestId('review-generate')).toBeDisabled();

    // 4-5. Clicar no CPF e digitar (máscara aplicada) — modal deve continuar aberto e focado
    const cpf = await field(win, 'cliente.cpf');
    await cpf.click();
    await win.keyboard.type('52998224725', { delay: 25 });
    await expect(dialog).toBeVisible();
    await expect(cpf).toBeFocused();
    await expect(cpf).toHaveValue(SYNTH_CPF);

    // Validação: CPF inválido mostra erro abaixo do campo
    await cpf.fill('');
    await cpf.click();
    await win.keyboard.type('12345678900', { delay: 10 });
    await cpf.blur();
    await expect(dialog.getByText(/CPF inválido/)).toBeVisible();
    await cpf.fill('');
    await cpf.click();
    await win.keyboard.type('52998224725', { delay: 10 });
    await expect(dialog.getByText(/CPF inválido/)).toHaveCount(0);

    // Selecionar texto e colar (Ctrl+A / Ctrl+C / Ctrl+V) não fecha o modal nem dispara desfazer do editor
    await cpf.press('Control+a');
    await cpf.press('Control+c');
    await cpf.press('Delete');
    await expect(cpf).toHaveValue('');
    await cpf.press('Control+v');
    await expect(cpf).toHaveValue(SYNTH_CPF);
    await expect(dialog).toBeVisible();

    // 6-7. Número do processo
    const cnj = await field(win, 'processo.numero');
    await cnj.click();
    await win.keyboard.type('08012342020268100001', { delay: 15 });
    await expect(cnj).toHaveValue(SYNTH_CNJ);
    await expect(dialog).toBeVisible();

    // Navegação por teclado: Tab avança entre campos sem fechar
    const nome = await field(win, 'cliente.nome');
    await nome.click();
    await win.keyboard.type('Cliente Sintético Revisão');
    await win.keyboard.press('Tab');
    await expect(dialog).toBeVisible();
    const endereco = await field(win, 'cliente.endereco');
    await endereco.fill('Rua Fictícia de Teste, 100 - São Luís/MA');

    // 8. Alternar formatos
    for (const name of ['Word DOCX editável', 'PDF para impressão', 'PDF Digital']) {
      await dialog.getByRole('radio', { name: new RegExp(name) }).click();
      await expect(dialog).toBeVisible();
    }
    await expect(win.getByTestId('review-filename')).toHaveText(/\.pdf$/);

    // Fechamento intencional (Esc) e retorno ao editor sem perda de dados
    await win.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await win.getByRole('button', { name: 'Revisar e Gerar' }).click();
    await expect(win.getByTestId('review-dialog')).toBeVisible();
    await expect(await field(win, 'cliente.cpf')).toHaveValue(SYNTH_CPF);
    await expect(await field(win, 'processo.numero')).toHaveValue(SYNTH_CNJ);

    // Campos opcionais em branco (cidade) exigem confirmação explícita
    const optionalConfirm = win.getByText(/campo\(s\) opcional\(is\) em branco/);
    if (await optionalConfirm.count()) {
      await expect(win.getByTestId('review-generate')).toBeDisabled();
      await optionalConfirm.click();
    }

    // 9. Modal continua aberto
    await expect(win.getByTestId('review-dialog')).toBeVisible();

    // 10. Gerar
    await expect(win.getByTestId('review-generate')).toBeEnabled();
    await win.getByTestId('review-generate').click();
    await expect(win.getByText('Documento gerado com sucesso')).toBeVisible({ timeout: 30_000 });
    await win.screenshot({ path: 'test-results/review-dialog-success.png' });

    // 11. Conferir o arquivo realmente gerado no cofre (descriptografado via IPC autenticado)
    const b64 = await win.evaluate(async () => {
      const api = (
        globalThis as unknown as {
          jurisflow: {
            templates: { listGenerated: () => Promise<{ data?: Array<{ documentId?: string | null }> }> };
            documents: { preview: (id: string) => Promise<{ ok: boolean; data?: { base64Data: string } }> };
          };
        }
      ).jurisflow;
      const gen = await api.templates.listGenerated();
      const last = gen.data?.[0];
      if (!last?.documentId) return null;
      const prev = await api.documents.preview(last.documentId);
      return prev.ok && prev.data ? prev.data.base64Data : null;
    });
    expect(b64).toBeTruthy();
    const pdfText = await extractPdfText(new Uint8Array(Buffer.from(b64!, 'base64')));
    expect(pdfText.replace(/\s+/g, '')).toContain(SYNTH_CPF);
    expect(pdfText.replace(/\s+/g, '')).toContain(SYNTH_CNJ);
    fs.mkdirSync('test-results', { recursive: true });
    fs.writeFileSync(path.join('test-results', 'review-generated.txt'), pdfText);
  } finally {
    await app.close();
    cleanupTemp(tempRoot);
  }
});
