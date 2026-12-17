/// <reference types="@cloudflare/workers-types" />
import { json, serverError } from "../../_utils/responses";
import { EventWalkEnv, getCurrentEdition, walkLabel } from "../../_utils/eventYear";
import { expireStaleOrders, loadCatalog } from "../../_utils/shop";

type Env = EventWalkEnv & { DB: D1Database };

/**
 * GET /api/loja — a vitrine pública.
 *
 * Catálogo vazio (nenhum produto ativo) = loja "em preparação": a tela mostra
 * o aviso no lugar da vitrine. Não há chave liga/desliga separada; quem abre a
 * loja é a organização, ativando o primeiro produto no /admin/loja.
 *
 * Sem cache de borda: o saldo muda a cada pedido.
 */
export const onRequestGet: PagesFunction<Env> = async context => {
  try {
    // Devolve à prateleira o que ficou preso em PIX vencido antes de mostrar o
    // saldo. Em segundo plano: a vitrine não espera por isso.
    context.waitUntil(expireStaleOrders(context.env.DB).catch(() => 0));

    const produtos = await loadCatalog(context.env.DB);
    const edicao = getCurrentEdition(context.env);

    return json(200, {
      open: produtos.length > 0,
      pickup: {
        year: edicao.year,
        walk: edicao.walk,
        label: `${walkLabel(edicao.walk)} ${edicao.year}`,
      },
      products: produtos,
    });
  } catch (erro) {
    console.error("GET /api/loja falhou:", erro);
    return serverError("shop_unavailable");
  }
};
