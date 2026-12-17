/// <reference types="@cloudflare/workers-types" />
import { describe, it, expect, beforeEach, vi } from "vitest";

// Mocka apenas a integração de rede com a Woovi. Todo o resto (validação,
// capacidade, criptografia de CPF, persistência via InMemoryD1) roda de verdade.
vi.mock("../../functions/_utils/woovi", () => ({
  createWooviCharge: vi.fn(async (_appId: string, payload: any) => ({
    charge: {
      transactionID: `TX-${payload.correlationID}`,
      brCode: "00020126BR-CODE-PIX",
      qrCodeImage: "data:image/png;base64,AAAA",
      expiresDate: "2026-12-31T23:59:59.000Z",
      correlationID: payload.correlationID,
    },
  })),
  getWooviChargeStatus: vi.fn(async () => ({ charge: { status: "ACTIVE" } })),
  deleteWooviCharge: vi.fn(async () => ({ deleted: true, status: 200 })),
  // Webhook: a confirmação na Woovi devolve a cobrança como paga, com as
  // mesmas referências do aviso. Assinatura e confirmação têm testes próprios
  // em wooviWebhook.test.ts.
  getWooviCharge: vi.fn(async (_appId: string, id: string) => ({
    found: true,
    charge: { status: "COMPLETED", correlationID: id, transactionID: id },
  })),
}));

// Assinatura RSA da Woovi: coberta em wooviWebhook.test.ts; aqui sempre válida.
vi.mock("../../functions/_utils/wooviWebhookAuth", () => ({
  WOOVI_SIGNATURE_HEADER: "x-webhook-signature",
  verifyWooviSignature: vi.fn(async () => ({ ok: true, enforced: true })),
}));

import { handleRegister } from "../../functions/api/register";
import { handleStatus } from "../../functions/api/status";
import { onRequestPost as webhookPost } from "../../functions/api/webhooks";
import { createStaffRegistration } from "../../functions/_utils/staffRegistration";
import { enforceCapacity } from "../../functions/_utils/enforceCapacity";
import { handleUpgradeMonastery } from "../../functions/api/upgrade-monastery";
import { handleCancelRegistration } from "../../functions/api/registration/cancel";
import { handleCancelTshirt } from "../../functions/api/tshirt/cancel";
import { listRefundRequests, updateRefundStatuses } from "../../functions/_utils/refunds";
import { deleteWooviCharge } from "../../functions/_utils/woovi";
import { encryptCpf } from "../../functions/_utils/cpfCrypto";
import { canonicalizeCpf } from "../../functions/_utils/cpfValidation";

// CPFs válidos (dígitos verificadores corretos).
const CPF_A = "529.982.247-25";
const CPF_B = "111.444.777-35";
// Chave/IV de 32 e 16 bytes (zeros) em base64, válidos para AES-256-CBC.
const CPF_KEY = Buffer.from(new Uint8Array(32)).toString("base64");
const CPF_IV = Buffer.from(new Uint8Array(16)).toString("base64");

interface RegRow {
  id: string;
  email: string;
  name: string;
  gender?: string | null;
  status: "PENDING" | "PAID" | "CANCELED";
  payment_provider: string | null;
  payment_ref: string | null;
  sleep_at_monastery: number;
  companion_name: string | null;
  phone: string;
  cep: string;
  address: string;
  number: string;
  complement: string | null;
  city: string;
  state: string;
  cpf_encrypted: string | null;
  date_of_birth: string | null;
  terms_accepted_at: string | null;
  emergency_contact_name: string | null;
  emergency_contact_phone: string | null;
  has_allergy_medication: number;
  allergy_medication_details: string | null;
  has_dietary_restriction: number;
  dietary_restriction_details: string | null;
  is_staff: number;
  monastery_upgrade_ref: string | null;
  registration_number: string | null;
  created_at: string;
  paid_at: string | null;
}

interface PaymentRow {
  id: string;
  email: string;
  correlation_id: string;
  provider_charge_id: string | null;
  amount_cents: number;
  status: string;
  brcode: string | null;
  qr_code_image: string | null;
  qr_code_url: string | null;
  expires_at: number | null;
  created_at: number;
  updated_at: number;
}

// D1 em memória que atende as queries reais das functions exercitadas no fluxo
// register -> webhook -> status. O roteamento é por trecho da query.
class InMemoryD1 {
  registrations: RegRow[] = [];
  payments: PaymentRow[] = [];
  refunds: any[] = [];
  tshirts: any[] = [];

  prepare(query: string) {
    const db = this;
    const statement = {
      _args: [] as any[],
      bind(...args: any[]) {
        this._args = args;
        return this;
      },
      async first<T = any>(): Promise<T | null> {
        return db.runFirst(query, this._args) as T | null;
      },
      async run() {
        return db.runExec(query, this._args);
      },
      async all<T = any>() {
        return { results: db.runAll(query, this._args) as T[], success: true };
      },
    };
    return statement as any;
  }

  async batch(statements: any[]) {
    const results = [];
    for (const s of statements) results.push(s.run ? await s.run() : { success: true });
    return results;
  }

  async exec() {
    return { count: 0, duration: 0 };
  }

