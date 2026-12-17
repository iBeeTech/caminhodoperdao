/// <reference types="@cloudflare/workers-types" />
import { AdminAuthEnv, authorizeAdminRequest } from "../../../_utils/adminAuth";
import { badRequest, conflict, json, notFound, serverError } from "../../../_utils/responses";
import { ProductRow, VariantRow, imageUrl, reaisParaCentavos, slugify } from "../../../_utils/shop";

type Env = AdminAuthEnv & { DB: D1Database };

/**
 * Catálogo da loja, pelo admin.
 *
 * GET  — todos os produtos (ativos ou não), com variações e quanto já saiu.
 * POST — cria um produto. Nasce INATIVO, a não ser que venha `isActive: true`:
 *        cadastrar e publicar são decisões separadas.
 * PUT  — edita produto e variações. Variação que some da lista é DESATIVADA,
 *        não apagada: pedidos antigos apontam para ela.
 *
 * Não existe DELETE de produto pelo mesmo motivo. Para tirar da vitrine,
 * desative.
 */

const MAX_NOME = 80;
const MAX_DESCRICAO = 1000;
const MAX_ROTULO = 30;
const MAX_VARIACOES = 30;
const MAX_ESTOQUE = 100000;

interface VariantInput {
  id: string | null;
  label: string;
  stock: number | null;
  isActive: boolean;
}

interface ProductInput {
  name: string;
  description: string;
  priceCents: number;
  isActive: boolean;
  sortOrder: number;
  variants: VariantInput[];
}

function validar(raw: unknown): { ok: true; value: ProductInput } | { ok: false; error: string } {
  if (typeof raw !== "object" || raw === null) return { ok: false, error: "invalid_product" };
  const r = raw as Record<string, unknown>;

  const name = typeof r.name === "string" ? r.name.trim().replace(/\s+/g, " ") : "";
  if (name.length < 2 || name.length > MAX_NOME) return { ok: false, error: "invalid_name" };

  const description = typeof r.description === "string" ? r.description.trim() : "";
  if (description.length > MAX_DESCRICAO) return { ok: false, error: "description_too_long" };

  const priceCents = reaisParaCentavos(r.price);
  if (!priceCents || priceCents > 10_000_000) return { ok: false, error: "invalid_price" };

  const sortOrder = Number.isInteger(r.sortOrder) ? (r.sortOrder as number) : 0;

  const brutas = Array.isArray(r.variants) ? r.variants : [];
  if (brutas.length > MAX_VARIACOES) return { ok: false, error: "too_many_variants" };

  const variants: VariantInput[] = [];
  const rotulos = new Set<string>();
  for (const item of brutas) {
    if (typeof item !== "object" || item === null) return { ok: false, error: "invalid_variant" };
    const v = item as Record<string, unknown>;
    const label = typeof v.label === "string" ? v.label.trim() : "";
    if (label.length > MAX_ROTULO) return { ok: false, error: "invalid_variant_label" };
    const chave = label.toLowerCase();
    if (rotulos.has(chave)) return { ok: false, error: "duplicate_variant_label" };
    rotulos.add(chave);

    let stock: number | null = null;
    if (v.stock !== null && v.stock !== undefined && v.stock !== "") {
      const n = Number(v.stock);
      if (!Number.isInteger(n) || n < 0 || n > MAX_ESTOQUE) return { ok: false, error: "invalid_stock" };
      stock = n;
    }

    variants.push({
      id: typeof v.id === "string" && v.id ? v.id : null,
      label,
      stock,
      isActive: v.isActive !== false,
    });
  }

  // Produto sem variação tem UMA linha com rótulo vazio (ver migration 041).
  if (!variants.length) variants.push({ id: null, label: "", stock: null, isActive: true });
  // Com mais de uma variação, rótulo vazio não diz nada na tela de compra.
  if (variants.length > 1 && variants.some(v => !v.label)) {
    return { ok: false, error: "empty_variant_label" };
  }

  return {
    ok: true,
    value: { name, description, priceCents, isActive: r.isActive === true, sortOrder, variants },
  };
}

