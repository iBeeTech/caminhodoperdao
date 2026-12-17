/// <reference types="@cloudflare/workers-types" />
import { deleteWooviCharge } from "./woovi";

/**
 * Loja do Caminho do Perdão (bloco 10 do Planning.md, migration 042).
 *
 * A tubulação de dinheiro é a mesma da camiseta e das fotos: uma cobrança PIX
 * da Woovi por pedido, casada pelo `payment_ref` no webhook. O que é novo aqui
 * é catálogo com variação e estoque.
 *
 * Regras que NÃO podem morar na tela:
 * - o preço e o total são calculados aqui, a partir do banco;
 * - o estoque é reservado aqui, no momento do pedido, e devolvido quando o PIX
 *   vence ou a pessoa cancela.
 */

/** Quantas linhas diferentes cabem num pedido. Acima disso é engano ou robô. */
export const MAX_LINHAS_POR_PEDIDO = 20;
/** Quantidade máxima de uma mesma variação num pedido. */
export const MAX_QTD_POR_LINHA = 20;
/** Pedidos aguardando PIX ao mesmo tempo por conta: segura estoque preso. */
export const MAX_PEDIDOS_PENDENTES = 3;
/**
 * Folga depois do vencimento do PIX antes de devolver o estoque sem esperar o
 * webhook. A Woovi não aceita pagamento de cobrança vencida, então depois do
 * vencimento o pedido não vira pago; a folga cobre relógio e atraso de rede.
 */
const FOLGA_VENCIMENTO_MS = 15 * 60 * 1000;

export type ShopOrderStatus = "PENDING" | "PAID" | "CANCELED";

export interface CartLine {
  variantId: string;
  qty: number;
}

