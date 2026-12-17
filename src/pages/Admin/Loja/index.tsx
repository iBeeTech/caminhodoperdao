import React from "react";
import AuthNotice from "../AuthNotice";
import { getAdminToken } from "../../../utils/auth/adminSession";

/**
 * `/admin/loja` — cadastro de produtos e entrega dos pedidos (bloco 10).
 *
 * Duas abas:
 * - Produtos: criar, editar preço/estoque/variações, foto, ativar e desativar.
 *   Produto nasce INATIVO; a loja só aparece aberta quando há produto ativo.
 * - Pedidos: lista com filtro, resumo "a separar" (pago e não retirado) e o
 *   botão de retirada para usar no credenciamento.
 */

interface AdminVariant {
  id: string | null;
  label: string;
  stock: number | null;
  isActive: boolean;
  paidQty?: number;
  pendingQty?: number;
}

interface AdminProduct {
  id: string;
  slug: string;
  name: string;
  description: string;
  imageUrl: string | null;
  priceCents: number;
  isActive: boolean;
  sortOrder: number;
  variants: AdminVariant[];
}

interface AdminOrder {
  id: string;
  code: string;
  name: string;
  email: string;
  status: "PENDING" | "PAID" | "CANCELED";
  amountCents: number;
  pickup: string;
  createdAt: string;
  paidAt: string | null;
  pickedUpAt: string | null;
  pickedUpBy: string | null;
  items: Array<{ productName: string; variantLabel: string; qty: number; unitPriceCents: number }>;
}

interface Draft {
  id: string | null;
  name: string;
  description: string;
  price: string;
  isActive: boolean;
  sortOrder: number;
  /** `stockBase`: o saldo que a tela mostrou ao abrir (ver PUT do produto). */
  variants: Array<{ id: string | null; label: string; stock: string; stockBase?: number | null; isActive: boolean }>;
}

const EMPTY_DRAFT: Draft = {
  id: null,
  name: "",
  description: "",
  price: "",
  isActive: false,
  sortOrder: 0,
  variants: [{ id: null, label: "", stock: "", isActive: true }],
};

