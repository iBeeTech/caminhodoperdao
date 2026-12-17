import React from "react";
import { Link } from "react-router-dom";
import { Header } from "../../components";
import { theme } from "../../styles/theme";
import { getUserToken, subscribeUserSession } from "../../utils/auth/userSession";
import { SessionExpiredError } from "../Peregrino/api";
import {
  CartLine,
  ShopCatalog,
  ShopOrder,
  ShopProduct,
  cancelOrder,
  createOrder,
  fetchCatalog,
  fetchMyOrders,
  formatPrice,
  loadCart,
  messageForShopError,
  saveCart,
} from "./api";

/**
 * `/loja` — Loja do Caminho do Perdão (bloco 10 do Planning.md).
 *
 * - A vitrine é pública. Comprar exige conta: o pedido fica em "Meus pedidos"
 *   e é pelo nome da conta que a organização confere na retirada.
 * - Só retirada no evento. A tela diz isso no topo, de novo no carrinho, e a
 *   pessoa marca que entendeu ANTES de gerar o PIX.
 * - Só PIX da Woovi, por enquanto (cartão depois da Quaresma).
 */

const c = theme.colors;

const s: Record<string, React.CSSProperties> = {
  page: { maxWidth: 1080, margin: "0 auto", padding: "24px 16px 64px", color: c.text },
  title: { margin: "8px 0 4px", fontSize: 28, color: c.primary },
  lead: { margin: "0 0 16px", color: c.muted, lineHeight: 1.6 },
  pickupBanner: {
    padding: "12px 16px",
    borderRadius: theme.radius.md,
    background: c.goldSoft,
    border: `1px solid ${c.goldDark}`,
    margin: "0 0 20px",
    lineHeight: 1.6,
    fontSize: 15,
  },
  layout: { display: "flex", gap: 24, alignItems: "flex-start", flexWrap: "wrap" },
  grid: {
    flex: "1 1 560px",
    display: "grid",
    gridTemplateColumns: "repeat(auto-fill, minmax(230px, 1fr))",
    gap: 16,
  },
  card: {
    background: c.surface,
    border: `1px solid ${c.border}`,
    borderRadius: theme.radius.lg,
    overflow: "hidden",
    display: "flex",
    flexDirection: "column",
  },
  image: { width: "100%", aspectRatio: "1 / 1", objectFit: "cover", background: c.background },
  noImage: {
    width: "100%",
    aspectRatio: "1 / 1",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    background: c.background,
    color: c.muted,
    fontSize: 13,
  },
  cardBody: { padding: 14, display: "flex", flexDirection: "column", gap: 8, flex: 1 },
  productName: { margin: 0, fontSize: 17, color: c.primary },
  price: { margin: 0, fontWeight: 700, fontSize: 18 },
  description: { margin: 0, color: c.muted, fontSize: 14, lineHeight: 1.5, whiteSpace: "pre-line" },
  row: { display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" },
  select: {
    padding: "8px 10px",
    borderRadius: theme.radius.sm,
    border: `1px solid ${c.border}`,
    font: "inherit",
    fontSize: 14,
  },
  qty: {
    width: 64,
    padding: "8px 10px",
    borderRadius: theme.radius.sm,
    border: `1px solid ${c.border}`,
    font: "inherit",
    fontSize: 14,
  },
  button: {
    padding: "10px 18px",
    borderRadius: theme.radius.pill,
    border: "none",
    background: c.primary,
    color: c.surface,
    fontWeight: 700,
    cursor: "pointer",
    fontSize: 14,
  },
  ghost: {
    padding: "6px 12px",
    borderRadius: theme.radius.pill,
    border: `1px solid ${c.border}`,
    background: c.surface,
    color: c.text,
    cursor: "pointer",
    fontSize: 13,
  },
  soldOut: { color: c.error, fontWeight: 700, fontSize: 14 },
  few: { color: c.goldDark, fontWeight: 700, fontSize: 13 },
  cart: {
    flex: "0 1 340px",
    position: "sticky",
    top: 90,
    background: c.surface,
    border: `1px solid ${c.border}`,
    borderRadius: theme.radius.lg,
    padding: 16,
  },
  cartTitle: { margin: "0 0 10px", fontSize: 18, color: c.primary },
  cartLine: {
    display: "flex",
    justifyContent: "space-between",
    gap: 8,
    padding: "8px 0",
    borderBottom: `1px solid ${c.border}`,
    fontSize: 14,
  },
  total: { display: "flex", justifyContent: "space-between", fontWeight: 700, margin: "12px 0" },
  check: { display: "flex", gap: 8, alignItems: "flex-start", fontSize: 14, lineHeight: 1.5, margin: "8px 0 12px" },
  error: { color: c.error, fontSize: 14, margin: "8px 0" },
  notice: {
    padding: 20,
    borderRadius: theme.radius.lg,
    background: c.surface,
    border: `1px solid ${c.border}`,
    textAlign: "center",
    lineHeight: 1.6,
  },
  section: { marginTop: 40 },
  sectionTitle: { fontSize: 22, color: c.primary, margin: "0 0 12px" },
  order: {
    background: c.surface,
    border: `1px solid ${c.border}`,
    borderRadius: theme.radius.md,
    padding: 14,
    marginBottom: 12,
    fontSize: 14,
    lineHeight: 1.6,
  },
  qr: { display: "block", width: 200, height: 200, margin: "10px auto", background: "#fff" },
  copyInput: {
    flex: "1 1 220px",
    minWidth: 0,
    padding: "8px 10px",
    borderRadius: theme.radius.sm,
    border: `1px solid ${c.border}`,
    fontSize: 12,
    fontFamily: "monospace",
  },
  small: { fontSize: 12, color: c.muted, margin: "6px 0 0" },
};

const STATUS_LABEL: Record<ShopOrder["status"], { text: string; color: string }> = {
  PENDING: { text: "Aguardando pagamento", color: c.goldDark },
  PAID: { text: "Pago", color: c.success },
  CANCELED: { text: "Cancelado", color: c.muted },
};

const POLL_MS = 10_000;

function variantName(product: ShopProduct, variantId: string): string {
  const v = product.variants.find(x => x.id === variantId);
  return v && v.label ? `${product.name} (${v.label})` : product.name;
}

/** Um produto da vitrine, com escolha de variação e quantidade. */
const ProductCard: React.FC<{ product: ShopProduct; onAdd: (line: CartLine, max: number) => void }> = ({
  product,
  onAdd,
}) => {
  const usable = product.variants.filter(v => v.available === null || v.available > 0);
  const [variantId, setVariantId] = React.useState(usable[0]?.id ?? "");
  const [qty, setQty] = React.useState(1);
  const chosen = product.variants.find(v => v.id === variantId);
  const hasChoice = product.variants.length > 1 || Boolean(product.variants[0]?.label);
  // O servidor recusa mais de 20 por linha, e mais do que o saldo: a tela
  // segue os dois limites para não montar carrinho que volta recusado.
  const max = Math.min(20, chosen?.available ?? 20);

  return (
    <article style={s.card}>
      {product.imageUrl ? (
        <img style={s.image} src={product.imageUrl} alt={product.name} loading="lazy" />
      ) : (
        <div style={s.noImage} aria-hidden="true">
          Sem foto
        </div>
      )}
      <div style={s.cardBody}>
        <h3 style={s.productName}>{product.name}</h3>
        <p style={s.price}>{formatPrice(product.priceCents)}</p>
        {product.description && <p style={s.description}>{product.description}</p>}

        {product.soldOut ? (
          <p style={s.soldOut}>Esgotado</p>
        ) : (
          <>
            <div style={s.row}>
              {hasChoice && (
                <select
                  style={s.select}
                  value={variantId}
                  onChange={e => setVariantId(e.target.value)}
                  aria-label={`Opção de ${product.name}`}
                >
                  {product.variants.map(v => (
                    <option key={v.id} value={v.id} disabled={v.available !== null && v.available <= 0}>
                      {v.label || "Único"}
                      {v.available !== null && v.available <= 0 ? " (esgotado)" : ""}
                    </option>
                  ))}
                </select>
              )}
              <input
                style={s.qty}
                type="number"
                min={1}
                max={max}
                value={qty}
                onChange={e => setQty(Math.max(1, Math.min(20, Number(e.target.value) || 1)))}
                aria-label={`Quantidade de ${product.name}`}
              />
            </div>
            {chosen?.available !== null && chosen?.available !== undefined && chosen.available <= 5 && (
              <p style={s.few}>
                {chosen.available === 1 ? "Última unidade" : `Últimas ${chosen.available} unidades`}
              </p>
            )}
            <button
              type="button"
              style={s.button}
              disabled={!chosen}
              onClick={() => chosen && onAdd({ variantId: chosen.id, qty: Math.min(qty, max) }, max)}
            >
              Adicionar ao carrinho
            </button>
          </>
        )}
      </div>
    </article>
  );
};

/** PIX de um pedido pendente: QR, copia e cola e validade. */
const OrderPix: React.FC<{ order: ShopOrder }> = ({ order }) => {
  const [copied, setCopied] = React.useState(false);
  if (!order.pix) return null;
  const pix = order.pix;

  return (
    <div>
      <p style={{ margin: "8px 0 0" }}>
        Pague <strong>{formatPrice(order.amountCents)}</strong> com PIX. Abra o app do seu banco e leia o
        QR code, ou use o “copia e cola”.
      </p>
      {pix.qrCodeImage && <img style={s.qr} src={pix.qrCodeImage} alt="QR code do PIX do pedido" />}
      <div style={s.row}>
        <input
          style={s.copyInput}
          value={pix.brcode}
          readOnly
          aria-label="Código PIX copia e cola"
          onFocus={e => e.currentTarget.select()}
        />
        <button
          type="button"
          style={s.button}
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(pix.brcode);
              setCopied(true);
              window.setTimeout(() => setCopied(false), 2500);
            } catch {
              setCopied(false);
            }
          }}
        >
          {copied ? "Copiado!" : "Copiar código"}
        </button>
      </div>
      {pix.expiresAt && (
        <p style={s.small}>
          O PIX vale até{" "}
          {new Date(pix.expiresAt).toLocaleString("pt-BR", {
            day: "2-digit",
            month: "2-digit",
            hour: "2-digit",
            minute: "2-digit",
          })}
          . Enquanto isso os produtos ficam guardados para você; depois, voltam para a loja. A confirmação
          aparece aqui sozinha.
        </p>
      )}
    </div>
  );
};

