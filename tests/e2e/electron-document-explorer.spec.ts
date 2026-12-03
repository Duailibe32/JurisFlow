import fs from 'node:fs';
import path from 'node:path';
import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { cleanupTemp, completeOnboarding, launchApp, makeTempRoot, openModule } from './helpers';

/**
 * E2E do Explorador de Documentos + visualizador PDF (JurisFlow 1.5.0).
 * Dados 100% sintéticos; PDFs gerados no próprio teste.
 */

const A4: [number, number] = [595.28, 841.89];
const A4_LANDSCAPE: [number, number] = [841.89, 595.28];

async function writePdf(target: string, pages: Array<[number, number]>, label: string): Promise<void> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  pages.forEach(([w, h], i) => {
    const p = doc.addPage([w, h]);
    p.drawText(`${label} pagina ${i + 1}`, { x: 48, y: h - 72, size: 14, font });
    p.drawRectangle({ x: 24, y: 24, width: w - 48, height: h - 48, borderWidth: 1, borderColor: rgb(0.55, 0.55, 0.6) });
  });
  fs.writeFileSync(target, Buffer.from(await doc.save()));
}

type Api = {
  jurisflow: {
    clients: { create: (i: unknown) => Promise<{ ok: boolean; data?: { id: string }; error?: { message: string } }> };
    areas: { list: () => Promise<{ ok: boolean; data?: Array<{ id: string; code: string; isActive?: boolean }> }> };
    triage: {
      importPaths: (i: { paths: string[]; sourceType: 'folder_import' }) => Promise<{ ok: boolean; data?: { totalFiles: number } }>;
      listQueue: (s: 'pending') => Promise<{
        ok: boolean;
        data?: Array<{
          reviewId: string;
          originalFilename: string;
          suggestedDocType: string;
          suggestedSubfolderCode: string;
          suggestedFilename: string;
        }>;
      }>;
      approve: (i: unknown) => Promise<{ ok: boolean; error?: { message: string } }>;
    };
  };
};

/** Cria 2 clientes sintéticos e aprova 3 PDFs pela mesma via IPC autenticada usada pela Triagem. */
async function seedRepository(win: Page, srcDir: string): Promise<void> {
  const result = await win.evaluate(async (dir) => {
    const api = (globalThis as unknown as Api).jurisflow;
    const mk = async (fullName: string, cpfCnpj: string) => {
      const r = await api.clients.create({
        personType: 'PF',
        fullName,
        cpfCnpj,
        address: 'Rua Sintética, 100',
        contacts: [],
      });
      if (!r.ok || !r.data) throw new Error(r.error?.message ?? 'falha ao criar cliente');
      return r.data.id;
    };
    const clientA = await mk('Cliente Explorer Alfa', '529.982.247-25');
    const clientB = await mk('Cliente Explorer Beta', '111.444.777-35');
    const areas = await api.areas.list();
    const area = (areas.data ?? []).find((a) => a.isActive !== false) ?? (areas.data ?? [])[0];
    if (!area) throw new Error('sem áreas');
    const imp = await api.triage.importPaths({ paths: [dir], sourceType: 'folder_import' });
    const queue = await api.triage.listQueue('pending');
    for (const item of queue.data ?? []) {
      const r = await api.triage.approve({
        reviewId: item.reviewId,
        docTypeCode: item.suggestedDocType === 'desconhecido' ? 'peticao' : item.suggestedDocType,
        clientId: item.originalFilename.includes('beta') ? clientB : clientA,
        caseId: null,
        legalAreaId: area.id,
        subfolderCode: item.suggestedSubfolderCode,
        standardizedName: item.suggestedFilename,
        processId: null,
      });
      if (!r.ok) throw new Error(r.error?.message ?? 'falha ao aprovar');
    }
    return { imported: imp.data?.totalFiles ?? 0, approved: (queue.data ?? []).length };
  }, srcDir);
  expect(result).toEqual({ imported: 3, approved: 3 });
}

async function setWindowSize(app: ElectronApplication, width: number, height: number): Promise<void> {
  await app.evaluate(
    ({ BrowserWindow }, size) => {
      const w = BrowserWindow.getAllWindows()[0];
      if (w) {
        if (w.isMaximized()) w.unmaximize();
        w.setContentSize(size.width, size.height);
      }
    },
    { width, height },
  );
}

