/// <reference types="@cloudflare/workers-types" />
import { json, serverError } from "../../_utils/responses";
import { EventWalkEnv, getCurrentEdition, walkLabel } from "../../_utils/eventYear";
import { RegistrationWindowEnv, getRegistrationWindow } from "../../_utils/registrationWindow";
import { CapacityEnv, getCapacityLimits } from "../../_utils/capacity";
import { CheckoutEnv, registrationPriceCents } from "../../_utils/checkout";
import { getPaymentDeadlineHours } from "../../_utils/registrationSettings";

type Env = EventWalkEnv &
  RegistrationWindowEnv &
  CapacityEnv &
  CheckoutEnv & { PAYMENT_DEADLINE_HOURS?: string };

/**
 * As regras da inscrição em andamento, para telas públicas (o aviso "Antes de
 * começar" da home). Já com a configuração do `/admin/caminhadas` aplicada pelo
 * middleware. Nada pessoal: é o que já sai no cartaz.
 */
export const onRequestGet: PagesFunction<Env> = async context => {
  try {
    const edition = getCurrentEdition(context.env);
    const window = getRegistrationWindow(context.env);
    const limits = getCapacityLimits(context.env);
    return new Response(
      JSON.stringify({
        year: edition.year,
        walk: edition.walk,
        walkLabel: walkLabel(edition.walk),
        opensAt: window.opensAt,
        closesAt: window.closesAt,
        isOpen: window.isOpen,
        isClosed: window.isClosed,
        priceCents: registrationPriceCents(context.env, false),
        spots: limits.maxRegistrationsNonStaff,
        monasteryOffered: limits.maxRegistrationsSleep > 0,
        paymentDeadlineHours: getPaymentDeadlineHours(context.env),
      }),
      {
        status: 200,
        headers: {
          "Content-Type": "application/json",
          // Um minuto basta: o admin troca a data e a home acompanha logo.
          "Cache-Control": "public, max-age=60",
        },
      }
    );
  } catch (error) {
    console.error("GET /api/registration/info falhou:", error);
    return serverError();
  }
};
