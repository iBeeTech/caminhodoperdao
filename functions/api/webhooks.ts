import { WooviWebhookPayload } from '../../types/woovi';
import { getWooviCharge, WooviChargeLookup } from '../_utils/woovi';
import {
  verifyWooviSignature,
  WOOVI_SIGNATURE_HEADER,
} from '../_utils/wooviWebhookAuth';
import { confirmRegistrationPayment } from "../_utils/registrationPayment";
import { enforceCapacity } from '../_utils/enforceCapacity';
import {
  BackgroundContext,
  emSegundoPlano,
  enviarEmailDeInscricaoConfirmadaEmSegundoPlano,
  reenviarEmailsQueFalharam,
} from '../_utils/registrationEmail';
import {
  confirmarPedidoDeFotos,
  findPhotoOrderByPaymentRefs,
} from '../_utils/photoOrderDelivery';
import {
  getByMonasteryUpgradeRef,
  promoteToMonastery,
  clearMonasteryUpgradeRef,
} from '../_utils/registrations';
import {
  cancelPendingOrder,
  findShopOrderByPaymentRefs,
  markShopOrderPaid,
} from '../_utils/shop';

interface RegistrationMatch {
  id: string;
  email: string;
  name: string;
  status: string;
  registration_number: string | null;
}

async function findRegistrationByPaymentRefs(
  db: any,
  paymentRefs: string[]
): Promise<RegistrationMatch | null> {
  for (const ref of paymentRefs) {
    const registration = (await db
      .prepare('SELECT id, email, name, status, registration_number FROM registrations WHERE payment_ref = ?')
      .bind(ref)
      .first()) as any;

    if (registration) {
      return registration;
    }
  }

  // Fallback: tenta resolver via tabela payments caso registration.payment_ref esteja
  // em um identificador diferente do recebido no webhook.
  try {
    for (const ref of paymentRefs) {
      const payment = (await db
        .prepare(
          'SELECT correlation_id, provider_charge_id FROM payments WHERE correlation_id = ? OR provider_charge_id = ?'
        )
        .bind(ref, ref)
        .first()) as any;

      if (!payment) continue;

      const mappedRefs = [payment.correlation_id, payment.provider_charge_id].filter(
        (value): value is string => typeof value === 'string' && value.trim().length > 0
      );

      for (const mappedRef of mappedRefs) {
        const registration = (await db
          .prepare('SELECT id, email, name, status, registration_number FROM registrations WHERE payment_ref = ?')
          .bind(mappedRef)
          .first()) as any;

        if (registration) {
          return registration;
        }
      }
    }
  } catch (error) {
    console.warn('Fallback via tabela payments falhou:', error);
  }

  return null;
}

// Localiza a inscrição cuja cobrança de DIFERENÇA (troca geral -> pernoite) foi paga.
async function findMonasteryUpgradeByPaymentRefs(
  db: any,
  paymentRefs: string[]
): Promise<{ id: string; email: string } | null> {
  for (const ref of paymentRefs) {
    const found = await getByMonasteryUpgradeRef(db, ref);
    if (found) return found;
  }
  return null;
}

async function findTshirtPurchaseByPaymentRefs(
  db: any,
  paymentRefs: string[]
): Promise<{ id: string; customer_name: string } | null> {
  try {
    for (const ref of paymentRefs) {
      const purchase = (await db
        .prepare(
          `SELECT id, customer_name
           FROM tshirt_purchase
           WHERE payment_ref = ? OR correlation_id = ? OR provider_charge_id = ?
           ORDER BY datetime(created_at) DESC
           LIMIT 1`
        )
        .bind(ref, ref, ref)
        .first()) as any;

      if (purchase) {
        return purchase;
      }
    }
  } catch (error) {
    console.warn('Busca de compra de camiseta no webhook falhou:', error);
  }

  return null;
}


// ========== CONFIRMAÇÃO NA API DA WOOVI ==========

/** Status da Woovi que significam "dinheiro entrou". */
const PAID_STATUSES = ['COMPLETED', 'RECEIVED'];

/**
 * Valor (em centavos) que NÓS registramos ao criar a cobrança, quando existe.
 * Serve para recusar uma cobrança paga com valor diferente do combinado.
 * Inscrições do fluxo antigo (register.ts) não guardam o valor: aí volta null
 * e a conferência de valor é pulada (o status e a conta continuam conferidos).
 */
