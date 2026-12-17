import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Um D1 mínimo sobre SQLite de verdade (node:sqlite), para testar regras que
 * dependem da ordem das escritas. `batch` é uma transação, como no D1.
 */

// eslint-disable-next-line @typescript-eslint/no-var-requires
const { DatabaseSync } = createRequire(import.meta.url)("node:sqlite");

export function openSqlite(): any {
  return new DatabaseSync(":memory:");
}

export function d1(sqlite: any): D1Database {
  const stmt = (sql: string, params: unknown[] = []) => ({
    bind: (...values: unknown[]) => stmt(sql, values),
    first: async () => sqlite.prepare(sql).get(...params) ?? null,
    all: async () => ({ results: sqlite.prepare(sql).all(...params) }),
    run: async () => ({ meta: { changes: Number(sqlite.prepare(sql).run(...params).changes) } }),
    _exec: () => ({ meta: { changes: Number(sqlite.prepare(sql).run(...params).changes) } }),
  });
  return {
    prepare: (sql: string) => stmt(sql),
    batch: async (stmts: any[]) => {
      sqlite.exec("BEGIN");
      try {
        const out = stmts.map(s => s._exec());
        sqlite.exec("COMMIT");
        return out;
      } catch (error) {
        sqlite.exec("ROLLBACK");
        throw error;
      }
    },
  } as unknown as D1Database;
}

/** Só a parte da Loja da migration 042 (a do mapa precisa da tabela users). */
export function lojaSchema(): string {
  const sql = readFileSync(join(__dirname, "../../../migrations/042_shop_and_pilgrim_map.sql"), "utf8");
  return sql.slice(0, sql.indexOf("-- MAPA /peregrinos"));
}
