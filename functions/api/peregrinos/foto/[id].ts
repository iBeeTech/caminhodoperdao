/// <reference types="@cloudflare/workers-types" />
import { notFound, serverError } from "../../../_utils/responses";
import { MAP_BASE_WHERE, isKnownMinor, isMapPublicId } from "../../../_utils/pilgrimPeople";

const FORMATOS = ["image/jpeg", "image/png", "image/webp"];

interface Env {
  DB: D1Database;
  PROFILE_PHOTO: KVNamespace;
}

/**
 * GET /api/peregrinos/foto/:id — a foto de quem aceitou aparecer com foto no
 * mapa. O id é o `map_public_id` aleatório (migration 044), nunca o id do
 * usuário. Quando a pessoa desliga, o id é apagado e este link passa a dar 404.
 *
 * Confere de novo, aqui, as mesmas condições do mapa: um link copiado não pode
 * servir a foto de quem já saiu.
 */
export const onRequestGet: PagesFunction<Env> = async context => {
  const id = String(context.params.id ?? "");
  if (!isMapPublicId(id)) return notFound("no_photo");

  try {
    const row = await context.env.DB.prepare(
      `SELECT u.id AS user_id, u.date_of_birth
         FROM users u
        WHERE u.map_public_id = ?1 AND u.map_show_profile = 1 AND ${MAP_BASE_WHERE}`
    )
      .bind(id)
      .first<{ user_id: string; date_of_birth: string | null }>();
    if (!row || isKnownMinor(row.date_of_birth)) return notFound("no_photo");

    const stored = await context.env.PROFILE_PHOTO.get(`photo:${row.user_id}`, "text");
    if (!stored) return notFound("no_photo");
    const contentType = stored.slice(5, stored.indexOf(";"));
    if (!stored.startsWith("data:") || !FORMATOS.includes(contentType)) return notFound("no_photo");
    const commaAt = stored.indexOf(",");
    const bytes = Uint8Array.from(atob(stored.slice(commaAt + 1)), char => char.charCodeAt(0));

    return new Response(bytes, {
      status: 200,
      headers: {
        "Content-Type": contentType,
        // Curto: a pessoa pode sair do mapa, e a foto não deve ficar muito
        // tempo em cache depois disso.
        "Cache-Control": "public, max-age=300",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (erro) {
    console.error("GET /api/peregrinos/foto falhou:", erro);
    return serverError();
  }
};
