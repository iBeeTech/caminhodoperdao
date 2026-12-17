/// <reference types="@cloudflare/workers-types" />
import { enforceCapacity, EnforceCapacityEnv } from "../../_utils/enforceCapacity";
import { nextRegistrationNumber } from "../../_utils/registrationNumber";
import {
  CardGatewayEnv,
  CardGatewayError,
  getCardGateway,
  isCardProvider,
} from "../../_utils/cardGateway";

type Env = EnforceCapacityEnv & CardGatewayEnv & { DB: D1Database };

/**
 * Webhook do gateway de CARTÃO — POST /api/webhooks/cartao.
 *
 * Genérico de propósito: quem entende o formato e CONFERE a autenticidade da
 * notificação é o adaptador (`_utils/cardGateway.ts`). Aqui só se aplica o
 * resultado já validado: achar a inscrição, marcar PAID, numerar e rodar a
 * regra de lotação — o mesmo que o webhook do PIX faz.
 *
 * Sem adaptador configurado, responde 503: o gateway tenta de novo depois, e
 * nada é marcado como pago por uma notificação que ninguém conseguiu validar.
 */
export const onRequestPost: PagesFunction<Env> = async context => {
  const gateway = getCardGateway(context.env);
  if (!gateway) {
    console.error("[cartao] webhook recebido sem CARD_GATEWAY configurado.");
    return new Response("not_configured", { status: 503 });
  }

  let event;
  try {
    event = await gateway.readWebhook(context.request);
  } catch (error) {
    if (error instanceof CardGatewayError && error.code === "invalid_signature") {
      console.warn("[cartao] notificação com assinatura inválida recusada.");
      return new Response("invalid_signature", { status: 401 });
    }
    console.error("[cartao] falha ao ler a notificação:", error);
    // 5xx: o gateway reenvia mais tarde.
    return new Response("webhook_error", { status: 500 });
  }
  if (!event) return new Response("OK", { status: 200 });

  // Pela referência no gateway (payment_ref) e, se vier, pelo id da inscrição.
  const registration = await context.env.DB.prepare(
    `SELECT id, status, payment_provider, payment_ref FROM registrations
      WHERE (payment_ref = ?1 AND ?1 IS NOT NULL) OR (id = ?2 AND ?2 IS NOT NULL)
      LIMIT 1`
  )
    .bind(event.reference, event.registrationId)
    .first<{ id: string; status: string; payment_provider: string | null; payment_ref: string | null }>();

  if (!registration || !isCardProvider(registration.payment_provider)) {
    console.warn(`[cartao] notificação sem inscrição correspondente (${event.reference}).`);
    return new Response("OK", { status: 200 });
  }

  if (event.status === "paid" && registration.status !== "PAID") {
    if (registration.status === "CANCELED") {
      // Mesma regra do PIX: quem pagou não fica "pago e cancelado".
      console.warn(`[OVERFLOW] inscrição ${registration.id} paga no cartão depois de cancelada.`);
    }
    const registrationNumber = await nextRegistrationNumber(context.env.DB, registration.id);
    await context.env.DB.prepare(
      "UPDATE registrations SET status = 'PAID', paid_at = ?2, registration_number = ?3 WHERE id = ?1 AND status != 'PAID'"
    )
      .bind(registration.id, Date.now(), registrationNumber)
      .run();
    if (registration.payment_ref) {
      await context.env.DB.prepare(
        "UPDATE payments SET status = 'paid', updated_at = ?2 WHERE correlation_id = ?1"
      )
        .bind(registration.payment_ref, Date.now())
        .run();
    }
    console.log(`[cartao] inscrição ${registration.id} paga (número ${registrationNumber}).`);
    await enforceCapacity(context.env);
  } else if (event.status === "refunded") {
    // Estorno de cartão volta pelo próprio cartão (Planning.md, bloco 7). A
    // inscrição não muda sozinha: a organização decide o que fazer com a vaga.
    console.warn(`[cartao] estorno/chargeback da inscrição ${registration.id}.`);
  }

  return new Response("OK", { status: 200 });
};