const Loja: React.FC = () => {
  const [catalog, setCatalog] = React.useState<ShopCatalog | null>(null);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [cart, setCart] = React.useState<CartLine[]>(() => loadCart());
  const [acceptsPickup, setAcceptsPickup] = React.useState(false);
  const [isLoggedIn, setIsLoggedIn] = React.useState(() => Boolean(getUserToken()));
  const [orders, setOrders] = React.useState<ShopOrder[]>([]);
  const [isBusy, setIsBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const ordersRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => subscribeUserSession(() => setIsLoggedIn(Boolean(getUserToken()))), []);
  React.useEffect(() => saveCart(cart), [cart]);

  const loadCatalog = React.useCallback(async () => {
    try {
      setCatalog(await fetchCatalog());
      setLoadError(null);
    } catch (e) {
      setLoadError(messageForShopError(e));
    }
  }, []);

  const loadOrders = React.useCallback(async () => {
    if (!getUserToken()) return;
    try {
      setOrders((await fetchMyOrders()).orders);
    } catch (e) {
      if (e instanceof SessionExpiredError) setIsLoggedIn(false);
    }
  }, []);

  React.useEffect(() => {
    loadCatalog();
  }, [loadCatalog]);

  React.useEffect(() => {
    if (isLoggedIn) loadOrders();
    else setOrders([]);
  }, [isLoggedIn, loadOrders]);

  // Enquanto houver PIX aberto, reconsulta: o webhook marca pago e a tela troca.
  const hasPending = orders.some(o => o.status === "PENDING");
  React.useEffect(() => {
    if (!hasPending) return;
    const id = window.setInterval(loadOrders, POLL_MS);
    return () => window.clearInterval(id);
  }, [hasPending, loadOrders]);

  // Linhas do carrinho com produto e preço da vitrine. Linha cujo produto saiu
  // da loja some daqui (e do carrinho, no próximo efeito).
  const priced = React.useMemo(() => {
    if (!catalog) return [];
    return cart.flatMap(line => {
      const product = catalog.products.find(p => p.variants.some(v => v.id === line.variantId));
      return product ? [{ ...line, product, subtotal: product.priceCents * line.qty }] : [];
    });
  }, [cart, catalog]);

  React.useEffect(() => {
    if (catalog && priced.length !== cart.length) {
      setCart(priced.map(({ variantId, qty }) => ({ variantId, qty })));
    }
  }, [catalog, priced, cart.length]);

  const total = priced.reduce((sum, l) => sum + l.subtotal, 0);

  const addToCart = (line: CartLine, max: number) => {
    setError(null);
    setCart(current => {
      const existing = current.find(l => l.variantId === line.variantId);
      if (existing) {
        return current.map(l =>
          l.variantId === line.variantId ? { ...l, qty: Math.min(max, l.qty + line.qty) } : l
        );
      }
      return [...current, line];
    });
  };

  const removeFromCart = (variantId: string) =>
    setCart(current => current.filter(l => l.variantId !== variantId));

  const checkout = async () => {
    setIsBusy(true);
    setError(null);
    try {
      await createOrder(cart);
      setCart([]);
      setAcceptsPickup(false);
      await Promise.all([loadOrders(), loadCatalog()]);
      ordersRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    } catch (e) {
      if (e instanceof SessionExpiredError) {
        setIsLoggedIn(false);
        return;
      }
      setError(messageForShopError(e));
      // Saldo mudou: atualiza a vitrine para a pessoa ver o que acabou.
      loadCatalog();
    } finally {
      setIsBusy(false);
    }
  };

  const cancel = async (order: ShopOrder) => {
    if (!window.confirm(`Cancelar o pedido ${order.code}? Os produtos voltam para a loja.`)) return;
    try {
      await cancelOrder(order.id);
    } catch (e) {
      window.alert(messageForShopError(e));
    }
    await Promise.all([loadOrders(), loadCatalog()]);
  };

  const pickupLabel = catalog?.pickup.label ?? "próxima caminhada";

  return (
    <>
      <Header />
      <main style={s.page}>
        <h1 style={s.title}>Loja do Caminho do Perdão</h1>
        <p style={s.lead}>Produtos do Caminho, para levar a caminhada com você.</p>

        <div style={s.pickupBanner} role="note">
          <strong>Retirada somente no evento.</strong> Os pedidos são entregues na{" "}
          <strong>{pickupLabel}</strong>, no credenciamento, a quem fez a compra. Não enviamos pelo correio.
        </div>

        {loadError && <p style={s.error}>{loadError}</p>}
        {!catalog && !loadError && <p>Carregando a loja...</p>}

        {catalog && !catalog.open && (
          <div style={s.notice}>
            <strong>A loja está em preparação.</strong>
            <br />
            Em breve os produtos aparecem aqui.
          </div>
        )}

        {catalog && catalog.open && (
          <div style={s.layout}>
            <section style={s.grid} aria-label="Produtos">
              {catalog.products.map(product => (
                <ProductCard key={product.id} product={product} onAdd={addToCart} />
              ))}
            </section>

            <aside style={s.cart} aria-label="Carrinho">
              <h2 style={s.cartTitle}>Carrinho</h2>
              {priced.length === 0 ? (
                <p style={{ margin: 0, color: c.muted, fontSize: 14 }}>Seu carrinho está vazio.</p>
              ) : (
                <>
                  {priced.map(line => (
                    <div key={line.variantId} style={s.cartLine}>
                      <span>
                        {line.qty}× {variantName(line.product, line.variantId)}
                        <br />
                        <button type="button" style={{ ...s.ghost, marginTop: 4 }} onClick={() => removeFromCart(line.variantId)}>
                          Tirar
                        </button>
                      </span>
                      <span>{formatPrice(line.subtotal)}</span>
                    </div>
                  ))}
                  <div style={s.total}>
                    <span>Total</span>
                    <span>{formatPrice(total)}</span>
                  </div>

                  {isLoggedIn ? (
                    <>
                      <label style={s.check}>
                        <input
                          type="checkbox"
                          checked={acceptsPickup}
                          onChange={e => setAcceptsPickup(e.target.checked)}
                        />
                        <span>
                          Entendi que vou retirar na <strong>{pickupLabel}</strong>, no credenciamento, e que
                          não há envio pelo correio.
                        </span>
                      </label>
                      <button
                        type="button"
                        style={{ ...s.button, width: "100%", opacity: acceptsPickup && !isBusy ? 1 : 0.6 }}
                        disabled={!acceptsPickup || isBusy}
                        onClick={checkout}
                      >
                        {isBusy ? "Gerando o PIX..." : "Pagar com PIX"}
                      </button>
                    </>
                  ) : (
                    <p style={{ fontSize: 14, lineHeight: 1.6, margin: 0 }}>
                      Para comprar, <Link to="/entrar?voltar=/loja">entre na sua conta</Link>. Seu carrinho fica
                      guardado.
                    </p>
                  )}
                </>
              )}
              {error && <p style={s.error}>{error}</p>}
            </aside>
          </div>
        )}

        {isLoggedIn && orders.length > 0 && (
          <section style={s.section} ref={ordersRef} aria-label="Meus pedidos">
            <h2 style={s.sectionTitle}>Meus pedidos</h2>
            {orders.map(order => (
              <div key={order.id} style={s.order}>
                <div style={{ ...s.row, justifyContent: "space-between" }}>
                  <strong>Pedido {order.code}</strong>
                  <span style={{ color: STATUS_LABEL[order.status].color, fontWeight: 700 }}>
                    {order.status === "PAID" && order.pickedUpAt ? "Retirado" : STATUS_LABEL[order.status].text}
                  </span>
                </div>
                <ul style={{ margin: "6px 0", paddingLeft: 18 }}>
                  {order.items.map(item => (
                    <li key={item.variantId}>
                      {item.qty}× {item.productName}
                      {item.variantLabel ? ` (${item.variantLabel})` : ""} ·{" "}
                      {formatPrice(item.unitPriceCents * item.qty)}
                    </li>
                  ))}
                </ul>
                <div>
                  Total: <strong>{formatPrice(order.amountCents)}</strong> · Retirada na {order.pickup.label}
                </div>
                {order.status === "PAID" && !order.pickedUpAt && (
                  <p style={s.small}>
                    Pago. Diga seu nome e o código <strong>{order.code}</strong> no credenciamento para retirar.
                  </p>
                )}
                {order.status === "PENDING" && (
                  <>
                    <OrderPix order={order} />
                    <button type="button" style={{ ...s.ghost, marginTop: 10 }} onClick={() => cancel(order)}>
                      Cancelar pedido
                    </button>
                  </>
                )}
              </div>
            ))}
          </section>
        )}
      </main>
    </>
  );
};

export default Loja;
