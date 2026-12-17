/// <reference types="@cloudflare/workers-types" />
import { json, serverError } from "../../_utils/responses";
import { MapSourceRow, aggregatePilgrims } from "../../_utils/pilgrimMap";
import { MAP_BASE_WHERE, PersonSourceRow, buildPeople } from "../../_utils/pilgrimPeople";

interface Env {
  DB: D1Database;
}

/**
 * GET /api/peregrinos — o mapa público.
 *
 * Quem conta: quem marcou "quero aparecer no mapa" (`show_on_map = 1`) e
 * confirmou o e-mail. Até 17/12/2026 a rota também exigia um ano de caminhada
 * declarado ou uma inscrição paga; com isso, quem ligava o mapa no perfil lia
 * "Você entra como Franca/SP" e não aparecia. O consentimento já é a escolha
 * ativa da pessoa, e o e-mail confirmado já tira o cadastro abandonado.
 *
 * Duas camadas, com consentimentos diferentes:
 * - `points`: todo mundo que marcou o mapa, somado por cidade, sem nome.
 * - `people`: só quem aceitou também o texto novo (migration 044), com foto,
 *   nome curto e medalhas. Quem marcou na versão antiga continua só contado.
 *
 * Cache curto (1 minuto): quem acabou de ligar ou desligar quer ver a mudança,
 * e a resposta agora tem nome e foto, que não devem ficar no ar muito tempo
 * depois de a pessoa sair.
 */
export const onRequestGet: PagesFunction<Env> = async context => {
  try {
    const DB = context.env.DB;
    const [cidades, perfis, anos] = await Promise.all([
      DB.prepare(`SELECT u.city AS city, u.state AS state FROM users u WHERE ${MAP_BASE_WHERE}`).all<MapSourceRow>(),
      DB.prepare(
        `SELECT u.map_public_id, u.name, u.city, u.state, u.date_of_birth,
                u.photo_updated_at, u.is_staff
           FROM users u
          WHERE ${MAP_BASE_WHERE} AND u.map_show_profile = 1 AND u.map_public_id IS NOT NULL`
      ).all<PersonSourceRow>(),
      DB.prepare(
        `SELECT u.map_public_id AS id, y.year AS year
           FROM user_participation_years y JOIN users u ON u.id = y.user_id
          WHERE ${MAP_BASE_WHERE} AND u.map_show_profile = 1 AND u.map_public_id IS NOT NULL`
      ).all<{ id: string; year: number }>(),
    ]);

    const anosPorPessoa = new Map<string, number[]>();
    for (const linha of anos.results ?? []) {
      const lista = anosPorPessoa.get(linha.id) ?? [];
      lista.push(linha.year);
      anosPorPessoa.set(linha.id, lista);
    }

    const resposta = json(200, {
      ...aggregatePilgrims(cidades.results ?? []),
      people: buildPeople(perfis.results ?? [], anosPorPessoa),
    });
    resposta.headers.set("Cache-Control", "public, max-age=60");
    return resposta;
  } catch (erro) {
    console.error("GET /api/peregrinos falhou:", erro);
    return serverError("map_unavailable");
  }
};
