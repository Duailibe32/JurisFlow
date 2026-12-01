import fs from 'node:fs';
import path from 'node:path';
import type Database from 'better-sqlite3-multiple-ciphers';
import fontkit from '@pdf-lib/fontkit';
import { PDFDocument, StandardFonts, rgb, type PDFFont } from 'pdf-lib';
import { AppError } from '@shared/errors';
import { buildCsvBuffer, formatCentsBrl } from '@core/finance/calculations';
import { buildXlsxBuffer } from '@core/spreadsheets/xlsxLite';
import { hasPermission } from '@security/rbac';
import type { RoleCode } from '@shared/schemas/auth';
import type { ReportDataDto } from '@shared/schemas/finance';
import type { AuditService } from '@services/auditService';
import type { FinanceService } from './financeService';

async function embedPtBrFont(pdfDoc: PDFDocument): Promise<{ font: PDFFont; trueType: boolean }> {
  const candidates = ['C:\\Windows\\Fonts\\arial.ttf', 'C:\\Windows\\Fonts\\segoeui.ttf'];
  for (const fontPath of candidates) {
    if (fs.existsSync(fontPath)) {
      try {
        pdfDoc.registerFontkit(fontkit);
        const bytes = fs.readFileSync(fontPath);
        return { font: await pdfDoc.embedFont(bytes), trueType: true };
      } catch {
        // fallback
      }
    }
  }
  return { font: await pdfDoc.embedFont(StandardFonts.Helvetica), trueType: false };
}

