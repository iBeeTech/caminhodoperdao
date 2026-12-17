/// <reference types="@cloudflare/workers-types" />
import { badRequest, conflict, json, notFound, serverError } from "../../../_utils/responses";
import { UserAuthEnv, authorizeUserRequest } from "../../../_utils/userAuth";
import { SHOP_ORDER_COLUMNS, ShopOrderRow, cancelOrderByCustomer } from "../../../_utils/shop";

type Env = UserAuthEnv & { WOOVI_APP_ID?: string };

/**
 * POST /api/me/loja/cancelar { id } — desiste de um pedido que ainda não foi
 * pago. Pedido pago não se cancela por aqui: é estorno manual, pela
 * organização, como na camiseta.
 */
export const onRequestPost: PagesFunction<Env> = async context => {
  const auth = await authorizeUserRequest(context.request, context.env);
  if (auth instanceof Response) return auth;

  let body: { id?: unknown };
  try {
    body = await context.request.json();
  } catch {
    return badRequest("invalid_json");
  }
  if (typeof body.id !== "string" || !body.id) return badRequest("invalid_order");

  // Busca pelo id E pelo dono: o id de outra pessoa é "não encontrado".
  const pedido = await context.env.DB.prepare(
    `SELECT ${SHOP_ORDER_COLUMNS} FROM shop_order WHERE id = ?1 AND user_id = ?2`
  )
    .bind(body.id, auth.sub)
    .first<ShopOrderRow>();
  if (!pedido) return notFound("order_not_found");

  try {
    const resultado = await cancelOrderByCustomer(context.env, pedido);
    if (resultado === "not_pending") return conflict("order_not_pending");
    if (resultado === "charge_not_deleted") return conflict("payment_already_processing");
    return json(200, { canceled: true });
  } catch (erro) {
    console.error("POST /api/me/loja/cancelar falhou:", erro);
    return serverError();
  }
};
