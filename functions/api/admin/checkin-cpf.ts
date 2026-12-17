/// <reference types="@cloudflare/workers-types" />
import { AdminAuthEnv, authorizeAdminRequest } from "../../_utils/adminAuth";
import { checkinCardView, getCheckinCard } from "../../_utils/checkin";
import { encryptCpf } from "../../_utils/cpfCrypto";
import { canonicalizeCpf } from "../../_utils/cpfValidation";
import { EventWalkEnv, getCurrentEdition } from "../../_utils/eventYear";

type Env = AdminAuthEnv &
  EventWalkEnv & {
    DB: D1Database;
    CPF_ENCRYPTION_KEY?: string;
    CPF_ENCRYPTION_IV?: string;
  };

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...CORS },
  });

// POST /api/admin/checkin-cpf  { cpf } -> a inscrição da caminhada em andamento
// daquele CPF, SEM dar baixa. Plano B do leitor de QR (tela quebrada, celular
// sem bateria): a tela mostra a pessoa e a baixa fica num botão.
//
// POST, e não GET: CPF em query string fica nos logs de requisição e no
// histórico do navegador. O CPF é cifrado com IV fixo (cpfCrypto), então a
// busca compara cifrado com cifrado, sem abrir ninguém.
export const onRequestPost: PagesFunction<Env> = async (context) => {
  const auth = await authorizeAdminRequest(context.request, context.env);
  if (auth instanceof Response) return auth;

  let body: { cpf?: unknown };
  try {
    body = await context.request.json();
  } catch {
    return json({ error: "invalid_json" }, 400);
  }

  const digits = canonicalizeCpf(typeof body.cpf === "string" ? body.cpf : "");
  if (digits.length !== 11) return json({ error: "invalid_cpf" }, 400);

  const key = context.env.CPF_ENCRYPTION_KEY;
  const iv = context.env.CPF_ENCRYPTION_IV;
  if (!key || !iv) return json({ error: "cpf_search_unavailable" }, 503);

  const edition = getCurrentEdition(context.env);
  const encrypted = await encryptCpf(digits, key, iv);
  const row = await context.env.DB.prepare(
    `SELECT id FROM registrations
      WHERE cpf_encrypted = ?1 AND event_year = ?2 AND walk = ?3
      LIMIT 1`
  )
    .bind(encrypted, edition.year, edition.walk)
    .first<{ id: string }>();
  if (!row) return json({ error: "not_found" }, 404);

  return json({ registration: checkinCardView(await getCheckinCard(context.env.DB, row.id)) });
};

export const onRequestOptions: PagesFunction<Env> = async () =>
  new Response("OK", { status: 200, headers: CORS });