async function slugLivre(DB: D1Database, nome: string, ignorarId?: string): Promise<string> {
  const base = slugify(nome) || "produto";
  for (let i = 0; i < 50; i += 1) {
    const candidato = i === 0 ? base : `${base}-${i + 1}`;
    const existe = await DB.prepare("SELECT id FROM shop_product WHERE slug = ?1")
      .bind(candidato)
      .first<{ id: string }>();
    if (!existe || existe.id === ignorarId) return candidato;
  }
  return `${base}-${crypto.randomUUID().slice(0, 8)}`;
}

/** Grava as variações. Retorna a lista de statements para ir num batch só. */
function statementsDasVariacoes(
  DB: D1Database,
  productId: string,
  variants: VariantInput[],
  existentes: VariantRow[]
): D1PreparedStatement[] {
  const stmts: D1PreparedStatement[] = [];
  const porId = new Map(existentes.map(v => [v.id, v]));
  const porRotulo = new Map(existentes.map(v => [v.label.toLowerCase(), v]));
  const mantidas = new Set<string>();

  variants.forEach((v, ordem) => {
    // Casa pelo id; sem id, pelo rótulo (reativar "M" não cria um segundo "M",
    // que bateria no UNIQUE (product_id, label)).
    const atual = (v.id && porId.get(v.id)) || porRotulo.get(v.label.toLowerCase());
    if (atual) {
      mantidas.add(atual.id);
      stmts.push(
        DB.prepare(
          `UPDATE shop_variant SET label = ?1, stock_qty = ?2, sort_order = ?3, is_active = ?4
            WHERE id = ?5 AND product_id = ?6`
        ).bind(v.label, v.stock, ordem, v.isActive ? 1 : 0, atual.id, productId)
      );
    } else {
      stmts.push(
        DB.prepare(
          `INSERT INTO shop_variant (id, product_id, label, stock_qty, sort_order, is_active)
           VALUES (?1, ?2, ?3, ?4, ?5, ?6)`
        ).bind(crypto.randomUUID(), productId, v.label, v.stock, ordem, v.isActive ? 1 : 0)
      );
    }
  });

  for (const antiga of existentes) {
    if (!mantidas.has(antiga.id)) {
      stmts.push(DB.prepare("UPDATE shop_variant SET is_active = 0 WHERE id = ?1").bind(antiga.id));
    }
  }
  return stmts;
}

export const onRequestGet: PagesFunction<Env> = async context => {
  const auth = await authorizeAdminRequest(context.request, context.env);
  if (auth instanceof Response) return auth;
  const DB = context.env.DB;

  try {
    const [produtos, variacoes, vendidos] = await Promise.all([
      DB.prepare(
        `SELECT id, slug, name, description, image_key, price_cents, is_active, sort_order,
                created_at, updated_at
           FROM shop_product ORDER BY sort_order, name`
      ).all<ProductRow>(),
      DB.prepare(
        `SELECT id, product_id, label, stock_qty, sort_order, is_active
           FROM shop_variant ORDER BY sort_order, label`
      ).all<VariantRow>(),
      DB.prepare(
        `SELECT i.variant_id AS variant_id,
                SUM(CASE WHEN o.status = 'PAID' THEN i.qty ELSE 0 END) AS paid,
                SUM(CASE WHEN o.status = 'PENDING' THEN i.qty ELSE 0 END) AS pending
           FROM shop_order_item i JOIN shop_order o ON o.id = i.order_id
          GROUP BY i.variant_id`
      ).all<{ variant_id: string; paid: number; pending: number }>(),
    ]);

    const saida = new Map((vendidos.results ?? []).map(r => [r.variant_id, r]));
    const porProduto = new Map<string, VariantRow[]>();
    for (const v of variacoes.results ?? []) {
      const lista = porProduto.get(v.product_id) ?? [];
      lista.push(v);
      porProduto.set(v.product_id, lista);
    }

    return json(200, {
      products: (produtos.results ?? []).map(p => ({
        id: p.id,
        slug: p.slug,
        name: p.name,
        description: p.description ?? "",
        imageUrl: imageUrl(p.image_key),
        priceCents: p.price_cents,
        isActive: p.is_active === 1,
        sortOrder: p.sort_order,
        variants: (porProduto.get(p.id) ?? []).map(v => ({
          id: v.id,
          label: v.label,
          stock: v.stock_qty,
          isActive: v.is_active === 1,
          paidQty: saida.get(v.id)?.paid ?? 0,
          pendingQty: saida.get(v.id)?.pending ?? 0,
        })),
      })),
    });
  } catch (erro) {
    console.error("GET /api/admin/loja/produtos falhou:", erro);
    return serverError();
  }
};

