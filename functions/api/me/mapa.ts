/// <reference types="@cloudflare/workers-types" />
import { badRequest, json, serverError } from "../../_utils/responses";
import { UserAuthEnv, authorizeUserRequest } from "../../_utils/userAuth";
import { locateCity } from "../../_utils/pilgrimMap";

/**
 * Consentimento do mapa /peregrinos (migration 041).
 *
 * Endpoint próprio, e não um campo a mais no PUT /api/me: aquele PUT regrava o
 * perfil inteiro, e o consentimento precisa de registro próprio (quando foi
 * dado) e de poder ser retirado com um clique, sem mexer em mais nada.
 */

interface ConsentRow {
  show_on_map: number;
  map_consent_at: number | null;
  city: string | null;
  state: string | null;
}

function view(row: ConsentRow) {
  const local = row.city && row.state ? locateCity(row.city, row.state) : null;
  return {
    showOnMap: row.show_on_map === 1,
    consentedAt: row.map_consent_at,
    // O que vai aparecer no mapa, para a pessoa conferir antes de marcar.
    city: local?.city ?? (row.city || ""),
    state: (row.state || "").toUpperCase(),
    cityFound: Boolean(local),
  };
}

async function load(DB: D1Database, userId: string): Promise<ConsentRow | null> {
  return DB.prepare(
    "SELECT show_on_map, map_consent_at, city, state FROM users WHERE id = ?1"
  )
    .bind(userId)
    .first<ConsentRow>();
}

export const onRequestGet: PagesFunction<UserAuthEnv> = async context => {
  const auth = await authorizeUserRequest(context.request, context.env);
  if (auth instanceof Response) return auth;

  const row = await load(context.env.DB, auth.sub);
  if (!row) return serverError("user_not_found");
  return json(200, view(row));
};

/** PUT { showOnMap: boolean } — marca ou retira o consentimento. */
export const onRequestPut: PagesFunction<UserAuthEnv> = async context => {
  const auth = await authorizeUserRequest(context.request, context.env);
  if (auth instanceof Response) return auth;

  let body: { showOnMap?: unknown };
  try {
    body = await context.request.json();
  } catch {
    return badRequest("invalid_json");
  }
  if (typeof body.showOnMap !== "boolean") return badRequest("invalid_show_on_map");

  const atual = await load(context.env.DB, auth.sub);
  if (!atual) return serverError("user_not_found");

  // Sem estado no cadastro não há onde pôr o ponto. Melhor avisar do que
  // gravar um "sim" que nunca aparece.
  if (body.showOnMap && !(atual.state || "").trim()) {
    return badRequest("map_needs_city");
  }

  await context.env.DB.prepare(
    "UPDATE users SET show_on_map = ?1, map_consent_at = ?2, updated_at = ?3 WHERE id = ?4"
  )
    .bind(body.showOnMap ? 1 : 0, body.showOnMap ? Date.now() : null, Date.now(), auth.sub)
    .run();

  const row = await load(context.env.DB, auth.sub);
  return json(200, view(row as ConsentRow));
};
