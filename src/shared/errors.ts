export type AppErrorCode =
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'VALIDATION_ERROR'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'SECURITY_ERROR'
  | 'INTERNAL_ERROR';

/**
 * Erro padronizado de aplicação que nunca expõe stack traces ao Renderer.
 */
export class AppError extends Error {
  public readonly code: AppErrorCode;
  public readonly details?: Record<string, unknown>;

  public constructor(
    code: AppErrorCode,
    message: string,
    details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = 'AppError';
    this.code = code;
    this.details = details;
  }
}

export interface SerializedAppError {
  code: AppErrorCode;
  message: string;
}

export function serializeAppError(err: unknown): SerializedAppError {
  if (err instanceof AppError) {
    return {
      code: err.code,
      message: err.message,
    };
  }

  return {
    code: 'INTERNAL_ERROR',
    message: 'Ocorreu um erro interno inesperado. Verifique os registros técnicos.',
  };
}
