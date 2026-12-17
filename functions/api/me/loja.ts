/// <reference types="@cloudflare/workers-types" />
import { badRequest, conflict, json, serverError } from "../../_utils/responses";
import { UserAuthEnv, authorizeUserRequest } from "../../_utils/userAuth";
import { EventWalkEnv, getCurrentEdition, walkLabel } from "../../_utils/eventYear";
import { getPaymentProvider } from "../../_utils/payment";
import { deleteWooviCharge } from "../../_utils/woovi";
import {
  MAX_PEDIDOS_PENDENTES,
  SHOP_ORDER_COLUMNS,
  ShopOrderRow,
  cancelOrderByCustomer,
  expireStaleOrders,
  itemsOfOrders,
  normalizeCart,
  priceCart,
  releaseStock,
  reserveStock,
} from "../../_utils/shop";
import { shopOrderView } from "../../_utils/shopOrderView";

type Env = UserAuthEnv & EventWalkEnv & { WOOVI_APP_ID?: string };

/** Quantos pedidos a tela "Meus pedidos" mostra. */
const LIMITE_PEDIDOS = 50;

/** GET /api/me/loja — os pedidos da pessoa logada, do mais novo ao mais velho. */
export const onRequestGet: PagesFunction<Env> = async context => {
  const auth = await authorizeUserRequest(context.request, context.env);
  if (auth instanceof Response) return auth;

  try {
    await expireStaleOrders(context.env.DB);

    const { results } = await context.env.DB.prepare(
      `SELECT ${SHOP_ORDER_COLUMNS} FROM shop_order
        WHERE user_id = ?1
        ORDER BY datetime(created_at) DESC
        LIMIT ?2`
    )
      .bind(auth.sub, LIMITE_PEDIDOS)
      .all<ShopOrderRow>();

    const pedidos = results ?? [];
    const itens = await itemsOfOrders(context.env.DB, pedidos.map(p => p.id));
    return json(200, {
      orders: pedidos.map(p => shopOrderView(p, itens.get(p.id) ?? [])),
    });
  } catch (erro) {
    console.error("GET /api/me/loja falhou:", erro);
    return serverError();
  }
};

/**
 * POST /api/me/loja — fecha o carrinho e devolve o PIX.
 *
 * Corpo: { items: [{ variantId, qty }], acceptsPickup: true }.
 *
 * Ordem importa:
 * 1. confere o carrinho e o preço VIGENTE no banco (o total da tela é ignorado);
 * 2. reserva o estoque (tudo ou nada);
 * 3. gera o PIX; se falhar, devolve o estoque;
 * 4. grava o pedido; se falhar, apaga o PIX e devolve o estoque.
 */