export const onRequestPost: PagesFunction<Env> = async context => {
  const auth = await authorizeAdminRequest(context.request, context.env);
  if (auth instanceof Response) return auth;
  const DB = context.env.DB;

  let body: unknown;
  try {
    body = await context.request.json();
  } catch {
    return badRequest("invalid_json");
  }
  const validado = validar(body);
  if (!validado.ok) return badRequest(validado.error);
  const p = validado.value;

  try {
    const id = crypto.randomUUID();
    const slug = await slugLivre(DB, p.name);
    await DB.batch([
      DB.prepare(
        `INSERT INTO shop_product (id, slug, name, description, price_cents, is_active, sort_order)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)`
      ).bind(id, slug, p.name, p.description || null, p.priceCents, p.isActive ? 1 : 0, p.sortOrder),
      ...statementsDasVariacoes(DB, id, p.variants, []),
    ]);
    return json(200, { id, slug });
  } catch (erro) {
    console.error("POST /api/admin/loja/produtos falhou:", erro);
    return serverError();
  }
};

export const onRequestPut: PagesFunction<Env> = async context => {
  const auth = await authorizeAdminRequest(context.request, context.env);
  if (auth instanceof Response) return auth;
  const DB = context.env.DB;

  let body: Record<string, unknown>;
  try {
    body = await context.request.json();
  } catch {
    return badRequest("invalid_json");
  }
  const id = typeof body.id === "string" ? body.id : "";
  if (!id) return badRequest("invalid_product_id");

  const validado = validar(body);
  if (!validado.ok) return badRequest(validado.error);
  const p = validado.value;

  const atual = await DB.prepare("SELECT id, name, slug FROM shop_product WHERE id = ?1")
    .bind(id)
    .first<{ id: string; name: string; slug: string }>();
  if (!atual) return notFound("product_not_found");

  if (p.isActive && p.variants.every(v => !v.isActive)) {
    return conflict("active_product_needs_variant");
  }

  try {
    const { results: existentes } = await DB.prepare(
      "SELECT id, product_id, label, stock_qty, sort_order, is_active FROM shop_variant WHERE product_id = ?1"
    )
      .bind(id)
      .all<VariantRow>();

    // O endereço só muda junto com o nome; editar preço não quebra link salvo.
    const slug = atual.name === p.name ? atual.slug : await slugLivre(DB, p.name, id);

    await DB.batch([
      DB.prepare(
        `UPDATE shop_product
            SET slug = ?1, name = ?2, description = ?3, price_cents = ?4, is_active = ?5,
                sort_order = ?6, updated_at = datetime('now')
          WHERE id = ?7`
      ).bind(slug, p.name, p.description || null, p.priceCents, p.isActive ? 1 : 0, p.sortOrder, id),
      ...statementsDasVariacoes(DB, id, p.variants, existentes ?? []),
    ]);
    return json(200, { id, slug });
  } catch (erro) {
    console.error("PUT /api/admin/loja/produtos falhou:", erro);
    return serverError();
  }
};
