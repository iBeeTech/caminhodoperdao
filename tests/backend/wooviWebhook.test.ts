/// <reference types="@cloudflare/workers-types" />
import { describe, it, expect, beforeAll, beforeEach, vi } from "vitest";

// Só a rede da Woovi e a varredura de lotação são trocadas por dublês.
// A assinatura RSA é conferida de verdade, com um par de chaves gerado aqui.
vi.mock("../../functions/_utils/woovi", () => ({
  getWooviCharge: vi.fn(),
}));
vi.mock("../../functions/_utils/enforceCapacity", () => ({
  enforceCapacity: vi.fn(async () => undefined),
}));
vi.mock("../../functions/_utils/registrationEmail", () => ({
  enviarEmailDeInscricaoConfirmadaEmSegundoPlano: vi.fn(async () => undefined),
  reenviarEmailsQueFalharam: vi.fn(async () => 0),
  emSegundoPlano: vi.fn(async (_ctx: unknown, trabalho: Promise<unknown>) => {
    await trabalho;
  }),
}));

import { onRequestPost as webhookPost, expectedAmountCents } from "../../functions/api/webhooks";
import { getWooviCharge } from "../../functions/_utils/woovi";
import { enforceCapacity } from "../../functions/_utils/enforceCapacity";
import { enviarEmailDeInscricaoConfirmadaEmSegundoPlano } from "../../functions/_utils/registrationEmail";
import {
  getWooviPublicKeys,
  publicKeyToDer,
  resetWooviKeyCache,
  verifyWooviSignature,
  WOOVI_PUBLIC_KEYS_URLS,
} from "../../functions/_utils/wooviWebhookAuth";

const getCharge = getWooviCharge as unknown as ReturnType<typeof vi.fn>;
const capacity = enforceCapacity as unknown as ReturnType<typeof vi.fn>;
const confirmationEmail = enviarEmailDeInscricaoConfirmadaEmSegundoPlano as unknown as ReturnType<typeof vi.fn>;

// ---------- chaves ----------

function toBase64(bytes: ArrayBuffer): string {
  return Buffer.from(new Uint8Array(bytes)).toString("base64");
}

async function makeKeyPair() {
  const pair = (await crypto.subtle.generateKey(
    {
      name: "RSASSA-PKCS1-v1_5",
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: "SHA-256",
    },
    true,
    ["sign", "verify"]
  )) as CryptoKeyPair;
  const spki = (await crypto.subtle.exportKey("spki", pair.publicKey)) as ArrayBuffer;
  const body = toBase64(spki).match(/.{1,64}/g)!.join("\n");
  const pem = `-----BEGIN PUBLIC KEY-----\n${body}\n-----END PUBLIC KEY-----\n`;
  return { privateKey: pair.privateKey, pem };
}

async function sign(privateKey: CryptoKey, body: string): Promise<string> {
  const sig = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", privateKey, new TextEncoder().encode(body));
  return toBase64(sig as ArrayBuffer);
}

let woovi: { privateKey: CryptoKey; pem: string };
let intruso: { privateKey: CryptoKey; pem: string };

beforeAll(async () => {
  woovi = await makeKeyPair();
  intruso = await makeKeyPair();
});

// ---------- D1 de mentira ----------

interface Reg {
  id: string;
  email: string;
  name: string;
  status: "PENDING" | "PAID" | "CANCELED";
  payment_ref: string;
  registration_number: string | null;
  paid_at: number | null;
  late_payment_ref?: string | null;
  late_payment_at?: string | null;
}

class FakeD1 {
  registrations: Reg[] = [];
  payments: Array<{ correlation_id: string; provider_charge_id: string; amount_cents: number }> = [];
  /** Banco sem a tabela da Loja (antes da migration 042). */
  semLoja = false;
  /** Simula outro pagamento que pegou o número entre a leitura e o UPDATE. */
  leituraAtrasada = 0;
  /** Simula a lotação cancelando a inscrição logo depois de o webhook lê-la. */
  cancelarAoLer: string | null = null;

