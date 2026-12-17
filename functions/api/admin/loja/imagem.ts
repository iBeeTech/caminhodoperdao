/// <reference types="@cloudflare/workers-types" />
import { AdminAuthEnv, authorizeAdminRequest } from "../../../_utils/adminAuth";
import { badRequest, json, notFound, serverError } from "../../../_utils/responses";
import { imageUrl, isShopImageKey, productImageKey } from "../../../_utils/shop";

type Env = AdminAuthEnv & { DB: D1Database; PHOTOS: R2Bucket };

/**
 * POST /api/admin/loja/imagem { productId, dataUrl } — foto do produto.
 *
 * A tela já reduz a imagem (lado maior 1200px) antes de subir; o limite aqui é
 * a rede de segurança. Vai para o R2 (mesmo balde das fotos do evento, prefixo
 * "loja/"), e o D1 guarda só a chave. A foto anterior é apagada.
 */

const MAX_BYTES = 2 * 1024 * 1024;

const TIPOS: Record<string, { ext: "jpg" | "png" | "webp"; contentType: string }> = {
  "data:image/jpeg;base64,": { ext: "jpg", contentType: "image/jpeg" },
  "data:image/png;base64,": { ext: "png", contentType: "image/png" },
  "data:image/webp;base64,": { ext: "webp", contentType: "image/webp" },
};

export const onRequestPost: PagesFunction<Env> = async context => {
  const auth = await authorizeAdminRequest(context.request, context.env);
  if (auth instanceof Response) return auth;

  let body: { productId?: unknown; dataUrl?: unknown };
  try {
    body = await context.request.json();
  } catch {
    return badRequest("invalid_json");
  }

  const productId = typeof body.productId === "string" ? body.productId : "";
  const dataUrl = typeof body.dataUrl === "string" ? body.dataUrl : "";
  const prefixo = Object.keys(TIPOS).find(p => dataUrl.startsWith(p));
  if (!productId) return badRequest("invalid_product_id");
  if (!prefixo) return badRequest("invalid_image");

  const base64 = dataUrl.slice(prefixo.length);
  if (Math.floor(base64.length * 0.75) > MAX_BYTES) return badRequest("image_too_large");

  const produto = await context.env.DB.prepare("SELECT id, image_key FROM shop_product WHERE id = ?1")
    .bind(productId)
    .first<{ id: string; image_key: string | null }>();
  if (!produto) return notFound("product_not_found");

  try {
    const tipo = TIPOS[prefixo];
    const bytes = Uint8Array.from(atob(base64), c => c.charCodeAt(0));
    const chave = productImageKey(productId, tipo.ext);

    await context.env.PHOTOS.put(chave, bytes, { httpMetadata: { contentType: tipo.contentType } });
    await context.env.DB.prepare(
      "UPDATE shop_product SET image_key = ?1, updated_at = datetime('now') WHERE id = ?2"
    )
      .bind(chave, productId)
      .run();

    if (produto.image_key && isShopImageKey(produto.image_key)) {
      await context.env.PHOTOS.delete(produto.image_key).catch(() => undefined);
    }

    return json(200, { imageUrl: imageUrl(chave) });
  } catch (erro) {
    console.error("POST /api/admin/loja/imagem falhou:", erro);
    return serverError();
  }
};
