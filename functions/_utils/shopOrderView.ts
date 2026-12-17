import { isWalk, walkLabel } from "./eventYear";
import { ShopOrderItemRow, ShopOrderRow } from "./shop";

/** O pedido como a tela do peregrino recebe. Sem e-mail nem ids da Woovi. */
export function shopOrderView(pedido: ShopOrderRow, itens: ShopOrderItemRow[]) {
  const vence = pedido.payment_expires_at ? Date.parse(pedido.payment_expires_at) : NaN;
  const pixValido =
    pedido.status === "PENDING" &&
    Boolean(pedido.qr_code_text) &&
    (!Number.isFinite(vence) || vence > Date.now());

  return {
    id: pedido.id,
    // Número curto para falar na retirada: os 8 primeiros caracteres do id.
    code: pedido.id.slice(0, 8).toUpperCase(),
    status: pedido.status,
    amountCents: pedido.amount_cents,
    createdAt: pedido.created_at,
    paidAt: pedido.paid_at,
    canceledAt: pedido.canceled_at,
    pickedUpAt: pedido.picked_up_at,
    pickup: {
      year: pedido.event_year,
      walk: pedido.walk,
      label: `${isWalk(pedido.walk) ? walkLabel(pedido.walk) : "Caminhada"} ${pedido.event_year}`,
    },
    items: itens.map(item => ({
      variantId: item.variant_id,
      productName: item.product_name,
      variantLabel: item.variant_label,
      qty: item.qty,
      unitPriceCents: item.unit_price_cents,
    })),
    pix: pixValido
      ? {
          brcode: pedido.qr_code_text as string,
          qrCodeImage: pedido.qr_code_image,
          expiresAt: Number.isFinite(vence) ? vence : null,
        }
      : null,
  };
}
