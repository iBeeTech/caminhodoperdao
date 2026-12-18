/// <reference types="@cloudflare/workers-types" />
import type { Edition } from "./eventYear";
import {
  CheckoutEnv,
  CheckoutError,
  RegistrationCharge,
  createRegistrationCharge,
} from "./checkout";
import { isTestPayer } from "./testPayment";

/**
 * A inscrição de quem está logado e a cobrança dela.
 *
 * Compartilhado por `api/me/registration.ts` (inscrever) e
 * `api/me/registration/payment.ts` (gerar o pagamento de novo).
 */

export interface RegistrationRow {
  id: string;
  status: string;
  payment_provider: string | null;
  payment_ref: string | null;
  sleep_at_monastery: number;
  companion_name: string | null;
  invite_code: string | null;
  event_year: number;
  created_at: string;
  paid_at: string | null;
  /** Número da inscrição (ex.: "001-2027-Q"), dado quando o pagamento confirma. */
  registration_number: string | null;
}

export async function loadMyRegistration(
  env: { DB: D1Database },
  userId: string,
  edition: Edition
): Promise<RegistrationRow | null> {
  return (
    (await env.DB.prepare(
      `SELECT id, status, payment_provider, payment_ref, sleep_at_monastery,
              companion_name, invite_code, event_year, created_at, paid_at,
              registration_number
         FROM registrations
        WHERE user_id = ?1 AND event_year = ?2 AND walk = ?3
        ORDER BY created_at DESC
        LIMIT 1`
    )
      .bind(userId, edition.year, edition.walk)
      .first<RegistrationRow>()) ?? null
  );
}

/**
 * Gera a cobrança da inscrição e amarra o pagamento a ela.
 *
 * Falhar aqui NÃO desfaz a inscrição: a vaga já está reservada e a pessoa
 * tenta de novo pelo botão de pagamento. Devolve o código do erro para a tela
 * explicar ("pagamento ainda não configurado", "tente de novo").
 */
/**
 * Grava na inscrição se o PIX dela é de teste. É o que dá o número "T-" no
 * pagamento (registrationNumber.ts). Sem a 048 a coluna não existe: segue sem
 * marcar (o testador nem é reconhecido sem ela, então nada sai a R$ 1,00).
 */
async function markTestPayment(DB: D1Database, registrationId: string, testPayment: boolean): Promise<void> {
  try {
    await DB.prepare("UPDATE registrations SET test_payment = ?2 WHERE id = ?1 AND status = 'PENDING'")
      .bind(registrationId, testPayment ? 1 : 0)
      .run();
  } catch (error) {
    if (testPayment) console.error(`inscrição ${registrationId}: não deu para marcar o PIX de teste:`, error);
  }
}

export async function chargeRegistration(
  env: CheckoutEnv,
  input: { registrationId: string; name: string; email: string; sleepAtMonastery: boolean; edition: Edition }
): Promise<{ charge: RegistrationCharge | null; paymentError: string | null }> {
  try {
    // PIX de teste (migration 048): decidido aqui, pelo e-mail da conta que gera
    // o PIX, porque todo caminho que cobra inscrição passa por esta função (a do
    // titular, a do dependente e o "gerar pagamento" de novo).
    const testPayment = await isTestPayer(env.DB, input.email);
    const charge = await createRegistrationCharge(env, { ...input, testPayment });
    await markTestPayment(env.DB, input.registrationId, testPayment);
    await env.DB.prepare(
      // created_at volta a "agora" junto com a cobrança nova (code review de
      // 17/12/2026): `expirePending` cancela PENDENTE com created_at de mais de
      // 24h. Sem isto, uma inscrição reativada (ou com PIX gerado de novo) era
      // cancelada na próxima varredura, com o PIX novo ainda pagável.
      `UPDATE registrations
          SET payment_provider = ?2, payment_ref = ?3, created_at = datetime('now')
        WHERE id = ?1 AND status = 'PENDING'`
    )
      .bind(input.registrationId, charge.provider, charge.paymentRef)
      .run();
    return { charge, paymentError: null };
  } catch (error) {
    const code = error instanceof CheckoutError ? error.code : "payment_creation_failed";
    console.error(`cobrança da inscrição ${input.registrationId} falhou (${code}):`, error);
    return { charge: null, paymentError: code };
  }
}

export function chargeView(charge: RegistrationCharge | null) {
  if (!charge) return null;
  return {
    provider: charge.provider,
    amountCents: charge.amountCents,
    pix: charge.pix,
  };
}
