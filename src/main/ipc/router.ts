import type { z } from 'zod';
import { AppError, serializeAppError } from '@shared/errors';
import type { IpcResponse } from '@shared/schemas/ipc';
import { assertPermission, type PermissionCode } from '@security/rbac';
import type { SessionManager } from '@security/session';
import type { DatabaseConnection } from '@database/connection';

export interface SecureHandlerOptions<TSchema extends z.ZodTypeAny, TResult> {
  requireAuth: boolean;
  permission?: PermissionCode;
  schema: TSchema;
  handler: (ctx: {
    input: z.infer<TSchema>;
    session: SessionManager;
    conn: DatabaseConnection | null;
    userId: string | null;
  }) => Promise<TResult> | TResult;
}

export function defineSecureHandler<TSchema extends z.ZodTypeAny, TResult>(
  options: SecureHandlerOptions<TSchema, TResult>,
): SecureHandlerOptions<TSchema, TResult> {
  return options;
}

export async function executeSecureHandler<TSchema extends z.ZodTypeAny, TResult>(
  deps: {
    session: SessionManager;
    getConnection: () => DatabaseConnection | null;
  },
  options: SecureHandlerOptions<TSchema, TResult>,
  rawInput: unknown,
): Promise<IpcResponse<TResult>> {
  try {
    const user = deps.session.getUser();
    const conn = deps.getConnection();

    if (options.requireAuth) {
      if (!deps.session.isUnlocked() || !user || !conn) {
        throw new AppError('UNAUTHORIZED', 'Sessão bloqueada. Faça login para continuar.');
      }
      deps.session.touch();
      if (options.permission) {
        assertPermission(user.roleCode, options.permission);
      }
    }

    const parsed = options.schema.safeParse(rawInput);
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0]?.message ?? 'Dados de entrada inválidos.';
      throw new AppError('VALIDATION_ERROR', firstIssue);
    }

    const data = await options.handler({
      input: parsed.data,
      session: deps.session,
      conn,
      userId: user?.id ?? null,
    });

    if (options.requireAuth && (deps.session.getUser() !== user || deps.getConnection() !== conn)) {
      throw new AppError('UNAUTHORIZED', 'A sessão mudou durante a operação.');
    }
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error: serializeAppError(err),
    };
  }
}
