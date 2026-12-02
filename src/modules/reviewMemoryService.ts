import type Database from 'better-sqlite3-multiple-ciphers';
import { isRememberableReviewToken } from '@shared/templates/reviewFields';

const MAX_ENTRIES = 60;
const MAX_VALUE = 500;

/**
 * Memória de campos do modal "Revisar e Gerar" (1.5.0).
 *
 * - Guarda, por cliente ('' = geral), os últimos valores digitados em campos que não vêm do cadastro.
 * - Nunca guarda CPF/CNPJ/RG nem datas (ver `isRememberableReviewToken`).
 * - Os valores são apenas SUGESTÕES no modal: nada é preenchido sem um clique do usuário.
 * - Dados ficam no banco SQLCipher e entram no backup junto com o restante do banco.
 */
export class ReviewMemoryService {
  public get(sqlite: Database.Database, clientId: string | null): Record<string, string> {
    const rows = sqlite
      .prepare(
        `SELECT client_id, token, value FROM review_field_memory
         WHERE client_id IN ('', ?) ORDER BY CASE WHEN client_id = '' THEN 0 ELSE 1 END, updated_at ASC`,
      )
      .all(clientId ?? '') as Array<{ client_id: string; token: string; value: string }>;
    const out: Record<string, string> = {};
    // Valores do próprio cliente prevalecem sobre os gerais (vêm por último na ordenação).
    for (const r of rows) if (isRememberableReviewToken(r.token)) out[r.token] = r.value;
    return out;
  }

  public remember(sqlite: Database.Database, clientId: string | null, values: Record<string, string>): number {
    const entries = Object.entries(values)
      .map(([token, value]) => [token.trim(), value.trim()] as const)
      .filter(([token, value]) => token.length > 0 && token.length <= 120 && value.length > 0 && value.length <= MAX_VALUE)
      .filter(([token]) => isRememberableReviewToken(token))
      .slice(0, MAX_ENTRIES);
    if (entries.length === 0) return 0;
    const now = new Date().toISOString();
    const stmt = sqlite.prepare(
      `INSERT INTO review_field_memory (client_id, token, value, use_count, updated_at) VALUES (?, ?, ?, 1, ?)
       ON CONFLICT(client_id, token) DO UPDATE SET
         use_count = CASE WHEN review_field_memory.value = excluded.value THEN review_field_memory.use_count + 1 ELSE 1 END,
         value = excluded.value, updated_at = excluded.updated_at`,
    );
    sqlite.transaction(() => {
      for (const [token, value] of entries) stmt.run(clientId ?? '', token, value, now);
    })();
    return entries.length;
  }

  public forget(sqlite: Database.Database, clientId: string | null): number {
    return sqlite.prepare('DELETE FROM review_field_memory WHERE client_id = ?').run(clientId ?? '').changes;
  }
}
