/// <reference types="@cloudflare/workers-types" />
import { STAFF_CODE_HEADER, checkStaffCode } from "../../_utils/staffCode";

/**
 * Toda rota /api/staff/* (cadastro, consulta, edição e cancelamento da
 * inscrição de equipe) exige o código do link da equipe. Ver staffCode.ts.
 */
export const onRequest: PagesFunction<{ DB: D1Database }> = async (context) => {
  if (context.request.method === "OPTIONS") return context.next();

  const check = await checkStaffCode(context.env.DB, context.request.headers.get(STAFF_CODE_HEADER));
  if (!check.ok) {
    return new Response(JSON.stringify({ error: check.error }), {
      status: 403,
      headers: { "Content-Type": "application/json" },
    });
  }
  return context.next();
};