const s: Record<string, React.CSSProperties> = {
  page: { padding: "24px 20px 60px", maxWidth: 1180, margin: "0 auto" },
  title: { fontSize: 24, margin: "0 0 6px", color: "#1d1d1f" },
  subtitle: { margin: "0 0 16px", color: "#4b5563", fontSize: 14, lineHeight: 1.5 },
  tabs: { display: "flex", gap: 8, margin: "0 0 18px" },
  tab: {
    padding: "0.5rem 1rem",
    borderRadius: 999,
    border: "1px solid #d1d5db",
    background: "#fff",
    cursor: "pointer",
    fontWeight: 600,
  },
  tabOn: { background: "#1d2c5e", color: "#fff", borderColor: "#1d2c5e" },
  card: {
    background: "#fff",
    border: "1px solid #e5e7eb",
    borderRadius: 12,
    padding: 16,
    marginBottom: 14,
  },
  row: { display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" },
  input: {
    padding: "0.5rem 0.7rem",
    borderRadius: 8,
    border: "1px solid #d1d5db",
    font: "inherit",
    fontSize: "0.9rem",
    minWidth: 0,
  },
  label: { display: "flex", flexDirection: "column", gap: 4, fontSize: 12.5, color: "#4b5563", fontWeight: 600 },
  button: {
    padding: "0.5rem 1rem",
    borderRadius: 8,
    border: "1px solid #1f7a3d",
    background: "#1f7a3d",
    color: "#fff",
    fontWeight: 700,
    fontSize: "0.88rem",
    cursor: "pointer",
  },
  ghost: {
    padding: "0.4rem 0.7rem",
    borderRadius: 8,
    border: "1px solid #d1d5db",
    background: "#fff",
    color: "#374151",
    fontWeight: 600,
    fontSize: "0.8rem",
    cursor: "pointer",
  },
  thumb: { width: 72, height: 72, objectFit: "cover", borderRadius: 8, background: "#f3f4f6" },
  table: { width: "100%", borderCollapse: "collapse", fontSize: 13.5 },
  th: {
    textAlign: "left",
    padding: "8px 10px",
    borderBottom: "1px solid #e5e7eb",
    color: "#6b7280",
    fontSize: 11.5,
    textTransform: "uppercase",
  },
  td: { padding: "10px", borderBottom: "1px solid #f1f1f3", verticalAlign: "top" },
  meta: { color: "#6b7280", fontSize: 12 },
  error: { color: "#b91c1c", fontSize: 13.5, margin: "8px 0" },
  ok: { color: "#166534", fontSize: 13.5, margin: "8px 0" },
  aviso: {
    background: "#fff7ed",
    border: "1px solid #fed7aa",
    borderRadius: 12,
    padding: 12,
    marginBottom: 16,
    color: "#7c2d12",
    fontSize: 13.5,
    lineHeight: 1.5,
  },
};

const STATUS: Record<AdminOrder["status"], { text: string; style: React.CSSProperties }> = {
  PAID: { text: "Pago", style: { color: "#166534", background: "#dcfce7" } },
  PENDING: { text: "Aguardando PIX", style: { color: "#92400e", background: "#fef3c7" } },
  CANCELED: { text: "Cancelado", style: { color: "#b91c1c", background: "#fee2e2" } },
};

const ERROS: Record<string, string> = {
  invalid_name: "Nome precisa ter de 2 a 80 letras.",
  description_too_long: "Descrição longa demais (máx. 1000).",
  invalid_price: "Preço inválido. Use reais, ex.: 45,90.",
  too_many_variants: "Máximo de 30 variações.",
  invalid_variant_label: "Nome da variação longo demais (máx. 30).",
  duplicate_variant_label: "Há duas variações com o mesmo nome.",
  invalid_stock: "Estoque precisa ser um número inteiro (ou vazio para pré-venda).",
  empty_variant_label: "Com mais de uma variação, todas precisam de nome (ex.: P, M, G).",
  active_product_needs_variant: "Produto ativo precisa de ao menos uma variação ativa.",
  invalid_image: "Use foto JPG, PNG ou WEBP.",
  image_too_large: "Foto grande demais.",
  order_not_paid: "Só pedido pago pode ser retirado.",
  already_picked_up: "Este pedido já foi retirado.",
  variant_label_in_use:
    "Já existe uma variação com esse nome neste produto (talvez fora de venda). Reative-a em vez de criar outra.",
  stock_mode_change_with_pending:
    "Há pedidos aguardando PIX desta variação. Espere pagarem ou vencerem antes de trocar entre pré-venda e estoque.",
  variant_not_found: "Uma variação não existe mais. Recarregue a página.",
  product_not_found: "Produto não encontrado. Recarregue a página.",
};

function reais(cents: number): string {
  return (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

function dataHora(valor: string | null): string {
  if (!valor) return "—";
  const d = new Date(valor.includes("T") ? valor : `${valor.replace(" ", "T")}Z`);
  return Number.isNaN(d.getTime()) ? "—" : d.toLocaleString("pt-BR");
}

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const token = getAdminToken();
  const response = await fetch(path, {
    ...init,
    headers: {
      ...(init?.body ? { "Content-Type": "application/json" } : {}),
      Authorization: `Bearer ${token ?? ""}`,
    },
  });
  const data = (await response.json().catch(() => ({}))) as T & { error?: string };
  if (!response.ok) throw new Error(data.error || "request_failed");
  return data;
}

/** Reduz a foto no navegador (lado maior 1200px, JPEG) antes de subir. */
function resizeImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("invalid_image"));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("invalid_image"));
      img.onload = () => {
        const max = 1200;
        const scale = Math.min(1, max / Math.max(img.width, img.height));
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext("2d");
        if (!ctx) return reject(new Error("invalid_image"));
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL("image/jpeg", 0.85));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