  selectAll(q: string, a: any[]) {
    if (q.includes("WHERE registration_number GLOB ?1")) {
      if (this.leituraAtrasada > 0) {
        this.leituraAtrasada -= 1;
        return [];
      }
      const re = new RegExp("^" + String(a[0]).split("[0-9]*").map((part) => part.replace(/[-]/g, "\\-")).join("[0-9].*") + "$");
      return this.registrations
        .filter((r) => r.registration_number && re.test(r.registration_number))
        .map((r) => ({ n: r.registration_number }));
    }
    return [];
  }

  prepare(query: string) {
    const db = this;
    return {
      args: [] as any[],
      bind(...args: any[]) {
        this.args = args;
        return this;
      },
      async first() {
        return db.select(query, this.args);
      },
      async run() {
        return db.exec(query, this.args);
      },
      async all() {
        return { results: db.selectAll(query, this.args) };
      },
    } as any;
  }

  private select(q: string, a: any[]) {
    if (q.includes("FROM registrations WHERE payment_ref = ?")) {
      return this.registrations.find((r) => r.payment_ref === a[0]) ?? null;
    }
    if (q.startsWith("SELECT status, registration_number FROM registrations WHERE id = ?1")) {
      const r = this.registrations.find((x) => x.id === a[0]);
      if (r && this.cancelarAoLer === r.id) {
        this.cancelarAoLer = null;
        const snapshot = { status: r.status, registration_number: r.registration_number };
        r.status = "CANCELED"; // a lotação cancelou logo depois desta leitura
        return snapshot;
      }
      return r ? { status: r.status, registration_number: r.registration_number } : null;
    }
    if (q.startsWith("SELECT amount_cents FROM payments")) {
      return (
        this.payments.find((p) => p.correlation_id === a[0] || p.provider_charge_id === a[0]) ?? null
      );
    }
    if (q.includes("FROM shop_order") && this.semLoja) throw new Error("no such table: shop_order");
    if (q.startsWith("SELECT event_year, walk FROM registrations")) {
      return { event_year: 2027, walk: "quaresma" };
    }
    if (q.includes("registration_number IS NOT NULL")) {
      return {
        count: this.registrations.filter((r) => r.status === "PAID" && r.registration_number).length,
      };
    }
    return null;
  }

  private exec(q: string, a: any[]) {
    if (q.includes("registration_number = ?2") && q.includes("registration_number IS NULL AND status IN")) {
      const [paidAt, number, id] = a;
      if (this.registrations.some((r) => r.registration_number === number)) {
        throw new Error("D1_ERROR: UNIQUE constraint failed: registrations.registration_number");
      }
      const allowed = (q.match(/status IN \(([^)]*)\)/)?.[1] ?? "").replace(/'/g, "").split(/,\s*/);
      const row = this.registrations.find(
        (r) => r.id === id && r.registration_number === null && allowed.includes(r.status)
      );
      if (!row) return { meta: { changes: 0 } };
      row.status = "PAID";
      row.paid_at = row.paid_at ?? paidAt;
      row.registration_number = number;
      return { meta: { changes: 1 } };
    }
    if (q.includes("SET status = 'PAID', paid_at = COALESCE(paid_at, ?1) WHERE id = ?2 AND status = 'PENDING'")) {
      const [paidAt, id] = a;
      const row = this.registrations.find((r) => r.id === id && r.status === "PENDING");
      if (!row) return { meta: { changes: 0 } };
      row.status = "PAID";
      row.paid_at = row.paid_at ?? paidAt;
      return { meta: { changes: 1 } };
    }
    if (q.includes("SET late_payment_ref = ?1, late_payment_at = ?2")) {
      const [ref, at, id] = a;
      const row = this.registrations.find((r) => r.id === id && r.status === "CANCELED" && !r.late_payment_at);
      if (!row) return { meta: { changes: 0 } };
      row.late_payment_ref = ref;
      row.late_payment_at = at;
      return { meta: { changes: 1 } };
    }
    if (q.includes("UPDATE registrations SET status = 'CANCELED' WHERE id = ? AND status = 'PENDING'")) {
      const row = this.registrations.find((r) => r.id === a[0] && r.status === "PENDING");
      if (!row) return { meta: { changes: 0 } };
      row.status = "CANCELED";
      return { meta: { changes: 1 } };
    }
    return { meta: { changes: 0 } };
  }
}

function reg(id: string, ref: string, extra: Partial<Reg> = {}): Reg {
  return {
    id,
    email: `${id}@exemplo.com`,
    name: id,
    status: "PENDING",
    payment_ref: ref,
    registration_number: null,
    paid_at: null,
    ...extra,
  };
}

