import { expect, test, type Page } from '@playwright/test';
import { cleanupTemp, completeOnboarding, launchApp, makeTempRoot, openModule } from './helpers';

type IpcResult<T> = { ok: boolean; data?: T; error?: { message: string } };
type Api = {
  jurisflow: {
    clients: { create: (i: unknown) => Promise<IpcResult<{ id: string }>> };
    areas: { list: () => Promise<IpcResult<Array<{ id: string; isActive?: boolean }>>> };
    cases: { create: (i: unknown) => Promise<IpcResult<{ caseItem: { id: string } }>> };
    processes: {
      create: (i: unknown) => Promise<IpcResult<{ id: string }>>;
      addMovement: (i: unknown) => Promise<IpcResult<unknown>>;
    };
  };
};

/** Cliente, caso, processo e intimação 100% sintéticos, criados pela mesma IPC autenticada da interface. */
async function seedProcessWithHearing(win: Page): Promise<void> {
  const ok = await win.evaluate(async () => {
    const api = (globalThis as unknown as Api).jurisflow;
    const client = await api.clients.create({
      personType: 'PF',
      fullName: 'Cliente Sintético Audiência',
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
      title: 'Caso Sintético Audiência',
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
    if (!proc.ok || !proc.data) throw new Error(proc.error?.message ?? 'processo');
    // Intimação sintética com audiência designada, como chega do Diário de Justiça Eletrônico.
    const mov = await api.processes.addMovement({
      processId: proc.data.id,
      movementDate: '2026-11-30',
      title: 'Intimação publicada no DJEN — Juizado Sintético',
      description:
        'ATO ORDINATÓRIO. Intimo as partes da audiência de conciliação designada para o dia 15/03/2027, às 10:00, por videoconferência.',
      requiresDeadline: true,
    });
    if (!mov.ok) throw new Error(mov.error?.message ?? 'movimentação');
    return true;
  });
  expect(ok).toBe(true);
}

test('Intimações: consentimento antes de consultar o CNJ e audiência criada a partir da intimação', async () => {
  test.setTimeout(120_000);
  const tempRoot = makeTempRoot('jurisflow-e2e-intim-');
  const { app, win } = await launchApp(tempRoot);
  try {
    await completeOnboarding(win);
    await seedProcessWithHearing(win);

    // 1. Caixa de entrada → Intimações: nada é consultado sem OAB + autorização explícita.
    await openModule(win, 'Caixa de entrada');
    await win.getByTestId('inbox-tab-intimations').click();
    await expect(win.getByTestId('djen-monitor-status')).toHaveText('Desligado');
    await expect(win.getByTestId('djen-empty')).toContainText('Ligue o monitoramento');
    const enable = win.getByTestId('djen-enable');
    // A OAB do onboarding é sugerida; mesmo assim, sem autorização o botão fica bloqueado.
    await expect(win.getByText('OAB 22222/MA')).toBeVisible();
    await expect(enable).toBeDisabled();
    await win.getByTestId('djen-oab-number').fill('33333');
    await win.getByTestId('djen-oab-uf').selectOption('PI');
    await win.getByTestId('djen-oab-add').click();
    await expect(win.getByText('OAB 33333/PI')).toBeVisible();
    await expect(enable).toBeDisabled();
    await win.getByTestId('djen-consent').check();
    await expect(enable).toBeEnabled();
    // Não clicamos em "Ligar": o teste nunca acessa a internet.
    await win.getByTestId('djen-consent').uncheck();
    await expect(enable).toBeDisabled();

    // 2. Processo: a intimação com audiência vira sugestão; nada é criado sem confirmação.
    await openModule(win, 'Processos judiciais');
    await win.getByText('Caso Sintético Audiência').first().click();
    const suggest = win.getByTestId('movement-create-hearing');
    await expect(suggest).toContainText('15/03/2027 às 10:00');
    await suggest.click();
    const dialog = win.getByTestId('hearing-from-intimation');
    await expect(dialog).toBeVisible();
    await expect(win.getByTestId('hfi-date')).toHaveValue('2027-03-15');
    await expect(win.getByTestId('hfi-time')).toHaveValue('10:00');
    await win.getByTestId('hearing-from-intimation-confirm').click();
    await expect(dialog).toBeHidden();
    await expect(win.getByText('Audiência criada na agenda')).toBeVisible();

    const hearings = await win.evaluate(async () => {
      const api = (globalThis as unknown as { jurisflow: { hearings: { list: () => Promise<{ ok: boolean; data?: Array<{ scheduledAt: string; modality: string; title: string }> }> } } }).jurisflow;
      const r = await api.hearings.list();
      return r.data ?? [];
    });
    expect(hearings).toHaveLength(1);
    expect(hearings[0]?.scheduledAt).toBe('2027-03-15T10:00');
    expect(hearings[0]?.modality).toBe('virtual');
    expect(hearings[0]?.title).toBe('Audiência de conciliação');
  } finally {
    await app.close();
    cleanupTemp(tempRoot);
  }
});