  private runFirst(query: string, args: any[]): any {
    // Contagens de capacidade (a mais específica primeiro).
    if (query.includes("SELECT COUNT(*) as total FROM registrations WHERE status IN ('PENDING','PAID')")) {
      const active = this.registrations.filter((r) => r.status === "PENDING" || r.status === "PAID");
      if (query.includes("sleep_at_monastery = 1")) {
        const sleepers = active.filter((r) => r.sleep_at_monastery === 1);
        // Pool do mosteiro dos peregrinos: conta só não-staff dormindo.
        if (query.includes("is_staff = 0")) {
          return { total: sleepers.filter((r) => r.is_staff === 0).length };
        }
        return { total: sleepers.length };
      }
      if (query.includes("is_staff = 1")) {
        return { total: active.filter((r) => r.is_staff === 1).length };
      }
      return { total: active.length };
    }

    // Pool do mosteiro: contagem SÓ de PAGAS (não-staff dormindo).
    if (query.includes("SELECT COUNT(*) as total FROM registrations WHERE status = 'PAID'")) {
      const paid = this.registrations.filter((r) => r.status === "PAID");
      if (query.includes("sleep_at_monastery = 1") && query.includes("is_staff = 0")) {
        return {
          total: paid.filter((r) => r.sleep_at_monastery === 1 && r.is_staff === 0).length,
        };
      }
      // countPaidNonStaff: PAGAS de peregrino (sem recorte de mosteiro).
      if (query.includes("is_staff = 0")) {
        return { total: paid.filter((r) => r.is_staff === 0).length };
      }
      return { total: paid.length };
    }

    // nextRegistrationNumber (webhook, desde a migration 040): edição da inscrição...
    if (query.startsWith("SELECT event_year, walk FROM registrations WHERE id = ?1")) {
      const r = this.registrations.find((x) => x.id === args[0]);
      return r ? { event_year: (r as any).event_year ?? 2026, walk: (r as any).walk ?? "agosto" } : null;
    }
    // ...e quantas já foram pagas e numeradas nela.
    if (query.includes("FROM registrations") && query.includes("registration_number IS NOT NULL")) {
      const count = this.registrations.filter(
        (r) => r.status === "PAID" && r.registration_number
      ).length;
      return { count };
    }

    // Staff e inscrição manual: número por prefixo (S-/M-).
    if (query.includes("SELECT COUNT(*) as count FROM registrations WHERE registration_number LIKE ?")) {
      const count = this.registrations.filter(
        (r) => r.status === "PAID" && r.registration_number
      ).length;
      return { count };
    }

    // confirmRegistrationPayment: estado atual da inscrição.
    if (query.startsWith("SELECT status, registration_number FROM registrations WHERE id = ?1")) {
      const r = this.registrations.find((x) => x.id === args[0]);
      return r ? { status: r.status, registration_number: r.registration_number } : null;
    }

    // Webhook: inscrição cuja cobrança de diferença (upgrade) foi paga.
    if (query.startsWith("SELECT id, email FROM registrations WHERE monastery_upgrade_ref = ?")) {
      const r = this.registrations.find((x) => x.monastery_upgrade_ref === args[0]);
      return r ? { id: r.id, email: r.email } : null;
    }

    // Webhook: busca enxuta por payment_ref.
    if (query.startsWith("SELECT id, email, name FROM registrations WHERE payment_ref = ?")) {
      const r = this.registrations.find((x) => x.payment_ref === args[0]);
      return r ? { id: r.id, email: r.email, name: r.name } : null;
    }

    // Lookups completos de registration.
    if (query.includes("FROM registrations WHERE cpf_encrypted = ?")) {
      return this.registrations.find((r) => r.cpf_encrypted === args[0]) ?? null;
    }
    if (query.includes("FROM registrations WHERE payment_ref = ?")) {
      return this.registrations.find((r) => r.payment_ref === args[0]) ?? null;
    }
    if (query.includes("FROM registrations WHERE phone = ?")) {
      const normalized = String(args[0]).replace(/\D/g, "");
      return this.registrations.find((r) => r.phone === normalized) ?? null;
    }
    if (query.includes("FROM registrations WHERE email = ?")) {
      return this.registrations.find((r) => r.email === String(args[0]).toLowerCase()) ?? null;
    }

    // Pagamentos.
    if (query.includes("SELECT * FROM payments WHERE correlation_id = ?")) {
      return this.payments.find((p) => p.correlation_id === args[0]) ?? null;
    }
    if (query.includes("FROM payments WHERE correlation_id = ? OR provider_charge_id = ?")) {
      const p = this.payments.find(
        (x) => x.correlation_id === args[0] || x.provider_charge_id === args[1]
      );
      return p ? { correlation_id: p.correlation_id, provider_charge_id: p.provider_charge_id } : null;
    }

    // Camiseta: busca de uma compra por id + CPF (cancelamento).
    if (query.includes("FROM tshirt_purchase") && query.includes("WHERE id = ? AND cpf_encrypted = ?")) {
      return this.tshirts.find((t) => t.id === args[0] && t.cpf_encrypted === args[1]) ?? null;
    }
    // Camiseta: nunca presente nos demais fluxos.
    if (query.includes("FROM tshirt_purchase")) {
      return null;
    }

    return null;
  }

