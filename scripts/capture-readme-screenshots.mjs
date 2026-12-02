import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { _electron as electron } from '@playwright/test';

const electronExecutablePath = path.resolve('node_modules/electron/dist/electron.exe');
const mainEntry = path.resolve(JSON.parse(fs.readFileSync('package.json', 'utf8')).main);
const outputDir = path.resolve('docs', 'images');

async function main() {
  fs.mkdirSync(outputDir, { recursive: true });
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'jurisflow-shots-'));
  const sampleDocsDir = path.join(tempRoot, 'sample-docs');
  fs.mkdirSync(sampleDocsDir, { recursive: true });

  // Cria documento sintético para a Triagem Inteligente
  const sampleTxtPath = path.join(sampleDocsDir, 'Procuracao_Antonio_Duailibe_Sintetico.txt');
  fs.writeFileSync(
    sampleTxtPath,
    [
      'PROCURAÇÃO AD JUDICIA ET EXTRA (DOCUMENTO SINTÉTICO PARA DEMONSTRAÇÃO)',
      'Outorgante: Antônio Duailibe, CPF 111.444.777-35, brasileiro.',
      'Objeto: Representação administrativa e judicial em benefício previdenciário.',
    ].join('\n'),
    'utf8',
  );

  const app = await electron.launch({
    executablePath: electronExecutablePath,
    args: [mainEntry],
    env: {
      ...process.env,
      JURISFLOW_TEST_USER_DATA_DIR: tempRoot,
      JURISFLOW_DISABLE_TRAY: '1',
    },
  });

  try {
    const win = await app.firstWindow();
    await win.waitForLoadState('domcontentloaded');

    await app.evaluate(({ BrowserWindow }) => {
      const bw = BrowserWindow.getAllWindows()[0];
      if (bw) {
        bw.setSize(1440, 900);
        bw.center();
      }
    });
    await win.setViewportSize({ width: 1440, height: 900 });

    // 1. Concluir Onboarding com dados 100% sintéticos
    await win.locator('#lawyerName').fill('Dr. Carlos Mendes');
    await win.locator('#oabNumber').fill('123456');
    await win.locator('#oabUf').fill('SP');
    await win.locator('#officeName').fill('Mendes & Silva Advogados');
    await win.getByRole('button', { name: 'Avançar' }).click();

    await win.getByRole('button', { name: 'Avançar' }).click();

    await win.locator('#masterPassword').fill('SenhaDemo#2026');
    await win.locator('#confirmPassword').fill('SenhaDemo#2026');
    await win.getByLabel(/Confirmo que salvei este Kit de Recuperação Offline/i).check();
    await win.getByRole('button', { name: 'Concluir Configuração' }).click();
    await win.getByText('Mendes & Silva Advogados').first().waitFor({ timeout: 15_000 });

    // 2. Popular dados sintéticos via IPC window.jurisflow
    await win.evaluate(async (docPath) => {
      const api = window.jurisflow;
      const unwrap = (res) => {
        if (!res || !res.ok) throw new Error(res?.error?.message || 'Erro IPC');
        return res.data;
      };

      const areas = unwrap(await api.areas.list());
      const prevArea = areas.find((a) => a.code === 'previdenciario') ?? areas[0];
      const civilArea = areas.find((a) => a.code === 'civel') ?? areas[0];
      const trabArea = areas.find((a) => a.code === 'trabalhista') ?? areas[0];

      const c1 = unwrap(
        await api.clients.create({
          personType: 'PF',
          fullName: 'Antônio Duailibe',
          cpfCnpj: '11144477735',
          nationality: 'Brasileira',
          profession: 'Engenheiro Civil',
          leadSource: 'Indicação',
          status: 'active',
          contacts: [
            { contactType: 'whatsapp', value: '(11) 99876-5432', label: 'Principal', isPrimary: true },
          ],
        }),
      );

      const c2 = unwrap(
        await api.clients.create({
          personType: 'PF',
          fullName: 'Vanessa Oliveira',
          cpfCnpj: '52998224725',
          nationality: 'Brasileira',
          profession: 'Comerciante',
          leadSource: 'Site do Escritório',
          status: 'active',
          contacts: [
            { contactType: 'email', value: 'vanessa.demo@exemplo.local', label: 'Principal', isPrimary: true },
          ],
        }),
      );

      const c3 = unwrap(
        await api.clients.create({
          personType: 'PJ',
          fullName: 'Construtora Horizonte Ltda',
          cpfCnpj: '11222333000181',
          legalRepresentative: 'Marcos Horizonte',
          status: 'active',
          contacts: [],
        }),
      );

      const case1Res = unwrap(
        await api.cases.create({
          clientId: c1.id,
          legalAreaId: prevArea.id,
          title: 'Aposentadoria por Tempo de Contribuição — CNIS',
          demandType: 'Benefício Previdenciário',
          estimatedValueCents: 6850000,
          stage: 'em_elaboracao',
          priority: 'high',
          nextAction: 'Conferir PPP e protocolar requerimento no Meu INSS',
          createKanbanCard: false,
        }),
      );

      const case2Res = unwrap(
        await api.cases.create({
          clientId: c2.id,
          legalAreaId: civilArea.id,
          title: 'Indenizatória por Cobrança Indevida',
          demandType: 'Direito do Consumidor',
          estimatedValueCents: 2400000,
          stage: 'protocolado',
          priority: 'medium',
          nextAction: 'Aguardar audiência de conciliação',
          createKanbanCard: false,
        }),
      );

      const case3Res = unwrap(
        await api.cases.create({
          clientId: c3.id,
          legalAreaId: trabArea.id,
          title: 'Defesa em Reclamação Trabalhista — Horas Extras',
          demandType: 'Contencioso Patronal',
          estimatedValueCents: 9500000,
          stage: 'analise',
          priority: 'urgent',
          nextAction: 'Apresentar contestação e cartões de ponto',
          createKanbanCard: false,
        }),
      );

      const proc2 = unwrap(
        await api.processes.create({
          caseId: case2Res.caseItem.id,
          processKind: 'judicial',
          cnjNumber: '0001234-56.2026.8.26.0100',
          courtOrOrgan: 'TJSP',
          comarca: 'São Paulo',
          varaOrUnit: '4ª Vara Cível Central',
          subject: 'Indenização por Dano Moral',
          causeValueCents: 2400000,
          status: 'active',
        }),
      );

      // Kanban: distribuir cartões pelas colunas
      const boards = unwrap(await api.kanban.listBoards());
      const mainBoardId = boards[0].id;
      const boardData = unwrap(await api.kanban.getBoard(mainBoardId));
      const cols = boardData.columns;

      const cardSpecs = [
        {
          colIdx: 0,
          title: 'Triagem Inicial — Alvará Judicial #402',
          clientId: c1.id,
          caseId: case1Res.caseItem.id,
          priority: 'medium',
          involvedValueCents: 1850000,
          nextAction: 'Validar documentos pessoais e comprovante bancário',
        },
        {
          colIdx: Math.min(1, cols.length - 1),
          title: 'Análise CNIS e PPP — Antônio Duailibe',
          clientId: c1.id,
          caseId: case1Res.caseItem.id,
          priority: 'high',
          involvedValueCents: 6850000,
          nextAction: 'Conferir períodos especiais (1998-2009)',
        },
        {
          colIdx: Math.min(2, cols.length - 1),
          title: 'Elaborar Contestação — Construtora Horizonte',
          clientId: c3.id,
          caseId: case3Res.caseItem.id,
          priority: 'urgent',
          involvedValueCents: 9500000,
          nextAction: 'Revisar impugnação de horas extras',
        },
        {
          colIdx: Math.min(3, cols.length - 1),
          title: 'Réplica Protocolada — Vanessa Oliveira (TJSP)',
          clientId: c2.id,
          caseId: case2Res.caseItem.id,
          priority: 'medium',
          involvedValueCents: 2400000,
          nextAction: 'Monitorar intimação para saneamento',
        },
      ];

      for (const spec of cardSpecs) {
        await api.kanban.createCard({
          boardId: mainBoardId,
          columnId: cols[spec.colIdx].id,
          clientId: spec.clientId,
          caseId: spec.caseId,
          title: spec.title,
          priority: spec.priority,
          involvedValueCents: spec.involvedValueCents,
          nextAction: spec.nextAction,
        });
      }

      // Prazos multi-regime
      const dl1 = unwrap(
        await api.deadlines.create({
          title: 'Contestação — Reclamação Trabalhista (CLT)',
          deadlineType: 'Contestação',
          caseId: case3Res.caseItem.id,
          clientId: c3.id,
          initialEventDate: '2026-12-01',
          countingRegime: 'clt_dias_uteis',
          amount: 15,
          unit: 'days',
          priority: 'urgent',
        }),
      );
      await api.deadlines.confirm({
        deadlineId: dl1.id,
        confirmedDueAt: dl1.dueAt,
        notes: 'Confirmado após conferência do Diário Oficial.',
      });

      await api.deadlines.create({
        title: 'Réplica à Contestação — TJSP (CPC)',
        deadlineType: 'Réplica',
        processId: proc2.id,
        caseId: case2Res.caseItem.id,
        clientId: c2.id,
        initialEventDate: '2026-12-01',
        countingRegime: 'cpc_dias_uteis',
        amount: 15,
        unit: 'days',
        priority: 'high',
      });

      await api.deadlines.create({
        title: 'Cumprimento de Exigência INSS (Administrativo)',
        deadlineType: 'Exigência',
        caseId: case1Res.caseItem.id,
        clientId: c1.id,
        initialEventDate: '2026-12-01',
        countingRegime: 'administrativo_corridos',
        amount: 30,
        unit: 'days',
        priority: 'medium',
      });

      // Triagem Inteligente: importar arquivo sintético
      await api.triage.importPaths({ paths: [docPath], sourceType: 'drag_drop' });

      // Financeiro: separação Escritório vs Valores de Clientes
      unwrap(
        await api.finance.createContract({
          clientId: c1.id,
          caseId: case1Res.caseItem.id,
          title: 'Honorários Previdenciários — Antônio Duailibe',
          feeType: 'contractual',
          ownershipType: 'office',
          totalAmountCents: 900000,
          installmentsCount: 3,
          firstDueDate: '2026-12-10',
        }),
      );

      unwrap(
        await api.finance.createEntry({
          clientId: c2.id,
          caseId: case2Res.caseItem.id,
          entryKind: 'income',
          ownershipType: 'office',
          category: 'Honorários Iniciais',
          description: 'Parcela inicial de honorários — Vanessa Oliveira',
          amountCents: 350000,
          dueDate: '2026-12-01',
          settledImmediately: true,
        }),
      );

      unwrap(
        await api.finance.createEntry({
          clientId: c2.id,
          caseId: case2Res.caseItem.id,
          entryKind: 'income',
          ownershipType: 'client_funds',
          category: 'Alvará / Repasse',
          description: 'Depósito judicial liberado para repasse à cliente',
          amountCents: 1420000,
          dueDate: '2026-12-02',
          settledImmediately: true,
        }),
      );

      unwrap(
        await api.finance.createEntry({
          entryKind: 'expense',
          ownershipType: 'office',
          category: 'Custas / Software',
          description: 'Assinatura Certificado Digital e Custas Bancárias',
          amountCents: 48000,
          dueDate: '2026-12-01',
          settledImmediately: true,
        }),
      );
    }, sampleTxtPath);

    // Aguardar estabilização e capturar 6 módulos reais
    // Sair e voltar para o Dashboard garante refetch após a população via IPC
    await win.getByRole('button', { name: 'Clientes' }).first().click();
    await win.waitForTimeout(400);

    const shots = [
      { navLabel: 'Dashboard', file: '01-dashboard.png', waitMs: 900 },
      { navLabel: 'Quadros Kanban', file: '02-kanban.png', waitMs: 900 },
      {
        navLabel: 'Central de prazos',
        file: '03-deadlines.png',
        waitMs: 900,
        afterNav: async () => {
          await win.getByText('Contestação — Reclamação Trabalhista (CLT)').first().click();
          await win.waitForTimeout(500);
        },
      },
      { navLabel: 'Triagem inteligente', file: '04-triage.png', waitMs: 1100 },
      { navLabel: 'Financeiro', file: '05-finance.png', waitMs: 900 },
      {
        navLabel: 'Assistente jurídico',
        file: '06-ai-assistant.png',
        waitMs: 900,
        afterNav: async () => {
          await win.getByRole('button', { name: 'Dependências & Modelos' }).click();
          await win.waitForTimeout(800);
        },
      },
    ];

    for (const s of shots) {
      await win.getByRole('button', { name: s.navLabel }).first().click();
      await win.waitForTimeout(s.waitMs);
      if (s.afterNav) {
        await s.afterNav();
      }
      const target = path.join(outputDir, s.file);
      await win.screenshot({ path: target });
      console.log(`Screenshot capturada: ${target}`);
    }

    // Capturar tela de bloqueio Split-Screen (v1.1.0)
    await win.getByRole('button', { name: /Bloquear/i }).first().click();
    await win.waitForTimeout(700);
    const lockTarget = path.join(outputDir, '07-lockscreen.png');
    await win.screenshot({ path: lockTarget });
    console.log(`Screenshot capturada: ${lockTarget}`);
  } finally {
    await app.close();
    try {
      fs.rmSync(tempRoot, { recursive: true, force: true });
    } catch {
      // ignora lock residual no cleanup Windows
    }
  }
}

void main();
