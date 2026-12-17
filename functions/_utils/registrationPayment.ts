/// <reference types="@cloudflare/workers-types" />
/**
 * O que fazer com uma inscrição quando a Woovi confirma que a cobrança dela
 * foi paga. Um só lugar para o webhook, a consulta de status e o reconcile-pix,
 * para os três seguirem a mesma regra:
 *
 * - PENDENTE sem número: vira PAGA e ganha o próximo número livre;
 * - PENDENTE com número (voltou de um cancelamento e reaproveitou a linha):
 *   vira PAGA mantendo o número que já era dela;
 * - CANCELADA: não reativa sozinha (decisão do organizador, 17/12/2026); vai
 *   para conferência manual no admin;
 * - PAGA com número: nada a fazer (aviso repetido).
 */
import { assignRegistrationNumber } from "./registrationNumber";
import { flagLatePayment } from "./latePayments";

export type PaymentOutcome =
  | { kind: "paid"; registrationNumber: string }
  | { kind: "already_paid" }
  | { kind: "late_payment" }
  | { kind: "not_found" };

interface StateRow {
  status: string;
  registration_number: string | null;
}

async function readState(DB: D1Database, id: string): Promise<StateRow | null> {
  return DB.prepare("SELECT status, registration_number FROM registrations WHERE id = ?1")
    .bind(id)
    .first<StateRow>();
}

export async function confirmRegistrationPayment(
  DB: D1Database,
  registrationId: string,
  paymentRef: string
): Promise<PaymentOutcome> {
  // Duas voltas: se a linha mudar entre a leitura e o UPDATE (ex.: a lotação
  // cancelou a inscrição nesse meio-tempo), relê e decide de novo.
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const row = await readState(DB, registrationId);
    if (!row) return { kind: "not_found" };

    if (row.status === "CANCELED") {
      await flagLatePayment(DB, registrationId, paymentRef);
      return { kind: "late_payment" };
    }

    if (row.registration_number) {
      if (row.status === "PAID") return { kind: "already_paid" };
      const result = await DB.prepare(
        "UPDATE registrations SET status = 'PAID', paid_at = COALESCE(paid_at, ?1) WHERE id = ?2 AND status = 'PENDING'"
      )
        .bind(Date.now(), registrationId)
        .run();
      if (result?.meta?.changes) return { kind: "paid", registrationNumber: row.registration_number };
      continue;
    }

    const number = await assignRegistrationNumber(DB, registrationId, ["PENDING", "PAID"]);
    if (number) return { kind: "paid", registrationNumber: number };
  }

  const final = await readState(DB, registrationId);
  if (final?.status === "CANCELED") {
    await flagLatePayment(DB, registrationId, paymentRef);
    return { kind: "late_payment" };
  }
  return { kind: "already_paid" };
}
