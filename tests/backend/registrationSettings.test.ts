/// <reference types="@cloudflare/workers-types" />
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { d1, openSqlite } from "./helpers/sqliteD1";
import {
  applyRegistrationSettings,
  buildOverlay,
  clearSettingsCache,
  readStoredSettings,
  saveCurrentEdition,
  saveWalkSettings,
  validateWalkSettings,
  getPaymentDeadlineHours,
  saveGeneralSettings,
  validateGeneralSettings,
} from "../../functions/_utils/registrationSettings";
import { walkDayEndsAt } from "../../functions/_utils/walkDay";
import { expirePending } from "../../functions/_utils/registrations";
import { precoUnitarioCentavos, diasDeDownload } from "../../functions/_utils/photoOrders";
import { getRegistrationWindow } from "../../functions/_utils/registrationWindow";
import { getCapacityLimits } from "../../functions/_utils/capacity";
import { getCurrentEdition } from "../../functions/_utils/eventYear";
import { registrationPriceCents } from "../../functions/_utils/checkout";

/**
 * Inscrições configuradas pelo admin (migration 045): o banco passa por cima
 * das envs, e sem nada no banco o site faz o de antes.
 */

const MIGRATION = readFileSync(
  join(__dirname, "../../migrations/045_registration_settings.sql"),
  "utf8"
);

const ENV_QUARESMA = {
  EVENT_YEAR: "2027",
  EVENT_WALK: "quaresma",
  REGISTRATION_OPEN_AT: "2027-01-05T00:00:00-03:00",
  REGISTRATION_CLOSE_AT: "2027-02-05T23:59:59-03:00",
  REGISTRATION_COST: "100",
  MAX_REGISTRATIONS: "130",
  MAX_REGISTRATIONS_SLEEP: "0",
};

function freshDb() {
  const sqlite = openSqlite();
  sqlite.exec(MIGRATION);
  return d1(sqlite);
}

const quaresmaInput = {
  year: 2027,
  walk: "quaresma",
  opensAt: "2027-01-10T08:00:00-03:00",
  closesAt: "2027-02-10T23:59:00-03:00",
  costCents: 8000,
  monasteryCostCents: null,
  maxRegistrations: 150,
  maxRegistrationsSleep: 0,
};

const agostoInput = {
  year: 2027,
  walk: "agosto",
  opensAt: "2027-06-01T00:00:00-03:00",
  closesAt: "2027-07-20T23:59:00-03:00",
  costCents: 12000,
  monasteryCostCents: 15000,
  maxRegistrations: 500,
  maxRegistrationsSleep: 80,
};

function valid(body: Record<string, unknown>) {
  const result = validateWalkSettings(body);
  if (!result.ok) throw new Error(result.error);
  return result.value;
}

