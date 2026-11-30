import type { IpcResponse } from '@shared/schemas/ipc';

export class UiIpcError extends Error {
  public readonly code: string;

  public constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

export async function unwrapIpc<T>(promise: Promise<IpcResponse<T>>): Promise<T> {
  const response = await promise;
  if (!response.ok) {
    throw new UiIpcError(response.error.code, response.error.message);
  }
  return response.data;
}
