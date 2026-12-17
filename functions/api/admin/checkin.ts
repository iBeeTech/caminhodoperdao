/// <reference types="@cloudflare/workers-types" />
import { AdminAuthEnv, authorizeAdminRequest } from "../../_utils/adminAuth";
import {
  checkInByToken,
  checkinCardView,
  checkInRegistration,
  findByCheckinToken,
  getCheckinCard,
  offlineCheckinTime,
  parseCheckinToken,
  undoCheckIn,
} from "../../_utils/checkin";
import { EventWalkEnv, getCurrentEdition } from "../../_utils/eventYear";

type Env = AdminAuthEnv & EventWalkEnv & { DB: D1Database };

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...CORS },
  });

// POST /api/admin/checkin -> dá ou desfaz a baixa do credenciamento presencial.
//
// Body, um dos dois:
//   { id: string, checkIn: boolean }        — botão da lista (por nome)
//   { token: string, at?: number }          — leitura do QR code (sempre dá a baixa)
//
// `token` aceita o token puro ou a URL inteira que está no QR. `at` é a hora
// (epoch ms) em que o celular leu o QR SEM sinal: a leitura fica numa fila no
// aparelho e só chega aqui depois; sem `at`, o horário gravado seria o da volta
// do sinal, não o da chegada da pessoa.
//
// QR inválido responde `invalid_qr`, e NÃO `invalid_token`: este último é o
// código de sessão morta que o adminSessionGuard do front usa para deslogar.
//
// Quem credenciou sai do JWT (auth.sub), nunca do corpo: o cliente não escolhe
// em nome de quem a baixa é assinada.
//
// Conflito (409) não é erro de sistema, é a resposta esperada quando dois
// voluntários leem/clicam a mesma pessoa: devolve quem já credenciou e quando,
// para a tela mostrar isso em vez de um sucesso falso.
export const onRequestPost: PagesFunction<Env> = async (context) => {
  const auth = await authorizeAdminRequest(context.request, context.env);
  if (auth instanceof Response) return auth;

  let body: { id?: unknown; checkIn?: unknown; token?: unknown; at?: unknown };
  try {
    body = await context.request.json();
  } catch {
    return json({ error: "invalid_json" }, 400);
  }

  // --- Leitura do QR -------------------------------------------------------
  if (body.token !== undefined) {
    const token = parseCheckinToken(body.token);
    if (!token) return json({ error: "invalid_qr" }, 400);

    const result = await checkInByToken(
      context.env.DB,
      token,
      auth.sub,
      getCurrentEdition(context.env),
      offlineCheckinTime(body.at)
    );
    if (!result.ok) {
      const status = result.reason === "not_found" ? 404 : 409;
      return json({ error: result.reason, registration: checkinCardView(result.card) }, status);
    }
    return json({ ok: true, registration: checkinCardView(result.card) });
  }

  // --- Botão da lista ------------------------------------------------------
  const id = typeof body.id === "string" ? body.id.trim() : "";
  if (!id || typeof body.checkIn !== "boolean") {
    return json({ error: "invalid_input" }, 400);
  }

  // Mesma trava do QR: dar a baixa só em inscrição da caminhada em andamento.
  // Uma aba velha (ou uma lista guardada de outra edição) não credencia
  // alguém de agosto na Quaresma. Desfazer não tem trava: corrigir engano vale
  // sempre.
  if (body.checkIn) {
    const card = await getCheckinCard(context.env.DB, id);
    const edition = getCurrentEdition(context.env);
    if (card && (card.event_year !== edition.year || (card.walk ?? "agosto") !== edition.walk)) {
      return json(
        {
          error: "other_edition",
          id,
          name: card.name,
          status: card.status,
          checked_in_at: card.checked_in_at,
          checked_in_by: card.checked_in_by,
        },
        409
      );
    }
  }

  const result = body.checkIn
    ? await checkInRegistration(context.env.DB, id, auth.sub)
    : await undoCheckIn(context.env.DB, id);

  if (!result.ok) {
    const status = result.reason === "not_found" ? 404 : 409;
    return json(
      {
        error: result.reason,
        id,
        name: result.row?.name ?? null,
        status: result.row?.status ?? null,
        checked_in_at: result.row?.checked_in_at ?? null,
        checked_in_by: result.row?.checked_in_by ?? null,
      },
      status
    );
  }

  return json({
    ok: true,
    id,
    checked_in_at: result.row.checked_in_at,
    checked_in_by: result.row.checked_in_by,
  });
};

// GET /api/admin/checkin?t=<token|url> -> quem é o dono do QR, SEM dar baixa.
//   Usado quando a câmera do celular abre o QR fora do leitor: a página mostra a
//   pessoa e a baixa fica num botão. Abrir um link nunca credencia sozinho.
//
// A busca por CPF (plano B quando o QR não lê) é POST em /api/admin/checkin-cpf:
// CPF em query string ficaria em log e no histórico do navegador.
export const onRequestGet: PagesFunction<Env> = async (context) => {
  const auth = await authorizeAdminRequest(context.request, context.env);
  if (auth instanceof Response) return auth;

  const params = new URL(context.request.url).searchParams;
  const edition = getCurrentEdition(context.env);

  if (params.has("t")) {
    const token = parseCheckinToken(params.get("t"));
    if (!token) return json({ error: "invalid_qr" }, 400);
    const card = await findByCheckinToken(context.env.DB, token);
    if (!card) return json({ error: "not_found" }, 404);
    const sameEdition =
      card.event_year === edition.year && (card.walk ?? "agosto") === edition.walk;
    return json({ registration: checkinCardView(card), sameEdition });
  }

  return json({ error: "invalid_input" }, 400);
};

export const onRequestOptions: PagesFunction<Env> = async () =>
  new Response("OK", { status: 200, headers: CORS });
