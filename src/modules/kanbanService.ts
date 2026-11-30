import crypto from 'node:crypto';
import type Database from 'better-sqlite3-multiple-ciphers';
import { AppError } from '@shared/errors';
import { DEFAULT_KANBAN_LABELS, DEFAULT_KANBAN_STAGES } from '@database/seed';
import type {
  BoardColumnDto,
  BoardDataDto,
  BoardSummaryDto,
  CardDetailDto,
  CardDto,
  ChecklistItemDto,
  LabelDto,
} from '@shared/schemas/kanban';
import type { AuditService } from '@services/auditService';

interface RawCardRow {
  id: string;
  board_id: string;
  column_id: string;
  client_id: string | null;
  client_name: string | null;
  case_id: string | null;
  case_code: string | null;
  process_id: string | null;
  legal_area_id: string | null;
  legal_area_name: string | null;
  legal_area_color: string | null;
  title: string;
  description: string;
  priority: 'low' | 'medium' | 'high' | 'urgent';
  position: number;
  start_date: string | null;
  due_date: string | null;
  involved_value_cents: number;
  next_action: string;
  stage_entered_at: string;
  is_archived: number;
  created_at: string;
  updated_at: string;
}

export class KanbanService {
  private readonly audit: AuditService;

  public constructor(audit: AuditService) {
    this.audit = audit;
  }

  public listBoards(sqlite: Database.Database): BoardSummaryDto[] {
    const rows = sqlite
      .prepare(
        `SELECT b.id, b.legal_area_id, la.name AS legal_area_name, b.name, b.description, b.is_default,
                (SELECT COUNT(*) FROM cards c WHERE c.board_id = b.id AND c.deleted_at IS NULL AND c.is_archived = 0) AS cards_count
         FROM boards b
         LEFT JOIN legal_areas la ON la.id = b.legal_area_id
         WHERE b.deleted_at IS NULL
         ORDER BY b.is_default DESC, b.name ASC`,
      )
      .all() as Array<{
      id: string;
      legal_area_id: string | null;
      legal_area_name: string | null;
      name: string;
      description: string;
      is_default: number;
      cards_count: number;
    }>;

    return rows.map((r) => ({
      id: r.id,
      legalAreaId: r.legal_area_id,
      legalAreaName: r.legal_area_name,
      name: r.name,
      description: r.description,
      isDefault: r.is_default === 1,
      cardsCount: r.cards_count,
    }));
  }

