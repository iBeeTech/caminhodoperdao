/// <reference types="@cloudflare/workers-types" />

/**
 * O gateway de CARTÃO, atrás de uma interface (17/12/2026).
 *
 * Decidido pelo organizador: o cartão vai ser processado pela empresa de um
 * amigo dele, que ainda não tem nome nem API definidos aqui. Por isso o código
 * do site NÃO conhece gateway nenhum: ele conversa só com `CardGateway`. Plugar
 * o gateway de verdade é escrever UM adaptador neste arquivo (ver "Como plugar"
 * no fim) — inscrição, tela, webhook e lotação não mudam.
 *
 * Enquanto não houver adaptador, `PAYMENT_CHECKOUT=cartao` responde
 * `card_gateway_not_configured` e a tela diz que o pagamento ainda não abriu.
 * A vaga não se perde: a inscrição fica PENDENTE e a pessoa gera o pagamento
 * de novo quando o cartão estiver no ar. Ou seja, ligar a env antes da hora não
 * quebra nada — só não cobra.
 *
 * ## Contrato que o adaptador cumpre
 *
 * 1. `createCheckout`: cria a cobrança no gateway e devolve a URL da página de
 *    pagamento HOSPEDADA pelo gateway. O número do cartão é digitado lá, nunca
 *    no nosso site (PCI — Planning.md, bloco 7).
 * 2. `readWebhook`: recebe o POST do gateway e diz qual cobrança mudou e para
 *    qual estado. ⚠️ Ele NÃO pode confiar no corpo: tem de conferir a
 *    assinatura do gateway e/ou consultar a cobrança na API com a nossa
 *    credencial. Um POST forjado não pode marcar ninguém como pago.
 * 3. A cobrança carrega o id da inscrição (`registrationId`) como referência
 *    externa, e o webhook o devolve — é assim que achamos a inscrição.
 */

export interface CardGatewayEnv {
  /** Qual adaptador usar. Ver CARD_GATEWAYS abaixo. */
  CARD_GATEWAY?: string;
  /** Credenciais do gateway: secrets do Pages, NUNCA no wrangler.toml. */
  CARD_GATEWAY_API_KEY?: string;
  CARD_GATEWAY_WEBHOOK_SECRET?: string;
  /** URL base da API do gateway (sandbox ou produção). */
  CARD_GATEWAY_API_URL?: string;
  SITE_URL?: string;
}

export interface CardCheckoutInput {
  /** Id da inscrição — vai como referência externa e volta no webhook. */
  registrationId: string;
  amountCents: number;
  description: string;
  payer: { name: string; email: string };
  /** Para onde o gateway devolve a pessoa depois de pagar (ou desistir). */
  returnUrls: { success: string; pending: string; failure: string };
  /** URL que o gateway chama para avisar mudança de status. */
  webhookUrl: string;
  /** Epoch ms. Passado disso a cobrança não deve mais ser aceita. */
  expiresAt: number;
}

export interface CardCheckout {
  /** Id da cobrança NO GATEWAY. Vira `registrations.payment_ref`. */
  reference: string;
  /** Página de pagamento hospedada pelo gateway. */
  checkoutUrl: string;
}

export type CardPaymentStatus = "paid" | "pending" | "failed" | "refunded";

export interface CardWebhookEvent {
  /** Id da cobrança no gateway (o mesmo `reference` de `createCheckout`). */
  reference: string | null;
  /** Id da inscrição, se o gateway devolver a referência externa. */
  registrationId: string | null;
  status: CardPaymentStatus;
}

export interface CardGateway {
  /** Nome gravado em `registrations.payment_provider` (ex.: "cartao-acme"). */
  readonly providerName: string;
  createCheckout(input: CardCheckoutInput): Promise<CardCheckout>;
  /**
   * Lê e VALIDA a notificação. Devolve `null` quando ela não interessa
   * (outro tipo de evento). Lança `CardGatewayError("invalid_signature")`
   * quando a assinatura não confere.
   */
  readWebhook(request: Request): Promise<CardWebhookEvent | null>;
}

export class CardGatewayError extends Error {
  constructor(public readonly code: string, message?: string) {
    super(message ?? code);
  }
}

/**
 * Adaptadores conhecidos, pelo valor de `CARD_GATEWAY`.
 *
 * ⚠️ Vazio de propósito até o gateway do amigo do organizador ter API. Não
 * escolher outro gateway por conta própria (decisão de 17/12/2026).
 */
const CARD_GATEWAYS: Record<string, (env: CardGatewayEnv) => CardGateway> = {
  // exemplo: "nome-do-gateway": env => new NomeDoGatewayAdapter(env),
};

/** O adaptador configurado, ou `null` se o cartão ainda não está plugado. */
export function getCardGateway(env: CardGatewayEnv): CardGateway | null {
  const key = env.CARD_GATEWAY?.trim().toLowerCase();
  if (!key) return null;
  const factory = CARD_GATEWAYS[key];
  if (!factory) {
    console.warn(`CARD_GATEWAY "${key}" não tem adaptador em _utils/cardGateway.ts.`);
    return null;
  }
  return factory(env);
}

/** Prefixo de `payment_provider` das inscrições pagas no cartão. */
export const CARD_PROVIDER_PREFIX = "cartao";

export function isCardProvider(provider: string | null | undefined): boolean {
  return Boolean(provider && provider.startsWith(CARD_PROVIDER_PREFIX));
}

/*
 * ## Como plugar o gateway (quando houver API)
 *
 * 1. Escrever a classe aqui mesmo, implementando `CardGateway`:
 *
 *    class AcmeAdapter implements CardGateway {
 *      readonly providerName = "cartao-acme"; // começa com "cartao"
 *      constructor(private env: CardGatewayEnv) {}
 *
 *      async createCheckout(input: CardCheckoutInput): Promise<CardCheckout> {
 *        const res = await fetch(`${this.env.CARD_GATEWAY_API_URL}/charges`, {
 *          method: "POST",
 *          headers: { Authorization: `Bearer ${this.env.CARD_GATEWAY_API_KEY}`, ... },
 *          body: JSON.stringify({ amount: input.amountCents, external_id: input.registrationId, ... }),
 *        });
 *        if (!res.ok) throw new CardGatewayError("payment_creation_failed");
 *        const data = await res.json();
 *        return { reference: data.id, checkoutUrl: data.payment_url };
 *      }
 *
 *      async readWebhook(request: Request): Promise<CardWebhookEvent | null> {
 *        // 1) conferir assinatura com CARD_GATEWAY_WEBHOOK_SECRET
 *        //    (hmacHex + constantTimeEquals de _utils/passwordOtp.ts);
 *        // 2) de preferência, buscar a cobrança na API e usar o status DE LÁ;
 *        // 3) traduzir o status do gateway para paid/pending/failed/refunded.
 *      }
 *    }
 *
 * 2. Registrar em CARD_GATEWAYS: `"acme": env => new AcmeAdapter(env)`.
 * 3. Secrets no Pages: CARD_GATEWAY_API_KEY, CARD_GATEWAY_WEBHOOK_SECRET.
 *    Vars no wrangler.toml: CARD_GATEWAY = "acme", CARD_GATEWAY_API_URL.
 * 4. No painel do gateway, apontar o webhook para
 *    https://caminhodoperdao.com.br/api/webhooks/cartao
 * 5. Testar no sandbox do gateway com PAYMENT_CHECKOUT=cartao no PREVIEW.
 *    Só então trocar PAYMENT_CHECKOUT=cartao em produção.
 */
