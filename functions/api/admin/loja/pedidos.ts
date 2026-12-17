/// <reference types="@cloudflare/workers-types" />
import { AdminAuthEnv, authorizeAdminRequest } from "../../../_utils/adminAuth";
import { badRequest, conflict, json, notFound, serverError } from "../../../_utils/responses";
import { isWalk, walkLabel } from "../../../_utils/eventYear";
import { SHOP_ORDER_COLUMNS, ShopOrderRow, expireStaleOrders, itemsOfOrders } from "../../../_utils/shop";

type Env = AdminAuthEnv & { DB: D1Database };

const LIMITE = 300;
const STATUS = ["PENDING", "PAID", "CANCELED"];

/**
 * GET /api/admin/loja/pedidos — pedidos da loja, para separar e entregar.
 *
 * Filtros: `status`, `q` (nome, e-mail ou código do pedido), `year` + `walk`
 * (a edição da retirada). Junto vem o resumo "a separar": quanto de cada
 * variação foi pago e ainda não retirado, que é a lista de produção da
 * pré-venda e de separação no dia.
 */
export const onRequestGet: PagesFunction<Env> = async context => {
  const auth = await authorizeAdminRequest(context.request, context.env);
  if (auth instanceof Response) return auth;
  const DB = context.env.DB;

  const params = new URL(context.request.url).searchParams;
  const status = (params.get("status") ?? "").toUpperCase();
  const busca = (params.get("q") ?? "").trim().toLowerCase();
  const ano = Number(params.get("year"));
  const walk = params.get("walk") ?? "";

  try {
    await expireStaleOrders(DB);

    const filtroStatus = STATUS.includes(status) ? status : null;
    // % e _ são curingas no LIKE: e-mail com "_" casaria pedidos de outras
    // pessoas. Escapados, a busca é literal.
    const filtroBusca = busca ? `%${busca.replace(/[\\%_]/g, c => `\\${c}`)}%` : null;
    const filtroAno = Number.isInteger(ano) && ano > 2000 ? ano : null;
    const filtroWalk = isWalk(walk) ? walk : null;

    const { results } = await DB.prepare(
      `SELECT ${SHOP_ORDER_COLUMNS} FROM shop_order
        WHERE (?1 IS NULL OR status = ?1)
          AND (?2 IS NULL OR lower(customer_name) LIKE ?2 ESCAPE '\\' OR lower(email) LIKE ?2 ESCAPE '\\'
               OR lower(id) LIKE ?2 ESCAPE '\\')
          AND (?3 IS NULL OR event_year = ?3)
          AND (?4 IS NULL OR walk = ?4)
        ORDER BY datetime(created_at) DESC
        LIMIT ?5`
    )
      .bind(filtroStatus, filtroBusca, filtroAno, filtroWalk, LIMITE)
      .all<ShopOrderRow>();

    const pedidos = results ?? [];
    const itens = await itemsOfOrders(DB, pedidos.map(p => p.id));

    const { results: aSeparar } = await DB.prepare(
      `SELECT i.product_name AS product_name, i.variant_label AS variant_label, SUM(i.qty) AS qty
         FROM shop_order_item i JOIN shop_order o ON o.id = i.order_id
        WHERE o.status = 'PAID' AND o.picked_up_at IS NULL
          AND (?1 IS NULL OR o.event_year = ?1)
          AND (?2 IS NULL OR o.walk = ?2)
        GROUP BY i.product_name, i.variant_label
        ORDER BY i.product_name, i.variant_label`
    )
      .bind(filtroAno, filtroWalk)
      .all<{ product_name: string; variant_label: string; qty: number }>();

    return json(200, {
      orders: pedidos.map(p => ({
        id: p.id,
        code: p.id.slice(0, 8).toUpperCase(),
        name: p.customer_name,
        email: p.email,
        status: p.status,
        amountCents: p.amount_cents,
        pickup: `${isWalk(p.walk) ? walkLabel(p.walk) : "Caminhada"} ${p.event_year}`,
        createdAt: p.created_at,
        paidAt: p.paid_at,
        pickedUpAt: p.picked_up_at,
        pickedUpBy: p.picked_up_by,
        items: (itens.get(p.id) ?? []).map(i => ({
          productName: i.product_name,
          variantLabel: i.variant_label,
          qty: i.qty,
          unitPriceCents: i.unit_price_cents,
        })),
      })),
      toPickUp: (aSeparar ?? []).map(r => ({
        productName: r.product_name,
        variantLabel: r.variant_label,
        qty: r.qty,
      })),
    });
  } catch (erro) {
    console.error("GET /api/admin/loja/pedidos falhou:", erro);
    return serverError();
  }
};

/**
 * POST /api/admin/loja/pedidos { id, action: "pickup" | "undo_pickup" }
 *
 * Marca a retirada no balcão. Só pedido PAGO é entregue. "undo_pickup" existe
 * para o clique errado na correria do credenciamento.
 */
export const onRequestPost: PagesFunction<Env> = async context => {
  const auth = await authorizeAdminRequest(context.request, context.env);
  if (auth instanceof Response) return auth;

  let body: { id?: unknown; action?: unknown };
  try {
    body = await context.request.json();
  } catch {
    return badRequest("invalid_json");
  }
  const id = typeof body.id === "string" ? body.id : "";
  if (!id) return badRequest("invalid_order");
  if (body.action !== "pickup" && body.action !== "undo_pickup") return badRequest("invalid_action");

  const agora = new Date().toISOString();
  const DB = context.env.DB;

  // Conferência e gravação no MESMO UPDATE: duas mesas lendo o mesmo código ao
  // mesmo tempo não marcam a entrega duas vezes (a segunda recebe 409).
  const resultado =
    body.action === "pickup"
      ? await DB.prepare(
          `UPDATE shop_order SET picked_up_at = ?1, picked_up_by = ?2, updated_at = ?1
            WHERE id = ?3 AND status = 'PAID' AND picked_up_at IS NULL`
        )
          .bind(agora, auth.sub, id)
          .run()
      : await DB.prepare(
          `UPDATE shop_order SET picked_up_at = NULL, picked_up_by = NULL, updated_at = ?1
            WHERE id = ?2 AND status = 'PAID' AND picked_up_at IS NOT NULL`
        )
          .bind(agora, id)
          .run();

  if (resultado.meta?.changes) {
    return json(200, { pickedUpAt: body.action === "pickup" ? agora : null });
  }

  // Não mudou nada: diz por quê.
  const pedido = await DB.prepare("SELECT status, picked_up_at FROM shop_order WHERE id = ?1")
    .bind(id)
    .first<{ status: string; picked_up_at: string | null }>();
  if (!pedido) return notFound("order_not_found");
  if (pedido.status !== "PAID") return conflict("order_not_paid");
  if (body.action === "pickup") return conflict("already_picked_up", { pickedUpAt: pedido.picked_up_at });
  return json(200, { pickedUpAt: null });
};
