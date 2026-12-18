/// <reference types="@cloudflare/workers-types" />
import { AdminAuthEnv, authorizeSuperAdminRequest } from "../../_utils/adminAuth";
import { newStaffCode, readStaffCode, saveStaffCode } from "../../_utils/staffCode";

type Env = AdminAuthEnv & { DB: D1Database };

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

/**
 * Código do link da equipe (/staff?c=CÓDIGO). Só o admin geral.
 *
 * GET  → { code } (null = link da equipe desligado)
 * POST { action: "generate" } → código novo; o anterior para de valer na hora
 * POST { action: "disable" }  → desliga o /staff
 */
export const onRequestGet: PagesFunction<Env> = async (context) => {
  const auth = await authorizeSuperAdminRequest(context.request, context.env);
  if (auth instanceof Response) return auth;
  return json({ code: await readStaffCode(context.env.DB) });
};

export const onRequestPost: PagesFunction<Env> = async (context) => {
  const auth = await authorizeSuperAdminRequest(context.request, context.env);
  if (auth instanceof Response) return auth;

  let body: { action?: unknown };
  try {
    body = await context.request.json();
  } catch {
    return json({ error: "invalid_json" }, 400);
  }

  if (body.action === "generate") {
    const code = newStaffCode();
    await saveStaffCode(context.env.DB, code, auth.sub);
    return json({ code });
  }
  if (body.action === "disable") {
    await saveStaffCode(context.env.DB, null, auth.sub);
    return json({ code: null });
  }
  return json({ error: "invalid_action" }, 400);
};
