/// <reference types="@cloudflare/workers-types" />
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { d1, openSqlite } from "./helpers/sqliteD1";

const auth = { isSuperAdmin: true };
vi.mock("../../functions/_utils/adminAuth", () => ({
  authorizeAdminRequest: vi.fn(async () => ({ sub: "admin@exemplo.com" })),
  authorizeSuperAdminRequest: vi.fn(async () =>
    auth.isSuperAdmin
      ? { sub: "admin@exemplo.com" }
      : new Response(JSON.stringify({ error: "forbidden_not_super_admin" }), { status: 403 })
  ),
  generateTempPassword: vi.fn(),
  getAdminByEmail: vi.fn(async () => ({ email: "x" })),
  hashPassword: vi.fn(),
}));
vi.mock("../../functions/_utils/registrationEmail", () => ({
  enviarEmailDeInscricaoConfirmadaEmSegundoPlano: vi.fn(async () => undefined),
}));
vi.mock("../../functions/_utils/woovi", async original => ({
  ...(await original<object>()),
  deleteWooviCharge: vi.fn(async () => ({ deleted: true, status: 200 })),
}));

import { onRequestGet as listAccounts, onRequestPost as setRole } from "../../functions/api/admin/accounts";
import { onRequestGet as readMine, onRequestPost as enroll } from "../../functions/api/me/registration";
import { onRequestPost as cancelMine } from "../../functions/api/me/registration/cancel";
import { onRequestPost as pay } from "../../functions/api/me/registration/payment";
import { blockedRegistration } from "../../functions/_utils/transferRules";
import { deleteWooviCharge } from "../../functions/_utils/woovi";
import { enviarEmailDeInscricaoConfirmadaEmSegundoPlano as sendEmail } from "../../functions/_utils/registrationEmail";
import { createUserJwt } from "../../functions/_utils/userAuth";

/** Staff pelo login normal (28/12/2026): papel na conta, inscrição gratuita. */

const SECRET = "segredo-de-teste";
const SCHEMA = `
CREATE TABLE users (
  id TEXT PRIMARY KEY, email TEXT, name TEXT, phone TEXT, cpf_encrypted TEXT, gender TEXT,
  date_of_birth TEXT, cep TEXT, address TEXT, number TEXT, complement TEXT, city TEXT, state TEXT,
  emergency_contact_name TEXT, emergency_contact_phone TEXT, has_allergy_medication INTEGER DEFAULT 0,
  allergy_medication_details TEXT, has_dietary_restriction INTEGER DEFAULT 0,
  dietary_restriction_details TEXT, refund_pix_key TEXT, refund_pix_type TEXT,
  years_declared_at INTEGER, profile_prompted_at INTEGER, is_staff INTEGER NOT NULL DEFAULT 0,
  is_admin INTEGER NOT NULL DEFAULT 0, photo_updated_at INTEGER, email_confirmed_at INTEGER,
  role_updated_at INTEGER, role_updated_by TEXT, created_at INTEGER, updated_at INTEGER
);
CREATE TABLE registrations (
  id TEXT PRIMARY KEY, email TEXT NOT NULL, name TEXT NOT NULL DEFAULT '', status TEXT NOT NULL,
  payment_provider TEXT, payment_ref TEXT, sleep_at_monastery INTEGER NOT NULL DEFAULT 0,
  companion_name TEXT, phone TEXT, cep TEXT, address TEXT, number TEXT, complement TEXT, city TEXT,
  state TEXT, cpf_encrypted TEXT, date_of_birth TEXT, terms_accepted_at TEXT,
  emergency_contact_name TEXT, emergency_contact_phone TEXT, has_allergy_medication INTEGER DEFAULT 0,
  allergy_medication_details TEXT, has_dietary_restriction INTEGER DEFAULT 0,
  dietary_restriction_details TEXT, is_staff INTEGER NOT NULL DEFAULT 0, gender TEXT,
  checkin_token TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')), paid_at TEXT,
  event_year INTEGER, walk TEXT, user_id TEXT, registration_number TEXT UNIQUE, invite_code TEXT,
  registered_by_user_id TEXT, dependent_id TEXT, checked_in_at TEXT, test_payment INTEGER DEFAULT 0,
  UNIQUE (cpf_encrypted, event_year, walk)
);
CREATE TABLE registration_transfers (id TEXT, registration_id TEXT, status TEXT, transfer_code TEXT);
CREATE TABLE payments (correlation_id TEXT, provider_charge_id TEXT, status TEXT, amount_cents INTEGER,
  expires_at INTEGER, updated_at INTEGER, created_at INTEGER);
CREATE TABLE feature_flags (key TEXT, enabled INTEGER, updated_at INTEGER, updated_by TEXT);
CREATE TABLE enrollment_bypass (email TEXT);
CREATE TABLE hosting_offers ( id, user_id, event_year, walk, city, spots, gender_preference, offers_meal, offers_shower, offers_transport, address, contact_phone, notes, status, created_at, updated_at );
CREATE TABLE app_settings (key TEXT, value TEXT);
CREATE TABLE refund_requests (id TEXT, type TEXT, source_id TEXT, name TEXT, phone TEXT, email TEXT,
  amount_cents INTEGER, pix_key TEXT, status TEXT, created_at INTEGER, updated_at INTEGER);
`;

