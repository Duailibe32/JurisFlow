import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type Database from 'better-sqlite3-multiple-ciphers';
import fontkit from '@pdf-lib/fontkit';
import { PDFDocument, StandardFonts, rgb, type PDFFont } from 'pdf-lib';
import { AppError } from '@shared/errors';
import {
  buildCsvBuffer,
  computeInstallmentStatus,
  formatCentsBrl,
  splitAmountIntoInstallments,
} from '@core/finance/calculations';
import { buildXlsxBuffer } from '@core/spreadsheets/xlsxLite';
import { formatCpfOrCnpj } from '@core/validators';
import { sha256Hex } from '@security/crypto';
import { assertSafeExportPath, publishNewFile, sanitizeWindowsFilename } from '@security/pathGuard';
import type {
  AreaProfitabilityDto,
  FeeContractDto,
  FinanceSummaryDto,
  FinancialEntryDto,
  InstallmentDto,
  PaymentDto,
} from '@shared/schemas/finance';
import type { AuditService } from '@services/auditService';
import type { VaultService } from '@services/vaultService';

async function embedPtBrFont(pdfDoc: PDFDocument): Promise<{ font: PDFFont; trueType: boolean }> {
  const candidates = ['C:\\Windows\\Fonts\\arial.ttf', 'C:\\Windows\\Fonts\\segoeui.ttf'];
  for (const fontPath of candidates) {
    if (fs.existsSync(fontPath)) {
      try {
        pdfDoc.registerFontkit(fontkit);
        const bytes = fs.readFileSync(fontPath);
        return { font: await pdfDoc.embedFont(bytes, { features: { liga: false } }), trueType: true };
      } catch {
        // tenta próxima
      }
    }
  }
  return { font: await pdfDoc.embedFont(StandardFonts.Helvetica), trueType: false };
}