  private runAll(query: string, args: any[]): any[] {
    // nextSequenceNumber: números já usados na edição (padrão GLOB do SQLite).
    if (query.includes("WHERE registration_number GLOB ?1")) {
      const re = new RegExp(
        "^" + String(args[0]).split("[0-9]*").map((part) => part.replace(/[-]/g, "\\-")).join("[0-9].*") + "$"
      );
      return this.registrations
        .filter((r) => r.registration_number && re.test(r.registration_number))
        .map((r) => ({ n: r.registration_number }));
    }
    // listRefundRequests (página /admin/estorno).
    if (query.includes("FROM refund_requests")) {
      return [...this.refunds];
    }
    // listPendingNonStaff: pendentes de peregrino a cancelar quando um pool lota.
    // Desde a migration 040 também traz payment_provider e pode vir com o
    // filtro da edição (ano + caminhada), que este banco de mentira ignora.
    if (query.startsWith("SELECT id, payment_ref, payment_provider FROM registrations WHERE status = 'PENDING' AND is_staff = 0")) {
      let rows = this.registrations.filter((r) => r.status === "PENDING" && r.is_staff === 0);
      if (query.includes("sleep_at_monastery = 1")) {
        rows = rows.filter((r) => r.sleep_at_monastery === 1);
      }
      return rows.map((r) => ({
        id: r.id,
        payment_ref: r.payment_ref,
        payment_provider: (r as any).payment_provider ?? "woovi",
      }));
    }
    const single = this.runFirst(query, args);
    return single ? [single] : [];
  }