describe("validação do que o admin manda", () => {
  it("aceita a configuração completa e recusa o que não fecha", () => {
    expect(validateWalkSettings(quaresmaInput)).toMatchObject({ ok: true });
    expect(validateWalkSettings({ ...quaresmaInput, walk: "pascoa" })).toEqual({
      ok: false,
      error: "invalid_walk",
    });
    expect(validateWalkSettings({ ...quaresmaInput, opensAt: "2027-01-10T08:00" })).toEqual({
      ok: false,
      error: "invalid_opens_at",
    });
    expect(
      validateWalkSettings({ ...quaresmaInput, closesAt: "2027-01-09T08:00:00-03:00" })
    ).toEqual({ ok: false, error: "closes_before_opens" });
    expect(validateWalkSettings({ ...quaresmaInput, costCents: 0 })).toEqual({
      ok: false,
      error: "invalid_cost",
    });
    expect(validateWalkSettings({ ...quaresmaInput, costCents: 80.5 })).toEqual({
      ok: false,
      error: "invalid_cost",
    });
    expect(validateWalkSettings({ ...quaresmaInput, maxRegistrations: -1 })).toEqual({
      ok: false,
      error: "invalid_max_registrations",
    });
    expect(validateWalkSettings({ ...quaresmaInput, closesAt: null })).toEqual({
      ok: false,
      error: "registration_dates_incomplete",
    });
    expect(validateWalkSettings({ ...quaresmaInput, eventDate: "2027-02-30" })).toEqual({
      ok: false,
      error: "invalid_event_date",
    });
    expect(
      validateWalkSettings({ ...agostoInput, arrivalDate: "2027-08-02", eventDate: "2027-08-01" })
    ).toEqual({ ok: false, error: "arrival_after_event" });
  });

  it("texto só com espaços ou linhas vazias é campo vazio, não erro", () => {
    expect(
      validateWalkSettings({ ...quaresmaInput, details: " \n \n", editionLabel: " " })
    ).toMatchObject({ ok: true, value: { details: null, editionLabel: null } });
  });

  it("textos do cartão e do cronograma: nome numa linha, linhas limpas, e salvam", async () => {
    const result = validateWalkSettings({
      ...agostoInput,
      cardName: "  Caminho\n do Perdão ",
      cardMotto: "Paz e bem",
      scheduleRoute: "Km 12: parada\n\nRetorno 16h",
      scheduleClosing: "A PAZ A TODOS.",
    });
    expect(result).toMatchObject({
      ok: true,
      value: { cardName: "Caminho do Perdão", scheduleRoute: "Km 12: parada\nRetorno 16h" },
    });
    const DB = freshDb();
    await saveWalkSettings(DB, valid({ ...agostoInput, cardMotto: "Paz e bem" }), "a@x");
    const stored = await readStoredSettings(DB);
    expect(stored.walks.find(r => r.walk === "agosto")).toMatchObject({
      card_motto: "Paz e bem",
      card_name: null,
    });
    expect(validateWalkSettings({ ...agostoInput, cardName: "x".repeat(81) })).toMatchObject({
      ok: false,
      error: "invalid_card_name",
    });
  });

  it("caminhada só com data do evento (inscrição ainda não anunciada) é válida", () => {
    const result = validateWalkSettings({
      year: 2027,
      walk: "advento",
      eventDate: "2027-12-04",
      details: "  Linha 1 \r\n\r\n Linha 2 ",
      opensAt: "",
      closesAt: "",
      costCents: null,
    });
    expect(result).toMatchObject({
      ok: true,
      value: { eventDate: "2027-12-04", details: "Linha 1\nLinha 2", opensAt: null, costCents: null },
    });
  });
});

describe("valores iniciais da migration 045", () => {
  it("as três caminhadas com o que o site mostra hoje, e o valor fica na secret", async () => {
    const stored = await readStoredSettings(freshDb());
    const byWalk = Object.fromEntries(stored.walks.map(r => [r.walk, r]));
    expect(byWalk.quaresma).toMatchObject({
      event_year: 2027,
      event_date: "2027-03-06",
      registration_open_at: "2027-01-05T00:00:00-03:00",
      registration_close_at: "2027-02-05T23:59:59-03:00",
      registration_cost_cents: null,
      max_registrations: 130,
      max_registrations_sleep: 0,
    });
    expect(byWalk.quaresma.details?.split("\n")).toHaveLength(3);
    expect(byWalk.agosto).toMatchObject({
      event_date: "2027-08-01",
      arrival_date: "2027-07-31",
      edition_label: "20ª",
      registration_open_at: null,
    });
    expect(byWalk.agosto.schedule_walk?.split("\n")).toHaveLength(7);
    expect(byWalk.advento).toMatchObject({ event_date: null, details: null });
    expect(stored.current).toBeNull();
  });

  it("rodar a migration de novo não apaga o que foi editado", async () => {
    const sqlite = openSqlite();
    sqlite.exec(MIGRATION);
    const DB = d1(sqlite);
    await saveWalkSettings(DB, valid({ ...quaresmaInput, maxRegistrations: 99 }), "a@x");
    sqlite.exec(MIGRATION);
    const stored = await readStoredSettings(DB);
    expect(stored.walks.find(r => r.walk === "quaresma")?.max_registrations).toBe(99);
  });
});

