import { expect, test, type Page } from '@playwright/test';
import { cleanupTemp, completeOnboarding, launchApp, makeTempRoot, openModule } from './helpers';

type IpcResult<T> = { ok: boolean; data?: T; error?: { message: string } };
type Api = {
  jurisflow: {
    clients: { create: (i: unknown) => Promise<IpcResult<{ id: string }>> };
    areas: { list: () => Promise<IpcResult<Array<{ id: string; isActive?: boolean }>>> };
    cases: { create: (i: unknown) => Promise<IpcResult<{ caseItem: { id: string } }>> };
    processes: { create: (i: unknown) => Promise<IpcResult<{ id: string }>> };
  };
};

/** Cliente, caso e processo 100% sintéticos, criados pela mesma IPC autenticada da interface. */
async function seedProcess(win: Page): Promise<void> {
  const ok = await win.evaluate(async () => {
    const api = (globalThis as unknown as Api).jurisflow;
    const client = await api.clients.create({
      personType: 'PF',
      fullName: 'Cliente Sintético Exclusão',
      cpfCnpj: '529.982.247-25',
      address: 'Rua Sintética, 1',
      contacts: [],
    });
    if (!client.ok || !client.data) throw new Error(client.error?.message ?? 'cliente');
    const areas = await api.areas.list();
    const area = (areas.data ?? []).find((a) => a.isActive !== false) ?? (areas.data ?? [])[0];
    if (!area) throw new Error('sem área');
    const created = await api.cases.create({
      clientId: client.data.id,
      legalAreaId: area.id,
      title: 'Caso Sintético Exclusão',
      demandType: 'Cível',
      factsSummary: '',
      clientGoal: '',
      preliminaryBasis: '',
      existingEvidence: '',
      missingEvidence: '',
      strategy: '',
      risks: '',
      estimatedValueCents: 0,
      stage: 'new_attendance',
      priority: 'medium',
      nextAction: '',
      parties: [],
      createKanbanCard: false,
    });
    if (!created.ok || !created.data) throw new Error(created.error?.message ?? 'caso');
    const proc = await api.processes.create({
      caseId: created.data.caseItem.id,
      processKind: 'judicial',
      cnjNumber: '0001234-56.2026.8.26.0100',
      adminNumber: '',
      courtOrOrgan: 'Tribunal Sintético',
      comarca: '',
      varaOrUnit: '',
      instance: '1º Grau',
      legalClass: '',
      subject: '',
      partiesSummary: '',
      lawyersSummary: '',
      causeValueCents: 0,
      filedAt: null,
      status: 'awaiting_filing',
      nextAction: '',
      officialUrl: '',
    });
    if (!proc.ok) throw new Error(proc.error?.message ?? 'processo');
    return true;
  });
  expect(ok).toBe(true);
}

test('Processos: excluir com confirmação e desfazer', async () => {
  test.setTimeout(120_000);
  const tempRoot = makeTempRoot('jurisflow-e2e-procdel-');
  const { app, win } = await launchApp(tempRoot);
  try {
    await completeOnboarding(win);
    await seedProcess(win);
    await openModule(win, 'Processos judiciais');

    await win.getByText('Caso Sintético Exclusão').first().click();
    await win.getByTestId('process-delete-button').click();
    const dialog = win.getByTestId('process-delete-dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText('Cliente Sintético Exclusão');
    await expect(dialog).toContainText('0 prazo(s) em aberto');
    await win.getByTestId('process-delete-confirm').click();

    await expect(win.getByTestId('process-deleted-notice')).toBeVisible();
    await expect(win.getByText('Caso Sintético Exclusão')).toHaveCount(0);

    await win.getByTestId('process-deleted-notice').getByRole('button', { name: 'Desfazer' }).click();
    await expect(win.getByText('Caso Sintético Exclusão').first()).toBeVisible();
    await expect(win.getByTestId('process-delete-button')).toBeVisible();
  } finally {
    await app.close();
    cleanupTemp(tempRoot);
  }
});
