import type Database from 'better-sqlite3-multiple-ciphers';
import { isRememberableReviewToken } from '@shared/templates/reviewFields';

const MAX_ENTRIES = 60;
const MAX_VALUE = 500;

/**
 * Memória de campos do modal "Revisar e Gerar" (1.5.0).
 *
 * Isolamento estrito por ESCOPO EXATO (cliente + processo):
 * - Um valor só é sugerido de volta no mesmo cliente e no mesmo processo em que foi digitado
 *   (documento sem processo = escopo do cliente sem processo; sem cliente = escopo geral sem cliente).
 * - Não há herança entre escopos: nada de um cliente aparece para outro, nada de um processo aparece
 *   em outro processo do mesmo cliente, e o escopo geral não é oferecido a clientes.
 * - Campos `processo.*` só são lembrados quando há processo vinculado.
 * - Nunca guarda CPF/CNPJ/RG nem datas (ver `isRememberableReviewToken`).
 * - Os valores são apenas SUGESTÕES no modal: nada é preenchido sem um clique do usuário.
 * - Dados ficam no banco SQLCipher e entram no backup junto com o restante do banco.
 */
export class ReviewMemoryService {
  public get(sqlite: Database.Database, clientId: string | null, processId: string | null): Record<string, string> {
    const rows = sqlite
      .prepare(
        `SELECT token, value FROM review_field_memory
         WHERE client_id = ? AND process_id = ? ORDER BY updated_at ASC`,
      )
      .all(clientId ?? '', processId ?? '') as Array<{ token: string; value: string }>;
    const out: Record<string, string> = {};
    for (const r of rows) {
      if (!isRememberableReviewToken(r.token)) continue;
      if (r.token.startsWith('processo.') && !processId) continue;
      out[r.token] = r.value;
    }
    return out;
  }

  public remember(
    sqlite: Database.Database,
    clientId: string | null,
    processId: string | null,
    values: Record<string, string>,
  ): number {
    const entries = Object.entries(values)
      .map(([token, value]) => [token.trim(), value.trim()] as const)
      .filter(([token, value]) => token.length > 0 && token.length <= 120 && value.length > 0 && value.length <= MAX_VALUE)
      .filter(([token]) => isRememberableReviewToken(token))
      .filter(([token]) => !(token.startsWith('processo.') && !processId))
      .slice(0, MAX_ENTRIES);
    if (entries.length === 0) return 0;
    const now = new Date().toISOString();
    const stmt = sqlite.prepare(
      `INSERT INTO review_field_memory (client_id, process_id, token, value, use_count, updated_at) VALUES (?, ?, ?, ?, 1, ?)
       ON CONFLICT(client_id, process_id, token) DO UPDATE SET
         use_count = CASE WHEN review_field_memory.value = excluded.value THEN review_field_memory.use_count + 1 ELSE 1 END,
         value = excluded.value, updated_at = excluded.updated_at`,
    );
    sqlite.transaction(() => {
      for (const [token, value] of entries) stmt.run(clientId ?? '', processId ?? '', token, value, now);
    })();
    return entries.length;
  }

  public forget(sqlite: Database.Database, clientId: string | null, processId: string | null): number {
    return sqlite
      .prepare('DELETE FROM review_field_memory WHERE client_id = ? AND process_id = ?')
      .run(clientId ?? '', processId ?? '').changes;
  }
}
