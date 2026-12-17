import { clearUserToken, getUserToken } from "../../utils/auth/userSession";
import { SessionExpiredError } from "../Peregrino/api";

/**
 * Conversa da Loja com a API (migration 041).
 *
 * A vitrine é pública; comprar e ver pedidos exige conta. Preço e total vêm
 * SEMPRE do servidor: a tela só mostra.
 */

export interface ShopVariant {
  id: string;
  label: string;
  /** null = sem controle de estoque (pré-venda). */
  available: number | null;
}

export interface ShopProduct {
  id: string;
  slug: string;
  name: string;
  description: string;
  imageUrl: string | null;
  priceCents: number;
  variants: ShopVariant[];
  soldOut: boolean;
}

export interface ShopCatalog {
  open: boolean;
  pickup: { year: number; walk: string; label: string };
  products: ShopProduct[];
}

export interface ShopOrder {
  id: string;
  code: string;
  status: "PENDING" | "PAID" | "CANCELED";
  amountCents: number;
  createdAt: string;
  paidAt: string | null;
  canceledAt: string | null;
  pickedUpAt: string | null;
  pickup: { year: number; walk: string; label: string };
  items: Array<{
    variantId: string;
    productName: string;
    variantLabel: string;
    qty: number;
    unitPriceCents: number;
  }>;
  pix: { brcode: string; qrCodeImage: string | null; expiresAt: number | null } | null;
}

export interface CartLine {
  variantId: string;
  qty: number;
}

export function formatPrice(cents: number): string {
  return (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

export class ShopApiError extends Error {
  variantId?: string;
  constructor(code: string, variantId?: string) {
    super(code);
    this.name = "ShopApiError";
    this.variantId = variantId;
  }
}

async function authed<T>(path: string, init?: RequestInit): Promise<T> {
  const token = getUserToken();
  if (!token) throw new SessionExpiredError();

  const response = await fetch(path, {
    ...init,
    headers: {
      ...(init?.body ? { "Content-Type": "application/json" } : {}),
      Authorization: `Bearer ${token}`,
    },
  });
  if (response.status === 401 || response.status === 403) {
    clearUserToken();
    throw new SessionExpiredError();
  }
  const data = (await response.json().catch(() => ({}))) as T & { error?: string; variantId?: string };
  if (!response.ok) throw new ShopApiError(data.error || "request_failed", data.variantId);
  return data;
}

export async function fetchCatalog(): Promise<ShopCatalog> {
  const response = await fetch("/api/loja");
  if (!response.ok) throw new ShopApiError("shop_unavailable");
  return (await response.json()) as ShopCatalog;
}

export function fetchMyOrders(): Promise<{ orders: ShopOrder[] }> {
  return authed("/api/me/loja");
}

export function createOrder(items: CartLine[]): Promise<{ order: ShopOrder }> {
  return authed("/api/me/loja", {
    method: "POST",
    body: JSON.stringify({ items, acceptsPickup: true }),
  });
}

export function cancelOrder(id: string): Promise<{ canceled: boolean }> {
  return authed("/api/me/loja/cancelar", { method: "POST", body: JSON.stringify({ id }) });
}

const CART_KEY = "loja_carrinho";

/** O carrinho sobrevive ao login: quem vai a /entrar no meio da compra volta com ele. */
export function loadCart(): CartLine[] {
  try {
    const raw = JSON.parse(localStorage.getItem(CART_KEY) || "[]");
    return Array.isArray(raw)
      ? raw.filter(
          (l): l is CartLine =>
            typeof l?.variantId === "string" && Number.isInteger(l?.qty) && l.qty > 0
        )
      : [];
  } catch {
    return [];
  }
}

export function saveCart(cart: CartLine[]): void {
  try {
    if (cart.length) localStorage.setItem(CART_KEY, JSON.stringify(cart));
    else localStorage.removeItem(CART_KEY);
  } catch {
    // Navegação privada sem localStorage: o carrinho só não sobrevive ao login.
  }
}

export function messageForShopError(error: unknown): string {
  if (!(error instanceof Error)) return "Algo deu errado. Tente de novo.";
  const map: Record<string, string> = {
    pickup_not_accepted: "Confirme que a retirada é no dia da caminhada.",
    invalid_cart: "O carrinho tem algo estranho. Esvazie e monte de novo.",
    profile_name_missing: "Preencha seu nome no perfil antes de comprar: é ele que conferimos na retirada.",
    too_many_pending_orders:
      "Você já tem pedidos esperando pagamento. Pague ou cancele um deles antes de abrir outro.",
    product_unavailable: "Um dos produtos saiu da loja. Tire-o do carrinho e tente de novo.",
    out_of_stock: "Um dos produtos acabou (ou não tem a quantidade pedida). Ajuste o carrinho.",
    payment_provider_not_configured: "O pagamento ainda não está disponível. Tente mais tarde.",
    payment_creation_failed: "Não conseguimos gerar o PIX agora. Tente de novo em instantes.",
    order_persistence_failed: "Não conseguimos registrar o pedido. Nada foi cobrado; tente de novo.",
    order_not_pending: "Este pedido não está mais aguardando pagamento.",
    payment_already_processing:
      "O pagamento deste pedido já está sendo processado, então ele não pode ser cancelado.",
    shop_unavailable: "A loja não carregou. Tente de novo.",
  };
  return map[error.message] || "Algo deu errado. Tente de novo.";
}