  private runExec(query: string, args: any[]) {
    // expirePending: registros do teste são recém-criados, ninguém expira.
    if (query.includes("WHERE status = 'PENDING' AND created_at <= datetime('now', '-1 day')")) {
      return { success: true };
    }

    // INSERT de staff (cortesia): ordem de colunas própria, já entra como PAID e is_staff=1.
    if (query.startsWith("INSERT INTO registrations") && query.includes("is_staff,")) {
      const [
        id, email, name, sleep_at_monastery, companion_name, phone, cep, address,
        number, complement, city, state, cpf_encrypted, date_of_birth, terms_accepted_at,
        emergency_contact_name, emergency_contact_phone, has_allergy_medication,
        allergy_medication_details, has_dietary_restriction, dietary_restriction_details,
        registration_number, paid_at,
      ] = args;
      this.registrations.push({
        id, email: String(email).toLowerCase(), name, status: "PAID",
        payment_provider: "cortesia", payment_ref: null, sleep_at_monastery,
        companion_name, phone: String(phone).replace(/\D/g, ""), cep, address, number,
        complement, city, state, cpf_encrypted, date_of_birth, terms_accepted_at,
        emergency_contact_name, emergency_contact_phone,
        has_allergy_medication, allergy_medication_details,
        has_dietary_restriction, dietary_restriction_details,
        is_staff: 1, monastery_upgrade_ref: null, registration_number,
        created_at: new Date().toISOString(), paid_at,
      });
      return { success: true };
    }

    if (query.startsWith("INSERT INTO registrations")) {
      const [
        id, email, name, status, payment_provider, payment_ref, sleep_at_monastery,
        companion_name, phone, cep, address, number, complement, city, state,
        cpf_encrypted, date_of_birth, terms_accepted_at, emergency_contact_name,
        emergency_contact_phone, has_allergy_medication, allergy_medication_details,
        has_dietary_restriction, dietary_restriction_details,
      ] = args;
      this.registrations.push({
        id, email: String(email).toLowerCase(), name, status,
        payment_provider, payment_ref, sleep_at_monastery,
        companion_name, phone: String(phone).replace(/\D/g, ""), cep, address, number,
        complement, city, state, cpf_encrypted, date_of_birth, terms_accepted_at,
        emergency_contact_name, emergency_contact_phone,
        has_allergy_medication, allergy_medication_details,
        has_dietary_restriction, dietary_restriction_details,
        is_staff: 0, monastery_upgrade_ref: null, registration_number: null,
        created_at: new Date().toISOString(), paid_at: null,
      });
      return { success: true };
    }

    if (query.startsWith("UPDATE registrations SET name = ?1")) {
      // ?23 = gender, ?24 = id (gender entrou depois; ver updateRegistration).
      const id = args[23];
      const row = this.registrations.find((r) => r.id === id);
      if (row) {
        row.name = args[0]; row.status = args[1]; row.payment_provider = args[2];
        row.payment_ref = args[3]; row.sleep_at_monastery = args[4]; row.companion_name = args[5];
        row.phone = String(args[6]).replace(/\D/g, ""); row.cep = args[7]; row.address = args[8];
        row.number = args[9]; row.complement = args[10]; row.city = args[11]; row.state = args[12];
        row.cpf_encrypted = args[13]; row.date_of_birth = args[14]; row.terms_accepted_at = args[15];
        row.emergency_contact_name = args[16]; row.emergency_contact_phone = args[17];
        row.has_allergy_medication = args[18]; row.allergy_medication_details = args[19];
        row.has_dietary_restriction = args[20]; row.dietary_restriction_details = args[21];
        row.gender = args[22];
        row.paid_at = null;
      }
      return { success: true };
    }

    // assignRegistrationNumber: PAID + número, só se ainda sem número e no status permitido.
    if (query.includes("registration_number = ?2") && query.includes("registration_number IS NULL AND status IN")) {
      const [paid_at, registration_number, id] = args;
      const allowed = (query.match(/status IN \(([^)]*)\)/)?.[1] ?? "").replace(/'/g, "").split(/,\s*/);
      const row = this.registrations.find(
        (r) => r.id === id && !r.registration_number && allowed.includes(r.status)
      );
      if (!row) return { success: true, meta: { changes: 0 } };
      row.status = "PAID";
      row.paid_at = row.paid_at ?? String(paid_at);
      row.registration_number = registration_number;
      return { success: true, meta: { changes: 1 } };
    }

    // Sincronização via status (por telefone).
    if (query.includes("SET status = 'PAID', paid_at = ? WHERE phone = ?")) {
      const normalized = String(args[1]).replace(/\D/g, "");
      const row = this.registrations.find((r) => r.phone === normalized);
      if (row) { row.status = "PAID"; row.paid_at = String(args[0]); }
      return { success: true };
    }

    if (query.includes("SET status = 'CANCELED' WHERE id = ?")) {
      const row = this.registrations.find((r) => r.id === args[0]);
      if (row) row.status = "CANCELED";
      return { success: true };
    }

    // Troca pendente -> pernoite: reemite no valor cheio e marca sleep.
    if (query.includes("SET sleep_at_monastery = 1, payment_ref = ?")) {
      const row = this.registrations.find((r) => r.id === args[1] && r.status === "PENDING");
      if (row) {
        row.sleep_at_monastery = 1;
        row.payment_ref = args[0];
        row.payment_provider = "woovi";
        row.monastery_upgrade_ref = null;
      }
      return { success: true };
    }

    // Inicia troca de inscrição PAGA: registra a cobrança da diferença.
    if (query.includes("SET monastery_upgrade_ref = ? WHERE id = ? AND status = 'PAID'")) {
      const row = this.registrations.find((r) => r.id === args[1] && r.status === "PAID");
      if (row) row.monastery_upgrade_ref = args[0];
      return { success: true };
    }

    // Promove para pernoite (diferença paga ou sem diferença).
    if (query.includes("SET sleep_at_monastery = 1, monastery_upgrade_ref = NULL WHERE id = ?")) {
      const row = this.registrations.find((r) => r.id === args[0]);
      if (row) {
        row.sleep_at_monastery = 1;
        row.monastery_upgrade_ref = null;
      }
      return { success: true };
    }

    // Troca pendente -> geral: reemite no valor de geral e tira o pernoite.
    if (query.includes("SET sleep_at_monastery = 0, payment_ref = ?")) {
      const row = this.registrations.find((r) => r.id === args[1] && r.status === "PENDING");
      if (row) {
        row.sleep_at_monastery = 0;
        row.payment_ref = args[0];
        row.payment_provider = "woovi";
        row.monastery_upgrade_ref = null;
      }
      return { success: true };
    }

    // Downgrade de PAGA: sai do mosteiro.
    if (query.includes("SET sleep_at_monastery = 0, monastery_upgrade_ref = NULL WHERE id = ?")) {
      const row = this.registrations.find((r) => r.id === args[0]);
      if (row) {
        row.sleep_at_monastery = 0;
        row.monastery_upgrade_ref = null;
      }
      return { success: true };
    }

    // Camiseta: cancela a compra.
    if (query.includes("UPDATE tshirt_purchase SET status = 'CANCELED'")) {
      const row = this.tshirts.find((t) => t.id === args[1]);
      if (row) row.status = "CANCELED";
      return { success: true };
    }

    // Estorno: cria registro (INSERT OR IGNORE, único por type+source_id).
    if (query.includes("INSERT OR IGNORE INTO refund_requests")) {
      const [id, type, source_id, name, phone, email, amount_cents] = args;
      const exists = this.refunds.some((r) => r.type === type && r.source_id === source_id);
      if (!exists) {
        this.refunds.push({
          id, type, source_id, name, phone, email,
          amount_cents, refund_status: "PENDENTE",
          created_at: new Date().toISOString(), updated_at: new Date().toISOString(),
        });
      }
      return { success: true };
    }

    // Estorno: salva o status escolhido no painel.
    if (query.includes("UPDATE refund_requests SET refund_status = ?")) {
      const row = this.refunds.find((r) => r.id === args[1]);
      if (row) row.refund_status = args[0];
      return { success: true };
    }

    // Cobrança de diferença expirada: limpa o vínculo.
    if (query.includes("SET monastery_upgrade_ref = NULL WHERE monastery_upgrade_ref = ?")) {
      const row = this.registrations.find((r) => r.monastery_upgrade_ref === args[0]);
      if (row) row.monastery_upgrade_ref = null;
      return { success: true };
    }

    if (query.startsWith("INSERT INTO payments")) {
      const [
        id, email, correlation_id, provider_charge_id, amount_cents, status,
        brcode, qr_code_image, qr_code_url, expires_at, created_at, updated_at,
      ] = args;
      this.payments.push({
        id, email, correlation_id, provider_charge_id, amount_cents, status,
        brcode, qr_code_image, qr_code_url, expires_at, created_at, updated_at,
      });
      return { success: true };
    }

    return { success: true };
  }
}

