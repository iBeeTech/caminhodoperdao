/// <reference types="@cloudflare/workers-types" />
import { AdminAuthEnv, authorizeAdminRequest } from "../../_utils/adminAuth";
import { RegistrationEmailEnv, enviarEmailDeInscricaoConfirmada } from "../../_utils/registrationEmail";

type Env = AdminAuthEnv & RegistrationEmailEnv & { DB: D1Database };

const JSON_HEADERS = { "Content-Type": "application/json" };

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: JSON_HEADERS });
}

/**
 * POST /api/admin/registration-email  { id }
 *
 * Botão "Reenviar e-mail com QR" do /admin/inscritos (migration 047). Manda de
 * novo o e-mail de inscrição confirmada para o e-mail da própria inscrição —
 * nunca para outro endereço —, por isso qualquer admin pode usar: é o que a
 * equipe do acolhimento faz quando alguém diz que não recebeu.
 *
 * Espera, e não roda em segundo plano: o admin precisa ver se saiu.
 */
export const onRequestPost: PagesFunction<Env> = async (context) => {
  const auth = await authorizeAdminRequest(context.request, context.env);
  if (auth instanceof Response) return auth;

  let body: { id?: unknown };
  try {
    body = await context.request.json();
  } catch {
    return json({ error: "invalid_json" }, 400);
  }
  const id = typeof body.id === "string" ? body.id.trim() : "";
  if (!id) return json({ error: "invalid_request" }, 400);

  const result = await enviarEmailDeInscricaoConfirmada(context.env, id, "pagamento", "admin");
  switch (result) {
    case "enviado":
      return json({ ok: true });
    case "sem_email":
      return json({ error: "no_email" }, 409);
    case "nao_confirmada":
      return json({ error: "not_paid" }, 409);
    case "aguarde":
      return json({ error: "too_soon" }, 429);
    default:
      return json({ error: "send_failed" }, 502);
  }
};
