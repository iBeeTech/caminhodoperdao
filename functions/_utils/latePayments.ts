/// <reference types="@cloudflare/workers-types" />
/**
 * Pagamento que chega numa inscrição já CANCELADA (migration 043).
 *
 * Decidido pelo organizador em 17/12/2026: esses casos vão para conferência
 * manual. O webhook só marca; a organização decide no admin entre
 * - reativar: a inscrição volta a ser paga e ganha número;
 * - estornar: vira um pedido de estorno na tela de Estornos.
 */
import { assignRegistrationNumber } from "./registrationNumber";
import { createRefundRequest } from "./refunds";

export type LatePaymentAction = "reativar" | "estornar";

export interface LatePaymentRow {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  event_year: number | null;
  walk: string | null;
  late_payment_ref: string;
  late_payment_at: string;
  amount_cents: number | null;
}

/**
 * Marca a inscrição para conferência. Idempotente: o mesmo aviso repetido não
 * mexe. Uma cobrança NOVA paga depois de um caso já decidido (a pessoa voltou,
 * foi cancelada de novo e pagou de novo) reabre a conferência.
 */
export async function flagLatePayment(DB: D1Database, registrationId: string, ref: string): Promise<void> {
  await DB.prepare(
    `UPDATE registrations
        SET late_payment_ref = ?1, late_payment_at = ?2,
            late_payment_resolution = NULL, late_payment_resolved_at = NULL, late_payment_resolved_by = NULL
      WHERE id = ?3 AND status = 'CANCELED'
        AND (late_payment_at IS NULL
             OR (late_payment_resolved_at IS NOT NULL AND late_payment_ref IS NOT ?1))`
  )
    .bind(ref, new Date().toISOString(), registrationId)
    .run();
}

/** As que ainda esperam decisão. */
export async function listLatePayments(DB: D1Database): Promise<LatePaymentRow[]> {
  const { results } = await DB.prepare(
    `SELECT r.id, r.name, r.email, r.phone, r.event_year, r.walk,
            r.late_payment_ref, r.late_payment_at,
            (SELECT p.amount_cents FROM payments p
              WHERE p.correlation_id = r.late_payment_ref OR p.provider_charge_id = r.late_payment_ref
              ORDER BY p.created_at DESC LIMIT 1) AS amount_cents
       FROM registrations r
      WHERE r.late_payment_at IS NOT NULL AND r.late_payment_resolved_at IS NULL
      ORDER BY r.late_payment_at`
  ).all<LatePaymentRow>();
  return results ?? [];
}

export type ResolveResult =
  | { ok: true; registrationNumber?: string }
  | { ok: false; error: "not_found" | "already_resolved" | "not_canceled" | "refund_failed" };

export async function resolveLatePayment(
  DB: D1Database,
  registrationId: string,
  action: LatePaymentAction,
  adminEmail: string
): Promise<ResolveResult> {
  const row = await DB.prepare(
    `SELECT id, name, email, phone, status, late_payment_ref, late_payment_at, late_payment_resolved_at
       FROM registrations WHERE id = ?1`
  )
    .bind(registrationId)
    .first<{
      id: string;
      name: string;
      email: string | null;
      phone: string | null;
      status: string;
      late_payment_ref: string | null;
      late_payment_at: string | null;
      late_payment_resolved_at: string | null;
    }>();

  if (!row || !row.late_payment_at) return { ok: false, error: "not_found" };
  if (row.late_payment_resolved_at) return { ok: false, error: "already_resolved" };

  // Marca a decisão primeiro, de forma condicional: dois cliques (ou dois
  // admins) não reativam e estornam a mesma inscrição.
  const claim = await DB.prepare(
    `UPDATE registrations
        SET late_payment_resolution = ?1, late_payment_resolved_at = ?2, late_payment_resolved_by = ?3
      WHERE id = ?4 AND late_payment_at IS NOT NULL AND late_payment_resolved_at IS NULL`
  )
    .bind(action === "reativar" ? "reativada" : "estorno", new Date().toISOString(), adminEmail, registrationId)
    .run();
  if (!claim?.meta?.changes) return { ok: false, error: "already_resolved" };

  if (action === "reativar") {
    if (row.status !== "CANCELED") {
      await undoClaim(DB, registrationId);
      return { ok: false, error: "not_canceled" };
    }
    let number: string | null;
    try {
      number = await assignRegistrationNumber(DB, registrationId, ["CANCELED"]);
    } catch (error) {
      await undoClaim(DB, registrationId);
      throw error;
    }
    if (!number) {
      await undoClaim(DB, registrationId);
      return { ok: false, error: "not_canceled" };
    }
    return { ok: true, registrationNumber: number };
  }

  const payment = row.late_payment_ref
    ? await DB.prepare(
        `SELECT amount_cents FROM payments
          WHERE correlation_id = ?1 OR provider_charge_id = ?1
          ORDER BY created_at DESC LIMIT 1`
      )
        .bind(row.late_payment_ref)
        .first<{ amount_cents: number }>()
    : null;

  // Um estorno por cobrança: a mesma inscrição pode ter mais de um PIX pago
  // depois de cancelada, e o estorno é único por (tipo, origem).
  const sourceId = `${registrationId}:${row.late_payment_ref ?? ""}`;
  await createRefundRequest(DB, {
    type: "inscricao",
    sourceId,
    name: row.name,
    phone: row.phone,
    email: row.email,
    amountCents: payment?.amount_cents ?? 0,
  });
  // createRefundRequest engole o próprio erro: confere se o estorno existe
  // antes de dar o caso por resolvido.
  const created = await DB.prepare(
    "SELECT id FROM refund_requests WHERE type = 'inscricao' AND source_id = ?1"
  )
    .bind(sourceId)
    .first<{ id: string }>();
  if (!created) {
    await undoClaim(DB, registrationId);
    return { ok: false, error: "refund_failed" };
  }
  return { ok: true };
}

async function undoClaim(DB: D1Database, registrationId: string): Promise<void> {
  await DB.prepare(
    `UPDATE registrations
        SET late_payment_resolution = NULL, late_payment_resolved_at = NULL, late_payment_resolved_by = NULL
      WHERE id = ?1`
  )
    .bind(registrationId)
    .run();
}
