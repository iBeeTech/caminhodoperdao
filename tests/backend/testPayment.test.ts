/// <reference types="@cloudflare/workers-types" />
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { d1, openSqlite } from "./helpers/sqliteD1";
import {
  TEST_PAYMENT_CENTS,
  displayedPrice,
  isTestPayer,
  listTestPayers,
  setTestPayment,
  windowForTester,
} from "../../functions/_utils/testPayment";
import { chargeRegistration, chargeToReuse } from "../../functions/_utils/myRegistration";
import { pendingTestCharges } from "../../functions/_utils/testPayment";
import { assignRegistrationNumber } from "../../functions/_utils/registrationNumber";
import { addBypass } from "../../functions/_utils/enrollmentGate";
import { getRegistrationWindow } from "../../functions/_utils/registrationWindow";

/**
 * PIX de teste de R$ 1,00 (migration 048, pedido de 18/12/2026).
 *
 * O que estes testes protegem:
 * 1. Só quem está na lista de exceção COM a chave ligada paga R$ 1,00; o resto
 *    paga o valor da caminhada, e falha de leitura cobra o valor normal.
 * 2. A inscrição paga com valor de teste ganha número "T-", fora da sequência:
 *    o primeiro peregrino de verdade continua sendo o 001.
 * 3. O testador vê a inscrição aberta fora das datas.
 */

const EDITION = { year: 2027, walk: "quaresma" as const };

const BASE = `
CREATE TABLE registrations (
  id TEXT PRIMARY KEY, email TEXT NOT NULL, status TEXT NOT NULL,
  payment_provider TEXT, payment_ref TEXT, created_at TEXT, paid_at INTEGER,
  event_year INTEGER NOT NULL, walk TEXT NOT NULL, registration_number TEXT
);
CREATE UNIQUE INDEX idx_registrations_number_unique ON registrations (registration_number);
CREATE TABLE payments (
  id TEXT PRIMARY KEY, email TEXT NOT NULL, correlation_id TEXT NOT NULL UNIQUE,
  provider_charge_id TEXT, amount_cents INTEGER NOT NULL, status TEXT NOT NULL,
  brcode TEXT, qr_code_image TEXT, qr_code_url TEXT, expires_at INTEGER,
  created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
);
`;

let sqlite: any;
let DB: D1Database;
let charged: number[];
let deletedRefs: string[];
let deleteOk: boolean;

const env = () => ({
  DB,
  WOOVI_APP_ID: "app-id-de-teste",
  REGISTRATION_COST: "150",
  REGISTRATION_COST_MONASTERY: "200",
});

function addRegistration(id: string, email: string) {
  sqlite
    .prepare(
      `INSERT INTO registrations (id, email, status, event_year, walk, created_at)
       VALUES (?, ?, 'PENDING', 2027, 'quaresma', datetime('now'))`
    )
    .run(id, email);
}

const row = (id: string) => sqlite.prepare("SELECT * FROM registrations WHERE id = ?").get(id);

