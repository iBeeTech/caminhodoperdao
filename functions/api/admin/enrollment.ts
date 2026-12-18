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
import { listTestPayers, pendingTestCharges, setTestPayment } from "../../_utils/testPayment";
import { retireCharge } from "../../_utils/myRegistration";

type Env = AdminAuthEnv & { DB: D1Database; WOOVI_APP_ID?: string };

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

/** Apaga na Woovi os PIX de teste em aberto deste e-mail. Devolve quantos. */
async function invalidateTestCharges(env: Env, email: string): Promise<number> {
  if (!env.WOOVI_APP_ID) return 0;
  let count = 0;
  try {
    for (const charge of await pendingTestCharges(env.DB, email)) {
      try {
        if (await retireCharge(env, charge.payment_ref)) count += 1;
      } catch (error) {
        console.error(`PIX de teste ${charge.id}: não deu para apagar na Woovi:`, error);
      }
    }
  } catch (error) {
    console.error("PIX de teste: não deu para listar os PIX em aberto:", error);
  }
  return count;
}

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
      // Sair da lista tira o PIX de teste junto: os PIX de R$ 1,00 em aberto
      // desta conta saem de circulação antes (code review de 18/12/2026).
      const invalidated = await invalidateTestCharges(context.env, email.trim().toLowerCase());
      await removeBypass(context.env.DB, email);
      return json(200, { ...(await state(context.env.DB)), invalidated });
    }

    if (body.action === "setTestPayment") {
      const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
      if (!email) return badRequest("invalid_email");
      if (typeof body.on !== "boolean") return badRequest("invalid_on");
      const changed = await setTestPayment(context.env.DB, email, body.on);
      if (!changed) return badRequest("not_in_bypass");
      // Desligar apaga na Woovi os PIX de R$ 1,00 ainda em aberto desta conta:
      // sem isso, um PIX de teste emitido antes continuaria pagável até vencer
      // (code review de 18/12/2026). A inscrição continua pendente; quem entrar
      // de novo gera o PIX com o valor normal. Falha de um não para os outros.
      let invalidated = 0;
      if (!body.on) {
        invalidated = await invalidateTestCharges(context.env, email);
      }
      return json(200, { ...(await state(context.env.DB)), invalidated });
    }

    return badRequest("invalid_action");
  } catch (error) {
    console.error("POST /api/admin/enrollment falhou:", error);
    return serverError();
  }
};