function makeEnv(overrides: Record<string, any> = {}) {
  return {
    DB: new InMemoryD1(),
    WOOVI_APP_ID: "test-app-id",
    CPF_ENCRYPTION_KEY: CPF_KEY,
    CPF_ENCRYPTION_IV: CPF_IV,
    // Inscrição aberta: desde 17/12/2026 o fluxo público respeita a janela
    // (REGISTRATION_OPEN_AT / REGISTRATION_CLOSE_AT). Os testes de lotação e
    // de valor não são sobre a data.
    REGISTRATION_OPEN_AT: "2020-01-01T00:00:00-03:00",
    ...overrides,
  };
}

function validBody(overrides: Record<string, any> = {}) {
  return {
    name: "Ana",
    email: "ana@example.com",
    phone: "11999999999",
    cpf: CPF_A,
    dateOfBirth: "1990-01-01",
    gender: "FEMININO",
    termsAccepted: true,
    emergencyContactName: "Maria",
    emergencyContactPhone: "11888888888",
    hasAllergyMedication: false,
    hasDietaryRestriction: false,
    sleepAtMonastery: false,
    cep: "12345678",
    address: "Rua Teste",
    number: "123",
    city: "São Paulo",
    state: "SP",
    gender: "NAO_INFORMADO",
    ...overrides,
  };
}

function paidWebhookRequest(paymentRef: string) {
  return new Request("http://localhost/api/webhooks", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      charge: { status: "COMPLETED", transactionID: paymentRef, correlationID: paymentRef },
    }),
  });
}

describe("register flow", () => {
  let env: ReturnType<typeof makeEnv>;

  beforeEach(() => {
    env = makeEnv();
  });

  it("cria inscrição PENDING para um CPF novo", async () => {
    const res = await handleRegister(env as any, validBody());
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.status).toBe("PENDING");
    expect(data.payment_ref).toBeTruthy();
    expect(env.DB.registrations).toHaveLength(1);
    expect(env.DB.registrations[0].status).toBe("PENDING");
  });

  it("permite re-inscrição enquanto PENDING (atualiza, não duplica)", async () => {
    await handleRegister(env as any, validBody());
    const res = await handleRegister(env as any, validBody({ city: "Campinas" }));
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.status).toBe("PENDING");
    // Continua existindo apenas UMA inscrição para o mesmo CPF.
    expect(env.DB.registrations).toHaveLength(1);
    expect(env.DB.registrations[0].city).toBe("Campinas");
  });

  it("retorna 409 quando o CPF já está PAGO", async () => {
    const first = await handleRegister(env as any, validBody());
    const { payment_ref } = await first.json();
    await webhookPost({ request: paidWebhookRequest(payment_ref), env } as any);

    const res = await handleRegister(env as any, validBody());
    expect(res.status).toBe(409);
    const data = await res.json();
    expect(data.error).toBe("registration_exists");
  });

  it("marca como PAID via webhook e reflete no status", async () => {
    const registerRes = await handleRegister(env as any, validBody());
    const { payment_ref } = await registerRes.json();

    const webhookRes = await webhookPost({ request: paidWebhookRequest(payment_ref), env } as any);
    expect(webhookRes.status).toBe(200);

    const statusRes = await handleStatus(env as any, null, null, CPF_A);
    const statusData = await statusRes.json();
    expect(statusData.status).toBe("PAID");
    expect(statusData.exists).toBe(true);
  });

  it("bloqueia com monastery_full quando o pool de PAGAS esgota", async () => {
    const limited = makeEnv({ MAX_REGISTRATIONS_SLEEP: "1" });

    // Primeira inscrição no mosteiro precisa estar PAGA para ocupar a cama.
    const ok = await handleRegister(limited as any, validBody({ sleepAtMonastery: true }));
    expect(ok.status).toBe(200);
    const { payment_ref } = await ok.json();
    await webhookPost({ request: paidWebhookRequest(payment_ref), env: limited } as any);

    // Com a única cama já PAGA, a próxima inscrição no mosteiro é bloqueada.
    const full = await handleRegister(
      limited as any,
      validBody({ cpf: CPF_B, email: "bruno@example.com", sleepAtMonastery: true })
    );
    expect(full.status).toBe(409);
    const data = await full.json();
    expect(data.error).toBe("monastery_full");
  });

  it("inscrição PENDENTE no mosteiro NÃO bloqueia novas (conta só pagas)", async () => {
    const limited = makeEnv({ MAX_REGISTRATIONS_SLEEP: "1" });

    // Primeira fica PENDENTE (não paga) — não reserva a cama.
    const ok = await handleRegister(limited as any, validBody({ sleepAtMonastery: true }));
    expect(ok.status).toBe(200);

    // Segunda inscrição no mosteiro ainda é permitida, pois nenhuma foi paga.
    const second = await handleRegister(
      limited as any,
      validBody({ cpf: CPF_B, email: "bruno@example.com", sleepAtMonastery: true })
    );
    expect(second.status).toBe(200);
  });
});

