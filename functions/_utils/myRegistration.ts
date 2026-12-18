/// <reference types="@cloudflare/workers-types" />
import type { Edition } from "./eventYear";
import {
  CheckoutEnv,
  CheckoutError,
  RegistrationCharge,
  createRegistrationCharge,
  loadRegistrationCharge,
} from "./checkout";
import { isTestPayer, isTestRegistration } from "./testPayment";
import { deleteWooviCharge } from "./woovi";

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
 * Amarra a cobrança nova à inscrição e grava, no MESMO UPDATE, se ela é de
 * teste (migration 048). Juntos de propósito (code review de 18/12/2026): com
 * a marca num UPDATE à parte, uma falha só dela deixaria um PIX de R$ 1,00 ser
 * numerado na sequência dos peregrinos.
 *
 * created_at volta a "agora" junto com a cobrança nova (code review de
 * 17/12/2026): `expirePending` cancela PENDENTE com created_at de mais de 24h.
 * Sem isto, uma inscrição reativada (ou com PIX gerado de novo) era cancelada
 * na próxima varredura, com o PIX novo ainda pagável.
 */
async function bindCharge(
  DB: D1Database,
  registrationId: string,
  charge: RegistrationCharge,
  testPayment: boolean
): Promise<void> {
  try {
    await DB.prepare(
      `UPDATE registrations
          SET payment_provider = ?2, payment_ref = ?3, created_at = datetime('now'), test_payment = ?4
        WHERE id = ?1 AND status = 'PENDING'`
    )
      .bind(registrationId, charge.provider, charge.paymentRef, testPayment ? 1 : 0)
      .run();
  } catch (error) {
    // Sem a 048 a coluna não existe. Aí ninguém é testador (isTestPayer lê a
    // mesma migration), e o UPDATE de sempre basta. Testador sem a coluna não
    // existe: se existir, a cobrança falha em vez de numerar errado.
    if (testPayment) throw error;
    await DB.prepare(
      `UPDATE registrations
          SET payment_provider = ?2, payment_ref = ?3, created_at = datetime('now')
        WHERE id = ?1 AND status = 'PENDING'`
    )
      .bind(registrationId, charge.provider, charge.paymentRef)
      .run();
  }
}

/**
 * O PIX já gerado para esta inscrição, se ainda serve.
 *
 * Não serve quando o valor de teste mudou desde que ele foi gerado (a chave do
 * PIX de teste foi ligada ou desligada para esta conta): com `invalidate`, o
 * PIX velho é apagado na Woovi antes de a pessoa gerar outro, para não ficar
 * um PIX de R$ 1,00 pagável depois de o teste acabar (code review de
 * 18/12/2026). Se a Woovi não apagar (provavelmente acabou de ser pago), o PIX
 * velho continua valendo e nenhum outro é gerado.
 *
 * `email` é o da conta que gera o PIX, o mesmo que `chargeRegistration` usa.
 */
export async function chargeToReuse(
  env: CheckoutEnv,
  registration: { id: string; payment_provider: string | null; payment_ref: string | null },
  email: string,
  invalidate: boolean
): Promise<RegistrationCharge | null> {
  const existing = await loadRegistrationCharge(env.DB, registration.payment_provider, registration.payment_ref);
  if (!existing) return null;

  const [tester, marked] = await Promise.all([
    isTestPayer(env.DB, email),
    isTestRegistration(env.DB, registration.id),
  ]);
  if (tester === marked) return existing;
  if (!invalidate) return null;

  if (env.WOOVI_APP_ID && registration.payment_ref) {
    const { deleted } = await deleteWooviCharge(env.WOOVI_APP_ID, registration.payment_ref);
    if (!deleted) return existing;
  }
  return null;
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
    await bindCharge(env.DB, input.registrationId, charge, testPayment);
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