function draftFrom(p: AdminProduct): Draft {
  return {
    id: p.id,
    name: p.name,
    description: p.description,
    price: (p.priceCents / 100).toFixed(2).replace(".", ","),
    isActive: p.isActive,
    sortOrder: p.sortOrder,
    variants: p.variants.map(v => ({
      id: v.id,
      label: v.label,
      stock: v.stock === null ? "" : String(v.stock),
      stockBase: v.stock,
      isActive: v.isActive,
    })),
  };
}

const ProductEditor: React.FC<{ initial: Draft; onSaved: () => void; onCancel: () => void }> = ({
  initial,
  onSaved,
  onCancel,
}) => {
  const [draft, setDraft] = React.useState<Draft>(initial);
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);

  const setVariant = (i: number, patch: Partial<Draft["variants"][number]>) =>
    setDraft(d => ({ ...d, variants: d.variants.map((v, j) => (j === i ? { ...v, ...patch } : v)) }));

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const body = {
        id: draft.id,
        name: draft.name,
        description: draft.description,
        price: draft.price,
        isActive: draft.isActive,
        sortOrder: draft.sortOrder,
        variants: draft.variants
          .filter(v => v.id || v.label.trim() || draft.variants.length === 1)
          .map(v => ({
            id: v.id,
            label: v.label,
            stock: v.stock.trim() === "" ? null : Number(v.stock),
            // Só nas que já existem: o servidor aplica a diferença sobre o saldo atual.
            ...(v.id ? { stockBase: v.stockBase ?? null } : {}),
            isActive: v.isActive,
          })),
      };
      await api("/api/admin/loja/produtos", { method: draft.id ? "PUT" : "POST", body: JSON.stringify(body) });
      onSaved();
    } catch (e) {
      setError(ERROS[(e as Error).message] ?? "Não foi possível salvar.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div style={{ ...s.card, borderColor: "#1d2c5e" }}>
      <div style={s.row}>
        <label style={{ ...s.label, flex: "2 1 240px" }}>
          Nome
          <input style={s.input} value={draft.name} onChange={e => setDraft({ ...draft, name: e.target.value })} />
        </label>
        <label style={{ ...s.label, flex: "0 1 120px" }}>
          Preço (R$)
          <input
            style={s.input}
            value={draft.price}
            placeholder="45,90"
            onChange={e => setDraft({ ...draft, price: e.target.value })}
          />
        </label>
        <label style={{ ...s.label, flex: "0 1 90px" }}>
          Ordem
          <input
            style={s.input}
            type="number"
            value={draft.sortOrder}
            onChange={e => setDraft({ ...draft, sortOrder: Number(e.target.value) || 0 })}
          />
        </label>
      </div>
      <label style={{ ...s.label, marginTop: 10 }}>
        Descrição
        <textarea
          style={{ ...s.input, minHeight: 70 }}
          value={draft.description}
          onChange={e => setDraft({ ...draft, description: e.target.value })}
        />
      </label>

      <p style={{ ...s.meta, margin: "12px 0 6px" }}>
        Variações (tamanho, cor). Produto sem variação: deixe uma linha com o nome vazio. Estoque vazio = pré-venda,
        sem limite. O estoque é o saldo disponível; se mudar o número, o sistema aplica a diferença sobre o saldo
        atual, sem desfazer pedidos feitos enquanto esta tela estava aberta.
      </p>
      {draft.variants.map((v, i) => (
        <div key={v.id ?? `novo-${i}`} style={{ ...s.row, marginBottom: 6 }}>
          <input
            style={{ ...s.input, width: 140 }}
            value={v.label}
            placeholder="ex.: M"
            onChange={e => setVariant(i, { label: e.target.value })}
            aria-label="Nome da variação"
          />
          <input
            style={{ ...s.input, width: 110 }}
            value={v.stock}
            placeholder="estoque"
            inputMode="numeric"
            onChange={e => setVariant(i, { stock: e.target.value })}
            aria-label="Estoque disponível"
          />
          <label style={{ fontSize: 13 }}>
            <input type="checkbox" checked={v.isActive} onChange={e => setVariant(i, { isActive: e.target.checked })} />{" "}
            à venda
          </label>
          {!v.id && draft.variants.length > 1 && (
            <button
              type="button"
              style={s.ghost}
              onClick={() => setDraft(d => ({ ...d, variants: d.variants.filter((_, j) => j !== i) }))}
            >
              Remover
            </button>
          )}
        </div>
      ))}
      <button
        type="button"
        style={s.ghost}
        onClick={() => setDraft(d => ({ ...d, variants: [...d.variants, { id: null, label: "", stock: "", isActive: true }] }))}
      >
        + variação
      </button>

      <label style={{ display: "block", margin: "12px 0", fontSize: 14 }}>
        <input type="checkbox" checked={draft.isActive} onChange={e => setDraft({ ...draft, isActive: e.target.checked })} />{" "}
        <strong>Produto ativo</strong> (aparece na loja)
      </label>

      {error && <p style={s.error}>{error}</p>}
      <div style={s.row}>
        <button type="button" style={s.button} onClick={save} disabled={busy}>
          {busy ? "Salvando..." : "Salvar"}
        </button>
        <button type="button" style={s.ghost} onClick={onCancel}>
          Cancelar
        </button>
      </div>
    </div>
  );
};