  public createBoard(
    sqlite: Database.Database,
    userId: string,
    input: {
      name: string;
      description: string;
      legalAreaId: string | null;
      useDefaultStages: boolean;
    },
  ): BoardSummaryDto {
    const id = crypto.randomUUID();
    const now = new Date().toISOString();

    const tx = sqlite.transaction(() => {
      sqlite
        .prepare(
          `INSERT INTO boards (id, legal_area_id, name, description, is_default, created_at, updated_at)
           VALUES (?, ?, ?, ?, 0, ?, ?)`,
        )
        .run(id, input.legalAreaId, input.name, input.description, now, now);

      const stages = input.useDefaultStages
        ? DEFAULT_KANBAN_STAGES
        : [
            { stageKey: 'todo', name: 'A fazer', colorHex: '#2563EB' },
            { stageKey: 'doing', name: 'Em andamento', colorHex: '#D97706' },
            { stageKey: 'done', name: 'Concluído', colorHex: '#168B76' },
          ];

      const insertCol = sqlite.prepare(
        `INSERT INTO board_columns (id, board_id, name, stage_key, position, color_hex, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      );
      stages.forEach((s, idx) => {
        insertCol.run(crypto.randomUUID(), id, s.name, s.stageKey, idx, s.colorHex, now);
      });

      const insertLbl = sqlite.prepare(
        `INSERT INTO labels (id, board_id, name, color_hex, created_at) VALUES (?, ?, ?, ?, ?)`,
      );
      for (const lbl of DEFAULT_KANBAN_LABELS) {
        insertLbl.run(crypto.randomUUID(), id, lbl.name, lbl.colorHex, now);
      }

      this.audit.append(sqlite, {
        userId,
        action: 'kanban.board_created',
        entityType: 'boards',
        entityId: id,
        summary: { name: input.name, legalAreaId: input.legalAreaId },
      });
    });

    tx();
    const created = this.listBoards(sqlite).find((b) => b.id === id);
    if (!created) throw new AppError('INTERNAL_ERROR', 'Falha ao carregar quadro criado.');
    return created;
  }

  public getBoardData(
    sqlite: Database.Database,
    boardId: string,
    includeArchived = false,
  ): BoardDataDto {
    const board = this.listBoards(sqlite).find((b) => b.id === boardId);
    if (!board) {
      throw new AppError('NOT_FOUND', 'Quadro Kanban não encontrado.');
    }

    const colRows = sqlite
      .prepare(
        `SELECT id, board_id, name, stage_key, position, wip_limit, color_hex
         FROM board_columns
         WHERE board_id = ?
         ORDER BY position ASC`,
      )
      .all(boardId) as Array<{
      id: string;
      board_id: string;
      name: string;
      stage_key: string;
      position: number;
      wip_limit: number | null;
      color_hex: string;
    }>;

    const columns: BoardColumnDto[] = colRows.map((c) => ({
      id: c.id,
      boardId: c.board_id,
      name: c.name,
      stageKey: c.stage_key,
      position: c.position,
      wipLimit: c.wip_limit,
      colorHex: c.color_hex,
    }));

    const labelRows = sqlite
      .prepare('SELECT id, board_id, name, color_hex FROM labels WHERE board_id = ? ORDER BY name ASC')
      .all(boardId) as Array<{
      id: string;
      board_id: string | null;
      name: string;
      color_hex: string;
    }>;
    const labels: LabelDto[] = labelRows.map((l) => ({
      id: l.id,
      boardId: l.board_id,
      name: l.name,
      colorHex: l.color_hex,
    }));

    const cardRows = sqlite
      .prepare(
        `SELECT c.*, cl.full_name AS client_name, lc.case_code,
                la.name AS legal_area_name, la.color_hex AS legal_area_color
         FROM cards c
         LEFT JOIN clients cl ON cl.id = c.client_id
         LEFT JOIN legal_cases lc ON lc.id = c.case_id
         LEFT JOIN legal_areas la ON la.id = c.legal_area_id
         WHERE c.board_id = ? AND c.deleted_at IS NULL
           AND (? = 1 OR c.is_archived = 0)
         ORDER BY c.position ASC, c.created_at ASC`,
      )
      .all(boardId, includeArchived ? 1 : 0) as RawCardRow[];

    const cardLabelsMap = this.loadCardLabelsMap(sqlite, boardId);
    const checklistStatsMap = this.loadChecklistStatsMap(sqlite);
    const commentsCountMap = this.loadCommentsCountMap(sqlite);

    const cards: CardDto[] = cardRows.map((r) => {
      const checkStats = checklistStatsMap.get(r.id) ?? { total: 0, done: 0 };
      return this.mapCardRow(
        r,
        cardLabelsMap.get(r.id) ?? [],
        checkStats.total,
        checkStats.done,
        commentsCountMap.get(r.id) ?? 0,
      );
    });

    return { board, columns, cards, labels };
  }

  public createColumn(
    sqlite: Database.Database,
    userId: string,
    input: { boardId: string; name: string; colorHex: string },
  ): BoardColumnDto {
    const board = sqlite
      .prepare('SELECT id FROM boards WHERE id = ? AND deleted_at IS NULL')
      .get(input.boardId) as { id: string } | undefined;
    if (!board) throw new AppError('NOT_FOUND', 'Quadro não encontrado.');

    const maxPos = sqlite
      .prepare('SELECT COALESCE(MAX(position), -1) AS max_pos FROM board_columns WHERE board_id = ?')
      .get(input.boardId) as { max_pos: number };

    const id = crypto.randomUUID();
    const stageKey =
      input.name
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_|_$/g, '') || `stage_${Date.now()}`;

    sqlite
      .prepare(
        `INSERT INTO board_columns (id, board_id, name, stage_key, position, color_hex, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        id,
        input.boardId,
        input.name,
        stageKey,
        maxPos.max_pos + 1,
        input.colorHex,
        new Date().toISOString(),
      );

    this.audit.append(sqlite, {
      userId,
      action: 'kanban.column_created',
      entityType: 'board_columns',
      entityId: id,
      summary: { boardId: input.boardId, name: input.name },
    });

    return {
      id,
      boardId: input.boardId,
      name: input.name,
      stageKey,
      position: maxPos.max_pos + 1,
      wipLimit: null,
      colorHex: input.colorHex,
    };
  }

  public createCard(
    sqlite: Database.Database,
    userId: string,
    input: {
      boardId: string;
      columnId: string;
      clientId: string | null;
      caseId: string | null;
      processId: string | null;
      legalAreaId: string | null;
      title: string;
      description: string;
      priority: 'low' | 'medium' | 'high' | 'urgent';
      startDate: string | null;
      dueDate: string | null;
      involvedValueCents: number;
      nextAction: string;
    },
  ): CardDetailDto {
    const col = sqlite
      .prepare('SELECT id, board_id FROM board_columns WHERE id = ? AND board_id = ?')
      .get(input.columnId, input.boardId) as { id: string; board_id: string } | undefined;
    if (!col) throw new AppError('NOT_FOUND', 'Coluna de destino não encontrada neste quadro.');

    const maxPos = sqlite
      .prepare(
        'SELECT COALESCE(MAX(position), -1) AS max_pos FROM cards WHERE column_id = ? AND deleted_at IS NULL',
      )
      .get(input.columnId) as { max_pos: number };

    const id = crypto.randomUUID();
    const now = new Date().toISOString();

    sqlite
      .prepare(
        `INSERT INTO cards (
          id, board_id, column_id, client_id, case_id, process_id, legal_area_id, responsible_user_id,
          title, description, priority, position, start_date, due_date, involved_value_cents,
          next_action, stage_entered_at, is_archived, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
      )
      .run(
        id,
        input.boardId,
        input.columnId,
        input.clientId,
        input.caseId,
        input.processId,
        input.legalAreaId,
        userId,
        input.title,
        input.description,
        input.priority,
        maxPos.max_pos + 1,
        input.startDate,
        input.dueDate,
        input.involvedValueCents,
        input.nextAction,
        now,
        now,
        now,
      );

    this.audit.append(sqlite, {
      userId,
      action: 'kanban.card_created',
      entityType: 'cards',
      entityId: id,
      summary: { boardId: input.boardId, columnId: input.columnId },
    });

    return this.getCardDetail(sqlite, id);
  }

  public getCardDetail(sqlite: Database.Database, cardId: string): CardDetailDto {
    const r = sqlite
      .prepare(
        `SELECT c.*, cl.full_name AS client_name, lc.case_code,
                la.name AS legal_area_name, la.color_hex AS legal_area_color
         FROM cards c
         LEFT JOIN clients cl ON cl.id = c.client_id
         LEFT JOIN legal_cases lc ON lc.id = c.case_id
         LEFT JOIN legal_areas la ON la.id = c.legal_area_id
         WHERE c.id = ? AND c.deleted_at IS NULL`,
      )
      .get(cardId) as RawCardRow | undefined;

    if (!r) throw new AppError('NOT_FOUND', 'Cartão não encontrado.');

    const labels = sqlite
      .prepare(
        `SELECT l.id, l.board_id, l.name, l.color_hex
         FROM card_labels cl
         JOIN labels l ON l.id = cl.label_id
         WHERE cl.card_id = ?
         ORDER BY l.name ASC`,
      )
      .all(cardId) as Array<{
      id: string;
      board_id: string | null;
      name: string;
      color_hex: string;
    }>;

    const checklistRows = sqlite
      .prepare(
        `SELECT id, task_id, card_id, title, is_done, position, completed_at
         FROM task_checklists
         WHERE card_id = ?
         ORDER BY position ASC, rowid ASC`,
      )
      .all(cardId) as Array<{
      id: string;
      task_id: string | null;
      card_id: string | null;
      title: string;
      is_done: number;
      position: number;
      completed_at: string | null;
    }>;

    const commentRows = sqlite
      .prepare(
        `SELECT cc.id, cc.card_id, COALESCE(u.full_name, 'Sistema') AS user_name, cc.content, cc.created_at
         FROM card_comments cc
         LEFT JOIN users u ON u.id = cc.user_id
         WHERE cc.card_id = ?
         ORDER BY cc.created_at DESC`,
      )
      .all(cardId) as Array<{
      id: string;
      card_id: string;
      user_name: string;
      content: string;
      created_at: string;
    }>;

    const checklist: ChecklistItemDto[] = checklistRows.map((ch) => ({
      id: ch.id,
      taskId: ch.task_id,
      cardId: ch.card_id,
      title: ch.title,
      isDone: ch.is_done === 1,
      position: ch.position,
      completedAt: ch.completed_at,
    }));

    const mappedBase = this.mapCardRow(
      r,
      labels.map((l) => ({
        id: l.id,
        boardId: l.board_id,
        name: l.name,
        colorHex: l.color_hex,
      })),
      checklist.length,
      checklist.filter((c) => c.isDone).length,
      commentRows.length,
    );

    return {
      ...mappedBase,
      checklist,
      comments: commentRows.map((cm) => ({
        id: cm.id,
        cardId: cm.card_id,
        userName: cm.user_name,
        content: cm.content,
        createdAt: cm.created_at,
      })),
    };
  }

  public updateCard(
    sqlite: Database.Database,
    userId: string,
    input: {
      id: string;
      columnId: string;
      clientId: string | null;
      caseId: string | null;
      processId: string | null;
      legalAreaId: string | null;
      title: string;
      description: string;
      priority: 'low' | 'medium' | 'high' | 'urgent';
      startDate: string | null;
      dueDate: string | null;
      involvedValueCents: number;
      nextAction: string;
      isArchived: boolean;
    },
  ): CardDetailDto {
    const existing = sqlite
      .prepare('SELECT id, column_id FROM cards WHERE id = ? AND deleted_at IS NULL')
      .get(input.id) as { id: string; column_id: string } | undefined;
    if (!existing) throw new AppError('NOT_FOUND', 'Cartão não encontrado.');

    const now = new Date().toISOString();
    const changedColumn = existing.column_id !== input.columnId;

    sqlite
      .prepare(
        `UPDATE cards
         SET column_id = ?, client_id = ?, case_id = ?, process_id = ?, legal_area_id = ?,
             title = ?, description = ?, priority = ?, start_date = ?, due_date = ?,
             involved_value_cents = ?, next_action = ?, is_archived = ?,
             stage_entered_at = CASE WHEN ? = 1 THEN ? ELSE stage_entered_at END,
             updated_at = ?
         WHERE id = ?`,
      )
      .run(
        input.columnId,
        input.clientId,
        input.caseId,
        input.processId,
        input.legalAreaId,
        input.title,
        input.description,
        input.priority,
        input.startDate,
        input.dueDate,
        input.involvedValueCents,
        input.nextAction,
        input.isArchived ? 1 : 0,
        changedColumn ? 1 : 0,
        now,
        now,
        input.id,
      );

    this.audit.append(sqlite, {
      userId,
      action: 'kanban.card_updated',
      entityType: 'cards',
      entityId: input.id,
      summary: { isArchived: input.isArchived, changedColumn },
    });

    return this.getCardDetail(sqlite, input.id);
  }

  public moveCard(
    sqlite: Database.Database,
    userId: string,
    input: { cardId: string; targetColumnId: string; targetPosition: number },
  ): CardDto {
    const card = sqlite
      .prepare('SELECT id, board_id, column_id, case_id FROM cards WHERE id = ? AND deleted_at IS NULL')
      .get(input.cardId) as {
      id: string;
      board_id: string;
      column_id: string;
      case_id: string | null;
    } | undefined;
    if (!card) throw new AppError('NOT_FOUND', 'Cartão não encontrado.');

    const targetCol = sqlite
      .prepare('SELECT id, stage_key FROM board_columns WHERE id = ? AND board_id = ?')
      .get(input.targetColumnId, card.board_id) as { id: string; stage_key: string } | undefined;
    if (!targetCol) throw new AppError('NOT_FOUND', 'Coluna de destino inválida.');

    const now = new Date().toISOString();
    const changedColumn = card.column_id !== input.targetColumnId;

    const tx = sqlite.transaction(() => {
      const targetCards = sqlite
        .prepare(
          `SELECT id FROM cards
           WHERE column_id = ? AND id != ? AND deleted_at IS NULL AND is_archived = 0
           ORDER BY position ASC, created_at ASC`,
        )
        .all(input.targetColumnId, input.cardId) as Array<{ id: string }>;

      const clampedPos = Math.max(0, Math.min(input.targetPosition, targetCards.length));
      targetCards.splice(clampedPos, 0, { id: input.cardId });

      const updatePos = sqlite.prepare('UPDATE cards SET position = ? WHERE id = ?');
      targetCards.forEach((c, idx) => {
        updatePos.run(idx, c.id);
      });

      sqlite
        .prepare(
          `UPDATE cards
           SET column_id = ?,
               stage_entered_at = CASE WHEN ? = 1 THEN ? ELSE stage_entered_at END,
               updated_at = ?
           WHERE id = ?`,
        )
        .run(input.targetColumnId, changedColumn ? 1 : 0, now, now, input.cardId);

      if (changedColumn && card.case_id) {
        sqlite
          .prepare('UPDATE legal_cases SET stage = ?, updated_at = ? WHERE id = ?')
          .run(targetCol.stage_key, now, card.case_id);
      }

      if (changedColumn) {
        this.audit.append(sqlite, {
          userId,
          action: 'kanban.card_moved',
          entityType: 'cards',
          entityId: input.cardId,
          summary: {
            fromColumnId: card.column_id,
            toColumnId: input.targetColumnId,
            stageKey: targetCol.stage_key,
          },
        });
      }
    });

    tx();
    return this.getCardDetail(sqlite, input.cardId);
  }

  public duplicateCard(
    sqlite: Database.Database,
    userId: string,
    cardId: string,
  ): CardDetailDto {
    const src = this.getCardDetail(sqlite, cardId);
    const id = crypto.randomUUID();
    const now = new Date().toISOString();

    const tx = sqlite.transaction(() => {
      const maxPos = sqlite
        .prepare(
          'SELECT COALESCE(MAX(position), -1) AS max_pos FROM cards WHERE column_id = ? AND deleted_at IS NULL',
        )
        .get(src.columnId) as { max_pos: number };

      sqlite
        .prepare(
          `INSERT INTO cards (
            id, board_id, column_id, client_id, case_id, process_id, legal_area_id, responsible_user_id,
            title, description, priority, position, start_date, due_date, involved_value_cents,
            next_action, stage_entered_at, is_archived, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
        )
        .run(
          id,
          src.boardId,
          src.columnId,
          src.clientId,
          src.caseId,
          src.processId,
          src.legalAreaId,
          userId,
          `${src.title} (Cópia)`,
          src.description,
          src.priority,
          maxPos.max_pos + 1,
          src.startDate,
          src.dueDate,
          src.involvedValueCents,
          src.nextAction,
          now,
          now,
          now,
        );

      const insLabel = sqlite.prepare('INSERT INTO card_labels (card_id, label_id) VALUES (?, ?)');
      for (const lbl of src.labels) {
        insLabel.run(id, lbl.id);
      }

      const insCheck = sqlite.prepare(
        `INSERT INTO task_checklists (id, task_id, card_id, title, is_done, position, completed_at)
         VALUES (?, NULL, ?, ?, ?, ?, ?)`,
      );
      src.checklist.forEach((ch, idx) => {
        insCheck.run(crypto.randomUUID(), id, ch.title, ch.isDone ? 1 : 0, idx, ch.completedAt);
      });

      this.audit.append(sqlite, {
        userId,
        action: 'kanban.card_duplicated',
        entityType: 'cards',
        entityId: id,
        summary: { sourceCardId: cardId },
      });
    });

    tx();
    return this.getCardDetail(sqlite, id);
  }

  public toggleCardLabel(
    sqlite: Database.Database,
    cardId: string,
    labelId: string,
  ): CardDetailDto {
    const existing = sqlite
      .prepare('SELECT 1 FROM card_labels WHERE card_id = ? AND label_id = ?')
      .get(cardId, labelId);
    if (existing) {
      sqlite
        .prepare('DELETE FROM card_labels WHERE card_id = ? AND label_id = ?')
        .run(cardId, labelId);
    } else {
      sqlite
        .prepare('INSERT INTO card_labels (card_id, label_id) VALUES (?, ?)')
        .run(cardId, labelId);
    }
    return this.getCardDetail(sqlite, cardId);
  }

  public createLabel(
    sqlite: Database.Database,
    input: { boardId: string; name: string; colorHex: string },
  ): LabelDto {
    const id = crypto.randomUUID();
    sqlite
      .prepare('INSERT INTO labels (id, board_id, name, color_hex, created_at) VALUES (?, ?, ?, ?, ?)')
      .run(id, input.boardId, input.name, input.colorHex, new Date().toISOString());
    return { id, boardId: input.boardId, name: input.name, colorHex: input.colorHex };
  }

  public addComment(
    sqlite: Database.Database,
    userId: string,
    input: { cardId: string; content: string },
  ): CardDetailDto {
    const now = new Date().toISOString();
    sqlite
      .prepare(
        `INSERT INTO card_comments (id, card_id, user_id, content, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .run(crypto.randomUUID(), input.cardId, userId, input.content, now, now);
    return this.getCardDetail(sqlite, input.cardId);
  }

  public addCardChecklistItem(
    sqlite: Database.Database,
    cardId: string,
    title: string,
  ): CardDetailDto {
    const maxPos = sqlite
      .prepare('SELECT COALESCE(MAX(position), -1) AS max_pos FROM task_checklists WHERE card_id = ?')
      .get(cardId) as { max_pos: number };
    sqlite
      .prepare(
        `INSERT INTO task_checklists (id, task_id, card_id, title, is_done, position)
         VALUES (?, NULL, ?, ?, 0, ?)`,
      )
      .run(crypto.randomUUID(), cardId, title, maxPos.max_pos + 1);
    return this.getCardDetail(sqlite, cardId);
  }

  public toggleChecklistItem(sqlite: Database.Database, itemId: string): boolean {
    const row = sqlite
      .prepare('SELECT id, is_done FROM task_checklists WHERE id = ?')
      .get(itemId) as { id: string; is_done: number } | undefined;
    if (!row) throw new AppError('NOT_FOUND', 'Item de checklist não encontrado.');

    const nextDone = row.is_done === 1 ? 0 : 1;
    sqlite
      .prepare('UPDATE task_checklists SET is_done = ?, completed_at = ? WHERE id = ?')
      .run(nextDone, nextDone === 1 ? new Date().toISOString() : null, itemId);
    return nextDone === 1;
  }

  private loadCardLabelsMap(sqlite: Database.Database, boardId: string): Map<string, LabelDto[]> {
    const rows = sqlite
      .prepare(
        `SELECT cl.card_id, l.id, l.board_id, l.name, l.color_hex
         FROM card_labels cl
         JOIN labels l ON l.id = cl.label_id
         JOIN cards c ON c.id = cl.card_id
         WHERE c.board_id = ?`,
      )
      .all(boardId) as Array<{
      card_id: string;
      id: string;
      board_id: string | null;
      name: string;
      color_hex: string;
    }>;

    const map = new Map<string, LabelDto[]>();
    for (const r of rows) {
      const list = map.get(r.card_id) ?? [];
      list.push({ id: r.id, boardId: r.board_id, name: r.name, colorHex: r.color_hex });
      map.set(r.card_id, list);
    }
    return map;
  }

  private loadChecklistStatsMap(
    sqlite: Database.Database,
  ): Map<string, { total: number; done: number }> {
    const rows = sqlite
      .prepare(
        `SELECT card_id, COUNT(*) AS total, SUM(CASE WHEN is_done = 1 THEN 1 ELSE 0 END) AS done
         FROM task_checklists
         WHERE card_id IS NOT NULL
         GROUP BY card_id`,
      )
      .all() as Array<{ card_id: string; total: number; done: number }>;

    return new Map(rows.map((r) => [r.card_id, { total: r.total, done: r.done ?? 0 }]));
  }

  private loadCommentsCountMap(sqlite: Database.Database): Map<string, number> {
    const rows = sqlite
      .prepare('SELECT card_id, COUNT(*) AS total FROM card_comments GROUP BY card_id')
      .all() as Array<{ card_id: string; total: number }>;
    return new Map(rows.map((r) => [r.card_id, r.total]));
  }

  private mapCardRow(
    r: RawCardRow,
    labels: LabelDto[],
    checklistTotal: number,
    checklistDone: number,
    commentsCount: number,
  ): CardDto {
    return {
      id: r.id,
      boardId: r.board_id,
      columnId: r.column_id,
      clientId: r.client_id,
      clientName: r.client_name,
      caseId: r.case_id,
      caseCode: r.case_code,
      processId: r.process_id,
      legalAreaId: r.legal_area_id,
      legalAreaName: r.legal_area_name,
      legalAreaColor: r.legal_area_color,
      title: r.title,
      description: r.description,
      priority: r.priority,
      position: r.position,
      startDate: r.start_date,
      dueDate: r.due_date,
      involvedValueCents: r.involved_value_cents,
      nextAction: r.next_action,
      stageEnteredAt: r.stage_entered_at,
      isArchived: r.is_archived === 1,
      labels,
      checklistTotal,
      checklistDone,
      commentsCount,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    };
  }
}