export async function expectedAmountCents(db: any, refs: string[]): Promise<number | null> {
  const lookups = [
    'SELECT amount_cents FROM payments WHERE correlation_id = ?1 OR provider_charge_id = ?1 ORDER BY created_at DESC LIMIT 1',
    'SELECT amount_cents FROM tshirt_purchase WHERE payment_ref = ?1 OR correlation_id = ?1 OR provider_charge_id = ?1 LIMIT 1',
    'SELECT amount_cents FROM photo_order WHERE payment_ref = ?1 OR correlation_id = ?1 OR provider_charge_id = ?1 LIMIT 1',
    // Loja (PR #4, migration 042). Antes dela a tabela não existe e a consulta
    // cai no catch, sem efeito.
    'SELECT amount_cents FROM shop_order WHERE payment_ref = ?1 OR correlation_id = ?1 OR provider_charge_id = ?1 LIMIT 1',
  ];

  for (const sql of lookups) {
    for (const ref of refs) {
      try {
        const row = (await db.prepare(sql).bind(ref).first()) as { amount_cents?: unknown } | null;
        if (row && typeof row.amount_cents === 'number') return row.amount_cents;
      } catch {
        break; // tabela ausente nesta base: tenta a próxima
      }
    }
  }
  return null;
}

type Confirmation =
  | { kind: 'confirmed'; charge: WooviChargeLookup; refs: string[] }
  | { kind: 'ignore'; reason: string }
  | { kind: 'retry'; reason: string };

/**
 * Nunca confia no que o corpo do aviso diz sobre status, valor ou referência.
 * Pergunta à Woovi, com a nossa credencial, como está a cobrança. Como a
 * consulta só enxerga cobranças da NOSSA conta, um aviso inventado com o
 * correlationID de outra pessoa não passa.
 */
async function confirmWithWoovi(
  env: any,
  payload: WooviWebhookPayload
): Promise<Confirmation> {
  const lookupId = payload.charge?.correlationID || payload.charge?.transactionID;
  if (!lookupId) return { kind: 'ignore', reason: 'aviso sem identificador de cobrança' };

  const appId = env?.WOOVI_APP_ID;
  if (!appId) return { kind: 'retry', reason: 'WOOVI_APP_ID ausente' };

  let lookup: Awaited<ReturnType<typeof getWooviCharge>>;
  try {
    lookup = await getWooviCharge(appId, lookupId);
  } catch (error) {
    return { kind: 'retry', reason: `consulta à Woovi falhou: ${error}` };
  }
  if (!lookup.found) {
    return { kind: 'ignore', reason: `cobrança ${lookupId} não existe na nossa conta Woovi` };
  }

  const charge = lookup.charge;
  const refs = Array.from(
    new Set(
      [charge.transactionID, charge.correlationID].filter(
        (value): value is string => typeof value === 'string' && value.trim().length > 0
      )
    )
  );
  if (!refs.length) return { kind: 'ignore', reason: 'cobrança sem referências na Woovi' };

  return { kind: 'confirmed', charge, refs };
}

// ========== EFEITOS NO BANCO (idempotentes) ==========

/**
 * Cobrança paga. Cada UPDATE é condicional, então um aviso repetido (a Woovi
 * reenvia) ou dois avisos simultâneos não geram número duplicado, não
 * reenviam e-mail e não recontam vagas.
 */
