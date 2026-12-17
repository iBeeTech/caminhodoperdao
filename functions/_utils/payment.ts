import { createWooviCharge } from './woovi';
import { WooviChargePayload } from '../../types/woovi';

export interface PaymentCharge {
  payment_ref: string;
  qrCodeText: string;
  qrCodeImageUrl?: string;
  expires_at?: string;
  correlation_id?: string;
  provider_charge_id?: string;
}

export interface PaymentChargeInput {
  name: string;
  email?: string;
  amountCents?: number;
  comment?: string;
  taxId?: string;
  additionalInfo?: Array<{ key: string; value: string }>;
  /** Validade do PIX em segundos. Sem ela, 24h (a regra de sempre). */
  expiresInSeconds?: number;
}

export interface PaymentProvider {
  createCharge(input: PaymentChargeInput): Promise<PaymentCharge>;
}

class WooviPixProvider implements PaymentProvider {
  private appId: string;
  private registrationCostCents: number;

  constructor(appId: string, registrationCostCents: number) {
    this.appId = appId;
    this.registrationCostCents = registrationCostCents;
  }

  async createCharge({
    name,
    email,
    amountCents,
    comment,
    taxId,
    additionalInfo,
    expiresInSeconds,
  }: PaymentChargeInput): Promise<PaymentCharge> {
    const correlationId = crypto.randomUUID();
    // 24 horas em segundos, salvo quando quem cobra diz outro prazo (a inscrição
    // segue o prazo do /admin/caminhadas).
    const expiresIn =
      expiresInSeconds && Number.isInteger(expiresInSeconds) && expiresInSeconds > 0
        ? expiresInSeconds
        : 86400;
    const valueCents = amountCents ?? this.registrationCostCents;

    const customer = {
      ...(name ? { name } : {}),
      ...(email ? { email } : {}),
      ...(taxId ? { taxID: taxId } : {}),
    };

    const payload: WooviChargePayload = {
      correlationID: correlationId,
      value: valueCents,
      comment: comment || 'Inscrição - Caminho do Perdão',
      expiresIn,
      customer: Object.keys(customer).length > 0 ? customer : undefined,
      additionalInfo: additionalInfo && additionalInfo.length > 0 ? additionalInfo : undefined,
    };

    try {
      const response = await createWooviCharge(this.appId, payload);
      
      return {
        payment_ref: response.charge.transactionID,
        qrCodeText: response.charge.brCode,
        qrCodeImageUrl: response.charge.qrCodeImage,
        expires_at: response.charge.expiresDate,
        correlation_id: response.charge.correlationID,
        provider_charge_id: response.charge.transactionID,
      };
    } catch (error) {
      console.error('Error creating Woovi charge:', error);
      throw error;
    }
  }
}

// Converte o valor das envs de inscrição (REGISTRATION_COST / REGISTRATION_COST_MONASTERY),
// informado em reais (ex: "100" ou "99.90"), para centavos. Retorna null quando ausente ou
// inválido, deixando o chamador aplicar o valor padrão.
export function parseRegistrationCostCents(rawValue: unknown): number | null {
  if (typeof rawValue !== 'string' || rawValue.trim() === '') {
    return null;
  }
  const reais = Number(rawValue.trim().replace(',', '.'));
  if (!Number.isFinite(reais) || reais <= 0) {
    return null;
  }
  return Math.round(reais * 100);
}

// No Workers não existe `process` (sem nodejs_compat): ler direto daria
// ReferenceError quando a variável não estivesse no env. Nos testes (Node) ele
// existe e continua servindo de fallback.
function nodeEnv(name: string): string | undefined {
  return (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env?.[name];
}

export function getPaymentProvider(env?: any): PaymentProvider {
  // Check if WOOVI_APP_ID is available
  const appId = env?.WOOVI_APP_ID || nodeEnv('WOOVI_APP_ID');
  const registrationCostCents =
    parseRegistrationCostCents(env?.REGISTRATION_COST || nodeEnv('REGISTRATION_COST')) ?? 1000;
  
  if (!appId) {
    throw new Error('WOOVI_APP_ID not configured. Please set the WOOVI_APP_ID secret in Cloudflare.');
  }

  console.log('Using WooviPixProvider');
  return new WooviPixProvider(appId, registrationCostCents);
}
