/// <reference types="@cloudflare/workers-types" />
import { VariantRow } from "./shop";

/**
 * Regras do cadastro de variações da Loja pelo admin (PUT/POST de
 * /api/admin/loja/produtos). Fora da rota para dar para testar contra um banco
 * de verdade.
 */

export interface VariantInput {
  id: string | null;
  label: string;
  stock: number | null;
  /**
   * O saldo que a tela mostrava quando o admin abriu o produto. `undefined` =
   * não informado. Com ele, salvar só o preço não sobrescreve o saldo, e uma
   * correção de estoque vira uma DIFERENÇA, que preserva as reservas e
   * devoluções feitas enquanto a tela estava aberta.
   */
  stockBase?: number | null;
  isActive: boolean;
}

/**
 * Monta os statements das variações, para irem num batch só (transação).
 *
 * Cuidados, cada um com um motivo:
 * - **Saldo relativo.** Variação que já existe só tem o saldo mexido se o admin
 *   mudou o número, e pela DIFERENÇA em relação ao que ele viu (`stockBase`).
 *   Gravar o número absoluto apagaria as reservas e devoluções feitas enquanto
 *   a tela estava aberta (pedido reservou 2, admin salvou o preço, saldo volta).
 * - **Pré-venda ↔ estoque numerado** com pedido aguardando PIX é recusado: o
 *   pedido de pré-venda não reservou nada, e ao vencer devolveria unidades que
 *   nunca saíram do saldo (e o caminho inverso faria a reserva sumir).
 * - **Nomes.** O banco não deixa dois rótulos iguais no mesmo produto, nem com
 *   a variação antiga desativada. Conflito vira erro claro, e trocar o nome de
 *   duas variações entre si funciona (passa por um nome temporário).
 */
export function planoDasVariacoes(
  DB: D1Database,
  productId: string,
  variants: VariantInput[],
  existentes: VariantRow[],
  comPedidoPendente: Set<string>
): { ok: true; stmts: D1PreparedStatement[] } | { ok: false; error: string } {
  const porId = new Map(existentes.map(v => [v.id, v]));
  const porRotulo = new Map(existentes.map(v => [v.label.toLowerCase(), v]));
  const mantidas = new Set<string>();
  const temporarios: D1PreparedStatement[] = [];
  const finais: D1PreparedStatement[] = [];
  const rotulosFinais: string[] = [];

  for (let ordem = 0; ordem < variants.length; ordem += 1) {
    const v = variants[ordem];
    // Casa pelo id; sem id, pelo rótulo (reativar "M" não cria um segundo "M").
    const atual = (v.id && porId.get(v.id)) || (!v.id ? porRotulo.get(v.label.toLowerCase()) : undefined);
    if (v.id && !atual) return { ok: false, error: "variant_not_found" };

    if (!atual) {
      rotulosFinais.push(v.label.toLowerCase());
      finais.push(
        DB.prepare(
          `INSERT INTO shop_variant (id, product_id, label, stock_qty, sort_order, is_active)
           VALUES (?1, ?2, ?3, ?4, ?5, ?6)`
        ).bind(crypto.randomUUID(), productId, v.label, v.stock, ordem, v.isActive ? 1 : 0)
      );
      continue;
    }

    if (mantidas.has(atual.id)) return { ok: false, error: "duplicate_variant_label" };
    mantidas.add(atual.id);
    rotulosFinais.push(v.label.toLowerCase());

    if (atual.label !== v.label) {
      temporarios.push(
        DB.prepare("UPDATE shop_variant SET label = ?1 WHERE id = ?2").bind(`__troca__${atual.id}`, atual.id)
      );
    }

    // Saldo: o que fazer com stock_qty.
    const naoMexeu = v.stockBase !== undefined && v.stock === v.stockBase;
    const trocaModo = (atual.stock_qty === null) !== (v.stock === null);
    let setEstoque = "";
    const extra: (number | null)[] = [];
    if (!naoMexeu && trocaModo) {
      if (comPedidoPendente.has(atual.id)) return { ok: false, error: "stock_mode_change_with_pending" };
      setEstoque = ", stock_qty = ?6";
      extra.push(v.stock);
    } else if (!naoMexeu && v.stock !== null) {
      if (typeof v.stockBase === "number") {
        // Diferença sobre o saldo ATUAL, nunca abaixo de zero.
        setEstoque = ", stock_qty = MAX(0, stock_qty + ?6)";
        extra.push(v.stock - v.stockBase);
      } else {
        setEstoque = ", stock_qty = ?6";
        extra.push(v.stock);
      }
    }

    finais.push(
      DB.prepare(
        `UPDATE shop_variant SET label = ?1, sort_order = ?2, is_active = ?3${setEstoque}
          WHERE id = ?4 AND product_id = ?5`
      ).bind(v.label, ordem, v.isActive ? 1 : 0, atual.id, productId, ...extra)
    );
  }

  for (const antiga of existentes) {
    if (!mantidas.has(antiga.id)) {
      rotulosFinais.push(antiga.label.toLowerCase());
      finais.push(DB.prepare("UPDATE shop_variant SET is_active = 0 WHERE id = ?1").bind(antiga.id));
    }
  }

  if (new Set(rotulosFinais).size !== rotulosFinais.length) {
    return { ok: false, error: "variant_label_in_use" };
  }
  return { ok: true, stmts: [...temporarios, ...finais] };
}

export async function variacoesComPedidoPendente(DB: D1Database, productId: string): Promise<Set<string>> {
  const { results } = await DB.prepare(
    `SELECT DISTINCT i.variant_id AS variant_id
       FROM shop_order_item i
       JOIN shop_order o ON o.id = i.order_id
       JOIN shop_variant v ON v.id = i.variant_id
      WHERE o.status = 'PENDING' AND v.product_id = ?1`
  )
    .bind(productId)
    .all<{ variant_id: string }>();
  return new Set((results ?? []).map(r => r.variant_id));
}