function staffBody(overrides: Record<string, any> = {}) {
  return {
    name: "Carla Staff",
    email: "carla@example.com",
    phone: "11977777777",
    cpf: CPF_B,
    dateOfBirth: "1985-05-05",
    gender: "FEMININO",
    termsAccepted: true,
    emergencyContactName: "Joana",
    emergencyContactPhone: "11866666666",
    hasAllergyMedication: false,
    hasDietaryRestriction: false,
    sleepAtMonastery: false,
    cep: "12345678",
    address: "Rua Staff",
    number: "10",
    city: "São Paulo",
    state: "SP",
    ...overrides,
  };
}

describe("staff capacity (balde independente dos peregrinos)", () => {
  it("staff dormindo NÃO consome o pool de camas dos peregrinos", async () => {
    // Apenas 1 cama no pool de peregrinos.
    const env = makeEnv({ MAX_REGISTRATIONS_SLEEP: "1" });

    // Um staff dorme no mosteiro (à parte).
    const staff = await createStaffRegistration(env as any, staffBody({ sleepAtMonastery: true }));
    expect(staff.ok).toBe(true);

    // O peregrino ainda consegue ocupar a única cama do pool: o staff não a consumiu.
    const peregrino = await handleRegister(
      env as any,
      validBody({ sleepAtMonastery: true })
    );
    expect(peregrino.status).toBe(200);
  });

  it("staff NÃO ocupa vaga dos peregrinos (teto de peregrinos é próprio)", async () => {
    // Teto de peregrinos = 1; no modelo antigo o staff (40) zerava esse teto.
    const env = makeEnv({ MAX_REGISTRATIONS: "1" });

    const staff = await createStaffRegistration(env as any, staffBody());
    expect(staff.ok).toBe(true);

    // Mesmo com staff presente, ainda há 1 vaga de peregrino disponível.
    const peregrino = await handleRegister(env as any, validBody());
    expect(peregrino.status).toBe(200);
  });

  it("bloqueia com staff_full quando o balde de staff esgota", async () => {
    const env = makeEnv({ MAX_REGISTRATIONS_STAFF: "1" });

    const first = await createStaffRegistration(env as any, staffBody());
    expect(first.ok).toBe(true);

    const second = await createStaffRegistration(
      env as any,
      staffBody({ cpf: CPF_A, email: "diego@example.com" })
    );
    expect(second.ok).toBe(false);
    if (!second.ok) expect(second.error).toBe("staff_full");
  });
});

describe("enforceCapacity (lotação por pagamento → cancela pendentes)", () => {
  const dmock = vi.mocked(deleteWooviCharge);

  beforeEach(() => {
    dmock.mockClear();
    dmock.mockResolvedValue({ deleted: true, status: 200 });
  });

  function makeReg(db: InMemoryD1, over: Partial<RegRow>): RegRow {
    const base: RegRow = {
      id: over.id ?? crypto.randomUUID(),
      email: over.email ?? `${crypto.randomUUID()}@e.com`,
      name: "X",
      status: "PENDING",
      payment_provider: "woovi",
      payment_ref: null,
      sleep_at_monastery: 0,
      companion_name: null,
      phone: "11999999999",
      cep: "12345678",
      address: "R",
      number: "1",
      complement: null,
      city: "SP",
      state: "SP",
      cpf_encrypted: null,
      date_of_birth: null,
      terms_accepted_at: null,
      emergency_contact_name: null,
      emergency_contact_phone: null,
      has_allergy_medication: 0,
      allergy_medication_details: null,
      has_dietary_restriction: 0,
      dietary_restriction_details: null,
      is_staff: 0,
      monastery_upgrade_ref: null,
      registration_number: null,
      created_at: new Date().toISOString(),
      paid_at: null,
      ...over,
    };
    db.registrations.push(base);
    return base;
  }

  it("mosteiro lotado: cancela só pendentes de pernoite e invalida o PIX", async () => {
    const env = makeEnv({ MAX_REGISTRATIONS_SLEEP: "2", MAX_REGISTRATIONS: "500" });
    const db = env.DB;
    makeReg(db, { status: "PAID", sleep_at_monastery: 1 });
    makeReg(db, { status: "PAID", sleep_at_monastery: 1 });
    const pendSleep = makeReg(db, { status: "PENDING", sleep_at_monastery: 1, payment_ref: "TX-SLEEP" });
    const pendGeral = makeReg(db, { status: "PENDING", sleep_at_monastery: 0, payment_ref: "TX-GERAL" });

    await enforceCapacity(env as any);

    expect(db.registrations.find((r) => r.id === pendSleep.id)!.status).toBe("CANCELED");
    expect(db.registrations.find((r) => r.id === pendGeral.id)!.status).toBe("PENDING");
    expect(dmock).toHaveBeenCalledWith("test-app-id", "TX-SLEEP");
    expect(dmock).toHaveBeenCalledTimes(1);
  });

  it("geral lotado: cancela TODOS os pendentes de peregrino", async () => {
    const env = makeEnv({ MAX_REGISTRATIONS: "2", MAX_REGISTRATIONS_SLEEP: "80" });
    const db = env.DB;
    makeReg(db, { status: "PAID", sleep_at_monastery: 0 });
    makeReg(db, { status: "PAID", sleep_at_monastery: 0 });
    const pendSleep = makeReg(db, { status: "PENDING", sleep_at_monastery: 1, payment_ref: "TX1" });
    const pendGeral = makeReg(db, { status: "PENDING", sleep_at_monastery: 0, payment_ref: "TX2" });

    await enforceCapacity(env as any);

    expect(db.registrations.find((r) => r.id === pendSleep.id)!.status).toBe("CANCELED");
    expect(db.registrations.find((r) => r.id === pendGeral.id)!.status).toBe("CANCELED");
    expect(dmock).toHaveBeenCalledTimes(2);
  });

  it("não lotado: não cancela ninguém", async () => {
    const env = makeEnv({ MAX_REGISTRATIONS: "500", MAX_REGISTRATIONS_SLEEP: "80" });
    const db = env.DB;
    makeReg(db, { status: "PAID", sleep_at_monastery: 1 });
    const pend = makeReg(db, { status: "PENDING", sleep_at_monastery: 1, payment_ref: "TX1" });

    await enforceCapacity(env as any);

    expect(db.registrations.find((r) => r.id === pend.id)!.status).toBe("PENDING");
    expect(dmock).not.toHaveBeenCalled();
  });

  it("Woovi recusa o delete (já paga): NÃO cancela, trata como overflow", async () => {
    dmock.mockResolvedValue({ deleted: false, status: 400 });
    const env = makeEnv({ MAX_REGISTRATIONS_SLEEP: "1" });
    const db = env.DB;
    makeReg(db, { status: "PAID", sleep_at_monastery: 1 });
    const pend = makeReg(db, { status: "PENDING", sleep_at_monastery: 1, payment_ref: "TX-RACE" });

    await enforceCapacity(env as any);

    expect(db.registrations.find((r) => r.id === pend.id)!.status).toBe("PENDING");
  });
});

