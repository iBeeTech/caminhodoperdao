/// <reference types="@cloudflare/workers-types" />
import { conflict, json, notFound, serverError } from "../../../../_utils/responses";
import { authorizeUserRequest } from "../../../../_utils/userAuth";
import { getCurrentEdition } from "../../../../_utils/eventYear";
import { createRefundRequest } from "../../../../_utils/refunds";
import { deleteWooviCharge } from "../../../../_utils/woovi";
import { registrationPriceCents } from "../../../../_utils/checkout";
import { getDependentRegistration } from "../../../../_utils/dependents";
import { DependentsEnv, loadOwnerProfile } from "../../../../_utils/dependentsView";

type Env = DependentsEnv & { WOOVI_APP_ID?: string };

/**
 * POST /api/me/dependentes/:id/cancelar — cancela a inscrição de UM
 * dependente, nesta caminhada.
 *
 * Mesmas regras do cancelamento do titular (`api/me/registration/cancel.ts`):
 * - transferência em andamento tranca o cancelamento;
 * - PENDENTE: o PIX é invalidado ANTES; se a Woovi recusar, provavelmente
 *   acabou de ser pago, e a inscrição não é cancelada;
 * - PAGA: abre o pedido de estorno em /admin/estorno. A chave PIX é a do
 *   titular — foi ele quem pagou.
 */
export const onRequestPost: PagesFunction<Env> = async context => {
  const auth = await authorizeUserRequest(context.request, context.env);
  if (auth instanceof Response) return auth;

  try {
    const env = context.env;
    const edition = getCurrentEdition(env);
    const dependentId = typeof context.params.id === "string" ? context.params.id : "";
    const registration = await getDependentRegistration(env.DB, auth.sub, dependentId, edition);
    if (!registration || !["PENDING", "PAID"].includes(registration.status)) {
      return notFound("no_active_registration");
    }

    const openTransfer = await env.DB.prepare(
      `SELECT id FROM registration_transfers
        WHERE registration_id = ?1 AND status IN ('PENDENTE','LIBERADA')`
    )
      .bind(registration.id)
      .first<{ id: string }>();
    if (openTransfer) return conflict("transfer_in_progress");

    if (
      registration.status === "PENDING" &&
      registration.payment_provider === "woovi" &&
      registration.payment_ref
    ) {
      const appId = env.WOOVI_APP_ID;
      if (appId) {
        const { deleted } = await deleteWooviCharge(appId, registration.payment_ref);
        if (!deleted) return conflict("payment_already_made");
      } else {
        console.warn(`cancelamento de ${registration.id} sem WOOVI_APP_ID: PIX não invalidado.`);
      }
    }

    // Condicional: se o webhook marcou PAGA entre a leitura e aqui, o UPDATE
    // não pega, e a pessoa vê o erro em vez de uma vaga paga cancelada sem
    // pedido de estorno.
    const result = await env.DB.prepare(
      "UPDATE registrations SET status = 'CANCELED' WHERE id = ?1 AND status = ?2"
    )
      .bind(registration.id, registration.status)
      .run();
    if (!result.meta?.changes) return conflict("registration_changed");

    if (registration.status === "PAID") {
      const owner = await loadOwnerProfile(env, auth.sub);
      const paid = registration.payment_ref
        ? await env.DB.prepare(
            `SELECT amount_cents FROM payments
              WHERE correlation_id = ?1 OR provider_charge_id = ?1
              ORDER BY created_at DESC LIMIT 1`
          )
            .bind(registration.payment_ref)
            .first<{ amount_cents: number }>()
        : null;
      await createRefundRequest(env.DB, {
        type: "inscricao",
        sourceId: registration.id,
        name: registration.name,
        phone: registration.phone,
        email: registration.email,
        amountCents:
          paid?.amount_cents ??
          registrationPriceCents(env, registration.sleep_at_monastery === 1) ??
          0,
        pixKey: owner?.refund_pix_key ?? null,
      });
    }

    return json(200, { canceled: true, refundRequested: registration.status === "PAID" });
  } catch (error) {
    console.error("POST /api/me/dependentes/:id/cancelar falhou:", error);
    return serverError();
  }
};