const AdminLoja: React.FC = () => {
  const [tab, setTab] = React.useState<"produtos" | "pedidos">("produtos");
  const [products, setProducts] = React.useState<AdminProduct[] | null>(null);
  const [editing, setEditing] = React.useState<Draft | null>(null);
  const [orders, setOrders] = React.useState<AdminOrder[] | null>(null);
  const [toPickUp, setToPickUp] = React.useState<Array<{ productName: string; variantLabel: string; qty: number }>>([]);
  const [status, setStatus] = React.useState("PAID");
  const [q, setQ] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [message, setMessage] = React.useState<string | null>(null);

  const loadProducts = React.useCallback(async () => {
    try {
      setProducts((await api<{ products: AdminProduct[] }>("/api/admin/loja/produtos")).products);
    } catch (e) {
      setError(ERROS[(e as Error).message] ?? "Não foi possível carregar os produtos.");
    }
  }, []);

  const loadOrders = React.useCallback(async () => {
    try {
      const params = new URLSearchParams();
      if (status) params.set("status", status);
      if (q.trim()) params.set("q", q.trim());
      const data = await api<{ orders: AdminOrder[]; toPickUp: typeof toPickUp }>(
        `/api/admin/loja/pedidos?${params.toString()}`
      );
      setOrders(data.orders);
      setToPickUp(data.toPickUp);
    } catch (e) {
      setError(ERROS[(e as Error).message] ?? "Não foi possível carregar os pedidos.");
    }
  }, [status, q]);

  React.useEffect(() => {
    if (!getAdminToken()) return;
    if (tab === "produtos") loadProducts();
    else loadOrders();
    // loadOrders muda com o filtro; a busca por texto só roda no botão.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, status, loadProducts]);

  if (!getAdminToken()) {
    return (
      <div style={s.page}>
        <AuthNotice message="Você precisa estar logado como administrador." />
      </div>
    );
  }

  const uploadImage = async (product: AdminProduct, file: File | undefined) => {
    if (!file) return;
    setError(null);
    try {
      const dataUrl = await resizeImage(file);
      await api("/api/admin/loja/imagem", { method: "POST", body: JSON.stringify({ productId: product.id, dataUrl }) });
      setMessage(`Foto de "${product.name}" atualizada.`);
      loadProducts();
    } catch (e) {
      setError(ERROS[(e as Error).message] ?? "Não foi possível enviar a foto.");
    }
  };

  const pickup = async (order: AdminOrder, action: "pickup" | "undo_pickup") => {
    if (action === "undo_pickup" && !window.confirm(`Desfazer a retirada do pedido ${order.code}?`)) return;
    setError(null);
    try {
      await api("/api/admin/loja/pedidos", { method: "POST", body: JSON.stringify({ id: order.id, action }) });
      loadOrders();
    } catch (e) {
      setError(ERROS[(e as Error).message] ?? "Não foi possível marcar a retirada.");
    }
  };

  const anyActive = products?.some(p => p.isActive);

  return (
    <div style={s.page}>
      <h1 style={s.title}>Loja</h1>
      <p style={s.subtitle}>
        Produtos do Caminho, com pagamento por PIX e retirada só no evento. A loja aparece aberta no site quando há
        pelo menos um produto ativo.
      </p>

      <div style={s.tabs}>
        <button type="button" style={{ ...s.tab, ...(tab === "produtos" ? s.tabOn : {}) }} onClick={() => setTab("produtos")}>
          Produtos
        </button>
        <button type="button" style={{ ...s.tab, ...(tab === "pedidos" ? s.tabOn : {}) }} onClick={() => setTab("pedidos")}>
          Pedidos
        </button>
      </div>

      {error && <p style={s.error}>{error}</p>}
      {message && <p style={s.ok}>{message}</p>}

      {tab === "produtos" && (
        <>
          {products && !anyActive && (
            <div style={s.aviso}>
              Nenhum produto ativo: no site, a loja aparece como “em preparação”. Antes de ativar, vale combinar a
              política de troca e a nota fiscal (venda de produto não é doação).
            </div>
          )}
          {!editing && (
            <button type="button" style={{ ...s.button, marginBottom: 14 }} onClick={() => setEditing({ ...EMPTY_DRAFT })}>
              + Novo produto
            </button>
          )}
          {editing && (
            <ProductEditor
              initial={editing}
              onCancel={() => setEditing(null)}
              onSaved={() => {
                setEditing(null);
                setMessage("Produto salvo.");
                loadProducts();
              }}
            />
          )}

          {products?.length === 0 && <p style={s.meta}>Nenhum produto cadastrado ainda.</p>}
          {products?.map(p => (
            <div key={p.id} style={{ ...s.card, opacity: p.isActive ? 1 : 0.7 }}>
              <div style={{ ...s.row, alignItems: "flex-start" }}>
                {p.imageUrl ? <img style={s.thumb} src={p.imageUrl} alt="" /> : <div style={s.thumb} />}
                <div style={{ flex: 1, minWidth: 200 }}>
                  <strong>{p.name}</strong> · {reais(p.priceCents)}{" "}
                  <span style={{ ...s.meta, fontWeight: 700 }}>{p.isActive ? "ATIVO" : "inativo"}</span>
                  <table style={{ ...s.table, marginTop: 6 }}>
                    <thead>
                      <tr>
                        <th style={s.th}>Variação</th>
                        <th style={s.th}>Disponível</th>
                        <th style={s.th}>Pagos</th>
                        <th style={s.th}>Aguardando PIX</th>
                      </tr>
                    </thead>
                    <tbody>
                      {p.variants.map(v => (
                        <tr key={v.id ?? v.label} style={{ opacity: v.isActive ? 1 : 0.5 }}>
                          <td style={s.td}>{v.label || "Único"}{!v.isActive && " (fora de venda)"}</td>
                          <td style={s.td}>{v.stock === null ? "pré-venda" : v.stock}</td>
                          <td style={s.td}>{v.paidQty ?? 0}</td>
                          <td style={s.td}>{v.pendingQty ?? 0}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                  <button type="button" style={s.ghost} onClick={() => setEditing(draftFrom(p))}>
                    Editar
                  </button>
                  <label style={{ ...s.ghost, textAlign: "center" }}>
                    Trocar foto
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      style={{ display: "none" }}
                      onChange={e => uploadImage(p, e.target.files?.[0])}
                    />
                  </label>
                </div>
              </div>
            </div>
          ))}
        </>
      )}

      {tab === "pedidos" && (
        <>
          <div style={{ ...s.row, marginBottom: 14 }}>
            <select style={s.input} value={status} onChange={e => setStatus(e.target.value)} aria-label="Situação">
              <option value="PAID">Pagos</option>
              <option value="PENDING">Aguardando PIX</option>
              <option value="CANCELED">Cancelados</option>
              <option value="">Todos</option>
            </select>
            <input
              style={{ ...s.input, flex: "1 1 240px" }}
              value={q}
              placeholder="Nome, e-mail ou código do pedido"
              onChange={e => setQ(e.target.value)}
              onKeyDown={e => e.key === "Enter" && loadOrders()}
            />
            <button type="button" style={s.button} onClick={loadOrders}>
              Buscar
            </button>
          </div>

          {toPickUp.length > 0 && (
            <div style={s.card}>
              <strong>A separar</strong> <span style={s.meta}>(pago e ainda não retirado)</span>
              <ul style={{ margin: "6px 0 0", paddingLeft: 18, fontSize: 14 }}>
                {toPickUp.map(i => (
                  <li key={`${i.productName}-${i.variantLabel}`}>
                    {i.qty}× {i.productName}
                    {i.variantLabel ? ` (${i.variantLabel})` : ""}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div style={{ ...s.card, padding: 0, overflowX: "auto" }}>
            <table style={s.table}>
              <thead>
                <tr>
                  <th style={s.th}>Pedido</th>
                  <th style={s.th}>Quem</th>
                  <th style={s.th}>Itens</th>
                  <th style={s.th}>Total</th>
                  <th style={s.th}>Situação</th>
                  <th style={s.th}>Retirada</th>
                </tr>
              </thead>
              <tbody>
                {orders?.length === 0 && (
                  <tr>
                    <td style={s.td} colSpan={6}>
                      Nenhum pedido.
                    </td>
                  </tr>
                )}
                {orders?.map(o => (
                  <tr key={o.id}>
                    <td style={s.td}>
                      <strong>{o.code}</strong>
                      <div style={s.meta}>{dataHora(o.createdAt)}</div>
                      <div style={s.meta}>{o.pickup}</div>
                    </td>
                    <td style={s.td}>
                      {o.name}
                      <div style={s.meta}>{o.email}</div>
                    </td>
                    <td style={s.td}>
                      {o.items.map(i => (
                        <div key={`${i.productName}-${i.variantLabel}`}>
                          {i.qty}× {i.productName}
                          {i.variantLabel ? ` (${i.variantLabel})` : ""}
                        </div>
                      ))}
                    </td>
                    <td style={s.td}>{reais(o.amountCents)}</td>
                    <td style={s.td}>
                      <span style={{ ...STATUS[o.status].style, borderRadius: 999, padding: "2px 9px", fontSize: 12, fontWeight: 700 }}>
                        {STATUS[o.status].text}
                      </span>
                    </td>
                    <td style={s.td}>
                      {o.status === "PAID" && !o.pickedUpAt && (
                        <button type="button" style={s.button} onClick={() => pickup(o, "pickup")}>
                          Entregue
                        </button>
                      )}
                      {o.pickedUpAt && (
                        <>
                          <div>{dataHora(o.pickedUpAt)}</div>
                          <div style={s.meta}>{o.pickedUpBy}</div>
                          <button type="button" style={{ ...s.ghost, marginTop: 4 }} onClick={() => pickup(o, "undo_pickup")}>
                            Desfazer
                          </button>
                        </>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
};

export default AdminLoja;