describe("troca geral -> pernoite (upgrade-monastery)", () => {
  // Preços: sem pernoite R$150, com pernoite R$200 (diferença R$50).
  const priceEnv = { REGISTRATION_COST: "150", REGISTRATION_COST_MONASTERY: "200" };

  it("PENDENTE: reemite o PIX no valor cheio do mosteiro e marca sleep", async () => {
    const env = makeEnv(priceEnv);
    await handleRegister(env as any, validBody({ sleepAtMonastery: false }));

    const res = await handleUpgradeMonastery(env as any, { cpf: CPF_A });
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.status).toBe("PENDING");
    expect(data.kind).toBe("full");
    expect(data.amount_cents).toBe(20000);

    const row = env.DB.registrations.find((r) => r.cpf_encrypted)!;
    expect(row.sleep_at_monastery).toBe(1);
    expect(row.status).toBe("PENDING");
    expect(row.payment_ref).toBe(data.payment_ref);
  });

  it("PAGO: cobra só a diferença e promove apenas após o webhook confirmar", async () => {
    const env = makeEnv(priceEnv);
    const reg = await handleRegister(env as any, validBody({ sleepAtMonastery: false }));
    const { payment_ref } = await reg.json();
    await webhookPost({ request: paidWebhookRequest(payment_ref), env } as any);

    const res = await handleUpgradeMonastery(env as any, { cpf: CPF_A });
    const data = await res.json();
    expect(data.status).toBe("PENDING");
    expect(data.kind).toBe("difference");
    expect(data.amount_cents).toBe(5000);

    // Ainda NÃO promoveu: continua geral, com a cobrança da diferença vinculada.
    let row = env.DB.registrations.find((r) => r.cpf_encrypted)!;
    expect(row.sleep_at_monastery).toBe(0);
    expect(row.status).toBe("PAID");
    expect(row.monastery_upgrade_ref).toBe(data.payment_ref);

    // Webhook confirma a diferença -> promove para pernoite.
    await webhookPost({ request: paidWebhookRequest(data.payment_ref), env } as any);
    row = env.DB.registrations.find((r) => r.cpf_encrypted)!;
    expect(row.sleep_at_monastery).toBe(1);
    expect(row.status).toBe("PAID");
    expect(row.monastery_upgrade_ref).toBeNull();
  });

  it("bloqueia com monastery_full quando as camas pagas estão no teto", async () => {
    const env = makeEnv({ ...priceEnv, MAX_REGISTRATIONS_SLEEP: "0" });
    const reg = await handleRegister(env as any, validBody({ sleepAtMonastery: false }));
    const { payment_ref } = await reg.json();
    await webhookPost({ request: paidWebhookRequest(payment_ref), env } as any);

    const res = await handleUpgradeMonastery(env as any, { cpf: CPF_A });
    expect(res.status).toBe(409);
    const data = await res.json();
    expect(data.error).toBe("monastery_full");
  });

  it("sem diferença de preço: promove na hora, sem novo PIX", async () => {
    const env = makeEnv({ REGISTRATION_COST: "200", REGISTRATION_COST_MONASTERY: "200" });
    const reg = await handleRegister(env as any, validBody({ sleepAtMonastery: false }));
    const { payment_ref } = await reg.json();
    await webhookPost({ request: paidWebhookRequest(payment_ref), env } as any);

    const res = await handleUpgradeMonastery(env as any, { cpf: CPF_A });
    const data = await res.json();
    expect(data.status).toBe("UPGRADED");
    expect(data.needsPayment).toBe(false);

    const row = env.DB.registrations.find((r) => r.cpf_encrypted)!;
    expect(row.sleep_at_monastery).toBe(1);
    expect(row.status).toBe("PAID");
  });

  it("já é pernoite: retorna ALREADY_MONASTERY sem cobrar nada", async () => {
    const env = makeEnv(priceEnv);
    await handleRegister(env as any, validBody({ sleepAtMonastery: true }));

    const res = await handleUpgradeMonastery(env as any, { cpf: CPF_A });
    const data = await res.json();
    expect(data.status).toBe("ALREADY_MONASTERY");
  });
});

