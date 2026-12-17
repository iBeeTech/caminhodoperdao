/// <reference types="@cloudflare/workers-types" />
import { json, serverError } from "../_utils/responses";
import { MapSourceRow, aggregatePilgrims } from "../_utils/pilgrimMap";

interface Env {
  DB: D1Database;
}

/**
 * GET /api/peregrinos — o mapa público, só com cidades agregadas.
 *
 * Quem conta (as três condições juntas):
 * - marcou "quero aparecer no mapa" no /perfil (`show_on_map = 1`);
 * - confirmou o e-mail (conta de verdade, não cadastro abandonado);
 * - é peregrino: declarou ao menos um ano de caminhada ou tem inscrição paga.
 *
 * O SELECT traz só cidade e estado. Nome, e-mail e endereço não saem do banco
 * nesta rota, então nem um erro na montagem da resposta consegue vazá-los.
 *
 * Cache de 10 minutos na borda: a página é pública e o número muda devagar;
 * sem cache, cada visita varreria a tabela de usuários.
 */
export const onRequestGet: PagesFunction<Env> = async context => {
  try {
    const { results } = await context.env.DB.prepare(
      `SELECT u.city AS city, u.state AS state
         FROM users u
        WHERE u.show_on_map = 1
          AND u.email_confirmed_at IS NOT NULL
          AND u.state IS NOT NULL AND u.state <> ''
          AND (
            EXISTS (SELECT 1 FROM user_participation_years y WHERE y.user_id = u.id)
            OR EXISTS (SELECT 1 FROM registrations r WHERE r.user_id = u.id AND r.status = 'PAID')
          )`
    ).all<MapSourceRow>();

    const mapa = aggregatePilgrims(results ?? []);
    const resposta = json(200, mapa);
    resposta.headers.set("Cache-Control", "public, max-age=600");
    return resposta;
  } catch (erro) {
    console.error("GET /api/peregrinos falhou:", erro);
    return serverError("map_unavailable");
  }
};