function makeEnv(extra: Record<string, any> = {}) {
  return {
    DB: new FakeD1(),
    WOOVI_APP_ID: "app-id-de-teste",
    WOOVI_WEBHOOK_PUBLIC_KEY: woovi.pem,
    ...extra,
  };
}

function body(status: string, ref: string, extra: Record<string, any> = {}) {
  return JSON.stringify({
    event: status === "EXPIRED" ? "OPENPIX:CHARGE_EXPIRED" : "OPENPIX:CHARGE_COMPLETED",
    charge: { status, correlationID: ref, transactionID: ref, value: 5000, ...extra },
  });
}

function request(raw: string, signature?: string) {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (signature !== undefined) headers["x-webhook-signature"] = signature;
  return new Request("https://caminhodoperdao.com.br/api/webhooks", {
    method: "POST",
    headers,
    body: raw,
  });
}

async function send(env: any, raw: string, signer: CryptoKey | null = woovi.privateKey) {
  const signature = signer ? await sign(signer, raw) : undefined;
  return webhookPost({ request: request(raw, signature), env });
}

function wooviSays(status: string, ref: string, value = 5000) {
  getCharge.mockResolvedValue({
    found: true,
    charge: { status, correlationID: ref, transactionID: ref, value },
  });
}

beforeEach(() => {
  getCharge.mockReset();
  capacity.mockClear();
  confirmationEmail.mockReset();
  confirmationEmail.mockResolvedValue(undefined);
  resetWooviKeyCache();
});

// ---------- assinatura ----------