describe("cancelamento pelo site + estorno", () => {
  const priceEnv = { REGISTRATION_COST: "150", REGISTRATION_COST_MONASTERY: "200" };

  it("inscrição PAGA cancelada gera estorno (refund_requests)", async () => {
    const env = makeEnv(priceEnv);
    const reg = await handleRegister(env as any, validBody({ sleepAtMonastery: false }));
    const { payment_ref } = await reg.json();
    await webhookPost({ request: paidWebhookRequest(payment_ref), env } as any);

    const res = await handleCancelRegistration(env as any, { cpf: CPF_A });
    const data = await res.json();
    expect(data.status).toBe("CANCELED");
    expect(data.refund).toBe(true);

    const row = env.DB.registrations.find((r) => r.cpf_encrypted)!;
    expect(row.status).toBe("CANCELED");
    expect(env.DB.refunds).toHaveLength(1);
    expect(env.DB.refunds[0].type).toBe("inscricao");
    expect(env.DB.refunds[0].amount_cents).toBe(15000);
  });

  it("inscrição PENDENTE cancelada NÃO gera estorno e invalida o PIX", async () => {
    const dmock = vi.mocked(deleteWooviCharge);
    dmock.mockClear();
    dmock.mockResolvedValue({ deleted: true, status: 200 });

    const env = makeEnv(priceEnv);
    await handleRegister(env as any, validBody({ sleepAtMonastery: false }));

    const res = await handleCancelRegistration(env as any, { cpf: CPF_A });
    const data = await res.json();
    expect(data.status).toBe("CANCELED");
    expect(data.refund).toBe(false);
    expect(env.DB.refunds).toHaveLength(0);
    expect(dmock).toHaveBeenCalledTimes(1);
  });

  it("camiseta PAGA cancelada gera estorno", async () => {
    const env = makeEnv(priceEnv);
    const cpfEnc = await encryptCpf(canonicalizeCpf(CPF_A), CPF_KEY, CPF_IV);
    env.DB.tshirts.push({
      id: "TS-1",
      customer_name: "Ana",
      email: "ana@example.com",
      cpf_encrypted: cpfEnc,
      status: "PAID",
      payment_ref: "TS-REF-1",
      provider_charge_id: "TS-REF-1",
      amount_cents: 10000,
    });

    const res = await handleCancelTshirt(env as any, { cpf: CPF_A, purchaseId: "TS-1" });
    const data = await res.json();
    expect(data.status).toBe("CANCELED");
    expect(data.refund).toBe(true);
    expect(env.DB.tshirts[0].status).toBe("CANCELED");
    expect(env.DB.refunds).toHaveLength(1);
    expect(env.DB.refunds[0].type).toBe("camiseta");
    expect(env.DB.refunds[0].amount_cents).toBe(10000);
  });

  it("downgrade pernoite -> geral (PAGA) gera estorno de R$50", async () => {
    const env = makeEnv(priceEnv);
    const reg = await handleRegister(env as any, validBody({ sleepAtMonastery: true }));
    const { payment_ref } = await reg.json();
    await webhookPost({ request: paidWebhookRequest(payment_ref), env } as any);

    const res = await handleUpgradeMonastery(env as any, { cpf: CPF_A, target: "general" });
    const data = await res.json();
    expect(data.status).toBe("DOWNGRADED");
    expect(data.refund_cents).toBe(5000);

    const row = env.DB.registrations.find((r) => r.cpf_encrypted)!;
    expect(row.sleep_at_monastery).toBe(0);
    expect(env.DB.refunds).toHaveLength(1);
    expect(env.DB.refunds[0].type).toBe("downgrade");
    expect(env.DB.refunds[0].amount_cents).toBe(5000);
  });

  it("admin: lista e salva status de estorno", async () => {
    const env = makeEnv();
    env.DB.refunds.push({
      id: "R1", type: "inscricao", source_id: "x", name: "Ana",
      phone: "11999", email: "a@e.com", amount_cents: 15000,
      refund_status: "PENDENTE", created_at: "", updated_at: "",
    });

    const list = await listRefundRequests(env.DB as any);
    expect(list).toHaveLength(1);
    expect(list[0].refund_status).toBe("PENDENTE");

    const updated = await updateRefundStatuses(env.DB as any, [{ id: "R1", refund_status: "FEITO" }]);
    expect(updated).toBe(1);
    expect(env.DB.refunds[0].refund_status).toBe("FEITO");
  });
});
