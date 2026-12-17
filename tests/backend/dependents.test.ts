/// <reference types="@cloudflare/workers-types" />
import { describe, it, expect, beforeEach } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { d1, openSqlite } from "./helpers/sqliteD1";
import {
  DependentRow,
  isMinor,
  listDependentRegistrations,
  reserveDependentRegistration,
  resolvePerson,
  syncActiveRegistration,
  validateDependentInput,
} from "../../functions/_utils/dependents";
import type { UserProfileRow } from "../../functions/_utils/userProfile";

const EDITION = { year: 2027, walk: "quaresma" as const };

// O essencial de `registrations` antes da 046 (schema.sql + colunas das
// migrations seguintes que a regra lê), e então a 046 de verdade por cima.
const BASE = `
CREATE TABLE registrations (
  id TEXT PRIMARY KEY, email TEXT NOT NULL, name TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL CHECK (status IN ('PENDING','PAID','CANCELED')),
  payment_provider TEXT, payment_ref TEXT, sleep_at_monastery INTEGER NOT NULL DEFAULT 0,
  companion_name TEXT, phone TEXT NOT NULL DEFAULT '', cep TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '', number TEXT NOT NULL DEFAULT '', complement TEXT,
  city TEXT NOT NULL DEFAULT '', state TEXT NOT NULL DEFAULT '', cpf_encrypted TEXT,
  date_of_birth TEXT, terms_accepted_at TEXT, emergency_contact_name TEXT,
  emergency_contact_phone TEXT, has_allergy_medication INTEGER NOT NULL DEFAULT 0,
  allergy_medication_details TEXT, has_dietary_restriction INTEGER NOT NULL DEFAULT 0,
  dietary_restriction_details TEXT, is_staff INTEGER NOT NULL DEFAULT 0, gender TEXT,
  checkin_token TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')), paid_at TEXT,
  event_year INTEGER NOT NULL DEFAULT 2026, walk TEXT NOT NULL DEFAULT 'agosto',
  user_id TEXT, registration_number TEXT, invite_code TEXT,
  late_payment_ref TEXT, late_payment_at TEXT, late_payment_resolved_at TEXT,
  group_invited_at TEXT, monastery_info_sent_at TEXT, monastery_upgrade_ref TEXT,
  checked_in_at TEXT, checked_in_by TEXT
);
CREATE TABLE registration_transfers (
  id TEXT PRIMARY KEY, registration_id TEXT NOT NULL, status TEXT NOT NULL,
  transfer_code TEXT
);
CREATE UNIQUE INDEX idx_registrations_cpf_encrypted
  ON registrations (cpf_encrypted, event_year, walk) WHERE cpf_encrypted IS NOT NULL;
`;

const OWNER: UserProfileRow = {
  name: "Maria Titular",
  phone: "16999990000",
  cpf_encrypted: "enc-owner",
  gender: "feminino",
  date_of_birth: "1985-01-01",
  cep: "14400000",
  address: "Rua A",
  number: "10",
  complement: null,
  city: "Franca",
  state: "SP",
  emergency_contact_name: null,
  emergency_contact_phone: null,
  has_allergy_medication: 0,
  allergy_medication_details: null,
  has_dietary_restriction: 0,
  dietary_restriction_details: null,
  refund_pix_key: null,
  refund_pix_type: null,
  years_declared_at: null,
  profile_prompted_at: null,
  is_staff: 0,
  is_admin: 0,
  photo_updated_at: null,
};

function dependent(over: Partial<DependentRow> = {}): DependentRow {
  return {
    id: "dep-1",
    owner_user_id: "owner",
    name: "Ana Avó",
    cpf_encrypted: "enc-ana",
    date_of_birth: "1945-05-05",
    gender: "feminino",
    phone: null,
    same_address_as_owner: 1,
    cep: null,
    address: null,
    number: null,
    complement: null,
    city: null,
    state: null,
    emergency_contact_name: null,
    emergency_contact_phone: null,
    has_allergy_medication: 1,
    allergy_medication_details: "Losartana",
    has_dietary_restriction: 0,
    dietary_restriction_details: null,
    consent_declared_at: 1,
    created_at: 1,
    updated_at: 1,
    ...over,
  };
}

let sqlite: any;
let DB: D1Database;

beforeEach(() => {
  sqlite = openSqlite();
  sqlite.exec(BASE);
  sqlite.exec(readFileSync(join(__dirname, "../../migrations/046_dependents.sql"), "utf8"));
  DB = d1(sqlite);
});

