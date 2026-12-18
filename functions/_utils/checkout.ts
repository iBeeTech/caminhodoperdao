/// <reference types="@cloudflare/workers-types" />
import { getPaymentProvider, parseRegistrationCostCents } from "./payment";
import { savePayment } from "./payments";
import { Edition, walkLabel } from "./eventYear";
import { getPaymentDeadlineHours } from "./registrationSettings";
import { TEST_PAYMENT_CENTS } from "./testPayment";

/**
 * A cobrança da inscrição: PIX pela Woovi.
 *
 * Decidido em 17/12/2026: a Quaresma de 2027 usa SÓ a Woovi. O cartão (gateway
 * de uma empresa de um amigo do organizador) fica para depois da Quaresma, em
 * outra frente — por isso não há escolha de checkout aqui ainda.
 *
 * Secret do Pages (nunca no wrangler.toml): `WOOVI_APP_ID`, que já existe.
 */

export interface CheckoutEnv {
  DB: D1Database;
  WOOVI_APP_ID?: string;
  SITE_URL?: string;
  REGISTRATION_COST?: string;
  REGISTRATION_COST_MONASTERY?: string;
  /** Prazo do PIX em horas (ver getPaymentDeadlineHours). */
  PAYMENT_DEADLINE_HOURS?: string;
}

/** Nome gravado em `registrations.payment_provider`. */
export const PROVIDER_WOOVI = "woovi";

/**
 * Valor da inscrição em centavos, a partir das envs de sempre
 * (REGISTRATION_COST / REGISTRATION_COST_MONASTERY, em reais).
 *
 * ⚠️ Diferente do fluxo público antigo, aqui NÃO existe valor padrão: sem a
 * env, a cobrança é recusada. O fluxo antigo caía em R$ 10,00 em silêncio — e
 * cobrar o valor errado de 130 pessoas é pior do que não cobrar ainda.
 */
export function registrationPriceCents(env: CheckoutEnv, sleepAtMonastery: boolean): number | null {
  const general = parseRegistrationCostCents(env.REGISTRATION_COST);
  if (general === null) return null;
  if (!sleepAtMonastery) return general;
  return parseRegistrationCostCents(env.REGISTRATION_COST_MONASTERY) ?? general;
}

export interface RegistrationChargeInput {
  registrationId: string;
  name: string;
  email: string;
  sleepAtMonastery: boolean;
  edition: Edition;
  /**
   * PIX de teste de R$ 1,00 (migration 048): quem decide é `chargeRegistration`,
   * pelo e-mail da conta que gera o PIX. Ausente = valor normal.
   */
  testPayment?: boolean;
}

export interface RegistrationCharge {
  provider: string;
  paymentRef: string;
  amountCents: number;
  /** PIX (Woovi): copia-e-cola, imagem e validade. */
  pix: { brcode: string; qrCodeImage: string | null; expiresAt: number };
}

export class CheckoutError extends Error {
  constructor(public readonly code: string, message?: string) {
    super(message ?? code);
  }
}

/** Validade de uma cobrança da inscrição: o prazo do PIX do admin (padrão 24h). */
const chargeTtlMs = (env: CheckoutEnv) => getPaymentDeadlineHours(env) * 60 * 60 * 1000;

export async function createRegistrationCharge(
  env: CheckoutEnv,
  input: RegistrationChargeInput
): Promise<RegistrationCharge> {
  // O teste não depende do valor configurado: dá para testar o PIX antes de
  // alguém digitar o preço da caminhada.
  const amountCents = input.testPayment
    ? TEST_PAYMENT_CENTS
    : registrationPriceCents(env, input.sleepAtMonastery);
  if (amountCents === null) throw new CheckoutError("price_not_configured");

  const description = `Inscrição${input.testPayment ? " (TESTE)" : ""} - ${walkLabel(input.edition.walk)} ${input.edition.year}`;
  return createWooviCharge(env, input, amountCents, description);
}

async function createWooviCharge(
  env: CheckoutEnv,
  input: RegistrationChargeInput,
  amountCents: number,
  description: string
): Promise<RegistrationCharge> {
  if (!env.WOOVI_APP_ID) throw new CheckoutError("payment_provider_not_configured");

  const provider = getPaymentProvider(env);
  const ttl = chargeTtlMs(env);
  const charge = await provider.createCharge({
    name: input.name,
    email: input.email,
    amountCents,
    comment: description,
    expiresInSeconds: ttl / 1000,
  });

  const now = Date.now();
  const expiresAt = charge.expires_at ? Date.parse(charge.expires_at) || now + ttl : now + ttl;

  await savePayment(env.DB, {
    email: input.email,
    correlation_id: charge.payment_ref,
    provider_charge_id: charge.payment_ref,
    amount_cents: amountCents,
    status: "pending",
    brcode: charge.qrCodeText,
    qr_code_image: charge.qrCodeImageUrl || null,
    qr_code_url: charge.qrCodeImageUrl || null,
    expires_at: expiresAt,
    created_at: now,
    updated_at: now,
  });

  return {
    provider: PROVIDER_WOOVI,
    paymentRef: charge.payment_ref,
    amountCents,
    pix: {
      brcode: charge.qrCodeText,
      qrCodeImage: charge.qrCodeImageUrl ?? null,
      expiresAt,
    },
  };
}

/** A cobrança já gerada para uma inscrição, para a tela mostrar de novo. */
export async function loadRegistrationCharge(
  DB: D1Database,
  provider: string | null,
  paymentRef: string | null
): Promise<RegistrationCharge | null> {
  if (provider !== PROVIDER_WOOVI || !paymentRef) return null;
  const row = await DB.prepare(
    `SELECT correlation_id, amount_cents, brcode, qr_code_image, qr_code_url, expires_at
       FROM payments
      WHERE correlation_id = ?1 OR provider_charge_id = ?1
      ORDER BY created_at DESC
      LIMIT 1`
  )
    .bind(paymentRef)
    .first<{
      correlation_id: string;
      amount_cents: number;
      brcode: string | null;
      qr_code_image: string | null;
      qr_code_url: string | null;
      expires_at: number | null;
    }>();
  if (!row) return null;

  // Cobrança vencida não volta para a tela: a pessoa gera outra.
  if (row.expires_at && row.expires_at <= Date.now()) return null;

  if (!row.brcode) return null;
  return {
    provider,
    paymentRef,
    amountCents: row.amount_cents,
    pix: {
      brcode: row.brcode,
      qrCodeImage: row.qr_code_image,
      expiresAt: row.expires_at ?? Date.now() + 24 * 60 * 60 * 1000,
    },
  };
}