describe("o banco por cima das envs", () => {
  beforeEach(() => clearSettingsCache());
  afterEach(() => vi.useRealTimers());

  it("os valores iniciais da 045 não mudam nada do que vale hoje", async () => {
    const DB = freshDb();
    const env: Record<string, unknown> = { ...ENV_QUARESMA, DB };
    await applyRegistrationSettings(env as never);
    expect(getCapacityLimits(env).maxRegistrations).toBe(130);
    expect(registrationPriceCents(env as never, false)).toBe(10000);
    expect(getRegistrationWindow(env).opensAt).toBe(Date.parse("2027-01-05T00:00:00-03:00"));
  });

  it("sem a tabela (045 não aplicada), também valem as envs", async () => {
    const env: Record<string, unknown> = { ...ENV_QUARESMA, DB: d1(openSqlite()) };
    await applyRegistrationSettings(env as never);
    expect(env.MAX_REGISTRATIONS).toBe("130");
    expect(env.REGISTRATION_COST).toBe("100");
  });

  it("a linha da caminhada em andamento troca datas, valor e vagas", async () => {
    const DB = freshDb();
    await saveWalkSettings(DB, valid(quaresmaInput), "admin@x");
    const env: Record<string, unknown> = { ...ENV_QUARESMA, DB };
    await applyRegistrationSettings(env as never);

    expect(getCapacityLimits(env).maxRegistrations).toBe(150);
    expect(registrationPriceCents(env as never, false)).toBe(8000);
    // Sem valor próprio, o pernoite cobra o mesmo da inscrição.
    expect(registrationPriceCents(env as never, true)).toBe(8000);

    vi.useFakeTimers();
    vi.setSystemTime(new Date("2027-01-07T12:00:00-03:00"));
    // Pela env já estaria aberta (05/01); pelo admin abre só dia 10.
    expect(getRegistrationWindow(env)).toMatchObject({ isOpen: false, isClosed: false });
    vi.setSystemTime(new Date("2027-02-08T12:00:00-03:00"));
    // Pela env já teria fechado (05/02); pelo admin vai até dia 10.
    expect(getRegistrationWindow(env)).toMatchObject({ isOpen: true, isClosed: false });
  });

  it("linha de OUTRA caminhada não mexe na em andamento", async () => {
    const DB = freshDb();
    await saveWalkSettings(DB, valid(agostoInput), "admin@x");
    const env: Record<string, unknown> = { ...ENV_QUARESMA, DB };
    await applyRegistrationSettings(env as never);
    expect(env.MAX_REGISTRATIONS).toBe("130");
    expect(getCurrentEdition(env).walk).toBe("quaresma");
  });

  it("trocar a caminhada em andamento leva junto os números dela", async () => {
    const DB = freshDb();
    await saveWalkSettings(DB, valid(agostoInput), "admin@x");
    await saveCurrentEdition(DB, { year: 2027, walk: "agosto" }, "admin@x");
    const env: Record<string, unknown> = { ...ENV_QUARESMA, DB };
    await applyRegistrationSettings(env as never);

    expect(getCurrentEdition(env)).toEqual({ year: 2027, walk: "agosto" });
    expect(getCapacityLimits(env)).toMatchObject({ maxRegistrations: 500, maxRegistrationsSleep: 80 });
    expect(registrationPriceCents(env as never, true)).toBe(15000);
  });

  it("edição em andamento sem configuração fica FECHADA, não herda a env de outra caminhada", () => {
    const overlay = buildOverlay(
      { current: { year: 2027, walk: "agosto" }, walks: [] },
      ENV_QUARESMA
    );
    expect(overlay.EVENT_WALK).toBe("agosto");
    const env = { ...ENV_QUARESMA, ...overlay };
    expect(getRegistrationWindow(env).isClosed).toBe(true);
  });

  it("tirar do banco volta para a env (o env é compartilhado entre requisições)", async () => {
    const sqlite = openSqlite();
    sqlite.exec(MIGRATION);
    const DB = d1(sqlite);
    await saveWalkSettings(DB, valid(quaresmaInput), "admin@x");
    const env: Record<string, unknown> = { ...ENV_QUARESMA, DB };

    await applyRegistrationSettings(env as never);
    expect(env.MAX_REGISTRATIONS).toBe("150");

    sqlite.exec("DELETE FROM walk_settings");
    clearSettingsCache();
    await applyRegistrationSettings(env as never);
    expect(env.MAX_REGISTRATIONS).toBe("130");
    expect(env.REGISTRATION_OPEN_AT).toBe("2027-01-05T00:00:00-03:00");
  });

  it("salvar de novo a mesma caminhada atualiza a linha", async () => {
    const DB = freshDb();
    await saveWalkSettings(DB, valid(quaresmaInput), "a@x");
    await saveWalkSettings(DB, valid({ ...quaresmaInput, maxRegistrations: 200 }), "b@x");
    const stored = await readStoredSettings(DB);
    const quaresma = stored.walks.filter(r => r.walk === "quaresma");
    expect(quaresma).toHaveLength(1);
    expect(quaresma[0]).toMatchObject({ max_registrations: 200, updated_by: "b@x" });
  });
});

