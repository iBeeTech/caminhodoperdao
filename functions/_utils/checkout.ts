/// <reference types="@cloudflare/workers-types" />
import { getPaymentProvider, parseRegistrationCostCents } from "./payment";
import { savePayment } from "./payments";
import { Edition, walkLabel } from "./eventYear";
import { CardGatewayEnv, CardGatewayError, getCardGateway, isCardProvider } from "./cardGateway";

/**
 * O checkout da inscrição, escolhido por env.
 *
 * Decidido em 17/12/2026: a cobrança fica pela **Woovi (só PIX)** por enquanto,
 * mas o checkout com **cartão** fica pronto para entrar trocando só a env
 * `PAYMENT_CHECKOUT` — sem deploy de código novo no dia da troca.
 *
 * - `PAYMENT_CHECKOUT=woovi` (padrão, e o valor usado se a env sumir): PIX pela
 *   Woovi, com QR code na própria tela, exatamente como era no fluxo público.
 * - `PAYMENT_CHECKOUT=cartao`: o gateway de CARTÃO, atrás da interface de
 *   `_utils/cardGateway.ts`. O gateway será o de uma empresa de um amigo do
 *   organizador, ainda sem API: até o adaptador existir, esta opção responde
 *   `card_gateway_not_configured` e a inscrição fica pendente, sem cobrar.
 *
 * Secrets do Pages (nunca no wrangler.toml):
 * - `WOOVI_APP_ID` — já existe.
 * - `CARD_GATEWAY_API_KEY`, `CARD_GATEWAY_WEBHOOK_SECRET` — do gateway de
 *   cartão, quando ele for plugado (ver cardGateway.ts).
 */

export type CheckoutMode = "woovi" | "cartao";

export interface CheckoutEnv extends CardGatewayEnv {
  DB: D1Database;
  PAYMENT_CHECKOUT?: string;
  WOOVI_APP_ID?: string;
  SITE_URL?: string;
  REGISTRATION_COST?: string;
  REGISTRATION_COST_MONASTERY?: string;
}

export function getCheckoutMode(env: { PAYMENT_CHECKOUT?: string }): CheckoutMode {
  const raw = env.PAYMENT_CHECKOUT?.trim().toLowerCase();
  if (raw === "cartao" || raw === "cartão" || raw === "card") return "cartao";
  if (raw && raw !== "woovi" && raw !== "pix") {
    console.warn(`PAYMENT_CHECKOUT inválido ("${raw}") — usando woovi.`);
  }
  return "woovi";
}

/**
 * Nome gravado em `registrations.payment_provider` para cada checkout. O do
 * cartão é o PREFIXO: o adaptador grava o nome completo ("cartao-<gateway>").
 */
export const PROVIDER_BY_MODE: Record<CheckoutMode, string> = {
  woovi: "woovi",
  cartao: "cartao",
};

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
}

export interface RegistrationCharge {
  provider: string;
  paymentRef: string;
  amountCents: number;
  /** PIX (Woovi): copia-e-cola, imagem e validade. */
  pix?: { brcode: string; qrCodeImage: string | null; expiresAt: number };
  /** Cartão: página de pagamento do gateway, para onde a pessoa vai. */
  checkoutUrl?: string;
}

export class CheckoutError extends Error {
  constructor(public readonly code: string, message?: string) {
    super(message ?? code);
  }
}

/** Validade de uma cobrança da inscrição: 24h, a mesma regra do PIX de 2026. */
const CHARGE_TTL_MS = 24 * 60 * 60 * 1000;

export async function createRegistrationCharge(
  env: CheckoutEnv,
  input: RegistrationChargeInput
): Promise<RegistrationCharge> {
  const amountCents = registrationPriceCents(env, input.sleepAtMonastery);
  if (amountCents === null) throw new CheckoutError("price_not_configured");

  const mode = getCheckoutMode(env);
  const description = `Inscrição - ${walkLabel(input.edition.walk)} ${input.edition.year}`;

  if (mode === "cartao") {
    return createCardCharge(env, input, amountCents, description);
  }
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
  const charge = await provider.createCharge({
    name: input.name,
    email: input.email,
    amountCents,
    comment: description,
  });

  const now = Date.now();
  const expiresAt = charge.expires_at ? Date.parse(charge.expires_at) || now + CHARGE_TTL_MS : now + CHARGE_TTL_MS;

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
    provider: PROVIDER_BY_MODE.woovi,
    paymentRef: charge.payment_ref,
    amountCents,
    pix: {
      brcode: charge.qrCodeText,
      qrCodeImage: charge.qrCodeImageUrl ?? null,
      expiresAt,
    },
  };
}

async function createCardCharge(
  env: CheckoutEnv,
  input: RegistrationChargeInput,
  amountCents: number,
  description: string
): Promise<RegistrationCharge> {
  const gateway = getCardGateway(env);
  if (!gateway) throw new CheckoutError("card_gateway_not_configured");

  const siteUrl = (env.SITE_URL || "https://caminhodoperdao.com.br").replace(/\/+$/, "");
  const now = Date.now();
  const expiresAt = now + CHARGE_TTL_MS;

  let checkout;
  try {
    checkout = await gateway.createCheckout({
      registrationId: input.registrationId,
      amountCents,
      description,
      payer: { name: input.name, email: input.email },
      returnUrls: {
        success: `${siteUrl}/dashboard?pagamento=aprovado`,
        pending: `${siteUrl}/dashboard?pagamento=pendente`,
        failure: `${siteUrl}/dashboard?pagamento=recusado`,
      },
      webhookUrl: `${siteUrl}/api/webhooks/cartao`,
      // Mesma janela do PIX: passou de 24h, a vaga volta a ser de quem chegar.
      expiresAt,
    });
  } catch (error) {
    const code = error instanceof CardGatewayError ? error.code : "payment_creation_failed";
    console.error(`gateway de cartão recusou a cobrança (${code}):`, error);
    throw new CheckoutError(code);
  }

  // A tabela `payments` nasceu para o PIX. Para o cartão ela guarda a
  // cobrança do gateway: `correlation_id`/`provider_charge_id` = referência no
  // gateway e `qr_code_url` = página de pagamento (não há QR code).
  await savePayment(env.DB, {
    email: input.email,
    correlation_id: checkout.reference,
    provider_charge_id: checkout.reference,
    amount_cents: amountCents,
    status: "pending",
    brcode: null,
    qr_code_image: null,
    qr_code_url: checkout.checkoutUrl,
    expires_at: expiresAt,
    created_at: now,
    updated_at: now,
  });

  return {
    provider: gateway.providerName,
    paymentRef: checkout.reference,
    amountCents,
    checkoutUrl: checkout.checkoutUrl,
  };
}

/** A cobrança já gerada para uma inscrição, para a tela mostrar de novo. */
export async function loadRegistrationCharge(
  DB: D1Database,
  provider: string | null,
  paymentRef: string | null
): Promise<RegistrationCharge | null> {
  if (!provider || !paymentRef) return null;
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

  if (isCardProvider(provider)) {
    if (!row.qr_code_url) return null;
    return { provider, paymentRef, amountCents: row.amount_cents, checkoutUrl: row.qr_code_url };
  }
  if (!row.brcode) return null;
  return {
    provider,
    paymentRef,
    amountCents: row.amount_cents,
    pix: {
      brcode: row.brcode,
      qrCodeImage: row.qr_code_image,
      expiresAt: row.expires_at ?? Date.now() + CHARGE_TTL_MS,
    },
  };
}