function safePdfStr(text: string, trueType: boolean): string {
  return trueType ? text : text.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

export class ReportsService {
  private readonly finance: FinanceService;
  private readonly audit: AuditService;

  public constructor(finance: FinanceService, audit: AuditService) {
    this.finance = finance;
    this.audit = audit;
  }

  public generateReportData(
    sqlite: Database.Database,
    roleCode: RoleCode,
    input: {
      kind: ReportDataDto['kind'];
      dateFrom?: string;
      dateTo?: string;
      legalAreaId?: string;
      clientId?: string;
      status?: string;
    },
  ): ReportDataDto {
    const generatedAt = new Date().toISOString();

    if (input.kind === 'financial_summary') {
      if (!hasPermission(roleCode, 'finance:read')) {
        throw new AppError(
          'FORBIDDEN',
          'Permissão insuficiente para consultar relatório financeiro.',
        );
      }

      const summary = this.finance.getSummary(sqlite);
      return {
        kind: 'financial_summary',
        title: 'Relatório Gerencial Financeiro (Escritório vs Terceiros)',
        subtitle: `Gerado em ${new Date().toLocaleDateString('pt-BR')} • Valores expressos em BRL (R$)`,
        generatedAt,
        kpis: [
          { label: 'Honorários a Receber', value: formatCentsBrl(summary.office.receivableCents) },
          { label: 'Recebido no Mês (Escritório)', value: formatCentsBrl(summary.office.receivedMonthCents) },
          { label: 'Despesas no Mês (Escritório)', value: formatCentsBrl(summary.office.expensesMonthCents) },
          { label: 'Saldo em Valores de Clientes', value: formatCentsBrl(summary.clientFunds.balanceCents) },
        ],
        columns: ['Área Jurídica', 'Contratado (Escritório)', 'Recebido', 'Despesas', 'Líquido'],
        rows: summary.profitabilityByArea.map((a) => [
          a.areaName,
          formatCentsBrl(a.contractedCents),
          formatCentsBrl(a.receivedCents),
          formatCentsBrl(a.expensesCents),
          formatCentsBrl(a.netCents),
        ]),
      };
    }

    if (input.kind === 'cases_by_area') {
      const rows = sqlite
        .prepare(
          `SELECT lc.case_code, lc.title, c.full_name AS client_name, la.name AS area_name,
                  lc.stage, lc.priority, lc.status, lc.created_at
           FROM legal_cases lc
           JOIN clients c ON c.id = lc.client_id
           JOIN legal_areas la ON la.id = lc.legal_area_id
           WHERE lc.deleted_at IS NULL
           ORDER BY lc.created_at DESC`,
        )
        .all() as Array<{
        case_code: string;
        title: string;
        client_name: string;
        area_name: string;
        stage: string;
        priority: string;
        status: string;
        created_at: string;
      }>;

      const filtered = rows.filter((r) => {
        if (input.status && input.status !== 'all' && r.status !== input.status) return false;
        if (input.dateFrom && r.created_at.slice(0, 10) < input.dateFrom) return false;
        if (input.dateTo && r.created_at.slice(0, 10) > input.dateTo) return false;
        return true;
      });

      const activeCount = filtered.filter((r) => r.status === 'active').length;
      return {
        kind: 'cases_by_area',
        title: 'Relatório de Casos por Área Jurídica',
        subtitle: `Total listado: ${filtered.length} caso(s)`,
        generatedAt,
        kpis: [
          { label: 'Total de Casos', value: String(filtered.length) },
          { label: 'Casos Ativos', value: String(activeCount) },
        ],
        columns: ['Código', 'Título', 'Cliente', 'Área', 'Etapa', 'Prioridade', 'Status'],
        rows: filtered.map((r) => [
          r.case_code,
          r.title,
          r.client_name,
          r.area_name,
          r.stage,
          r.priority,
          r.status,
        ]),
      };
    }

    if (input.kind === 'deadlines_compliance') {
      const rows = sqlite
        .prepare(
          `SELECT d.title, d.counting_regime, d.calculated_due_at, d.confirmed_due_at, d.status,
                  c.full_name AS client_name, d.is_preliminary
           FROM deadlines d
           LEFT JOIN clients c ON c.id = d.client_id
           WHERE d.deleted_at IS NULL
           ORDER BY COALESCE(d.confirmed_due_at, d.calculated_due_at) ASC`,
        )
        .all() as Array<{
        title: string;
        counting_regime: string;
        calculated_due_at: string;
        confirmed_due_at: string | null;
        status: string;
        client_name: string | null;
        is_preliminary: number;
      }>;

      const completed = rows.filter((r) => r.status === 'completed').length;
      const overdue = rows.filter((r) => r.status === 'overdue').length;
      const pendingConfirm = rows.filter((r) => r.status === 'pending_confirmation').length;

      return {
        kind: 'deadlines_compliance',
        title: 'Relatório de Prazos e Cumprimento',
        subtitle: `Regimes processuais e confirmação humana`,
        generatedAt,
        kpis: [
          { label: 'Total de Prazos', value: String(rows.length) },
          { label: 'Cumpridos', value: String(completed) },
          { label: 'Aguardando Confirmação', value: String(pendingConfirm) },
          { label: 'Vencidos', value: String(overdue) },
        ],
        columns: ['Prazo', 'Cliente', 'Regime', 'Vencimento', 'Status', 'Conferência'],
        rows: rows.map((r) => [
          r.title,
          r.client_name ?? '-',
          r.counting_regime,
          (r.confirmed_due_at ?? r.calculated_due_at).slice(0, 10),
          r.status,
          r.is_preliminary === 1 ? 'Preliminar' : 'Confirmado',
        ]),
      };
    }

    // productivity
    const tasksCount = (
      sqlite.prepare('SELECT COUNT(*) AS total FROM tasks WHERE deleted_at IS NULL').get() as {
        total: number;
      }
    ).total;
    const tasksDone = (
      sqlite
        .prepare("SELECT COUNT(*) AS total FROM tasks WHERE deleted_at IS NULL AND status = 'done'")
        .get() as { total: number }
    ).total;
    const appointmentsCount = (
      sqlite.prepare('SELECT COUNT(*) AS total FROM appointments').get() as { total: number }
    ).total;
    const generatedDocsCount = (
      sqlite.prepare('SELECT COUNT(*) AS total FROM generated_documents').get() as { total: number }
    ).total;

    const recentTasks = sqlite
      .prepare(
        `SELECT title, priority, status, COALESCE(due_at, '-') AS due_at
         FROM tasks WHERE deleted_at IS NULL ORDER BY updated_at DESC LIMIT 50`,
      )
      .all() as Array<{ title: string; priority: string; status: string; due_at: string }>;

    return {
      kind: 'productivity',
      title: 'Relatório de Produtividade do Escritório',
      subtitle: 'Atendimentos, tarefas e peças geradas',
      generatedAt,
      kpis: [
        { label: 'Atendimentos Registrados', value: String(appointmentsCount) },
        { label: 'Documentos/Petições Gerados', value: String(generatedDocsCount) },
        { label: 'Tarefas Totais', value: String(tasksCount) },
        { label: 'Tarefas Concluídas', value: String(tasksDone) },
      ],
      columns: ['Tarefa', 'Prioridade', 'Status', 'Prazo'],
      rows: recentTasks.map((t) => [t.title, t.priority, t.status, t.due_at.slice(0, 10)]),
    };
  }

  public async exportReport(
    sqlite: Database.Database,
    roleCode: RoleCode,
    userId: string,
    input: {
      kind: ReportDataDto['kind'];
      format: 'pdf' | 'csv' | 'xlsx';
      targetPath: string;
      dateFrom?: string;
      dateTo?: string;
      legalAreaId?: string;
      clientId?: string;
      status?: string;
    },
  ): Promise<string> {
    const report = this.generateReportData(sqlite, roleCode, input);
    let buffer: Buffer;

    if (input.format === 'csv') {
      buffer = buildCsvBuffer(report.columns, report.rows);
    } else if (input.format === 'xlsx') {
      buffer = buildXlsxBuffer(report.kind, report.columns, report.rows);
    } else {
      const pdfDoc = await PDFDocument.create();
      const { font, trueType } = await embedPtBrFont(pdfDoc);
      let page = pdfDoc.addPage([841.89, 595.28]); // A4 paisagem para caber tabelas confortavelmente
      let y = 550;

      const writeLine = (txt: string, size = 10, color: [number, number, number] = [0.08, 0.15, 0.24]) => {
        if (y < 42) {
          page = pdfDoc.addPage([841.89, 595.28]);
          y = 550;
        }
        page.drawText(safePdfStr(txt, trueType), {
          x: 40,
          y,
          size,
          font,
          color: rgb(color[0], color[1], color[2]),
        });
        y -= size + 6;
      };

      writeLine(report.title, 15);
      writeLine(report.subtitle, 10, [0.35, 0.4, 0.48]);
      y -= 6;
      writeLine(report.kpis.map((k) => `${k.label}: ${k.value}`).join('   |   '), 10, [0.09, 0.54, 0.46]);
      y -= 8;
      writeLine(report.columns.join('  |  '), 9, [0.15, 0.24, 0.34]);
      for (const row of report.rows) {
        writeLine(row.map((c) => c.slice(0, 38)).join('  |  '), 9);
      }
      buffer = Buffer.from(await pdfDoc.save());
    }

    const resolved = path.resolve(input.targetPath);
    fs.mkdirSync(path.dirname(resolved), { recursive: true });
    const tmp = `${resolved}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(tmp, buffer);
    fs.renameSync(tmp, resolved);

    this.audit.append(sqlite, {
      userId,
      action: 'report.export',
      entityType: 'report',
      summary: { kind: report.kind, format: input.format, rows: report.rows.length },
    });

    return resolved;
  }
}
