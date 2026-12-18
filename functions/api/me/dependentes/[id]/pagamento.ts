/// <reference types="@cloudflare/workers-types" />
import { conflict, json, notFound, serverError } from "../../../../_utils/responses";
import { authorizeUserRequest } from "../../../../_utils/userAuth";
import { getCurrentEdition } from "../../../../_utils/eventYear";
import { chargeRegistration, chargeToReuse, chargeView } from "../../../../_utils/myRegistration";
import { getDependentRegistration } from "../../../../_utils/dependents";
import { DependentsEnv } from "../../../../_utils/dependentsView";

/**
 * POST /api/me/dependentes/:id/pagamento — gera (ou devolve) o PIX da
 * inscrição PENDENTE de um dependente. Mesmas regras de
 * `api/me/registration/payment.ts`: cobrança ainda válida é devolvida, não
 * refeita, para não haver dois QR pagáveis para a mesma vaga.
 */
export const onRequestPost: PagesFunction<DependentsEnv> = async context => {
  const auth = await authorizeUserRequest(context.request, context.env);
  if (auth instanceof Response) return auth;

  try {
    const env = context.env;
    const edition = getCurrentEdition(env);
    const dependentId = typeof context.params.id === "string" ? context.params.id : "";
    const registration = await getDependentRegistration(env.DB, auth.sub, dependentId, edition);
    if (!registration) return notFound("no_registration");
    if (registration.status === "PAID") return conflict("already_paid");
    if (registration.status !== "PENDING") return conflict("registration_not_pending");

    // Cobrança ainda válida volta; a de outro valor (a chave do PIX de teste
    // mudou) é apagada na Woovi e outra é gerada.
    const existing = await chargeToReuse(env, registration, auth.email, true);
    if (existing) return json(200, { payment: chargeView(existing), paymentError: null });

    const result = await chargeRegistration(env, {
      registrationId: registration.id,
      name: registration.name,
      email: auth.email,
      sleepAtMonastery: registration.sleep_at_monastery === 1,
      edition,
    });
    return json(200, { payment: chargeView(result.charge), paymentError: result.paymentError });
  } catch (error) {
    console.error("POST /api/me/dependentes/:id/pagamento falhou:", error);
    return serverError();
  }
};
