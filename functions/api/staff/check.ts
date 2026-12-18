/// <reference types="@cloudflare/workers-types" />

/**
 * GET /api/staff/check → 200 quando o código do link da equipe confere. A
 * conferência em si é do _middleware.ts desta pasta; esta rota só existe para
 * a tela do /staff saber, antes do formulário, se o código está certo.
 */
export const onRequestGet: PagesFunction = async () =>
  new Response(JSON.stringify({ ok: true }), {
    status: 200,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