describe("ajustes gerais e prazos", () => {
  beforeEach(() => clearSettingsCache());

  it("prazo do PIX, vagas da equipe e fotos saem do banco; em branco volta ao padrão", async () => {
    const DB = freshDb();
    const env: Record<string, unknown> = {
      ...ENV_QUARESMA,
      MAX_REGISTRATIONS_STAFF: "999999",
      PHOTO_PRICE: "5",
      PHOTO_DOWNLOAD_DAYS: "30",
      DB,
    };
    await applyRegistrationSettings(env as never);
    expect(getPaymentDeadlineHours(env)).toBe(24);

    const input = validateGeneralSettings({
      payment_deadline_hours: 48,
      max_registrations_staff: 40,
      photo_price_cents: 790,
      photo_download_days: 10,
      photo_sale_until: "2027-09-01T23:59:59-03:00",
    });
    if (!input.ok) throw new Error(input.error);
    await saveGeneralSettings(DB, input.value, "admin@x");
    clearSettingsCache();
    await applyRegistrationSettings(env as never);

    expect(getPaymentDeadlineHours(env)).toBe(48);
    expect(getCapacityLimits(env).maxRegistrationsStaff).toBe(40);
    expect(precoUnitarioCentavos(env as never)).toBe(790);
    expect(diasDeDownload(env as never)).toBe(10);
    expect(env.PHOTO_SALE_UNTIL).toBe("2027-09-01T23:59:59-03:00");

    // Apagar (campo em branco) volta para a env.
    const blank = validateGeneralSettings({ payment_deadline_hours: "", photo_price_cents: null });
    if (!blank.ok) throw new Error(blank.error);
    await saveGeneralSettings(DB, blank.value, "admin@x");
    clearSettingsCache();
    await applyRegistrationSettings(env as never);
    expect(getPaymentDeadlineHours(env)).toBe(24);
    expect(precoUnitarioCentavos(env as never)).toBe(500);
    expect(env.MAX_REGISTRATIONS_STAFF).toBe("999999");
  });

  it("recusa prazo do PIX fora de 1 a 168 horas", () => {
    expect(validateGeneralSettings({ payment_deadline_hours: 0 })).toMatchObject({ ok: false });
    expect(validateGeneralSettings({ payment_deadline_hours: 200 })).toMatchObject({ ok: false });
    expect(validateGeneralSettings({ photo_sale_until: "amanhã" })).toMatchObject({ ok: false });
  });

  it("a pendente é cancelada pelo prazo do PIX configurado", async () => {
    const sqlite = openSqlite();
    sqlite.exec(
      "CREATE TABLE registrations (id TEXT PRIMARY KEY, status TEXT, created_at TEXT, payment_ref TEXT)"
    );
    sqlite.exec("CREATE TABLE payments (correlation_id TEXT, expires_at INTEGER)");
    const later = Date.now() + 60 * 60 * 1000;
    sqlite.exec(`INSERT INTO registrations VALUES
      ('a', 'PENDING', datetime('now', '-30 hours'), 'pa'),
      ('b', 'PENDING', datetime('now', '-50 hours'), 'pb'),
      ('c', 'PENDING', datetime('now', '-50 hours'), 'pc')`);
    // c recebeu um PIX que ainda vale (prazo antigo, mais longo): não cancela.
    sqlite.exec(`INSERT INTO payments VALUES ('pb', 1), ('pc', ${later})`);
    const DB = d1(sqlite);
    await expirePending(DB, 48);
    const rows = sqlite.prepare("SELECT id, status FROM registrations ORDER BY id").all();
    expect(rows).toEqual([
      { id: "a", status: "PENDING" },
      { id: "b", status: "CANCELED" },
      { id: "c", status: "PENDING" },
    ]);
  });

  it("o prazo da transferência segue a data do Caminho do admin", async () => {
    const DB = freshDb();
    const env: Record<string, unknown> = { ...ENV_QUARESMA, DB };
    // Sem banco lido: data do código.
    expect(walkDayEndsAt(2027, "quaresma")).toBe(Date.parse("2027-03-06T23:59:59.999-03:00"));

    await saveWalkSettings(DB, valid({ ...quaresmaInput, eventDate: "2027-03-13" }), "admin@x");
    await applyRegistrationSettings(env as never);
    expect(walkDayEndsAt(2027, "quaresma")).toBe(Date.parse("2027-03-13T23:59:59.999-03:00"));
    // Advento existe no banco sem data e o código também não tem: sem data.
    expect(walkDayEndsAt(2027, "advento")).toBeNull();
    // Apagar a data no admin não abre a transferência para sempre: volta à do código.
    await saveWalkSettings(DB, valid({ ...quaresmaInput, eventDate: null }), "admin@x");
    clearSettingsCache();
    await applyRegistrationSettings(env as never);
    expect(walkDayEndsAt(2027, "quaresma")).toBe(Date.parse("2027-03-06T23:59:59.999-03:00"));
  });
});
