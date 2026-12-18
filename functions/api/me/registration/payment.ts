/// <reference types="@cloudflare/workers-types" />
import { conflict, json, serverError } from "../../../_utils/responses";
import { UserAuthEnv, authorizeUserRequest } from "../../../_utils/userAuth";
import { EventWalkEnv, getCurrentEdition } from "../../../_utils/eventYear";
import { CheckoutEnv } from "../../../_utils/checkout";
import { chargeRegistration, chargeToReuse, chargeView, loadMyRegistration } from "../../../_utils/myRegistration";

type Env = UserAuthEnv & EventWalkEnv & CheckoutEnv;

/**
 * POST /api/me/registration/payment — gera (ou devolve) a cobrança da
 * inscrição PENDENTE de quem está logado, na edição em andamento.
 *
 * Serve para dois casos:
 * - a cobrança falhou na hora da inscrição (Woovi fora do ar, valor ainda não
 *   configurado) e a pessoa tenta de novo;
 * - o PIX venceu (24h) antes de a pessoa pagar.
 *
 * Cobrança ainda válida é DEVOLVIDA, não refeita: gerar um
 * PIX novo a cada clique deixaria vários QR codes pagáveis para a mesma vaga.
 */
export const onRequestPost: PagesFunction<Env> = async context => {
  const auth = await authorizeUserRequest(context.request, context.env);
  if (auth instanceof Response) return auth;

  try {
    const edition = getCurrentEdition(context.env);
    const registration = await loadMyRegistration(context.env, auth.sub, edition);
    if (!registration) return conflict("no_registration");
    if (registration.status === "PAID") return conflict("already_paid");
    if (registration.status !== "PENDING") return conflict("registration_not_pending");

    // Cobrança ainda válida volta; a de outro valor (a chave do PIX de teste
    // mudou) é apagada na Woovi e outra é gerada.
    const existing = await chargeToReuse(context.env, registration, auth.email, true);
    if (existing) return json(200, { payment: chargeView(existing), paymentError: null });

    const name = await context.env.DB.prepare("SELECT name FROM users WHERE id = ?1")
      .bind(auth.sub)
      .first<{ name: string | null }>();

    const result = await chargeRegistration(context.env, {
      registrationId: registration.id,
      name: name?.name || auth.email.split("@")[0],
      email: auth.email,
      sleepAtMonastery: registration.sleep_at_monastery === 1,
      edition,
    });

    // 200 mesmo sem cobrança: a tela lê `paymentError` para dizer o motivo
    // certo ("pagamento ainda não liberado"). Um 5xx viraria erro genérico.
    return json(200, {
      payment: chargeView(result.charge),
      paymentError: result.paymentError,
    });
  } catch (error) {
    console.error("POST /api/me/registration/payment falhou:", error);
    return serverError();
  }
};