let sqlite: any;
let env: any;

beforeEach(() => {
  vi.clearAllMocks();
  auth.isSuperAdmin = true;
  sqlite = openSqlite();
  sqlite.exec(SCHEMA);
  env = {
    DB: d1(sqlite),
    USER_JWT_SECRET: SECRET,
    EVENT_YEAR: "2027",
    EVENT_WALK: "quaresma",
    WOOVI_APP_ID: "app",
    MAX_REGISTRATIONS: "0", // Lotado para peregrino: staff entra mesmo assim.
    MAX_REGISTRATIONS_SLEEP: "0",
    MAX_REGISTRATIONS_STAFF: "2",
    REGISTRATION_OPEN_AT: "2099-01-01T00:00:00-03:00",
  };
  vi.useFakeTimers({ now: new Date("2026-12-28T12:00:00Z"), toFake: ["Date"] });
  addUser("ana");
});

afterEach(() => vi.useRealTimers());

function addUser(id: string, isStaff = 0) {
  sqlite
    .prepare(
      `INSERT INTO users (id, email, name, phone, cpf_encrypted, date_of_birth, cep, address, number,
         city, state, is_staff, email_confirmed_at)
       VALUES (?, ?, ?, '16999990000', ?, '1990-01-01', '14400000', 'Rua A', '1', 'Ribeirão Preto', 'SP', ?, 1)`
    )
    .run(id, `${id}@exemplo.com`, id, `cpf-${id}`, isStaff);
}

function addRegistration(over: Record<string, unknown> = {}) {
  const r: Record<string, unknown> = {
    id: "r1", email: "ana@exemplo.com", name: "ana", status: "PENDING", payment_provider: "woovi",
    payment_ref: "pix-1", cpf_encrypted: "cpf-ana", event_year: 2027, walk: "quaresma", user_id: "ana",
    ...over,
  };
  const keys = Object.keys(r);
  sqlite
    .prepare(`INSERT INTO registrations (${keys.join(",")}) VALUES (${keys.map(() => "?").join(",")})`)
    .run(...Object.values(r));
}

const reg = (id = "r1") => sqlite.prepare("SELECT * FROM registrations WHERE id = ?").get(id);

async function call(handler: any, method: string, body?: unknown, userId = "ana") {
  const token = await createUserJwt(
    { sub: userId, email: `${userId}@exemplo.com`, role: "peregrino" }, SECRET, 3600
  );
  const res: Response = await handler({
    request: new Request("https://x/api", {
      method,
      headers: { Authorization: `Bearer ${token}` },
      body: body ? JSON.stringify(body) : undefined,
    }),
    env,
    waitUntil: () => undefined,
  });
  return { status: res.status, body: (await res.json()) as any };
}

const mark = (isStaff: boolean) => call(setRole, "POST", { userId: "ana", isStaff, isAdmin: false });

describe("marcar a conta como staff", () => {
  it("só o admin geral consegue", async () => {
    auth.isSuperAdmin = false;
    expect((await mark(true)).status).toBe(403);
    expect(sqlite.prepare("SELECT is_staff FROM users").get().is_staff).toBe(0);
  });

  it("sem inscrição, só muda o papel", async () => {
    expect((await mark(true)).body).toMatchObject({ isStaff: true, registrationChange: "none" });
  });

  it("inscrição pendente vira gratuita e o PIX sai do ar", async () => {
    addRegistration();
    expect((await mark(true)).body.registrationChange).toBe("confirmed_free");
    expect(deleteWooviCharge).toHaveBeenCalledWith("app", "pix-1");
    expect(reg()).toMatchObject({
      status: "PAID", is_staff: 1, payment_provider: "cortesia", payment_ref: null,
      registration_number: "S-001-2027-Q",
    });
    expect(sendEmail).toHaveBeenCalledTimes(1);
  });

  it("PIX que não pôde ser apagado deixa a inscrição intacta", async () => {
    vi.mocked(deleteWooviCharge).mockResolvedValueOnce({ deleted: false, status: 400 });
    addRegistration();
    expect((await mark(true)).body.registrationChange).toBe("payment_in_progress");
    expect(reg()).toMatchObject({ status: "PENDING", is_staff: 0, payment_ref: "pix-1" });
  });

  it("inscrição paga guarda número e pagamento; desmarcar devolve", async () => {
    addRegistration({ status: "PAID", registration_number: "001-2027-Q" });
    expect((await mark(true)).body.registrationChange).toBe("converted_paid");
    expect(reg()).toMatchObject({ is_staff: 1, payment_ref: "pix-1", registration_number: "001-2027-Q" });
    expect((await mark(false)).body.registrationChange).toBe("restored_paid");
    expect(reg()).toMatchObject({ is_staff: 0, status: "PAID" });
  });

  it("transferência aberta trava a troca da inscrição", async () => {
    addRegistration({ status: "PAID" });
    sqlite.exec("INSERT INTO registration_transfers VALUES ('t1','r1','LIBERADA','ABC')");
    expect((await mark(true)).body.registrationChange).toBe("transfer_in_progress");
    expect(reg().is_staff).toBe(0);
  });

  it("não mexe em inscrição de outra caminhada", async () => {
    addRegistration({ walk: "agosto" });
    expect((await mark(true)).body.registrationChange).toBe("none");
    expect(reg().status).toBe("PENDING");
  });

  it("a lista mostra a inscrição da edição em andamento", async () => {
    addRegistration();
    const { body } = await call(listAccounts, "GET");
    expect(body.accounts).toHaveLength(1);
    expect(body.accounts[0]).toMatchObject({ id: "ana", registration_status: "PENDING", registration_is_staff: 0 });
  });
});