function reserve(dep = dependent(), over: Record<string, unknown> = {}) {
  return reserveDependentRegistration(DB, {
    ownerId: "owner",
    ownerEmail: "Maria@Email.com",
    owner: OWNER,
    dependent: dep,
    edition: EDITION,
    wantsSleep: false,
    maxNonStaff: 130,
    maxSleep: 0,
    nowIso: "2027-01-05T10:00:00.000Z",
    ...over,
  });
}

const row = (id: string) => sqlite.prepare("SELECT * FROM registrations WHERE id = ?").get(id);

describe("validateDependentInput", () => {
  const base = { name: "Ana Avó", dateOfBirth: "1945-05-05" };

  it("pede nome completo e data de nascimento real, no passado", () => {
    expect(validateDependentInput({ ...base, name: "Ana" })).toEqual({ ok: false, error: "invalid_dependent_name" });
    expect(validateDependentInput({ ...base, dateOfBirth: "1945-02-30" })).toEqual({
      ok: false,
      error: "invalid_date_of_birth",
    });
    expect(validateDependentInput({ ...base, dateOfBirth: "2999-01-01" })).toEqual({
      ok: false,
      error: "invalid_date_of_birth",
    });
  });

  it("aceita sem telefone e sem contato de emergência (usa os do titular)", () => {
    const result = validateDependentInput(base);
    expect(result.ok).toBe(true);
  });

  it("recusa contato de emergência com o número da própria pessoa", () => {
    expect(
      validateDependentInput({ ...base, phone: "16988887777", emergencyContactName: "Zé", emergencyContactPhone: "16988887777" })
    ).toEqual({ ok: false, error: "emergency_phone_is_own" });
  });

  it("com 'mora comigo' não guarda endereço velho; sem ele, exige endereço", () => {
    const same = validateDependentInput({ ...base, sameAddressAsOwner: true, address: "Rua velha", cep: "14400000" });
    expect(same.ok && same.value.address).toBe("");
    expect(validateDependentInput({ ...base, sameAddressAsOwner: false, cep: "123" })).toEqual({
      ok: false,
      error: "invalid_cep",
    });
  });

  it("detalhe de alergia some sem o 'sim'", () => {
    const result = validateDependentInput({ ...base, hasAllergyMedication: false, allergyMedicationDetails: "x" });
    expect(result.ok && result.value.allergyMedicationDetails).toBe("");
  });
});

describe("isMinor", () => {
  it("conta a idade em anos completos", () => {
    const at = new Date(Date.UTC(2027, 2, 6));
    expect(isMinor("2009-03-07", at)).toBe(true);
    expect(isMinor("2009-03-06", at)).toBe(false);
  });
});

describe("resolvePerson", () => {
  it("usa telefone, endereço e contato de emergência do titular quando o dependente não tem", () => {
    const result = resolvePerson(dependent(), OWNER);
    expect(result).toMatchObject({
      ok: true,
      value: {
        phone: "16999990000",
        city: "Franca",
        emergencyContactName: "Maria Titular",
        emergencyContactPhone: "16999990000",
        gender: "FEMININO",
      },
    });
  });

  it("avisa quando o titular não tem endereço para o 'mora comigo'", () => {
    expect(resolvePerson(dependent(), { ...OWNER, address: null })).toEqual({
      ok: false,
      error: "owner_address_missing",
    });
  });
});