async function applyPaid(env: any, refs: string[], ctx?: BackgroundContext): Promise<boolean> {
  const db = env.DB;
  let matchedAny = false;

  const registration = await findRegistrationByPaymentRefs(db, refs);
  if (registration) {
    matchedAny = true;
    // Regra única com a consulta de status e o reconcile-pix: pendente vira
    // paga com número; cancelada vai para conferência manual no admin; paga
    // com número é aviso repetido (ver registrationPayment.ts).
    const outcome = await confirmRegistrationPayment(db, registration.id, refs[0]);
    if (outcome.kind === 'paid') {
      console.log(`Inscrição ${registration.id} paga (número ${outcome.registrationNumber}).`);
      // Só na passagem para PAGA: aviso repetido volta already_paid e não reenvia.
      // Nunca lança, então falha de e-mail não vira 500 nem desfaz o pagamento.
      await enviarEmailDeInscricaoConfirmadaEmSegundoPlano(ctx, env, registration.id);
    } else if (outcome.kind === 'late_payment') {
      console.warn(`Inscrição ${registration.id} paga depois de cancelada: enviada para conferência.`);
    } else {
      console.log(`Inscrição ${registration.id} já estava paga; aviso repetido.`);
    }
  }

  const tshirtPurchase = await findTshirtPurchaseByPaymentRefs(db, refs);
  if (tshirtPurchase) {
    matchedAny = true;
    const nowIso = new Date().toISOString();
    await db
      .prepare(
        "UPDATE tshirt_purchase SET status = 'PAID', paid_at = ?, updated_at = ? WHERE id = ? AND status != 'PAID'"
      )
      .bind(nowIso, nowIso, tshirtPurchase.id)
      .run();
  }

  // Fotos: confirmarPedidoDeFotos já só age em pedido PENDING.
  const photoOrder = await findPhotoOrderByPaymentRefs(db, refs);
  if (photoOrder) {
    matchedAny = true;
    await confirmarPedidoDeFotos(env, photoOrder);
  }

  // Pedido da Loja (migration 042). markShopOrderPaid só age se o pedido ainda
  // não está pago, e mexe no estoque na mesma transação (aviso repetido não
  // desconta duas vezes). O estoque já foi reservado quando o pedido nasceu.
  const shopOrder = await findShopOrderByPaymentRefs(db, refs);
  if (shopOrder) {
    matchedAny = true;
    if (await markShopOrderPaid(db, shopOrder)) {
      console.log(`Pedido da loja pago: ${shopOrder.id}`);
    }
  }

  // Diferença da troca geral -> pernoite. promoteToMonastery limpa a
  // referência, então um aviso repetido não acha mais nada aqui.
  const upgrade = await findMonasteryUpgradeByPaymentRefs(db, refs);
  if (upgrade) {
    matchedAny = true;
    await promoteToMonastery(db, upgrade.id);
    console.log(`Pernoite confirmado (diferença paga): ${upgrade.id}`);
  }

  // Uma vaga ou cama paga a mais pode ter batido o teto: cancela os pendentes.
  // Roda em todo aviso de pago, inclusive repetido, porque a tentativa anterior
  // pode ter caído depois do UPDATE e antes desta linha (a referência do
  // pernoite, por exemplo, já foi limpa). enforceCapacity é idempotente.
  await enforceCapacity(env);

  return matchedAny;
}

/** Cobrança vencida: só cancela o que ainda está PENDENTE. */
async function applyExpired(env: any, refs: string[]): Promise<boolean> {
  const db = env.DB;
  let matchedAny = false;

  const registration = await findRegistrationByPaymentRefs(db, refs);
  if (registration) {
    matchedAny = true;
    await db
      .prepare("UPDATE registrations SET status = 'CANCELED' WHERE id = ? AND status = 'PENDING'")
      .bind(registration.id)
      .run();
  }

  const tshirtPurchase = await findTshirtPurchaseByPaymentRefs(db, refs);
  if (tshirtPurchase) {
    matchedAny = true;
    await db
      .prepare(
        "UPDATE tshirt_purchase SET status = 'CANCELED', updated_at = ? WHERE id = ? AND status = 'PENDING'"
      )
      .bind(new Date().toISOString(), tshirtPurchase.id)
      .run();
  }

  // Cobrança de fotos vencida: o carrinho não virou compra.
  const photoOrder = await findPhotoOrderByPaymentRefs(db, refs);
  if (photoOrder) {
    matchedAny = true;
    await db
      .prepare(
        "UPDATE photo_order SET status = 'CANCELED', updated_at = ? WHERE id = ? AND status = 'PENDING'"
      )
      .bind(new Date().toISOString(), photoOrder.id)
      .run();
  }

  // PIX da Loja vencido: cancela e devolve o estoque, só se ainda PENDING.
  const shopOrder = await findShopOrderByPaymentRefs(db, refs);
  if (shopOrder) {
    matchedAny = true;
    if (await cancelPendingOrder(db, shopOrder.id)) {
      console.log(`Pedido da loja cancelado (expirado): ${shopOrder.id}`);
    }
  }

  // Diferença (upgrade) vencida: a inscrição PAGA fica como está; só some o vínculo.
  for (const ref of refs) {
    await clearMonasteryUpgradeRef(db, ref);
  }

  return matchedAny;
}

