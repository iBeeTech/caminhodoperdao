import { beforeEach, describe, expect, it } from "vitest";

import { reserveStock } from "../../functions/_utils/shop";
import { VariantInput, planoDasVariacoes, variacoesComPedidoPendente } from "../../functions/_utils/shopAdmin";
import { d1, lojaSchema, openSqlite } from "./helpers/sqliteD1";

let sqlite: any;
let DB: D1Database;

function variacoes() {
  return sqlite
    .prepare("SELECT id, product_id, label, stock_qty, sort_order, is_active FROM shop_variant ORDER BY sort_order, id")
    .all();
}

function saldo(id: string): number | null {
  return sqlite.prepare("SELECT stock_qty FROM shop_variant WHERE id = ?").get(id).stock_qty;
}

async function salvar(inputs: VariantInput[]) {
  const plano = planoDasVariacoes(DB, "p1", inputs, variacoes(), await variacoesComPedidoPendente(DB, "p1"));
  if (plano.ok) await DB.batch(plano.stmts);
  return plano;
}

beforeEach(() => {
  sqlite = openSqlite();
  sqlite.exec(lojaSchema());
  sqlite.exec(`
    INSERT INTO shop_product (id, slug, name, price_cents, is_active) VALUES ('p1', 'p1', 'Camiseta', 4500, 1);
    INSERT INTO shop_variant (id, product_id, label, stock_qty, sort_order) VALUES ('vP', 'p1', 'P', 5, 0);
    INSERT INTO shop_variant (id, product_id, label, stock_qty, sort_order) VALUES ('vM', 'p1', 'M', NULL, 1);
    INSERT INTO shop_variant (id, product_id, label, stock_qty, sort_order, is_active) VALUES ('vG', 'p1', 'G', 3, 2, 0);
  `);
  DB = d1(sqlite);
});

describe("cadastro de variações pelo admin", () => {
  it("salvar sem mexer no estoque preserva reservas feitas com a tela aberta", async () => {
    // Admin abriu com P = 5; um pedido reservou 2 enquanto isso.
    await reserveStock(DB, [{ variantId: "vP", qty: 2 }]);
    await salvar([
      { id: "vP", label: "P", stock: 5, stockBase: 5, isActive: true },
      { id: "vM", label: "M", stock: null, stockBase: null, isActive: true },
    ]);
    expect(saldo("vP")).toBe(3);
  });

  it("mudar o estoque aplica a diferença sobre o saldo atual", async () => {
    await reserveStock(DB, [{ variantId: "vP", qty: 2 }]);
    // Admin viu 5 e chegaram mais 10 camisetas: digita 15.
    await salvar([{ id: "vP", label: "P", stock: 15, stockBase: 5, isActive: true }]);
    expect(saldo("vP")).toBe(13);
  });

  it("a diferença nunca leva o saldo abaixo de zero", async () => {
    await reserveStock(DB, [{ variantId: "vP", qty: 4 }]);
    await salvar([{ id: "vP", label: "P", stock: 0, stockBase: 5, isActive: true }]);
    expect(saldo("vP")).toBe(0);
  });

  it("recusa trocar pré-venda por estoque com pedido aguardando PIX", async () => {
    sqlite.exec(`
      INSERT INTO shop_order (id, user_id, customer_name, email, event_year, walk, amount_cents, status, payment_ref)
        VALUES ('o1', 'u1', 'Ana', 'a@example.com', 2027, 'quaresma', 4500, 'PENDING', 'r1');
      INSERT INTO shop_order_item (order_id, variant_id, qty, product_name, variant_label, unit_price_cents)
        VALUES ('o1', 'vM', 1, 'Camiseta', 'M', 4500);
    `);
    const plano = await salvar([{ id: "vM", label: "M", stock: 10, stockBase: null, isActive: true }]);
    expect(plano).toEqual({ ok: false, error: "stock_mode_change_with_pending" });
    expect(saldo("vM")).toBeNull();
  });

  it("deixa trocar pré-venda por estoque sem pedido pendente", async () => {
    const plano = await salvar([{ id: "vM", label: "M", stock: 10, stockBase: null, isActive: true }]);
    expect(plano.ok).toBe(true);
    expect(saldo("vM")).toBe(10);
  });

  it("nome igual ao de uma variação desativada vira erro claro, não 500", async () => {
    const plano = await salvar([
      { id: "vP", label: "G", stock: 5, stockBase: 5, isActive: true },
      { id: "vM", label: "M", stock: null, stockBase: null, isActive: true },
    ]);
    expect(plano).toEqual({ ok: false, error: "variant_label_in_use" });
  });

  it("trocar o nome de duas variações entre si funciona", async () => {
    const plano = await salvar([
      { id: "vP", label: "M", stock: 5, stockBase: 5, isActive: true },
      { id: "vM", label: "P", stock: null, stockBase: null, isActive: true },
      { id: "vG", label: "G", stock: 3, stockBase: 3, isActive: false },
    ]);
    expect(plano.ok).toBe(true);
    const rotulos = Object.fromEntries(variacoes().map((v: any) => [v.id, v.label]));
    expect(rotulos).toEqual({ vP: "M", vM: "P", vG: "G" });
  });

  it("variação nova com o nome de uma desativada reativa a antiga", async () => {
    await salvar([
      { id: "vP", label: "P", stock: 5, stockBase: 5, isActive: true },
      { id: "vM", label: "M", stock: null, stockBase: null, isActive: true },
      { id: null, label: "G", stock: 7, isActive: true },
    ]);
    const g = variacoes().find((v: any) => v.label === "G");
    expect(g).toMatchObject({ id: "vG", is_active: 1, stock_qty: 7 });
    expect(variacoes()).toHaveLength(3);
  });
});

describe("reserveStock com falha do banco no meio", () => {
  it("devolve o que já tinha descontado e repassa o erro", async () => {
    const real = DB;
    let chamadas = 0;
    const comFalha = {
      ...real,
      prepare: (sql: string) => {
        const st: any = real.prepare(sql);
        if (!sql.includes("stock_qty - ?1")) return st;
        return {
          bind: (...v: unknown[]) => {
            const b = st.bind(...v);
            return {
              ...b,
              run: async () => {
                chamadas += 1;
                if (chamadas === 2) throw new Error("D1_ERROR");
                return b.run();
              },
            };
          },
        };
      },
      batch: real.batch,
    } as unknown as D1Database;

    await expect(
      reserveStock(comFalha, [
        { variantId: "vP", qty: 2 },
        { variantId: "vM", qty: 1 },
      ])
    ).rejects.toThrow("D1_ERROR");
    expect(saldo("vP")).toBe(5);
  });
});