describe("reserveDependentRegistration", () => {
  it("cria a inscrição PENDENTE do dependente, sem user_id, com quem inscreveu", async () => {
    const result = await reserve();
    expect(result.ok).toBe(true);
    const saved = row((result as any).registrationId);
    expect(saved).toMatchObject({
      status: "PENDING",
      user_id: null,
      registered_by_user_id: "owner",
      dependent_id: "dep-1",
      email: "maria@email.com",
      name: "Ana Avó",
      cpf_encrypted: "enc-ana",
      allergy_medication_details: "Losartana",
      event_year: 2027,
      walk: "quaresma",
    });
  });

  it("1 CPF por caminhada: a segunda vez é 'já inscrita por você'", async () => {
    await reserve();
    expect(await reserve()).toEqual({ ok: false, error: "already_registered" });
  });

  it("CPF já inscrito por outra conta (ou pela própria pessoa) é barrado", async () => {
    sqlite.exec(`INSERT INTO registrations (id, email, status, cpf_encrypted, event_year, walk, user_id)
                 VALUES ('own', 'ana@x.com', 'PAID', 'enc-ana', 2027, 'quaresma', 'ana-account')`);
    expect(await reserve()).toEqual({ ok: false, error: "cpf_already_registered" });
  });

  it("a mesma pessoa pode ser inscrita em outra caminhada", async () => {
    sqlite.exec(`INSERT INTO registrations (id, email, status, cpf_encrypted, event_year, walk, user_id)
                 VALUES ('own', 'ana@x.com', 'PAID', 'enc-ana', 2027, 'agosto', 'ana-account')`);
    expect((await reserve()).ok).toBe(true);
  });

  it("reativa a cancelada do mesmo CPF: sai da conta antiga, perde PIX e QR velhos", async () => {
    sqlite.exec(`INSERT INTO registrations (id, email, status, cpf_encrypted, event_year, walk, user_id,
                   payment_provider, payment_ref, checkin_token, registration_number, created_at,
                   is_staff, group_invited_at, monastery_info_sent_at)
                 VALUES ('old', 'ana@x.com', 'CANCELED', 'enc-ana', 2027, 'quaresma', 'ana-account',
                   'woovi', 'pix-velho', 'tok', '007-2027-Q', '2020-01-01 00:00:00',
                   1, '2027-01-02', '2027-01-03')`);
    sqlite.exec(`INSERT INTO registration_transfers (id, registration_id, status, transfer_code)
                 VALUES ('t1', 'old', 'LIBERADA', 'ABCD2345')`);
    const result = await reserve();
    expect(result).toMatchObject({ ok: true, registrationId: "old", reactivated: true });
    expect(row("old")).toMatchObject({
      status: "PENDING",
      user_id: null,
      registered_by_user_id: "owner",
      dependent_id: "dep-1",
      payment_ref: "",
      checkin_token: null,
      email: "maria@email.com",
      registration_number: "007-2027-Q",
      is_staff: 0,
      group_invited_at: null,
      monastery_info_sent_at: null,
    });
    // created_at recomeça: senão expirePending cancelaria a vaga se o PIX falhar.
    expect(String((row("old") as { created_at: string }).created_at) > "2020-01-02").toBe(true);
    expect(
      sqlite.prepare("SELECT status, transfer_code FROM registration_transfers WHERE id = 't1'").get()
    ).toEqual({ status: "CANCELADA", transfer_code: null });
  });

  it("não reativa cancelada com pagamento em conferência manual", async () => {
    sqlite.exec(`INSERT INTO registrations (id, email, status, cpf_encrypted, event_year, walk, late_payment_at)
                 VALUES ('old', 'ana@x.com', 'CANCELED', 'enc-ana', 2027, 'quaresma', '2027-01-04')`);
    expect(await reserve()).toEqual({ ok: false, error: "late_payment_in_review" });
  });

  it("respeita o teto de vagas e o pernoite", async () => {
    sqlite.exec(`INSERT INTO registrations (id, email, status, cpf_encrypted, event_year, walk)
                 VALUES ('x', 'x@x.com', 'PENDING', 'enc-x', 2027, 'quaresma')`);
    expect(await reserve(dependent(), { maxNonStaff: 1 })).toEqual({ ok: false, error: "sold_out" });
    expect(await reserve(dependent(), { wantsSleep: true, maxSleep: 0 })).toEqual({
      ok: false,
      error: "monastery_not_offered",
    });
  });

  it("o titular não se inscreve como dependente de si mesmo", async () => {
    expect(await reserve(dependent({ cpf_encrypted: "enc-owner" }))).toEqual({
      ok: false,
      error: "dependent_is_owner",
    });
  });

  it("a lista do titular só tem as inscrições dos dependentes dele", async () => {
    sqlite.exec(`INSERT INTO registrations (id, email, status, cpf_encrypted, event_year, walk, user_id)
                 VALUES ('mine', 'maria@email.com', 'PAID', 'enc-owner', 2027, 'quaresma', 'owner')`);
    await reserve();
    const map = await listDependentRegistrations(DB, "owner", EDITION);
    expect([...map.keys()]).toEqual(["dep-1"]);
  });

  it("editar o dependente atualiza só a inscrição ativa dele", async () => {
    const result = (await reserve()) as any;
    const resolved = resolvePerson(dependent({ phone: "16911112222" }), OWNER);
    if (!resolved.ok) throw new Error("resolve");
    await syncActiveRegistration(DB, "owner", "dep-1", resolved.value, EDITION);
    expect(row(result.registrationId).phone).toBe("16911112222");

    sqlite.exec(`UPDATE registrations SET status = 'CANCELED' WHERE id = '${result.registrationId}'`);
    const again = resolvePerson(dependent({ phone: "16933334444" }), OWNER);
    if (!again.ok) throw new Error("resolve");
    await syncActiveRegistration(DB, "owner", "dep-1", again.value, EDITION);
    expect(row(result.registrationId).phone).toBe("16911112222");
  });
});
