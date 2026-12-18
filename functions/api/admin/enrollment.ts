/// <reference types="@cloudflare/workers-types" />
import {
  AdminAuthEnv,
  authorizeAdminRequest,
  authorizeSuperAdminRequest,
} from "../../_utils/adminAuth";
import { badRequest, json, serverError } from "../../_utils/responses";
import { isValidEmail } from "../../_utils/validation";
import {
  addBypass,
  isEnrollmentOpen,
  listBypass,
  removeBypass,
  setEnrollmentOpen,
} from "../../_utils/enrollmentGate";
import { listTestPayers, setTestPayment } from "../../_utils/testPayment";

type Env = AdminAuthEnv & { DB: D1Database };

/**
 * A chave das inscrições e a lista de exceção, para o `/admin/sistema`.
 *
 * Um endpoint só para uma tela só: a flag e a lista são a mesma decisão
 * ("quem entra hoje?"), e separá-las obrigaria a tela a fazer duas chamadas
 * para desenhar uma coisa que se lê junto.
 *
 * ⚠️ **Ler é de qualquer admin; virar a chave é só do admin geral.** Fechar as
 * inscrições tranca todo mundo do lado de fora, inclusive quem já se
 * inscreveu — é do mesmo tamanho de conceder papel de admin, que já exige
 * admin geral (ver `accounts.ts`).
 *
 * PIX de teste de R$ 1,00 (migration 048): `testPayers` lista os e-mails da
 * lista de exceção com a chave ligada; `setTestPayment` liga e desliga. Também
 * só o admin geral: R$ 1,00 no lugar do valor da caminhada é dinheiro que não
 * entra, a mesma régua das cortesias.
 */

/** O estado que a tela desenha, igual em toda resposta. */
async function state(DB: D1Database) {
  const [enrollmentOpen, bypass, testPayers] = await Promise.all([
    isEnrollmentOpen(DB),
    listBypass(DB),
    listTestPayers(DB),
  ]);
  return { enrollmentOpen, bypass, testPayers };
}

const MAX_NOTE = 200;

export const onRequestGet: PagesFunction<Env> = async context => {
  const auth = await authorizeAdminRequest(context.request, context.env);
  if (auth instanceof Response) return auth;

  try {
    return json(200, await state(context.env.DB));
  } catch (error) {
    console.error("GET /api/admin/enrollment falhou:", error);
    return serverError();
  }
};

export const onRequestPost: PagesFunction<Env> = async context => {
  const auth = await authorizeSuperAdminRequest(context.request, context.env);
  if (auth instanceof Response) return auth;

  let body: {
    action?: unknown;
    open?: unknown;
    email?: unknown;
    note?: unknown;
    testPayment?: unknown;
    on?: unknown;
  } = {};
  try {
    body = await context.request.json();
  } catch {
    return badRequest("invalid_json");
  }

  try {
    if (body.action === "setFlag") {
      if (typeof body.open !== "boolean") return badRequest("invalid_open");
      await setEnrollmentOpen(context.env.DB, body.open);
      return json(200, await state(context.env.DB));
    }

    if (body.action === "addBypass") {
      const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
      if (!email || !isValidEmail(email)) return badRequest("invalid_email");
      await addBypass(context.env.DB, {
        email,
        note: typeof body.note === "string" ? body.note.slice(0, MAX_NOTE) : "",
        // No token do admin o e-mail é o `sub`.
        createdBy: auth.sub,
      });
      // Liberar já como testador (caixa marcada na tela). Desmarcada não
      // desliga: liberar de novo um testador não pode tirar o teste dele.
      if (body.testPayment === true) await setTestPayment(context.env.DB, email, true);
      return json(200, await state(context.env.DB));
    }

    if (body.action === "removeBypass") {
      const email = typeof body.email === "string" ? body.email : "";
      if (!email) return badRequest("invalid_email");
      await removeBypass(context.env.DB, email);
      return json(200, await state(context.env.DB));
    }

    if (body.action === "setTestPayment") {
      const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
      if (!email) return badRequest("invalid_email");
      if (typeof body.on !== "boolean") return badRequest("invalid_on");
      const changed = await setTestPayment(context.env.DB, email, body.on);
      if (!changed) return badRequest("not_in_bypass");
      return json(200, await state(context.env.DB));
    }

    return badRequest("invalid_action");
  } catch (error) {
    console.error("POST /api/admin/enrollment falhou:", error);
    return serverError();
  }
};