describe("webhook da Woovi: assinatura", () => {
  it("recusa aviso sem assinatura e não consulta a Woovi", async () => {
    const env = makeEnv();
    env.DB.registrations.push(reg("ana", "REF-A"));
    const res = await send(env, body("COMPLETED", "REF-A"), null);
    expect(res.status).toBe(401);
    expect(getCharge).not.toHaveBeenCalled();
    expect(env.DB.registrations[0].status).toBe("PENDING");
  });

  it("recusa aviso assinado por outra chave", async () => {
    const env = makeEnv();
    env.DB.registrations.push(reg("ana", "REF-A"));
    const res = await send(env, body("COMPLETED", "REF-A"), intruso.privateKey);
    expect(res.status).toBe(401);
    expect(env.DB.registrations[0].status).toBe("PENDING");
  });

  it("recusa corpo alterado depois de assinado", async () => {
    const env = makeEnv();
    env.DB.registrations.push(reg("ana", "REF-A"));
    const assinado = body("COMPLETED", "OUTRA-REF");
    const signature = await sign(woovi.privateKey, assinado);
    const res = await webhookPost({ request: request(body("COMPLETED", "REF-A"), signature), env });
    expect(res.status).toBe(401);
    expect(env.DB.registrations[0].status).toBe("PENDING");
  });

  it("recusa assinatura que não é base64", async () => {
    const env = makeEnv();
    const res = await webhookPost({ request: request(body("COMPLETED", "REF-A"), "%%%"), env });
    expect(res.status).toBe(401);
  });

  it("aceita o aviso de teste da Woovi (sem cobrança) quando assinado", async () => {
    const env = makeEnv();
    const res = await send(env, JSON.stringify({ evento: "teste_webhook" }));
    expect(res.status).toBe(200);
    expect(getCharge).not.toHaveBeenCalled();
  });

  it("responde 503 quando não há chave pública para conferir (a Woovi tenta de novo)", async () => {
    const env = makeEnv({ WOOVI_WEBHOOK_PUBLIC_KEY: undefined });
    const falha = vi.fn(async () => {
      throw new Error("sem rede");
    });
    vi.stubGlobal("fetch", falha);
    try {
      const res = await send(env, body("COMPLETED", "REF-A"));
      expect(res.status).toBe(503);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('modo "log" deixa passar sem assinatura, mas ainda confirma na Woovi', async () => {
    const env = makeEnv({ WOOVI_WEBHOOK_SIGNATURE: "log" });
    env.DB.registrations.push(reg("ana", "REF-A"));
    wooviSays("ACTIVE", "REF-A");
    const res = await send(env, body("COMPLETED", "REF-A"), null);
    expect(res.status).toBe(200);
    expect(getCharge).toHaveBeenCalledWith("app-id-de-teste", "REF-A");
    expect(env.DB.registrations[0].status).toBe("PENDING");
  });
});

// ---------- confirmação na API e idempotência ----------

describe("webhook da Woovi: confirmação e idempotência", () => {
  it("marca como paga e numera quando a Woovi confirma", async () => {
    const env = makeEnv();
    env.DB.registrations.push(reg("ana", "REF-A"));
    wooviSays("COMPLETED", "REF-A");

    const res = await send(env, body("COMPLETED", "REF-A"));

    expect(res.status).toBe(200);
    expect(env.DB.registrations[0].status).toBe("PAID");
    expect(env.DB.registrations[0].registration_number).toBe("001-2027-Q");
    expect(capacity).toHaveBeenCalledTimes(1);
  });

  it("aviso repetido não muda o número e refaz a conferência de lotação", async () => {
    const env = makeEnv();
    env.DB.registrations.push(reg("ana", "REF-A"), reg("bia", "REF-B"));
    wooviSays("COMPLETED", "REF-A");

    await send(env, body("COMPLETED", "REF-A"));
    await send(env, body("COMPLETED", "REF-A"));
    await send(env, body("COMPLETED", "REF-A"));

    expect(env.DB.registrations[0].registration_number).toBe("001-2027-Q");
    // A tentativa anterior pode ter caído antes da conferência de lotação.
    expect(capacity).toHaveBeenCalledTimes(3);

    wooviSays("COMPLETED", "REF-B");
    await send(env, body("COMPLETED", "REF-B"));
    expect(env.DB.registrations[1].registration_number).toBe("002-2027-Q");
  });

  it("numera inscrição que a consulta de status já tinha marcado como PAID sem número", async () => {
    const env = makeEnv();
    env.DB.registrations.push(reg("ana", "REF-A", { status: "PAID", paid_at: 123 }));
    wooviSays("COMPLETED", "REF-A");

    await send(env, body("COMPLETED", "REF-A"));

    expect(env.DB.registrations[0].registration_number).toBe("001-2027-Q");
    expect(env.DB.registrations[0].paid_at).toBe(123);
  });

  it("não marca nada quando o aviso diz pago mas a Woovi diz que não", async () => {
    const env = makeEnv();
    env.DB.registrations.push(reg("ana", "REF-A"));
    wooviSays("ACTIVE", "REF-A");

    const res = await send(env, body("COMPLETED", "REF-A"));

    expect(res.status).toBe(200);
    expect(env.DB.registrations[0].status).toBe("PENDING");
  });

  it("ignora cobrança que não existe na nossa conta Woovi", async () => {
    const env = makeEnv();
    env.DB.registrations.push(reg("ana", "REF-A"));
    getCharge.mockResolvedValue({ found: false });

    const res = await send(env, body("COMPLETED", "REF-A"));

    expect(res.status).toBe(200);
    expect(env.DB.registrations[0].status).toBe("PENDING");
  });

  it("usa as referências que a Woovi devolve, não as do corpo do aviso", async () => {
    const env = makeEnv();
    env.DB.registrations.push(reg("ana", "REF-A"), reg("bia", "REF-B"));
    // Corpo aponta a cobrança REF-A, mas pendura o transactionID da Bia.
    // A Woovi só conhece REF-A, então só a Ana pode ser afetada.
    wooviSays("COMPLETED", "REF-A");

    await send(env, body("COMPLETED", "REF-A", { transactionID: "REF-B" }));

    expect(getCharge).toHaveBeenCalledWith("app-id-de-teste", "REF-A");
    expect(env.DB.registrations.find((r) => r.id === "bia")!.status).toBe("PENDING");
    expect(env.DB.registrations.find((r) => r.id === "ana")!.status).toBe("PAID");
  });

  it("responde 503 e não altera nada quando a Woovi está fora do ar", async () => {
    const env = makeEnv();
    env.DB.registrations.push(reg("ana", "REF-A"));
    getCharge.mockRejectedValue(new Error("Woovi API error: 502"));

    const res = await send(env, body("COMPLETED", "REF-A"));

    expect(res.status).toBe(503);
    expect(env.DB.registrations[0].status).toBe("PENDING");
  });

  it("responde 503 sem WOOVI_APP_ID (não tem como confirmar)", async () => {
    const env = makeEnv({ WOOVI_APP_ID: undefined });
    env.DB.registrations.push(reg("ana", "REF-A"));
    const res = await send(env, body("COMPLETED", "REF-A"));
    expect(res.status).toBe(503);
    expect(getCharge).not.toHaveBeenCalled();
  });

  it("não marca como paga quando o valor pago difere do valor da cobrança", async () => {
    const env = makeEnv();
    env.DB.registrations.push(reg("ana", "REF-A"));
    env.DB.payments.push({ correlation_id: "REF-A", provider_charge_id: "REF-A", amount_cents: 15000 });
    wooviSays("COMPLETED", "REF-A", 100);

    await send(env, body("COMPLETED", "REF-A"));

    expect(env.DB.registrations[0].status).toBe("PENDING");
  });

  it("marca como paga quando o valor bate com o registrado", async () => {
    const env = makeEnv();
    env.DB.registrations.push(reg("ana", "REF-A"));
    env.DB.payments.push({ correlation_id: "REF-A", provider_charge_id: "REF-A", amount_cents: 15000 });
    wooviSays("COMPLETED", "REF-A", 15000);

    await send(env, body("COMPLETED", "REF-A"));

    expect(env.DB.registrations[0].status).toBe("PAID");
  });

  it("marca como paga quando a Woovi não informa o valor (não dá para comparar)", async () => {
    const env = makeEnv();
    env.DB.registrations.push(reg("ana", "REF-A"));
    env.DB.payments.push({ correlation_id: "REF-A", provider_charge_id: "REF-A", amount_cents: 15000 });
    getCharge.mockResolvedValue({
      found: true,
      charge: { status: "COMPLETED", correlationID: "REF-A", transactionID: "REF-A" },
    });

    await send(env, body("COMPLETED", "REF-A"));

    expect(env.DB.registrations[0].status).toBe("PAID");
  });

  it("pagamento de inscrição cancelada vai para conferência e não reativa sozinho", async () => {
    const env = makeEnv();
    env.DB.registrations.push(reg("ana", "REF-A", { status: "CANCELED" }));
    wooviSays("COMPLETED", "REF-A");

    await send(env, body("COMPLETED", "REF-A"));
    await send(env, body("COMPLETED", "REF-A"));

    const ana = env.DB.registrations[0];
    expect(ana.status).toBe("CANCELED");
    expect(ana.registration_number).toBeNull();
    expect(ana.late_payment_ref).toBe("REF-A");
    expect(ana.late_payment_at).toBeTruthy();
  });

  it("não repete o número de uma inscrição numerada que depois foi cancelada", async () => {
    const env = makeEnv();
    env.DB.registrations.push(
      reg("ana", "REF-A", { status: "CANCELED", registration_number: "001-2027-Q" }),
      reg("bia", "REF-B")
    );
    wooviSays("COMPLETED", "REF-B");

    await send(env, body("COMPLETED", "REF-B"));

    expect(env.DB.registrations[1].registration_number).toBe("002-2027-Q");
  });

  it("dois pagamentos no mesmo instante: o segundo pega o número seguinte", async () => {
    const env = makeEnv();
    env.DB.registrations.push(
      reg("ana", "REF-A", { status: "PAID", registration_number: "001-2027-Q" }),
      reg("bia", "REF-B")
    );
    // A Bia lê a lista antes de o número da Ana aparecer e calcula 001 também.
    env.DB.leituraAtrasada = 1;
    wooviSays("COMPLETED", "REF-B");

    const res = await send(env, body("COMPLETED", "REF-B"));

    expect(res.status).toBe(200);
    expect(env.DB.registrations[1].registration_number).toBe("002-2027-Q");
  });

  it("quem voltou de um cancelamento e pagou de novo fica paga com o número que já tinha", async () => {
    const env = makeEnv();
    env.DB.registrations.push(reg("ana", "REF-A", { status: "PENDING", registration_number: "007-2027-Q" }));
    wooviSays("COMPLETED", "REF-A");

    await send(env, body("COMPLETED", "REF-A"));

    expect(env.DB.registrations[0].status).toBe("PAID");
    expect(env.DB.registrations[0].registration_number).toBe("007-2027-Q");
  });

  it("inscrição cancelada pela lotação no meio do caminho vai para conferência", async () => {
    const env = makeEnv();
    env.DB.registrations.push(reg("ana", "REF-A"));
    env.DB.cancelarAoLer = "ana";
    wooviSays("COMPLETED", "REF-A");

    await send(env, body("COMPLETED", "REF-A"));

    const ana = env.DB.registrations[0];
    expect(ana.status).toBe("CANCELED");
    expect(ana.registration_number).toBeNull();
    expect(ana.late_payment_ref).toBe("REF-A");
  });

  it("vencimento cancela inscrição pendente, mas nunca uma já paga", async () => {
    const env = makeEnv();
    env.DB.registrations.push(
      reg("ana", "REF-A"),
      reg("bia", "REF-B", { status: "PAID", registration_number: "001-2027-Q" })
    );

    wooviSays("EXPIRED", "REF-A");
    await send(env, body("EXPIRED", "REF-A"));
    wooviSays("EXPIRED", "REF-B");
    await send(env, body("EXPIRED", "REF-B"));

    expect(env.DB.registrations[0].status).toBe("CANCELED");
    expect(env.DB.registrations[1].status).toBe("PAID");
  });
});

describe("webhook da Woovi: e-mail de inscrição confirmada", () => {
  it("manda uma vez só, mesmo com o aviso repetido", async () => {
    const env = makeEnv();
    env.DB.registrations.push(reg("ana", "REF-A"));
    wooviSays("COMPLETED", "REF-A");

    await send(env, body("COMPLETED", "REF-A"));
    await send(env, body("COMPLETED", "REF-A"));

    expect(confirmationEmail).toHaveBeenCalledTimes(1);
    expect(confirmationEmail).toHaveBeenCalledWith(expect.anything(), env, "ana");
  });

  it("pagamento de inscrição cancelada não manda e-mail (vai para conferência)", async () => {
    const env = makeEnv();
    env.DB.registrations.push(reg("ana", "REF-A", { status: "CANCELED" }));
    wooviSays("COMPLETED", "REF-A");

    await send(env, body("COMPLETED", "REF-A"));
    expect(confirmationEmail).not.toHaveBeenCalled();
  });

  it("manda o e-mail sem segurar a resposta quando o runtime oferece waitUntil", async () => {
    const env = makeEnv();
    env.DB.registrations.push(reg("ana", "REF-A"));
    wooviSays("COMPLETED", "REF-A");
    const raw = body("COMPLETED", "REF-A");
    const waitUntil = vi.fn();

    await webhookPost({ request: request(raw, await sign(woovi.privateKey, raw)), env, waitUntil });

    const [ctx] = confirmationEmail.mock.calls[0];
    expect(ctx.waitUntil).toBe(waitUntil);
  });
});

describe("valor esperado da cobrança", () => {
  it("ignora a tabela da Loja quando ela ainda não existe", async () => {
    const db = new FakeD1();
    db.semLoja = true;
    expect(await expectedAmountCents(db, ["REF-X"])).toBeNull();
    db.payments.push({ correlation_id: "REF-X", provider_charge_id: "REF-X", amount_cents: 4200 });
    expect(await expectedAmountCents(db, ["REF-X"])).toBe(4200);
  });
});

// ---------- chaves públicas ----------

describe("chaves públicas da Woovi", () => {
  it("aceita a chave como PEM em base64, como aparece na documentação", () => {
    const base64DoPem = Buffer.from(woovi.pem).toString("base64");
    expect(publicKeyToDer(base64DoPem)).toEqual(publicKeyToDer(woovi.pem));
    expect(publicKeyToDer(woovi.pem)!.length).toBeGreaterThan(200);
  });

  function keysResponse(pems: string[]) {
    return new Response(JSON.stringify({ public_keys: pems.map((key) => ({ key })) }), { status: 200 });
  }

  it("busca a lista no endpoint público e aceita qualquer chave dela (troca de chave)", async () => {
    const fetchImpl = vi.fn(async (url: string) => {
      expect(url).toBe(WOOVI_PUBLIC_KEYS_URLS[0]);
      return keysResponse([intruso.pem, woovi.pem]);
    });
    const raw = body("COMPLETED", "REF-A");
    const check = await verifyWooviSignature(raw, await sign(woovi.privateKey, raw), {}, fetchImpl as any);
    expect(check.ok).toBe(true);
  });

  it("tenta o domínio da OpenPix quando o da Woovi falha", async () => {
    const fetchImpl = vi.fn(async (url: string) =>
      url === WOOVI_PUBLIC_KEYS_URLS[0] ? new Response("nope", { status: 404 }) : keysResponse([woovi.pem])
    );
    expect(await getWooviPublicKeys(fetchImpl as any, 0)).toEqual([woovi.pem]);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it("busca as chaves de novo quando a Woovi troca de chave dentro da hora de cache", async () => {
    let publicadas = [intruso.pem];
    const fetchImpl = vi.fn(async () => keysResponse(publicadas));
    const t0 = 5_000_000;
    // Cache com a chave antiga.
    expect(await getWooviPublicKeys(fetchImpl as any, t0)).toEqual([intruso.pem]);

    // 10 minutos depois a Woovi passa a assinar com a chave nova.
    publicadas = [intruso.pem, woovi.pem];
    const raw = body("COMPLETED", "REF-A");
    const check = await verifyWooviSignature(
      raw,
      await sign(woovi.privateKey, raw),
      {},
      fetchImpl as any,
      t0 + 10 * 60 * 1000
    );
    expect(check.ok).toBe(true);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it("assinatura falsa não faz buscar as chaves a cada aviso", async () => {
    const fetchImpl = vi.fn(async () => keysResponse([woovi.pem]));
    const raw = body("COMPLETED", "REF-A");
    const falsa = await sign(intruso.privateKey, raw);
    const t0 = 9_000_000;
    for (let i = 0; i < 5; i += 1) {
      const check = await verifyWooviSignature(raw, falsa, {}, fetchImpl as any, t0 + i * 1000);
      expect(check.ok).toBe(false);
    }
    // 1 busca normal + 1 busca forçada; as outras esperam o intervalo mínimo.
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it("guarda as chaves por uma hora e usa o cache se a busca falhar depois", async () => {
    let chamadas = 0;
    const fetchImpl = vi.fn(async () => {
      chamadas += 1;
      if (chamadas > 1) throw new Error("fora do ar");
      return keysResponse([woovi.pem]);
    });

    const t0 = 1_000_000;
    expect(await getWooviPublicKeys(fetchImpl as any, t0)).toEqual([woovi.pem]);
    expect(await getWooviPublicKeys(fetchImpl as any, t0 + 10 * 60 * 1000)).toEqual([woovi.pem]);
    expect(chamadas).toBe(1);
    // Passou uma hora: tenta de novo, falha nos dois domínios, e segue com o que tinha.
    const t1 = t0 + 61 * 60 * 1000;
    expect(await getWooviPublicKeys(fetchImpl as any, t1)).toEqual([woovi.pem]);
    expect(chamadas).toBe(3);
    // Logo depois da falha não insiste: espera um minuto.
    expect(await getWooviPublicKeys(fetchImpl as any, t1 + 5 * 1000)).toEqual([woovi.pem]);
    expect(chamadas).toBe(3);
  });

  it("com a env WOOVI_WEBHOOK_PUBLIC_KEY certa não busca nada na rede", async () => {
    const fetchImpl = vi.fn();
    const raw = body("COMPLETED", "REF-A");
    const check = await verifyWooviSignature(
      raw,
      await sign(woovi.privateKey, raw),
      { WOOVI_WEBHOOK_PUBLIC_KEY: woovi.pem },
      fetchImpl as any
    );
    expect(check.ok).toBe(true);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("com a env WOOVI_WEBHOOK_PUBLIC_KEY inválida usa as chaves da Woovi", async () => {
    const fetchImpl = vi.fn(async () => keysResponse([woovi.pem]));
    const raw = body("COMPLETED", "REF-A");
    const check = await verifyWooviSignature(
      raw,
      await sign(woovi.privateKey, raw),
      { WOOVI_WEBHOOK_PUBLIC_KEY: "-----BEGIN RSA PUBLIC KEY-----\nAAAA\n-----END RSA PUBLIC KEY-----" },
      fetchImpl as any
    );
    expect(check.ok).toBe(true);
  });
});
