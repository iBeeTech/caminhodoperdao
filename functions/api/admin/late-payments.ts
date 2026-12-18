/// <reference types="@cloudflare/workers-types" />
import {
  AdminAuthEnv,
  authorizeAdminRequest,
  authorizeSuperAdminRequest,
} from "../../_utils/adminAuth";
import { enforceCapacity } from "../../_utils/enforceCapacity";
import { listLatePayments, resolveLatePayment } from "../../_utils/latePayments";
import { enviarEmailDeInscricaoConfirmadaEmSegundoPlano } from "../../_utils/registrationEmail";

type Env = AdminAuthEnv & { DB: D1Database; [key: string]: any };

const JSON_HEADERS = { "Content-Type": "application/json" };

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: JSON_HEADERS });
}

/**
 * GET /api/admin/late-payments -> PIX pagos em inscrições já canceladas, que
 * esperam a decisão da organização (migration 043). Qualquer admin vê.
 */
export const onRequestGet: PagesFunction<Env> = async (context) => {
  const auth = await authorizeAdminRequest(context.request, context.env);
  if (auth instanceof Response) return auth;

  try {
    return json({ latePayments: await listLatePayments(context.env.DB) });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    // Banco sem a migration 043: a lista simplesmente não existe ainda.
    if (message.includes("no such column") && message.includes("late_payment")) {
      return json({ latePayments: [], migrationMissing: true });
    }
    console.error("Erro ao listar pagamentos depois do cancelamento:", error);
    return json({ error: "list_failed" }, 500);
  }
};

/**
 * POST /api/admin/late-payments  { id, action: "reativar" | "estornar" }
 * Só o admin geral: reativar mexe em vaga paga, estornar gera devolução.
 */
export const onRequestPost: PagesFunction<Env> = async (context) => {
  const auth = await authorizeSuperAdminRequest(context.request, context.env);
  if (auth instanceof Response) return auth;

  let body: { id?: unknown; action?: unknown };
  try {
    body = await context.request.json();
  } catch {
    return json({ error: "invalid_json" }, 400);
  }

  const id = typeof body.id === "string" ? body.id.trim() : "";
  const action = body.action === "reativar" || body.action === "estornar" ? body.action : null;
  if (!id || !action) return json({ error: "invalid_request" }, 400);

  const result = await resolveLatePayment(context.env.DB, id, action, auth.sub);
  if (!result.ok) {
    const status =
      result.error === "not_found" ? 404 : result.error === "refund_failed" ? 500 : 409;
    return json({ error: result.error }, status);
  }

  // Reativar ocupa uma vaga paga: se bateu o teto, os pendentes são cancelados.
  if (action === "reativar") {
    await enforceCapacity(context.env as any);
    // Reativada = paga agora, com número: a pessoa recebe o mesmo e-mail com QR.
    if (result.registrationNumber) {
      await enviarEmailDeInscricaoConfirmadaEmSegundoPlano(context, context.env, id);
    }
  }

  return json({ ok: true, registrationNumber: result.registrationNumber ?? null });
};
