/// <reference types="@cloudflare/workers-types" />
import { describe, it, expect, beforeEach, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { d1, openSqlite } from "./helpers/sqliteD1";

// Só a autorização e o envio do e-mail são trocados por dublês: o resto (número,
// token, gravação) roda de verdade sobre SQLite.
const superAdmin = { ok: true };
vi.mock("../../functions/_utils/adminAuth", () => ({
  authorizeSuperAdminRequest: vi.fn(async () =>
    superAdmin.ok
      ? { sub: "admin@exemplo.com" }
      : new Response(JSON.stringify({ error: "forbidden_not_super_admin" }), { status: 403 })
  ),
}));
vi.mock("../../functions/_utils/registrationEmail", () => ({
  enviarEmailDeInscricaoConfirmadaEmSegundoPlano: vi.fn(async () => undefined),
}));

import { onRequestGet, onRequestPost } from "../../functions/api/admin/cortesia";
import { enviarEmailDeInscricaoConfirmadaEmSegundoPlano } from "../../functions/_utils/registrationEmail";

const sendEmail = enviarEmailDeInscricaoConfirmadaEmSegundoPlano as unknown as ReturnType<typeof vi.fn>;

const SCHEMA = `
CREATE TABLE registrations (
  id TEXT PRIMARY KEY, email TEXT NOT NULL, name TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL, payment_provider TEXT, payment_ref TEXT,
  sleep_at_monastery INTEGER NOT NULL DEFAULT 0, phone TEXT NOT NULL DEFAULT '',
  cep TEXT NOT NULL DEFAULT '', address TEXT NOT NULL DEFAULT '', number TEXT NOT NULL DEFAULT '',
  city TEXT NOT NULL DEFAULT '', state TEXT NOT NULL DEFAULT '', is_staff INTEGER NOT NULL DEFAULT 0,
  registration_number TEXT, event_year INTEGER NOT NULL DEFAULT 2026, walk TEXT NOT NULL DEFAULT 'agosto',
  checkin_token TEXT, checked_in_at TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')), paid_at TEXT
);
CREATE UNIQUE INDEX idx_registration_number ON registrations(registration_number);
`;

let sqlite: any;
let env: any;

function post(body: unknown) {
  const request = new Request("https://caminhodoperdao.com.br/api/admin/cortesia", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: "Bearer x" },
    body: JSON.stringify(body),
  });
  return onRequestPost({ request, env, waitUntil: () => undefined } as any);
}

beforeEach(() => {
  sqlite = openSqlite();
  sqlite.exec(SCHEMA);
  sqlite.exec(readFileSync(join(__dirname, "../../migrations/047_confirmation_email.sql"), "utf8"));
  env = { DB: d1(sqlite), EVENT_YEAR: "2027", EVENT_WALK: "quaresma", MAX_REGISTRATIONS: "130" };
  superAdmin.ok = true;
  sendEmail.mockClear();
});

describe("cortesia criada no admin", () => {
  it("cria peregrino de cortesia já pago, com número C- e QR, e manda o e-mail", async () => {
    const res = await post({ name: "  Frei   Antônio ", email: "Frei@Exemplo.com", equipe: false });
    expect(res.status).toBe(201);
    const data = await res.json();
    expect(data.registrationNumber).toBe("C-001-2027-Q");
    expect(data.checkinToken).toMatch(/^[0-9a-f]{32}$/);
    expect(data.emailQueued).toBe(true);

    const row = sqlite.prepare("SELECT * FROM registrations WHERE id = ?").get(data.id);
    expect(row).toMatchObject({
      name: "Frei Antônio",
      email: "frei@exemplo.com",
      status: "PAID",
      payment_provider: "cortesia",
      is_staff: 0,
      event_year: 2027,
      walk: "quaresma",
      checkin_token: data.checkinToken,
    });
    expect(sendEmail).toHaveBeenCalledTimes(1);
    expect(sendEmail.mock.calls[0][2]).toBe(data.id);
    expect(data.capacity).toMatchObject({ pilgrims: 1, staff: 0 });
  });

  it("equipe entra no balde da equipe, com número S-", async () => {
    const res = await post({ name: "Maria da Equipe", equipe: true });
    const data = await res.json();
    expect(data.registrationNumber).toBe("S-001-2027-Q");
    expect(data.capacity).toMatchObject({ pilgrims: 0, staff: 1 });
    expect(sqlite.prepare("SELECT is_staff FROM registrations").get().is_staff).toBe(1);
  });

  it("sem e-mail: cria e não tenta mandar e-mail", async () => {
    const res = await post({ name: "Sem Email" });
    expect(res.status).toBe(201);
    expect((await res.json()).emailQueued).toBe(false);
    expect(sendEmail).not.toHaveBeenCalled();
  });

  it("avisa quando o e-mail já tem inscrição ativa nesta caminhada", async () => {
    sqlite.exec(`INSERT INTO registrations (id, email, name, status, event_year, walk)
                 VALUES ('ja', 'frei@exemplo.com', 'Frei', 'PAID', 2027, 'quaresma')`);
    const data = await (await post({ name: "Frei Antônio", email: "FREI@exemplo.com" })).json();
    expect(data.sameEmailActive).toBe(1);
  });

  it("números seguidos não se repetem", async () => {
    await post({ name: "Primeira Pessoa" });
    const second = await (await post({ name: "Segunda Pessoa" })).json();
    expect(second.registrationNumber).toBe("C-002-2027-Q");
  });

  it("recusa nome curto, e-mail e telefone inválidos", async () => {
    expect((await post({ name: "Al" })).status).toBe(400);
    expect((await post({ name: "Alguém Válido", email: "sem-arroba" })).status).toBe(400);
    expect((await post({ name: "Alguém Válido", phone: "123" })).status).toBe(400);
    expect(sqlite.prepare("SELECT COUNT(*) AS n FROM registrations").get().n).toBe(0);
  });

  it("só o admin geral cria e lista", async () => {
    superAdmin.ok = false;
    expect((await post({ name: "Alguém Válido" })).status).toBe(403);
    const list = await onRequestGet({ request: new Request("https://x/api/admin/cortesia"), env } as any);
    expect(list.status).toBe(403);
  });

  it("lista as cortesias da caminhada em andamento, com o token do QR", async () => {
    await post({ name: "Frei Antônio", email: "frei@exemplo.com" });
    sqlite.exec(`INSERT INTO registrations (id, email, name, status, payment_provider, event_year, walk)
                 VALUES ('outra', 'x@x.com', 'Agosto', 'PAID', 'cortesia', 2027, 'agosto')`);
    const res = await onRequestGet({ request: new Request("https://x/api/admin/cortesia"), env } as any);
    const data = await res.json();
    expect(data.cortesias).toHaveLength(1);
    expect(data.cortesias[0]).toMatchObject({ name: "Frei Antônio", is_staff: 0 });
    expect(data.cortesias[0].checkin_token).toMatch(/^[0-9a-f]{32}$/);
  });
});