function textResponse(body: string, status: number): Response {
  return new Response(body, { status, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
}

/**
 * Webhook para receber confirmações de pagamento PIX da Woovi
 * POST /api/webhooks (e /api/webhooks/pix)
 * Eventos: OPENPIX:CHARGE_COMPLETED, OPENPIX:CHARGE_EXPIRED
 *
 * Três camadas, nesta ordem:
 * 1. assinatura `x-webhook-signature` da Woovi sobre o corpo cru
 *    (functions/_utils/wooviWebhookAuth.ts);
 * 2. confirmação na API da Woovi: status, referências e valor saem da Woovi,
 *    não do corpo do aviso;
 * 3. UPDATEs condicionais, para o aviso poder chegar repetido.
 *
 * Respostas: 401 sem assinatura válida; 503 quando não dá para conferir agora
 * (sem chave pública, Woovi fora do ar) — a Woovi tenta de novo; 200 no resto.
 */
export const onRequestPost = async (context: {
  request: Request;
  env: any;
  waitUntil?: (promise: Promise<unknown>) => void;
}) => {
  const { request, env } = context;

  let rawBody: string;
  try {
    rawBody = await request.text();
  } catch {
    return textResponse('bad request', 400);
  }

  const signature = await verifyWooviSignature(
    rawBody,
    request.headers.get(WOOVI_SIGNATURE_HEADER),
    env ?? {}
  );
  if (!signature.ok) {
    if (signature.reason === 'no_public_key') {
      console.error('Webhook Woovi: sem chave pública para conferir a assinatura.');
      return textResponse('signature check unavailable', 503);
    }
    console.warn(`Webhook Woovi recusado: ${signature.reason}.`);
    return textResponse('invalid signature', 401);
  }

  let payload: WooviWebhookPayload;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return textResponse('OK', 200);
  }

  // Aviso de teste da Woovi e eventos que não são de cobrança.
  if (!payload || !payload.charge) {
    return textResponse('OK', 200);
  }

  const confirmation = await confirmWithWoovi(env, payload);
  if (confirmation.kind === 'retry') {
    console.error(`Webhook Woovi: não deu para confirmar agora (${confirmation.reason}).`);
    return textResponse('try again later', 503);
  }
  if (confirmation.kind === 'ignore') {
    console.warn(`Webhook Woovi ignorado: ${confirmation.reason}.`);
    return textResponse('OK', 200);
  }

  const { charge, refs } = confirmation;
  const claimed = payload.charge.status;

  try {
    if (PAID_STATUSES.includes(charge.status)) {
      const expected = await expectedAmountCents(env.DB, refs);
      if (expected !== null && typeof charge.value !== 'number') {
        // Sem o valor na resposta não dá para comparar. O status e a conta já
        // foram conferidos na Woovi, então o pagamento segue.
        console.warn(`Webhook Woovi: a Woovi não informou o valor de ${refs.join(', ')}; conferência de valor pulada.`);
      } else if (expected !== null && charge.value !== expected) {
        console.error(
          `Webhook Woovi: cobrança ${refs.join(', ')} paga com ${charge.value} centavos, esperado ${expected}. Nada alterado; conferir à mão.`
        );
        return textResponse('OK', 200);
      }
      const matched = await applyPaid(env, refs, context);
      if (!matched) console.warn(`Nenhum registro para a cobrança paga ${refs.join(', ')}.`);
    } else if (charge.status === 'EXPIRED') {
      const matched = await applyExpired(env, refs);
      if (!matched) console.warn(`Nenhum registro para a cobrança vencida ${refs.join(', ')}.`);
    } else {
      console.warn(
        `Webhook Woovi: aviso diz ${claimed}, mas a Woovi diz ${charge.status} para ${refs.join(', ')}. Nada alterado.`
      );
    }
  } catch (error) {
    console.error('Erro ao aplicar o webhook da Woovi:', error);
    return textResponse('try again later', 500);
  }

  // Carona no aviso da Woovi para tentar de novo e-mails de confirmação que
  // falharam antes (migration 047). Em segundo plano e sem lançar.
  await emSegundoPlano(context, reenviarEmailsQueFalharam(env));

  return textResponse('OK', 200);
};

export const onRequestOptions = async () => {
  return new Response('OK', {
    status: 200,
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    },
  });
};