describe("inscrição de quem é staff, pelo login normal", () => {
  const form = { acceptsTerms: true };

  it("peregrino comum continua barrado antes da data", async () => {
    expect((await call(enroll, "POST", form)).body.error).toBe("registration_not_open");
  });

  it("dizer no corpo que é staff não adianta", async () => {
    const res = await call(enroll, "POST", { ...form, isStaff: true, is_staff: 1 });
    expect(res.body.error).toBe("registration_not_open");
  });

  it("entra de graça, antes da data e com as vagas de peregrino lotadas", async () => {
    await mark(true);
    const { status, body } = await call(enroll, "POST", form);
    expect(status).toBe(201);
    expect(body).toMatchObject({ status: "PAID", paymentPending: false, payment: null });
    expect(reg(body.id)).toMatchObject({ is_staff: 1, status: "PAID", user_id: "ana", registration_number: "S-001-2027-Q" });

    const mine = (await call(readMine, "GET")).body;
    expect(mine).toMatchObject({ isStaff: true, isOpen: true, needsInviteCode: false, capacity: { taken: 0 } });
    expect(mine.registration).toMatchObject({ isStaff: true, status: "PAID" });
    expect(mine.registration.checkinToken).toBeTruthy();
  });

  it("ainda exige o termo e respeita o limite da equipe", async () => {
    await mark(true);
    expect((await call(enroll, "POST", {})).body.error).toBe("terms_not_accepted");
    env.MAX_REGISTRATIONS_STAFF = "0";
    expect((await call(enroll, "POST", form)).body.error).toBe("staff_full");
  });

  it("depois do dia da caminhada não se inscreve mais", async () => {
    await mark(true);
    vi.setSystemTime(new Date("2027-06-01T12:00:00Z"));
    expect((await call(enroll, "POST", form)).body.error).toBe("registration_closed");
  });

  it("cancelar a gratuita não abre pedido de devolução", async () => {
    await mark(true);
    await call(enroll, "POST", form);
    expect((await call(cancelMine, "POST")).body).toEqual({ canceled: true, refundRequested: false });
    expect(sqlite.prepare("SELECT COUNT(*) n FROM refund_requests").get().n).toBe(0);
  });

  it("tirar o papel cancela a gratuita, e a volta é como peregrino, sem número S-", async () => {
    await mark(true);
    const { body } = await call(enroll, "POST", form);
    expect((await mark(false)).body.registrationChange).toBe("canceled_free");
    expect(reg(body.id).status).toBe("CANCELED");

    env.REGISTRATION_OPEN_AT = "2020-01-01T00:00:00-03:00";
    env.MAX_REGISTRATIONS = "130";
    sqlite.exec("INSERT INTO feature_flags (key, enabled) SELECT 'enrollment_enabled', 1");
    const again = await call(enroll, "POST", form);
    expect(again.body).toMatchObject({ status: "PENDING", reactivated: true });
    expect(reg(body.id)).toMatchObject({ is_staff: 0, status: "PENDING", registration_number: null });
  });

  it("pedir pagamento sendo staff confirma em vez de cobrar", async () => {
    addRegistration({ payment_provider: "", payment_ref: "" });
    sqlite.exec("UPDATE users SET is_staff = 1");
    expect((await call(pay, "POST")).body.error).toBe("already_paid");
    expect(reg()).toMatchObject({ status: "PAID", is_staff: 1 });
  });

  it("vaga de staff não pode ser transferida", async () => {
    addRegistration({ status: "PAID", is_staff: 1 });
    expect(await blockedRegistration(env.DB, "r1")).toBe("staff_registration");
  });
});
