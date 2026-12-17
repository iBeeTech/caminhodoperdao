/// <reference types="@cloudflare/workers-types" />
import { notFound } from "../../../_utils/responses";
import { isShopImageKey } from "../../../_utils/shop";

interface Env {
  PHOTOS: R2Bucket;
}

/**
 * GET /api/loja/imagem/loja/<arquivo> — foto do produto, servida do R2.
 *
 * Só chaves sob "loja/" no formato que o upload do admin grava: o balde é o
 * mesmo das fotos do evento, e esta porta não pode abrir `originais/`.
 * A chave muda a cada troca de foto, então dá para cachear por muito tempo.
 */
export const onRequestGet: PagesFunction<Env> = async context => {
  const partes = (context.params.path as string[] | undefined) ?? [];
  const chave = partes.join("/");
  if (!isShopImageKey(chave)) return notFound("not_found");

  const objeto = await context.env.PHOTOS.get(chave);
  if (!objeto) return notFound("not_found");

  return new Response(objeto.body, {
    headers: {
      "Content-Type": objeto.httpMetadata?.contentType ?? "image/jpeg",
      "Cache-Control": "public, max-age=31536000, immutable",
    },
  });
};