export interface ProductRow {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  image_key: string | null;
  price_cents: number;
  is_active: number;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export interface VariantRow {
  id: string;
  product_id: string;
  label: string;
  stock_qty: number | null;
  sort_order: number;
  is_active: number;
}

export interface ShopOrderRow {
  id: string;
  user_id: string;
  customer_name: string;
  email: string;
  event_year: number;
  walk: string;
  amount_cents: number;
  status: ShopOrderStatus;
  payment_ref: string;
  correlation_id: string | null;
  provider_charge_id: string | null;
  qr_code_text: string | null;
  qr_code_image: string | null;
  payment_expires_at: string | null;
  picked_up_at: string | null;
  picked_up_by: string | null;
  created_at: string;
  paid_at: string | null;
  canceled_at: string | null;
}

export interface ShopOrderItemRow {
  order_id: string;
  variant_id: string;
  qty: number;
  product_name: string;
  variant_label: string;
  unit_price_cents: number;
}

export const SHOP_ORDER_COLUMNS = `
  id, user_id, customer_name, email, event_year, walk, amount_cents, status,
  payment_ref, correlation_id, provider_charge_id, qr_code_text, qr_code_image,
  payment_expires_at, picked_up_at, picked_up_by, created_at, paid_at, canceled_at
`;

/**
 * Limpa o carrinho que veio da tela. Junta linhas repetidas da mesma variação
 * (somando) ANTES de reservar: sem isto, a mesma camiseta mandada duas vezes
 * quebraria a chave primária do item depois de o estoque já ter sido descontado.
 */
export function normalizeCart(raw: unknown): CartLine[] | null {
  if (!Array.isArray(raw) || raw.length === 0) return null;

  const somadas = new Map<string, number>();
  for (const item of raw) {
    if (typeof item !== "object" || item === null) return null;
    const { variantId, qty } = item as { variantId?: unknown; qty?: unknown };
    if (typeof variantId !== "string" || !/^[A-Za-z0-9-]{1,64}$/.test(variantId)) return null;
    if (typeof qty !== "number" || !Number.isInteger(qty) || qty < 1) return null;
    somadas.set(variantId, (somadas.get(variantId) ?? 0) + qty);
  }

  if (somadas.size > MAX_LINHAS_POR_PEDIDO) return null;
  const linhas: CartLine[] = [];
  for (const [variantId, qty] of Array.from(somadas.entries())) {
    if (qty > MAX_QTD_POR_LINHA) return null;
    linhas.push({ variantId, qty });
  }
  return linhas;
}

/** "Camiseta Peregrino 2027" → "camiseta-peregrino-2027". */
export function slugify(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

/** Converte "45", "45,90" ou "45.90" (reais) em centavos. Null se inválido. */
export function reaisParaCentavos(raw: unknown): number | null {
  if (typeof raw === "number") {
    return Number.isFinite(raw) && raw > 0 ? Math.round(raw * 100) : null;
  }
  if (typeof raw !== "string" || !raw.trim()) return null;
  const reais = Number(raw.trim().replace(",", "."));
  return Number.isFinite(reais) && reais > 0 ? Math.round(reais * 100) : null;
}

export interface PricedLine extends CartLine {
  productName: string;
  variantLabel: string;
  unitPriceCents: number;
}

/**
 * Confere cada linha contra o banco: variação existe, está ativa, o produto
 * está ativo. Devolve o preço VIGENTE de cada uma, ou o primeiro problema.
 */
export async function priceCart(
  DB: D1Database,
  cart: CartLine[]
): Promise<{ ok: true; lines: PricedLine[]; totalCents: number } | { ok: false; error: string; variantId?: string }> {
  const placeholders = cart.map((_, i) => `?${i + 1}`).join(", ");
  const { results } = await DB.prepare(
    `SELECT v.id AS variant_id, v.label AS label, v.is_active AS variant_active,
            p.name AS name, p.price_cents AS price_cents, p.is_active AS product_active
       FROM shop_variant v
       JOIN shop_product p ON p.id = v.product_id
      WHERE v.id IN (${placeholders})`
  )
    .bind(...cart.map(line => line.variantId))
    .all<{
      variant_id: string;
      label: string;
      variant_active: number;
      name: string;
      price_cents: number;
      product_active: number;
    }>();

  const porId = new Map((results ?? []).map(row => [row.variant_id, row]));
  const lines: PricedLine[] = [];
  let totalCents = 0;

  for (const line of cart) {
    const row = porId.get(line.variantId);
    if (!row || row.variant_active !== 1 || row.product_active !== 1) {
      return { ok: false, error: "product_unavailable", variantId: line.variantId };
    }
    lines.push({
      ...line,
      productName: row.name,
      variantLabel: row.label,
      unitPriceCents: row.price_cents,
    });
    totalCents += row.price_cents * line.qty;
  }

  return { ok: true, lines, totalCents };
}

/**
 * Reserva o estoque de todas as linhas, ou de nenhuma.
 *
 * Cada desconto é um UPDATE condicional ("só se houver saldo"), que o banco
 * executa de uma vez: dois pedidos disputando a última caneca não conseguem
 * levar os dois. Se uma linha falhar, as anteriores são devolvidas.
 */
export async function reserveStock(
  DB: D1Database,
  cart: CartLine[]
): Promise<{ ok: true } | { ok: false; variantId: string }> {
  const reservadas: CartLine[] = [];

  try {
    for (const line of cart) {
      const result = await DB.prepare(
        `UPDATE shop_variant
            SET stock_qty = CASE WHEN stock_qty IS NULL THEN NULL ELSE stock_qty - ?1 END
          WHERE id = ?2 AND (stock_qty IS NULL OR stock_qty >= ?1)`
      )
        .bind(line.qty, line.variantId)
        .run();

      if (!result.meta?.changes) {
        await releaseStock(DB, reservadas);
        return { ok: false, variantId: line.variantId };
      }
      reservadas.push(line);
    }
  } catch (erro) {
    // Falha do banco no meio do laço: sem isto, o que já foi descontado ficaria
    // preso para sempre, porque ainda não existe pedido para a varredura de
    // vencidos devolver.
    await releaseStock(DB, reservadas).catch(e => console.error("Loja: falha ao devolver reserva:", e));
    throw erro;
  }

  return { ok: true };
}

/** Devolve ao saldo. Variação sem controle (NULL) continua NULL. */
export async function releaseStock(DB: D1Database, lines: CartLine[]): Promise<void> {
  if (!lines.length) return;
  await DB.batch(
    lines.map(line =>
      DB.prepare(
        `UPDATE shop_variant
            SET stock_qty = CASE WHEN stock_qty IS NULL THEN NULL ELSE stock_qty + ?1 END
          WHERE id = ?2`
      ).bind(line.qty, line.variantId)
    )
  );
}

export async function itemsOfOrders(
  DB: D1Database,
  orderIds: string[]
): Promise<Map<string, ShopOrderItemRow[]>> {
  const porPedido = new Map<string, ShopOrderItemRow[]>();
  if (!orderIds.length) return porPedido;

  const placeholders = orderIds.map((_, i) => `?${i + 1}`).join(", ");
  const { results } = await DB.prepare(
    `SELECT order_id, variant_id, qty, product_name, variant_label, unit_price_cents
       FROM shop_order_item
      WHERE order_id IN (${placeholders})
      ORDER BY product_name, variant_label`
  )
    .bind(...orderIds)
    .all<ShopOrderItemRow>();

  for (const item of results ?? []) {
    const lista = porPedido.get(item.order_id) ?? [];
    lista.push(item);
    porPedido.set(item.order_id, lista);
  }
  return porPedido;
}

/**
 * Mexe no estoque de todos os itens de um pedido E troca o status dele, numa
 * transação só (o `batch` do D1 é atômico), condicionado ao status de origem.
 *
 * Por que assim: avisos da Woovi chegam repetidos e às vezes ao mesmo tempo, e
 * a varredura de vencidos pode correr junto com o webhook. Se o status fosse
 * conferido numa consulta e o estoque mexido noutra, dois avisos simultâneos
 * passariam os dois pela conferência e o estoque seria mexido duas vezes.
 *
 * Aqui cada UPDATE de variação só age se o pedido AINDA está no status de
 * origem (`EXISTS`), e o último statement troca o status. Como o lote é uma
 * transação e o D1 serializa as escritas, o segundo lote que chegar já vê o
 * status novo e não faz nada. Retorna true só para quem fez a troca.
 */
async function transitionWithStock(
  DB: D1Database,
  orderId: string,
  from: ShopOrderStatus,
  to: ShopOrderStatus,
  /** +1 devolve ao saldo (cancelar); -1 desconta (pago depois de cancelado). */
  stockSign: 1 | -1 | 0
): Promise<boolean> {
  const agora = new Date().toISOString();
  const itens = stockSign === 0 ? [] : (await itemsOfOrders(DB, [orderId])).get(orderId) ?? [];

  const estoque = itens.map(item =>
    DB.prepare(
      `UPDATE shop_variant
          SET stock_qty = CASE WHEN stock_qty IS NULL THEN NULL ELSE stock_qty + ?1 END
        WHERE id = ?2
          AND EXISTS (SELECT 1 FROM shop_order WHERE id = ?3 AND status = ?4)`
    ).bind(stockSign * item.qty, item.variant_id, orderId, from)
  );

  const status =
    to === "CANCELED"
      ? DB.prepare(
          `UPDATE shop_order SET status = 'CANCELED', canceled_at = ?1, updated_at = ?1
            WHERE id = ?2 AND status = ?3`
        ).bind(agora, orderId, from)
      : DB.prepare(
          `UPDATE shop_order SET status = ?1, paid_at = ?2, canceled_at = NULL, updated_at = ?2
            WHERE id = ?3 AND status = ?4`
        ).bind(to, agora, orderId, from);

  const resultados = await DB.batch([...estoque, status]);
  return Boolean(resultados[resultados.length - 1]?.meta?.changes);
}

/**
 * Cancela um pedido PENDENTE e devolve o estoque, numa transação só. Se o
 * webhook marcou pago no meio do caminho, ou outro cancelamento chegou antes,
 * nada muda e o estoque não é devolvido duas vezes. Retorna true quando
 * cancelou.
 */
export async function cancelPendingOrder(DB: D1Database, orderId: string): Promise<boolean> {
  return transitionWithStock(DB, orderId, "PENDING", "CANCELED", 1);
}

/**
 * Cancela pedidos cujo PIX venceu e o webhook EXPIRED não chegou (ou se
 * perdeu). Sem isto, o estoque reservado ficaria preso para sempre.
 * Barato: só olha PENDING com vencimento gravado.
 */
export async function expireStaleOrders(DB: D1Database, nowMs = Date.now()): Promise<number> {
  const limite = new Date(nowMs - FOLGA_VENCIMENTO_MS).toISOString();
  const { results } = await DB.prepare(
    `SELECT id FROM shop_order
      WHERE status = 'PENDING'
        AND payment_expires_at IS NOT NULL
        AND payment_expires_at < ?1
      LIMIT 50`
  )
    .bind(limite)
    .all<{ id: string }>();

  let canceladas = 0;
  for (const row of results ?? []) {
    if (await cancelPendingOrder(DB, row.id)) canceladas += 1;
  }
  return canceladas;
}

/** Acha o pedido da loja por qualquer uma das referências do webhook. */
export async function findShopOrderByPaymentRefs(
  DB: D1Database,
  refs: string[]
): Promise<ShopOrderRow | null> {
  for (const ref of refs) {
    const pedido = await DB.prepare(
      `SELECT ${SHOP_ORDER_COLUMNS} FROM shop_order
        WHERE payment_ref = ?1 OR correlation_id = ?1 OR provider_charge_id = ?1
        LIMIT 1`
    )
      .bind(ref)
      .first<ShopOrderRow>();
    if (pedido) return pedido;
  }
  return null;
}

/**
 * PIX pago. Normalmente o pedido está PENDING e só muda de status: o estoque
 * já foi reservado quando o pedido nasceu.
 *
 * Caso raro: o pedido já tinha sido CANCELADO (a pessoa cancelou com o app do
 * banco aberto, ou a varredura de vencidos correu antes do webhook) e o
 * dinheiro entrou mesmo assim. O dinheiro é real, então o pedido volta a valer
 * e o estoque é descontado de novo SEM checar saldo: pode ficar negativo, e é
 * isso que avisa a organização de que precisa resolver (entregar ou estornar).
 *
 * Os dois caminhos são condicionados ao status e atômicos (ver
 * transitionWithStock): aviso repetido ou dois avisos ao mesmo tempo marcam
 * pago uma vez só e descontam o estoque uma vez só. Retorna true para quem
 * de fato marcou pago.
 */
export async function markShopOrderPaid(DB: D1Database, pedido: ShopOrderRow): Promise<boolean> {
  if (await transitionWithStock(DB, pedido.id, "PENDING", "PAID", 0)) return true;
  if (await transitionWithStock(DB, pedido.id, "CANCELED", "PAID", -1)) {
    console.warn(`Pedido da loja ${pedido.id} foi pago depois de cancelado. Conferir estoque.`);
    return true;
  }
  return false;
}

/**
 * Cancela pela pessoa: primeiro tenta apagar a cobrança na Woovi. Se a Woovi
 * não apagar (já foi paga), o pedido NÃO é cancelado: o webhook de pago está a
 * caminho, e cancelar aqui viraria estorno manual à toa.
 */
export async function cancelOrderByCustomer(
  env: { DB: D1Database; WOOVI_APP_ID?: string },
  pedido: ShopOrderRow
): Promise<"canceled" | "not_pending" | "charge_not_deleted"> {
  if (pedido.status !== "PENDING") return "not_pending";

  if (env.WOOVI_APP_ID && pedido.provider_charge_id) {
    const apagada = await deleteWooviCharge(env.WOOVI_APP_ID, pedido.provider_charge_id);
    // 404 = a cobrança já não existe do lado da Woovi (venceu): pode cancelar.
    if (!apagada.deleted && apagada.status !== 404) return "charge_not_deleted";
  }

  return (await cancelPendingOrder(env.DB, pedido.id)) ? "canceled" : "not_pending";
}

/** Chave da foto do produto no R2. Sempre sob "loja/". */
export function productImageKey(productId: string, extension: string): string {
  return `loja/${productId}-${Date.now()}.${extension}`;
}

export function isShopImageKey(key: string): boolean {
  return /^loja\/[A-Za-z0-9-]+-\d+\.(jpg|png|webp)$/.test(key);
}

export function imageUrl(key: string | null): string | null {
  return key ? `/api/loja/imagem/${key}` : null;
}

export interface CatalogVariant {
  id: string;
  label: string;
  /** null = sem controle de estoque (pré-venda). */
  available: number | null;
}

export interface CatalogProduct {
  id: string;
  slug: string;
  name: string;
  description: string;
  imageUrl: string | null;
  priceCents: number;
  variants: CatalogVariant[];
  soldOut: boolean;
}

/** Vitrine pública: só produto ativo com ao menos uma variação ativa. */
export async function loadCatalog(DB: D1Database): Promise<CatalogProduct[]> {
  const [produtos, variacoes] = await Promise.all([
    DB.prepare(
      `SELECT id, slug, name, description, image_key, price_cents, is_active, sort_order,
              created_at, updated_at
         FROM shop_product WHERE is_active = 1
        ORDER BY sort_order, name`
    ).all<ProductRow>(),
    DB.prepare(
      `SELECT v.id, v.product_id, v.label, v.stock_qty, v.sort_order, v.is_active
         FROM shop_variant v
         JOIN shop_product p ON p.id = v.product_id
        WHERE v.is_active = 1 AND p.is_active = 1
        ORDER BY v.sort_order, v.label`
    ).all<VariantRow>(),
  ]);

  const porProduto = new Map<string, VariantRow[]>();
  for (const v of variacoes.results ?? []) {
    const lista = porProduto.get(v.product_id) ?? [];
    lista.push(v);
    porProduto.set(v.product_id, lista);
  }

  return (produtos.results ?? [])
    .map(p => {
      const variants = (porProduto.get(p.id) ?? []).map(v => ({
        id: v.id,
        label: v.label,
        available: v.stock_qty === null ? null : Math.max(0, v.stock_qty),
      }));
      return {
        id: p.id,
        slug: p.slug,
        name: p.name,
        description: p.description ?? "",
        imageUrl: imageUrl(p.image_key),
        priceCents: p.price_cents,
        variants,
        soldOut: variants.every(v => v.available !== null && v.available <= 0),
      };
    })
    .filter(p => p.variants.length > 0);
}