export const onRequestPost: PagesFunction<Env> = async context => {
  const auth = await authorizeUserRequest(context.request, context.env);
  if (auth instanceof Response) return auth;
  const DB = context.env.DB;

  let body: { items?: unknown; acceptsPickup?: unknown };
  try {
    body = await context.request.json();
  } catch {
    return badRequest("invalid_json");
  }

  // Só retirada no evento: a pessoa precisa dizer que entendeu ANTES de pagar.
  // Quem compra achando que recebe em casa vira estorno manual no PIX.
  if (body.acceptsPickup !== true) return badRequest("pickup_not_accepted");

  const carrinho = normalizeCart(body.items);
  if (!carrinho) return badRequest("invalid_cart");

  const usuario = await DB.prepare("SELECT name, email FROM users WHERE id = ?1")
    .bind(auth.sub)
    .first<{ name: string | null; email: string }>();
  if (!usuario) return serverError("user_not_found");
  const nome = (usuario.name ?? "").trim();
  // O nome é o que a organização confere na retirada.
  if (nome.length < 2) return badRequest("profile_name_missing");

  await expireStaleOrders(DB);

  const pendentes = await DB.prepare(
    "SELECT COUNT(*) AS n FROM shop_order WHERE user_id = ?1 AND status = 'PENDING'"
  )
    .bind(auth.sub)
    .first<{ n: number }>();
  if ((pendentes?.n ?? 0) >= MAX_PEDIDOS_PENDENTES) {
    return conflict("too_many_pending_orders");
  }

  const preco = await priceCart(DB, carrinho);
  if (!preco.ok) return conflict(preco.error, { variantId: preco.variantId });

  let reserva;
  try {
    reserva = await reserveStock(DB, carrinho);
  } catch (erro) {
    // reserveStock já devolveu o que tinha descontado antes de lançar.
    console.error("Loja: falha ao reservar estoque:", erro);
    return serverError("order_persistence_failed");
  }
  if (!reserva.ok) return conflict("out_of_stock", { variantId: reserva.variantId });

  const edicao = getCurrentEdition(context.env);
  const quantidade = carrinho.reduce((soma, linha) => soma + linha.qty, 0);

  let cobranca;
  try {
    cobranca = await getPaymentProvider(context.env).createCharge({
      name: nome,
      email: usuario.email,
      amountCents: preco.totalCents,
      comment: `Loja do Caminho do Perdão (${quantidade} item(ns))`,
      additionalInfo: [
        { key: "produto", value: "Loja do Caminho do Perdão" },
        { key: "retirada", value: `${walkLabel(edicao.walk)} ${edicao.year}` },
      ],
    });
  } catch (erro) {
    console.error("Loja: falha ao criar cobrança:", erro);
    await releaseStock(DB, carrinho);
    const semConfig = erro instanceof Error && erro.message.includes("WOOVI_APP_ID");
    return serverError(semConfig ? "payment_provider_not_configured" : "payment_creation_failed");
  }

  const pedidoId = crypto.randomUUID();
  const agora = new Date().toISOString();
  const vence = cobranca.expires_at ?? new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

  try {
    await DB.batch([
      DB.prepare(
        `INSERT INTO shop_order (
           id, user_id, customer_name, email, event_year, walk, amount_cents, status,
           payment_provider, payment_ref, correlation_id, provider_charge_id,
           qr_code_text, qr_code_image, payment_expires_at, created_at, updated_at
         ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, 'PENDING', 'woovi', ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?14)`
      ).bind(
        pedidoId,
        auth.sub,
        nome,
        usuario.email,
        edicao.year,
        edicao.walk,
        preco.totalCents,
        cobranca.payment_ref,
        cobranca.correlation_id ?? null,
        cobranca.provider_charge_id ?? cobranca.payment_ref,
        cobranca.qrCodeText,
        cobranca.qrCodeImageUrl ?? null,
        vence,
        agora
      ),
      ...preco.lines.map(linha =>
        DB.prepare(
          `INSERT INTO shop_order_item (
             order_id, variant_id, qty, product_name, variant_label, unit_price_cents
           ) VALUES (?1, ?2, ?3, ?4, ?5, ?6)`
        ).bind(pedidoId, linha.variantId, linha.qty, linha.productName, linha.variantLabel, linha.unitPriceCents)
      ),
    ]);
  } catch (erro) {
    console.error("Loja: falha ao gravar pedido:", erro);
    if (context.env.WOOVI_APP_ID) {
      await deleteWooviCharge(context.env.WOOVI_APP_ID, cobranca.provider_charge_id ?? cobranca.payment_ref).catch(
        () => undefined
      );
    }
    await releaseStock(DB, carrinho);
    return serverError("order_persistence_failed");
  }

  // O limite de pendentes foi conferido antes de reservar, mas duas requisições
  // simultâneas da mesma conta passam juntas por aquela conferência. Aqui,
  // com o pedido já gravado, a contagem é a real: quem passou do limite
  // desfaz o próprio pedido (apaga o PIX e devolve o estoque).
  const depois = await DB.prepare(
    `SELECT COUNT(*) AS n FROM shop_order
      WHERE user_id = ?1 AND status = 'PENDING' AND datetime(created_at) <= datetime(?2)`
  )
    .bind(auth.sub, agora)
    .first<{ n: number }>();
  if ((depois?.n ?? 0) > MAX_PEDIDOS_PENDENTES) {
    const criado = await DB.prepare(`SELECT ${SHOP_ORDER_COLUMNS} FROM shop_order WHERE id = ?1`)
      .bind(pedidoId)
      .first<ShopOrderRow>();
    if (criado) await cancelOrderByCustomer(context.env, criado).catch(() => undefined);
    return conflict("too_many_pending_orders");
  }

  const pedido = await DB.prepare(`SELECT ${SHOP_ORDER_COLUMNS} FROM shop_order WHERE id = ?1`)
    .bind(pedidoId)
    .first<ShopOrderRow>();
  const itens = await itemsOfOrders(DB, [pedidoId]);
  return json(200, { order: shopOrderView(pedido as ShopOrderRow, itens.get(pedidoId) ?? []) });
};
