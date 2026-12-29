/// <reference types="@cloudflare/workers-types" />
import type { CheckoutEnv } from "./checkout";
import type { Edition } from "./eventYear";
import { clearTestMark, retireCharge } from "./myRegistration";
import { MAX_NUMBER_ATTEMPTS, isNumberConflict, nextSequenceNumber } from "./registrationNumber";

/**
 * Staff pelo login normal (pedido de 28/12/2026).
 *
 * Quem é da equipe cria conta e se inscreve como todo mundo. O que muda é a
 * marca `users.is_staff`, que só o admin geral liga em /admin/contas: com ela
 * a inscrição sai de graça, já confirmada, e não ocupa vaga de peregrino.
 * Substitui o antigo link /staff com código.
 *
 * A marca é sempre lida do banco, nunca do token nem do corpo da requisição.
 */

/** O que aconteceu com a inscrição da pessoa quando o papel dela mudou. */
export type StaffRegistrationChange =
  /** Não há inscrição ativa para mexer, ou ela já estava do jeito certo. */
  | "none"
  /** Estava aguardando pagamento: virou inscrição de staff, gratuita. */
  | "confirmed_free"
  /** Já estava paga: virou staff e liberou a vaga. O dinheiro não foi mexido. */
  | "converted_paid"
  /** Era gratuita de staff: foi cancelada ao tirar o papel. */
  | "canceled_free"
  /** Tinha sido paga: voltou a contar como peregrino. */
  | "restored_paid"
  /** O PIX não pôde ser apagado (provavelmente acabou de ser pago). */
  | "payment_in_progress"
  | "transfer_in_progress"
  | "checked_in"
  /** O papel foi salvo, mas ajustar a inscrição deu erro. */
  | "failed";

const FREE_PROVIDER = "cortesia";

interface ActiveRegistration {
  id: string;
  status: string;
  is_staff: number;
  payment_provider: string | null;
  payment_ref: string | null;
  checked_in_at: string | null;
}

export async function isStaffAccount(DB: D1Database, userId: string): Promise<boolean> {
  const row = await DB.prepare("SELECT is_staff FROM users WHERE id = ?1")
    .bind(userId)
    .first<{ is_staff: number }>();
  return row?.is_staff === 1;
}

async function loadActive(
  DB: D1Database,
  userId: string,
  edition: Edition
): Promise<ActiveRegistration | null> {
  return (
    (await DB.prepare(
      `SELECT id, status, is_staff, payment_provider, payment_ref, checked_in_at
         FROM registrations
        WHERE user_id = ?1 AND event_year = ?2 AND walk = ?3 AND status IN ('PAID','PENDING')
        ORDER BY created_at DESC LIMIT 1`
    )
      .bind(userId, edition.year, edition.walk)
      .first<ActiveRegistration>()) ?? null
  );
}

/**
 * Confirma uma inscrição PENDENTE como staff: gratuita, com número "S-".
 * Devolve o número, ou null se ela não estava mais pendente.
 */
export async function confirmStaffRegistration(
  DB: D1Database,
  registrationId: string,
  edition: Edition
): Promise<string | null> {
  await clearTestMark(DB, registrationId);
  let lastError: unknown = null;
  for (let attempt = 0; attempt < MAX_NUMBER_ATTEMPTS; attempt += 1) {
    const number = await nextSequenceNumber(DB, "S-", edition.year, edition.walk);
    try {
      const result = await DB.prepare(
        `UPDATE registrations
            SET status = 'PAID', is_staff = 1, payment_provider = ?2, payment_ref = NULL,
                registration_number = ?3, paid_at = ?4
          WHERE id = ?1 AND status = 'PENDING'`
      )
        .bind(registrationId, FREE_PROVIDER, number, new Date().toISOString())
        .run();
      return result.meta.changes ? number : null;
    } catch (error) {
      // Duas confirmações no mesmo instante: o índice único barra, tenta o próximo.
      if (!isNumberConflict(error)) throw error;
      lastError = error;
    }
  }
  throw lastError ?? new Error("registration_number_conflict");
}

/**
 * PIX aberto de uma inscrição que vai virar gratuita. Precisa sair do ar antes,
 * senão a pessoa pagaria por uma vaga de graça. false = não saiu.
 */
export async function retireOpenCharge(
  env: CheckoutEnv,
  registration: { payment_provider: string | null; payment_ref: string | null }
): Promise<boolean> {
  if (registration.payment_provider !== "woovi" || !registration.payment_ref) return true;
  return retireCharge(env, registration.payment_ref);
}

/** Ajusta a inscrição da edição em andamento de quem ACABOU de virar staff. */
export async function applyStaffRole(
  env: CheckoutEnv,
  userId: string,
  edition: Edition
): Promise<{ change: StaffRegistrationChange; registrationId: string | null }> {
  const registration = await loadActive(env.DB, userId, edition);
  if (!registration || registration.is_staff === 1) return { change: "none", registrationId: null };
  const done = (change: StaffRegistrationChange) => ({ change, registrationId: registration.id });

  // A vaga já foi prometida a outra pessoa: ela não pode ganhar uma de staff.
  const transfer = await env.DB.prepare(
    `SELECT id FROM registration_transfers
      WHERE registration_id = ?1 AND status IN ('PENDENTE','LIBERADA')`
  )
    .bind(registration.id)
    .first<{ id: string }>();
  if (transfer) return done("transfer_in_progress");

  if (registration.status === "PENDING") {
    if (!(await retireOpenCharge(env, registration))) return done("payment_in_progress");
    const number = await confirmStaffRegistration(env.DB, registration.id, edition);
    return done(number ? "confirmed_free" : "payment_in_progress");
  }

  // Paga: número, QR e pagamento ficam como estão (a pessoa já recebeu o
  // e-mail com eles). Só deixa de contar nas vagas de peregrino.
  const result = await env.DB.prepare(
    "UPDATE registrations SET is_staff = 1 WHERE id = ?1 AND status = 'PAID'"
  )
    .bind(registration.id)
    .run();
  return done(result.meta.changes ? "converted_paid" : "none");
}

/** Ajusta a inscrição de quem DEIXOU de ser staff. */
export async function removeStaffRole(
  DB: D1Database,
  userId: string,
  edition: Edition
): Promise<StaffRegistrationChange> {
  const registration = await loadActive(DB, userId, edition);
  if (!registration || registration.is_staff !== 1) return "none";
  if (registration.checked_in_at) return "checked_in";

  // Gratuita só por ser staff: sem o papel, a pessoa se inscreve de novo e paga.
  if (registration.payment_provider === FREE_PROVIDER) {
    await DB.prepare("UPDATE registrations SET status = 'CANCELED' WHERE id = ?1 AND is_staff = 1")
      .bind(registration.id)
      .run();
    return "canceled_free";
  }
  await DB.prepare("UPDATE registrations SET is_staff = 0 WHERE id = ?1").bind(registration.id).run();
  return "restored_paid";
}