beforeEach(() => {
  sqlite = openSqlite();
  sqlite.exec(BASE);
  sqlite.exec(readFileSync(join(__dirname, "../../migrations/039_create_enrollment_bypass.sql"), "utf8"));
  sqlite.exec(readFileSync(join(__dirname, "../../migrations/048_test_payment.sql"), "utf8"));
  DB = d1(sqlite);

  charged = [];
  deletedRefs = [];
  deleteOk = true;
  let n = 0;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: unknown, init?: RequestInit) => {
      if (init?.method === "DELETE") {
        deletedRefs.push(String(url).split("/").pop() ?? "");
        return new Response("{}", { status: deleteOk ? 200 : 400 });
      }
      const body = JSON.parse(String(init?.body ?? "{}"));
      charged.push(body.value);
      n += 1;
      return new Response(
        JSON.stringify({
          charge: {
            transactionID: `tx-${n}`,
            correlationID: body.correlationID,
            brCode: `brcode-${n}`,
            qrCodeImage: null,
            expiresDate: null,
            value: body.value,
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    })
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("quem é testador", () => {
  it("só o e-mail da lista com a chave ligada, sem diferença de maiúsculas", async () => {
    await addBypass(DB, { email: "cassio@exemplo.com", note: "testes", createdBy: "admin" });
    expect(await isTestPayer(DB, "cassio@exemplo.com")).toBe(false);

    expect(await setTestPayment(DB, "Cassio@Exemplo.com", true)).toBe(true);
    expect(await isTestPayer(DB, "  CASSIO@exemplo.com ")).toBe(true);
    expect(await listTestPayers(DB)).toEqual(["cassio@exemplo.com"]);

    expect(await setTestPayment(DB, "cassio@exemplo.com", false)).toBe(true);
    expect(await isTestPayer(DB, "cassio@exemplo.com")).toBe(false);
  });

  it("não liga a chave de quem não está na lista", async () => {
    expect(await setTestPayment(DB, "fora@exemplo.com", true)).toBe(false);
    expect(await isTestPayer(DB, "fora@exemplo.com")).toBe(false);
  });

  it("sair da lista tira o teste junto", async () => {
    await addBypass(DB, { email: "a@exemplo.com", note: "", createdBy: "admin" });
    await setTestPayment(DB, "a@exemplo.com", true);
    sqlite.prepare("DELETE FROM enrollment_bypass WHERE email = ?").run("a@exemplo.com");
    expect(await isTestPayer(DB, "a@exemplo.com")).toBe(false);
  });

  it("falha de leitura (048 não aplicada) cobra o valor normal", async () => {
    const semColuna = openSqlite();
    semColuna.exec(readFileSync(join(__dirname, "../../migrations/039_create_enrollment_bypass.sql"), "utf8"));
    semColuna.prepare("INSERT INTO enrollment_bypass (email, created_at) VALUES ('a@exemplo.com', 1)").run();
    expect(await isTestPayer(d1(semColuna), "a@exemplo.com")).toBe(false);
    expect(await listTestPayers(d1(semColuna))).toEqual([]);
  });
});

describe("cobrança", () => {
  it("testador gera PIX de R$ 1,00 e a inscrição fica marcada", async () => {
    await addBypass(DB, { email: "cassio@exemplo.com", note: "", createdBy: "admin" });
    await setTestPayment(DB, "cassio@exemplo.com", true);
    addRegistration("r1", "cassio@exemplo.com");

    const result = await chargeRegistration(env(), {
      registrationId: "r1",
      name: "Cassio",
      email: "cassio@exemplo.com",
      sleepAtMonastery: true,
      edition: EDITION,
    });

    expect(result.paymentError).toBeNull();
    expect(result.charge?.amountCents).toBe(TEST_PAYMENT_CENTS);
    expect(charged).toEqual([100]);
    expect(row("r1").test_payment).toBe(1);
  });

  it("quem não é testador paga o valor da caminhada", async () => {
    await addBypass(DB, { email: "outro@exemplo.com", note: "só a lista", createdBy: "admin" });
    addRegistration("r2", "outro@exemplo.com");

    const result = await chargeRegistration(env(), {
      registrationId: "r2",
      name: "Outro",
      email: "outro@exemplo.com",
      sleepAtMonastery: false,
      edition: EDITION,
    });

    expect(result.charge?.amountCents).toBe(15000);
    expect(charged).toEqual([15000]);
    expect(row("r2").test_payment).toBe(0);
  });

  it("desligar a chave vale para o próximo PIX, e desmarca a inscrição", async () => {
    await addBypass(DB, { email: "cassio@exemplo.com", note: "", createdBy: "admin" });
    await setTestPayment(DB, "cassio@exemplo.com", true);
    addRegistration("r3", "cassio@exemplo.com");
    const input = {
      registrationId: "r3",
      name: "Cassio",
      email: "cassio@exemplo.com",
      sleepAtMonastery: false,
      edition: EDITION,
    };

    await chargeRegistration(env(), input);
    await setTestPayment(DB, "cassio@exemplo.com", false);
    await chargeRegistration(env(), input);

    expect(charged).toEqual([100, 15000]);
    expect(row("r3").test_payment).toBe(0);
  });

  it("testador testa mesmo sem o valor da caminhada configurado", async () => {
    await addBypass(DB, { email: "cassio@exemplo.com", note: "", createdBy: "admin" });
    await setTestPayment(DB, "cassio@exemplo.com", true);
    addRegistration("r4", "cassio@exemplo.com");

    const result = await chargeRegistration(
      { ...env(), REGISTRATION_COST: undefined, REGISTRATION_COST_MONASTERY: undefined },
      { registrationId: "r4", name: "Cassio", email: "cassio@exemplo.com", sleepAtMonastery: false, edition: EDITION }
    );
    expect(result.charge?.amountCents).toBe(100);
  });
});

describe("PIX já gerado quando a chave muda", () => {
  const input = {
    registrationId: "r5",
    name: "Cassio",
    email: "cassio@exemplo.com",
    sleepAtMonastery: false,
    edition: EDITION,
  };
  const reg = () => {
    const r = row("r5");
    return { id: r.id, payment_provider: r.payment_provider, payment_ref: r.payment_ref };
  };

  beforeEach(async () => {
    await addBypass(DB, { email: "cassio@exemplo.com", note: "", createdBy: "admin" });
    await setTestPayment(DB, "cassio@exemplo.com", true);
    addRegistration("r5", "cassio@exemplo.com");
    await chargeRegistration(env(), input);
  });

  it("com a chave igual, o PIX de teste volta", async () => {
    const reused = await chargeToReuse(env(), reg(), "cassio@exemplo.com", true);
    expect(reused?.amountCents).toBe(100);
    expect(deletedRefs).toEqual([]);
  });

  it("desligada, o PIX de R$ 1,00 não volta e é apagado na Woovi", async () => {
    await setTestPayment(DB, "cassio@exemplo.com", false);
    expect(await chargeToReuse(env(), reg(), "cassio@exemplo.com", false)).toBeNull();
    expect(deletedRefs).toEqual([]);

    expect(await chargeToReuse(env(), reg(), "cassio@exemplo.com", true)).toBeNull();
    expect(deletedRefs).toEqual(["tx-1"]);
    // O PIX apagado não volta para nenhuma tela, nem numa segunda tentativa.
    expect(await chargeToReuse(env(), reg(), "cassio@exemplo.com", true)).toBeNull();
    expect(deletedRefs).toEqual(["tx-1"]);
  });

  it("não deu para ler as marcas: o PIX velho continua, nada é apagado", async () => {
    await setTestPayment(DB, "cassio@exemplo.com", false);
    sqlite.exec("ALTER TABLE enrollment_bypass RENAME TO bypass_fora");
    const reused = await chargeToReuse(env(), reg(), "cassio@exemplo.com", true);
    expect(reused?.amountCents).toBe(100);
    expect(deletedRefs).toEqual([]);
  });

  it("sem a chave da Woovi, o PIX velho continua e nenhum outro sai", async () => {
    await setTestPayment(DB, "cassio@exemplo.com", false);
    const reused = await chargeToReuse({ ...env(), WOOVI_APP_ID: undefined }, reg(), "cassio@exemplo.com", true);
    expect(reused?.amountCents).toBe(100);
  });

  it("se a Woovi não apaga (já foi pago), o PIX velho continua e nenhum outro sai", async () => {
    await setTestPayment(DB, "cassio@exemplo.com", false);
    deleteOk = false;
    const reused = await chargeToReuse(env(), reg(), "cassio@exemplo.com", true);
    expect(reused?.amountCents).toBe(100);
  });

  it("lista os PIX de teste em aberto da conta, para apagar ao desligar", async () => {
    expect(await pendingTestCharges(DB, "Cassio@Exemplo.com")).toEqual([{ id: "r5", payment_ref: "tx-1" }]);
    sqlite.prepare("UPDATE registrations SET status = 'PAID' WHERE id = 'r5'").run();
    expect(await pendingTestCharges(DB, "cassio@exemplo.com")).toEqual([]);
  });
});

describe("número da inscrição de teste", () => {
  it("vai para a sequência T- e não gasta o 001 dos peregrinos", async () => {
    addRegistration("teste", "cassio@exemplo.com");
    sqlite.prepare("UPDATE registrations SET test_payment = 1 WHERE id = 'teste'").run();
    addRegistration("real", "maria@exemplo.com");

    expect(await assignRegistrationNumber(DB, "teste", ["PENDING"])).toBe("T-001-2027-Q");
    expect(await assignRegistrationNumber(DB, "real", ["PENDING"])).toBe("001-2027-Q");

    addRegistration("teste2", "cassio@exemplo.com");
    sqlite.prepare("UPDATE registrations SET test_payment = 1 WHERE id = 'teste2'").run();
    expect(await assignRegistrationNumber(DB, "teste2", ["PENDING"])).toBe("T-002-2027-Q");
  });

  it("sem a coluna (048 não aplicada) a numeração segue a de sempre", async () => {
    const semColuna = openSqlite();
    semColuna.exec(BASE);
    semColuna
      .prepare(
        `INSERT INTO registrations (id, email, status, event_year, walk) VALUES ('r', 'a@b.c', 'PENDING', 2027, 'quaresma')`
      )
      .run();
    expect(await assignRegistrationNumber(d1(semColuna), "r", ["PENDING"])).toBe("001-2027-Q");
  });
});

describe("tela", () => {
  it("testador vê a inscrição aberta fora das datas", () => {
    const antes = getRegistrationWindow({
      REGISTRATION_OPEN_AT: "2099-01-05T00:00:00-03:00",
      REGISTRATION_CLOSE_AT: "2099-02-05T23:59:59-03:00",
    });
    expect(antes.isOpen).toBe(false);
    expect(windowForTester(antes)).toMatchObject({ isOpen: true, isClosed: false, isForced: true });

    const depois = getRegistrationWindow({
      REGISTRATION_OPEN_AT: "2000-01-05T00:00:00-03:00",
      REGISTRATION_CLOSE_AT: "2000-02-05T23:59:59-03:00",
    });
    expect(depois.isClosed).toBe(true);
    expect(windowForTester(depois)).toMatchObject({ isOpen: true, isClosed: false });
  });

  it("testador vê R$ 1,00; os outros, o valor da caminhada", () => {
    expect(displayedPrice(15000, true)).toBe(100);
    expect(displayedPrice(null, true)).toBe(100);
    expect(displayedPrice(15000, false)).toBe(15000);
    expect(displayedPrice(null, false)).toBeNull();
  });
});