test('Explorador: pastas virtuais, isolamento de cliente, visualizador sem distorção, busca, zoom e Lixeira', async () => {
  test.setTimeout(180_000);
  const tempRoot = makeTempRoot('jurisflow-e2e-explorer-');
  const srcDir = path.join(tempRoot, 'entrada-sintetica');
  fs.mkdirSync(path.join(srcDir, 'subpasta'), { recursive: true });
  await writePdf(path.join(srcDir, 'peticao_alfa_retrato.pdf'), [A4, A4], 'Peticao sintetica alfa');
  await writePdf(path.join(srcDir, 'subpasta', 'planilha_alfa_paisagem.pdf'), [A4_LANDSCAPE], 'Planilha sintetica alfa');
  await writePdf(path.join(srcDir, 'contrato_beta.pdf'), [A4], 'Contrato sintetico beta');
  const shots = path.resolve('test-results', 'screenshots-1.5.0');
  fs.mkdirSync(shots, { recursive: true });

  const { app, win } = await launchApp(tempRoot);
  try {
    await completeOnboarding(win);
    await seedRepository(win, srcDir);

    // 1. Abrir o Explorador
    await openModule(win, 'Documentos');
    const explorer = win.getByTestId('document-explorer');
    await expect(explorer).toBeVisible({ timeout: 15_000 });
    await expect(win.getByTestId('explorer-doc')).toHaveCount(3, { timeout: 15_000 });
    await expect(win.getByTestId('explorer-count')).toContainText('3 documento(s)');

    // 2. Busca e filtros
    await win.getByLabel('Buscar documentos').fill('beta');
    await expect(win.getByTestId('explorer-doc')).toHaveCount(1);
    await win.getByLabel('Buscar documentos').fill('');
    await expect(win.getByTestId('explorer-doc')).toHaveCount(3);

    // 2b. Busca pelo CONTEÚDO (texto extraído/OCR via FTS5): "sintetica" só existe dentro dos PDFs alfa.
    await expect(win.getByTestId('explorer-content-toggle')).toBeChecked();
    await win.getByLabel('Buscar documentos').fill('sintetica');
    await expect(win.getByTestId('explorer-doc')).toHaveCount(2, { timeout: 10_000 });
    await expect(win.getByTestId('explorer-content-snippet').first()).toContainText(/sintetica/i);
    // Sem o conteúdo, a busca olha só o nome: nenhum resultado.
    await win.getByTestId('explorer-content-toggle').uncheck();
    await expect(win.getByTestId('explorer-doc')).toHaveCount(0);
    await win.getByTestId('explorer-content-toggle').check();
    await win.getByLabel('Buscar documentos').fill('');
    await expect(win.getByTestId('explorer-doc')).toHaveCount(3);

    // 3. Criar pasta e subpasta (pastas virtuais no banco criptografado)
    await win.getByTestId('tree-custom-folders').click();
    await win.getByTestId('explorer-new-folder').click();
    await win.getByTestId('explorer-prompt-input').fill('Pasta E2E Geral');
    await win.getByTestId('explorer-prompt-ok').click();
    await expect(win.getByTestId('folder-row-Pasta E2E Geral')).toBeVisible();
    await win.getByTestId('folder-row-Pasta E2E Geral').dblclick();
    await expect(win.getByTestId('explorer-breadcrumbs')).toContainText('Pasta E2E Geral');
    await win.getByTestId('explorer-new-folder').click();
    await win.getByTestId('explorer-prompt-input').fill('Subpasta Provas');
    await win.getByTestId('explorer-prompt-ok').click();
    await expect(win.getByTestId('folder-row-Subpasta Provas')).toBeVisible();

    // Nome com caractere reservado é bloqueado já na interface
    await win.getByTestId('explorer-new-folder').click();
    await win.getByTestId('explorer-prompt-input').fill('Inválida: nome');
    await expect(win.getByTestId('explorer-prompt-ok')).toBeDisabled();
    await win.keyboard.press('Escape');

    // 4. Adicionar documentos (seleção múltipla com Ctrl) à pasta, sem cópia física
    await win.getByTestId('tree-all').click();
    const rows = win.getByTestId('explorer-doc');
    await rows.nth(0).click();
    await rows.nth(1).click({ modifiers: ['Control'] });
    await expect(win.getByTestId('explorer-selection-count')).toContainText('2 selecionado(s)');
    // Caixas de seleção: marcam/desmarcam sem Ctrl; "selecionar todos" marca os 3 visíveis.
    await win.getByTestId('explorer-doc-checkbox').nth(2).click();
    await expect(win.getByTestId('explorer-selection-count')).toContainText('3 selecionado(s)');
    await win.getByTestId('explorer-doc-checkbox').nth(2).click();
    await expect(win.getByTestId('explorer-selection-count')).toContainText('2 selecionado(s)');
    await win.getByTestId('explorer-select-all').click();
    await expect(win.getByTestId('explorer-selection-count')).toContainText('3 selecionado(s)');
    await win.getByTestId('explorer-select-all').click();
    await expect(win.getByTestId('explorer-selection-count')).toHaveCount(0);
    await rows.nth(0).click();
    await rows.nth(1).click({ modifiers: ['Control'] });
    await expect(win.getByTestId('explorer-selection-count')).toContainText('2 selecionado(s)');
    await win.getByRole('button', { name: 'Adicionar à pasta' }).click();
    await win.getByTestId('picker-option-Pasta E2E Geral').click();
    await win.getByTestId('explorer-picker-ok').click();
    await expect(win.getByTestId('explorer-toast')).toContainText('2 documento(s) adicionado(s)');
    await win.getByTestId('tree-folder-Pasta E2E Geral').click();
    await expect(win.getByTestId('explorer-doc')).toHaveCount(2);
    // Desfazer em vários níveis: renomear a pasta (2ª ação) e adicionar documentos (1ª ação).
    await win.getByTestId('tree-folder-Pasta E2E Geral').click({ button: 'right' });
    await win.getByRole('menuitem', { name: /Renomear/ }).click();
    await win.getByTestId('explorer-prompt-input').fill('Pasta E2E Renomeada');
    await win.getByTestId('explorer-prompt-ok').click();
    await expect(win.getByTestId('explorer-undo')).toContainText('2');
    await win.getByTestId('explorer-undo').click(); // desfaz a renomeação
    await expect(win.getByTestId('explorer-toast')).toContainText('Desfeito: renomear');
    await expect(win.getByTestId('tree-folder-Pasta E2E Geral')).toBeVisible();
    await win.getByTestId('tree-folder-Pasta E2E Geral').click();
    await expect(win.getByTestId('explorer-doc')).toHaveCount(2);
    await win.getByTestId('explorer-toast-undo').click(); // desfaz a adição (Ctrl+Z também funciona)
    await expect(win.getByTestId('explorer-doc')).toHaveCount(0);
    await expect(win.getByTestId('explorer-toast')).toContainText('Desfeito: adicionar 2 documento(s)');
    await expect(win.getByTestId('explorer-undo')).toBeDisabled();

    // 5. Isolamento: pasta vinculada ao cliente Alfa recusa documento do cliente Beta
    await win.getByRole('treeitem', { name: /Cliente Explorer Alfa/ }).click();
    await win.getByTestId('explorer-new-folder').click();
    await win.getByTestId('explorer-prompt-input').fill('Pasta exclusiva Alfa');
    await win.getByTestId('explorer-prompt-ok').click();
    await expect(win.getByTestId('explorer-toast')).toContainText('Pasta "Pasta exclusiva Alfa" criada');
    await win.getByTestId('tree-all').click();
    await win.getByLabel('Buscar documentos').fill('beta');
    await win.getByTestId('explorer-doc').first().click();
    await win.getByRole('button', { name: 'Adicionar à pasta' }).click();
    await win.getByTestId('picker-option-Pasta exclusiva Alfa').click();
    await win.getByTestId('explorer-picker-ok').click();
    await expect(win.getByTestId('explorer-toast')).toHaveAttribute('role', 'alert');
    await win.getByLabel('Buscar documentos').fill('');

    // 6. Painel de detalhes: integridade e informações
    await win.getByLabel('Buscar documentos').fill('paisagem');
    await win.getByTestId('explorer-doc').first().click();
    await expect(win.getByTestId('explorer-details')).toContainText('SHA-256');
    await expect(win.getByTestId('explorer-details')).toContainText('Cliente Explorer Alfa');

    // 7. Abrir no visualizador (aba) e medir a proporção da página renderizada
    await win.getByTestId('details-open').click();
    const viewer = win.getByTestId('pdf-viewer');
    await expect(viewer).toBeVisible({ timeout: 20_000 });
    await expect(win.getByTestId('pdf-page-count')).toContainText('1');
    const page1 = viewer.locator('[data-page="1"]');
    await expect
      .poll(() =>
        win
          .locator('[data-testid="pdf-viewer"] [data-page="1"] canvas')
          .evaluate((c) => (c as unknown as { width: number }).width),
      )
      .toBeGreaterThan(0);
    const geom = await page1.evaluate((el) => {
      const box = el.getBoundingClientRect();
      const canvas = el.querySelector('canvas') as unknown as {
        width: number;
        height: number;
        getBoundingClientRect: () => { width: number; height: number };
      };
      const cbox = canvas.getBoundingClientRect();
      return { bw: box.width, bh: box.height, cw: cbox.width, ch: cbox.height, pw: canvas.width, ph: canvas.height };
    });
    const expected = A4_LANDSCAPE[0] / A4_LANDSCAPE[1];
    expect(Math.abs(geom.bw / geom.bh - expected)).toBeLessThan(0.01); // caixa da página
    expect(Math.abs(geom.cw / geom.ch - expected)).toBeLessThan(0.01); // canvas exibido (não esticado)
    expect(Math.abs(geom.pw / geom.ph - expected)).toBeLessThan(0.01); // bitmap
    fs.writeFileSync(path.join(shots, 'pdf-geometry-landscape.json'), JSON.stringify({ expected, ...geom }, null, 2));

    // Zoom: ampliar e reduzir mantendo a proporção
    const zoomBefore = await win.getByTestId('pdf-zoom').innerText();
    await viewer.getByTitle('Ampliar (Ctrl +)').click();
    await expect(win.getByTestId('pdf-zoom')).not.toHaveText(zoomBefore);
    await win.getByLabel('Zoom').selectOption('2');
    await expect(win.getByTestId('pdf-zoom')).toHaveText('200%');
    const geom2 = await page1.evaluate((el) => {
      const b = el.getBoundingClientRect();
      return b.width / b.height;
    });
    expect(Math.abs(geom2 - expected)).toBeLessThan(0.01);
    // Ctrl + roda do mouse amplia o documento (200% → 250%), não a janela inteira
    await win.getByTestId('pdf-scroll').hover();
    await win.keyboard.down('Control');
    await win.mouse.wheel(0, -120);
    await win.keyboard.up('Control');
    await expect(win.getByTestId('pdf-zoom')).toHaveText('250%');
    await win.getByLabel('Zoom').selectOption('page');

    // Busca com camada de texto
    await viewer.getByTitle('Pesquisar no documento (Ctrl F)').click();
    await win.getByLabel('Pesquisar no documento').fill('Planilha');
    await expect(win.getByTestId('pdf-search-count')).toContainText(/[1-9]\d* de [1-9]/, { timeout: 15_000 });

    // Ferramentas PDF em painel recolhível (somente a ferramenta selecionada mostra opções)
    await win.getByTestId('viewer-tools-toggle').click();
    await expect(win.getByTestId('pdf-tools')).toBeVisible();
    await win.getByTestId('pdf-tools').getByRole('button', { name: 'Otimizar / Comprimir' }).click();
    await expect(win.getByTestId('pdf-tools').getByRole('button', { name: 'PJe 1,5 MB' })).toBeVisible();
    await expect(win.getByTestId('pdf-tools').getByRole('button', { name: 'e-Proc 3 MB' })).toBeVisible();
    await expect(win.getByTestId('pdf-tools').getByRole('button', { name: 'Meu INSS 5 MB' })).toBeVisible();
    await win.screenshot({ path: path.join(shots, 'viewer-tools-1280.png') });

    // Página retrato: mesma checagem de proporção
    await win.getByRole('tab', { name: /Explorador/ }).click();
    await win.getByLabel('Buscar documentos').fill('retrato');
    await win.getByTestId('explorer-doc').first().dblclick();
    await expect(win.getByTestId('pdf-page-count')).toContainText('2', { timeout: 20_000 });
    await expect
      .poll(() =>
        win
          .locator('[data-testid="pdf-viewer"] [data-page="1"] canvas')
          .evaluate((c) => (c as unknown as { width: number }).width),
      )
      .toBeGreaterThan(0);
    const portrait = await win.locator('[data-testid="pdf-viewer"] [data-page="1"]').evaluate((el) => {
      const b = el.getBoundingClientRect();
      return b.width / b.height;
    });
    expect(Math.abs(portrait - A4[0] / A4[1])).toBeLessThan(0.01);

    // 8. Lixeira e restauração (Delete + confirmação)
    await win.getByRole('tab', { name: /Explorador/ }).click();
    await win.getByLabel('Buscar documentos').fill('beta');
    await win.getByTestId('explorer-doc').first().click();
    await win.keyboard.press('Delete');
    await win.getByTestId('explorer-confirm-ok').click();
    await expect(win.getByTestId('explorer-toast')).toContainText('movido(s) para a Lixeira');
    await win.getByLabel('Buscar documentos').fill('');
    await win.getByTestId('tree-trash').click();
    await expect(win.getByTestId('explorer-doc')).toHaveCount(1);
    await win.getByTestId('explorer-doc').first().click();
    await win.getByRole('button', { name: 'Restaurar' }).first().click();
    await expect(win.getByTestId('explorer-toast')).toContainText('restaurado');
    await win.getByTestId('tree-all').click();
    await expect(win.getByTestId('explorer-doc')).toHaveCount(3);

    // 9. Capturas reais: claro/escuro em 1366×768 e 1920×1080
    for (const [w, h] of [
      [1366, 768],
      [1920, 1080],
    ] as const) {
      await setWindowSize(app, w, h);
      for (const theme of ['light', 'dark'] as const) {
        await win.locator('html').evaluate((el, t) => el.classList.toggle('dark', t === 'dark'), theme);
        await win.waitForTimeout(250);
        await win.screenshot({ path: path.join(shots, `explorer-${w}x${h}-${theme}.png`) });
      }
    }
    await win.locator('html').evaluate((el) => el.classList.remove('dark'));
  } finally {
    await app.close();
    cleanupTemp(tempRoot);
  }
});
