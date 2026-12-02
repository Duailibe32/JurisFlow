import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3-multiple-ciphers';
import { BetterSQLiteSession } from 'drizzle-orm/better-sqlite3/session';
import {
  createTableRelationsHelpers,
  extractTablesRelationalConfig,
  type ExtractTablesWithRelations,
  type RelationalSchemaConfig,
} from 'drizzle-orm/relations';
import { BaseSQLiteDatabase } from 'drizzle-orm/sqlite-core/db';
import { SQLiteSyncDialect } from 'drizzle-orm/sqlite-core/dialect';
import { AppError } from '@shared/errors';
import * as schema from './schema';

type SchemaTables = ExtractTablesWithRelations<typeof schema>;

export type JurisFlowDb = BaseSQLiteDatabase<'sync', Database.RunResult, typeof schema, SchemaTables>;

export interface DatabaseConnection {
  sqlite: Database.Database;
  db: JurisFlowDb;
  dbFilePath: string;
  close: () => void;
}

function createDrizzleOverCipherClient(sqlite: Database.Database): JurisFlowDb {
  const dialect = new SQLiteSyncDialect();
  const tablesConfig = extractTablesRelationalConfig(schema, createTableRelationsHelpers);
  const schemaConfig: RelationalSchemaConfig<SchemaTables> = {
    fullSchema: schema,
    schema: tablesConfig.tables as unknown as SchemaTables,
    tableNamesMap: tablesConfig.tableNamesMap,
  };
  const session = new BetterSQLiteSession<typeof schema, SchemaTables>(
    sqlite as never,
    dialect,
    schemaConfig,
    {},
  );
  return new BaseSQLiteDatabase<'sync', Database.RunResult, typeof schema, SchemaTables>(
    'sync',
    dialect,
    session,
    schemaConfig,
  );
}

export function openEncryptedDatabase(
  dbFilePath: string,
  dek: Buffer,
): DatabaseConnection {
  if (dek.length !== 32) {
    throw new AppError('SECURITY_ERROR', 'Chave de banco de dados inválida.');
  }

  fs.mkdirSync(path.dirname(dbFilePath), { recursive: true });

  const sqlite = new Database(dbFilePath);
  try {
    const hexKey = dek.toString('hex');
    sqlite.pragma("cipher='sqlcipher'");
    if (sqlite.pragma('cipher', { simple: true }) !== 'sqlcipher') {
      throw new AppError('SECURITY_ERROR', 'SQLCipher indisponível nesta instalação.');
    }
    sqlite.pragma(`key="x'${hexKey}'"`);
    sqlite.pragma('cipher_memory_security = ON');
    sqlite.pragma('foreign_keys = ON');
    sqlite.pragma('journal_mode = WAL');
    sqlite.pragma('synchronous = NORMAL');
    sqlite.pragma('busy_timeout = 5000');
    sqlite.pragma('secure_delete = ON');
    sqlite.pragma('temp_store = MEMORY');

    // Validação imediata de leitura para confirmar chave correta em banco existente
    sqlite.prepare('SELECT count(*) AS total FROM sqlite_master').get();

    const db = createDrizzleOverCipherClient(sqlite);
    return {
      sqlite,
      db,
      dbFilePath,
      close: () => {
        if (sqlite.open) {
          try {
            sqlite.pragma('wal_checkpoint(TRUNCATE)');
          } catch {
            // fallback seguro ao fechar em modo leitura/erro
          }
          sqlite.close();
        }
      },
    };
  } catch {
    if (sqlite.open) {
      sqlite.close();
    }
    throw new AppError(
      'SECURITY_ERROR',
      'Não foi possível abrir o banco criptografado. Verifique a senha ou integridade do arquivo.',
    );
  }
}