function safePdfStr(text: string, trueType: boolean): string {
  return trueType ? text : text.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

const PAYMENT_METHOD_LABEL: Record<PaymentDto['paymentMethod'], string> = {
  pix: 'PIX',
  boleto: 'Boleto Bancário',
  transferencia: 'Transferência Bancária',
  cartao: 'Cartão',
  dinheiro: 'Espécie',
  alvara: 'Alvará / RPV / Precatório',
};

export class FinanceService {
  private readonly vault: VaultService;
  private readonly audit: AuditService;

  public constructor(vault: VaultService, audit: AuditService) {
    this.vault = vault;
    this.audit = audit;
  }

  public listContracts(
    sqlite: Database.Database,
    filters: { clientId?: string; ownershipType?: string; status?: string } = {},
  ): FeeContractDto[] {
    const todayIso = new Date().toISOString().slice(0, 10);
    const contracts = sqlite
      .prepare(
        `SELECT fc.*, c.full_name AS client_name, lc.title AS case_title
         FROM fee_contracts fc
         JOIN clients c ON c.id = fc.client_id
         LEFT JOIN legal_cases lc ON lc.id = fc.case_id
         WHERE fc.deleted_at IS NULL
         ORDER BY fc.created_at DESC`,
      )
      .all() as Array<{
      id: string;
      client_id: string;
      client_name: string;
      case_id: string | null;
      case_title: string | null;
      title: string;
      fee_type: FeeContractDto['feeType'];
      ownership_type: FeeContractDto['ownershipType'];
      total_amount_cents: number;
      installments_count: number;
      first_due_date: string;
      status: FeeContractDto['status'];
      notes: string;
      created_at: string;
      updated_at: string;
    }>;

    const allInst = sqlite
      .prepare('SELECT * FROM installments ORDER BY installment_number ASC')
      .all() as Array<{
      id: string;
      fee_contract_id: string;
      installment_number: number;
      due_date: string;
      amount_cents: number;
      paid_cents: number;
      status: InstallmentDto['status'];
      updated_at: string;
    }>;

    const instByContract = new Map<string, InstallmentDto[]>();
    for (const row of allInst) {
      const effectiveStatus =
        row.status === 'canceled'
          ? 'canceled'
          : computeInstallmentStatus(row.amount_cents, row.paid_cents, row.due_date, todayIso);
      const list = instByContract.get(row.fee_contract_id) ?? [];
      list.push({
        id: row.id,
        feeContractId: row.fee_contract_id,
        installmentNumber: row.installment_number,
        dueDate: row.due_date,
        amountCents: row.amount_cents,
        paidCents: row.paid_cents,
        status: effectiveStatus,
        updatedAt: row.updated_at,
      });
      instByContract.set(row.fee_contract_id, list);
    }

    return contracts
      .filter((c) => {
        if (filters.clientId && c.client_id !== filters.clientId) return false;
        if (filters.ownershipType && filters.ownershipType !== 'all' && c.ownership_type !== filters.ownershipType) {
          return false;
        }
        if (filters.status && filters.status !== 'all' && c.status !== filters.status) return false;
        return true;
      })
      .map((c) => ({
        id: c.id,
        clientId: c.client_id,
        clientName: c.client_name,
        caseId: c.case_id,
        caseTitle: c.case_title,
        title: c.title,
        feeType: c.fee_type,
        ownershipType: c.ownership_type,
        totalAmountCents: c.total_amount_cents,
        installmentsCount: c.installments_count,
        firstDueDate: c.first_due_date,
        status: c.status,
        notes: c.notes,
        installments: instByContract.get(c.id) ?? [],
        createdAt: c.created_at,
        updatedAt: c.updated_at,
      }));
  }

  public createContract(
    sqlite: Database.Database,
    userId: string,
    input: {
      clientId: string;
      caseId?: string | null;
      title: string;
      feeType: FeeContractDto['feeType'];
      ownershipType: FeeContractDto['ownershipType'];
      totalAmountCents: number;
      installmentsCount: number;
      firstDueDate: string;
      notes?: string;
    },
  ): FeeContractDto {
    const client = sqlite
      .prepare('SELECT id, full_name FROM clients WHERE id = ? AND deleted_at IS NULL')
      .get(input.clientId) as { id: string; full_name: string } | undefined;
    if (!client) {
      throw new AppError('NOT_FOUND', 'Cliente não encontrado.');
    }

    const contractId = crypto.randomUUID();
    const now = new Date().toISOString();
    const specs = splitAmountIntoInstallments(
      input.totalAmountCents,
      input.installmentsCount,
      input.firstDueDate,
    );

    const tx = sqlite.transaction(() => {
      sqlite
        .prepare(
          `INSERT INTO fee_contracts (
            id, client_id, case_id, title, fee_type, ownership_type,
            total_amount_cents, installments_count, first_due_date, status, notes,
            created_at, updated_at, deleted_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?, NULL)`,
        )
        .run(
          contractId,
          input.clientId,
          input.caseId ?? null,
          input.title.trim(),
          input.feeType,
          input.ownershipType,
          input.totalAmountCents,
          input.installmentsCount,
          input.firstDueDate.slice(0, 10),
          (input.notes ?? '').trim(),
          now,
          now,
        );

      const insertInst = sqlite.prepare(
        `INSERT INTO installments (
          id, fee_contract_id, installment_number, due_date, amount_cents, paid_cents, status, updated_at
        ) VALUES (?, ?, ?, ?, ?, 0, 'pending', ?)`,
      );
      for (const spec of specs) {
        insertInst.run(
          crypto.randomUUID(),
          contractId,
          spec.installmentNumber,
          spec.dueDate,
          spec.amountCents,
          now,
        );
      }

      this.audit.append(sqlite, {
        userId,
        action: 'finance.contract_create',
        entityType: 'fee_contract',
        entityId: contractId,
        summary: {
          title: input.title.trim(),
          ownershipType: input.ownershipType,
          totalAmountCents: input.totalAmountCents,
          installmentsCount: input.installmentsCount,
        },
      });
    });

    tx();
    return this.listContracts(sqlite).find((c) => c.id === contractId)!;
  }

  public listEntries(
    sqlite: Database.Database,
    filters: { clientId?: string; ownershipType?: string; entryKind?: string; status?: string } = {},
  ): FinancialEntryDto[] {
    const todayIso = new Date().toISOString().slice(0, 10);
    const rows = sqlite
      .prepare(
        `SELECT fe.*, c.full_name AS client_name, lc.title AS case_title
         FROM financial_entries fe
         LEFT JOIN clients c ON c.id = fe.client_id
         LEFT JOIN legal_cases lc ON lc.id = fe.case_id
         WHERE fe.deleted_at IS NULL
         ORDER BY fe.due_date DESC, fe.created_at DESC`,
      )
      .all() as Array<{
      id: string;
      client_id: string | null;
      client_name: string | null;
      case_id: string | null;
      case_title: string | null;
      entry_kind: FinancialEntryDto['entryKind'];
      ownership_type: FinancialEntryDto['ownershipType'];
      category: string;
      description: string;
      amount_cents: number;
      due_date: string;
      settled_at: string | null;
      status: FinancialEntryDto['status'];
      created_at: string;
      updated_at: string;
    }>;

    return rows
      .filter((r) => {
        if (filters.clientId && r.client_id !== filters.clientId) return false;
        if (filters.ownershipType && filters.ownershipType !== 'all' && r.ownership_type !== filters.ownershipType) {
          return false;
        }
        if (filters.entryKind && filters.entryKind !== 'all' && r.entry_kind !== filters.entryKind) {
          return false;
        }
        if (filters.status && filters.status !== 'all' && r.status !== filters.status) return false;
        return true;
      })
      .map((r) => {
        const effectiveStatus: FinancialEntryDto['status'] =
          r.status === 'pending' && r.due_date.slice(0, 10) < todayIso ? 'overdue' : r.status;
        return {
          id: r.id,
          clientId: r.client_id,
          clientName: r.client_name,
          caseId: r.case_id,
          caseTitle: r.case_title,
          entryKind: r.entry_kind,
          ownershipType: r.ownership_type,
          category: r.category,
          description: r.description,
          amountCents: r.amount_cents,
          dueDate: r.due_date,
          settledAt: r.settled_at,
          status: effectiveStatus,
          createdAt: r.created_at,
          updatedAt: r.updated_at,
        };
      });
  }

  public createEntry(
    sqlite: Database.Database,
    userId: string,
    input: {
      clientId?: string | null;
      caseId?: string | null;
      entryKind: FinancialEntryDto['entryKind'];
      ownershipType: FinancialEntryDto['ownershipType'];
      category?: string;
      description: string;
      amountCents: number;
      dueDate: string;
      settledImmediately?: boolean;
    },
  ): FinancialEntryDto {
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const isSettled = input.settledImmediately === true;
    const settledAt = isSettled ? now : null;
    const status = isSettled ? 'settled' : 'pending';

    sqlite
      .prepare(
        `INSERT INTO financial_entries (
          id, client_id, case_id, entry_kind, ownership_type, category, description,
          amount_cents, due_date, settled_at, status, created_at, updated_at, deleted_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)`,
      )
      .run(
        id,
        input.clientId ?? null,
        input.caseId ?? null,
        input.entryKind,
        input.ownershipType,
        (input.category ?? 'Geral').trim(),
        input.description.trim(),
        input.amountCents,
        input.dueDate.slice(0, 10),
        settledAt,
        status,
        now,
        now,
      );

    this.audit.append(sqlite, {
      userId,
      action: 'finance.entry_create',
      entityType: 'financial_entry',
      entityId: id,
      summary: {
        entryKind: input.entryKind,
        ownershipType: input.ownershipType,
        amountCents: input.amountCents,
      },
    });

    return this.listEntries(sqlite).find((e) => e.id === id)!;
  }

  public cancelEntry(sqlite: Database.Database, userId: string, entryId: string): boolean {
    const now = new Date().toISOString();
    const res = sqlite
      .prepare(
        `UPDATE financial_entries SET status = 'canceled', updated_at = ?
         WHERE id = ? AND deleted_at IS NULL AND status IN ('pending', 'overdue')`,
      )
      .run(now, entryId);
    if (res.changes === 0) {
      throw new AppError('CONFLICT', 'Somente lançamentos em aberto podem ser cancelados.');
    }
    this.audit.append(sqlite, {
      userId,
      action: 'finance.entry_cancel',
      entityType: 'financial_entry',
      entityId: entryId,
      summary: { entryId },
    });
    return true;
  }

  private async buildReceiptPdfBuffer(params: {
    officeName: string;
    lawyerName: string;
    oabDisplay: string;
    officeAddress: string;
    receiptNumber: string;
    paidAt: string;
    amountCents: number;
    clientName: string;
    clientCpfCnpj: string;
    ownershipType: 'office' | 'client_funds';
    description: string;
    paymentMethod: PaymentDto['paymentMethod'];
    notes: string;
  }): Promise<Buffer> {
    const pdfDoc = await PDFDocument.create();
    const { font, trueType } = await embedPtBrFont(pdfDoc);
    const page = pdfDoc.addPage([595.28, 841.89]);
    let y = 780;

    const draw = (text: string, size = 11, colorHex: [number, number, number] = [0.08, 0.15, 0.24]) => {
      page.drawText(safePdfStr(text, trueType), {
        x: 56,
        y,
        size,
        font,
        color: rgb(colorHex[0], colorHex[1], colorHex[2]),
      });
      y -= size + 8;
    };

    draw(params.officeName || 'Escritório Jurídico', 14);
    draw(`${params.lawyerName} — ${params.oabDisplay}`, 10, [0.3, 0.35, 0.42]);
    if (params.officeAddress) {
      draw(params.officeAddress, 9, [0.35, 0.4, 0.46]);
    }
    y -= 14;
    draw(`RECIBO DE PAGAMENTO Nº ${params.receiptNumber}`, 15);
    draw(
      `Natureza contábil: ${params.ownershipType === 'client_funds' ? 'Valores / Repasse de Cliente (Conta Terceiros)' : 'Honorários / Receita do Escritório'}`,
      10,
    );
    y -= 10;
    draw(`Valor recebido: ${formatCentsBrl(params.amountCents)}`, 13, [0.09, 0.54, 0.46]);
    draw(`Pagador / Cliente: ${params.clientName}${params.clientCpfCnpj ? ` (${params.clientCpfCnpj})` : ''}`, 11);
    draw(`Referência: ${params.description}`, 11);
    draw(`Forma de pagamento: ${PAYMENT_METHOD_LABEL[params.paymentMethod]}`, 11);
    draw(`Data da quitação: ${params.paidAt.slice(0, 10)}`, 11);
    if (params.notes) {
      draw(`Observações: ${params.notes}`, 10);
    }
    y -= 28;
    draw('_____________________________________________', 11);
    draw(`${params.lawyerName} — ${params.oabDisplay}`, 10);
    draw(`Documento gerado localmente pelo JurisFlow em ${new Date().toLocaleDateString('pt-BR')}.`, 9, [0.45, 0.5, 0.55]);

    return Buffer.from(await pdfDoc.save());
  }

  /**
   * Registra pagamento parcial/integral em parcela ou lançamento, atualiza saldos
   * e gera automaticamente o Recibo PDF UTF-8 criptografado no Cofre.
   */
  public async recordPayment(
    sqlite: Database.Database,
    vaultRootPath: string,
    dek: Buffer,
    userId: string,
    input: {
      requestId?: string;
      installmentId?: string;
      financialEntryId?: string;
      amountCents: number;
      paidAt?: string;
      paymentMethod: PaymentDto['paymentMethod'];
      notes?: string;
      exportReceiptPath?: string;
    },
  ): Promise<PaymentDto> {
    if (Boolean(input.installmentId) === Boolean(input.financialEntryId)) {
      throw new AppError('VALIDATION_ERROR', 'Selecione exatamente um alvo para o pagamento.');
    }
    if (input.requestId && sqlite.prepare('SELECT 1 FROM payments WHERE id = ?').get(input.requestId)) {
      const previous = this.listPayments(sqlite).find((payment) => payment.id === input.requestId)!;
      if (previous.installmentId !== (input.installmentId ?? null) ||
          previous.financialEntryId !== (input.financialEntryId ?? null) ||
          previous.amountCents !== input.amountCents || previous.paymentMethod !== input.paymentMethod) {
        throw new AppError('CONFLICT', 'A identificação já está vinculada a outro pagamento.');
      }
      return previous;
    }
    const paidAt = (input.paidAt ?? new Date().toISOString().slice(0, 10)).slice(0, 10);
    const now = new Date().toISOString();

    let clientId: string | null = null;
    let clientName: string;
    let clientCpf: string;
    let caseId: string | null = null;
    let ownershipType: 'office' | 'client_funds' = 'office';
    let description: string;
    let contractIdForCheck: string | null = null;

    if (input.installmentId) {
      const inst = sqlite
        .prepare(
          `SELECT i.*, fc.client_id, fc.case_id, fc.title AS contract_title, fc.ownership_type,
                  c.full_name AS client_name, c.cpf_cnpj_normalized
           FROM installments i
           JOIN fee_contracts fc ON fc.id = i.fee_contract_id
           JOIN clients c ON c.id = fc.client_id
           WHERE i.id = ? AND fc.deleted_at IS NULL`,
        )
        .get(input.installmentId) as
        | {
            id: string;
            fee_contract_id: string;
            installment_number: number;
            amount_cents: number;
            paid_cents: number;
            status: string;
            client_id: string;
            case_id: string | null;
            contract_title: string;
            ownership_type: 'office' | 'client_funds';
            client_name: string;
            cpf_cnpj_normalized: string | null;
          }
        | undefined;

      if (!inst) {
        throw new AppError('NOT_FOUND', 'Parcela não encontrada.');
      }
      if (inst.status === 'canceled') {
        throw new AppError('CONFLICT', 'Não é possível quitar parcela cancelada.');
      }
      const remaining = inst.amount_cents - inst.paid_cents;
      if (input.amountCents > remaining) {
        throw new AppError(
          'VALIDATION_ERROR',
          `Valor excede o saldo restante da parcela (${formatCentsBrl(remaining)}).`,
        );
      }

      clientId = inst.client_id;
      clientName = inst.client_name;
      clientCpf = inst.cpf_cnpj_normalized ? formatCpfOrCnpj(inst.cpf_cnpj_normalized) : '';
      caseId = inst.case_id;
      ownershipType = inst.ownership_type;
      description = `${inst.contract_title} — Parcela ${inst.installment_number}`;
      contractIdForCheck = inst.fee_contract_id;
    } else if (input.financialEntryId) {
      const entry = sqlite
        .prepare(
          `SELECT fe.*, c.full_name AS client_name, c.cpf_cnpj_normalized
           FROM financial_entries fe
           LEFT JOIN clients c ON c.id = fe.client_id
           WHERE fe.id = ? AND fe.deleted_at IS NULL`,
        )
        .get(input.financialEntryId) as
        | {
            id: string;
            client_id: string | null;
            case_id: string | null;
            ownership_type: 'office' | 'client_funds';
            description: string;
            amount_cents: number;
            status: string;
            client_name: string | null;
            cpf_cnpj_normalized: string | null;
          }
        | undefined;

      if (!entry) {
        throw new AppError('NOT_FOUND', 'Lançamento financeiro não encontrado.');
      }
      if (entry.status === 'settled' || entry.status === 'canceled') {
        throw new AppError('CONFLICT', 'Este lançamento já foi quitado ou cancelado.');
      }

      if (input.amountCents !== entry.amount_cents) {
        throw new AppError('VALIDATION_ERROR', 'A baixa avulsa exige o valor integral do lançamento.');
      }
      clientId = entry.client_id;
      clientName = entry.client_name ?? 'Cliente não vinculado';
      clientCpf = entry.cpf_cnpj_normalized ? formatCpfOrCnpj(entry.cpf_cnpj_normalized) : '';
      caseId = entry.case_id;
      ownershipType = entry.ownership_type;
      description = entry.description;
    } else {
      throw new AppError('VALIDATION_ERROR', 'Informe parcela ou lançamento para registrar pagamento.');
    }

    const receiptNumber = sqlite.transaction(() => {
      const seqRow = sqlite
        .prepare('SELECT COUNT(*) AS total FROM payments')
        .get() as { total: number };
      const year = paidAt.slice(0, 4);
      let seq = seqRow.total + 1;
      let candidate = `REC-${year}-${String(seq).padStart(4, '0')}`;
      while (
        sqlite
          .prepare('SELECT 1 FROM payments WHERE receipt_number = ? LIMIT 1')
          .get(candidate)
      ) {
        seq += 1;
        candidate = `REC-${year}-${String(seq).padStart(4, '0')}`;
      }
      return candidate;
    })();

    const officeRow = sqlite
      .prepare('SELECT lawyer_name, oab_number, oab_uf, office_name, address_json FROM office_settings WHERE id = ?')
      .get('default-office') as
      | {
          lawyer_name: string;
          oab_number: string;
          oab_uf: string;
          office_name: string;
          address_json: string;
        }
      | undefined;

    let officeAddress = '';
    if (officeRow) {
      try {
        const parsed: unknown = JSON.parse(officeRow.address_json);
        officeAddress = typeof parsed === 'string' ? parsed : '';
      } catch {
        officeAddress = officeRow.address_json;
      }
    }

    const receiptPdf = await this.buildReceiptPdfBuffer({
      officeName: officeRow?.office_name ?? 'JurisFlow',
      lawyerName: officeRow?.lawyer_name ?? 'Advogado Responsável',
      oabDisplay: officeRow ? `OAB/${officeRow.oab_uf} ${officeRow.oab_number}` : '',
      officeAddress,
      receiptNumber,
      paidAt,
      amountCents: input.amountCents,
      clientName,
      clientCpfCnpj: clientCpf,
      ownershipType,
      description,
      paymentMethod: input.paymentMethod,
      notes: (input.notes ?? '').trim(),
    });

    if (input.exportReceiptPath) {
      const target = assertSafeExportPath(input.exportReceiptPath, [vaultRootPath]);
      if (fs.existsSync(target)) throw new AppError('CONFLICT', 'Escolha um novo arquivo para exportar o recibo.');
    }

    const paymentId = input.requestId ?? crypto.randomUUID();
    const documentId = crypto.randomUUID();
    const sha256 = sha256Hex(receiptPdf);
    const filename = sanitizeWindowsFilename(`${receiptNumber}_${clientName}.pdf`);
    const tx = sqlite.transaction(() => {
      if (sqlite.prepare('SELECT 1 FROM payments WHERE receipt_number = ?').get(receiptNumber)) {
        throw new AppError('CONFLICT', 'Outro pagamento reservou este número. Confira os pagamentos antes de tentar novamente.');
      }
      if (input.installmentId) {
        const current = sqlite.prepare('SELECT amount_cents, paid_cents, status FROM installments WHERE id = ?')
          .get(input.installmentId) as { amount_cents: number; paid_cents: number; status: string } | undefined;
        if (!current || current.status === 'canceled' || current.amount_cents - current.paid_cents < input.amountCents) {
          throw new AppError('CONFLICT', 'O saldo ou estado da parcela mudou. Recarregue a tela.');
        }
      } else {
        const current = sqlite.prepare('SELECT amount_cents, status FROM financial_entries WHERE id = ? AND deleted_at IS NULL')
          .get(input.financialEntryId) as { amount_cents: number; status: string } | undefined;
        if (!current || !['pending', 'overdue'].includes(current.status) || current.amount_cents !== input.amountCents) {
          throw new AppError('CONFLICT', 'O lançamento mudou. Recarregue a tela.');
        }
      }
      const relPath = this.vault.storeOriginal(vaultRootPath, dek, receiptPdf, documentId, sha256);
      sqlite
        .prepare(
          `INSERT INTO documents (
            id, import_batch_id, original_filename, mime_type, extension, byte_size, sha256,
            vault_original_relpath, is_encrypted, has_digital_signature, has_searchable_text,
            page_count, status, created_at, updated_at, deleted_at
          ) VALUES (?, NULL, ?, 'application/pdf', '.pdf', ?, ?, ?, 1, 0, 1, 1, 'stored', ?, ?, NULL)`,
        )
        .run(documentId, filename, receiptPdf.length, sha256, relPath, now, now);

      sqlite
        .prepare(
          `INSERT INTO document_versions (
            id, document_id, version_number, version_kind, vault_relpath, sha256,
            byte_size, preserves_signature, notes, created_by, created_at
          ) VALUES (?, ?, 1, 'original', ?, ?, ?, 0, ?, ?, ?)`,
        )
        .run(
          crypto.randomUUID(),
          documentId,
          relPath,
          sha256,
          receiptPdf.length,
          `Recibo financeiro ${receiptNumber}`,
          userId,
          now,
        );

      if (clientId) {
        sqlite
          .prepare(
            `INSERT INTO document_links (
              id, document_id, client_id, case_id, process_id, legal_area_id,
              subfolder_code, standardized_name, is_primary, linked_by, created_at, deleted_at
            ) VALUES (?, ?, ?, ?, NULL, NULL, '07', ?, 1, ?, ?, NULL)`,
          )
          .run(crypto.randomUUID(), documentId, clientId, caseId, filename, userId, now);
      }

      if (input.installmentId) {
        const instRow = sqlite
          .prepare('SELECT amount_cents, paid_cents, due_date FROM installments WHERE id = ?')
          .get(input.installmentId) as { amount_cents: number; paid_cents: number; due_date: string };
        const nextPaid = instRow.paid_cents + input.amountCents;
        const nextStatus = computeInstallmentStatus(
          instRow.amount_cents,
          nextPaid,
          instRow.due_date,
          paidAt,
        );
        sqlite
          .prepare('UPDATE installments SET paid_cents = ?, status = ?, updated_at = ? WHERE id = ?')
          .run(nextPaid, nextStatus, now, input.installmentId);

        if (contractIdForCheck) {
          const openCount = sqlite
            .prepare(
              `SELECT COUNT(*) AS total FROM installments
               WHERE fee_contract_id = ? AND status NOT IN ('paid', 'canceled')`,
            )
            .get(contractIdForCheck) as { total: number };
          if (openCount.total === 0) {
            sqlite
              .prepare("UPDATE fee_contracts SET status = 'completed', updated_at = ? WHERE id = ?")
              .run(now, contractIdForCheck);
          }
        }
      } else if (input.financialEntryId) {
        sqlite
          .prepare(
            `UPDATE financial_entries SET status = 'settled', settled_at = ?, updated_at = ? WHERE id = ?`,
          )
          .run(paidAt, now, input.financialEntryId);
      }

      sqlite
        .prepare(
          `INSERT INTO payments (
            id, installment_id, financial_entry_id, paid_at, amount_cents, payment_method,
            receipt_number, receipt_document_id, notes, created_by, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          paymentId,
          input.installmentId ?? null,
          input.financialEntryId ?? null,
          paidAt,
          input.amountCents,
          input.paymentMethod,
          receiptNumber,
          documentId,
          (input.notes ?? '').trim(),
          userId,
          now,
        );

      this.audit.append(sqlite, {
        userId,
        action: 'finance.payment_record',
        entityType: 'payment',
        entityId: paymentId,
        summary: {
          receiptNumber,
          ownershipType,
          amountCents: input.amountCents,
          paymentMethod: input.paymentMethod,
        },
      });
    });

    tx.immediate();

    if (input.exportReceiptPath) {
      publishNewFile(input.exportReceiptPath, receiptPdf, [vaultRootPath]);
    }

    return {
      id: paymentId,
      installmentId: input.installmentId ?? null,
      financialEntryId: input.financialEntryId ?? null,
      clientName,
      description,
      ownershipType,
      paidAt,
      amountCents: input.amountCents,
      paymentMethod: input.paymentMethod,
      receiptNumber,
      receiptDocumentId: documentId,
      notes: (input.notes ?? '').trim(),
      createdAt: now,
    };
  }

  public listPayments(sqlite: Database.Database): PaymentDto[] {
    const rows = sqlite
      .prepare(
        `SELECT p.*,
                COALESCE(fc.ownership_type, fe.ownership_type, 'office') AS ownership_type,
                COALESCE(c1.full_name, c2.full_name) AS client_name,
                CASE
                  WHEN p.installment_id IS NOT NULL THEN fc.title || ' — Parcela ' || i.installment_number
                  ELSE COALESCE(fe.description, 'Pagamento')
                END AS description
         FROM payments p
         LEFT JOIN installments i ON i.id = p.installment_id
         LEFT JOIN fee_contracts fc ON fc.id = i.fee_contract_id
         LEFT JOIN clients c1 ON c1.id = fc.client_id
         LEFT JOIN financial_entries fe ON fe.id = p.financial_entry_id
         LEFT JOIN clients c2 ON c2.id = fe.client_id
         ORDER BY p.paid_at DESC, p.created_at DESC`,
      )
      .all() as Array<{
      id: string;
      installment_id: string | null;
      financial_entry_id: string | null;
      client_name: string | null;
      description: string;
      ownership_type: 'office' | 'client_funds';
      paid_at: string;
      amount_cents: number;
      payment_method: PaymentDto['paymentMethod'];
      receipt_number: string;
      receipt_document_id: string | null;
      notes: string;
      created_at: string;
    }>;

    return rows.map((r) => ({
      id: r.id,
      installmentId: r.installment_id,
      financialEntryId: r.financial_entry_id,
      clientName: r.client_name,
      description: r.description,
      ownershipType: r.ownership_type,
      paidAt: r.paid_at,
      amountCents: r.amount_cents,
      paymentMethod: r.payment_method,
      receiptNumber: r.receipt_number,
      receiptDocumentId: r.receipt_document_id,
      notes: r.notes,
      createdAt: r.created_at,
    }));
  }

  public exportReceiptPdf(
    sqlite: Database.Database,
    vaultRootPath: string,
    dek: Buffer,
    userId: string,
    paymentId: string,
    targetPath: string,
  ): string {
    const row = sqlite
      .prepare(
        `SELECT p.receipt_number, d.vault_original_relpath, d.sha256
         FROM payments p
         JOIN documents d ON d.id = p.receipt_document_id
         WHERE p.id = ?`,
      )
      .get(paymentId) as { receipt_number: string; vault_original_relpath: string; sha256: string } | undefined;

    if (!row) {
      throw new AppError('NOT_FOUND', 'Recibo PDF não encontrado para este pagamento.');
    }

    const pdfBuf = this.vault.readDecrypted(vaultRootPath, dek, row.vault_original_relpath, row.sha256);
    const resolved = assertSafeExportPath(targetPath, [vaultRootPath]);
    publishNewFile(resolved, pdfBuf, [vaultRootPath]);

    this.audit.append(sqlite, {
      userId,
      action: 'finance.receipt_export',
      entityType: 'payment',
      entityId: paymentId,
      summary: { receiptNumber: row.receipt_number },
    });

    return resolved;
  }

  /**
   * Consolida saldos e fluxo de caixa mantendo separação estrita entre
   * `office` (escritório) e `client_funds` (valores de clientes).
   */
  public getSummary(sqlite: Database.Database): FinanceSummaryDto {
    return FinanceService.getSummary(sqlite);
  }

  public static getSummary(sqlite: Database.Database): FinanceSummaryDto {
    const todayIso = new Date().toISOString().slice(0, 10);
    const monthPrefix = todayIso.slice(0, 7);

    const officeInst = sqlite
      .prepare(
        `SELECT i.amount_cents, i.paid_cents, i.due_date, i.status
         FROM installments i
         JOIN fee_contracts fc ON fc.id = i.fee_contract_id
         WHERE fc.deleted_at IS NULL AND fc.ownership_type = 'office' AND i.status != 'canceled'`,
      )
      .all() as Array<{ amount_cents: number; paid_cents: number; due_date: string; status: string }>;

    let receivableCents = 0;
    let overdueCents = 0;
    for (const i of officeInst) {
      const remaining = Math.max(0, i.amount_cents - i.paid_cents);
      if (remaining > 0) {
        receivableCents += remaining;
        if (i.due_date.slice(0, 10) < todayIso) {
          overdueCents += remaining;
        }
      }
    }

    const officePendingIncomeEntries = sqlite
      .prepare(
        `SELECT amount_cents, due_date FROM financial_entries
         WHERE deleted_at IS NULL AND ownership_type = 'office' AND entry_kind = 'income' AND status = 'pending'`,
      )
      .all() as Array<{ amount_cents: number; due_date: string }>;
    for (const e of officePendingIncomeEntries) {
      receivableCents += e.amount_cents;
      if (e.due_date.slice(0, 10) < todayIso) {
        overdueCents += e.amount_cents;
      }
    }

    const officePayments = sqlite
      .prepare(
        `SELECT p.amount_cents, p.paid_at, fe.entry_kind
         FROM payments p
         LEFT JOIN installments i ON i.id = p.installment_id
         LEFT JOIN fee_contracts fc ON fc.id = i.fee_contract_id
         LEFT JOIN financial_entries fe ON fe.id = p.financial_entry_id
         WHERE COALESCE(fc.ownership_type, fe.ownership_type, 'office') = 'office'`,
      )
      .all() as Array<{ amount_cents: number; paid_at: string; entry_kind: string | null }>;

    let receivedMonthCents = 0;
    let totalReceivedCents = 0;
    let expensesMonthCents = 0;
    let totalExpensesCents = 0;

    for (const p of officePayments) {
      const isExpense = p.entry_kind === 'expense' || p.entry_kind === 'court_cost';
      if (isExpense) {
        totalExpensesCents += p.amount_cents;
        if (p.paid_at.startsWith(monthPrefix)) expensesMonthCents += p.amount_cents;
      } else {
        totalReceivedCents += p.amount_cents;
        if (p.paid_at.startsWith(monthPrefix)) receivedMonthCents += p.amount_cents;
      }
    }

    const directSettledOfficeExpenses = sqlite
      .prepare(
        `SELECT fe.amount_cents, fe.settled_at, fe.due_date
         FROM financial_entries fe
         WHERE fe.deleted_at IS NULL AND fe.ownership_type = 'office'
           AND fe.entry_kind IN ('expense', 'court_cost') AND fe.status = 'settled'
           AND NOT EXISTS (SELECT 1 FROM payments p WHERE p.financial_entry_id = fe.id)`,
      )
      .all() as Array<{ amount_cents: number; settled_at: string | null; due_date: string }>;
    for (const ex of directSettledOfficeExpenses) {
      const refDate = ex.settled_at ?? ex.due_date;
      totalExpensesCents += ex.amount_cents;
      if (refDate.startsWith(monthPrefix)) expensesMonthCents += ex.amount_cents;
    }

    const directSettledOfficeIncomes = sqlite
      .prepare(
        `SELECT fe.amount_cents, fe.settled_at, fe.due_date
         FROM financial_entries fe
         WHERE fe.deleted_at IS NULL AND fe.ownership_type = 'office'
           AND fe.entry_kind IN ('income', 'reimbursement') AND fe.status = 'settled'
           AND NOT EXISTS (SELECT 1 FROM payments p WHERE p.financial_entry_id = fe.id)`,
      )
      .all() as Array<{ amount_cents: number; settled_at: string | null; due_date: string }>;
    for (const inc of directSettledOfficeIncomes) {
      const refDate = inc.settled_at ?? inc.due_date;
      totalReceivedCents += inc.amount_cents;
      if (refDate.startsWith(monthPrefix)) receivedMonthCents += inc.amount_cents;
    }

    // Valores de clientes (strictly separated)
    const clientEntries = sqlite
      .prepare(
        `SELECT entry_kind, amount_cents, status FROM financial_entries
         WHERE deleted_at IS NULL AND ownership_type = 'client_funds' AND status != 'canceled'`,
      )
      .all() as Array<{ entry_kind: string; amount_cents: number; status: string }>;

    let cfInflow = 0;
    let cfOutflow = 0;
    let cfPending = 0;
    for (const ce of clientEntries) {
      if (ce.status === 'settled') {
        if (ce.entry_kind === 'expense' || ce.entry_kind === 'court_cost') {
          cfOutflow += ce.amount_cents;
        } else {
          cfInflow += ce.amount_cents;
        }
      } else {
        cfPending += ce.amount_cents;
      }
    }

    const clientInstPayments = sqlite
      .prepare(
        `SELECT p.amount_cents FROM payments p
         JOIN installments i ON i.id = p.installment_id
         JOIN fee_contracts fc ON fc.id = i.fee_contract_id
         WHERE fc.ownership_type = 'client_funds'`,
      )
      .all() as Array<{ amount_cents: number }>;
    for (const cp of clientInstPayments) {
      cfInflow += cp.amount_cents;
    }

    // Rentabilidade por área jurídica (somente office)
    const areaRows = sqlite
      .prepare(
        `SELECT la.id, la.name, la.color_hex,
                COALESCE((
                  SELECT SUM(fc.total_amount_cents) FROM fee_contracts fc
                  JOIN legal_cases lc ON lc.id = fc.case_id
                  WHERE lc.legal_area_id = la.id AND fc.deleted_at IS NULL AND fc.ownership_type = 'office'
                ), 0) AS contracted_cents,
                COALESCE((
                  SELECT SUM(p.amount_cents) FROM payments p
                  JOIN installments i ON i.id = p.installment_id
                  JOIN fee_contracts fc ON fc.id = i.fee_contract_id
                  JOIN legal_cases lc ON lc.id = fc.case_id
                  WHERE lc.legal_area_id = la.id AND fc.deleted_at IS NULL AND fc.ownership_type = 'office'
                ), 0) AS received_cents,
                COALESCE((
                  SELECT SUM(fe.amount_cents) FROM financial_entries fe
                  JOIN legal_cases lc ON lc.id = fe.case_id
                  WHERE lc.legal_area_id = la.id AND fe.deleted_at IS NULL
                    AND fe.ownership_type = 'office' AND fe.entry_kind IN ('expense', 'court_cost')
                    AND fe.status = 'settled'
                ), 0) AS expenses_cents
         FROM legal_areas la
         WHERE la.is_active = 1
         ORDER BY contracted_cents DESC, la.name ASC`,
      )
      .all() as Array<{
      id: string;
      name: string;
      color_hex: string;
      contracted_cents: number;
      received_cents: number;
      expenses_cents: number;
    }>;

    const profitabilityByArea: AreaProfitabilityDto[] = areaRows.map((a) => ({
      areaId: a.id,
      areaName: a.name,
      colorHex: a.color_hex,
      contractedCents: a.contracted_cents,
      receivedCents: a.received_cents,
      expensesCents: a.expenses_cents,
      netCents: a.received_cents - a.expenses_cents,
    }));

    return {
      office: {
        receivableCents,
        overdueCents,
        receivedMonthCents,
        expensesMonthCents,
        netMonthCents: receivedMonthCents - expensesMonthCents,
        totalReceivedCents,
        totalExpensesCents,
      },
      clientFunds: {
        inflowCents: cfInflow,
        outflowCents: cfOutflow,
        balanceCents: cfInflow - cfOutflow,
        pendingEntriesCents: cfPending,
      },
      profitabilityByArea,
    };
  }

  public exportLedger(
    sqlite: Database.Database,
    userId: string,
    input: { format: 'csv' | 'xlsx'; targetPath: string; ownershipType?: 'all' | 'office' | 'client_funds' },
  ): string {
    const entries = this.listEntries(sqlite, { ownershipType: input.ownershipType ?? 'all' });
    const payments = this.listPayments(sqlite).filter(
      (p) => !input.ownershipType || input.ownershipType === 'all' || p.ownershipType === input.ownershipType,
    );

    const headers = [
      'Origem',
      'Data',
      'Conta Contábil',
      'Tipo/Método',
      'Cliente',
      'Descrição',
      'Valor (R$)',
      'Status / Recibo',
    ];

    const rows: Array<Array<string>> = [
      ...payments.map((p) => [
        'Pagamento',
        p.paidAt,
        p.ownershipType === 'client_funds' ? 'Valores de Clientes' : 'Escritório',
        PAYMENT_METHOD_LABEL[p.paymentMethod],
        p.clientName ?? '',
        p.description,
        formatCentsBrl(p.amountCents),
        p.receiptNumber,
      ]),
      ...entries.map((e) => [
        'Lançamento',
        e.dueDate,
        e.ownershipType === 'client_funds' ? 'Valores de Clientes' : 'Escritório',
        e.entryKind,
        e.clientName ?? '',
        e.description,
        formatCentsBrl(e.amountCents),
        e.status,
      ]),
    ];

    const buffer =
      input.format === 'xlsx'
        ? buildXlsxBuffer('LivroCaixa', headers, rows)
        : buildCsvBuffer(headers, rows);

    const resolved = path.resolve(input.targetPath);
    fs.mkdirSync(path.dirname(resolved), { recursive: true });
    const tmp = `${resolved}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(tmp, buffer);
    fs.renameSync(tmp, resolved);

    this.audit.append(sqlite, {
      userId,
      action: 'finance.ledger_export',
      entityType: 'finance',
      summary: { format: input.format, rows: rows.length },
    });

    return resolved;
  }
}
