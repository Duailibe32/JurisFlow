import crypto from 'node:crypto';
import type Database from 'better-sqlite3-multiple-ciphers';
import { AppError } from '@shared/errors';
import type { ChecklistItemDto, TaskDto } from '@shared/schemas/kanban';
import type { AuditService } from '@services/auditService';

interface RawTaskRow {
  id: string;
  client_id: string | null;
  client_name: string | null;
  case_id: string | null;
  case_code: string | null;
  process_id: string | null;
  card_id: string | null;
  title: string;
  description: string;
  priority: 'low' | 'medium' | 'high' | 'urgent';
  status: 'todo' | 'doing' | 'waiting' | 'done' | 'canceled';
  due_at: string | null;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
}

export class TasksService {
  private readonly audit: AuditService;

  public constructor(audit: AuditService) {
    this.audit = audit;
  }

  public list(
    sqlite: Database.Database,
    filters: { status?: string; clientId?: string; caseId?: string; search?: string } = {},
  ): TaskDto[] {
    const rows = sqlite
      .prepare(
        `SELECT t.*, c.full_name AS client_name, lc.case_code
         FROM tasks t
         LEFT JOIN clients c ON c.id = t.client_id
         LEFT JOIN legal_cases lc ON lc.id = t.case_id
         WHERE t.deleted_at IS NULL
         ORDER BY
           CASE WHEN t.status = 'done' OR t.status = 'canceled' THEN 1 ELSE 0 END ASC,
           COALESCE(t.due_at, '9999-12-31') ASC,
           t.created_at DESC`,
      )
      .all() as RawTaskRow[];

    const checkMap = this.loadChecklistsMap(sqlite);
    const searchLower = filters.search?.trim().toLowerCase() ?? '';

    const results: TaskDto[] = [];
    for (const r of rows) {
      if (filters.status && filters.status !== 'all' && r.status !== filters.status) continue;
      if (filters.clientId && r.client_id !== filters.clientId) continue;
      if (filters.caseId && r.case_id !== filters.caseId) continue;
      if (searchLower) {
        const hit =
          r.title.toLowerCase().includes(searchLower) ||
          (r.client_name?.toLowerCase().includes(searchLower) ?? false) ||
          (r.case_code?.toLowerCase().includes(searchLower) ?? false);
        if (!hit) continue;
      }

      results.push({
        id: r.id,
        clientId: r.client_id,
        clientName: r.client_name,
        caseId: r.case_id,
        caseCode: r.case_code,
        processId: r.process_id,
        cardId: r.card_id,
        title: r.title,
        description: r.description,
        priority: r.priority,
        status: r.status,
        dueAt: r.due_at,
        completedAt: r.completed_at,
        checklist: checkMap.get(r.id) ?? [],
        createdAt: r.created_at,
        updatedAt: r.updated_at,
      });
    }

    return results;
  }

  public create(
    sqlite: Database.Database,
    userId: string,
    input: {
      clientId: string | null;
      caseId: string | null;
      processId: string | null;
      cardId: string | null;
      title: string;
      description: string;
      priority: 'low' | 'medium' | 'high' | 'urgent';
      status: 'todo' | 'doing' | 'waiting' | 'done' | 'canceled';
      dueAt: string | null;
    },
  ): TaskDto {
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const completedAt = input.status === 'done' ? now : null;

    sqlite
      .prepare(
        `INSERT INTO tasks (
          id, client_id, case_id, process_id, card_id, assigned_user_id,
          title, description, priority, status, due_at, completed_at, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        id,
        input.clientId,
        input.caseId,
        input.processId,
        input.cardId,
        userId,
        input.title,
        input.description,
        input.priority,
        input.status,
        input.dueAt,
        completedAt,
        now,
        now,
      );

    this.audit.append(sqlite, {
      userId,
      action: 'task.created',
      entityType: 'tasks',
      entityId: id,
      summary: { priority: input.priority, status: input.status },
    });

    const created = this.list(sqlite).find((t) => t.id === id);
    if (!created) throw new AppError('INTERNAL_ERROR', 'Falha ao carregar tarefa criada.');
    return created;
  }

  public updateStatus(
    sqlite: Database.Database,
    userId: string,
    id: string,
    status: 'todo' | 'doing' | 'waiting' | 'done' | 'canceled',
  ): TaskDto {
    const row = sqlite
      .prepare('SELECT id FROM tasks WHERE id = ? AND deleted_at IS NULL')
      .get(id) as { id: string } | undefined;
    if (!row) throw new AppError('NOT_FOUND', 'Tarefa não encontrada.');

    const now = new Date().toISOString();
    sqlite
      .prepare('UPDATE tasks SET status = ?, completed_at = ?, updated_at = ? WHERE id = ?')
      .run(status, status === 'done' ? now : null, now, id);

    this.audit.append(sqlite, {
      userId,
      action: status === 'done' ? 'task.completed' : 'task.status_updated',
      entityType: 'tasks',
      entityId: id,
      summary: { status },
    });

    const updated = this.list(sqlite).find((t) => t.id === id);
    if (!updated) throw new AppError('NOT_FOUND', 'Tarefa não encontrada.');
    return updated;
  }

  public addChecklistItem(
    sqlite: Database.Database,
    taskId: string,
    title: string,
  ): TaskDto {
    const maxPos = sqlite
      .prepare('SELECT COALESCE(MAX(position), -1) AS max_pos FROM task_checklists WHERE task_id = ?')
      .get(taskId) as { max_pos: number };
    sqlite
      .prepare(
        `INSERT INTO task_checklists (id, task_id, card_id, title, is_done, position)
         VALUES (?, ?, NULL, ?, 0, ?)`,
      )
      .run(crypto.randomUUID(), taskId, title, maxPos.max_pos + 1);

    const updated = this.list(sqlite).find((t) => t.id === taskId);
    if (!updated) throw new AppError('NOT_FOUND', 'Tarefa não encontrada.');
    return updated;
  }

  public deleteTask(sqlite: Database.Database, userId: string, id: string): void {
    const now = new Date().toISOString();
    sqlite.prepare('UPDATE tasks SET deleted_at = ?, updated_at = ? WHERE id = ?').run(now, now, id);
    this.audit.append(sqlite, {
      userId,
      action: 'task.deleted',
      entityType: 'tasks',
      entityId: id,
      summary: { softDelete: true },
    });
  }

  private loadChecklistsMap(sqlite: Database.Database): Map<string, ChecklistItemDto[]> {
    const rows = sqlite
      .prepare(
        `SELECT id, task_id, card_id, title, is_done, position, completed_at
         FROM task_checklists
         WHERE task_id IS NOT NULL
         ORDER BY position ASC`,
      )
      .all() as Array<{
      id: string;
      task_id: string | null;
      card_id: string | null;
      title: string;
      is_done: number;
      position: number;
      completed_at: string | null;
    }>;

    const map = new Map<string, ChecklistItemDto[]>();
    for (const r of rows) {
      if (!r.task_id) continue;
      const list = map.get(r.task_id) ?? [];
      list.push({
        id: r.id,
        taskId: r.task_id,
        cardId: r.card_id,
        title: r.title,
        isDone: r.is_done === 1,
        position: r.position,
        completedAt: r.completed_at,
      });
      map.set(r.task_id, list);
    }
    return map;
  }
}
