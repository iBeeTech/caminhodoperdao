import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";

import { ShopOrderRow, cancelPendingOrder, markShopOrderPaid } from "../../functions/_utils/shop";

/**
 * Estoque da Loja sob avisos repetidos e simultâneos (migration 042).
 *
 * Roda contra um SQLite de verdade (node:sqlite), com um adaptador mínimo no
 * formato do D1: `batch` é uma transação, como no D1. Um mock que só registra
 * chamadas não pegaria o problema, que mora justamente na ordem das escritas.
 */

// eslint-disable-next-line @typescript-eslint/no-var-requires
const { DatabaseSync } = createRequire(import.meta.url)("node:sqlite");

function d1(sqlite: any): D1Database {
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
function lojaSchema(): string {
  const sql = readFileSync(join(__dirname, "../../migrations/042_shop_and_pilgrim_map.sql"), "utf8");
  return sql.slice(0, sql.indexOf("-- MAPA /peregrinos"));
}

let sqlite: any;
let DB: D1Database;

function estoque(id: string): number | null {
  return sqlite.prepare("SELECT stock_qty FROM shop_variant WHERE id = ?").get(id).stock_qty;
}

function pedido(): ShopOrderRow {
  return sqlite.prepare("SELECT * FROM shop_order WHERE id = 'o1'").get() as ShopOrderRow;
}

beforeEach(() => {
  sqlite = new DatabaseSync(":memory:");
  sqlite.exec(lojaSchema());
  sqlite.exec(`
    INSERT INTO shop_product (id, slug, name, price_cents, is_active) VALUES ('p1', 'p1', 'Caneca', 500, 1);
    INSERT INTO shop_variant (id, product_id, label, stock_qty) VALUES ('v1', 'p1', '', 8);
    INSERT INTO shop_variant (id, product_id, label, stock_qty) VALUES ('v2', 'p1', 'Azul', NULL);
    INSERT INTO shop_order (id, user_id, customer_name, email, event_year, walk, amount_cents, status, payment_ref)
      VALUES ('o1', 'u1', 'Ana', 'ana@example.com', 2027, 'quaresma', 1500, 'PENDING', 'ref1');
    INSERT INTO shop_order_item (order_id, variant_id, qty, product_name, variant_label, unit_price_cents)
      VALUES ('o1', 'v1', 2, 'Caneca', '', 500), ('o1', 'v2', 1, 'Caneca', 'Azul', 500);
  `);
  DB = d1(sqlite);
  // O estoque de v1 (10 antes) já está descontado em 2 pela reserva do pedido.
});

describe("estoque da Loja com avisos repetidos e simultâneos", () => {
  it("pago com o pedido pendente: não mexe no estoque, mesmo com dois avisos juntos", async () => {
    const antes = pedido();
    const [a, b] = await Promise.all([markShopOrderPaid(DB, antes), markShopOrderPaid(DB, antes)]);
    expect([a, b].filter(Boolean)).toHaveLength(1);
    expect(pedido().status).toBe("PAID");
    expect(estoque("v1")).toBe(8);
  });

  it("pago depois de cancelado: dois avisos juntos descontam o estoque uma vez só", async () => {
    await cancelPendingOrder(DB, "o1");
    expect(estoque("v1")).toBe(10);

    const cancelado = pedido();
    const resultados = await Promise.all([
      markShopOrderPaid(DB, cancelado),
      markShopOrderPaid(DB, cancelado),
      markShopOrderPaid(DB, cancelado),
    ]);
    expect(resultados.filter(Boolean)).toHaveLength(1);
    expect(pedido().status).toBe("PAID");
    expect(estoque("v1")).toBe(8);
    expect(estoque("v2")).toBeNull();
  });

  it("dois cancelamentos juntos (vencimento + pessoa) devolvem o estoque uma vez só", async () => {
    const resultados = await Promise.all([cancelPendingOrder(DB, "o1"), cancelPendingOrder(DB, "o1")]);
    expect(resultados.filter(Boolean)).toHaveLength(1);
    expect(estoque("v1")).toBe(10);
  });

  it("vencimento depois de pago não cancela nem devolve estoque", async () => {
    await markShopOrderPaid(DB, pedido());
    expect(await cancelPendingOrder(DB, "o1")).toBe(false);
    expect(pedido().status).toBe("PAID");
    expect(estoque("v1")).toBe(8);
  });

  it("cancelamento e pagamento ao mesmo tempo terminam pagos com o estoque certo", async () => {
    const antes = pedido();
    await Promise.all([cancelPendingOrder(DB, "o1"), markShopOrderPaid(DB, antes)]);
    expect(pedido().status).toBe("PAID");
    expect(estoque("v1")).toBe(8);
  });
});
