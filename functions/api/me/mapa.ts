/// <reference types="@cloudflare/workers-types" />
import { badRequest, json, serverError } from "../../_utils/responses";
import { UserAuthEnv, authorizeUserRequest } from "../../_utils/userAuth";
import { locateCity } from "../../_utils/pilgrimMap";
import { isKnownMinor, newMapPublicId } from "../../_utils/pilgrimPeople";

/**
 * Consentimento do mapa /peregrinos (migrations 042 e 044).
 *
 * Endpoint próprio, e não um campo a mais no PUT /api/me: aquele PUT regrava o
 * perfil inteiro, e o consentimento precisa de registro próprio (quando foi
 * dado) e de poder ser retirado com um clique, sem mexer em mais nada.
 *
 * São dois consentimentos:
 * - `showOnMap` (042): ser contado na cidade, sem nome nem foto.
 * - `showProfile` (044): aparecer também com foto, nome curto e medalhas.
 *   Exige o primeiro. Desligar o mapa desliga os dois.
 */

interface ConsentRow {
  show_on_map: number;
  map_consent_at: number | null;
  map_show_profile: number;
  map_profile_consent_at: number | null;
  map_public_id: string | null;
  photo_updated_at: number | null;
  date_of_birth: string | null;
  city: string | null;
  state: string | null;
}

function view(row: ConsentRow) {
  const local = row.city && row.state ? locateCity(row.city, row.state) : null;
  return {
    showOnMap: row.show_on_map === 1,
    consentedAt: row.map_consent_at,
    showProfile: row.show_on_map === 1 && row.map_show_profile === 1,
    profileConsentedAt: row.map_profile_consent_at,
    hasPhoto: row.photo_updated_at !== null,
    // Menor de idade conhecido não aparece com foto (ver pilgrimPeople).
    profileBlocked: isKnownMinor(row.date_of_birth),
    // O que vai aparecer no mapa, para a pessoa conferir antes de marcar.
    city: local?.city ?? (row.city || ""),
    state: (row.state || "").toUpperCase(),
    cityFound: Boolean(local),
  };
}

async function load(DB: D1Database, userId: string): Promise<ConsentRow | null> {
  return DB.prepare(
    `SELECT show_on_map, map_consent_at, map_show_profile, map_profile_consent_at,
            map_public_id, photo_updated_at, date_of_birth, city, state
       FROM users WHERE id = ?1`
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

/**
 * PUT { showOnMap: boolean, showProfile?: boolean }.
 *
 * Sem `showProfile`, a escolha de foto fica como está (a tela antiga do perfil
 * manda só `showOnMap`). Com `showOnMap: false`, os dois desligam e o id
 * público é apagado, para o link da foto parar de funcionar.
 */
export const onRequestPut: PagesFunction<UserAuthEnv> = async context => {
  const auth = await authorizeUserRequest(context.request, context.env);
  if (auth instanceof Response) return auth;

  let body: { showOnMap?: unknown; showProfile?: unknown };
  try {
    body = await context.request.json();
  } catch {
    return badRequest("invalid_json");
  }
  if (typeof body.showOnMap !== "boolean") return badRequest("invalid_show_on_map");
  if (body.showProfile !== undefined && typeof body.showProfile !== "boolean") {
    return badRequest("invalid_show_profile");
  }

  const atual = await load(context.env.DB, auth.sub);
  if (!atual) return serverError("user_not_found");

  // Sem estado no cadastro não há onde pôr o ponto. Melhor avisar do que
  // gravar um "sim" que nunca aparece.
  if (body.showOnMap && !(atual.state || "").trim()) {
    return badRequest("map_needs_city");
  }

  const querPerfil = body.showOnMap
    ? body.showProfile ?? atual.map_show_profile === 1
    : false;
  if (querPerfil && body.showProfile === true && isKnownMinor(atual.date_of_birth)) {
    return badRequest("map_profile_minor");
  }

  const agora = Date.now();
  const mapaConsent = body.showOnMap
    ? atual.show_on_map === 1 && atual.map_consent_at
      ? atual.map_consent_at
      : agora
    : null;
  // A data do consentimento novo muda só quando a pessoa aceita o texto agora.
  const perfilConsent = querPerfil
    ? body.showProfile === true || !atual.map_profile_consent_at
      ? agora
      : atual.map_profile_consent_at
    : null;
  const gravar = (idPublico: string | null) =>
    context.env.DB.prepare(
      `UPDATE users
          SET show_on_map = ?1, map_consent_at = ?2,
              map_show_profile = ?3, map_profile_consent_at = ?4, map_public_id = ?5,
              updated_at = ?6
        WHERE id = ?7`
    )
      .bind(body.showOnMap ? 1 : 0, mapaConsent, querPerfil ? 1 : 0, perfilConsent, idPublico, agora, auth.sub)
      .run();

  const idAtual = querPerfil ? atual.map_public_id : null;
  try {
    await gravar(querPerfil ? idAtual ?? newMapPublicId() : null);
  } catch (erro) {
    // Id novo repetido (índice único): sorteia outro uma vez. Com 64 bits
    // aleatórios isso quase nunca acontece, mas não deve virar erro 500.
    if (!querPerfil || idAtual || !/UNIQUE/i.test(String(erro))) throw erro;
    await gravar(newMapPublicId());
  }

  const row = await load(context.env.DB, auth.sub);
  return json(200, view(row as ConsentRow));
};
